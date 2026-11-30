import { describe, expect, it } from 'vitest';
import {
    directionsProviderForOs, directionsProviderForUserAgent, directionsUrl,
    hasExactPosition, isApproxGeoPrecision,
} from './directions';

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

describe('directionsProviderForOs', () => {
    it('iOS får Apple, Android Google', () => {
        expect(directionsProviderForOs('ios')).toBe('apple');
        expect(directionsProviderForOs('android')).toBe('google');
    });
});
