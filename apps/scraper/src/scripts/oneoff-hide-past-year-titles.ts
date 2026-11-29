/**
 * oneoff-hide-past-year-titles.ts — dölj kommande event vars titel anger ett
 * tidigare år än eventets datum, och inställda med "INSTÄLLD:"/"CANCELLED:" i
 * titeln (#298, 29/11 2026).
 *
 * Sidan gäller ett passerat event vars datum saknar år och gissades framåt:
 * Trädgår'ns "JULSHOW 2025" på 3/12 2026, Stora Teaterns "Rytmus Jul 2024",
 * "Melodifestivalen 2026" i februari 2027, Dansens Hus program från 2023.
 * Runnern släpper inte in nya sådana (titleNamesEarlierYear); det här tar de
 * som redan finns. Granska listan i dry-run först.
 *
 *   npx ts-node src/scripts/oneoff-hide-past-year-titles.ts            # dry-run
 *   npx ts-node src/scripts/oneoff-hide-past-year-titles.ts --apply
 *   ... --keep=<url-del>,<url-del>   # undanta granskade riktiga event
 *   ... --also=<url-del>,<url-del>   # granskade spökevent som regeln släpper
 */
import { db } from '../config/firebase';
import { stamped } from '../utils/firestoreStamp';
import { sqlite, setHidden } from '../utils/sqliteHelper';
import { titleNamesEarlierYear, isCancelledTitle } from '../utils/normalizeEvent';

const APPLY = process.argv.includes('--apply');
const KEEP = (process.argv.find((a) => a.startsWith('--keep='))?.slice(7) ?? '').split(',').filter(Boolean);
/** Granskade spökevent som regeln släpper (året före, januari–mars) eller som är äldre än fem år. */
const ALSO = (process.argv.find((a) => a.startsWith('--also='))?.slice(7) ?? '').split(',').filter(Boolean);

async function main() {
    console.log(APPLY ? '🔧 APPLY' : '🔍 DRY-RUN (kör med --apply för att dölja)');
    const rows = sqlite.prepare('SELECT url, firestoreId, title, time, hostName FROM link_events WHERE hidden = 0 AND time >= ?')
        .all(new Date().toISOString()) as { url: string; firestoreId: string | null; title: string; time: string; hostName: string | null }[];
    const hits = rows.filter((r) => !KEEP.some((k) => r.url.includes(k)))
        .map((r) => ({ r, why: isCancelledTitle(r.title) ? 'inställt' : titleNamesEarlierYear(r.title, new Date(r.time)) ? 'tidigare år'
            : ALSO.some((k) => r.url.includes(k)) ? 'granskat' : '' }))
        .filter((x) => x.why);
    for (const { r, why } of hits) console.log(`  [${why}] ${r.time.slice(0, 10)} ${(r.hostName ?? '').padEnd(24).slice(0, 24)} ${r.title.slice(0, 60)}`);
    console.log(`\n${hits.length} event ${APPLY ? 'döljs' : 'skulle döljas'}`);
    if (!APPLY) return;
    for (const { r } of hits) {
        setHidden(r.url, true);
        if (db && r.firestoreId) {
            try { await db.collection('linkEvents').doc(r.firestoreId).update(stamped({ hidden: true })); }
            catch (e: any) { if (e?.code !== 5) console.error(`  ❌ Firestore ${r.url.slice(0, 60)}: ${e?.message}`); }
        }
    }
    console.log('✅ klart');
}

main().then(() => process.exit(0)).catch((e) => { console.error(e); process.exit(1); });
