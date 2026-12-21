import { describe, expect, it } from 'vitest';
import type * as maplibregl from 'maplibre-gl';
import { featureFilter, validateStyleMin } from '@maplibre/maplibre-gl-style-spec';
import {
    doljUnderLoggskyltar, LOGGSKYLT_POST_FALT, LOGGSKYLT_SOURCE_ID, loggskyltarFranPoster, loggskyltGeoJson,
    loggskyltLayer, loggskyltLayers, medHusskyltar, type Loggskylt,
} from './loggskyltar';
import { addPoiSigns, POI_SIGN_CLOSE_LAYER_ID } from './mapPoiSigns';

const NODE = 17592526118008; // node 340073592
const WAY = 35184654941646; // way 282852814
const NU = Date.UTC(2026, 11, 15, 12);
const DAG = 24 * 60 * 60 * 1000;
const ts = (ms: number) => ({ toMillis: () => ms });

describe('listan ur Firestore-posterna (api/skyltar)', () => {
    const post = (över: Record<string, unknown> = {}) => ({
        skyltId: String(NODE), typ: 'restaurang', namn: 'Pizza Lovers', lat: 56.8777, lng: 14.8091,
        status: 'active', periodSlut: ts(NU + 10 * DAG), avslutas: null, uid: 'hemligt', stripeKund: 'cus_x', ...över,
    });

    it('tar bara aktiva poster, räknar om tiderna och lämnar ägare och Stripe utanför', () => {
        const ut = loggskyltarFranPoster([
            post(),
            post({ skyltId: String(WAY), status: 'active', avslutas: ts(NU - 1) }),
            post({ skyltId: '35184654941647', status: 'past_due', periodSlut: null }),
        ], NU);
        expect(ut).toHaveLength(1);
        expect(ut[0]).not.toHaveProperty('uid');
        expect(ut[0]).not.toHaveProperty('stripeKund');
        expect(ut[0].till).toBe(NU + 13 * DAG);
    });

    it('sorterar på nyckeln, så att samma data ger samma svar', () => {
        const ut = loggskyltarFranPoster([post({ skyltId: String(WAY) }), post()], NU);
        expect(ut.map(s => s.skyltId)).toEqual([String(NODE), String(WAY)]);
    });

    it('frågan läser fälten listan behöver, aldrig ägaren eller Stripe', () => {
        expect(LOGGSKYLT_POST_FALT).toEqual(expect.arrayContaining(['status', 'periodSlut', 'avslutas', 'logga']));
        for (const hemligt of ['uid', 'stripeKund', 'prenumeration', 'sessionId']) {
            expect(LOGGSKYLT_POST_FALT as readonly string[]).not.toContain(hemligt);
        }
    });
});

describe('loggskyltlagret i stilen', () => {
    const skyltar: Loggskylt[] = [
        { skyltId: String(NODE), typ: 'restaurang', namn: 'Pizza Lovers', lat: 56.8777, lng: 14.8091, till: null, niva: 'gatan', logga: '/skyltloggor/a.png' },
    ];
    function stil(): maplibregl.StyleSpecification {
        const font = ['Montserrat SemiBold', 'Open Sans Bold'];
        const s: maplibregl.StyleSpecification = {
            version: 8,
            glyphs: 'https://example.invalid/{fontstack}/{range}.pbf',
            sources: { protomaps: { type: 'vector', tiles: ['https://example.invalid/{z}/{x}/{y}.mvt'] } },
            layers: [
                { id: 'background', type: 'background' },
                { id: 'water', type: 'fill', source: 'protomaps', 'source-layer': 'water' },
                { id: 'place_town', type: 'symbol', source: 'protomaps', 'source-layer': 'places', layout: { 'text-field': ['get', 'name'], 'text-font': font } },
                { id: 'poi_park', type: 'symbol', source: 'protomaps', 'source-layer': 'pois', layout: { 'text-field': ['get', 'name'], 'text-font': font } },
            ],
        };
        addPoiSigns(s);
        return s;
    }

    it('källan och lagret är giltiga i MapLibres stilspec', () => {
        const s = stil();
        s.sources[LOGGSKYLT_SOURCE_ID] = { type: 'geojson', data: loggskyltGeoJson(skyltar) as GeoJSON.FeatureCollection };
        s.layers.push(loggskyltLayer() as maplibregl.LayerSpecification);
        expect(validateStyleMin(s)).toEqual([]);
    });

    it('matställenas lager döljer skylten under loggskylten och är fortfarande giltigt', () => {
        const s = stil();
        const close = s.layers.find(l => l.id === POI_SIGN_CLOSE_LAYER_ID) as maplibregl.SymbolLayerSpecification;
        close.filter = doljUnderLoggskyltar(close.filter, skyltar) as maplibregl.FilterSpecification;
        // Två gånger (stilbyte efter att listan kommit) ger samma urval.
        close.filter = doljUnderLoggskyltar(close.filter, skyltar) as maplibregl.FilterSpecification;
        expect(validateStyleMin(s)).toEqual([]);
        const f = featureFilter(close.filter, 'layers[0].filter');
        const zoom = { zoom: 16 };
        expect(f.filter(zoom, { type: 1, id: NODE, properties: { kind: 'restaurant' } } as never)).toBe(false);
        expect(f.filter(zoom, { type: 1, id: WAY, properties: { kind: 'restaurant' } } as never)).toBe(true);
    });
});

describe('nivåernas lager (#465) i MapLibre', () => {
    const font = ['Montserrat SemiBold'];
    const stil = (): maplibregl.StyleSpecification => ({
        version: 8,
        glyphs: 'https://example.invalid/{fontstack}/{range}.pbf',
        sources: { [LOGGSKYLT_SOURCE_ID]: { type: 'geojson', data: loggskyltGeoJson(medHusskyltar([])) as GeoJSON.FeatureCollection } },
        layers: loggskyltLayers({ font }) as maplibregl.LayerSpecification[],
    });

    it('alla tre lagren är giltiga i stilspecen', () => {
        expect(validateStyleMin(stil())).toEqual([]);
    });

    it('varje lager tar bara sin nivå, och en skylt utan nivå hamnar på gatan', () => {
        const geo = loggskyltGeoJson(medHusskyltar([]));
        // Husskyltarna i sina tre lager (en tredjedel var), inga i de tecknades.
        loggskyltLayers({ font }).forEach((lager, i) => {
            const f = featureFilter(lager.filter as maplibregl.FilterSpecification, 'layers[0].filter');
            const tagna = geo.features.filter(g => f.filter({ zoom: 15 }, { type: 1, properties: g.properties, id: g.id } as never));
            expect(tagna.length).toBe(i < 3 ? geo.features.length / 3 : 0);
        });
        const gatan = featureFilter(loggskyltLayers({ font })[3].filter as maplibregl.FilterSpecification, 'layers[0].filter');
        expect(gatan.filter({ zoom: 15 }, { type: 1, properties: { kind: 'vadkul-verksamhet' } } as never)).toBe(true);
    });
});

describe('husskyltarna i listan (#465)', () => {
    it('följer med bara när de är påslagna', () => {
        expect(loggskyltarFranPoster([], NU)).toEqual([]);
        expect(loggskyltarFranPoster([], NU, true).length).toBeGreaterThan(0);
    });
});
