/**
 * oneoff-hide-korpen-league-matches.ts — dölj Korpens seriematcher som redan
 * ligger i spegeln (ägarbeslut 29/11 2026, #298: "behåll bara de öppna passen").
 *
 * Korpen-motorn släpper inte längre in matcher (isLeagueMatch). Det här tar de
 * sparade: per förening hämtas passen ur Zoezi för samma dagar som de sparade
 * eventen, och ett event döljs bara om dess pass i API:t är en match (inget
 * platsantal, ingen kurs, "Lag A - Lag B"). Pass som inte längre finns i API:t
 * rörs inte. Dry-run utan --apply.
 */
import { db } from '../config/firebase';
import { stamped } from '../utils/firestoreStamp';
import { sqlite, setHidden } from '../utils/sqliteHelper';
import { isLeagueMatch } from '../scrapers/korpen';

const APPLY = process.argv.includes('--apply');

async function main() {
    console.log(APPLY ? '🔧 APPLY' : '🔍 DRY-RUN (kör med --apply för att dölja)');
    const rows = sqlite.prepare(`SELECT url, firestoreId, title, hostName, time FROM link_events
        WHERE hidden = 0 AND time >= ? AND url LIKE 'https://%.zoezi.se/schema#pass-%'`).all(new Date().toISOString()) as
        { url: string; firestoreId: string | null; title: string; hostName: string | null; time: string }[];
    const bySlug = new Map<string, typeof rows>();
    for (const r of rows) {
        const slug = r.url.match(/^https:\/\/([^.]+)\.zoezi\.se/)![1];
        bySlug.set(slug, [...(bySlug.get(slug) ?? []), r]);
    }
    const day = (iso: string) => iso.slice(0, 10);
    const toHide: typeof rows = [];
    let unknown = 0;
    for (const [slug, list] of bySlug) {
        const from = day(new Date(Date.now() - 864e5).toISOString());
        const to = day(new Date(Math.max(...list.map((r) => new Date(r.time).getTime())) + 864e5).toISOString());
        let workouts: any[] = [];
        try {
            const res = await fetch(`https://${slug}.zoezi.se/api/public/workout/get/all?fromDate=${from}&toDate=${to}`,
                { headers: { 'User-Agent': 'VadKul/1.0 (+https://vadkul.se)' } });
            const j = await res.json();
            workouts = Array.isArray(j) ? j : (j?.workouts ?? []);
        } catch (e) { console.log(`  ⚠️ ${slug}: ${(e as Error).message}`); continue; }
        const matchIds = new Set(workouts.filter((w) => isLeagueMatch(w)).map((w) => String(w.id)));
        const known = new Set(workouts.map((w) => String(w.id)));
        let n = 0;
        for (const r of list) {
            const id = r.url.split('#pass-')[1];
            if (!known.has(id)) { unknown++; continue; }
            if (matchIds.has(id)) { toHide.push(r); n++; }
        }
        console.log(`  ${slug.padEnd(24)} ${String(n).padStart(4)} matcher av ${list.length} sparade`);
    }
    console.log(`\n${toHide.length} seriematcher ${APPLY ? 'döljs' : 'skulle döljas'} (${unknown} sparade pass finns inte längre i API:t och rörs inte)`);
    console.log('Exempel:', toHide.slice(0, 6).map((r) => r.title).join(' | '));
    if (!APPLY) return;
    for (const r of toHide) {
        setHidden(r.url, true);
        if (db && r.firestoreId) {
            try { await db.collection('linkEvents').doc(r.firestoreId).update(stamped({ hidden: true })); }
            catch (e: any) { if (e?.code !== 5) console.error(`  ❌ Firestore ${r.url.slice(0, 60)}: ${e?.message}`); }
        }
    }
    console.log('✅ klart');
}

main().then(() => process.exit(0)).catch((e) => { console.error(e); process.exit(1); });
