'use client';

/**
 * Dygnssvepet vid dagbyte (#308, Josef 1/12: "vi kan gå snabbt genom vädret
 * hur det är. så kommer vi fram till kl 12 på dagen typ").
 *
 * När plattans dag byts spelas prognosen upp timme för timme från kl 12 dagen
 * före fram till kl 12 (idag: fram till nu) - ett helt dygn, natten med
 * (kontraktets weatherSweepSteps, Josef 1/12: "jag vill att det ändras 12:00
 * till 12:00 nästa dag"). Ett helt dygn tar ~2,2 s, ett kortare svep mindre. Under
 * tiden följer plattans symbol och temperatur, molnen, nederbörden och solen
 * med. Den digitala klockan som tickade under plattan är RIVEN (#317, Josef
 * 1/12: "vi behöver inte visa den klockan") - bygg inte tillbaka den.
 * Första laddningen och ortsbyten spelar inget svep, bara dagbyten. Med
 * reducerad rörelse hoppar det direkt till slutet.
 */
import { useEffect, useRef, useState } from 'react';
import { formatTemp, weatherEmoji, type CityWeather, type WeatherStep } from '@/utils/smhiWeather';

/** Hela svepet tar ungefär så här lång tid... */
const SWEEP_TOTAL_MS = 2200;
/** ...men varje timme står minst/högst så här länge. */
const FRAME_MIN_MS = 80;
const FRAME_MAX_MS = 230;

export interface SweptWeather {
    /** SMHI-symbolen som visas just nu (svepets ram, annars chipets). */
    symbol: number | null;
    /** Tiden vädret gäller (sol/natt); null = okänd, då ingen sol. */
    timeMs: number | null;
    /** Plattans emoji och temperatur medan svepet spelar, annars null. */
    emoji: string | null;
    temp: string | null;
}

export function useWeatherSweep(weather: CityWeather | null, dayOffset: number): SweptWeather {
    const [play, setPlay] = useState<{ frames: WeatherStep[]; i: number } | null>(null);
    const prevDayRef = useRef(dayOffset);
    const sweepRef = useRef<WeatherStep[]>([]);
    useEffect(() => {
        sweepRef.current = weather?.sweep ?? [];
    });

    useEffect(() => {
        if (prevDayRef.current === dayOffset) return;
        prevDayRef.current = dayOffset;
        const frames = sweepRef.current;
        const reduced = typeof window !== 'undefined'
            && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
        const timers: ReturnType<typeof setTimeout>[] = [];
        // Ett nytt dagbyte mitt i ett svep avbryter det gamla.
        timers.push(setTimeout(() => setPlay(null), 0));
        if (frames.length < 2 || reduced) return () => timers.forEach(clearTimeout);
        const per = Math.max(FRAME_MIN_MS, Math.min(FRAME_MAX_MS, SWEEP_TOTAL_MS / frames.length));
        // Sista ramen ÄR plattans eget värde - där tar viloläget över direkt.
        frames.slice(0, -1).forEach((_, i) => {
            timers.push(setTimeout(() => setPlay({ frames, i }), per * i));
        });
        timers.push(setTimeout(() => setPlay(null), per * (frames.length - 1)));
        return () => timers.forEach(clearTimeout);
    }, [dayOffset]);

    if (play) {
        const f = play.frames[play.i];
        return {
            symbol: f.symbol,
            timeMs: f.time,
            emoji: weatherEmoji(f.symbol, f.time),
            temp: formatTemp(f.temp),
        };
    }
    const last = weather?.sweep?.at(-1);
    return {
        symbol: weather?.state === 'fresh' ? weather.symbol ?? null : null,
        timeMs: last?.time ?? null,
        emoji: null,
        temp: null,
    };
}
