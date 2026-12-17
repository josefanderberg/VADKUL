import { describe, expect, it } from 'vitest';
import { gickMedNotis, inbjudanNotis, notisTtl, nyaInbjudna, privatLänk, tidText, uidLista } from './privatInbjudan';

describe('nyaInbjudna', () => {
    it('ger bara de tillkomna, aldrig värden', () => {
        expect(nyaInbjudna(['a'], ['a', 'b', 'h', 'c'], 'h')).toEqual(['b', 'c']);
    });
    it('nytt event: alla inbjudna', () => {
        expect(nyaInbjudna(undefined, ['a', 'b'], 'h')).toEqual(['a', 'b']);
    });
    it('borttagna och skräp ger inga notiser', () => {
        expect(nyaInbjudna(['a', 'b'], ['a'], 'h')).toEqual([]);
        expect(nyaInbjudna(null, 'a', 'h')).toEqual([]);
        expect(uidLista(['a', '', 3, 'a'])).toEqual(['a']);
    });
});

describe('privatLänk', () => {
    it('är inbjudningslänken', () => {
        expect(privatLänk('Doc1', 'Kod')).toBe('/?privat=Doc1&k=Kod');
    });
    it('utan kod: kartan', () => {
        expect(privatLänk('Doc1', undefined)).toBe('/');
    });
});

describe('texterna', () => {
    it('svensk tid, även när funktionen kör i UTC', () => {
        // 17:30 UTC = 18:30 i Stockholm (vintertid).
        expect(tidText(new Date('2026-12-20T17:30:00Z'))).toBe('sön 20 dec. kl 18:30');
    });
    it('heldag utan klockslag', () => {
        expect(tidText(new Date('2026-12-19T23:00:00Z'))).toBe('sön 20 dec.');
    });
    it('inbjudan nämner värd, titel och tid', () => {
        const n = inbjudanNotis('Ida', 'Middag', new Date('2026-12-20T17:30:00Z'));
        expect(n.title).toBe('Du är bjuden!');
        expect(n.body).toBe('Ida bjuder in dig till Middag, sön 20 dec. kl 18:30.');
    });
    it('långa titlar kortas', () => {
        expect(inbjudanNotis('Ida', 'x'.repeat(200), null).body.length).toBeLessThan(120);
    });
    it('värden får veta vem som gick med', () => {
        expect(gickMedNotis('Kalle', 'Middag', 1).body).toBe('Kalle har gått med i Middag via länken.');
        expect(gickMedNotis(null, 'Middag', 3).body).toBe('3 personer har gått med i Middag via länken.');
    });
});

describe('notisTtl', () => {
    const nu = Date.parse('2026-12-17T12:00:00Z');
    it('fram till eventet', () => {
        expect(notisTtl(new Date(nu + 5 * 3600_000), nu)).toBe(5 * 3600);
    });
    it('minst en timme, högst en vecka', () => {
        expect(notisTtl(new Date(nu - 1000), nu)).toBe(3600);
        expect(notisTtl(new Date(nu + 30 * 24 * 3600_000), nu)).toBe(7 * 24 * 3600);
        expect(notisTtl(null, nu)).toBe(7 * 24 * 3600);
    });
});
