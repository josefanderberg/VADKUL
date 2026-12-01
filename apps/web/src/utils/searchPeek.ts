/**
 * BILDSTAPELN I SÖKPILLEN (#310, ägarbeslut 1/12, Josef: "den ska alltid
 * visa bilder eventen som är under. men de ska vara där åt vänster i
 * fyrkanter" + samma kväll: "jag menar ju att de som har bilder. så när man
 * klickar på sök alltså de som visas i listan"). Pillen uppe till höger
 * (Sök + filtersymbolen) visar små överlappande fyrkanter med BILDERNA PÅ
 * DE ÖVERSTA EVENTEN I SÖKARKETS LISTA - det man ser när man trycker.
 *
 * Ordningen är listans egen (EventCard tabDays, Alla-fliken utan sökord),
 * byggd med samma hjälpare:
 *  1. de aktivt boostade överst, i tidsordning oavsett dag (boostedRows),
 *  2. sedan dag för dag från den visade dagen inom listans horisont
 *     (eventDays + LIST_HORIZON_DAYS), och inom dagen tidsordning, eller
 *     det närmaste först när kartans filter är på (`nearestFrom`, sökarkets
 *     filterlista), favoritkategorierna först (#271) och boostade först.
 * Ur den ordningen tas de första `max` eventen SOM HAR BILD - bildlösa rader
 * hoppas över (inga emoji-fyrkanter). Har inget event i listan en bild blir
 * stapeln tom och pillen är bara "Sök".
 *
 * Serier (samma föreställning flera dagar) delar ofta både titel och bild -
 * samma bild eller samma titel tas bara en gång, annars blir stapeln tre
 * kopior av samma affisch.
 */
import { eventDays, LIST_HORIZON_DAYS } from './popularList';
import { featuredFirst } from './featured';
import { favoritesFirst } from './favoriteCategories';
import { sortNearestFirst } from './eventSearch';

export interface SearchPeekCandidate {
    id: string;
    title?: string | null;
    time: Date;
    lat?: number | null;
    lng?: number | null;
}

export interface SearchPeekItem<T> {
    evt: T;
    /** Bildadressen (redan tvättad av anroparen). */
    img: string;
}

export interface SearchPeekOptions<T> {
    now: Date;
    /** Kartans visade dag (dayOffset, 0 = idag) - listan börjar där. */
    fromDayOffset: number;
    /** Hur många fyrkanter stapeln högst har. */
    max: number;
    isPast: (e: T) => boolean;
    isFeatured: (e: T) => boolean;
    isFavorite?: (e: T) => boolean;
    /** Tvättad bildadress eller undefined (usableImageUrl hos anroparen). */
    imageOf: (e: T) => string | undefined;
    /** Filterlistans ordning: det närmaste härifrån först inom dagen. */
    nearestFrom?: { lat: number; lng: number } | null;
    /** Event listan inte visar (bortsvepta, det öppna). */
    exclude?: (e: T) => boolean;
}

const titleKey = (t: string | null | undefined): string => (t ?? '').trim().toLowerCase();

/** Listans radordning (se filkommentaren), varje event en gång. */
export function searchListOrder<T extends SearchPeekCandidate>(
    events: readonly T[],
    opts: Omit<SearchPeekOptions<T>, 'max' | 'imageOf'>,
): T[] {
    const { now, fromDayOffset, isPast, isFeatured, isFavorite, nearestFrom, exclude } = opts;
    const kept = exclude ? events.filter(e => !exclude(e)) : [...events];
    const boosted = kept
        .filter(e => isFeatured(e) && !isPast(e))
        .sort((a, b) => a.time.getTime() - b.time.getTime());
    const days = eventDays(kept, Math.max(0, fromDayOffset), now, isPast)
        .filter(day => day.dayOffset < LIST_HORIZON_DAYS)
        .map(day => featuredFirst(
            favoritesFirst(
                nearestFrom ? sortNearestFirst(day.events, nearestFrom) : day.events,
                e => !!isFavorite?.(e),
            ),
            isFeatured,
        ));
    const seen = new Set<string>();
    const out: T[] = [];
    for (const e of [...boosted, ...days.flat()]) {
        if (seen.has(e.id)) continue;
        seen.add(e.id);
        out.push(e);
    }
    return out;
}

export function pickSearchPeek<T extends SearchPeekCandidate>(
    events: readonly T[],
    opts: SearchPeekOptions<T>,
): SearchPeekItem<T>[] {
    const { max, imageOf } = opts;
    if (max <= 0) return [];
    const seenTitles = new Set<string>();
    const seenImages = new Set<string>();
    const out: SearchPeekItem<T>[] = [];
    for (const e of searchListOrder(events, opts)) {
        const img = imageOf(e);
        if (!img || seenImages.has(img)) continue;
        const tk = titleKey(e.title);
        if (tk && seenTitles.has(tk)) continue;
        seenImages.add(img);
        if (tk) seenTitles.add(tk);
        out.push({ evt: e, img });
        if (out.length >= max) break;
    }
    return out;
}
