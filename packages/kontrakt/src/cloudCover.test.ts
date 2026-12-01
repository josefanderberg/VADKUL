import { describe, expect, it } from 'vitest';
import {
    blendCloudThickness, cloudCoverAt, cloudCoverTimeFor, cloudCoverWeight, cloudThicknessForCover,
    COVER_COLS, COVER_ROWS, COVER_THICK, COVER_THIN, coverGridPos, createCloudCoverLoader, parseCloudCover,
    smhiCloudCoverUrl,
} from './cloudCover';
import { CLOUD_FADE_ZOOM, CLOUD_FULL_ZOOM } from './eventClouds';
import { SMHI_RETRY_MS, SMHI_TTL_MS, type WeatherStep } from './smhiWeather';

// Molnigheten över Sverige ur SMHI:s rutnät (#314, 1/12).

// Punkter ur SMHI:s egen geometri (multipoint.json, downsample=20, hämtad 1/12
// 2026) som [kolumn, rad, lng, lat]. Projektionen ska träffa dem exakt.
const SMHI_NODES: [number, number, number, number][] = [
    [0, 0, 0.27828, 50.319616],
    [47, 0, 32.764936, 49.813919],
    [40, 20, 31.657488, 59.208786],
    [4, 27, -1.906285, 62.431372],
    [21, 12, 14.835107, 56.72574],
    [25, 18, 18.345278, 59.36843],
    [26, 37, 20.710442, 67.852123],
    [47, 53, 53.456029, 71.530814],
];

const N = COVER_COLS * COVER_ROWS;
const filled = (v: number) => Array.from({ length: N }, () => v);
const at = (grid: number[], col: number, row: number, v: number) => {
    grid[row * COVER_COLS + col] = v;
    return grid;
};

describe('coverGridPos', () => {
    it('träffar SMHI:s egna punkter', () => {
        for (const [col, row, lng, lat] of SMHI_NODES) {
            const p = coverGridPos(lat, lng);
            expect(p).not.toBeNull();
            expect(p!.col).toBeCloseTo(col, 3);
            expect(p!.row).toBeCloseTo(row, 3);
        }
    });

    it('lägger Växjö, Stockholm och Kiruna inne i rutnätet', () => {
        for (const [lat, lng] of [[56.879, 14.806], [59.33, 18.07], [67.85, 20.22]]) {
            expect(coverGridPos(lat, lng)).not.toBeNull();
        }
    });

    it('ger null utanför SMHI:s område och för trasiga värden', () => {
        expect(coverGridPos(40, 15)).toBeNull();
        expect(coverGridPos(60, -30)).toBeNull();
        expect(coverGridPos(NaN, 15)).toBeNull();
        expect(coverGridPos(90, 15)).toBeNull();
    });
});

describe('smhiCloudCoverUrl', () => {
    it('pekar på rutnätets molnighet för tiden, i UTC, utan koordinaterna', () => {
        expect(smhiCloudCoverUrl(Date.UTC(2026, 11, 2, 12))).toBe(
            'https://opendata-download-metfcst.smhi.se/api/category/snow1g/version/1/geotype/multipoint/time/20261202T120000Z/parameter/cloud_area_fraction/data.json?with-geo=false&downsample=20',
        );
    });

    it('ger null för en trasig tid', () => {
        expect(smhiCloudCoverUrl(NaN)).toBeNull();
    });
});

describe('parseCloudCover', () => {
    const svar = (values: unknown) => ({
        createdTime: '2026-12-01T00:01:44Z',
        timeSeries: [{ time: '2026-12-02T12:00:00Z', data: { cloud_area_fraction: values } }],
    });

    it('läser oktas och gör saknade värden till NaN', () => {
        const values: unknown[] = filled(8);
        values[0] = 0;
        values[1] = 9999;
        values[2] = null;
        const grid = parseCloudCover(svar(values));
        expect(grid).toHaveLength(N);
        expect(grid![0]).toBe(0);
        expect(grid![1]).toBeNaN();
        expect(grid![2]).toBeNaN();
        expect(grid![3]).toBe(8);
    });

    it('avvisar ett rutnät av fel storlek och skräp', () => {
        expect(parseCloudCover(svar([1, 2, 3]))).toBeNull();
        expect(parseCloudCover({ timeSeries: [] })).toBeNull();
        expect(parseCloudCover(null)).toBeNull();
        expect(parseCloudCover('<html>')).toBeNull();
    });
});

describe('cloudCoverAt', () => {
    const [, , vxjLng, vxjLat] = SMHI_NODES[4];

    it('ger punktens värde mitt på en punkt', () => {
        const grid = at(filled(8), 21, 12, 0);
        expect(cloudCoverAt(grid, vxjLat, vxjLng)).toBeCloseTo(0, 2);
    });

    it('blandar mjukt mellan punkterna', () => {
        const grid = filled(8);
        // Hela raden 12 klar, raden 13 mulen: halvvägs däremellan = halvmulet.
        for (let c = 0; c < COVER_COLS; c++) {
            at(grid, c, 12, 0);
            at(grid, c, 13, 8);
        }
        const [, , lng, lat] = SMHI_NODES[4];
        const near = cloudCoverAt(grid, lat, lng)!;
        const north = cloudCoverAt(grid, lat + 0.22, lng)!;
        expect(near).toBeLessThan(1);
        expect(north).toBeGreaterThan(near);
        expect(north).toBeLessThan(8);
    });

    it('räknar bara de punkter som har data', () => {
        const grid = at(at(filled(NaN), 21, 12, 2), 22, 12, 2);
        expect(cloudCoverAt(grid, vxjLat, vxjLng + 0.3)).toBeCloseTo(2);
        expect(cloudCoverAt(filled(NaN), vxjLat, vxjLng)).toBeNull();
    });

    it('ger null utanför området, utan rutnät eller med fel storlek', () => {
        expect(cloudCoverAt(filled(8), 40, 15)).toBeNull();
        expect(cloudCoverAt(null, vxjLat, vxjLng)).toBeNull();
        expect(cloudCoverAt([8, 8], vxjLat, vxjLng)).toBeNull();
    });

    it('klarar rutnätets kanter', () => {
        const [, , lng, lat] = SMHI_NODES[7];
        expect(cloudCoverAt(filled(5), lat, lng)).toBeCloseTo(5);
    });
});

describe('cloudThicknessForCover', () => {
    it('är tunnast vid klart och tätast vid mulet, och växer däremellan', () => {
        expect(cloudThicknessForCover(0)).toBe(COVER_THIN);
        expect(cloudThicknessForCover(8)).toBe(COVER_THICK);
        let prev = 0;
        for (let o = 0; o <= 8; o++) {
            const t = cloudThicknessForCover(o)!;
            expect(t).toBeGreaterThan(prev);
            prev = t;
        }
    });

    it('ger null utan data', () => {
        expect(cloudThicknessForCover(null)).toBeNull();
        expect(cloudThicknessForCover(NaN)).toBeNull();
    });
});

describe('cloudCoverWeight och blendCloudThickness', () => {
    it('trakten gäller utzoomat och ortens väder inzoomat', () => {
        expect(cloudCoverWeight(4)).toBe(1);
        expect(cloudCoverWeight(CLOUD_FULL_ZOOM)).toBe(1);
        expect(cloudCoverWeight((CLOUD_FULL_ZOOM + CLOUD_FADE_ZOOM) / 2)).toBeCloseTo(0.5);
        expect(cloudCoverWeight(CLOUD_FADE_ZOOM)).toBe(0);
        expect(cloudCoverWeight(13)).toBe(0);
        expect(cloudCoverWeight(NaN)).toBe(0);
    });

    it('blandar ortens tjocklek med traktens', () => {
        expect(blendCloudThickness(1, 0.5, 1)).toBe(0.5);
        expect(blendCloudThickness(1, 0.5, 0)).toBe(1);
        expect(blendCloudThickness(1, 0.5, 0.5)).toBe(0.75);
        expect(blendCloudThickness(1.1, null, 1)).toBe(1.1);
    });
});

describe('cloudCoverTimeFor', () => {
    const now = new Date(2026, 11, 1, 9, 20);
    const h = (d: number, hour: number) => new Date(2026, 11, d, hour).getTime();
    const steps: WeatherStep[] = [
        { time: h(1, 9), temp: 1, symbol: 6 },
        { time: h(1, 10), temp: 1, symbol: 6 },
        { time: h(2, 13), temp: 1, symbol: 2 },
        { time: h(5, 12), temp: 1, symbol: 2 },
    ];

    it('väljer samma timme som dagchipet', () => {
        expect(cloudCoverTimeFor(steps, 0, now)).toBe(h(1, 9));
        expect(cloudCoverTimeFor(steps, 1, now)).toBe(h(2, 13));
        expect(cloudCoverTimeFor(steps, 4, now)).toBe(h(5, 12));
    });

    it('ger null när prognosen saknar dagen', () => {
        expect(cloudCoverTimeFor(steps, 3, now)).toBeNull();
        expect(cloudCoverTimeFor([], 0, now)).toBeNull();
    });
});

describe('createCloudCoverLoader', () => {
    const svar = { timeSeries: [{ data: { cloud_area_fraction: filled(4) } }] };

    it('hämtar en gång per adress och minns svaret en halvtimme', async () => {
        let t = 0;
        let calls = 0;
        const load = createCloudCoverLoader(async () => { calls++; return svar; }, () => t);
        const [a, b] = await Promise.all([load('u'), load('u')]);
        expect(a).toHaveLength(N);
        expect(b).toBe(a);
        expect(calls).toBe(1);
        t = SMHI_TTL_MS - 1;
        await load('u');
        expect(calls).toBe(1);
        t = SMHI_TTL_MS + 1;
        await load('u');
        expect(calls).toBe(2);
    });

    it('ger null vid nätfel eller spärr och försöker igen om en minut', async () => {
        let t = 0;
        let fail = true;
        let calls = 0;
        const load = createCloudCoverLoader(async () => {
            calls++;
            if (fail) throw new Error('406');
            return svar;
        }, () => t);
        expect(await load('u')).toBeNull();
        fail = false;
        expect(await load('u')).toBeNull();
        expect(calls).toBe(1);
        t = SMHI_RETRY_MS + 1;
        expect(await load('u')).toHaveLength(N);
    });

    it('ett svar som inte är rutnätet försöker också igen snart', async () => {
        let t = 0;
        let calls = 0;
        const load = createCloudCoverLoader(async () => { calls++; return null; }, () => t);
        expect(await load('u')).toBeNull();
        t = SMHI_RETRY_MS + 1;
        await load('u');
        expect(calls).toBe(2);
    });
});
