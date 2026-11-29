/**
 * repair-centroids-from-text.ts — flytta mittpunktsevent till orten som står i
 * deras egen text (utils/localityFromText, #298, 29/11 2026).
 *
 * Per event (framtida, synligt, geoPrecision stad-/ort-centroid): leta en tätort
 * ur SCB:s register i adressen, lokalnamnet och titeln. Ligger den mellan 1,5
 * och 40 km från punkten flyttas eventet dit, märkt 'ort-centroid' (orten, inte
 * lokalen). Inga nätanrop.
 *
 * Skriver SQLite + Firestore (stamped()). --apply krävs, annars dry-run.
 *
 *   npx ts-node src/scripts/repair-centroids-from-text.ts            # dry-run
 *   npx ts-node src/scripts/repair-centroids-from-text.ts --apply
 *   npx ts-node src/scripts/repair-centroids-from-text.ts --sample=40  # visa fler exempel
 */

import { db } from '../config/firebase';
import { stamped } from '../utils/firestoreStamp';
import { sqlite, setEventCoords } from '../utils/sqliteHelper';
import { buildLocalityIndex, findLocalityInText, TatortRow } from '../utils/localityFromText';

const APPLY = process.argv.includes('--apply');
const SAMPLE = parseInt(process.argv.find((a) => a.startsWith('--sample='))?.split('=')[1] ?? '25', 10);

interface Row {
    url: string; firestoreId: string | null; title: string; locationName: string | null;
    extractedAddress: string | null; lat: number; lng: number;
}

async function main() {
    console.log(APPLY ? '🔧 APPLY' : '🔍 DRY-RUN (kör med --apply för att skriva)');
    const idx = buildLocalityIndex(sqlite.prepare('SELECT name, lat, lng, kommun FROM tatorter').all() as TatortRow[]);
    const rows = sqlite.prepare(`
        SELECT url, firestoreId, title, locationName, extractedAddress, lat, lng
        FROM link_events
        WHERE hidden = 0 AND time >= ? AND lat IS NOT NULL AND lat <> 0
          AND geoPrecision IN ('stad-centroid', 'ort-centroid')
    `).all(new Date().toISOString()) as Row[];
    console.log(`${rows.length} framtida synliga event på en mittpunkt`);

    let moved = 0;
    const byTown = new Map<string, number>();
    const examples: string[] = [];
    for (const r of rows) {
        const hit = findLocalityInText({ address: r.extractedAddress, venueName: r.locationName, title: r.title }, r.lat, r.lng, idx);
        if (!hit) continue;
        moved++;
        byTown.set(hit.name, (byTown.get(hit.name) ?? 0) + 1);
        if (examples.length < SAMPLE) {
            examples.push(`  ${hit.km.toFixed(1).padStart(5)} km → ${hit.name.padEnd(18)} | ${(r.locationName || '').slice(0, 50).padEnd(50)} | ${r.title.slice(0, 40)}`);
        }
        if (!APPLY) continue;
        setEventCoords(r.url, hit.lat, hit.lng, `tätort i texten: ${hit.name}`, 'ort-centroid');
        if (db && r.firestoreId) {
            try {
                await db.collection('linkEvents').doc(r.firestoreId)
                    .update(stamped({ lat: hit.lat, lng: hit.lng, geoPrecision: 'ort-centroid' }));
            } catch (e: any) {
                // NOT_FOUND (kod 5) = dokumentet rensat ur Firestore — SQLite räcker.
                if (e?.code !== 5) console.error(`  ❌ Firestore ${r.url.slice(0, 60)}: ${e?.message}`);
            }
        }
    }
    console.log(`\n📍 ${moved} event ${APPLY ? 'flyttade' : 'skulle flyttas'} till orten i texten (${byTown.size} orter)`);
    console.log('Vanligaste orterna:', [...byTown.entries()].sort((a, b) => b[1] - a[1]).slice(0, 25).map(([n, c]) => `${n} ${c}`).join(', '));
    console.log('\nExempel:');
    for (const e of examples) console.log(e);
    if (!APPLY) console.log('\nDry-run — inget skrivet.');
}

main().then(() => process.exit(0)).catch((e) => { console.error(e); process.exit(1); });
