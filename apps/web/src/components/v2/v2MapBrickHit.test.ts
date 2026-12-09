import { describe, expect, it } from 'vitest';
import { BRICK_BODY_HIT_PX, BRICK_HIT_RADIUS_PX, pickBrickHit } from './v2MapBrickHit';

describe('pickBrickHit (#408)', () => {
    it('pekaren på två kroppar: den som är ritad överst vinner, inte den närmaste', () => {
        // Bildbrickan (lyft sortKey) ligger över grannen, vars mitt är närmare.
        expect(pickBrickHit([
            { key: 'granne', d: 5, rank: 2, count: 2 },
            { key: 'bild', d: 15, rank: 50_001, count: 1 },
        ])).toBe('bild');
    });

    it('den framroterade kopian ligger över allt i lagret', () => {
        expect(pickBrickHit([
            { key: 'bild', d: 4, rank: 50_001, count: 1 },
            { key: 'fram', d: 12, rank: 2_000_003, count: 1 },
        ])).toBe('fram');
    });

    it('lika rang: närmast vinner', () => {
        expect(pickBrickHit([
            { key: 'a', d: 12, rank: 1, count: 1 },
            { key: 'b', d: 6, rank: 1, count: 1 },
        ])).toBe('b');
    });

    it('en bildcirkel (d = 0) räknas som på brickan', () => {
        expect(pickBrickHit([
            { key: 'hog', d: 0, rank: 50_003, count: 3 },
            { key: 'granne', d: 10, rank: 1, count: 1 },
        ])).toBe('hog');
    });

    it('utanför alla kroppar: gamla regeln, närmast och vid nära lika flest event', () => {
        const ute = BRICK_BODY_HIT_PX + 4;
        expect(pickBrickHit([
            { key: 'a', d: ute + 8, rank: 9, count: 1 },
            { key: 'b', d: ute, rank: 1, count: 1 },
        ])).toBe('b');
        expect(pickBrickHit([
            { key: 'a', d: ute, rank: 1, count: 1 },
            { key: 'b', d: ute + 2, rank: 1, count: 4 },
        ])).toBe('b');
    });

    it('längre bort än träffytan: ingen', () => {
        expect(pickBrickHit([{ key: 'a', d: BRICK_HIT_RADIUS_PX + 1, rank: 1, count: 1 }])).toBeUndefined();
        expect(pickBrickHit([])).toBeUndefined();
    });
});
