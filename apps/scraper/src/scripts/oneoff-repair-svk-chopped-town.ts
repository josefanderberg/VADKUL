/**
 * oneoff-repair-svk-chopped-town.ts — flytta hem Svenska kyrkan-event som
 * geokodades på ett kapat ortnamn (#353, 7/12 2026).
 *
 * deriveTown strök sista s:et i okända småorter: "Torsås" blev "Torså",
 * "Arnäs" blev "Arnä", "Vårdnäs" blev "Vårdnä". Namnet finns inte, så
 * Nominatim svarade med en namne: Torsås pastorats event stod i Hälsingland
 * (58 mil bort), Arnäs i Uppsala, Vårdnäs i Nordnorge. deriveTown är rättad,
 * men sparade event läks först vid källans full-refresh, och repair-geo rör
 * bara kända städer. Det här tar dem som ligger ute nu.
 *
 * Urval: kommande synliga SvK-event där församlingens namn slutar på s som
 * nu får stå kvar, och där den sparade geokodningsfrågan bär det kapade namnet.
 *
 * Varje event prövas mot ett ankare: ortens mittpunkt, annars en tätort som
 * platsnamnet nämner ("Braås församlingshem" för Sjösås). Står eventet redan
 * inom 60 km lämnas det. Annars geokodas det om med samma kandidater som
 * motorn bygger, och träffen godtas bara inom 60 km från ankaret. Ingen
 * godtagbar träff: koordinaterna nollas, eventet försvinner från kartan men
 * står kvar i listorna. Hellre ingen nål än en nål i fel landsdel.
 *
 *   npx ts-node src/scripts/oneoff-repair-svk-chopped-town.ts            # dry-run
 *   npx ts-node src/scripts/oneoff-repair-svk-chopped-town.ts --apply
 *
 * Geokodar mot Nominatim: kör inte samtidigt med nattkedjan eller ett annat
 * geokodande skript.
 */
import { db } from '../config/firebase';
import { sqlite, findTatortInText } from '../utils/sqliteHelper';
import { refreshEventPlace } from '../utils/dbHelper';
import { geocodeVenueSweden, geocodeCityCentroid, distanceKm, NEAR_CITY_MAX_KM, type GeoHit } from '../utils/venueCoordinates';
import { firstPreciseHit } from '../utils/geocodeChain';
import { deriveTown } from '../scrapers/svenskakyrkan';

const APPLY = process.argv.includes('--apply');
const PARISH_SUFFIX = /\s+(pastorat|församling|distrikt|domkyrkoförsamling|kyrkliga samfällighet)$/i;

type Row = {
    url: string; title: string; time: string; hostName: string | null;
    locationName: string | null; geocodedQuery: string | null; lat: number; lng: number;
};
type Anchor = { name: string; lat: number; lng: number };

async function main() {
    console.log(APPLY ? '🔧 APPLY' : '🔍 DRY-RUN (kör med --apply för att skriva)');
    // Utan Firestore hade bara spegeln ändrats, och nästa synk hade ställt tillbaka punkten.
    if (APPLY && !db) throw new Error('Firestore saknas (service-account.json) — inget skrivs');
    const rows = sqlite.prepare(`
        SELECT url, title, time, hostName, locationName, geocodedQuery, lat, lng FROM link_events
        WHERE hidden = 0 AND status = 'published' AND time >= ? AND url LIKE 'https://www.svenskakyrkan.se/%'
          AND lat != 0 AND lng != 0
        ORDER BY hostName, time
    `).all(new Date().toISOString()) as Row[];

    const centroids = new Map<string, Anchor | null>();
    const geoCache = new Map<string, GeoHit | null>();
    let alreadyRight = 0, moved = 0, zeroed = 0, undecided = 0;

    for (const r of rows) {
        const parish = (r.hostName ?? '').trim();
        const base = parish.replace(PARISH_SUFFIX, '').trim();
        // Bara namn där s:et nu står kvar och förr ströks.
        if (!base.endsWith('s') || deriveTown(base) !== base) continue;
        const chopped = base.slice(0, -1);
        const stored = (r.geocodedQuery ?? '').trim();
        if (stored !== chopped && !stored.endsWith(`, ${chopped}`)) continue;

        if (!centroids.has(base)) {
            const c = await geocodeCityCentroid(base);
            centroids.set(base, c ? { name: base, lat: c[0], lng: c[1] } : null);
        }
        const anchor = centroids.get(base) ?? findTatortInText(r.locationName ?? '');
        const label = `${r.time.slice(0, 10)} ${r.title.slice(0, 38).padEnd(38)} | ${(r.locationName ?? '').slice(0, 44)}`;
        if (!anchor) {
            undecided++;
            console.log(`❔ ${label}\n   ingen ort att pröva mot ("${base}" hittas inte, ingen tätort i platsnamnet) — lämnas`);
            continue;
        }
        const off = distanceKm(r.lat, r.lng, anchor.lat, anchor.lng);
        if (off <= NEAR_CITY_MAX_KM) { alreadyRight++; continue; }

        // Samma kandidater som mapSvkEvent bygger, nu med hela ortnamnet.
        const loc = (r.locationName ?? '').trim();
        const placeName = loc === parish ? '' : loc.endsWith(`, ${parish}`) ? loc.slice(0, -parish.length - 2).trim() : loc;
        const cand = [
            ...(placeName && !placeName.toLowerCase().includes(base.toLowerCase()) ? [`${placeName}, ${base}`] : []),
            ...(placeName ? [`${placeName}, ${parish}`] : []),
            parish, base,
        ];
        const queries = [...new Set(cand)].filter((c) => c.length > 2);
        const best = await firstPreciseHit(queries, async (q) => {
            const key = `${q}|near:${anchor.name}`;
            if (!geoCache.has(key)) geoCache.set(key, await geocodeVenueSweden(q, { nearCity: anchor.name }));
            return geoCache.get(key);
        });
        const ok = !!best && distanceKm(best.hit[0], best.hit[1], anchor.lat, anchor.lng) <= NEAR_CITY_MAX_KM;
        console.log(`📍 ${label}\n   stod ${Math.round(off)} km från ${anchor.name} (frågan "${stored}")`);
        if (ok && best) {
            moved++;
            console.log(`   → ${best.hit[0].toFixed(4)}, ${best.hit[1].toFixed(4)} (${best.hit[2] ?? '?'}) på "${best.query}"`);
            if (APPLY) await refreshEventPlace(r.url, loc, best.hit[0], best.hit[1], best.query, true, best.hit[2] ?? null);
        } else {
            zeroed++;
            console.log(`   → ingen träff inom ${NEAR_CITY_MAX_KM} km från ${anchor.name} — ${APPLY ? 'nollas' : 'skulle nollas'}`);
            if (APPLY) await refreshEventPlace(r.url, loc, 0, 0, `repair-miss: ${queries[0]}`, false, null);
        }
    }
    console.log(`\n${moved} ${APPLY ? 'flyttade' : 'skulle flyttas'}, ${zeroed} ${APPLY ? 'nollade' : 'skulle nollas'}, ${alreadyRight} stod redan rätt, ${undecided} gick inte att avgöra`);
}

main().then(() => process.exit(0)).catch((e) => { console.error(e); process.exit(1); });
