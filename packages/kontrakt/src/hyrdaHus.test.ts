import { describe, expect, it } from 'vitest';
import {
    avstandTillHusM, HUS_FARG_NYCKLAR, HUS_FARGER, husDelar, husHojdPx, husTraff, husYtaM2, HYRDA_HUS_SOURCE_ID, hyrdaHusGeoJson,
    hyrdaHusLager, lasHyrtHus, lasVaror, arVaruId, nyttVaruId, vaxHusring, varuPris,
} from './hyrdaHus';
import { lasLoggskyltar, loggskyltFranPost } from './loggskyltar';
import { PROVHUS, provhusHref, villHaProvhus } from './provhus';
import { lasVaruBildSokvag, varuBildSokvag } from './skyltHantering';
import { skyltFilterMedVal } from './kartVal';
import { egenSkyltId } from './skyltPrenumeration';

const plats = { lat: 56.88017, lng: 14.80921 };
const hus = PROVHUS.hyrtHus!;
/** Ett hus på 20 x 10 meter kring platsen. */
const kx = 1 / (111_320 * Math.cos(plats.lat * Math.PI / 180));
const ky = 1 / 111_320;
const ruta = [[-10, -5], [10, -5], [10, 5], [-10, 5]].flatMap(([x, y]) => [plats.lng + x * kx, plats.lat + y * ky]);

describe('huset', () => {
    it('läser yta och avstånd i meter', () => {
        expect(husYtaM2(ruta)).toBeCloseTo(200, 0);
        expect(avstandTillHusM(ruta, plats.lat, plats.lng)).toBe(0);
        expect(avstandTillHusM(ruta, plats.lat + 15 * ky, plats.lng)).toBeCloseTo(10, 1);
    });
    it('godtar det egna huset och sluter aldrig ringen två gånger', () => {
        const svar = lasHyrtHus({ farg: 'hav', hojd: 9.04, ring: [...ruta, ruta[0], ruta[1]] }, plats);
        expect(svar.ok && svar.hus.ring).toHaveLength(8);
        expect(svar.ok && svar.hus.hojd).toBe(9);
    });
    it('nekar någon annans hus, trasiga omriss och okända färger', () => {
        expect(lasHyrtHus({ farg: 'hav', hojd: 8, ring: ruta }, { lat: plats.lat + 60 * ky, lng: plats.lng })).toMatchObject({ ok: false });
        for (const fel of [
            null, {}, { farg: 'neon', hojd: 8, ring: ruta }, { farg: 'toString', hojd: 8, ring: ruta }, { farg: 'hav', hojd: NaN, ring: ruta },
            { farg: 'hav', hojd: 8, ring: ruta.slice(0, 4) }, { farg: 'hav', hojd: 8, ring: ruta.slice(0, 7) },
            { farg: 'hav', hojd: 8, ring: [...ruta.slice(0, 7), 'x'] }, { farg: 'hav', hojd: 8, ring: Array(1000).fill(14) },
        ]) expect(lasHyrtHus(fel, plats).ok).toBe(false);
    });
    it('växer utåt lika mycket på alla sidor, oavsett varv', () => {
        for (const r of [ruta, [...Array(4).keys()].reverse().flatMap(i => [ruta[i * 2], ruta[i * 2 + 1]])]) {
            expect(husYtaM2(vaxHusring(r, 1))).toBeCloseTo(22 * 12, 0);
        }
    });
    it('ett vasst hörn får ingen lång tagg', () => {
        const kil = [[0, 0], [40, 1], [0, 2]].flatMap(([x, y]) => [plats.lng + x * kx, plats.lat + y * ky]);
        const ut = vaxHusring(kil, 1);
        for (let i = 0; i < ut.length; i += 2) expect(avstandTillHusM(kil, ut[i + 1], ut[i])).toBeLessThan(2.1);
    });
    it('delarna står på varandra och täcker det beige huset', () => {
        for (const farg of HUS_FARG_NYCKLAR) for (const hojd of [3, 8, 60]) {
            const d = husDelar(farg, hojd);
            expect(d[0].bas).toBe(0);
            for (let i = 1; i < d.length; i++) expect(d[i].bas).toBeCloseTo(d[i - 1].topp);
            expect(d.every(x => x.topp > x.bas && x.ut > 0)).toBe(true);
            expect(d[d.length - 1].bas).toBeGreaterThan(hojd);
        }
        for (const f of Object.values(HUS_FARGER)) expect([f.vagg, f.tak, f.markis].every(h => /^#[0-9a-f]{6}$/.test(h))).toBe(true);
    });
});

describe('kartan', () => {
    it('ger slutna polygoner och ett lager som följer kartvalet', () => {
        const g = hyrdaHusGeoJson([PROVHUS, { ...PROVHUS, hyrtHus: undefined }]);
        expect(g.features).toHaveLength(4);
        for (const f of g.features) expect(f.geometry.coordinates[0][0]).toEqual(f.geometry.coordinates[0].at(-1));
        const l = hyrdaHusLager();
        expect(l.source).toBe(HYRDA_HUS_SOURCE_ID);
        expect(skyltFilterMedVal(l.filter, ['restaurang'])).not.toEqual(l.filter);
    });
    it('trycket träffar taket och väggen när kartan lutar, inte luften bredvid', () => {
        const botten: [number, number][] = [[0, 0], [100, 0], [100, 50], [0, 50]];
        const upp = husHojdPx(20, 57, 17, 50);
        expect(upp).toBeGreaterThan(20);
        expect(husTraff(botten, upp, { x: 50, y: -upp + 1 })).toBe(true);
        expect(husTraff(botten, upp, { x: 50, y: -upp - 5 })).toBe(false);
        expect(husTraff(botten, upp, { x: 110, y: 25 })).toBe(false);
        expect(husHojdPx(20, 57, 13, 50)).toBe(0);
        expect(husHojdPx(20, 57, 17, 0)).toBe(0);
    });
});

describe('varorna', () => {
    it('läser namn, pris och länk', () => {
        const svar = lasVaror([{ id: 'abcd', namn: '  Röd   mugg ', prisKr: 249, lank: 'butik.se/mugg' }, { id: 'abce', namn: 'Gratisprov', prisKr: 0 }]);
        expect(svar).toEqual({ ok: true, varor: [{ id: 'abcd', namn: 'Röd mugg', prisKr: 249, lank: 'https://butik.se/mugg' }, { id: 'abce', namn: 'Gratisprov', prisKr: 0 }] });
    });
    it('nekar farliga länkar, konstiga priser, dubbletter och för många', () => {
        const v = { id: 'abcd', namn: 'X' };
        for (const fel of [
            'x', [{ ...v, lank: 'javascript:alert(1)' }], [{ ...v, lank: 'https://a:b@c.se' }], [{ ...v, prisKr: 1.5 }], [{ ...v, prisKr: -1 }],
            [{ ...v, prisKr: NaN }], [v, v], [{ id: '__proto__', namn: 'X' }], [{ id: 'abcd', namn: '' }],
            Array.from({ length: 7 }, (_, i) => ({ id: `abc${i}`, namn: 'X' })),
        ]) expect(lasVaror(fel).ok).toBe(false);
    });
    it('en klient kan aldrig sätta bilden', () => {
        const svar = lasVaror([{ id: 'abcd', namn: 'X', bild: '/skyltloggor/1.png' }]);
        expect(svar.ok && svar.varor[0]).toEqual({ id: 'abcd', namn: 'X' });
    });
    it('visar priset på svenska', () => {
        expect(varuPris({ prisKr: 12500 })).toBe('12\u00a0500 kr');
        expect(varuPris({ prisKr: 0 })).toBe('Gratis');
        expect(varuPris({})).toBeNull();
    });
    it('nya nycklar är giltiga och bilden måste ligga under ägaren', () => {
        for (const s of [0, 0.5, 0.9999999999, 1]) expect(arVaruId(nyttVaruId(s))).toBe(true);
        const v = varuBildSokvag('u1', '17', 'abcd', 'png');
        expect(lasVaruBildSokvag('u1', '17', 'abcd', v)).toBe('png');
        expect(lasVaruBildSokvag('u2', '17', 'abcd', v)).toBeNull();
        expect(lasVaruBildSokvag('u1', '17', '../x', v)).toBeNull();
    });
});

describe('listan', () => {
    const post = {
        skyltId: egenSkyltId(5) as string, typ: 'verksamhet', namn: 'Butiken', ...plats, status: 'active', periodSlutMs: null,
        hyrtHus: hus, varor: [{ id: 'abcd', namn: 'Mugg', prisKr: 10, bild: '/skyltloggor/fusk.png' }],
        varuBilder: { abcd: '/skyltloggor/5-abcd.png?v=1', annan: 'https://ond.se/x.png' },
    };
    it('huset och varorna följer bara med när tillägget är på', () => {
        const av = loggskyltFranPost(post, 0)!;
        expect(av.hyrtHus).toBeUndefined();
        expect(av.varor).toBeUndefined();
        const på = loggskyltFranPost({ ...post, husTillagg: true }, 0)!;
        expect(på.hyrtHus?.farg).toBe('tegel');
        expect(på.varor).toEqual([{ id: 'abcd', namn: 'Mugg', prisKr: 10, bild: '/skyltloggor/5-abcd.png?v=1' }]);
        // Genom JSON och kartans läsning.
        expect(lasLoggskyltar(JSON.parse(JSON.stringify({ skyltar: [på] })), 0)).toEqual([på]);
    });
    it('en flyttad skylt tappar huset men står kvar', () => {
        const s = loggskyltFranPost({ ...post, husTillagg: true, lat: plats.lat + 0.01 }, 0)!;
        expect(s.namn).toBe('Butiken');
        expect(s.hyrtHus).toBeUndefined();
    });
    it('provhuset är ett giltigt hus och syns bara via länken', () => {
        expect(lasHyrtHus(hus, PROVHUS).ok).toBe(true);
        expect(lasVaror(PROVHUS.varor).ok).toBe(true);
        expect(villHaProvhus(provhusHref().slice(1))).toBe(true);
        expect(villHaProvhus('?plats=1,2')).toBe(false);
    });
});
