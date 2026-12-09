import { describe, expect, it } from 'vitest';
import { isHeadingToPeek, PEEK_APEX_SLACK_PX, PEEK_BRIDGE_PAD_PX } from './v2MapHoverPeek';

// Bubblan: 120 px bred, centrerad på x = 200, nederkanten på y = 100.
// Pekaren lämnade brickan på (200, 170).
const box = { left: 140, right: 260, top: 72, bottom: 100 };
const apex = { x: 200, y: 170 };

describe('isHeadingToPeek (#429)', () => {
    it('rakt upp från brickan till bubblan är på väg dit', () => {
        for (const y of [168, 150, 130, 110, 101]) {
            expect(isHeadingToPeek({ x: 200, y }, apex, box)).toBe(true);
        }
    });

    it('snett upp mot bubblans ytterhörn är på väg dit', () => {
        // Halvvägs mot vänstra resp. högra hörnet.
        expect(isHeadingToPeek({ x: 170, y: 135 }, apex, box)).toBe(true);
        expect(isHeadingToPeek({ x: 230, y: 135 }, apex, box)).toBe(true);
        // Nästan framme vid hörnen.
        expect(isHeadingToPeek({ x: 145, y: 108 }, apex, box)).toBe(true);
        expect(isHeadingToPeek({ x: 255, y: 108 }, apex, box)).toBe(true);
    });

    it('sidledes i brickans höjd är inte på väg dit (hovern följer grannen)', () => {
        expect(isHeadingToPeek({ x: 230, y: 170 }, apex, box)).toBe(false);
        expect(isHeadingToPeek({ x: 170, y: 168 }, apex, box)).toBe(false);
    });

    it('nedåt är inte på väg dit, utom inom darrmarginalen', () => {
        expect(isHeadingToPeek({ x: 200, y: 170 + PEEK_APEX_SLACK_PX + 1 }, apex, box)).toBe(false);
        expect(isHeadingToPeek({ x: 200, y: 200 }, apex, box)).toBe(false);
        expect(isHeadingToPeek({ x: 200, y: 172 }, apex, box)).toBe(true);
    });

    it('långt utanför triangeln på bubblans höjd är inte på väg dit', () => {
        expect(isHeadingToPeek({ x: 100, y: 120 }, apex, box)).toBe(false);
        expect(isHeadingToPeek({ x: 300, y: 120 }, apex, box)).toBe(false);
    });

    it('precis runt själva bubblan räknas som framme', () => {
        expect(isHeadingToPeek({ x: box.left - PEEK_BRIDGE_PAD_PX + 1, y: 85 }, apex, box)).toBe(true);
        expect(isHeadingToPeek({ x: box.right + PEEK_BRIDGE_PAD_PX - 1, y: 85 }, apex, box)).toBe(true);
        expect(isHeadingToPeek({ x: 200, y: box.top - PEEK_BRIDGE_PAD_PX + 1 }, apex, box)).toBe(true);
        expect(isHeadingToPeek({ x: box.right + PEEK_BRIDGE_PAD_PX + 5, y: 85 }, apex, box)).toBe(false);
    });

    it('en spets ovanför bubblan ger ingen triangel, bara bubblans egen ruta', () => {
        const high = { x: 200, y: 60 };
        expect(isHeadingToPeek({ x: 200, y: 130 }, high, box)).toBe(false);
        expect(isHeadingToPeek({ x: 200, y: 90 }, high, box)).toBe(true);
    });
});
