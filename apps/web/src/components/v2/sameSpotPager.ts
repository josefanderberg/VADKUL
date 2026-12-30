import type { LinkEvent } from '../../types';
import { isEventPast } from './v2MapBricka';

/**
 * MULTIEVENT-PAGERN "1/4 →" (navraden, till vänster om NÄSTA): i vilken
 * ordning högen bläddras och vilket nummer det valda eventet har.
 *
 * Ordningen är VÄLJARLISTANS (EventCardGroupList): kommande event först,
 * sedan de som har varit, tidsordning inom varje del. Pagern syns sedan #379
 * redan i listläget (Josef 8/12: "den knappen ska också vara ett steg
 * tidigare"), och då ska "1/4" vara listans översta rad och numret stå kvar
 * när man väljer ur listan. Förut gick pagern i ren tidsordning, så en plats
 * med två event som redan varit visade "3/4" på listans första rad.
 *
 * Event utan tid sorteras först, som i listan (tid 0).
 */
export function sameSpotPagerOrder(
    events: readonly LinkEvent[],
    nowMs: number,
    skipIds?: ReadonlySet<string>,
): LinkEvent[] {
    const kept = skipIds ? events.filter(e => !skipIds.has(e.id)) : [...events];
    const t = (e: LinkEvent) => e.time?.getTime() ?? 0;
    const upcoming = kept.filter(e => !isEventPast(e, nowMs)).sort((a, b) => t(a) - t(b));
    const past = kept.filter(e => isEventPast(e, nowMs)).sort((a, b) => t(a) - t(b));
    return [...upcoming, ...past];
}

/**
 * BARA ETT KVAR (#505): har alla event i högen utom ett redan varit finns
 * inget att välja mellan - då öppnas det eventet direkt i stället för
 * väljarlistan. null när noll eller flera är kvar, eller när högen bara har
 * ett event (inget multievent). "Har varit" är kartans gräns (isEventPast).
 */
export function soleUpcomingEvent(events: readonly LinkEvent[], nowMs: number): LinkEvent | null {
    if (events.length < 2) return null;
    const upcoming = events.filter(e => !isEventPast(e, nowMs));
    return upcoming.length === 1 ? upcoming[0] : null;
}

/**
 * Pagerns läge för det valda eventet: numret som visas (1-baserat) och vart
 * pilen tar en (runt till början efter sista). Står det valda inte i högen
 * räknas det som första platsen, som pagern alltid gjort. Under två event
 * finns inget att bläddra till.
 */
export function sameSpotPagerStep(
    order: readonly LinkEvent[],
    selectedId: string | null | undefined,
): { position: number; next: LinkEvent | null } {
    const found = selectedId ? order.findIndex(e => e.id === selectedId) : -1;
    const idx = found < 0 ? 0 : found;
    return {
        position: idx + 1,
        next: order.length < 2 ? null : order[(idx + 1) % order.length],
    };
}
