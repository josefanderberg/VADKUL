import { describe, expect, it } from 'vitest';
import { dayPillLabel, weekPillLabel } from './dayPill';

// Onsdag 9 december 2026.
const TODAY = new Date(2026, 11, 9, 20, 30);

describe('dayPillLabel', () => {
    it('idag och imorgon med ord', () => {
        expect(dayPillLabel(0, TODAY)).toBe('Idag');
        expect(dayPillLabel(1, TODAY)).toBe('Imorgon');
    });

    it('veckodagen inom en vecka', () => {
        expect(dayPillLabel(2, TODAY)).toBe('Fredag');
        expect(dayPillLabel(3, TODAY)).toBe('Lördag');
        expect(dayPillLabel(6, TODAY)).toBe('Tisdag');
    });

    it('datumet längre fram, även över årsskiftet', () => {
        expect(dayPillLabel(7, TODAY)).toBe('16 dec');
        expect(dayPillLabel(24, TODAY)).toBe('2 jan');
    });

    it('bakåt bottnar på idag', () => {
        expect(dayPillLabel(-1, TODAY)).toBe('Idag');
    });
});

describe('weekPillLabel', () => {
    it('veckan från idag', () => {
        expect(weekPillLabel(0, 7, TODAY)).toBe('Veckan');
    });

    it('spannet när fönstret börjar senare', () => {
        expect(weekPillLabel(3, 7, TODAY)).toBe('12-18 dec');
    });

    it('över ett månadsskifte står båda månaderna', () => {
        expect(weekPillLabel(20, 7, TODAY)).toBe('29 dec-4 jan');
    });

    it('andra längder än sju dagar visar spannet även från idag', () => {
        expect(weekPillLabel(0, 10, TODAY)).toBe('9-18 dec');
    });
});
