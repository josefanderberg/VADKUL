import { describe, it, expect } from 'vitest';
import { pickSearchPeek, searchListOrder } from './searchPeek';

// Fast "nu": tisdag 1/12 kl 12 lokal tid.
const NOW = new Date(2026, 11, 1, 12, 0);
const at = (day: number, hour: number) => new Date(2026, 11, 1 + day, hour, 0);

type Ev = { id: string; title?: string; time: Date; img?: string; boost?: boolean; fav?: boolean; lat?: number; lng?: number };
const ev = (id: string, time: Date, extra: Partial<Ev> = {}): Ev => ({ id, title: id, time, img: `https://bild/${id}.jpg`, ...extra });

const base = {
    now: NOW,
    fromDayOffset: 0,
    max: 3,
    isPast: (e: Ev) => e.time.getTime() < NOW.getTime(),
    isFeatured: (e: Ev) => !!e.boost,
    isFavorite: (e: Ev) => !!e.fav,
    imageOf: (e: Ev) => e.img,
};
const ids = (items: { id: string }[]) => items.map(i => i.id);
const peekIds = (items: { evt: Ev }[]) => items.map(i => i.evt.id);

describe('searchListOrder (sökarkets radordning)', () => {
    it('dag för dag, tidsordning inom dagen', () => {
        const out = searchListOrder([ev('d', at(2, 10)), ev('b', at(0, 19)), ev('a', at(0, 14)), ev('c', at(1, 9))], base);
        expect(ids(out)).toEqual(['a', 'b', 'c', 'd']);
    });

    it('boostade överst i tidsordning oavsett dag, och bara en gång', () => {
        const out = searchListOrder([
            ev('a', at(0, 14)),
            ev('z', at(5, 10), { boost: true }),
            ev('y', at(1, 10), { boost: true }),
        ], base);
        expect(ids(out)).toEqual(['y', 'z', 'a']);
    });

    it('favoriterna först inom dagen, men inte före en tidigare dag', () => {
        const out = searchListOrder([
            ev('a', at(0, 14)),
            ev('f', at(0, 20), { fav: true }),
            ev('g', at(1, 9), { fav: true }),
        ], base);
        expect(ids(out)).toEqual(['f', 'a', 'g']);
    });

    it('filterlistan: det närmaste först inom dagen', () => {
        const from = { lat: 56.88, lng: 14.81 };
        const out = searchListOrder([
            ev('langt', at(0, 13), { lat: 57.7, lng: 11.97 }),
            ev('nara', at(0, 18), { lat: 56.88, lng: 14.81 }),
        ], { ...base, nearestFrom: from });
        expect(ids(out)).toEqual(['nara', 'langt']);
    });

    it('börjar på kartans visade dag, hoppar över passerade och bortvalda', () => {
        const evts = [ev('idag', at(0, 14)), ev('imorgon', at(1, 14)), ev('passerad', at(0, 9)), ev('bort', at(2, 10)), ev('sen', at(3, 10))];
        expect(ids(searchListOrder(evts, { ...base, fromDayOffset: 1, exclude: e => e.id === 'bort' }))).toEqual(['imorgon', 'sen']);
        expect(ids(searchListOrder(evts, base))).not.toContain('passerad');
    });
});

describe('pickSearchPeek (bildstapeln)', () => {
    it('de första i listan som HAR bild, bildlösa hoppas över', () => {
        const out = pickSearchPeek([
            ev('utan1', at(0, 13), { img: undefined }),
            ev('med1', at(0, 14)),
            ev('utan2', at(0, 15), { img: undefined }),
            ev('med2', at(1, 10)),
            ev('med3', at(1, 11)),
            ev('med4', at(2, 11)),
        ], base);
        expect(peekIds(out)).toEqual(['med1', 'med2', 'med3']);
        expect(out[0].img).toBe('https://bild/med1.jpg');
    });

    it('ingen bild i listan ger tom stapel', () => {
        expect(pickSearchPeek([ev('a', at(0, 14), { img: undefined })], base)).toEqual([]);
    });

    it('en serie tas en gång: samma titel eller samma bild', () => {
        const out = pickSearchPeek([
            ev('s1', at(0, 14), { title: 'Julspelet', img: 'https://bild/jul.jpg' }),
            ev('s2', at(1, 14), { title: 'Julspelet', img: 'https://bild/jul2.jpg' }),
            ev('x', at(1, 15), { title: 'Annat', img: 'https://bild/jul.jpg' }),
            ev('y', at(2, 10)),
        ], base);
        expect(peekIds(out)).toEqual(['s1', 'y']);
    });

    it('max 0 ger tomt', () => {
        expect(pickSearchPeek([ev('a', at(0, 14))], { ...base, max: 0 })).toEqual([]);
    });
});
