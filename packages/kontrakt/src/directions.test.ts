import { describe, expect, it } from 'vitest';
import {
    applePlaceUrl, browserDirectionsUrl, directionsProviderForOs, directionsProviderForUserAgent, directionsUrl,
    hasExactPosition, isApproxGeoPrecision, isMacComputer,
} from './directions';

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X)';
const IPAD = 'Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X)';
// iPadOS Safari utger sig för att vara en Mac, bara pekpunkterna skiljer.
const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15';
const ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 8)';
const WINDOWS = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)';

describe('hasExactPosition', () => {
    it('visar knappen för en vanlig koordinat', () => {
        expect(hasExactPosition({ lat: 56.8777, lng: 14.8091 })).toBe(true);
    });

    it('döljer den när aggregatet märkt positionen som mittpunkt', () => {
        expect(hasExactPosition({ lat: 56.8777, lng: 14.8091, approxGeo: true })).toBe(false);
    });

    it('döljer den för stad- och ort-centroider i Firestore-dokumentet', () => {
        expect(hasExactPosition({ lat: 56.8, lng: 14.8, geoPrecision: 'stad-centroid' })).toBe(false);
        expect(hasExactPosition({ lat: 56.8, lng: 14.8, geoPrecision: 'ort-centroid' })).toBe(false);
    });

    it('visar den för exakta precisioner och okänd precision', () => {
        for (const p of ['poi', 'gata', 'kallkoordinat', null, undefined]) {
            expect(hasExactPosition({ lat: 56.8, lng: 14.8, geoPrecision: p })).toBe(true);
        }
    });

    it('döljer den utan riktig koordinat', () => {
        expect(hasExactPosition(null)).toBe(false);
        expect(hasExactPosition({ lat: 0, lng: 0 })).toBe(false);
        expect(hasExactPosition({ lat: NaN, lng: 14 })).toBe(false);
        expect(hasExactPosition({ lat: 120, lng: 14 })).toBe(false);
        expect(hasExactPosition({ lat: undefined as unknown as number, lng: 14 })).toBe(false);
    });
});

describe('isApproxGeoPrecision', () => {
    it('känner igen mittpunkterna', () => {
        expect(isApproxGeoPrecision('stad-centroid')).toBe(true);
        expect(isApproxGeoPrecision('ort-centroid')).toBe(true);
        expect(isApproxGeoPrecision('poi')).toBe(false);
        expect(isApproxGeoPrecision(null)).toBe(false);
    });
});

describe('directionsUrl', () => {
    it('Apple Kartor med destinationen', () => {
        expect(directionsUrl({ lat: 56.877712345, lng: 14.80912 }, 'apple'))
            .toBe('https://maps.apple.com/?daddr=56.877712,14.80912');
    });

    it('Google Maps dir-API:t', () => {
        expect(directionsUrl({ lat: 57.7089, lng: 11.9746 }, 'google'))
            .toBe('https://www.google.com/maps/dir/?api=1&destination=57.7089,11.9746');
    });
});

describe('directionsProviderForUserAgent', () => {
    it('iPhone, iPad och Mac får Apple', () => {
        expect(directionsProviderForUserAgent('Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X)')).toBe('apple');
        expect(directionsProviderForUserAgent('Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X)')).toBe('apple');
        expect(directionsProviderForUserAgent('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605.1.15')).toBe('apple');
    });

    it('Android, Windows och okänt får Google', () => {
        expect(directionsProviderForUserAgent('Mozilla/5.0 (Linux; Android 14; Pixel 8)')).toBe('google');
        expect(directionsProviderForUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64)')).toBe('google');
        expect(directionsProviderForUserAgent('')).toBe('google');
        expect(directionsProviderForUserAgent(undefined)).toBe('google');
    });
});

describe('applePlaceUrl (#336)', () => {
    it('nålen på koordinaten med namnet i platskortet', () => {
        expect(applePlaceUrl({ lat: 56.874429123, lng: 14.787206 }, 'Pizza Lovers'))
            .toBe('https://maps.apple.com/place?coordinate=56.874429,14.787206&name=Pizza%20Lovers');
    });

    it('kodar tecken som annars bryter länken', () => {
        expect(applePlaceUrl({ lat: 56.8, lng: 14.8 }, 'Spice\'n\'Rice & Co #2'))
            .toBe('https://maps.apple.com/place?coordinate=56.8,14.8&name=Spice\'n\'Rice%20%26%20Co%20%232');
    });

    it('bara nålen utan namn, eller när namnet är tomt', () => {
        const bara = 'https://maps.apple.com/place?coordinate=56.8,14.8';
        expect(applePlaceUrl({ lat: 56.8, lng: 14.8 })).toBe(bara);
        expect(applePlaceUrl({ lat: 56.8, lng: 14.8 }, null)).toBe(bara);
        expect(applePlaceUrl({ lat: 56.8, lng: 14.8 }, '  \n ')).toBe(bara);
    });

    it('slår ihop blanksteg och kortar långa namn', () => {
        expect(applePlaceUrl({ lat: 56.8, lng: 14.8 }, '  Växjö \n Teater ')).toContain('&name=V%C3%A4xj%C3%B6%20Teater');
        const lang = applePlaceUrl({ lat: 56.8, lng: 14.8 }, 'a'.repeat(200));
        expect(decodeURIComponent(lang.split('&name=')[1])).toHaveLength(80);
    });
});

describe('isMacComputer (#336)', () => {
    it('en Mac utan pekskärm', () => {
        expect(isMacComputer(MAC, 0)).toBe(true);
        expect(isMacComputer(MAC, undefined)).toBe(true);
        expect(isMacComputer(MAC, null)).toBe(true);
    });

    it('iPad som utger sig för att vara Mac har pekpunkter', () => {
        expect(isMacComputer(MAC, 5)).toBe(false);
    });

    it('telefoner, plattor och andra datorer är inte Macar', () => {
        expect(isMacComputer(IPHONE, 0)).toBe(false);
        expect(isMacComputer(IPAD, 0)).toBe(false);
        expect(isMacComputer(ANDROID, 0)).toBe(false);
        expect(isMacComputer(WINDOWS, 0)).toBe(false);
        expect(isMacComputer('', 0)).toBe(false);
        expect(isMacComputer(undefined, 0)).toBe(false);
    });
});

describe('browserDirectionsUrl (#336)', () => {
    const plats = { lat: 56.874429, lng: 14.787206, name: 'Pizza Lovers' };

    it('Macen får platskortet med namnet, inte en vägbeskrivning utan startpunkt', () => {
        expect(browserDirectionsUrl(plats, MAC, 0))
            .toBe('https://maps.apple.com/place?coordinate=56.874429,14.787206&name=Pizza%20Lovers');
    });

    it('iPhone och iPad behåller vägbeskrivningen, GPS:en ger startpunkten', () => {
        const vag = 'https://maps.apple.com/?daddr=56.874429,14.787206';
        expect(browserDirectionsUrl(plats, IPHONE, 5)).toBe(vag);
        expect(browserDirectionsUrl(plats, IPAD, 5)).toBe(vag);
        expect(browserDirectionsUrl(plats, MAC, 5)).toBe(vag);
    });

    it('Android, Windows och okänt (SSR) får Google Maps vägbeskrivning', () => {
        const google = 'https://www.google.com/maps/dir/?api=1&destination=56.874429,14.787206';
        expect(browserDirectionsUrl(plats, ANDROID, 5)).toBe(google);
        expect(browserDirectionsUrl(plats, WINDOWS, 0)).toBe(google);
        expect(browserDirectionsUrl(plats, '', 0)).toBe(google);
    });
});

describe('directionsProviderForOs', () => {
    it('iOS får Apple, Android Google', () => {
        expect(directionsProviderForOs('ios')).toBe('apple');
        expect(directionsProviderForOs('android')).toBe('google');
    });
});
