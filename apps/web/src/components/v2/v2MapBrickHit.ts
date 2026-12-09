/**
 * VILKEN BRICKA FÅR TRYCKET (#408, Josef 9/12: "Det blir ibland att de jag
 * väljer blir inte stora eller med bild. det blir mindre eller byts bort med
 * en annan"). Brickorna ritas med allow-overlap, så grannar ligger på
 * varandra, och bildbrickorna (#383/#404) är mer än dubbelt så stora som de
 * vanliga. Förr vann den bricka vars mitt låg närmast pekaren, även när
 * pekaren låg mitt på en bildbricka som var ritad ÖVER den: trycket på bilden
 * öppnade grannen under den, utan bild.
 *
 * Nu: ligger pekaren PÅ en eller flera brickors kropp vinner den som är ritad
 * överst (`rank`: z-växlingens framroterade kopia över allt, annars lagrets
 * sortKey). Lika rang: närmast. Ligger pekaren inte på någon kropp gäller den
 * gamla regeln, närmast inom den generösa träffytan, lika (inom 3 px) flest
 * event. Avstånden är i brickans egen skala (skärm-px delat med skalan), så en
 * bildbricka mäts mot sina egna mått. Ren logik, V2Map pickHoverKey ger
 * kandidaterna.
 */
export type BrickHitCandidate = {
    key: string;
    /** Pekaren till brickans mitt i brickans egen skala. 0 = på en bildcirkel. */
    d: number;
    /** Stapelordningen: högre är ritad ovanpå. */
    rank: number;
    count: number;
};

/** Kroppens radie (~38 px kropp): pekaren inom den ligger PÅ brickan. */
export const BRICK_BODY_HIT_PX = 20;
/** Hela träffytan, ungefär en brickbredd (som förut). */
export const BRICK_HIT_RADIUS_PX = 34;

export function pickBrickHit(cands: readonly BrickHitCandidate[]): string | undefined {
    let top: BrickHitCandidate | undefined;
    for (const c of cands) {
        if (c.d > BRICK_BODY_HIT_PX) continue;
        if (!top || c.rank > top.rank || (c.rank === top.rank && c.d < top.d)) top = c;
    }
    if (top) return top.key;
    let best: string | undefined;
    let bestD = Infinity;
    let bestCount = 0;
    for (const c of cands) {
        if (c.d > BRICK_HIT_RADIUS_PX) continue;
        if (c.d < bestD - 3 || (Math.abs(c.d - bestD) <= 3 && c.count > bestCount)) {
            best = c.key; bestD = c.d; bestCount = c.count;
        }
    }
    return best;
}
