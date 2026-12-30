import { lasSkyltKopNiva } from './skyltPrenumeration';
import { describe, expect, it } from 'vitest';
import {
    doljUnderLoggskyltar, lasLoggskyltar, LOGGSKYLT_HIT, LOGGSKYLT_LAYER_ID, LOGGSKYLT_MIN_ZOOM, LOGGSKYLT_SOURCE_ID,
    loggaSokvag, loggskyltBildId, loggskyltFranPost, loggskyltGeoJson, loggskyltIdFranBild, loggskyltLayer,
    loggskyltHojd, loggskyltSymbol, loggskyltSlut, LOGGSKYLT_VERKSAMHET_KIND, LOGGSKYLT_LAYER_IDS, loggskyltLayers, type Loggskylt,
    lasLoggskyltBild, LOGGSKYLT_BILD_PATH, LOGGSKYLT_BILD_VERSION, loggskyltBildHref, loggskyltLayerId as loggskyltLayerIdFor,
} from './loggskyltar';
import { FRI_BILD_LUFT, friBildRuta } from './loggskyltar';
import { SPELHUS } from './hyrdaHus';
import { HUSSKYLT_PLATSER, husskyltar, husskyltNamn, medHusskyltar } from './husskyltar';
import { skyltFilterMedVal } from './kartVal';
import { pickPoiSignHit, POI_SIGN_HIT } from './poiSigns';
import { arEgenSkyltId, egenSkyltId, SKYLT_FRIST_MS } from './skyltPrenumeration';

// Kaklens riktiga id:n (se skyltbilder.test.ts).
const NODE = 17592526118008; // node 340073592
const WAY = 35184654941646; // way 282852814

const NU = Date.UTC(2026, 11, 15, 12);
const DAG = 24 * 60 * 60 * 1000;

const POST = {
    skyltId: String(NODE),
    typ: 'restaurang',
    namn: 'Pizza Lovers',
    lat: 56.8777,
    lng: 14.8091,
    status: 'active',
    periodSlutMs: NU + 20 * DAG,
    avslutasMs: null,
};

describe('loggskyltSlut', () => {
    it('en uppsagd skylt slocknar när prenumerationen upphör', () => {
        expect(loggskyltSlut({ status: 'active', periodSlutMs: NU + DAG, avslutasMs: NU + 2 * DAG })).toBe(NU + 2 * DAG);
    });
    it('annars periodens slut plus fristen, eller tills vidare', () => {
        expect(loggskyltSlut({ status: 'active', periodSlutMs: NU + DAG })).toBe(NU + DAG + SKYLT_FRIST_MS);
        expect(loggskyltSlut({ status: 'active', periodSlutMs: null })).toBeNull();
    });
});

describe('loggskyltFranPost (servern som bygger listan)', () => {
    it('en aktiv post blir en skylt med sin egen position, sitt namn och när den slocknar', () => {
        expect(loggskyltFranPost(POST, NU)).toEqual({
            skyltId: String(NODE), typ: 'restaurang', namn: 'Pizza Lovers', lat: 56.8777, lng: 14.8091,
            till: NU + 20 * DAG + SKYLT_FRIST_MS, niva: 'gatan',
        });
        expect(loggskyltFranPost({ ...POST, niva: 'staden' }, NU)?.niva).toBe('staden');
        expect(loggskyltFranPost({ ...POST, niva: 'okänd' }, NU)?.niva).toBe('gatan');
    });

    it('en post som inte är aktiv syns inte', () => {
        expect(loggskyltFranPost({ ...POST, status: 'canceled' }, NU)).toBeNull();
        expect(loggskyltFranPost({ ...POST, status: 'saknas' }, NU)).toBeNull();
        expect(loggskyltFranPost({ ...POST, avslutasMs: NU - 1 }, NU)).toBeNull();
        expect(loggskyltFranPost({ ...POST, periodSlutMs: NU - SKYLT_FRIST_MS - 1 }, NU)).toBeNull();
    });

    it('tar med adress, hemsida och en godkänd logga', () => {
        const s = loggskyltFranPost({
            ...POST, adress: ' Storgatan  1 ', sajt: 'https://pizzalovers.se', logga: `/skyltloggor/${NODE}.png?v=2`, loggaLjus: true,
        }, NU);
        expect(s).toMatchObject({ adress: 'Storgatan 1', sajt: 'https://pizzalovers.se/', logga: `/skyltloggor/${NODE}.png?v=2`, loggaLjus: true });
    });

    it('en logga som inte är vår egen fil ritas inte, och då gäller inte ljus heller', () => {
        for (const logga of ['https://annan.se/logga.png', '/skyltloggor/../hemligt.png', '/skyltloggor/x.svg', '/annat/x.png', 42]) {
            const s = loggskyltFranPost({ ...POST, logga, loggaLjus: true }, NU);
            expect(s?.logga).toBeUndefined();
            expect(s?.loggaLjus).toBeUndefined();
        }
    });

    it('en trasig post faller bort i stället för att fälla listan', () => {
        expect(loggskyltFranPost({ ...POST, skyltId: '42' }, NU)).toBeNull();
        expect(loggskyltFranPost({ ...POST, typ: 'bar' }, NU)).toBeNull();
        expect(loggskyltFranPost({ ...POST, namn: '  ' }, NU)).toBeNull();
        expect(loggskyltFranPost({ ...POST, lat: '56.8' }, NU)).toBeNull();
    });
});

describe('loggaSokvag', () => {
    it('godtar våra egna bildfiler med versionsparameter', () => {
        expect(loggaSokvag(`/skyltloggor/${NODE}.png`)).toBe(`/skyltloggor/${NODE}.png`);
        expect(loggaSokvag(`/skyltloggor/${WAY}.webp?v=1734000000`)).toBe(`/skyltloggor/${WAY}.webp?v=1734000000`);
        expect(loggaSokvag('/skyltloggor/pizza-lovers.jpeg')).toBe('/skyltloggor/pizza-lovers.jpeg');
    });
    it('nekar allt annat', () => {
        for (const v of [null, '', '/skyltloggor/', '/skyltloggor/x.gif', '/skyltloggor/a/b.png', '/skyltloggor/.png',
            '//evil.se/skyltloggor/x.png', '/skyltloggor/x.png?v=1&y=2', '/skyltloggor/x..png']) {
            expect(loggaSokvag(v)).toBeNull();
        }
    });
});

describe('lasLoggskyltar (kartan läser listan)', () => {
    const rad = (över: Partial<Record<string, unknown>> = {}) => ({
        skyltId: String(NODE), typ: 'restaurang', namn: 'Pizza Lovers', lat: 56.8777, lng: 14.8091, till: NU + DAG, ...över,
    });

    it('läser giltiga rader', () => {
        const ut = lasLoggskyltar({ skyltar: [rad(), rad({ skyltId: String(WAY), typ: 'kafe', namn: 'Café Ett', till: null })] }, NU);
        expect(ut.map(s => s.skyltId)).toEqual([String(NODE), String(WAY)]);
        expect(ut[1].till).toBeNull();
    });

    it('en skylt som slocknat sedan listan cachades ritas inte', () => {
        expect(lasLoggskyltar({ skyltar: [rad({ till: NU })] }, NU)).toEqual([]);
        expect(lasLoggskyltar({ skyltar: [rad({ till: NU + 1 })] }, NU)).toHaveLength(1);
    });

    it('samma skylt bara en gång, trasiga rader och fel form faller bort', () => {
        expect(lasLoggskyltar({ skyltar: [rad(), rad({ namn: 'Dubblett' }), null, 'x', rad({ lat: 200 })] }, NU)
            .map(s => s.namn)).toEqual(['Pizza Lovers']);
        for (const fel of [null, undefined, {}, { skyltar: 'x' }, []]) expect(lasLoggskyltar(fel, NU)).toEqual([]);
    });
});

describe('loggskylten i kartan', () => {
    const skyltar: Loggskylt[] = [
        { skyltId: String(NODE), typ: 'restaurang', namn: 'Pizza Lovers', lat: 56.8777, lng: 14.8091, till: null, niva: 'gatan', logga: '/skyltloggor/a.png' },
        { skyltId: String(WAY), typ: 'kafe', namn: 'Café Ett', lat: 56.88, lng: 14.81, till: null, niva: 'stadsdelen' },
    ];

    it('bild-id:t går fram och tillbaka och krockar inte med de vanliga skyltarnas', () => {
        expect(loggskyltIdFranBild(loggskyltBildId(String(NODE)))).toBe(String(NODE));
        expect(loggskyltIdFranBild('vadkul-skylt-restaurang')).toBeNull();
        expect(loggskyltIdFranBild('vadkul-loggskylt-abc')).toBeNull();
    });

    it('GeoJSON:en bär kaklens id, kaklens kind och om loggan finns', () => {
        const g = loggskyltGeoJson(skyltar);
        expect(g.features.map(f => f.id)).toEqual([NODE, WAY]);
        expect(g.features[0].geometry.coordinates).toEqual([14.8091, 56.8777]);
        expect(g.features[0].properties).toEqual({ kind: 'restaurant', name: 'Pizza Lovers', bild: loggskyltBildId(String(NODE)), logga: true, niva: 'gatan', hus: false });
        expect(g.features[1].properties).toMatchObject({ kind: 'cafe', logga: false });
    });

    it('lagret tänds från zoom 14 på webben och kan tändas tidigare i appen', () => {
        const l = loggskyltLayer();
        expect(l).toMatchObject({ id: LOGGSKYLT_LAYER_ID, source: LOGGSKYLT_SOURCE_ID, minzoom: LOGGSKYLT_MIN_ZOOM });
        expect(LOGGSKYLT_MIN_ZOOM).toBe(14);
        expect(loggskyltLayer({ minZoom: 13 }).minzoom).toBe(13);
    });

    it('titlarna går före även loggskylten, och dess namn står aldrig utan skylten (#420)', () => {
        const layout = loggskyltLayer().layout!;
        expect(layout['icon-allow-overlap']).toBe(true);
        expect(layout['icon-ignore-placement']).toBe(true);
        expect(layout['text-allow-overlap']).toBeUndefined();
        expect(layout['icon-optional']).toBe(false);
        expect(layout['text-optional']).toBe(true);
    });

    it('den vanliga skylten på samma ställe döljs, andra skyltar står kvar', () => {
        const filter = ['match', ['get', 'kind'], ['restaurant'], true, false];
        expect(doljUnderLoggskyltar(filter, skyltar)).toEqual(['all', filter, ['match', ['id'], [NODE, WAY], false, true]]);
        expect(doljUnderLoggskyltar(filter, [])).toBe(filter);
    });

    it('trycket når loggskyltens matsymbol högst upp, som en vanlig skylt inte gör', () => {
        const fot = { x: 100, y: 200 };
        const överst = { x: 100, y: 200 - 62 };
        expect(pickPoiSignHit([fot], överst)).toBeNull();
        expect(pickPoiSignHit([fot], överst, LOGGSKYLT_HIT)).toBe(0);
        expect(LOGGSKYLT_HIT.halfWidth).toBeGreaterThan(POI_SIGN_HIT.halfWidth);
    });
});

describe('egna nålar på kartan (#462)', () => {
    const EGEN = egenSkyltId(777) as string;
    const EGEN_POST = { ...POST, skyltId: EGEN, typ: 'verksamhet', namn: 'Eventbolaget' };

    it('en egen nål blir en loggskylt, men bara som verksamhet', () => {
        expect(loggskyltFranPost(EGEN_POST, NU)).toMatchObject({ skyltId: EGEN, typ: 'verksamhet', namn: 'Eventbolaget' });
        expect(loggskyltFranPost({ ...EGEN_POST, typ: 'restaurang' }, NU)).toBeNull();
        expect(loggskyltFranPost({ ...POST, typ: 'verksamhet' }, NU)).toBeNull();
    });

    it('ägaren säger vad den är: symbolen följer med till listan och bilden (#508)', () => {
        const s = loggskyltFranPost({ ...EGEN_POST, symbol: 'kafe' }, NU) as Loggskylt;
        expect(loggskyltSymbol(s)).toBe('kafe');
        // Typen och trycket är oförändrade: kartvalets kaféer slår aldrig av en egen nål.
        expect(loggskyltGeoJson([s]).features[0].properties.kind).toBe(LOGGSKYLT_VERKSAMHET_KIND);
        const las = (x: Loggskylt) => lasLoggskyltBild(new URL(loggskyltBildHref(x), 'https://vadkul.se').searchParams);
        expect(las(s)).toMatchObject({ typ: 'verksamhet', symbol: 'kafe' });
        const hus: Loggskylt = { ...s, hyrtHus: { farg: 'hav' } };
        expect(las(hus)).toMatchObject({ hyrtHus: { farg: 'hav' }, symbol: 'kafe' });
        expect(loggskyltHojd(hus)).toBeGreaterThan(loggskyltHojd({ ...hus, symbol: undefined }));
        // En fri bild är själv symbolen.
        const fri: Loggskylt = { ...s, logga: '/skyltloggor/x.png', loggaFri: true };
        expect(loggskyltSymbol(fri)).toBeNull();
        expect(loggskyltBildHref(fri)).not.toContain('symbol=');
        expect(loggskyltFranPost({ ...EGEN_POST, symbol: 'bar' }, NU)).not.toHaveProperty('symbol');
        expect(loggskyltFranPost({ ...POST, symbol: 'kafe' }, NU)).not.toHaveProperty('symbol');
    });

    it('ingen symbol över tavlan, och kartvalet slår aldrig av den', () => {
        expect(loggskyltSymbol({ typ: 'verksamhet' })).toBeNull();
        expect(loggskyltSymbol({ typ: 'restaurang' })).toBe('restaurang');
        const s = loggskyltFranPost(EGEN_POST, NU) as Loggskylt;
        const f = loggskyltGeoJson([s]).features[0];
        expect(f.id).toBe(Number(EGEN));
        expect(f.properties.kind).toBe(LOGGSKYLT_VERKSAMHET_KIND);
        const filter = skyltFilterMedVal(loggskyltLayer().filter, ['restaurang', 'kafe']) as unknown[];
        const syns = filter.findIndex(x => Array.isArray(x) && x.includes(LOGGSKYLT_VERKSAMHET_KIND));
        expect(syns).toBeGreaterThan(0);
        expect(filter[syns + 1]).toBe(true);
    });
});

describe('nivåerna på kartan (#465)', () => {
    it('ett lager per nivå, dyrast överst, och gatan behåller det gamla id:t', () => {
        const lager = loggskyltLayers();
        expect(lager.map(l => l.id)).toEqual([...LOGGSKYLT_LAYER_IDS]);
        // Husskyltarna först (underst), sedan de tecknade; gatan behåller id:t.
        expect(lager[3].id).toBe(LOGGSKYLT_LAYER_ID);
        expect(lager.map(l => l.minzoom)).toEqual([14, 12, 10, 14, 12, 10, 4]);
    });

    it('appen flyttar alla nivåer lika mycket', () => {
        expect(loggskyltLayers({ minZoom: 13 }).map(l => l.minzoom)).toEqual([13, 11, 9, 13, 11, 9, 3]);
    });

    it('lagret tar bara sin nivå, och en skylt utan nivå är en gatuskylt', () => {
        const l = loggskyltLayer({ niva: 'stadsdelen' });
        expect(l.filter).toEqual(['all', expect.anything(), ['==', ['coalesce', ['get', 'niva'], 'gatan'], 'stadsdelen']]);
    });

    it('kartvalet hittar typurvalet även inne i nivåfiltret', () => {
        const l = loggskyltLayer({ niva: 'staden' });
        expect(JSON.stringify(skyltFilterMedVal(l.filter, ['restaurang']))).not.toBe(JSON.stringify(l.filter));
    });
});

describe('husskyltarna (#465)', () => {
    it('tre per stad, en på varje nivå, med fasta och unika nycklar', () => {
        const hus = husskyltar();
        expect(new Set(hus.map(h => h.skyltId)).size).toBe(hus.length);
        expect(hus.every(h => h.hus && h.namn === husskyltNamn(lasSkyltKopNiva(h.niva)) && arEgenSkyltId(h.skyltId))).toBe(true);
        const städer = new Map<string, string[]>();
        for (const p of HUSSKYLT_PLATSER) städer.set(p.stad, [...(städer.get(p.stad) ?? []), p.niva]);
        for (const nivaer of städer.values()) expect(nivaer.sort()).toEqual(['gatan', 'staden', 'stadsdelen']);
    });

    it('läggs till i listan och går igenom kartans läsning', () => {
        const lista = medHusskyltar([]);
        expect(lasLoggskyltar({ skyltar: lista }, NU)).toHaveLength(HUSSKYLT_PLATSER.length);
        expect(lasLoggskyltar({ skyltar: lista }, NU).every(s => s.hus)).toBe(true);
    });

    it('viker för en tecknad skylt på samma nivå nära, men inte på en annan nivå', () => {
        const växjö = HUSSKYLT_PLATSER.find(p => p.stad === 'Växjö' && p.niva === 'gatan')!;
        const tecknad: Loggskylt = { skyltId: '70513788696391', typ: 'verksamhet', namn: 'X', lat: växjö.lat + 0.001, lng: växjö.lng, till: null, niva: 'gatan' };
        const med = medHusskyltar([tecknad]);
        expect(med.some(s => s.hus && s.lat === växjö.lat && s.lng === växjö.lng)).toBe(false);
        expect(med.filter(s => s.hus)).toHaveLength(HUSSKYLT_PLATSER.length - 1);
        expect(medHusskyltar([{ ...tecknad, niva: 'stadsdelen' }]).filter(s => s.hus)).toHaveLength(HUSSKYLT_PLATSER.length);
    });

    it('stadsskylten viker när staden har sina tre', () => {
        const torg = HUSSKYLT_PLATSER.find(p => p.stad === 'Malmö' && p.niva === 'staden')!;
        const tre: Loggskylt[] = [1, 2, 3].map(i => ({
            skyltId: String(4 * 2 ** 44 + 5000 + i), typ: 'verksamhet', namn: `S${i}`, lat: torg.lat + 0.02 * i, lng: torg.lng, till: null, niva: 'staden',
        }));
        const med = medHusskyltar(tre);
        expect(med.some(s => s.hus && s.lat === torg.lat && s.lng === torg.lng)).toBe(false);
        expect(medHusskyltar(tre.slice(0, 2)).some(s => s.hus && s.lat === torg.lat)).toBe(true);
    });

    it('en husskylt i en tecknad lista räknas inte som tecknad', () => {
        expect(medHusskyltar(medHusskyltar([])).filter(s => s.hus)).toHaveLength(HUSSKYLT_PLATSER.length);
    });

});

describe('skylten som färdig bild (appen, #333)', () => {
    it('adressen bär det som ritas och läses tillbaka', () => {
        const s = { typ: 'restaurang' as const, namn: 'Krogen & Co', logga: '/skyltloggor/123.png?v=abc', loggaLjus: true as const, loggaFyll: true as const };
        const href = loggskyltBildHref(s);
        expect(href.startsWith(`${LOGGSKYLT_BILD_PATH}?`)).toBe(true);
        expect(href).toContain(`v=${LOGGSKYLT_BILD_VERSION}`);
        expect(lasLoggskyltBild(new URL(href, 'https://vadkul.se').searchParams)).toEqual(s);
    });

    it('ljus och fyll följer bara med en logga', () => {
        const href = loggskyltBildHref({ typ: 'kafe', namn: 'Kaféet', loggaLjus: true, loggaFyll: true });
        expect(href).not.toContain('ljus');
        expect(href).not.toContain('fyll');
    });

    it('husskylten', () => {
        const href = loggskyltBildHref({ typ: 'verksamhet', namn: 'Vill du synas här?', hus: true });
        expect(lasLoggskyltBild(new URL(href, 'https://vadkul.se').searchParams)).toEqual({ typ: 'verksamhet', namn: 'Vill du synas här?', hus: true });
    });

    it('avvisar en främmande logga, okänd typ, tomt namn och en husskylt med logga', () => {
        const q = (o: Record<string, string>) => new URLSearchParams(o);
        expect(lasLoggskyltBild(q({ typ: 'kafe', namn: 'X', logga: 'https://annan.se/a.png' }))).toBeNull();
        expect(lasLoggskyltBild(q({ typ: 'kafe', namn: 'X', logga: '/skyltloggor/../hemlig.png' }))).toBeNull();
        expect(lasLoggskyltBild(q({ typ: 'bar', namn: 'X' }))).toBeNull();
        expect(lasLoggskyltBild(q({ typ: 'kafe', namn: '  ' }))).toBeNull();
        expect(lasLoggskyltBild(q({ typ: 'kafe', namn: 'X', hus: '1' }))).toBeNull();
        expect(lasLoggskyltBild(q({ typ: 'verksamhet', namn: 'X', hus: '1', logga: '/skyltloggor/1.png' }))).toBeNull();
    });
});

describe('husskyltarna som serie, en åt gången (Josef 21/12)', () => {
    it('olika text per nivå, och priset bara på Gatan', () => {
        expect(husskyltNamn('staden')).toBe('Vill du synas på kartan?');
        expect(husskyltNamn('stadsdelen')).toBe('Eller kanske här?');
        expect(husskyltNamn('gatan')).toBe('Din skylt här 100 kr/mån');
        expect(husskyltNamn('gatan', false)).not.toMatch(/kr/);
        expect(new Set(husskyltar().map(h => h.namn)).size).toBe(3);
    });

    it('varje husskylt syns bara tills nästa nivå tänds; de tecknade står kvar', () => {
        const lager = loggskyltLayers();
        const id = (niva: 'gatan' | 'stadsdelen' | 'staden', hus: boolean) => lager.find(l => l.id === loggskyltLayerIdFor(niva, hus))!;
        expect([id('staden', true).minzoom, id('staden', true).maxzoom]).toEqual([10, 12]);
        expect([id('stadsdelen', true).minzoom, id('stadsdelen', true).maxzoom]).toEqual([12, 14]);
        expect(id('gatan', true).maxzoom).toBeUndefined();
        expect(id('staden', false).maxzoom).toBeUndefined();
        const app = loggskyltLayers({ minZoom: 13 });
        expect(app.find(l => l.id === loggskyltLayerIdFor('staden', true))!.maxzoom).toBe(11);
    });

    it('husMinZoom flyttar bara husskyltarna, inte de tecknade', () => {
        const app = loggskyltLayers({ minZoom: 13, husMinZoom: 14 });
        expect(app.map(l => l.minzoom)).toEqual([14, 12, 10, 13, 11, 9, 3]);
        expect(app.map(l => l.maxzoom)).toEqual([undefined, 14, 12, undefined, undefined, undefined, undefined]);
    });

    it('husskyltarnas lager ligger underst och filtrerar på hus', () => {
        const lager = loggskyltLayers();
        expect(lager.map(l => l.id)).toEqual([...LOGGSKYLT_LAYER_IDS]);
        expect(lager.slice(0, 3).every(l => l.id.endsWith('-hus'))).toBe(true);
        const geo = loggskyltGeoJson(husskyltar());
        const tecknad = loggskyltGeoJson([{ skyltId: '17592186044539', typ: 'restaurang', namn: 'K', lat: 56.9, lng: 14.8, till: null, niva: 'gatan' }]);
        expect(geo.features.every(f => f.properties.hus)).toBe(true);
        expect(tecknad.features[0].properties.hus).toBe(false);
    });
});

describe('en egen bild i sin egen form (#504)', () => {
    it('följer med från posten till kartan och bildadressen, men bara med en godkänd logga', () => {
        const logga = `/skyltloggor/${NODE}.png?v=2`;
        expect(loggskyltFranPost({ ...POST, logga, loggaFri: true }, NU)).toMatchObject({ logga, loggaFri: true });
        expect(loggskyltFranPost({ ...POST, loggaFri: true }, NU)?.loggaFri).toBeUndefined();
        const s = { typ: 'kafe' as const, namn: 'Kaféet', logga, loggaFri: true as const };
        expect(lasLoggskyltBild(new URL(loggskyltBildHref(s), 'https://vadkul.se').searchParams)).toEqual(s);
    });
    it('ryms i husets ruta med sina proportioner och står på platsen', () => {
        for (const [b, h] of [[400, 100], [100, 400], [512, 512]]) {
            const r = friBildRuta(b, h)!;
            expect(r.bredd / r.hojd).toBeCloseTo(b / h);
            expect(r.x).toBeGreaterThanOrEqual(FRI_BILD_LUFT - 1e-9);
            expect(r.y).toBeGreaterThanOrEqual(FRI_BILD_LUFT - 1e-9);
            expect(r.y + r.hojd).toBeCloseTo(SPELHUS.hojd - FRI_BILD_LUFT);
        }
        expect(friBildRuta(0, 10)).toBeNull();
    });
});
