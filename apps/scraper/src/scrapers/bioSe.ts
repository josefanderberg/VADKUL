/**
 * bio-se — biografernas visningar på bio.se (#298, källgranskningen 29/11 2026).
 *
 * bio.se samlar cirka 150 biografer, mest Folkets Bio och föreningsbiografer.
 * Runt knuten läste 1 552 visningar härifrån i jämförelsefönstret; vi hade 0.
 * Sajten är en Next.js-app som hämtar programmet från sina egna API-vägar
 * (inga nycklar). robots.txt stänger bara /api/session/, som vi inte rör.
 *
 *   GET  https://bio.se/api/cinemas/slug/<slug>
 *        → { id, title, latitude, longitude, street_address, zipcode, city, website_url, … }
 *   POST https://bio.se/api/cinemas/films   { "cinemaId": "<id>" }
 *        → { movies: [{ movie: { title, synopsis, poster_url, genre, rating, run_time },
 *                       sessions: [{ id, show_date_time, payment_link, screen_name, format }] }] }
 *
 * Biografernas adresser (slugs) står i sajtens sitemap (/biografer/<slug>).
 * En rad per visning: varje visning har sin egen bokningsadress
 * (/bokning/cinemaId/<id>/sessionId/<n>), som blir eventets nyckel. Samma
 * regel som biblioteken och BestEvent. show_date_time är svensk tid utan zon.
 * Biografens koordinater följer med som källans egna, så visningen hamnar
 * på huset och inte på ortens mittpunkt.
 */

import { Engine, RawEvent } from '../sources/types';
import { domainLimiter } from '../sources/rateLimiter';
import { decodeHtmlEntities, cleanDescription } from '../utils/text';

const ORIGIN = 'https://bio.se';
const UA = 'VadKul/1.0 (+https://vadkul.se)';

export interface BioSeConfig {
    /** Begränsa till dessa slugs (test, felsökning). Annars alla i sitemapen. */
    slugs?: string[];
    /** Tak på antal biografer per körning (default 400). */
    maxCinemas?: number;
}

export interface BioCinema {
    id: number | string;
    title?: string;
    latitude?: string | number;
    longitude?: string | number;
    street_address?: string;
    zipcode?: string;
    city?: string;
}

export interface BioSession {
    id?: string;
    show_date_time?: string;     // "2026-11-29T15:00:00", svensk tid
    payment_link?: string;       // "/bokning/cinemaId/11740/sessionId/2617"
    screen_name?: string;
    format?: string;
    film_title?: string;
}

export interface BioMovie {
    movie?: { title?: string; synopsis?: string; poster_url?: string; genre?: string; rating?: string; run_time?: string };
    sessions?: BioSession[];
}

/** Biografernas slugs ur sitemapens <loc>-rader. Exporterad för test. */
export function cinemaSlugsFromSitemap(xml: string): string[] {
    const out = new Set<string>();
    for (const m of xml.matchAll(/<loc>\s*https?:\/\/(?:www\.)?bio\.se\/biografer\/([a-z0-9-]+)\/?\s*<\/loc>/gi)) out.add(m[1].toLowerCase());
    return [...out];
}

/** "2026-11-29T15:00:00" → lokal tid. Zonlös text får inte tolkas som UTC. */
function localDateTime(s: string | undefined): Date | null {
    const m = (s ?? '').match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/);
    if (!m) return null;
    const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]));
    return isNaN(d.getTime()) ? null : d;
}

/** Koordinat ur sträng eller tal; bara inom Sverige. */
function coordsOf(c: BioCinema): [number, number] | undefined {
    const lat = Number(c.latitude);
    const lng = Number(c.longitude);
    if (!isFinite(lat) || !isFinite(lng)) return undefined;
    if (lat < 55 || lat > 69.5 || lng < 10.5 || lng > 24.5) return undefined;
    return [lat, lng];
}

/** En visning → RawEvent. Exporterad för test. */
export function mapBioSession(cinema: BioCinema, film: BioMovie, s: BioSession): RawEvent | null {
    const title = decodeHtmlEntities(film.movie?.title || s.film_title || '').replace(/\s+/g, ' ').trim();
    const start = localDateTime(s.show_date_time);
    const link = (s.payment_link || '').trim();
    if (!title || !start || !link.startsWith('/bokning/')) return null;
    const runMin = parseInt(film.movie?.run_time || '', 10);
    const end = runMin > 0 && runMin < 600 ? new Date(start.getTime() + runMin * 60_000) : undefined;
    const house = decodeHtmlEntities(cinema.title || '').trim();
    // "Storgatan 12 Växjö" + "352 31" → "Storgatan 12, 352 31 Växjö"
    const street = (cinema.street_address || '').replace(new RegExp(`\\s+${(cinema.city || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i'), '').trim();
    const address = street ? [street, [cinema.zipcode, cinema.city].filter(Boolean).join(' ')].filter(Boolean).join(', ') : undefined;
    const hints = ['bio', 'film', film.movie?.genre, film.movie?.rating].filter(Boolean).join(' ');
    return {
        externalId: s.id,
        title,
        url: `${ORIGIN}${link}`,
        startDate: start,
        endDate: end,
        hasSpecificTime: true,
        venueName: house || undefined,
        address,
        city: cinema.city || undefined,
        coords: coordsOf(cinema),
        description: film.movie?.synopsis ? cleanDescription(film.movie.synopsis) : undefined,
        imageUrl: film.movie?.poster_url || undefined,
        hostName: house || undefined,
        category: 'stage',
        classifyHints: hints,
    };
}

async function getJson(url: string, init?: RequestInit): Promise<any | null> {
    await domainLimiter.wait(url);
    for (let attempt = 1; attempt <= 2; attempt++) {
        const ac = new AbortController();
        const t = setTimeout(() => ac.abort(), 25_000);
        try {
            const r = await fetch(url, {
                ...init,
                headers: { 'User-Agent': UA, 'Accept': 'application/json', ...(init?.headers || {}) },
                signal: ac.signal,
            });
            // 4xx: adressen finns inte (sajten svarar 400/500-liknande på okända slugs
            // också; bara 5xx provas igen).
            if (r.status >= 400 && r.status < 500) return null;
            if (r.ok) return await r.json();
        } catch {
            // nätfel: ett nytt försök
        } finally {
            clearTimeout(t);
        }
        await new Promise((res) => setTimeout(res, 1500 * attempt));
    }
    throw new Error(`bio.se svarade inte: ${url}`);
}

export const bioSeEngine: Engine = async (config: BioSeConfig, ctx) => {
    let slugs = config?.slugs;
    if (!slugs?.length) {
        await domainLimiter.wait(`${ORIGIN}/sitemap.xml`);
        const res = await fetch(`${ORIGIN}/sitemap.xml`, { headers: { 'User-Agent': UA } });
        if (!res.ok) throw new Error(`bio.se sitemap svarade ${res.status}`);
        slugs = cinemaSlugsFromSitemap(await res.text());
    }
    const max = config?.maxCinemas ?? 400;
    if (slugs.length > max) ctx.warn?.(`${slugs.length} biografer i sitemapen, taket ${max} läses`);
    const events: RawEvent[] = [];
    const seen = new Set<string>();
    let cinemas = 0, withShows = 0, failed = 0, sessions = 0;
    for (const slug of slugs.slice(0, max)) {
        let cinema: BioCinema | null;
        try {
            cinema = await getJson(`${ORIGIN}/api/cinemas/slug/${encodeURIComponent(slug)}`);
        } catch { failed++; continue; }
        if (!cinema || cinema.id == null) continue;
        cinemas++;
        let films: { movies?: BioMovie[] } | null;
        try {
            films = await getJson(`${ORIGIN}/api/cinemas/films`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ cinemaId: String(cinema.id) }),
            });
        } catch { failed++; continue; }
        const movies = films?.movies ?? [];
        if (movies.length) withShows++;
        for (const film of movies) {
            for (const s of film.sessions ?? []) {
                sessions++;
                const ev = mapBioSession(cinema, film, s);
                if (!ev || seen.has(ev.url)) continue;
                // Bortom fönstret: runnern kastar dem ändå, spara minnet.
                if (ev.startDate >= ctx.windowEnd) continue;
                seen.add(ev.url);
                events.push(ev);
            }
        }
    }
    ctx.log(`bio.se: ${slugs.length} biografer i sitemapen, ${cinemas} svarade, ${withShows} med program, ${sessions} visningar → ${events.length} i fönstret`);
    // Någon enstaka biograf kan ligga nere; larma när det är mer än var tionde.
    if (failed > Math.max(2, cinemas * 0.1)) ctx.warn?.(`bio.se: ${failed} anrop misslyckades, programmet är inte helt läst`);
    else if (failed > 0) ctx.log(`bio.se: ${failed} anrop misslyckades`);
    return events;
};
