import { describe, expect, it } from 'vitest';
import { loggskyltNamnRader, uppskattadBredd } from './loggskyltNamn';

const STEG = [10, 9, 8, 7];
const BREDD = 42;

describe('namnet på loggskyltens tavla (#333)', () => {
    it('ett kort namn står på en rad i största storleken', () => {
        expect(loggskyltNamnRader('Kaféet', BREDD, STEG)).toEqual({ storlek: 10, rader: ['Kaféet'] });
    });

    it('ett längre namn bryts på två rader och krymper tills det ryms', () => {
        const { storlek, rader } = loggskyltNamnRader('Vill du synas här?', BREDD, STEG);
        expect(rader.length).toBe(2);
        expect(rader.join(' ')).toBe('Vill du synas här?');
        expect(rader.every(r => uppskattadBredd(r, storlek) <= BREDD)).toBe(true);
    });

    it('ryms det inte ens i minsta storleken kortas det med en ellips', () => {
        const { storlek, rader } = loggskyltNamnRader('Föreningen för kultur och fritid i Växjö kommun', BREDD, STEG);
        expect(storlek).toBe(7);
        expect(rader).toHaveLength(2);
        expect(rader[1].endsWith('…')).toBe(true);
    });

    it('bredare tecken tar mer plats', () => {
        expect(uppskattadBredd('MMM', 10)).toBeGreaterThan(uppskattadBredd('iii', 10));
    });
});
