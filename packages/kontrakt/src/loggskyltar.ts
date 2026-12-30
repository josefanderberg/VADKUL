/**
 * Loggskylten på kartan (#332, del av #232): restauranger och kaféer som
 * prenumererar på skylten (#330, 99 kr/månad) ritas som en lite större skylt
 * med sin logga och vägmärkets matsymbol liten ovanför. Josef 1/12 2026: "de
 * kan ju bli en lite större skylt och vara en liten matsymbol lite över den
 * skylten". Den tänds från zoom 14 på webben (13 i appen, #333), när vanliga
 * matställen tänds först vid 16 (Josef 1/12: "Ja, tidigare").
 *
 * VI HÅLLER SKYLTEN RÄTT (Josef 2/12: "Kan inte de ingå i premium för
 * restaurangskylten att vi uppdaterar?"): loggskylten står på prenumerationens
 * egen position med eget namn och egen hemsida, inte kaklens. Den vanliga
 * skylten på samma OSM-nyckel döljs, även när den står på fel plats.
 *
 * Kartan läser de aktiva skyltarna ur en liten lista (LOGGSKYLTAR_PATH), aldrig
 * posterna i Firestore. Listan byggs av webbens server ur
 * skyltPrenumerationer och CDN-cachas, så Firestore frågas några gånger i
 * timmen oavsett antalet besökare (samma mönster som dagens mest öppnade,
 * #318). Varje skylt bär när den slocknar (`till`), så en uppsagd skylt
 * släcks i rätt stund även ur en cachad lista.
 *
 * LOGGAN läggs in av oss när stället skickat den och vi godkänt den (#331).
 * Den ligger på vår egen domän (LOGGA_MAPP), så kartan får rita den utan
 * CORS. Utan godkänd logga ritas skylten med ställets namn på plattan i
 * stället, så den som betalat syns från första dagen.
 *
 * EGNA NÅLAR (#462): föreningar, företag och arrangörer sätter skylten på en
 * egen punkt (typen verksamhet). De har ingen symbol ovanför tavlan
 * (Josef 17/12: "Ingen symbol") och följer inget kartval: de är annonser,
 * inte en platstyp man slår av.
 *
 * DELAS AV WEBBEN OCH APPEN. Ren modul: inget kartbibliotek importeras.
 */
import { lasHyrtHus, lasVaror, medVarubilder, medVarufilmer, SPELHUS, spelhusHojd, type HyrtHus, type Vara } from './hyrdaHus';
import { POI_SIGN_HIT, type PoiSignStyleLayer } from './poiSigns';
import { osmFranSkyltId } from './skyltbilder';
import {
    arEgenSkyltId, lasSkyltNiva, lasSkyltSymbol, skyltSymbolFor, type SkyltSymbol, SKYLT_ADRESS_MAX, SKYLT_EGEN_TYP, SKYLT_FRIST_MS, SKYLT_KOP_NIVAER, SKYLT_NIVA_INFO, SKYLT_NIVAER,
    SKYLT_SAJT_MAX, SKYLT_STANDARD_NIVA, SKYLT_TYPER, skyltAktiv,
    type SkyltNiva, type SkyltPrenumerationLage, type SkyltTyp,
} from './skyltPrenumeration';
import { SKYLT_NAMN_MAX } from './skyltUndantag';

/** Listan med aktiva loggskyltar på vadkul.se (webbens API, CDN-cachad). */
export const LOGGSKYLTAR_PATH = '/api/skyltar';

/** Loggornas mapp på vadkul.se (webbens public/). */
export const LOGGA_MAPP = '/skyltloggor/';

export const LOGGSKYLT_LAYER_ID = 'vadkul-poi-signs-logga';
export const LOGGSKYLT_SOURCE_ID = 'vadkul-loggskyltar';
/** Webben. Appen tänder skyltarna ett steg tidigare (#251), alltså 13. */
export const LOGGSKYLT_MIN_ZOOM = 14;

/**
 * Ett lager per nivå (#465), eftersom ett lagers startzoom inte kan bero på
 * skylten. Gatan behåller det gamla id:t. Dyrare nivåer ligger överst och
 * vinner en krock.
 */
export function loggskyltLayerId(niva: SkyltNiva, hus = false): string {
    const id = niva === 'gatan' ? LOGGSKYLT_LAYER_ID : `${LOGGSKYLT_LAYER_ID}-${niva}`;
    return hus ? `${id}-hus` : id;
}
/** Alla loggskyltlager: husskyltarnas och de tecknades, per nivå. */
export const LOGGSKYLT_LAYER_IDS: readonly string[] = [
    ...SKYLT_KOP_NIVAER.map(n => loggskyltLayerId(n, true)),
    ...SKYLT_NIVAER.map(n => loggskyltLayerId(n)),
];

/**
 * Loggskyltens tryckyta kring stolpens fot, i skärmpixlar. Skylten är högre
 * och bredare än de vanliga (POI_SIGN_HIT): matsymbolen sitter överst.
 */
export const LOGGSKYLT_HIT = { halfWidth: 30, above: 68, below: POI_SIGN_HIT.below } as const;

/**
 * Hur mycket lägre en skylt utan symbol är (#462): symbolen plus luften under
 * den (webbens ritning: 20 + 2 px). Skyltkortet står så mycket lägre.
 */
export const LOGGSKYLT_SYMBOL_HOJD = 22;

/**
 * En fri bild (#504) får samma ruta på kartan som spelhuset, står på platsen
 * och skalas så stor den ryms, med sina egna proportioner.
 */
export const FRI_BILD_LUFT = 3;
export function friBildRuta(bredd: number, hojd: number): { x: number; y: number; bredd: number; hojd: number } | null {
    if (!(bredd > 0) || !(hojd > 0)) return null;
    const maxB = SPELHUS.bredd - FRI_BILD_LUFT * 2;
    const maxH = SPELHUS.hojd - FRI_BILD_LUFT * 2;
    const skala = Math.min(maxB / bredd, maxH / hojd);
    const [b, h] = [bredd * skala, hojd * skala];
    return { x: (SPELHUS.bredd - b) / 2, y: SPELHUS.hojd - FRI_BILD_LUFT - h, bredd: b, hojd: h };
}

export interface Loggskylt {
    /** Kaklens feature-id som sträng (skyltNyckel), eller den egna nålens nyckel. Samma nyckel som posten. */
    skyltId: string;
    typ: SkyltTyp;
    /** Ställets eget namn (från teckningen). */
    namn: string;
    lat: number;
    lng: number;
    adress?: string;
    sajt?: string;
    /** Godkänd logga, en sökväg under LOGGA_MAPP. Saknas = namnet på plattan. */
    logga?: string;
    /** Vit logga på genomskinlig botten: rita den på mörk botten. */
    loggaLjus?: true;
    /** Bilden täcker hela tavlan (helbild, #465) i stället för att stå på vitt. */
    loggaFyll?: true;
    /** Bilden står fritt i sin egen form, utan tavla och stolpe (#504). */
    loggaFri?: true;
    /** Matsymbolen på en egen nål (#508). Ett märke får den av typen. */
    symbol?: SkyltSymbol;
    /** När skylten slocknar (ms), null = tills vidare. */
    till: number | null;
    /** Hur långt ut skylten syns (#465). Saknas i listan = gatan. */
    niva: SkyltNiva;
    /** Vår egen "Vill du synas här?"-skylt (#465): leder till köpet. */
    hus?: true;
    /** Ett eget spelhus i företagets färg i stället för tavlan (#488). */
    hyrtHus?: HyrtHus;
    /** Erbjudandena man bläddrar i när man trycker på huset (#488). */
    varor?: Vara[];
}

const TEXT_MAX = { namn: SKYLT_NAMN_MAX, adress: SKYLT_ADRESS_MAX, sajt: SKYLT_SAJT_MAX } as const;

function text(v: unknown, max: number): string | null {
    if (typeof v !== 'string') return null;
    // eslint-disable-next-line no-control-regex
    const ren = v.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
    return ren && ren.length <= max ? ren : null;
}

function sajtUrl(v: unknown): string | null {
    const t = text(v, TEXT_MAX.sajt);
    if (!t) return null;
    try {
        const url = new URL(t);
        return url.protocol === 'https:' || url.protocol === 'http:' ? url.toString() : null;
    } catch {
        return null;
    }
}

const LOGGA_RE = /^\/skyltloggor\/[A-Za-z0-9][A-Za-z0-9._-]{0,80}\.(png|jpe?g|webp)(\?v=[A-Za-z0-9]{1,20})?$/;

/**
 * En godkänd loggas sökväg, eller null. Bara filer på vår egen domän under
 * LOGGA_MAPP: kartan ritar loggan på en canvas, och en bild från en annan
 * domän utan CORS går inte att rita där. Ingen svg (kan bära skript).
 */
export function loggaSokvag(v: unknown): string | null {
    return typeof v === 'string' && LOGGA_RE.test(v) && !v.includes('..') ? v : null;
}

const FILM_RE = /^\/skyltloggor\/[A-Za-z0-9][A-Za-z0-9._-]{0,80}\.mp4(\?v=[A-Za-z0-9]{1,20})?$/;
/** En godkänd films sökväg (#501), eller null. Bara mp4 ur vår egen mapp. */
export function filmSokvag(v: unknown): string | null {
    return typeof v === 'string' && FILM_RE.test(v) && !v.includes('..') ? v : null;
}

/** När skylten slocknar (ms), med samma regler som skyltAktiv. null = tills vidare. */
export function loggskyltSlut(lage: SkyltPrenumerationLage): number | null {
    if (lage.avslutasMs != null) return lage.avslutasMs;
    if (lage.periodSlutMs != null) return lage.periodSlutMs + SKYLT_FRIST_MS;
    return null;
}

/** Posten i Firestore, med tiderna redan omräknade till ms (serverns sak). */
export interface LoggskyltPost extends SkyltPrenumerationLage {
    skyltId?: unknown;
    typ?: unknown;
    namn?: unknown;
    lat?: unknown;
    lng?: unknown;
    adress?: unknown;
    sajt?: unknown;
    logga?: unknown;
    loggaLjus?: unknown;
    loggaFyll?: unknown;
    loggaFri?: unknown;
    niva?: unknown;
    symbol?: unknown;
    /** Tillägget med hus och varor är påslaget (#488). Bara vi sätter det. */
    husTillagg?: unknown;
    hyrtHus?: unknown;
    varor?: unknown;
    /** Godkända varubilder: { varans id: sökväg }. */
    varuBilder?: unknown;
    /** Godkända varufilmer (#501), på samma form. */
    varuFilmer?: unknown;
}

/**
 * Posten som loggskylt, eller null när den inte ska synas nu (inte aktiv,
 * eller trasig). Används av servern som bygger listan.
 */
export function loggskyltFranPost(post: LoggskyltPost, nuMs: number): Loggskylt | null {
    if (!skyltAktiv(post, nuMs)) return null;
    // Hus och varor följer bara med när tillägget är påslaget, och en varas
    // bild kommer bara ur de godkända (varuBilder).
    const med = post.husTillagg === true;
    const varor = med ? lasVaror(post.varor) : null;
    return lasLoggskylt({
        ...post,
        till: loggskyltSlut(post),
        hyrtHus: med ? post.hyrtHus : undefined,
        varor: varor?.ok
            ? medVarufilmer(medVarubilder(varor.varor, post.varuBilder, loggaSokvag), post.varuFilmer, filmSokvag)
            : undefined,
    }, nuMs);
}

/** En rad ur listan, kontrollerad. Okända fält faller bort tyst. */
function lasLoggskylt(raw: unknown, nuMs: number): Loggskylt | null {
    if (!raw || typeof raw !== 'object') return null;
    const r = raw as Record<string, unknown>;
    const skyltId = typeof r.skyltId === 'string' || typeof r.skyltId === 'number' ? String(r.skyltId) : '';
    if (!/^\d+$/.test(skyltId)) return null;
    const egen = arEgenSkyltId(skyltId);
    if (!egen && !osmFranSkyltId(skyltId)) return null;
    const typ = SKYLT_TYPER.find(t => t === r.typ);
    // Egen nål = verksamhet, märke = matställe (samma regel som teckningen).
    if (!typ || egen !== (typ === SKYLT_EGEN_TYP)) return null;
    const namn = text(r.namn, TEXT_MAX.namn);
    if (!namn) return null;
    const { lat, lng } = r;
    if (typeof lat !== 'number' || typeof lng !== 'number' || !Number.isFinite(lat) || !Number.isFinite(lng)
        || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
    const till = typeof r.till === 'number' && Number.isFinite(r.till) ? r.till : null;
    if (till !== null && nuMs >= till) return null;
    const skylt: Loggskylt = { skyltId: String(Number(skyltId)), typ, namn, lat, lng, till, niva: lasSkyltNiva(r.niva) };
    if (r.hus === true && egen) skylt.hus = true;
    const symbol = egen && !skylt.hus ? lasSkyltSymbol(r.symbol) : null;
    if (symbol) skylt.symbol = symbol;
    const adress = text(r.adress, TEXT_MAX.adress);
    if (adress) skylt.adress = adress;
    const sajt = sajtUrl(r.sajt);
    if (sajt) skylt.sajt = sajt;
    const logga = loggaSokvag(r.logga);
    if (logga) {
        skylt.logga = logga;
        if (r.loggaLjus === true) skylt.loggaLjus = true;
        if (r.loggaFyll === true) skylt.loggaFyll = true;
        if (r.loggaFri === true) skylt.loggaFri = true;
    }
    if (r.hyrtHus) {
        const hus = lasHyrtHus(r.hyrtHus);
        if (hus.ok) skylt.hyrtHus = hus.hus;
    }
    if (Array.isArray(r.varor) && r.varor.length) {
        const varor = lasVaror(r.varor);
        if (varor.ok) {
            const filer = (falt: 'bild' | 'film') => Object.fromEntries((r.varor as Record<string, unknown>[]).map(v => [String(v.id), v[falt]]));
            skylt.varor = medVarufilmer(medVarubilder(varor.varor, filer('bild'), loggaSokvag), filer('film'), filmSokvag);
        }
    }
    return skylt;
}

/**
 * Läser listan som kartan hämtar ({ skyltar: [...] }). Trasiga rader och
 * skyltar som redan slocknat faller bort; en och samma skylt bara en gång.
 */
export function lasLoggskyltar(json: unknown, nuMs: number): Loggskylt[] {
    const rader = (json as { skyltar?: unknown } | null)?.skyltar;
    if (!Array.isArray(rader)) return [];
    const sedda = new Set<string>();
    const ut: Loggskylt[] = [];
    for (const rad of rader) {
        const s = lasLoggskylt(rad, nuMs);
        if (!s || sedda.has(s.skyltId)) continue;
        sedda.add(s.skyltId);
        ut.push(s);
    }
    return ut;
}

// ── Kartan ───────────────────────────────────────────────────────────────────

const BILD_PREFIX = 'vadkul-loggskylt-';

/** Skyltens egen bild i kartan: loggan eller namnplattan ritas per ställe. */
export function loggskyltBildId(skyltId: string): string {
    return BILD_PREFIX + skyltId;
}
/** Skyltens nyckel bakom ett bild-id, eller null om bilden inte är en loggskylt. */
export function loggskyltIdFranBild(id: string): string | null {
    if (!id.startsWith(BILD_PREFIX)) return null;
    const rest = id.slice(BILD_PREFIX.length);
    return /^\d+$/.test(rest) ? rest : null;
}

/**
 * Den egna nålens kind (#462). Finns inte i kaklen: trycket känner igen den
 * som en loggskylt, och kartvalet har ingen typ som slår av den.
 */
export const LOGGSKYLT_VERKSAMHET_KIND = 'vadkul-verksamhet';

/** Kaklens kind för skylttypen: trycket läser skylten som en vanlig skylt. */
const KIND: Record<SkyltTyp, string> = { restaurang: 'restaurant', kafe: 'cafe', verksamhet: LOGGSKYLT_VERKSAMHET_KIND };

/**
 * Vägmärkets matsymbol över tavlan eller huset, eller null. En egen nål har en
 * bara när ägaren sagt vad den är (#508), och en fri bild (#504) aldrig: den
 * är själv symbolen.
 */
export function loggskyltSymbol(s: Pick<Loggskylt, 'typ' | 'symbol' | 'logga' | 'loggaFri' | 'hyrtHus'>): SkyltSymbol | null {
    return !s.hyrtHus && s.logga && s.loggaFri ? null : skyltSymbolFor(s);
}

/** Bildens höjd på kartan över platsen, ungefär: kortet och trycket räknar med den. */
export function loggskyltHojd(s: Pick<Loggskylt, 'typ' | 'symbol' | 'logga' | 'loggaFri' | 'hyrtHus'>): number {
    const symbol = loggskyltSymbol(s);
    if (s.hyrtHus || (s.logga && s.loggaFri)) return spelhusHojd(!!symbol);
    return LOGGSKYLT_HIT.above - (symbol ? 0 : LOGGSKYLT_SYMBOL_HOJD);
}

/**
 * Skyltarna som GeoJSON. Feature-id = kaklens feature-id, så att trycket,
 * skyltbilderna och "Fel på skylten?" hittar rätt ställe. `kind` och `name`
 * som i kaklen, så skyltkortet läser loggskylten som en vanlig skylt.
 */
export function loggskyltGeoJson(skyltar: readonly Loggskylt[]) {
    return {
        type: 'FeatureCollection' as const,
        features: skyltar.map(s => ({
            type: 'Feature' as const,
            id: Number(s.skyltId),
            geometry: { type: 'Point' as const, coordinates: [s.lng, s.lat] as [number, number] },
            properties: {
                kind: KIND[s.typ],
                name: s.namn,
                bild: loggskyltBildId(s.skyltId),
                // Namnet står på plattan när loggan saknas, annars under
                // skylten. Ett spelhus har ingen platta: namnet står under.
                logga: Boolean(s.logga || s.hyrtHus),
                niva: s.niva,
                hus: s.hus === true,
            },
        })),
    };
}

export interface LoggskyltLayerOptions {
    /**
     * Gatunivåns startzoom. Utelämnad = LOGGSKYLT_MIN_ZOOM (webben). De andra
     * nivåerna flyttas lika mycket (appen tänder allt ett steg tidigare).
     */
    minZoom?: number;
    /**
     * Gatunivåns startzoom för just husskyltarna. Utelämnad = minZoom. Appen
     * öppnar på zoom 11 och ska då visa seriens första skylt (Josef 22/12),
     * så där följer husskyltarna webbens steg fast de tecknade tänds tidigare.
     */
    husMinZoom?: number;
    /**
     * Lagrets nivå (#465): bara skyltarna på nivån, från nivåns zoom. Utelämnad
     * = alla skyltar i ett lager från minZoom (före nivåerna).
     */
    niva?: SkyltNiva;
    /**
     * Husskyltarnas lager (true) eller de tecknades (false). Utelämnad = båda.
     * Husskyltarna är en serie (Josef 21/12: "bara en av dem åt gången"):
     * varje nivå syns bara tills nästa nivå tänds, så det står en åt gången.
     */
    hus?: boolean;
    /** Stilens font för namnet (samma som skyltlagren). */
    font?: string[];
    /** Faktor på skyltens storlek, som addPoiSignLayers iconScale. */
    iconScale?: number;
}

/**
 * Loggskyltarnas lager. Läggs DIREKT OVANFÖR de vanliga skyltlagren och under
 * eventens brickor och titlar. Loggskylten krockar inte (#465, Josef 21/12):
 * den ritas alltid och tar ingen plats, så den döljs aldrig av eventen och
 * knuffar aldrig undan dem - brickorna ritas ovanpå den. Ersätter #420 för
 * just loggskyltarna; de vanliga skyltarna ger vika som förut.
 */
export function loggskyltLayer(options: LoggskyltLayerOptions = {}): PoiSignStyleLayer {
    const gatan = (options.hus ? options.husMinZoom : undefined) ?? options.minZoom ?? LOGGSKYLT_MIN_ZOOM;
    const niva = options.niva;
    const from = niva ? gatan + SKYLT_NIVA_INFO[niva].minZoom - SKYLT_NIVA_INFO.gatan.minZoom : gatan;
    const scale = options.iconScale ?? 1;
    // Samma typurval som de vanliga skyltlagren: kartvalet i profilen
    // (#459, kartVal.ts) slår av loggskyltarna med restaurang- och kafévalet.
    // De egna nålarna (#462) har ingen sådan typ och syns alltid.
    const typUrval = ['match', ['get', 'kind'], Object.values(KIND), true, false];
    const hus = options.hus;
    const delar: unknown[] = [typUrval];
    if (niva) delar.push(['==', ['coalesce', ['get', 'niva'], SKYLT_STANDARD_NIVA], niva]);
    if (hus !== undefined) delar.push(['==', ['coalesce', ['get', 'hus'], false], hus]);
    // Husskylten släcks när nästa nivå i serien tänds (Gatan, den sista, står kvar).
    const nästa = niva && hus ? SKYLT_NIVAER[SKYLT_NIVAER.indexOf(niva) - 1] : undefined;
    const tills = nästa ? gatan + SKYLT_NIVA_INFO[nästa].minZoom - SKYLT_NIVA_INFO.gatan.minZoom : undefined;
    return {
        id: niva ? loggskyltLayerId(niva, hus === true) : LOGGSKYLT_LAYER_ID,
        type: 'symbol',
        source: LOGGSKYLT_SOURCE_ID,
        minzoom: from,
        ...(tills !== undefined ? { maxzoom: tills } : {}),
        filter: delar.length > 1 ? ['all', ...delar] : typUrval,
        layout: {
            'icon-image': ['get', 'bild'],
            'icon-size': ['interpolate', ['linear'], ['zoom'], from, 0.85 * scale, Math.max(16, from + 1), scale],
            'icon-anchor': 'bottom',
            // Skylten syns ALLTID (Josef 21/12: "inte är med i den prioriteringen.
            // utan alltid synas, men med ett lägre z-index"): den ritas även där en
            // bricka eller titel står, och tar ingen plats i krockräkningen, så
            // eventen placeras som om den inte fanns. Lagret ligger under eventen,
            // så en bricka ritas ovanpå skylten. Namnet under ger vika som förut.
            'icon-allow-overlap': true,
            'icon-ignore-placement': true,
            'icon-optional': false,
            'text-field': ['case', ['get', 'logga'], ['get', 'name'], ''],
            'text-ignore-placement': true,
            'text-font': options.font ?? ['Montserrat SemiBold', 'Open Sans Bold', 'Noto Sans Regular'],
            'text-size': 11,
            'text-anchor': 'top',
            'text-offset': [0, 0.25],
            'text-max-width': 8,
            'text-optional': true,
        },
        paint: {
            'text-color': '#12384f',
            'text-halo-color': 'rgba(255,255,255,0.92)',
            'text-halo-width': 1.4,
        },
    };
}

/** Alla nivåers lager, billigast först (läggs till i den ordningen). */
export function loggskyltLayers(options: Omit<LoggskyltLayerOptions, 'niva' | 'hus'> = {}): PoiSignStyleLayer[] {
    // Husskyltarna underst: en tecknad skylt vinner alltid en krock mot dem.
    return [
        ...SKYLT_KOP_NIVAER.map(niva => loggskyltLayer({ ...options, niva, hus: true })),
        ...SKYLT_NIVAER.map(niva => loggskyltLayer({ ...options, niva, hus: false })),
    ];
}

/**
 * Filtret på matställenas vanliga skyltlager: dölj skylten på samma OSM-nyckel
 * som en loggskylt, så att samma ställe inte står två gånger (även när kaklens
 * skylt står på en gammal plats). Utgår från lagrets nuvarande filter; ingen
 * loggskylt = filtret oförändrat.
 */
export function doljUnderLoggskyltar(filter: unknown, skyltar: readonly Loggskylt[]): unknown {
    const ids = skyltar.map(s => Number(s.skyltId));
    if (ids.length === 0 || filter === undefined) return filter;
    // match, inte in: appens MapLibre Native kan läsa ett filter som börjar
    // med "in" som det äldre filterformatet (se addPoiSignLayers).
    return ['all', filter, ['match', ['id'], ids, false, true]];
}

// ── Skylten som färdig bild (appen, #333) ────────────────────────────────────

/**
 * Appens karta har ingen canvas att rita loggskylten på. Webben ritar den
 * därför färdig, med samma mått och lutning som kartans canvas, på en egen
 * adress (LOGGSKYLT_BILD_PATH), och appen lägger bilden i kartan. Adressen
 * bär allt som ritas, så servern läser ingen post och CDN:en cachar bilden
 * per skylt och loggversion.
 */
export const LOGGSKYLT_BILD_PATH = '/api/skyltar/bild';
/** Bildens pixeltäthet: telefonernas skärmar är 3x (lagret skalar ner lika mycket). */
export const LOGGSKYLT_BILD_TATHET = 3;
/** Höjs när ritningen ändras, så att gamla bilder inte står kvar i cachen. */
export const LOGGSKYLT_BILD_VERSION = '2';

/** Fälten bilden ritas av. */
export type LoggskyltBild = Pick<Loggskylt, 'typ' | 'namn' | 'logga' | 'loggaLjus' | 'loggaFyll' | 'loggaFri' | 'hus' | 'hyrtHus' | 'symbol'>;

/** Bildens adress (utan värd) för en skylt. */
export function loggskyltBildHref(s: LoggskyltBild): string {
    // Spelhusen (#488) ser likadana ut per färg: en bild per färg i cachen.
    if (s.hyrtHus) {
        const symbol = loggskyltSymbol(s);
        return `${LOGGSKYLT_BILD_PATH}?${new URLSearchParams({ spelhus: s.hyrtHus.farg, ...(symbol ? { symbol } : {}), v: LOGGSKYLT_BILD_VERSION })}`;
    }
    const q = new URLSearchParams({ typ: s.typ, namn: s.namn });
    if (s.logga) q.set('logga', s.logga);
    if (s.logga && s.loggaLjus) q.set('ljus', '1');
    if (s.logga && s.loggaFyll) q.set('fyll', '1');
    if (s.logga && s.loggaFri) q.set('fri', '1');
    if (s.hus) q.set('hus', '1');
    if (s.typ === SKYLT_EGEN_TYP && loggskyltSymbol(s)) q.set('symbol', s.symbol!);
    q.set('v', LOGGSKYLT_BILD_VERSION);
    return `${LOGGSKYLT_BILD_PATH}?${q.toString()}`;
}

/** Tillbaka från adressen till det som ska ritas, eller null om den är fel. */
export function lasLoggskyltBild(q: { get(k: string): string | null }): LoggskyltBild | null {
    const symbol = lasSkyltSymbol(q.get('symbol'));
    const spelhus = q.get('spelhus');
    if (spelhus !== null) {
        const svar = lasHyrtHus({ farg: spelhus });
        return svar.ok ? { typ: SKYLT_EGEN_TYP, namn: 'Hus', hyrtHus: svar.hus, ...(symbol ? { symbol } : {}) } : null;
    }
    const typ = SKYLT_TYPER.find(t => t === q.get('typ'));
    if (!typ) return null;
    const namn = text(q.get('namn'), TEXT_MAX.namn);
    if (!namn) return null;
    const ut: LoggskyltBild = { typ, namn };
    if (symbol && typ === SKYLT_EGEN_TYP) ut.symbol = symbol;
    const logga = q.get('logga');
    if (logga !== null) {
        const sokvag = loggaSokvag(logga);
        if (!sokvag) return null;
        ut.logga = sokvag;
        if (q.get('ljus') === '1') ut.loggaLjus = true;
        if (q.get('fyll') === '1') ut.loggaFyll = true;
        if (q.get('fri') === '1') ut.loggaFri = true;
    }
    // En husskylt är alltid en egen nål utan logga.
    if (q.get('hus') === '1') {
        if (typ !== SKYLT_EGEN_TYP || ut.logga) return null;
        ut.hus = true;
    }
    return ut;
}
