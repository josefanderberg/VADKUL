import { describe, expect, it } from 'vitest';
import {
    allaSkyltar, doldaSkyltKinds, KARTVAL_STANDARD, lasKartVal, sammaKartVal, skyltarSomSyns, skyltFilterMedVal,
    vaxlaSkylt,
} from './kartVal';
import { doljUnderLoggskyltar, loggskyltLayer } from './loggskyltar';
import { addPoiSignLayers, POI_SIGN_CLOSE_LAYER_ID, POI_SIGN_KEYS, POI_SIGN_LAYER_IDS, type PoiSignStyle } from './poiSigns';
import { poiSignUndantagUttryck } from './skyltUndantag';

// #459, Josef 16/12: "kan du göra så man har alternativ för vilka skyltar som
// man visar, och om man vill ha väder och moln. så man kan bestämma det själv
// i profilen."

describe('lasKartVal', () => {
    it('inget sparat, skräp eller trasig JSON = inget val', () => {
        expect(lasKartVal(undefined)).toBeNull();
        expect(lasKartVal(null)).toBeNull();
        expect(lasKartVal('inte json')).toBeNull();
        expect(lasKartVal([])).toBeNull();
        expect(lasKartVal(3)).toBeNull();
    });

    it('läser kontots objekt och enhetens JSON likadant', () => {
        const val = { doldaSkyltar: ['kafe', 'bad'], vader: false, moln: true };
        const väntat = { doldaSkyltar: ['bad', 'kafe'], vader: false, moln: true };
        expect(lasKartVal(val)).toEqual(väntat);
        expect(lasKartVal(JSON.stringify(val))).toEqual(väntat);
    });

    it('okända skylttyper faller bort, och ett fält som saknas är på', () => {
        expect(lasKartVal({ doldaSkyltar: ['bad', 'fontän', 7] })).toEqual({ doldaSkyltar: ['bad'], vader: true, moln: true });
        expect(lasKartVal({})).toEqual(KARTVAL_STANDARD);
        expect(lasKartVal({ vader: 'nej', moln: 0 })).toEqual(KARTVAL_STANDARD);
    });
});

describe('vaxlaSkylt och allaSkyltar', () => {
    it('slår av och på igen, i skyltarnas ordning', () => {
        const av = vaxlaSkylt(vaxlaSkylt({ ...KARTVAL_STANDARD, doldaSkyltar: [] }, 'kafe'), 'bad');
        expect(av.doldaSkyltar).toEqual(['bad', 'kafe']);
        expect(vaxlaSkylt(av, 'bad').doldaSkyltar).toEqual(['kafe']);
    });

    it('alla av, alla på', () => {
        expect(allaSkyltar(KARTVAL_STANDARD, false).doldaSkyltar).toEqual(POI_SIGN_KEYS);
        expect(allaSkyltar(allaSkyltar(KARTVAL_STANDARD, false), true).doldaSkyltar).toEqual([]);
    });

    it('rör inte standarden', () => {
        vaxlaSkylt(KARTVAL_STANDARD, 'bad');
        expect(KARTVAL_STANDARD.doldaSkyltar).toEqual([]);
    });

    it('mappens text: alla, inga eller hur många som syns', () => {
        expect(skyltarSomSyns(KARTVAL_STANDARD)).toBe('Alla');
        expect(skyltarSomSyns(allaSkyltar(KARTVAL_STANDARD, false))).toBe('Inga');
        expect(skyltarSomSyns(vaxlaSkylt(KARTVAL_STANDARD, 'kafe'))).toBe(`${POI_SIGN_KEYS.length - 1} av ${POI_SIGN_KEYS.length}`);
    });

    it('sammaKartVal jämför innehållet', () => {
        expect(sammaKartVal(KARTVAL_STANDARD, lasKartVal({})!)).toBe(true);
        expect(sammaKartVal(KARTVAL_STANDARD, { ...KARTVAL_STANDARD, moln: false })).toBe(false);
        expect(sammaKartVal(KARTVAL_STANDARD, vaxlaSkylt(KARTVAL_STANDARD, 'park'))).toBe(false);
    });
});

describe('skyltFilterMedVal', () => {
    // Liten stil med baskartans källa, som i poiSigns.test.
    const stil = (): PoiSignStyle => ({
        sources: { carto: { type: 'vector' } },
        layers: [
            { id: 'water', type: 'fill', source: 'carto', 'source-layer': 'water' },
            { id: 'place', type: 'symbol', source: 'carto', 'source-layer': 'places' },
        ],
    });
    const lagret = (s: PoiSignStyle, id: string) => s.layers!.find(l => l.id === id)!;
    // Utvärderar typurvalet för ett kind-värde, som MapLibre gör.
    const syns = (filter: unknown, kind: string, id = 1): boolean => {
        const ev = (x: unknown): unknown => {
            if (!Array.isArray(x)) return x;
            if (x[0] === 'all') return x.slice(1).every(ev);
            if (x[0] === 'match') {
                const input = x[1][0] === 'id' ? id : kind;
                for (let i = 2; i < x.length - 1; i += 2) if ((x[i] as unknown[]).includes(input)) return x[i + 1];
                return x[x.length - 1];
            }
            throw new Error(`okänt uttryck ${String(x[0])}`);
        };
        return ev(filter) === true;
    };

    it('slår av platstyperna, och samma funktion slår på dem igen', () => {
        const s = stil();
        addPoiSignLayers(s);
        const bas = lagret(s, POI_SIGN_CLOSE_LAYER_ID).filter;
        const av = skyltFilterMedVal(bas, ['restaurang']);
        expect(syns(av, 'restaurant')).toBe(false);
        expect(syns(av, 'fast_food')).toBe(false);
        expect(syns(av, 'cafe')).toBe(true);
        expect(syns(av, 'bar')).toBe(false);
        const pa = skyltFilterMedVal(av, []);
        expect(pa).toEqual(bas);
    });

    it('alla lagrets typer av = inget syns, men uttrycket är giltigt (en gren per utfall)', () => {
        const s = stil();
        addPoiSignLayers(s);
        const av = skyltFilterMedVal(lagret(s, POI_SIGN_CLOSE_LAYER_ID).filter, ['restaurang', 'kafe']);
        expect(av).toEqual(['match', ['get', 'kind'], ['restaurant', 'fast_food', 'cafe'], false, false]);
        expect(skyltFilterMedVal(av, ['kafe'])).toEqual(
            ['match', ['get', 'kind'], ['restaurant', 'fast_food'], true, ['cafe'], false, false]);
    });

    it('en typ i ett annat lager rör inte lagret', () => {
        const s = stil();
        addPoiSignLayers(s);
        const bas = lagret(s, POI_SIGN_CLOSE_LAYER_ID).filter;
        expect(skyltFilterMedVal(bas, ['bad', 'lekplats'])).toEqual(bas);
    });

    it('står kvar inne i undantagens och loggskyltarnas villkor, i vilken ordning de än läggs på', () => {
        const s = stil();
        addPoiSignLayers(s);
        const bas = lagret(s, POI_SIGN_CLOSE_LAYER_ID).filter;
        const DOLD = 17594472969803;
        const LOGGA = 17592526118008;
        const undantag = { [String(DOLD)]: { dold: true as const } };
        const loggskylt = [{ skyltId: String(LOGGA), typ: 'restaurang' as const, namn: 'X', lat: 0, lng: 0, till: null, niva: 'gatan' as const }];
        const förstUndantag = skyltFilterMedVal(
            doljUnderLoggskyltar(poiSignUndantagUttryck({ filter: bas }, undantag).filter, loggskylt), ['kafe']);
        const sistUndantag = doljUnderLoggskyltar(
            poiSignUndantagUttryck({ filter: skyltFilterMedVal(bas, ['kafe']) }, undantag).filter, loggskylt);
        expect(förstUndantag).toEqual(sistUndantag);
        expect(syns(förstUndantag, 'restaurant', 5)).toBe(true);
        expect(syns(förstUndantag, 'cafe', 5)).toBe(false);
        expect(syns(förstUndantag, 'restaurant', DOLD)).toBe(false);
        expect(syns(förstUndantag, 'restaurant', LOGGA)).toBe(false);
        // Och tillbaka: undantagen står kvar när kaféerna slås på igen.
        const pa = skyltFilterMedVal(förstUndantag, []);
        expect(syns(pa, 'cafe', 5)).toBe(true);
        expect(syns(pa, 'restaurant', DOLD)).toBe(false);
    });

    it('varje skyltlager går att slå av typ för typ', () => {
        const s = stil();
        addPoiSignLayers(s, { badData: 'https://vadkul.se/badplatser.json' });
        for (const id of POI_SIGN_LAYER_IDS) {
            const bas = lagret(s, id).filter;
            const av = skyltFilterMedVal(bas, POI_SIGN_KEYS);
            const kinds = doldaSkyltKinds(POI_SIGN_KEYS);
            expect(kinds.some(k => syns(bas, k))).toBe(true);
            expect(kinds.some(k => syns(av, k))).toBe(false);
        }
    });

    it('loggskyltarna följer restaurang- och kafévalet', () => {
        const filter = loggskyltLayer().filter;
        expect(syns(filter, 'restaurant')).toBe(true);
        expect(syns(filter, 'cafe')).toBe(true);
        const utanKafe = skyltFilterMedVal(filter, ['kafe']);
        expect(syns(utanKafe, 'restaurant')).toBe(true);
        expect(syns(utanKafe, 'cafe')).toBe(false);
        expect(syns(skyltFilterMedVal(filter, ['restaurang']), 'restaurant')).toBe(false);
    });

    it('ett filter utan typurval är oförändrat', () => {
        expect(skyltFilterMedVal(undefined, ['bad'])).toBeUndefined();
        const id = ['match', ['id'], [1, 2], false, true];
        expect(skyltFilterMedVal(id, ['bad'])).toEqual(id);
    });
});
