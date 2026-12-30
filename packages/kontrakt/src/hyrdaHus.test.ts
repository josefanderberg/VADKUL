import { describe, expect, it } from 'vitest';
import {
    arVaruId, HUS_FARG_FORST, HUS_FARG_NYCKLAR, HUS_FARGER, lasHyrtHus, lasVaror, nyttVaruId, SPELHUS, spelhusSvg, spelhusYtor, varuKvar, varuPris,
} from './hyrdaHus';
import { lasLoggskyltar, lasLoggskyltBild, loggskyltBildHref, loggskyltFranPost, loggskyltGeoJson } from './loggskyltar';
import { PROVHUS, provhusHref, villHaProvhus } from './provhus';
import { lasVaruBildSokvag, varuBildSokvag } from './skyltHantering';
import { egenSkyltId } from './skyltPrenumeration';

describe('spelhuset', () => {
    it('läser färgen, även ur en post från första versionen, och nekar okända', () => {
        expect(lasHyrtHus({ farg: 'hav', hojd: 9, ring: [1, 2] })).toEqual({ ok: true, hus: { farg: 'hav' } });
        for (const fel of [null, undefined, {}, 'hav', { farg: 'neon' }, { farg: 'toString' }]) expect(lasHyrtHus(fel).ok).toBe(false);
    });
    it('börjar med den blå, som också står först bland färgerna', () => {
        expect(HUS_FARG_NYCKLAR[0]).toBe(HUS_FARG_FORST);
    });
    it('ryms i sin bild och står på nederkanten', () => {
        for (const farg of HUS_FARG_NYCKLAR) {
            const ytor = spelhusYtor(farg);
            for (const { punkter, farg: f } of ytor) {
                expect(f).toMatch(/^#[0-9a-f]{6}$/);
                for (const [x, y] of punkter) expect(x >= 0 && x <= SPELHUS.bredd && y >= 0 && y <= SPELHUS.hojd).toBe(true);
            }
            expect(ytor.some(y => y.farg === HUS_FARGER[farg].tak)).toBe(true);
            expect(spelhusSvg(farg, 3)).toContain(`width="${SPELHUS.bredd * 3}"`);
        }
    });
    it('en bild per färg, och adressen går att läsa tillbaka', () => {
        const href = loggskyltBildHref(PROVHUS);
        expect(href).toBe(loggskyltBildHref({ ...PROVHUS, namn: 'Annan', logga: '/skyltloggor/1.png' }));
        expect(lasLoggskyltBild(new URL(href, 'https://vadkul.se').searchParams)?.hyrtHus).toEqual(PROVHUS.hyrtHus);
        expect(lasLoggskyltBild(new URLSearchParams({ spelhus: 'neon' }))).toBeNull();
    });
    it('namnet står under huset, som har ingen platta', () => {
        expect(loggskyltGeoJson([PROVHUS]).features[0].properties.logga).toBe(true);
    });
});

describe('erbjudandena', () => {
    it('läser namn, rad, knapp, pris och länk', () => {
        const svar = lasVaror([
            { id: 'abcd', namn: '  Röd   mugg ', text: ' Bara  nu ', prisKr: 249, lank: 'butik.se/mugg' },
            { id: 'abce', namn: 'Klippning', knapp: 'boka', prisKr: 0 },
        ]);
        expect(svar).toEqual({ ok: true, varor: [
            { id: 'abcd', namn: 'Röd mugg', text: 'Bara nu', prisKr: 249, lank: 'https://butik.se/mugg' },
            { id: 'abce', namn: 'Klippning', knapp: 'boka', prisKr: 0 },
        ] });
    });
    it('nekar farliga länkar, konstiga priser, dubbletter, långa rader och för många', () => {
        const v = { id: 'abcd', namn: 'X' };
        for (const fel of [
            'x', [null], [{ ...v, lank: 'javascript:alert(1)' }], [{ ...v, lank: 'https://a:b@c.se' }], [{ ...v, prisKr: 1.5 }], [{ ...v, prisKr: -1 }],
            [{ ...v, prisKr: NaN }], [{ ...v, text: 'x'.repeat(61) }], [v, v], [{ id: '__proto__', namn: 'X' }], [{ id: 'abcd', namn: '' }],
            Array.from({ length: 7 }, (_, i) => ({ id: `abc${i}`, namn: 'X' })),
        ]) expect(lasVaror(fel).ok).toBe(false);
    });
    it('en klient kan aldrig sätta bilden, och en okänd knapp blir Köp', () => {
        const svar = lasVaror([{ id: 'abcd', namn: 'X', bild: '/skyltloggor/1.png', knapp: 'ladda ner' }]);
        expect(svar.ok && svar.varor[0]).toEqual({ id: 'abcd', namn: 'X' });
    });
    it('visar priset på svenska', () => {
        expect(varuPris({ prisKr: 12500 })).toBe('12\u00a0500 kr');
        expect(varuPris({ prisKr: 0 })).toBe('Gratis');
        expect(varuPris({})).toBeNull();
    });
    it('räknar antalet kvar, och noll är slut', () => {
        const läs = (kvar: unknown) => lasVaror([{ id: 'abcd', namn: 'Mugg', kvar }]);
        expect(läs(4)).toEqual({ ok: true, varor: [{ id: 'abcd', namn: 'Mugg', kvar: 4 }] });
        expect(läs(0)).toEqual({ ok: true, varor: [{ id: 'abcd', namn: 'Mugg', kvar: 0 }] });
        expect(läs(null)).toEqual({ ok: true, varor: [{ id: 'abcd', namn: 'Mugg' }] });
        for (const fel of [-1, 1.5, NaN, 10_000, '4']) expect(läs(fel).ok).toBe(false);
        expect([varuKvar({}), varuKvar({ kvar: 4 }), varuKvar({ kvar: 0 })]).toEqual([null, '4 kvar', 'Slut']);
        expect([0, 1, 3].map(kvar => varuKvar({ kvar, knapp: 'boka' }))).toEqual(['Fullbokat', '1 tid kvar', '3 tider kvar']);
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
        skyltId: egenSkyltId(5) as string, typ: 'verksamhet', namn: 'Butiken', lat: 56.88, lng: 14.8, status: 'active', periodSlutMs: null,
        hyrtHus: { farg: 'skog' }, varor: [{ id: 'abcd', namn: 'Mugg', prisKr: 10, bild: '/skyltloggor/fusk.png' }],
        varuBilder: { abcd: '/skyltloggor/5-abcd.png?v=1', annan: 'https://ond.se/x.png' },
    };
    it('bara en godkänd mp4 i vår mapp blir film, och den överlever listan (#501)', () => {
        const film = '/skyltloggor/5-abcd.mp4?v=1';
        const med = (varuFilmer: unknown) => loggskyltFranPost({ ...post, husTillagg: true, varor: [{ id: 'abcd', namn: 'Mugg', film: '/skyltloggor/fusk.mp4' }], varuFilmer }, 0)!;
        expect(med({ abcd: film }).varor).toEqual([{ id: 'abcd', namn: 'Mugg', bild: '/skyltloggor/5-abcd.png?v=1', film }]);
        expect(lasLoggskyltar({ skyltar: [med({ abcd: film })] }, 0)[0].varor?.[0].film).toBe(film);
        for (const fel of ['https://ond.se/x.mp4', '/skyltloggor/x.mov', '/skyltloggor/../x.mp4', '/annat/x.mp4']) {
            expect(med({ abcd: fel }).varor?.[0].film).toBeUndefined();
        }
    });
    it('huset och erbjudandena följer bara med när tillägget är på', () => {
        const av = loggskyltFranPost(post, 0)!;
        expect(av.hyrtHus).toBeUndefined();
        expect(av.varor).toBeUndefined();
        const på = loggskyltFranPost({ ...post, husTillagg: true }, 0)!;
        expect(på.hyrtHus).toEqual({ farg: 'skog' });
        expect(på.varor).toEqual([{ id: 'abcd', namn: 'Mugg', prisKr: 10, bild: '/skyltloggor/5-abcd.png?v=1' }]);
        expect(lasLoggskyltar(JSON.parse(JSON.stringify({ skyltar: [på] })), 0)).toEqual([på]);
    });
    it('provhuset klarar listans egna kontroller och syns bara via länken', () => {
        expect(lasLoggskyltar({ skyltar: [PROVHUS] }, 0)).toEqual([PROVHUS]);
        expect(villHaProvhus(provhusHref().slice(1))).toBe(true);
        expect(villHaProvhus('?plats=1,2')).toBe(false);
    });
});
