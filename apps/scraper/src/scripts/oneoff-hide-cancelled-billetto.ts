/**
 * oneoff-hide-cancelled-billetto.ts — dölj kommande Billetto-event som är
 * inställda hos Billetto (#352, 7/12 2026).
 *
 * En inställd annons ligger kvar i Billettos sitemap men tappar sin
 * Event-JSON-LD. Motorn läste då sidtexten som ett aktivt event: sex inställda
 * konserter visades, och tre av dem låg 180–500 km fel ("Julkonsert i
 * luciatid" i Göteborg stod i Växjö). Motorn släpper inte in nya sådana
 * (detailCancelled), och runnern döljer sparade event när sidan hämtas om —
 * men kända adresser hämtas bara om vid full-refresh. Det här tar dem som
 * ligger ute nu, och går att köra igen när som helst.
 *
 * Sidan hämtas för varje kommande, synligt Billetto-event (ett anrop var
 * 1,2 s) och prövas mot källans eget mönster ur registret.
 *
 *   npx ts-node src/scripts/oneoff-hide-cancelled-billetto.ts            # dry-run
 *   npx ts-node src/scripts/oneoff-hide-cancelled-billetto.ts --apply
 */
import { db } from '../config/firebase';
import { sqlite } from '../utils/sqliteHelper';
import { hideCancelledEvent } from '../utils/dbHelper';
import { SOURCES } from '../sources/registry';
import { isCancelledPage } from '../sources/engines/sitemap';

const APPLY = process.argv.includes('--apply');
const HEADERS = {
    'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
    'Accept': 'text/html,application/xhtml+xml',
    'Accept-Language': 'sv-SE,sv;q=0.9,en;q=0.8',
};

async function main() {
    console.log(APPLY ? '🔧 APPLY' : '🔍 DRY-RUN (kör med --apply för att dölja)');
    // Utan Firestore hade bara spegeln ändrats, och nästa synk hade visat eventen igen.
    if (APPLY && !db) throw new Error('Firestore saknas (service-account.json) — inget döljs');
    const marker = (SOURCES.find((s) => s.id === 'billetto')?.config as { detailCancelled?: RegExp } | undefined)?.detailCancelled;
    if (!marker) throw new Error('billetto saknar detailCancelled i registret');
    const rows = sqlite.prepare("SELECT url, title, time, locationName FROM link_events WHERE hidden = 0 AND time >= ? AND url LIKE 'https://billetto.se/%' ORDER BY time")
        .all(new Date().toISOString()) as { url: string; title: string; time: string; locationName: string | null }[];
    console.log(`${rows.length} kommande synliga Billetto-event kontrolleras`);
    const hits: typeof rows = [];
    let failed = 0;
    for (const r of rows) {
        try {
            const res = await fetch(r.url, { headers: HEADERS });
            if (!res.ok) { failed++; console.log(`  ⚠️  HTTP ${res.status} ${r.url}`); }
            else if (isCancelledPage(await res.text(), marker)) {
                hits.push(r);
                console.log(`  [inställt] ${r.time.slice(0, 10)} ${r.title.slice(0, 50).padEnd(50)} ${r.locationName ?? ''}`);
            }
        } catch (e) {
            failed++;
            console.log(`  ⚠️  ${(e as Error).message} ${r.url}`);
        }
        await new Promise((done) => setTimeout(done, 1200));
    }
    console.log(`\n${hits.length} inställda ${APPLY ? 'döljs' : 'skulle döljas'}${failed > 0 ? `, ${failed} sidor gick inte att hämta` : ''}`);
    if (!APPLY) return;
    let hidden = 0;
    for (const r of hits) if (await hideCancelledEvent(r.url)) hidden++;
    console.log(`✅ ${hidden} dolda`);
}

main().then(() => process.exit(0)).catch((e) => { console.error(e); process.exit(1); });
