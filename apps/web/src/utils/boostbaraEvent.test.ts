import { describe, expect, it } from 'vitest';
import { boostbaraEvent } from './boostbaraEvent';

const nu = new Date(2026, 11, 30, 15);
const stamp = (d: Date) => ({ toDate: () => d });

describe('boostbara event (#492)', () => {
    it('visar det som inte varit, närmast först, och serier som pågår', () => {
        const ut = boostbaraEvent([
            { id: 'sen', title: 'Konsert', time: stamp(new Date(2027, 0, 9)) },
            { id: 'igar', title: 'Quiz', time: stamp(new Date(2026, 11, 29)) },
            { id: 'idag', title: 'Loppis', time: stamp(new Date(2026, 11, 30, 10)) },
            { id: 'serie', title: 'Klubb', time: stamp(new Date(2026, 5, 1)), repeatWeekly: true },
            { id: 'dagar', title: 'Marknad', time: stamp(new Date(2026, 11, 28)), repeatDays: 5 },
        ], nu);
        expect(ut.map(e => e.id)).toEqual(['serie', 'dagar', 'idag', 'sen']);
    });
    it('hoppar över gömda och trasiga, och visar bara en boost som gäller', () => {
        const time = stamp(new Date(2027, 0, 1));
        const ut = boostbaraEvent([
            { id: 'a', title: '', time }, { id: 'b', title: 'X', time: null }, { id: 'c', title: 'X', time, hidden: true },
            { id: 'd', title: 'X', time, featuredUntil: stamp(new Date(2026, 11, 1)) },
            { id: 'e', title: 'X', time, featuredUntil: stamp(new Date(2027, 0, 3)) },
        ], nu);
        expect(ut.map(e => [e.id, !!e.boostadTill])).toEqual([['d', false], ['e', true]]);
    });
});
