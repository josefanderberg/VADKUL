import { describe, expect, it } from 'vitest';
import { parseSmhiForecast } from './smhiWeather';
import {
    isSnowfallSymbol,
    mergeWeatherSteps,
    smhiAnalysisUrl,
    SNOW_SEED_MAX_GAP_MS,
    snowCoverAt,
} from './snowCover';

const H = 3600_000;
const T0 = Date.UTC(2026, 11, 8, 6);
/** Ett steg `h` timmar efter T0. */
const step = (h: number, temp: number, symbol: number) => ({ time: T0 + h * H, temp, symbol });

describe('smhiAnalysisUrl', () => {
    it('pekar på mesan2g version 3 med tre decimaler', () => {
        expect(smhiAnalysisUrl(56.87912, 14.80591)).toBe(
            'https://opendata-download-metanalys.smhi.se/api/category/mesan2g/version/3/geotype/point/lon/14.806/lat/56.879/data.json',
        );
    });

    it('analysens svar tolkas av samma tolk som prognosen', () => {
        // Formen mätt mot SMHI 8/12 2026 (nyast först).
        const steps = parseSmhiForecast({
            timeSeries: [
                { time: '2026-12-08T14:00:00Z', data: { air_temperature: 1.6, symbol_code: 1 } },
                { time: '2026-12-08T13:00:00Z', data: { air_temperature: -0.4, symbol_code: 26 } },
            ],
        });
        expect(steps.map(s => s.symbol)).toEqual([26, 1]);
    });
});

describe('isSnowfallSymbol', () => {
    it('snöbyar och snöfall räknas, snöblandat och regn gör det inte', () => {
        for (const s of [15, 16, 17, 25, 26, 27]) expect(isSnowfallSymbol(s)).toBe(true);
        for (const s of [1, 6, 8, 12, 14, 18, 22, 24]) expect(isSnowfallSymbol(s)).toBe(false);
    });
});

describe('mergeWeatherSteps', () => {
    it('lägger ihop äldst först och låter analysen gälla för samma timme', () => {
        const merged = mergeWeatherSteps([step(1, -2, 26), step(0, -1, 5)], [step(1, 3, 1), step(2, 0, 5)]);
        expect(merged).toEqual([step(0, -1, 5), step(1, -2, 26), step(2, 0, 5)]);
    });
});

describe('snowCoverAt', () => {
    it('ingen snö utan snöfall', () => {
        expect(snowCoverAt([step(0, -5, 1), step(1, -6, 5)], T0 + 1 * H)).toBe(false);
    });

    it('snön ligger kvar så länge det är minusgrader', () => {
        const steps = [step(0, -1, 26), step(1, -2, 5), step(2, -3, 1)];
        expect(snowCoverAt(steps, T0 + 2 * H)).toBe(true);
    });

    it('plusgrader tar snön', () => {
        const steps = [step(0, -1, 26), step(1, -2, 5), step(2, 2, 1), step(3, -4, 1)];
        expect(snowCoverAt(steps, T0 + 1 * H)).toBe(true);
        expect(snowCoverAt(steps, T0 + 2 * H)).toBe(false);
        // Kallt igen utan ny snö: fortfarande bart.
        expect(snowCoverAt(steps, T0 + 3 * H)).toBe(false);
    });

    it('nollan i chipet (under en halv grad) räknas inte som plusgrader', () => {
        expect(snowCoverAt([step(0, -1, 26), step(1, 0.4, 5)], T0 + 1 * H)).toBe(true);
        expect(snowCoverAt([step(0, -1, 26), step(1, 0.5, 5)], T0 + 1 * H)).toBe(false);
    });

    it('snöfall i plusgrader ligger medan det snöar, sedan tar plusgraderna det', () => {
        const steps = [step(0, 1, 26), step(1, 1, 5)];
        expect(snowCoverAt(steps, T0)).toBe(true);
        expect(snowCoverAt(steps, T0 + 1 * H)).toBe(false);
    });

    it('snöblandat regn lägger ingen snö', () => {
        expect(snowCoverAt([step(0, 0, 23), step(1, -1, 5)], T0 + 1 * H)).toBe(false);
    });

    it('steg efter tiden räknas inte, och ordningen spelar ingen roll', () => {
        const steps = [step(3, -1, 26), step(0, -2, 1), step(1, -2, 1)];
        expect(snowCoverAt(steps, T0 + 2 * H)).toBe(false);
        expect(snowCoverAt(steps, T0 + 3 * H)).toBe(true);
    });

    it('tom tidslinje eller ogiltig tid ger ingen snö', () => {
        expect(snowCoverAt([], T0)).toBe(false);
        expect(snowCoverAt([step(0, -1, 26)], NaN)).toBe(false);
        expect(snowCoverAt([step(1, -1, 26)], T0)).toBe(false);
    });

    describe('minnet (seedTime)', () => {
        const cold = [step(0, -3, 1), step(1, -4, 5)];

        it('snö vi såg ligga strax före tidslinjen ligger kvar i minusgrader', () => {
            expect(snowCoverAt(cold, T0 + 1 * H, T0 - 2 * H)).toBe(true);
            // ...och inne i tidslinjen.
            expect(snowCoverAt(cold, T0 + 1 * H, T0 + 0.5 * H)).toBe(true);
        });

        it('ett minne med en lucka före tidslinjen gäller inte', () => {
            expect(snowCoverAt(cold, T0 + 1 * H, T0 - SNOW_SEED_MAX_GAP_MS - 1)).toBe(false);
        });

        it('plusgrader tar även den ihågkomna snön', () => {
            expect(snowCoverAt([step(0, -3, 1), step(1, 2, 1)], T0 + 1 * H, T0 - 1 * H)).toBe(false);
        });

        it('ett minne från framtiden gäller inte', () => {
            expect(snowCoverAt(cold, T0 + 1 * H, T0 + 5 * H)).toBe(false);
        });
    });
});
