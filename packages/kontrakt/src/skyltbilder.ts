/**
 * Skyltkortets bilder och länkar (#232, #328, #335): ett tryck på en skylt
 * visar bilder av platsen och en länk till dess sida. Nattkedjan på minin
 * bygger små rutfiler (apps/web/public/skyltbilder/<ruta>.json), och webben
 * och appen hämtar rutan där skylten står och slår upp skylten i den.
 * Hela Sverige (#350, Josef 6/12: "kan vi ta resten av sverige?") blir för
 * stort för en fil som hämtas hel vid första trycket, därför rutorna.
 *
 * Källorna (#335, Josef 2/12 2026: "fixa växjö först"):
 * - restauranger och kaféer: loggan först, sedan sajtens delningsbild
 *   (og:image). Kedjornas logga ur Wikidata (brand:wikidata, P154).
 * - resmålen (naturreservat, museer, bibliotek, arenor ...): bilden ur
 *   Wikidata (P18) på Wikimedia Commons, med fotograf och licens.
 * - alla skyltar: länk till platsens sajt när OSM har en och sidan nämner
 *   platsen.
 * Bilderna hotlänkas, aldrig sparade hos oss. Gratis är högst två bilder per
 * skylt; ett eget galleri är prenumerationens (#331).
 *
 * Nyckeln är kaklens eget feature-id: CARTO:s v2-kakel och Protomaps bygge
 * sätter `f.id = (typ << 44) | osmId`, typ 1 = node, 2 = way, 3 = relation.
 * Verifierat 1/12 2026 mot OSM-API:t: 17592526118008 = node 340073592 (en
 * lekplats i Växjö), 35184654941646 = way 282852814 (Växjö stadsbibliotek).
 * Kaklen bär inget annat som pekar ut OSM-objektet, så filen MÅSTE ha samma
 * nyckel. Räknas med vanlig aritmetik: JavaScripts bitoperatorer är 32-bitars.
 *
 * DELAS AV PIPELINEN (kopia av nyckeln i apps/scraper/src/utils/skyltbilder.ts,
 * som skyltbilder.test.ts där håller lik), webben och appen. Ren modul.
 */

export type OsmTyp = 'node' | 'way' | 'relation';

const TYP_KOD: Readonly<Record<OsmTyp, number>> = { node: 1, way: 2, relation: 3 };
const KOD_TYP: readonly (OsmTyp | null)[] = [null, 'node', 'way', 'relation'];
const OSM_ID_STEG = 2 ** 44;

/** Rutfilernas mapp på vadkul.se (webbens public/). */
export const SKYLTBILD_DATA_DIR = '/skyltbilder';

/**
 * Rutornas storlek i grader (#350): en kvarts grad nord-syd och en halv grad
 * öst-väst, ungefär 28 x 28 km i Mellansverige. Tvåpotenser, så divisionen
 * blir exakt och en punkt på en kant hamnar alltid i samma ruta.
 */
export const SKYLTBILD_RUTA_LAT = 0.25;
export const SKYLTBILD_RUTA_LNG = 0.5;

/**
 * Rutan för en punkt: "rad_kolumn" räknat från ekvatorn och Greenwich, till
 * exempel "230_23" för centrala Göteborg. null för en punkt utan läge.
 * DELAS AV PIPELINEN (kopia i apps/scraper/src/utils/skyltbilder.ts).
 */
export function skyltbildRuta(lat: number, lng: number): string | null {
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
    return `${Math.floor(lat / SKYLTBILD_RUTA_LAT)}_${Math.floor(lng / SKYLTBILD_RUTA_LNG)}`;
}

/**
 * Listan över rutorna som har en fil (["227_29", "230_23", ...]). Hämta den
 * före en ruta: en saknad fil går till SSR-funktionen på Firebase Hosting och
 * kostar ett anrop, så tomma rutor ska aldrig efterfrågas.
 */
export const SKYLTBILD_RUTOR_PATH = `${SKYLTBILD_DATA_DIR}/rutor.json`;

/** Rutorna ur rutor.json som en mängd (tom vid ett trasigt svar). */
export function lasSkyltbildRutor(json: unknown): Set<string> {
    const lista = (json as { rutor?: unknown } | null)?.rutor;
    return new Set(Array.isArray(lista) ? lista.filter((r): r is string => typeof r === 'string' && /^-?\d+_-?\d+$/.test(r)) : []);
}

/** Rutfilens sökväg på vadkul.se för en punkt, eller null. */
export function skyltbildRutaPath(lat: number, lng: number): string | null {
    const ruta = skyltbildRuta(lat, lng);
    return ruta ? `${SKYLTBILD_DATA_DIR}/${ruta}.json` : null;
}

/** Högst så här många bilder per skylt utan prenumeration (Josef 2/12, #335). */
export const SKYLTBILD_MAX_GRATIS = 2;

/**
 * Kaklens feature-id för ett OSM-objekt, som sträng (filens nyckel). null för
 * okänd typ eller ett id som inte är ett positivt heltal under 2^44.
 */
export function osmSkyltId(typ: string, id: number): string | null {
    const kod = TYP_KOD[typ as OsmTyp];
    if (!kod || !Number.isSafeInteger(id) || id <= 0 || id >= OSM_ID_STEG) return null;
    return String(kod * OSM_ID_STEG + id);
}

/** Tillbaka från kaklens feature-id till OSM-objektet, eller null. */
export function osmFranSkyltId(featureId: unknown): { typ: OsmTyp; id: number } | null {
    const n = typeof featureId === 'string' && /^\d+$/.test(featureId) ? Number(featureId) : featureId;
    if (typeof n !== 'number' || !Number.isSafeInteger(n) || n <= 0) return null;
    const typ = KOD_TYP[Math.floor(n / OSM_ID_STEG)] ?? null;
    const id = n % OSM_ID_STEG;
    return typ && id > 0 ? { typ, id } : null;
}

export interface SkyltBild {
    /** Bildens adress, alltid https. Hotlänkas. */
    url: string;
    /** En logga visas hel på vit botten, ett foto fyller rutan. */
    typ: 'logga' | 'foto';
    /**
     * Ljus logga på genomskinlig botten (vit text): rita den på mörk botten,
     * annars syns den inte. Nattjobbet mäter pixlarna. 6 av 26 loggor i
     * centrala Göteborg 2/12 2026.
     */
    ljus?: boolean;
    /** "Foto: Anna Andersson, CC BY-SA 4.0" (Commons) eller sajtens namn. */
    kredit?: string;
    /** Sidan krediten länkar till: Commons filsida eller ställets sajt. */
    kalla?: string;
}

export interface SkyltPost {
    /** I visningsordning: loggan först. Högst SKYLTBILD_MAX_GRATIS. */
    bilder: SkyltBild[];
    /** Platsens egen sida. */
    sajt?: string;
}

export interface SkyltbildFil {
    /** Byggdatum, ÅÅÅÅ-MM-DD. */
    byggd: string;
    /** Kaklens feature-id (osmSkyltId) -> posten. */
    poster: Record<string, SkyltPost>;
}

const httpsAdress = (v: unknown): v is string => typeof v === 'string' && v.startsWith('https://');

function lasBild(raw: unknown): SkyltBild | null {
    const b = raw as Partial<SkyltBild> | null;
    if (!b || !httpsAdress(b.url)) return null;
    const ut: SkyltBild = { url: b.url, typ: b.typ === 'logga' ? 'logga' : 'foto' };
    if (typeof b.kredit === 'string' && b.kredit) ut.kredit = b.kredit;
    if (httpsAdress(b.kalla)) ut.kalla = b.kalla;
    if (ut.typ === 'logga' && b.ljus === true) ut.ljus = true;
    return ut;
}

/**
 * Posten för en tryckt skylt (kaklens `f.id`), eller null om filen saknar den.
 * Läser även #328:s första filform ({ bilder: { id: { bild, sajt } } }), som
 * nattkedjan kan ha skrivit innan #335 kom ut.
 */
export function skyltPostFor(fil: unknown, featureId: unknown): SkyltPost | null {
    const id = osmFranSkyltId(featureId);
    if (!id || !fil || typeof fil !== 'object') return null;
    const nyckel = osmSkyltId(id.typ, id.id) ?? '';
    const { poster, bilder } = fil as { poster?: unknown; bilder?: unknown };
    if (poster && typeof poster === 'object') {
        const p = (poster as Record<string, unknown>)[nyckel] as { bilder?: unknown; sajt?: unknown } | undefined;
        if (!p || typeof p !== 'object') return null;
        const lista = (Array.isArray(p.bilder) ? p.bilder : []).map(lasBild).filter((b): b is SkyltBild => b !== null);
        // En länk ut får vara http: den öppnas i en ny flik, inte på vår sida.
        const sajt = typeof p.sajt === 'string' && /^https?:\/\//.test(p.sajt) ? p.sajt : undefined;
        if (lista.length === 0 && !sajt) return null;
        return { bilder: lista.slice(0, SKYLTBILD_MAX_GRATIS), ...(sajt ? { sajt } : {}) };
    }
    if (bilder && typeof bilder === 'object') {
        const gammal = (bilder as Record<string, unknown>)[nyckel] as { bild?: unknown; sajt?: unknown } | undefined;
        if (!gammal || !httpsAdress(gammal.bild)) return null;
        const sajt = typeof gammal.sajt === 'string' && gammal.sajt ? gammal.sajt : undefined;
        return { bilder: [{ url: gammal.bild, typ: 'foto' }], ...(sajt ? { sajt } : {}) };
    }
    return null;
}
