import type { RevealInset } from './revealSpread';

/**
 * KANTRAMEN PÅ DEN LUTANDE KARTAN (#412, Josef 9/12: "de eventbrickorna som
 * har en symbol, de minimeras ju till en prick när de kommer för högt upp ...
 * de kan ju säkert vara 10-20% högre upp innan de ska minimeras").
 *
 * Kantramen (#262, REVEAL_EDGE_INSET) räknades med en platt karta utan lutning
 * (kontraktets insideRevealView). Från zoom 12 lutar kartan (upp till 50°),
 * och då visar skärmens övre del mycket mer yta än den platta modellen tror:
 * brickor långt under överkanten räknades som utanför och blev prickar.
 * Webben prövar därför spetsens RIKTIGA skärmpunkt (kartans project) mot
 * samma ram. Ren funktion: punkten i skärm-px från bildens övre vänstra hörn.
 */
export function insideScreenFrame(
    p: { x: number; y: number },
    view: { width: number; height: number },
    inset: RevealInset,
): boolean {
    if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) return false;
    return p.x >= inset.left && p.x <= view.width - inset.right
        && p.y >= inset.top && p.y <= view.height - inset.bottom;
}
