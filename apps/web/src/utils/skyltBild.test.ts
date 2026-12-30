import { describe, expect, it } from 'vitest';
import { skyltBildMatt, SKYLT_BILD_STEG, synligRuta } from './skyltBild';

describe('nedskalningen av skyltens bild (#466)', () => {
    it('längsta sidan blir högst taket', () => {
        expect(skyltBildMatt(2000, 1000, 512)).toEqual({ bredd: 512, hojd: 256 });
        expect(skyltBildMatt(300, 1200, 512)).toEqual({ bredd: 128, hojd: 512 });
    });

    it('en liten bild skalas aldrig upp', () => {
        expect(skyltBildMatt(120, 80, 512)).toEqual({ bredd: 120, hojd: 80 });
    });

    it('en trasig bild ger noll', () => {
        expect(skyltBildMatt(0, 100)).toEqual({ bredd: 0, hojd: 0 });
        expect(skyltBildMatt(NaN, 100)).toEqual({ bredd: 0, hojd: 0 });
    });

    it('stegen går nedåt från taket', () => {
        expect([...SKYLT_BILD_STEG]).toEqual([...SKYLT_BILD_STEG].sort((a, b) => b - a));
        expect(SKYLT_BILD_STEG[0]).toBe(512);
    });
});

describe('den synliga delen av bilden (#504)', () => {
    /** 5 x 4 pixlar, synliga där tecknet är x. */
    const bild = (rader: string[]) => rader.join('').split('').flatMap(t => [0, 0, 0, t === 'x' ? 255 : 0]);
    it('skär bort tom luft runt om och ser genomskinligheten', () => {
        expect(synligRuta(bild(['.....', '..x..', '.xx..', '.....']), 5, 4)).toEqual({ x: 1, y: 1, bredd: 2, hojd: 2, genomskinlig: true });
    });
    it('ett foto är hela rutan, en tom bild ingen', () => {
        expect(synligRuta(bild(['xxxxx', 'xxxxx']), 5, 2)).toEqual({ x: 0, y: 0, bredd: 5, hojd: 2, genomskinlig: false });
        expect(synligRuta(bild(['.....']), 5, 1)).toBeNull();
    });
});
