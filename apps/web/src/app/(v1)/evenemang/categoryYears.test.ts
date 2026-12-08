import { describe, it, expect } from 'vitest';
import { CATEGORY_PAGES, categoryTitle, categoryYears, seasonalCategory } from './cityData';

const kat = (slug: string) => CATEGORY_PAGES.find(c => c.slug === slug)!;
const konserter = kat('konserter');
const marknader = kat('marknader');
const barn = kat('barn');

const ev = (category: string, time: string, title = 'Event') => ({ category, title, time });
const UTANFÖR_JUL = '2026-09-15';

describe('categoryYears - årtalen i kategorins egna event (#372)', () => {
    it('ger året när allt ligger i samma år', () => {
        expect(categoryYears(konserter, [ev('music', '2026-12-10T18:00:00.000Z'), ev('music', '2026-12-20T18:00:00.000Z')])).toBe('2026');
    });

    it('ger båda åren när listan spänner över årsskiftet', () => {
        expect(categoryYears(konserter, [ev('music', '2026-12-10T18:00:00.000Z'), ev('music', '2027-02-03T18:00:00.000Z')])).toBe('2026/2027');
    });

    it('räknar året i svensk tid - nyårsnatten hör till det nya året', () => {
        // 23:30 UTC på nyårsafton är 00:30 på nyårsdagen i Stockholm.
        expect(categoryYears(konserter, [ev('music', '2026-12-31T23:30:00.000Z')])).toBe('2027');
    });

    it('tar bara kategorins egna event ur en lista med stadens alla', () => {
        expect(categoryYears(marknader, [ev('market', '2026-12-12T10:00:00.000Z'), ev('music', '2027-03-01T18:00:00.000Z')])).toBe('2026');
    });

    it('nöjer sig med två år', () => {
        expect(categoryYears(konserter, [
            ev('music', '2026-12-10T18:00:00.000Z'), ev('music', '2027-05-01T18:00:00.000Z'), ev('music', '2028-01-10T18:00:00.000Z'),
        ])).toBe('2026/2027');
    });

    it('är tom för kategorier utan årtal och för listor utan tider', () => {
        expect(categoryYears(barn, [ev('family', '2026-12-10T10:00:00.000Z')])).toBe('');
        expect(categoryYears(konserter, [{ category: 'music', title: 'Utan tid' }])).toBe('');
        expect(categoryYears(konserter, [])).toBe('');
    });
});

describe('seasonalCategory - årtalet i rubrik och titel (#372)', () => {
    it('sätter årtalet efter stadsnamnet på konsertsidan', () => {
        const cat = seasonalCategory(konserter, [ev('music', '2026-12-10T18:00:00.000Z'), ev('music', '2027-02-03T18:00:00.000Z')], UTANFÖR_JUL);
        expect(cat.h1('Göteborg')).toBe('Konserter & livemusik i Göteborg 2026/2027');
        const titel = categoryTitle(cat, 'Göteborg');
        expect(titel.startsWith('Konserter & livemusik i Göteborg 2026/2027 ')).toBe(true);
        expect(titel).toContain('idag & i helgen');
    });

    it('sätter årtalet på marknadssidan utanför julsäsongen', () => {
        const cat = seasonalCategory(marknader, [ev('market', '2026-09-20T10:00:00.000Z', 'Höstmarknad')], UTANFÖR_JUL);
        expect(cat.h1('Växjö')).toBe('Marknader & loppisar i Växjö 2026');
    });

    it('kombinerar julvarianten med årtalet', () => {
        const cat = seasonalCategory(marknader, [ev('market', '2026-12-12T10:00:00.000Z', 'Julmarknad på Stortorget')], '2026-12-08');
        expect(cat.h1('Linköping')).toBe('Julmarknader, marknader & loppisar i Linköping 2026');
        expect(cat.noun).toBe('julmarknader, marknader och loppisar');
    });

    it('rör aldrig adressen eller chippet', () => {
        const cat = seasonalCategory(konserter, [ev('music', '2026-12-10T18:00:00.000Z')], UTANFÖR_JUL);
        expect([cat.slug, cat.dataKey, cat.label, cat.emoji]).toEqual([konserter.slug, konserter.dataKey, konserter.label, konserter.emoji]);
    });

    it('lämnar kategorier utan årtal som samma objekt', () => {
        expect(seasonalCategory(barn, [ev('family', '2026-12-10T10:00:00.000Z')], UTANFÖR_JUL)).toBe(barn);
    });
});
