/**
 * ENGÅNGSKÖRNING inför reglerna i #477. Två steg:
 *
 *  1. Speglarna (publicProfiles/friendProfiles) för konton som finns i dag.
 *     Triggern speglaProfil sköter dem därefter.
 *  2. Gamla publika inlägg där e-postadressen stod som namn, för att kontot
 *     saknade visningsnamn. Den byts mot samma reservnamn som webben har nu.
 *
 * Läser HELA users en gång (undantag från läsregeln: varje konto måste få sin
 * spegel) plus riktade frågor per konto i steg 2.
 *
 *   npm run integritet-engang                provkörning, skriver inget
 *   npm run integritet-engang -- --skarpt    skriver
 *
 * Kör efter att indexen och functions är ute, och före reglerna. Går att köra om.
 */
import * as admin from 'firebase-admin';
import { FRIEND_PROFILES, PUBLIC_PROFILES, friendProfileOf, publicProfileOf } from '@vadkul/kontrakt';
import { db } from '../config/firebase';
import { stamped } from '../utils/firestoreStamp';

const SKARPT = process.argv.includes('--skarpt');

async function speglar(fs: admin.firestore.Firestore): Promise<void> {
    const snap = await fs.collection('users')
        .select('displayName', 'photoURL', 'trophies', 'rsvpVisibleToFriends', 'goingEventIds', 'interestedEventIds')
        .get();
    console.log(`Speglar: ${snap.size} konton`);
    if (!SKARPT) return;
    for (let i = 0; i < snap.docs.length; i += 200) {
        const batch = fs.batch();
        for (const d of snap.docs.slice(i, i + 200)) {
            batch.set(fs.collection(PUBLIC_PROFILES).doc(d.id), publicProfileOf(d.data()));
            batch.set(fs.collection(FRIEND_PROFILES).doc(d.id), friendProfileOf(d.data()));
        }
        await batch.commit();
    }
}

async function epostnamn(fs: admin.firestore.Firestore): Promise<void> {
    let rattade = 0;
    const byt = async (q: admin.firestore.Query, falt: string, epost: string, nytt: string, stampla = false) => {
        const snap = await q.get();
        for (const d of snap.docs) {
            if (String(d.get(falt) ?? '').trim().toLowerCase() !== epost) continue;
            rattade++;
            if (SKARPT) await d.ref.update(stampla ? stamped({ [falt]: nytt }) : { [falt]: nytt });
        }
    };
    let sida: string | undefined;
    do {
        const { users, pageToken } = await admin.auth().listUsers(1000, sida);
        sida = pageToken;
        for (const u of users) {
            const epost = u.email?.trim().toLowerCase();
            if (!epost) continue;
            const namn = u.displayName?.trim();
            const nytt = (reserv: string) => namn && !namn.includes('@') ? namn : reserv;
            await Promise.all([
                byt(fs.collection('linkEvents').where('hostUid', '==', u.uid), 'hostName', epost, nytt('VADKUL-användare'), true),
                byt(fs.collection('eventWishes').where('uid', '==', u.uid), 'hostName', epost, nytt('VADKUL-användare')),
                byt(fs.collection('privateEvents').where('hostUid', '==', u.uid), 'hostName', epost, nytt('VADKUL-användare')),
                byt(fs.collectionGroup('attendees').where('uid', '==', u.uid), 'name', epost, nytt('VADKUL-användare')),
                byt(fs.collectionGroup('messages').where('senderId', '==', u.uid), 'senderName', epost, nytt('Anonym')),
                byt(fs.collection('latestActivity').where('senderId', '==', u.uid), 'senderName', epost, nytt('Anonym')),
            ]);
        }
    } while (sida);
    console.log(`E-post som namn: ${rattade} dokument`);
}

async function main(): Promise<void> {
    if (!db) throw new Error('Ingen Firestore-anslutning - saknas service-account.json?');
    await speglar(db);
    await epostnamn(db);
    console.log(SKARPT ? 'Klart.' : 'Provkörning - inget skrivet. Lägg till -- --skarpt.');
}

main().then(() => process.exit(0)).catch(e => { console.error(e); process.exit(1); });
