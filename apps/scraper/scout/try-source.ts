/**
 * try-source — kör EN motor med en fristående config, utan registret och utan att skriva något.
 *
 *   npx ts-node scout/try-source.ts <motor> <config.js> [--days=30] [--rows=15] [--db]
 *
 * <config.js> är en CommonJS-fil: `module.exports = { urls: [...], defaultCity: 'X' }`
 * (en fil, så att RegExp i urlPatterns går att skriva som de står i registret).
 *
 * Skriver ut det man behöver för att släppa en källa (#300): antal, hur många som
 * ligger i fönstret, spridning per vecka (gaten mot datumkluster), andel med lokal,
 * dubbla adresser, motorns egna varningar och ett urval rader.
 */
import path from 'path';
import type { Engine, EngineContext, RawEvent } from '../src/sources/types';

// Provkörningen ska inte lämna spår. Sitemap-motorns minnen (borta-minnet och
// datumminnet) skriver till sync_meta i spegeln, så verktyget kör mot en tom
// databas i minnet. --db kör mot den riktiga spegeln (då gäller minnena också).
if (!process.argv.includes('--db') && !process.env.SCRAPER_SQLITE_PATH) process.env.SCRAPER_SQLITE_PATH = ':memory:';
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { ENGINES } = require('../src/sources') as { ENGINES: Record<string, Engine> };

function arg(name: string, def: number): number {
    const a = process.argv.find((x) => x.startsWith(`--${name}=`));
    return a ? parseInt(a.split('=')[1], 10) : def;
}

async function main() {
    const [engineName, configPath] = process.argv.slice(2).filter((a) => !a.startsWith('--'));
    if (!engineName || !configPath) {
        console.error('Användning: npx ts-node scout/try-source.ts <motor> <config.js> [--days=30] [--rows=15]');
        console.error('Motorer: ' + Object.keys(ENGINES).join(', '));
        process.exit(2);
    }
    const engine = ENGINES[engineName];
    if (!engine) { console.error(`Okänd motor: ${engineName}. Finns: ${Object.keys(ENGINES).join(', ')}`); process.exit(2); }
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const config = require(path.resolve(configPath));
    const days = arg('days', 30);
    const rows = arg('rows', 15);

    const windowStart = new Date(); windowStart.setHours(0, 0, 0, 0);
    const windowEnd = new Date(windowStart.getTime() + days * 864e5);
    const warnings: string[] = [];
    const ctx: EngineContext = {
        windowStart, windowEnd,
        log: (m) => console.log(`  [log] ${m}`),
        warn: (m) => { warnings.push(m); console.log(`  [VARNING] ${m}`); },
        isKnownUrl: async () => false,
        refreshKnown: false,
    };

    const t0 = Date.now();
    let events: RawEvent[];
    try { events = await engine(config, ctx); }
    catch (e) { console.log(`MOTORN KASTADE: ${(e as Error).message}`); process.exit(1); }

    const valid = events.filter((e) => e.startDate instanceof Date && !isNaN(e.startDate.getTime()));
    const inWin = valid.filter((e) => e.startDate >= windowStart && e.startDate < windowEnd);
    const past = valid.filter((e) => e.startDate < windowStart).length;
    const later = valid.filter((e) => e.startDate >= windowEnd).length;
    const urls = new Map<string, number>();
    for (const e of events) urls.set(e.url, (urls.get(e.url) || 0) + 1);
    const dupUrls = [...urls.values()].filter((n) => n > 1).length;
    const withVenue = inWin.filter((e) => (e.venueName || '').trim()).length;
    const withTime = inWin.filter((e) => e.hasSpecificTime !== false).length;
    const byDay = new Map<string, number>();
    for (const e of inWin) { const d = e.startDate.toISOString().slice(0, 10); byDay.set(d, (byDay.get(d) || 0) + 1); }
    const topDay = [...byDay.entries()].sort((a, b) => b[1] - a[1])[0];
    const byWeek = new Map<number, number>();
    for (const e of inWin) { const w = Math.floor((e.startDate.getTime() - windowStart.getTime()) / (7 * 864e5)); byWeek.set(w, (byWeek.get(w) || 0) + 1); }

    console.log('\n──────── RESULTAT ────────');
    console.log(`motor ${engineName}, ${((Date.now() - t0) / 1000).toFixed(1)} s`);
    console.log(`event från motorn: ${events.length} (giltigt datum ${valid.length})`);
    console.log(`i fönstret (${days} d): ${inWin.length} | passerade: ${past} | bortom fönstret: ${later}`);
    console.log(`unika adresser: ${urls.size} | adresser som förekommer flera gånger: ${dupUrls}`);
    console.log(`med lokal: ${withVenue}/${inWin.length} | med klockslag: ${withTime}/${inWin.length}`);
    console.log(`dagar med event: ${byDay.size} | största dag: ${topDay ? `${topDay[0]} (${topDay[1]} st, ${Math.round(100 * topDay[1] / Math.max(1, inWin.length))} %)` : '-'}`);
    console.log(`per vecka: ${[...byWeek.entries()].sort((a, b) => a[0] - b[0]).map(([w, n]) => `v${w + 1}:${n}`).join(' ')}`);
    if (warnings.length) console.log(`VARNINGAR: ${warnings.length}`);
    console.log('urval:');
    const step = Math.max(1, Math.floor(inWin.length / rows));
    const sorted = [...inWin].sort((a, b) => a.startDate.getTime() - b.startDate.getTime());
    for (let i = 0; i < sorted.length && i / step < rows; i += step) {
        const e = sorted[i];
        console.log(`  ${e.startDate.toISOString().slice(0, 16)} | ${(e.title || '').slice(0, 55).padEnd(55)} | ${(e.venueName || '-').slice(0, 28).padEnd(28)} | ${e.url.slice(0, 90)}`);
    }
    process.exit(0);
}

main();
