import { describe, it, expect } from 'vitest';
import { CLOUD_POOF_GROW, poofLook, puffHit, topCloudHit } from './cloudPoof';

// Klick på ett moln får det att pysa bort (#313, 1/12).
const W = 200;
const H = 100;
// En puff till vänster i spriten.
const LEFT: ReadonlyArray<readonly [number, number, number]> = [[50, 50, 40]];

describe('poofLook', () => {
    it('börjar som molnet och slutar osynligt och lite större', () => {
        expect(poofLook(0)).toEqual({ alpha: 1, scale: 1 });
        const end = poofLook(1);
        expect(end.alpha).toBe(0);
        expect(end.scale).toBeCloseTo(1 + CLOUD_POOF_GROW);
    });

    it('tonar ut och sväller hela vägen, aldrig tillbaka', () => {
        let prev = poofLook(0);
        for (let t = 0.1; t <= 1.0001; t += 0.1) {
            const cur = poofLook(t);
            expect(cur.alpha).toBeLessThanOrEqual(prev.alpha);
            expect(cur.scale).toBeGreaterThanOrEqual(prev.scale);
            prev = cur;
        }
    });

    it('klampar utanför 0-1 och tål trasiga värden', () => {
        expect(poofLook(-1)).toEqual(poofLook(0));
        expect(poofLook(5)).toEqual(poofLook(1));
        expect(poofLook(NaN).alpha).toBe(0);
    });
});

describe('puffHit', () => {
    const stamp = { x: 100, y: 100, w: W, h: H, mirror: false };

    it('träffar puffens kärna', () => {
        expect(puffHit(LEFT, W, H, stamp, 150, 150)).toBe(true);
    });

    it('missar luckan bredvid puffen, fast den är inne i rutan', () => {
        expect(puffHit(LEFT, W, H, stamp, 260, 150)).toBe(false);
    });

    it('räknar bara kärnan, inte den genomskinliga kanten', () => {
        // 38 px från mitten: innanför radien 40 men utanför kärnan 34.
        expect(puffHit(LEFT, W, H, stamp, 188, 150)).toBe(false);
        expect(puffHit(LEFT, W, H, stamp, 180, 150)).toBe(true);
    });

    it('följer skalan när molnet är ritat större', () => {
        const big = { x: 0, y: 0, w: W * 2, h: H * 2, mirror: false };
        expect(puffHit(LEFT, W, H, big, 100, 100)).toBe(true);
        // 60 px från mitten: utanför kärnan i spritens mått, innanför i den ritade.
        expect(puffHit(LEFT, W, H, big, 160, 100)).toBe(true);
        expect(puffHit(LEFT, W, H, big, 300, 100)).toBe(false);
    });

    it('speglar puffarna när spriten är spegelvänd', () => {
        const mirrored = { ...stamp, mirror: true };
        expect(puffHit(LEFT, W, H, mirrored, 150, 150)).toBe(false);
        expect(puffHit(LEFT, W, H, mirrored, 250, 150)).toBe(true);
    });

    it('träffar inget i en tom eller trasig ruta', () => {
        expect(puffHit(LEFT, W, H, { ...stamp, w: 0 }, 150, 150)).toBe(false);
        expect(puffHit(LEFT, W, H, { ...stamp, h: NaN }, 150, 150)).toBe(false);
        expect(puffHit([], W, H, stamp, 150, 150)).toBe(false);
    });
});

describe('topCloudHit', () => {
    const at = (id: string, x: number) => ({ id, x, y: 0, w: W, h: H, mirror: false, puffs: LEFT });

    it('väljer det som ritades sist när två moln ligger på varandra', () => {
        const hit = topCloudHit([at('under', 0), at('over', 0)], W, H, 50, 50);
        expect(hit?.id).toBe('over');
    });

    it('väljer det moln vars puff faktiskt ligger under punkten', () => {
        const hit = topCloudHit([at('a', 0), at('b', 300)], W, H, 50, 50);
        expect(hit?.id).toBe('a');
    });

    it('ger null när inget moln är under punkten', () => {
        expect(topCloudHit([at('a', 0)], W, H, 190, 50)).toBeNull();
        expect(topCloudHit([], W, H, 50, 50)).toBeNull();
    });
});
