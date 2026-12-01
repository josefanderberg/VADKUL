/**
 * Molnigheten över Sverige (#314, Josef 1/12 2026: "kan du även göra molnen
 * när man kollar på sverige att veta där det är mest molnigt att det är mer
 * där alltså mer ogenomskinligt. men är det soligt så kan de vara tunnare").
 *
 * Utzoomat följer varje moln SMHI:s prognos för SIN trakt: tätare där det är
 * mulet, tunnare där det är klart. Inzoomat tar ortens symbol över igen
 * (weatherPrecip.cloudThicknessForSymbol, #308), så dygnssvepet vid dagbyte
 * syns i staden som förut.
 *
 * DATAN: SMHI:s öppna rutnätsprognos (snow1g, geotype multipoint), parametern
 * cloud_area_fraction i oktas (0 = klart, 8 = mulet), nedsamplad var 20:e
 * punkt = 48 x 54 punkter med 5 mils mellanrum över hela SMHI:s område. Ett
 * anrop per dag och under 1 kB komprimerat, CC BY 4.0, ingen nyckel, CORS
 * öppet - klienten hämtar direkt, ingen server och ingen kostnad hos oss.
 * Koordinaterna hämtas ALDRIG (26 kB): rutnätet är MetCoOp:s Lambert-
 * projektion, och punkten för en plats räknas fram här (stämmer på
 * centimetern mot SMHI:s egen geometri, mätt 1/12).
 *
 * Rutnätet har bara de tider prognosen har (timvis de första dygnen, sedan
 * var 6:e och 12:e timme). Tiden för en dag väljs därför ur en vanlig
 * punktprognos (CLOUD_COVER_TIME_POINT) med samma regel som dagchipet.
 *
 * Ren modul: inga webbläsar-, kart- eller nät-API:er.
 */

import { CLOUD_FADE_ZOOM, CLOUD_FULL_ZOOM } from './eventClouds';
import { pickWeatherForDay, SMHI_RETRY_MS, SMHI_TTL_MS, type WeatherStep } from './smhiWeather';

/** Var 20:e punkt i SMHI:s 2,5 km-rutnät. */
export const COVER_DOWNSAMPLE = 20;
/** Rutnätets storlek efter nedsamplingen (949 x 1069 punkter i fullt rutnät). */
export const COVER_COLS = 48;
export const COVER_ROWS = 54;
const GRID_STEP_M = 2500 * COVER_DOWNSAMPLE;

// MetCoOp:s Lambert-projektion (konform kon, ett standardlatitud, sfär).
// Origo = rutnätets sydvästra hörn (lat 50,319616, lng 0,27828) i meter.
const EARTH_R = 6371229;
const LAT1 = 63.3;
const LON0 = 15;
const X0 = -1060122.16;
const Y0 = -1332565.8;
const DEG = Math.PI / 180;
const N = Math.sin(LAT1 * DEG);
const RF = (EARTH_R * Math.cos(LAT1 * DEG) * Math.pow(Math.tan(Math.PI / 4 + (LAT1 * DEG) / 2), N)) / N;
const RHO0 = RF / Math.pow(Math.tan(Math.PI / 4 + (LAT1 * DEG) / 2), N);

/** Tunnast (klart, 0 oktas) och tätast (mulet, 8 oktas) - samma skala som cloudThicknessForSymbol. */
export const COVER_THIN = 0.45;
export const COVER_THICK = 1.25;

/** Punkten som ger prognosens tider (mitt i Sverige). Vädret där används inte. */
export const CLOUD_COVER_TIME_POINT = { lat: 62.4, lng: 16.3 } as const;

const SMHI_GRID = 'https://opendata-download-metfcst.smhi.se/api/category/snow1g/version/1/geotype/multipoint';

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/**
 * Platsen som en (bråk)position i det nedsamplade rutnätet: `col` 0 =
 * västligaste kolumnen, `row` 0 = sydligaste raden. null = utanför SMHI:s
 * område.
 */
export function coverGridPos(lat: number, lng: number): { col: number; row: number } | null {
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) >= 89) return null;
    const rho = RF / Math.pow(Math.tan(Math.PI / 4 + (lat * DEG) / 2), N);
    const theta = N * (lng - LON0) * DEG;
    const col = (rho * Math.sin(theta) - X0) / GRID_STEP_M;
    const row = (RHO0 - rho * Math.cos(theta) - Y0) / GRID_STEP_M;
    // En hundradel av en ruta (500 m) räknas som kanten - avrundningen i hörnen.
    const e = 0.01;
    if (!(col >= -e && row >= -e && col <= COVER_COLS - 1 + e && row <= COVER_ROWS - 1 + e)) return null;
    return { col: clamp(col, 0, COVER_COLS - 1), row: clamp(row, 0, COVER_ROWS - 1) };
}

/** Rutnätets adress för en prognostid (ms). Tiden ska vara en av prognosens. */
export function smhiCloudCoverUrl(timeMs: number): string | null {
    if (!Number.isFinite(timeMs)) return null;
    const d = new Date(timeMs);
    const p = (n: number) => String(n).padStart(2, '0');
    const t = `${d.getUTCFullYear()}${p(d.getUTCMonth() + 1)}${p(d.getUTCDate())}T${p(d.getUTCHours())}${p(d.getUTCMinutes())}${p(d.getUTCSeconds())}Z`;
    return `${SMHI_GRID}/time/${t}/parameter/cloud_area_fraction/data.json?with-geo=false&downsample=${COVER_DOWNSAMPLE}`;
}

/**
 * Molnigheten ur SMHI-svaret: oktas per punkt, rad för rad från sydväst
 * (NaN = saknas). null = inte det rutnät vi räknar med (fel storlek) - då
 * hellre inget än moln på fel ställen.
 */
export function parseCloudCover(json: unknown): number[] | null {
    const series = (json as { timeSeries?: unknown })?.timeSeries;
    if (!Array.isArray(series) || series.length === 0) return null;
    const values = (series[0] as { data?: { cloud_area_fraction?: unknown } })?.data?.cloud_area_fraction;
    if (!Array.isArray(values) || values.length !== COVER_COLS * COVER_ROWS) return null;
    return values.map(v => (typeof v === 'number' && v >= 0 && v <= 8 ? v : NaN));
}

/**
 * Molnigheten (oktas 0-8) på platsen, mjukt mellan de fyra närmaste
 * punkterna. Saknas någon av dem räknas de övriga; null = utanför området
 * eller ingen data alls.
 */
export function cloudCoverAt(grid: readonly number[] | null, lat: number, lng: number): number | null {
    if (!grid || grid.length !== COVER_COLS * COVER_ROWS) return null;
    const pos = coverGridPos(lat, lng);
    if (!pos) return null;
    const c0 = Math.min(COVER_COLS - 2, Math.floor(pos.col));
    const r0 = Math.min(COVER_ROWS - 2, Math.floor(pos.row));
    const fx = pos.col - c0;
    const fy = pos.row - r0;
    let sum = 0;
    let weight = 0;
    const add = (c: number, r: number, w: number) => {
        const v = grid[r * COVER_COLS + c];
        if (w > 0 && Number.isFinite(v)) {
            sum += v * w;
            weight += w;
        }
    };
    add(c0, r0, (1 - fx) * (1 - fy));
    add(c0 + 1, r0, fx * (1 - fy));
    add(c0, r0 + 1, (1 - fx) * fy);
    add(c0 + 1, r0 + 1, fx * fy);
    return weight > 0 ? sum / weight : null;
}

/** Molnets tjocklek för molnigheten där det står: COVER_THIN vid klart, COVER_THICK vid mulet. */
export function cloudThicknessForCover(octas: number | null | undefined): number | null {
    if (typeof octas !== 'number' || !Number.isFinite(octas)) return null;
    return COVER_THIN + (COVER_THICK - COVER_THIN) * (clamp(octas, 0, 8) / 8);
}

/**
 * Hur mycket molnigheten per trakt väger mot ortens symbol vid en zoom: helt
 * till och med CLOUD_FULL_ZOOM (Sverige- och länsvyn), mjukt ner till noll vid
 * CLOUD_FADE_ZOOM där molnen nästan tonat ut och ortens väder tar över.
 */
export function cloudCoverWeight(zoom: number): number {
    if (!Number.isFinite(zoom)) return 0;
    const t = clamp((CLOUD_FADE_ZOOM - zoom) / (CLOUD_FADE_ZOOM - CLOUD_FULL_ZOOM), 0, 1);
    return t * t * (3 - 2 * t);
}

/** Molnets tjocklek: ortens (`city`) blandad med traktens (`cover`, null = ingen data) efter vikten. */
export function blendCloudThickness(city: number, cover: number | null, weight: number): number {
    if (cover == null || !Number.isFinite(cover)) return city;
    const w = clamp(Number.isFinite(weight) ? weight : 0, 0, 1);
    return city + (cover - city) * w;
}

/**
 * Prognostiden rutnätet ska hämtas för på dag `dayOffset` (0 = idag): samma
 * timme som dagchipet (just nu idag, mitt på dagen andra dagar), ur
 * prognosens egna steg. null = ingen tid tillräckligt nära.
 */
export function cloudCoverTimeFor(steps: readonly WeatherStep[], dayOffset: number, now: Date): number | null {
    return pickWeatherForDay(steps, dayOffset, now)?.time ?? null;
}

/**
 * Laddaren som håller ett rutnät per adress i minnet (samma regler som
 * createSmhiLoader): fram och tillbaka mellan två dagar hämtar inte om, två
 * samtidiga frågor delar en hämtning, och ett nätfel (eller SMHI:s
 * hastighetsspärr) ger null och ett nytt försök om en minut. Löftet faller
 * aldrig.
 */
export function createCloudCoverLoader(
    fetchJson: (url: string) => Promise<unknown>,
    now: () => number = Date.now,
): (url: string) => Promise<number[] | null> {
    const cache = new Map<string, { until: number; grid: number[] | null }>();
    const inFlight = new Map<string, Promise<number[] | null>>();
    return url => {
        const hit = cache.get(url);
        if (hit && now() < hit.until) return Promise.resolve(hit.grid);
        const pending = inFlight.get(url);
        if (pending) return pending;
        const p = Promise.resolve()
            .then(() => fetchJson(url))
            .then(
                json => {
                    const grid = parseCloudCover(json);
                    return { grid, ttl: grid ? SMHI_TTL_MS : SMHI_RETRY_MS };
                },
                () => ({ grid: hit?.grid ?? null, ttl: SMHI_RETRY_MS }),
            )
            .then(({ grid, ttl }) => {
                cache.set(url, { until: now() + ttl, grid });
                inFlight.delete(url);
                return grid;
            });
        inFlight.set(url, p);
        return p;
    };
}
