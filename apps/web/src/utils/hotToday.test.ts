import { describe, expect, it } from 'vitest';
import { hotGlitterTargets, previousDay, rankHotEvents, stockholmDay, type GlitterFeature } from './hotToday';

describe('stockholmDay', () => {
    it('byter dag vid midnatt svensk tid, inte UTC', () => {
        // 23:30 UTC den 1/12 = 00:30 den 2/12 i Sverige (vintertid, UTC+1).
        expect(stockholmDay(new Date('2026-12-01T23:30:00Z'))).toBe('2026-12-02');
        expect(stockholmDay(new Date('2026-12-01T22:30:00Z'))).toBe('2026-12-01');
    });

    it('räknar med sommartid', () => {
        // 22:30 UTC den 1/7 = 00:30 den 2/7 i Sverige (UTC+2).
        expect(stockholmDay(new Date('2026-07-01T22:30:00Z'))).toBe('2026-07-02');
    });
});

describe('previousDay', () => {
    it('går över månads- och årsskiften', () => {
        expect(previousDay('2026-12-01')).toBe('2026-11-30');
        expect(previousDay('2027-01-01')).toBe('2026-12-31');
        expect(previousDay('2028-03-01')).toBe('2028-02-29');
    });
});

describe('rankHotEvents', () => {
    it('lägger flest öppningar först', () => {
        const today = [
            { eventId: 'a', views: 2 },
            { eventId: 'b', views: 7 },
            { eventId: 'c', views: 4 },
        ];
        expect(rankHotEvents(today, [])).toEqual(['b', 'c', 'a']);
    });

    it('fyller på med gårdagens efter dagens, utan dubbletter', () => {
        const today = [{ eventId: 'a', views: 1 }];
        const yesterday = [
            { eventId: 'a', views: 30 },
            { eventId: 'x', views: 12 },
            { eventId: 'y', views: 3 },
        ];
        expect(rankHotEvents(today, yesterday)).toEqual(['a', 'x', 'y']);
    });

    it('stannar vid taket', () => {
        const today = Array.from({ length: 5 }, (_, i) => ({ eventId: `e${i}`, views: 10 - i }));
        expect(rankHotEvents(today, [{ eventId: 'z', views: 99 }], 3)).toEqual(['e0', 'e1', 'e2']);
    });

    it('släpper trasiga rader och noll öppningar', () => {
        const rows = [
            { eventId: '', views: 5 },
            { eventId: 'ok', views: 1 },
            { eventId: 'noll', views: 0 },
            { eventId: 42, views: 3 },
            { eventId: 'text', views: '9' },
        ];
        expect(rankHotEvents(rows, [])).toEqual(['ok']);
    });

    it('behåller frågans ordning vid lika många', () => {
        const today = [
            { eventId: 'p', views: 3 },
            { eventId: 'q', views: 3 },
        ];
        expect(rankHotEvents(today, [])).toEqual(['p', 'q']);
    });
});

describe('hotGlitterTargets', () => {
    const feat = (key: string, lng: number, lat: number, extra: Partial<GlitterFeature['properties']> = {}): GlitterFeature => ({
        geometry: { coordinates: [lng, lat] },
        properties: { key, past: false, dim: false, ...extra },
    });
    type Ev = { id: string; live?: boolean };
    const live = (e: Ev) => e.live !== false;

    it('tar grupper med ett öppnat event, mest öppnade först', () => {
        const features = [feat('g1', 14, 56), feat('g2', 15, 57), feat('g3', 16, 58)];
        const groups = new Map<string, Ev[]>([
            ['g1', [{ id: 'a' }]],
            ['g2', [{ id: 'b' }, { id: 'c' }]],
            ['g3', [{ id: 'd' }]],
        ]);
        const out = hotGlitterTargets(features, groups, ['c', 'a'], null, live);
        expect(out.map(t => t.key)).toEqual(['g2', 'g1']);
        expect(out[0]).toEqual({ key: 'g2', lng: 15, lat: 57, dim: false });
    });

    it('hoppar över vald grupp, passerade grupper, önskningar och passerade event', () => {
        const features = [
            feat('vald', 14, 56),
            feat('passerad', 15, 57, { past: true }),
            feat('wish:1', 16, 58),
            feat('slut', 17, 59),
            feat('kvar', 18, 60, { dim: true }),
        ];
        const groups = new Map<string, Ev[]>([
            ['vald', [{ id: 'a' }]],
            ['passerad', [{ id: 'b' }]],
            ['wish:1', [{ id: 'c' }]],
            ['slut', [{ id: 'd', live: false }]],
            ['kvar', [{ id: 'e' }]],
        ]);
        const out = hotGlitterTargets(features, groups, ['a', 'b', 'c', 'd', 'e'], 'a', live);
        expect(out).toEqual([{ key: 'kvar', lng: 18, lat: 60, dim: true }]);
    });

    it('ger inget utan lista', () => {
        const groups = new Map<string, Ev[]>([['g', [{ id: 'a' }]]]);
        expect(hotGlitterTargets([feat('g', 1, 2)], groups, null, null, live)).toEqual([]);
        expect(hotGlitterTargets([feat('g', 1, 2)], groups, [], null, live)).toEqual([]);
    });
});
