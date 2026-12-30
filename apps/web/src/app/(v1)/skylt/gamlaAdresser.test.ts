import { describe, expect, it, vi } from 'vitest';
import { GAMLA_ADRESSER } from './gamlaAdresser';

function gåTill(search: string, hash = ''): string | null {
    const replace = vi.fn();
    new Function('window', GAMLA_ADRESSER)({ location: { search, hash, replace } });
    return replace.mock.calls[0]?.[0] ?? null;
}

describe('gamla köpadresser (#492)', () => {
    it('leder till rätt sida med allt kvar i adressen', () => {
        expect(gåTill('?hantera=1&id=5', '#skylt-5')).toBe('/skylt/min?hantera=1&id=5#skylt-5');
        expect(gåTill('?hus=1&skylt_session=cs_1')).toBe('/skylt/hus?hus=1&skylt_session=cs_1');
        expect(gåTill('?id=5&typ=kafe')).toBe('/skylt/kop?id=5&typ=kafe');
        expect(gåTill('?skylt_session=cs_1')).toBe('/skylt/kop?skylt_session=cs_1');
    });
    it('låter köpsidan vara i övrigt', () => {
        expect(gåTill('')).toBeNull();
        expect(gåTill('?utm_source=x')).toBeNull();
    });
});
