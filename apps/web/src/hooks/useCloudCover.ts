'use client';

/**
 * Molnigheten över Sverige för kartans moln (#314, Josef 1/12: "där det är
 * mest molnigt att det är mer där alltså mer ogenomskinligt. men är det soligt
 * så kan de vara tunnare"). Hämtar SMHI:s rutnät med molnigheten (oktas, 48 x
 * 54 punkter, under 1 kB) för plattans dag direkt från webbläsaren - ingen
 * server och ingen kostnad hos oss. Tolkningen, projektionen och tidsvalet bor
 * i kontraktet (utils/cloudCover, testat).
 *
 * Hämtar först när kartan varit utzoomad så långt att molnen syns med sin
 * trakt (under CLOUD_FADE_ZOOM) - den som bara tittar på sin stad hämtar
 * ingenting. Tiden för dagen tas ur en vanlig punktprognos (samma timme som
 * dagchipet). Medan nästa dags rutnät hämtas står det förra kvar, så molnen
 * tonar om mjukt i stället för att blinka till ortens väder emellan.
 */
import { useEffect, useMemo, useState } from 'react';
import type * as maplibregl from 'maplibre-gl';
import {
    CLOUD_COVER_TIME_POINT,
    cloudCoverTimeFor,
    createCloudCoverLoader,
    smhiCloudCoverUrl,
} from '@/utils/cloudCover';
import { CLOUD_FADE_ZOOM } from '@/utils/eventClouds';
import { createSmhiLoader, smhiPointUrl, type WeatherStep } from '@/utils/smhiWeather';
import { fetchSmhiJson } from '@/utils/smhiFetch';

/** "Just nu" flyttar sig under ett långt besök. */
const TICK_MS = 10 * 60_000;

/**
 * SMHI svarar 404 när platsen eller tiden saknas (= ingen data). Allt annat
 * (nätfel, hastighetsspärren 406, tidsgränsen) kastar, så laddaren försöker
 * igen snart. Samma hämtning som dagchipet (utils/smhiFetch, #323).
 */
const fetchJson = fetchSmhiJson;

const loadSteps = createSmhiLoader(fetchJson);
const loadCover = createCloudCoverLoader(fetchJson);
const TIME_URL = smhiPointUrl(CLOUD_COVER_TIME_POINT.lat, CLOUD_COVER_TIME_POINT.lng);

/**
 * Molnigheten (oktas per punkt i SMHI:s rutnät) för dag `dayOffset` (0 =
 * idag), eller null. `dayOffset` null = ingen enskild dag (veckan,
 * arrangörsläget) - då gäller ortens väder som förut.
 */
export function useCloudCover(map: maplibregl.Map | null, dayOffset: number | null): readonly number[] | null {
    const [wanted, setWanted] = useState(false);
    const [steps, setSteps] = useState<WeatherStep[] | null>(null);
    const [loaded, setLoaded] = useState<{ url: string; grid: number[] | null } | null>(null);
    const [tick, setTick] = useState(0);
    const active = wanted && dayOffset != null;

    // Utzoomat minst en gång - sedan hämtas rutnätet för varje dag man väljer.
    useEffect(() => {
        if (!map || wanted) return;
        const check = () => {
            if (map.getZoom() < CLOUD_FADE_ZOOM) setWanted(true);
        };
        Promise.resolve().then(check);
        map.on('zoomend', check);
        return () => {
            try { map.off('zoomend', check); } catch { /* kartan är redan riven */ }
        };
    }, [map, wanted]);

    useEffect(() => {
        if (!active) return;
        const id = setInterval(() => setTick(t => t + 1), TICK_MS);
        return () => clearInterval(id);
    }, [active]);

    useEffect(() => {
        if (!active) return;
        let alive = true;
        loadSteps(TIME_URL).then(s => {
            if (alive) setSteps(s);
        });
        return () => { alive = false; };
    }, [active, tick]);

    const url = useMemo(() => {
        if (!active || !steps || dayOffset == null) return null;
        const time = cloudCoverTimeFor(steps, dayOffset, new Date());
        return time == null ? null : smhiCloudCoverUrl(time);
        // tick: idag följer rutnätet timmen.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [active, steps, dayOffset, tick]);

    useEffect(() => {
        if (!url) return;
        let alive = true;
        loadCover(url).then(grid => {
            if (alive) setLoaded({ url, grid });
        });
        return () => { alive = false; };
    }, [url]);

    if (!url) return null;
    return loaded?.grid ?? null;
}
