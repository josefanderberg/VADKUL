/**
 * Snötäcket på kartans mark (#381, Josef 8/12 2026: "kan du gör så det blir
 * snö på backen när det har snöat, alltså tills det blir plusgrader igen").
 *
 * ETT lager i nöjesfältsstilen: en vit yta över hela marken, lagd direkt
 * under vattnet - alltså över landet, skogen, fälten, parkerna och
 * bostadsytorna, men under sjöar, älvar, vägar, hus, etiketter och V2Maps
 * brickor. Inga av markens egna lager målas om, så snön kan aldrig lämna
 * kartan i fel färg. Lagret ligger alltid i stilen med opacitet 0; V2Map
 * tonar det in och ut (`snowOpacity`) när sidan säger att det ligger snö.
 *
 * Snön är inte helt täckande (SNOW_OPACITY): skogens och fältens former anas
 * under, och de vita vägarna går att skilja från marken.
 *
 * BARA INZOOMAT: om det ligger snö avgörs av vädret på plattans ORT
 * (kontraktets snowCover). Utzoomat, där kartan visar flera trakter, tonas
 * täcket bort - Växjös snö ska inte ligga över hela Sverige.
 *
 * Ren modul - bara MapLibre-TYPER, så insättningen går att testa.
 */
import type * as maplibregl from 'maplibre-gl';

export const SNOW_LAYER_ID = 'vadkul-snow';
/** Snöns ton: vit med en aning kallt blått, så vägarnas rena vita syns mot den. */
export const SNOW_COLOR = '#e8eff5';
/** Täckets opacitet när snön ligger. */
export const SNOW_OPACITY = 0.85;
/** Under den här zoomen syns ingen snö, från SNOW_FULL_ZOOM ligger hela täcket. */
export const SNOW_FADE_ZOOM = 7;
export const SNOW_FULL_ZOOM = 9;
/** Så länge tonar snön in eller ut när vädret eller dagen byts. */
export const SNOW_TRANSITION_MS = 1500;

/** Lagrets opacitet: 0 när det är bart, annars täcket som tonar in med zoomen. */
export function snowOpacity(on: boolean): maplibregl.PropertyValueSpecification<number> {
    if (!on) return 0;
    return [
        'interpolate', ['linear'], ['zoom'],
        SNOW_FADE_ZOOM, 0,
        SNOW_FULL_ZOOM, SNOW_OPACITY,
    ];
}

/** Lägg snölagret (osynligt) direkt under vattnet. Finns inget vatten läggs inget lager. */
export function addSnowLayer(style: maplibregl.StyleSpecification) {
    if (!style.layers) return;
    if (style.layers.some(l => l.id === SNOW_LAYER_ID)) return;
    const firstWater = style.layers.findIndex(l =>
        l.id === 'water' || l.id === 'waterway' || l.id === 'water_shadow'
        || ('source-layer' in l && (l['source-layer'] === 'water' || l['source-layer'] === 'waterway')));
    if (firstWater < 0) return;
    const snow: maplibregl.BackgroundLayerSpecification = {
        id: SNOW_LAYER_ID,
        type: 'background',
        paint: {
            'background-color': SNOW_COLOR,
            'background-opacity': 0,
            'background-opacity-transition': { duration: SNOW_TRANSITION_MS, delay: 0 },
        },
    };
    style.layers.splice(firstWater, 0, snow);
}
