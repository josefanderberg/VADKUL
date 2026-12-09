/**
 * SHIM + UTSEENDE: silverstjärnan (#365). Regeln (silver = någon har klickat
 * på Anmäl; ingen brons, se kontraktet) och texterna bor i @vadkul/kontrakt
 * (starTier.ts) så webben, pipelinen och appen räknar lika; testerna för
 * regeln bor i paketet. Här bor det webben ritar med: färgerna och själva
 * stjärnformen, delade av kartbrickan (canvas), den valda markören och
 * raderna/kortet (SVG) så stjärnan ser likadan ut överallt.
 *
 * Stjärnan RITAS som form i stället för ⭐-emojin: emojin går inte att färga
 * om (canvasens filter saknas i Safari), och en ritad form blir samma silver
 * på alla plattformar.
 */
import { bestStarTier, type StarTier } from '@vadkul/kontrakt';

export { bestStarTier, starTierFromCode, STAR_TIER_TEXT, type StarTier } from '@vadkul/kontrakt';

/**
 * Färgerna per nivå: `light` → `mid` → `dark` är stjärnans metallskiftning
 * (canvasens gradient; SVG:n fyller med `mid`), `edge` konturen som håller
 * stjärnan läsbar mot både brickans färg och en ljus karta, `plate` den
 * ljusa runda plattan bakom stjärnan på rader och bilder, `text` pillens text.
 */
export const STAR_TIER_COLORS: Record<StarTier, { light: string; mid: string; dark: string; edge: string; plate: string; text: string }> = {
    silver: { light: '#f8fafc', mid: '#cbd5e1', dark: '#94a3b8', edge: '#475569', plate: '#f1f5f9', text: '#334155' },
};

/** Inre radien som andel av den yttre - en knubbig stjärna som läses i 14 px. */
export const STAR_INNER_RATIO = 0.5;

/**
 * Femuddig stjärna kring origo, första udden rakt upp: tio punkter som
 * växlar mellan yttre och inre radie.
 */
export function starPoints(outer = 1, inner = outer * STAR_INNER_RATIO): [number, number][] {
    const pts: [number, number][] = [];
    for (let i = 0; i < 10; i++) {
        const r = i % 2 === 0 ? outer : inner;
        const a = -Math.PI / 2 + (i * Math.PI) / 5;
        pts.push([r * Math.cos(a), r * Math.sin(a)]);
    }
    return pts;
}

/** Enhetsstjärnan som SVG-path (yttre radie 1 kring origo). */
export const STAR_PATH_D = `${starPoints()
    .map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(3)} ${y.toFixed(3)}`)
    .join(' ')} Z`;

/** viewBox som rymmer enhetsstjärnan med kontur. */
export const STAR_VIEW_BOX = '-1.2 -1.2 2.4 2.4';

/** Konturens bredd i enhetsstjärnans mått. */
export const STAR_STROKE_W = 0.22;

/**
 * Nivån för en GRUPP event (en kartbricka kan bära flera): silver om något
 * av de event som inte har varit har silver. Passerade event räknas inte - samma regel som
 * guldstjärnan, vars boost är förbrukad när eventet passerat.
 */
export function groupStarTier<E extends { starTier?: StarTier }>(group: readonly E[], isLive: (e: E) => boolean): StarTier | undefined {
    return bestStarTier(group.filter(isLive).map(e => e.starTier));
}

/** Stjärnan som SVG-sträng - för markörer som byggs med innerHTML (inga användardata i strängen). */
export function starSvgHtml(tier: StarTier, sizePx: number): string {
    const c = STAR_TIER_COLORS[tier];
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${STAR_VIEW_BOX}" width="${sizePx}" height="${sizePx}" aria-hidden="true" style="display:block;overflow:visible;filter:drop-shadow(0 1px 1.5px rgba(0,0,0,0.35));"><path d="${STAR_PATH_D}" fill="${c.mid}" stroke="${c.edge}" stroke-width="${STAR_STROKE_W}" stroke-linejoin="round" paint-order="stroke"/></svg>`;
}

/**
 * Boostens vita stjärna i den gula cirkeln på valda/speciella markörer (#439,
 * ersätter ⭐-emojin: "jag vill inte ha några emoji ikoner kvar någonstans").
 * Fast sträng utan användardata - säker i innerHTML.
 */
export const GOLD_BADGE_STAR_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${STAR_VIEW_BOX}" width="11" height="11" aria-hidden="true" style="display:block;overflow:visible;"><path d="${STAR_PATH_D}" fill="#ffffff" stroke="#b45309" stroke-width="0.16" stroke-linejoin="round" paint-order="stroke"/></svg>`;
