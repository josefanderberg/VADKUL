/**
 * SHIM: vägbeskrivningen till eventets plats (#306) bor i @vadkul/kontrakt
 * (packages/kontrakt/src/directions.ts), så appen räknar likadant. Testerna
 * ligger där. Här bara webbläsarens egna uppgifter: user agent och
 * pekpunkterna, som skiljer en iPad från en Mac (#336).
 */
import { browserDirectionsUrl, hasExactPosition, type DirectionsTarget } from '@vadkul/kontrakt';

export { APPROX_GEO_PRECISIONS, directionsUrl, hasExactPosition, isApproxGeoPrecision } from '@vadkul/kontrakt';
export type { DirectionsProvider, DirectionsTarget } from '@vadkul/kontrakt';

/** Länken för den här webbläsaren, eller null när positionen inte duger.
 *  Mac-datorn får Apple Kartors platskort med target.name på nålen.
 *  Utan navigator (SSR) blir det Google, som fungerar överallt. */
export function directionsHref(target: DirectionsTarget | null | undefined): string | null {
    if (!target || !hasExactPosition(target)) return null;
    const nav = typeof navigator !== 'undefined' ? navigator : null;
    return browserDirectionsUrl(target, nav?.userAgent ?? '', nav?.maxTouchPoints ?? 0);
}
