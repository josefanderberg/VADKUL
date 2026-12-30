/**
 * Hur många som öppnat varje skylt och hus på kartan, och gått vidare (#502).
 * Kör: npm run skyltstatistik
 */
import { db } from '../config/firebase';
import { SKYLT_STATISTIK_COLLECTION, skyltStatistikRader } from '../utils/skyltStatistik';

/** Högst så många objekt läses (reads-budgeten, se CLAUDE.md). */
const MAX = 500;

async function main(): Promise<void> {
    if (!db) throw new Error('Ingen Firestore-anslutning - saknas service-account.json?');
    const snap = await db.collection(SKYLT_STATISTIK_COLLECTION).orderBy('oppnad', 'desc').limit(MAX).get();
    if (snap.empty) {
        console.log('Ingen har öppnat en skylt eller ett hus sedan räkningen började.');
        return;
    }
    const fran = new Date(Date.now() - 6 * 86_400_000).toLocaleDateString('sv-SE', { timeZone: 'Europe/Stockholm' });
    console.log('Öppnad   7 dagar   Vidare   Objekt');
    for (const r of skyltStatistikRader(snap.docs.map(d => d.data()), fran)) {
        console.log(`${String(r.oppnad).padStart(6)}${String(r.vecka).padStart(10)}${String(r.vidare).padStart(9)}   ${r.namn}`);
    }
}

main().then(() => process.exit(0), e => { console.error(e); process.exit(1); });
