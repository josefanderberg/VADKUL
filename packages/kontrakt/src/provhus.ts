/**
 * Provhuset i Växjö (#488): ett påhittat företag som visar hur ett hyrt hus
 * ser ut, för oss och för företag vi pratar med. Syns BARA via länken
 * (provhusHref), aldrig i den vanliga listan: byggnaden är någons riktiga hus
 * och ingen har hyrt den.
 */
import { egenSkyltId } from './skyltPrenumeration';
import type { Loggskylt } from './loggskyltar';

export const PROVHUS_PARAM = 'provhus';

/** Löpnummer 900: utanför husskyltarnas serie (1-30). */
export const PROVHUS: Loggskylt = {
    skyltId: egenSkyltId(900) as string,
    typ: 'verksamhet',
    namn: 'Provbutiken (exempel)',
    lat: 56.88017,
    lng: 14.80921,
    adress: 'Så här kan ditt hus se ut',
    till: null,
    niva: 'gatan',
    hyrtHus: {
        farg: 'tegel',
        hojd: 8,
        ring: [14.809273, 56.880044, 14.809079, 56.880056, 14.809138, 56.880293, 14.809334, 56.880277],
    },
    varor: [
        { id: 'prov1', namn: 'Kaffe och bulle', prisKr: 59 },
        { id: 'prov2', namn: 'Handgjord mugg', prisKr: 249 },
        { id: 'prov3', namn: 'Presentkort', prisKr: 500 },
        { id: 'prov4', namn: 'Provsmakning', prisKr: 0 },
    ],
};

/** Kartan över provhuset, nära nog för att husen ska ha rest sig. */
export function provhusHref(): string {
    return `/?${PROVHUS_PARAM}=1&plats=${PROVHUS.lat},${PROVHUS.lng},17`;
}

/** Visar adressen provhuset? */
export function villHaProvhus(sok: string): boolean {
    return new URLSearchParams(sok).get(PROVHUS_PARAM) === '1';
}
