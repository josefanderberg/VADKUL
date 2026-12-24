/** Kontoraderingen (#475): kontoRaderat + anvandardokRaderat. Vad som städas
 *  och vad som sparas står i utils/kontoRadering. */
import * as admin from "firebase-admin";
import { db, region } from './shared';
import { arRaderbarFil, raderaKontodata, raderaSvar } from './utils/kontoRadering';

// Triggrar i stället för ett anrop från klienten: då gäller städningen även
// appen och konton som raderas för hand i konsolen. failurePolicy kör om
// städningen vid fel (stegen tål det).
const tålig = region.runWith({ failurePolicy: true, timeoutSeconds: 300, memory: '512MB' });

/** Projektets Storage-hink (samma som i skylt.ts). */
const BUCKET = 'vadkul-f2cb2.firebasestorage.app';

async function raderaFiler(uid: string): Promise<void> {
    const bucket = admin.storage().bucket(BUCKET);
    for (const prefix of [`event-images/${uid}/`, `users/${uid}/`]) {
        const [filer] = await bucket.getFiles({ prefix });
        for (const fil of filer) {
            if (arRaderbarFil(uid, fil.name)) await fil.delete({ ignoreNotFound: true });
        }
    }
}

export const kontoRaderat = tålig.auth.user().onDelete(user => raderaKontodata(db, user.uid, raderaFiler));

/** Svaren (Kommer/Intresserad) hittas bara via listorna i users-dokumentet,
 *  och klienterna raderar det före kontot. Därför en egen trigger på det. */
export const anvandardokRaderat = tålig.firestore
    .document('users/{uid}')
    .onDelete((snap, context) => raderaSvar(db, context.params.uid, snap.data()));
