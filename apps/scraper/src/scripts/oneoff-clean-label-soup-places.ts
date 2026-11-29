/**
 * oneoff-clean-label-soup-places.ts — tvätta platsnamn som fått med sidans
 * faktaruta (#298, 29/11 2026), och geokoda om de som står på en mittpunkt.
 *
 * ": Nya Allén 11, Trädgår'n Datum: 13 December Ålder: 25+ …" → "Nya Allén 11,
 * Trädgår'n". Regeln (stripLabelSoup) gäller nu i normalizeLocation för alla
 * nya event; det här tar de som redan finns. Flytt bara vid träff på lokal-
 * eller gatunivå inom 40 km. Dry-run utan --apply.
 */
import { db } from '../config/firebase';
import { stamped } from '../utils/firestoreStamp';
import { sqlite, setEventLocationName } from '../utils/sqliteHelper';
import { refreshEventPlace } from '../utils/dbHelper';
import { stripLabelSoup } from '../utils/normalizeEvent';
import { geocodeVenueSweden, distanceKm } from '../utils/venueCoordinates';

const APPLY = process.argv.includes('--apply');

async function main() {
    console.log(APPLY ? '🔧 APPLY' : '🔍 DRY-RUN (kör med --apply för att skriva)');
    const rows = sqlite.prepare(`SELECT url, firestoreId, title, locationName, lat, lng, geoPrecision FROM link_events
        WHERE hidden = 0 AND time >= ? AND locationName IS NOT NULL`).all(new Date().toISOString()) as
        { url: string; firestoreId: string | null; title: string; locationName: string; lat: number | null; lng: number | null; geoPrecision: string | null }[];
    let renamed = 0, moved = 0;
    for (const r of rows) {
        const clean = stripLabelSoup(r.locationName);
        if (!clean || clean === r.locationName) continue;
        renamed++;
        const coarse = !r.lat || !r.geoPrecision || /centroid/.test(r.geoPrecision);
        let hit: Awaited<ReturnType<typeof geocodeVenueSweden>> = null;
        if (coarse) {
            const h = await geocodeVenueSweden(clean);
            if (h && (h[2] === 'poi' || h[2] === 'gata') && (!r.lat || !r.lng || distanceKm(h[0], h[1], r.lat, r.lng) <= 40)) hit = h;
        }
        console.log(`  ${hit ? '📍' : '✏️ '} ${r.locationName.slice(0, 60).padEnd(60)} → ${clean}${hit ? `  (${hit[2]})` : ''}`);
        if (!APPLY) { if (hit) moved++; continue; }
        if (hit) {
            if (await refreshEventPlace(r.url, clean, hit[0], hit[1], `${clean} (faktarutan tvättad, #298)`, true, hit[2] ?? null)) moved++;
        } else {
            setEventLocationName(r.url, clean);
            if (db && r.firestoreId) {
                try { await db.collection('linkEvents').doc(r.firestoreId).update(stamped({ locationName: clean })); }
                catch (e: any) { if (e?.code !== 5) console.error(`  ❌ Firestore ${r.url.slice(0, 60)}: ${e?.message}`); }
            }
        }
    }
    console.log(`\n${renamed} platsnamn ${APPLY ? 'tvättade' : 'skulle tvättas'}, ${moved} ${APPLY ? 'flyttade' : 'skulle flyttas'} från mittpunkten`);
}

main().then(() => process.exit(0)).catch((e) => { console.error(e); process.exit(1); });
