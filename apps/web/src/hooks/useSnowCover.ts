'use client';

/**
 * Snö på backen (#381, Josef 8/12 2026: "kan du gör så det blir snö på backen
 * när det har snöat, alltså tills det blir plusgrader igen").
 *
 * Säger om det ligger snö på plattans ORT vid plattans tid: just nu idag,
 * kl 12 kommande dagar (samma tid som dagchipet). Regeln bor i kontraktets
 * snowCover (testad, delas med appen): snöfall lägger snön, plusgrader tar
 * den. Här hämtas bara datan:
 *
 * - det som HAR hänt: SMHI:s analys för senaste dygnet (under 2 kB, direkt
 *   från webbläsaren, en gång per ort och halvtimme),
 * - det som väntas: samma prognos som dagchipet redan hämtat (delad laddare,
 *   ingen extra hämtning).
 *
 * Analysen når bara ett dygn bakåt. Snö som föll tidigare och legat i
 * minusgrader sedan dess minns webbläsaren själv (localStorage, per ort):
 * varje gång snön ligger "just nu" sparas tiden, och nästa besök inom ett dygn
 * tar vid där. Den som kommer första gången efter ett snöfall för två dygn
 * sedan ser alltså bar mark tills det snöar igen.
 *
 * Svarar SMHI inte visas ingen snö - hellre bar mark än snö som inte finns.
 */
import { useEffect, useMemo, useState } from 'react';
import {
    createSmhiLoader,
    mergeWeatherSteps,
    pickWeatherForDay,
    smhiAnalysisUrl,
    smhiPointUrl,
    snowCoverAt,
    type WeatherStep,
} from '@/utils/smhiWeather';
import { fetchSmhiJson } from '@/utils/smhiFetch';
import { loadSmhiForecast } from './useCityWeather';

/** "Just nu" flyttar sig under ett långt besök. */
const TICK_MS = 10 * 60_000;

/** Analysen har samma form som prognosen, så samma laddare och tolk gäller. */
const loadAnalysis = createSmhiLoader(fetchSmhiJson);

// ── Minnet: senast snön låg på orten ─────────────────────────────────────────
const MEMORY_KEY = 'vadkul:snotacke';
const MEMORY_MAX_PLACES = 30;

function readMemory(): Record<string, number> {
    try {
        const raw = JSON.parse(localStorage.getItem(MEMORY_KEY) ?? '{}') as unknown;
        if (!raw || typeof raw !== 'object') return {};
        const out: Record<string, number> = {};
        for (const [k, v] of Object.entries(raw)) {
            if (typeof v === 'number' && Number.isFinite(v)) out[k] = v;
        }
        return out;
    } catch {
        return {};
    }
}

function writeMemory(key: string, time: number | null) {
    try {
        const mem = readMemory();
        if (time == null) {
            if (!(key in mem)) return;
            delete mem[key];
        } else {
            mem[key] = time;
        }
        // Bara de senaste orterna sparas.
        const kept = Object.entries(mem).sort((a, b) => b[1] - a[1]).slice(0, MEMORY_MAX_PLACES);
        localStorage.setItem(MEMORY_KEY, JSON.stringify(Object.fromEntries(kept)));
    } catch {
        /* privat läge eller fullt lager: då finns inget minne */
    }
}

/**
 * Ligger det snö på `point` dag `dayOffset` (0 = idag)? `point` null eller
 * `enabled` false = ingen hämtning och ingen snö.
 */
export function useSnowCover(point: { lat: number; lng: number } | null, dayOffset: number, enabled: boolean): boolean {
    const active = enabled && point != null;
    const forecastUrl = active ? smhiPointUrl(point.lat, point.lng) : null;
    const analysisUrl = active ? smhiAnalysisUrl(point.lat, point.lng) : null;
    const [loaded, setLoaded] = useState<{ url: string; steps: WeatherStep[]; seed: number | null } | null>(null);
    const [tick, setTick] = useState(0);

    useEffect(() => {
        if (!active) return;
        const id = setInterval(() => setTick(t => t + 1), TICK_MS);
        return () => clearInterval(id);
    }, [active]);

    useEffect(() => {
        if (!forecastUrl || !analysisUrl) return;
        let alive = true;
        Promise.all([loadAnalysis(analysisUrl), loadSmhiForecast(forecastUrl)]).then(([history, forecast]) => {
            if (!alive) return;
            const steps = mergeWeatherSteps(history, forecast);
            const seed = readMemory()[analysisUrl] ?? null;
            // Minnet förs framåt: ligger snön just nu sparas tiden, annars glöms
            // orten. Bara när analysen kom - utan den vet vi inte vad som hänt.
            if (history.length > 0) {
                const now = Date.now();
                writeMemory(analysisUrl, snowCoverAt(steps, now, seed) ? now : null);
            }
            setLoaded({ url: analysisUrl, steps, seed });
        });
        return () => { alive = false; };
    }, [forecastUrl, analysisUrl, tick]);

    return useMemo(() => {
        // En annan orts väder ska inte lägga snö här medan den nya hämtas.
        if (!analysisUrl || !loaded || loaded.url !== analysisUrl) return false;
        const now = new Date();
        // Samma tid som dagchipet: just nu idag, mitt på dagen kommande dagar.
        const time = dayOffset === 0 ? now.getTime() : pickWeatherForDay(loaded.steps, dayOffset, now)?.time;
        return time == null ? false : snowCoverAt(loaded.steps, time, loaded.seed);
        // tick: "just nu" flyttar sig under ett långt besök.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [analysisUrl, loaded, dayOffset, tick]);
}
