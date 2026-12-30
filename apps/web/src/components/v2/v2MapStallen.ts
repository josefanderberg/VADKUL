/**
 * Restaurangerna och kaféerna som redan står på kartan, kring mitten (#508).
 * Platsvalet föreslår dem (StalleForslag), på stora kartan och på köpsidans.
 */
import type * as maplibregl from 'maplibre-gl';
import { lasSkyltSymbol, poiSignInfo, POI_SIGN_LAYER_IDS } from '@vadkul/kontrakt';
import type { Stalle } from '@/utils/stalleNara';

let storKarta: maplibregl.Map | null = null;
export function sattStorKarta(map: maplibregl.Map): void {
    storKarta = map;
}

/** Ställena nu och varje gång kartan stannat. Utan karta gäller den stora. */
export function foljStallen(cb: (stallen: Stalle[], punkt: { lat: number; lng: number }) => void, karta?: maplibregl.Map): () => void {
    const map = karta ?? storKarta;
    if (!map) return () => {};
    const las = () => {
        const mitt = map.getCenter();
        const p = map.project(mitt);
        const layers = POI_SIGN_LAYER_IDS.filter(id => map.getLayer(id));
        const ut: Stalle[] = [];
        try {
            for (const f of layers.length ? map.queryRenderedFeatures([[p.x - 120, p.y - 120], [p.x + 120, p.y + 120]], { layers }) : []) {
                if (f.geometry.type !== 'Point' || f.id == null) continue;
                const info = poiSignInfo(f.properties?.kind, f.properties?.name);
                const typ = lasSkyltSymbol(info?.key);
                const [lng, lat] = f.geometry.coordinates;
                if (typ && info?.name) ut.push({ featureId: f.id, typ, namn: info.name, lat, lng });
            }
        } catch { /* stilen byts just nu: nästa stopp frågar igen */ }
        cb(ut, mitt);
    };
    las();
    map.on('idle', las);
    return () => { map.off('idle', las); };
}
