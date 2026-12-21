import { describe, expect, it } from 'vitest';
import { loggskyltNamnRader, namnOrd, uppskattadBredd } from './loggskyltNamn';

const STEG = [10, 9, 8, 7];
const BREDD = 42;
const HÖJD = 29;

describe('namnet på loggskyltens tavla (#333)', () => {
    it('ett kort namn står på en rad i största storleken', () => {
        expect(loggskyltNamnRader('Kaféet', BREDD, STEG)).toEqual({ storlek: 10, rader: ['Kaféet'] });
    });

    it('ett längre namn bryts på fler rader och krymper tills det ryms, utan att kapas', () => {
        const { storlek, rader } = loggskyltNamnRader('Vill du synas på kartan?', BREDD, STEG);
        expect(rader.length).toBeGreaterThan(1);
        expect(rader.length).toBeLessThanOrEqual(3);
        expect(rader.join(' ')).toBe('Vill du synas på kartan?');
        expect(rader.every(r => uppskattadBredd(r, storlek) <= BREDD)).toBe(true);
    });

    it('ryms det inte ens i minsta storleken kortas det med en ellips', () => {
        const { storlek, rader } = loggskyltNamnRader('Föreningen för kultur och fritid i Växjö kommun', BREDD, STEG);
        expect(storlek).toBe(7);
        expect(rader).toHaveLength(3);
        expect(rader[2].endsWith('…')).toBe(true);
    });

    it('husskyltarnas serie kapas aldrig', () => {
        for (const namn of ['Vill du synas på kartan?', 'Eller kanske här?', 'Din skylt här 99 kr/mån', 'Din skylt här?']) {
            const { storlek, rader } = loggskyltNamnRader(namn, BREDD, STEG, 3, HÖJD);
            expect(rader.join(' ')).toBe(namn);
            expect(rader.length * storlek * 1.15).toBeLessThanOrEqual(HÖJD);
        }
    });

    it('priset hålls ihop', () => {
        expect(namnOrd('Din skylt här 99 kr/mån')).toEqual(['Din', 'skylt', 'här', '99 kr/mån']);
        expect(namnOrd('Bar 99 Luftballonger')).toEqual(['Bar', '99', 'Luftballonger']);
        const { rader } = loggskyltNamnRader('Din skylt här 99 kr/mån', BREDD, STEG, 3, HÖJD);
        expect(rader.some(r => r.endsWith('99 kr/mån'))).toBe(true);
    });

    it('bredare tecken tar mer plats', () => {
        expect(uppskattadBredd('MMM', 10)).toBeGreaterThan(uppskattadBredd('iii', 10));
    });
});
