/**
 * Bilderna i skyltkortet (#232, #328): restauranger och kaféer visar en bild av
 * stället när man trycker på skylten. Nattkedjan på minin bygger en liten fil
 * (apps/web/public/skyltbilder.json) ur ställenas egna sajter (delningsbilden,
 * og:image), och webben och appen slår upp den tryckta skylten i filen.
 *
 * Nyckeln är kaklens eget feature-id: CARTO:s v2-kakel och Protomaps bygge
 * sätter `f.id = (typ << 44) | osmId`, typ 1 = node, 2 = way, 3 = relation.
 * Verifierat 1/12 2026 mot OSM-API:t: 17592526118008 = node 340073592 (en
 * lekplats i Växjö), 35184654941646 = way 282852814 (Växjö stadsbibliotek).
 * Kaklen bär inget annat som pekar ut OSM-objektet, så filen MÅSTE ha samma
 * nyckel. Räknas med vanlig aritmetik: JavaScripts bitoperatorer är 32-bitars.
 *
 * DELAS AV PIPELINEN (kopia i apps/scraper/src/utils/skyltbilder.ts, som
 * skyltbilder.test.ts där håller lik), webben och appen. Ren modul.
 */

export type OsmTyp = 'node' | 'way' | 'relation';

const TYP_KOD: Readonly<Record<OsmTyp, number>> = { node: 1, way: 2, relation: 3 };
const KOD_TYP: readonly (OsmTyp | null)[] = [null, 'node', 'way', 'relation'];
const OSM_ID_STEG = 2 ** 44;

/** Filens sökväg på vadkul.se (webbens public/). */
export const SKYLTBILD_DATA_PATH = '/skyltbilder.json';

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

export interface Skyltbild {
    /** Delningsbildens adress, alltid https. Hotlänkas, sparas aldrig hos oss. */
    bild: string;
    /** Ställets sajt, där bilden kommer ifrån. */
    sajt: string;
}

export interface SkyltbildFil {
    /** Byggdatum, ÅÅÅÅ-MM-DD. */
    byggd: string;
    /** Kaklens feature-id (osmSkyltId) -> bilden. */
    bilder: Record<string, Skyltbild>;
}

/** Bilden för en tryckt skylt (kaklens `f.id`), eller null om filen saknar den. */
export function skyltbildFor(fil: unknown, featureId: unknown): Skyltbild | null {
    const bilder = (fil as Partial<SkyltbildFil> | null)?.bilder;
    if (!bilder || typeof bilder !== 'object') return null;
    const id = osmFranSkyltId(featureId);
    if (!id) return null;
    const post = (bilder as Record<string, unknown>)[osmSkyltId(id.typ, id.id) ?? ''];
    if (!post || typeof post !== 'object') return null;
    const { bild, sajt } = post as Partial<Skyltbild>;
    if (typeof bild !== 'string' || !bild.startsWith('https://')) return null;
    return { bild, sajt: typeof sajt === 'string' ? sajt : '' };
}
