import { describe, expect, it } from 'vitest';
import { insideScreenFrame } from './revealScreenFrame';
import { REVEAL_EDGE_INSET } from './revealSpread';

describe('insideScreenFrame (#412, kantramen på den lutande kartan)', () => {
    const view = { width: 1200, height: 800 };

    it('tänds ända upp till ramen vid överkanten, inte längre', () => {
        expect(insideScreenFrame({ x: 600, y: REVEAL_EDGE_INSET.top }, view, REVEAL_EDGE_INSET)).toBe(true);
        expect(insideScreenFrame({ x: 600, y: REVEAL_EDGE_INSET.top - 1 }, view, REVEAL_EDGE_INSET)).toBe(false);
    });

    it('sidorna och nederkanten följer samma ram', () => {
        expect(insideScreenFrame({ x: REVEAL_EDGE_INSET.left - 1, y: 400 }, view, REVEAL_EDGE_INSET)).toBe(false);
        expect(insideScreenFrame({ x: view.width - REVEAL_EDGE_INSET.right + 1, y: 400 }, view, REVEAL_EDGE_INSET)).toBe(false);
        expect(insideScreenFrame({ x: 600, y: view.height - REVEAL_EDGE_INSET.bottom }, view, REVEAL_EDGE_INSET)).toBe(true);
        expect(insideScreenFrame({ x: 600, y: view.height + 40 }, view, REVEAL_EDGE_INSET)).toBe(false);
    });

    it('en punkt bakom horisonten (ogiltig projektion) tänds aldrig', () => {
        expect(insideScreenFrame({ x: NaN, y: 100 }, view, REVEAL_EDGE_INSET)).toBe(false);
        expect(insideScreenFrame({ x: 600, y: Infinity }, view, REVEAL_EDGE_INSET)).toBe(false);
    });
});
