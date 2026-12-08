/**
 * SILVERSTJÄRNAN (#365, Josef 8/12 2026: "göra så event kan få silver
 * stjärnor. om någon klickat på anmäl").
 *
 *  - SILVER: någon har klickat på Anmäl/Boka (eventStats.clicks).
 *  - GULD är inte en nivå här: guldstjärnan är boostens och stjärngåvans
 *    kvitto (featured.ts, eventStars) och går alltid före i klienterna.
 *  - BRONS FINNS INTE. En bronsstjärna för visningar byggdes samma dag och
 *    revs direkt (ägarbeslut 8/12, Josef: "ha bara en silver stjärna när
 *    någon är anmäld. inga bronstjrnor"). Lägg inte tillbaka en nivå för
 *    visningar utan att fråga.
 *
 * Bara NIVÅN lämnar pipelinen, aldrig siffran - besökssiffror är interna
 * (ägarbeslut 29/8 2026). Nattaggregatet bakar nivån som en bokstav i
 * destinations-lagret (`st`), så kartan visar stjärnan utan en enda läsning;
 * den är därför upp till ett dygn gammal.
 *
 * Ren logik: delas av pipelinen (bakningen), webben och appen.
 */

/** Stjärnnivån under guld. */
export type StarTier = 'silver';

/** Nivån som den står i aggregatet (fältet `st`): en bokstav per event. */
export type StarTierCode = 's';

/** Så många klick på Anmäl/Boka krävs för silver. */
export const STAR_TIER_MIN_CLICKS = 1;

const antal = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0);

/**
 * Nivån för ett events räknare (eventStats), som aggregatets bokstav.
 * Saknad eller trasig räknare räknas som noll.
 */
export function starTierCode(stats: { clicks?: unknown }): StarTierCode | undefined {
    return antal(stats.clicks) >= STAR_TIER_MIN_CLICKS ? 's' : undefined;
}

/** Aggregatets bokstav till nivå. Okänt värde (äldre lager, skräp) = ingen stjärna. */
export function starTierFromCode(code: unknown): StarTier | undefined {
    return code === 's' ? 'silver' : undefined;
}

/**
 * Nivån för flera event ihop - en kartbricka kan bära flera: silver om
 * något av dem har silver.
 */
export function bestStarTier(tiers: Iterable<StarTier | undefined | null>): StarTier | undefined {
    for (const t of tiers) {
        if (t === 'silver') return 'silver';
    }
    return undefined;
}

/** Texterna klienterna visar: `label` i pillen på kortet, `title` som förklaring. */
export const STAR_TIER_TEXT: Record<StarTier, { label: string; title: string }> = {
    silver: { label: 'Klick på anmäl', title: 'Någon har klickat på Anmäl' },
};
