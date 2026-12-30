/**
 * Prenumerationen på skylten (#330, del av #232): ett ställe, en förening
 * eller ett företag betalar 99 kr i månaden och får en större skylt med sin
 * logga på kartan (#332). Josef 1/12 2026: "vi behöver att folk betalar lite
 * ... så kanske man kan prenumerera på den skylten."
 *
 * TVÅ VÄGAR IN (#462). Restauranger och kaféer tecknar via sitt märke på
 * kartan (nyckeln = kaklens OSM-id, matsymbolen över loggan). Alla andra
 * sätter en egen nål (typen 'verksamhet', egen nyckel, ingen symbol). Josef
 * 17/12 2026: "Det måste vara så ett eventföretag kan sätta dit en egen
 * skylt. Alltså göra det mer som en reklamplats också" och "det ser konstigt
 * ut när det står restaurang när vi inte är en matsida."
 *
 * Här bor reglerna som alla ytor delar: vad en teckning får innehålla, hur den
 * åker med i Stripes metadata och när en prenumeration räknas som aktiv.
 * Köpet görs bara på webben (/skylt): i apparna kräver Apple och Google sina
 * egna köp. Functions skapar Checkout-sessionen och skriver posten
 * (skyltPrenumerationer/{skyltId}, stängd för klienter), kartan läser
 * de aktiva ur en fil (#332). Ren modul.
 */
import type { PoiSignKey } from './poiSigns';
import { osmFranSkyltId, osmSkyltId } from './skyltbilder';
// Samma namngräns som undantagens nya namn: en skylt har plats för lika mycket.
import { SKYLT_NAMN_MAX } from './skyltUndantag';

/** Posterna, en per skylt. Doc-id = skyltens nyckel (skyltNyckel). */
export const SKYLT_PRENUMERATION_COLLECTION = 'skyltPrenumerationer';

/** Priset som visas (Josef 1/12 2026). Det riktiga beloppet bor i Stripe. */
export const SKYLT_PRIS_KR_MANAD = 99;

/**
 * Nivåerna (#465): hur långt ut skylten syns. Josef 21/12 2026: "att det finns
 * prenumerationstjänster ifrån vilken nivå de syns på ... den som syns sist
 * när man zoomar in är den billigaste." Gatan är den ursprungliga skylten.
 * Ordningen är billigast först. minZoom är webbens; appen tänder alla ett
 * steg tidigare (#251), som de vanliga skyltarna.
 */
export const SKYLT_NIVAER = ['gatan', 'stadsdelen', 'staden', 'landet'] as const;
export type SkyltNiva = typeof SKYLT_NIVAER[number];
/** Nivåerna man kan prenumerera på. Hela Sverige (#498) säljs bara som hus (husKop.ts). */
export const SKYLT_KOP_NIVAER = ['gatan', 'stadsdelen', 'staden'] as const satisfies readonly SkyltNiva[];
export type SkyltKopNiva = typeof SKYLT_KOP_NIVAER[number];

export interface SkyltNivaInfo {
    namn: string;
    /** Visat pris. Det riktiga beloppet bor i Stripe (ett pris per nivå). */
    prisKr: number;
    /** Webbkartans zoom där skylten tänds. */
    minZoom: number;
    /** En rad om var skylten syns. */
    syns: string;
}

export const SKYLT_NIVA_INFO: Record<SkyltKopNiva, SkyltNivaInfo> & { landet: Omit<SkyltNivaInfo, 'prisKr'> } = {
    gatan: { namn: 'Gatan', prisKr: SKYLT_PRIS_KR_MANAD, minZoom: 14, syns: 'Syns när man tittar på kvarteren runt dig.' },
    stadsdelen: { namn: 'Stadsdelen', prisKr: 249, minZoom: 12, syns: 'Syns över hela stadsdelen, innan kartans andra skyltar tänds.' },
    staden: { namn: 'Hela staden', prisKr: 499, minZoom: 10, syns: 'Syns så fort man öppnar staden. Högst tre i varje stad.' },
    landet: { namn: 'Hela Sverige', minZoom: 4, syns: 'Syns redan när man ser hela landet. Högst tre i Sverige.' },
};

/** Utan nivå (äldre poster och länkar) är skylten en gatuskylt. */
export const SKYLT_STANDARD_NIVA: SkyltNiva = 'gatan';

/** Nivån ur ett värde, eller standardnivån. */
export function lasSkyltNiva(v: unknown): SkyltNiva {
    return SKYLT_NIVAER.find(n => n === v) ?? SKYLT_STANDARD_NIVA;
}

/** Nivån att prenumerera på, eller standardnivån. */
export function lasSkyltKopNiva(v: unknown): SkyltKopNiva {
    return SKYLT_KOP_NIVAER.find(n => n === v) ?? 'gatan';
}

/** Högst så många på nivån Hela Sverige (#498), i hela landet. */
export const SKYLT_LANDET_MAX = 3;
/** Högst så många skyltar på nivån Hela staden inom radien (en stad). */
export const SKYLT_STADEN_MAX = 3;
export const SKYLT_STADEN_RADIE_KM = 15;

/** Avståndet i km mellan två punkter (haversine). */
export function skyltAvstandKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
    const rad = Math.PI / 180;
    const dLat = (b.lat - a.lat) * rad;
    const dLng = (b.lng - a.lng) * rad;
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
    return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * Finns det plats för en till skylt på nivån Hela staden här? `befintliga` =
 * de aktiva stadsskyltarna (utom den som tecknas, om den redan finns).
 */
export function stadenHarPlats(befintliga: readonly { lat: number; lng: number }[], plats: { lat: number; lng: number }): boolean {
    return befintliga.filter(b => skyltAvstandKm(b, plats) <= SKYLT_STADEN_RADIE_KM).length < SKYLT_STADEN_MAX;
}

/**
 * Köpsidorna på vadkul.se (#492). /skylt visar allt man kan köpa, och varje
 * köp har en egen adress: då ritar servern rätt sida från början och ingen
 * annan blinkar förbi. Allt ligger under /skylt, som iOS-appens universella
 * länkar undantar. Äldre adresser (/skylt?id=, ?hus=1, ?hantera=1) skickas
 * vidare av /skylt själv.
 */
export const SKYLT_SIDA = '/skylt';
export const SKYLT_KOP_SIDA = '/skylt/kop';
export const HUS_KOP_SIDA = '/skylt/hus';
export const SKYLT_MIN_SIDA = '/skylt/min';

/**
 * Parametern Stripe skickar tillbaka sessionen i efter köpet. iOS-appens
 * universella länkar undantar hela /skylt (public/.well-known), så returen
 * stannar i webbläsaren där bekräftelsen körs (samma läxa som #254).
 */
export const SKYLT_SESSION_PARAM = 'skylt_session';

/**
 * Skylttyperna. restaurang och kafe sitter på ett märke i kaklen (OSM-nyckel,
 * #232); verksamhet är en egen nål vem som helst sätter (#462).
 */
export const SKYLT_TYPER = ['restaurang', 'kafe', 'verksamhet'] as const;
export type SkyltTyp = typeof SKYLT_TYPER[number];

/** Typerna som sitter på ett märke i kaklen och bär vägmärkets matsymbol. */
export const SKYLT_MARKTYPER: readonly SkyltTyp[] = ['restaurang', 'kafe'];
/** Den egna nålens typ (#462): ingen symbol, ingen OSM-koppling. */
export const SKYLT_EGEN_TYP = 'verksamhet' as const satisfies SkyltTyp;

/**
 * Vad en egen nål är (#508, Josef 30/12: "kryssa i att det är en fik eller
 * restaurang. och då se att man får den mat symbolen över"). Bara symbolen:
 * typen är fortfarande verksamhet. Ett märke får sin symbol av typen.
 * Sedan #516 (Josef 30/12: "Lägg till de sex") också kartans andra sorter som
 * någon kan äga. Bad, bibliotek, park, lekplats, idrottsplan och naturreservat
 * är oftast kommunens eller statens och går inte att välja.
 */
export const SKYLT_SYMBOLER = ['restaurang', 'kafe', 'bio', 'teater', 'museum', 'golf', 'idrott', 'arena'] as const satisfies readonly PoiSignKey[];
export type SkyltSymbol = typeof SKYLT_SYMBOLER[number];
export function lasSkyltSymbol(v: unknown): SkyltSymbol | null {
    return SKYLT_SYMBOLER.find(s => s === v) ?? null;
}
/**
 * Matställena är de enda vars märke på kartan går att ta över. De andra
 * symbolerna (#516) sitter bara på egna nålar.
 */
export type SkyltMatTyp = Exclude<SkyltTyp, 'verksamhet'>;
export function lasSkyltMatTyp(v: unknown): SkyltMatTyp | null {
    return v === 'restaurang' || v === 'kafe' ? v : null;
}
/** Symbolen skylten eller huset bär överst, eller null. */
export function skyltSymbolFor(s: { typ: SkyltTyp; symbol?: SkyltSymbol | null }): SkyltSymbol | null {
    return s.typ === SKYLT_EGEN_TYP ? s.symbol ?? null : s.typ;
}

/**
 * Den egna nålens nyckel (#462). Samma form som kaklens feature-id, typkod *
 * 2^44 + löpnummer, men med typkoden 4, som OSM aldrig använder (1-3 = node,
 * way, relation). Nyckeln krockar alltså aldrig med ett märke, och allt som
 * läser OSM-id (skyltbilderna, undantagen) ser den som "inget OSM-objekt".
 */
const EGEN_KOD = 4;
const ID_STEG = 2 ** 44;
/** Löpnumrets tak: 2^40 räcker gott, och slumpen ryms i ett säkert heltal. */
const EGEN_MAX = 2 ** 40;

/** En egen nyckel ur ett löpnummer (1 .. 2^40), eller null. */
export function egenSkyltId(lopnummer: number): string | null {
    if (!Number.isSafeInteger(lopnummer) || lopnummer <= 0 || lopnummer > EGEN_MAX) return null;
    return String(EGEN_KOD * ID_STEG + lopnummer);
}

/** Är nyckeln en egen nål (#462)? */
export function arEgenSkyltId(v: unknown): boolean {
    const n = typeof v === 'string' && /^\d+$/.test(v) ? Number(v) : v;
    if (typeof n !== 'number' || !Number.isSafeInteger(n)) return false;
    const lop = n - EGEN_KOD * ID_STEG;
    return lop > 0 && lop <= EGEN_MAX;
}

/**
 * En ny egen nyckel. `slump` i [0, 1), som Math.random; webben skickar
 * crypto-slump. En krock (två lika nycklar) fångas ändå av köpet, som
 * vägrar en nyckel som redan har en aktiv skylt.
 */
export function nyEgenSkyltId(slump: number): string {
    const s = Number.isFinite(slump) ? Math.min(Math.max(slump, 0), 1 - Number.EPSILON) : 0;
    return egenSkyltId(1 + Math.floor(s * EGEN_MAX)) as string;
}

export const SKYLT_ADRESS_MAX = 120;
export const SKYLT_SAJT_MAX = 200;

/**
 * Ungefär Sveriges ruta. En skylt utanför är ett fel i anropet, inte ett
 * ställe vi visar.
 */
const SVERIGE = { latMin: 55, latMax: 69.1, lngMin: 10.9, lngMax: 24.2 } as const;

/**
 * Skyltens nyckel: kaklens feature-id som sträng (samma nyckel som
 * skyltbilderna och undantagen) eller en egen nåls nyckel (#462), annars
 * null.
 */
export function skyltNyckel(featureId: unknown): string | null {
    if (arEgenSkyltId(featureId)) return String(Number(featureId));
    const osm = osmFranSkyltId(featureId);
    return osm ? osmSkyltId(osm.typ, osm.id) : null;
}

export interface SkyltTeckning {
    /** skyltNyckel: kaklens feature-id, eller den egna nålens nyckel. */
    skyltId: string;
    typ: SkyltTyp;
    /** Namnet på skylten. Stället anger det själv (#332: vi håller skylten rätt). */
    namn: string;
    lat: number;
    lng: number;
    /** Gatuadressen, när stället anger den. */
    adress?: string;
    /** Ställets egen sida, alltid http(s). */
    sajt?: string;
    /** Hur långt ut skylten syns (#465). */
    niva: SkyltNiva;
    /** Matsymbolen på en egen nål (#508). */
    symbol?: SkyltSymbol;
}

export type SkyltTeckningSvar = { ok: true; teckning: SkyltTeckning } | { ok: false; fel: string };

/** Trimmad text utan styrtecken och med enkla mellanslag. */
function rensaText(v: unknown, max: number): string | null {
    if (typeof v !== 'string') return null;
    // eslint-disable-next-line no-control-regex
    const ren = v.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
    return ren && ren.length <= max ? ren : null;
}

function rensaSajt(v: unknown): string | null {
    const text = rensaText(v, SKYLT_SAJT_MAX);
    if (!text) return null;
    const medSchema = /^https?:\/\//i.test(text) ? text : `https://${text}`;
    try {
        const url = new URL(medSchema);
        if ((url.protocol !== 'https:' && url.protocol !== 'http:') || !url.hostname.includes('.')) return null;
        const ut = url.toString();
        return ut.length <= SKYLT_SAJT_MAX ? ut : null;
    } catch {
        return null;
    }
}

const tal = (v: unknown): number => (typeof v === 'string' && v.trim() !== '' ? Number(v) : typeof v === 'number' ? v : NaN);

/**
 * Läs en teckning ur ett anrop (eller ur Stripes metadata, där allt är
 * strängar). Felen är läsbara och visas för stället.
 */
export function lasSkyltTeckning(raw: unknown): SkyltTeckningSvar {
    const r = (raw ?? {}) as Record<string, unknown>;
    const skyltId = skyltNyckel(r.skyltId);
    if (!skyltId) return { ok: false, fel: 'Skylten kunde inte hittas. Välj platsen på kartan och försök igen.' };
    const typ = SKYLT_TYPER.find(t => t === r.typ);
    if (!typ) return { ok: false, fel: 'Skylten kunde inte hittas. Välj platsen på kartan och försök igen.' };
    // En egen nål har alltid typen verksamhet, ett märke aldrig: annars
    // kunde en egen nyckel få matsymbolen, eller ett märke tappa sin.
    if (arEgenSkyltId(skyltId) !== (typ === SKYLT_EGEN_TYP)) {
        return { ok: false, fel: 'Skylten kunde inte hittas. Välj platsen på kartan och försök igen.' };
    }
    const namn = rensaText(r.namn, SKYLT_NAMN_MAX);
    if (!namn) return { ok: false, fel: `Skriv ställets namn (högst ${SKYLT_NAMN_MAX} tecken).` };
    const lat = tal(r.lat);
    const lng = tal(r.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)
        || lat < SVERIGE.latMin || lat > SVERIGE.latMax || lng < SVERIGE.lngMin || lng > SVERIGE.lngMax) {
        return { ok: false, fel: 'Skylten saknar en plats i Sverige. Välj platsen på kartan och försök igen.' };
    }
    if (r.niva != null && r.niva !== '' && !SKYLT_NIVAER.includes(r.niva as SkyltNiva)) {
        return { ok: false, fel: 'Välj en av nivåerna.' };
    }
    const teckning: SkyltTeckning = { skyltId, typ, namn, lat, lng, niva: lasSkyltNiva(r.niva) };
    const symbol = typ === SKYLT_EGEN_TYP ? lasSkyltSymbol(r.symbol) : null;
    if (symbol) teckning.symbol = symbol;
    if (r.adress != null && r.adress !== '') {
        const adress = rensaText(r.adress, SKYLT_ADRESS_MAX);
        if (!adress) return { ok: false, fel: `Adressen får vara högst ${SKYLT_ADRESS_MAX} tecken.` };
        teckning.adress = adress;
    }
    if (r.sajt != null && r.sajt !== '') {
        const sajt = rensaSajt(r.sajt);
        if (!sajt) return { ok: false, fel: 'Hemsidan ser inte ut som en webbadress.' };
        teckning.sajt = sajt;
    }
    return { ok: true, teckning };
}

/**
 * Teckningen som Stripe-metadata (bara strängar, högst 500 tecken per värde).
 * Följer med på Checkout-sessionen och prenumerationen, så att posten kan
 * skrivas när stället kommer tillbaka och den dagliga synken vet vilket
 * ställe en prenumeration gäller.
 */
export function skyltMetadata(t: SkyltTeckning, uid: string): Record<string, string> {
    const md: Record<string, string> = {
        skyltId: t.skyltId,
        skyltTyp: t.typ,
        skyltNamn: t.namn,
        skyltLat: String(t.lat),
        skyltLng: String(t.lng),
        skyltNiva: t.niva,
        firebaseUID: uid,
    };
    if (t.adress) md.skyltAdress = t.adress;
    if (t.sajt) md.skyltSajt = t.sajt;
    if (t.symbol) md.skyltSymbol = t.symbol;
    return md;
}

/** Tillbaka från metadatan till teckningen (samma kontroller som anropet). */
export function skyltTeckningFranMetadata(md: Record<string, string> | null | undefined): SkyltTeckningSvar {
    const m = md ?? {};
    return lasSkyltTeckning({
        skyltId: m.skyltId, typ: m.skyltTyp, namn: m.skyltNamn,
        lat: m.skyltLat, lng: m.skyltLng, adress: m.skyltAdress, sajt: m.skyltSajt, niva: m.skyltNiva, symbol: m.skyltSymbol,
    });
}

/**
 * Stripes statusar där skylten syns. past_due = betalningen misslyckades och
 * Stripe försöker igen; stället har inte sagt upp, så skylten står kvar under
 * fristen.
 */
export const SKYLT_LEVANDE_STATUSAR: readonly string[] = ['active', 'trialing', 'past_due'];

/**
 * Fristen efter periodens slut. Täcker att den dagliga synken ännu inte sett
 * förnyelsen, och Stripes nya försök med en misslyckad dragning.
 */
export const SKYLT_FRIST_MS = 3 * 24 * 60 * 60 * 1000;

export interface SkyltPrenumerationLage {
    /** Stripes status för prenumerationen. */
    status: string;
    /** När den betalda perioden slutar (ms), null om okänt. */
    periodSlutMs: number | null;
    /** När stället har sagt upp: när prenumerationen upphör (ms). */
    avslutasMs?: number | null;
}

/**
 * Syns skylten just nu? En uppsagd prenumeration gäller perioden ut (stället
 * har betalat för den) och slocknar sedan exakt, utan frist.
 */
export function skyltAktiv(p: SkyltPrenumerationLage, nuMs: number): boolean {
    if (!SKYLT_LEVANDE_STATUSAR.includes(p.status)) return false;
    if (p.avslutasMs != null) return nuMs < p.avslutasMs;
    if (p.periodSlutMs == null) return p.status !== 'past_due';
    return nuMs < p.periodSlutMs + SKYLT_FRIST_MS;
}

/** Köpsidans adress för en tryckt skylt (skyltkortets knapp). */
export function skyltKopHref(p: { featureId: unknown; typ: string; namn: string | null; lat: number; lng: number }): string | null {
    const skyltId = skyltNyckel(p.featureId);
    if (!skyltId || arEgenSkyltId(skyltId) || !SKYLT_MARKTYPER.includes(p.typ as SkyltTyp)) return null;
    if (!Number.isFinite(p.lat) || !Number.isFinite(p.lng)) return null;
    const q = new URLSearchParams({ id: skyltId, typ: p.typ, lat: p.lat.toFixed(6), lng: p.lng.toFixed(6) });
    if (p.namn) q.set('namn', p.namn);
    return `${SKYLT_KOP_SIDA}?${q.toString()}`;
}

/**
 * Kartans djuplänk som startar platsvalet för en egen nål (#462): brickan i
 * kartans mitt, och Välj här leder till köpsidan (skyltNalKopHref).
 */
export const SKYLT_NAL_PARAM = 'skyltnal';

/**
 * Köpsidans adress för en egen nål på en vald punkt. Nyckeln följer med
 * (behålls när man flyttar nålen), annars skapas en ny ur slumpen.
 */
export function skyltNalKopHref(p: { lat: number; lng: number; skyltId?: string | null; namn?: string | null; niva?: SkyltNiva | null; slump: number; hantera?: boolean; hus?: boolean }): string | null {
    if (!Number.isFinite(p.lat) || !Number.isFinite(p.lng)) return null;
    const skyltId = p.skyltId && arEgenSkyltId(p.skyltId) ? String(Number(p.skyltId)) : nyEgenSkyltId(p.slump);
    // Flyttar ägaren en skylt den redan har (#466) går vägen tillbaka till
    // hanteringen, med den nya punkten.
    if (p.hantera && p.skyltId && arEgenSkyltId(p.skyltId)) {
        const h = new URLSearchParams({ id: skyltId, lat: p.lat.toFixed(6), lng: p.lng.toFixed(6) });
        return `${SKYLT_MIN_SIDA}?${h.toString()}`;
    }
    const q = new URLSearchParams({ id: skyltId, typ: SKYLT_EGEN_TYP, lat: p.lat.toFixed(6), lng: p.lng.toFixed(6) });
    if (p.namn) q.set('namn', p.namn);
    if (p.niva && p.niva !== SKYLT_STANDARD_NIVA) q.set('niva', p.niva);
    // Spelhuset (#490) har en egen köpsida.
    return `${p.hus ? HUS_KOP_SIDA : SKYLT_KOP_SIDA}?${q.toString()}`;
}

/**
 * Kartans adress som flyttar en egen nål: platsvalet startar över punkten,
 * och nyckeln och namnet följer med tillbaka till köpsidan.
 */
export function skyltNalFlyttHref(p: { lat: number; lng: number; skyltId: string; namn?: string | null; niva?: SkyltNiva | null; hantera?: boolean; hus?: boolean }): string {
    const q = new URLSearchParams({ [SKYLT_NAL_PARAM]: p.skyltId, plats: `${p.lat.toFixed(6)},${p.lng.toFixed(6)},17` });
    if (p.namn) q.set('namn', p.namn);
    if (p.niva && p.niva !== SKYLT_STANDARD_NIVA) q.set('niva', p.niva);
    // En skylt man redan har (#466): Välj här leder tillbaka till hanteringen.
    if (p.hantera) q.set('hantera', '1');
    if (p.hus) q.set('hus', '1');
    return `/?${q.toString()}`;
}
