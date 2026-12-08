import { describe, expect, it } from 'vitest';
import type { LinkEvent } from '../../types';
import { sameSpotPagerOrder, sameSpotPagerStep } from './sameSpotPager';

// Fast "nu": 8/12 2026 kl 15 (TZ låst till Europe/Stockholm i vitest-configen).
const now = new Date(2026, 11, 8, 15, 0).getTime();
const ev = (id: string, h: number | null, m = 0): LinkEvent =>
    ({ id, time: h === null ? null : new Date(2026, 11, 8, h, m), hasSpecificTime: h !== null } as unknown as LinkEvent);
const ids = (list: readonly LinkEvent[]) => list.map(e => e.id);

describe('sameSpotPagerOrder (#379)', () => {
    it('lägger kommande först och de som har varit sist, i tidsordning inom varje del', () => {
        // 12:00 och 13:30 har varit kl 15 (start + 1 h), 14:30 pågår och räknas som kommande.
        const group = [ev('kvall', 19), ev('lunch', 12), ev('pagar', 14, 30), ev('tidig', 13, 30), ev('mid', 16)];
        expect(ids(sameSpotPagerOrder(group, now))).toEqual(['pagar', 'mid', 'kvall', 'lunch', 'tidig']);
    });

    it('sorterar event utan tid först, som väljarlistan', () => {
        expect(ids(sameSpotPagerOrder([ev('sen', 18), ev('utan', null)], now))).toEqual(['utan', 'sen']);
    });

    it('hoppar över id:n i skip-mängden och rör inte indata', () => {
        const group = [ev('b', 18), ev('a', 17), ev('bort', 16)];
        expect(ids(sameSpotPagerOrder(group, now, new Set(['bort'])))).toEqual(['a', 'b']);
        expect(ids(group)).toEqual(['b', 'a', 'bort']);
    });
});

describe('sameSpotPagerStep (#379)', () => {
    const order = [ev('a', 16), ev('b', 17), ev('c', 18), ev('d', 19)];

    it('ger numret och nästa event', () => {
        expect(sameSpotPagerStep(order, 'a')).toEqual({ position: 1, next: order[1] });
        expect(sameSpotPagerStep(order, 'c')).toEqual({ position: 3, next: order[3] });
    });

    it('går runt till början efter sista', () => {
        expect(sameSpotPagerStep(order, 'd')).toEqual({ position: 4, next: order[0] });
    });

    it('räknar ett valt event utanför högen som första platsen', () => {
        expect(sameSpotPagerStep(order, 'okänt')).toEqual({ position: 1, next: order[1] });
        expect(sameSpotPagerStep(order, null)).toEqual({ position: 1, next: order[1] });
    });

    it('har inget att bläddra till under två event', () => {
        expect(sameSpotPagerStep([order[0]], 'a')).toEqual({ position: 1, next: null });
        expect(sameSpotPagerStep([], 'a')).toEqual({ position: 1, next: null });
    });
});
