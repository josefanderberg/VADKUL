import { describe, expect, it } from 'vitest';
import { bestStarTier, starTierCode, starTierFromCode, STAR_TIER_TEXT } from './starTier';

describe('starTierCode', () => {
    it('klick på Anmäl ger silver', () => {
        expect(starTierCode({ clicks: 1 })).toBe('s');
        expect(starTierCode({ clicks: 3 })).toBe('s');
    });
    it('visningar ger ingen stjärna - bronsen är riven', () => {
        expect(starTierCode({ views: 40 } as { clicks?: unknown })).toBeUndefined();
        expect(starTierCode({ clicks: 0 })).toBeUndefined();
    });
    it('ingen räknare, nolla eller skräp ger ingen stjärna', () => {
        expect(starTierCode({})).toBeUndefined();
        expect(starTierCode({ clicks: '5' })).toBeUndefined();
        expect(starTierCode({ clicks: null })).toBeUndefined();
        expect(starTierCode({ clicks: NaN })).toBeUndefined();
        expect(starTierCode({ clicks: -1 })).toBeUndefined();
    });
});

describe('starTierFromCode', () => {
    it('tolkar aggregatets bokstav', () => {
        expect(starTierFromCode('s')).toBe('silver');
    });
    it('okänt värde, den rivna bronsbokstaven eller saknat fält = ingen stjärna', () => {
        expect(starTierFromCode(undefined)).toBeUndefined();
        expect(starTierFromCode('b')).toBeUndefined();
        expect(starTierFromCode('g')).toBeUndefined();
        expect(starTierFromCode(true)).toBeUndefined();
    });
});

describe('bestStarTier', () => {
    it('silver om något event i gruppen har silver', () => {
        expect(bestStarTier([undefined, 'silver', null])).toBe('silver');
    });
    it('ingen nivå i gruppen = ingen stjärna', () => {
        expect(bestStarTier([])).toBeUndefined();
        expect(bestStarTier([undefined, null])).toBeUndefined();
    });
});

describe('STAR_TIER_TEXT', () => {
    it('har text för silver', () => {
        expect(STAR_TIER_TEXT.silver.label).toBeTruthy();
        expect(STAR_TIER_TEXT.silver.title).toBeTruthy();
    });
});
