#!/usr/bin/env ts-node
/**
 * OMSLAGENS MINIATYRER (#316, 1/12 2026): lägg en 96 px-miniatyr bredvid
 * varje omslag som ett kommande event pekar på och som saknar en
 * (`<sha1>.png` -> `<sha1>-t96.jpg`, se utils/coverThumb).
 *
 * Nya uppladdningar får miniatyren direkt (storageHelper.uploadEventImage).
 * Det här skriptet fyller i resten: allt som låg i bucketen före 1/12 2026
 * och det som föll vid uppladdningen. Idempotent - körs i nattkedjan efter
 * slutaggregatet och gör då bara det som tillkommit.
 *
 * Läser SQLite-spegeln (aldrig Firestore) och listar bucketens namn en gång
 * (~100 anrop, runt en minut). Varje ny miniatyr kostar ett original ner (~110 kB egress)
 * och en uppladdning på ~3 kB. Första körningen (~18 000 omslag) drar
 * alltså runt 2 GB egress en gång, ungefär 2 kr.
 *
 * Kör (sips krävs, alltså macOS - minin):
 *   npx ts-node src/scripts/cover-thumbs.ts                       # torrkörning: räknar
 *   npx ts-node src/scripts/cover-thumbs.ts --apply [--limit=N] [--concurrency=6] [--days-back=1]
 */

import path from 'path';
import Database from 'better-sqlite3';
import { bucket } from '../config/firebase';
import { coverPathFromUrl, coverThumbPath } from '../utils/coverThumb';
import { uploadCoverThumb } from '../utils/storageHelper';

const APPLY = process.argv.includes('--apply');
const arg = (n: string, d: number) => {
    const hit = process.argv.find((a) => a.startsWith(`--${n}=`));
    return hit ? parseInt(hit.split('=')[1], 10) : d;
};
const LIMIT = arg('limit', Infinity);
const CONCURRENCY = arg('concurrency', 6);
const DAYS_BACK = arg('days-back', 1);

async function main() {
    if (!bucket) { console.error('❌ Storage ej initialiserad.'); process.exit(1); }
    if (APPLY && process.platform !== 'darwin') {
        console.error('❌ Miniatyrerna görs med sips, som bara finns på macOS.');
        process.exit(1);
    }

    // 1. Omslagen som kommande (och pågående) synliga event pekar på.
    const sqlite = new Database(path.resolve(__dirname, '../../events.db'), { readonly: true });
    const since = new Date(Date.now() - DAYS_BACK * 86400000).toISOString();
    const rows = sqlite.prepare(`
        SELECT DISTINCT coverImage FROM link_events
        WHERE coverImage LIKE 'https://storage.googleapis.com/%'
          AND (hidden IS NULL OR hidden = 0)
          AND (time >= ? OR (endDate IS NOT NULL AND endDate >= ?))
    `).all(since, since) as { coverImage: string }[];
    sqlite.close();

    const wanted = new Map<string, string>(); // original -> miniatyr
    for (const r of rows) {
        const orig = coverPathFromUrl(r.coverImage);
        const thumb = orig ? coverThumbPath(orig) : null;
        if (orig && thumb) wanted.set(orig, thumb);
    }

    // 2. Vad som redan finns i bucketen (en listning, inga exists()-anrop per bild).
    const existing = new Set<string>();
    let pageToken: string | undefined;
    do {
        const [files, next] = await (bucket as any).getFiles({
            prefix: 'scraped-events/', maxResults: 1000, pageToken, autoPaginate: false,
            // Bara namnen: hela metadatan gjorde listningen ~4 min, så här ~1 min (99 000 objekt 1/12).
            fields: 'items(name),nextPageToken',
        });
        for (const f of files) existing.add(f.name);
        pageToken = next?.pageToken;
    } while (pageToken);

    let haveThumb = 0, missingOriginal = 0;
    const missing: [string, string][] = [];
    for (const [orig, thumb] of wanted) {
        if (existing.has(thumb)) haveThumb++;
        else if (!existing.has(orig)) missingOriginal++;
        else missing.push([orig, thumb]);
    }
    const todo = missing.slice(0, Number.isFinite(LIMIT) ? LIMIT : undefined);

    console.log(`Omslag på kommande event: ${wanted.size} (sedan ${since.slice(0, 10)})`);
    console.log(`  har redan miniatyr:           ${haveThumb}`);
    console.log(`  originalet saknas i bucketen: ${missingOriginal}`);
    console.log(`  saknar miniatyr:              ${missing.length}${todo.length < missing.length ? ` (gör ${todo.length}, --limit)` : ''}`);
    if (!APPLY) {
        console.log(`\n(torrkörning - kör med --apply för att skapa dem, ~${(todo.length * 0.11 / 1000).toFixed(1)} GB ner)`);
        process.exit(0);
    }

    // 3. Ladda ner originalet, gör miniatyren, lägg upp den.
    let made = 0, failed = 0, downBytes = 0, next = 0;
    const started = Date.now();
    await Promise.all(Array.from({ length: CONCURRENCY }, async () => {
        while (true) {
            const i = next++;
            if (i >= todo.length) break;
            const [orig] = todo[i];
            try {
                const [buf] = await bucket!.file(orig).download();
                downBytes += buf.length;
                if (await uploadCoverThumb(orig, buf)) made++;
                else failed++;
            } catch (e) {
                failed++;
                console.error(`  ❌ ${orig}: ${(e as Error).message}`);
            }
            const done = made + failed;
            if (done % 500 === 0) {
                console.log(`  ${done}/${todo.length} (${made} gjorda, ${failed} fel, ${Math.round((Date.now() - started) / 1000)} s)`);
            }
        }
    }));

    console.log(`\n=== Sammanfattning ===`);
    console.log(`  Miniatyrer gjorda: ${made}`);
    console.log(`  Misslyckade:       ${failed}`);
    console.log(`  Original ner:      ${(downBytes / 1e6).toFixed(1)} MB`);
    process.exit(0);
}

main().catch((e) => { console.error('Fatal:', e); process.exit(1); });
