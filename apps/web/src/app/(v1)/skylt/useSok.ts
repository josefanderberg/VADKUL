'use client';

import { useSyncExternalStore } from 'react';

const ingenPrenumeration = () => () => {};

/**
 * Adressens parametrar på en statisk sida: null på servern och i klientens
 * första rendering (servern känner dem inte), sedan de riktiga.
 */
export function useSok(): string | null {
    return useSyncExternalStore(ingenPrenumeration, () => window.location.search, () => null);
}
