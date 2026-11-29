/**
 * oneoff-repair-generic-house-piles.ts — två staplar på fel ort (#298, 29/11 2026).
 *
 * Precisionsgranskningen mot Runt knuten hittade punkter med event från helt
 * andra orter:
 *  1. Svenska kyrkans kansli "Kyrkans hus" i Uppsala bar 87 event från
 *     församlingar i hela landet (Mullsjö, Rimbo, Enköping, Lysekil, Eda …):
 *     deras lokaler heter också "Kyrkans hus", och frågan utan ort gav
 *     kansliet. Geokodaren gissar inte längre för generiska hus
 *     (GENERIC_HOUSE_RE); här geokodas de berörda eventen om med den regeln.
 *  2. Knallebibliotekens filial "Göta bibliotek" (stadsdelen Göta i Borås)
 *     geokodades till orten Göta i Lilla Edet, 63 km bort: 161 event.
 *     Filialregeln kräver nu medlemskommun; här flyttas de befintliga.
 *
 * Rensar också de förgiftade cacheraderna och registerraden som geo-refine
 * lärde in natten till 29/11 ("Stora salen - Kyrkans Hus, Knista församling"
 * i Uppsala; Knista ligger i Lekeberg).
 *
 * Skriver SQLite + Firestore (stamped()). Dry-run utan --apply.
 */
import { db } from '../config/firebase';
import { stamped } from '../utils/firestoreStamp';
import { sqlite, setEventCoords } from '../utils/sqliteHelper';
import { geocodeVenueSweden, distanceKm } from '../utils/venueCoordinates';

const APPLY = process.argv.includes('--apply');
const KANSLI: [number, number] = [59.8590195, 17.6315873];
const BORAS_GOTA: [number, number, string] = [57.7151553, 12.9284416, 'poi'];   // "Göta bibliotek, Borås" (OSM)

interface Row { url: string; firestoreId: string | null; title: string; hostName: string | null; locationName: string | null; lat: number; lng: number }

async function move(r: Row, lat: number, lng: number, query: string, precision: string): Promise<void> {
    if (!APPLY) return;
    setEventCoords(r.url, lat, lng, query, precision);
    if (db && r.firestoreId) {
        try {
            await db.collection('linkEvents').doc(r.firestoreId).update(stamped({ lat, lng, geoPrecision: precision }));
        } catch (e: any) {
            if (e?.code !== 5) console.error(`  ❌ Firestore ${r.url.slice(0, 60)}: ${e?.message}`);
        }
    }
}

/** Närmaste tätort till medianpunkten av församlingens övriga, exakt placerade event (minst två, >30 km från kansliet). */
const townCache = new Map<string, { name: string; lat: number; lng: number } | null>();
function parishTown(host: string | null): { name: string; lat: number; lng: number } | null {
    if (!host) return null;
    if (townCache.has(host)) return townCache.get(host)!;
    const pts = (sqlite.prepare(`SELECT lat, lng FROM link_events WHERE hostName = ? AND lat IS NOT NULL AND lat <> 0
        AND geoPrecision IN ('poi', 'kallkoordinat', 'gata', 'adress')`).all(host) as { lat: number; lng: number }[])
        .filter((p) => distanceKm(p.lat, p.lng, KANSLI[0], KANSLI[1]) > 30);
    let out: { name: string; lat: number; lng: number } | null = null;
    if (pts.length >= 2) {
        const med = (xs: number[]) => xs.sort((a, b) => a - b)[Math.floor(xs.length / 2)];
        const [la, lo] = [med(pts.map((p) => p.lat)), med(pts.map((p) => p.lng))];
        let best: { name: string; lat: number; lng: number; d: number } | null = null;
        for (const t of sqlite.prepare('SELECT name, lat, lng FROM tatorter').all() as { name: string; lat: number; lng: number }[]) {
            const d = distanceKm(la, lo, t.lat, t.lng);
            if (!best || d < best.d) best = { ...t, d };
        }
        if (best && best.d <= 15) out = { name: best.name, lat: best.lat, lng: best.lng };
    }
    townCache.set(host, out);
    return out;
}

async function main() {
    console.log(APPLY ? '🔧 APPLY' : '🔍 DRY-RUN (kör med --apply för att skriva)');
    const now = new Date().toISOString();

    // Förgiftade cacherader och registerraden först, så omgeokodningen nedan inte träffar dem.
    const cache = sqlite.prepare(`SELECT query FROM geocode_cache WHERE lower(query) LIKE '%kyrkans hus%' AND lat BETWEEN 59.85 AND 59.87 AND lng BETWEEN 17.62 AND 17.65`).all() as { query: string }[];
    const known = sqlite.prepare(`SELECT id, name, city FROM known_venues WHERE lower(name) LIKE '%kyrkans hus%' AND lat BETWEEN 59.85 AND 59.87 AND lng BETWEEN 17.62 AND 17.66 AND lower(name) NOT LIKE '%uppsala%'`).all() as { id: number; name: string; city: string }[];
    console.log(`cache: ${cache.length} rader (${cache.map((c) => c.query).join(' | ')})`);
    console.log(`known_venues: ${known.map((k) => `${k.name} [${k.city}]`).join(' | ') || '—'}`);
    if (APPLY) {
        sqlite.prepare(`DELETE FROM geocode_cache WHERE lower(query) LIKE '%kyrkans hus%' AND lat BETWEEN 59.85 AND 59.87 AND lng BETWEEN 17.62 AND 17.65`).run();
        for (const k of known) sqlite.prepare('DELETE FROM known_venues WHERE id = ?').run(k.id);
    }

    // 1. Kyrkans hus-stapeln.
    const church = (sqlite.prepare(`
        SELECT url, firestoreId, title, hostName, locationName, lat, lng FROM link_events
        WHERE hidden = 0 AND time >= ? AND lat BETWEEN 59.855 AND 59.865 AND lng BETWEEN 17.62 AND 17.65
          AND lower(locationName) LIKE '%kyrkans hus%'
    `).all(now) as Row[]).filter((r) => distanceKm(r.lat, r.lng, KANSLI[0], KANSLI[1]) <= 1.5);
    let moved = 0, unplaced = 0, kept = 0;
    for (const r of church) {
        const hit = await geocodeVenueSweden(r.locationName || '');
        if (hit && distanceKm(hit[0], hit[1], KANSLI[0], KANSLI[1]) > 1.5) {
            moved++;
            console.log(`  ⛪ ${(r.hostName || '').padEnd(30)} → ${hit[2]} ${hit[0].toFixed(4)},${hit[1].toFixed(4)} | ${r.title.slice(0, 40)}`);
            await move(r, hit[0], hit[1], `${r.locationName} (Kyrkans hus-stapeln, #298)`, hit[2] ?? 'ort-centroid');
        } else if (!hit && parishTown(r.hostName)) {
            // Ingen ort i texten: församlingens övriga event visar orten.
            const t = parishTown(r.hostName)!;
            moved++;
            console.log(`  ⛪ ${(r.hostName || '').padEnd(30)} → ort ur församlingens övriga event: ${t.name} | ${r.title.slice(0, 40)}`);
            await move(r, t.lat, t.lng, `${t.name} (församlingens övriga event, Kyrkans hus-stapeln #298)`, 'ort-centroid');
        } else if (!hit) {
            // Ingen ort att gå på: hellre utan punkt än i en annan landsände.
            unplaced++;
            console.log(`  ∅  ${(r.hostName || '').padEnd(30)} | ${r.locationName} — ingen ort, tas av kartan`);
            if (APPLY) {
                sqlite.prepare('UPDATE link_events SET lat = NULL, lng = NULL, geoPrecision = NULL, geocodedQuery = ? WHERE url = ?')
                    .run(`${r.locationName} (Kyrkans hus utan ort, #298)`, r.url);
                if (db && r.firestoreId) {
                    try { await db.collection('linkEvents').doc(r.firestoreId).update(stamped({ lat: null, lng: null, geoPrecision: null })); }
                    catch (e: any) { if (e?.code !== 5) console.error(`  ❌ Firestore ${r.url.slice(0, 60)}: ${e?.message}`); }
                }
            }
        } else kept++;
    }
    console.log(`Kyrkans hus: ${church.length} event, ${moved} flyttade, ${unplaced} utan ort, ${kept} kvar i Uppsala`);

    // 2. Göta bibliotek (Borås).
    const gota = sqlite.prepare(`
        SELECT url, firestoreId, title, hostName, locationName, lat, lng FROM link_events
        WHERE time >= ? AND url LIKE 'https://knallebiblioteken.se/%' AND locationName = 'Göta bibliotek'
          AND lat BETWEEN 58.0 AND 58.2
    `).all(now) as Row[];
    for (const r of gota) await move(r, BORAS_GOTA[0], BORAS_GOTA[1], 'Göta bibliotek, Borås (#298)', BORAS_GOTA[2]);
    console.log(`Göta bibliotek: ${gota.length} event ${APPLY ? 'flyttade' : 'skulle flyttas'} till Borås`);
    if (!APPLY) console.log('\nDry-run — inget skrivet.');
}

main().then(() => process.exit(0)).catch((e) => { console.error(e); process.exit(1); });
