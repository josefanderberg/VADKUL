import { describe, expect, it } from 'vitest';
import { HUS_FARG_FORST } from '@vadkul/kontrakt';
import { EXEMPEL_BILD, lasUtseende, visadLogga } from './skyltUtkast';

describe('utseendet i platsvalet (#506)', () => {
    it('huset, skylten och den egna bilden följer med', () => {
        expect(lasUtseende('{"namn":"Bageriet","farg":"skog"}', null)).toEqual({ namn: 'Bageriet', farg: 'skog', logga: null, symbol: null });
        expect(lasUtseende('{"namn":"Bageriet","farg":null,"fri":true,"symbol":"kafe"}', 'data:image/png;base64,AA')).toEqual({
            namn: 'Bageriet', farg: null, symbol: null, logga: { url: 'data:image/png;base64,AA', fyll: false, ljus: false, fri: true },
        });
    });
    it('matsymbolen följer bara med på en skylt (#508)', () => {
        expect(lasUtseende('{"farg":null,"symbol":"kafe"}', null).symbol).toBe('kafe');
        expect(lasUtseende('{"farg":"skog","symbol":"kafe"}', null).symbol).toBeNull();
    });
    it('Egen bild utan bild visar molnet, aldrig skyltens namn (#507)', () => {
        expect(lasUtseende('{"farg":null,"fri":true}', null).logga).toMatchObject({ url: EXEMPEL_BILD, fri: true });
        expect(visadLogga(null, null, false)).toBeNull();
        expect(visadLogga(null, 'hav', true)).toBeNull();
        // Den inloggades profilbild är exemplet när den finns (#508).
        expect(visadLogga(null, null, true, 'https://exempel.se/jag.jpg')?.url).toBe('https://exempel.se/jag.jpg');
    });
    it('utan utkast visas köpsidans första hus', () => {
        for (const json of [null, '{', 'null', '{"farg":"finnsinte"}']) expect(lasUtseende(json, null).farg).toBe(HUS_FARG_FORST);
    });
});
