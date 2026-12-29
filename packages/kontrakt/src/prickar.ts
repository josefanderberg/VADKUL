/**
 * Eventprickarnas storlek (#487, ägarbeslut 29/12 2026, Josef: "event
 * prickarna kan vara mindre på avstånd, så blir det mindre att fokusera på i
 * utzoomat läge"). Webben och appen ritar samma prick.
 *
 * Både kärnan och den vita ringen krymper: förr var ringen 1,5 px på alla
 * zoomer, så prickarna såg stora ut i Sverigevyn fast kärnan var liten.
 * Tvärs över med ringen: ungefär 4 px i Sverigevyn, 7 px när staden syns och
 * 12 px nära, som förut.
 */
export const PRICK_RADIE_STEG = [[4, 1.3], [7, 1.7], [10, 2.5], [12, 3.3], [14, 4.5]] as const;
export const PRICK_RING_STEG = [[4, 0.6], [7, 0.8], [10, 1], [14, 1.5]] as const;

const uttryck = (steg: readonly (readonly [number, number])[]): unknown[] =>
    ['interpolate', ['linear'], ['zoom'], ...steg.flat()];

/** Kärnans radie som kartuttryck (px). */
export function prickRadie(): unknown[] {
    return uttryck(PRICK_RADIE_STEG);
}
/** Den vita ringens tjocklek som kartuttryck (px). */
export function prickRing(): unknown[] {
    return uttryck(PRICK_RING_STEG);
}
