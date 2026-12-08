'use client';

/**
 * Vädret för stadsplattan (#202): hämtar SMHI:s punktprognos för ORTEN (inte
 * besökarens position) direkt från webbläsaren och väljer timmen för plattans
 * dag. Tolkning, val och minnet kring hämtningen bor i utils/smhiWeather
 * (kontraktet, testat - appen visar samma väder med samma kod, #237).
 *
 * En prognos per ort hålls i minnet en halvtimme (SMHI uppdaterar varje
 * timme), så att panorera fram och tillbaka mellan två orter inte hämtar om.
 * Svarar SMHI inte, eller ligger orten utanför deras område, visas inget.
 * Hämtningen har en tidsgräns och ett serverfel räknas som nätfel
 * (utils/smhiFetch, #323), och utan prognos frågas orten igen efter en minut.
 * Medan en ny ort hämtas står förra ortens väder kvar (state 'stale'), och före
 * allra första svaret ges en utfyllnad ('pending') - plattans dagchip ska inte
 * byta bredd och få dagen att hoppa (#221).
 */
import { useEffect, useMemo, useState } from 'react';
import {
    cityWeatherFor,
    createSmhiLoader,
    SMHI_RETRY_MS,
    smhiPointUrl,
    type CityWeather,
    type WeatherStep,
} from '@/utils/smhiWeather';
import { fetchSmhiJson } from '@/utils/smhiFetch';

export type { CityWeather };

/** Plattan räknar om "just nu" så här ofta under ett långt besök. */
const TICK_MS = 10 * 60_000;

/**
 * SMHI saknar orten (404) = null; serverfel, nätfel och tidsgräns kastar och försöker snart igen.
 * Delas med hooks/useSnowCover, så snötäcket läser samma prognos utan att hämta om.
 */
export const loadSmhiForecast = createSmhiLoader(fetchSmhiJson);
const load = loadSmhiForecast;

/**
 * Vädret för `point` på dag `dayOffset` (0 = idag), eller null. `point` null
 * eller `enabled` false = ingen hämtning. Läs `state` innan värdet används
 * som fakta (skärmläsartext, tooltip).
 */
export function useCityWeather(point: { lat: number; lng: number } | null, dayOffset: number, enabled: boolean): CityWeather | null {
    const url = enabled && point ? smhiPointUrl(point.lat, point.lng) : null;
    const [loaded, setLoaded] = useState<{ url: string; steps: WeatherStep[] } | null>(null);
    const [tick, setTick] = useState(0);

    useEffect(() => {
        const id = setInterval(() => setTick(t => t + 1), TICK_MS);
        return () => clearInterval(id);
    }, []);

    useEffect(() => {
        if (!url) return;
        let alive = true;
        let again: ReturnType<typeof setTimeout> | undefined;
        const run = () => {
            load(url).then(steps => {
                if (!alive) return;
                // Minnet lämnar samma lista tillbaka tills prognosen hämtats om -
                // då behålls tillståndet och plattan ritas inte om i onödan.
                setLoaded(prev => (prev && prev.url === url && prev.steps === steps ? prev : { url, steps }));
                // Ingen prognos (SMHI nere eller hängt, #323): fråga igen när
                // laddaren släpper orten, inte först vid nästa tiominuterstick.
                // En ort SMHI saknar ligger kvar i minnet - då är det bara ett uppslag.
                if (steps.length === 0) again = setTimeout(run, SMHI_RETRY_MS);
            });
        };
        run();
        return () => {
            alive = false;
            clearTimeout(again);
        };
    }, [url, tick]);

    return useMemo(
        () => cityWeatherFor(url, loaded, dayOffset, new Date()),
        // tick: "just nu" flyttar sig under ett långt besök.
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [url, loaded, dayOffset, tick],
    );
}
