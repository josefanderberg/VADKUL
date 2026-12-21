import { describe, it, expect } from 'vitest';
import { planCategoryChips, categoryChipHref, activeCategorySlug, categoryPageMin, categoryIndexMin, planMapCategoryChips, visibleSourceKeys } from './categoryChips';

const KEYS = ['music', 'family', 'sport', 'market', 'food'];

describe('planCategoryChips', () => {
    it('chips för kategorier med ≥3 event, undersida vid ≥5 i storstad', () => {
        const plan = planCategoryChips(KEYS, { music: 12, family: 5, sport: 4, market: 2, food: 0 }, false);
        expect(plan).toEqual([
            { dataKey: 'music', count: 12, hasPage: true, indexable: true },
            { dataKey: 'family', count: 5, hasPage: true, indexable: false },
            { dataKey: 'sport', count: 4, hasPage: false, indexable: false },
        ]);
    });

    it('småort: chippen finns från 3, undersidan först vid 10 (Borgholm-fallet)', () => {
        const plan = planCategoryChips(KEYS, { market: 6, food: 9, family: 2, music: 3 }, true);
        expect(plan.map(p => `${p.dataKey}:${p.hasPage}`)).toEqual(['music:false', 'market:false', 'food:false']);
        expect(planCategoryChips(KEYS, { family: 132 }, true)).toEqual([{ dataKey: 'family', count: 132, hasPage: true, indexable: true }]);
    });

    it('behåller kategoriordningen och tar Map lika gärna som objekt', () => {
        const m = new Map([['food', 7], ['music', 7]]);
        expect(planCategoryChips(KEYS, m, false).map(p => p.dataKey)).toEqual(['music', 'food']);
    });

    it('trösklarna per stadstyp', () => {
        expect(categoryPageMin(false)).toBe(5);
        expect(categoryPageMin(true)).toBe(10);
        expect(categoryPageMin(undefined)).toBe(5);
        expect(categoryIndexMin(false)).toBe(10);
        expect(categoryIndexMin(true)).toBe(15);
    });

    it('index-gränsen (#467): sidan finns men indexeras först vid 10 i storstad, 15 i småort', () => {
        const big = planCategoryChips(KEYS, { music: 9, family: 10 }, false);
        expect(big.map(p => `${p.dataKey}:${p.hasPage}:${p.indexable}`)).toEqual(['music:true:false', 'family:true:true']);
        const small = planCategoryChips(KEYS, { music: 14, family: 15 }, true);
        expect(small.map(p => `${p.dataKey}:${p.hasPage}:${p.indexable}`)).toEqual(['music:true:false', 'family:true:true']);
    });

    it('ingen undersida = aldrig indexerbar', () => {
        for (const small of [false, true]) {
            for (const p of planCategoryChips(KEYS, { music: 3, family: 4, sport: 9, market: 14, food: 40 }, small)) {
                if (!p.hasPage) expect(p.indexable).toBe(false);
            }
        }
    });
});

describe('categoryChipHref', () => {
    it('undersidan när den finns, annars stadssidan med fråga', () => {
        expect(categoryChipHref('borgholm', 'marknader', true)).toBe('/evenemang/borgholm/marknader');
        expect(categoryChipHref('borgholm', 'marknader', false)).toBe('/evenemang/borgholm?kategori=marknader');
    });
});

describe('activeCategorySlug', () => {
    it('läser undersidans segment', () => {
        expect(activeCategorySlug('/evenemang/stockholm/barn', '', 'stockholm')).toBe('barn');
    });

    it('läser ?kategori= på stadssidan', () => {
        expect(activeCategorySlug('/evenemang/borgholm', '?kategori=marknader', 'borgholm')).toBe('marknader');
        expect(activeCategorySlug('/evenemang/borgholm', '?kategori=&x=1', 'borgholm')).toBeNull();
    });

    it('stadssidan utan fråga = alla; annan stad = null', () => {
        expect(activeCategorySlug('/evenemang/borgholm', '', 'borgholm')).toBeNull();
        expect(activeCategorySlug('/evenemang/stockholm/barn', '', 'borgholm')).toBeNull();
        expect(activeCategorySlug('/', '?kategori=barn', 'borgholm')).toBeNull();
    });
});

describe('planMapCategoryChips', () => {
    const MAP_KEYS = ['music', 'stage', 'sport', 'food', 'other'];

    it('flest först, nollor dolda, Övrigt sist', () => {
        const counts = new Map([['music', 3], ['sport', 9], ['other', 20], ['food', 3]]);
        expect(planMapCategoryChips(MAP_KEYS, counts, new Set())).toEqual([
            { key: 'sport', count: 9, lead: false },
            { key: 'music', count: 3, lead: false },
            { key: 'food', count: 3, lead: false },
            { key: 'other', count: 20, lead: false },
        ]);
    });

    it('valda kategorier står först och följer med även på noll, så de går att släppa', () => {
        const plan = planMapCategoryChips(MAP_KEYS, new Map([['music', 2]]), new Set(['stage', 'sport']));
        expect(plan).toEqual([
            { key: 'stage', count: 0, lead: true },
            { key: 'sport', count: 0, lead: true },
            { key: 'music', count: 2, lead: false },
        ]);
    });

    it('valda inbördes: flest först, Övrigt sist även bland de valda', () => {
        const counts = new Map([['music', 3], ['sport', 9], ['other', 20]]);
        const plan = planMapCategoryChips(MAP_KEYS, counts, new Set(['other', 'music']));
        expect(plan.map(c => c.key)).toEqual(['music', 'other', 'sport']);
    });

    it('det öppna eventets kategori står direkt efter de valda, även på noll', () => {
        const counts = new Map([['music', 3], ['sport', 9]]);
        const plan = planMapCategoryChips(MAP_KEYS, counts, new Set(['music']), 'food');
        expect(plan).toEqual([
            { key: 'music', count: 3, lead: true },
            { key: 'food', count: 0, lead: true },
            { key: 'sport', count: 9, lead: false },
        ]);
    });

    it('en vald highlight räknas som vald, och en okänd highlight ignoreras', () => {
        const counts = new Map([['music', 3], ['sport', 9]]);
        expect(planMapCategoryChips(MAP_KEYS, counts, new Set(['sport']), 'sport'))
            .toEqual([{ key: 'sport', count: 9, lead: true }, { key: 'music', count: 3, lead: false }]);
        expect(planMapCategoryChips(MAP_KEYS, counts, new Set(), 'finnsinte').map(c => c.key))
            .toEqual(['sport', 'music']);
    });

    it('tom vy utan val ger inga chips', () => {
        expect(planMapCategoryChips(MAP_KEYS, new Map(), new Set())).toEqual([]);
    });
});

describe('visibleSourceKeys', () => {
    const SOURCES = ['svenskakyrkan', 'pro', 'korpen'];

    it('döljer källor på noll och behåller ordningen', () => {
        expect(visibleSourceKeys(SOURCES, new Map([['korpen', 5], ['svenskakyrkan', 1]]), null))
            .toEqual(['svenskakyrkan', 'korpen']);
    });

    it('vald källa syns även på noll, så den går att släppa', () => {
        expect(visibleSourceKeys(SOURCES, new Map([['korpen', 5]]), 'pro')).toEqual(['pro', 'korpen']);
    });

    it('ingen källa i vyn → tom lista (Fler-chippet göms)', () => {
        expect(visibleSourceKeys(SOURCES, new Map([['pro', 0]]), null)).toEqual([]);
    });
});
