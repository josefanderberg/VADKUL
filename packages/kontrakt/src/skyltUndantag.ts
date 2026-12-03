/**
 * Fel på skylten? (#339, Josef 3/12 2026: "kanske att vi ska ha en knapp för
 * att anmäla. om något ser fel ut? så kanske vi kan göra undantag, med att ta
 * bort eller ändra namn på något som inte stämmer?")
 *
 * Två delar, båda nycklade på kaklens feature-id (osmSkyltId i skyltbilder):
 *
 * 1. ANMÄLAN: skyltkortet har "Fel på skylten?". Man väljer vad som är fel och
 *    kan skriva en rad. Anmälan sparas i Firestore (SKYLT_ANMALAN_COLLECTION,
 *    formen låst i infra/firebase/firestore.rules). Bara admin läser dem
 *    (apps/scraper: npm run skyltanmalningar).
 *
 * 2. UNDANTAGEN: apps/web/public/skylt-undantag.json, som kartan läser när den
 *    laddas. Per skylt något av:
 *      dold        skylten ritas inte (står på fel plats, finns inte längre)
 *      namn        skylten och kortet visar det här namnet
 *      utanBilder  kortet visar inga bilder ur skyltbildfilen
 *      utanSajt    kortet visar ingen Hemsida-länk
 *    Namn och läge kommer ur kartans kakel (OpenStreetMap), inte ur vår fil,
 *    så en skylt som står fel rättas i OSM och döljs här tills kaklen byggts
 *    om. Samma lista bär "vi håller skylten rätt" för prenumeranterna (#332).
 *
 * DELAS AV WEBBEN OCH APPEN. Ren modul.
 */
import { osmFranSkyltId, type SkyltPost } from './skyltbilder';

/** Undantagsfilen i webbens public-mapp. Appen läser https://vadkul.se + den. */
export const SKYLT_UNDANTAG_PATH = '/skylt-undantag.json';

export interface SkyltUndantag {
    dold?: true;
    namn?: string;
    utanBilder?: true;
    utanSajt?: true;
}

/** Giltiga undantag per feature-id (som sträng). */
export type SkyltUndantagLista = Readonly<Record<string, SkyltUndantag>>;

export const SKYLT_NAMN_MAX = 80;

/** Ett tal-id för kartans uttryck, eller null om nyckeln inte är kaklens. */
function kakelId(nyckel: string): number | null {
    return osmFranSkyltId(nyckel) ? Number(nyckel) : null;
}

/**
 * Läser undantagsfilen. Okända nycklar, okända fält och fel typer faller bort
 * tyst: en trasig rad får aldrig fälla kartan.
 */
export function lasSkyltUndantag(fil: unknown): SkyltUndantagLista {
    const rå = (fil as { undantag?: unknown } | null)?.undantag;
    if (!rå || typeof rå !== 'object' || Array.isArray(rå)) return {};
    const ut: Record<string, SkyltUndantag> = {};
    for (const [nyckel, värde] of Object.entries(rå as Record<string, unknown>)) {
        if (kakelId(nyckel) === null || !värde || typeof värde !== 'object') continue;
        const v = värde as Record<string, unknown>;
        const u: SkyltUndantag = {};
        if (v.dold === true) u.dold = true;
        if (typeof v.namn === 'string') {
            const namn = v.namn.replace(/\s+/g, ' ').trim().slice(0, SKYLT_NAMN_MAX).trim();
            if (namn) u.namn = namn;
        }
        if (v.utanBilder === true) u.utanBilder = true;
        if (v.utanSajt === true) u.utanSajt = true;
        if (Object.keys(u).length > 0) ut[String(Number(nyckel))] = u;
    }
    return ut;
}

/** Skyltens undantag, eller null. featureId som kaklen ger det (tal) eller sträng. */
export function skyltUndantagFor(lista: SkyltUndantagLista | null | undefined, featureId: unknown): SkyltUndantag | null {
    if (!lista || osmFranSkyltId(featureId) === null) return null;
    return lista[String(Number(featureId))] ?? null;
}

/** Skyltbildfilens post efter undantaget: utan bilder och/eller länk, null när inget blir kvar. */
export function skyltPostMedUndantag(post: SkyltPost | null, u: SkyltUndantag | null): SkyltPost | null {
    if (!post || !u) return post;
    const bilder = u.utanBilder ? [] : post.bilder;
    const sajt = u.utanSajt ? undefined : post.sajt;
    if (bilder.length === 0 && !sajt) return null;
    return sajt ? { bilder, sajt } : { bilder };
}

/**
 * Skyltlagrens filter och text med undantagen, för MapLibre (webb och app).
 * Utgår från lagrets egna uttryck (addPoiSignLayers) och ger nya:
 * - filter: lagrets filter OCH att id:t inte är dolt.
 * - textField: det nya namnet slås upp på id:t FÖRE platsens eget namn, i
 *   samma coalesce: ['coalesce', NYTT, ['get', 'name'], typtexten]. NYTT är
 *   ['get', <id som text>, <objekt id -> namn>], null för alla andra skyltar.
 *   Inte ett match-uttryck runt namnet: match kräver att varje gren är text,
 *   och en namnlös skylts null fällde då hela texten, så "Lekplats" och
 *   "Restaurang" försvann (webbens stiltest 3/12). Läggs in på plats i
 *   uttrycket, eftersom ['zoom'] bara får stå överst i ett step-uttryck:
 *   resmålens namn kommer fortfarande först från namnzoomen.
 * Tom lista = uttrycken oförändrade. Två gånger på samma uttryck ger samma
 * urval och samma namn, bara ett längre uttryck.
 */
export function poiSignUndantagUttryck(
    lager: { filter?: unknown; textField?: unknown },
    lista: SkyltUndantagLista,
): { filter: unknown; textField: unknown } {
    const dolda: number[] = [];
    const namn: Record<string, string> = {};
    for (const [nyckel, u] of Object.entries(lista)) {
        const id = kakelId(nyckel);
        if (id === null) continue;
        if (u.dold) dolda.push(id);
        else if (u.namn) namn[String(id)] = u.namn;
    }
    // match, inte in: appens MapLibre Native kan läsa ett filter som börjar
    // med "in" som det äldre filterformatet (se addPoiSignLayers).
    const filter = dolda.length > 0 && lager.filter !== undefined
        ? ['all', lager.filter, ['match', ['id'], dolda, false, true]]
        : lager.filter;
    if (Object.keys(namn).length === 0 || lager.textField === undefined) return { filter, textField: lager.textField };
    const nytt = ['get', ['to-string', ['id']], ['literal', namn]];
    const ärNamn = (x: unknown) => Array.isArray(x) && x.length === 2 && x[0] === 'get' && x[1] === 'name';
    const byt = (x: unknown): unknown => {
        if (!Array.isArray(x)) return x;
        // I en coalesce: det nya namnet som argumentet före platsens namn.
        if (x[0] === 'coalesce') return x.flatMap((a, i) => (i > 0 && ärNamn(a) ? [nytt, a] : [byt(a)]));
        if (ärNamn(x)) return ['coalesce', nytt, x];
        return x.map(byt);
    };
    return { filter, textField: byt(lager.textField) };
}

// ── Anmälan ──────────────────────────────────────────────────────────────────

export const SKYLT_ANMALAN_COLLECTION = 'skyltAnmalningar';

/** Vad som är fel, i den ordning knapparna står. */
export const SKYLT_ANMALAN_ORSAKER = {
    bild: 'Fel bild',
    namn: 'Fel namn',
    plats: 'Står på fel plats',
    sajt: 'Fel hemsida',
    finnsInte: 'Finns inte längre',
    annat: 'Något annat',
} as const;

export type SkyltAnmalanOrsak = keyof typeof SKYLT_ANMALAN_ORSAKER;

export const SKYLT_ANMALAN_TEXT_MAX = 300;

/** Dokumentet i Firestore, utom createdAt (serverns tid, sätts vid skrivningen). */
export interface SkyltAnmalan {
    /** Kaklens feature-id som sträng. */
    skyltId: string;
    orsak: SkyltAnmalanOrsak;
    /** Skyltens typ som kortet visar den ("Restaurang"). */
    typ: string;
    /** Namnet som kortet visade, null för en namnlös skylt. */
    namn: string | null;
    lat: number;
    lng: number;
    /** Anmälarens egen rad, utelämnad när den är tom. */
    text?: string;
    status: 'ny';
}

function kort(s: unknown, max: number): string {
    return typeof s === 'string' ? s.replace(/\s+/g, ' ').trim().slice(0, max).trim() : '';
}

/** Anmälan att skriva, eller null när något inte stämmer (skrivs aldrig då). */
export function skyltAnmalanDoc(input: {
    featureId: unknown;
    orsak: unknown;
    typ: unknown;
    namn?: unknown;
    lat: unknown;
    lng: unknown;
    text?: unknown;
}): SkyltAnmalan | null {
    if (osmFranSkyltId(input.featureId) === null) return null;
    if (typeof input.orsak !== 'string' || !Object.prototype.hasOwnProperty.call(SKYLT_ANMALAN_ORSAKER, input.orsak)) return null;
    const typ = kort(input.typ, 40);
    if (!typ) return null;
    const { lat, lng } = input;
    if (typeof lat !== 'number' || typeof lng !== 'number' || !Number.isFinite(lat) || !Number.isFinite(lng)
        || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
    const doc: SkyltAnmalan = {
        skyltId: String(Number(input.featureId)),
        orsak: input.orsak as SkyltAnmalanOrsak,
        typ,
        namn: kort(input.namn, SKYLT_NAMN_MAX) || null,
        lat,
        lng,
        status: 'ny',
    };
    const text = kort(input.text, SKYLT_ANMALAN_TEXT_MAX);
    if (text) doc.text = text;
    return doc;
}
