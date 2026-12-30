import { describe, expect, it, vi } from 'vitest';
import { skapaEgenSkyltFraga } from './egenSkylt';

const konto = (uid: string, isAnonymous = false) => async () => ({ uid, isAnonymous });

describe('egen skylt (#491)', () => {
    it('frågar aldrig för utloggade eller anonyma', async () => {
        const fraga = vi.fn(async () => ({ minEgen: true }));
        expect(await skapaEgenSkyltFraga(async () => null, fraga)('1')).toBe(false);
        expect(await skapaEgenSkyltFraga(konto('u', true), fraga)('1')).toBe(false);
        expect(fraga).not.toHaveBeenCalled();
    });
    it('frågar en gång per skylt och konto', async () => {
        let uid = 'u1';
        const fraga = vi.fn(async (id: string) => ({ minEgen: id === '1' && uid === 'u1' }));
        const arEgen = skapaEgenSkyltFraga(async () => ({ uid, isAnonymous: false }), fraga);
        expect([await arEgen('1'), await arEgen('1'), await arEgen('2')]).toEqual([true, true, false]);
        expect(fraga).toHaveBeenCalledTimes(2);
        uid = 'u2';
        expect(await arEgen('1')).toBe(false);
    });
    it('ett fel ger ingen knapp, och nästa tryck frågar igen', async () => {
        const fraga = vi.fn().mockRejectedValueOnce(new Error('nät')).mockResolvedValue({ minEgen: true });
        const arEgen = skapaEgenSkyltFraga(konto('u'), fraga);
        expect(await arEgen('1')).toBe(false);
        expect(await arEgen('1')).toBe(true);
    });
});
