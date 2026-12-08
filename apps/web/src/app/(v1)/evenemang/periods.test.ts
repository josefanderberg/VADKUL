import { describe, it, expect, afterEach, vi } from 'vitest';
import { heroPeriods, isDayOver, periodKeys, PERIODS } from './periods';

// "I helgen" (tillbaka 10/9): nästkommande lör+sön i svensk tid; på lördag =
// idag+imorgon, på söndag = bara idag.
describe('periodKeys — I helgen', () => {
    afterEach(() => { vi.useRealTimers(); });
    const at = (iso: string) => { vi.useFakeTimers(); vi.setSystemTime(new Date(iso)); };

    it('en onsdag → kommande lördag + söndag', () => {
        at('2026-09-09T10:00:00+02:00'); // onsdag
        expect(periodKeys('weekend')).toEqual(['2026-09-12', '2026-09-13']);
    });

    it('en lördag → idag + imorgon', () => {
        at('2026-09-12T10:00:00+02:00');
        expect(periodKeys('weekend')).toEqual(['2026-09-12', '2026-09-13']);
    });

    it('en söndag → bara idag', () => {
        at('2026-09-13T19:30:00+02:00');
        expect(periodKeys('weekend')).toEqual(['2026-09-13']);
    });

    it('söndag kväll (från kl 20) → nästa helg, inte en tom söndag (#398)', () => {
        at('2026-09-13T21:00:00+02:00');
        expect(periodKeys('weekend')).toEqual(['2026-09-19', '2026-09-20']);
    });

    it('lördag kväll → fortfarande idag + imorgon', () => {
        at('2026-09-12T22:00:00+02:00');
        expect(periodKeys('weekend')).toEqual(['2026-09-12', '2026-09-13']);
    });

    it('svensk tid, inte UTC: fredag 23:30 UTC är redan lördag i Sverige', () => {
        at('2026-09-11T23:30:00Z'); // = lördag 01:30 svensk sommartid
        expect(periodKeys('weekend')).toEqual(['2026-09-12', '2026-09-13']);
    });

    it('chippet ligger mellan Imorgon och I veckan', () => {
        expect(PERIODS.map(p => p.key)).toEqual(['all', 'today', 'tomorrow', 'weekend', 'week']);
    });
});

// #398 (Josef 8/12): ETT dagchip - Idag fram till kl 20, sedan Imorgon.
describe('heroPeriods', () => {
    afterEach(() => { vi.useRealTimers(); });
    const keys = (now: Date | null) => heroPeriods(now).map(p => p.key);

    it('dagtid: Alla, Idag, I helgen, I veckan', () => {
        expect(keys(new Date('2026-12-08T19:59:00+01:00'))).toEqual(['all', 'today', 'weekend', 'week']);
    });

    it('från kl 20: Imorgon i stället för Idag', () => {
        expect(keys(new Date('2026-12-08T20:00:00+01:00'))).toEqual(['all', 'tomorrow', 'weekend', 'week']);
        expect(keys(new Date('2026-12-08T23:59:00+01:00'))).toEqual(['all', 'tomorrow', 'weekend', 'week']);
    });

    it('efter midnatt är det Idag igen', () => {
        expect(keys(new Date('2026-12-09T00:05:00+01:00'))).toEqual(['all', 'today', 'weekend', 'week']);
    });

    it('före mount (null) alltid Idag, så serverns HTML är deterministisk', () => {
        expect(keys(null)).toEqual(['all', 'today', 'weekend', 'week']);
    });

    it('svensk tid, inte UTC: 19.30 UTC en vinterkväll är 20.30 i Sverige', () => {
        expect(isDayOver(new Date('2026-12-08T19:30:00Z'))).toBe(true);
        expect(isDayOver(new Date('2026-12-08T18:30:00Z'))).toBe(false);
    });

    it('etiketterna följer med', () => {
        expect(heroPeriods(new Date('2026-12-08T21:00:00+01:00'))[1].label).toBe('Imorgon');
        expect(heroPeriods(new Date('2026-12-08T09:00:00+01:00'))[1].label).toBe('Idag');
    });
});
