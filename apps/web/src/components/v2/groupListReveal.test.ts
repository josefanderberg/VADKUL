import { describe, expect, it } from 'vitest';
import { GROUP_LIST_REVEAL_MARGIN_PX as M, revealScrollDelta } from './groupListReveal';

// Synlig yta: från rubrikernas underkant (100) till kortets nederkant (500).
const view = { top: 100, bottom: 500 };

describe('revealScrollDelta (#431)', () => {
    it('en rad som redan syns rullar inte kortet', () => {
        expect(revealScrollDelta({ top: 200, bottom: 264 }, view)).toBe(0);
        expect(revealScrollDelta({ top: 100 + M, bottom: 500 - M }, view)).toBe(0);
    });

    it('en rad under kortets nederkant rullas upp precis ovanför den', () => {
        // Raden 560-624 ska sluta på 500 - M.
        expect(revealScrollDelta({ top: 560, bottom: 624 }, view)).toBe(624 - (500 - M));
        // Delvis synlig längst ner.
        expect(revealScrollDelta({ top: 470, bottom: 534 }, view)).toBe(534 - (500 - M));
    });

    it('en rad under rubrikerna rullas ner precis under dem', () => {
        expect(revealScrollDelta({ top: 20, bottom: 84 }, view)).toBe(20 - (100 + M));
        expect(revealScrollDelta({ top: 90, bottom: 154 }, view)).toBe(90 - (100 + M));
    });

    it('en rad högre än ytan visar sin överkant', () => {
        // 300 px rad i en 400 px yta som börjar långt ner: överkanten vinner.
        const tall = { top: 400, bottom: 900 };
        expect(revealScrollDelta(tall, view)).toBe(400 - (100 + M));
    });

    it('ingen yta (kortet nere) rullar inte', () => {
        expect(revealScrollDelta({ top: 600, bottom: 664 }, { top: 500, bottom: 500 })).toBe(0);
    });
});
