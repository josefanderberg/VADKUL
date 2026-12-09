/**
 * HELA DEN VALDA BRICKAN SKA SYNAS (#409, ägarbeslut 9/12, Josef: "Ja, flytta
 * kartan" på frågan om kartan ska flytta sig så att hela den stora valda
 * brickan syns när den hamnar för nära kanten). Recentern (V2Map
 * recenterOnSelected) stod still så länge SPETSEN syntes, men den valda
 * brickan är stor (SELECTED_MARKER_SCALE x PHOTO_GROW) och har kortet med
 * titel och tid under spetsen - nära överkanten eller sidan skars den av.
 * Ersätter "inga down-hopp för synliga brickor" (topMargin = 0).
 *
 * Här räknas bara hur långt brickan behöver flyttas på skärmen för att få
 * plats i den användbara ytan, så lite som möjligt. Ren logik, testad.
 */
import { SELECTED_MARKER_SCALE } from './v2MapBricka';
import { PHOTO_GROW } from './v2MapSelectedInfo';

/** Hur långt den valda markören når från spetsen, i skärm-px. */
export type PinExtent = { up: number; half: number; down: number; infoHalf: number };

// DOM-brickan (.pin-element 44 x 52, .pin-bubble 44 px droppe vars runda topp
// står 52 px över spetsen) plus luft för "+N"-pillen, stjärnan och
// kategorimärket som sticker ut i hörnen. Skalas runt spetsen.
const PIN_UP_PX = 58;
const PIN_HALF_PX = 28;
// Kortet under spetsen (.pin-info): 5 px ner, två titelrader och tidsraden,
// högst 190 px brett. Skalas inte med brickan.
const INFO_DOWN_PX = 60;
const INFO_HALF_PX = 95;

/** Den valda markörens utsträckning vid full storlek (stor direkt sedan #405). */
export const SELECTED_PIN_EXTENT: PinExtent = {
    up: PIN_UP_PX * SELECTED_MARKER_SCALE * PHOTO_GROW,
    half: PIN_HALF_PX * SELECTED_MARKER_SCALE * PHOTO_GROW,
    down: INFO_DOWN_PX,
    infoHalf: INFO_HALF_PX,
};

/** Den användbara ytan i skärm-px: under toppraden, ovanför eventkortet. */
export type FitArea = { left: number; top: number; right: number; bottom: number };
/** Toppraden (stadsplattan 44 px och sökpillen, 16 px från kanten) plus luft. */
export const SELECTED_FIT_TOP_PX = 76;
/** Luft mot skärmens sidor. */
export const SELECTED_FIT_SIDE_PX = 8;

// Mindre än så här flyttar vi inte - ett ryck på ett par pixlar syns bara som skak.
const MIN_NUDGE_PX = 4;

function shift(lo: number, hi: number, areaLo: number, areaHi: number): number {
    if (hi - lo > areaHi - areaLo) return areaLo - lo; // får inte plats: visa början (toppen/vänsterkanten)
    if (lo < areaLo) return areaLo - lo;
    if (hi > areaHi) return areaHi - hi;
    return 0;
}

/**
 * Hur många px brickan ska flyttas på skärmen (dx åt höger, dy nedåt) så att
 * hela markören med kortet hamnar i `area`. 0, 0 = den får redan plats (eller
 * det behövs bara ett par px). Kartan panoreras åt motsatt håll.
 */
export function selectedPinNudge(tip: { x: number; y: number }, area: FitArea, ext: PinExtent = SELECTED_PIN_EXTENT): { dx: number; dy: number } {
    const half = Math.max(ext.half, ext.infoHalf);
    let dx = shift(tip.x - half, tip.x + half, area.left, area.right);
    let dy = shift(tip.y - ext.up, tip.y + ext.down, area.top, area.bottom);
    if (Math.abs(dx) < MIN_NUDGE_PX) dx = 0;
    if (Math.abs(dy) < MIN_NUDGE_PX) dy = 0;
    return { dx, dy };
}
