import { describe, expect, it } from 'vitest';
import { inPeekCorridor, isHeadingToPeek, keepsPeek, PEEK_APEX_SLACK_PX, PEEK_BRIDGE_PAD_PX } from './v2MapHoverPeek';
import { BRICKA_CENTER_ABOVE_COORD, BRICKA_IMG_S, GL_ICON_SIZE_TOP, PHOTO_BRICKA_SCALE, brickaTopAboveCoordPx } from './v2MapBricka';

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

describe('korridoren till bubblan (#429 andra varvet)', () => {
    // Verkliga mått vid stadszoom: en vanlig bricka med spetsen på (200, 300)
    // och bubblan 6 px över brickans topp (HOVER_PEEK_GAP_PX i V2Map), 80 px bred.
    const zoom = 14;
    const tip = { x: 200, y: 300 };
    const bottom = tip.y - (brickaTopAboveCoordPx(zoom) + 6);
    const box = { left: 160, right: 240, top: bottom - 28, bottom };
    const body = {
        x: tip.x,
        mid: tip.y - BRICKA_CENTER_ABOVE_COORD * GL_ICON_SIZE_TOP,
        halfW: (BRICKA_IMG_S * Math.SQRT2 / 2) * GL_ICON_SIZE_TOP,
    };
    // Senast på brickan: övre halvan, strax ovanför kroppens mitt.
    const last = { x: 200, y: tip.y - 40 };
    // Ett snett tag åt vänster på brickans övre halva - där en granne med
    // närmare mitt tar hovern (träffytorna, 34 px runt varje kropp, överlappar).
    const drift = { x: 180, y: tip.y - 42 };

    it('felet: ett snett tag på brickans övre halva låg utanför triangeln', () => {
        expect(isHeadingToPeek(drift, last, box)).toBe(false);
        expect(keepsPeek(drift, last, box, body)).toBe(true);
    });

    it('hela vägen från brickans övre halva upp till bubblan står den kvar', () => {
        for (const y of [body.mid, body.mid - 10, tip.y - 62, bottom + 3, bottom - 5]) {
            expect(keepsPeek({ x: 200, y }, last, box, body)).toBe(true);
        }
        // Snett från brickans högra kant till bubblans vänstra hörn.
        for (let t = 0; t <= 1; t += 0.25) {
            const x = (body.x + body.halfW) + t * (box.left - (body.x + body.halfW));
            const y = body.mid + t * (box.bottom - body.mid);
            expect(keepsPeek({ x, y }, last, box, body)).toBe(true);
        }
    });

    it('sidledes utanför bubblan och brickan följer hovern grannen', () => {
        const right = Math.max(box.right, body.x + body.halfW) + PEEK_BRIDGE_PAD_PX;
        expect(inPeekCorridor({ x: right + 1, y: body.mid - 5 }, box, body)).toBe(false);
        expect(keepsPeek({ x: right + 20, y: body.mid - 5 }, last, box, body)).toBe(false);
    });

    it('under kroppens mitt gäller vanlig hover', () => {
        expect(inPeekCorridor({ x: 200, y: body.mid + 1 }, box, body)).toBe(false);
        expect(keepsPeek({ x: 200, y: tip.y - 5 }, last, box, body)).toBe(false);
    });

    it('bildbrickan är bredare än bubblan: korridoren följer brickan', () => {
        const k = GL_ICON_SIZE_TOP * PHOTO_BRICKA_SCALE;
        const bigBottom = tip.y - (brickaTopAboveCoordPx(zoom, true) + 6);
        const bigBox = { left: 160, right: 240, top: bigBottom - 28, bottom: bigBottom };
        const big = { x: tip.x, mid: tip.y - BRICKA_CENTER_ABOVE_COORD * k, halfW: (BRICKA_IMG_S * Math.SQRT2 / 2) * k };
        expect(big.halfW).toBeGreaterThan(60);
        expect(inPeekCorridor({ x: tip.x + big.halfW + PEEK_BRIDGE_PAD_PX - 1, y: big.mid - 20 }, bigBox, big)).toBe(true);
        expect(inPeekCorridor({ x: tip.x + big.halfW + PEEK_BRIDGE_PAD_PX + 1, y: big.mid - 20 }, bigBox, big)).toBe(false);
    });

    it('utan brickans mått gäller bara triangeln, som förut', () => {
        expect(keepsPeek({ x: 200, y: 150 }, apex, { left: 140, right: 260, top: 72, bottom: 100 }, null)).toBe(true);
        expect(keepsPeek(drift, last, box, null)).toBe(false);
    });
});
