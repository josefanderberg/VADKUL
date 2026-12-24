import { describe, expect, it } from 'vitest';
import {
    SAMTYCKE_GILTIGT_MS, SAMTYCKE_VERSION, arStatistikKaka, kakDomaner, samtyckeText, tolkaSamtycke,
} from './samtycke';

const NU = Date.UTC(2026, 11, 24);

describe('tolkaSamtycke', () => {
    it('läser tillbaka ett sparat svar', () => {
        expect(tolkaSamtycke(samtyckeText('ja', NU), NU)).toBe('ja');
        expect(tolkaSamtycke(samtyckeText('nej', NU), NU)).toBe('nej');
    });
    it('inget svar, skräp och okända värden är aldrig ett ja', () => {
        for (const raw of [null, '', 'ja', '{', 'null', '{"svar":"ja"}',
            JSON.stringify({ version: SAMTYCKE_VERSION, svar: 'kanske', tid: NU })]) {
            expect(tolkaSamtycke(raw, NU)).toBeNull();
        }
    });
    it('frågar igen efter ett år och när versionen höjts', () => {
        const ja = samtyckeText('ja', NU);
        expect(tolkaSamtycke(ja, NU + SAMTYCKE_GILTIGT_MS)).toBe('ja');
        expect(tolkaSamtycke(ja, NU + SAMTYCKE_GILTIGT_MS + 1)).toBeNull();
        expect(tolkaSamtycke(JSON.stringify({ version: SAMTYCKE_VERSION - 1, svar: 'ja', tid: NU }), NU)).toBeNull();
    });
});

describe('kakorna som raderas vid nej', () => {
    it('tar analysverktygens kakor men inget annat', () => {
        for (const n of ['_ga', '_ga_ABC123', '_gid', '_gat_x', '_hjSessionUser_6640410']) expect(arStatistikKaka(n)).toBe(true);
        for (const n of ['__session', 'theme', '_garage', 'x_ga', '']) expect(arStatistikKaka(n)).toBe(false);
    });
    it('provar värden och föräldradomänen, aldrig toppdomänen', () => {
        expect(kakDomaner('www.vadkul.se')).toEqual(['www.vadkul.se', 'vadkul.se']);
        expect(kakDomaner('localhost')).toEqual([]);
    });
});
