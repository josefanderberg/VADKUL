/**
 * optimizely-events — Engine för Optimizely/EPiServer-kommunernas
 * `/api/v1/eventsselection`-endpoint.
 *
 * Upptäckt 2026-08-26 på vallentuna.se: kalendersidan är en JS-vy som hämtar
 * hela kalendern i ETT anrop.
 *
 *   GET https://<kommun>.se/api/v1/eventsselection?CurrentPageId=<guid>
 *
 * Öppet, ingen auth, ingen paginering — 82 event i ett svar. `CurrentPageId`
 * är kalendersidans innehålls-GUID och står i sidans egen XHR.
 *
 * Fältkvalitet (Vallentuna, 82 event 2026-08-26):
 *   - Dates[]                 förekomstserie med StartDate/StopDate (ISO+offset)
 *   - Location                venue-namn
 *   - ImageUrl, Excerpt, Categories
 *   - Url                     relativ sidsökväg
 *
 * FÄLLA: toppnivåns `StartDate`/`StopDate` är NULL för återkommande event —
 * de riktiga datumen ligger bara i `Dates[]`. Läser man toppnivån tappar man
 * hela serien. `FirstStartOccurence` finns men pekar på seriens FÖRSTA
 * tillfälle, som ofta ligger i det förflutna.
 *
 * En rad per tillfälle → serie-dedup på (titel) behåller första kommande.
 *
 * VARIANT `listApi: 'eventlistpage'` (partille.se, 28/11 2026, #300): listan
 * ritas av Vue-komponenten <events-search> ur ett annat öppet API.
 *
 *   GET https://www.partille.se/_api/eventlistpage/events?take=500&expandOccurrences=false
 *   → { TotalHits: 84, EventPageHits: [{ Title, Url, EventFromDate, EventToDate,
 *        Category, PageImage, Location, HasMultipleDates, IsNextOccurrenceCancelled }] }
 *
 * `Url` är protokoll-relativ ("//www.partille.se/…"), `EventFromDate` är lokal
 * tid utan zon och pekar på NÄSTA tillfälle, `PageImage` är rotrelativ.
 * Sitemapen bar 8 av de 84 eventen, så sitemap-källan gav 11 per körning.
 */

import { Engine, RawEvent } from '../sources/types';
import { cleanDescription } from '../utils/text';
import { dedupeSeries } from './pro';

const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

export interface OptimizelyEventsConfig {
    /** Sajtens bas, t.ex. https://www.vallentuna.se */
    baseUrl: string;
    /** Kalendersidans innehålls-GUID (ur sidans XHR). Krävs för eventsselection. */
    currentPageId?: string;
    /** Annan lista än /api/v1/eventsselection, se filhuvudet. */
    listApi?: 'eventlistpage';
    defaultCity?: string;
}

interface ListPageHit {
    Title?: string;
    Url?: string;
    EventFromDate?: string | null;
    EventToDate?: string | null;
    Category?: string | null;
    PageImage?: string | null;
    Location?: string | null;
    IsNextOccurrenceCancelled?: boolean;
}

/** Mappa en eventlistpage-träff → RawEvent. Exporterad för test. */
export function mapEventListPageHit(h: ListPageHit, cfg: OptimizelyEventsConfig): RawEvent | null {
    const title = h.Title?.trim();
    const raw = h.Url?.trim();
    if (!title || !raw || !h.EventFromDate || h.IsNextOccurrenceCancelled) return null;
    let url: string;
    try { url = new URL(raw.startsWith('//') ? `https:${raw}` : raw, cfg.baseUrl).toString(); } catch { return null; }
    // Ingen zon i värdet: tolkas som lokal tid, vilket är vad sajten menar.
    const start = new Date(h.EventFromDate);
    if (isNaN(start.getTime())) return null;
    const stop = h.EventToDate ? new Date(h.EventToDate) : null;
    let imageUrl: string | undefined;
    if (h.PageImage) { try { imageUrl = new URL(h.PageImage, cfg.baseUrl).toString(); } catch { /* trasig bildadress */ } }
    return {
        title,
        startDate: start,
        endDate: stop && !isNaN(stop.getTime()) && stop > start ? stop : undefined,
        url,
        venueName: h.Location?.trim() || undefined,
        city: cfg.defaultCity,
        imageUrl,
        category: h.Category?.trim() || undefined,
        hasSpecificTime: !/T00:00:00/.test(h.EventFromDate) ? true : undefined,
    };
}

interface OptiDate { StartDate?: string; StopDate?: string }
interface OptiEvent {
    Name?: string;
    Url?: string;
    Excerpt?: string;
    StartDate?: string | null;
    StopDate?: string | null;
    Dates?: OptiDate[];
    ImageUrl?: string;
    Location?: string;
    Categories?: string[];
}

/** Mappa en post → ett RawEvent per tillfälle. Exporterad för test. */
export function mapOptiEvent(
    e: OptiEvent,
    cfg: OptimizelyEventsConfig,
): RawEvent[] {
    const title = e.Name?.trim();
    const path = e.Url?.trim();
    if (!title || !path) return [];

    let url: string;
    try { url = new URL(path, cfg.baseUrl).toString(); } catch { return []; }

    // Dates[] är sanningen; toppnivåns StartDate är null för serier.
    const occs: OptiDate[] = e.Dates?.length
        ? e.Dates
        : (e.StartDate ? [{ StartDate: e.StartDate, StopDate: e.StopDate ?? undefined }] : []);
    if (!occs.length) return [];

    const description = cleanDescription(e.Excerpt || '') || undefined;
    const imageUrl = e.ImageUrl
        ? (() => { try { return new URL(e.ImageUrl!, cfg.baseUrl).toString(); } catch { return undefined; } })()
        : undefined;

    const out: RawEvent[] = [];
    for (const o of occs) {
        if (!o.StartDate) continue;
        const start = new Date(o.StartDate);
        if (isNaN(start.getTime())) continue;
        const stop = o.StopDate ? new Date(o.StopDate) : null;
        out.push({
            title,
            startDate: start,
            endDate: stop && !isNaN(stop.getTime()) && stop > start ? stop : undefined,
            url: `${url}#${o.StartDate.slice(0, 10)}`,
            venueName: e.Location?.trim() || undefined,
            city: cfg.defaultCity,
            description,
            imageUrl,
            category: e.Categories?.[0],
            hasSpecificTime: !/T00:00:00/.test(o.StartDate) ? true : undefined,
        });
    }
    return out;
}

export const optimizelyEventsEngine: Engine = async (config: OptimizelyEventsConfig, ctx) => {
    if (config.listApi === 'eventlistpage') {
        const api = `${config.baseUrl.replace(/\/$/, '')}/_api/eventlistpage/events?take=500&expandOccurrences=false`;
        const res = await fetch(api, {
            headers: { 'User-Agent': UA, Accept: 'application/json' },
            signal: ctx.signal ?? AbortSignal.timeout(30_000),
        });
        // Kasta hellre än att ge 0 event: ett fel ska synas som ett fel.
        if (!res.ok) throw new Error(`eventlistpage HTTP ${res.status}`);
        const data = await res.json() as { TotalHits?: number; EventPageHits?: ListPageHit[] };
        const hits = data.EventPageHits ?? [];
        const events = hits.map((h) => mapEventListPageHit(h, config)).filter((e): e is RawEvent => !!e);
        ctx.log(`eventlistpage: ${hits.length} poster (TotalHits=${data.TotalHits}) → ${events.length} event`);
        if (typeof data.TotalHits === 'number' && hits.length < data.TotalHits) {
            ctx.warn?.(`eventlistpage: läste ${hits.length} av ${data.TotalHits} poster`);
        }
        return events;
    }
    if (!config.currentPageId) throw new Error('optimizely-events: currentPageId saknas');
    const url = `${config.baseUrl.replace(/\/$/, '')}/api/v1/eventsselection`
        + `?CurrentPageId=${encodeURIComponent(config.currentPageId)}`;
    let raw: unknown;
    try {
        const res = await fetch(url, {
            headers: { 'User-Agent': UA, Accept: 'application/json' },
            signal: ctx.signal ?? AbortSignal.timeout(30_000),
        });
        if (!res.ok) { ctx.log(`eventsselection HTTP ${res.status}`); return []; }
        raw = await res.json();
    } catch (err) {
        ctx.log(`eventsselection-fel: ${(err as Error).message}`);
        return [];
    }
    if (!Array.isArray(raw)) { ctx.log('eventsselection gav icke-lista'); return []; }

    const all: RawEvent[] = [];
    for (const e of raw as OptiEvent[]) all.push(...mapOptiEvent(e, config));
    const inWindow = all.filter((e) => e.startDate >= ctx.windowStart && e.startDate < ctx.windowEnd);
    const deduped = dedupeSeries(inWindow.sort((a, b) => a.startDate.getTime() - b.startDate.getTime()));
    ctx.log(`eventsselection: ${(raw as OptiEvent[]).length} poster → ${all.length} tillfällen → ${deduped.length} efter serie-dedup`);
    return deduped;
};
