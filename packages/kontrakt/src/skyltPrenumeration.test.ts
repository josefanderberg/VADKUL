import { describe, expect, it } from 'vitest';
import {
    arEgenSkyltId, egenSkyltId, lasSkyltTeckning, nyEgenSkyltId, SKYLT_NAL_PARAM, skyltNalFlyttHref, skyltNalKopHref,
    SKYLT_ADRESS_MAX, SKYLT_FRIST_MS, SKYLT_KOP_SIDA, SKYLT_SAJT_MAX, skyltAktiv, skyltKopHref,
    skyltMetadata, skyltNyckel, skyltTeckningFranMetadata, type SkyltTeckning,
    lasSkyltNiva, lasSkyltKopNiva, SKYLT_KOP_NIVAER, SKYLT_NIVA_INFO, SKYLT_NIVAER, stadenHarPlats,
} from './skyltPrenumeration';
import { SKYLT_NAMN_MAX } from './skyltUndantag';

// Kaklens riktiga id:n (se skyltbilder.test.ts).
const NODE = 17592526118008; // node 340073592
const WAY = 35184654941646; // way 282852814

const GILTIG = { skyltId: String(NODE), typ: 'restaurang', namn: 'Pizza Lovers', lat: 56.8777, lng: 14.8091 };

function ok(raw: unknown): SkyltTeckning {
    const svar = lasSkyltTeckning(raw);
    if (!svar.ok) throw new Error(svar.fel);
    return svar.teckning;
}

describe('skyltNyckel', () => {
    it('ger kaklens feature-id som sträng, från tal eller sträng', () => {
        expect(skyltNyckel(NODE)).toBe(String(NODE));
        expect(skyltNyckel(String(WAY))).toBe(String(WAY));
    });

    it('nekar id:n som inte pekar ut ett OSM-objekt', () => {
        for (const v of [null, undefined, 0, -5, 1.5, 'abc', '12a', 42, String(2 ** 44), {}]) {
            expect(skyltNyckel(v)).toBeNull();
        }
    });
});

describe('lasSkyltTeckning', () => {
    it('läser en giltig teckning', () => {
        expect(ok(GILTIG)).toEqual({ ...GILTIG, typ: 'restaurang', niva: 'gatan' });
    });

    it('nivån följer med, och en okänd nivå är ett fel (#465)', () => {
        expect(ok({ ...GILTIG, niva: 'staden' }).niva).toBe('staden');
        expect(lasSkyltTeckning({ ...GILTIG, niva: 'galaxen' }).ok).toBe(false);
        const t = ok({ ...GILTIG, niva: 'stadsdelen' });
        expect(skyltTeckningFranMetadata(skyltMetadata(t, 'u1'))).toEqual({ ok: true, teckning: t });
    });

    it('tar kafé också, men inga andra platstyper', () => {
        expect(ok({ ...GILTIG, typ: 'kafe' }).typ).toBe('kafe');
        expect(lasSkyltTeckning({ ...GILTIG, typ: 'lekplats' }).ok).toBe(false);
        expect(lasSkyltTeckning({ ...GILTIG, typ: undefined }).ok).toBe(false);
    });

    it('nekar en skylt utan giltigt id', () => {
        const svar = lasSkyltTeckning({ ...GILTIG, skyltId: 'x' });
        expect(svar.ok).toBe(false);
        if (!svar.ok) expect(svar.fel).toMatch(/skylten/i);
    });

    it('rensar namnet: mellanslag och styrtecken', () => {
        expect(ok({ ...GILTIG, namn: '  Pizza \n\t Lovers  ' }).namn).toBe('Pizza Lovers');
        expect(ok({ ...GILTIG, namn: 'Café\u0000 Ett' }).namn).toBe('Café Ett');
    });

    it('kräver ett namn inom gränsen', () => {
        expect(lasSkyltTeckning({ ...GILTIG, namn: '   ' }).ok).toBe(false);
        expect(lasSkyltTeckning({ ...GILTIG, namn: 7 }).ok).toBe(false);
        expect(ok({ ...GILTIG, namn: 'a'.repeat(SKYLT_NAMN_MAX) }).namn).toHaveLength(SKYLT_NAMN_MAX);
        expect(lasSkyltTeckning({ ...GILTIG, namn: 'a'.repeat(SKYLT_NAMN_MAX + 1) }).ok).toBe(false);
    });

    it('kräver en plats i Sverige, och tar tal som strängar (metadatan)', () => {
        expect(ok({ ...GILTIG, lat: '57.7', lng: '11.97' })).toMatchObject({ lat: 57.7, lng: 11.97 });
        expect(lasSkyltTeckning({ ...GILTIG, lat: 48.85, lng: 2.35 }).ok).toBe(false); // Paris
        expect(lasSkyltTeckning({ ...GILTIG, lat: NaN }).ok).toBe(false);
        expect(lasSkyltTeckning({ ...GILTIG, lat: '' }).ok).toBe(false);
        expect(lasSkyltTeckning({ ...GILTIG, lng: undefined }).ok).toBe(false);
    });

    it('adressen är valfri men har en gräns', () => {
        expect(ok({ ...GILTIG, adress: '' }).adress).toBeUndefined();
        expect(ok({ ...GILTIG, adress: ' Storgatan  1 ' }).adress).toBe('Storgatan 1');
        expect(lasSkyltTeckning({ ...GILTIG, adress: 'a'.repeat(SKYLT_ADRESS_MAX + 1) }).ok).toBe(false);
    });

    it('hemsidan normaliseras till en webbadress', () => {
        expect(ok({ ...GILTIG, sajt: 'pizzalovers.se' }).sajt).toBe('https://pizzalovers.se/');
        expect(ok({ ...GILTIG, sajt: 'http://exempel.se/meny' }).sajt).toBe('http://exempel.se/meny');
        expect(ok({ ...GILTIG, sajt: 'HTTPS://Exempel.se' }).sajt).toBe('https://exempel.se/');
        expect(ok({ ...GILTIG, sajt: '' }).sajt).toBeUndefined();
    });

    it('nekar hemsidor som inte är webbadresser', () => {
        for (const sajt of ['javascript:alert(1)', 'ftp://exempel.se', 'inte en adress', 'localhost', 'https://' + 'a'.repeat(SKYLT_SAJT_MAX)]) {
            expect(lasSkyltTeckning({ ...GILTIG, sajt }).ok, sajt).toBe(false);
        }
    });

    it('tål skräp utan att kasta', () => {
        for (const raw of [null, undefined, 'x', 5, []]) {
            expect(lasSkyltTeckning(raw).ok).toBe(false);
        }
    });
});

describe('Stripe-metadatan', () => {
    it('går tur och retur', () => {
        const t = ok({ ...GILTIG, adress: 'Storgatan 1', sajt: 'pizzalovers.se' });
        const md = skyltMetadata(t, 'uid123');
        expect(md.firebaseUID).toBe('uid123');
        expect(Object.values(md).every(v => typeof v === 'string' && v.length <= 500)).toBe(true);
        const tillbaka = skyltTeckningFranMetadata(md);
        expect(tillbaka).toEqual({ ok: true, teckning: t });
    });

    it('utelämnar tomma valfria fält', () => {
        const md = skyltMetadata(ok(GILTIG), 'u');
        expect('skyltAdress' in md).toBe(false);
        expect('skyltSajt' in md).toBe(false);
    });

    it('nekar metadata som inte är en skylt (t.ex. en boost)', () => {
        expect(skyltTeckningFranMetadata({ eventId: 'abc', boostDays: '7' }).ok).toBe(false);
        expect(skyltTeckningFranMetadata(null).ok).toBe(false);
    });
});

describe('skyltAktiv', () => {
    const NU = Date.UTC(2026, 11, 9, 12);
    const DAG = 24 * 60 * 60 * 1000;

    it('aktiv inom perioden', () => {
        expect(skyltAktiv({ status: 'active', periodSlutMs: NU + 10 * DAG }, NU)).toBe(true);
        expect(skyltAktiv({ status: 'trialing', periodSlutMs: NU + DAG }, NU)).toBe(true);
    });

    it('fristen efter periodens slut täcker en förnyelse synken inte sett än', () => {
        expect(skyltAktiv({ status: 'active', periodSlutMs: NU - DAG }, NU)).toBe(true);
        expect(skyltAktiv({ status: 'active', periodSlutMs: NU - SKYLT_FRIST_MS }, NU)).toBe(false);
    });

    it('past_due står kvar under fristen', () => {
        expect(skyltAktiv({ status: 'past_due', periodSlutMs: NU - DAG }, NU)).toBe(true);
        expect(skyltAktiv({ status: 'past_due', periodSlutMs: NU - SKYLT_FRIST_MS - 1 }, NU)).toBe(false);
    });

    it('uppsagd: gäller perioden ut och slocknar sedan exakt', () => {
        expect(skyltAktiv({ status: 'active', periodSlutMs: NU + DAG, avslutasMs: NU + DAG }, NU)).toBe(true);
        expect(skyltAktiv({ status: 'active', periodSlutMs: NU, avslutasMs: NU }, NU)).toBe(false);
        expect(skyltAktiv({ status: 'active', periodSlutMs: NU - DAG, avslutasMs: NU - DAG }, NU)).toBe(false);
    });

    it('avslutade och ofullständiga syns aldrig', () => {
        for (const status of ['canceled', 'incomplete', 'incomplete_expired', 'unpaid', 'paused', 'okänd']) {
            expect(skyltAktiv({ status, periodSlutMs: NU + 10 * DAG }, NU), status).toBe(false);
        }
    });

    it('utan periodslut: aktiv bara när Stripe säger active eller trialing', () => {
        expect(skyltAktiv({ status: 'active', periodSlutMs: null }, NU)).toBe(true);
        expect(skyltAktiv({ status: 'past_due', periodSlutMs: null }, NU)).toBe(false);
    });
});

describe('skyltKopHref', () => {
    it('bygger köpsidans adress för en restaurangskylt', () => {
        const href = skyltKopHref({ featureId: NODE, typ: 'restaurang', namn: 'Pizza & Co', lat: 56.87771234, lng: 14.8091 });
        expect(href).not.toBeNull();
        const url = new URL(href!, 'https://vadkul.se');
        expect(url.pathname).toBe(SKYLT_KOP_SIDA);
        expect(Object.fromEntries(url.searchParams)).toEqual({
            id: String(NODE), typ: 'restaurang', lat: '56.877712', lng: '14.809100', namn: 'Pizza & Co',
        });
    });

    it('utan namn hoppas parametern över', () => {
        const href = skyltKopHref({ featureId: WAY, typ: 'kafe', namn: null, lat: 57.7, lng: 11.97 });
        expect(new URL(href!, 'https://vadkul.se').searchParams.has('namn')).toBe(false);
    });

    it('ingen länk för andra skyltar eller id:n som inte är OSM', () => {
        expect(skyltKopHref({ featureId: NODE, typ: 'lekplats', namn: 'x', lat: 57, lng: 12 })).toBeNull();
        expect(skyltKopHref({ featureId: 'x', typ: 'kafe', namn: 'x', lat: 57, lng: 12 })).toBeNull();
        expect(skyltKopHref({ featureId: NODE, typ: 'kafe', namn: 'x', lat: NaN, lng: 12 })).toBeNull();
    });

    it('köpsidans parametrar läses tillbaka av lasSkyltTeckning', () => {
        const href = skyltKopHref({ featureId: NODE, typ: 'kafe', namn: 'Kafé Ett', lat: 56.88, lng: 14.81 })!;
        const q = new URL(href, 'https://vadkul.se').searchParams;
        expect(lasSkyltTeckning({ skyltId: q.get('id'), typ: q.get('typ'), namn: q.get('namn'), lat: q.get('lat'), lng: q.get('lng') }).ok).toBe(true);
    });
});

describe('den egna nålen (#462)', () => {
    const EGEN = egenSkyltId(12345) as string;

    it('nyckeln krockar aldrig med ett OSM-märke och går fram och tillbaka', () => {
        expect(EGEN).toBe(String(4 * 2 ** 44 + 12345));
        expect(arEgenSkyltId(EGEN)).toBe(true);
        expect(arEgenSkyltId(Number(EGEN))).toBe(true);
        expect(skyltNyckel(EGEN)).toBe(EGEN);
        for (const osm of [NODE, WAY, String(NODE)]) expect(arEgenSkyltId(osm)).toBe(false);
        for (const fel of [0, -1, 2 ** 40 + 1, 1.5, NaN]) expect(egenSkyltId(fel)).toBeNull();
        expect(arEgenSkyltId(String(4 * 2 ** 44))).toBe(false);
    });

    it('slumpen ger alltid en giltig nyckel, även i kanterna', () => {
        for (const slump of [0, 0.5, 0.999999999, 1, -3, NaN]) {
            expect(arEgenSkyltId(nyEgenSkyltId(slump))).toBe(true);
        }
        expect(nyEgenSkyltId(0.1)).not.toBe(nyEgenSkyltId(0.2));
    });

    it('en egen nål tecknas som verksamhet, aldrig som matställe, och tvärtom', () => {
        const t = ok({ ...GILTIG, skyltId: EGEN, typ: 'verksamhet', namn: 'Eventbolaget' });
        expect(t).toMatchObject({ skyltId: EGEN, typ: 'verksamhet', namn: 'Eventbolaget' });
        expect(lasSkyltTeckning({ ...GILTIG, skyltId: EGEN }).ok).toBe(false);
        expect(lasSkyltTeckning({ ...GILTIG, typ: 'verksamhet' }).ok).toBe(false);
        // Metadatan i Stripe går fram och tillbaka.
        expect(skyltTeckningFranMetadata(skyltMetadata(t, 'u1'))).toEqual({ ok: true, teckning: t });
    });

    it('skyltkortets köpknapp gäller bara märken, inte egna nålar', () => {
        expect(skyltKopHref({ featureId: EGEN, typ: 'verksamhet', namn: 'X', lat: 56.9, lng: 14.8 })).toBeNull();
        expect(skyltKopHref({ featureId: NODE, typ: 'verksamhet', namn: 'X', lat: 56.9, lng: 14.8 })).toBeNull();
    });

    it('platsvalet leder till köpsidan med punkten, och nyckeln följer med när nålen flyttas', () => {
        const ny = skyltNalKopHref({ lat: 56.87771234, lng: 14.8, slump: 0.25 }) as string;
        const q = new URL(ny, 'https://vadkul.se').searchParams;
        expect(ny.startsWith(`${SKYLT_KOP_SIDA}?`)).toBe(true);
        expect(q.get('typ')).toBe('verksamhet');
        expect(q.get('lat')).toBe('56.877712');
        expect(arEgenSkyltId(q.get('id'))).toBe(true);
        const kvar = skyltNalKopHref({ lat: 57, lng: 15, slump: 0.9, skyltId: EGEN, namn: 'Eventbolaget' }) as string;
        const q2 = new URL(kvar, 'https://vadkul.se').searchParams;
        expect(q2.get('id')).toBe(EGEN);
        expect(q2.get('namn')).toBe('Eventbolaget');
        // Ett OSM-id kan inte smugglas in som egen nål.
        expect(new URL(skyltNalKopHref({ lat: 57, lng: 15, slump: 0.9, skyltId: String(NODE) }) as string, 'https://vadkul.se')
            .searchParams.get('id')).not.toBe(String(NODE));
        expect(skyltNalKopHref({ lat: NaN, lng: 15, slump: 0 })).toBeNull();
        const flytt = new URL(skyltNalFlyttHref({ lat: 57, lng: 15, skyltId: EGEN, namn: 'Eventbolaget' }), 'https://vadkul.se');
        expect(flytt.pathname).toBe('/');
        expect(flytt.searchParams.get(SKYLT_NAL_PARAM)).toBe(EGEN);
        expect(flytt.searchParams.get('plats')).toBe('57.000000,15.000000,17');
    });
});

describe('nivåerna (#465)', () => {
    it('billigast tänds sist, och gatan är den gamla skylten', () => {
        expect(SKYLT_KOP_NIVAER.map(n => SKYLT_NIVA_INFO[n].prisKr)).toEqual([99, 249, 499]);
        expect(SKYLT_NIVAER.map(n => SKYLT_NIVA_INFO[n].minZoom)).toEqual([14, 12, 10, 4]);
        expect(lasSkyltKopNiva('landet')).toBe('gatan');
        expect(lasSkyltNiva(undefined)).toBe('gatan');
    });

    it('högst tre stadsskyltar per stad', () => {
        const torg = { lat: 56.878, lng: 14.806 };
        const nära = [0, 1, 2].map(i => ({ lat: torg.lat + 0.01 * i, lng: torg.lng }));
        expect(stadenHarPlats(nära.slice(0, 2), torg)).toBe(true);
        expect(stadenHarPlats(nära, torg)).toBe(false);
        // Tre i Malmö tar inga platser i Växjö.
        expect(stadenHarPlats([{ lat: 55.6, lng: 13 }, { lat: 55.61, lng: 13 }, { lat: 55.62, lng: 13 }], torg)).toBe(true);
    });

    it('köplänken bär nivån, utom standardnivån', () => {
        expect(skyltNalKopHref({ lat: 56.9, lng: 14.8, niva: 'staden', slump: 0.5 })).toContain('niva=staden');
        expect(skyltNalKopHref({ lat: 56.9, lng: 14.8, niva: 'gatan', slump: 0.5 })).not.toContain('niva=');
    });
});
