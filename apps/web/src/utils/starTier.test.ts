import { describe, expect, it } from 'vitest';
import {
    groupStarTier, starPoints, starSvgHtml, STAR_INNER_RATIO, STAR_PATH_D, STAR_TIER_COLORS, type StarTier,
} from './starTier';

describe('starPoints', () => {
    it('tio punkter, första udden rakt upp', () => {
        const pts = starPoints(10);
        expect(pts).toHaveLength(10);
        expect(pts[0][0]).toBeCloseTo(0);
        expect(pts[0][1]).toBeCloseTo(-10);
    });
    it('växlar mellan yttre och inre radie', () => {
        const pts = starPoints(10);
        pts.forEach(([x, y], i) => {
            expect(Math.hypot(x, y)).toBeCloseTo(i % 2 === 0 ? 10 : 10 * STAR_INNER_RATIO);
        });
    });
    it('är spegelsymmetrisk kring lodlinjen', () => {
        const pts = starPoints(1);
        for (let i = 1; i < 10; i++) {
            expect(pts[i][0]).toBeCloseTo(-pts[10 - i][0]);
            expect(pts[i][1]).toBeCloseTo(pts[10 - i][1]);
        }
    });
});

describe('STAR_PATH_D', () => {
    it('är en sluten path med tio hörn inom enhetscirkeln', () => {
        expect(STAR_PATH_D.startsWith('M')).toBe(true);
        expect(STAR_PATH_D.endsWith('Z')).toBe(true);
        expect(STAR_PATH_D.match(/[ML]/g)).toHaveLength(10);
        const tal = STAR_PATH_D.match(/-?\d+\.\d+/g)!.map(Number);
        expect(Math.max(...tal.map(Math.abs))).toBeLessThanOrEqual(1);
    });
});

describe('groupStarTier', () => {
    type E = { id: string; starTier?: StarTier; past?: boolean };
    const live = (e: E) => !e.past;

    it('högsta nivån bland gruppens kommande event', () => {
        const group: E[] = [{ id: 'a', starTier: 'bronze' }, { id: 'b' }, { id: 'c', starTier: 'silver' }];
        expect(groupStarTier(group, live)).toBe('silver');
        expect(groupStarTier(group.slice(0, 2), live)).toBe('bronze');
    });
    it('passerade event räknas inte', () => {
        const group: E[] = [{ id: 'a', starTier: 'silver', past: true }, { id: 'b', starTier: 'bronze' }];
        expect(groupStarTier(group, live)).toBe('bronze');
        expect(groupStarTier([group[0]], live)).toBeUndefined();
    });
    it('ingen nivå i gruppen = ingen stjärna', () => {
        expect(groupStarTier([{ id: 'a' }], live)).toBeUndefined();
        expect(groupStarTier([], live)).toBeUndefined();
    });
});

describe('starSvgHtml', () => {
    it('bär nivåns färger och måttet', () => {
        for (const tier of ['silver', 'bronze'] as const) {
            const html = starSvgHtml(tier, 16);
            expect(html).toContain(`fill="${STAR_TIER_COLORS[tier].mid}"`);
            expect(html).toContain(`stroke="${STAR_TIER_COLORS[tier].edge}"`);
            expect(html).toContain('width="16"');
            expect(html).toContain(STAR_PATH_D);
        }
    });
});
