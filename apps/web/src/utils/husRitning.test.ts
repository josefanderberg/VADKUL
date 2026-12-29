import { describe, expect, it } from 'vitest';
import { PROVHUS } from '@vadkul/kontrakt';
import { ritaHus, skugga } from './husRitning';
import { kaklenKring, narmasteByggnader } from './byggnad';

const hus = PROVHUS.hyrtHus!;
describe('förhandsvisningen av huset', () => {
    it('ryms i rutan och slutar med taket', () => {
        const { ytor, ruta: [x, y, w, h] } = ritaHus(hus);
        for (const [px, py] of ytor.flatMap(v => v.punkter)) {
            expect(px >= x && px <= x + w && py >= y && py <= y + h).toBe(true);
        }
        expect(ytor.at(-1)!.punkter).toHaveLength(hus.ring.length / 2);
    });
    it('skuggar färgen', () => {
        expect(skugga('#ffffff', 0.5)).toBe('#808080');
        expect(skugga('#000000', 0.9)).toBe('#000000');
    });
});
describe('byggnaderna kring skylten', () => {
    it('närmast först, samma hus en gång, långt bort aldrig', () => {
        const borta = { hojd: 8, ring: hus.ring.map((v, i) => (i % 2 ? v + 0.01 : v)) };
        const granne = { hojd: 8, ring: hus.ring.map((v, i) => (i % 2 ? v : v + 0.0004)) };
        const r = narmasteByggnader([borta, granne, hus, { ...hus }], PROVHUS.lat, PROVHUS.lng);
        expect(r).toHaveLength(2);
        expect(r[0].avstand).toBe(0);
        expect(r[1].avstand).toBeGreaterThan(0);
    });
    it('hämtar högst fyra kakel', () => {
        const k = kaklenKring(PROVHUS.lat, PROVHUS.lng);
        expect(k.length).toBeGreaterThan(0);
        expect(k.length).toBeLessThanOrEqual(4);
    });
});
