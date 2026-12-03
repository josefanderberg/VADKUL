import { describe, expect, it } from 'vitest';
import * as kontrakt from '@vadkul/kontrakt';
import {
    anmalanRader, atgardText, medUndantag, ORSAKER, osmLank, osmObjekt, SKYLT_ANMALAN_COLLECTION, tolkaAtgarder,
} from './skyltUndantagFil';

const PIZZA_LOVERS = '17594472969803'; // node 2286925387
const BIBLIOTEKET = '35184654941646'; // way 282852814

describe('kopian håller sig lik kontraktet', () => {
    it('orsakerna och kollektionen', () => {
        expect(ORSAKER).toEqual(kontrakt.SKYLT_ANMALAN_ORSAKER);
        expect(SKYLT_ANMALAN_COLLECTION).toBe(kontrakt.SKYLT_ANMALAN_COLLECTION);
    });

    it('det skriptet skriver läser kontraktet likadant', () => {
        let fil = medUndantag({ om: 'text', undantag: {} }, PIZZA_LOVERS, tolkaAtgarder(['dold'])!);
        fil = medUndantag(fil, BIBLIOTEKET, tolkaAtgarder(['namn=Växjö stadsbibliotek', 'utan-bilder', 'utan-sajt'])!);
        expect(kontrakt.lasSkyltUndantag(JSON.parse(JSON.stringify(fil)))).toEqual({
            [PIZZA_LOVERS]: { dold: true },
            [BIBLIOTEKET]: { namn: 'Växjö stadsbibliotek', utanBilder: true, utanSajt: true },
        });
    });

    it('osmObjekt räknar som kontraktets osmFranSkyltId', () => {
        for (const id of [PIZZA_LOVERS, BIBLIOTEKET, String(3 * 2 ** 44 + 7), '12345', 'abc', String(2 ** 44)]) {
            expect(osmObjekt(id)).toEqual(kontrakt.osmFranSkyltId(id));
        }
    });
});

describe('tolkaAtgarder', () => {
    it('läser åtgärderna', () => {
        expect(tolkaAtgarder(['dold'])).toEqual([{ dold: true }]);
        expect(tolkaAtgarder(['namn=  Pizza   Lovers ', 'utan-bilder', 'utan-sajt']))
            .toEqual([{ namn: 'Pizza Lovers' }, { utanBilder: true }, { utanSajt: true }]);
        expect(tolkaAtgarder(['bort'])).toEqual(['bort']);
    });

    it('null för okänt, tomt namn, inget alls eller bort ihop med annat', () => {
        expect(tolkaAtgarder([])).toBeNull();
        expect(tolkaAtgarder(['göm'])).toBeNull();
        expect(tolkaAtgarder(['namn=  '])).toBeNull();
        expect(tolkaAtgarder(['bort', 'dold'])).toBeNull();
    });
});

describe('medUndantag', () => {
    it('lägger till på det som står, sorterar nycklarna och behåller om-texten', () => {
        const fil = { om: 'text', undantag: { [PIZZA_LOVERS]: { utanBilder: true } } };
        const ny = medUndantag(fil, BIBLIOTEKET, [{ dold: true }]);
        expect(Object.keys(ny.undantag)).toEqual([PIZZA_LOVERS, BIBLIOTEKET].sort());
        expect(ny.om).toBe('text');
        expect(medUndantag(ny, PIZZA_LOVERS, [{ namn: 'X' }]).undantag[PIZZA_LOVERS]).toEqual({ utanBilder: true, namn: 'X' });
        // Ändrar inte filen den fick.
        expect(fil.undantag[PIZZA_LOVERS]).toEqual({ utanBilder: true });
    });

    it('bort tar bort skylten ur listan', () => {
        const fil = { undantag: { [PIZZA_LOVERS]: { dold: true } } };
        expect(medUndantag(fil, PIZZA_LOVERS, ['bort'])).toEqual({ undantag: {} });
    });

    it('börjar en tom fil, kastar för ett id som inte är kaklens', () => {
        expect(medUndantag(null, PIZZA_LOVERS, [{ dold: true }])).toEqual({ undantag: { [PIZZA_LOVERS]: { dold: true } } });
        expect(() => medUndantag({}, '12345', [{ dold: true }])).toThrow(/skylt-id/);
    });
});

describe('utskriften', () => {
    it('åtgärden i klartext', () => {
        expect(atgardText([{ dold: true }, { namn: 'Pizza Lovers' }, { utanBilder: true }, { utanSajt: true }]))
            .toBe('dold, nytt namn: Pizza Lovers, utan bilder, utan länk');
        expect(atgardText(['bort'])).toBe('undantaget borttaget');
    });

    it('en anmälan med OSM-länk, text och id', () => {
        expect(osmLank(PIZZA_LOVERS)).toBe('https://www.openstreetmap.org/node/2286925387');
        expect(osmLank('abc')).toBeNull();
        const rader = anmalanRader({
            id: 'abc123', skyltId: PIZZA_LOVERS, orsak: 'plats', typ: 'Restaurang', namn: 'Pizza Lovers',
            text: 'Ligger på Infanterigatan 8', lat: 56.874429, lng: 14.787206, datum: '2026-12-03 09:00',
        });
        expect(rader).toEqual([
            '2026-12-03 09:00  Pizza Lovers (Restaurang): Står på fel plats',
            '  "Ligger på Infanterigatan 8"',
            `  skylt ${PIZZA_LOVERS}  https://www.openstreetmap.org/node/2286925387`,
            '  läge 56.87443,14.78721',
            '  anmälan abc123',
        ]);
    });

    it('en namnlös skylt utan text', () => {
        expect(anmalanRader({ id: 'x', skyltId: BIBLIOTEKET, orsak: 'finnsInte', typ: 'Lekplats', namn: null })[0])
            .toBe('(namnlös) (Lekplats): Finns inte längre');
    });
});
