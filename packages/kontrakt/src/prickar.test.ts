import { describe, expect, it } from 'vitest';
import { PRICK_RADIE_STEG, PRICK_RING_STEG, prickRadie, prickRing } from './prickar';

function vid(steg: readonly (readonly [number, number])[], zoom: number): number {
    if (zoom <= steg[0][0]) return steg[0][1];
    for (let i = 1; i < steg.length; i++) {
        const [z0, v0] = steg[i - 1];
        const [z1, v1] = steg[i];
        if (zoom <= z1) return v0 + (v1 - v0) * (zoom - z0) / (z1 - z0);
    }
    return steg[steg.length - 1][1];
}
const tvars = (z: number) => 2 * (vid(PRICK_RADIE_STEG, z) + vid(PRICK_RING_STEG, z));

describe('prickarna (#487)', () => {
    it('krymper utåt och är som förut nära', () => {
        expect(tvars(4)).toBeLessThan(4.5);
        expect(tvars(10)).toBeCloseTo(7);
        expect(tvars(14)).toBeCloseTo(12);
        for (let z = 4; z < 14; z++) expect(tvars(z)).toBeLessThan(tvars(z + 1));
    });
    it('är giltiga kartuttryck med stigande zoom', () => {
        for (const u of [prickRadie(), prickRing()]) {
            expect(u.slice(0, 3)).toEqual(['interpolate', ['linear'], ['zoom']]);
            const zoomer = u.slice(3).filter((_, i) => i % 2 === 0) as number[];
            expect(zoomer).toEqual([...zoomer].sort((a, b) => a - b));
        }
    });
});
