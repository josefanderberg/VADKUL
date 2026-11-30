/**
 * Tryck på en platsskylt visar vad den är (#225): "Badplats" och platsens namn
 * när kaklen har ett. Josef 13/11: "det kan väl komma upp vad det är om man
 * klickar på en skylt okså. gärna namnet på badplatsen eller naturreservatet."
 *
 * queryRenderedFeatures är opålitlig i V2Map (kan kasta eller ge skräpträffar,
 * se kommentaren vid kartans klick-lyssnare). Den används här ändå, eftersom
 * bara den vet vilka skyltar som faktiskt ritats - men ALDRIG rakt av: frågan
 * gäller bara skyltlagret, ligger i try/catch, och varje träff räknas om från
 * sin egen koordinat och måste ligga under trycket (utils/mapPoiSigns
 * pickPoiSignHit, testad). Skräpträffar faller bort där.
 */
import * as maplibregl from 'maplibre-gl';
import { POI_SIGN_HIT, POI_SIGN_LAYER_IDS, pickPoiSignHit, poiSignInfo, type PoiSignInfo } from '@/utils/mapPoiSigns';
import { directionsHref } from '@/utils/directions';

export interface PoiSignPopup {
    /** Ett tryck på kartan som inte tog en eventbricka. true = en skylt träffades. */
    handleClick(point: { x: number; y: number }): boolean;
    close(): void;
    remove(): void;
}

interface Hit { info: PoiSignInfo; lngLat: [number, number] }

function findSign(map: maplibregl.Map, point: { x: number; y: number }): Hit | null {
    const layers = POI_SIGN_LAYER_IDS.filter(id => map.getLayer(id));
    if (layers.length === 0) return null;
    let features: maplibregl.MapGeoJSONFeature[] = [];
    try {
        features = map.queryRenderedFeatures(
            [
                [point.x - POI_SIGN_HIT.halfWidth, point.y - POI_SIGN_HIT.below],
                [point.x + POI_SIGN_HIT.halfWidth, point.y + POI_SIGN_HIT.above],
            ],
            { layers },
        );
    } catch {
        return null;
    }
    const hits: Hit[] = [];
    const feet: { x: number; y: number }[] = [];
    for (const f of features) {
        if (f.geometry.type !== 'Point') continue;
        const info = poiSignInfo(f.properties?.kind, f.properties?.name);
        if (!info) continue;
        const lngLat = f.geometry.coordinates as [number, number];
        const p = map.project(lngLat);
        hits.push({ info, lngLat });
        feet.push({ x: p.x, y: p.y });
    }
    const index = pickPoiSignHit(feet, point);
    return index == null ? null : hits[index];
}

function content(info: PoiSignInfo, lngLat: [number, number]): HTMLElement {
    const el = document.createElement('div');
    el.className = 'text-center leading-tight';
    const type = document.createElement('div');
    type.className = info.name
        ? 'text-[10px] font-bold uppercase tracking-wider text-slate-500'
        : 'text-sm font-bold text-slate-900';
    type.textContent = info.type;
    el.appendChild(type);
    if (info.name) {
        const name = document.createElement('div');
        name.className = 'text-sm font-bold text-slate-900';
        name.textContent = info.name;
        el.appendChild(name);
    }
    // Vägbeskrivning dit i kartappen (#306). Skyltarna står på OSM-platsens
    // egen punkt, så positionen är alltid exakt.
    const href = directionsHref({ lat: lngLat[1], lng: lngLat[0] });
    if (href) {
        const link = document.createElement('a');
        link.href = href;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        link.title = 'Vägbeskrivning i kartappen';
        link.className = 'mt-1.5 inline-flex items-center gap-1 rounded-full border border-sky-200 bg-sky-50 px-2.5 py-1 text-[11px] font-black uppercase tracking-wider text-[#006AA7] hover:bg-sky-100';
        // Lucides Navigation-pil, samma ikon som eventkortets Hitta hit.
        link.innerHTML = '<svg aria-hidden="true" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polygon points="3 11 22 2 13 21 11 13 3 11"/></svg>';
        link.appendChild(document.createTextNode('Hitta hit'));
        el.appendChild(link);
    }
    return el;
}

export function createPoiSignPopup(map: maplibregl.Map): PoiSignPopup {
    let popup: maplibregl.Popup | null = null;
    const close = () => {
        popup?.remove();
        popup = null;
    };
    return {
        handleClick(point) {
            const hit = findSign(map, point);
            close();
            if (!hit) return false;
            popup = new maplibregl.Popup({
                closeButton: false,
                // Vi stänger själva: nästa kartklick går genom handleClick.
                closeOnClick: false,
                anchor: 'bottom',
                offset: POI_SIGN_HIT.above,
                maxWidth: '220px',
                className: 'vadkul-skylt-popup',
            })
                .setLngLat(hit.lngLat)
                .setDOMContent(content(hit.info, hit.lngLat))
                .addTo(map);
            return true;
        },
        close,
        remove: close,
    };
}
