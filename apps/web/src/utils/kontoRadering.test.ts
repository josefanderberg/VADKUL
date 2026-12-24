import { describe, expect, it } from 'vitest';
import { FARSK_INLOGGNING_MS, inloggningFarsk } from './kontoRadering';

const NU = Date.UTC(2026, 11, 24, 12);

describe('inloggningFarsk', () => {
    it('godtar en nyss gjord inloggning, nekar en gammal', () => {
        expect(inloggningFarsk(new Date(NU - 60_000).toUTCString(), NU)).toBe(true);
        expect(inloggningFarsk(new Date(NU - FARSK_INLOGGNING_MS).toUTCString(), NU)).toBe(false);
    });
    it('okänd tid räknas som gammal', () => {
        expect(inloggningFarsk(undefined, NU)).toBe(false);
        expect(inloggningFarsk('skräp', NU)).toBe(false);
    });
});
