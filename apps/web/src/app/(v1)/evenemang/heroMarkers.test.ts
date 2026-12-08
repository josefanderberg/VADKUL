import { describe, it, expect } from 'vitest';
import { HERO_DATA_DAYS, HERO_RANGE_MAX_DAYS, heroBrickHref, heroDataDays, lastDayOf, pickHeroMarkers, isPastEv, selectHeroData, type HeroLiveEvent } from './heroMarkers';

const NOW = Date.parse('2026-09-20T12:00:00+02:00');
const DAY = '2026-09-20';

let n = 0;
const ev = (o: Partial<HeroLiveEvent> = {}): HeroLiveEvent => ({
    id: `e${n++}`,
    href: '/?event=x',
    dx: 0,
    dy: 0,
    // lat/lng används bara av GL-reservvägen — urvalet här rör dem aldrig.
    lat: 57,
    lng: 14,
    emoji: '🎵',
    title: 'Quiz',
    hex: null,
    // Default: senare idag (inte passerat).
    t: NOW + 3 * 3_600_000,
    hour: 17,
    day: DAY,
    category: 'music',
    ...o,
});

describe('isPastEv', () => {
    it('event med klockslag är passerat först en timme efter start', () => {
        expect(isPastEv({ t: NOW - 30 * 60_000, hour: 12 }, NOW)).toBe(false);
        expect(isPastEv({ t: NOW - 61 * 60_000, hour: 11 }, NOW)).toBe(true);
    });

    it('event utan klockslag passerar vid kvällsgränsen, inte vid midnatt', () => {
        const morgon = Date.parse('2026-09-20T00:00:00+02:00');
        expect(isPastEv({ t: morgon, hour: null }, NOW)).toBe(false);
        const igar = Date.parse('2026-09-19T00:00:00+02:00');
        expect(isPastEv({ t: igar, hour: null }, NOW)).toBe(true);
    });
});

describe('pickHeroMarkers', () => {
    it('filtrerar bort passerade event', () => {
        const out = pickHeroMarkers(
            [ev({ dx: 0, t: NOW - 5 * 3_600_000, hour: 7 }), ev({ dx: 100 })],
            { dayKeys: null, category: null, now: NOW },
        );
        expect(out).toHaveLength(1);
        expect(out[0].e.dx).toBe(100);
    });

    it('filtrerar på dagurval och kategori', () => {
        const markers = [
            ev({ dx: 0, day: DAY, category: 'music' }),
            ev({ dx: 100, day: '2026-09-21', category: 'music' }),
            ev({ dx: 200, day: DAY, category: 'sport' }),
        ];
        expect(pickHeroMarkers(markers, { dayKeys: [DAY], category: null, now: NOW })
            .map(m => m.e.dx)).toEqual([0, 200]);
        expect(pickHeroMarkers(markers, { dayKeys: null, category: 'music', now: NOW })
            .map(m => m.e.dx)).toEqual([0, 100]);
        // dayKeys null = alla dagar
        expect(pickHeroMarkers(markers, { dayKeys: null, category: null, now: NOW })).toHaveLength(3);
    });

    it('🔥-chippet smalnar till pipelineklassade populära (7/10)', () => {
        const markers = [
            ev({ dx: 0, pop: true }),
            ev({ dx: 100 }),
            ev({ dx: 200, pop: true }),
        ];
        expect(pickHeroMarkers(markers, { dayKeys: null, category: null, popularOnly: true, now: NOW })
            .map(m => m.e.dx)).toEqual([0, 200]);
        // Utan flaggan: allt som förut.
        expect(pickHeroMarkers(markers, { dayKeys: null, category: null, now: NOW })).toHaveLength(3);
    });

    it('slår ihop event på samma plats till EN bricka med räknare', () => {
        const out = pickHeroMarkers(
            [ev({ dx: 50, dy: 10 }), ev({ dx: 50, dy: 10 }), ev({ dx: 50, dy: 10 })],
            { dayKeys: null, category: null, now: NOW },
        );
        expect(out).toHaveLength(1);
        expect(out[0].count).toBe(3);
    });

    it('gruppens FÖRSTA event blir brickans ansikte (tidigast-först)', () => {
        const tidig = ev({ dx: 50, emoji: '🎸' });
        const sen = ev({ dx: 50, emoji: '🎺' });
        const out = pickHeroMarkers([tidig, sen], { dayKeys: null, category: null, now: NOW });
        expect(out[0].e.emoji).toBe('🎸');
    });

    it('gallrar bort brickor som hamnar för nära en redan placerad', () => {
        const out = pickHeroMarkers(
            [ev({ dx: 0 }), ev({ dx: 10 }), ev({ dx: 100 })],
            { dayKeys: null, category: null, now: NOW, minDistPx: 40 },
        );
        expect(out.map(m => m.e.dx)).toEqual([0, 100]);
    });

    it('gallringen mäts i BÅDA led, inte bara x', () => {
        const out = pickHeroMarkers(
            [ev({ dx: 0, dy: 0 }), ev({ dx: 0, dy: 10 }), ev({ dx: 0, dy: 100 })],
            { dayKeys: null, category: null, now: NOW, minDistPx: 40 },
        );
        expect(out.map(m => m.e.dy)).toEqual([0, 100]);
    });

    it('respekterar taket på antal brickor', () => {
        const many = Array.from({ length: 30 }, (_, i) => ev({ dx: i * 100 }));
        expect(pickHeroMarkers(many, { dayKeys: null, category: null, now: NOW, maxLive: 5 }))
            .toHaveLength(5);
    });

    it('tomt urval ger tom lista, inte krasch', () => {
        expect(pickHeroMarkers([], { dayKeys: [DAY], category: null, now: NOW })).toEqual([]);
        expect(pickHeroMarkers([ev()], { dayKeys: [], category: null, now: NOW })).toEqual([]);
    });
});

describe('heroBrickHref (#273)', () => {
    const href = '/?event=abc';
    it('en multibricka över flera dagar bär med sig perioden', () => {
        expect(heroBrickHref(href, 41, '2026-11-28', '2026-11-22')).toBe('/?event=abc&dag=0&dagar=7');
        expect(heroBrickHref(href, 2, '2026-11-23', '2026-11-22')).toBe('/?event=abc&dag=0&dagar=2');
    });
    it('ensam bricka eller grupp på dagens dag: länken orörd', () => {
        expect(heroBrickHref(href, 1, '2026-11-28', '2026-11-22')).toBe(href);
        expect(heroBrickHref(href, 5, '2026-11-22', '2026-11-22')).toBe(href);
        expect(heroBrickHref(href, 5, '', '2026-11-22')).toBe(href);
    });
    it('aldrig fler dagar än kartan tar emot', () => {
        expect(heroBrickHref(href, 9, '2027-03-01', '2026-11-22')).toBe(`/?event=abc&dag=0&dagar=${HERO_RANGE_MAX_DAYS}`);
    });
    it('månadsskifte räknas rätt', () => {
        expect(heroBrickHref(href, 3, '2026-12-02', '2026-11-29')).toBe('/?event=abc&dag=0&dagar=4');
    });
    it('lastDayOf tar gruppens senaste dag, och pickHeroMarkers bär den', () => {
        expect(lastDayOf([{ day: '2026-11-24' }, { day: '2026-11-30' }, { day: '2026-11-22' }])).toBe('2026-11-30');
    });
});

// #398: heron fick förr de 350 första eventen i tidsordning, och i Stockholm
// tog de slut mitt i morgondagen - helgen tom, Imorgon = I veckan.
describe('heroDataDays (#398)', () => {
    it('veckan plus två dagars marginal, idag först', () => {
        const days = heroDataDays('2026-12-08');
        expect(days).toHaveLength(HERO_DATA_DAYS);
        expect(days[0]).toBe('2026-12-08');
        expect(days[6]).toBe('2026-12-14');
        expect(days[8]).toBe('2026-12-16');
    });
    it('sommartidsbytet hoppar inte över eller dubblar en dag', () => {
        expect(heroDataDays('2026-10-24', 3)).toEqual(['2026-10-24', '2026-10-25', '2026-10-26']);
        expect(heroDataDays('2026-03-28', 3)).toEqual(['2026-03-28', '2026-03-29', '2026-03-30']);
    });
    it('månads- och årsskifte', () => {
        expect(heroDataDays('2026-12-30', 4)).toEqual(['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02']);
    });
    it('trasig nyckel ger tom lista, inte NaN-datum', () => {
        expect(heroDataDays('')).toEqual([]);
    });
});

describe('selectHeroData (#398)', () => {
    const horizon = ['2026-12-08', '2026-12-09', '2026-12-10'];
    /** `count` event per dag i tidsordning, id = "dag/index". */
    const days = (spec: Record<string, number>) =>
        Object.entries(spec).flatMap(([day, count]) => Array.from({ length: count }, (_, i) => ({ id: `${day}/${i}`, day })));

    it('ryms allt under taket: allt, även långt bortom veckan (småorterna)', () => {
        const items = days({ '2026-12-08': 2, '2026-12-20': 3 });
        expect(selectHeroData(items, { horizon, max: 10 })).toEqual(items);
    });

    it('storstaden: HELA veckan, och inget bortom den där inget chip når', () => {
        // Förr: de 6 första = bara 8/12 och halva 9/12. Nu alla horisontdagar.
        const items = days({ '2026-12-08': 4, '2026-12-09': 3, '2026-12-10': 2, '2026-12-11': 5 });
        const out = selectHeroData(items, { horizon, max: 11 });
        expect(out.map(e => e.id)).toEqual(items.slice(0, 9).map(e => e.id));
    });

    it('ryms inte ens veckan: lika kvot per dag, små dagar behåller allt', () => {
        const items = days({ '2026-12-08': 10, '2026-12-09': 2, '2026-12-10': 10 });
        const out = selectHeroData(items, { horizon, max: 12 });
        expect(out).toHaveLength(12);
        // Tidsordningen bevaras (pickHeroMarkers låter tidigast vinna).
        expect(out.map(e => e.id)).toEqual([...out].sort((a, b) => items.indexOf(a) - items.indexOf(b)).map(e => e.id));
        expect(out.filter(e => e.day === '2026-12-09')).toHaveLength(2);
        expect(out.filter(e => e.day === '2026-12-08')).toHaveLength(5);
        expect(out.filter(e => e.day === '2026-12-10')).toHaveLength(5);
    });

    it('en utglesad dag behåller kvällen, inte bara morgonen', () => {
        const items = days({ '2026-12-08': 10, '2026-12-09': 10, '2026-12-10': 10 });
        const today = selectHeroData(items, { horizon, max: 9 }).filter(e => e.day === '2026-12-08').map(e => e.id);
        expect(today).toHaveLength(3);
        expect(today[0]).not.toBe('2026-12-08/0');
        expect(today[2]).toBe('2026-12-08/8');
    });

    it('ingen dag i horisonten försvinner helt', () => {
        const items = days({ '2026-12-08': 50, '2026-12-09': 50, '2026-12-10': 1 });
        const out = selectHeroData(items, { horizon, max: 21 });
        expect(new Set(out.map(e => e.day))).toEqual(new Set(horizon));
        expect(out.length).toBeLessThanOrEqual(21);
    });
});
