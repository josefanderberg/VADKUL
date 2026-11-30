import { describe, expect, it } from 'vitest';
import { cloudThicknessForSymbol, precipitationForSymbol, precipParticles, sunGlowForSymbol, weatherSweepSteps } from './weatherPrecip';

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

describe('cloudThicknessForSymbol', () => {
    it('klart tunnar ut, mulet och nederbörd tätar, okänt är neutralt', () => {
        expect(cloudThicknessForSymbol(1)).toBeLessThan(cloudThicknessForSymbol(4));
        expect(cloudThicknessForSymbol(4)).toBeLessThan(cloudThicknessForSymbol(6));
        expect(cloudThicknessForSymbol(26)).toBeGreaterThan(1);
        expect(cloudThicknessForSymbol(null)).toBe(1);
        expect(cloudThicknessForSymbol(99)).toBe(1);
    });

    it('bara subtilt: aldrig under 0,5 eller över 1,2', () => {
        for (let s = 1; s <= 27; s++) {
            expect(cloudThicknessForSymbol(s)).toBeGreaterThanOrEqual(0.5);
            expect(cloudThicknessForSymbol(s)).toBeLessThanOrEqual(1.2);
        }
    });
});

describe('weatherSweepSteps', () => {
    // Lokal tid: kl 6-14 imorgon, ett steg i timmen, symbolen = timmen.
    const nu = new Date(2026, 11, 1, 9, 30);
    const imorgon = (h: number) => new Date(2026, 11, 2, h).getTime();
    const steg = Array.from({ length: 12 }, (_, i) => ({ time: imorgon(4 + i), temp: i, symbol: 4 + i }));

    it('en ram per timme från kl 6 fram till chipets timme, och landar på chipets steg', () => {
        const mål = steg.find(s => s.time === imorgon(13))!;
        const ramar = weatherSweepSteps(steg, mål, 1, nu);
        expect(ramar.map(r => new Date(r.time).getHours())).toEqual([6, 7, 8, 9, 10, 11, 12, 13]);
        expect(ramar[0].symbol).toBe(6);
        expect(ramar.at(-1)).toEqual(mål);
    });

    it('idag slutar svepet nu', () => {
        const idag = (h: number) => new Date(2026, 11, 1, h).getTime();
        const s = Array.from({ length: 6 }, (_, i) => ({ time: idag(5 + i), temp: 0, symbol: 3 }));
        const ramar = weatherSweepSteps(s, s[4], 0, nu);
        expect(new Date(ramar[0].time).getHours()).toBe(6);
        expect(ramar.at(-1)!.time).toBe(nu.getTime());
        expect(ramar.length).toBe(5);
    });

    it('före kl 6 idag, eller utan prognos, blir det inget svep', () => {
        const tidigt = new Date(2026, 11, 1, 4, 0);
        expect(weatherSweepSteps(steg, steg[0], 0, tidigt)).toEqual([]);
        expect(weatherSweepSteps([], steg[0], 1, nu)).toEqual([]);
    });

    it('timmar utan steg i närheten hoppas över', () => {
        const glest = [{ time: imorgon(13), temp: 1, symbol: 5 }];
        const ramar = weatherSweepSteps(glest, glest[0], 1, nu);
        expect(ramar.map(r => new Date(r.time).getHours())).toEqual([10, 11, 12, 13]);
        expect(ramar.every(r => r.symbol === 5)).toBe(true);
    });
});

describe('sunGlowForSymbol', () => {
    const middag = new Date(2026, 11, 1, 12).getTime();
    const kväll = new Date(2026, 11, 1, 20).getTime();
    it('klart mitt på dagen ger full glöd, molnigare mindre, mulet ingen', () => {
        expect(sunGlowForSymbol(1, middag)).toBe(1);
        expect(sunGlowForSymbol(2, middag)).toBeLessThan(1);
        expect(sunGlowForSymbol(3, middag)).toBeLessThan(sunGlowForSymbol(2, middag));
        expect(sunGlowForSymbol(6, middag)).toBe(0);
        expect(sunGlowForSymbol(null, middag)).toBe(0);
    });
    it('ingen sol på kvällen eller natten', () => {
        expect(sunGlowForSymbol(1, kväll)).toBe(0);
    });
});
