import { describe, expect, it } from 'vitest';
import { precipitationForSymbol, precipParticles } from './weatherPrecip';

describe('precipitationForSymbol', () => {
    it('uppehåll ger ingen nederbörd', () => {
        for (const s of [1, 2, 3, 4, 5, 6, 7]) expect(precipitationForSymbol(s)).toBeNull();
    });

    it('regn, skurar och åska blir regn med rätt styrka', () => {
        expect(precipitationForSymbol(8)).toEqual({ kind: 'rain', intensity: 1 });
        expect(precipitationForSymbol(19)).toEqual({ kind: 'rain', intensity: 2 });
        expect(precipitationForSymbol(20)).toEqual({ kind: 'rain', intensity: 3 });
        expect(precipitationForSymbol(11)).toEqual({ kind: 'rain', intensity: 3 });
        expect(precipitationForSymbol(21)).toEqual({ kind: 'rain', intensity: 3 });
    });

    it('snöbyar och snöfall blir snö', () => {
        expect(precipitationForSymbol(15)).toEqual({ kind: 'snow', intensity: 1 });
        expect(precipitationForSymbol(26)).toEqual({ kind: 'snow', intensity: 2 });
        expect(precipitationForSymbol(27)).toEqual({ kind: 'snow', intensity: 3 });
    });

    it('snöblandat regn blir sleet', () => {
        expect(precipitationForSymbol(12)).toEqual({ kind: 'sleet', intensity: 1 });
        expect(precipitationForSymbol(24)).toEqual({ kind: 'sleet', intensity: 3 });
    });

    it('okända symboler ger inget', () => {
        expect(precipitationForSymbol(0)).toBeNull();
        expect(precipitationForSymbol(28)).toBeNull();
    });
});

describe('precipParticles', () => {
    it('inget väder = inga partiklar', () => {
        expect(precipParticles(null)).toEqual([]);
    });

    it('snö ger flingor som driver, fler ju kraftigare', () => {
        const lätt = precipParticles({ kind: 'snow', intensity: 1 });
        const kraftig = precipParticles({ kind: 'snow', intensity: 3 });
        expect(lätt.every(p => p.type === 'flake')).toBe(true);
        expect(kraftig.length).toBeGreaterThan(lätt.length);
        expect(lätt.some(p => p.sway !== 0)).toBe(true);
    });

    it('regn ger raka, snabba droppar', () => {
        const regn = precipParticles({ kind: 'rain', intensity: 2 });
        expect(regn.every(p => p.type === 'drop' && p.sway === 0 && p.dur < 2)).toBe(true);
    });

    it('snöblandat ger både flingor och droppar', () => {
        const typer = new Set(precipParticles({ kind: 'sleet', intensity: 2 }).map(p => p.type));
        expect(typer).toEqual(new Set(['flake', 'drop']));
    });

    it('samma indata ger samma partiklar, inom rimliga gränser', () => {
        const a = precipParticles({ kind: 'snow', intensity: 2 });
        expect(precipParticles({ kind: 'snow', intensity: 2 })).toEqual(a);
        for (const p of a) {
            expect(p.left).toBeGreaterThanOrEqual(0);
            expect(p.left).toBeLessThanOrEqual(100);
            expect(p.delay).toBeLessThanOrEqual(0);
            expect(p.opacity).toBeGreaterThan(0);
            expect(p.opacity).toBeLessThanOrEqual(1);
        }
    });
});
