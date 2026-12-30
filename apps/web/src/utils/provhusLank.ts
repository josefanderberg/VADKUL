import { villHaProvhus } from '@vadkul/kontrakt';

/**
 * Bad adressen om exempelhuset (?provhus=1, #488)? Läses när SIDANS kod laddas
 * (den importeras i (v2)/page.tsx), inte när kartans gör det: kartan laddas
 * efteråt, och då har sidan ofta redan skrivit om adressen (#506).
 */
export const PROVHUS_BEGART = typeof window !== 'undefined' && villHaProvhus(window.location.search);
