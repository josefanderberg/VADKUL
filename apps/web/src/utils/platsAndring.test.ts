import { describe, expect, it } from 'vitest';
import type { MinSkylt } from '@/services/skyltService';
import { nyRad } from './husRader';
import { andringAv, husAndrat, valAv } from './platsAndring';

const S: MinSkylt = {
    skyltId: '1', typ: 'verksamhet', namn: 'Bageriet', adress: null, sajt: 'https://bageriet.se/', lat: 56.88, lng: 14.8, niva: 'gatan',
    logga: '/skyltloggor/x.png', loggaLjus: false, loggaFyll: false, loggaFri: false, bildInskick: null,
    husTillagg: true, hyrtHus: null, varor: [{ id: 'v1', namn: 'Bulle', prisKr: 25 }], husPaket: 'manad',
    aktiv: true, status: 'active', periodSlut: null, avslutas: null,
};

describe('Ändra en plats (#508)', () => {
    it('inget är ändrat när sidan öppnas, inte heller med ett tomt erbjudande', () => {
        const v = valAv(S);
        expect(andringAv(S, v, false, null)).toBeNull();
        expect(husAndrat(S, v)).toBe(false);
        expect(husAndrat(S, { ...v, rader: [...v.rader, nyRad()] })).toBe(false);
    });
    it('skickar bara det som skiljer sig', () => {
        const v = valAv(S);
        expect(andringAv(S, { ...v, namn: 'Nya Bageriet', symbol: 'kafe' }, false, null)).toEqual({ namn: 'Nya Bageriet', symbol: 'kafe' });
        expect(andringAv({ ...S, symbol: 'kafe' }, v, false, null)).toEqual({ symbol: '' });
        // Byter man skylten mot ett hus tas matsymbolen bort.
        expect(andringAv({ ...S, symbol: 'kafe' }, { ...v, symbol: 'kafe', farg: 'hav' }, false, null)).toEqual({ symbol: '' });
        expect(andringAv(S, v, false, { lat: 57, lng: 15 })).toEqual({ lat: 57, lng: 15 });
        expect(husAndrat(S, { ...v, farg: 'hav' })).toBe(true);
    });
    it('en ny bild bär sina egna val, den godkända ritas som förut', () => {
        const v = { ...valAv(S), fri: true };
        expect(andringAv(S, v, false, null)).toEqual({ loggaFri: true });
        expect(andringAv(S, v, true, null)).toBeNull();
    });
    it('en första bild som väntar visas som den skickades in', () => {
        const s: MinSkylt = { ...S, logga: null, bildInskick: { fyll: false, ljus: false, fri: true, inskickad: null, avvisad: null } };
        expect(valAv(s).fri).toBe(true);
        expect(andringAv(s, valAv(s), false, null)).toBeNull();
    });
});
