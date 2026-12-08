/**
 * Snö på backen (#381, Josef 8/12 2026: "kan du gör så det blir snö på backen
 * när det har snöat, alltså tills det blir plusgrader igen").
 *
 * REGELN: snöfall lägger snön, plusgrader tar den. Vädret läses timme för
 * timme fram till plattans tid: en timme med snöfall (SMHI:s snöbyar och
 * snöfall) lägger ett täcke, och det ligger kvar tills en timme utan snöfall
 * har plusgrader. Snöblandat regn lägger ingen snö. "Plusgrader" är det
 * dagchipet visar som 1° eller mer (SNOW_MELT_TEMP) - visar chipet 0° ligger
 * snön kvar.
 *
 * DATAN: prognosen ser bara framåt, så det som HAR hänt tas ur SMHI:s analys
 * (mesan2g version 3, punkt): senaste dygnet timme för timme, samma fält som
 * prognosen (air_temperature, symbol_code), under 2 kB komprimerat, CC BY 4.0,
 * ingen nyckel, CORS öppet - klienten hämtar direkt. Analysen och prognosen
 * läggs ihop till en tidslinje (`mergeWeatherSteps`).
 *
 * Analysen når bara ett dygn bakåt. Snö som föll tidigare än så och har legat
 * i minusgrader sedan dess syns inte i datan - klienten kan därför skicka med
 * ett minne (`seedTime`: senast vi såg snön ligga på orten). Hänger minnet
 * ihop med tidslinjen ligger snön redan när den börjar.
 *
 * Ren modul: inga webbläsar-, kart- eller nät-API:er. Delas av webben och
 * appen.
 */

import type { WeatherStep } from './smhiWeather';

const SMHI_ANALYSIS = 'https://opendata-download-metanalys.smhi.se/api/category/mesan2g/version/3/geotype/point';

/** Analysens adress för en ort. Tre decimaler, som prognosens (smhiPointUrl). */
export function smhiAnalysisUrl(lat: number, lng: number): string {
    return `${SMHI_ANALYSIS}/lon/${lng.toFixed(3)}/lat/${lat.toFixed(3)}/data.json`;
}

/** Från och med den här temperaturen smälter snön (chipet visar då 1° eller mer). */
export const SNOW_MELT_TEMP = 0.5;

/** Minnet får ligga högst så här långt före tidslinjens början. */
export const SNOW_SEED_MAX_GAP_MS = 3 * 3600_000;

/** Snöbyar (15-17) och snöfall (25-27). Snöblandat regn räknas inte. */
export function isSnowfallSymbol(symbol: number): boolean {
    return (symbol >= 15 && symbol <= 17) || (symbol >= 25 && symbol <= 27);
}

/**
 * Det som hänt (analysen) och det som väntas (prognosen) som en tidslinje,
 * äldst först. Analysen gäller för tider som finns i båda.
 */
export function mergeWeatherSteps(
    history: readonly WeatherStep[],
    forecast: readonly WeatherStep[],
): WeatherStep[] {
    const byTime = new Map<number, WeatherStep>();
    for (const s of forecast) byTime.set(s.time, s);
    for (const s of history) byTime.set(s.time, s);
    return [...byTime.values()].sort((a, b) => a.time - b.time);
}

/**
 * Ligger det snö på backen vid `timeMs`? `steps` är tidslinjen (valfri
 * ordning); steg efter `timeMs` räknas inte. `seedTime` = senast klienten såg
 * snön ligga här: börjar tidslinjen inom SNOW_SEED_MAX_GAP_MS efter det (eller
 * före) ligger snön redan från början. Ingen tidslinje = ingen snö.
 */
export function snowCoverAt(
    steps: readonly WeatherStep[],
    timeMs: number,
    seedTime?: number | null,
): boolean {
    if (!Number.isFinite(timeMs)) return false;
    const past = steps.filter(s => s.time <= timeMs).sort((a, b) => a.time - b.time);
    if (past.length === 0) return false;
    let cover = typeof seedTime === 'number'
        && Number.isFinite(seedTime)
        && seedTime <= timeMs
        && past[0].time - seedTime <= SNOW_SEED_MAX_GAP_MS;
    for (const s of past) {
        if (isSnowfallSymbol(s.symbol)) cover = true;
        else if (s.temp >= SNOW_MELT_TEMP) cover = false;
    }
    return cover;
}
