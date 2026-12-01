/**
 * SHIM (#326): platskollen i skapa-flödet bor i @vadkul/kontrakt
 * (packages/kontrakt/src/placeCheck.ts), så appen kan varna på samma sätt.
 * Där står bakgrunden (#325) och där ligger testerna. Hämtningen görs i
 * formuläret i (v2)/page.tsx.
 */
export {
    findPlaceMismatch,
    formatPinDistance,
    parsePhotonHits,
    photonSearchUrl,
    PLACE_CHECK_DEBOUNCE_MS,
    placeCheckQuery,
} from '@vadkul/kontrakt';
export type { PlaceHit, PlaceMismatch } from '@vadkul/kontrakt';
