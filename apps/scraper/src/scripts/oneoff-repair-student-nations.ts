/**
 * oneoff-repair-student-nations.ts — studentnationer på fel ort (#298, 29/11 2026).
 *
 * Nationerna heter efter en ort men ligger i Uppsala och Lund. "Kalmar nation,
 * Uppsala" stod i Kalmar (23 event), Stockholms nation i Stockholm (32),
 * Göteborgs nation i Göteborg (15). Första-ordsregeln i geokodaren hoppar nu
 * över "… nation"; här geokodas de lagrade om. Flytt bara till en träff på
 * lokal- eller gatunivå högst 10 km från Uppsala eller Lund. Dry-run utan --apply.
 */
import { sqlite } from '../utils/sqliteHelper';
import { refreshEventPlace } from '../utils/dbHelper';
import { geocodeVenueSweden, distanceKm } from '../utils/venueCoordinates';

const APPLY = process.argv.includes('--apply');
const CITIES: Record<string, [number, number]> = { Uppsala: [59.8586, 17.6389], Lund: [55.7047, 13.191] };

async function main() {
    console.log(APPLY ? '🔧 APPLY' : '🔍 DRY-RUN (kör med --apply för att skriva)');
    const rows = sqlite.prepare(`SELECT url, title, locationName, geocodedQuery, lat, lng FROM link_events
        WHERE hidden = 0 AND time >= ? AND lat IS NOT NULL AND lat <> 0
          AND (lower(locationName) LIKE '% nation' OR lower(locationName) LIKE '% nation,%')`).all(new Date().toISOString()) as
        { url: string; title: string; locationName: string; geocodedQuery: string | null; lat: number; lng: number }[];
    // repair-geo (nattkedjan) flyttade dem dit; vakten där är rättad samtidigt.
    const cache = new Map<string, Awaited<ReturnType<typeof geocodeVenueSweden>>>();
    let moved = 0;
    for (const r of rows) {
        // nationsguiden.se är Uppsalas nationsguide; repair-geo hade skrivit om
        // frågan till "Kalmar nation, Kalmar (repair)", så den räcker inte.
        const city = r.url.includes('nationsguiden.se') ? 'Uppsala'
            : Object.keys(CITIES).find((c) => (r.geocodedQuery || '').includes(c) || r.locationName.includes(c));
        if (!city) continue;
        const [cl, cg] = CITIES[city];
        if (distanceKm(r.lat, r.lng, cl, cg) <= 5) continue;
        const name = r.locationName.split(',')[0].trim();
        const key = `${name}|${city}`;
        if (!cache.has(key)) cache.set(key, await geocodeVenueSweden(`${name}, ${city}`, { nearCity: city }));
        const hit = cache.get(key);
        if (!hit || !(hit[2] === 'poi' || hit[2] === 'gata') || distanceKm(hit[0], hit[1], cl, cg) > 10) {
            console.log(`  ∅ ${name} (${city}): ingen säker träff`);
            continue;
        }
        moved++;
        console.log(`  🎓 ${name.padEnd(26)} ${distanceKm(r.lat, r.lng, cl, cg).toFixed(0).padStart(4)} km → ${city} | ${r.title.slice(0, 40)}`);
        if (APPLY) await refreshEventPlace(r.url, r.locationName, hit[0], hit[1], `${name}, ${city} (studentnation, #298)`, true, hit[2] ?? null);
    }
    console.log(`\n${moved} event ${APPLY ? 'flyttade' : 'skulle flyttas'}`);
}

main().then(() => process.exit(0)).catch((e) => { console.error(e); process.exit(1); });
