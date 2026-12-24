/** Profilspegeln (#477): speglaProfil. Fälten bestäms i kontraktets profilspegel. */
import { FRIEND_PROFILES, PUBLIC_PROFILES, friendProfileOf, publicProfileOf } from '@vadkul/kontrakt';
import { isDeepStrictEqual } from 'util';
import { db, region } from './shared';

/**
 * Varje skrivning till users/{uid} → speglarna, men bara när de ändras (de
 * flesta skrivningar rör annat). Dokumentet läses OM i transaktionen i stället
 * för att lita på händelsen: triggrar kan komma i fel ordning, och då hade en
 * gammal version vunnit. Raderat dokument = raderade speglar.
 */
export const speglaProfil = region.runWith({ failurePolicy: true }).firestore
    .document('users/{uid}')
    .onWrite(async (change, context) => {
        const fore = change.before.data();
        const efter = change.after.data();
        if (fore && efter
            && isDeepStrictEqual(publicProfileOf(fore), publicProfileOf(efter))
            && isDeepStrictEqual(friendProfileOf(fore), friendProfileOf(efter))) return;

        const { uid } = context.params;
        const publik = db.collection(PUBLIC_PROFILES).doc(uid);
        const van = db.collection(FRIEND_PROFILES).doc(uid);
        await db.runTransaction(async tx => {
            const user = (await tx.get(db.collection('users').doc(uid))).data();
            if (!user) {
                tx.delete(publik);
                tx.delete(van);
                return;
            }
            // set utan merge: ett borttaget fält försvinner ur spegeln också.
            tx.set(publik, publicProfileOf(user));
            tx.set(van, friendProfileOf(user));
        });
    });
