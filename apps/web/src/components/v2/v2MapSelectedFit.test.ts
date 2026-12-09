import { describe, expect, it } from 'vitest';
import { SELECTED_PIN_EXTENT, selectedPinNudge, type PinExtent } from './v2MapSelectedFit';
import { SELECTED_MARKER_SCALE } from './v2MapBricka';
import { PHOTO_GROW } from './v2MapSelectedInfo';

const AREA = { left: 8, top: 76, right: 392, bottom: 460 };
const EXT: PinExtent = { up: 160, half: 80, down: 60, infoHalf: 95 };

describe('selectedPinNudge (#409)', () => {
    it('får brickan plats står kartan still', () => {
        expect(selectedPinNudge({ x: 200, y: 300 }, AREA, EXT)).toEqual({ dx: 0, dy: 0 });
    });

    it('nära överkanten: brickan flyttas ner precis så mycket att toppen syns', () => {
        // Spetsen syns (y 150), men toppen står på -10.
        expect(selectedPinNudge({ x: 200, y: 150 }, AREA, EXT)).toEqual({ dx: 0, dy: 76 - (150 - 160) });
    });

    it('nära sidan: kortets bredd räknas, flyttas in från kanten', () => {
        expect(selectedPinNudge({ x: 30, y: 300 }, AREA, EXT)).toEqual({ dx: 8 - (30 - 95), dy: 0 });
        expect(selectedPinNudge({ x: 380, y: 300 }, AREA, EXT)).toEqual({ dx: 392 - (380 + 95), dy: 0 });
    });

    it('nära eventkortet: kortet under spetsen lyfts upp över det', () => {
        expect(selectedPinNudge({ x: 200, y: 440 }, AREA, EXT)).toEqual({ dx: 0, dy: 460 - (440 + 60) });
    });

    it('ett par px ifrån: inget ryck', () => {
        expect(selectedPinNudge({ x: 200, y: 76 + 160 - 2 }, AREA, EXT)).toEqual({ dx: 0, dy: 0 });
    });

    it('för låg yta: toppen av brickan visas', () => {
        const low = { left: 8, top: 76, right: 392, bottom: 250 };
        expect(selectedPinNudge({ x: 200, y: 200 }, low, EXT)).toEqual({ dx: 0, dy: 76 - (200 - 160) });
    });

    it('utsträckningen följer den valda brickans storlek', () => {
        expect(SELECTED_PIN_EXTENT.up).toBeCloseTo(58 * SELECTED_MARKER_SCALE * PHOTO_GROW, 6);
        expect(SELECTED_PIN_EXTENT.up).toBeGreaterThan(150);
        expect(SELECTED_PIN_EXTENT.half).toBeLessThan(SELECTED_PIN_EXTENT.infoHalf);
    });
});
