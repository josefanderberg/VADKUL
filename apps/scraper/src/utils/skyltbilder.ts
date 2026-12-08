/**
 * Skyltkortets bilder och länkar (#328, #335, #350, del av #232): små
 * rutfiler, apps/web/public/skyltbilder/<ruta>.json, och skyltkortet hämtar
 * rutan där man trycker. Hela Sverige sedan 6/12 (#350, Josef: "kan vi ta
 * resten av sverige?"); Växjö och Göteborg var provorterna.
 *
 * Källorna:
 * - Restauranger och kaféer: loggan först (Josef 2/12: "det visar ju ändå lite
 *   vad det är för restaurang"), sedan sajtens delningsbild (og:image).
 *   Kedjornas logga ur Wikidata (brand:wikidata -> P154), aldrig deras
 *   allmänna bilder.
 * - Övriga skyltar (naturreservat, museer, bibliotek, arenor ...): bilden ur
 *   Wikidata (P18) på Wikimedia Commons, med fotograf och licens. Deras sajter
 *   ger bara länken: kommunernas sidor delar samma allmänna bilder.
 * - Alla skyltar: länk till platsens sajt när sidans titel nämner platsen
 *   (Josef 2/12: "gärna länk för de som har det").
 * Bilderna hotlänkas, filen bär bara adresser. Gratis är högst två bilder per
 * skylt (loggan och ett foto); ett eget galleri är prenumerationens (#331).
 * Ett ställe som ber oss ta bort sin bild läggs i spärrlistan
 * (apps/scraper/skyltbilder-sparr.json).
 *
 * Filtren kom ur provkörningarna 1/12 (#328): i Växjö gav sajterna loggor,
 * en bild som fyra campusrestauranger delade och ett pajrecept; i Göteborg en
 * casinoannons på en utgången restaurangdomän och en stjärnhimmel ur en
 * sajtbyggares videoarkiv.
 *
 * Ren modul: hämtningen och skrivningen bor i scripts/skyltbilder.ts.
 */

// ── KOPIA av kontraktets nyckel (packages/kontrakt/src/skyltbilder.ts) ──────
// ts-node kan inte läsa ESM-paketet. skyltbilder.test.ts håller kopian lik
// originalet: går den röd letar webben där pipelinen inte skrivit något.
const TYP_KOD: Readonly<Record<string, number>> = { node: 1, way: 2, relation: 3 };
const OSM_ID_STEG = 2 ** 44;
export const SKYLTBILD_DATA_DIR = '/skyltbilder';
export const SKYLTBILD_RUTOR_PATH = `${SKYLTBILD_DATA_DIR}/rutor.json`;
export const SKYLTBILD_MAX_GRATIS = 2;
export const SKYLTBILD_RUTA_LAT = 0.25;
export const SKYLTBILD_RUTA_LNG = 0.5;
export function skyltbildRuta(lat: number, lng: number): string | null {
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
    return `${Math.floor(lat / SKYLTBILD_RUTA_LAT)}_${Math.floor(lng / SKYLTBILD_RUTA_LNG)}`;
}
export function osmSkyltId(typ: string, id: number): string | null {
    const kod = TYP_KOD[typ];
    if (!kod || !Number.isSafeInteger(id) || id <= 0 || id >= OSM_ID_STEG) return null;
    return String(kod * OSM_ID_STEG + id);
}
export interface SkyltBild { url: string; typ: 'logga' | 'foto'; kredit?: string; kalla?: string; ljus?: boolean }
export interface SkyltPost { bilder: SkyltBild[]; sajt?: string }
// ─────────────────────────────────────────────────────────────────────────────

/** Matställen har egna bilder på sajten; övriga skyltar får bild ur Wikidata. */
export type Grupp = 'mat' | 'plats';

const MAT_AMENITIES = ['restaurant', 'fast_food', 'cafe'];
const PLATS_AMENITIES = ['library', 'cinema', 'theatre', 'public_bath'];
const PLATS_LEISURE = [
    'bathing_place', 'nature_reserve', 'golf_course', 'stadium', 'sports_centre', 'sports_hall',
    'ice_rink', 'playground', 'pitch', 'park',
];

/** Skyltgruppen för ett OSM-objekt, samma platstyper som kontraktets POI_SIGNS. */
export function gruppFor(tags: Record<string, string>): Grupp | null {
    if (MAT_AMENITIES.includes(tags.amenity)) return 'mat';
    if (PLATS_AMENITIES.includes(tags.amenity)) return 'plats';
    if (tags.tourism === 'museum') return 'plats';
    if (PLATS_LEISURE.includes(tags.leisure)) return 'plats';
    if (tags.natural === 'beach') return 'plats';
    return null;
}

const HAR_KALLA = '[~"^(website|contact:website|wikidata|brand:wikidata)$"~"."]';
const SKYLT_FILTER = [
    `["amenity"~"^(${[...MAT_AMENITIES, ...PLATS_AMENITIES].join('|')})$"]`,
    '["tourism"="museum"]',
    `["leisure"~"^(${PLATS_LEISURE.join('|')})$"]`,
    '["natural"="beach"]',
];

/**
 * Overpass-frågan: skyltarnas platser med sajt, Wikidata eller namn i en
 * ruta, med utbredning (bb). De namngivna utan sajt behövs för att para ihop
 * platser med Wikidata (matchaWikidata) och med listan över hittade sajter
 * (skyltbilder-sajter.json). `inomSverige` = bara det som ligger i Sverige
 * (Sverigekörningens rutor når in i Norge, Danmark och Finland).
 * Utbredningen avgör vilka rutfiler en stor plats hamnar i (`rutorFor`).
 */
export function skyltbildQuery(ruta: SkyltRuta, inomSverige = false): string {
    const var_ = inomSverige ? `(area.se)(${ruta.join(',')})` : `(${ruta.join(',')})`;
    const delar = SKYLT_FILTER.flatMap(f => [`  nwr${f}${HAR_KALLA}${var_};`, `  nwr${f}["name"]${var_};`]).join('\n');
    const huvud = inomSverige
        ? '[out:json][timeout:240];\narea["ISO3166-1"="SE"][admin_level=2]->.se;'
        : '[out:json][timeout:120];';
    return `${huvud}\n(\n${delar}\n);\nout tags bb;`;
}

/** Syd, väst, nord, öst. */
export type SkyltRuta = readonly [number, number, number, number];

/** En kontrollort i Sverigekörningen (SKYLTBILD_KONTROLLORTER). */
export interface SkyltbildOrt {
    namn: string;
    ruta: SkyltRuta;
    /**
     * Färre poster än så här från orten = Overpass eller nätet gav ett halvt
     * svar, och filen skrivs inte över. Ungefär hälften av en hel körning.
     */
    minPoster: number;
}

/**
 * Kontrollorterna i Sverigekörningen (#350): får någon av dem färre poster än
 * sin minPoster gav Overpass eller nätet ett halvt svar, och rutfilerna skrivs
 * inte över. Det var provorterna (#335 Växjö 2/12, #348 Göteborg 6/12).
 * Mätt: Växjö 71 skyltar 2/12, Göteborgs tätort 675 skyltar 6/12.
 */
export const SKYLTBILD_KONTROLLORTER: readonly SkyltbildOrt[] = [
    { namn: 'Växjö', ruta: [56.80, 14.65, 56.95, 14.95], minPoster: 35 },
    { namn: 'Göteborg', ruta: [57.64, 11.85, 57.77, 12.08], minPoster: 330 },
];

/** Sverige med marginal (syd, väst, nord, öst). */
export const SKYLTBILD_SVERIGE: SkyltRuta = [55.3, 10.9, 69.1, 24.2];

/**
 * Färre poster än så här i hela Sverige = något gick snett, och rutfilerna
 * skrivs inte över. Ungefär hälften av den första Sverigekörningen 6/12.
 */
export const SKYLTBILD_MIN_POSTER = 3000;

/** Rutan delad i delrutor om dLat x dLng grader (den sista kapas vid kanten). */
export function rutnat(ruta: SkyltRuta, dLat: number, dLng: number): SkyltRuta[] {
    const [s, w, n, e] = ruta;
    const ut: SkyltRuta[] = [];
    for (let i = 0; s + i * dLat < n; i++) {
        for (let j = 0; w + j * dLng < e; j++) {
            const ss = +(s + i * dLat).toFixed(6);
            const ww = +(w + j * dLng).toFixed(6);
            ut.push([ss, ww, Math.min(+(ss + dLat).toFixed(6), n), Math.min(+(ww + dLng).toFixed(6), e)]);
        }
    }
    return ut;
}

/**
 * Rutfilerna en plats ska ligga i: alla rutor som platsens utbredning, vidgad
 * med `marginal` grader, rör vid. Kaklens punkt för en park eller ett
 * naturreservat ligger inne i ytan men inte i Overpass mittpunkt, så en yta
 * över en rutgräns hamnar i båda rutorna. Tom lista utan läge.
 */
export function rutorFor(granser: SkyltRuta | undefined, marginal: number): string[] {
    if (!granser) return [];
    const [s, w, n, e] = granser;
    const fran = skyltbildRuta(s - marginal, w - marginal);
    const till = skyltbildRuta(n + marginal, e + marginal);
    if (!fran || !till) return [];
    const [r0, k0] = fran.split('_').map(Number);
    const [r1, k1] = till.split('_').map(Number);
    const ut: string[] = [];
    for (let r = r0; r <= r1; r++) for (let k = k0; k <= k1; k++) ut.push(`${r}_${k}`);
    return ut;
}

/** Hur långt utanför sin utbredning en plats ändå tas med i en ruta (ca 1 km). */
export const SKYLTBILD_RUTA_MARGINAL = 0.01;

/**
 * Posterna fördelade på rutfiler: ruta -> (nyckel -> post). En post vars
 * kandidat saknar läge kommer inte med (den kan inte hittas från kartan).
 */
export function delaPaRutor<P>(
    poster: Readonly<Record<string, P>>,
    kandidater: readonly Pick<Kandidat, 'nyckel' | 'granser'>[],
    marginal = SKYLTBILD_RUTA_MARGINAL,
): Map<string, Record<string, P>> {
    const granser = new Map(kandidater.map(k => [k.nyckel, k.granser]));
    const ut = new Map<string, Record<string, P>>();
    for (const [nyckel, post] of Object.entries(poster)) {
        for (const ruta of rutorFor(granser.get(nyckel), marginal)) {
            let fil = ut.get(ruta);
            if (!fil) ut.set(ruta, (fil = {}));
            fil[nyckel] = post;
        }
    }
    return ut;
}

export function iRutan(ruta: SkyltRuta, lat: number | undefined, lon: number | undefined): boolean {
    if (typeof lat !== 'number' || typeof lon !== 'number') return false;
    const [s, w, n, e] = ruta;
    return lat >= s && lat <= n && lon >= w && lon <= e;
}

/**
 * Orterna som fick färre poster än sin minPoster, med antalet. En post räknas
 * till orten där dess plats ligger. Tom lista = filen får skrivas.
 */
export function tunnaOrter(
    orter: readonly SkyltbildOrt[],
    poster: Record<string, unknown>,
    kandidater: readonly Pick<Kandidat, 'nyckel' | 'lat' | 'lon'>[],
): { namn: string; poster: number; minPoster: number }[] {
    const lagen = new Map(kandidater.map(k => [k.nyckel, k]));
    const ut: { namn: string; poster: number; minPoster: number }[] = [];
    for (const o of orter) {
        let antal = 0;
        for (const nyckel of Object.keys(poster)) {
            const k = lagen.get(nyckel);
            if (k && iRutan(o.ruta, k.lat, k.lon)) antal++;
        }
        if (antal < o.minPoster) ut.push({ namn: o.namn, poster: antal, minPoster: o.minPoster });
    }
    return ut;
}

/**
 * Sajter som inte är platsens egna: sociala medier (profilbilden, länkar som
 * går ut), utkörningstjänster och recensionssajter (deras bilder, inte
 * ställets) och kartlänkar.
 */
const FRAMMANDE_VARDAR = [
    'facebook.com', 'fb.com', 'fb.me', 'instagram.com', 'tiktok.com', 'twitter.com', 'x.com',
    'linktr.ee', 'youtube.com', 'wolt.com', 'foodora.se', 'ubereats.com', 'tripadvisor.com',
    'tripadvisor.se', 'google.com', 'goo.gl', 'g.page', 'maps.app.goo.gl', 'yelp.com',
];

export interface Sparrlista {
    /** Kaklens feature-id:n (osmSkyltId) för platser som bett oss ta bort bild och länk. */
    nycklar?: string[];
    /** Hela sajter vars bilder och länkar inte ska synas, utan www. */
    domaner?: string[];
}

export interface Kandidat {
    /** Kaklens feature-id, filens nyckel. */
    nyckel: string;
    namn: string | null;
    grupp: Grupp;
    /** Sajtens adress, normaliserad till http(s) med schema. */
    sajt: string | null;
    /** Platsens eget Wikidata-id (övriga skyltar: bilden, P18). */
    wikidata: string | null;
    /** Kedjans Wikidata-id (matställen: loggan, P154). */
    kedja: string | null;
    /** Platstypen som i kaklen ('restaurant', 'park' ...). */
    kind?: string;
    /** Mittpunkten (utbredningens mitt), för matchningen mot Wikidata. */
    lat?: number;
    lon?: number;
    /** Utbredningen (syd, väst, nord, öst); en punkt för en nod. Avgör rutfilerna. */
    granser?: SkyltRuta;
}

/** Platstypen ur OSM-taggarna, samma värden som kaklens kind. */
export function kindFor(tags: Record<string, string>): string | null {
    if (MAT_AMENITIES.includes(tags.amenity) || PLATS_AMENITIES.includes(tags.amenity)) return tags.amenity;
    if (tags.tourism === 'museum') return 'museum';
    if (PLATS_LEISURE.includes(tags.leisure)) return tags.leisure;
    if (tags.natural === 'beach') return 'beach';
    return null;
}

const utanWww = (host: string) => host.toLowerCase().replace(/^www\./, '');
export const vardFor = (sajt: string) => utanWww(new URL(sajt).hostname);

/** Värden ligger under någon av domänerna (exakt eller som underdomän). */
function underDomän(host: string, domaner: readonly string[]): boolean {
    const h = utanWww(host);
    return domaner.some(d => h === d || h.endsWith(`.${d}`));
}

/** OSM:s website-värde som en hämtbar adress, eller null. */
export function normaliseraSajt(raw: string | undefined): string | null {
    const första = (raw ?? '').split(';')[0].trim();
    if (!första) return null;
    // Ett annat schema (mailto:, tel:) är ingen sajt. "exempel.se:8080" är en port.
    if (!/^https?:\/\//i.test(första) && /^[a-z][a-z0-9+.-]*:(?!\d)/i.test(första)) return null;
    const medSchema = /^https?:\/\//i.test(första) ? första : `https://${första.replace(/^\/+/, '')}`;
    try {
        const url = new URL(medSchema);
        if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
        if (!url.hostname.includes('.')) return null;
        return url.toString();
    } catch {
        return null;
    }
}

const qid = (v: string | undefined): string | null => {
    const m = /^Q\d+$/.exec((v ?? '').split(';')[0].trim());
    return m ? m[0] : null;
};

interface OverpassElement {
    type?: string;
    id?: number;
    lat?: number;
    lon?: number;
    center?: { lat?: number; lon?: number };
    bounds?: { minlat?: number; minlon?: number; maxlat?: number; maxlon?: number };
    tags?: Record<string, string>;
}

const tal = (...v: unknown[]) => v.every(x => typeof x === 'number' && Number.isFinite(x));

/** Mittpunkt och utbredning: noder har en punkt, vägar och relationer bounds (out bb). */
function läge(raw: OverpassElement): { lat?: number; lon?: number; granser?: SkyltRuta } {
    const b = raw.bounds;
    if (b && tal(b.minlat, b.minlon, b.maxlat, b.maxlon)) {
        const granser: SkyltRuta = [b.minlat!, b.minlon!, b.maxlat!, b.maxlon!];
        return { lat: (b.minlat! + b.maxlat!) / 2, lon: (b.minlon! + b.maxlon!) / 2, granser };
    }
    const lat = raw.center?.lat ?? raw.lat;
    const lon = raw.center?.lon ?? raw.lon;
    return tal(lat, lon) ? { lat, lon, granser: [lat!, lon!, lat!, lon!] } : {};
}

/**
 * Overpass-svarets skyltplatser som kandidater. Hoppar över spärrade platser,
 * sajter som inte är platsens egna och spärrade sajter. En plats utan sajt i
 * OSM får sajten ur `hittadeSajter` (skyltbilder-sajter.json, granskade för
 * hand). Med `allaNamngivna` kommer även namngivna platser utan något att
 * hämta med (för matchaWikidata), annars tas de inte med.
 */
export function parseKandidater(
    json: unknown,
    sparr: Sparrlista = {},
    hittadeSajter: Readonly<Record<string, string>> = {},
    allaNamngivna = false,
): Kandidat[] {
    const elements = (json as { elements?: unknown })?.elements;
    if (!Array.isArray(elements)) return [];
    const sparradeNycklar = new Set(sparr.nycklar ?? []);
    const sparradeDomaner = (sparr.domaner ?? []).map(utanWww);
    const duger = (sajt: string | null) => {
        if (!sajt) return null;
        const host = new URL(sajt).hostname;
        return underDomän(host, FRAMMANDE_VARDAR) || underDomän(host, sparradeDomaner) ? null : sajt;
    };
    const out = new Map<string, Kandidat>();
    for (const raw of elements as OverpassElement[]) {
        const tags = raw?.tags ?? {};
        const grupp = gruppFor(tags);
        if (!grupp) continue;
        const nyckel = osmSkyltId(raw.type ?? '', raw.id ?? NaN);
        if (!nyckel || sparradeNycklar.has(nyckel) || out.has(nyckel)) continue;
        const sajt = duger(normaliseraSajt(tags.website ?? tags['contact:website']))
            ?? duger(normaliseraSajt(hittadeSajter[nyckel]));
        const wikidata = qid(tags.wikidata);
        const kedja = grupp === 'mat' ? qid(tags['brand:wikidata']) : null;
        const namn = (tags.name ?? '').trim() || null;
        if (!sajt && !wikidata && !kedja && !(allaNamngivna && namn)) continue;
        out.set(nyckel, { nyckel, namn, grupp, sajt, wikidata, kedja, kind: kindFor(tags) ?? undefined, ...läge(raw) });
    }
    return [...out.values()].sort((a, b) => a.nyckel.localeCompare(b.nyckel));
}

/** Har platsen något att hämta: sajt, eget Wikidata-id eller kedja? */
export const harKalla = (k: Kandidat): boolean => Boolean(k.sajt || k.wikidata || k.kedja);

/**
 * Sajter som flera platser delar: en operatörs portal (hors.se för
 * campusrestaurangerna i Växjö gav allmänna matbilder och fel ställes bild),
 * en restauranggrupp eller en kommuns sajt. Där tas inga bilder, bara länken.
 */
export function deladeVardar(kandidater: readonly Kandidat[]): Set<string> {
    const platser = new Map<string, Set<string>>();
    for (const k of kandidater) {
        if (!k.sajt) continue;
        const v = vardFor(k.sajt);
        platser.set(v, (platser.get(v) ?? new Set()).add(k.nyckel));
    }
    return new Set([...platser].filter(([, s]) => s.size > 1).map(([v]) => v));
}

const ENTITETER: Record<string, string> = { amp: '&', quot: '"', apos: "'", lt: '<', gt: '>', nbsp: ' ' };
function avkoda(s: string): string {
    return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (hel, kod: string) => {
        if (kod[0] === '#') {
            const n = kod[1] === 'x' || kod[1] === 'X' ? parseInt(kod.slice(2), 16) : parseInt(kod.slice(1), 10);
            return Number.isFinite(n) ? String.fromCodePoint(n) : hel;
        }
        return ENTITETER[kod.toLowerCase()] ?? hel;
    });
}

function attribut(tagg: string): Record<string, string> {
    const out: Record<string, string> = {};
    const re = /([a-z:_-]+)\s*=\s*("([^"]*)"|'([^']*)'|([^\s>]+))/gi;
    let m: RegExpExecArray | null;
    while ((m = re.exec(tagg))) out[m[1].toLowerCase()] = m[3] ?? m[4] ?? m[5] ?? '';
    return out;
}

/** En adress på sidan som absolut https, eller null. http lyfts: vadkul.se är https. */
function absolutHttps(rå: string, sidUrl: string): string | null {
    try {
        const url = new URL(avkoda(rå.trim()), sidUrl);
        if (url.protocol === 'http:') url.protocol = 'https:';
        return url.protocol === 'https:' ? url.toString() : null;
    } catch {
        return null;
    }
}

const OG_NAMN = ['og:image:secure_url', 'og:image:url', 'og:image'];

/** Sidans delningsbild (og:image) som en https-adress, eller null. */
export function extraheraOgImage(html: string, sidUrl: string): string | null {
    const träffar = new Map<string, string>();
    for (const m of html.matchAll(/<meta\b[^>]*>/gi)) {
        const a = attribut(m[0]);
        const namn = (a.property ?? a.name ?? '').toLowerCase();
        if (OG_NAMN.includes(namn) && a.content && !träffar.has(namn)) träffar.set(namn, a.content);
    }
    const rå = OG_NAMN.map(n => träffar.get(n)).find(Boolean);
    return rå ? absolutHttps(rå, sidUrl) : null;
}

/**
 * Sidans logga: schema.org-loggan i JSON-LD ("logo"), annars ikonen för
 * hemskärmen (apple-touch-icon, 180 px). Favicon är för liten.
 */
export function extraheraLogga(html: string, sidUrl: string): { url: string; kalla: 'jsonld' | 'ikon' } | null {
    for (const m of html.matchAll(/<script\b[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
        const logo = /"logo"\s*:\s*(?:"([^"]+)"|\{[^{}]*?"(?:url|contentUrl)"\s*:\s*"([^"]+)")/.exec(m[1]);
        const rå = logo?.[1] ?? logo?.[2];
        if (rå) {
            const url = absolutHttps(rå.replace(/\\\//g, '/'), sidUrl);
            if (url) return { url, kalla: 'jsonld' };
        }
    }
    for (const m of html.matchAll(/<link\b[^>]*>/gi)) {
        const a = attribut(m[0]);
        if (/(^|\s)apple-touch-icon(-precomposed)?(\s|$)/i.test(a.rel ?? '') && a.href) {
            const url = absolutHttps(a.href, sidUrl);
            if (url) return { url, kalla: 'ikon' };
        }
    }
    return null;
}

/** Gemener, utan accenter och skiljetecken: "Café Köket!" -> "cafe koket". */
function förenkla(s: string): string {
    return s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
}

/** Sidans namn på sig själv: <title>, og:title, og:site_name och application-name. */
export function sidansTitlar(html: string): string {
    const delar: string[] = [];
    const titel = /<title\b[^>]*>([\s\S]*?)<\/title>/i.exec(html);
    if (titel) delar.push(titel[1]);
    for (const m of html.matchAll(/<meta\b[^>]*>/gi)) {
        const a = attribut(m[0]);
        const namn = (a.property ?? a.name ?? '').toLowerCase();
        if (['og:title', 'og:site_name', 'application-name', 'twitter:title'].includes(namn) && a.content) delar.push(a.content);
    }
    return avkoda(delar.join(' | '));
}

/** Ord i ett platsnamn som inte säger vilken plats det är. */
const ALLMÄNNA_ORD = new Set([
    'restaurang', 'restaurant', 'cafe', 'kafe', 'kaffe', 'bar', 'pub', 'pizzeria', 'pizza', 'grill', 'grillen',
    'kok', 'koket', 'bistro', 'krog', 'krogen', 'konditori', 'bageri', 'sushi', 'thai', 'kebab', 'burger',
    'naturreservat', 'naturreservatet', 'reservat', 'park', 'parken', 'lekplats', 'lekplatsen', 'badplats',
    'badplatsen', 'strand', 'stranden', 'museum', 'museet', 'bibliotek', 'biblioteket', 'stadsbibliotek',
    'stadsbiblioteket', 'arena', 'arenan', 'hall', 'hallen', 'sporthall', 'ishall', 'ishallen', 'simhall',
    'simhallen', 'idrottsplats', 'idrottsplatsen', 'golfklubb', 'golfbana', 'teater', 'teatern', 'bio', 'biograf',
    'och', 'the', 'and', 'ab', 'hb', 'med', 'hos', 'vid',
]);

/** Spelsajter som tagit över en utgången restaurangdomän (Mikado i Göteborg 1/12). */
const SPELORD = /\b(casino|kasino|bonus|betting|slots?|poker|odds|spelbolag)\b/;

/**
 * Sidan är platsens egen: dess titel nämner platsens namn, och den handlar
 * inte om spel. Namnlösa platser går inte att kontrollera och får varken
 * bild från sajten eller länk.
 */
export function sidanArStallets(html: string, namn: string | null): boolean {
    if (!namn) return false;
    const titlar = ` ${förenkla(sidansTitlar(html))} `;
    const helt = förenkla(namn);
    if (!helt || titlar.trim() === '') return false;
    if (SPELORD.test(titlar) && !SPELORD.test(` ${helt} `)) return false;
    if (titlar.includes(` ${helt} `)) return true;
    if (helt.length >= 4 && titlar.replace(/ /g, '').includes(helt.replace(/ /g, ''))) return true;
    const ord = helt.split(' ').filter(w => w.length >= 3 && !ALLMÄNNA_ORD.has(w));
    // Genitiv-s: "Teleborgs naturreservat" på sidan "Teleborg".
    return ord.some(w => titlar.includes(` ${w} `) || (w.length >= 5 && w.endsWith('s') && titlar.includes(` ${w.slice(0, -1)} `)));
}

/**
 * Hemskärmsikonen är ställets logga bara när filnamnet säger det: "logo" eller
 * ett ord ur ställets namn. Provkörningen i Växjö 2/12 gav Ryttmästaregårdens
 * riktiga logga ("...Ryttmästaregården-logo...180x180.jpg") men också
 * plattformarnas standardikoner, ett bestick (Evedals värdshus
 * "cropped-icon-180x180.png", Pizza Lovers "apple-touch-icon.png").
 */
export function ikonArLogga(ikon: string, namn: string | null): boolean {
    const fil = bildfilensOrd(ikon);
    if (fil === null) return false;
    if (/\b(logo|logga|logotyp)/.test(fil) || /(logo|logga)/.test(fil.replace(/ /g, ''))) return true;
    return filnamnetNamner(ikon, namn);
}

/** Bildfilens namn som ord ("Kafe+de+luxe+logo.png" -> "kafe de luxe logo png"), null om adressen är trasig. */
function bildfilensOrd(bild: string): string | null {
    try {
        return förenkla(decodeURIComponent(new URL(bild).pathname.split('/').pop() ?? '').replace(/\+/g, ' '));
    } catch {
        return null;
    }
}

/**
 * Nämner bildfilens namn stället (ett ord om minst fyra bokstäver ur namnet,
 * inte ett allmänt ord)? På en sajt som flera ställen delar är det enda sättet
 * att veta att bilden gäller just det här stället: Picknick de luxe har sin
 * egen sida på Kafé de luxes sajt ("Picknick+de+luxe+-+IMG_8893.jpg"), medan
 * Nordrests campussidor i Växjö visar varandras bilder (Rasken fick
 * "...-kristina.webp" 2/12).
 */
export function filnamnetNamner(bild: string, namn: string | null): boolean {
    const fil = bildfilensOrd(bild);
    if (!fil) return false;
    const ord = förenkla(namn ?? '').split(' ').filter(w => w.length >= 4 && !ALLMÄNNA_ORD.has(w));
    const kompakt = fil.replace(/ /g, '');
    return ord.some(w => kompakt.includes(w));
}

/**
 * Vad en bild från en sajt är:
 * - 'foto': JPEG, WebP, AVIF eller utan filändelse, och inget namn som logga.
 * - 'logga': SVG eller PNG (grafikformaten, Black Stones logga i Växjö), eller
 *   ett filnamn med logo/logga/icon.
 * - null: Facebooks och Instagrams bildserver (länken går ut), GIF och ICO,
 *   bloggbilder (An Viets pajrecept), videoaffischer (sajtbyggarnas arkiv,
 *   In Betweens stjärnhimmel) och platshållare.
 */
export function bildSort(bild: string): 'foto' | 'logga' | null {
    let url: URL;
    try {
        url = new URL(bild);
    } catch {
        return null;
    }
    if (url.protocol !== 'https:') return null;
    if (/(^|\.)(fbcdn\.net|fbsbx\.com|cdninstagram\.com)$/i.test(url.hostname)) return null;
    let sökväg: string;
    try {
        sökväg = decodeURIComponent(url.pathname).toLowerCase();
    } catch {
        sökväg = url.pathname.toLowerCase();
    }
    if (/\.(gif|ico)$/.test(sökväg) || /blog|video/.test(sökväg)) return null;
    const fil = sökväg.split('/').pop() ?? '';
    if (/(placeholder|default)/.test(fil)) return null;
    if (/\.(svg|png)$/.test(sökväg) || /(logo|logga|icon|ikon)/.test(fil)) return 'logga';
    return 'foto';
}

/** Bilden kan visa stället som ett foto. */
export const bildDuger = (bild: string): boolean => bildSort(bild) === 'foto';

/** Svarets bildtyp kan vara ett foto: JPEG, WebP eller AVIF. */
export function fotoTyp(contentType: string | null): boolean {
    return /^image\/(jpeg|jpg|pjpeg|webp|avif)\b/i.test((contentType ?? '').trim());
}

/** Svarets bildtyp kan vara en logga: fotoformaten, PNG eller SVG. */
export function loggaTyp(contentType: string | null): boolean {
    return fotoTyp(contentType) || /^image\/(png|svg\+xml)\b/i.test((contentType ?? '').trim());
}

// ── Wikidata och Wikimedia Commons ───────────────────────────────────────────

/** Bild (P18) och logga (P154) per Wikidata-id, ur wbgetentities-svaret. */
export function parseWikidata(json: unknown): Map<string, { bild?: string; logga?: string }> {
    const out = new Map<string, { bild?: string; logga?: string }>();
    const entities = (json as { entities?: Record<string, unknown> })?.entities ?? {};
    const första = (claims: Record<string, unknown>, p: string): string | undefined => {
        const lista = claims[p];
        if (!Array.isArray(lista)) return undefined;
        // Föredra den rangordnade (preferred), annars den första.
        const sorterad = [...lista].sort((a, b) => (b?.rank === 'preferred' ? 1 : 0) - (a?.rank === 'preferred' ? 1 : 0));
        const v = sorterad.map(c => c?.mainsnak?.datavalue?.value).find(x => typeof x === 'string' && x);
        return v as string | undefined;
    };
    for (const [id, e] of Object.entries(entities)) {
        const claims = (e as { claims?: Record<string, unknown> })?.claims;
        if (!claims) continue;
        const bild = första(claims, 'P18');
        const logga = första(claims, 'P154');
        if (bild || logga) out.set(id, { ...(bild ? { bild } : {}), ...(logga ? { logga } : {}) });
    }
    return out;
}

/** Commons-filens namn som jämförelsenyckel: mellanslag, stor första bokstav. */
export function commonsNyckel(fil: string): string {
    const namn = fil.replace(/^(File|Fil):/i, '').replace(/_/g, ' ').trim();
    return namn.charAt(0).toUpperCase() + namn.slice(1);
}

function utanHtml(s: string): string {
    return avkoda(s.replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();
}

export interface CommonsBild {
    /** Liten version (480 px) att hotlänka. */
    url: string;
    /** Filens sida på Commons, där fotograf och licens står. */
    sida: string;
    fotograf: string | null;
    licens: string | null;
}

/** Commons imageinfo-svaret (iiprop=url|extmetadata, iiurlwidth) per filnyckel. */
export function parseCommons(json: unknown): Map<string, CommonsBild> {
    const out = new Map<string, CommonsBild>();
    const pages = (json as { query?: { pages?: Record<string, unknown> } })?.query?.pages ?? {};
    for (const p of Object.values(pages)) {
        const page = p as { title?: string; imageinfo?: { thumburl?: string; url?: string; descriptionurl?: string; extmetadata?: Record<string, { value?: string }> }[] };
        const ii = page?.imageinfo?.[0];
        if (!page?.title || !ii) continue;
        const rå = ii.thumburl ?? ii.url;
        if (!rå || !ii.descriptionurl) continue;
        const url = new URL(rå);
        for (const k of [...url.searchParams.keys()]) if (k.startsWith('utm_')) url.searchParams.delete(k);
        if (url.protocol !== 'https:') continue;
        const rånamn = utanHtml(ii.extmetadata?.Artist?.value ?? '');
        // "Unknown author Unknown author" är ingen fotograf. Långa texter kapas vid ett ord.
        const fotograf = /unknown author|okänd/i.test(rånamn) ? null
            : (rånamn.length > 50 ? rånamn.slice(0, 50).replace(/\s+\S*$/, '') : rånamn) || null;
        const licens = utanHtml(ii.extmetadata?.LicenseShortName?.value ?? '') || null;
        out.set(commonsNyckel(page.title), { url: url.toString(), sida: ii.descriptionurl, fotograf, licens });
    }
    return out;
}

/** "Foto: Robertbiblan, CC BY-SA 4.0". Licensen krävs av Wikimedia. */
export function commonsKredit(b: CommonsBild, typ: 'foto' | 'logga'): string {
    const vem = b.fotograf ?? 'Wikimedia Commons';
    const ord = typ === 'logga' ? 'Logga' : 'Foto';
    return b.licens ? `${ord}: ${vem}, ${b.licens}` : `${ord}: ${vem}`;
}

// ── Wikidata-poster som OSM inte länkar till ─────────────────────────────────
// Linnéparken, Växjö Ishall, Strandbjörkshallen, Teleborgshallen och Kafé de
// luxe har foto i Wikidata, men OSM-objekten saknar wikidata-taggen (Växjö
// 2/12 2026). De paras ihop på exakt namn, rätt slags plats och närhet.

export interface WikidataPlats {
    q: string;
    namn: string;
    lat: number;
    lon: number;
    /** Typernas svenska namn (P31): "park", "ishall", "restaurang" ... */
    typer: string[];
}

/** SPARQL: poster med foto (P18) och läge i rutan, med svenskt namn och typ. */
export function wikidataNaraQuery(bbox: readonly [number, number, number, number]): string {
    const [s, w, n, e] = bbox;
    return `SELECT ?item ?namn ?plats (GROUP_CONCAT(DISTINCT ?typNamn; separator="|") AS ?typer) WHERE {
  SERVICE wikibase:box { ?item wdt:P625 ?plats .
    bd:serviceParam wikibase:cornerSouthWest "Point(${w} ${s})"^^geo:wktLiteral .
    bd:serviceParam wikibase:cornerNorthEast "Point(${e} ${n})"^^geo:wktLiteral . }
  ?item wdt:P18 [] .
  ?item rdfs:label ?namn . FILTER(LANG(?namn) = "sv")
  OPTIONAL { ?item wdt:P31 ?typ . ?typ rdfs:label ?typNamn . FILTER(LANG(?typNamn) = "sv") }
} GROUP BY ?item ?namn ?plats`;
}

/** SPARQL-svaret som platser. */
export function parseWikidataNara(json: unknown): WikidataPlats[] {
    const rader = (json as { results?: { bindings?: unknown } })?.results?.bindings;
    if (!Array.isArray(rader)) return [];
    const ut: WikidataPlats[] = [];
    for (const r of rader as Record<string, { value?: string } | undefined>[]) {
        const q = /Q\d+$/.exec(r.item?.value ?? '')?.[0];
        const punkt = /Point\(([-\d.]+) ([-\d.]+)\)/.exec(r.plats?.value ?? '');
        const namn = r.namn?.value?.trim();
        if (!q || !punkt || !namn) continue;
        ut.push({ q, namn, lon: Number(punkt[1]), lat: Number(punkt[2]), typer: (r.typer?.value ?? '').split('|').filter(Boolean) });
    }
    return ut;
}

/** Vilka Wikidata-typer som passar en skylt, och hur långt ifrån posten får ligga (meter). */
const TYP_FOR_KIND: readonly [readonly string[], RegExp, number][] = [
    [['restaurant', 'fast_food', 'cafe'], /restaurang|kafé|kafe|café|cafe|konditori|pub|krog|värdshus|gästgiveri|\bbar\b|pizzeria|snabbmat/, 150],
    [['library'], /bibliotek/, 300],
    [['museum'], /museum|konsthall|galleri|utställning/, 300],
    [['cinema'], /biograf/, 300],
    [['theatre'], /teater|konserthus|scen|kulturhus|opera/, 300],
    [['public_bath', 'bathing_place', 'beach'], /badplats|strand|badhus|simhall|\bbad\b/, 500],
    [['nature_reserve'], /naturreservat|nationalpark|naturvårdsområde/, 3000],
    [['golf_course'], /golf/, 2000],
    [['stadium'], /stadion|arena|idrottsplats|idrottsanläggning|sportanläggning|bandybana/, 500],
    [['sports_centre', 'sports_hall', 'ice_rink'], /hall|arena|sportanläggning|idrottsanläggning|ishall|simhall|badhus|isstadion/, 400],
    [['playground'], /lekplats/, 200],
    [['pitch'], /\bplan\b|bana|idrottsplats|sportanläggning|idrottsanläggning/, 400],
    [['park'], /park|trädgård/, 800],
];

function meterMellan(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
    const r = Math.PI / 180;
    const x = (b.lon - a.lon) * r * Math.cos(((a.lat + b.lat) / 2) * r);
    const y = (b.lat - a.lat) * r;
    return Math.sqrt(x * x + y * y) * 6_371_000;
}

/**
 * Platser utan eget Wikidata-id som har en post med foto: samma namn (utan
 * accenter och skiljetecken), en typ som passar skylten och nära nog. Bara
 * entydiga träffar, och aldrig en post som ett annat OSM-objekt redan länkar
 * till (`lankade`). Nyckel -> Wikidata-id.
 */
export function matchaWikidata(
    platser: readonly Kandidat[],
    poster: readonly WikidataPlats[],
    lankade: ReadonlySet<string> = new Set(),
): Map<string, string> {
    const perNamn = new Map<string, WikidataPlats[]>();
    for (const p of poster) {
        if (lankade.has(p.q)) continue;
        const n = förenkla(p.namn);
        if (n) perNamn.set(n, [...(perNamn.get(n) ?? []), p]);
    }
    const ut = new Map<string, string>();
    for (const k of platser) {
        if (k.wikidata || !k.namn || !k.kind || k.lat === undefined || k.lon === undefined) continue;
        const regel = TYP_FOR_KIND.find(([kinds]) => kinds.includes(k.kind!));
        if (!regel) continue;
        const [, typ, maxMeter] = regel;
        const träffar = new Set((perNamn.get(förenkla(k.namn)) ?? [])
            .filter(p => typ.test(p.typer.join(' ').toLowerCase()) && meterMellan(p, { lat: k.lat!, lon: k.lon! }) <= maxMeter)
            .map(p => p.q));
        if (träffar.size === 1) ut.set(k.nyckel, [...träffar][0]);
    }
    return ut;
}

/**
 * Första fotot (jpg eller webp, inte kartor och ritningar) i en sökning på
 * Commons efter filer som avbildar posten (haswbstatement:P180=Q...). Biografen
 * Palladium i Växjö har inget P18 men två märkta foton (2/12 2026).
 */
export function parseCommonsSok(json: unknown): string | null {
    const träffar = (json as { query?: { search?: unknown } })?.query?.search;
    if (!Array.isArray(träffar)) return null;
    for (const t of träffar as { title?: string }[]) {
        const fil = (t.title ?? '').replace(/^File:/, '');
        if (/\.(jpe?g|webp)$/i.test(fil)) return fil;
    }
    return null;
}

// ── Sammanställningen ────────────────────────────────────────────────────────

/** Vad sajten gav, efter att bilderna kontrollerats. */
export interface SidInfo {
    /** Sidans titel nämner platsen (och den handlar inte om spel). */
    ar: boolean;
    /** Delningsbilden som foto, kontrollerad. */
    foto?: string;
    /** Loggan från sajten, kontrollerad. */
    logga?: string;
}

const bildUtanFraga = (bild: string) => bild.split('?')[0].split('#')[0];
const filnamn = (bild: string) => (bildUtanFraga(bild).split('/').pop() ?? '').toLowerCase();

/**
 * Är loggan ljus på genomskinlig botten (vit text), så att den försvinner på
 * skyltkortets vita botten? `pixlar` är RGBA, rad för rad (sharp `.raw()`).
 * En bild utan genomskinliga partier (jpg, ogenomskinlig png) har egen botten
 * och syns som den är. 6 av 26 loggor i centrala Göteborg 2/12 2026 var vita.
 */
export function loggaArLjus(pixlar: ArrayLike<number>, kanaler: number): boolean {
    if (kanaler !== 4) return false;
    const n = Math.floor(pixlar.length / 4);
    let genomskinliga = 0;
    let synliga = 0;
    let ljusa = 0;
    for (let i = 0; i < n; i++) {
        const a = pixlar[i * 4 + 3];
        if (a < 16) genomskinliga++;
        if (a < 128) continue;
        synliga++;
        const luma = 0.2126 * pixlar[i * 4] + 0.7152 * pixlar[i * 4 + 1] + 0.0722 * pixlar[i * 4 + 2];
        // Ljusgrått (#ccc) syns knappt på vitt heller.
        if (luma >= 200) ljusa++;
    }
    if (synliga === 0 || genomskinliga < n * 0.05) return false;
    return ljusa >= synliga * 0.6;
}

/**
 * Filens poster. Ordningen i en post: loggan först, sedan fotot, högst två.
 * En bild från en sajt som flera platser använder visar ingen av dem
 * (campusrestaurangerna). Kedjornas loggor ur Wikidata delas med flit.
 */
export function sammanstall(
    kandidater: readonly Kandidat[],
    sidor: ReadonlyMap<string, SidInfo>,
    wikidata: ReadonlyMap<string, { bild?: string; logga?: string }>,
    commons: ReadonlyMap<string, CommonsBild>,
): Record<string, SkyltPost> {
    // En bild som ställen på olika sajter har är plattformens eller en
    // bildbanks, inte ställets. Samma sajt (en kedja, Kafé de luxe och
    // Picknick de luxe) har samma ägare och får dela.
    const värdar = new Map<string, Set<string>>();
    for (const k of kandidater) {
        const s = k.sajt ? sidor.get(k.nyckel) : undefined;
        if (!s || !k.sajt) continue;
        for (const u of [s.foto, s.logga]) {
            if (!u) continue;
            const nyckel = bildUtanFraga(u);
            värdar.set(nyckel, (värdar.get(nyckel) ?? new Set()).add(vardFor(k.sajt)));
        }
    }
    const egen = (u: string | undefined) => (u && (värdar.get(bildUtanFraga(u))?.size ?? 0) <= 1 ? u : undefined);
    // Kedjornas loggor på Commons är allmän egendom eller varumärken: ingen
    // fotografrad ("Unknown author Unknown author" i Växjö 2/12), bara filsidan.
    const ur = (fil: string | undefined, typ: 'foto' | 'logga'): SkyltBild | null => {
        const b = fil ? commons.get(commonsNyckel(fil)) : undefined;
        if (!b) return null;
        return typ === 'logga' ? { url: b.url, typ, kalla: b.sida } : { url: b.url, typ, kredit: commonsKredit(b, typ), kalla: b.sida };
    };
    const poster: Record<string, SkyltPost> = {};
    for (const k of [...kandidater].sort((a, b) => a.nyckel.localeCompare(b.nyckel))) {
        const sida = sidor.get(k.nyckel);
        const sajt = k.sajt && sida?.ar ? k.sajt : undefined;
        const källa = sajt ? { kredit: vardFor(sajt), kalla: sajt } : {};
        const bilder: SkyltBild[] = [];
        if (k.grupp === 'mat') {
            // Kedjans logga ur Wikidata, annars sajtens (Sushi Yama saknar P154 2/12).
            const logga = k.kedja ? ur(wikidata.get(k.kedja)?.logga, 'logga') : null;
            const sajtLogga = !logga && sajt ? egen(sida?.logga) : undefined;
            if (logga) bilder.push(logga);
            else if (sajtLogga) bilder.push({ url: sajtLogga, typ: 'logga', ...källa });
            const foto = !k.kedja && sajt ? egen(sida?.foto) : undefined;
            // Samma fil som loggan (på en annan cdn-adress, Marinade i Göteborg 2/12): en räcker.
            if (foto && !(sajtLogga && filnamn(foto) === filnamn(sajtLogga))) {
                bilder.push({ url: foto, typ: 'foto', ...källa });
            } else if (!foto) {
                // Ett känt ställe kan ha foto i Wikidata (Kafé de luxe i Växjö).
                const wdFoto = k.wikidata ? ur(wikidata.get(k.wikidata)?.bild, 'foto') : null;
                if (wdFoto) bilder.push(wdFoto);
            }
        } else {
            const foto = k.wikidata ? ur(wikidata.get(k.wikidata)?.bild, 'foto') : null;
            if (foto) bilder.push(foto);
        }
        if (bilder.length === 0 && !sajt) continue;
        poster[k.nyckel] = { bilder: bilder.slice(0, SKYLTBILD_MAX_GRATIS), ...(sajt ? { sajt } : {}) };
    }
    return poster;
}
