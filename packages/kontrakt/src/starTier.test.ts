import { describe, expect, it } from 'vitest';
import { bestStarTier, starTierCode, starTierFromCode, STAR_TIER_TEXT } from './starTier';

describe('starTierCode', () => {
    it('klick på Anmäl ger silver, även utan visningar', () => {
        expect(starTierCode({ clicks: 1 })).toBe('s');
        expect(starTierCode({ clicks: 3, views: 40 })).toBe('s');
    });
    it('bara visningar ger brons', () => {
        expect(starTierCode({ views: 1 })).toBe('b');
        expect(starTierCode({ views: 12, clicks: 0 })).toBe('b');
    });
    it('inga räknare, nollor eller skräp ger ingen stjärna', () => {
        expect(starTierCode({})).toBeUndefined();
        expect(starTierCode({ views: 0, clicks: 0 })).toBeUndefined();
        expect(starTierCode({ views: '5', clicks: null })).toBeUndefined();
        expect(starTierCode({ views: NaN, clicks: -1 })).toBeUndefined();
    });
});

describe('starTierFromCode', () => {
    it('tolkar aggregatets bokstav', () => {
        expect(starTierFromCode('s')).toBe('silver');
        expect(starTierFromCode('b')).toBe('bronze');
    });
    it('okänt värde eller saknat fält (äldre lager) = ingen stjärna', () => {
        expect(starTierFromCode(undefined)).toBeUndefined();
        expect(starTierFromCode('g')).toBeUndefined();
        expect(starTierFromCode(true)).toBeUndefined();
    });
});

describe('bestStarTier', () => {
    it('silver vinner över brons i en grupp', () => {
        expect(bestStarTier(['bronze', undefined, 'silver'])).toBe('silver');
        expect(bestStarTier([undefined, 'bronze', null])).toBe('bronze');
    });
    it('ingen nivå i gruppen = ingen stjärna', () => {
        expect(bestStarTier([])).toBeUndefined();
        expect(bestStarTier([undefined, null])).toBeUndefined();
    });
});

describe('STAR_TIER_TEXT', () => {
    it('har text för båda nivåerna', () => {
        expect(STAR_TIER_TEXT.silver.label).toBeTruthy();
        expect(STAR_TIER_TEXT.bronze.title).toBeTruthy();
    });
});
