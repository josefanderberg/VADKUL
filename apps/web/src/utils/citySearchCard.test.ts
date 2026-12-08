import { describe, it, expect } from 'vitest';
import { existsSync } from 'fs';
import path from 'path';
import {
    CITY_CARD_MAX_BRICKS, cityCardBackdrop, cityCardCountText, cityCardSample, pickCityCardBricks,
    type CityCardEvent,
} from './citySearchCard';
import { CITIES } from './cityPages';

const VAXJO = { lat: 56.88, lng: 14.81 };
const BOX = { halfW: 170, halfH: 88, textHalfW: 100, textHalfH: 40 };

let n = 0;
const ev = (lat: number, lng: number, o: Partial<CityCardEvent> = {}): CityCardEvent => ({
    id: `e${n++}`, lat, lng, emoji: '🎵', hex: null, ...o,
});

describe('cityCardBackdrop', () => {
    it('stad med stadssida får sin kartbild, centrerad på stadssidans punkt', () => {
        expect(cityCardBackdrop({ name: 'Växjö', lat: 56.9, lng: 14.8 }))
            .toEqual({ src: '/kartbilder/vaxjo.webp', lat: 56.88, lng: 14.81 });
    });

    it('ort utan stadssida får ingen bild och behåller sin egen punkt', () => {
        expect(cityCardBackdrop({ name: 'Ingenstans', lat: 60, lng: 15 }))
            .toEqual({ src: null, lat: 60, lng: 15 });
    });

    it('varje stadssida har sin kartbild på disk', () => {
        const missing = CITIES
            .map(c => cityCardBackdrop(c).src!)
            .filter(src => !existsSync(path.join(process.cwd(), 'public', src)));
        expect(missing).toEqual([]);
    });
});

describe('pickCityCardBricks', () => {
    it('brickan mitt i staden skyms av stadsnamnet och tas inte', () => {
        expect(pickCityCardBricks([ev(VAXJO.lat, VAXJO.lng)], VAXJO, BOX)).toEqual([]);
    });

    it('en bricka vid sidan av namnet tas, med px-offset från mitten', () => {
        // 0,06 grader österut på zoom 12 = ca 175 px: utanför rutan. 0,05 = ca 146 px.
        const [b] = pickCityCardBricks([ev(VAXJO.lat, VAXJO.lng + 0.05)], VAXJO, BOX);
        expect(b.dx).toBeGreaterThan(130);
        expect(b.dx).toBeLessThan(152);
        expect(b.dy).toBe(0);
    });

    it('brickor utanför rutan tas inte', () => {
        expect(pickCityCardBricks([ev(VAXJO.lat, VAXJO.lng + 0.2), ev(VAXJO.lat + 0.2, VAXJO.lng)], VAXJO, BOX)).toEqual([]);
    });

    it('två event på samma plats ger en bricka', () => {
        const evs = [ev(VAXJO.lat, VAXJO.lng + 0.05), ev(VAXJO.lat, VAXJO.lng + 0.0501)];
        expect(pickCityCardBricks(evs, VAXJO, BOX)).toHaveLength(1);
    });

    it('populära går före när platsen är upptagen', () => {
        const vanlig = ev(VAXJO.lat, VAXJO.lng + 0.05);
        const pop = ev(VAXJO.lat, VAXJO.lng + 0.0501, { pop: true });
        expect(pickCityCardBricks([vanlig, pop], VAXJO, BOX).map(b => b.id)).toEqual([pop.id]);
    });

    it('aldrig fler än taket', () => {
        const evs = Array.from({ length: 200 }, (_, i) =>
            ev(VAXJO.lat + ((i % 10) - 5) * 0.004, VAXJO.lng + (Math.floor(i / 10) - 10) * 0.006));
        const picked = pickCityCardBricks(evs, VAXJO, { ...BOX, textHalfW: 0, textHalfH: 0 });
        expect(picked.length).toBeLessThanOrEqual(CITY_CARD_MAX_BRICKS);
        expect(picked.length).toBeGreaterThan(3);
    });
});

describe('cityCardSample', () => {
    it('tar eventets egen emoji, annars kategorins, och kategorins färg', () => {
        const [egen, kat, okand] = cityCardSample([
            { id: 'a', lat: 1, lng: 2, emoji: '🎷', category: 'music' },
            { id: 'b', lat: 1, lng: 2, category: 'music', pop: true },
            { id: 'c', lat: 1, lng: 2, category: 'finns-inte' },
        ]);
        expect(egen.emoji).toBe('🎷');
        expect(kat.emoji).not.toBe('📍');
        expect(kat.hex).toBe(egen.hex);
        expect(kat.pop).toBe(true);
        expect(egen.pop).toBeUndefined();
        expect(okand.emoji).toBeTruthy();
    });
});

describe('cityCardCountText', () => {
    it('säger antalet, sökordet och när det räknas', () => {
        expect(cityCardCountText(null)).toBe('Räknar event…');
        expect(cityCardCountText(0)).toBe('Inget inbokat den närmaste veckan');
        expect(cityCardCountText(12)).toBe('12 event den närmaste veckan');
        expect(cityCardCountText(3, 'jazz')).toBe('3 med ”jazz” den närmaste veckan');
        expect(cityCardCountText(0, 'jazz')).toBe('Inget med ”jazz” den närmaste veckan');
    });
});
