import { describe, expect, it } from 'vitest';
import { weatherEmoji } from './smhiWeather';
import { weatherIconKey } from './weatherIcon';

describe('weatherIconKey', () => {
    it('ger en riktig ikon för varje SMHI-symbol, dag som natt', () => {
        const day = new Date(2026, 11, 9, 12).getTime();
        const night = new Date(2026, 11, 9, 22).getTime();
        for (let symbol = 1; symbol <= 27; symbol++) {
            for (const t of [day, night]) {
                expect(weatherIconKey(weatherEmoji(symbol, t)), `symbol ${symbol}`).not.toBe('thermometer');
            }
        }
    });

    it('klart väder är sol på dagen och måne på natten', () => {
        expect(weatherIconKey(weatherEmoji(1, new Date(2026, 11, 9, 12).getTime()))).toBe('sun');
        expect(weatherIconKey(weatherEmoji(1, new Date(2026, 11, 9, 22).getTime()))).toBe('moon');
    });

    it('variantväljaren spelar ingen roll, okänt blir termometern', () => {
        expect(weatherIconKey('☁️')).toBe('cloud');
        expect(weatherIconKey('☁')).toBe('cloud');
        expect(weatherIconKey('🦄')).toBe('thermometer');
        expect(weatherIconKey(undefined)).toBe('thermometer');
    });
});
