import { describe, expect, it } from 'vitest';
import {
    CLOUD_FADE_ZOOM,
    CLOUD_FULL_ZOOM,
    CLOUD_GONE_ZOOM,
    CLOUD_MAX_LEVEL,
    CLOUD_MAX_OPACITY,
    CLOUD_MIN_LEVEL,
    CLOUD_PRESENCE,
    CLOUD_TAIL_OPACITY,
    CLOUD_REVEAL_MAX,
    CLOUD_REVEAL_RADIUS_PX,
    PUSH_MARGIN_PX,
    buildClouds,
    cloudClearAt,
    CLOUD_CLEAR_AT,
    CLOUD_CLEAR_LEVEL,
    CLOUD_LATE_FROM_LEVEL,
    cloudLevelFor,
    cloudLevelStartZoom,
    cloudOpacityForZoom,
    cloudScaleFor,
    cloudApproachFor,
    glideStep,
    GLIDE_MAX_SPEED,
    pickCloudRevealKeys,
    pushOffset,
    pushRearmed,
    PUSH_REARM_PX,
    cloudShadow,
    cloudViewOf,
    CLOUD_SHADOW_OPACITY,
    CLOUD_SHADOW_SHARE,
    type CloudRevealPoint,
    type CloudView,
} from './eventClouds';

const STOCKHOLM = { lat: 59.3293, lng: 18.0686 };
const GOTEBORG = { lat: 57.7089, lng: 11.9746 };

describe('cloudOpacityForZoom', () => {
    it('står fullt framme i Sverige-vyn', () => {
        expect(cloudOpacityForZoom(4)).toBeCloseTo(CLOUD_MAX_OPACITY);
        expect(cloudOpacityForZoom(CLOUD_FULL_ZOOM)).toBeCloseTo(CLOUD_MAX_OPACITY);
    });

    it('syns svagt vid stadslandningen och är helt borta längre in', () => {
        expect(cloudOpacityForZoom(10.5)).toBeGreaterThan(0);
        expect(cloudOpacityForZoom(10.5)).toBeLessThan(CLOUD_MAX_OPACITY);
        expect(cloudOpacityForZoom(CLOUD_GONE_ZOOM)).toBe(0);
        expect(cloudOpacityForZoom(15)).toBe(0);
    });

    it('tunnas ut på vägen in, utan att någonsin bli tätare', () => {
        let prev = cloudOpacityForZoom(CLOUD_FULL_ZOOM);
        for (let z = CLOUD_FULL_ZOOM + 0.25; z <= CLOUD_GONE_ZOOM; z += 0.25) {
            const o = cloudOpacityForZoom(z);
            expect(o).toBeLessThanOrEqual(prev);
            prev = o;
        }
        expect(cloudOpacityForZoom(CLOUD_GONE_ZOOM - 0.25)).toBeLessThan(cloudOpacityForZoom(CLOUD_FADE_ZOOM));
    });

    it('utzoomat exakt som huvudkurvan - resten syns bara långt inzoomat', () => {
        // "jag menar bara att de ska synas lite mer när vi är inzoomade mycket. inte mer annars"
        const main = (z: number) => {
            const t = Math.min(1, Math.max(0, (CLOUD_FADE_ZOOM - z) / (CLOUD_FADE_ZOOM - CLOUD_FULL_ZOOM)));
            return CLOUD_MAX_OPACITY * t * t * (3 - 2 * t);
        };
        for (const z of [5, 7, CLOUD_FULL_ZOOM, 8.5, 9]) expect(cloudOpacityForZoom(z)).toBeCloseTo(main(z));
        expect(cloudOpacityForZoom(11)).toBeGreaterThan(0);
        expect(cloudOpacityForZoom(11)).toBeLessThanOrEqual(CLOUD_TAIL_OPACITY);
        expect(CLOUD_TAIL_OPACITY).toBeLessThan(CLOUD_MAX_OPACITY / 2);
    });

    it('tål skräpvärden', () => {
        expect(cloudOpacityForZoom(NaN)).toBe(0);
    });
});

describe('cloudLevelFor', () => {
    it('avrundar zoomen och håller sig inom gränserna', () => {
        expect(cloudLevelFor(5.2)).toBe(5);
        expect(cloudLevelFor(5.6)).toBe(6);
        expect(cloudLevelFor(2)).toBe(CLOUD_MIN_LEVEL);
        expect(cloudLevelFor(16)).toBe(CLOUD_MAX_LEVEL);
    });

    it('fladdrar inte mellan två nivåer vid halvsteget', () => {
        expect(cloudLevelFor(5.55, 5)).toBe(5);
        expect(cloudLevelFor(5.45, 6)).toBe(6);
        expect(cloudLevelFor(5.7, 5)).toBe(6);
        expect(cloudLevelFor(7.4, 5)).toBe(7);
    });

    // Josef 13/11: "de molnen som syns i det andra ifrån de mest inzoomade
    // steget, de ska vxla över till 3 utzoomnings läget tidigare."
    it('nivå 8 räcker ett helt zoomsteg längre in, nivå 9 och 10 kommer senare', () => {
        expect(CLOUD_LATE_FROM_LEVEL).toBe(9);
        expect(cloudLevelFor(8.4)).toBe(8);
        expect(cloudLevelFor(9)).toBe(8);
        expect(cloudLevelFor(9.45)).toBe(8);
        expect(cloudLevelFor(9.5)).toBe(9);
        expect(cloudLevelFor(10.4)).toBe(9);
        expect(cloudLevelFor(10.5)).toBe(10);
        // Utzoomat som förut: nivån börjar ett halvt steg före sin egen zoom.
        for (const l of [5, 6, 7, 8]) expect(cloudLevelStartZoom(l)).toBe(l - 0.5);
    });

    it('zoomar man ut inifrån byter molnen till nivå 8 redan vid 9,5 (minus hysteresen)', () => {
        expect(cloudLevelFor(9.45, 9)).toBe(9);
        expect(cloudLevelFor(9.3, 9)).toBe(8);
        expect(cloudLevelFor(9.6, 8)).toBe(8);
        expect(cloudLevelFor(9.7, 8)).toBe(9);
    });

    it('nivå 9 syns bara där huvudkurvan nästan tonat ut', () => {
        expect(cloudOpacityForZoom(cloudLevelStartZoom(9))).toBeLessThanOrEqual(CLOUD_TAIL_OPACITY);
    });

    it('varje zoom hamnar på exakt en nivå, i ordning', () => {
        let prev = CLOUD_MIN_LEVEL;
        for (let z = 2; z <= 14; z += 0.05) {
            const l = cloudLevelFor(z);
            expect(l).toBeGreaterThanOrEqual(prev);
            expect(l - prev).toBeLessThanOrEqual(1);
            prev = l;
        }
        expect(prev).toBe(CLOUD_MAX_LEVEL);
    });
});

describe('cloudScaleFor', () => {
    it('är 1 på molnets egen nivå och dubblas per zoomsteg', () => {
        expect(cloudScaleFor(6, 6)).toBe(1);
        expect(cloudScaleFor(7, 6)).toBe(2);
        expect(cloudScaleFor(5.5, 6)).toBeCloseTo(Math.SQRT1_2);
    });
});

// #219, Josef 13/11: "när man zoomar in så ska de bli större ... så ser det ut
// som man verkligen kommer närmare kartan".
describe('cloudApproachFor', () => {
    it('är 1 på molnets egen nivå', () => {
        expect(cloudApproachFor(6, 6)).toBe(1);
    });

    it('molnen växer fortare än kartan inåt och krymper fortare utåt', () => {
        expect(cloudApproachFor(6.5, 6)).toBeGreaterThan(1);
        expect(cloudApproachFor(5.5, 6)).toBeLessThan(1);
        // Jämnt hela vägen - inget hopp medan man zoomar inom nivån.
        let prev = 0;
        for (let z = 5; z <= 7.5; z += 0.1) {
            const v = cloudApproachFor(z, 6);
            expect(v).toBeGreaterThanOrEqual(prev);
            prev = v;
        }
    });

    it('håller sig inom rimliga gränser långt från nivån', () => {
        expect(cloudApproachFor(12, 6)).toBeLessThanOrEqual(1.6);
        expect(cloudApproachFor(0, 6)).toBeGreaterThanOrEqual(0.75);
    });
});

describe('buildClouds', () => {
    // Södra Sverige med omnejd: Göteborg i väst, Stockholm i öst, hav runt om.
    const SODRA: CloudView = { west: 10, south: 55, east: 20, north: 61 };
    /** Är punkten inom `km` från platsen? (grovt, räcker för testerna) */
    const near = (c: { lat: number; lng: number }, p: { lat: number; lng: number }, km: number) =>
        Math.hypot((c.lat - p.lat) * 111, (c.lng - p.lng) * 111 * Math.cos((p.lat * Math.PI) / 180)) < km;
    const city = (p: { lat: number; lng: number }, n: number) =>
        Array.from({ length: n }, (_, i) => ({ lat: p.lat + ((i % 10) - 5) * 0.01, lng: p.lng + (Math.floor(i / 10) - 5) * 0.02 }));

    it('lägger moln över glesa trakter och klart väder där eventen finns', () => {
        const clouds = buildClouds([...city(STOCKHOLM, 200), ...city(GOTEBORG, 120)], 7, SODRA);
        expect(clouds.length).toBeGreaterThan(20);
        // Inget moln mitt över städerna.
        expect(clouds.filter(c => near(c, STOCKHOLM, 20))).toEqual([]);
        expect(clouds.filter(c => near(c, GOTEBORG, 20))).toEqual([]);
    });

    it('utan event alls blir det trasiga moln, inte ett täcke', () => {
        const view: CloudView = { west: 14, south: 57, east: 18, north: 59 };
        const clouds = buildClouds([], 7, view);
        const cellsPerWorld = (512 * 2 ** 7) / 88;
        const merc = (lat: number) => {
            const s2 = Math.sin((lat * Math.PI) / 180);
            return 0.5 - Math.log((1 + s2) / (1 - s2)) / (4 * Math.PI);
        };
        const cols = Math.floor(((view.east + 180) / 360) * cellsPerWorld) - Math.floor(((view.west + 180) / 360) * cellsPerWorld) + 1;
        const rows = Math.floor(merc(view.south) * cellsPerWorld) - Math.floor(merc(view.north) * cellsPerWorld) + 1;
        const share = clouds.length / (cols * rows);
        expect(share).toBeGreaterThan(CLOUD_PRESENCE - 0.2);
        expect(share).toBeLessThan(CLOUD_PRESENCE + 0.2);
    });

    it('glest ger tunnare moln än tomt, och kanten av en stad är klarare än ödemarken', () => {
        const tomt = buildClouds([], 7, SODRA);
        const glest = buildClouds([{ lat: 57.3, lng: 15.2 }], 7, SODRA);
        const avg = (cs: { alpha: number }[]) => cs.reduce((a, c) => a + c.alpha, 0) / Math.max(1, cs.length);
        const runt = (cs: ReturnType<typeof buildClouds>) => cs.filter(c => near(c, { lat: 57.3, lng: 15.2 }, 60));
        expect(runt(glest).length).toBeLessThanOrEqual(runt(tomt).length);
        if (runt(glest).length > 0) expect(avg(runt(glest))).toBeLessThan(avg(runt(tomt)));
    });

    it('utzoomat får glesbygd med några event moln, men storstaden är klar', () => {
        const norrland: { lat: number; lng: number }[] = [];
        for (let la = 62; la <= 64; la += 0.8) for (let lo = 14; lo <= 18; lo += 1.2) {
            for (let i = 0; i < 4; i++) norrland.push({ lat: la + i * 0.01, lng: lo });
        }
        const view: CloudView = { west: 12, south: 58, east: 20, north: 65 };
        const clouds = buildClouds([...city(STOCKHOLM, 400), ...norrland], 5, view);
        // Moln även i rutor som HAR event - inte bara i de tomma emellan.
        expect(clouds.filter(c => c.lat > 61.5 && c.count > 0).length).toBeGreaterThan(0);
        expect(clouds.filter(c => near(c, STOCKHOLM, 40))).toEqual([]);
    });

    it('inzoomat lite tjockare moln än utzoomat', () => {
        const view: CloudView = { west: 15, south: 57, east: 16, north: 58 };
        const avg = (cs: { alpha: number }[]) => cs.reduce((a, c) => a + c.alpha, 0) / cs.length;
        expect(avg(buildClouds([], 9, view))).toBeGreaterThan(avg(buildClouds([], 6, view)));
    });

    it('fyller bara vyn', () => {
        const clouds = buildClouds([], 7, { west: 15, south: 57, east: 16, north: 58 });
        expect(clouds.length).toBeGreaterThan(0);
        for (const c of clouds) {
            expect(c.lng).toBeGreaterThan(14.6);
            expect(c.lng).toBeLessThan(16.4);
            expect(c.lat).toBeGreaterThan(56.7);
            expect(c.lat).toBeLessThan(58.3);
        }
    });

    it('hoppar över oplacerade och ogiltiga punkter', () => {
        const skrap = [{ lat: 0, lng: 0 }, { lat: NaN, lng: 18 }, { lat: 59, lng: Infinity }];
        expect(buildClouds(skrap, 7, SODRA)).toEqual(buildClouds([], 7, SODRA));
    });

    it('ger samma moln samma nyckel och form, och event långt bort rör dem inte', () => {
        const a = buildClouds([], 7, SODRA);
        const b = buildClouds(city(GOTEBORG, 50), 7, SODRA);
        const fjärran = a.filter(c => near(c, { lat: 60.3, lng: 19.5 }, 80));
        expect(fjärran.length).toBeGreaterThan(0);
        for (const c of fjärran) expect(b.find(x => x.id === c.id)).toEqual(c);
        for (const c of a) {
            expect(c.seed).toBeGreaterThanOrEqual(0);
            expect(c.seed).toBeLessThan(1);
            expect(c.alpha).toBeLessThanOrEqual(1);
            expect(c.extra).toBeGreaterThanOrEqual(0);
            expect(c.extra).toBeLessThanOrEqual(2);
        }
    });

    it('tätast sist = överst i ritordningen', () => {
        const clouds = buildClouds([], 7, SODRA);
        for (let i = 1; i < clouds.length; i++) expect(clouds[i].alpha).toBeGreaterThanOrEqual(clouds[i - 1].alpha);
    });

    it('bygger inget för en ofantlig vy eller skräpvy', () => {
        expect(buildClouds([], 10, { west: -180, south: -80, east: 180, north: 80 })).toEqual([]);
        expect(buildClouds([], 7, { west: NaN, south: 55, east: 20, north: 61 })).toEqual([]);
    });
});

describe('pushOffset', () => {
    it('rör inte moln utanför räckvidden', () => {
        expect(pushOffset(500, 0, 0, 0, 40)).toEqual({ x: 0, y: 0, fade: 0 });
        expect(pushOffset(40 + PUSH_MARGIN_PX, 0, 0, 0, 40)).toEqual({ x: 0, y: 0, fade: 0 });
    });

    it('knuffar rakt bort från pekaren', () => {
        const right = pushOffset(60, 0, 0, 0, 40);
        expect(right.x).toBeGreaterThan(0);
        expect(right.y).toBeCloseTo(0);
        const up = pushOffset(0, -60, 0, 0, 40);
        expect(up.y).toBeLessThan(0);
        expect(up.x).toBeCloseTo(0);
    });

    it('knuffar mer och tunnar ut mer ju närmare pekaren står', () => {
        const near = pushOffset(20, 0, 0, 0, 40);
        const far = pushOffset(120, 0, 0, 0, 40);
        expect(near.x).toBeGreaterThan(far.x);
        expect(near.fade).toBeGreaterThan(far.fade);
        expect(near.fade).toBeLessThan(1);
    });

    it('väljer en riktning när pekaren står mitt på molnet', () => {
        const hit = pushOffset(10, 10, 10, 10, 40);
        expect(hit.y).toBeLessThan(0);
        expect(Number.isFinite(hit.x)).toBe(true);
    });
});

/** En punkt `px` skärmpixlar öster om `from` vid zoomen `zoom`. */
function eastOf(from: { lat: number; lng: number }, px: number, zoom: number) {
    return { lat: from.lat, lng: from.lng + (px / (512 * Math.pow(2, zoom))) * 360 };
}

describe('pickCloudRevealKeys', () => {
    const zoom = 5;
    const pt = (key: string, px: number, pop = false): CloudRevealPoint => ({ key, pop, ...eastOf(STOCKHOLM, px, zoom) });

    it('tänder bara det som ligger i hålet', () => {
        const points = [pt('nära', 20), pt('kanten', CLOUD_REVEAL_RADIUS_PX - 2), pt('utanför', CLOUD_REVEAL_RADIUS_PX + 5)];
        expect(pickCloudRevealKeys(points, STOCKHOLM, zoom, CLOUD_REVEAL_RADIUS_PX, CLOUD_REVEAL_MAX))
            .toEqual(['nära', 'kanten']);
    });

    it('ett hål i havet tänder ingenting, inte ens de närmaste långt bort', () => {
        const havet = eastOf(STOCKHOLM, 600, zoom);
        const points = [pt('a', 0), pt('b', 30), { key: 'gbg', pop: true, ...GOTEBORG }];
        expect(pickCloudRevealKeys(points, havet, zoom, CLOUD_REVEAL_RADIUS_PX, CLOUD_REVEAL_MAX)).toEqual([]);
    });

    it('tar de närmaste pekaren, inte de populäraste i hålet', () => {
        const points = [pt('n1', 5), pt('n2', 10), pt('pop-langre', 80, true), pt('n3', 15)];
        expect(pickCloudRevealKeys(points, STOCKHOLM, zoom, CLOUD_REVEAL_RADIUS_PX, 3))
            .toEqual(['n1', 'n2', 'n3']);
    });

    it('tänder bara några få där man klickar, inte en hel stad', () => {
        const many = Array.from({ length: 40 }, (_, i) => pt(`e${i}`, i));
        expect(pickCloudRevealKeys(many, STOCKHOLM, zoom, CLOUD_REVEAL_RADIUS_PX, CLOUD_REVEAL_MAX))
            .toEqual(['e0', 'e1', 'e2', 'e3', 'e4', 'e5', 'e6', 'e7', 'e8', 'e9']);
        // Josef 1/12 (#309): "de 10 närmsta där man är nu" (var 5, #261).
        expect(CLOUD_REVEAL_MAX).toBe(10);
    });

    it('radien räknas i skärmpixlar, så samma plats är utanför vid högre zoom', () => {
        const nära = { key: 'x', pop: false, ...eastOf(STOCKHOLM, 50, zoom) };
        expect(pickCloudRevealKeys([nära], STOCKHOLM, zoom, CLOUD_REVEAL_RADIUS_PX, 50)).toEqual(['x']);
        expect(pickCloudRevealKeys([nära], STOCKHOLM, zoom + 1, CLOUD_REVEAL_RADIUS_PX, 50)).toEqual(['x']);
        expect(pickCloudRevealKeys([nära], STOCKHOLM, zoom + 2, CLOUD_REVEAL_RADIUS_PX, 50)).toEqual([]);
    });

    it('noll radie eller noll max ger ingenting', () => {
        expect(pickCloudRevealKeys([pt('a', 0)], STOCKHOLM, zoom, 0, 50)).toEqual([]);
        expect(pickCloudRevealKeys([pt('a', 0)], STOCKHOLM, zoom, CLOUD_REVEAL_RADIUS_PX, 0)).toEqual([]);
    });
});

describe('cloudClearAt', () => {
    it('är den fasta gränsen inzoomat och växer per nivå utåt', () => {
        expect(cloudClearAt(CLOUD_CLEAR_LEVEL)).toBe(CLOUD_CLEAR_AT);
        expect(cloudClearAt(CLOUD_CLEAR_LEVEL + 2)).toBe(CLOUD_CLEAR_AT);
        expect(cloudClearAt(7)).toBeGreaterThan(cloudClearAt(8));
        expect(cloudClearAt(5)).toBeGreaterThan(cloudClearAt(7));
        // Sverige-vyn: tiotals event innan en ruta är helt klar.
        expect(cloudClearAt(5)).toBeGreaterThan(30);
    });
});

describe('glideStep', () => {
    const still = { ox: 0, oy: 0, vx: 0, vy: 0 };
    const run = (g: typeof still, pushers: { x: number; y: number }[], steps: number, scale = 1) => {
        for (let i = 0; i < steps; i++) g = glideStep(g, 100 + g.ox * scale, 100 + g.oy * scale, pushers, 40, scale, 16);
        return g;
    };

    it('glider bort från pekaren', () => {
        const g = run(still, [{ x: 80, y: 100 }], 30);
        expect(g.ox).toBeGreaterThan(20);
        expect(Math.abs(g.oy)).toBeLessThan(1);
    });

    it('stannar där den hamnar - fjädrar inte tillbaka när pekaren går', () => {
        const knuffad = run(still, [{ x: 80, y: 100 }], 30);
        const efter = run(knuffad, [], 200);
        expect(efter.ox).toBeGreaterThanOrEqual(knuffad.ox);
        expect(efter.vx).toBe(0);
        expect(efter.vy).toBe(0);
    });

    it('rör inte moln utom räckhåll', () => {
        expect(run(still, [{ x: 900, y: 900 }], 20)).toEqual(still);
    });

    it('förskjutningen räknas på molnets nivå, så den följer med vid zoom', () => {
        const a = glideStep(still, 100, 100, [{ x: 90, y: 100 }], 40, 1, 16);
        const b = glideStep(still, 100, 100, [{ x: 90, y: 100 }], 40, 2, 16);
        expect(b.vx).toBeCloseTo(a.vx);
        expect(b.ox).toBeCloseTo(a.ox / 2);
    });

    it('har en högsta fart', () => {
        let g = still;
        for (let i = 0; i < 60; i++) g = glideStep(g, 100, 100, [{ x: 99, y: 100 }], 40, 1, 16);
        expect(Math.hypot(g.vx, g.vy)).toBeLessThanOrEqual(GLIDE_MAX_SPEED);
    });

    // #220, Josef 13/11: "ha mer en saktare uppstart iallafall. de skjuts ju
    // iväg onaturligt snabbt".
    it('kommer igång mjukt: första tiondelen flyttar molnet bara några pixlar', () => {
        const tidigt = run(still, [{ x: 80, y: 100 }], 6); // ~0,1 s
        expect(tidigt.ox).toBeGreaterThan(0);
        expect(tidigt.ox).toBeLessThan(6);
        // Farten byggs upp steg för steg, den nollas inte medan knuffen pågår.
        const ett = run(still, [{ x: 80, y: 100 }], 1);
        const två = run(still, [{ x: 80, y: 100 }], 2);
        expect(ett.vx).toBeGreaterThan(0);
        expect(två.vx).toBeGreaterThan(ett.vx);
    });

    it('toppfarten är lugn', () => {
        expect(GLIDE_MAX_SPEED).toBeLessThanOrEqual(300);
    });

    // #238: det valda eventet står kvar som knuffare så länge kortet är öppet.
    // Ett moln nära räckviddens kant får en svag knuff, glider sakta utåt och
    // kom förr aldrig till ro: farten gick mot noll utan att bli noll, och
    // ritlagret kom aldrig ner i vilotakt.
    describe('med knuffaren kvar', () => {
        const reach = 40 + PUSH_MARGIN_PX;
        // Molnet står på (100, 100): knuffaren 90 % av räckvidden därifrån.
        const kvar = [{ x: 100 - 0.9 * reach, y: 100 }];
        const avstånd = (g: typeof still) => 100 + g.ox - kvar[0].x;

        it('kommer molnet till ro inom några sekunder', () => {
            const efter = run(still, kvar, 60 * 4); // ~4 s
            expect(efter.vx).toBe(0);
            expect(efter.vy).toBe(0);
        });

        it('står det sedan still, bildruta efter bildruta', () => {
            const efter = run(still, kvar, 60 * 4);
            expect(run(efter, kvar, 600)).toEqual(efter);
        });

        it('har det glidit utåt nästan ända till räckviddens kant', () => {
            const efter = run(still, kvar, 60 * 4);
            expect(avstånd(efter)).toBeGreaterThan(0.95 * reach);
            expect(avstånd(efter)).toBeLessThanOrEqual(reach);
        });

        it('sätter en knuff för svag för att synas inte molnet i rörelse', () => {
            const svag = [{ x: 100 - reach + 2, y: 100 }];
            expect(run(still, svag, 120)).toEqual(still);
        });

        it('glider ett moln mitt i räckvidden iväg som förut', () => {
            // Stark knuff: stoppet får inte nolla farten medan den byggs upp.
            const nära = [{ x: 100 - 0.5 * reach, y: 100 }];
            const g = run(still, nära, 60);
            expect(g.ox).toBeGreaterThan(30);
        });
    });

    it('tål noll tid och skräp', () => {
        expect(glideStep(still, 100, 100, [{ x: 90, y: 100 }], 40, 1, 0)).toBe(still);
        expect(glideStep(still, 100, 100, [{ x: 90, y: 100 }], 40, 0, 16)).toBe(still);
    });
});

// #239: molnen försvann när kartan vreds.
describe('cloudViewOf', () => {
    it('ovriden karta: samma ruta som övre vänstra och nedre högra hörnet', () => {
        const v = cloudViewOf([
            { lat: 58, lng: 13 }, { lat: 58, lng: 16 }, { lat: 56, lng: 16 }, { lat: 56, lng: 13 },
        ]);
        expect(v).toEqual({ west: 13, south: 56, east: 16, north: 58 });
    });

    it('vriden karta: rutan rymmer alla fyra hörnen', () => {
        // Skärmens hörn i ordningen övre vänster, övre höger, nedre höger,
        // nedre vänster - efter en vridning ligger övre vänster ÖSTER om nedre höger.
        const hörn = [
            { lat: 58.2, lng: 15.1 }, { lat: 57.6, lng: 16.4 }, { lat: 55.8, lng: 14.9 }, { lat: 56.4, lng: 13.6 },
        ];
        const v = cloudViewOf(hörn);
        expect(v).toEqual({ west: 13.6, south: 55.8, east: 16.4, north: 58.2 });
        // Och den rutan ger moln - med bara två hörn blev den ut och in.
        expect(buildClouds([], 8, v).length).toBeGreaterThan(0);
        expect(buildClouds([], 8, { west: hörn[0].lng, north: hörn[0].lat, east: hörn[2].lng, south: hörn[2].lat })).toEqual([]);
    });

    it('hoppar över ogiltiga hörn, och bygger inget utan giltiga', () => {
        const v = cloudViewOf([{ lat: NaN, lng: 13 }, { lat: 57, lng: 14 }, { lat: 56, lng: 15 }]);
        expect(v).toEqual({ west: 14, south: 56, east: 15, north: 57 });
        expect(buildClouds([], 8, cloudViewOf([]))).toEqual([]);
    });
});

// #210, Josef 13/11: "zoomar man ut snabbt ... då blir det att man alltid
// puttar undan några moln". Zoomen avväpnar pekarens knuff.
describe('pushRearmed', () => {
    const parked = { x: 400, y: 300 };

    it('en pekare som står still efter zoomningen knuffar inte', () => {
        expect(pushRearmed(parked, { x: 400, y: 300 })).toBe(false);
    });

    it('handens darr under rullningen väcker inte knuffen', () => {
        expect(pushRearmed(parked, { x: 403, y: 298 })).toBe(false);
        expect(pushRearmed(parked, { x: 400 + PUSH_REARM_PX - 1, y: 300 })).toBe(false);
    });

    it('en riktig rörelse väcker knuffen igen, åt vilket håll som helst', () => {
        expect(pushRearmed(parked, { x: 400 + PUSH_REARM_PX, y: 300 })).toBe(true);
        expect(pushRearmed(parked, { x: 400, y: 300 - PUSH_REARM_PX })).toBe(true);
        expect(pushRearmed(parked, { x: 380, y: 320 })).toBe(true);
    });

    it('pekaren var utanför kartan när zoomen började - första rörelsen in knuffar', () => {
        expect(pushRearmed(null, { x: 10, y: 10 })).toBe(true);
    });
});

// #215, Josef 13/11: "vissa moln har en skugga under sig".
describe('cloudShadow', () => {
    const frön = Array.from({ length: 1000 }, (_, i) => (i + 0.5) / 1000);

    it('bara en del av molnen kastar skugga', () => {
        const andel = frön.filter(s => cloudShadow(s, 40) !== null).length / frön.length;
        expect(andel).toBeGreaterThan(CLOUD_SHADOW_SHARE - 0.05);
        expect(andel).toBeLessThan(CLOUD_SHADOW_SHARE + 0.05);
    });

    it('samma moln har alltid samma svar - skuggan blinkar inte när molnen byggs om', () => {
        for (const s of [0.03, 0.4, 0.77]) expect(cloudShadow(s, 40)).toEqual(cloudShadow(s, 40));
    });

    it('skuggan ligger snett nedanför till höger och växer med molnet', () => {
        const frö = frön.find(s => cloudShadow(s, 40) !== null)!;
        const liten = cloudShadow(frö, 30)!;
        const stor = cloudShadow(frö, 60)!;
        expect(liten.dx).toBeGreaterThan(0);
        expect(liten.dy).toBeGreaterThan(liten.dx);
        expect(stor.dx).toBeCloseTo(liten.dx * 2);
        expect(stor.dy).toBeCloseTo(liten.dy * 2);
        // Skuggan stannar under molnet, den seglar inte iväg som ett eget moln.
        expect(stor.dy).toBeLessThan(60);
    });

    // #218, Josef 13/11: "så att vi är som solen" -> "solen är i mitten".
    describe('solen står mitt i bilden', () => {
        const frö = frön.find(s => cloudShadow(s, 40) !== null)!;
        const längd = (sk: { dx: number; dy: number }) => Math.hypot(sk.dx, sk.dy);
        const full = längd(cloudShadow(frö, 40)!);

        it('skuggan faller bort från solen, åt alla håll', () => {
            // fromSun = från skärmens mitt till molnet.
            const öster = cloudShadow(frö, 40, { x: 300, y: 0 })!;
            expect(öster.dx).toBeGreaterThan(0);
            expect(öster.dy).toBeCloseTo(0);
            const norr = cloudShadow(frö, 40, { x: 0, y: -300 })!;
            expect(norr.dy).toBeLessThan(0);
            expect(norr.dx).toBeCloseTo(0);
            const sydväst = cloudShadow(frö, 40, { x: -200, y: 200 })!;
            expect(sydväst.dx).toBeLessThan(0);
            expect(sydväst.dy).toBeGreaterThan(0);
            expect(sydväst.dx).toBeCloseTo(-sydväst.dy);
        });

        it('långt från solen är skuggan lika lång som utan sol, oavsett avstånd', () => {
            expect(längd(cloudShadow(frö, 40, { x: 300, y: 0 })!)).toBeCloseTo(full);
            expect(längd(cloudShadow(frö, 40, { x: 0, y: 2000 })!)).toBeCloseTo(full);
        });

        it('intill solen kortas skuggan mjukt - den slår inte om tvärt när molnet passerar mitten', () => {
            const nära = längd(cloudShadow(frö, 40, { x: 20, y: 0 })!);
            const närmare = längd(cloudShadow(frö, 40, { x: 5, y: 0 })!);
            expect(nära).toBeLessThan(full);
            expect(närmare).toBeLessThan(nära);
            expect(cloudShadow(frö, 40, { x: 0, y: 0 })).toMatchObject({ dx: 0, dy: 0 });
        });

        it('solen ändrar inte vilka moln som kastar skugga', () => {
            for (const s of frön.slice(0, 200)) {
                expect(cloudShadow(s, 40, { x: 100, y: 50 }) === null).toBe(cloudShadow(s, 40) === null);
            }
        });
    });

    it('skuggan är svag - klart svagare än molnet', () => {
        expect(CLOUD_SHADOW_OPACITY).toBeLessThanOrEqual(0.35);
        expect(cloudShadow(frön.find(s => cloudShadow(s, 40) !== null)!, 40)!.opacity).toBe(CLOUD_SHADOW_OPACITY);
    });
});
