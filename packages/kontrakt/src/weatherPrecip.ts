/**
 * Snö och regn över kartan (#308, Josef 30/11 2026: "kan du göra så du vet att
 * det snöar på skärmen om det ska snöa då. eller regna om det gör det. typ som
 * i startbilden på webben").
 *
 * Vädret är SAMMA som plattans dagchip (smhiWeather.cityWeatherFor): ortens
 * SMHI-symbol för plattans dag. Snöar det i chipet faller snö över kartan,
 * regnar det faller regn, snöblandat ger både och. Uppehåll = inget.
 *
 * DELAS AV WEBBEN OCH APPEN: tolkningen av symbolen, hur många partiklar
 * styrkan ger och hur de rör sig bor här. Webben ritar med CSS-animationer
 * (components/v2/MapPrecipitation), appen med sina egna vyer.
 *
 * Ren modul: inga webbläsar- eller RN-API:er, ingen Math.random (fast frö -
 * samma bild varje gång och ingen hydreringsskillnad).
 */

export type PrecipKind = 'snow' | 'rain' | 'sleet';
/** 1 = lätt, 2 = måttligt, 3 = kraftigt. */
export type PrecipIntensity = 1 | 2 | 3;

export interface Precipitation {
    kind: PrecipKind;
    intensity: PrecipIntensity;
}

/**
 * SMHI:s vädersymbol (Wsymb2, 1-27) som nederbörd, eller null vid uppehåll.
 * Åska räknas som kraftigt regn.
 */
export function precipitationForSymbol(symbol: number): Precipitation | null {
    switch (symbol) {
        case 8: case 18: return { kind: 'rain', intensity: 1 };
        case 9: case 19: return { kind: 'rain', intensity: 2 };
        case 10: case 20: case 11: case 21: return { kind: 'rain', intensity: 3 };
        case 12: case 22: return { kind: 'sleet', intensity: 1 };
        case 13: case 23: return { kind: 'sleet', intensity: 2 };
        case 14: case 24: return { kind: 'sleet', intensity: 3 };
        case 15: case 25: return { kind: 'snow', intensity: 1 };
        case 16: case 26: return { kind: 'snow', intensity: 2 };
        case 17: case 27: return { kind: 'snow', intensity: 3 };
        default: return null;
    }
}

export interface PrecipParticle {
    /** 'flake' = snöflinga (rund prick), 'drop' = regndroppe (smalt streck). */
    type: 'flake' | 'drop';
    /** Vänsterkant i procent av bredden. */
    left: number;
    /** Flingans diameter / droppens längd, px. */
    size: number;
    /** Tid för ett fall uppifrån och ner, sekunder. */
    dur: number;
    /** Start i sekunder (negativ = redan på väg när lagret tänds). */
    delay: number;
    /** Sidledsdrift under ett fall, px (snö driver, regn faller rakt). */
    sway: number;
    /** Opacitet 0-1. */
    opacity: number;
}

/** Hur många partiklar varje styrka ger. Lagom glest - kartan ska synas. */
const FLAKES: Record<PrecipIntensity, number> = { 1: 28, 2: 50, 3: 80 };
// Regnet glesare än första varvet (35/65/110 - Josef 1/12: "det regnar för
// mycket. jag vill att det ska vara lättare skurar").
const DROPS: Record<PrecipIntensity, number> = { 1: 14, 2: 26, 3: 42 };

function seeded(seed: number): () => number {
    let s = seed >>> 0;
    return () => {
        s = (s * 1664525 + 1013904223) % 4294967296;
        return s / 4294967296;
    };
}

function make(type: 'flake' | 'drop', count: number, seed: number): PrecipParticle[] {
    const rnd = seeded(seed);
    const flake = type === 'flake';
    // Snö: 5-10 px, 8-15 s per fall, driver upp till 40 px. Regn: 12-22 px
    // långa streck, 0,6-1,1 s per fall, rakt ner. (Första varvet 3-7 px
    // flingor syntes knappt över kartan - Josef 30/11: "jag ser det inte?")
    const [minSize, maxSize] = flake ? [5, 10] : [12, 22];
    const [minDur, maxDur] = flake ? [8, 15] : [0.6, 1.1];
    return Array.from({ length: count }, (_, i) => ({
        type,
        // Jämnt utspridda i sidled med lite skakning, så det inte klumpar sig.
        left: Math.round((((i + rnd()) / count) * 100) * 100) / 100,
        size: minSize + Math.round(rnd() * (maxSize - minSize)),
        dur: Math.round((minDur + rnd() * (maxDur - minDur)) * 100) / 100,
        delay: -Math.round(rnd() * maxDur * 100) / 100,
        sway: flake ? Math.round((rnd() * 2 - 1) * 40) : 0,
        // Regnet nästan genomskinligt (Josef 1/12: "mer genomskinligt regn", sedan "inte så mycket genomskinligt, men nästan").
        opacity: Math.round((flake ? 0.85 + rnd() * 0.15 : 0.3 + rnd() * 0.15) * 100) / 100,
    }));
}

/**
 * Molnens tjocklek efter SMHI-symbolen (#308, Josef 1/12: "de molnen man ser
 * ... övergå till att vara tjockare eller lättare. men bara subtilt"). 1 =
 * molnen som vanligt; klart väder tunnar ut dem, mulet och nederbörd gör dem
 * lite tätare. Klienten tonar mjukt mellan värdena. Okänt väder = 1.
 */
export function cloudThicknessForSymbol(symbol: number | null | undefined): number {
    switch (symbol) {
        case 1: return 0.6;
        case 2: return 0.72;
        case 3: return 0.85;
        case 4: return 0.92;
        case 5: return 1.05;
        case 6: return 1.15;
        case 7: return 1.1;
        default:
            return typeof symbol === 'number' && symbol >= 8 && symbol <= 27 ? 1.12 : 1;
    }
}

/**
 * Solglöden (#308, Josef 1/12: "om det blir riktigt solit så kan vi väl göra
 * en sån skön solkänsla på kartan"): 0 = ingen, 1 = full. Bara klart eller
 * nästan klart väder, och bara dagtid (7-18 lokal tid, samma natt-gräns som
 * dagchipets måne).
 */
export function sunGlowForSymbol(symbol: number | null | undefined, timeMs: number): number {
    const h = new Date(timeMs).getHours();
    if (h < 7 || h >= 18) return 0;
    if (symbol === 1) return 1;
    if (symbol === 2) return 0.65;
    if (symbol === 3) return 0.3;
    return 0;
}

/** Ett steg i prognosen (samma form som smhiWeather.WeatherStep). */
interface SweepStep { time: number; temp: number; symbol: number }

/**
 * Kommande dagars väder gäller den här timmen (lokal tid): dagchipet visar
 * vädret då (smhiWeather.pickWeatherForDay) och dygnssvepet landar här.
 */
export const WEATHER_DAY_HOUR = 12;
/** Ett prognossteg får ligga högst så här långt från svepets timme. */
const SWEEP_MAX_GAP_MS = 3 * 3600_000;

/**
 * Dygnssvepet (#308, Josef 1/12: "vi kan gå snabbt genom vädret hur det är.
 * så kommer vi fram till kl 12 på dagen typ ... så det sker lite mer när man
 * byter dag"): en ram per hel timme från kl 12 dagen före fram till chipets
 * tid (kl 12, eller just nu idag), där varje ram är det närmaste
 * prognossteget. Ett helt dygn, natten med (Josef 1/12: "nu ändras det ifrån
 * 06:00 till 13:00, men jag vill att det ändras 12:00 till 12:00 nästa dag").
 * Sista ramen bär `target`s väder på chipets tid, så svepet landar exakt på
 * chipets väder och klockan på 12:00 även när närmaste steget ligger kl 13.
 * Timmar utan steg i närheten hoppas över: prognosen börjar ungefär nu, så
 * idag blir svepet bara de senaste timmarna.
 */
export function weatherSweepSteps<T extends SweepStep>(
    steps: readonly T[],
    target: T,
    dayOffset: number,
    now: Date,
): T[] {
    if (steps.length === 0 || !Number.isInteger(dayOffset) || dayOffset < 0) return [];
    const dayHour = new Date(now);
    dayHour.setHours(0, 0, 0, 0);
    dayHour.setDate(dayHour.getDate() + dayOffset);
    dayHour.setHours(WEATHER_DAY_HOUR);
    // Samma klockslag dagen före (setDate håller lokal tid, även över sommartidsbytet).
    const start = new Date(dayHour);
    start.setDate(start.getDate() - 1);
    // Idag slutar svepet NU (chipets "just nu"), andra dagar kl 12.
    const end = dayOffset === 0 ? now.getTime() : dayHour.getTime();
    if (end <= start.getTime()) return [];
    const frames: T[] = [];
    for (let t = start.getTime(); t < end; t += 3600_000) {
        let best: T | null = null;
        let gap = Infinity;
        for (const s of steps) {
            const g = Math.abs(s.time - t);
            if (g < gap) { best = s; gap = g; }
        }
        // Ramen bär svepets egen timme (klockan), stegets väder.
        if (best && gap <= SWEEP_MAX_GAP_MS) frames.push({ ...best, time: t });
    }
    frames.push({ ...target, time: end });
    return frames;
}

/**
 * Partiklarna för nederbörden. Snöblandat = hälften flingor, hälften droppar
 * (räknat på regnets antal). Samma indata ger alltid samma partiklar.
 */
export function precipParticles(p: Precipitation | null): PrecipParticle[] {
    if (!p) return [];
    if (p.kind === 'snow') return make('flake', FLAKES[p.intensity], 1225);
    if (p.kind === 'rain') return make('drop', DROPS[p.intensity], 7331);
    const half = Math.round(DROPS[p.intensity] / 2);
    return [...make('drop', half, 7331), ...make('flake', half, 1225)];
}
