/**
 * Städningen när ett konto raderas (#475): ALLT som ligger under ett uid
 * utanför själva inloggningen. Triggrarna bor i ../kontoRadering.ts.
 *
 * Tre regler:
 *  - Varje steg går att köra om. Triggern körs om vid fel, och då hittar
 *    frågorna bara det som är kvar.
 *  - Ett steg som faller stoppar inte de andra. Felen samlas och kastas sist.
 *  - Bara RIKTADE frågor på uid, aldrig hela kollektioner.
 *
 * Lagras ny data per konto: lägg den i listorna här, i testet och på
 * vadkul.se/integritet.
 *
 * SPARAS med flit: boostPayments, customers och skyltPrenumerationer
 * (bokföringslagen, och en betald skylt lever tills den sagts upp), reports
 * (anmält innehåll, modereringen) och trophies (numrerade objekt med uid).
 */
import { FieldValue, type DocumentReference, type Firestore, type Query } from 'firebase-admin/firestore';
import { FRIEND_PROFILES, PUBLIC_PROFILES, eventShareSlug } from '@vadkul/kontrakt';

/** Dokument som raderas helt: [kollektion, fältet som bär uid]. */
export const RADERA_DAR: readonly (readonly [string, string])[] = [
    ['notifications', 'recipientId'],
    ['notifications', 'senderId'],
    ['eventPhotos', 'uid'],
    ['eventWishes', 'uid'],
    ['eventStars', 'uid'],
    ['eventReminderPrefs', 'uid'],
    ['eventReminderSends', 'uid'],
    ['weeklyDigestSends', 'uid'],
    ['waitlist', 'uid'],
    ['forturInbjudningar', 'inbjuden'],
    ['forturInbjudningar', 'fran'],
    ['leaderboard', 'uid'],
    ['latestActivity', 'senderId'],
    // Med undersamlingar (inbjudna och svar, chatten på gamla event).
    ['privateEvents', 'hostUid'],
    ['events', 'host.uid'],
];

/** Dokument vars id ÄR uid (raderas med sina undersamlingar). */
export const RADERA_MED_ID = [
    'fcmTokens', 'presence', 'friendInvites', 'friendInviters', 'friendInviteStats', 'boostCredits', 'skyltMejl',
    PUBLIC_PROFILES, FRIEND_PROFILES,
] as const;

/** Undersamlingar som frågas över alla föräldrar. Kräver collection group-
 *  index i infra/firebase/firestore.indexes.json. */
export const RADERA_I_GRUPP: readonly (readonly [string, string])[] = [
    ['messages', 'senderId'],
    ['attendees', 'uid'],
];

/** Filerna i Storage. skyltlogga/ hör till en betald skylt och är kvar. */
export const arRaderbarFil = (uid: string, namn: string): boolean =>
    namn.startsWith(`event-images/${uid}/`)
    || (namn.startsWith(`users/${uid}/`) && !namn.startsWith(`users/${uid}/skyltlogga/`));

/** Ett tomt eller trasigt uid får aldrig nå en fråga eller en sökväg. */
export const arUid = (v: unknown): v is string => typeof v === 'string' && /^[A-Za-z0-9_-]{6,128}$/.test(v);

/**
 * Slugarna där kontot kan ha svarat Kommer/Intresserad, ur users-dokumentet.
 * Svaren bär inget uid-fält att fråga på (uid är doc-id). Egna event i serie
 * har id:t "<doc>__<tillfälle>" men svaret ligger på dokumentet (webbens
 * rsvpShareId), så båda formerna provas.
 */
export function svarSlugar(user: Record<string, unknown> | undefined): string[] {
    const ut = new Set<string>();
    for (const falt of ['goingEventIds', 'interestedEventIds']) {
        const ids = user?.[falt];
        if (!Array.isArray(ids)) continue;
        for (const id of ids) {
            if (typeof id !== 'string' || !id) continue;
            ut.add(eventShareSlug(id));
            ut.add(eventShareSlug(id.split('__')[0]));
        }
    }
    return [...ut];
}

/** Ligger omslaget bland kontots uppladdade filer? (adressen är URL-kodad) */
export const egenBild = (uid: string, url: unknown): boolean =>
    typeof url === 'string' && url.includes(`event-images%2F${uid}%2F`);

const SIDA = 200;

/** Kör `gor` på varje träff. Åtgärden måste ta dokumentet ur frågan; taket
 *  hindrar en evig loop om den inte gör det. */
async function varje(q: Query, gor: (ref: DocumentReference, data: Record<string, any>) => Promise<unknown>): Promise<void> {
    for (let varv = 0; varv < 500; varv++) {
        const snap = await q.limit(SIDA).get();
        for (let i = 0; i < snap.docs.length; i += 20) {
            await Promise.all(snap.docs.slice(i, i + 20).map(d => gor(d.ref, d.data())));
        }
        if (snap.docs.length < SIDA) return;
    }
    throw new Error('för många varv');
}

async function korAlla(steg: [string, () => Promise<unknown>][]): Promise<void> {
    const fel: string[] = [];
    for (const [namn, gor] of steg) {
        try {
            await gor();
        } catch (e) {
            fel.push(namn);
            console.error(`[radera konto] Steget ${namn} misslyckades:`, e);
        }
    }
    if (fel.length) throw new Error(`Ofullständig radering: ${fel.join(', ')}`);
}

/** Tar bort svaren och räknar ner eventets räknare i samma transaktion. */
export async function raderaSvar(db: Firestore, uid: string, user: Record<string, unknown> | undefined): Promise<void> {
    if (!arUid(uid)) throw new Error('Ogiltigt uid');
    await korAlla(svarSlugar(user).map(slug => [`svar ${slug}`, () => db.runTransaction(async tx => {
        const svarRef = db.collection('eventRsvps').doc(slug).collection('svar').doc(uid);
        const statRef = db.collection('eventStats').doc(slug);
        const [svar, stat] = await Promise.all([tx.get(svarRef), tx.get(statRef)]);
        if (!svar.exists) return;
        const falt = svar.data()?.status === 'interested' ? 'interested' : 'going';
        tx.delete(svarRef);
        if (Number(stat.data()?.[falt]) > 0) tx.update(statRef, { [falt]: FieldValue.increment(-1) });
    })]));
}

/** Städar allt annat under uid. raderaFiler sköter Storage (injiceras). */
export async function raderaKontodata(
    db: Firestore, uid: string, raderaFiler: (uid: string) => Promise<unknown>,
): Promise<void> {
    if (!arUid(uid)) throw new Error('Ogiltigt uid');
    const radera = (ref: DocumentReference) => db.recursiveDelete(ref);
    const userRef = db.collection('users').doc(uid);

    await korAlla([
        // Vännernas spegelrader före de egna: de egna säger vilka vännerna är.
        ['vänner', async () => {
            const snap = await userRef.collection('friends').get();
            await Promise.all(snap.docs.map(d =>
                db.collection('users').doc(d.id).collection('friends').doc(uid).delete()));
            // Raderar även dokumentet om det finns kvar, och startar då
            // triggern som städar svaren.
            await radera(userRef);
        }],
        ...RADERA_DAR.map(([koll, falt]): [string, () => Promise<unknown>] =>
            [`${koll}.${falt}`, () => varje(db.collection(koll).where(falt, '==', uid), radera)]),
        ...RADERA_MED_ID.map((koll): [string, () => Promise<unknown>] =>
            [koll, () => radera(db.collection(koll).doc(uid))]),
        ...RADERA_I_GRUPP.map(([koll, falt]): [string, () => Promise<unknown>] =>
            [`${koll}.${falt}`, () => varje(db.collectionGroup(koll).where(falt, '==', uid), ref => ref.delete())]),
        // Egna event raderas. Ett TIPS handlar om någon annans event och bär
        // aldrig tipsarens namn: det står kvar utan kopplingen till kontot.
        // updatedAt = stamped()-regeln, annars missar SQLite-synken ändringen.
        ['linkEvents', () => varje(db.collection('linkEvents').where('hostUid', '==', uid), (ref, d) =>
            d.isTip === true
                ? ref.update({
                    hostUid: '',
                    ...(egenBild(uid, d.coverImage) ? { coverImage: '' } : {}),
                    updatedAt: new Date(),
                })
                : radera(ref))],
        ['inbjudan till privata event', () => varje(
            db.collection('privateEvents').where('invitedUids', 'array-contains', uid), async ref => {
                await Promise.all([ref.collection('intrade').doc(uid).delete(), ref.collection('svar').doc(uid).delete()]);
                await ref.update({ invitedUids: FieldValue.arrayRemove(uid) });
            })],
        ['privata trådar', () => varje(
            db.collectionGroup('privat').where(`members.${uid}`, '==', true), (ref, d) => ref.update({
                [`members.${uid}`]: FieldValue.delete(),
                ...(ref.id === uid && d.inviterName ? { inviterName: FieldValue.delete() } : {}),
            }))],
        ['gamla chattar', () => varje(
            db.collection('chats').where('participants', 'array-contains', uid),
            ref => ref.update({ participants: FieldValue.arrayRemove(uid) }))],
        ['röster på bilder', () => varje(
            db.collection('eventPhotos').where(`voters.${uid}`, 'in', [1, -1]),
            ref => ref.update({ [`voters.${uid}`]: FieldValue.delete() }))],
        // Felrapporterna behövs för datat, men inte vem som skickade dem.
        ['feedback', () => varje(db.collection('feedback').where('userId', '==', uid),
            ref => ref.update({ userId: FieldValue.delete() }))],
        ['skyltanmälningar', () => varje(db.collection('skyltAnmalningar').where('uid', '==', uid),
            ref => ref.update({ uid: FieldValue.delete() }))],
        ['filer', () => raderaFiler(uid)],
    ]);
}
