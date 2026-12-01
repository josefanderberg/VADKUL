import { describe, expect, it } from 'vitest';
import { weeksAheadLabel } from './weeksAhead';

describe('weeksAheadLabel', () => {
    it('visar inget idag och de sex närmaste dagarna', () => {
        for (let d = 0; d <= 6; d++) expect(weeksAheadLabel(d)).toBeNull();
    });

    it('säger 1v+ från dag 7 till dag 13', () => {
        expect(weeksAheadLabel(7)).toBe('1v+');
        expect(weeksAheadLabel(13)).toBe('1v+');
    });

    it('räknar hela veckor längre fram', () => {
        expect(weeksAheadLabel(14)).toBe('2v+');
        expect(weeksAheadLabel(20)).toBe('2v+');
        expect(weeksAheadLabel(21)).toBe('3v+');
        expect(weeksAheadLabel(60)).toBe('8v+');
    });

    it('tål bakåt och skräpvärden', () => {
        expect(weeksAheadLabel(-1)).toBeNull();
        expect(weeksAheadLabel(Number.NaN)).toBeNull();
    });
});
