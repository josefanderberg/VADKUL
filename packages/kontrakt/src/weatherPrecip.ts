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
        // Regnet halvgenomskinligt (Josef 1/12: "mer genomskinligt regn").
        opacity: Math.round((flake ? 0.85 + rnd() * 0.15 : 0.2 + rnd() * 0.15) * 100) / 100,
    }));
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
