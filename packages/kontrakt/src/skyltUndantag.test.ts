import { describe, expect, it } from 'vitest';
import {
    lasSkyltUndantag, poiSignUndantagUttryck, SKYLT_ANMALAN_ORSAKER, SKYLT_ANMALAN_TEXT_MAX,
    skyltAnmalanDoc, skyltPostMedUndantag, skyltUndantagFor,
} from './skyltUndantag';

// Kaklens riktiga id:n (se skyltbilder.test.ts).
const LEKPLATS = 17592526118008; // node 340073592
const BIBLIOTEKET = 35184654941646; // way 282852814
const PIZZA = 17594472969803; // node 2286925387, Pizza Lovers i Växjö (står på gamla adressen)

describe('lasSkyltUndantag', () => {
    it('läser dold, namn, utanBilder och utanSajt per skylt', () => {
        const lista = lasSkyltUndantag({
            om: 'text',
            undantag: {
                [LEKPLATS]: { dold: true, anledning: 'finns inte' },
                [BIBLIOTEKET]: { namn: '  Växjö \n stadsbibliotek ' },
                [PIZZA]: { utanBilder: true, utanSajt: true },
            },
        });
        expect(lista).toEqual({
            [LEKPLATS]: { dold: true },
            [BIBLIOTEKET]: { namn: 'Växjö stadsbibliotek' },
            [PIZZA]: { utanBilder: true, utanSajt: true },
        });
    });

    it('släpper trasiga rader tyst: fel nyckel, fel typ, tomt namn, inget kvar', () => {
        expect(lasSkyltUndantag({
            undantag: {
                abc: { dold: true },
                12345: { dold: true }, // typkod 0, inte kaklens
                [LEKPLATS]: { dold: 'ja', namn: '   ' },
                [BIBLIOTEKET]: 'dold',
            },
        })).toEqual({});
        expect(lasSkyltUndantag(null)).toEqual({});
        expect(lasSkyltUndantag({ undantag: [] })).toEqual({});
        expect(lasSkyltUndantag('trasig')).toEqual({});
    });

    it('kortar långa namn', () => {
        const lista = lasSkyltUndantag({ undantag: { [LEKPLATS]: { namn: 'x'.repeat(200) } } });
        expect(lista[LEKPLATS].namn).toHaveLength(80);
    });
});

describe('skyltUndantagFor', () => {
    const lista = lasSkyltUndantag({ undantag: { [LEKPLATS]: { dold: true } } });

    it('slår upp på kaklens tal-id och på strängen', () => {
        expect(skyltUndantagFor(lista, LEKPLATS)).toEqual({ dold: true });
        expect(skyltUndantagFor(lista, String(LEKPLATS))).toEqual({ dold: true });
    });

    it('null utan lista, för okänt id och för id som inte är kaklens', () => {
        expect(skyltUndantagFor(lista, BIBLIOTEKET)).toBeNull();
        expect(skyltUndantagFor(null, LEKPLATS)).toBeNull();
        expect(skyltUndantagFor(lista, undefined)).toBeNull();
        expect(skyltUndantagFor(lista, 'abc')).toBeNull();
    });
});

describe('skyltPostMedUndantag', () => {
    const post = { bilder: [{ url: 'https://a.se/l.png', typ: 'logga' as const }], sajt: 'https://a.se/' };

    it('tar bort bilderna eller länken', () => {
        expect(skyltPostMedUndantag(post, { utanBilder: true })).toEqual({ bilder: [], sajt: 'https://a.se/' });
        expect(skyltPostMedUndantag(post, { utanSajt: true })).toEqual({ bilder: post.bilder });
    });

    it('null när inget blir kvar, oförändrad utan undantag', () => {
        expect(skyltPostMedUndantag(post, { utanBilder: true, utanSajt: true })).toBeNull();
        expect(skyltPostMedUndantag(post, null)).toBe(post);
        expect(skyltPostMedUndantag(post, { namn: 'X' })).toEqual(post);
        expect(skyltPostMedUndantag(null, { utanBilder: true })).toBeNull();
    });
});

describe('poiSignUndantagUttryck', () => {
    const FILTER = ['match', ['get', 'kind'], ['park'], true, false];
    const LABEL = ['coalesce', ['get', 'name'], 'Park'];
    const FAR = ['step', ['zoom'], '', 14.5, LABEL];

    it('döljer id:n i filtret och byter namn inne i texten, zoomsteget kvar överst', () => {
        const lista = lasSkyltUndantag({ undantag: { [LEKPLATS]: { dold: true }, [BIBLIOTEKET]: { namn: 'Nytt namn' } } });
        const ut = poiSignUndantagUttryck({ filter: FILTER, textField: FAR }, lista);
        expect(ut.filter).toEqual(['all', FILTER, ['match', ['id'], [LEKPLATS], false, true]]);
        const nytt = ['get', ['to-string', ['id']], ['literal', { [BIBLIOTEKET]: 'Nytt namn' }]];
        expect(ut.textField).toEqual(['step', ['zoom'], '', 14.5, ['coalesce', nytt, ['get', 'name'], 'Park']]);
    });

    it('ett namn utanför en coalesce får en egen', () => {
        const lista = lasSkyltUndantag({ undantag: { [BIBLIOTEKET]: { namn: 'N' } } });
        const nytt = ['get', ['to-string', ['id']], ['literal', { [BIBLIOTEKET]: 'N' }]];
        expect(poiSignUndantagUttryck({ textField: ['get', 'name'] }, lista).textField).toEqual(['coalesce', nytt, ['get', 'name']]);
    });

    it('en dold skylt med namn döljs bara, namnet behövs inte', () => {
        const lista = lasSkyltUndantag({ undantag: { [LEKPLATS]: { dold: true, namn: 'X' } } });
        expect(poiSignUndantagUttryck({ filter: FILTER, textField: LABEL }, lista).textField).toBe(LABEL);
    });

    it('tom lista eller bara bildundantag rör inte uttrycken', () => {
        expect(poiSignUndantagUttryck({ filter: FILTER, textField: FAR }, {})).toEqual({ filter: FILTER, textField: FAR });
        const bara = lasSkyltUndantag({ undantag: { [PIZZA]: { utanBilder: true } } });
        expect(poiSignUndantagUttryck({ filter: FILTER, textField: FAR }, bara)).toEqual({ filter: FILTER, textField: FAR });
    });

    it('ett lager utan filter eller text får inget påhittat', () => {
        const lista = lasSkyltUndantag({ undantag: { [LEKPLATS]: { dold: true }, [BIBLIOTEKET]: { namn: 'N' } } });
        expect(poiSignUndantagUttryck({}, lista)).toEqual({ filter: undefined, textField: undefined });
    });
});

describe('skyltAnmalanDoc', () => {
    const bas = { featureId: PIZZA, orsak: 'plats', typ: 'Restaurang', namn: 'Pizza Lovers', lat: 56.874429, lng: 14.787206 };

    it('bygger dokumentet med status ny och utan tom text', () => {
        expect(skyltAnmalanDoc(bas)).toEqual({
            skyltId: String(PIZZA), orsak: 'plats', typ: 'Restaurang', namn: 'Pizza Lovers',
            lat: 56.874429, lng: 14.787206, status: 'ny',
        });
        expect(skyltAnmalanDoc({ ...bas, text: '  ' })).not.toHaveProperty('text');
    });

    it('tar med anmälarens rad, kortad, och namnlösa skyltar', () => {
        const d = skyltAnmalanDoc({ ...bas, featureId: String(PIZZA), namn: null, text: 'Ligger på Infanterigatan 8 ' + 'x'.repeat(400) });
        expect(d?.namn).toBeNull();
        expect(d?.skyltId).toBe(String(PIZZA));
        expect(d?.text).toHaveLength(SKYLT_ANMALAN_TEXT_MAX);
        expect(d?.text?.startsWith('Ligger på Infanterigatan 8')).toBe(true);
    });

    it('alla orsaker som knapparna visar går igenom', () => {
        for (const orsak of Object.keys(SKYLT_ANMALAN_ORSAKER)) {
            expect(skyltAnmalanDoc({ ...bas, orsak })?.orsak).toBe(orsak);
        }
    });

    it('null för okänd orsak, fel id, saknad typ eller trasigt läge', () => {
        expect(skyltAnmalanDoc({ ...bas, orsak: 'spam' })).toBeNull();
        expect(skyltAnmalanDoc({ ...bas, orsak: 'toString' })).toBeNull();
        expect(skyltAnmalanDoc({ ...bas, featureId: 12345 })).toBeNull();
        expect(skyltAnmalanDoc({ ...bas, featureId: undefined })).toBeNull();
        expect(skyltAnmalanDoc({ ...bas, typ: ' ' })).toBeNull();
        expect(skyltAnmalanDoc({ ...bas, lat: NaN })).toBeNull();
        expect(skyltAnmalanDoc({ ...bas, lng: 200 })).toBeNull();
        expect(skyltAnmalanDoc({ ...bas, lat: '56.8' })).toBeNull();
    });
});
