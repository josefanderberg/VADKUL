/** Mejlet efter ett skapat event (#521): skyltMejl. Urvalet och texten bor i utils/skyltMejl. */
import * as admin from "firebase-admin";
import { SKYLT_AGARE_FALT } from '@vadkul/kontrakt';
import { db, region } from './shared';
import { arEgetEvent, byggSkyltMejl, mejlFonster, stoppId } from './utils/skyltMejl';
import { ZohoNej, lasKonto, skickaMejl, zohoToken } from './utils/zohoMejl';

/**
 * Appen får inte länka till köpet av en plats på kartan (Apple 3.1.3 g,
 * Googles betalpolicy). Mejl utanför appen är tillåtet, så den vägen når vi
 * dem som arrangerar.
 *
 * Schemalagd, inte onCreate på linkEvents: den triggern hade startat för
 * varje skrapat event varje natt. Frågan läser bara nya användarskapade event
 * (index userCreated + createdAt).
 *
 * HÖGST ETT MEJL PER PERSON: skyltMejl/{uid} skapas med create() före
 * utskicket. Bara när Zoho säkert sagt nej släpps den, så att nästa körning
 * försöker igen. Vid tveksamhet uteblir mejlet hellre än att det går två gånger.
 * mejlStopp/{hash av adressen} = har sagt nej till mejl. Båda är stängda för
 * klienter (default-deny i rules).
 */
export const skyltMejl = region
    .runWith({ secrets: ['ZOHO_MEJL'], timeoutSeconds: 300 })
    .pubsub.schedule('20 9-20 * * *')
    .timeZone('Europe/Stockholm')
    .onRun(async () => {
        const { fran, till } = mejlFonster(Date.now());
        const snap = await db.collection('linkEvents')
            .where('userCreated', '==', true)
            .where('createdAt', '>=', fran)
            .where('createdAt', '<=', till)
            .select('userCreated', 'isTip', 'anonTip', 'hostUid', 'title')
            .get();

        // Ett event per person räcker: det första i fönstret.
        const perUid = new Map<string, { id: string; titel: unknown }>();
        for (const d of snap.docs) {
            const e = d.data();
            if (arEgetEvent(e) && !perUid.has(e.hostUid)) perUid.set(e.hostUid, { id: d.id, titel: e.title });
        }

        let konto: ReturnType<typeof lasKonto> | null = null;
        let token = '';
        let skickade = 0;
        let fel = 0;
        for (const [uid, event] of perUid) {
            const markor = db.collection('skyltMejl').doc(uid);
            if ((await markor.get()).exists) continue;
            const anvandare = await admin.auth().getUser(uid).catch(() => null);
            if (!anvandare?.email || anvandare.disabled) continue;
            const [profil, stopp] = await Promise.all([
                db.collection('users').doc(uid).get(),
                db.collection('mejlStopp').doc(stoppId(anvandare.email)).get(),
            ]);
            if (stopp.exists || profil.get(SKYLT_AGARE_FALT) === true) continue;

            // Token före markören: är kopplingen trasig ska ingen bockas av.
            if (!konto) {
                konto = lasKonto(process.env.ZOHO_MEJL);
                token = await zohoToken(konto);
            }
            try {
                await markor.create({ eventId: event.id, skickat: admin.firestore.Timestamp.now() });
            } catch {
                continue; // en annan körning hann före
            }
            try {
                const mejl = byggSkyltMejl({ ...event, namn: profil.get('displayName') ?? anvandare.displayName });
                await skickaMejl(konto, token, { till: anvandare.email, ...mejl });
                skickade++;
            } catch (e) {
                fel++;
                if (e instanceof ZohoNej) await markor.delete();
                console.error(`[skyltMejl] Mejlet till ${uid} gick inte:`, e);
            }
        }
        console.log(`[skyltMejl] ${snap.size} nya event, ${skickade} mejl skickade, ${fel} fel.`);
        return null;
    });
