/**
 * stockholm-kalendarium — Stockholms stads samlade kalendarium på start.stockholm.
 *
 * Kalendariet samlar eventen från stadens alla sajter (upplev.stockholm,
 * ung.stockholm, senior.stockholm, stadsmuseet.stockholm, stadsarkivet.stockholm …)
 * i EN lista som bläddras:
 *
 *   GET https://start.stockholm/aktuellt/?t=event&sida=N      (N från 1)
 *
 * 9 kort per sida, stigande på startdatum, inte kumulativ. Fler sidor finns så
 * länge sidan har `a.paging-item--next`. 30 dagar var cirka 44 sidor och 390
 * kort den 28/11 2026.
 *
 * Bakgrund (#300): scrapers/upplev-stockholm.ts utgår från att listan är
 * "hårdkapad till 9 kurerade event" utan paginering och letar i stället
 * eventlänkar på containersidor. Det stämde inte: `sida`-parametern bläddrar.
 * Spegeln hade 9 kommande event härifrån när kalendariet hade 390.
 *
 * Kortet bär allt utom beskrivningen:
 *   <div class="card">
 *     <img src="/optimized/…jpg">
 *     <a class="expanded-link" href="https://ung.stockholm/aktuellt/kalendarium/2026/11/discgolf/">Discgolf</a>
 *     <p><span class="t-bold">Datum:</span> <time datetime='2026-11-30'>30</time> november</p>
 *     <p><span class="t-bold">Tid:</span> <time datetime="13.00">13.00</time>–<time datetime="16.00">16.00</time></p>
 *     <p><span class="t-bold">Plats:</span> Karlavägen 32C</p>
 *
 * Två <time> i datumraden är ett intervall (start och slut). En serie har ett
 * kort och en egen adress per tillfälle, så adressen är unik per rad.
 * Adresserna på start.stockholm själv är rotrelativa, övriga sajter absoluta.
 * Samma adresser som upplev-stockholm-skraparen sparar.
 *
 * Beskrivningen hämtas ur detaljsidan (og:description), bara för adresser vi
 * inte redan har.
 */

import https from 'https';
import * as cheerio from 'cheerio';
import { Engine, RawEvent } from '../sources/types';
import { domainLimiter } from '../sources/rateLimiter';
import { decodeHtmlEntities } from '../utils/text';
import { isMunicipalMeeting } from '../sources/engines/sitevision';

const LIST_URL = 'https://start.stockholm/aktuellt/';
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';
const DEFAULT_MAX_PAGES = 150;
const MAX_DETAIL_FETCH = 500;

export interface StockholmKalendariumConfig {
    /** Tak på antal listsidor per körning (default 150 = 1 350 kort). */
    maxPages?: number;
    /** Hämta inte beskrivningar ur detaljsidorna. */
    skipDetails?: boolean;
}

export interface KalendariumCard {
    url: string;
    title: string;
    /** Datumradens dagar (ÅÅÅÅ-MM-DD): en dag, eller start och slut. */
    dates: string[];
    /** Tidsradens klockslag ("13.00"): start och ev. slut. */
    times: string[];
    place: string;
    image?: string;
}

/** Sajtens namn ur värden, som arrangör på eventet. */
const HOST_NAMES: Record<string, string> = {
    'upplev.stockholm': 'Upplev Stockholm',
    'ung.stockholm': 'Ung i Stockholm',
    'senior.stockholm': 'Senior i Stockholm',
    'stadsmuseet.stockholm': 'Stadsmuseet',
    'medeltidsmuseet.stockholm': 'Medeltidsmuseet',
    'stadsarkivet.stockholm': 'Stadsarkivet',
    'biblioteket.stockholm.se': 'Stockholms stadsbibliotek',
    'kulturskolan.stockholm': 'Kulturskolan Stockholm',
};


/** Läs korten ur en listsida. Exporterad för test. */
export function parseKalendariumCards(html: string): KalendariumCard[] {
    const $ = cheerio.load(html);
    const out: KalendariumCard[] = [];
    $('div.card').each((_i, el) => {
        const a = $(el).find('a.expanded-link').first();
        const href = (a.attr('href') || '').trim();
        const title = decodeHtmlEntities(a.text()).replace(/\s+/g, ' ').trim();
        if (!href || !title || !/\/kalendarium\//.test(href)) return;
        let url: string;
        try { url = new URL(href, LIST_URL).toString(); } catch { return; }

        const card: KalendariumCard = { url, title, dates: [], times: [], place: '' };
        $(el).find('.card-inner-info p').each((_j, p) => {
            const label = $(p).find('.t-bold').first().text().replace(/\s+/g, ' ').trim().replace(/:$/, '').toLowerCase();
            if (label === 'datum') {
                $(p).find('time[datetime]').each((_k, t) => {
                    const d = ($(t).attr('datetime') || '').trim();
                    if (/^\d{4}-\d{2}-\d{2}$/.test(d)) card.dates.push(d);
                });
            } else if (label === 'tid') {
                $(p).find('time[datetime]').each((_k, t) => {
                    const v = ($(t).attr('datetime') || '').trim();
                    if (/^\d{1,2}[.:]\d{2}$/.test(v)) card.times.push(v);
                });
            } else if (label === 'plats') {
                card.place = decodeHtmlEntities($(p).clone().children('.t-bold').remove().end().text()).replace(/\s+/g, ' ').trim();
            }
        });
        const img = $(el).find('img[src]').first().attr('src');
        if (img) { try { card.image = new URL(img, LIST_URL).toString(); } catch { /* trasig bildadress */ } }
        if (card.dates.length > 0) out.push(card);
    });
    return out;
}

function at(day: string, clock: string | undefined): Date {
    const [y, m, d] = day.split('-').map((n) => parseInt(n, 10));
    const c = clock?.match(/^(\d{1,2})[.:](\d{2})$/);
    return new Date(y, m - 1, d, c ? parseInt(c[1], 10) : 0, c ? parseInt(c[2], 10) : 0);
}

/** Kort → RawEvent. Exporterad för test. */
export function mapKalendariumCard(card: KalendariumCard): RawEvent | null {
    // Nämnd- och fullmäktigemöten ligger i samma lista som evenemangen.
    if (isMunicipalMeeting(card.title)) return null;
    // Rent digitala träffar har ingen plats att sätta på kartan ("Digitalt på zoom").
    if (/^\s*(?:online\b|digitalt\b|zoom\b|teams\b|via\s+(?:zoom|teams))/i.test(card.place)) return null;
    const startDay = card.dates[0];
    const endDay = card.dates[1] && card.dates[1] > startDay ? card.dates[1] : undefined;
    const startDate = at(startDay, card.times[0]);
    if (isNaN(startDate.getTime())) return null;
    // Slut: intervallets sista dag (med sluttiden om den finns), annars samma dags sluttid.
    const endDate = endDay ? at(endDay, card.times[1] ?? '23.59') : card.times[1] ? at(startDay, card.times[1]) : undefined;

    // "Tensta centrum, Tenstagången 25" → lokal + gatuadress. En ren gatuadress blir adress.
    const place = card.place;
    const cut = place.indexOf(',');
    const first = (cut > 0 ? place.slice(0, cut) : place).trim();
    const rest = cut > 0 ? place.slice(cut + 1).trim() : '';
    const isStreet = (s: string): boolean => /\d/.test(s) && /[a-zåäö]/i.test(s);
    let host = 'Stockholms stad';
    try { host = HOST_NAMES[new URL(card.url).hostname.replace(/^www\./, '')] ?? host; } catch { /* behåll */ }

    return {
        title: card.title,
        url: card.url,
        startDate,
        endDate: endDate && endDate > startDate ? endDate : undefined,
        hasSpecificTime: card.times.length > 0,
        venueName: first && !isStreet(first) ? first : undefined,
        address: isStreet(first) ? place : rest && isStreet(rest) ? rest : undefined,
        city: 'Stockholm',
        hostName: host,
        imageUrl: card.image,
    };
}

/**
 * Hämta över IPv4. start.stockholm har en AAAA-post vars väg inte svarar från
 * minin, och nodes fetch ger då ETIMEDOUT inom nattkedjans anslutningstid
 * (curl klarar sidan på 0,4 s). node:https med family 4 är oberoende av
 * NODE_OPTIONS.
 */
function getOnce(url: string, redirects = 3): Promise<string | null> {
    return new Promise((resolve) => {
        const req = https.get(url, {
            family: 4,
            timeout: 25_000,
            headers: { 'User-Agent': UA, 'Accept': 'text/html,application/xhtml+xml', 'Accept-Language': 'sv-SE,sv;q=0.9' },
        }, (res) => {
            const code = res.statusCode ?? 0;
            if (code >= 300 && code < 400 && res.headers.location && redirects > 0) {
                res.resume();
                resolve(getOnce(new URL(res.headers.location, url).toString(), redirects - 1));
                return;
            }
            if (code !== 200) { res.resume(); resolve(null); return; }
            const chunks: Buffer[] = [];
            res.on('data', (c: Buffer) => chunks.push(c));
            res.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
            res.on('error', () => resolve(null));
        });
        req.on('timeout', () => req.destroy());
        req.on('error', () => resolve(null));
    });
}

async function fetchPage(url: string): Promise<string | null> {
    await domainLimiter.wait(url);
    for (let attempt = 1; attempt <= 3; attempt++) {
        const html = await getOnce(url);
        if (html) return html;
        await new Promise((r) => setTimeout(r, 800 * attempt));
    }
    return null;
}

export const stockholmKalendariumEngine: Engine = async (config: StockholmKalendariumConfig, ctx) => {
    const maxPages = config?.maxPages ?? DEFAULT_MAX_PAGES;
    const windowEndDay = ctx.windowEnd.toISOString().slice(0, 10);
    const events: RawEvent[] = [];
    const seen = new Set<string>();
    let cards = 0;
    let meetings = 0;
    let page = 1;
    let reachedEnd = false;

    for (; page <= maxPages; page++) {
        const html = await fetchPage(`${LIST_URL}?t=event&sida=${page}`);
        if (!html) {
            ctx.warn?.(`kalendariets sida ${page} gick inte att hämta, ${cards} kort lästa`);
            break;
        }
        const batch = parseKalendariumCards(html);
        if (batch.length === 0) { reachedEnd = true; break; }
        cards += batch.length;
        for (const card of batch) {
            if (seen.has(card.url)) continue;
            seen.add(card.url);
            const ev = mapKalendariumCard(card);
            if (ev) events.push(ev); else meetings++;
        }
        // Listan är sorterad på startdatum: när sidans första kort börjar efter
        // fönstret finns inget mer att hämta.
        if (batch[0].dates[0] >= windowEndDay) { reachedEnd = true; break; }
        if (!/paging-item--next/.test(html)) { reachedEnd = true; break; }
    }
    if (!reachedEnd && page > maxPages) {
        ctx.warn?.(`sidtaket ${maxPages} nått efter ${cards} kort, fönstret är inte läst till slut`);
    }
    ctx.log(`kalendariet: ${page} sidor, ${cards} kort, ${events.length} event (${meetings} sammanträden bortvalda)`);

    // Beskrivning ur detaljsidan, bara för adresser vi inte har.
    if (!config?.skipDetails) {
        let fetched = 0;
        for (const ev of events) {
            if (fetched >= MAX_DETAIL_FETCH) break;
            if (ev.startDate >= ctx.windowEnd) continue;
            if (!ctx.refreshKnown && ctx.isKnownUrl && (await ctx.isKnownUrl(ev.url))) continue;
            const html = await fetchPage(ev.url);
            fetched++;
            if (!html) continue;
            const $ = cheerio.load(html);
            const desc = decodeHtmlEntities(
                $('meta[property="og:description"]').attr('content') || $('meta[name="description"]').attr('content') || '',
            ).replace(/\s+/g, ' ').trim();
            if (desc.length >= 20) ev.description = desc;
        }
        if (fetched > 0) ctx.log(`kalendariet: ${fetched} detaljsidor lästa för beskrivning`);
    }
    return events;
};
