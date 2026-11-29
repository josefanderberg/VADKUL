/**
 * Startklockan för ett event vars datum saknar klockslag, ur sidans text
 * (#298, mätt mot Runt knutens tider 29/11 2026). Delas av sitemap- och
 * wp-rest-motorerna.
 */

/** Meningen före position `at` (högst 120 tecken), för att läsa vad ett klockslag hör till. */
function sentenceBefore(text: string, at: number): string {
    const before = text.slice(Math.max(0, at - 120), at);
    const cut = [...before.matchAll(/[.!?]\s+(?=\p{Lu})/gu)].pop();
    return cut ? before.slice((cut.index ?? 0) + cut[0].length) : before;
}

/** Öppet-, telefon- och besökstider, veckodagsspann ("Måndag–fredag klockan 10–16"). */
const OPENING_HOURS = /(?:öpp(?:et|en|ettider|nar)|telefontid(?:er)?|besökstid(?:er)?|expeditionstid(?:er)?|besök:)|(?:mån|tis|ons|tors|fre|lör|sön)(?:dag(?:ar)?)?\s*[-–]\s*(?:mån|tis|ons|tors|fre|lör|sön)(?:dag(?:ar)?)?\b/i;
/** Sidans publiceringstid ("Publicerad: 26 november, 2026 kl 11:49"). */
const PUBLISH_TIME = /(?:publicerad|uppdaterad|ändrad|skapad|senast)\b[^.]*$/i;

/**
 * Tidsintervall i texten ("14.00 – 18.00", "14.00 – till 18.00", "09:30 till
 * 11:00") i textordning, som minuter efter midnatt. `opening` = intervallet
 * hör till lokalens öppettider, inte eventet. Exporterad för test.
 */
export function rangeClocks(text: string): { start: number; end: number; opening: boolean; at: number }[] {
    const out: { start: number; end: number; opening: boolean; at: number }[] = [];
    const re = /\b(\d{1,2})[:.](\d{2})\s*(?:[-–—‐]\s*(?:till\s+)?|till\s+)(?:kl\.?\s*)?(\d{1,2})[:.](\d{2})\b/gi;
    for (const m of text.matchAll(re)) {
        const [h1, m1, h2, m2] = [m[1], m[2], m[3], m[4]].map((x) => parseInt(x, 10));
        if (h1 > 23 || h2 > 23 || m1 > 59 || m2 > 59) continue;
        const at = m.index ?? 0;
        out.push({ start: h1 * 60 + m1, end: h2 * 60 + m2, opening: OPENING_HOURS.test(sentenceBefore(text, at)), at });
    }
    return out;
}

/** Fristående klockslag i texten, utan sidans publiceringstid. */
function textClocks(text: string): { h: number; m: number }[] {
    const out: { h: number; m: number }[] = [];
    for (const mt of text.matchAll(/(?:kl[.\s]*)?\b(\d{1,2})[:.](\d{2})\b/gi)) {
        const h = parseInt(mt[1], 10), m = parseInt(mt[2], 10);
        if (h > 23 || m > 59) continue;
        if (PUBLISH_TIME.test(text.slice(Math.max(0, (mt.index ?? 0) - 40), mt.index ?? 0))) continue;
        out.push({ h, m });
    }
    return out;
}

/**
 * Startklockan för en sida vars datum saknar klockslag (#298, mätt mot Runt
 * knutens tider 29/11 2026: 507 → 597 rätt av 715 sitemap-sidor).
 *
 *  1. Ett tidsintervall efter rubriken ger sin START: "Tid: 15.00–17.00"
 *     (Norrtälje; längre ner "Cafeterian öppen från 13:00"). Öppettider och
 *     telefontider räknas inte (Avestas kontaktcenter står före eventet).
 *  2. Annars första klockslaget: <time>-element före texten, utan intervallens
 *     SLUT och sidans publiceringstid. Den gamla regeln "kvällstid först" tog
 *     sluttiden ur "08.00 - 18.00" (Mullsjö, Tyresö, Upplands Väsby, Bollnäs)
 *     och föreställningar längre ner på sidan (Operan).
 *  3. Huvudinnehållet först; saknar det klockslag läses texten från rubriken
 *     (Kulturkvarteret: tiden står i rubrikraden utanför .content; Motala:
 *     "Tid: 15 december klockan 09.30-11.00" i en sidoruta).
 */
export function pickStartClock(opts: {
    timeEls: { h: number; m: number }[];
    semantic: string;
    anchored: () => string;
    title: string;
}): { h: number; m: number } | null {
    const primary = (opts.semantic || '').replace(/\s+/g, ' ').slice(0, 4000);
    const texts = primary.trim() ? [primary] : [];
    let anchoredText: string | null = null;
    const anchored = () => (anchoredText ??= opts.anchored());
    const t40 = opts.title.replace(/\s+/g, ' ').slice(0, 40);
    const rangeIn = (text: string) => {
        const titleAt = t40 ? text.indexOf(t40) : -1;
        return rangeClocks(text).find((r) => !r.opening && (titleAt < 0 || r.at >= titleAt));
    };
    for (const text of [...texts, anchored()]) {
        const r = rangeIn(text);
        if (r) return { h: Math.floor(r.start / 60), m: r.start % 60 };
    }
    for (const text of [...texts, anchored()]) {
        const ends = new Set(rangeClocks(text).map((r) => r.end));
        const pool = [...opts.timeEls, ...textClocks(text)].filter((c) => !ends.has(c.h * 60 + c.m));
        if (pool.length) return pool[0];
    }
    return opts.timeEls[0] ?? null;
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'maj', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec'];

/**
 * Klockslaget på raden med eventets egen dag, för sidor som listar flera
 * tillfällen ("Tisdag 1 December 15:00 - 20:00 Tisdag 8 December 15:00 - 20:00",
 * Järfälla). Dagen + månadsnamnet (eller "1/12", "2026-12-01") och sedan
 * första klockslaget inom 40 tecken; ett intervall ger sin start.
 * Exporterad för test.
 */
export function clockOnDay(text: string, day: Date): { h: number; m: number } | null {
    const d = day.getDate(), mo = day.getMonth();
    const p2 = (n: number) => String(n).padStart(2, '0');
    const dayRes = [
        new RegExp(`(?<!\\d)0?${d}(?:\\s*:?e)?\\s+${MONTHS[mo]}\\p{L}*`, 'giu'),
        new RegExp(`(?<!\\d)0?${d}/0?${mo + 1}(?!\\d)`, 'g'),
        new RegExp(`${day.getFullYear()}-${p2(mo + 1)}-${p2(d)}(?!\\d)`, 'g'),
    ];
    for (const re of dayRes) {
        for (const m of text.matchAll(re)) {
            const after = text.slice((m.index ?? 0) + m[0].length, (m.index ?? 0) + m[0].length + 40);
            const c = after.match(/^[^\d]*?(?:\b\d{4}\b[^\d]*?)?(?:kl(?:ockan)?\.?\s*)?(\d{1,2})[:.](\d{2})\b/i);
            if (!c) continue;
            const h = parseInt(c[1], 10), mi = parseInt(c[2], 10);
            if (h <= 23 && mi <= 59) return { h, m: mi };
        }
    }
    return null;
}

/**
 * Startklockan ur en detaljsida (fix-event-times, SiteVision detailTime).
 * Synlig text utan <head>, skript och sidhuvud/-fot, från rubriken: först
 * raden med eventets egen dag, sedan intervall-/klockreglerna ovan.
 */
export function clockFromDetailHtml(html: string, title: string, day: Date): { h: number; m: number } | null {
    const vis = html
        .replace(/<head[\s\S]*?<\/head>/i, ' ')
        .replace(/<(script|style|nav|footer|header|noscript)[\s\S]*?<\/\1>/gi, ' ')
        .replace(/<[^>]+>/g, ' ')
        .replace(/&nbsp;|&#160;/g, ' ')
        .replace(/&ndash;|&#8211;/g, '–')
        .replace(/&amp;/g, '&')
        .replace(/\s+/g, ' ');
    const t = title.replace(/\s+/g, ' ').trim().slice(0, 40);
    const at = t ? vis.indexOf(t) : -1;
    const tail = vis.slice(at >= 0 ? at : 0);
    return clockOnDay(tail.slice(0, 6000), day)
        ?? pickStartClock({ timeEls: [], semantic: tail.slice(0, 4000), anchored: () => '', title });
}
