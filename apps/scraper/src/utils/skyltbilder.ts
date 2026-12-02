/**
 * Bildfilen för matställena (#328, del av #232): restauranger, snabbmat och
 * kaféer med egen sajt i OSM får sin sajts delningsbild (og:image) i
 * apps/web/public/skyltbilder.json, som skyltkortet visar vid ett tryck.
 *
 * Josef 1/12 2026: bilden vid trycket är gratis för alla ställen, loggan på
 * kartan är det man prenumererar på. Bilderna hotlänkas: filen bär bara
 * adresser, aldrig bilderna själva, och ett ställe som ber oss ta bort sin
 * bild läggs i spärrlistan (apps/scraper/skyltbilder-sparr.json).
 *
 * Mätt 1/12 i Växjö: 105 matställen, 25 med sajt, 16 med delningsbild. Bland
 * de 16 fanns loggor, kedjebilder, en bild som fyra campusrestauranger delar
 * och en Facebookbild. Därför filtren nedan: kedjor (brand:wikidata) och
 * sociala medier hämtas aldrig, och en bild som flera ställen delar visar inte
 * något av dem.
 *
 * Ren modul: hämtningen och skrivningen bor i scripts/skyltbilder.ts.
 */

// ── KOPIA av kontraktets nyckel (packages/kontrakt/src/skyltbilder.ts) ──────
// ts-node kan inte läsa ESM-paketet. skyltbilder.test.ts håller kopian lik
// originalet: går den röd letar webben där pipelinen inte skrivit något.
const TYP_KOD: Readonly<Record<string, number>> = { node: 1, way: 2, relation: 3 };
const OSM_ID_STEG = 2 ** 44;
export const SKYLTBILD_DATA_PATH = '/skyltbilder.json';
export function osmSkyltId(typ: string, id: number): string | null {
    const kod = TYP_KOD[typ];
    if (!kod || !Number.isSafeInteger(id) || id <= 0 || id >= OSM_ID_STEG) return null;
    return String(kod * OSM_ID_STEG + id);
}
// ─────────────────────────────────────────────────────────────────────────────

/** Samma platstyper som kontraktets restaurang- och kafeskylt (POI_SIGNS). */
export const MAT_AMENITIES = ['restaurant', 'fast_food', 'cafe'] as const;

const MAT_FILTER = `["amenity"~"^(${MAT_AMENITIES.join('|')})$"][~"^(website|contact:website)$"~"."]`;

/** Overpass-frågan: matställen med sajt i Sverige, eller i en ruta (provkörning). */
export function skyltbildQuery(bbox?: readonly [number, number, number, number]): string {
    if (bbox) {
        return `[out:json][timeout:120];\nnwr${MAT_FILTER}(${bbox.join(',')});\nout tags;`;
    }
    return `[out:json][timeout:300];
area["ISO3166-1"="SE"][admin_level=2]->.se;
nwr${MAT_FILTER}(area.se);
out tags;`;
}

/**
 * Färre kandidater än så här = Overpass gav ett halvt svar. Mätt 1/12: 7 317
 * matställen med sajt, varav runt 1 400 kedjor.
 */
export const SKYLTBILD_MIN_KANDIDATER = 3000;
/**
 * Färre bilder än så här = hämtningen gick snett (nätet nere). Filen skrivs
 * inte över. Provkörningen i centrala Göteborg 1/12 gav 77 bilder av 448
 * matställen med egen sajt (17 %), alltså runt 900 i hela Sverige.
 */
export const SKYLTBILD_MIN_BILDER = 300;

/**
 * Sajter vars delningsbild inte är ställets egen: sociala medier (profilbilden,
 * länkar som går ut), utkörningstjänster och recensionssajter (deras bilder,
 * inte ställets) och kartlänkar.
 */
const FRAMMANDE_VARDAR = [
    'facebook.com', 'fb.com', 'fb.me', 'instagram.com', 'tiktok.com', 'twitter.com', 'x.com',
    'linktr.ee', 'youtube.com', 'wolt.com', 'foodora.se', 'ubereats.com', 'tripadvisor.com',
    'tripadvisor.se', 'google.com', 'goo.gl', 'g.page', 'maps.app.goo.gl', 'yelp.com',
];

export interface Sparrlista {
    /** Kaklens feature-id:n (osmSkyltId) för ställen som bett oss ta bort bilden. */
    nycklar?: string[];
    /** Hela sajter som inte vill synas, utan www. */
    domaner?: string[];
}

export interface Kandidat {
    /** Kaklens feature-id, filens nyckel. */
    nyckel: string;
    namn: string | null;
    /** Sajtens adress, normaliserad till http(s) med schema. */
    sajt: string;
}

const utanWww = (host: string) => host.toLowerCase().replace(/^www\./, '');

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

interface OverpassElement {
    type?: string;
    id?: number;
    tags?: Record<string, string>;
}

/**
 * Overpass-svarets matställen som kandidater. Hoppar över kedjor
 * (brand:wikidata - kedjans bild är allmän), sajter som inte är ställets
 * egna, spärrade ställen och spärrade sajter.
 */
export function parseKandidater(json: unknown, sparr: Sparrlista = {}): Kandidat[] {
    const elements = (json as { elements?: unknown })?.elements;
    if (!Array.isArray(elements)) return [];
    const sparradeNycklar = new Set(sparr.nycklar ?? []);
    const sparradeDomaner = (sparr.domaner ?? []).map(utanWww);
    const out: Kandidat[] = [];
    for (const raw of elements as OverpassElement[]) {
        const tags = raw?.tags ?? {};
        if (!(MAT_AMENITIES as readonly string[]).includes(tags.amenity)) continue;
        if (tags['brand:wikidata']) continue;
        const nyckel = osmSkyltId(raw.type ?? '', raw.id ?? NaN);
        if (!nyckel || sparradeNycklar.has(nyckel)) continue;
        const sajt = normaliseraSajt(tags.website ?? tags['contact:website']);
        if (!sajt) continue;
        const host = new URL(sajt).hostname;
        if (underDomän(host, FRAMMANDE_VARDAR) || underDomän(host, sparradeDomaner)) continue;
        out.push({ nyckel, namn: (tags.name ?? '').trim() || null, sajt });
    }
    return out.sort((a, b) => a.nyckel.localeCompare(b.nyckel));
}

/**
 * Ta bort ställen vars sajt bor på en domän som flera ställen delar: en
 * operatörs portal (hors.se för campusrestaurangerna i Växjö gav allmänna
 * matbilder, och fel ställes bild på sidorna), en restauranggrupp eller en
 * kedja utan brand-tagg. Provkörningen 1/12 visade att delningsbilden där
 * nästan aldrig är ställets egen.
 */
export function utanDeladeSajter(kandidater: readonly Kandidat[]): Kandidat[] {
    const ställen = new Map<string, Set<string>>();
    const värd = (k: Kandidat) => utanWww(new URL(k.sajt).hostname);
    for (const k of kandidater) ställen.set(värd(k), (ställen.get(värd(k)) ?? new Set()).add(k.nyckel));
    return kandidater.filter(k => (ställen.get(värd(k))?.size ?? 0) === 1);
}

const ENTITETER: Record<string, string> = { amp: '&', quot: '"', apos: "'", lt: '<', gt: '>' };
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

const OG_NAMN = ['og:image:secure_url', 'og:image:url', 'og:image'];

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

/** Ord i ett ställes namn som inte säger vilket ställe det är. */
const ALLMÄNNA_ORD = new Set([
    'restaurang', 'restaurant', 'cafe', 'kafe', 'kaffe', 'bar', 'pub', 'pizzeria', 'pizza', 'grill', 'grillen',
    'kok', 'koket', 'bistro', 'krog', 'krogen', 'konditori', 'bageri', 'sushi', 'thai', 'kebab', 'burger',
    'och', 'the', 'and', 'ab', 'hb', 'med', 'hos',
]);

/** Spelsajter som tagit över en utgången restaurangdomän (Mikado i Göteborg 1/12). */
const SPELORD = /\b(casino|kasino|bonus|betting|slots?|poker|odds|spelbolag)\b/;

/**
 * Sidan är ställets egen: dess titel nämner ställets namn, och den handlar
 * inte om spel. Provkörningen i Göteborg 1/12 2026 gav en casinoannons för
 * Mikado, vars domän tagits över, och en stjärnhimmel för In Between.
 * Namnlösa ställen går inte att kontrollera och får ingen bild.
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
    return ord.some(w => titlar.includes(` ${w} `));
}

/**
 * Sidans delningsbild (og:image) som en https-adress, eller null. Relativa
 * adresser löses mot sidans adress, och http lyfts till https: vadkul.se är
 * https och webbläsaren visar inte en http-bild där.
 */
export function extraheraOgImage(html: string, sidUrl: string): string | null {
    const träffar = new Map<string, string>();
    for (const m of html.matchAll(/<meta\b[^>]*>/gi)) {
        const a = attribut(m[0]);
        const namn = (a.property ?? a.name ?? '').toLowerCase();
        if (OG_NAMN.includes(namn) && a.content && !träffar.has(namn)) träffar.set(namn, a.content);
    }
    const rå = OG_NAMN.map(n => träffar.get(n)).find(Boolean);
    if (!rå) return null;
    try {
        const url = new URL(avkoda(rå.trim()), sidUrl);
        if (url.protocol === 'http:') url.protocol = 'https:';
        return url.protocol === 'https:' ? url.toString() : null;
    } catch {
        return null;
    }
}

/**
 * Bilden kan visa stället:
 * - inte Facebooks eller Instagrams bildserver (länken går ut),
 * - inte SVG, PNG eller GIF: grafikformaten. Provkörningen i Växjö 1/12 gav
 *   en logga som PNG, och foton sparas som JPEG eller WebP,
 * - inte en fil som heter logga, ikon eller platshållare,
 * - inte en bloggbild (An Viets startsida delade ett pajrecept).
 */
export function bildDuger(bild: string): boolean {
    let url: URL;
    try {
        url = new URL(bild);
    } catch {
        return false;
    }
    if (url.protocol !== 'https:') return false;
    if (/(^|\.)(fbcdn\.net|fbsbx\.com|cdninstagram\.com)$/i.test(url.hostname)) return false;
    let sökväg: string;
    try {
        sökväg = decodeURIComponent(url.pathname).toLowerCase();
    } catch {
        sökväg = url.pathname.toLowerCase();
    }
    if (/\.(svg|png|gif)$/.test(sökväg)) return false;
    // Bloggbilder och videoaffischer: sajtbyggarnas bakgrundsvideor är
    // arkivbilder (In Betweens stjärnhimmel från GoDaddy, Göteborg 1/12).
    if (/blog|video/.test(sökväg)) return false;
    const fil = sökväg.split('/').pop() ?? '';
    return !/(logo|logga|favicon|icon|ikon|placeholder|default)/.test(fil);
}

/** Svarets bildtyp kan vara ett foto: JPEG, WebP eller AVIF (se bildDuger). */
export function fotoTyp(contentType: string | null): boolean {
    return /^image\/(jpeg|jpg|pjpeg|webp|avif)\b/i.test((contentType ?? '').trim());
}

export interface Traff extends Kandidat {
    bild: string;
}

/** Samma bild med olika storleksparametrar räknas som samma bild. */
const bildUtanFraga = (bild: string) => bild.split('?')[0].split('#')[0];

/**
 * Behåll bara bilder som är ställets egna: en bild som flera ställen delar
 * (gemensam sajt, kedja utan brand-tagg, samma ägare) visar inget av dem.
 */
export function valjBilder(traffar: readonly Traff[]): Traff[] {
    const ställen = new Map<string, Set<string>>();
    for (const t of traffar) {
        const nyckel = bildUtanFraga(t.bild);
        ställen.set(nyckel, (ställen.get(nyckel) ?? new Set()).add(t.nyckel));
    }
    return traffar
        .filter(t => bildDuger(t.bild) && (ställen.get(bildUtanFraga(t.bild))?.size ?? 0) === 1)
        .sort((a, b) => a.nyckel.localeCompare(b.nyckel));
}

/** Filen, med stabil ordning så att en vecka utan ändringar ger samma fil. */
export function tillSkyltbildFil(traffar: readonly Traff[], byggd: string) {
    const bilder: Record<string, { bild: string; sajt: string }> = {};
    for (const t of [...traffar].sort((a, b) => a.nyckel.localeCompare(b.nyckel))) {
        bilder[t.nyckel] = { bild: t.bild, sajt: t.sajt };
    }
    return { byggd, bilder };
}
