/**
 * SHIM: vägbeskrivningen till eventets plats (#306) bor i @vadkul/kontrakt
 * (packages/kontrakt/src/directions.ts), så appen räknar likadant. Testerna
 * ligger där. Här bara webbens val av kartapp ur webbläsarens user agent.
 */
import { directionsProviderForUserAgent, directionsUrl, hasExactPosition, type DirectionsTarget } from '@vadkul/kontrakt';

export { APPROX_GEO_PRECISIONS, directionsUrl, hasExactPosition, isApproxGeoPrecision } from '@vadkul/kontrakt';
export type { DirectionsProvider, DirectionsTarget } from '@vadkul/kontrakt';

/** Länken för den här webbläsaren, eller null när positionen inte duger.
 *  Utan navigator (SSR) blir det Google, som fungerar överallt. */
export function directionsHref(target: DirectionsTarget | null | undefined): string | null {
    if (!target || !hasExactPosition(target)) return null;
    const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
    return directionsUrl(target, directionsProviderForUserAgent(ua));
}
