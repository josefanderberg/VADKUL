/**
 * Kartvalets skyltar (#459): skylttyperna man slagit av i profilen göms på
 * kartan. Logiken bor i kontraktets kartVal.ts (skyltFilterMedVal) - här läggs
 * den på skyltlagren och loggskyltlagret.
 *
 * Valet läggs på när det ändras och efter varje stilbyte ('style.load' fyrar
 * efter varje setStyle, som bygger om lagren från grunden). Loggskyltlagret
 * läggs till först när listan kommit, så v2MapLoggskyltar kallar
 * laggSkyltValPa när lagret är nytt. Filtret delas om på plats, så ordningen
 * mot undantagen (#339) och loggskyltarnas egna villkor spelar ingen roll.
 */
import type * as maplibregl from 'maplibre-gl';
import { POI_SIGN_LAYER_IDS, type PoiSignKey } from '@/utils/mapPoiSigns';
import { LOGGSKYLT_LAYER_IDS } from '@/utils/loggskyltar';
import { skyltFilterMedVal } from '@/utils/kartVal';
import { HYRDA_HUS_LAYER_ID } from '@vadkul/kontrakt';

const LAGREN: readonly string[] = [...POI_SIGN_LAYER_IDS, ...LOGGSKYLT_LAYER_IDS, HYRDA_HUS_LAYER_ID];

let dolda: readonly PoiSignKey[] = [];

/** Lägg det gällande valet på ett lager (eller alla skyltlagren). */
export function laggSkyltValPa(map: maplibregl.Map, lager: readonly string[] = LAGREN): void {
    for (const id of lager) {
        try {
            if (!map.getLayer(id)) continue;
            const nu = map.getFilter(id) ?? undefined;
            const ut = skyltFilterMedVal(nu, dolda);
            if (JSON.stringify(ut) !== JSON.stringify(nu)) map.setFilter(id, ut as maplibregl.FilterSpecification);
        } catch {
            // Stilen är på väg ut - nästa 'style.load' lägger på valet. Ett
            // val får aldrig fälla kartan.
        }
    }
}

export interface SkyltVal {
    set(doldaSkyltar: readonly PoiSignKey[]): void;
    destroy(): void;
}

/** Koppla kartvalets skyltar till kartan. */
export function attachSkyltVal(map: maplibregl.Map): SkyltVal {
    const vidStil = () => laggSkyltValPa(map);
    map.on('style.load', vidStil);
    return {
        set(next) {
            dolda = [...next];
            laggSkyltValPa(map);
        },
        destroy() {
            try { map.off('style.load', vidStil); } catch { /* kartan är redan riven */ }
        },
    };
}
