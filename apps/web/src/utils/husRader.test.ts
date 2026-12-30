import { describe, expect, it } from 'vitest';
import { lasVaror } from '@vadkul/kontrakt';
import { antal, ifyllda, lasRader, nyRad, radAv, tillVaror } from './husRader';

describe('erbjudandenas formulär (#494)', () => {
    it('ett sparat erbjudande blir samma igen, även med noll kvar', () => {
        const varor = [
            { id: 'abcd', namn: 'Mugg', text: 'Bara nu', prisKr: 249, kvar: 0, lank: 'https://butik.se/mugg' },
            { id: 'abce', namn: 'Klippning', knapp: 'boka' as const },
        ];
        expect(lasVaror(tillVaror(varor.map(radAv)))).toEqual({ ok: true, varor });
    });
    it('läser pris och antal som man skriver dem, och nekar annat', () => {
        const rad = { ...nyRad(), namn: 'Mugg', pris: '1 250 kr', kvar: ' 4 ' };
        const svar = lasVaror(tillVaror([rad]));
        expect(svar.ok && svar.varor[0]).toMatchObject({ prisKr: 1250, kvar: 4 });
        expect(lasVaror(tillVaror([{ ...rad, kvar: 'några' }])).ok).toBe(false);
        expect([antal('4'), antal(''), antal('-1'), antal('4,5')]).toEqual([4, null, null, null]);
    });
    it('hoppar över den tomma raden men inte en halvt ifylld', () => {
        expect(ifyllda([nyRad(), { ...nyRad(), pris: '10' }])).toHaveLength(1);
        const medBild = nyRad();
        expect(ifyllda([medBild, nyRad()], { [medBild.id]: 'data:' })).toEqual([medBild]);
    });
    it('utkastet överlever en omladdning, och skräp faller bort', () => {
        const rad = { ...nyRad(), namn: 'Mugg', kvar: '4' };
        expect(lasRader(JSON.parse(JSON.stringify([rad, null, { namn: 'x' }])))).toEqual([rad]);
        expect(lasRader('x')).toEqual([]);
    });
});
