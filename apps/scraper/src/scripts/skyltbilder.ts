/**
 * Bygger skyltkortets bilder och länkar (#328, #335, del av #232):
 * apps/web/public/skyltbilder.json ur OSM (Overpass), platsernas egna sajter
 * och Wikidata/Wikimedia Commons. Körs av nattkedjan (run-daily.sh) på
 * tisdagar, eller när filen saknas, för orterna i SKYLTBILD_ORTER
 * (utils/skyltbilder, Växjö först, #335) - aldrig hela Sverige.
 *
 *   npm run skyltbilder                                   # orterna, hämta och skriv
 *   npm run skyltbilder -- --dry                          # hämta och räkna, skriv inget
 *   npm run skyltbilder -- --bbox=56.80,14.65,56.95,14.95 # provkör en ruta (Växjö), skriver aldrig
 *   npm run skyltbilder -- --bbox=... --ut=<fil>          # rutans fil till <fil>, för att titta lokalt
 *
 * Ett halvt svar (en ort med färre poster än sin minPoster) skriver aldrig över filen.
 * En plats som ber oss ta bort sin bild läggs i apps/scraper/skyltbilder-sparr.json.
 * Sajter som OSM saknar, hittade och granskade för hand, ligger i
 * apps/scraper/skyltbilder-sajter.json (nyckel -> adress).
 * Data © OpenStreetMap-bidragsgivare (ODbL); bilderna på Commons har sina
 * egna licenser, och krediten följer med varje bild.
 */
import * as fs from 'fs';
import * as path from 'path';
import {
    bildSort,
    deladeVardar,
    extraheraLogga,
    extraheraOgImage,
    filnamnetNamner,
    fotoTyp,
    harKalla,
    ikonArLogga,
    loggaArLjus,
    loggaTyp,
    matchaWikidata,
    parseCommons,
    parseCommonsSok,
    parseKandidater,
    parseWikidata,
    parseWikidataNara,
    sammanstall,
    sidanArStallets,
    skyltbildQuery,
    SKYLTBILD_ORTER,
    tunnaOrter,
    vardFor,
    wikidataNaraQuery,
    type CommonsBild,
    type Kandidat,
    type SidInfo,
    type SkyltRuta,
    type Sparrlista,
    type WikidataPlats,
} from '../utils/skyltbilder';

const OUT = path.resolve(__dirname, '../../../web/public/skyltbilder.json');
const SPARR = path.resolve(__dirname, '../../skyltbilder-sparr.json');
const HITTADE = path.resolve(__dirname, '../../skyltbilder-sajter.json');
const ENDPOINTS = [
    'https://overpass-api.de/api/interpreter',
    'https://overpass.kumi.systems/api/interpreter',
];
// Samma UA som pipelinens källor: WAF:er spärrar Mozilla-UA från node (pipeline-skillen).
const UA = 'VadKul/1.0 (+https://vadkul.se)';
// Wikimedia vill ha en kontaktväg i UA:t från botar.
const WIKI_UA = 'vadkul.se skyltbilder (hej@vadkul.se)';
/** Delningsbilden står i <head>. Mer än så här läses aldrig av en sida. */
const MAX_HTML_BYTES = 400_000;
/** Större bilder än så här är för tunga att hotlänka till en mobil. */
const MAX_BILD_BYTES = 5_000_000;
/** Commons ger närmaste standardstorlek (500 px), skarp i ett kort på 196 px. */
const COMMONS_BREDD = 480;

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

/** skyltbilder-sajter.json: nyckel -> { namn, sajt } (namnet är bara för den som läser filen). */
function läsHittade(): Record<string, string> {
    try {
        const fil = JSON.parse(fs.readFileSync(HITTADE, 'utf-8')) as { sajter?: Record<string, { sajt?: string } | string> };
        return Object.fromEntries(Object.entries(fil.sajter ?? {})
            .map(([k, v]) => [k, typeof v === 'string' ? v : v?.sajt ?? ''] as const)
            .filter(([, v]) => v));
    } catch {
        return {};
    }
}

const vänta = (ms: number) => new Promise(r => setTimeout(r, ms));

/** De publika Overpass-servrarna är ofta fulla (1-2/12 2026): tre varv med paus. */
async function fetchOverpass(query: string): Promise<unknown> {
    let lastError: unknown;
    for (const paus of [0, 60_000, 120_000]) {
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

function svaretDuger(res: Response, typOk: (ct: string | null) => boolean): boolean {
    if (!typOk(res.headers.get('content-type'))) return false;
    const längd = Number(res.headers.get('content-length') ?? '');
    return !(Number.isFinite(längd) && längd > MAX_BILD_BYTES);
}

/** Bilden finns och har rätt typ: HEAD, och en GET på första biten där HEAD inte tillåts. */
async function bildFinns(bild: string, typOk: (ct: string | null) => boolean): Promise<boolean> {
    const headers = { 'User-Agent': UA, Accept: 'image/*' };
    try {
        const head = await fetch(bild, { method: 'HEAD', headers, redirect: 'follow', signal: AbortSignal.timeout(8_000) });
        if (head.ok) return svaretDuger(head, typOk);
        if (![403, 405, 501].includes(head.status)) return false;
    } catch {
        // Faller till GET nedan.
    }
    try {
        const get = await fetch(bild, { headers: { ...headers, Range: 'bytes=0-1023' }, redirect: 'follow', signal: AbortSignal.timeout(8_000) });
        await get.body?.cancel().catch(() => {});
        return get.ok && svaretDuger(get, typOk);
    } catch {
        return false;
    }
}

/**
 * Är loggan vit på genomskinlig botten? Laddar ner den (högst MAX_BILD_BYTES),
 * krymper till 64 px och mäter. false när den inte går att läsa (ico, trasig).
 */
// sharp mäter loggornas pixlar. Den är INTE scraperns beroende (sharp i
// scrapern är minerad mark, se utils/imageOptimize) utan laddas när skriptet
// körs, från apps/web där den finns installerad. Namnet i en variabel, så
// tsc inte letar efter modulen: CI installerar bara scrapern (typecheck-
// felet 3/12). Saknas den mäts inga loggor och en vit logga får vit botten.
type SharpBild = {
    resize(w: number, h: number, o: { fit: 'inside' }): SharpBild;
    ensureAlpha(): SharpBild;
    raw(): SharpBild;
    toBuffer(o: { resolveWithObject: true }): Promise<{ data: Buffer; info: { channels: number } }>;
};
type Sharp = (input: Buffer, opts?: { density?: number }) => SharpBild;
let sharpLaddning: Promise<Sharp | null> | null = null;
function laddaSharp(): Promise<Sharp | null> {
    const modul = 'sharp';
    sharpLaddning ??= import(modul).then(
        (m: { default?: Sharp }) => (m.default ?? m) as Sharp,
        () => {
            console.warn('⚠️ Skyltbilder: sharp saknas (apps/web är inte installerad här) - loggornas färg mäts inte.');
            return null;
        },
    );
    return sharpLaddning;
}

async function loggaÄrLjus(bild: string): Promise<boolean> {
    const sharp = await laddaSharp();
    if (!sharp) return false;
    const ua = /(^|\.)wikimedia\.org$/.test(new URL(bild).hostname) ? WIKI_UA : UA;
    try {
        const res = await fetch(bild, { headers: { 'User-Agent': ua, Accept: 'image/*' }, redirect: 'follow', signal: AbortSignal.timeout(12_000) });
        if (!res.ok || !svaretDuger(res, loggaTyp)) {
            await res.body?.cancel().catch(() => {});
            return false;
        }
        const buf = Buffer.from(await res.arrayBuffer());
        if (buf.length > MAX_BILD_BYTES) return false;
        const { data, info } = await sharp(buf, { density: 72 })
            .resize(64, 64, { fit: 'inside' })
            .ensureAlpha()
            .raw()
            .toBuffer({ resolveWithObject: true });
        return loggaArLjus(data, info.channels);
    } catch {
        return false;
    }
}

async function pool<T, R>(lista: readonly T[], parallellt: number, jobb: (t: T) => Promise<R>, kvitto: (klara: number) => void = () => {}): Promise<R[]> {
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

async function wikiJson(url: string): Promise<unknown> {
    for (const paus of [0, 5_000, 20_000]) {
        if (paus) await vänta(paus);
        try {
            const res = await fetch(url, { headers: { 'User-Agent': WIKI_UA }, signal: AbortSignal.timeout(30_000) });
            if (res.ok) return await res.json();
        } catch {
            // Nytt försök.
        }
    }
    return null;
}

/** Wikidata-poster med foto i rutorna, en ruta i taget. */
async function hämtaWikidataNära(rutor: readonly SkyltRuta[]): Promise<WikidataPlats[]> {
    const ut: WikidataPlats[] = [];
    let fel = 0;
    for (const r of rutor) {
        const json = await wikiJson(`https://query.wikidata.org/sparql?format=json&query=${encodeURIComponent(wikidataNaraQuery(r))}`);
        if (json === null) fel++;
        ut.push(...parseWikidataNara(json));
    }
    if (fel) console.warn(`⚠️ Skyltbilder: ${fel} av ${rutor.length} Wikidata-rutor svarade inte`);
    return ut;
}

/** Foto märkt med posten på Commons (P180), en sökning i taget som Wikimedia vill. */
async function hämtaAvbildningar(ids: readonly string[]): Promise<Map<string, string>> {
    const ut = new Map<string, string>();
    for (const q of ids) {
        const json = await wikiJson('https://commons.wikimedia.org/w/api.php?action=query&list=search&srnamespace=6&srlimit=5&format=json'
            + `&srsearch=${encodeURIComponent(`haswbstatement:P180=${q}`)}`);
        const fil = parseCommonsSok(json);
        if (fil) ut.set(q, fil);
    }
    return ut;
}

const i50 = <T>(lista: readonly T[]) => Array.from({ length: Math.ceil(lista.length / 50) }, (_, i) => lista.slice(i * 50, i * 50 + 50));

/** P18 och P154 för Wikidata-id:na, 50 åt gången. */
async function hämtaWikidata(ids: readonly string[]) {
    const ut = new Map<string, { bild?: string; logga?: string }>();
    for (const del of i50(ids)) {
        const json = await wikiJson(`https://www.wikidata.org/w/api.php?action=wbgetentities&props=claims&format=json&ids=${del.join('|')}`);
        for (const [k, v] of parseWikidata(json)) ut.set(k, v);
    }
    return ut;
}

/** Liten bild, filsida, fotograf och licens för Commons-filerna, 50 åt gången. */
async function hämtaCommons(filer: readonly string[]) {
    const ut = new Map<string, CommonsBild>();
    for (const del of i50(filer)) {
        const titlar = del.map(f => `File:${f}`).join('|');
        const url = 'https://commons.wikimedia.org/w/api.php?action=query&prop=imageinfo&format=json'
            + `&iiprop=url|extmetadata&iiextmetadatafilter=Artist|LicenseShortName&iiurlwidth=${COMMONS_BREDD}`
            + `&titles=${encodeURIComponent(titlar)}`;
        for (const [k, v] of parseCommons(await wikiJson(url))) ut.set(k, v);
    }
    return ut;
}

async function main() {
    const bboxArg = arg('bbox');
    const bbox = bboxArg ? bboxArg.split(',').map(Number) as [number, number, number, number] : undefined;
    if (bbox && (bbox.length !== 4 || bbox.some(n => !Number.isFinite(n)))) {
        throw new Error('--bbox ska vara syd,väst,nord,öst, till exempel 56.80,14.65,56.95,14.95');
    }
    // En ruta är en provkörning: den skriver aldrig över nattens fil.
    const dry = process.argv.includes('--dry') || Boolean(bbox);
    const parallellt = Number(arg('parallellt') ?? 12);

    // Rutan vid en provkörning, annars orterna. Aldrig hela Sverige (#335).
    const rutor = bbox ? [bbox] : SKYLTBILD_ORTER.map(o => o.ruta);
    if (!bbox) console.log(`Skyltbilder: ${SKYLTBILD_ORTER.map(o => o.namn).join(', ')}.`);
    const spärr = läsSpärr();
    const hittade = läsHittade();
    const platser: Kandidat[] = [];
    const sedda = new Set<string>();
    for (const ruta of rutor) {
        for (const k of parseKandidater(await fetchOverpass(skyltbildQuery(ruta)), spärr, hittade, true)) {
            if (sedda.has(k.nyckel)) continue;
            sedda.add(k.nyckel);
            platser.push(k);
        }
    }
    // Namngivna platser utan eget Wikidata-id som har en post med foto (Linnéparken).
    const lankade = new Set(platser.map(k => k.wikidata).filter((x): x is string => Boolean(x)));
    const parade = matchaWikidata(platser, await hämtaWikidataNära(rutor), lankade);
    for (const k of platser) if (parade.has(k.nyckel)) k.wikidata = parade.get(k.nyckel)!;
    const kandidater = platser.filter(harKalla);
    console.log(`Skyltbilder: ${parade.size} platser parade med Wikidata på namn och läge.`);
    const mat = kandidater.filter(k => k.grupp === 'mat');
    console.log(`Skyltbilder: ${kandidater.length} platser med sajt eller Wikidata (${mat.length} matställen).`);

    // ── Sajterna: titeln (länken) och, för matställen, loggan och fotot ──
    const delade = deladeVardar(kandidater);
    const medSajt = kandidater.filter((k): k is Kandidat & { sajt: string } => Boolean(k.sajt));
    const sidor = new Map<string, SidInfo>();
    let främmande = 0;
    const start = Date.now();
    await pool(medSajt, parallellt, async k => {
        const s = await hämtaSida(k.sajt);
        if (!s) return;
        // Titeln måste nämna platsen, annars kan domänen ha bytt ägare (casinot på Mikados adress).
        const ar = sidanArStallets(s.html, k.namn);
        if (!ar) främmande++;
        const info: SidInfo = { ar };
        if (ar && k.grupp === 'mat') {
            // En kedja eller en sajt som flera ställen delar: bara det som säkert
            // gäller just det här stället. Schema.org-loggan är densamma för
            // alla ställen, och andra bilder bara när filnamnet nämner stället
            // (Picknick de luxe på Kafé de luxes sajt). Nordrests campussidor
            // visar varandras bilder (Växjö 2/12) och stannar därför ute.
            // Kedjornas foton tas aldrig: de visar ett annat ställe i kedjan.
            const delad = Boolean(k.kedja) || delade.has(vardFor(k.sajt));
            const nämner = (u: string) => !delad || filnamnetNamner(u, k.namn);
            const og = extraheraOgImage(s.html, s.slutUrl);
            const ogSort = og ? bildSort(og) : null;
            // Loggan: schema.org-loggan, delningsbilden när den är en logga, och
            // hemskärmsikonen bara när filnamnet säger logo eller ställets namn.
            const sidlogga = extraheraLogga(s.html, s.slutUrl);
            const loggaUrl = sidlogga?.kalla === 'jsonld' ? sidlogga.url
                : og && ogSort === 'logga' && nämner(og) ? og
                : sidlogga && (delad ? filnamnetNamner(sidlogga.url, k.namn) : ikonArLogga(sidlogga.url, k.namn)) ? sidlogga.url
                : null;
            if (og && ogSort === 'foto' && !k.kedja && nämner(og) && await bildFinns(og, fotoTyp)) info.foto = og;
            if (loggaUrl && bildSort(loggaUrl) !== null && await bildFinns(loggaUrl, loggaTyp)) info.logga = loggaUrl;
        }
        sidor.set(k.nyckel, info);
    }, klara => {
        if (klara % 500 === 0) console.log(`  ${klara}/${medSajt.length} sajter (${Math.round((Date.now() - start) / 1000)} s)`);
    });
    const godkända = [...sidor.values()].filter(s => s.ar).length;
    console.log(`Skyltbilder: ${godkända} av ${medSajt.length} sajter nämner platsen i titeln (${främmande} gör det inte, eller handlar om spel).`);

    // ── Wikidata och Commons: resmålens bilder och kedjornas loggor ──
    const ids = [...new Set(kandidater.flatMap(k => [k.wikidata, k.kedja]).filter((x): x is string => Boolean(x)))];
    const wikidata = await hämtaWikidata(ids);
    // Platser vars post saknar P18: ett foto på Commons som är märkt med posten.
    const utanBild = [...new Set(kandidater.map(k => k.wikidata).filter((q): q is string => Boolean(q) && !wikidata.get(q!)?.bild))];
    const avbildningar = await hämtaAvbildningar(utanBild);
    for (const [q, fil] of avbildningar) wikidata.set(q, { ...wikidata.get(q), bild: fil });
    console.log(`Skyltbilder: ${avbildningar.size} av ${utanBild.length} poster utan bild har ett märkt foto på Commons.`);
    const filer = [...new Set(kandidater.flatMap(k => [
        k.wikidata ? wikidata.get(k.wikidata)?.bild : undefined,
        k.kedja ? wikidata.get(k.kedja)?.logga : undefined,
    ]).filter((x): x is string => Boolean(x)))];
    const commons = await hämtaCommons(filer);
    console.log(`Skyltbilder: ${ids.length} Wikidata-id, ${filer.length} bilder på Commons, ${commons.size} hämtade.`);

    const poster = sammanstall(kandidater, sidor, wikidata, commons);
    const alla = Object.values(poster);

    // ── Vita loggor ritas på mörk botten i kortet ──
    const loggUrl = [...new Set(alla.flatMap(p => p.bilder.filter(b => b.typ === 'logga').map(b => b.url)))];
    const ljusa = new Set<string>();
    await pool(loggUrl, parallellt, async u => {
        if (await loggaÄrLjus(u)) ljusa.add(u);
    });
    for (const p of alla) for (const b of p.bilder) if (b.typ === 'logga' && ljusa.has(b.url)) b.ljus = true;
    console.log(`Skyltbilder: ${ljusa.size} av ${loggUrl.length} loggor är ljusa och får mörk botten.`);
    const loggor = alla.filter(p => p.bilder.some(b => b.typ === 'logga')).length;
    const foton = alla.filter(p => p.bilder.some(b => b.typ === 'foto')).length;
    const länkar = alla.filter(p => p.sajt).length;
    console.log(`Skyltbilder: ${alla.length} skyltar i filen: ${foton} med foto, ${loggor} med logga, ${länkar} med länk.`);

    const fil = { byggd: new Date().toISOString().slice(0, 10), poster };
    const json = JSON.stringify(fil);
    if (bbox) {
        const namn = new Map(kandidater.map(k => [k.nyckel, k.namn]));
        for (const [nyckel, p] of Object.entries(poster)) {
            const vad = p.bilder.map(b => b.typ + (b.ljus ? '(ljus)' : '')).join('+') || '-';
            console.log(`  ${namn.get(nyckel) ?? '(namnlös)'}\t${vad}\t${p.sajt ? 'länk' : ''}`);
        }
    }
    const tunna = bbox ? [] : tunnaOrter(SKYLTBILD_ORTER, poster, kandidater);
    if (tunna.length) {
        const vilka = tunna.map(t => `${t.namn} ${t.poster} (minst ${t.minPoster})`).join(', ');
        console.error(`❌ Skyltbilder: för få poster i ${vilka} - halvt svar från Overpass eller nätet nere? Filen skrivs inte över.`);
        process.exit(1);
    }
    // --ut: skriv dit i stället, även för en ruta (lokal förhandsvisning).
    // Lägg aldrig en sådan fil i apps/web/public på en maskin som drar main:
    // nattens riktiga fil krockar med den.
    const ut = arg('ut');
    if (ut) {
        fs.writeFileSync(path.resolve(ut), json, 'utf-8');
        console.log(`Skyltbildfilen skriven till ${path.resolve(ut)} (${alla.length} skyltar, ${Math.round(json.length / 1024)} kB)`);
        return;
    }
    if (dry) {
        console.log(`(--dry) ${Math.round(json.length / 1024)} kB skulle skrivas till ${OUT}`);
        return;
    }
    fs.writeFileSync(OUT, json, 'utf-8');
    console.log(`Skyltbildfilen skriven: ${OUT} (${Math.round(json.length / 1024)} kB, ${alla.length} skyltar)`);
}

main().catch(err => {
    console.error('❌ Skyltbilder misslyckades:', err);
    process.exit(1);
});
