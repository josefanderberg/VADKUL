/**
 * Bygger bildfilen för matställena (#328, del av #232):
 * apps/web/public/skyltbilder.json ur OSM (Overpass) och ställenas egna sajter.
 * Körs av nattkedjan (run-daily.sh) på tisdagar, eller när filen saknas.
 *
 *   npm run skyltbilder                                   # hämta och skriv
 *   npm run skyltbilder -- --dry                          # hämta och räkna, skriv inget
 *   npm run skyltbilder -- --bbox=56.83,14.70,56.92,14.90 # provkör en ruta (Växjö), skriver aldrig
 *
 * Ett halvt svar (för få kandidater eller bilder) skriver aldrig över filen.
 * Ett ställe som ber oss ta bort sin bild läggs i apps/scraper/skyltbilder-sparr.json.
 * Data © OpenStreetMap-bidragsgivare (ODbL).
 */
import * as fs from 'fs';
import * as path from 'path';
import {
    extraheraOgImage,
    fotoTyp,
    parseKandidater,
    sidanArStallets,
    skyltbildQuery,
    SKYLTBILD_MIN_BILDER,
    SKYLTBILD_MIN_KANDIDATER,
    tillSkyltbildFil,
    utanDeladeSajter,
    valjBilder,
    type Kandidat,
    type Sparrlista,
    type Traff,
} from '../utils/skyltbilder';

const OUT = path.resolve(__dirname, '../../../web/public/skyltbilder.json');
const SPARR = path.resolve(__dirname, '../../skyltbilder-sparr.json');
const ENDPOINTS = [
    'https://overpass-api.de/api/interpreter',
    'https://overpass.kumi.systems/api/interpreter',
];
// Samma UA som pipelinens källor: WAF:er spärrar Mozilla-UA från node (pipeline-skillen).
const UA = 'VadKul/1.0 (+https://vadkul.se)';
/** Delningsbilden står i <head>. Mer än så här läses aldrig av en sida. */
const MAX_HTML_BYTES = 400_000;
/** Större bilder än så här är för tunga att hotlänka till en mobil. */
const MAX_BILD_BYTES = 5_000_000;

function arg(namn: string): string | undefined {
    const pre = `--${namn}=`;
    return process.argv.find(a => a.startsWith(pre))?.slice(pre.length);
}

function läsSpärr(): Sparrlista {
    try {
        return JSON.parse(fs.readFileSync(SPARR, 'utf-8')) as Sparrlista;
    } catch {
        return {};
    }
}

const vänta = (ms: number) => new Promise(r => setTimeout(r, ms));

/** De publika Overpass-servrarna är ofta fulla (1/12 2026): två varv med paus. */
async function fetchOverpass(query: string): Promise<unknown> {
    let lastError: unknown;
    for (const paus of [0, 60_000]) {
        if (paus) {
            console.warn(`Overpass svarade inte, försöker igen om ${paus / 1000} s`);
            await vänta(paus);
        }
        for (const url of ENDPOINTS) {
            try {
                const res = await fetch(url, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': 'vadkul.se skyltbilder (hej@vadkul.se)' },
                    body: 'data=' + encodeURIComponent(query),
                    signal: AbortSignal.timeout(330_000),
                });
                if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
                return await res.json();
            } catch (err) {
                lastError = err;
                console.warn(`⚠️ Skyltbilder: ${url} svarade inte (${err instanceof Error ? err.message : err})`);
            }
        }
    }
    throw lastError;
}

/** Sidans början (till och med </head>) och adressen efter omdirigeringar. */
async function hämtaSida(url: string): Promise<{ html: string; slutUrl: string } | null> {
    try {
        const res = await fetch(url, {
            headers: { 'User-Agent': UA, Accept: 'text/html,application/xhtml+xml' },
            redirect: 'follow',
            signal: AbortSignal.timeout(12_000),
        });
        if (!res.ok || !(res.headers.get('content-type') ?? '').includes('html') || !res.body) {
            await res.body?.cancel().catch(() => {});
            return null;
        }
        const reader = res.body.getReader();
        const dekoder = new TextDecoder('utf-8');
        let html = '';
        let bytes = 0;
        while (bytes < MAX_HTML_BYTES) {
            const { done, value } = await reader.read();
            if (done) break;
            bytes += value.byteLength;
            html += dekoder.decode(value, { stream: true });
            if (/<\/head>/i.test(html)) break;
        }
        await reader.cancel().catch(() => {});
        return { html, slutUrl: res.url || url };
    } catch {
        return null;
    }
}

function ärBild(res: Response): boolean {
    if (!fotoTyp(res.headers.get('content-type'))) return false;
    const längd = Number(res.headers.get('content-length') ?? '');
    return !(Number.isFinite(längd) && längd > MAX_BILD_BYTES);
}

/** Bilden finns och är en bild: HEAD, och en GET på första biten där HEAD inte tillåts. */
async function bildFinns(bild: string): Promise<boolean> {
    const headers = { 'User-Agent': UA, Accept: 'image/*' };
    try {
        const head = await fetch(bild, { method: 'HEAD', headers, redirect: 'follow', signal: AbortSignal.timeout(8_000) });
        if (head.ok) return ärBild(head);
        if (![403, 405, 501].includes(head.status)) return false;
    } catch {
        // Faller till GET nedan.
    }
    try {
        const get = await fetch(bild, { headers: { ...headers, Range: 'bytes=0-1023' }, redirect: 'follow', signal: AbortSignal.timeout(8_000) });
        await get.body?.cancel().catch(() => {});
        return get.ok && ärBild(get);
    } catch {
        return false;
    }
}

async function pool<T, R>(lista: readonly T[], parallellt: number, jobb: (t: T) => Promise<R>, kvitto: (klara: number) => void): Promise<R[]> {
    const ut: R[] = new Array(lista.length);
    let nästa = 0;
    let klara = 0;
    const arbetare = Array.from({ length: Math.min(parallellt, lista.length) }, async () => {
        while (nästa < lista.length) {
            const i = nästa++;
            ut[i] = await jobb(lista[i]);
            klara++;
            kvitto(klara);
        }
    });
    await Promise.all(arbetare);
    return ut;
}

async function main() {
    const bboxArg = arg('bbox');
    const bbox = bboxArg ? bboxArg.split(',').map(Number) as [number, number, number, number] : undefined;
    if (bbox && (bbox.length !== 4 || bbox.some(n => !Number.isFinite(n)))) {
        throw new Error('--bbox ska vara syd,väst,nord,öst, till exempel 56.83,14.70,56.92,14.90');
    }
    // En ruta är en provkörning: den skriver aldrig över Sverige-filen.
    const dry = process.argv.includes('--dry') || Boolean(bbox);
    const parallellt = Number(arg('parallellt') ?? 12);

    const alla = parseKandidater(await fetchOverpass(skyltbildQuery(bbox)), läsSpärr());
    console.log(`Skyltbilder: ${alla.length} matställen med egen sajt (kedjor och sociala medier borträknade).`);
    if (!bbox && alla.length < SKYLTBILD_MIN_KANDIDATER) {
        console.error(`❌ Skyltbilder: bara ${alla.length} kandidater - halvt svar från Overpass? Filen skrivs inte över.`);
        process.exit(1);
    }
    const kandidater = utanDeladeSajter(alla);
    console.log(`Skyltbilder: ${kandidater.length} kvar när sajter som flera ställen delar är borta.`);

    // Samma sajt hämtas en gång, även när flera ställen pekar dit.
    const sidor = new Map<string, Promise<{ html: string; slutUrl: string } | null>>();
    const sida = (sajt: string) => {
        if (!sidor.has(sajt)) sidor.set(sajt, hämtaSida(sajt));
        return sidor.get(sajt)!;
    };
    let främmande = 0;
    const start = Date.now();
    const medBild = (await pool(kandidater, parallellt, async (k: Kandidat): Promise<Traff | null> => {
        const s = await sida(k.sajt);
        if (!s) return null;
        // Titeln måste nämna stället, annars kan domänen ha bytt ägare (casinot på Mikados adress).
        if (!sidanArStallets(s.html, k.namn)) {
            främmande++;
            return null;
        }
        const bild = extraheraOgImage(s.html, s.slutUrl);
        return bild ? { ...k, bild } : null;
    }, klara => {
        if (klara % 500 === 0) console.log(`  ${klara}/${kandidater.length} sajter (${Math.round((Date.now() - start) / 1000)} s)`);
    })).filter((t): t is Traff => t !== null);
    console.log(`Skyltbilder: ${främmande} sajter nämner inte stället i sin titel (eller handlar om spel) och hoppas över.`);
    console.log(`Skyltbilder: ${medBild.length} sajter har en delningsbild.`);

    const valda = valjBilder(medBild);
    console.log(`Skyltbilder: ${valda.length} kvar efter filtren (delade bilder, grafik, loggor, bloggbilder, Facebook).`);
    const finns = await pool(valda, parallellt, t => bildFinns(t.bild), () => {});
    const klara = valda.filter((_, i) => finns[i]);
    console.log(`Skyltbilder: ${klara.length} bilder går att hämta (${valda.length - klara.length} döda eller för stora).`);

    const fil = tillSkyltbildFil(klara, new Date().toISOString().slice(0, 10));
    const json = JSON.stringify(fil);
    if (bbox) {
        for (const t of klara) console.log(`  ${t.namn ?? '(namnlös)'}\t${t.bild}`);
    }
    if (!bbox && klara.length < SKYLTBILD_MIN_BILDER) {
        console.error(`❌ Skyltbilder: bara ${klara.length} bilder - nätet nere? Filen skrivs inte över.`);
        process.exit(1);
    }
    if (dry) {
        console.log(`(--dry) ${Math.round(json.length / 1024)} kB skulle skrivas till ${OUT}`);
        return;
    }
    fs.writeFileSync(OUT, json, 'utf-8');
    console.log(`Skyltbildfilen skriven: ${OUT} (${Math.round(json.length / 1024)} kB, ${klara.length} ställen)`);
}

main().catch(err => {
    console.error('❌ Skyltbilder misslyckades:', err);
    process.exit(1);
});
