/**
 * Malmö Stadsteater: speltillfällena ur teaterns egen kalender (#483).
 *
 *   GET https://www.malmostadsteater.se/kalender
 *
 * Hela spelåret server-renderas på EN sida (199 tillfällen 25/12 2026; ?page=N
 * ger samma svar). Varje kort är `.performance` med produktionens länk, scenen,
 * `<time datetime>` med klockslag och tidszon, och pris.
 *
 * VARFÖR EN EGEN MOTOR: Malmö stads kalender listar föreställningarna med bara
 * spelperioden, och första dagen rullar med kalendern. Varje natt flyttades de
 * till "i dag", så I Skymningslandet låg på juldagen fast den inte spelades.
 * Källan `malmo` hoppar därför över teaterns länkar (excludeUrlPattern).
 *
 * Produktionen har en adress för alla sina tillfällen, så dagen ligger i
 * fragmentet (#2026-12-26), som i riksteatern och hbgevent. INGEN serie-dedup:
 * poängen är att varje speldag syns, och bara speldagarna.
 */

import * as cheerio from 'cheerio';
import { Engine, RawEvent } from '../sources/types';
import { cleanDescription } from '../utils/text';

const BASE = 'https://www.malmostadsteater.se';
const UA = 'VadKul/1.0 (+https://vadkul.se)';
const HOST = 'Malmö Stadsteater';

/** Scenernas adresser enligt teaterns sida "Våra scener och besöksplatser". */
const VENUE_ADDRESS: Record<string, string> = {
    hippodromen: 'Kalendegatan 12',
    studion: 'Kalendegatan 12',
    ateljén: 'Kalendegatan 12',
    intiman: 'Östra Rönneholmsvägen 22',
    rosengård: 'Frölichs väg 4',
};

const squash = (s: string): string => s.replace(/\s+/g, ' ').trim();

/** Kalendersidan → ett RawEvent per speltillfälle. Exporterad för test. */
export function parseMalmoStadsteaterCalendar(html: string): RawEvent[] {
    const $ = cheerio.load(html);
    const out: RawEvent[] = [];
    const seen = new Set<string>();

    $('.performance').each((_, el) => {
        const card = $(el);
        const link = card.find('a.performance__link').first();
        const title = squash(link.text());
        const href = link.attr('href');
        const datetime = card.find('time[datetime]').first().attr('datetime') ?? '';
        const when = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})/.exec(datetime);
        const startDate = new Date(datetime);
        if (!title || !href || !when || isNaN(startDate.getTime())) return;

        // Kursstarter kräver en antagen ansökan och är inget att gå på.
        const status = squash(card.find('.performance__availability').text());
        if (/ansök/i.test(status) || /inställ[dt]/i.test(status)) return;

        const pageUrl = new URL(href, BASE).href.replace(/#.*$/, '');
        // Två föreställningar samma dag: den andra får klockslaget med i nyckeln.
        let url = `${pageUrl}#${when[1]}`;
        if (seen.has(url)) url += `-${when[2]}${when[3]}`;
        if (seen.has(url)) return;
        seen.add(url);

        const scene = squash(card.find('.performance__facility a').first().text());
        const price = squash(card.find('.performance__price-range').text()).replace(/^Pris\s+/i, '');
        const free = price === '0 kr' || /fri entré/i.test(card.find('.price-category').text());

        out.push({
            title,
            startDate,
            hasSpecificTime: true,
            url,
            venueName: scene ? `${scene} (${HOST})` : HOST,
            address: VENUE_ADDRESS[scene.toLowerCase()],
            city: 'Malmö',
            price: free ? 'Gratis' : price || undefined,
            organizer: HOST,
            category: 'teater',
        });
    });
    return out;
}

/** Bild och text ur produktionssidans og-taggar. Exporterad för test. */
export function parseProductionMeta(html: string): { imageUrl?: string; description?: string } {
    const $ = cheerio.load(html);
    const og = (p: string): string | undefined => $(`meta[property="og:${p}"]`).attr('content')?.trim() || undefined;
    const description = og('description') ?? $('meta[name="description"]').attr('content');
    return {
        imageUrl: og('image'),
        description: (description && cleanDescription(description)) || undefined,
    };
}

export const malmoStadsteaterEngine: Engine = async (_config, ctx) => {
    const get = async (url: string): Promise<string | null> => {
        try {
            const res = await fetch(url, {
                headers: { 'User-Agent': UA, Accept: 'text/html' },
                signal: ctx.signal ?? AbortSignal.timeout(30_000),
            });
            if (res.ok) return await res.text();
            ctx.log(`HTTP ${res.status}: ${url}`);
        } catch (err) {
            ctx.log(`${(err as Error).message}: ${url}`);
        }
        return null;
    };

    const html = await get(`${BASE}/kalender`);
    if (!html) { ctx.warn?.('kalendern gick inte att hämta'); return []; }

    const all = parseMalmoStadsteaterCalendar(html);
    if (all.length === 0) ctx.warn?.('kalendern gav inga speltillfällen (ny sidmall?)');
    const inWindow = all.filter((e) => e.startDate >= ctx.windowStart && e.startDate < ctx.windowEnd);

    // En sida per produktion, inte per tillfälle.
    const productions = new Map<string, RawEvent[]>();
    for (const e of inWindow) {
        const page = e.url.replace(/#.*$/, '');
        productions.set(page, [...(productions.get(page) ?? []), e]);
    }
    for (const [page, events] of productions) {
        const detail = await get(page);
        if (!detail) continue;
        const meta = parseProductionMeta(detail);
        for (const e of events) Object.assign(e, meta);
    }

    ctx.log(`${all.length} speltillfällen i kalendern → ${inWindow.length} i fönstret (${productions.size} produktioner)`);
    return inWindow;
};
