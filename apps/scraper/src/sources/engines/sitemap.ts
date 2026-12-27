/**
 * Sitemap engine — CMS-oberoende eventhämtning via /sitemap.xml.
 *
 * Steg per körning:
 *   1. Hämta `config.sitemapUrl` (kan vara sitemap.xml ELLER sitemap_index.xml)
 *   2. Om index → expandera prioriterade sub-sitemaps
 *   3. Filtrera URLs genom `config.urlPatterns` (RegExp[])
 *   4. Filtrera bort URLs som matchar `config.urlBlacklist` (för att skippa
 *      möten/protokoll som ligger i samma kalender)
 *   5. För varje kvarvarande URL: hämta HTML, försök JSON-LD Event-extraction
 *   6. Om JSON-LD saknas → minimal cheerio-fallback (h1 + meta-tags)
 *
 * Config (alla optional utom `sitemapUrl` + `urlPatterns`):
 *   sitemapUrl:    string             — startpunkt
 *   urlPatterns:   RegExp[]           — minst en måste matcha
 *   urlBlacklist?: RegExp[]           — om någon matchar — skippa URL
 *   defaultCity?:  string             — fallback om JSON-LD saknar
 *   defaultVenue?: string             — venue-fallback för EN-VENUE-sajter
 *   userAgent?:    string
 *   maxUrls?:      number             — cap per körning, default 500
 *   maxSubSitemaps?: number           — hur många sub-sitemaps att expandera, default 10
 *   timeoutMs?:    number             — default 15000
 *   concurrency?:  number             — fetch-concurrency, default 6
 *
 * Engine-författarens kontrakt: returnerar RawEvent[] osorterat. Runnern
 * fönsterfiltrerar och dedup:ar.
 */

import * as cheerio from 'cheerio';
import * as zlib from 'zlib';
import { promisify } from 'util';
import type { Browser } from 'puppeteer';
import { RawEvent, EngineContext } from '../types';
import { domainLimiter } from '../rateLimiter';
import { fetchWithRetry } from '../../utils/fetchWithRetry';
import { extractJsonLdBlocks, collectEvents, jsonLdToRawEvent, DEFAULT_EVENT_TYPES } from './json-ld';
import { findFirstDateInText, rangeToStartText, anchorYearlessRange, rangeEndDate } from '../../utils/swedishDate';
import { pickStartClock, rangeClocks } from '../../utils/startClock';

// Startklockan bor i utils/startClock (delas med wp-rest); exporteras här för testerna.
export { pickStartClock, rangeClocks };
import { decodeHtmlEntities, truncateAtBoundary, DEFAULT_DESCRIPTION_MAX } from '../../utils/text';
import { priceFromMarkup } from '../../utils/priceFromMarkup';
import { extractStreetAddress, placeFromLines, postalTown } from '../../utils/swedishAddress';
import { isInNordic } from '../../utils/venueCoordinates';
import { getSyncMeta, setSyncMeta } from '../../utils/sqliteHelper';

const gunzip = promisify(zlib.gunzip);

/**
 * Lazy-loaded Puppeteer-browser för SPA-sajter. Delas av alla sitemap-källor
 * med useBrowser=true i denna process. Sparar startup-tid + minne.
 */
let _sitemapBrowser: Browser | null = null;
async function getSitemapBrowser(): Promise<Browser> {
    if (_sitemapBrowser) return _sitemapBrowser;
    const puppeteer = await import('puppeteer');
    _sitemapBrowser = await puppeteer.default.launch({
        headless: true,
        args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
    });
    return _sitemapBrowser;
}

/** Delas med sitevision-motorns useBrowser-läge — en browser per process. */
export async function getSharedBrowser(): Promise<Browser> {
    return getSitemapBrowser();
}

export async function closeSitemapBrowser(): Promise<void> {
    if (_sitemapBrowser) { await _sitemapBrowser.close(); _sitemapBrowser = null; }
}

export interface TitlePlaceRule {
    /** Matchas mot titeln (case-okänsligt rekommenderas). */
    re: RegExp;
    city: string;
    /** Venue att sätta när sidan saknar egen; utelämnad ⇒ titelns
     *  ", <plats>"-suffix om det innehåller träffen. */
    venue?: string;
}

/**
 * Sätt ort (och ev. venue) ur titeln enligt config.titlePlaces. Ren funktion
 * — muterar ev. Rör inte event vars sida gav egen ort (city ≠ defaultCity).
 */
export function applyTitlePlaces(ev: RawEvent, rules: TitlePlaceRule[], defaultCity?: string): void {
    if (ev.city && defaultCity && ev.city !== defaultCity) return;
    const title = ev.title ?? '';
    // Titeln först; annars sidans venue ("Plats: Reftele bygdegård").
    const rule = rules.find(r => r.re.test(title)) ?? (ev.venueName ? rules.find(r => r.re.test(ev.venueName!)) : undefined);
    if (!rule) return;
    ev.city = rule.city;
    if (ev.venueName) return;
    if (rule.venue) { ev.venueName = rule.venue; return; }
    const comma = title.lastIndexOf(',');
    const suffix = comma >= 0 ? title.slice(comma + 1).trim() : '';
    // ", Hestra" är bara orten — ingen venue (annars geokodas ortens mittpunkt som verifierad plats).
    if (suffix && suffix.length <= 60 && rule.re.test(suffix)
        && suffix.toLowerCase() !== rule.city.toLowerCase()) ev.venueName = suffix;
}

export interface SitemapConfig {
    /**
     * URL till sitemap.xml ELLER en HTML-katalog-sida.
     * När `isHtmlCatalog: true`, behandlas sitemapUrl som HTML och vi extraherar
     * <a href>-länkar som matchar urlPatterns. Användbart för sajter som inte
     * exponerar individuella event-URLs i sin XML-sitemap (Visit Lund m.fl.).
     */
    sitemapUrl: string;
    /** Om true: behandla sitemapUrl som HTML-katalog, inte XML-sitemap. */
    isHtmlCatalog?: boolean;
    /**
     * Katalogsidan bär eventets DATUM per kort medan detaljsidan saknar det
     * (WP-arkiv med ACF-datumfält — Borgholms slott m.fl.). Kräver
     * isHtmlCatalog. Datumet från katalogen VINNER över textextraktionen;
     * klockslag som detaljsidan gav behålls. Kort utan datum i katalogen
     * hoppas över — bättre än att ärva ett annat events datum ur "Fler tips".
     *
     *   itemSelector — kort-containern ('article')
     *   linkSelector — <a href> till detaljsidan inuti kortet ('a.read-more')
     *   dateSelector — elementet med datumtexten ('.dateoftheitem')
     */
    catalogDates?: { itemSelector: string; linkSelector: string; dateSelector: string };
    /**
     * Om true: sitemapUrl är ett JSON-svar (sök-API) — alla citerade URL-
     * strängar i svaret blir kandidater (urlPatterns filtrerar). Katalog-
     * fetchen skickar X-Requested-With: XMLHttpRequest (content-negotiation).
     */
    isJsonCatalog?: boolean;
    urlPatterns: RegExp[];
    urlBlacklist?: RegExp[];
    defaultCity?: string;
    /**
     * Venue-fallback för sajter som ÄR en enda spelplats (slott, resort,
     * scen). Sätts bara när sidan inte själv anger plats. Ger geokodaren
     * ett namn att slå upp i known_venues i stället för stadscentroiden.
     */
    defaultVenue?: string;
    /**
     * Ortledtrådar i TITELN för regionsajter som skriver platsen i rubriken
     * men saknar location-markup ("Soppbio, Torghuset Smålandsstenar",
     * "Näverworkshop, Anderstorps bibliotek"). Första regeln som matchar
     * sätter city (slår defaultCity) och — om sidan saknar venue — venue.
     * Utan detta hamnade hela Visit Isabergsregionen på Gislaveds centroid
     * (rapport 28/9: Torghusets event syntes inte i Smålandsstenar).
     */
    titlePlaces?: TitlePlaceRule[];
    userAgent?: string;
    maxUrls?: number;
    maxSubSitemaps?: number;
    timeoutMs?: number;
    concurrency?: number;
    /**
     * Aktivera early-exit baserat på "N i rad utanför fönster". Default off.
     * Sätt true på stora sajter där lastmod är pålitlig signal för event-datum.
     */
    aggressiveEarlyExit?: boolean;
    /**
     * Plats-endpoint: [sökmönster, ersättning] som mappar event-URL → en
     * separat plats-sida (Kulturbiljetter: /evenemang/<id>/ → /evenemang/map/<id>/).
     * Hämtas BARA när eventet saknar venue efter ordinarie extraktion; parsas
     * efter <h3>Venue / Stad</h3> + adress-<p> (svensk postnummer-signatur).
     */
    placeUrlReplace?: [RegExp, string];
    /**
     * Skriv om den HÄMTADE URL:en till den som lagras (primärnyckeln) när en
     * sajt bytt URL-struktur men gamla adresser redirectar. Slugsen är samma →
     * inga dubbletter av det som redan ligger i DB. Visit Isabergsregionen
     * 28/9: `/sv/evenemang/x/` → `www.…/evenemang/x/`.
     */
    canonicalUrl?: [RegExp, string];
    /**
     * Datumminnet bortser från lastmod (helsingborg.se 28/11 2026). Municipios
     * eventimport skriver om ALLA eventsidor varje timme, så lastmod är alltid
     * nyare än minnet och varje passerad sida hämtades igen. Ett flyttat datum
     * fångas ändå: framtida sidor provas om var FUTURE_RECHECK_DAYS dag, passerade
     * efter PAST_RETRY_DAYS.
     */
    dateMemoryIgnoresLastmod?: boolean;
    /**
     * JSON-LD-tiden är lokal tid fast den är märkt UTC (helsingborg.se 28/11 2026):
     * "startDate":"2026-11-28T13:00:00+00:00" för ett event som sidan själv säger
     * börjar 13:00. Med flaggan läses klockslaget som svensk tid.
     */
    jsonLdUtcIsLocal?: boolean;
    /** CSS-selektor för detaljsidans eget platsfält (venue) när sidan saknar
     *  location-markup — t.ex. `.info-container p` ("Plats: Konsertsalen"). */
    detailVenueSelector?: string;
    /**
     * CSS-selektor för detaljsidans PLATSBLOCK där varje barn-element är en
     * rad: "Venue, Gata 1" + "123 45 Ort" (NBV:s "Om arrangemanget"-kort).
     * Raderna tolkas av placeFromLines; blocket är sanningen och ersätter
     * sidtextens gissningar (även när det säger "Online"), postorten slår
     * defaultCity. Rikstäckande källor utan JSON-LD Event hamnade annars på
     * null-ön — NBV hade 50 event med locationName "Sverige" (12/10).
     */
    detailPlaceSelector?: string;
    /**
     * CSS-selektor för detaljsidans brödtext. Satt → beskrivningen tas
     * därifrån i stället för meta-description, som på vissa sajter är SAMMA
     * sajtvida text på varje sida (bastad.com 28/9: "Allt om Båstad -
     * besöksmål, evenemang …" på alla 58 event). Tomt fält → meta behålls.
     */
    detailDescSelector?: string;
    /**
     * CSS-selektor för delar INOM detailDescSelector-blocket som inte är
     * beskrivning och tas bort före textutdraget. Tickster lägger "Framträdanden
     * av <artist>" sist i samma #event-description (21/10).
     */
    detailDescStrip?: string;
    /**
     * CSS-selektor för detaljsidans INGRESS. Satt (ihop med detailDescSelector)
     * → ingressen står först och brödtexten efter, så länge ingressen inte bara
     * upprepar titeln. upplev.vaxjo.se (#391): meta-description är ingressen
     * ("Julbord & lagtävling") och brödtexten står i ett eget block. Ingressen
     * först gör också att svepet byter ut de sparade ingresserna: den färska
     * texten är en längre fortsättning av den sparade (pickBetterDescription).
     */
    detailLeadSelector?: string;
    /**
     * Regex som extraherar år+månad (och ev. dag) ur URL. När satt:
     * pre-filtrerar URL:er INNAN fetch — sparar enorm tid på stora sajter
     * som Studiefrämjandet (1500+ URLs) där bara veckans har relevans.
     *
     * Måste ha named groups: (?<year>\d{4}), (?<month>\d{1,2}|jan|feb|...)
     * och optionalt (?<day>\d{1,2}). Månadsnamn kan vara svenska eller siffra.
     *
     * Exempel: /kalenderhandelser/2026/september/...
     *   urlDateRegex: /\/(?<year>\d{4})\/(?<month>\w+)\//
     */
    urlDateRegex?: RegExp;
    /**
     * Använd Puppeteer för att hämta detalj-sidor. Krävs för SPAer där
     * event-datum/titel renderas av JavaScript (Visit Dalarna, Falkenberg,
     * Hedemora m.fl. — sidor som returnerar "skal" via curl).
     *
     * VARNING: ~10-20x långsammare per sida. Sätt bara där det behövs.
     * Sitemap-fetching använder fortfarande vanlig fetch (sitemaps är XML).
     */
    useBrowser?: boolean;
    /** Vänta så här länge efter networkidle2 innan vi läser DOM (default 2000ms) */
    browserSettleMs?: number;
    /**
     * Scrolla sidan så här många skärmar efter settle (600 ms paus per steg)
     * innan DOM läses — för lazy-loadade kataloger (Cirkus 13/9: korten
     * dyker upp först när de rullas in i bild). 0/utelämnad = ingen scroll.
     */
    browserScrolls?: number;
    /**
     * Detaljsidans EGET datumfält (ex '.calendar-date'). Satt → datumet tas
     * BARA därifrån (dateFromDetailSelector); ger fältet inget datum hoppas
     * sidan över i stället för att falla tillbaka på andra datum på sidan.
     *
     * Norrköpings Konstmuseum 2026-09-11: gamla programpunkter ("fre 10 april
     * kl 14:00–16:00") kastades rätt av veckodagskontrollen — och fritext-
     * fallbacken plockade då en banner/utställningsperiod ("6 februari 2027",
     * "26 september") + sidans klocktid → 20 passerade event i framtida kluster.
     */
    detailDateSelector?: string;
    /**
     * detailDateSelector-fältet bär ett INTERVALL ("27 mar 2026 – 31 okt
     * 2026") → ta STARTdagen (rangeToStartText). Utan flaggan vinner första
     * framtida datum, dvs SLUTdagen för en pågående utställning — Artipelag
     * 12/10: 20 av 20 på 2026-10-31. Pågående utställningar klipps då av
     * fönstret, samma medvetna begränsning som för övriga museikällor.
     */
    detailDateRangeStart?: boolean;
    /**
     * Regex-variant av detailDateSelector för datum som bara finns i sidans
     * inbäddade data (Next.js RSC-ström, SvelteKit-devalue) och inte i DOM:en.
     * CAPTURE-GRUPP 1 = texten med eventdatumet. En ISO-tidsstämpel med zon
     * ("2026-11-29T15:00:00.000Z") tolkas exakt; annars fritext som i
     * dateFromDetailSelector (flera tillfällen i gruppen → första kommande).
     * Ingen träff ⇒ sidan hoppas över — hellre bortfall än sidfotens datum.
     * Trollhättans Folkets Hus (startUtc i RSC-strömmen) och Vemdalen
     * (occurrences-listan) 1/11 2026.
     */
    detailDateRegex?: RegExp;
    /**
     * Regex-variant av detailPlaceSelector: venue och adress ur CAPTURE-GRUPP 1,
     * koordinater ur grupp 1 (lat) + 2 (lng) — för platsblock som bara finns i
     * sidans inbäddade data. Postorten i adressen slår defaultCity. Vemdalens
     * placeName/addressLines/mapLat 1/11 2026.
     */
    detailPlaceRegex?: { venue?: RegExp; address?: RegExp; coords?: RegExp };
    /**
     * Som detailPlaceRegex, men bara som RESERV: läses när sidan inte gav
     * någon plats alls (ingen lokal, ingen egen ort, inga koordinater). För
     * källor där JSON-LD normalt bär platsen men saknas på vissa sidor — då
     * återstår bara en gatuadress gissad ur sidtexten, utan ort. Billetto
     * 7/12 2026 (#352): "Universitetsplatsen 1" i Göteborg hamnade i Växjö.
     */
    detailPlaceFallback?: { venue?: RegExp; address?: RegExp; coords?: RegExp };
    /**
     * Koordinater som sajten själv faller tillbaka på när den saknar punkt
     * för lokalen - ortens mittpunkt. De är ingen plats: kastas, så venue och
     * adress geokodas i stället. Falkenberg 13/11 2026 (#228): Teater Storan
     * och Vinbergs kyrka låg båda på 56.9048940, 12.4912926.
     */
    placeholderCoords?: [number, number][];
    /**
     * CSS-selektor för detaljsidans PRISCELLER (en träff per biljettkategori:
     * "420 SEK", "Gratis"). Tolkas av priceFromDetailSelector och fyller bara
     * ett tomt prisfält. För pristabeller utan etikett i löptexten, som
     * beskrivningens prisletare aldrig ser. Falkenberg 13/11 2026 (#228).
     */
    detailPriceSelector?: string;
    /**
     * Stäng av den generella prisläsningen ur detaljsidans faktaruta och
     * JSON-LD (utils/priceFromMarkup), som annars fyller ett tomt prisfält på
     * alla sitemap-källor. För en sajt där faktarutan bär något annat än
     * eventets pris (årskort, hyra) och inget annat hjälper.
     */
    noMarkupPrice?: boolean;
    /**
     * Detaljsidorna är INLÄGG (WordPress-poster) och bär sitt publiceringsdatum
     * som <time class="entry-date published">. Flaggan tar bort de tiderna före
     * datumtolkningen (stripPublishTimes), så ett inlägg utan eventdatum i
     * texten faller bort i stället för att bli "event" dagen det publicerades.
     * Sätts av snöbollens prob på kataloger den själv hittat (14/11 2026:
     * keun joo i Växjö gav tio event på sina publiceringsdatum).
     */
    skipPublishTimes?: boolean;
    /**
     * Detaljsidan måste innehålla det här (rå HTML) för att räknas som ett
     * event — annars hoppas den. För sajter där evenemang och kurser delar
     * adress: Sensus 15/11 2026 har /kurser-och-evenemang/ för båda, och
     * bara evenemangen har faktarutans fält "Datum" (kurserna "Startdatum").
     */
    detailRequire?: RegExp;
    /**
     * Källans egen markering för INSTÄLLT event i detaljsidans rå HTML. Sidan
     * ger då inget event, och ett redan sparat döljs av runnern
     * (ctx.noteCancelled). Billetto 7/12 2026 (#352): en inställd annons
     * tappar sin Event-JSON-LD men ligger kvar i sitemapen, så sidtexten
     * lästes som ett aktivt event — sex inställda konserter visades, tre av
     * dem 180–500 km fel.
     */
    detailCancelled?: RegExp;
    /**
     * Katalogen hämtas med POST (Episerver-block som Konserthusets
     * /CalendarSlideBlock/LoadMore/ — GET ger 405). Kroppen skickas som
     * application/x-www-form-urlencoded; `{{today}}` byts mot dagens lokala
     * YYYY-MM-DD så "från och med idag" följer med. Gäller bara katalog-fetchen
     * (sitemapUrl); detaljsidorna hämtas som vanligt.
     */
    catalogPost?: string;
}

/**
 * Datumet ur detaljsidans egna datumfält (SitemapConfig.detailDateSelector).
 * findFirstDateInText med veckodagskontroll: "fre 10 april" som inte går ihop
 * med något kommande år ger null (passerad programpunkt → hoppas över), ett
 * passerat datum med rätt veckodag returneras som det är och faller sedan på
 * fönsterfiltret. null även när fältet saknas.
 */
export function dateFromDetailSelector(
    html: string, selector: string, now: Date = new Date(),
    opts: { rangeStart?: boolean } = {},
): { date: Date; hasTime: boolean; end?: Date } | null {
    const $ = cheerio.load(html);
    // Taggar → mellanslag i stället för cheerios .text(): den limmar ihop
    // angränsande block-element ("<div>januari</div><div>30</div>" →
    // "januari30") och då känns datumet aldrig igen. Samma konvention som
    // findFirstDateInText själv använder för rå-HTML.
    const el = $(selector).first();
    if (el.length === 0) return null;
    const text = decodeHtmlEntities((el.html() ?? '').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
    if (!text) return null;
    // Månad-FÖRST ("januari 30 Kl 14:30" — Malmö Arenas tre datum-divar,
    // 13/9): vänd till svensk ordning så findFirstDateInText känner igen
    // det. Bara första förekomsten — första föreställningen vinner ändå.
    // Medvetet LOKALT här (inte i swedishDate): utanför ett utpekat datum-
    // fält är "månadsnamn + tal" för tvetydigt ("under januari 30 platser").
    // Vakter: inte när en dag redan STÅR FÖRE månaden, och inte när talet är
    // ett klockslag — Spritmuseum 28/9: "24 oktober 17.00" blev "24 17
    // oktober.00" → 17 oktober; Malmö Live: "Ons 29 Apr 20:00" → null och
    // "Ons 20 Maj 19:00" → 19 maj.
    const normalized = text.replace(
        /(?<!\d\s*)\b(januari|februari|mars|april|maj|juni|juli|augusti|september|oktober|november|december)\s+(\d{1,2})\b(?![.:]\d)/i,
        '$2 $1',
    );
    // Numeriskt ÅÅ-MM-DD / ÅÅÅÅ-MM-DD ("26-10-02 12:30" — Visit Isaberg-
    // regionen 28/9) → "2 oktober 2026" så klockslaget efter följer med;
    // ISO-grenen i findFirstDateInText tappar det. Bara i utpekat datumfält.
    const MONTHS = ['januari', 'februari', 'mars', 'april', 'maj', 'juni', 'juli', 'augusti', 'september', 'oktober', 'november', 'december'];
    const numeric = normalized.replace(
        /(?<![\d-])(\d{4}|\d{2})-(\d{2})-(\d{2})(?![\d-])/g,
        (m, y: string, mo: string, d: string) => {
            const month = MONTHS[Number(mo) - 1];
            return month && Number(d) >= 1 && Number(d) <= 31
                ? `${Number(d)} ${month} ${y.length === 2 ? `20${y}` : y}` : m;
        },
    );
    // Årlöst intervall får år först, annars rullas en passerad startdag till
    // nästa år ("25 augusti - 15 december" → augusti 2027, #300).
    const anchored = anchorYearlessRange(numeric, now);
    const date = findFirstDateInText(opts.rangeStart ? rangeToStartText(anchored) : anchored, now);
    if (!date) return null;
    // Intervallets slutdag följer med när startdagen valdes: runnern behåller
    // då ett pågående event tills det slutar ("04 december - 12 december 2026"
    // föll annars bort dagen efter starten, Östersund 28/11).
    const rangeEnd = opts.rangeStart ? rangeEndDate(anchored) : null;
    // Klockslaget långt efter datumet i samma utpekade fält ("fredag 20 nov 2026
    // Växjö | Nygatan 6 | 10:30 - 11:15", Nygatan 6 17/11, #257): textskannern
    // fäster bara en tid som står direkt efter datumet. Fältets första klockslag
    // är starttiden — men bara när skannern inte redan satt en tid. Punkt som
    // skiljetecken bara efter "kl" eller i ett spann ("19.00–21.00"): "20.11"
    // är annars lika gärna ett datum.
    const clock = text.match(/(?<![\d.:])([01]?\d|2[0-3]):([0-5]\d)(?![\d.:])/)
        ?? text.match(/\bkl(?:ockan)?\.?\s*([01]?\d|2[0-3])\.([0-5]\d)(?![\d.:])/i)
        ?? text.match(/(?<![\d.:])([01]?\d|2[0-3])\.([0-5]\d)(?=\s*[-–]\s*\d{1,2}[.:]\d{2})/);
    if (clock && date.getHours() === 0 && date.getMinutes() === 0) date.setHours(Number(clock[1]), Number(clock[2]), 0, 0);
    return {
        date,
        hasTime: /\b\d{1,2}[:.]\d{2}\b/.test(text),
        ...(rangeEnd && rangeEnd > date ? { end: rangeEnd } : {}),
    };
}

/** SitemapConfig.detailRequire: sidan måste innehålla mönstret. Utan krav räknas alla sidor. Exporterad för test. */
export function meetsDetailRequirement(html: string, require: RegExp | undefined): boolean {
    return !require || require.test(html);
}

/**
 * Omdirigerades detaljsidan UPPÅT i sin egen sökväg (#303, 15/12 2026)? Vara
 * Konserthus skickar borttagna event (/evenemang/zirkonen/) till listsidan
 * /evenemang/, med 200. Motorn sparade listsidan som ett event med rubriken
 * "Evenemang" och listans första datum, och hämtade den om varje körning.
 * En sådan sida är borta precis som en 404: den går in i borta-minnet.
 *
 * Bara en strikt förälder på samma sajt räknas (sökvägen kortare, varje kvar-
 * varande del lika, www. och avslutande snedstreck spelar ingen roll), så
 * http -> https, ett tillagt snedstreck, ett bytt språkprefix eller en ny
 * adress för samma event är INTE borta. Exporterad för test.
 */
export function redirectedToParent(requested: string, final: string | undefined): boolean {
    if (!final || final === requested) return false;
    let a: URL;
    let b: URL;
    try { a = new URL(requested); b = new URL(final); } catch { return false; }
    const host = (u: URL) => u.hostname.toLowerCase().replace(/^www\./, '');
    if (host(a) !== host(b)) return false;
    const parts = (u: URL) => u.pathname.split('/').filter(Boolean);
    const from = parts(a);
    const to = parts(b);
    return to.length < from.length && to.every((p, i) => p === from[i]);
}

/** SitemapConfig.detailCancelled: bär sidan källans markering för inställt? Utan mönster är ingen sida inställd. Exporterad för test. */
export function isCancelledPage(html: string, marker: RegExp | undefined): boolean {
    return !!marker && marker.test(html);
}

/**
 * Får reservplatsen (SitemapConfig.detailPlaceFallback) läsas? Bara när sidan
 * inte gav någon plats alls: ingen lokal, inga koordinater och ingen annan ort
 * än källans defaultCity. Exporterad för test.
 */
export function isPlaceless(ev: RawEvent, defaultCity: string | undefined): boolean {
    return !ev.coords && !ev.venueName && (!ev.city || ev.city === defaultCity);
}

/**
 * "Eventtitel - Sajtnamn" → "Eventtitel" när svansen är exakt sajtens namn
 * (og:site_name). Utan känt sajtnamn, eller när titeln BARA är sajtnamnet,
 * lämnas titeln orörd. Exporterad för test.
 */
export function stripSiteNameTail(title: string, siteName: string): string {
    if (!title || !siteName) return title;
    const m = title.match(/^(.*\S)\s+[|–—-]\s+([^|–—]+)$/);
    return m && m[2].trim().toLowerCase() === siteName.toLowerCase() ? m[1].trim() : title;
}

/** Sidans og:site_name ur rå HTML (båda attributordningarna), tom sträng utan. */
function ogSiteName(html: string): string {
    const m = html.match(/<meta[^>]+property=["']og:site_name["'][^>]*content=["']([^"']*)["']/i)
        ?? html.match(/<meta[^>]+content=["']([^"']*)["'][^>]*property=["']og:site_name["']/i);
    return m ? decodeHtmlEntities(m[1]).trim() : '';
}

/**
 * Inläggets publicerings- och ändringstider bort ur sidan (SitemapConfig.
 * skipPublishTimes): <time class="entry-date|published|updated|post-date">,
 * <time pubdate>, itemprop=datePublished/dateModified och motsvarande
 * meta-taggar. Eventets egna <time>-element (utan de klasserna) står kvar.
 * Exporterad för test och för snöbollens prob.
 */
export function stripPublishTimes(html: string): string {
    return html
        .replace(/<time\b[^>]*\bclass=["'][^"']*\b(?:entry-date|published|updated|post-date)\b[^"']*["'][^>]*>[\s\S]*?<\/time>/gi, ' ')
        .replace(/<time\b[^>]*(?:\bpubdate\b|itemprop=["']date(?:Published|Modified)["'])[^>]*>[\s\S]*?<\/time>/gi, ' ')
        .replace(/<meta\b[^>]*(?:article:(?:published|modified)_time|itemprop=["']date(?:Published|Modified)["'])[^>]*>/gi, ' ');
}

/**
 * Kommunens öppettidsruta bort ur sidan: SiteVision-modulen `lp-openhours`
 * ("Servicecenter stängt, öppnar 28 dec kl 08.00") och dess data i
 * registerInitialState. Rutan ligger i sidfoten på varje sida, och nästa
 * öppning lästes som eventets datum: Älmhults Midsommar och Nationaldagen
 * hamnade på 28/12 2026 (#485). Exporterad för test.
 */
export function stripOpeningHours(html: string): string {
    if (!/openhours/i.test(html)) return html;
    const $ = cheerio.load(html);
    $('[class*="lp-openhours"]').remove();
    $('script').each((_i, el) => {
        if (/"openhours"\s*:/i.test($(el).html() || '')) $(el).remove();
    });
    return $.html();
}

/**
 * POST-kroppen för en katalog (SitemapConfig.catalogPost): `{{today}}` →
 * dagens LOKALA YYYY-MM-DD. Exporterad för test.
 */
export function catalogPostBody(template: string, now: Date = new Date()): string {
    const pad = (n: number) => String(n).padStart(2, '0');
    const today = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
    return template.replace(/\{\{today\}\}/g, today);
}

/**
 * Datumet ur sidans inbäddade data (SitemapConfig.detailDateRegex): capture-
 * grupp 1 i första träffen. En ISO-tidsstämpel med zon tolkas exakt (UTC →
 * rätt lokal tid); annars städas JSON-/devalue-skal, citattecken och
 * etiketter ("date:", "Tid:") bort och fritexten går samma väg som
 * dateFromDetailSelector — med flera tillfällen i gruppen ("1 november 2026 …
 * 8 november 2026") vinner första kommande. null utan träff eller datum.
 */
export function dateFromDetailRegex(
    html: string, re: RegExp, now: Date = new Date(),
    opts: { rangeStart?: boolean } = {},
): { date: Date; hasTime: boolean } | null {
    const m = html.match(re);
    if (!m?.[1]) return null;
    const raw = m[1].trim();
    if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})$/.test(raw)) {
        const d = new Date(raw);
        return isNaN(d.getTime()) ? null : { date: d, hasTime: true };
    }
    const text = decodeHtmlEntities(raw.replace(/<[^>]+>/g, ' '))
        .replace(/\$R\[\d+\]=/g, ' ')                                   // devalue-referenser
        .replace(/\\?["'{}[\]]/g, ' ')                                   // JSON-/devalue-skal
        .replace(/\b(?:date|time|datum|tid(?:er)?)\s*:\s*/gi, ' ')     // etiketter
        .replace(/,/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
    if (!text) return null;
    const date = findFirstDateInText(opts.rangeStart ? rangeToStartText(text) : text, now);
    return date ? { date, hasTime: /\b\d{1,2}[:.]\d{2}\b/.test(text) } : null;
}

/**
 * Platsen ur sidans inbäddade data (SitemapConfig.detailPlaceRegex). Venue och
 * adress = grupp 1 (citattecken/array-skal städas: '"Gatan 4","846 71 Vemdalen"'
 * → "Gatan 4, 846 71 Vemdalen"), koordinater = grupp 1+2 (bara nordiska).
 * Postorten i adressen slår defaultCity. Muterar ev; true när något fält träffade.
 */
export function applyDetailPlaceRegex(
    html: string, rx: { venue?: RegExp; address?: RegExp; coords?: RegExp }, ev: RawEvent,
): boolean {
    const grab = (re?: RegExp): string | undefined => {
        const m = re ? html.match(re) : null;
        if (!m?.[1]) return undefined;
        const v = decodeHtmlEntities(m[1].replace(/<[^>]+>/g, ' '))
            .replace(/"\s*,\s*"/g, ', ').replace(/["[\]]/g, ' ').replace(/\s+/g, ' ').trim();
        return v || undefined;
    };
    let hit = false;
    const venue = grab(rx.venue);
    if (venue && venue.length <= 80) { ev.venueName = venue; hit = true; }
    // "Torggatan 10 - Falkenberg - 31147" (Falkenberg) → kommaseparerad adress.
    // Även "Skolvägen 20, 196 34, Kungsängen" (Upplands-Bro) → "196 34 Kungsängen",
    // så postorten går att läsa.
    const address = grab(rx.address)?.replace(/\s+-\s+/g, ', ').replace(/(\d{3} ?\d{2}),\s*(?=\p{L})/u, '$1 ');
    if (address) {
        ev.address = address; hit = true;
        const town = postalTown(address);
        if (town) ev.city = town;
    }
    const cm = rx.coords ? html.match(rx.coords) : null;
    // Decimalkomma: Norrtäljes JSON-LD skriver "schema:latitude": "59,6858121",
    // och parseFloat stannar vid kommat (59 / 18 = en punkt i Östersjön).
    const lat = cm ? parseFloat(cm[1].replace(',', '.')) : NaN;
    const lng = cm ? parseFloat(cm[2].replace(',', '.')) : NaN;
    if (Number.isFinite(lat) && Number.isFinite(lng) && isInNordic(lat, lng)) { ev.coords = [lat, lng]; hit = true; }
    return hit;
}

/** Är koordinaten en av sajtens platshållare (SitemapConfig.placeholderCoords)? */
export function isPlaceholderCoord(coords: [number, number] | undefined, placeholders: [number, number][] | undefined): boolean {
    if (!coords || !placeholders) return false;
    return placeholders.some(([lat, lng]) => Math.abs(coords[0] - lat) < 1e-5 && Math.abs(coords[1] - lng) < 1e-5);
}

/**
 * Priset ur detaljsidans prisceller (SitemapConfig.detailPriceSelector): ett
 * belopp → "420 kr", flera → "250–470 kr", bara gratis/0 → "Gratis". Celler
 * utan belopp ("Begränsat antal platser") ger inget pris. Exporterad för test.
 */
export function priceFromDetailSelector(html: string, selector: string): string | undefined {
    const $ = cheerio.load(html);
    const amounts: number[] = [];
    let free = false;
    $(selector).each((_i, el) => {
        const text = $(el).text().replace(/\s+/g, ' ').trim();
        if (!text || text.length > 60) return;
        const m = text.match(/^(?:fr(?:ån|\.)?\s*)?(\d{1,3}(?:[ \u00a0.]\d{3})*|\d+)(?:[.,]\d{2})?\s*(?:sek|kr(?:onor)?|:-)?$/i);
        if (m) {
            const n = parseInt(m[1].replace(/[ \u00a0.]/g, ''), 10);
            if (n === 0) free = true; else if (n < 100_000) amounts.push(n);
        } else if (/^(?:gratis|fri entr[ée]|kostnadsfritt|avgiftsfritt)$/i.test(text)) free = true;
    });
    if (amounts.length === 0) return free ? 'Gratis' : undefined;
    const min = free ? 0 : Math.min(...amounts);
    const max = Math.max(...amounts);
    return min === max ? `${max} kr` : `${min}–${max} kr`;
}

/**
 * Platsblocket (SitemapConfig.detailPlaceSelector) → venue/adress/ort på
 * eventet. Raderna är <br> och barn-elementen (NBV: två <span>) — även när
 * markupen är hoplimmad. Muterar ev och returnerar true när blocket fanns.
 * Exporterad för test.
 */
export function applyDetailPlace(html: string, selector: string, ev: RawEvent): boolean {
    const $ = cheerio.load(html);
    const el = $(selector).first();
    if (el.length === 0) return false;
    const lines = decodeHtmlEntities((el.html() ?? '')
        .replace(/<br\s*\/?>|<\/(?:span|p|div|li|dd|dt)>/gi, '\n')
        .replace(/<[^>]+>/g, ' '))
        .split('\n');
    const place = placeFromLines(lines);
    ev.venueName = place.venueName;
    ev.address = place.address;
    if (place.city) ev.city = place.city;
    return true;
}

/**
 * Beskrivningen ur detaljsidans brödtextfält (SitemapConfig.detailDescSelector).
 * <br>/block-taggar → mellanslag (samma skäl som i dateFromDetailSelector:
 * cheerios .text() limmar ihop rader). `strip` tar bort delblock som inte är
 * beskrivning (SitemapConfig.detailDescStrip). null när fältet saknas eller
 * är för kort för att vara en beskrivning.
 */
export function descFromDetailSelector(html: string, selector: string, strip?: string): string | null {
    const $ = cheerio.load(html);
    const el = $(selector).first();
    if (el.length === 0) return null;
    if (strip) el.find(strip).remove();
    const text = decodeHtmlEntities((el.html() ?? '').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
    return text.length >= 20 ? truncateAtBoundary(text, DEFAULT_DESCRIPTION_MAX) : null;
}

/**
 * Ingressen (SitemapConfig.detailLeadSelector) före brödtexten. Ingressen
 * hoppas över när den saknas, är titeln igen ("Ebbot Lundbergs Fantastiska
 * Julemys") eller redan är brödtextens början. Utan avslutande skiljetecken
 * får den en punkt, så att den läses som en egen mening.
 */
export function withLeadText(html: string, leadSelector: string, body: string, title: string): string {
    const $ = cheerio.load(html);
    const lead = decodeHtmlEntities(($(leadSelector).first().html() ?? '').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
    const key = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
    const k = key(lead);
    if (!k || k === key(title) || key(body).startsWith(k)) return body;
    const sep = /[.!?…:]$/.test(lead) ? ' ' : '. ';
    return truncateAtBoundary(`${lead}${sep}${body}`, DEFAULT_DESCRIPTION_MAX);
}

/**
 * Map svensk månadsnamn → 1-indexerad månadssiffra.
 */
const SV_MONTHS: Record<string, number> = {
    januari: 1, jan: 1,
    februari: 2, feb: 2,
    mars: 3, mar: 3,
    april: 4, apr: 4,
    maj: 5,
    juni: 6, jun: 6,
    juli: 7, jul: 7,
    augusti: 8, aug: 8,
    september: 9, sep: 9, sept: 9,
    oktober: 10, okt: 10,
    november: 11, nov: 11,
    december: 12, dec: 12,
};

function extractDateFromUrl(url: string, re: RegExp): Date | null {
    const m = url.match(re);
    if (!m || !m.groups) return null;
    const year = parseInt(m.groups.year, 10);
    if (isNaN(year)) return null;
    let month: number;
    const monthRaw = (m.groups.month || '').toLowerCase();
    if (/^\d+$/.test(monthRaw)) {
        month = parseInt(monthRaw, 10);
    } else {
        month = SV_MONTHS[monthRaw] || 0;
    }
    if (!month || month < 1 || month > 12) return null;
    const day = m.groups.day ? parseInt(m.groups.day, 10) : 1;
    if (day < 1 || day > 31) return null;
    const d = new Date(year, month - 1, day);
    return isNaN(d.getTime()) ? null : d;
}

const DEFAULT_UA =
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 ' +
    '(KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

/**
 * Default URL-blacklist — exkluderar kommunala protokoll, nämnd-möten,
 * trafikinformation och annat som ofta ligger i samma kalender-mönster men
 * inte är publika events.
 */
const DEFAULT_URL_BLACKLIST: RegExp[] = [
    /protokoll/i,
    /sammantrade/i,
    /sammantradesprotokoll/i,
    /kommunfullmaktige/i,
    /kommunstyrelse/i,
    /\bnamnd(?:en|er|ens)?\b/i,
    /styrelsemote/i,
    /arsmote/i,
    /bygglov/i,
    /overformyndar/i,
    // Trafik/infrastruktur — inte event
    /trafikstorning/i,
    /parkering(?:en|ar)?-av/i,
    /avstangd/i,
    /vagarbete/i,
    /omledning/i,
];

/**
 * Default title-blacklist — sidor vars titel innehåller dessa är inte events
 * (cookie-banners, site-index, generiska fallbacks).
 */
/**
 * Text ur ett element DÄR ELEMENTGRÄNSER BLIR MELLANSLAG.
 *
 * cheerios `.text()` klistrar ihop syskon-noder utan separator. Rubriker som
 * sätts rad för rad i egna spans — gummifabriken.se skriver
 * `<span class="table">Kultursöndag</span><span class="table">Den andre</span>` —
 * blev därför "KultursöndagDen andre": trasigt på kartan och dessutom omöjligt
 * att deduplicera mot samma event från en annan källa.
 *
 * Undantaget är äkta inline-formatering (`<em>`, `<b>`, `<sup>` …) som mycket
 * väl kan sitta MITT i ett ord ("Thank<em>s</em>") — där skulle ett mellanslag
 * bryta ordet. `<span>` räknas INTE dit: den används oftare som radbrytande
 * layoutbox än inuti ord. Exporterad för test.
 */
const INLINE_TAGS = /^(b|i|em|strong|u|sup|sub|mark|small|abbr|cite|q)$/i;
export function elementTextWithBreaks(html: string): string {
    return html
        .replace(/<(\/?)([a-z0-9]+)([^>]*)>/gi, (m, _slash, tag) => (INLINE_TAGS.test(tag) ? '' : ' '))
        .replace(/\s+/g, ' ')
        .trim();
}

/** Titel som aldrig är ett event. Exporterad för test. */
export function isBlacklistedTitle(title: string): boolean {
    return DEFAULT_TITLE_BLACKLIST.some(re => re.test(title.trim()));
}

const DEFAULT_TITLE_BLACKLIST: RegExp[] = [
    /^startsida$/i,
    /^hem$/i,
    /^vi (använder|anvander) kakor/i,
    /^cookie/i,
    /^sok\s*resultat/i,
    /^404\b/,
    // Hoppa-till-innehåll-länkar. På sidor utan tydlig h1 plockar
    // cheerio-fallbacken skiplänken som titel — "Till innehållet" dök upp
    // som ett event daterat 2027 på enkoping.se 7/9 2026. Alla svenska
    // offentliga sajter har någon variant av den.
    /^(hoppa |g[åa] )?till (huvud)?inneh[åa]llet?$/i,
    /^skip to (main )?content$/i,
    // Trafik/parkering i titel
    /^\d+ parkeringar.*avst[äa]ngd/i,
    /trafikst[öo]rning/i,
    /v[äa]garbete/i,
    // Kommun-sajt site-namn fångas ofta som JSON-LD WebPage-titel
    /\bkommuns?\s+webbplats\b/i,
    /\bofficiella?\s+webbplats\b/i,
    // Trafikinformation i titel (specifika mönster — bredare "avstängd" är
    // för risky då legitima event kan nämna det)
    /^trafikstart/i,
    /^\d+\s+(parkering|p-plats|p-rute)/i,
    /\bv[äa]g(en|s|arna)?\s+avst[äa]ngd/i,
    // Inställda event ska inte på kartan — arrangörer skriver om titeln i
    // stället för att ta bort sidan (Ekerum: "Drop in vigsel-INSTÄLLT!").
    /inst[äa]llt/i,
    // Stockholm Lives arenasajter (eventadmin.stockholmlive.com) lägger
    // insläppet som en egen SportsEvent/MusicEvent-nod före själva eventet.
    /^entr[ée]er? [öo]ppnar/i,
];

const DEFAULT_MAX_URLS = 300;
const DEFAULT_MAX_SUB_SITEMAPS = 10;
const DEFAULT_TIMEOUT = 30000;  // höjt från 15s — stora sitemap-XML (1.7MB+) tar tid
const DEFAULT_CONCURRENCY = 6;

/**
 * Hämta sida via Puppeteer — för SPAer där JS-rendering är nödvändig.
 */
async function fetchRenderedHtml(url: string, cfg: SitemapConfig): Promise<string | null> {
    await domainLimiter.wait(url);
    const browser = await getSitemapBrowser();
    const page = await browser.newPage();
    try {
        await page.setViewport({ width: 1280, height: 900 });
        await page.setUserAgent(cfg.userAgent ?? DEFAULT_UA);
        // Blockera bilder/fonter/media för snabbhet — vi vill bara HTML
        await page.setRequestInterception(true);
        page.on('request', (req) => {
            if (['image', 'font', 'media'].includes(req.resourceType())) req.abort();
            else req.continue();
        });
        await page.goto(url, { waitUntil: 'networkidle2', timeout: cfg.timeoutMs ?? 30000 });
        await new Promise((r) => setTimeout(r, cfg.browserSettleMs ?? 2000));
        // Lazy-load-kataloger: rulla fram korten innan DOM läses.
        for (let i = 0; i < (cfg.browserScrolls ?? 0); i++) {
            await page.evaluate(() => window.scrollBy(0, 2500));
            await new Promise((r) => setTimeout(r, 600));
        }
        return await page.content();
    } catch {
        return null;
    } finally {
        await page.close();
    }
}

/**
 * Hämta text från URL med retry (via fetchWithRetry) + transparent gzip-stöd.
 *
 * Många stora svenska sajter (Yoast SEO default) komprimerar sitemap-XML som
 * `.xml.gz`. Vi detekterar via:
 *   1. URL slutar på `.gz`
 *   2. Content-Encoding: gzip
 *   3. Content-Type är gzip
 * och dekomprimerar med zlib.gunzip. Utan detta missar vi events från
 * Lund, Visit Lund, Växjö m.fl.
 *
 * Returnerar HTML/XML-strängen eller null om alla försök misslyckas.
 */
async function fetchText(url: string, cfg: SitemapConfig, signal?: AbortSignal, onStatus?: (status: number, finalUrl: string) => void): Promise<string | null> {
    const isGzUrl = url.toLowerCase().endsWith('.gz');
    await domainLimiter.wait(url);
    try {
        // POST-katalog (SitemapConfig.catalogPost) — bara själva katalog-fetchen.
        const postBody = cfg.catalogPost !== undefined && url === cfg.sitemapUrl
            ? catalogPostBody(cfg.catalogPost) : null;
        const res = await fetchWithRetry(url, {
            ...(postBody !== null ? { method: 'POST', body: postBody } : {}),
            headers: {
                'User-Agent': cfg.userAgent ?? DEFAULT_UA,
                // OBS: */* måste vara med — utan den ger Studiefrämjandet 406.
                'Accept': 'text/html,application/xml,application/xhtml+xml,application/gzip,*/*;q=0.1',
                'Accept-Language': 'sv-SE,sv;q=0.9,en;q=0.8',
                // JSON-kataloger (Studiefrämjandets kurssök) content-förhandlar
                // på XHR-headern: med den svarar samma URL med JSON i stället
                // för HTML-skalet. Sätts bara för själva katalog-fetchen.
                ...((cfg.isJsonCatalog || postBody !== null) && url === cfg.sitemapUrl
                    ? { 'X-Requested-With': 'XMLHttpRequest' } : {}),
                ...(postBody !== null ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {}),
            },
            redirect: 'follow',
        }, { signal, timeoutPerAttemptMs: cfg.timeoutMs ?? DEFAULT_TIMEOUT, label: url });

        onStatus?.(res.status, res.url || url);
        if (!res.ok) return null;

        const ct = (res.headers.get('content-type') || '').toLowerCase();
        const ce = (res.headers.get('content-encoding') || '').toLowerCase();
        const isGzResponse = isGzUrl || ce.includes('gzip') || ct.includes('gzip');
        if (isGzResponse) {
            const buf = Buffer.from(await res.arrayBuffer());
            // fetch dekomprimerar automatiskt om Content-Encoding: gzip
            // var satt — i så fall är buf redan plain text
            if (buf.length >= 2 && buf[0] === 0x1f && buf[1] === 0x8b) {
                const out = await gunzip(buf);
                return out.toString('utf8');
            }
            return buf.toString('utf8');
        }
        return await res.text();
    } catch {
        return null;
    }
}

/**
 * BORTA-MINNET (#228, 13/11 2026). Sajter låter passerade event ligga kvar i
 * sitemapen fast sidan är borttagen: Falkenberg hade 575 event-URL:er varav
 * ~500 svarade 404. De nyaste 300 (taket) hämtades varje körning, 224 av dem
 * i onödan, och levande event längre ner i listan nåddes aldrig.
 *
 * Motorn minns därför vilka URL:er som svarat 404/410 (sync_meta, per
 * sitemap) och hoppar över dem FÖRE taket, så taket går till sidor som kan
 * finnas. En URL prövas igen om sitemapen ger den ett nyare lastmod, och
 * minnet rensas på URL:er som lämnat sitemapen. Värdet är URL → lastmod (ISO,
 * tom sträng utan lastmod) när sidan sågs borta.
 */
export type GoneMemory = Record<string, string>;

const goneKey = (cfg: SitemapConfig): string => `sitemapGone.${cfg.sitemapUrl}`;

function loadGone(cfg: SitemapConfig): GoneMemory {
    try {
        const parsed = JSON.parse(getSyncMeta(goneKey(cfg)) ?? '{}');
        return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
    } catch {
        return {};
    }
}

/** Är URL:en känd som borta, med samma (eller äldre) lastmod som då? */
export function isRememberedGone(entry: SitemapEntry, gone: GoneMemory): boolean {
    const seen = gone[entry.url];
    if (seen === undefined) return false;
    const now = entry.lastmod?.toISOString() ?? '';
    return now <= seen;
}

/**
 * Nästa minne: det gamla + körningens nya 404:or, minus URL:er som lämnat
 * sitemapen eller som svarade igen. Ren funktion.
 */
export function nextGoneMemory(
    old: GoneMemory, inSitemap: SitemapEntry[], newlyGone: SitemapEntry[], alive: string[],
): GoneMemory {
    const present = new Set(inSitemap.map(e => e.url));
    const back = new Set(alive);
    const out: GoneMemory = {};
    for (const [url, lastmod] of Object.entries(old)) {
        if (present.has(url) && !back.has(url)) out[url] = lastmod;
    }
    for (const e of newlyGone) out[e.url] = e.lastmod?.toISOString() ?? '';
    return out;
}

/**
 * DATUMMINNET (#303, 28/11 2026). Taket (`maxUrls`) räknar hämtade sidor, och
 * en sida vars event redan har passerat sparas aldrig. Den blir alltså aldrig
 * "känd" och hämtas om varje körning. På sajter utan lastmod står arkivet
 * först: Vara Konserthus hade 571 eventsidor, taket tog samma 300 gamla varje
 * vecka och resten nåddes aldrig (292 hittade, 292 utanför fönstret, 0
 * sparade). 222 av 705 källor kastade så minst 80 % av det de hämtade.
 *
 * Motorn minns därför dagen för varje sida som föll utanför fönstret
 * (sync_meta, per sitemap) och hoppar över den FÖRE taket:
 *   - passerat event: hoppas över i PAST_RETRY_DAYS. Sedan provas sidan en
 *     gång till, eftersom adressen kan återanvändas för nästa års upplaga.
 *   - event bortom fönstret: hoppas över tills dagen kommer in i fönstret,
 *     dock högst FUTURE_RECHECK_DAYS i taget (datum flyttas).
 * Ett nyare lastmod i sitemapen släpper alltid fram sidan, och minnet rensas
 * på adresser som lämnat sitemapen. `SCRAPE_FORCE_REFRESH=1` går förbi
 * minnet. Höj DATE_MEMORY_VERSION när datumtolkningen ändras, annars ligger
 * gamla feltolkade dagar kvar.
 */
export interface DateMemoryEntry {
    /** Eventets dag (ÅÅÅÅ-MM-DD): sista dagen om det har passerat, annars startdagen. */
    d: string;
    /** Dagen då sidan lästes. */
    s: string;
    /** Sitemapens lastmod då (ISO), tom sträng utan lastmod. */
    m: string;
}
export type DateMemory = Record<string, DateMemoryEntry>;

const DATE_MEMORY_VERSION = 1;
const PAST_RETRY_DAYS = 45;
const FUTURE_RECHECK_DAYS = 14;

const dateKey = (cfg: SitemapConfig): string => `sitemapDates.v${DATE_MEMORY_VERSION}.${cfg.sitemapUrl}`;

/** Lokal kalenderdag som ÅÅÅÅ-MM-DD. Jämförs som text. */
export function localDay(d: Date): string {
    const p = (n: number): string => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function daysBetween(from: string, to: string): number {
    return Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 86_400_000);
}

function loadDates(cfg: SitemapConfig): DateMemory {
    try {
        const parsed = JSON.parse(getSyncMeta(dateKey(cfg)) ?? '{}');
        return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
    } catch {
        return {};
    }
}

/**
 * Ska sidan hoppas över? 'past' = eventet har passerat, 'future' = det ligger
 * bortom fönstret, null = läs den. Ren funktion.
 */
/** Sidans JSON-LD har ett startDate märkt UTC ("…T13:00:00+00:00" eller "…Z"). */
const JSON_LD_UTC_START = /"startDate"\s*:\s*"\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?(?:\.\d+)?(?:\+00:?00|Z)"/;

/** Läs en tidpunkts UTC-klocka som lokal tid: 13:00Z → 13:00 svensk tid. Exporterad för test. */
export function utcPartsAsLocal(d: Date): Date {
    return new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), d.getUTCHours(), d.getUTCMinutes(), d.getUTCSeconds());
}

export function rememberedOutside(
    entry: SitemapEntry, mem: DateMemory, today: string, windowEnd: string,
    ignoreLastmod = false,
): 'past' | 'future' | null {
    const seen = mem[entry.url];
    if (!seen) return null;
    // Sidan har ändrats sedan dess. Gäller inte sajter som skriver om lastmod på
    // alla sidor varje timme (dateMemoryIgnoresLastmod, Helsingborg 28/11).
    if (!ignoreLastmod && (entry.lastmod?.toISOString() ?? '') > seen.m) return null;
    const age = daysBetween(seen.s, today);
    if (seen.d < today) return age < PAST_RETRY_DAYS ? 'past' : null;
    if (seen.d >= windowEnd) return age < FUTURE_RECHECK_DAYS ? 'future' : null;
    return null;                                                       // dagen har kommit in i fönstret
}

/**
 * Nästa minne: det gamla, minus adresser som lämnat sitemapen eller lästes om
 * i den här körningen, plus körningens sidor utanför fönstret. Ren funktion.
 */
export function nextDateMemory(
    old: DateMemory, inSitemap: SitemapEntry[], reread: string[],
    outside: { entry: SitemapEntry; day: string }[], today: string,
): DateMemory {
    const present = new Set(inSitemap.map(e => e.url));
    const read = new Set(reread);
    const out: DateMemory = {};
    for (const [url, seen] of Object.entries(old)) {
        if (present.has(url) && !read.has(url)) out[url] = seen;
    }
    for (const o of outside) out[o.entry.url] = { d: o.day, s: today, m: o.entry.lastmod?.toISOString() ?? '' };
    return out;
}

export interface SitemapEntry {
    url: string;
    lastmod?: Date;
    /** Datum som katalogsidan angav för just detta kort (se catalogDates). */
    catalogDate?: Date;
}

/**
 * Läs kort-datum ur en HTML-katalog: en Map från normaliserad detaljside-URL
 * till datum. Se SitemapConfig.catalogDates. ISO ("2026-09-12") och svensk
 * text ("12 september") hanteras båda.
 */
export function extractCatalogDates(
    html: string,
    baseUrl: string,
    sel: { itemSelector: string; linkSelector: string; dateSelector: string },
): Map<string, Date> {
    const out = new Map<string, Date>();
    const $ = cheerio.load(html);
    const todayStart = new Date(); todayStart.setHours(0, 0, 0, 0);
    $(sel.itemSelector).each((_i, el) => {
        const href = $(el).find(sel.linkSelector).first().attr('href');
        const text = $(el).find(sel.dateSelector).first().text().replace(/\s+/g, ' ').trim()
            // Kortets intervall → STARTdagen (Havremagasinet 28/9): "27 - 29 OKT"
            // gav annars bara "29 okt", och "23 SEP - 9 OKT" gav första
            // FRAMTIDA datum = slutdagen. ISO-intervall ("… till …") rörs inte.
            .replace(
                /(?<![\d-])(\d{1,2})(\s+[a-zåäö]{3,9}\.?)?\s*[-–]\s*\d{1,2}(\s+[a-zåäö]{3,9}\.?)/gi,
                (_m, day: string, startMonth: string | undefined, endMonth: string) => `${day}${startMonth ?? endMonth}`,
            )
            // Månad-FÖRST i datumbrickan ("nov 1" — Tingsryds c-datebadge 1/11):
            // vänd till svensk ordning. Bara när ingen dag står före och talet
            // inte är ett klockslag (samma vakter som dateFromDetailSelector).
            .replace(
                /(?<!\d\s*)\b(jan(?:uari)?|feb(?:ruari)?|mars?|apr(?:il)?|maj|juni?|juli?|aug(?:usti)?|sep(?:t(?:ember)?)?|okt(?:ober)?|nov(?:ember)?|dec(?:ember)?)\.?\s+(\d{1,2})\b(?![.:]\d)/i,
                '$2 $1',
            );
        if (!href || !text) return;
        const d = findFirstDateInText(text);
        if (!d) return;
        let key: string;
        try { key = new URL(href, baseUrl).toString().replace(/\/+$/, ''); } catch { return; /* trasig href */ }
        // Första KOMMANDE kortet vinner: kalendrar som listar en återkommande
        // aktivitet en gång per tillfälle (Havremagasinets /program/: "Skapa
        // på Havre" 11 ggr) står i kronologisk ordning — sista kortet gav
        // annars DECEMBER-tillfället åt ett event som går redan i helgen. Ett
        // passerat tillfälle först i listan får ge plats åt nästa kommande.
        const prev = out.get(key);
        if (!prev || (prev < todayStart && d >= todayStart)) out.set(key, d);
    });
    return out;
}

/**
 * Plocka ut <url><loc>…</loc><lastmod>…</lastmod></url>-block ur sitemap-XML.
 * Namespace-agnostisk. Returnerar entries med ev. lastmod.
 */
function extractEntries(xml: string): SitemapEntry[] {
    const out: SitemapEntry[] = [];
    // Matcha varje <url>-block (eller <sitemap>-block i index) som innehåller en <loc>
    const urlBlock = /<(?:url|sitemap)\b[^>]*>([\s\S]*?)<\/(?:url|sitemap)>/gi;
    let m: RegExpExecArray | null;
    while ((m = urlBlock.exec(xml)) !== null) {
        const block = m[1];
        const locM = /<loc>\s*([^<\s]+)\s*<\/loc>/i.exec(block);
        if (!locM) continue;
        const lastmodM = /<lastmod>\s*([^<\s]+)\s*<\/lastmod>/i.exec(block);
        let lastmod: Date | undefined;
        if (lastmodM) {
            const d = new Date(lastmodM[1]);
            if (!isNaN(d.getTime())) lastmod = d;
        }
        out.push({ url: locM[1].trim(), lastmod });
    }
    return out;
}

/** Plocka ut bara <loc>-element ur sitemap-XML (legacy-helper). */
function extractLocs(xml: string): string[] {
    return extractEntries(xml).map(e => e.url);
}

function isSitemapIndex(xml: string): boolean {
    return /<sitemapindex[\s>]/i.test(xml);
}

/**
 * Hämta event-URL-kandidater från sitemap. Expanderar index en nivå,
 * prioriterar sub-sitemaps med event-relaterade ord, och sorterar URL:er på
 * `lastmod` desc — så att nyligen modifierade events hämtas först. När 90%
 * av URL:erna är historiska sparar det enorm tid.
 */
/**
 * Plocka ut <a href>-länkar ur en HTML-katalog-sida som ofta listar event-
 * detaljsidor som länkar (utan att exponera dem i sitemap.xml).
 *
 * Fångar även RSS-flöden: `<link>https://…/evenemang/foo</link>` (länken ligger
 * i element-innehållet, inte i href). Lunds universitets kalender exponerar bara
 * sina event så här — detaljsidan har sen svensk text-datum som plockas vidare.
 * RSS-mönstret kräver innehåll MELLAN taggarna, så HTML:ens self-closing
 * `<link rel=stylesheet href=…>` matchas aldrig av misstag.
 */
function extractLinksFromHtml(html: string, baseUrl: string): SitemapEntry[] {
    const out: SitemapEntry[] = [];
    const seen = new Set<string>();
    const push = (raw: string) => {
        let href = raw.trim();
        if (!href || href.startsWith('#') || href.startsWith('javascript:')) return;
        try { href = new URL(href, baseUrl).toString(); } catch { return; }
        if (seen.has(href)) return;
        seen.add(href);
        out.push({ url: href });
    };
    const aRe = /<a[^>]+href=["']([^"']+)["'][^>]*>/gi;
    let m: RegExpExecArray | null;
    while ((m = aRe.exec(html)) !== null) push(m[1]);
    const rssRe = /<link>\s*(https?:\/\/[^<\s]+)\s*<\/link>/gi;
    while ((m = rssRe.exec(html)) !== null) push(m[1]);
    return out;
}

/**
 * JSON-katalog (sök-API:er à la Studiefrämjandets kurssök): plocka ALLA
 * citerade sträng-värden som ser ut som URL:er/paths — urlPatterns-filtret
 * nedströms avgör vilka som är event-sidor.
 *
 * JSON-escapade snedstreck (`"\/events\/foo"`) avkodas först. PHP:s
 * json_encode skriver dem så som standard — bastad.com (Statamic, bytte från
 * WordPress ~sep 2026) bäddar in hela kalendern som JS-array med sådana
 * strängar, och utan avkodningen stoppade `[^"\\]` varenda URL.
 */
export function extractJsonCatalogUrls(text: string, baseUrl: string): SitemapEntry[] {
    const out: SitemapEntry[] = [];
    const seen = new Set<string>();
    // \/ och \" avkodas: HTML inbäddad i en JSON-sträng (Konserthusets
    // {"html": "<li … href=\"/program…\">"}) bär annars inga läsbara URL:er.
    const unescaped = text.replace(/\\\//g, '/').replace(/\\"/g, '"');
    for (const m of unescaped.matchAll(/"((?:https?:\/\/|\/)[^"\\\s]{4,300})"/g)) {
        let href = m[1];
        try { href = new URL(href, baseUrl).toString(); } catch { continue; }
        if (!seen.has(href)) { seen.add(href); out.push({ url: href }); }
    }
    return out;
}

async function discoverEntries(cfg: SitemapConfig, ctx: EngineContext): Promise<SitemapEntry[]> {
    // JS-renderad katalogsida: rendera den med Puppeteer så event-länkarna (som
    // injiceras av JS) blir synliga. Kräver isHtmlCatalog + useBrowser.
    const root = (cfg.isHtmlCatalog && cfg.useBrowser)
        ? await fetchRenderedHtml(cfg.sitemapUrl, cfg)
        : await fetchText(cfg.sitemapUrl, cfg, ctx.signal);
    if (!root) {
        ctx.log(`sitemap: kunde inte hämta ${cfg.sitemapUrl}`);
        return [];
    }

    let candidates: SitemapEntry[] = [];

    if (cfg.isJsonCatalog) {
        candidates = extractJsonCatalogUrls(root, cfg.sitemapUrl);
        ctx.log(`json-katalog: ${candidates.length} URL-kandidater hittade`);
    } else if (cfg.isHtmlCatalog) {
        candidates = extractLinksFromHtml(root, cfg.sitemapUrl);
        ctx.log(`html-katalog: ${candidates.length} länkar hittade`);
        if (cfg.catalogDates) {
            const dates = extractCatalogDates(root, cfg.sitemapUrl, cfg.catalogDates);
            for (const c of candidates) {
                const d = dates.get(c.url.replace(/\/+$/, ''));
                if (d) c.catalogDate = d;
            }
            ctx.log(`html-katalog: ${dates.size} kortdatum lästa ur katalogen`);
        }
    } else if (isSitemapIndex(root)) {
        const subs = extractEntries(root);
        // Prioritera sub-sitemaps som troligen innehåller events
        subs.sort((a, b) => {
            const score = (u: string) => /(event|evenemang|kalender|aktivitet|arrangemang|upplev|happening)/i.test(u) ? 0 : 1;
            return score(a.url) - score(b.url);
        });
        const limit = cfg.maxSubSitemaps ?? DEFAULT_MAX_SUB_SITEMAPS;
        const chosen = subs.slice(0, limit);
        ctx.log(`sitemap-index: ${subs.length} sub-sitemaps, expanderar ${chosen.length}`);
        for (const sub of chosen) {
            const child = await fetchText(sub.url, cfg, ctx.signal);
            if (child && !isSitemapIndex(child)) {
                candidates.push(...extractEntries(child));
            }
        }
    } else {
        candidates = extractEntries(root);
    }

    // Filtrera genom urlPatterns
    const matchingRaw = candidates.filter(e =>
        cfg.urlPatterns.some(re => re.test(e.url))
    );
    // Dedup identiska loc-URL:er — vissa sitemaps listar samma sida flera ggr
    // (t.ex. ALV: varje föreställning 3×). Behåll första (med ev. lastmod).
    const seenUrls = new Set<string>();
    const matching = matchingRaw.filter(e => {
        if (seenUrls.has(e.url)) return false;
        seenUrls.add(e.url);
        return true;
    });

    // Skippa blacklistade — alltid default-blacklist + ev. custom
    const allBlacklist = [...DEFAULT_URL_BLACKLIST, ...(cfg.urlBlacklist || [])];
    let filtered = matching.filter(e => !allBlacklist.some(re => re.test(e.url)));

    // urlDateRegex: pre-filtrera URL:er som inte ligger i ctx-fönstret. Sparar
    // massa fetch-tid på stora sajter (Studiefrämjandet 1500+ URLs).
    if (cfg.urlDateRegex) {
        const before = filtered.length;
        filtered = filtered.filter(e => {
            const d = extractDateFromUrl(e.url, cfg.urlDateRegex!);
            if (!d) return true;  // håll URL om vi inte kan parsa datum
            // Tolerera 1 månad bakåt (för flerdagars-events som börjat tidigt)
            const cutoffPast = new Date(ctx.windowStart.getTime() - 31 * 24 * 3600 * 1000);
            return d >= cutoffPast && d <= ctx.windowEnd;
        });
        ctx.log(`sitemap: urlDateRegex pre-filter ${before} → ${filtered.length}`);
    }

    // Sortera på lastmod desc. URL:er UTAN lastmod antas vara nya/färska och
    // hamnar tidigt — annars riskerar sajter som inte sätter lastmod att
    // tappa events när early-exit triggar innan de hinner fetchas.
    const now = Date.now();
    filtered.sort((a, b) => {
        const ta = a.lastmod?.getTime() ?? now;
        const tb = b.lastmod?.getTime() ?? now;
        return tb - ta;
    });

    // Borta-minnet: kända 404:or tar ingen plats under taket (se GoneMemory).
    const gone = loadGone(cfg);
    const live = filtered.filter(e => !isRememberedGone(e, gone));
    const skippedGone = filtered.length - live.length;
    discoveredInSitemap.set(cfg, filtered);

    // Datumminnet: sidor vars event har passerat eller ligger långt bortom
    // fönstret tar inte heller plats under taket (se DateMemory).
    const today = localDay(ctx.windowStart);
    const windowEndDay = localDay(ctx.windowEnd);
    const dates = process.env.SCRAPE_FORCE_REFRESH === '1' ? {} : loadDates(cfg);
    let skippedPast = 0;
    let skippedFuture = 0;
    const due = live.filter(e => {
        const why = rememberedOutside(e, dates, today, windowEndDay, !!cfg.dateMemoryIgnoresLastmod);
        if (why === 'past') skippedPast++;
        else if (why === 'future') skippedFuture++;
        return !why;
    });
    // Syns i körhistoriken som "utanför fönstret": annars ser en källa som
    // väntar på sin säsong tom ut och hamnar i karantän.
    ctx.noteOutside?.(skippedPast + skippedFuture);

    // Taket räknar sidor som ska HÄMTAS. Adresser vi redan har sparade hoppas
    // över före hämtningen (skip-känt) och ska inte ta plats: utan lastmod står
    // listan i samma ordning varje körning, och då fyllde de kända taket lika
    // säkert som arkivet gjorde. På refresh-körningar hämtas även de kända, så
    // där räknas alla.
    //
    // Kända adresser vars sparade tillfälle nyligen har passerat hämtas om
    // (ctx.isStaleKnown): sidan kan visa nästa tillfälle. De får det som blir
    // över av taket, så att de aldrig tränger undan olästa sidor. Står sidan
    // kvar på den passerade dagen tar datumminnet hand om den.
    const cap = cfg.maxUrls ?? DEFAULT_MAX_URLS;
    let final: SitemapEntry[];
    let staleQueued = 0;
    if (ctx.isKnownUrl && !ctx.refreshKnown) {
        final = [];
        const stale: SitemapEntry[] = [];
        let unread = 0;
        for (const e of due) {
            if (unread >= cap) break;
            const key = cfg.canonicalUrl ? e.url.replace(cfg.canonicalUrl[0], cfg.canonicalUrl[1]) : e.url;
            if (!(await ctx.isKnownUrl(key))) { unread++; final.push(e); }
            else if (ctx.isStaleKnown && await ctx.isStaleKnown(key)) stale.push(e);
            else final.push(e);
        }
        const again = stale.slice(0, Math.max(0, cap - unread));
        staleQueued = again.length;
        final.push(...again);
    } else {
        final = due.slice(0, cap);
    }
    const withLastmod = final.filter(e => e.lastmod).length;
    const goneNote = skippedGone > 0 ? ` → ${live.length} utan ${skippedGone} kända 404` : '';
    const dateNote = skippedPast + skippedFuture > 0
        ? ` → ${due.length} utan ${skippedPast} passerade och ${skippedFuture} bortom fönstret`
        : '';
    const leftNote = (due.length > final.length ? `, ${due.length - final.length} väntar på nästa körning` : '')
        + (staleQueued > 0 ? `, ${staleQueued} kända med passerat datum läses om` : '');
    ctx.log(`sitemap: ${candidates.length} totalt → ${matching.length} matchande → ${filtered.length} efter blacklist${goneNote}${dateNote} → ${final.length} efter cap (${withLastmod} med lastmod${leftNote})`);
    return final;
}

/** Körningens hela URL-lista (före borta-filter och tak) - underlag när minnet rensas. */
const discoveredInSitemap = new WeakMap<SitemapConfig, SitemapEntry[]>();

/**
 * Cheerio-fallback för sidor utan JSON-LD. Plockar h1 + og:title/description/image,
 * + microdata om finns. Datum är svårt utan JSON-LD — vi returnerar null om vi
 * inte hittar något datumlikt.
 */
function titleFromUrl(url: string): string {
    try {
        const u = new URL(url);
        const slug = u.pathname.split('/').filter(Boolean).pop() || '';
        return slug.replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim();
    } catch {
        return '';
    }
}

/**
 * Sidans "chrome" (meny, sidhuvud/-fot, cookie-banner) bortplockad — bara
 * innehållet kvar. Används som datum-textkandidat på sajter utan semantiska
 * <main>/<article>-taggar, där menyn annars kommer först i body-texten.
 * <header> lämnas kvar: många artiklar lägger datumet i sitt eget artikel-
 * huvud, och navigationen fångas ändå av nav/meny-selektorerna.
 */
function stripChrome(html: string): string {
    const $c = cheerio.load(html);
    $c('script, style, noscript, nav, [role="navigation"], footer, .site-footer, '
        + '.menu, .main-menu, .nav-menu, .navbar, .breadcrumb, .breadcrumbs, .cookie, .cookies').remove();
    $c(ICON_GLYPH_SELECTOR).remove();
    stripRelatedBlocks($c);
    return $c('body').text();
}

/**
 * Ligatur-ikoner — `<i class="material-icons">location_on</i>` renderas som en
 * ikon men bär texten "location_on", som följer med i .text() och förorenar
 * plats- och datumsträngar ("location_on Slagthuset, Malmö").
 */
const ICON_GLYPH_SELECTOR = '.material-icons, [class*="material-icons"], [class*="material-symbols"]';

/**
 * Rubriker som inleder en lista med ANDRA events ("Rekommenderade evenemang",
 * "Fler konserter", "Du kanske också gillar"). Blocken under dem är en
 * främmande event-lista — inte sidans eget event.
 */
const RELATED_HEADING = new RegExp(
    '^(?:rekommenderade|relaterade|liknande|fler|andra|övriga|populära|utvalda|kommande)\\s+'
    // filmvisningar/filmer: Söderköpingsguiden 12/10 — "Fler filmvisningar"
    // ("ons 14 okt · 13:00–14:47") gav passerade filmer den dagen när sidans
    // JSON-LD saknades (38 av 54 event på 2026-10-14).
    + '(?:evenemang|event|konserter|spelningar|föreställningar|aktiviteter|arrangemang|upplevelser|tips|filmvisningar|filmer)'
    + '|^(?:du kanske också|missa inte|se även|läs även|mer från|relaterat|rekommenderat|tips på)'
    // Norrköpings Konstmuseum 2026-09-11: "Mer i kalendariet".
    + '|^(?:mer|fler|mera) i (?:kalendariet|kalendern|programmet)',
    'i',
);

/**
 * Ta bort "Rekommenderade evenemang"-karusellen ur dokumentet.
 *
 * Kulturbolaget (2026-08-31): varje detaljsida avslutas med
 * `<section id="highlights">` där VARJE kort bär egen microdata —
 * `<meta itemprop="startDate" content="2026-09-09T19:00">` + eget
 * `[itemprop="location"]`. Sidans EGET event har ingen startDate-microdata
 * alls (datumet står bara som text i faktarutan), så `.first()` plockade
 * grannens datum och venue: 36 KB-event landade på 2026-09-09 och 26 på
 * 2026-09-23, alla på fel spelplats. Samma mönster finns i de flesta
 * WordPress-teman för scener, så strippen är generisk.
 *
 * Konservativ: en `<section>/<aside>` tas bort bara om den innehåller minst
 * två länkar och INTE sidans egen rubrik (dokumentets första h1) — då är den
 * huvudinnehållet. OBS: korten i karusellen har ofta EGNA h1 (KB gör det), så
 * vakten måste jämföra mot just första h1:an, inte "innehåller någon h1".
 * Saknas egen sektion tas rubriken + allt efter den på samma nivå bort — allt
 * efter en "fler evenemang"-rubrik hör per definition till listan.
 */
function stripRelatedBlocks($: cheerio.CheerioAPI): void {
    const mainH1 = $('h1').first()[0];
    // LÄNKKORT TILL ANDRA EVENT (Norrköpings Konstmuseum 2026-09-11): "Mer i
    // kalendariet" är <a class="calendar-item"> med bild, rubrik och
    // <span class="calendar-item-date">fre 11 sep</span>. Rubriken ligger i en
    // ANNAN kolumn än korten, så rubrikregeln nedan når dem inte — ~88 event
    // fick kortets "fre 11 sep" + sidans egen klocktid och hamnade i tidskluster
    // samma dag. Ett kort (länk med datum-element + rubrik eller bild) är aldrig
    // sidans eget datum; sidans rubrik (första h1) skyddas som ovan.
    $('a').each((_i, el) => {
        const a = $(el);
        if (!a.find('[class*="date"], time').length) return;
        if (!a.find('h1, h2, h3, h4, h5, h6, img').length) return;
        if (mainH1 && a.find('h1').toArray().includes(mainH1)) return;
        a.remove();
    });
    $('h2, h3, h4').each((_i, el) => {
        const heading = $(el);
        const text = heading.text().replace(/\s+/g, ' ').trim();
        if (!text || text.length > 60 || !RELATED_HEADING.test(text)) return;
        const box = heading.closest('section, aside');
        const holdsMainH1 = !!mainH1 && box.find('h1').toArray().includes(mainH1);
        if (box.length && !box.is('body, main, article')
            && box.find('a').length >= 2 && !holdsMainH1) {
            box.remove();
            return;
        }
        heading.nextAll().remove();
        heading.remove();
    });
}

/**
 * Sidans etiketterade datum ("Datum: 13 november Tid: 10:00", "När: lördag 5
 * december"), om det är ett ENSAMT datum. Intervall ("13 nov – 18 dec") och
 * listor lämnas åt den vanliga tolkningen. Exporterad för test.
 */
export function labeledSingleDate(text: string, now: Date = new Date()): Date | null {
    const flat = text.replace(/\s+/g, ' ');
    const m = flat.match(/(?:^|[\s>|])(?:Datum|När)\s*:\s*(.{3,60}?)(?=\s+(?:Tid|Klockan|Plats|Pris|Kostnad|Ålder|Arrangör|Målgrupp|Lokal|Adress)\s*:|\s*$)/i);
    if (!m) return null;
    const seg = m[1];
    if (/\d\s*[–—-]\s*\d|[–—]|\btill\b|\boch\b|,\s*\d/i.test(seg)) return null;
    return findFirstDateInText(seg, now);
}

/** Är lokalnamnet bara stadens namn ("Göteborg", "Göteborg, Göteborg")? Exporterad för test. */
export function venueIsJustCity(venue: string, ...cities: (string | undefined)[]): boolean {
    const v = venue.trim().toLowerCase().replace(/\s*,\s*/g, ',');
    return cities.some((c) => {
        const cc = (c || '').trim().toLowerCase();
        return !!cc && (v === cc || v === `${cc},${cc}`);
    });
}

/** Lokal "YYYY-MM-DDTHH:MM" — samma zonlösa form som JSON-propsen använder. */
function localIsoMinute(d: Date): string {
    const p = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

/**
 * Om `picked` är ett "endDate" i sidans inbäddade JSON: returnera det
 * tidigaste "startDate" samma dag som ligger före det. Annars `picked`
 * orört. Kräver samma dag så att en relaterad-evenemang-lista med andra
 * datum aldrig kan flytta eventet.
 */
export function startInsteadOfEnd(html: string, picked: Date): Date {
    const key = localIsoMinute(picked);
    const iso = (field: string) => [...html.matchAll(
        new RegExp(`"${field}"\\s*:\\s*"(\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2})`, 'g'),
    )].map((m) => m[1]);
    if (!iso('endDate').includes(key)) return picked;
    const day = key.slice(0, 10);
    const starts = iso('startDate').filter((s) => s.slice(0, 10) === day && s < key).sort();
    if (!starts.length) return picked;
    const d = new Date(starts[0]);
    return isNaN(d.getTime()) ? picked : d;
}

export function cheerioFallback(html: string, url: string, defaultCity?: string, fallbackDate?: Date): RawEvent | null {
    html = stripOpeningHours(html);
    const $ = cheerio.load(html);
    // FÖRE allt annat: bort med "Rekommenderade evenemang"-listan. Korten där
    // bär egen microdata (startDate/location) och vinner annars varje .first().
    stripRelatedBlocks($);
    $(ICON_GLYPH_SELECTOR).remove();
    // Title-fallback: h1 → og:title → <title> → URL-slug (avlägsna sajtnamnet).
    // Multi-h1-sidor (Kalmar läns museum: h1#1 = sajtloggan, h1#2 = eventtiteln)
    // gjorde att .first() gav SAJTNAMNET på alla event — därför vinner den h1
    // som matchar sidtitelns första segment (og:title/<title> före " - Sajt").
    const ogTitle = ($('meta[property="og:title"]').attr('content') || '').trim();
    const docTitle = ($('title').first().text() || '').trim();
    const titleParts = (ogTitle || docTitle).split(/\s+[|–-]\s+/).map(s => s.trim());
    const pageName = (titleParts[0] || '').toLowerCase();
    // Sajtnamnet = svans-segmentet ("Eventtitel - Kalmar läns museum") — en h1
    // som ÄR sajtnamnet (logga-h1) får aldrig vinna som fallback.
    const siteName = (titleParts.length > 1 ? titleParts[titleParts.length - 1] : '').toLowerCase();
    // Titlar med eget bindestreck ("Kicki i Soläng – en helt vanlig person
    // från Småland - Växjös officiella upplevelseguide") klyvs av splitten
    // ovan, så första segmentet matchar ingen h1 och logga-h1:an ("Upplev
    // Växjö") vann på 19 Växjö-event 28/9. Därför räknas även hela titeln och
    // titeln utan svans-segmentet som eventets namn.
    const pageNames = new Set<string>();
    for (const full of [ogTitle, docTitle]) {
        if (!full) continue;
        pageNames.add(full.toLowerCase());
        const noTail = full.replace(/\s+[|–-]\s+[^|–-]*$/, '').trim();
        if (noTail) pageNames.add(noTail.toLowerCase());
    }
    let title = '';
    $('h1').each((_i, el) => {
        const t = decodeHtmlEntities(elementTextWithBreaks($.html(el))).replace(/\s+/g, ' ').trim();
        if (!t) return;
        const tl = t.toLowerCase();
        if (!title && tl !== siteName) title = t;   // första icke-logga som fallback
        if ((pageName && tl === pageName) || pageNames.has(tl)) { title = t; return false; }
    });
    // og:title bär ofta sajtnamnet som svans ("EVIGT EDVIN - Växjö Konserthus").
    // Bara när svansen ÄR sajtens eget og:site_name tas den bort — ett
    // bindestreck i en riktig titel rörs inte. (Sidor utan h1, 14/11 2026.)
    if (!title) title = stripSiteNameTail(ogTitle, ($('meta[property="og:site_name"]').attr('content') || '').trim());
    if (!title) title = docTitle.split(/\s+[|–-]\s+/)[0].trim();
    if (!title) title = titleFromUrl(url);
    if (!title) return null;

    // Skippa sidor vars titel matchar blacklist (cookie-banners, trafikinfo etc)
    if (isBlacklistedTitle(title)) return null;

    // 1) Strukturerade datumkällor (microdata + <time datetime>)
    let startDate: Date | null = null;
    let hasSpecificTime = false;
    const microStr =
        $('[itemprop="startDate"]').attr('content') ||
        $('[itemprop="startDate"]').attr('datetime') ||
        $('time[itemprop="startDate"]').attr('datetime') ||
        $('meta[itemprop="startDate"]').attr('content') ||
        $('time[datetime]').first().attr('datetime') || '';
    if (microStr) {
        const d = new Date(microStr);
        if (!isNaN(d.getTime())) {
            startDate = d;
            // ISO med tid (innehåller "T") räknas som specifik tid
            hasSpecificTime = /T\d{2}:\d{2}/.test(microStr);
        }
    }

    // 1b) Zonlöst attribut som egentligen är UTC. Vissa sajter (landskrona.se
    //     m.fl. React-renderade) skriver UTC i datetime men LOKAL tid i texten:
    //         <time datetime="2026-07-29T17:00">29 juli 2026 19:00</time>
    //     new Date() tolkar en zonlös sträng som LOKAL tid → hela sajtens
    //     events hamnade två timmar för tidigt ("Film i parken" kl 17 istället
    //     för 19). Vi rör bara datumet när textens klockslag är EXAKT det som
    //     attributet ger om det läses som UTC — då vet vi att attributet är
    //     UTC. Sajter där attribut och text redan stämmer lämnas orörda.
    if (startDate && hasSpecificTime && !/(?:Z|[+-]\d{2}:?\d{2})$/.test(microStr)) {
        const textClock = $(`time[datetime="${microStr}"]`).first().text()
            .match(/\b(\d{1,2})[:.](\d{2})\b/);
        if (textClock) {
            const asUtc = new Date(`${microStr}Z`);
            if (!isNaN(asUtc.getTime()) &&
                asUtc.getHours() === parseInt(textClock[1], 10) &&
                asUtc.getMinutes() === parseInt(textClock[2], 10)) {
                startDate = asUtc;
            }
        }
    }

    // 1c) SiteVisions Svelte-mall (Vetlanda m.fl., 29/11 2026): datumelementets
    //     datetime är eventets SLUT, och klockslagen står som egna syskon:
    //         <time datetime="2026-11-29T17:00:00.000Z">29 november 2026</time>
    //         klockan <time datetime="14:00">14.00</time> – till <time datetime="18:00">
    //     Alla Vetlandas event visades vid sluttiden (29 av 29 mot Runt knuten).
    //     Dagen tas ur elementets text, klockan ur första syskonet.
    const firstTimeEl = $('time[datetime]').first();
    if (startDate && microStr && firstTimeEl.attr('datetime') === microStr && /T\d{2}:\d{2}/.test(microStr)) {
        const clocks = firstTimeEl.parent().find('time[datetime]').toArray()
            .map((el) => ($(el).attr('datetime') || '').match(/^(\d{1,2}):(\d{2})$/))
            .filter((m): m is RegExpMatchArray => !!m);
        if (clocks.length) {
            const textDay = findFirstDateInText(firstTimeEl.text());
            const d = new Date(textDay ?? startDate);
            d.setHours(parseInt(clocks[0][1], 10), parseInt(clocks[0][2], 10), 0, 0);
            startDate = d;
            hasSpecificTime = true;
        }
    }

    // 2) Svensk text-fallback — skanna body-text efter datumtext.
    //    Körs när (a) ingen strukturerad datum hittades, ELLER (b) den
    //    strukturerade datumen ligger i DET FÖRFLUTNA. Många SiteVision-
    //    kommuner sätter <time datetime> till sidans PUBLICERINGSdatum, inte
    //    event-datumet: t.ex. Höganäs "Arilds Jazzfestival" hade
    //    time=2026-01-13 (publicerad) men eventet är 1 augusti 2026 enligt
    //    brödtexten. Utan detta föll ~100 SiteVision-kommuner bort som
    //    "outside window" för att deras sommarevents fick januari-datum.
    const structuredIsPast = startDate !== null && startDate.getTime() < Date.now();
    if (!startDate || structuredIsPast) {
        // Prioritera text nära header/event-info, fall sedan tillbaka till hela body
        const candidateText = [
            $('.event-info, .event-date, .event-date-time, #event-dates-list, .evenemang-datum, .datum, .date').text(),
            $('main, article, .content').first().text(),
            // Meny-strippad body FÖRE den orörda: sajter utan <main>/<article>
            // (Kalmar Slott m.fl.) har hundratals menylänkar före brödtexten,
            // och de åt upp hela teckenbudgeten innan "Tid 18 februari kl 19.00"
            // hanns med → 0 event trots att datumet stod på sidan.
            stripChrome(html),
            $('body').text(),
        ].join('\n').slice(0, 8000); // cap för parser-prestanda
        // 2a) Etiketterat datum ("Datum: 13 november", "När: …") är sidans eget och
        //     vinner över löptextens första framtida datum: "Varje helgfri fredag
        //     fram till 18 december" gav Tekniska museets sex fredagar samma dag
        //     (29/11 2026, #298). Bara ett ensamt datum, inte ett intervall.
        const parsed = labeledSingleDate(candidateText) ?? findFirstDateInText(candidateText);
        if (parsed) {
            // Om vi inte hade något strukturerat datum: använd text rakt av.
            // Om det strukturerade var förflutet: föredra text BARA om den ger
            // ett framtida datum (annars är eventet genuint passerat och ska
            // filtreras bort av fönstret som vanligt).
            if (!startDate || (structuredIsPast && parsed.getTime() >= Date.now())) {
                startDate = parsed;
                hasSpecificTime = parsed.getHours() !== 0 || parsed.getMinutes() !== 0;
            }
        }
        // 2b) Textskanningen tog SLUTTIDEN. cheerio .text() tar med <script>,
        //     och upplev.vaxjo.se:s SiteVision-props skriver endDate FÖRE
        //     startDate ({"endDate":"2026-10-05T20:00",…,"startDate":"2026-10-05T19:00"})
        //     → första ISO-träffen var slutet och Tengstrandfestivalen, Pjäs m.fl.
        //     visades vid sluttiden (81/94 Växjö-event 25/9). Är det valda datumet
        //     exakt ett "endDate" på sidan och finns ett "startDate" samma dag
        //     som ligger tidigare, är det starten som gäller.
        if (startDate) startDate = startInsteadOfEnd(html, startDate);
    }

    // Sidans utpekade datumfält (detailDateSelector) — skrivs ändå över av
    // motorn efteråt; här bara så sidor UTAN löptextdatum inte faller bort.
    if (!startDate && fallbackDate) startDate = new Date(fallbackDate);
    if (!startDate) return null;

    // Om datumet saknar specifik tid (midnatt), leta efter ett fristående HH:MM.
    // Visit Linköping m.fl. lägger datum och tid i SKILDA <time>-element, så
    // <time>.first() ovan ger bara datumet — tiden ligger i ett separat element.
    // Kolla BÅDE lokal och UTC midnatt: date-only "YYYY-MM-DD" parsas som
    // UTC-midnatt (= lokalt 02:00), så enbart getHours()===0 missar dem.
    const lacksTime =
        (startDate.getHours() === 0 && startDate.getMinutes() === 0) ||
        (startDate.getUTCHours() === 0 && startDate.getUTCMinutes() === 0);
    if (lacksTime) {
        const cands: { h: number; m: number }[] = [];
        const push = (h: number, m: number) => { if (h <= 23 && m <= 59) cands.push({ h, m }); };
        // 1. Fristående <time>-element med bara HH:MM (Visit Linköping m.fl.)
        $('time[datetime]').each((_i, el) => { const v = ($(el).attr('datetime') || '').match(/^(\d{1,2})[:.](\d{2})$/); if (v) push(+v[1], +v[2]); });
        $('time').each((_i, el) => { const v = $(el).text().trim().match(/^(\d{1,2})[:.](\d{2})$/); if (v) push(+v[1], +v[2]); });
        // 2. "kl HH:MM" eller bara HH.MM i HUVUDINNEHÅLLET (ej footer/nav) — venues
        //    (Nalen/Norrlandsoperan/Pustervik) lägger showtiden i renderad brödtext.
        //    Saknar sajten semantiska taggar (Louis De Geer m.fl. — varken
        //    <main>, <article> eller .content finns) blev strängen tom och ALLA
        //    konserter fick midnatt/heldag trots att "20:00" stod på sidan.
        //    Då: meny-strippad text ANKRAD vid rubriken, så vi läser eventets
        //    egen ingress och inte husets öppettider längre upp på sidan.
        //    Blanktecknen slås ihop FÖRE kapningen: Studiefrämjandets <main> har
        //    10 000 tecken indrag före faktarutan, och "18:30 - 21:30" hamnade
        //    efter de 4 000 (65 % av deras event utan klockslag, 29/11 2026).
        //    Blanktecknen slås ihop FÖRE kapningen: Studiefrämjandets <main> har
        //    10 000 tecken indrag före faktarutan, och "18:30 - 21:30" hamnade
        //    efter de 4 000 (65 % av deras event utan klockslag, 29/11 2026).
        //    Regler för vilket klockslag som är starten: se pickStartClock.
        const semantic = $('main, article, .content, .event-info, .single-event, .program, .evenemang').first().text();
        const pick = pickStartClock({
            timeEls: cands,
            semantic,
            anchored: () => {
                const stripped = stripChrome(html).replace(/\s+/g, ' ');
                const anchor = stripped.indexOf(title.replace(/\s+/g, ' ').slice(0, 40));
                return stripped.slice(anchor >= 0 ? anchor : 0, (anchor >= 0 ? anchor : 0) + 2500);
            },
            title,
        });
        if (pick) startDate.setHours(pick.h, pick.m, 0, 0);
    }

    // decodeHtmlEntities: cheerio avkodar EN nivå — dubbelkodade sajter
    // (goteborg.com m.fl.) lämnar annars "&#8211;" synligt i texten.
    const description = decodeHtmlEntities(
        ($('meta[property="og:description"]').attr('content') ||
            $('meta[name="description"]').attr('content') || '').trim());
    const imageUrl = $('meta[property="og:image"]').attr('content') || undefined;
    // Key/value-metadata ("Plats" → värde) — Episerver-sajter (Studiefrämjandet
    // m.fl.) lägger platsen i c-articlemeta-par utan microdata. #placeItem är
    // Studiefrämjandets id; key-matchningen tar generiska nyckel/värde-listor.
    let kvPlats = $('#placeItem').first().text().trim();
    if (!kvPlats) {
        $('[class*="__key"], dt').each((_i, el) => {
            if ($(el).text().trim().toLowerCase() === 'plats') {
                kvPlats = $(el).next('[class*="__value"], dd').first().text().trim();
                return false;
            }
        });
    }
    // Etikett-i-fetstil: "<p><strong>Plats:</strong> Ladan, Näckrosgatan 9
    // Färjestaden</p>" — vanligaste mönstret på kommunernas info-rutor
    // (Mörbylånga m.fl.). Utan det fick alla deras event kommun-centroiden.
    if (!kvPlats) {
        $('strong, b, th').each((_i, el) => {
            if (!/^plats:?$/i.test($(el).text().trim())) return;
            const parent = $(el).parent();
            const val = parent.text().replace($(el).text(), '').replace(/\s+/g, ' ').trim()
                || $(el).next('td').first().text().replace(/\s+/g, ' ').trim();
            // "Ladan , Näckrosgatan 9" → "Ladan, Näckrosgatan 9"
            const cleaned = val.replace(/\s+,/g, ',').replace(/^[,\s]+|[,\s]+$/g, '');
            if (cleaned.length >= 2 && cleaned.length <= 120) { kvPlats = cleaned; return false; }
        });
    }
    const venueName =
        $('[itemprop="location"] [itemprop="name"]').first().text().trim() ||
        (kvPlats && kvPlats.toLowerCase() !== 'sverige' ? kvPlats : '') ||
        $('.event-location, .plats, .location, .venue').first().text().trim() ||
        locationScopeText($) ||
        undefined;

    // Gatuadress ur microdata/vanliga adress-element (regex-fallbacken för
    // båda extraktions-vägarna ligger i fallbackAddress nedan).
    // OBS: har sidan ett [itemprop="location"]-scope måste streetAddress läsas
    // DÄRIFRÅN — oscopad .first() träffar annars footer-microdata (Ticksters
    // LocalBusiness "Magasinsgatan 8" förgiftade 695 events extractedAddress).
    const locScope = $('[itemprop="location"]');
    let address =
        locScope.find('[itemprop="streetAddress"]').first().text().trim() ||
        (locScope.find('[itemprop="streetAddress"]').first().attr('content') || '').trim() ||
        (locScope.length === 0
            ? ($('[itemprop="streetAddress"]').first().text().trim() ||
                ($('[itemprop="streetAddress"]').first().attr('content') || '').trim())
            : '') ||
        $('.event-address, .adress, .address, .street-address').first().text().trim() ||
        undefined;
    if (address && address.length > 120) address = undefined;  // skräp-skydd

    // Ort ur eventets EGEN location-microdata slår defaultCity. Sajter som
    // bokar i flera städer (Kulturbolaget: Malmö/Göteborg/Stockholm/Lund) fick
    // annars hela katalogen i defaultCity — Proclaimers på Trädgår'n i
    // Göteborg hamnade i Malmö. Scopad till [itemprop="location"] så att
    // footer-microdata (kontorsorter) inte läcker in.
    const microCity = $('[itemprop="location"] [itemprop="addressLocality"]').first()
        .text().replace(/\s+/g, ' ').trim();
    const city = microCity && microCity.length <= 40 && !/\d/.test(microCity)
        ? microCity.charAt(0).toUpperCase() + microCity.slice(1)
        : defaultCity;

    return {
        title,
        startDate,
        url,
        description: description || undefined,
        imageUrl,
        venueName,
        address,
        city,
    };
}

/**
 * Hela [itemprop="location"]-scopets text som platssträng — för sajter som
 * märker upp scopet men saknar [itemprop="name"] i det. Kulturbolaget skriver
 * "Slagthuset, Malmö" där bara orten har egen itemprop; utan detta blev
 * venue tom och eventet landade på stadscentroiden. Bara korta strängar
 * släpps igenom — ett location-scope som svept in halva sidan är skräp.
 */
function locationScopeText($: cheerio.CheerioAPI): string {
    const raw = $('[itemprop="location"]').first().text()
        .replace(/\u00a0/g, ' ')
        .replace(/\s+/g, ' ')
        .replace(/\s+,/g, ',')
        .trim();
    return raw.length >= 2 && raw.length <= 80 ? raw : '';
}

/**
 * Försök extrahera en RawEvent från en detalj-sida. JSON-LD först, cheerio
 * som fallback.
 */
/**
 * Plockar HH:MM ur en `?startTime=HH:MM`-query. Vissa kalender-CMS:er (t.ex.
 * Mölndals) lägger den specifika förekomstens tid i URL-queryn medan sidan
 * bara visar serie-info. Returnerar null om ingen giltig tid finns.
 */
function timeFromUrlQuery(url: string): { h: number; m: number } | null {
    const m = url.match(/[?&]startTime=(\d{1,2})[:.](\d{2})/);
    if (!m) return null;
    const h = parseInt(m[1], 10), min = parseInt(m[2], 10);
    if (h > 23 || min > 59) return null;
    return { h, m: min };
}

/**
 * Om eventet saknar specifik tid (midnatt) men URL:en har ?startTime=HH:MM,
 * applicera den på datumet. Datumet bevaras — bara klockan sätts.
 */
function applyUrlTime(ev: RawEvent, url: string): void {
    const d = ev.startDate;
    if (!d) return;
    const isMidnight =
        (d.getHours() === 0 && d.getMinutes() === 0) ||
        (d.getUTCHours() === 0 && d.getUTCMinutes() === 0);
    if (!isMidnight) return;
    const t = timeFromUrlQuery(url);
    if (t) d.setHours(t.h, t.m, 0, 0);
}

/**
 * Regex-fallback för gatuadress över sidans text — körs när varken JSON-LD
 * eller microdata gav någon. "Adress:/Besöksadress:"-etikett föredras,
 * annars första svenska gatuadressen i texten. Runnern geokodar adress före
 * venue-namn, så detta avgör ofta om eventet hamnar på rätt hus eller på
 * stadens mittpunkt.
 */
function fallbackAddress(html: string): string | undefined {
    const text = html.replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').slice(0, 8000);
    const labelled = text.match(/(?:besöksadress|adress)\s*:\s*([^.|]{5,80})/i);
    return extractStreetAddress(labelled?.[1]) ?? extractStreetAddress(text) ?? undefined;
}

/**
 * Fyll TOMMA fält ur sidans HTML — additivt komplement till JSON-LD/cheerio.
 * Körs för BÅDA extraktions-vägarna men BARA när ett fält saknas, så friska
 * events aldrig skrivs över och cheerio-parsen hoppas helt när allt redan finns.
 *
 * Täcker källor där strukturerad data är ofullständig:
 *   - Malmö Pride: JSON-LD Event utan description → og:description
 *   - Ale (SiteVision): ingen og alls → första rejäla <p> + content-<img>
 *   - Västervik: hero ligger i CSS background-image, ingen og:image
 */
function backfillFromHtml(html: string, ev: RawEvent, pageUrl: string): void {
    const needsDesc = !ev.description || ev.description.trim().length < 20;
    const needsImg = !ev.imageUrl;
    if (!needsDesc && !needsImg) return;

    const $ = cheerio.load(html);

    if (needsDesc) {
        let d = decodeHtmlEntities($('meta[property="og:description"]').attr('content') ||
            $('meta[name="description"]').attr('content') ||
            $('meta[name="twitter:description"]').attr('content') || '')
            .replace(/\s+/g, ' ').trim();
        // Squarespace-platshållare ("Date: Time: Place: …") är ingen beskrivning
        if (/^date:\s*time:/i.test(d)) d = '';
        if (d.length < 20) {
            // Ale m.fl. utan og: ta första rejäla brödtext-stycket i huvudinnehållet.
            // OBS: sök över ALLA innehålls-containrar — .first() på container-listan
            // fastnade på en tom .content/portlet före <main> (Katrineholm) och
            // gav upp trots att brödtexten fanns längre ner i dokumentet.
            $('main p, article p, .content p, .sv-text-portlet p').each((_i, el) => {
                const t = $(el).text().replace(/\s+/g, ' ').trim();
                if (t.length >= 40) { d = t; return false; }
            });
        }
        if (d.length >= 20) ev.description = truncateAtBoundary(d, DEFAULT_DESCRIPTION_MAX);
    }

    if (needsImg) {
        let img = ($('meta[property="og:image"]').attr('content') ||
            $('meta[name="twitter:image"]').attr('content') || '').trim();
        if (!img) {
            // Västervik m.fl.: hero i inline style="background-image:url('…')"
            $('[style*="background-image"]').each((_i, el) => {
                const m = ($(el).attr('style') || '').match(/background-image\s*:\s*url\((['"]?)([^'")]+)\1\)/i);
                if (m) { img = m[2]; return false; }
            });
        }
        if (!img) {
            // Ale (SiteVision): content-<img> i main/article — ej logo/ikon/emoji/svg
            $('main img, article img').each((_i, el) => {
                const src = ($(el).attr('src') || $(el).attr('data-src') || '').trim();
                if (src && !/logo|icon|emoji|sprite|placeholder|pixel|avatar|\.svg(\?|$)/i.test(src)) { img = src; return false; }
            });
        }
        if (img) {
            try { img = new URL(img, pageUrl).href; } catch { /* behåll som-är */ }
            if (!/emoji\.php|static\.xx\.fbcdn/i.test(img)) ev.imageUrl = img;  // skippa FB-emoji-pixlar
        }
    }
}

/**
 * Koordinater + ort ur kart-länkar och microdata — additivt komplement som
 * BARA fyller tomma fält (samma kontrakt som backfillFromHtml).
 *
 * Tickster (1400+ framtida event) saknar JSON-LD men exponerar EXAKTA
 * koordinater i en Google Maps-länk på varje detaljsida:
 *   https://www.google.com/maps/search/?api=1&query=57.657,12.5106
 * samt samma koordinater i en staticmap-URL (…?center=57.657,12.5106…).
 * Utan detta föll ~46% av Tickster-eventen bort ur kartan: venue-namn utan
 * ort ("Sängfabriken", "Teatergläntan") geokodar inte i Nominatim.
 *
 * Orten ligger som schema.org-microdata. OBS: selektorn MÅSTE vara scopad
 * till [itemprop="location"] — Ticksters footer har egen LocalBusiness-
 * microdata med kontorsorter (Arvika/Göteborg) som annars läcker in.
 */
export function backfillPlaceFromHtml(html: string, ev: RawEvent): void {
    // 1) Koordinater ur kart-URL:er. Konservativ: kräver "map" i URL:en och
    //    ett lat,lng-par i query/center/q/ll/destination. Nordics-bounds-
    //    valideras så slumptal aldrig blir koordinater. WordPress skriver
    //    &-tecknet som &#038; i href (Falkenberg, #228) - utan det missades
    //    länken och 82 event hamnade på stadens mittpunkt.
    if (!ev.coords) {
        const m = html.match(
            /https?:\/\/[^"'\s<>]*map[^"'\s<>]*?[?&](?:amp;|#0?38;)?(?:query|center|q|ll|destination)=(-?\d{1,2}\.\d+)(?:,|%2[cC])(-?\d{1,3}\.\d+)/i,
        );
        if (m) {
            const lat = parseFloat(m[1]);
            const lng = parseFloat(m[2]);
            if (isInNordic(lat, lng)) ev.coords = [lat, lng];
        }
    }
    // 2) Ort ur microdata (Tickster skriver den ibland gement: "karlstad").
    if (!ev.city) {
        const $ = cheerio.load(html);
        const raw = $('[itemprop="location"] [itemprop="addressLocality"]').first().text().trim();
        if (raw && raw.length <= 40 && !/\d/.test(raw)) {
            ev.city = raw.charAt(0).toUpperCase() + raw.slice(1);
        }
    }
    // 3) Schema-rader (regionteatern.se-mönstret, 2026-08-20): rubrik med
    //    svenskt datum följd av stycke "Venue, Stad | HH:MM | …":
    //      <h3>Fredag 28 augusti 2026</h3><p>Lokstallarna, Karlshamn | 20:00 | 45 min</p>
    //    Utan detta fick alla Regionteaterns event defaultCity (Växjö) och
    //    platshållartid — fast föreställningarna spelas i Karlshamn kl 20:00.
    //    Försiktighetsregler: klockslag bara från raden vars datum matchar
    //    eventets (eller när det bara finns en rad); stad/venue från matchande
    //    rad, annars bara när ALLA rader är eniga (turnéer får inte blandas).
    if (!ev.venueName || ev.hasSpecificTime !== true) {
        const $ = cheerio.load(html);
        const rows: { date: Date | null; venue: string; city: string; h: number; min: number }[] = [];
        $('h2, h3, h4').each((_i, el) => {
            const headText = $(el).text().replace(/\s+/g, ' ').trim();
            if (!headText || headText.length > 60) return;
            const date = findFirstDateInText(headText);
            if (!date) return;
            const p = $(el).nextAll('p').first().text().replace(/\s+/g, ' ').trim();
            const m = p.match(/^([^|]{2,60}?),\s*([A-ZÅÄÖ][A-Za-zåäöÅÄÖé -]{2,30}?)\s*\|\s*(\d{1,2})[:.](\d{2})\b/);
            if (!m) return;
            rows.push({ date, venue: m[1].trim(), city: m[2].trim(), h: parseInt(m[3], 10), min: parseInt(m[4], 10) });
        });
        if (rows.length) {
            const sameDay = ev.startDate instanceof Date
                ? rows.find(r => r.date && r.date.toDateString() === ev.startDate.toDateString())
                : undefined;
            const allSameCity = rows.every(r => r.city === rows[0].city);
            const allSameVenue = rows.every(r => r.venue === rows[0].venue);
            const cityPick = sameDay?.city ?? (allSameCity ? rows[0].city : undefined);
            const venuePick = sameDay?.venue ?? (allSameVenue ? rows[0].venue : undefined);
            if (venuePick && !ev.venueName) ev.venueName = venuePick;
            if (cityPick) ev.city = cityPick;   // radens stad slår defaultCity
            const timeRow = sameDay ?? (rows.length === 1 ? rows[0] : undefined);
            if (timeRow && ev.hasSpecificTime !== true && ev.startDate instanceof Date) {
                const d = new Date(ev.startDate);
                d.setHours(timeRow.h, timeRow.min, 0, 0);
                ev.startDate = d;
                ev.hasSpecificTime = true;
            }
        }
    }
}

/**
 * Parsa en separat PLATS-sida (se SitemapConfig.placeUrlReplace) och fyll
 * venue/adress/stad på eventet. Format (Kulturbiljetter):
 *   <h3>Mossbo fäbodar / Ovanåker</h3><p>Mossbo Fäbodar, Långhed, 822 92, Ovanåker</p>
 * Flera spelplatser → första behålls (serie-sidan listar alla datum ändå).
 * Exporterad för test.
 */
export function applyPlacePage(html: string, ev: RawEvent): void {
    const $ = cheerio.load(html);
    const h3 = $('h3').first().text().trim();
    if (h3) {
        const [venue, city] = h3.split('/').map(s => s.trim());
        if (venue && !ev.venueName) ev.venueName = venue;
        if (city && !ev.city) ev.city = city;
    }
    if (!ev.address) {
        // Första <p> med svensk postnummer-signatur ("822 92") är adressen.
        $('p').each((_i, el) => {
            const t = $(el).text().replace(/\s+/g, ' ').trim();
            if (/\b\d{3} ?\d{2}\b/.test(t) && t.length <= 120) { ev.address = t; return false; }
        });
    }
}

export function extractFromHtml(html: string, url: string, defaultCity?: string, fallbackDate?: Date): RawEvent | null {
    // 1) JSON-LD
    const blocks = extractJsonLdBlocks(html);
    const nodes: any[] = [];
    for (const b of blocks) collectEvents(b, DEFAULT_EVENT_TYPES, nodes);
    let ev: RawEvent | null = null;
    let sawBlacklisted = false;
    for (const node of nodes) {
        const candidate = jsonLdToRawEvent(node, url);
        if (!candidate) continue;
        // Title-blacklist gäller oavsett källa — JSON-LD-events kan också
        // ha junk-titlar ("Startsida", "Nyköpings kommuns webbplats" m.fl.).
        // En blacklistad nod diskvalificerar BARA sig själv: Stockholm Lives
        // arenor (Hovet, Avicii Arena …) lägger "Entréer öppnar" som första
        // Event-nod och själva matchen/konserten som andra — sidan ska då ge
        // det riktiga eventet, inte tomt.
        if (isBlacklistedTitle(candidate.title)) { sawBlacklisted = true; continue; }
        if (!candidate.city && defaultCity) candidate.city = defaultCity;
        // Squarespace skriver sidans <title> som Event-namn: "Open Mic Night — garage bar"
        // (Garage Bar i Höganäs, stadssvepet 17/11). Samma svansregel som og:title.
        candidate.title = stripSiteNameTail(candidate.title, ogSiteName(html));
        ev = candidate;
        break;
    }
    // Bara junk-noder på sidan → samma verdict som förr: inget event alls
    // (cheerio-fallbacken skulle annars återuppliva "Startsida"-sidorna).
    if (!ev && sawBlacklisted) return null;
    // 2) Cheerio-fallback
    if (!ev) ev = cheerioFallback(html, url, defaultCity, fallbackDate);
    // 2b) Backfilla TOMMA desc/bild ur HTML — gäller BÅDA vägarna (JSON-LD med
    //     ofullständiga noder + cheerio-sidor utan og). Additivt, no-op när fullt.
    if (ev) backfillFromHtml(html, ev, url);
    // 3) Tid ur URL-query om sidan inte gav specifik tid (host-agnostiskt).
    if (ev) applyUrlTime(ev, url);
    // 3b) Koordinater + ort ur kart-länkar/microdata — BARA tomma fält fylls.
    //     Körs FÖRE adress-fallbacken så att sidor med exakta koordinater
    //     slipper regex-gissad adress (se gate nedan).
    if (ev) backfillPlaceFromHtml(html, ev);
    // 4) Adress-fallback ur sidtexten — för BÅDA vägarna (JSON-LD utan
    //    streetAddress är vanligt på kommunsajter). Skippas när sidan gav
    //    exakta koordinater: regexen tar första gatuadressen i sidtexten,
    //    vilket på t.ex. Tickster är footerns kontorsadress ("Magasinsgatan 8",
    //    Arvika) — fel adress som visas för användaren i eventkortet, utan
    //    att behövas för geokodning (coords vinner alltid i runnern).
    if (ev && !ev.address && !ev.coords) {
        const a = fallbackAddress(html);
        // Tickster-sidor UTAN kartlänk: regexen hittar då bara sidfotens
        // kontorsadress. "Magasinsgatan 8, <stad>" geokodades först och gav
        // stadscentroiden till 1 521 kommande event (2/10) — och visades som
        // eventets adress. Platsen kommer i stället ur venue + ort.
        if (a && !isVendorFooterAddress(a, url)) ev.address = a;
    }
    return ev;
}

/** Biljettsajtens EGEN kontorsadress i sidfoten — aldrig eventets plats. */
export function isVendorFooterAddress(address: string, pageUrl: string): boolean {
    let host = '';
    try { host = new URL(pageUrl).hostname.toLowerCase(); } catch { return false; }
    return /(^|\.)tickster\.com$/.test(host) && /^\s*Magasinsgatan\s*8\b/i.test(address);
}

async function pMap<T, R>(items: T[], n: number, fn: (t: T) => Promise<R>): Promise<R[]> {
    const queue = items.slice();
    const out: R[] = [];
    const workers = Array.from({ length: Math.min(n, items.length) }, async () => {
        while (queue.length > 0) {
            const it = queue.shift();
            if (it === undefined) break;
            out.push(await fn(it));
        }
    });
    await Promise.all(workers);
    return out;
}

/**
 * Tröskel för early-exit: aktiveras opt-in via `aggressiveEarlyExit: true`
 * i config. Default OFF för att inte tappa events från sajter där lastmod
 * inte korrelerar med event-datum (många svenska kommun-sajter).
 *
 * Aktivera den på enskilda källor som har ÖVER ~500 URL:er och där tester
 * visar att lastmod-sortering är pålitlig.
 */
const EARLY_EXIT_CONSECUTIVE_OUTSIDE = 100;
const EARLY_EXIT_MIN_FETCHED = 80;

export const sitemapEngine = async (
    config: SitemapConfig,
    ctx: EngineContext,
): Promise<RawEvent[]> => {
    const entries = await discoverEntries(config, ctx);
    if (entries.length === 0) return [];

    const concurrency = config.concurrency ?? DEFAULT_CONCURRENCY;
    let extracted = 0;
    let failed = 0;
    let gone = 0;
    let cancelled = 0;
    let noEvent = 0;
    let fetched = 0;
    let skippedKnown = 0;
    let consecutiveOutside = 0;
    let aborted = false;

    const events: (RawEvent | null)[] = [];
    const queue = entries.slice();

    // Puppeteer för SPAer — singleton browser, mindre concurrency för stabilitet
    const detailFetch = config.useBrowser
        ? (url: string) => fetchRenderedHtml(url, config)
        : (url: string) => fetchText(url, config, ctx.signal, (status, finalUrl) => {
            lastStatus.set(url, status);
            lastFinal.set(url, finalUrl);
        });
    // Borta-minnet: 404/410 är inget fel, sidan är borttagen (se GoneMemory).
    // Samma sak för en omdirigering uppåt till listsidan (redirectedToParent).
    const lastStatus = new Map<string, number>();
    const lastFinal = new Map<string, string>();
    const newlyGone: SitemapEntry[] = [];
    const alive: string[] = [];
    // Datumminnet: sidor som lästes, och de vars event föll utanför fönstret.
    const today = localDay(ctx.windowStart);
    const reread: string[] = [];
    const outside: { entry: SitemapEntry; day: string }[] = [];

    async function worker() {
        while (queue.length > 0 && !aborted) {
            const entry = queue.shift();
            if (!entry) break;
            // Skip-känt: detaljsidan är dyraste steget (1,5s/domän rate-limit).
            // URL:er vi redan har i DB hoppas över — utom på full-refresh-
            // körningar (ctx.refreshKnown), där ändrade event ska fångas.
            const key = config.canonicalUrl ? entry.url.replace(config.canonicalUrl[0], config.canonicalUrl[1]) : entry.url;
            if (!ctx.refreshKnown && ctx.isKnownUrl && (await ctx.isKnownUrl(key))) {
                // Sparat tillfälle nyligen passerat: sidan kan visa nästa (#303).
                if (!(ctx.isStaleKnown && await ctx.isStaleKnown(key))) {
                    skippedKnown++;
                    continue;
                }
            }
            const fetchedHtml = await detailFetch(entry.url);
            const html = fetchedHtml && config.skipPublishTimes ? stripPublishTimes(fetchedHtml) : fetchedHtml;
            fetched++;
            if (!html) {
                const status = lastStatus.get(entry.url);
                if (status === 404 || status === 410) { gone++; newlyGone.push(entry); } else failed++;
                events.push(null);
                continue;
            }
            if (redirectedToParent(entry.url, lastFinal.get(entry.url))) {
                gone++;
                newlyGone.push(entry);
                events.push(null);
                continue;
            }
            // Inställt hos källan (#352): inget event. Sidan minns som borta, så
            // att den inte äter av taket varje körning; den hämtas om när
            // sitemapen ger den ett nyare lastmod. Runnern svarar nej så länge
            // ett sparat event väntar på att döljas (torrkörning).
            if (isCancelledPage(html, config.detailCancelled)) {
                cancelled++;
                if (!ctx.noteCancelled || await ctx.noteCancelled(key)) newlyGone.push(entry);
                events.push(null);
                continue;
            }
            alive.push(entry.url);
            reread.push(entry.url);
            if (!meetsDetailRequirement(html, config.detailRequire)) { noEvent++; events.push(null); continue; }
            // Sidans eget datumfält (selektor eller regex) är sanningen — ingen fritext-fallback.
            const own = config.detailDateSelector
                ? dateFromDetailSelector(html, config.detailDateSelector, new Date(), { rangeStart: config.detailDateRangeStart })
                : config.detailDateRegex
                    ? dateFromDetailRegex(html, config.detailDateRegex, new Date(), { rangeStart: config.detailDateRangeStart })
                    : null;
            if ((config.detailDateSelector || config.detailDateRegex) && !own) { noEvent++; events.push(null); continue; }
            // Kortdatumet (catalogDates) räddar detaljsidor HELT utan datum
            // (Tingsryd 1/11) — annars gav fallbacken null innan kortet hann vinna.
            const ev = extractFromHtml(html, entry.url, config.defaultCity, own?.date ?? entry.catalogDate);
            if (!ev) { noEvent++; events.push(null); continue; }
            ev.url = key;
            if (config.jsonLdUtcIsLocal && JSON_LD_UTC_START.test(html)) {
                ev.startDate = utcPartsAsLocal(ev.startDate);
                if (ev.endDate) ev.endDate = utcPartsAsLocal(ev.endDate);
            }
            if (own) {
                ev.startDate = own.date;
                ev.hasSpecificTime = own.hasTime;
                const ownEnd = (own as { end?: Date }).end;
                if (ownEnd && !(ev.endDate && ev.endDate > own.date)) ev.endDate = ownEnd;
            }
            if (config.catalogDates) {
                // Katalogen är sanningen om DAGEN; detaljsidans klockslag behålls.
                if (!entry.catalogDate) { noEvent++; events.push(null); continue; }
                const d = new Date(entry.catalogDate);
                const hadClock = ev.hasSpecificTime === true
                    || ev.startDate.getHours() !== 0 || ev.startDate.getMinutes() !== 0;
                if (hadClock) d.setHours(ev.startDate.getHours(), ev.startDate.getMinutes(), 0, 0);
                ev.startDate = d;
            }
            if (config.detailVenueSelector && !ev.venueName) {
                const v = decodeHtmlEntities(cheerio.load(html)(config.detailVenueSelector).first().text()).replace(/\s+/g, ' ').trim();
                if (v && v.length <= 80) ev.venueName = v;
            }
            if (config.detailPlaceSelector) applyDetailPlace(html, config.detailPlaceSelector, ev);
            if (config.detailPlaceRegex) applyDetailPlaceRegex(html, config.detailPlaceRegex, ev);
            if (config.detailPlaceFallback && isPlaceless(ev, config.defaultCity)) applyDetailPlaceRegex(html, config.detailPlaceFallback, ev);
            // Sajtens egen ortsmittpunkt är ingen plats - venue/adress geokodas.
            if (isPlaceholderCoord(ev.coords, config.placeholderCoords)) ev.coords = undefined;
            if (config.detailPriceSelector && !ev.price) {
                const p = priceFromDetailSelector(html, config.detailPriceSelector);
                if (p) ev.price = p;
            }
            // Faktarutans pris ("Pris: 90 kr", <dt>Kostnad</dt><dd>Gratis</dd>) och
            // JSON-LD isAccessibleForFree — står på sidan men sällan i brödtexten.
            if (!ev.price && !config.noMarkupPrice) {
                const p = priceFromMarkup(html);
                if (p) ev.price = p;
            }
            if (config.detailDescSelector) {
                const d = descFromDetailSelector(html, config.detailDescSelector, config.detailDescStrip);
                if (d) ev.description = config.detailLeadSelector ? withLeadText(html, config.detailLeadSelector, d, ev.title) : d;
            }
            if (config.titlePlaces) applyTitlePlaces(ev, config.titlePlaces, config.defaultCity);
            // Sidans "plats" kan vara bara staden ("Göteborg" hos Bio Roy och
            // Form/Design Center, #298): då är det ingen lokal, och en-venue-
            // sajtens egen lokal gäller.
            if (config.defaultVenue && (!ev.venueName || venueIsJustCity(ev.venueName, config.defaultCity, ev.city))) ev.venueName = config.defaultVenue;
            // Plats-endpoint (Kulturbiljetter-mönstret): separat kart-sida bär
            // venue/adress/stad som detaljsidan saknar. Bara vid venue-miss.
            if (config.placeUrlReplace && !ev.venueName && !ev.coords) {
                const [re, repl] = config.placeUrlReplace;
                const placeUrl = entry.url.replace(re, repl);
                if (placeUrl !== entry.url) {
                    const placeHtml = await detailFetch(placeUrl);
                    if (placeHtml) applyPlacePage(placeHtml, ev);
                }
            }
            extracted++;
            events.push(ev);

            // Datumminnet: ett passerat event (sista dagen före i dag) eller ett som
            // börjar efter fönstret behöver inte hämtas igen i nästa körning.
            const lastDay = localDay(ev.endDate && ev.endDate > ev.startDate ? ev.endDate : ev.startDate);
            if (lastDay < today) outside.push({ entry, day: lastDay });
            else if (ev.startDate >= ctx.windowEnd) outside.push({ entry, day: localDay(ev.startDate) });

            // Early-exit-detektor: aktiveras endast om aggressiveEarlyExit är på.
            // När vi sett N URL:er i rad utanför fönster antar vi att resten är
            // arkivdata och avbryter.
            if (config.aggressiveEarlyExit) {
                const inWindow = ev.startDate >= ctx.windowStart && ev.startDate <= ctx.windowEnd;
                if (inWindow) {
                    consecutiveOutside = 0;
                } else {
                    consecutiveOutside++;
                    if (
                        fetched >= EARLY_EXIT_MIN_FETCHED &&
                        consecutiveOutside >= EARLY_EXIT_CONSECUTIVE_OUTSIDE
                    ) {
                        aborted = true;
                        ctx.log(`sitemap: early-exit efter ${fetched} URL:er (${consecutiveOutside} utanför fönster i rad)`);
                    }
                }
            }
        }
    }

    const workers = Array.from({ length: Math.min(concurrency, entries.length) }, () => worker());
    await Promise.all(workers);

    const exitNote = aborted ? ` [early-exit ${fetched}/${entries.length}]` : '';
    const knownNote = skippedKnown > 0 ? `, ${skippedKnown} kända URL:er skippade före fetch` : '';
    const goneNote = gone > 0 ? `, ${gone} borttagna sidor (404 eller omdirigerade till listan) ihågkomna` : '';
    const cancelledNote = cancelled > 0 ? `, ${cancelled} inställda` : '';
    ctx.log(`sitemap: ${extracted} events extraherade (${failed} fetch-fel${goneNote}${cancelledNote}, ${noEvent} utan event-struktur${knownNote})${exitNote}`);
    if (newlyGone.length > 0 || alive.length > 0) {
        try {
            const next = nextGoneMemory(loadGone(config), discoveredInSitemap.get(config) ?? entries, newlyGone, alive);
            setSyncMeta(goneKey(config), JSON.stringify(next));
        } catch (e) {
            ctx.log(`sitemap: borta-minnet kunde inte sparas (${(e as Error).message})`);
        }
    }
    if (reread.length > 0) {
        try {
            const next = nextDateMemory(loadDates(config), discoveredInSitemap.get(config) ?? entries, reread, outside, today);
            setSyncMeta(dateKey(config), JSON.stringify(next));
            if (outside.length > 0) ctx.log(`sitemap: datumminnet har ${Object.keys(next).length} sidor (${outside.length} nya utanför fönstret)`);
        } catch (e) {
            ctx.log(`sitemap: datumminnet kunde inte sparas (${(e as Error).message})`);
        }
    }
    return events.filter((e): e is RawEvent => e !== null);
};
