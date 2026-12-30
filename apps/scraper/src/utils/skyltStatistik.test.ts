import { describe, expect, it } from 'vitest';
import { skyltStatistikRader } from './skyltStatistik';

describe('skyltStatistikRader (#502)', () => {
    it('summerar veckan, sorterar på öppningar och tål trasiga fält', () => {
        expect(skyltStatistikRader([
            { namn: 'A', oppnad: 2, dagar: { '2026-12-30': { oppnad: 2 } } },
            { namn: 'B', oppnad: 9, vidare: 3, dagar: { '2026-12-01': { oppnad: 5 }, '2026-12-24': { oppnad: 1 }, '2026-12-30': { oppnad: 3, vidare: 3 } } },
            { oppnad: 'x' },
        ], '2026-12-24')).toEqual([
            { namn: 'B', oppnad: 9, vidare: 3, vecka: 4 },
            { namn: 'A', oppnad: 2, vidare: 0, vecka: 2 },
            { namn: 'Okänd', oppnad: 0, vidare: 0, vecka: 0 },
        ]);
    });
});
