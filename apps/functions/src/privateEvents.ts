/** Privata event (#460): privateEventInvites - push till nyinbjudna, och till värden när någon går med via länken. */
import * as admin from "firebase-admin";
import { db, region } from './shared';
import { sendPushToUser } from './utils/push';
import { gickMedNotis, inbjudanNotis, notisTtl, nyaInbjudna, privatLänk } from './utils/privatInbjudan';

/**
 * Triggern ligger på privateEvents/{id} (skapa + uppdatera). Uid:n som
 * tillkommit i invitedUids delas i två:
 *  - de värden bjöd in (vänväljaren): "Du är bjuden!" med inbjudningslänken,
 *    som öppnar eventet på webben och i appen;
 *  - de som gick med SJÄLVA via länken (beviset intrade/{uid} finns): ingen
 *    notis till dem, men värden får "Ny på gästlistan".
 *
 * Läsbudgeten: ett exists-uppslag per ny gäst + ett users-uppslag för
 * namnet. Redigeringar som inte rör gästlistan läser ingenting.
 */
export const privateEventInvites = region.firestore
    .document('privateEvents/{eventId}')
    .onWrite(async (change, context) => {
        if (!change.after.exists) return;
        const efter = change.after.data() ?? {};
        const före = change.before.exists ? change.before.data() ?? {} : {};
        const värdUid = typeof efter.hostUid === 'string' ? efter.hostUid : undefined;
        const nya = nyaInbjudna(före.invitedUids, efter.invitedUids, värdUid);
        if (nya.length === 0) return;

        const eventId = context.params.eventId as string;
        const titel = typeof efter.title === 'string' ? efter.title : '';
        const tid = efter.time instanceof admin.firestore.Timestamp ? efter.time.toDate() : null;
        if (tid && tid.getTime() < Date.now() - 6 * 3600_000) return; // redan förbi
        const url = privatLänk(eventId, efter.inviteCode);
        const ttl = notisTtl(tid, Date.now());

        const viaLänk: string[] = [];
        const bjudna: string[] = [];
        for (const uid of nya) {
            const bevis = await db.doc(`privateEvents/${eventId}/intrade/${uid}`).get().catch(() => null);
            (bevis?.exists ? viaLänk : bjudna).push(uid);
        }

        let levererade = 0;
        const text = inbjudanNotis(typeof efter.hostName === 'string' ? efter.hostName : undefined, titel, tid);
        for (const uid of bjudna) {
            try {
                levererade += await sendPushToUser(uid, { ...text, url, type: 'privatInbjudan' }, { ttlSeconds: ttl });
            } catch (e) {
                console.error(`[privat] Inbjudan till ${uid} misslyckades:`, e);
            }
        }

        if (viaLänk.length > 0 && värdUid) {
            let namn: string | null = null;
            if (viaLänk.length === 1) {
                const u = await db.doc(`users/${viaLänk[0]}`).get().catch(() => null);
                const n = u?.data()?.displayName;
                namn = typeof n === 'string' && n.trim() ? n.trim() : null;
            }
            try {
                levererade += await sendPushToUser(värdUid, {
                    ...gickMedNotis(namn, titel, viaLänk.length),
                    url,
                    type: 'privatGickMed',
                }, { ttlSeconds: ttl });
            } catch (e) {
                console.error(`[privat] Notis till värden ${värdUid} misslyckades:`, e);
            }
        }
        console.log(`[privat] ${eventId}: ${bjudna.length} bjudna, ${viaLänk.length} via länken, ${levererade} enheter nådda.`);
    });
