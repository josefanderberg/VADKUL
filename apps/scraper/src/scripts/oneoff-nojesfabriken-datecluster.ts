/**
 * oneoff-nojesfabriken-datecluster.ts — städa Nöjesfabrikens datumkluster
 * (#354, 7/12 2026).
 *
 * Sitemapen bär hela arkivet sedan 2023, och varje sida har ett bildspel med
 * husets nästa konsert ("Stora Scen 11 dec"). Det lästes som eventets datum:
 * 66 gamla sidor (Luke Elliot från augusti 2023, "Solmässan i Karlstad 2024",
 * Valborg) stod som kommande event fredag 11 december. Källan läser nu sidans
 * eget datumfält och hoppar över sidor som säger "Evenemanget har redan ägt
 * rum", men sparade event rättas först när just deras sida hämtas om, och
 * taket på 120 sidor per körning räcker inte till hela klustret.
 *
 * Varje kommande synligt Nöjesfabriken-event prövas mot sin egen sida, med
 * källans mönster ur registret (ett anrop var 1,5 s):
 *   - sidan är borta, säger att eventet har ägt rum, eller har ett eget
 *     datum som passerat: eventet döljs,
 *   - sidans eget datum är en annan kommande dag än den sparade: dagen rättas,
 *   - sidan saknar datumfält: lämnas, och skrivs ut.
 *
 *   npx ts-node src/scripts/oneoff-nojesfabriken-datecluster.ts            # dry-run
 *   npx ts-node src/scripts/oneoff-nojesfabriken-datecluster.ts --apply
 */
import { db } from '../config/firebase';
import { sqlite } from '../utils/sqliteHelper';
import { hideCancelledEvent, refreshEventTime } from '../utils/dbHelper';
import { SOURCES } from '../sources/registry';
import { isCancelledPage, dateFromDetailSelector } from '../sources/engines/sitemap';

const APPLY = process.argv.includes('--apply');
const HEADERS = {
    'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
    'Accept': 'text/html,application/xhtml+xml',
    'Accept-Language': 'sv-SE,sv;q=0.9,en;q=0.8',
};
const day = (d: Date) => d.toLocaleDateString('sv-SE');

async function main() {
    console.log(APPLY ? '🔧 APPLY' : '🔍 DRY-RUN (kör med --apply för att skriva)');
    // Utan Firestore hade bara spegeln ändrats, och nästa synk hade visat eventen igen.
    if (APPLY && !db) throw new Error('Firestore saknas (service-account.json) — inget skrivs');
    const config = SOURCES.find((s) => s.id === 'nojesfabriken')?.config as { detailCancelled?: RegExp; detailDateSelector?: string } | undefined;
    if (!config?.detailCancelled || !config.detailDateSelector) throw new Error('nojesfabriken saknar detailCancelled/detailDateSelector i registret');

    const rows = sqlite.prepare("SELECT url, title, time FROM link_events WHERE hidden = 0 AND status = 'published' AND time >= ? AND url LIKE 'https://www.nojesfabriken.se/event/%' ORDER BY time")
        .all(new Date().toISOString()) as { url: string; title: string; time: string }[];
    console.log(`${rows.length} kommande synliga Nöjesfabriken-event kontrolleras`);

    const startOfToday = new Date(); startOfToday.setHours(0, 0, 0, 0);
    const hide: typeof rows = [];
    const move: { url: string; title: string; from: string; date: Date; hasTime: boolean }[] = [];
    let ok = 0, noDate = 0, failed = 0;
    for (const r of rows) {
        const label = `${day(new Date(r.time))} ${r.title.slice(0, 48).padEnd(48)}`;
        try {
            const res = await fetch(r.url, { headers: HEADERS });
            if (res.status === 404 || res.status === 410) {
                hide.push(r);
                console.log(`  [borta ${res.status}]   ${label}`);
            } else if (!res.ok) {
                failed++;
                console.log(`  ⚠️  HTTP ${res.status} ${r.url}`);
            } else {
                const html = await res.text();
                const own = dateFromDetailSelector(html, config.detailDateSelector);
                if (isCancelledPage(html, config.detailCancelled)) {
                    hide.push(r);
                    console.log(`  [har ägt rum]   ${label}`);
                } else if (own && own.date < startOfToday) {
                    // Sidans eget datum har passerat men sidan saknar markeringen.
                    hide.push(r);
                    console.log(`  [passerat ${day(own.date)}] ${label}`);
                } else if (!own) {
                    noDate++;
                    console.log(`  [inget datum]   ${label} ${r.url}`);
                } else if (day(own.date) !== day(new Date(r.time))) {
                    move.push({ url: r.url, title: r.title, from: day(new Date(r.time)), date: own.date, hasTime: own.hasTime });
                    console.log(`  [fel dag]       ${label} → ${day(own.date)}`);
                } else ok++;
            }
        } catch (e) {
            failed++;
            console.log(`  ⚠️  ${(e as Error).message} ${r.url}`);
        }
        await new Promise((done) => setTimeout(done, 1500));
    }
    console.log(`\n${hide.length} ${APPLY ? 'döljs' : 'skulle döljas'}, ${move.length} ${APPLY ? 'får rätt dag' : 'skulle få rätt dag'}, ${ok} stod rätt, ${noDate} utan datumfält${failed > 0 ? `, ${failed} sidor gick inte att hämta` : ''}`);
    if (!APPLY) return;
    let hidden = 0, moved = 0;
    for (const r of hide) if (await hideCancelledEvent(r.url)) hidden++;
    for (const m of move) if (await refreshEventTime(m.url, m.date, m.hasTime)) moved++;
    console.log(`✅ ${hidden} dolda, ${moved} flyttade till rätt dag`);
}

main().then(() => process.exit(0)).catch((e) => { console.error(e); process.exit(1); });
