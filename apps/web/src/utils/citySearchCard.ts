// Stadsskärmen i söket (#370): när söktexten ger EN enda stad visas en liten
// skärm överst i listan med stadens kartbild, några av veckans event som
// brickor och stadsnamnet i mitten. Här bor den rena logiken: vilken bild
// staden har, var den är centrerad och vilka brickor som får plats.
//
// Bilden är stadssidans förrenderade kartbild (public/kartbilder/<slug>.webp,
// scripts/render-city-maps.mjs). Måtten och zoomen nedan MÅSTE följa
// CityMapHero (HERO_ZOOM, HERO_IMG_W/H), annars hamnar brickorna fel på bilden.

import { CITIES } from './cityPages';
import { EVENT_CATEGORIES, type EventCategoryType } from './categories';

/** Kakel-zoom (256 px-kakel) som kartbilderna är ritade i = CityMapHeros HERO_ZOOM. */
export const CITY_CARD_ZOOM = 12;
/** Kartbildens mått i CSS-px = CityMapHeros HERO_IMG_W/H. */
export const CITY_CARD_IMG_W = 630;
export const CITY_CARD_IMG_H = 318;

/** Brickans kropp: 32 px bred, står ~40 px över sin spets (CityMapHeroMarkers). */
const BRICK_HALF_W = 18;
const BRICK_H = 42;
/** Minsta avstånd mellan två brickors spetsar. */
const MIN_DIST = 40;
export const CITY_CARD_MAX_BRICKS = 9;

export interface CityCardEvent {
    id: string;
    lat: number;
    lng: number;
    emoji: string;
    /** Kategorins markörfärg, null = mörk bricka. */
    hex: string | null;
    pop?: boolean;
}

export interface CityCardBrick extends CityCardEvent {
    /** Px från skärmens mitt till brickans spets. */
    dx: number;
    dy: number;
}

/** Webbmercator: världs-pixel vid given zoom (samma som CityMapHeros worldPx). */
function worldPx(lat: number, lng: number, zoom: number) {
    const scale = 256 * 2 ** zoom;
    const x = ((lng + 180) / 360) * scale;
    const s = Math.sin((lat * Math.PI) / 180);
    const y = (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * scale;
    return { x, y };
}

/**
 * Skärmens kartbild och mittpunkt för en sökt ort. Orter med stadssida har en
 * förrenderad bild, centrerad på STADSSIDANS punkt (inte sökortens - de kan
 * skilja sig något). Övriga orter får ingen bild (skärmen ritar kartans
 * landfärg) och centreras på sökortens punkt.
 */
export function cityCardBackdrop(city: { name: string; lat: number; lng: number }): {
    src: string | null; lat: number; lng: number;
} {
    const page = CITIES.find(c => c.name === city.name);
    return page
        ? { src: `/kartbilder/${page.slug}.webp`, lat: page.lat, lng: page.lng }
        : { src: null, lat: city.lat, lng: city.lng };
}

/** Kartans event till skärmens underlag: bara det brickan behöver. */
export function cityCardSample(events: Array<{
    id: string; lat: number; lng: number; emoji?: string; category?: string; pop?: boolean;
}>): CityCardEvent[] {
    return events.map(e => {
        const cat = EVENT_CATEGORIES[(e.category && e.category in EVENT_CATEGORIES ? e.category : 'other') as EventCategoryType] as
            { emoji?: string; markerHex?: string } | undefined;
        return {
            id: e.id,
            lat: e.lat,
            lng: e.lng,
            emoji: e.emoji || cat?.emoji || '📍',
            hex: cat?.markerHex ?? null,
            ...(e.pop ? { pop: true } : {}),
        };
    });
}

/**
 * Välj brickorna som ritas på skärmen. Populära först, annars i den ordning
 * de kom (tidsordning). En bricka tas bara om HELA brickan får plats i rutan,
 * inte står för nära en redan vald och inte skymmer stadsnamnet i mitten.
 */
export function pickCityCardBricks(
    events: CityCardEvent[],
    center: { lat: number; lng: number },
    box: {
        /** Halva skärmens bredd och höjd i px. */
        halfW: number; halfH: number;
        /** Halva textrutan i mitten (stadsnamnet och raderna under). */
        textHalfW: number; textHalfH: number;
    },
    max: number = CITY_CARD_MAX_BRICKS,
): CityCardBrick[] {
    const c = worldPx(center.lat, center.lng, CITY_CARD_ZOOM);
    const ordered = [...events.filter(e => e.pop), ...events.filter(e => !e.pop)];
    const picked: CityCardBrick[] = [];
    for (const e of ordered) {
        if (picked.length >= max) break;
        const p = worldPx(e.lat, e.lng, CITY_CARD_ZOOM);
        const dx = Math.round(p.x - c.x);
        const dy = Math.round(p.y - c.y);
        if (Math.abs(dx) > box.halfW - BRICK_HALF_W) continue;
        if (dy - BRICK_H < -box.halfH || dy > box.halfH - 2) continue;
        const overText = Math.abs(dx) < box.textHalfW + BRICK_HALF_W
            && dy > -box.textHalfH && dy - BRICK_H < box.textHalfH;
        if (overText) continue;
        if (picked.some(b => (b.dx - dx) ** 2 + (b.dy - dy) ** 2 < MIN_DIST ** 2)) continue;
        picked.push({ ...e, dx, dy });
    }
    return picked;
}

/** Raden under stadsnamnet - samma ord som stadsraden i söket hade. */
export function cityCardCountText(weekCount: number | null, matchText?: string): string {
    if (weekCount === null) return 'Räknar event…';
    if (matchText) {
        return weekCount === 0
            ? `Inget med ”${matchText}” den närmaste veckan`
            : `${weekCount} med ”${matchText}” den närmaste veckan`;
    }
    return weekCount === 0 ? 'Inget inbokat den närmaste veckan' : `${weekCount} event den närmaste veckan`;
}
