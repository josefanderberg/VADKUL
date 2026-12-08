/**
 * TILLBAKA TILL DÄR DU ÄR (#380, Josef 8/12: "om webbläsaren eller appen vet
 * var jag är ... då ska det ju komma upp en sådan tillbakaknapp uppe vid
 * ortsnamnet, så att man kan ta sig tillbaka till där man är om man vandrar
 * bort på kartan").
 *
 * Ren logik för knappen bredvid stadsplattan: NÄR den syns och VILKEN zoom
 * hoppet hem landar på. Själva hoppet är ett vanligt stadshopp i page.tsx
 * (flyToPoint), så reveal-ankaret flyttas och brickorna tänds.
 *
 * Knappen frågar ALDRIG efter platsen (platsfrågan kommer aldrig vid
 * sidladdning, kart-ui 10/10): utan känd position finns ingen knapp.
 */
import { isInVisibleMapArea, type MapBounds } from './viewportTour';

type LatLng = { lat: number; lng: number };

export interface BackToMeInput {
    /** Användarens position (den blå pricken), null tills den är känd. */
    pos: LatLng | null;
    /** Kartans ruta just nu (moveend). */
    bounds: MapBounds | null;
    /** Den lugnade kopian av rutan (uppdateras när kameran stått still en stund). */
    settledBounds: MapBounds | null;
    /** Kartans zoom just nu. */
    zoom: number | null;
    /** Under den här zoomen visar plattan "Sverige": man är inte längre "där". */
    awayBelowZoom: number;
    /** Mitt i ett stadshopp beskriver rutan förra vyn - då syns ingen knapp. */
    jumping: boolean;
    /** Andel av rutans höjd nedifrån som ett öppet kort täcker (0 = inget). */
    coveredFraction?: number;
}

/**
 * Har man vandrat bort från sin position? Ja när kartan är utzoomad till
 * Sverige-nivå, eller när pricken ligger utanför den synliga kartan. Rutan
 * måste vara utanför i BÅDE den levande och den lugnade rutan: den lugnade
 * gör att knappen inte blinkar fram mitt i en panorering, den levande att
 * den försvinner direkt när man landat hemma igen.
 */
export function showBackToMe(input: BackToMeInput): boolean {
    const { pos, bounds, settledBounds, zoom, awayBelowZoom, jumping, coveredFraction = 0 } = input;
    if (!pos || jumping || zoom === null || !bounds) return false;
    if (!Number.isFinite(pos.lat) || !Number.isFinite(pos.lng)) return false;
    if (zoom < awayBelowZoom) return true;
    if (!settledBounds) return false;
    const away = (b: MapBounds) => !isInVisibleMapArea(pos.lat, pos.lng, b, coveredFraction);
    return away(bounds) && away(settledBounds);
}

/**
 * Zoomen hoppet hem landar på: stadsvyn (samma som varje stadslandning),
 * eller den zoom man redan står på om man är inzoomad närmare än så - då
 * ska man se sina egna kvarter, inte kastas ut till hela orten.
 */
export function backToMeZoom(currentZoom: number | null, landingZoom: number): number {
    return currentZoom !== null && Number.isFinite(currentZoom) && currentZoom > landingZoom
        ? currentZoom
        : landingZoom;
}
