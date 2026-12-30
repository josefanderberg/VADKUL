import { describe, expect, it } from 'vitest';
import { osmSkyltId } from './index';
import { HUS_PAKET, husPrisKr, husKopFranMetadata, husKopHinder, husKopMetadata, husSlutEfterKop, lasHusKop } from './husKop';
import { lasLoggskyltBild, loggskyltBildHref } from './loggskyltar';
import { egenSkyltId, lasSkyltMatTyp, lasSkyltSymbol, SKYLT_NIVAER, SKYLT_SYMBOLER, skyltAktiv, skyltNalFlyttHref, skyltNalKopHref } from './skyltPrenumeration';

const id = egenSkyltId(5) as string;
const bas = { skyltId: id, namn: 'Butiken', lat: 56.88, lng: 14.8, sajt: 'butik.se', farg: 'hav', paket: 'ar' };
const ms = (s: string) => Date.parse(s);

describe('matsymbolen (#508)', () => {
    it('följer med köpet genom Stripes metadata', () => {
        const svar = lasHusKop({ skyltId: egenSkyltId(9), namn: 'Fiket', lat: 56.88, lng: 14.8, farg: null, paket: 'manad', symbol: 'kafe' });
        expect(svar.ok && husKopFranMetadata(husKopMetadata(svar.kop, 'u1'))).toEqual(svar);
        expect(svar.ok && svar.kop.teckning.symbol).toBe('kafe');
    });
    it.each(SKYLT_SYMBOLER)('%s går att välja och ritas i appens bild (#516)', symbol => {
        const svar = lasHusKop({ skyltId: egenSkyltId(9), namn: 'Stället', lat: 56.88, lng: 14.8, farg: null, paket: 'manad', symbol });
        expect(svar.ok && svar.kop.teckning.symbol).toBe(symbol);
        const href = loggskyltBildHref({ typ: 'verksamhet', namn: 'Stället', symbol });
        expect(lasLoggskyltBild(new URLSearchParams(href.split('?')[1]))?.symbol).toBe(symbol);
    });
    it('kommunens och statens sorter går inte att välja, och bara matställen att ta över (#516)', () => {
        for (const s of ['bad', 'bibliotek', 'park', 'lekplats', 'bollplan', 'naturreservat', '', null]) expect(lasSkyltSymbol(s)).toBeNull();
        expect(SKYLT_SYMBOLER.filter(s => lasSkyltMatTyp(s))).toEqual(['restaurang', 'kafe']);
    });
});

describe('husköpet (#490)', () => {
    it('priserna är Josefs: 100 kr en månad, 1000 kr ett år', () => {
        expect([husPrisKr('gatan', 'manad'), HUS_PAKET.manad.manader]).toEqual([100, 1]);
        expect([husPrisKr('gatan', 'ar'), HUS_PAKET.ar.manader]).toEqual([1000, 12]);
    });
    it('ju tidigare huset syns, desto dyrare', () => {
        const priser = SKYLT_NIVAER.map(n => husPrisKr(n, 'manad'));
        expect(priser).toEqual([100, 250, 500, 2000]);
        expect(SKYLT_NIVAER.map(n => husPrisKr(n, 'ar'))).toEqual(priser.map(p => p * 10));
    });
    it('ett hus som syns behåller sin nivå, ett utgånget får byta', () => {
        const hus = { status: 'active', periodSlutMs: 100, avslutasMs: 100, uid: 'u1', husPaket: 'manad', niva: 'landet' };
        expect(husKopHinder(hus, 'u1', 0, 'gatan')).toBe('niva');
        expect(husKopHinder({ ...hus, niva: 'gatan' }, 'u1', 0, 'landet')).toBe('niva');
        expect(husKopHinder({ ...hus, niva: undefined }, 'u1', 0, 'gatan')).toBeNull();
        expect(husKopHinder(hus, 'u1', 0, 'landet')).toBeNull();
        expect(husKopHinder(hus, 'u1', 200, 'gatan')).toBeNull();
    });
    it('läser köpet och tar sig genom metadatan', () => {
        const svar = lasHusKop({ ...bas, niva: 'landet' });
        if (!svar.ok) throw new Error(svar.fel);
        expect(svar.kop).toMatchObject({ farg: 'hav', paket: 'ar', teckning: { typ: 'verksamhet', niva: 'landet', sajt: 'https://butik.se/' } });
        expect(husKopFranMetadata(husKopMetadata(svar.kop, 'u1'))).toEqual(svar);
    });
    it('platsen kan vara en skylt, även på en restaurangs märke (#500)', () => {
        for (const t of [bas, { ...bas, skyltId: osmSkyltId('node', 123), typ: 'restaurang' }]) {
            const svar = lasHusKop({ ...t, farg: null });
            if (!svar.ok) throw new Error(svar.fel);
            expect(svar.kop.farg).toBeNull();
            expect(husKopFranMetadata(husKopMetadata(svar.kop, 'u1'))).toEqual(svar);
        }
    });
    it('nekar okända paket, färger och platser, och en vanlig skylts metadata', () => {
        for (const fel of [{ paket: 'gratis' }, { niva: 'varlden' }, { paket: undefined }, { paket: 'toString' }, { farg: 'neon' }, { farg: undefined }, { typ: 'restaurang' }, { skyltId: '17' }, { lat: 1 }, { namn: '' }]) {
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
        expect(husKopHinder(null, 'u1', 0, 'gatan')).toBeNull();
        expect(husKopHinder({ ...aktiv, uid: 'u1', husPaket: 'manad' }, 'u1', 0, 'gatan')).toBeNull();
        expect(husKopHinder({ ...aktiv, uid: 'u2' }, 'u1', 0, 'gatan')).toBe('annans');
        expect(husKopHinder({ ...aktiv, uid: 'u2' }, 'u1', 200, 'gatan')).toBeNull();
        expect(husKopHinder({ ...aktiv, uid: 'u1', prenumeration: 'sub_1' }, 'u1', 200, 'gatan')).toBe('prenumeration');
        expect(husKopHinder({ status: 'canceled', periodSlutMs: 1, uid: 'u1', prenumeration: 'sub_1' }, 'u1', 200, 'gatan')).toBeNull();
    });
    it('platsvalet på kartan minns att det är ett hus', () => {
        const flytt = skyltNalFlyttHref({ lat: 56.88, lng: 14.8, skyltId: id, hus: true });
        expect(new URLSearchParams(flytt.slice(1)).get('hus')).toBe('1');
        const kop = skyltNalKopHref({ lat: 56.88, lng: 14.8, skyltId: id, slump: 0, hus: true })!;
        expect(kop.startsWith('/skylt/hus?id=')).toBe(true);
        expect(skyltNalKopHref({ lat: 56.88, lng: 14.8, slump: 0 })).toContain('/skylt/kop?');
    });
});
