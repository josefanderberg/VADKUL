import { describe, expect, it } from 'vitest';
import { PICKER_WEEK_DAYS, rangeAfterDayStep } from './dayStepRange';

describe('rangeAfterDayStep (#390)', () => {
    it('en dag står kvar som en dag', () => {
        expect(rangeAfterDayStep(1)).toBe(1);
    });

    it('dagväljarens vecka står kvar, fönstret flyttas en dag (31/8)', () => {
        expect(rangeAfterDayStep(PICKER_WEEK_DAYS)).toBe(7);
    });

    it('stadssidans länkperiod (?dagar=31) blir en dag, så plattan kan visa väder igen', () => {
        expect(rangeAfterDayStep(31)).toBe(1);
    });

    it('kortare länkperioder släpps också', () => {
        for (const n of [2, 3, 4, 5, 6, 8, 14, 30]) expect(rangeAfterDayStep(n)).toBe(1);
    });
});
