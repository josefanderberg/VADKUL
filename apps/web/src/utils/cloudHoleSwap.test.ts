import { describe, it, expect } from 'vitest';
import { planHoleSwap, sameHoleKeys, CLOUD_HOLE_STEP_MS } from './cloudHoleSwap';

// Molnhålet byts en och en där man klickar eller håller (#309, 1/12).
const never = () => false;

describe('planHoleSwap', () => {
    it('släcker en och tänder en i varje steg', () => {
        const plan = planHoleSwap(['a', 'b'], ['x', 'y'], never);
        expect(plan.immediateAdd).toEqual([]);
        expect(plan.immediateRemove).toEqual([]);
        expect(plan.steps).toEqual([
            { remove: 'b', add: 'x' },
            { remove: 'a', add: 'y' },
        ]);
    });

    it('tänder det nya hålet närmast först och släcker det förra baklänges', () => {
        const plan = planHoleSwap(['a1', 'a2', 'a3'], ['n1', 'n2', 'n3'], never);
        expect(plan.steps.map(s => s.add)).toEqual(['n1', 'n2', 'n3']);
        expect(plan.steps.map(s => s.remove)).toEqual(['a3', 'a2', 'a1']);
    });

    it('fortsätter tills båda sidorna är klara när antalen skiljer', () => {
        const plan = planHoleSwap(['a'], ['x', 'y', 'z'], never);
        expect(plan.steps).toEqual([
            { remove: 'a', add: 'x' },
            { remove: null, add: 'y' },
            { remove: null, add: 'z' },
        ]);
        const tomt = planHoleSwap(['a', 'b'], [], never);
        expect(tomt.steps).toEqual([
            { remove: 'b', add: null },
            { remove: 'a', add: null },
        ]);
    });

    it('rör inte brickor som finns i båda hålen', () => {
        const plan = planHoleSwap(['a', 'delad'], ['delad', 'x'], never);
        expect(plan.steps).toEqual([{ remove: 'a', add: 'x' }]);
    });

    it('flyttar brickor som är tända ändå direkt, utan att äta ett steg', () => {
        const seed = new Set(['seed-ny', 'seed-gammal']);
        const plan = planHoleSwap(['a', 'seed-gammal'], ['seed-ny', 'x'], k => seed.has(k));
        expect(plan.immediateAdd).toEqual(['seed-ny']);
        expect(plan.immediateRemove).toEqual(['seed-gammal']);
        expect(plan.steps).toEqual([{ remove: 'a', add: 'x' }]);
    });

    it('samma hål igen ger inga steg', () => {
        const plan = planHoleSwap(['a', 'b'], ['a', 'b'], never);
        expect(plan.steps).toEqual([]);
    });

    it('tio brickor byts på under en halv sekund', () => {
        const old = Array.from({ length: 10 }, (_, i) => `g${i}`);
        const ny = Array.from({ length: 10 }, (_, i) => `n${i}`);
        const plan = planHoleSwap(old, ny, never);
        expect(plan.steps).toHaveLength(10);
        // Första steget går direkt, resten med CLOUD_HOLE_STEP_MS emellan.
        expect((plan.steps.length - 1) * CLOUD_HOLE_STEP_MS).toBeLessThan(500);
    });
});

describe('sameHoleKeys', () => {
    it('jämför ordning och innehåll', () => {
        expect(sameHoleKeys(['a', 'b'], ['a', 'b'])).toBe(true);
        expect(sameHoleKeys(['a', 'b'], ['b', 'a'])).toBe(false);
        expect(sameHoleKeys(['a'], ['a', 'b'])).toBe(false);
        expect(sameHoleKeys([], [])).toBe(true);
    });
});
