import { describe, expect, it } from 'vitest';
import { HUS_PAKET, husKopFranMetadata, husKopHinder, husKopMetadata, husSlutEfterKop, lasHusKop } from './husKop';
import { egenSkyltId, skyltAktiv, skyltNalFlyttHref, skyltNalKopHref } from './skyltPrenumeration';

const id = egenSkyltId(5) as string;
const bas = { skyltId: id, namn: 'Butiken', lat: 56.88, lng: 14.8, sajt: 'butik.se', farg: 'hav', paket: 'ar' };
const ms = (s: string) => Date.parse(s);

describe('husköpet (#490)', () => {
    it('priserna är Josefs: 100 kr en månad, 1000 kr ett år', () => {
        expect(HUS_PAKET.manad).toMatchObject({ prisKr: 100, manader: 1 });
        expect(HUS_PAKET.ar).toMatchObject({ prisKr: 1000, manader: 12 });
    });
    it('läser köpet, alltid som egen nål på gatan, och tar sig genom metadatan', () => {
        const svar = lasHusKop({ ...bas, typ: 'restaurang', niva: 'staden' });
        if (!svar.ok) throw new Error(svar.fel);
        expect(svar.kop).toMatchObject({ farg: 'hav', paket: 'ar', teckning: { typ: 'verksamhet', niva: 'gatan', sajt: 'https://butik.se/' } });
        expect(husKopFranMetadata(husKopMetadata(svar.kop, 'u1'))).toEqual(svar);
    });
    it('nekar okända paket, färger och platser, och en vanlig skylts metadata', () => {
        for (const fel of [{ paket: 'gratis' }, { paket: undefined }, { paket: 'toString' }, { farg: 'neon' }, { skyltId: '17' }, { lat: 1 }, { namn: '' }]) {
            expect(lasHusKop({ ...bas, ...fel }).ok).toBe(false);
        }
        expect(husKopFranMetadata({ skyltId: id }).ok).toBe(false);
        expect(husKopFranMetadata(null).ok).toBe(false);
    });
    it('räknar perioden från köpet, och en förlängning från det som är kvar', () => {
        const köp = ms('2027-01-31T10:00:00Z');
        expect(husSlutEfterKop(köp, null, 'manad')).toBe(ms('2027-02-28T10:00:00Z'));
        expect(husSlutEfterKop(köp, null, 'ar')).toBe(ms('2028-01-31T10:00:00Z'));
        expect(husSlutEfterKop(köp, ms('2027-03-10T00:00:00Z'), 'manad')).toBe(ms('2027-04-10T00:00:00Z'));
        expect(husSlutEfterKop(köp, ms('2026-03-10T00:00:00Z'), 'manad')).toBe(ms('2027-02-28T10:00:00Z'));
    });
    it('huset slocknar exakt när det är slut', () => {
        const slut = husSlutEfterKop(ms('2027-01-01T00:00:00Z'), null, 'manad');
        const lage = { status: 'active', periodSlutMs: slut, avslutasMs: slut };
        expect(skyltAktiv(lage, slut - 1)).toBe(true);
        expect(skyltAktiv(lage, slut)).toBe(false);
    });
    it('släpper lediga platser och eget hus, men aldrig någon annans eller en levande prenumeration', () => {
        const aktiv = { status: 'active', periodSlutMs: 100, avslutasMs: 100 };
        expect(husKopHinder(null, 'u1', 0)).toBeNull();
        expect(husKopHinder({ ...aktiv, uid: 'u1', husPaket: 'manad' }, 'u1', 0)).toBeNull();
        expect(husKopHinder({ ...aktiv, uid: 'u2' }, 'u1', 0)).toBe('annans');
        expect(husKopHinder({ ...aktiv, uid: 'u2' }, 'u1', 200)).toBeNull();
        expect(husKopHinder({ ...aktiv, uid: 'u1', prenumeration: 'sub_1' }, 'u1', 200)).toBe('prenumeration');
        expect(husKopHinder({ status: 'canceled', periodSlutMs: 1, uid: 'u1', prenumeration: 'sub_1' }, 'u1', 200)).toBeNull();
    });
    it('platsvalet på kartan minns att det är ett hus', () => {
        const flytt = skyltNalFlyttHref({ lat: 56.88, lng: 14.8, skyltId: id, hus: true });
        expect(new URLSearchParams(flytt.slice(1)).get('hus')).toBe('1');
        const kop = skyltNalKopHref({ lat: 56.88, lng: 14.8, skyltId: id, slump: 0, hus: true })!;
        expect(new URLSearchParams(kop.split('?')[1]).get('hus')).toBe('1');
        expect(skyltNalKopHref({ lat: 56.88, lng: 14.8, slump: 0 })).not.toContain('hus=');
    });
});
