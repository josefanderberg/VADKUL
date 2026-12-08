import { describe, expect, it } from 'vitest';
import type * as maplibregl from 'maplibre-gl';
import { validateStyleMin } from '@maplibre/maplibre-gl-style-spec';
import { addSnowLayer, SNOW_FADE_ZOOM, SNOW_FULL_ZOOM, SNOW_LAYER_ID, SNOW_OPACITY, snowOpacity } from './mapSnow';

function style(): maplibregl.StyleSpecification {
    const src = 'protomaps';
    return {
        version: 8,
        sources: { [src]: { type: 'vector', tiles: ['https://example.invalid/{z}/{x}/{y}.mvt'] } },
        layers: [
            { id: 'background', type: 'background', paint: { 'background-color': '#5b9b3b' } },
            { id: 'landcover', type: 'fill', source: src, 'source-layer': 'landuse', paint: { 'fill-color': '#47822c' } },
            { id: 'landuse_residential', type: 'fill', source: src, 'source-layer': 'landuse', paint: { 'fill-color': '#abcf84' } },
            { id: 'waterway', type: 'line', source: src, 'source-layer': 'water', paint: { 'line-color': '#4e8ab7' } },
            { id: 'water', type: 'fill', source: src, 'source-layer': 'water', paint: { 'fill-color': '#4e8ab7' } },
            { id: 'road_minor_case', type: 'line', source: src, 'source-layer': 'roads', paint: { 'line-color': '#ffffff' } },
        ],
    };
}

describe('addSnowLayer', () => {
    it('lägger snön över marken men under vatten och vägar', () => {
        const s = style();
        addSnowLayer(s);
        const ids = s.layers.map(l => l.id);
        expect(ids).toEqual(['background', 'landcover', 'landuse_residential', SNOW_LAYER_ID, 'waterway', 'water', 'road_minor_case']);
    });

    it('lagret är osynligt tills kartan tänder det', () => {
        const s = style();
        addSnowLayer(s);
        const snow = s.layers.find(l => l.id === SNOW_LAYER_ID) as maplibregl.BackgroundLayerSpecification;
        expect(snow.paint?.['background-opacity']).toBe(0);
    });

    it('läggs bara en gång', () => {
        const s = style();
        addSnowLayer(s);
        addSnowLayer(s);
        expect(s.layers.filter(l => l.id === SNOW_LAYER_ID)).toHaveLength(1);
    });

    it('utan vatten i stilen läggs inget lager', () => {
        const s = style();
        s.layers = s.layers.filter(l => !('source-layer' in l) || l['source-layer'] !== 'water');
        addSnowLayer(s);
        expect(s.layers.some(l => l.id === SNOW_LAYER_ID)).toBe(false);
    });

    it('stilen är giltig, både bar och med snön tänd', () => {
        const s = style();
        addSnowLayer(s);
        expect(validateStyleMin(s)).toEqual([]);
        const snow = s.layers.find(l => l.id === SNOW_LAYER_ID) as maplibregl.BackgroundLayerSpecification;
        snow.paint = { ...snow.paint, 'background-opacity': snowOpacity(true) as number };
        expect(validateStyleMin(s)).toEqual([]);
    });
});

describe('snowOpacity', () => {
    it('bart = 0', () => {
        expect(snowOpacity(false)).toBe(0);
    });

    it('snön tonar in med zoomen och syns inte utzoomat', () => {
        expect(snowOpacity(true)).toEqual([
            'interpolate', ['linear'], ['zoom'],
            SNOW_FADE_ZOOM, 0,
            SNOW_FULL_ZOOM, SNOW_OPACITY,
        ]);
    });
});
