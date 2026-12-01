import { describe, expect, it } from 'vitest';
import {
    findPlaceMismatch,
    formatPinDistance,
    mentionsPlace,
    parsePhotonHits,
    photonSearchUrl,
    placeCheckQuery,
    type PlaceHit,
} from './placeCheck';

/** En Photon-feature i samma form som API:t svarar (1/12 2026). */
const feature = (lng: number, lat: number, props: Record<string, unknown>) => ({
    type: 'Feature',
    geometry: { type: 'Point', coordinates: [lng, lat] },
    properties: props,
});

/** Nålen som blev kvar i Huddinge (#325). */
const HUDDINGE = { lat: 59.2279, lng: 17.968 };
const SMALANDSSTENAR = { lat: 57.1630, lng: 13.4111 };
const GOTEBORG = { lat: 57.70, lng: 11.97 };

/** Photons svar på "Torggatan 1 Smålandsstenar" med nålen i Huddinge. */
const TORGGATAN_SVAR = {
    type: 'FeatureCollection',
    features: [
        feature(13.403461, 57.1651361, { osm_key: 'highway', osm_value: 'unclassified', name: 'Torggatan', city: 'Smålandsstenar', district: 'Stora Haghult' }),
        feature(13.4105, 57.1637, { osm_key: 'amenity', osm_value: 'library', name: 'Smålandsstenar bibliotek', street: 'Torggatan', city: 'Smålandsstenar', district: 'Stora Haghult' }),
        // Torggatan finns också i Stockholm, nära nålen. Får inte fria felet.
        feature(17.9967, 59.3245, { osm_key: 'highway', osm_value: 'residential', name: 'Torggatan', city: 'Stockholm', district: 'Stora Essingen' }),
        feature(17.9910, 59.3560, { osm_key: 'highway', osm_value: 'residential', name: 'Torggatan', city: 'Solna', district: 'Huvudsta', locality: 'Smultronet' }),
    ],
};

/** "Vasaparken": samma namn i flera städer, ingen ort i texten. */
const VASAPARKEN_SVAR = {
    features: [
        feature(18.0450, 59.3410, { osm_key: 'leisure', osm_value: 'park', name: 'Vasaparken', city: 'Stockholm', district: 'Vasastaden' }),
        feature(11.9740, 57.6990, { osm_key: 'leisure', osm_value: 'park', name: 'Vasaparken', city: 'Göteborg', district: 'Vasastaden' }),
    ],
};

const hits = (json: unknown) => parsePhotonHits(json);

describe('placeCheckQuery', () => {
    it('trimmar och slår ihop blanksteg', () => {
        expect(placeCheckQuery('  Torggatan 1   Smålandsstenar ')).toBe('Torggatan 1 Smålandsstenar');
    });

    it('för kort eller tomt slås inte upp', () => {
        expect(placeCheckQuery('')).toBeNull();
        expect(placeCheckQuery(undefined)).toBeNull();
        expect(placeCheckQuery(' Ed ')).toBeNull();
    });
});

describe('photonSearchUrl', () => {
    it('har frågan kodad, nålen som bias och Nordens ruta', () => {
        const url = photonSearchUrl('Torggatan 1 Smålandsstenar', 59.2279, 17.968);
        expect(url.startsWith('https://photon.komoot.io/api/?')).toBe(true);
        expect(url).toContain('q=Torggatan%201%20Sm%C3%A5landsstenar');
        expect(url).toContain('lat=59.22790');
        expect(url).toContain('lon=17.96800');
        expect(url).toContain('bbox=10.0,54.9,24.3,69.2');
    });
});

describe('parsePhotonHits', () => {
    it('tar bara orten, utan " kommun", inte stadsdel eller område', () => {
        const [h] = hits({ features: [feature(13.24, 58.26, { osm_key: 'amenity', name: 'Bygdegård', city: 'Vara kommun', district: 'Sven-Andersgården', locality: 'Backen' })] });
        expect(h).toEqual({ lat: 58.26, lng: 13.24, places: ['Vara'] });
    });

    it('en ort som träff har sitt namn som ort', () => {
        const [h] = hits({ features: [feature(13.41, 57.16, { osm_key: 'place', osm_value: 'village', name: 'Smålandsstenar' })] });
        expect(h.places).toEqual(['Smålandsstenar']);
    });

    it('place-träffar som inte är orter räknas inte ("Kyrkan" som locality/islet)', () => {
        const svar = hits({ features: [
            feature(16.4, 57.0, { osm_key: 'place', osm_value: 'islet', name: 'Kyrkan', city: 'Mönsterås kommun' }),
            feature(11.9, 58.3, { osm_key: 'place', osm_value: 'locality', name: 'Kyrkan', city: 'Uddevalla kommun' }),
        ] });
        expect(svar.map(h => h.places)).toEqual([['Mönsterås'], ['Uddevalla']]);
    });

    it('en byggnad med samma namn som orten räknas inte som orten', () => {
        const [h] = hits({ features: [feature(13.41, 57.16, { osm_key: 'building', name: 'Torghuset', city: 'Smålandsstenar' })] });
        expect(h.places).toEqual(['Smålandsstenar']);
    });

    it('hoppar över trasiga features och tål skräp', () => {
        expect(hits(null)).toEqual([]);
        expect(hits({})).toEqual([]);
        expect(hits({ features: 'nej' })).toEqual([]);
        expect(hits({ features: [{}, { geometry: { coordinates: ['a', 1] } }, feature(NaN, 1, {})] })).toEqual([]);
    });
});

describe('mentionsPlace', () => {
    it('hittar orten som eget ord, oavsett skiftläge', () => {
        expect(mentionsPlace('Torggatan 1 Smålandsstenar', 'Smålandsstenar')).toBe(true);
        expect(mentionsPlace('torghuset, smålandsstenar', 'Smålandsstenar')).toBe(true);
    });

    it('matchar inte inuti ett längre ord, inte heller vid åäö', () => {
        expect(mentionsPlace('Stockholmsvägen 5', 'Stockholm')).toBe(false);
        expect(mentionsPlace('Lundåkra gård', 'Lund')).toBe(false);
        expect(mentionsPlace('Hedemora', 'Mora')).toBe(false);
    });

    it('tål tecken med specialbetydelse i regex', () => {
        expect(mentionsPlace('Plats (A+B)', 'A+B')).toBe(true);
    });
});

describe('findPlaceMismatch', () => {
    it('#325: Smålandsstenar i texten, nålen i Huddinge = varning', () => {
        const m = findPlaceMismatch('Torggatan 1 Smålandsstenar', HUDDINGE, hits(TORGGATAN_SVAR));
        expect(m).not.toBeNull();
        expect(m!.town).toBe('Smålandsstenar');
        // Pekar på Photons bästa träff i orten, inte på Torggatan i Stockholm.
        expect(m!.lat).toBeCloseTo(57.1651, 3);
        expect(m!.lng).toBeCloseTo(13.4035, 3);
        expect(m!.distanceKm).toBeGreaterThan(340);
        expect(m!.distanceKm).toBeLessThan(360);
    });

    it('samma text med nålen i Smålandsstenar = ingen varning', () => {
        expect(findPlaceMismatch('Torggatan 1 Smålandsstenar', SMALANDSSTENAR, hits(TORGGATAN_SVAR))).toBeNull();
    });

    it('text utan ortnamn varnar aldrig, hur långt bort träffarna än är', () => {
        expect(findPlaceMismatch('Vasaparken', SMALANDSSTENAR, hits(VASAPARKEN_SVAR))).toBeNull();
        expect(findPlaceMismatch('Torggatan 1', HUDDINGE, hits(TORGGATAN_SVAR))).toBeNull();
    });

    it('ett OMRÅDE med samma namn som texten är ingen ort (livefynd 1/12)', () => {
        // Photon gav för "Vasaparken" med nålen i Göteborg en träff i
        // Linköping vars område heter Vasaparken.
        const svar = hits({ features: [feature(15.1373, 58.3203, { osm_key: 'highway', osm_value: 'bus_stop', name: 'Vasaparken', city: 'Linköping', locality: 'Vasaparken' })] });
        expect(findPlaceMismatch('Vasaparken', GOTEBORG, svar)).toBeNull();
    });

    it('nämner texten en ort med en träff nära nålen räcker det', () => {
        expect(findPlaceMismatch('Vasaparken, Göteborg', GOTEBORG, hits(VASAPARKEN_SVAR))).toBeNull();
    });

    it('nämner texten en annan stad än nålens blir det varning', () => {
        const m = findPlaceMismatch('Vasaparken, Stockholm', GOTEBORG, hits(VASAPARKEN_SVAR));
        expect(m?.town).toBe('Stockholm');
    });

    it('grannorten inom gränsen varnar inte, längre bort gör det', () => {
        const svar = hits({ features: [feature(13.6340, 57.2824, { osm_key: 'amenity', name: 'Folkets hus', city: 'Anderstorp' })] });
        expect(findPlaceMismatch('Folkets hus Anderstorp', SMALANDSSTENAR, svar)).toBeNull(); // ~17 km
        expect(findPlaceMismatch('Folkets hus Anderstorp', SMALANDSSTENAR, svar, 10)).not.toBeNull();
    });

    it('längsta nämnda namnet blir orten', () => {
        const svar = hits({ features: [feature(18.0650, 59.3320, { osm_key: 'tourism', name: 'Kulturhuset', city: 'Stockholm', district: 'Norrmalm' })] });
        expect(findPlaceMismatch('Kulturhuset Norrmalm Stockholm', GOTEBORG, svar)?.town).toBe('Stockholm');
    });

    it('inga träffar = ingen varning', () => {
        expect(findPlaceMismatch('Torggatan 1 Smålandsstenar', HUDDINGE, [] as PlaceHit[])).toBeNull();
    });
});

describe('formatPinDistance', () => {
    it('mil från 100 km, annars km', () => {
        expect(formatPinDistance(352.4)).toBe('35 mil');
        expect(formatPinDistance(100)).toBe('10 mil');
        expect(formatPinDistance(24.4)).toBe('24 km');
    });
});
