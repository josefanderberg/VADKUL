/**
 * Provhuset i Växjö (#488): ett påhittat företag som visar hur ett hyrt hus
 * ser ut, för oss och för företag vi pratar med. Syns BARA via länken
 * (provhusHref), aldrig i den vanliga listan. Knapparna leder ingenstans.
 */
import { HUS_FARG_FORST } from './hyrdaHus';
import { egenSkyltId } from './skyltPrenumeration';
import type { Loggskylt } from './loggskyltar';

export const PROVHUS_PARAM = 'provhus';

/** Löpnummer 900: utanför husskyltarnas serie (1-66). */
export const PROVHUS: Loggskylt = {
    skyltId: egenSkyltId(900) as string,
    typ: 'verksamhet',
    namn: 'Provbutiken',
    lat: 56.88017,
    lng: 14.80921,
    till: null,
    niva: 'gatan',
    hyrtHus: { farg: HUS_FARG_FORST },
    varor: [
        { id: 'prov1', namn: 'Två kaffe till priset av ett', text: 'Bara den här veckan', prisKr: 59, bild: '/skyltloggor/prov-kaffe.png' },
        { id: 'prov2', namn: 'Handgjord mugg', text: 'Drejad i Växjö', prisKr: 249, kvar: 4, bild: '/skyltloggor/prov-mugg.png' },
        { id: 'prov3', namn: 'Klippning, 45 minuter', text: 'Lediga tider i morgon', prisKr: 450, kvar: 3, knapp: 'boka', bild: '/skyltloggor/prov-klippning.png' },
        { id: 'prov4', namn: 'Presentkort', text: 'Gäller i ett år', prisKr: 500, bild: '/skyltloggor/prov-presentkort.png' },
    ],
};

/** Kartan över provhuset, nära nog för att huset ska synas tydligt. */
export function provhusHref(): string {
    return `/?${PROVHUS_PARAM}=1&plats=${PROVHUS.lat},${PROVHUS.lng},17`;
}

/** Visar adressen provhuset? */
export function villHaProvhus(sok: string): boolean {
    return new URLSearchParams(sok).get(PROVHUS_PARAM) === '1';
}
