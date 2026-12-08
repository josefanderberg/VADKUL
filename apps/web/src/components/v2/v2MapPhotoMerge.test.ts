import { describe, expect, it } from 'vitest';
import {
    PHOTO_MERGE_RADIUS, applyPhotoMerge, parsePhotoMergeKey, photoMergeClusters, photoMergeKeyOf,
    photoMergeRadiusPx, photoMergeRank, worldPx, type PhotoMergeCandidate,
} from './v2MapPhotoMerge';
import { BRICKA_IMG_S, GL_ICON_SIZE_STOPS, PHOTO_BRICKA_SCALE, interpolateZoomStops } from './v2MapBricka';

// Växjö torg och grannar österut, på avstånd i meter (1 m ≈ 1/111320° lat;
// i longitud krymper graden med cos(lat)).
const LAT = 56.8777;
const LNG = 14.8091;
const east = (m: number) => LNG + m / (111_320 * Math.cos(LAT * Math.PI / 180));
const cand = (key: string, metersEast: number, rank = 1): PhotoMergeCandidate => ({ key, lat: LAT, lng: east(metersEast), rank });

describe('worldPx', () => {
    it('dubblar avstånden för varje zoomsteg', () => {
        const a = worldPx(LAT, LNG, 12), b = worldPx(LAT, east(200), 12);
        const a2 = worldPx(LAT, LNG, 13), b2 = worldPx(LAT, east(200), 13);
        expect((b2.x - a2.x) / (b.x - a.x)).toBeCloseTo(2, 6);
    });

    it('nollmeridianen och ekvatorn ligger mitt i världen', () => {
        const p = worldPx(0, 0, 0);
        expect(p.x).toBeCloseTo(256, 6);
        expect(p.y).toBeCloseTo(256, 6);
    });
});

describe('radien (#399)', () => {
    it('är större än bildbrickans kropp, så brickor som täcker varandra alltid slås ihop', () => {
        expect(PHOTO_MERGE_RADIUS).toBeGreaterThan(BRICKA_IMG_S * Math.SQRT2);
    });

    it('följer bildbrickans skala med zoomen', () => {
        for (const zoom of [8, 11, 14]) {
            expect(photoMergeRadiusPx(zoom)).toBeCloseTo(PHOTO_MERGE_RADIUS * interpolateZoomStops(GL_ICON_SIZE_STOPS, zoom) * PHOTO_BRICKA_SCALE, 6);
        }
    });
});

describe('photoMergeClusters (#399)', () => {
    it('slår ihop brickor som ligger på varandra och delar upp dem när man zoomar in', () => {
        const cands = [cand('a', 0, 2), cand('b', 150, 1)];
        // 150 m vid zoom 13 i Växjö: ~31 px, långt innanför radien.
        expect(photoMergeClusters(cands, 13)).toEqual(new Map([['a', ['b']]]));
        // Vid zoom 18 är de ~1000 px isär.
        expect(photoMergeClusters(cands, 18).size).toBe(0);
    });

    it('högsta rangen blir ledare, lika rang avgörs av nyckeln', () => {
        expect(photoMergeClusters([cand('a', 0, 1), cand('b', 50, 5)], 13)).toEqual(new Map([['b', ['a']]]));
        expect(photoMergeClusters([cand('b', 50, 1), cand('a', 0, 1)], 13)).toEqual(new Map([['a', ['b']]]));
    });

    it('en hög sträcker sig aldrig längre än radien från ledaren', () => {
        const zoom = 14;
        const radiusPx = 100;
        const p0 = worldPx(LAT, LNG, zoom);
        // Meter per px vid zoomen, längs latituden.
        const mPerPx = 200 / (worldPx(LAT, east(200), zoom).x - p0.x);
        const step = 0.8 * radiusPx * mPerPx;
        const cands = [cand('a', 0, 3), cand('b', step, 2), cand('c', 2 * step, 1)];
        const clusters = photoMergeClusters(cands, zoom, radiusPx);
        expect(clusters.get('a')).toEqual(['b']);
        expect(clusters.has('c')).toBe(false);
    });

    it('går till den närmaste ledaren inom radien', () => {
        const clusters = photoMergeClusters([cand('a', 0, 3), cand('b', 2000, 2), cand('c', 1900, 1)], 13, 100);
        expect(clusters).toEqual(new Map([['b', ['c']]]));
    });

    it('ensamma brickor och ogiltiga koordinater ger inga högar', () => {
        expect(photoMergeClusters([cand('a', 0)], 10).size).toBe(0);
        expect(photoMergeClusters([cand('a', 0), { key: 'x', lat: NaN, lng: LNG, rank: 9 }], 10).size).toBe(0);
    });
});

describe('photoMergeRank', () => {
    it('fler öppna bilder före populär före poäng', () => {
        expect(photoMergeRank(2, false, 0)).toBeGreaterThan(photoMergeRank(1, true, 90));
        expect(photoMergeRank(1, true, 0)).toBeGreaterThan(photoMergeRank(1, false, 90));
        expect(photoMergeRank(1, false, 60)).toBeGreaterThan(photoMergeRank(1, false, 20));
        expect(photoMergeRank(1, false, undefined)).toBe(photoMergeRank(1, false, 0));
    });
});

describe('nyckeln och sammanslagningen', () => {
    it('nyckeln går fram och tillbaka', () => {
        const clusters = new Map([['56.8777,14.8091', ['56.8780,14.8100', '56.8770,14.8080']], ['59.3293,18.0686', ['59.3300,18.0700']]]);
        expect(parsePhotoMergeKey(photoMergeKeyOf(clusters))).toEqual(clusters);
        expect(parsePhotoMergeKey('').size).toBe(0);
    });

    it('ledaren får grannarnas event efter sina egna, grannarna försvinner', () => {
        const groups = new Map([['a', [1, 2]], ['x', [9]], ['b', [3]], ['c', [4, 5]]]);
        const merged = applyPhotoMerge(groups, new Map([['a', ['c', 'b']]]));
        expect([...merged.keys()]).toEqual(['a', 'x']);
        expect(merged.get('a')).toEqual([1, 2, 4, 5, 3]);
        expect(merged.get('x')).toEqual([9]);
    });

    it('inga högar = samma grupper tillbaka, saknade nycklar hoppas över', () => {
        const groups = new Map([['a', [1]], ['b', [2]]]);
        expect(applyPhotoMerge(groups, new Map())).toBe(groups);
        expect(applyPhotoMerge(groups, new Map([['z', ['a']]]))).toBe(groups);
        expect(applyPhotoMerge(groups, new Map([['a', ['z', 'b']]])).get('a')).toEqual([1, 2]);
    });
});
