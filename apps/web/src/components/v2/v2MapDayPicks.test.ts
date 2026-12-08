import { describe, it, expect } from 'vitest';
import { DAY_PICKS_MAX, dayRankOf, isOpenOnDay, pickDayOpenIds, type DayPickEvent, type ViewBox } from './v2MapDayPicks';

// Ungefär Växjö tätort.
const VAXJO: ViewBox = { west: 14.70, south: 56.84, east: 14.90, north: 56.91 };
const ev = (id: string, over: Partial<DayPickEvent> = {}): DayPickEvent => ({
    id, lat: 56.878, lng: 14.80, time: new Date('2026-12-09T18:00:00+01:00'), ...over,
});

describe('isOpenOnDay (#393)', () => {
    it('idag (false) är inget öppet på dagen', () => {
        expect(isOpenOnDay({ id: 'a', pop: true }, false)).toBe(false);
    });
    it('true = bara de populära, som #389', () => {
        expect(isOpenOnDay({ id: 'a', pop: true }, true)).toBe(true);
        expect(isOpenOnDay({ id: 'a' }, true)).toBe(false);
    });
    it('en mängd = de populära plus de valda', () => {
        const open = new Set(['b']);
        expect(isOpenOnDay({ id: 'a', pop: true }, open)).toBe(true);
        expect(isOpenOnDay({ id: 'b' }, open)).toBe(true);
        expect(isOpenOnDay({ id: 'c' }, open)).toBe(false);
        expect(isOpenOnDay({}, open)).toBe(false);
    });
});

describe('dayRankOf', () => {
    it('rangpoängen när den finns, annars 40 för populära, annars ingen', () => {
        expect(dayRankOf({ rankScore: 30 })).toBe(30);
        expect(dayRankOf({ pop: true, rankScore: 52 })).toBe(52);
        expect(dayRankOf({ pop: true })).toBe(40);
        expect(dayRankOf({})).toBeUndefined();
    });
});

describe('pickDayOpenIds (#393)', () => {
    it('Växjö 9/12: de populära först, sedan julbordet och allsången', () => {
        const events = [
            ev('monolog', { pop: true, rankScore: 50 }),
            ev('scenkonst', { pop: true, rankScore: 44 }),
            ev('rep', { pop: true, rankScore: 40 }),
            ev('julbord', { rankScore: 30 }),
            ev('allsang', { rankScore: 34 }),
            ev('beatles', { rankScore: 28 }),
            ev('utan-rang'),
        ];
        expect(pickDayOpenIds(events, VAXJO)).toEqual(['monolog', 'scenkonst', 'rep', 'allsang', 'julbord']);
    });

    it('fem populära i rutan: inga fler öppnas', () => {
        const pops = ['a', 'b', 'c', 'd', 'e', 'f'].map((id, i) => ev(id, { pop: true, rankScore: 60 - i }));
        const picks = pickDayOpenIds([...pops, ev('x', { rankScore: 39 })], VAXJO);
        expect(picks).toHaveLength(DAY_PICKS_MAX);
        expect(picks).not.toContain('x');
    });

    it('bara det som ligger i rutan räknas', () => {
        const events = [ev('inne', { rankScore: 25 }), ev('alvesta', { rankScore: 39, lng: 14.556, lat: 56.899 })];
        expect(pickDayOpenIds(events, VAXJO)).toEqual(['inne']);
    });

    it('utan ruta väljs inget', () => {
        expect(pickDayOpenIds([ev('a', { rankScore: 30 })], null)).toEqual([]);
    });

    it('skip tar bort passerade och bortsvepta', () => {
        const events = [ev('a', { rankScore: 30 }), ev('b', { rankScore: 25 })];
        expect(pickDayOpenIds(events, VAXJO, DAY_PICKS_MAX, e => e.id === 'a')).toEqual(['b']);
    });

    it('lika rang: tidigast först, sedan id', () => {
        const events = [
            ev('sen', { rankScore: 30, time: new Date('2026-12-09T20:00:00+01:00') }),
            ev('b-tidig', { rankScore: 30, time: new Date('2026-12-09T15:00:00+01:00') }),
            ev('a-tidig', { rankScore: 30, time: new Date('2026-12-09T15:00:00+01:00') }),
        ];
        expect(pickDayOpenIds(events, VAXJO)).toEqual(['a-tidig', 'b-tidig', 'sen']);
    });

    it('samma event två gånger (flera grupper) räknas en gång', () => {
        const a = ev('a', { rankScore: 30 });
        expect(pickDayOpenIds([a, a, ev('b', { rankScore: 20 })], VAXJO, 2)).toEqual(['a', 'b']);
    });

    it('event utan koordinater rankas inte in', () => {
        expect(pickDayOpenIds([ev('a', { rankScore: 30, lat: null })], VAXJO)).toEqual([]);
    });
});
