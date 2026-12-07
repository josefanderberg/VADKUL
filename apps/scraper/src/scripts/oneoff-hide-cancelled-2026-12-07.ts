/**
 * oneoff-hide-cancelled-2026-12-07.ts — dölj kommande event som källan själv
 * har ställt in men som visas som aktiva (#353, granskningen 7/12 2026).
 *
 * Tre grupper:
 *   1. Titeln säger "inställt/inställd/cancelled" var som helst, inte bara
 *      först eller sist med skiljetecken som isCancelledTitle kräver:
 *      "INSTÄLLT Kristen djupmeditation", "Kyrkis INSTÄLLT", "Stickcafé
 *      14-15.30 INSTÄLLT". 46 event 7/12, 42 av dem Svenska kyrkan. Listan är
 *      läst rad för rad innan körningen; regeln här är för bred för att gå
 *      obevakad i nattkedjan ("Föreläsning om inställda tåg").
 *   2. Titeln säger att tillfället utgår eller har fått ett annat datum, och
 *      eventet står kvar på det gamla (MOVED_AWAY).
 *   3. Sidan säger inställt eller är borttagen, men titeln säger inget
 *      (SOURCE_SAYS_CANCELLED): Christer Sjögren i De Geerhallen 12/12.
 *
 * Torrkörningen skriver ut varje rad. Läs listan innan --apply.
 *
 *   npx ts-node src/scripts/oneoff-hide-cancelled-2026-12-07.ts            # dry-run
 *   npx ts-node src/scripts/oneoff-hide-cancelled-2026-12-07.ts --apply
 */
import { db } from '../config/firebase';
import { sqlite } from '../utils/sqliteHelper';
import { hideCancelledEvent } from '../utils/dbHelper';

const APPLY = process.argv.includes('--apply');

/** Inställt-ordet var som helst i titeln. SQLite:s lower() rör inte Ä, därför i JS. */
const CANCELLED_ANYWHERE = /inst[äa]ll(?:d|t|da)(?![a-zåäö])|cancell?ed/i;

/** Tillfället utgår eller har flyttats till en annan dag; posten står på den gamla. */
const MOVED_AWAY = [
    'https://pro.se/distrikt/stockholm/kommun/stockholm/pro-vallingby-spanga/vara-aktiviteter/aktivitet?id=251436', // "Julfesten har nytt datum: 16 december" (står 9/12)
    'https://www.svenskakyrkan.se/kalender?event=a063798773ba4e81a1f4d87aa869969e', // "Himmel och Pannkaka flyttad till nästa torsdag 17 december" (står 10/12)
    'https://www.svenskakyrkan.se/kalender?event=a0cb53b39f3246f8ac4a993927dc7500', // "Fika i parken utgår och flyttas till 26/12" (står 24/12)
    'https://www.svenskakyrkan.se/kalender?event=f644d3f5181941aa93c3381299016fe2', // "Fika i parken utgår och flyttas till 1/1 2027" (står 31/12)
];

/** Kontrollerat mot källsidan 7/12: "Konserten är inställd" resp. 404. */
const SOURCE_SAYS_CANCELLED = [
    'https://louisdegeer.se/evenemang/christer-sjogren-son/',
    'https://visit.norrkoping.se/se-och-gora/evenemangskalender/evenemang-december-2026/christer-sjogren--norrkopings-symfoniorkester',
];

type Row = { url: string; title: string; time: string; hostName: string | null };

async function main() {
    console.log(APPLY ? '🔧 APPLY' : '🔍 DRY-RUN (kör med --apply för att dölja)');
    // Utan Firestore hade bara spegeln ändrats, och nästa synk hade visat eventen igen.
    if (APPLY && !db) throw new Error('Firestore saknas (service-account.json) — inget döljs');
    const upcoming = sqlite.prepare("SELECT url, title, time, hostName FROM link_events WHERE hidden = 0 AND status = 'published' AND time >= ? ORDER BY time")
        .all(new Date().toISOString()) as Row[];
    const byUrl = new Map(upcoming.map((r) => [r.url, r]));
    const groups: [string, Row[]][] = [
        ['inställt i titeln', upcoming.filter((r) => CANCELLED_ANYWHERE.test(r.title))],
        ['utgår eller flyttat', MOVED_AWAY.map((u) => byUrl.get(u)).filter((r): r is Row => !!r)],
        ['inställt hos källan', SOURCE_SAYS_CANCELLED.map((u) => byUrl.get(u)).filter((r): r is Row => !!r)],
    ];
    const hits = new Map<string, Row>();
    for (const [label, rows] of groups) {
        console.log(`\n${label}: ${rows.length}`);
        for (const r of rows) {
            console.log(`  ${r.time.slice(0, 10)} ${r.title.slice(0, 70).padEnd(70)} ${r.hostName ?? ''}`);
            hits.set(r.url, r);
        }
    }
    console.log(`\n${hits.size} event ${APPLY ? 'döljs' : 'skulle döljas'}`);
    if (!APPLY) return;
    let hidden = 0;
    for (const url of hits.keys()) if (await hideCancelledEvent(url)) hidden++;
    console.log(`✅ ${hidden} dolda`);
}

main().then(() => process.exit(0)).catch((e) => { console.error(e); process.exit(1); });
