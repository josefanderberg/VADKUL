/**
 * SILVER- OCH BRONSSTJÄRNAN (#365, Josef 8/12 2026: "göra så event kan få
 * silver stjärnor. om någon klickat på anmäl" och brons när de har
 * visningar, "så ser man om de har några visningar").
 *
 *  - SILVER: någon har klickat på Anmäl/Boka (eventStats.clicks).
 *  - BRONS: eventet har visningar (eventStats.views).
 *  - GULD är inte en nivå här: guldstjärnan är boostens och stjärngåvans
 *    kvitto (featured.ts, eventStars) och går alltid före i klienterna.
 *
 * Bara NIVÅN lämnar pipelinen, aldrig siffran - besökssiffror är interna
 * (ägarbeslut 29/8 2026). Nattaggregatet bakar nivån som en bokstav i
 * destinations-lagret (`st`), så kartan visar stjärnan utan en enda läsning;
 * den är därför upp till ett dygn gammal.
 *
 * Ren logik: delas av pipelinen (bakningen), webben och appen.
 */

/** Stjärnnivån under guld. */
export type StarTier = 'silver' | 'bronze';

/** Nivån som den står i aggregatet (fältet `st`): en bokstav per event. */
export type StarTierCode = 's' | 'b';

/** Så många klick på Anmäl/Boka krävs för silver. */
export const STAR_TIER_MIN_CLICKS = 1;

/** Så många visningar krävs för brons. */
export const STAR_TIER_MIN_VIEWS = 1;

const antal = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0);

/**
 * Nivån för ett events räknare (eventStats), som aggregatets bokstav.
 * Silver vinner över brons; saknade eller trasiga räknare räknas som noll.
 */
export function starTierCode(stats: { views?: unknown; clicks?: unknown }): StarTierCode | undefined {
    if (antal(stats.clicks) >= STAR_TIER_MIN_CLICKS) return 's';
    if (antal(stats.views) >= STAR_TIER_MIN_VIEWS) return 'b';
    return undefined;
}

/** Aggregatets bokstav till nivå. Okänt värde (äldre lager, skräp) = ingen stjärna. */
export function starTierFromCode(code: unknown): StarTier | undefined {
    return code === 's' ? 'silver' : code === 'b' ? 'bronze' : undefined;
}

/**
 * Den högsta nivån bland flera - för en kartbricka som bär flera event:
 * silver om något har silver, annars brons om något har brons.
 */
export function bestStarTier(tiers: Iterable<StarTier | undefined | null>): StarTier | undefined {
    let best: StarTier | undefined;
    for (const t of tiers) {
        if (t === 'silver') return 'silver';
        if (t === 'bronze') best = 'bronze';
    }
    return best;
}

/** Texterna klienterna visar: `label` i pillen på kortet, `title` som förklaring. */
export const STAR_TIER_TEXT: Record<StarTier, { label: string; title: string }> = {
    silver: { label: 'Klick på anmäl', title: 'Någon har klickat på Anmäl' },
    bronze: { label: 'Har visningar', title: 'Eventet har visningar' },
};
