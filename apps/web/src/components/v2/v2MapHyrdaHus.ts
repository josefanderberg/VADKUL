/**
 * Företagens egna hus på kartan (#488, Josef 29/12 2026: "hyra hus för
 * företag. så blir det som monopol"). Formen, färgerna och lagret bor i
 * kontraktets hyrdaHus.ts och delas med appen. Husen kommer ur samma lista
 * som loggskyltarna (api/skyltar), så de kostar ingen egen hämtning, och
 * läggs på igen efter varje stilbyte ('style.load').
 *
 * Ett tryck på huset öppnar skyltens kort (v2MapPoiSignPopup, hyrtHusVid).
 * Träffen räknas ur omrisset och husets höjd på skärmen, inte med
 * queryRenderedFeatures som är opålitlig i V2Map.
 */
import type * as maplibregl from 'maplibre-gl';
import {
    husHojdPx, husTraff, HYRDA_HUS_LAYER_ID, HYRDA_HUS_SOURCE_ID, hyrdaHusGeoJson, hyrdaHusLager, type Loggskylt,
} from '@vadkul/kontrakt';
import { laddadeLoggskyltar } from './v2MapLoggskyltar';
import { laggSkyltValPa } from './v2MapSkyltVal';

let hus: Loggskylt[] = [];

function läggPå(map: maplibregl.Map) {
    if (hus.length === 0) return;
    try {
        const data = hyrdaHusGeoJson(hus) as GeoJSON.FeatureCollection;
        const källa = map.getSource(HYRDA_HUS_SOURCE_ID) as maplibregl.GeoJSONSource | undefined;
        if (källa) källa.setData(data);
        else map.addSource(HYRDA_HUS_SOURCE_ID, { type: 'geojson', data });
        if (!map.getLayer(HYRDA_HUS_LAYER_ID)) {
            // Som de beige husen: under alla namn, skyltar och brickor.
            const före = map.getStyle()?.layers.find(l => l.type === 'symbol')?.id;
            map.addLayer(hyrdaHusLager() as unknown as maplibregl.LayerSpecification, före);
            laggSkyltValPa(map, [HYRDA_HUS_LAYER_ID]);
        }
    } catch {
        // Stilen laddas fortfarande: 'style.load' lägger på dem. Husen får
        // aldrig fälla kartan.
    }
}

/** Skylten vars hus ligger under trycket, eller null. */
export function hyrtHusVid(map: maplibregl.Map, punkt: { x: number; y: number }): Loggskylt | null {
    if (hus.length === 0) return null;
    try {
        if (!map.getLayer(HYRDA_HUS_LAYER_ID)) return null;
        const zoom = map.getZoom();
        const lager = map.getLayer(HYRDA_HUS_LAYER_ID);
        if (lager?.minzoom != null && zoom <= lager.minzoom) return null;
        const synliga = map.getFilter(HYRDA_HUS_LAYER_ID);
        for (const s of hus) {
            if (!s.hyrtHus || doltAvKartvalet(synliga, s)) continue;
            const botten: [number, number][] = [];
            const { ring, hojd } = s.hyrtHus;
            for (let i = 0; i < ring.length; i += 2) {
                const p = map.project([ring[i], ring[i + 1]]);
                botten.push([p.x, p.y]);
            }
            if (husTraff(botten, husHojdPx(hojd, s.lat, zoom, map.getPitch()), punkt)) return s;
        }
    } catch { /* stilen byts just nu */ }
    return null;
}

/** Är husets typ avslagen i profilens kartval (#459)? Läses ur lagrets filter. */
function doltAvKartvalet(filter: unknown, s: Loggskylt): boolean {
    if (!Array.isArray(filter)) return false;
    const kind = hyrdaHusGeoJson([s]).features[0]?.properties.kind;
    for (let i = 2; i < filter.length - 1; i += 2) {
        if (Array.isArray(filter[i]) && filter[i].includes(kind)) return filter[i + 1] === false;
    }
    return false;
}

/** Koppla husen till kartan. Returnerar städningen. */
export function attachHyrdaHus(map: maplibregl.Map): () => void {
    let aktiv = true;
    const vidStil = () => läggPå(map);
    map.on('style.load', vidStil);
    void laddadeLoggskyltar().then(skyltar => {
        hus = skyltar.filter(s => s.hyrtHus);
        if (aktiv) läggPå(map);
    });
    return () => {
        aktiv = false;
        try { map.off('style.load', vidStil); } catch { /* kartan är redan riven */ }
    };
}
