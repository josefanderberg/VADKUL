import { describe, expect, it } from 'vitest';
import { listRowDay, searchRowHost, searchRowTime } from './searchRow';

// Lokal tid (inte UTC) - samma tidszon som formatteringen läser.
const NOW = new Date(2026, 11, 9, 10, 0).getTime(); // ons 9 dec 10:00

describe('searchRowTime', () => {
    it('idag: bara klockslaget, utan "kl"', () => {
        expect(searchRowTime(new Date(2026, 11, 9, 18, 30), NOW)).toBe('18:30');
        expect(searchRowTime(new Date(2026, 11, 9, 18, 30), NOW, true, true)).toBe('18:30');
    });

    it('under en dagrubrik: bara klockslaget även en annan dag', () => {
        expect(searchRowTime(new Date(2026, 11, 12, 6, 0), NOW)).toBe('06:00');
    });

    it('rubriklösa listan: imorgon och datum en annan dag', () => {
        expect(searchRowTime(new Date(2026, 11, 10, 6, 0), NOW, true, true)).toBe('imorgon 06:00');
        const later = searchRowTime(new Date(2026, 11, 16, 19, 0), NOW, true, true);
        expect(later).toMatch(/16 dec/);
        expect(later.endsWith(' 19:00')).toBe(true);
    });

    it('utan klockslag: inget idag före kl 20, "Idag" efter', () => {
        expect(searchRowTime(new Date(2026, 11, 9, 0, 0), NOW, false)).toBe('');
        const evening = new Date(2026, 11, 9, 20, 30).getTime();
        expect(searchRowTime(new Date(2026, 11, 9, 0, 0), evening, false)).toBe('Idag');
    });

    it('utan klockslag en annan dag: dagen bara i rubriklösa listan', () => {
        expect(searchRowTime(new Date(2026, 11, 12, 0, 0), NOW, false)).toBe('');
        expect(searchRowTime(new Date(2026, 11, 12, 0, 0), NOW, false, true)).toMatch(/12 dec/);
    });
});

describe('searchRowHost', () => {
    it('värdnamnet vinner, annars domänen', () => {
        expect(searchRowHost('Kulturhuset', 'https://www.example.se/e/1')).toBe('Kulturhuset');
        expect(searchRowHost('', 'https://www.svenskakyrkan.se/kalender?event=1')).toBe('svenskakyrkan.se');
    });

    it('ingen "Okänd" - null när inget finns', () => {
        expect(searchRowHost('', '')).toBeNull();
        expect(searchRowHost(undefined, undefined)).toBeNull();
    });
});

describe('listRowDay', () => {
    it('under en dagrubrik: ingen dag alls', () => {
        expect(listRowDay(new Date(2026, 11, 12, 18, 0), NOW)).toBe('');
        expect(listRowDay(new Date(2026, 11, 10, 18, 0), NOW, false)).toBe('');
    });

    it('rubriklösa listan: inget idag, "imorgon" i morgon, annars datumet', () => {
        expect(listRowDay(new Date(2026, 11, 9, 18, 0), NOW, true)).toBe('');
        expect(listRowDay(new Date(2026, 11, 10, 6, 0), NOW, true)).toBe('imorgon');
        expect(listRowDay(new Date(2026, 11, 16, 19, 0), NOW, true)).toMatch(/16 dec/);
    });

    it('datumet bär aldrig klockslaget - det står i tidskolumnen', () => {
        expect(listRowDay(new Date(2026, 11, 16, 19, 0), NOW, true)).not.toMatch(/19/);
    });
});
