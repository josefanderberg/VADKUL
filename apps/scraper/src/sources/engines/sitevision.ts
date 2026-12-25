/**
 * SiteVision-engine — scrapar kalender-sidor som drivs av SiteVision's
 * `se.soleil.eventListingLocal`-app. Många svenska kommuner använder den
 * (~150 av 290).
 *
 * DOM-mönstret är konsekvent:
 *   <a href="..."><h3>Eventtitel</h3></a>
 *   <time datetime="2026-06-02">2 juni – 31 januari</time>
 *
 * Strategin:
 *   1. Hämta kalender-URL (server-renderad)
 *   2. För varje `<time datetime>` hitta närliggande titel-länk
 *   3. Returnera RawEvent (datum, titel, url)
 *   4. Runnern kör fetchDetailPage-liknande på detalsidor om vi vill ha desc/img
 *
 * Config:
 *   urls:        string[]            — kalender-sidor (en eller flera)
 *   defaultCity: string              — sätts på events som saknar venue
 *   pathFilter?: string              — kräv att event-URL innehåller substring
 *   maxItems?:   number              — säkerhetsspärr, default 200
 *   userAgent?, timeoutMs?
 */

import { RawEvent, EngineContext } from '../types';
import { domainLimiter } from '../rateLimiter';
import * as cheerio from 'cheerio';
import { decodeHtmlEntities, truncateAtBoundary, DEFAULT_DESCRIPTION_MAX } from '../../utils/text';
import { findFirstDateInText } from '../../utils/swedishDate';
import { getSharedBrowser, applyDetailPlaceRegex } from './sitemap';
import { clockFromDetailHtml } from '../../utils/startClock';

const DEFAULT_UA =
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 ' +
    '(KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

export interface SiteVisionConfig {
    urls: string[];
    defaultCity?: string;
    /**
     * Kort där rubriken är hopklistrad av kategorietikett + titel + venue
     * ("Evenemang Mareld - Piratlajv Berghems Lajvby, Skillingaryd" på
     * vaggeryd.se). `titleStripRe` tar bort etiketten, `stripVenueFromTitle`
     * kapar venue-svansen — venue extraheras separat och exakt, så svansen är
     * ren dubbelinformation. Båda är OPT-IN: default rör vi inte titeln.
     */
    titleStripRe?: RegExp;
    stripVenueFromTitle?: boolean;
    /**
     * Flerkommuns-källor (regionala eventguider): orterna källan täcker.
     * Venue-namnen bär orten i klartext ("Arboga bibliotek", "Mötesplats
     * Tallåsgården, Kungsör") — matchar ett namn i listan sätts det som city
     * i stället för defaultCity, så geokodningen inte drar allt till en ort.
     */
    cities?: string[];
    /**
     * Rendera kalendersidan i Puppeteer innan extraktionen. Flera kommuner
     * (Trollhättan, Botkyrka, Mark, Dals-Ed …) skickar en tom skal-HTML och
     * bygger korten i JS — utan detta ser motorn noll <time datetime>, trots
     * att sidan är full av datum i browsern. Delar browser-instans med
     * sitemap-motorn. Kostar ~3 s per URL; slå bara på när HTML-läget ger 0.
     */
    useBrowser?: boolean;
    /**
     * Filtrera bort kommunala sammanträden ur kalendern. Botkyrkas och Marks
     * kommunkalendrar blandar nämndmöten med publika event i samma lista.
     * OPT-IN: sitemap-motorn har en URL-blacklist för samma sak, men den
     * körs inte här och ~150 befintliga sitevision-källor ska inte påverkas.
     */
    dropMunicipalMeetings?: boolean;
    pathFilter?: string;
    /** items-API: hoppa över poster vars länk matchar, när en egen källa läser den arrangören bättre (#483). */
    excludeUrlPattern?: RegExp;
    maxItems?: number;
    userAgent?: string;
    timeoutMs?: number;
    /**
     * Hämta detaljsidan för event som saknar beskrivning och ta meta/og-
     * description. Kostar ett throttlat fetch per desc-löst event — slå bara
     * på för källor där list-korten är text-tomma (Strömsund, Svenljunga).
     */
    fetchDetailDesc?: boolean;
    /**
     * Som fetchDetailDesc men läs beskrivningen ur detaljsidans BRÖDTEXT
     * (sv-text-portlet-content-blocken) i stället för meta-taggen. För
     * RESTApp-källorna vars API har content="" och vars meta-description är
     * tom eller falsk (arrangörsnamn/eventtitel) — se varningen vid
     * backfillDetails. Tar över helt när båda flaggorna är satta.
     */
    detailBodyDesc?: boolean;
    /**
     * Läs eventets ARRANGÖR ur detaljsidan (RESTApp-guidernas inbäddade
     * `"info":{"organizer":{"name":…}}`) och sätt den som hostName per event.
     * För kommunernas evenemangsguider där arrangörerna själva registrerar
     * sina event — guiden är källan, inte arrangören (Visit Eskilstuna
     * 12/10: "Det blir missvisande att Visit Eskilstuna står som arrangör").
     * API:t saknar fältet, så det kostar ett throttlat fetch per NYTT event
     * (alla event på refresh-körningar, så kända event får sin arrangör).
     */
    detailOrganizer?: boolean;
    /**
     * Soleil eventListingLocal:s JSON-API (upptäckt på malmo.se 2026-07-09):
     *   GET <origin>/appresource/<pageId>/<portletId>/items?start=0&num=100
     *   → { count, items: [{ title, url, desc, image, place[], dates:{date,time} }] }
     * När satt hämtas HELA kalendern via API:t istället för list-sidans HTML
     * (som bara server-renderar första dagens ~18 kort). pageId/portletId
     * sniffas ur "Visa fler"-knappens XHR (xhr-sniff.cjs — klicka och läs
     * /appresource/<pageId>/<portletId>/items?start=N).
     */
    itemsApi?: { pageId: string; portletId: string };
    /**
     * SiteVision RESTApp "Evenemang" (upptäckt på visiteskilstuna.se 2026-07-22):
     *   GET <url>/events?num=200&query=&count=0&page=N&type=event&timestamp=0
     *       &filters={"type":"event"}
     *   → { hits: [{ id, title, description, url, uri, image:{src,...},
     *                info:{ start:"YYYY-MM-DD HH:MM", end, location:{name,id} } }],
     *       searchInfo: { totalHits, ... } }
     * Param-signaturen ur Vue-bundelns query-builder (oe/de i app.*.js);
     * `filters` MÅSTE med, annars 500. API-bas-URL:en ligger i sidans
     * AppRegistry.registerInitialState-blob ("api"-nyckeln).
     */
    restApi?: { url: string };
    /**
     * Soleil se.soleilit.eventSearch:s JSON-API (upptäckt på kalmar.com 2026-07-27):
     *   GET <origin>/appresource/<pageId>/<portletId>/events
     *       ?fromDate=<ISO>&toDate=<ISO>&categories=&limit=500
     *   → { hitCount, hits: [{ name, URl, image, description, local, location,
     *        fullStartDate, fullEndDate, startTime, endTime, categories }] }
     * Obs fältet "URl" (sic). local = venue-namn, location = gatuadress.
     * Datumfönstret styrs av anropet — enginen använder ctx-fönstret.
     */
    eventSearchApi?: { pageId: string; portletId: string };
    /**
     * SiteVision "events-list"-webappens REST-API (upptäckt på
     * visiteskilstuna.se 2026-07-27):
     *   GET <origin><basePath>/events?count=0&filters=%7B%7D&page=N&query=&timestamp=<ms>
     *   → { hits: [{ title, url, description, image:{src}, info:{start,end,location:{name}} }],
     *       searchInfo: { totalHits } }
     * Pagineringen är KUMULATIV: page=N returnerar de första N*12 träffarna,
     * så en enda request med page=ceil(totalHits/12) hämtar allt.
     * timestamp-parametern krävs (utan den kastar servern JSONException).
     */
    guideApi?: { basePath: string };
    /**
     * SiteVision-webappens `/search`-route (upptäckt på visit.norrkoping.se
     * 2026-08-09):
     *   GET <listUrl>?filters=%7B%7D&query=&page=N
     *       &sv.<portletId>.route=%2Fsearch&sv.target=<portletId>&timestamp=<ms>
     *   Header: X-Requested-With: XMLHttpRequest   ← UTAN den svarar servern
     *   med hela HTML-sidan i stället för JSON (Accept: application/json räcker inte).
     *   → { searchHits: [{ id, title, summary, date, image, url, categories, type }],
     *       searchInfo: { totalHits, totalPages, currentPage } }
     *
     * Pagineringen är INTE kumulativ (10 träffar/sida) — alla sidor måste hämtas.
     * `date` är renderad svensk text ("9 aug", "13 mar 2027", "5 aug - 6 sep")
     * och saknar klockslag; en återkommande serie ger EN träff per tillfälle,
     * alla med samma url. Tid/plats/adress/koordinater finns bara på detaljsidan
     * → `fetchDetail` hämtar varje unik URL en gång (throttlat) och delar
     * resultatet mellan seriens tillfällen.
     */
    searchAppApi?: { portletId: string; fetchDetail?: boolean; allInOne?: boolean };
    /**
     * SiteVision-webappens `/page`-route (upptäckt på varmdo.se 2026-08-26):
     *   GET <origin>/appresource/<pageId>/<portletId>/page?p=<N>&f=&t=&c=&svAjaxReqParam=ajax
     *   Header: X-Requested-With: XMLHttpRequest
     *   → { hitCount, items: [{ displayName, URI, startDate, endDate, eventDate,
     *                           img, text, id }] }
     *
     * startDate/endDate är EPOCH-MILLISEKUNDER (inte ISO) och bär riktig tid.
     * 9 träffar/sida, p är 1-indexerad och INTE kumulativ — alla sidor krävs.
     * Samma app kör degerfors.se; c-parametern (kategori) utelämnas där.
     */
    pageApi?: { pageId: string; portletId: string };
    /**
     * Consids "calendar-list"-webapp och dess `/getPages`-route (upptäckt på
     * vallentuna.se 15/11 2026):
     *   GET <origin>/appresource/<pageId>/<portletId>/getPages
     *       ?filters=%5B%5D&combinedFilters=%5B%5D&structureFilter=%5B%5D&pageNum=<N>
     *   → { numHits, pages: [{ linkHtml, fromDateIso, toDateIso, preamble,
     *                          place, categories, image: { uri } }] }
     *
     * Sidan själv bär bara de nio första korten; resten laddas med "Visa
     * fler". Vallentuna hade 69 event och vi läste 11 (Puppeteer såg bara det
     * som hunnit ritas). linkHtml är en färdig <a href>Titel</a>. Datumen är
     * ÅÅÅÅ-MM-DD utan klockslag — tiden står bara på detaljsidan. 9 per sida,
     * pageNum är 1-indexerad och INTE kumulativ. `filters` måste vara "[]":
     * "{}" och null ger 500.
     */
    calendarListApi?: { pageId: string; portletId: string; pageSize?: number };
    /**
     * Platsen ur DETALJSIDAN när listsvaret saknar venue (#229, 14/11 2026):
     * venue och adress ur capture-grupp 1, samma tolkning som sitemap-motorns
     * detailPlaceRegex. Hämtas bara för event utan venue, och bara nya event
     * (kända på refresh-körningar). Värmdö hade 153 av 154 event på
     * Gustavsbergs mittpunkt fast sidan säger "Plats: Gustavsbergs
     * Porslinsmuseum"; Varberg 73 av 73.
     */
    detailPlace?: { venue?: RegExp; address?: RegExp };
    /**
     * Event utan klockslag hämtar sin detaljsida och tar tiden därifrån (#298,
     * 29/11 2026): listan visar bara datumet medan sidan har "Tisdag 1 December
     * 15:00 - 20:00" (Järfälla, 50 av 63 utan tid mot Runt knuten). Raden med
     * eventets egen dag först, annars samma regler som sitemap-motorn.
     */
    detailTime?: boolean;
    /**
     * SiteVision RESTApp "EventService" (Dalarna-mallen — vansbro.se,
     * morakommun.se, orsa.se, alvdalen.se; upptäckt 2026-08-26):
     *   GET <origin>/rest-api/EventService/items?start=0&num=200&paths=<nodId>
     *   → { categories, data: [{ name, uri, startDate, endDate, startTime,
     *       endTime, location, description, image:{uri}, identifier }],
     *       meta:{ totalItems } }
     *
     * `paths` är OBLIGATORISK (utan den svarar servern med ett felmeddelande)
     * och är arkivnodens id. Den står som `"paths":["3.…"]` intill
     * `"eventServiceRoute"` i kalendersidans registerInitialState-blob.
     *
     * FÄLLA: sidan listar även GRANNKOMMUNERNAS endpoints med deras paths —
     * ta rätt id, annars skrapar du fel kommun (och ofta ett gammalt arkiv).
     * `location` bär hela adressen ("Medborgarhuset, Norra Allégatan 30, 78631
     * Vansbro"), `startDate` är ISO med offset.
     */
    eventServiceApi?: { paths: string };
    /**
     * Websteps kalenderappar (ws-event-calendar, webstep-event-calendar;
     * 28/11 2026, #300). Sidan ritar 5 till 12 kort och resten kommer med
     * "Visa fler", men hela listan finns bakom en route:
     *   GET <origin>/appresource/<pageId>/<portletId>/<route>[?<query>]
     *   → { articles: [{ title, url?, startDate | start, endDate | end,
     *                     startTime?, endTime?, place, ingress?, content?, image? }] }
     *
     *   solna.se      route 'more',   query 'length=200&name='  (KUMULATIV: length+5 poster)
     *   visitlaholm   route 'more',   query 'length=500&fromDate=&toDate=&freeTextSearch=&forResident=&svAjaxReqParam=ajax'
     *   bastad.se     route 'filter', ingen query (allt i ett svar)
     *
     * FÄLLOR: dagen tas ur startDate/start men klockslaget ur startTime när
     * fältet finns. För återkommande event stämmer inte klockan i startDate
     * (Båstads Språkkafé 14:30 mot startTime 12:30; Laholm ger UTC). Solnas
     * poster saknar egen adress och fälls ut på listsidan: adressen byggs som
     * <listsidan>#<slug>-<dag>. `image` kan vara en hel <img>-tagg.
     */
    webstepApi?: { pageId: string; portletId: string; route: 'more' | 'filter'; query?: string };
    /**
     * HiQ:s "event-calendar-new" och dess `/search`-route (vasteras.se 28/11 2026, #300):
     *   POST <origin>/appresource/<pageId>/<portletId>/search
     *   Content-Type: application/json
     *   {"currentFilter":{"page":N,"query":"","location":"","categories":[],"startDate":"","endDate":""},
     *    "initialLoad":false,"svAjaxReqParam":"ajax"}
     *   → { total, events: [{ title, url, dateStart, dateTimeStart, dateEnd,
     *                          startTime, endTime, location, image }] }
     *
     * 15 per sida, `page` från 0 och INTE kumulativ. En rad per adress.
     * `location` är stadsdelen ("Bäckby", "Centrala staden"), ingen lokal:
     * lokalen står bara på detaljsidan, så sätt `detailPlace`.
     */
    hiqSearchApi?: { pageId: string; portletId: string };
    /**
     * Limeparks "filterable list" (vingaker.se, tierp.se 28/11 2026, #300). Listsidan
     * bläddras som vanlig HTML och varje sida bär sin del av listan i
     *   AppRegistry.registerInitialState('<portletId>', { items, totalCount, listHtml, … })
     *   GET <urls[0]>?page<portletId med _ i stället för .>=N      (N från 1, 12–18 per sida)
     *
     * Post: { name, link, date }. Två datumformer:
     *   'datespan': date.startDate.timestamp / date.endDate.timestamp (epoch-ms med klockslag)
     *   'single':   date.timestamp
     * Lokalen står bara i listHtml (`.lp-filterable-list-item-location`), och bara i
     * vissa mallar (Vingåker ja, Tierp nej). Saknas den: sätt `detailPlace`.
     * Kopior av återkommande event har egen adress (<slug>.5.<id>.html) och finns
     * bara här, inte i sitemapen.
     */
    limeListApi?: { portletId: string; maxPages?: number };
}

/**
 * Rått item ur soleil items-API:t (bara fälten vi läser).
 *
 * TVÅ FORMER i naturen — samma endpoint, olika fältnamn:
 *  A) malmo.se (2026-07-09): `url`, `dates:{date,time,locations}`, `place[]`
 *  B) ljungby.se (2026-09-07): `uri`, `start:{iso:{date,time}}`, `end`,
 *     `fields:[{id:'sol.event.location', value}]`, `canceled`
 *  C) gallivare.se: `start:{fullDate:'2026-12-04', time:'19:00'}`, `image:{uri}`
 *  D) visitlindesberg.se: `start:{full:'2026-11-29T11:00', time:'11.00'}` (heldag:
 *     full = bara dagen), ort som LISTA i fields[id='sol.event.locationCities']
 *  E) enkoping.se: `start:{full:'2026-10-02', time:'17:00'}`, ort i `city`.
 *     time '00:00' betyder heldag.
 *  F) kalmar.se (CGI eventListing): `name`, absolut `url`,
 *     `date:{start:{machine}}`, `time:{start:{machine}}`, `venue`, `preamble`,
 *     `image:{url}`
 * Mappern läser alla; en källa som bara ger en form påverkas inte. C till F
 * lades till 28/11 (#300): läget gav "0 event (count=N)" för fyra kommuner
 * utan att någon såg det.
 */
interface SoleilItem {
    id?: string;
    title?: string;
    url?: string;
    /** Form B — samma roll som `url`. */
    uri?: string;
    desc?: string;
    image?: string | { uri?: string; url?: string } | null;
    place?: string[];
    dates?: {
        date?: string;          // "2026-07-10"
        time?: string | null;   // "18:00" | null
        locations?: string[];
    };
    /** Form B: färdig ISO med år — ingen årsgissning behövs. C–E: fullDate/full + time. */
    start?: SoleilMoment | null;
    end?: SoleilMoment | null;
    /** Form B, D: metadatarader; platsen under 'sol.event.location', orten under 'sol.event.locationCities'. */
    fields?: Array<{ id?: string; value?: string | string[] }> | null;
    /** Form B: inställt event ska inte publiceras. */
    canceled?: boolean;
    /** Form E: orten. */
    city?: string | null;
    /** Form F (CGI eventListing). */
    name?: string;
    preamble?: string | null;
    venue?: string | null;
    date?: { start?: { machine?: string } | null; end?: { machine?: string } | null } | null;
    time?: { start?: { machine?: string } | null; end?: { machine?: string } | null } | null;
}

interface SoleilMoment {
    iso?: { date?: string; time?: string | null } | null;
    /** Form C: "2026-12-04". */
    fullDate?: string;
    /** Form D: "2026-11-29T11:00", eller bara dagen. Form E: bara dagen. */
    full?: string;
    time?: string | null;
}

/** Dag och klockslag ur ett start/slut-objekt i form B till E. '00:00' är heldag i C–E. */
function soleilMoment(m: SoleilMoment | null | undefined): { day?: string; time?: string | null } {
    if (!m) return {};
    if (m.iso?.date) return { day: m.iso.date, time: m.iso.time };
    const full = (m.full || '').trim();
    const day = m.fullDate || (/^\d{4}-\d{2}-\d{2}/.test(full) ? full.slice(0, 10) : undefined);
    const fromFull = /T(\d{2}:\d{2})/.exec(full)?.[1];
    const time = (fromFull ?? m.time ?? '').trim().replace('.', ':');
    return { day, time: !time || time === '00:00' ? null : time };
}

/** "2026-07-10" + ev. "18:00" → lokal Date. Exporterad för test. */
export function parseSoleilDate(
    date: string | undefined,
    time: string | null | undefined,
): { date: Date; hasClock: boolean } | null {
    if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
    const [y, mo, da] = date.split('-').map((n) => parseInt(n, 10));
    const clock = time && /^\d{1,2}[:.]\d{2}$/.test(time.trim()) ? time.trim().replace('.', ':') : null;
    const [hh, mi] = clock ? clock.split(':').map((n) => parseInt(n, 10)) : [0, 0];
    const d = new Date(y, mo - 1, da, hh, mi);
    if (isNaN(d.getTime())) return null;
    return { date: d, hasClock: !!clock };
}

/** Mappa ett soleil-item → RawEvent. Exporterad för test. */
export function mapSoleilItem(
    item: SoleilItem,
    baseUrl: string,
    defaultCity: string | undefined,
): RawEvent | null {
    const title = (item.title || item.name || '').trim();
    if (item.canceled) return null;                     // inställt — publicera inte
    const start = soleilMoment(item.start);
    const parsed = parseSoleilDate(item.dates?.date, item.dates?.time)
        ?? parseSoleilDate(start.day, start.time)
        ?? parseSoleilDate(item.date?.start?.machine, item.time?.start?.machine);
    const eventUrl = makeAbsoluteUrl(item.url ?? item.uri, baseUrl);
    if (!title || !parsed || !eventUrl) return null;

    const field = (id: string): string | undefined => {
        const v = item.fields?.find(f => f?.id === id)?.value;
        return (Array.isArray(v) ? v.find(Boolean) : v)?.trim() || undefined;
    };
    const venueName = item.place?.find(Boolean)?.trim()
        || item.dates?.locations?.find(Boolean)?.trim()
        || field('sol.event.location')
        || item.venue?.trim()
        || undefined;

    const end = soleilMoment(item.end);
    const parsedEnd = parseSoleilDate(end.day, end.time)
        ?? parseSoleilDate(item.date?.end?.machine, item.time?.end?.machine);
    const image = typeof item.image === 'string' ? item.image : item.image?.uri ?? item.image?.url;
    return {
        externalId: item.id,
        title,
        startDate: parsed.date,
        endDate: parsedEnd && parsedEnd.date > parsed.date ? parsedEnd.date : undefined,
        url: eventUrl,
        venueName,
        city: item.city?.trim() || field('sol.event.locationCities') || defaultCity,
        description: (item.desc ?? item.preamble)?.trim() || undefined,
        imageUrl: makeAbsoluteUrl(image ?? undefined, baseUrl),
        hasSpecificTime: parsed.hasClock ? true : undefined,
    };
}

/**
 * Städa en kort-rubrik som bär kategorietikett och/eller venue-svans.
 * Venue-svansen kapas bara om något meningsfullt blir kvar (≥6 tecken och
 * inte ett hängande förhållandeord) — annars var venue-namnet en del av
 * titeln på riktigt ("Konsert i Berghems Lajvby"). Exporterad för test.
 */
export function cleanCardTitle(
    title: string,
    venueName: string | undefined,
    opts: { titleStripRe?: RegExp; stripVenue?: boolean } = {},
): string {
    let t = title.replace(/\s+/g, ' ').trim();
    if (opts.titleStripRe) t = t.replace(opts.titleStripRe, '').trim();
    if (opts.stripVenue && venueName) {
        const v = venueName.replace(/\s+/g, ' ').trim();
        if (v && t.toLowerCase().endsWith(v.toLowerCase())) {
            const rest = t.slice(0, t.length - v.length).replace(/[\s,–—-]+$/, '').trim();
            if (rest.length >= 6 && !/\b(i|på|vid|hos|med|till|från|och|för)$/i.test(rest)) t = rest;
        }
    }
    return t;
}

/**
 * Vilken ort hör eventet till? Regionala guider bär orten i venue-namnet.
 * Längsta träffen vinner ("Västra Ämtervik" före "Ämtervik"). Exporterad för test.
 */
/**
 * Kommunalt sammanträde snarare än publikt event? Matchar på titel ELLER URL
 * (sluggen bär oftast samma ord). "nämnden" matchas UTAN inledande ordgräns —
 * nämnderna heter nästan alltid något sammansatt ("utbildningsnämnden",
 * "socialnämnden"), men den bestämda ändelsen krävs så att "benämnd" går fri.
 * Exporterad för test.
 */
export function isMunicipalMeeting(title: string, url = ''): boolean {
    const hay = `${title} ${url}`.toLowerCase();
    return /sammantr(a|ä)d|kommunfullm(a|ä)ktige|kommunstyrelse|n(a|ä)mnd(en|er|ens)\b|\bn(a|ä)mnd\b|styrelsem(o|ö)te|(a|å)rsm(o|ö)te|protokoll|\butskott\b/.test(hay);
}

export function pickCityFromVenue(
    venueName: string | undefined,
    cities: string[] | undefined,
    defaultCity: string | undefined,
): string | undefined {
    if (!venueName || !cities?.length) return defaultCity;
    const hay = venueName.toLowerCase();
    let best: string | undefined;
    for (const c of cities) {
        if (!hay.includes(c.toLowerCase())) continue;
        if (!best || c.length > best.length) best = c;
    }
    return best ?? defaultCity;
}

/** Rått hit ur RESTApp-API:t (bara fälten vi läser). */
interface RestAppHit {
    id?: string;
    title?: string;
    description?: string;
    url?: string;
    uri?: string;
    image?: { src?: string; mediumSrc?: string };
    info?: {
        start?: string;     // "2026-07-24 18:00"
        end?: string;
        location?: { name?: string; id?: string };
    };
}

/**
 * "YYYY-MM-DD HH:MM" → lokal Date. Klockan "00:00" behandlas som datum-utan-
 * tid (8/556 vid upptäckt var heldags-/periodevent). Exporterad för test.
 */
export function parseRestAppDate(
    raw: string | undefined,
): { date: Date; hasClock: boolean } | null {
    const m = raw?.trim().match(/^(\d{4}-\d{2}-\d{2})(?: (\d{2}:\d{2}))?$/);
    if (!m) return null;
    const time = m[2] && m[2] !== '00:00' ? m[2] : null;
    return parseSoleilDate(m[1], time);
}

/** Mappa ett RESTApp-hit → RawEvent. Exporterad för test. */
export function mapRestAppHit(
    hit: RestAppHit,
    baseUrl: string,
    defaultCity: string | undefined,
    cities?: string[],
): RawEvent | null {
    const title = (hit.title || '').trim();
    const parsed = parseRestAppDate(hit.info?.start);
    const eventUrl = hit.url || makeAbsoluteUrl(hit.uri, baseUrl);
    if (!title || !parsed || !eventUrl) return null;

    const end = parseRestAppDate(hit.info?.end);
    const venueName = hit.info?.location?.name?.trim() || undefined;
    const isDigital = !!venueName && /^digitalt/i.test(venueName);
    const city = pickCityFromVenue(venueName, cities, defaultCity);

    return {
        externalId: hit.id,
        title,
        startDate: parsed.date,
        endDate: end && end.date.getTime() >= parsed.date.getTime() ? end.date : undefined,
        url: eventUrl,
        venueName,
        city,
        // "Digitalt evenemang" är ingen geocodebar plats — ankra på staden.
        geocodeCandidates: isDigital && city ? [city] : undefined,
        description: hit.description?.trim() || undefined,
        imageUrl: makeAbsoluteUrl(hit.image?.src || hit.image?.mediumSrc, baseUrl),
        hasSpecificTime: parsed.hasClock ? true : undefined,
    };
}

/**
 * Arrangören ur en RESTApp-detaljsida: registerInitialState-blobben bär
 * `"info":{…,"organizer":{"name":"Eskilstuna bibliotek",…}}` (en gång per
 * sida). Namnen kommer som arrangören skrev dem (" Eskilstuna bibliotek ")
 * → trimmas. null när fältet saknas eller inte ser ut som ett namn.
 * Exporterad för test.
 */
export function organizerFromRestAppHtml(html: string): string | null {
    const m = html.match(/"organizer"\s*:\s*\{\s*"name"\s*:\s*"((?:[^"\\]|\\.)*)"/);
    if (!m) return null;
    let name: string;
    try { name = JSON.parse(`"${m[1]}"`); } catch { return null; }
    name = decodeHtmlEntities(name).replace(/\s+/g, ' ').trim();
    return name.length >= 2 && name.length <= 150 ? name : null;
}

/** Paginera igenom RESTApp-API:t. num=200/sida; servern klarar allt-i-ett. */
async function scrapeRestAppApi(
    config: SiteVisionConfig,
    ctx: EngineContext,
): Promise<RawEvent[]> {
    const base = config.urls[0];
    const apiBase = config.restApi!.url.replace(/\/$/, '');
    const cap = config.maxItems ?? 1000;
    const num = 200;
    const events: RawEvent[] = [];
    const seenUrls = new Set<string>();

    let totalHits = Infinity;
    for (let page = 1; events.length < cap && (page - 1) * num < totalHits; page++) {
        const params = new URLSearchParams({
            num: String(num),
            query: '',
            count: '0',
            page: String(page),
            type: 'event',
            timestamp: '0',
            filters: '{"type":"event"}',
        });
        const body = await fetchHtml(`${apiBase}/events?${params}`, config);
        if (!body) { ctx.log(`  RESTApp-API svarade inte (page=${page})`); break; }

        let data: { hits?: RestAppHit[]; searchInfo?: { totalHits?: number } };
        try { data = JSON.parse(body); } catch { ctx.log('  RESTApp-API gav icke-JSON'); break; }

        const hits = data.hits ?? [];
        if (typeof data.searchInfo?.totalHits === 'number') totalHits = data.searchInfo.totalHits;
        if (hits.length === 0) break;

        for (const hit of hits) {
            const ev = mapRestAppHit(hit, base, config.defaultCity, config.cities);
            if (!ev || seenUrls.has(ev.url)) continue;
            seenUrls.add(ev.url);
            events.push(ev);
        }
    }
    ctx.log(`RESTApp-API: ${events.length} event (totalHits=${totalHits})`);
    return events;
}

/** Paginera igenom items-API:t. 18/sida är serverns default; num=100 funkar. */
async function scrapeSoleilItemsApi(
    config: SiteVisionConfig,
    ctx: EngineContext,
): Promise<RawEvent[]> {
    const base = config.urls[0];
    const origin = new URL(base).origin;
    const { pageId, portletId } = config.itemsApi!;
    const cap = config.maxItems ?? 1000;
    const events: RawEvent[] = [];
    const seenUrls = new Set<string>();
    let read = 0;
    let unmapped = 0;
    let filtered = 0;

    let start = 0;
    let count = Infinity;
    while (start < count && events.length < cap) {
        const url = `${origin}/appresource/${pageId}/${portletId}/items?start=${start}&num=100`;
        const body = await fetchHtml(url, config);
        if (!body) { ctx.log(`  items-API svarade inte (start=${start})`); break; }

        let data: { count?: number; items?: SoleilItem[] };
        try { data = JSON.parse(body); } catch { ctx.log('  items-API gav icke-JSON'); break; }

        const items = data.items ?? [];
        if (typeof data.count === 'number') count = data.count;
        if (items.length === 0) break;

        for (const item of items) {
            read++;
            const ev = mapSoleilItem(item, base, config.defaultCity);
            if (!ev) { unmapped++; continue; }
            // Kalmars lista bär även kalmar.com-eventen, som en annan källa läser.
            if (config.pathFilter && !ev.url.includes(config.pathFilter)) { filtered++; continue; }
            if (config.excludeUrlPattern?.test(ev.url)) { filtered++; continue; }
            if (seenUrls.has(ev.url)) continue;
            seenUrls.add(ev.url);
            events.push(ev);
        }
        start += items.length;
    }
    ctx.log(`items-API: ${events.length} event (count=${count}${filtered ? `, ${filtered} bortfiltrerade på adress` : ''})`);
    // Säg till när listan inte gick att läsa. Fyra kommuner gav "0 event
    // (count=N)" i månader: posterna hade en form som mappern inte kände.
    if (read > 0 && unmapped > read / 2) {
        ctx.warn?.(`items-API: ${unmapped} av ${read} poster gick inte att tolka (okänd postform?)`);
    } else if (Number.isFinite(count) && read < count && events.length < cap) {
        ctx.warn?.(`items-API: läste ${read} av ${count} poster`);
    }
    return events;
}

/** Rått hit ur soleilit.eventSearch events-API:t (kalmar.com-varianten). */
interface EventSearchHit {
    id?: string;
    name?: string;
    URl?: string;               // sic — kalmar.com stavar fältet så
    URL?: string;               // osteraker.se stavar det så i stället
    image?: string;
    city?: string;              // ort per hit (osteraker.se) — saknas på kalmar.com
    description?: string;
    local?: string;             // venue-namn ("Kalmar läns museum")
    location?: string;          // gatuadress ("Skeppsbrogatan 51")
    fullStartDate?: string;     // "2026-06-22"
    fullEndDate?: string;
    startTime?: string;         // "10.30"
    endTime?: string;
}

/** Mappa ett eventSearch-hit → RawEvent. Exporterad för test. */
export function mapEventSearchHit(
    hit: EventSearchHit,
    baseUrl: string,
    defaultCity: string | undefined,
    windowStart: Date,
): RawEvent | null {
    const title = (hit.name || '').trim();
    const eventUrl = makeAbsoluteUrl(hit.URl ?? hit.URL, baseUrl);
    if (!title || !eventUrl) return null;

    // Pågående fleradagars-event (start i det förflutna, slut framåt) ankras på
    // windowStart så de inte klipps av runnerns datumfönster.
    let parsed = parseSoleilDate(hit.fullStartDate, hit.startTime);
    if (!parsed) return null;
    if (parsed.date < windowStart && hit.fullEndDate) {
        const end = parseSoleilDate(hit.fullEndDate, null);
        if (end && end.date >= windowStart) {
            parsed = { date: new Date(windowStart), hasClock: false };
        }
    }

    return {
        externalId: hit.id,
        title,
        startDate: parsed.date,
        url: eventUrl,
        venueName: hit.local?.trim() || undefined,
        address: hit.location?.trim() || undefined,
        city: hit.city?.trim() || defaultCity,
        description: hit.description?.trim() || undefined,
        imageUrl: makeAbsoluteUrl(hit.image, baseUrl),
        hasSpecificTime: parsed.hasClock ? true : undefined,
    };
}

/** Rått item ur EventService (bara fälten vi läser). */
interface EventServiceItem {
    identifier?: string;
    name?: string;
    uri?: string;
    startDate?: string;      // "2026-01-09T21:00:00+01:00"
    endDate?: string;
    startTime?: string;      // "21:00"
    location?: string;       // hela adressen
    description?: string;
    image?: { uri?: string };
}

/** Mappa ett EventService-item → RawEvent. Exporterad för test. */
export function mapEventServiceItem(
    item: EventServiceItem,
    baseUrl: string,
    defaultCity: string | undefined,
): RawEvent | null {
    const title = decodeHtmlEntities(item.name || '').trim();
    const eventUrl = makeAbsoluteUrl(item.uri, baseUrl);
    if (!title || !eventUrl || !item.startDate) return null;
    const start = new Date(item.startDate);
    if (isNaN(start.getTime())) return null;
    const end = item.endDate ? new Date(item.endDate) : null;

    return {
        externalId: item.identifier,
        title,
        startDate: start,
        endDate: end && !isNaN(end.getTime()) && end > start ? end : undefined,
        url: eventUrl,
        address: item.location?.trim() || undefined,
        city: defaultCity,
        description: item.description?.trim() || undefined,
        imageUrl: makeAbsoluteUrl(item.image?.uri, baseUrl),
        // startTime finns bara när arrangören satt klockslag.
        hasSpecificTime: item.startTime?.trim() ? true : undefined,
    };
}

/** SiteVision EventService — hela arkivnoden i ETT anrop. */
async function scrapeEventServiceApi(
    config: SiteVisionConfig,
    ctx: EngineContext,
): Promise<RawEvent[]> {
    const base = config.urls[0];
    const origin = new URL(base).origin;
    const cap = config.maxItems ?? 300;
    const url = `${origin}/rest-api/EventService/items?start=0&num=${cap}`
        + `&paths=${encodeURIComponent(config.eventServiceApi!.paths)}`;

    const body = await fetchHtml(url, config);
    if (!body) { ctx.log('EventService svarade inte'); return []; }
    let data: { data?: EventServiceItem[]; meta?: { totalItems?: number } };
    try { data = JSON.parse(body); } catch { ctx.log('EventService gav icke-JSON'); return []; }

    const events: RawEvent[] = [];
    const seen = new Set<string>();
    for (const it of data.data ?? []) {
        const ev = mapEventServiceItem(it, base, config.defaultCity);
        if (!ev || seen.has(ev.url)) continue;
        seen.add(ev.url);
        events.push(ev);
    }
    ctx.log(`EventService: ${events.length} event (totalItems=${data.meta?.totalItems})`);
    return events;
}

/** Rått item ur /page-routen (bara fälten vi läser). */
interface PageApiItem {
    id?: string;
    displayName?: string;
    URI?: string;
    startDate?: number;      // epoch ms
    endDate?: number;
    img?: string;
    text?: string;
}

/** Mappa ett /page-item → RawEvent. Exporterad för test. */
export function mapPageApiItem(
    item: PageApiItem,
    baseUrl: string,
    defaultCity: string | undefined,
): RawEvent | null {
    const title = decodeHtmlEntities(item.displayName || '').trim();
    const eventUrl = makeAbsoluteUrl(item.URI, baseUrl);
    if (!title || !eventUrl) return null;
    if (typeof item.startDate !== 'number' || !isFinite(item.startDate) || item.startDate <= 0) return null;

    const start = new Date(item.startDate);
    if (isNaN(start.getTime())) return null;
    const end = typeof item.endDate === 'number' && item.endDate > item.startDate
        ? new Date(item.endDate) : undefined;

    return {
        externalId: item.id,
        title,
        startDate: start,
        endDate: end,
        url: eventUrl,
        city: defaultCity,
        description: item.text?.trim() || undefined,
        imageUrl: makeAbsoluteUrl(item.img, baseUrl),
    };
}

/** SiteVision-webappens /page-route — paginera igenom (9/sida, ej kumulativ). */
async function scrapePageApi(
    config: SiteVisionConfig,
    ctx: EngineContext,
): Promise<RawEvent[]> {
    const base = config.urls[0];
    const origin = new URL(base).origin;
    const { pageId, portletId } = config.pageApi!;
    const cap = config.maxItems ?? 400;
    const events: RawEvent[] = [];
    const seenUrls = new Set<string>();

    let hitCount = Infinity;
    for (let page = 1; events.length < cap; page++) {
        const url = `${origin}/appresource/${pageId}/${portletId}/page?p=${page}&f=&t=&c=&svAjaxReqParam=ajax`;
        const body = await fetchHtml(url, config, { 'X-Requested-With': 'XMLHttpRequest' });
        if (!body) { ctx.log(`  /page svarade inte (p=${page})`); break; }

        let data: { hitCount?: number; items?: PageApiItem[] };
        try { data = JSON.parse(body); } catch { ctx.log('  /page gav icke-JSON'); break; }
        if (typeof data.hitCount === 'number') hitCount = data.hitCount;

        const items = data.items ?? [];
        if (items.length === 0) break;
        for (const it of items) {
            const ev = mapPageApiItem(it, base, config.defaultCity);
            if (!ev || seenUrls.has(ev.url)) continue;
            seenUrls.add(ev.url);
            events.push(ev);
        }
        if (page * items.length >= hitCount) break;
    }
    ctx.log(`/page-API: ${events.length} event (hitCount=${hitCount})`);
    return events;
}

/** Rått kort ur calendar-list-appens /getPages (bara fälten vi läser). */
interface CalendarListItem {
    linkHtml?: string;
    fromDateIso?: string;
    toDateIso?: string;
    preamble?: string;
    place?: string;
    categories?: string[];
    image?: { uri?: string };
    /**
     * Form B, "calendar-listning" (molndal.se 28/11 2026, #300): egna fält i
     * stället för linkHtml/fromDateIso, och en rad per TILLFÄLLE med samma uri.
     */
    title?: string;
    uri?: string;
    id?: string;
    startDate?: string;        // "2026-11-28"
    endDate?: string;
    startTime?: string;        // "11.00"
    sortTime?: number;         // epoch-ms för tillfället
    imageUri?: string;
    canceled?: string;         // "yes" | "no"
}

/** "2026-11-18" → lokal midnatt. Datumet saknar klockslag, så ingen tidszon ska in i det. */
function localDay(iso: string | undefined): Date | null {
    const m = (iso ?? '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!m) return null;
    const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    return d.getMonth() === Number(m[2]) - 1 && d.getDate() === Number(m[3]) ? d : null;
}

/** Mappa ett calendar-list-kort → RawEvent. Exporterad för test. */
export function mapCalendarListItem(
    item: CalendarListItem,
    baseUrl: string,
    defaultCity: string | undefined,
): RawEvent | null {
    if (item.canceled === 'yes') return null;
    const formB = !item.linkHtml && !!item.uri;
    const href = formB ? item.uri! : decodeHtmlEntities(item.linkHtml?.match(/href="([^"]+)"/)?.[1] ?? '');
    const title = formB
        ? decodeHtmlEntities(item.title ?? '').replace(/\s+/g, ' ').trim()
        : decodeHtmlEntities((item.linkHtml ?? '').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
    let eventUrl = makeAbsoluteUrl(href || undefined, baseUrl);
    const start = localDay(formB ? item.startDate : item.fromDateIso);
    if (!title || !eventUrl || !start) return null;
    const end = localDay(formB ? item.endDate : item.toDateIso);
    let hasSpecificTime: boolean | undefined;
    if (formB) {
        // Varje tillfälle får webappens egen länkform, så adressen blir unik per
        // tillfälle och densamma som besökaren får när hen klickar på kortet.
        const clock = parseClock(item.startTime);
        if (clock) { start.setHours(clock.hh, clock.mi, 0, 0); hasSpecificTime = true; }
        const p = (n: number): string => String(n).padStart(2, '0');
        const day = `${start.getFullYear()}-${p(start.getMonth() + 1)}-${p(start.getDate())}`;
        eventUrl += `${eventUrl.includes('?') ? '&' : '?'}selectedDate=${day}`
            + (clock ? `&startTime=${p(clock.hh)}:${p(clock.mi)}` : '');
    }
    const place = item.place?.trim();
    const categories = (item.categories ?? []).filter((c) => typeof c === 'string' && c.trim());
    return {
        externalId: formB ? item.id : undefined,
        title,
        startDate: start,
        endDate: end && end > start ? end : undefined,
        hasSpecificTime,
        url: eventUrl,
        // Platsfältet bär ibland en webbadress ("www.vallentuna.se" på digitala
        // evenemang) — det är ingen lokal.
        venueName: place && !/^(?:https?:\/\/|www\.)|^\S+\.(?:se|nu|com|org|net)$/i.test(place) ? place : undefined,
        city: defaultCity,
        description: item.preamble?.trim() || undefined,
        imageUrl: makeAbsoluteUrl(item.image?.uri ?? item.imageUri, baseUrl),
        classifyHints: categories.length ? categories.join(' ') : undefined,
    };
}

/** calendar-list-appens /getPages — bläddra igenom (9/sida, ej kumulativ). */
async function scrapeCalendarListApi(
    config: SiteVisionConfig,
    ctx: EngineContext,
): Promise<RawEvent[]> {
    const base = config.urls[0];
    const origin = new URL(base).origin;
    const { pageId, portletId, pageSize } = config.calendarListApi!;
    const cap = config.maxItems ?? 400;
    const events: RawEvent[] = [];
    const seenUrls = new Set<string>();

    let numHits = Infinity;
    let fetched = 0;
    for (let page = 1; events.length < cap && page <= 80; page++) {
        // "calendar-listning" (Mölndal) kräver pageSize: utan den svarar appen
        // numHits=106 och pages=[]. Den versionen har ingen combinedFilters.
        const url = `${origin}/appresource/${pageId}/${portletId}/getPages`
            + (pageSize
                ? `?filters=%5B%5D&structureFilter=%5B%5D&pageNum=${page}&pageSize=${pageSize}`
                : `?filters=%5B%5D&combinedFilters=%5B%5D&structureFilter=%5B%5D&pageNum=${page}`);
        const body = await fetchHtml(url, config, { 'X-Requested-With': 'XMLHttpRequest' });
        if (!body) { ctx.log(`  /getPages svarade inte (pageNum=${page})`); break; }

        let data: { numHits?: number; pages?: CalendarListItem[] };
        try { data = JSON.parse(body); } catch { ctx.log('  /getPages gav icke-JSON'); break; }
        if (typeof data.numHits === 'number') numHits = data.numHits;

        const items = data.pages ?? [];
        if (items.length === 0) break;
        fetched += items.length;
        for (const it of items) {
            const ev = mapCalendarListItem(it, base, config.defaultCity);
            if (!ev || seenUrls.has(ev.url)) continue;
            if (config.dropMunicipalMeetings && isMunicipalMeeting(ev.title, ev.url)) continue;
            seenUrls.add(ev.url);
            events.push(ev);
        }
        if (fetched >= numHits) break;
    }
    ctx.log(`/getPages-API: ${events.length} event (numHits=${numHits})`);
    if (Number.isFinite(numHits) && numHits > 0 && fetched === 0) {
        ctx.warn?.(`/getPages: appen säger ${numHits} event men gav inga poster (saknas pageSize?)`);
    } else if (fetched > 0 && events.length === 0) {
        ctx.warn?.(`/getPages: ${fetched} poster lästa men ingen gick att tolka (okänd postform?)`);
    }
    return events;
}

/** soleilit.eventSearch: hela kalendern i ETT anrop (fönsterstyrt). */
async function scrapeEventSearchApi(
    config: SiteVisionConfig,
    ctx: EngineContext,
): Promise<RawEvent[]> {
    const base = config.urls[0];
    const origin = new URL(base).origin;
    const { pageId, portletId } = config.eventSearchApi!;
    const cap = config.maxItems ?? 1000;

    const url = `${origin}/appresource/${pageId}/${portletId}/events`
        + `?fromDate=${encodeURIComponent(ctx.windowStart.toISOString())}`
        + `&toDate=${encodeURIComponent(ctx.windowEnd.toISOString())}`
        + `&categories=&limit=${cap}`;
    const body = await fetchHtml(url, config);
    if (!body) { ctx.log('eventSearch-API svarade inte'); return []; }

    let data: { hitCount?: number; hits?: EventSearchHit[] };
    try { data = JSON.parse(body); } catch { ctx.log('eventSearch-API gav icke-JSON'); return []; }

    const events: RawEvent[] = [];
    const seenUrls = new Set<string>();
    for (const hit of data.hits ?? []) {
        const ev = mapEventSearchHit(hit, base, config.defaultCity, ctx.windowStart);
        if (!ev || seenUrls.has(ev.url)) continue;
        seenUrls.add(ev.url);
        events.push(ev);
    }
    ctx.log(`eventSearch-API: ${events.length} event (hitCount=${data.hitCount})`);
    return events;
}

/** Rått hit ur events-list-webappens guide-API (visiteskilstuna-varianten). */
interface GuideHit {
    id?: string;
    title?: string;
    url?: string;
    description?: string;
    image?: { src?: string };
    info?: {
        start?: string;         // "2026-07-27 14:00"
        end?: string;
        location?: { name?: string };
    };
}

/** "2026-07-27 14:00" → lokal Date. Exporterad för test. */
export function parseGuideDate(s: string | undefined): { date: Date; hasClock: boolean } | null {
    const m = s?.trim().match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/);
    if (!m) return null;
    const [y, mo, da, hh, mi] = m.slice(1).map((n) => parseInt(n, 10));
    const d = new Date(y, mo - 1, da, hh, mi);
    if (isNaN(d.getTime())) return null;
    // "00:00" = ingen specifik tid i guiden (heldags-/fleradagars-event).
    return { date: d, hasClock: !(hh === 0 && mi === 0) };
}

/** Mappa ett guide-hit → RawEvent. Exporterad för test. */
export function mapGuideHit(
    hit: GuideHit,
    baseUrl: string,
    defaultCity: string | undefined,
    windowStart: Date,
): RawEvent | null {
    const title = (hit.title || '').trim();
    const eventUrl = makeAbsoluteUrl(hit.url, baseUrl);
    let parsed = parseGuideDate(hit.info?.start);
    if (!title || !eventUrl || !parsed) return null;

    // Pågående fleradagars-event ankras på windowStart (samma som eventSearch).
    if (parsed.date < windowStart && hit.info?.end) {
        const end = parseGuideDate(hit.info.end);
        if (end && end.date >= windowStart) {
            parsed = { date: new Date(windowStart), hasClock: false };
        }
    }

    return {
        externalId: hit.id,
        title,
        startDate: parsed.date,
        url: eventUrl,
        venueName: hit.info?.location?.name?.trim() || undefined,
        city: defaultCity,
        description: hit.description?.trim() || undefined,
        imageUrl: makeAbsoluteUrl(hit.image?.src, baseUrl),
        hasSpecificTime: parsed.hasClock ? true : undefined,
    };
}

/** events-list-webappen: kumulativ paginering → allt i ETT stort anrop. */
async function scrapeGuideApi(
    config: SiteVisionConfig,
    ctx: EngineContext,
): Promise<RawEvent[]> {
    const base = config.urls[0];
    const origin = new URL(base).origin;
    const basePath = config.guideApi!.basePath.replace(/\/$/, '');
    const cap = config.maxItems ?? 1000;
    const mkUrl = (page: number) =>
        `${origin}${basePath}/events?count=0&filters=%7B%7D&page=${page}&query=&timestamp=${Date.now()}`;

    // Första sidan avslöjar totalHits; sedan EN request som täcker allt (12/sida).
    const first = await fetchHtml(mkUrl(1), config);
    if (!first) { ctx.log('guide-API svarade inte'); return []; }
    let data: { hits?: GuideHit[]; searchInfo?: { totalHits?: number } };
    try { data = JSON.parse(first); } catch { ctx.log('guide-API gav icke-JSON'); return []; }

    const total = Math.min(data.searchInfo?.totalHits ?? data.hits?.length ?? 0, cap);
    const perPage = Math.max(data.hits?.length ?? 12, 1);
    if (total > perPage) {
        const body = await fetchHtml(mkUrl(Math.ceil(total / perPage)), config);
        if (body) { try { data = JSON.parse(body); } catch { /* behåll första sidan */ } }
    }

    const events: RawEvent[] = [];
    const seenUrls = new Set<string>();
    for (const hit of data.hits ?? []) {
        const ev = mapGuideHit(hit, base, config.defaultCity, ctx.windowStart);
        if (!ev || seenUrls.has(ev.url)) continue;
        seenUrls.add(ev.url);
        events.push(ev);
    }
    ctx.log(`guide-API: ${events.length} event (totalHits=${data.searchInfo?.totalHits})`);
    return events;
}

/** Rått hit ur webappens /search-route (visit.norrkoping-varianten). */
interface SearchAppHit {
    id?: string;
    title?: string;
    summary?: string;
    date?: string;              // "9 aug" | "13 mar 2027" | "5 aug - 6 sep"
    image?: string;
    url?: string;
    categories?: string | string[];
    type?: string;              // 'event' — andra typer filtreras bort
    /**
     * Jönköpings webapp (volunteer-list 1.0.8, 28/11 2026, #300) har samma
     * /search-route men egna fältnamn. Mappern gav 0 av 467 träffar.
     */
    dateText?: string;              // "27 aug - 17 dec"
    structuredStartDate?: string;   // ISO med offset och klockslag
    structuredEndDate?: string;
    preamble?: string;
    imageUrl?: string;
    location?: string;              // "Stadsbiblioteket Jönköping, Jönköping"
    locationCoordinates?: string;   // "57.780339, 14.1774952"
    time?: string;                  // "17.00 – 18.30"
}

const SV_MONTHS: Record<string, number> = {
    jan: 0, januari: 0, feb: 1, februari: 1, mar: 2, mars: 2, apr: 3, april: 3,
    maj: 4, jun: 5, juni: 5, jul: 6, juli: 6, aug: 7, augusti: 7,
    sep: 8, september: 8, okt: 9, oktober: 9, nov: 10, november: 10, dec: 11, december: 11,
};

/**
 * Tolka webappens renderade datumtext. Exporterad för test.
 *
 * Format (alla observerade på visit.norrkoping.se 2026-08-09):
 *   "9 aug"                      — år underförstått
 *   "13 mar 2027"                — explicit år
 *   "5 aug - 6 sep"              — intervall, år underförstått
 *   "13 - 15 aug"                — intervall, månad bara på slutdatumet
 *   "25 sep 2026 - 27 jan 2027"  — intervall, explicita år
 *
 * Kalendern listar bara pågående/kommande event, så ett årslöst datum tolkas
 * som innevarande år — utom när det då hamnar mer än 120 dagar bakåt, vilket
 * betyder att det syftar på nästa år ("5 feb" sett i augusti).
 */
export function parseSearchAppDate(
    raw: string | undefined,
    now: Date = new Date(),
): { start: Date; end?: Date } | null {
    const s = raw?.trim().replace(/[‐-―]/g, '-');   // – — → -
    if (!s) return null;

    const mkDate = (day: number, month: number, year: number | null): Date => {
        const y = year ?? now.getFullYear();
        let d = new Date(y, month, day);
        if (year === null) {
            const daysOff = (d.getTime() - now.getTime()) / 86_400_000;
            if (daysOff < -120) d = new Date(y + 1, month, day);
        }
        return d;
    };
    // "13 mar 2027" / "9 aug" / "13" (månadslöst, bara i intervallets vänsterled)
    const PART = /^(\d{1,2})(?:\s+([a-zåäö]+))?(?:\s+(\d{4}))?$/i;

    const [lhs, rhs] = s.split(/\s+-\s+/);
    const parse = (part: string, fallbackMonth?: number, fallbackYear?: number | null) => {
        const m = part.trim().match(PART);
        if (!m) return null;
        const day = parseInt(m[1], 10);
        const monthKey = m[2]?.toLowerCase();
        const month = monthKey ? SV_MONTHS[monthKey] : fallbackMonth;
        if (month === undefined || !(day >= 1 && day <= 31)) return null;
        const year = m[3] ? parseInt(m[3], 10) : (fallbackYear ?? null);
        const d = mkDate(day, month, year);
        return isNaN(d.getTime()) ? null : d;
    };

    if (!rhs) {
        const start = parse(lhs);
        return start ? { start } : null;
    }
    // Slutdatumet parsas först — "13 - 15 aug" saknar månad i vänsterledet.
    const end = parse(rhs);
    if (!end) return null;
    const start = parse(lhs, end.getMonth(), end.getFullYear() === now.getFullYear() ? null : end.getFullYear());
    if (!start) return null;
    // "25 sep 2026 - 27 jan 2027" utan explicit år i vänsterledet: slutet före
    // starten betyder att intervallet spänner över ett årsskifte.
    if (end < start) end.setFullYear(end.getFullYear() + 1);
    return { start, end };
}

/** Mappa ett searchApp-hit → RawEvent. Exporterad för test. */
export function mapSearchAppHit(
    hit: SearchAppHit,
    baseUrl: string,
    defaultCity: string | undefined,
    windowStart: Date,
    now: Date = new Date(),
): RawEvent | null {
    const title = (hit.title || '').trim();
    const eventUrl = makeAbsoluteUrl(hit.url, baseUrl);
    // Färdig ISO-tid när appen ger den, annars den renderade datumtexten.
    const iso = (v: string | undefined): Date | undefined => {
        const d = v ? new Date(v) : undefined;
        return d && !isNaN(d.getTime()) ? d : undefined;
    };
    const isoStart = iso(hit.structuredStartDate);
    const parsed = isoStart
        ? { start: isoStart, end: iso(hit.structuredEndDate) }
        : parseSearchAppDate(hit.date ?? hit.dateText, now);
    if (!title || !eventUrl || !parsed) return null;
    if (hit.type && hit.type !== 'event') return null;

    // Pågående fleradagars-event ankras på windowStart (samma som eventSearch/guide).
    let start = parsed.start;
    let anchored = false;
    if (start < windowStart && parsed.end && parsed.end >= windowStart) {
        start = new Date(windowStart);
        anchored = true;
    }

    // "Lokal, Ort": lokalen före sista kommat, orten efter.
    const loc = (hit.location || '').trim();
    const cut = loc.lastIndexOf(',');
    const venueName = (cut > 0 ? loc.slice(0, cut) : loc).trim() || undefined;
    const town = cut > 0 ? loc.slice(cut + 1).trim() : '';
    const geo = /^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/.exec(hit.locationCoordinates || '');
    const lat = geo ? parseFloat(geo[1]) : NaN;
    const lng = geo ? parseFloat(geo[2]) : NaN;

    return {
        externalId: hit.id,
        title,
        startDate: start,
        endDate: parsed.end && parsed.end > start ? parsed.end : undefined,
        url: eventUrl,
        venueName,
        city: town || defaultCity,
        coords: lat > 55 && lat < 70 && lng > 10 && lng < 25 ? [lat, lng] : undefined,
        description: (hit.summary ?? hit.preamble)?.trim() || undefined,
        imageUrl: makeAbsoluteUrl(hit.image ?? hit.imageUrl, baseUrl),
        hasSpecificTime: isoStart && !anchored && parseClock(hit.time) ? true : undefined,
    };
}

/**
 * Plocka tid/plats/adress/koordinater ur detaljsidan. Exporterad för test.
 *
 * Markup (vn-object-page, stabila klassnamn):
 *   <div class="…occasion-item-metadata-row"><span …/><span class="show-for-sr">Tid:</span>19:00–20:40</div>
 *   …samma rad-mönster för "Plats:"
 *   <div class="…metadata-item-title">…Adress</div><div class="…metadata-item-value">Holmengatan 4, 602 32 Norrköping</div>
 *   <iframe src="https://www.google.com/maps/embed?pb=…!2d<lng>!3d<lat>!…">
 */
export function parseSearchAppDetail(html: string): {
    time?: string;
    venueName?: string;
    address?: string;
    coords?: [number, number];
} {
    const $ = cheerio.load(html);
    const out: { time?: string; venueName?: string; address?: string; coords?: [number, number] } = {};

    $('.vn-object-page__occasion-item-metadata-row').each((_, el) => {
        const label = $(el).find('.show-for-sr').first().text().trim().replace(/:$/, '');
        const value = decodeHtmlEntities($(el).clone().children('span').remove().end().text())
            .replace(/\s+/g, ' ').trim();
        if (!value) return;
        if (/^tid$/i.test(label) && !out.time) out.time = value;
        if (/^plats$/i.test(label) && !out.venueName) out.venueName = value;
    });

    $('.vn-object-page__information-box-metadata-item').each((_, el) => {
        const title = $(el).find('.vn-object-page__information-box-metadata-item-title').text().trim();
        if (!/^adress$/i.test(title)) return;
        const value = decodeHtmlEntities(
            $(el).find('.vn-object-page__information-box-metadata-item-value').text(),
        ).replace(/\s+/g, ' ').trim();
        if (value && !out.address) out.address = value;
    });

    // Kartans embed-URL bär venue-koordinaterna exakt → hoppa över geokodning.
    const mapSrc = $('.vn-object-page__information-map iframe').attr('src') || '';
    const geo = mapSrc.match(/!2d(-?\d+\.\d+)!3d(-?\d+\.\d+)/);
    if (geo) {
        const lng = parseFloat(geo[1]);
        const lat = parseFloat(geo[2]);
        if (lat > 55 && lat < 70 && lng > 10 && lng < 25) out.coords = [lat, lng];
    }
    return out;
}

/** "19:00-20:40" / "19.00" → starttimme+minut, eller null för heldag. */
function parseClock(time: string | undefined): { hh: number; mi: number } | null {
    const m = time?.trim().match(/^(\d{1,2})[:.](\d{2})/);
    if (!m) return null;
    const hh = parseInt(m[1], 10);
    const mi = parseInt(m[2], 10);
    if (hh > 23 || mi > 59) return null;
    // 00:00 = heldagsmarkering, inte ett riktigt klockslag.
    return hh === 0 && mi === 0 ? null : { hh, mi };
}

/** Webappens /search-route: paginera + (valfritt) berika ur detaljsidorna. */
async function scrapeSearchAppApi(
    config: SiteVisionConfig,
    ctx: EngineContext,
): Promise<RawEvent[]> {
    const base = config.urls[0];
    const { portletId, fetchDetail, allInOne } = config.searchAppApi!;
    const cap = config.maxItems ?? 1000;
    const timestamp = Date.now();
    const mkUrl = (page: number, all = false) =>
        `${base}?filters=%7B%7D&query=&page=${page}${all ? '&pageMode=all' : ''}`
        + `&sv.${portletId}.route=%2Fsearch&sv.target=${portletId}&timestamp=${timestamp}`;

    const events: RawEvent[] = [];
    let totalPages = 1;
    let totalHits: number | undefined;
    let read = 0;

    // allInOne: pageMode=all gör sidan kumulativ, så sista sidan bär hela listan
    // (Jönköping: 467 träffar i ett svar i stället för 52 anrop). Första anropet
    // behövs ändå för att få veta hur många sidor det finns.
    if (allInOne) {
        const first = await fetchHtml(mkUrl(1), config, { 'X-Requested-With': 'XMLHttpRequest' });
        try { totalPages = JSON.parse(first ?? '{}').searchInfo?.totalPages ?? 1; } catch { /* faller tillbaka på sida 1 */ }
    }
    for (let page = allInOne ? totalPages : 1; page <= totalPages && events.length < cap; page++) {
        const body = await fetchHtml(mkUrl(page, allInOne), config, { 'X-Requested-With': 'XMLHttpRequest' });
        if (!body) { ctx.log(`  searchApp-API svarade inte (page=${page})`); break; }

        let data: { searchHits?: SearchAppHit[]; searchInfo?: { totalHits?: number; totalPages?: number } };
        try { data = JSON.parse(body); } catch { ctx.log('  searchApp-API gav icke-JSON (saknas X-Requested-With?)'); break; }

        if (page === 1 || allInOne) {
            if (!allInOne) totalPages = data.searchInfo?.totalPages ?? 1;
            totalHits = data.searchInfo?.totalHits;
        }
        const hits = data.searchHits ?? [];
        if (hits.length === 0) break;

        for (const hit of hits) {
            read++;
            const ev = mapSearchAppHit(hit, base, config.defaultCity, ctx.windowStart);
            if (!ev) continue;
            if (config.dropMunicipalMeetings && isMunicipalMeeting(ev.title, ev.url)) continue;
            events.push(ev);
        }
    }
    ctx.log(`searchApp-API: ${events.length} tillfällen (totalHits=${totalHits}, sidor=${totalPages})`);
    if (read > 0 && events.length === 0) {
        ctx.warn?.(`searchApp-API: ${read} träffar lästa men ingen gick att tolka (okända fältnamn?)`);
    } else if (typeof totalHits === 'number' && read < totalHits && events.length < cap) {
        ctx.warn?.(`searchApp-API: läste ${read} av ${totalHits} träffar`);
    }

    if (!fetchDetail || events.length === 0) return events;

    // Ett fetch per UNIK url — en återkommande serie delar detaljsida.
    const byUrl = new Map<string, RawEvent[]>();
    for (const ev of events) {
        const list = byUrl.get(ev.url);
        if (list) list.push(ev); else byUrl.set(ev.url, [ev]);
    }
    let enriched = 0, withClock = 0, withCoords = 0;
    for (const [url, group] of byUrl) {
        const html = await fetchHtml(url, config);
        if (!html) continue;
        const d = parseSearchAppDetail(html);
        if (!d.time && !d.venueName && !d.address && !d.coords) continue;
        enriched++;
        const clock = parseClock(d.time);
        if (clock) withClock++;
        if (d.coords) withCoords++;
        for (const ev of group) {
            if (d.venueName) ev.venueName = d.venueName;
            if (d.address) ev.address = d.address;
            if (d.coords) ev.coords = d.coords;
            if (clock) {
                ev.startDate = new Date(ev.startDate);
                ev.startDate.setHours(clock.hh, clock.mi, 0, 0);
                ev.hasSpecificTime = true;
            }
        }
    }
    ctx.log(`  detaljsidor: ${enriched}/${byUrl.size} berikade (${withClock} med klockslag, ${withCoords} med koordinater)`);
    return events;
}

async function fetchHtml(
    url: string,
    cfg: SiteVisionConfig,
    extraHeaders?: Record<string, string>,
): Promise<string | null> {
    await domainLimiter.wait(url);
    // API-lägena skickar extraHeaders och ska ALLTID gå via fetch — browsern
    // används bara för att rendera list-sidans HTML.
    if (cfg.useBrowser && !extraHeaders) return fetchHtmlViaBrowser(url, cfg);
    const ac = new AbortController();
    const t = setTimeout(() => ac.abort(), cfg.timeoutMs ?? 20000);
    try {
        const res = await fetch(url, {
            headers: {
                'User-Agent': cfg.userAgent ?? DEFAULT_UA,
                'Accept': 'text/html,application/xhtml+xml',
                'Accept-Language': 'sv-SE,sv;q=0.9,en;q=0.8',
                ...extraHeaders,
            },
            redirect: 'follow',
            signal: ac.signal,
        });
        if (!res.ok) return null;
        return await res.text();
    } catch {
        return null;
    } finally {
        clearTimeout(t);
    }
}

/** Rendera sidan i den delade Puppeteer-browsern och returnera DOM:en. */
async function fetchHtmlViaBrowser(url: string, cfg: SiteVisionConfig): Promise<string | null> {
    let page: Awaited<ReturnType<Awaited<ReturnType<typeof getSharedBrowser>>['newPage']>> | null = null;
    try {
        const browser = await getSharedBrowser();
        page = await browser.newPage();
        await page.setUserAgent(cfg.userAgent ?? DEFAULT_UA);
        await page.goto(url, { waitUntil: 'networkidle2', timeout: cfg.timeoutMs ?? 45000 });
        // Korten kommer ofta ett andetag efter networkidle.
        await new Promise((r) => setTimeout(r, 3000));
        return await page.content();
    } catch {
        return null;
    } finally {
        if (page) await page.close().catch(() => { });
    }
}

function makeAbsoluteUrl(url: string | undefined, base: string): string | undefined {
    if (!url) return undefined;
    if (/^https?:\/\//.test(url)) return url;
    try { return new URL(url, base).toString(); } catch { return url; }
}

/**
 * Kortlistor kapar långa titlar med ellips ("Musikcafé: Miraim Aïda – …").
 * En kapad titel ser trasig ut på kartan och förstör dedupen mot andra källor,
 * så den hämtas hel ur detaljsidans og:title när fetchDetailDesc är på.
 * Exporterad för test.
 */
export function isTruncatedTitle(title: string): boolean {
    return /(?:\.\.\.|…)\s*$/.test(title.trim());
}

/**
 * Hel titel ur en detaljsida. Ordning: og:title → <h1> → <title> minus
 * sajtnamnet efter sista " - "/" | ". SiteVision-sajter saknar ofta og-taggar
 * (entretranas.se 7/9 2026 har varken og:title eller og:description), så h1 är
 * den som faktiskt bär. Exporterad för test.
 */
export function fullTitleFromHtml(html: string): string {
    const og = html.match(/<meta[^>]+property="og:title"[^>]+content="([^"]*)"/i)
        || html.match(/<meta[^>]+content="([^"]*)"[^>]+property="og:title"/i);
    if (og?.[1]) return decodeHtmlEntities(og[1]).replace(/\s+/g, ' ').trim();

    const h1 = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
    if (h1?.[1]) {
        const t = decodeHtmlEntities(h1[1].replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
        if (t) return t;
    }

    const title = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    if (title?.[1]) {
        const t = decodeHtmlEntities(title[1]).replace(/\s+/g, ' ').trim();
        // "Paradmarscher 2026 - Entré Tranås" → "Paradmarscher 2026"
        const cut = t.replace(/\s+[-|–]\s+[^-|–]{1,40}$/, '').trim();
        return cut || t;
    }
    return '';
}

/**
 * Sidkrom som ligger i egna text-portlets på SiteVision-sajterna och som
 * ALDRIG är en eventbeskrivning: translate-rutan, lyssna-funktionen och
 * cookie-texten. Frasnivå med flit — "servering av kaffe och kakor" i en
 * riktig beskrivning ska inte fastna.
 */
const BODY_BOILERPLATE_RE =
    /^translate\b|lyssna på innehållet|(vi använder|webbplats(en)? använder)[^.]{0,60}(kakor|cookies)/i;

/**
 * Brödtext-beskrivning ur en SiteVision-detaljsida: plocka alla
 * `sv-text-portlet-content`-block och ta det längsta som varken är en
 * rubrik-portlet (= eventtiteln), för kort eller sidkrom. Blocken avgränsas
 * djup-räknat — regex till första </div> tappar allt efter en nästlad div.
 * <br>/<p> blir radbrytningar så vägbeskrivningar m.m. behåller sin form.
 * Exporterad för test.
 */
export function bodyDescFromHtml(html: string, title: string): string {
    const blocks: string[] = [];
    const open = /<div[^>]*class="[^"]*sv-text-portlet-content[^"]*"[^>]*>/gi;
    let m: RegExpExecArray | null;
    while ((m = open.exec(html))) {
        const start = open.lastIndex;
        const tag = /<\/?div\b[^>]*>/gi;
        tag.lastIndex = start;
        let depth = 1;
        let t: RegExpExecArray | null;
        while ((t = tag.exec(html))) {
            depth += t[0].startsWith('</') ? -1 : 1;
            if (depth === 0) { blocks.push(html.slice(start, t.index)); break; }
        }
    }

    const titleNorm = title.replace(/\s+/g, ' ').trim().toLowerCase();
    let best = '';
    for (const raw of blocks) {
        const text = decodeHtmlEntities(
            raw
                .replace(/<br\s*\/?>/gi, '\n')
                .replace(/<\/(?:p|h[1-6]|li|div)>/gi, '\n')
                .replace(/<[^>]+>/g, ' '),
        )
            .replace(/[ \t]+/g, ' ')
            .replace(/ ?\n ?/g, '\n')
            .replace(/\n{3,}/g, '\n\n')
            .trim();
        if (text.length < 30) continue;
        if (text.replace(/\s+/g, ' ').toLowerCase() === titleNorm) continue;
        if (BODY_BOILERPLATE_RE.test(text)) continue;
        if (text.length > best.length) best = text;
    }
    return best;
}

/**
 * Detaljsidorna: beskrivning, kapade titlar och arrangör (en hämtning per
 * event, oavsett hur många av dem som behövs).
 *
 * Beskrivning: list-korten på vissa kommunsajter
 * (Strömsund 106/111 utan desc, Svenljunga 30/30) är text-tomma medan
 * detaljsidan har meta/og-description. Throttlat via domainLimiter; bara
 * event som SAKNAR desc hämtas → självbegränsande när korten räcker.
 *
 * Gäller sedan 3/9 2026 även API-vägarna. Anropet satt tidigare EFTER
 * dispatchens `return scrapeXApi(...)` och nåddes därför aldrig av en
 * API-källa — `fetchDetailDesc: true` var tyst verkningslös på alla 13.
 *
 * VARNING innan du slår på den för en restApi-källa: RESTApp-API:t saknar
 * description-fält helt (bara image/id/title/uri/url/info), men de fyra
 * restApi-källorna testades 3/9 och detaljsidans meta-tagg duger INTE:
 * visitarboga/visitvastramalardalen har `content=""`, medan surahammar.se
 * ger arrangörsnamnet ("Surahammars Hembygdsförening") och
 * visithallstahammar eventtiteln ("IT-hjälp på biblioteket"). Båda passerar
 * 20-teckensgränsen och hade lagt sig som falsk beskrivning — sämre än tom.
 * För dem finns i stället `detailBodyDesc` (Arboga-klagomålet 11/9: 320
 * event utan beskrivning): läser brödtexten ur sv-text-portlet-content via
 * bodyDescFromHtml i stället för meta-taggen.
 *
 * Arrangör (`detailOrganizer`, Visit Eskilstuna 12/10): bara nya event —
 * kända hoppas över utom på refresh-körningar, där runnern byter en sparad
 * guide-värd mot arrangören (contentRefresh.pickBetterHost).
 */
async function backfillDetails(
    events: RawEvent[],
    config: SiteVisionConfig,
    ctx: EngineContext,
): Promise<void> {
    const wantDesc = !!(config.fetchDetailDesc || config.detailBodyDesc);
    const wantOrganizer = !!config.detailOrganizer;
    const wantPlace = !!config.detailPlace;
    const wantTime = !!config.detailTime;
    if (!wantDesc && !wantOrganizer && !wantPlace && !wantTime) return;
    let timed = 0;
    let placed = 0;
    let filled = 0;
    let retitled = 0;
    let organized = 0;
    let noOrganizer = 0;
    for (const ev of events) {
        if (!ev.url) continue;
        const needsDesc = wantDesc && !ev.description;
        const needsTitle = wantDesc && isTruncatedTitle(ev.title);
        const needsOrganizer = wantOrganizer && !ev.hostName
            && (!!ctx.refreshKnown || !ctx.isKnownUrl || !(await ctx.isKnownUrl(ev.url)));
        const needsPlace = wantPlace && !ev.venueName && !ev.coords
            && (!!ctx.refreshKnown || !ctx.isKnownUrl || !(await ctx.isKnownUrl(ev.url)));
        // Datum utan klockslag: lokal ELLER UTC-midnatt (SiteVision ger 00:00Z = 01:00).
        const atMidnight = (ev.startDate.getHours() === 0 && ev.startDate.getMinutes() === 0)
            || (ev.startDate.getUTCHours() === 0 && ev.startDate.getUTCMinutes() === 0);
        const lacksClock = ev.hasSpecificTime === false || (ev.hasSpecificTime === undefined && atMidnight);
        const needsTime = wantTime && lacksClock
            && (!!ctx.refreshKnown || !ctx.isKnownUrl || !(await ctx.isKnownUrl(ev.url)));
        if (!needsDesc && !needsTitle && !needsOrganizer && !needsPlace && !needsTime) continue;
        const html = await fetchHtml(ev.url, config);
        if (!html) continue;

        if (needsTime) {
            const clock = clockFromDetailHtml(html, ev.title, ev.startDate);
            if (clock) {
                const d = new Date(ev.startDate);
                d.setHours(clock.h, clock.m, 0, 0);
                ev.startDate = d;
                ev.hasSpecificTime = true;
                timed++;
            }
        }

        if (needsPlace && applyDetailPlaceRegex(html, config.detailPlace!, ev)) placed++;

        if (needsOrganizer) {
            const organizer = organizerFromRestAppHtml(html);
            if (organizer) { ev.hostName = organizer; organized++; } else noOrganizer++;
        }

        if (needsDesc) {
            let desc: string | undefined;
            if (config.detailBodyDesc) {
                desc = bodyDescFromHtml(html, ev.title) || undefined;
            } else {
                const m = html.match(/<meta[^>]+(?:property="og:description"|name="description")[^>]+content="([^"]*)"/i)
                    || html.match(/<meta[^>]+content="([^"]*)"[^>]+(?:property="og:description"|name="description")/i);
                desc = m?.[1]
                    ? decodeHtmlEntities(m[1]).replace(/\s+/g, ' ').trim()
                    : undefined;
            }
            if (desc && desc.length >= 20) { ev.description = truncateAtBoundary(desc, DEFAULT_DESCRIPTION_MAX); filled++; }
        }

        if (needsTitle) {
            const full = fullTitleFromHtml(html);
            // Bara om detaljsidans titel verkligen är HELARE än kortets.
            if (full && !isTruncatedTitle(full) && full.length > ev.title.length - 3) {
                ev.title = full; retitled++;
            }
        }
    }
    if (placed) ctx.log(`  detalj-plats: ${placed} platser ur detaljsidan`);
    if (timed) ctx.log(`  detalj-tid: ${timed} klockslag ur detaljsidan`);
    if (filled) ctx.log(`  detalj-desc: ${filled} beskrivningar ur ${config.detailBodyDesc ? 'brödtexten' : 'meta-taggar'}`);
    if (retitled) ctx.log(`  detalj-titel: ${retitled} kapade titlar lagade ur og:title`);
    if (organized || noOrganizer) {
        ctx.log(`  detalj-arrangör: ${organized} arrangörer ur detaljsidan${noOrganizer ? `, ${noOrganizer} utan (källans namn används)` : ''}`);
    }
}

interface WebstepArticle {
    title?: string;
    url?: string | null;
    startDate?: string | null;
    start?: string | null;
    endDate?: string | null;
    end?: string | null;
    startTime?: string | null;
    endTime?: string | null;
    place?: string | null;
    ingress?: string | null;
    content?: string | null;
    image?: string | null;
}

/** "2026-12-11", "2026-11-29T14:00:00", ISO med zon eller JS-datumsträng → Date + om värdet bar en dag utan klocka. */
function webstepMoment(raw: string | null | undefined): { at: Date; dateOnly: boolean } | null {
    const v = (raw || '').trim();
    if (!v) return null;
    const day = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
    if (day) return { at: new Date(+day[1], +day[2] - 1, +day[3]), dateOnly: true };
    const at = new Date(v.replace(/\s*\([^)]*\)\s*$/, ''));   // "… GMT+0100 (CET)"
    return isNaN(at.getTime()) ? null : { at, dateOnly: false };
}

/** Mappa en Webstep-post → RawEvent. Exporterad för test. */
export function mapWebstepArticle(
    a: WebstepArticle,
    listUrl: string,
    defaultCity: string | undefined,
): RawEvent | null {
    const title = decodeHtmlEntities(a.title ?? '').replace(/\s+/g, ' ').trim();
    const startRaw = webstepMoment(a.startDate ?? a.start);
    if (!title || !startRaw) return null;

    // Dagen ur startDate/start, klockslaget ur startTime när fältet finns.
    const start = new Date(startRaw.at.getFullYear(), startRaw.at.getMonth(), startRaw.at.getDate());
    const hasTimeField = a.startTime !== undefined;
    const clock = hasTimeField ? parseClock(a.startTime ?? undefined)
        : startRaw.dateOnly ? null
            : parseClock(`${startRaw.at.getHours()}:${String(startRaw.at.getMinutes()).padStart(2, '0')}`);
    if (clock) start.setHours(clock.hh, clock.mi, 0, 0);

    let end: Date | undefined;
    const endRaw = webstepMoment(a.endDate ?? a.end);
    if (endRaw) {
        end = new Date(endRaw.at.getFullYear(), endRaw.at.getMonth(), endRaw.at.getDate());
        const endClock = a.endTime !== undefined ? parseClock(a.endTime ?? undefined)
            : endRaw.dateOnly ? null
                : parseClock(`${endRaw.at.getHours()}:${String(endRaw.at.getMinutes()).padStart(2, '0')}`);
        if (endClock) end.setHours(endClock.hh, endClock.mi, 0, 0); else end.setHours(23, 59, 0, 0);
    }

    const p = (n: number): string => String(n).padStart(2, '0');
    const day = `${start.getFullYear()}-${p(start.getMonth() + 1)}-${p(start.getDate())}`;
    const slug = title.toLowerCase().replace(/[åä]/g, 'a').replace(/ö/g, 'o').replace(/é/g, 'e')
        .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
    const eventUrl = a.url ? makeAbsoluteUrl(a.url, listUrl) : `${listUrl.split('#')[0]}#${slug}-${day}`;
    if (!eventUrl) return null;

    const imgSrc = /<img[^>]+src="([^"]+)"/i.exec(a.image ?? '')?.[1] ?? (a.image && !a.image.includes('<') ? a.image : undefined);
    const text = (a.ingress ?? '').trim()
        || decodeHtmlEntities((a.content ?? '').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
    return {
        title,
        startDate: start,
        endDate: end && end > start ? end : undefined,
        url: eventUrl,
        venueName: a.place?.trim() || undefined,
        city: defaultCity,
        description: text ? truncateAtBoundary(text, DEFAULT_DESCRIPTION_MAX) : undefined,
        imageUrl: imgSrc ? makeAbsoluteUrl(decodeHtmlEntities(imgSrc), listUrl) : undefined,
        hasSpecificTime: clock ? true : undefined,
    };
}

/** Websteps kalenderappar: hela listan i ETT anrop. */
async function scrapeWebstepApi(
    config: SiteVisionConfig,
    ctx: EngineContext,
): Promise<RawEvent[]> {
    const base = config.urls[0];
    const origin = new URL(base).origin;
    const { pageId, portletId, route, query } = config.webstepApi!;
    const url = `${origin}/appresource/${pageId}/${portletId}/${route}${query ? `?${query}` : ''}`;
    const body = await fetchHtml(url, config, { 'X-Requested-With': 'XMLHttpRequest' });
    if (!body) throw new Error(`Websteps /${route} svarade inte: ${url}`);
    let data: { articles?: WebstepArticle[]; totalNrArticles?: number; allArticles?: number };
    try { data = JSON.parse(body); } catch { throw new Error(`Websteps /${route} gav icke-JSON`); }

    const articles = data.articles ?? [];
    const events: RawEvent[] = [];
    const seen = new Set<string>();
    for (const a of articles) {
        const ev = mapWebstepArticle(a, base, config.defaultCity);
        if (!ev || seen.has(ev.url)) continue;
        if (config.dropMunicipalMeetings && isMunicipalMeeting(ev.title, ev.url)) continue;
        seen.add(ev.url);
        events.push(ev);
    }
    const total = data.totalNrArticles ?? data.allArticles;
    ctx.log(`Webstep /${route}: ${articles.length} poster${typeof total === 'number' ? ` (totalt ${total})` : ''} → ${events.length} event`);
    if (articles.length > 0 && events.length === 0) ctx.warn?.(`Webstep /${route}: ${articles.length} poster lästa men ingen gick att tolka`);
    // Någon enstaka post kan saknas (opublicerad, passerad); larma när det är mer än var tionde.
    else if (typeof total === 'number' && articles.length < total * 0.9) ctx.warn?.(`Webstep /${route}: läste ${articles.length} av ${total} poster`);
    return events;
}

/** Rad ur HiQ-kalenderns /search (bara fälten vi läser). */
interface HiqSearchEvent {
    title?: string;
    url?: string;
    dateStart?: string;        // "2026-11-28"
    dateTimeStart?: string;    // "2026-11-28 11:00"
    dateEnd?: string;
    startTime?: string;        // "11.00"
    endTime?: string;
    location?: string | null;  // stadsdel, inte lokal
    image?: string;
}

/** HiQ-rad → RawEvent. Exporterad för test. */
export function mapHiqSearchEvent(
    item: HiqSearchEvent,
    baseUrl: string,
    defaultCity: string | undefined,
): RawEvent | null {
    const title = decodeHtmlEntities(item.title ?? '').replace(/\s+/g, ' ').trim();
    const url = makeAbsoluteUrl(item.url?.trim() || undefined, baseUrl);
    const start = localDay(item.dateStart);
    if (!title || !url || !start) return null;
    const clock = parseClock(item.startTime) ?? parseClock(item.dateTimeStart?.split(' ')[1]);
    if (clock) start.setHours(clock.hh, clock.mi, 0, 0);
    let end = localDay(item.dateEnd);
    if (end) {
        const sameDay = end.getTime() === localDay(item.dateStart)!.getTime();
        const endClock = parseClock(item.endTime);
        if (endClock) end.setHours(endClock.hh, endClock.mi, 0, 0);
        else if (!sameDay) end.setHours(23, 59, 0, 0);
        if (end <= start) end = null;
    }
    return {
        title,
        url,
        startDate: start,
        endDate: end ?? undefined,
        hasSpecificTime: !!clock,
        city: defaultCity,
        imageUrl: makeAbsoluteUrl(item.image || undefined, baseUrl),
    };
}

async function postJson(url: string, body: unknown, cfg: SiteVisionConfig): Promise<string | null> {
    await domainLimiter.wait(url);
    const ac = new AbortController();
    const t = setTimeout(() => ac.abort(), cfg.timeoutMs ?? 20000);
    try {
        const res = await fetch(url, {
            method: 'POST',
            headers: {
                'User-Agent': cfg.userAgent ?? DEFAULT_UA,
                'Accept': 'application/json',
                'Content-Type': 'application/json',
                'X-Requested-With': 'XMLHttpRequest',
            },
            body: JSON.stringify(body),
            signal: ac.signal,
        });
        if (!res.ok) return null;
        return await res.text();
    } catch {
        return null;
    } finally {
        clearTimeout(t);
    }
}

/** HiQ-kalenderns /search: bläddra från sida 0 tills total är läst. */
async function scrapeHiqSearchApi(
    config: SiteVisionConfig,
    ctx: EngineContext,
): Promise<RawEvent[]> {
    const base = config.urls[0];
    const origin = new URL(base).origin;
    const { pageId, portletId } = config.hiqSearchApi!;
    const url = `${origin}/appresource/${pageId}/${portletId}/search`;
    const cap = config.maxItems ?? 600;
    const events: RawEvent[] = [];
    const seen = new Set<string>();
    let total: number | undefined;
    let rows = 0;
    for (let page = 0; page < 60 && events.length < cap; page++) {
        const body = await postJson(url, {
            currentFilter: { page, query: '', location: '', categories: [], startDate: '', endDate: '' },
            initialLoad: false,
            svAjaxReqParam: 'ajax',
        }, config);
        if (!body) {
            // Första sidan: källan är trasig. Senare sida: vi läste bara en del.
            if (page === 0) throw new Error(`HiQ /search svarade inte: ${url}`);
            ctx.warn?.(`HiQ /search sida ${page} svarade inte, ${rows} av ${total ?? '?'} rader lästa`);
            break;
        }
        let data: { total?: number; events?: HiqSearchEvent[] };
        try { data = JSON.parse(body); } catch { throw new Error('HiQ /search gav icke-JSON'); }
        if (typeof data.total === 'number') total = data.total;
        const batch = data.events ?? [];
        if (batch.length === 0) break;
        rows += batch.length;
        for (const it of batch) {
            const ev = mapHiqSearchEvent(it, base, config.defaultCity);
            if (!ev || seen.has(ev.url)) continue;
            seen.add(ev.url);
            events.push(ev);
        }
        if (typeof total === 'number' && rows >= total) break;
    }
    ctx.log(`HiQ /search: ${rows} rader${typeof total === 'number' ? ` (totalt ${total})` : ''} → ${events.length} event`);
    if (typeof total === 'number' && rows < total * 0.9) ctx.warn?.(`HiQ /search: läste ${rows} av ${total} rader`);
    return events;
}

/**
 * JSON-objektet i `AppRegistry.registerInitialState('<id>', {…})`. Läser tecken för
 * tecken så att klamrar inne i strängar (listHtml) inte bryter av. Exporterad för test.
 */
export function extractInitialState(html: string, portletId: string): any | null {
    const marker = `registerInitialState('${portletId}',`;
    const at = html.indexOf(marker);
    if (at < 0) return null;
    const start = html.indexOf('{', at + marker.length);
    if (start < 0) return null;
    let depth = 0;
    let inStr = false;
    let esc = false;
    for (let i = start; i < html.length; i++) {
        const c = html[i];
        if (inStr) {
            if (esc) esc = false;
            else if (c === '\\') esc = true;
            else if (c === '"') inStr = false;
        } else if (c === '"') inStr = true;
        else if (c === '{') depth++;
        else if (c === '}' && --depth === 0) {
            try { return JSON.parse(html.slice(start, i + 1)); } catch { return null; }
        }
    }
    return null;
}

/** Post ur Limeparks filterable list (bara fälten vi läser). */
interface LimeListItem {
    name?: string;
    link?: string;
    date?: {
        type?: string;
        timestamp?: number;
        startDate?: { timestamp?: number };
        endDate?: { timestamp?: number };
    };
    image?: { url?: string };
}

/** Lokal per adress ur listHtml (bara mallar som visar den). Exporterad för test. */
export function limeLocationsFromListHtml(listHtml: string | undefined, baseUrl: string): Map<string, string> {
    const out = new Map<string, string>();
    if (!listHtml) return out;
    const $ = cheerio.load(listHtml);
    $('li.lp-filterable-list-item').each((_i, li) => {
        const href = $(li).find('a[href]').first().attr('href');
        const loc = decodeHtmlEntities($(li).find('.lp-filterable-list-item-location').first().text()).replace(/\s+/g, ' ').trim();
        const url = makeAbsoluteUrl(href, baseUrl);
        if (url && loc) out.set(url, loc);
    });
    return out;
}

/** Limepark-post → RawEvent. Exporterad för test. */
export function mapLimeListItem(
    item: LimeListItem,
    baseUrl: string,
    defaultCity: string | undefined,
    location?: string,
): RawEvent | null {
    const title = decodeHtmlEntities(item.name ?? '').replace(/\s+/g, ' ').trim();
    const url = makeAbsoluteUrl(item.link?.trim() || undefined, baseUrl);
    const startMs = item.date?.startDate?.timestamp ?? item.date?.timestamp;
    if (!title || !url || typeof startMs !== 'number') return null;
    const startDate = new Date(startMs);
    if (isNaN(startDate.getTime())) return null;
    const endMs = item.date?.endDate?.timestamp;
    const endDate = typeof endMs === 'number' && endMs > startMs ? new Date(endMs) : undefined;
    // Midnatt lokal tid = ingen tid angiven.
    const hasSpecificTime = startDate.getHours() !== 0 || startDate.getMinutes() !== 0;
    // "Skolgatan 13, ingång från …" är en adress, "Vingåkers biograf" en lokal.
    const isStreet = !!location && /\d/.test(location) && /[a-zåäö]{3}/i.test(location);
    return {
        title,
        url,
        startDate,
        endDate,
        hasSpecificTime,
        venueName: location && !isStreet ? location : undefined,
        address: location && isStreet ? location : undefined,
        city: defaultCity,
        imageUrl: makeAbsoluteUrl(item.image?.url || undefined, baseUrl),
    };
}

/** Limeparks filterable list: bläddra listsidan och läs varje sidas initialState. */
async function scrapeLimeListApi(
    config: SiteVisionConfig,
    ctx: EngineContext,
): Promise<RawEvent[]> {
    const base = config.urls[0];
    const { portletId, maxPages } = config.limeListApi!;
    const param = `page${portletId.replace(/\./g, '_')}`;
    const cap = maxPages ?? 40;
    const events: RawEvent[] = [];
    const seen = new Set<string>();
    let total: number | undefined;
    let rows = 0;
    let page = 1;
    for (; page <= cap; page++) {
        const url = `${base}${base.includes('?') ? '&' : '?'}${param}=${page}`;
        const html = await fetchHtml(url, config);
        if (!html) {
            if (page === 1) throw new Error(`Limeparks lista svarade inte: ${url}`);
            ctx.warn?.(`Limeparks lista sida ${page} svarade inte, ${rows} av ${total ?? '?'} poster lästa`);
            break;
        }
        const state = extractInitialState(html, portletId);
        if (!state) {
            if (page === 1) throw new Error(`Limeparks lista: ingen initialState för ${portletId}`);
            break;
        }
        if (typeof state.totalCount === 'number') total = state.totalCount;
        const items: LimeListItem[] = Array.isArray(state.items) ? state.items : [];
        if (items.length === 0) break;
        rows += items.length;
        const locations = limeLocationsFromListHtml(state.listHtml, base);
        for (const it of items) {
            const abs = makeAbsoluteUrl(it.link?.trim() || undefined, base);
            const ev = mapLimeListItem(it, base, config.defaultCity, abs ? locations.get(abs) : undefined);
            if (!ev || seen.has(ev.url)) continue;
            seen.add(ev.url);
            events.push(ev);
        }
        if (typeof total === 'number' && rows >= total) break;
        // Listan är sorterad på startdag: en sida som börjar efter fönstret är sista.
        const firstMs = items[0].date?.startDate?.timestamp ?? items[0].date?.timestamp;
        if (typeof firstMs === 'number' && firstMs >= ctx.windowEnd.getTime()) break;
    }
    ctx.log(`Limepark-listan: ${page} sidor, ${rows} poster${typeof total === 'number' ? ` (totalt ${total})` : ''} → ${events.length} event`);
    if (page > cap && typeof total === 'number' && rows < total) ctx.warn?.(`Limeparks lista: sidtaket ${cap} nått, ${rows} av ${total} poster lästa`);
    return events;
}

export const sitevisionEngine = async (
    config: SiteVisionConfig,
    ctx: EngineContext,
): Promise<RawEvent[]> => {
    // API-vägarna kortsluter HTML-extraktionen. De går via samma
    // backfillDetails() som list-vägen — utan den kunde en API-källa
    // aldrig få fetchDetailDesc att göra något (se helpern ovan).
    const apiScraper =
        config.restApi ? scrapeRestAppApi
            : config.itemsApi ? scrapeSoleilItemsApi
                : config.eventSearchApi ? scrapeEventSearchApi
                    : config.guideApi ? scrapeGuideApi
                        : config.searchAppApi ? scrapeSearchAppApi
                            : config.pageApi ? scrapePageApi
                                : config.calendarListApi ? scrapeCalendarListApi
                                : config.eventServiceApi ? scrapeEventServiceApi
                                    : config.webstepApi ? scrapeWebstepApi
                                        : config.hiqSearchApi ? scrapeHiqSearchApi
                                            : config.limeListApi ? scrapeLimeListApi
                                                : null;
    if (apiScraper) {
        let apiEvents = await apiScraper(config, ctx);
        // Sammanträdesfiltret gäller ALLA API-lägen (28/11, #300). Förr låg det
        // bara i några av dem, så Nykvarns "Kommunfullmäktige" slank med via pageApi.
        if (config.dropMunicipalMeetings) {
            const before = apiEvents.length;
            apiEvents = apiEvents.filter((e) => !isMunicipalMeeting(e.title, e.url));
            if (apiEvents.length < before) ctx.log(`  ${before - apiEvents.length} sammanträden bortvalda`);
        }
        await backfillDetails(apiEvents, config, ctx);
        return apiEvents;
    }

    const events: RawEvent[] = [];
    const seenUrls = new Set<string>();
    const maxItems = config.maxItems ?? 200;

    for (const url of config.urls) {
        ctx.log(`fetching ${url}`);
        const html = await fetchHtml(url, config);
        if (!html) { ctx.log(`  fetch failed`); continue; }

        const $ = cheerio.load(html);
        const timeEls = $('time[datetime]').toArray();
        ctx.log(`  found ${timeEls.length} <time datetime> elements`);

        let cards = 0;
        for (const timeEl of timeEls) {
            if (cards >= maxItems) break;

            const dt = $(timeEl).attr('datetime');
            if (!dt) continue;

            // Hoppa över time-element som är klockslag (HH:MM) — de är inte event-datum
            if (/^\d{1,2}:\d{2}$/.test(dt)) continue;

            const startDate = new Date(dt);
            if (isNaN(startDate.getTime())) continue;

            // Hitta containern: article/li/div med event/item/card-klass
            let container = $(timeEl).closest('article, li').first();
            if (container.length === 0) {
                container = $(timeEl).closest('div[class*="event"], div[class*="item"], div[class*="card"]').first();
            }
            if (container.length === 0) container = $(timeEl).parent().parent();
            // Containern måste rymma en TITEL-länk — annars har vi stannat i en
            // bildwrapper (askersund.se: <time> i .con-event-puff__image-wrapper,
            // rubriken i syster-wrappern). Klättra uppåt tills en länk finns,
            // men aldrig förbi ett element som rymmer fler <time> (= hela listan).
            if (container.find('a[href]').length === 0) {
                let up = container.parent();
                for (let depth = 0; depth < 5 && up.length > 0; depth++, up = up.parent()) {
                    if (up.find('time[datetime]').length > 1) break;
                    if (up.find('a[href]').length > 0) { container = up; break; }
                }
            }

            // Hitta titel-länk: prova båda mönster
            //   1. <a><h3>title</h3></a>   (Malmö-stil)
            //   2. <h3><a>title</a></h3>   (Täby-stil)
            //   3. Första <a> med rimlig text i container (sista utvägen)
            let linkEl = container.find('h1 a, h2 a, h3 a, h4 a').first();
            if (linkEl.length === 0) {
                linkEl = container.find('a').filter((_, a) => $(a).find('h1, h2, h3, h4').length > 0).first();
            }

            let title = '';
            if (linkEl.length > 0) {
                // Text antingen från a:n direkt eller från headline-elementet
                const inner = linkEl.find('h1, h2, h3, h4').first();
                title = (inner.length > 0 ? inner.text() : linkEl.text()).trim();
            }
            // Sista utvägen: bara plocka container's h1-h4
            if (!title) {
                title = container.find('h1, h2, h3, h4').first().text().trim();
                if (title && linkEl.length === 0) linkEl = container.find('a').first();
            }
            // Kort UTAN rubriktagg (jarfalla.se/evenemang: <a href title>Titel</a>
            // + <small><time>): första länken med text, eller dess title-attribut.
            // Lät 121 Järfälla-event och 55 Askersund-event falla bort (2026-08-23).
            if (!title) {
                const textLink = container.find('a[href]').filter((_, a) => {
                    const t = ($(a).text().trim() || $(a).attr('title') || '').trim();
                    return t.length >= 3 && !/^(läs mer|visa|mer info|boka|anmäl)/i.test(t);
                }).first();
                if (textLink.length > 0) {
                    linkEl = textLink;
                    // Länktexten kan rymma datumspans (ydre.se: "26 augusti 2026Lunchwebbinarium")
                    // — ta bort time/datum-barn innan texten läses; title-attributet är renast.
                    const clone = textLink.clone();
                    clone.find('time, [class*="date"], [class*="datum"], [class*="day"], [class*="month"]').remove();
                    title = (textLink.attr('title') || clone.text() || '').replace(/\s+/g, ' ').trim();
                }
            }

            const href = linkEl.attr('href');
            const eventUrl = makeAbsoluteUrl(href, url);

            if (!title || title.length < 2 || !eventUrl) continue;
            if (/^(läs mer|visa alla|visa mer|mer info|boka|anmäl dig|till evenemanget)\.?$/i.test(title)) continue;   // länktext, inte titel
            if (config.pathFilter && !eventUrl.includes(config.pathFilter)) continue;
            if (seenUrls.has(eventUrl)) continue;
            seenUrls.add(eventUrl);

            // Plocka tilläggsdata om finns i kortet
            const imgEl = container.find('img').first();
            let imageUrl = imgEl.attr('src') || imgEl.attr('data-src');
            if (imageUrl && imageUrl.endsWith('.svg')) imageUrl = undefined; // ikoner
            imageUrl = makeAbsoluteUrl(imageUrl, url);

            // Description: sök första <p> eller text-element i kortet
            const descCandidate = container.find('p, .description, [class*="excerpt"], [class*="summary"]').first().text().trim();
            const description = descCandidate.length > 30 ? truncateAtBoundary(descCandidate, DEFAULT_DESCRIPTION_MAX) : undefined;

            // Venue: ofta i en .venue, [class*="location"] eller liknande
            const venueEl = container.find('[class*="location"], [class*="venue"], [class*="place"]').first();
            const venueName = venueEl.text().trim() || undefined;

            if (config.dropMunicipalMeetings && isMunicipalMeeting(title, eventUrl)) continue;

            const cleanTitle = cleanCardTitle(title, venueName, {
                titleStripRe: config.titleStripRe,
                stripVenue: config.stripVenueFromTitle,
            });
            if (cleanTitle.length < 2) continue;

            events.push({
                title: cleanTitle,
                startDate,
                url: eventUrl,
                venueName,
                city: config.defaultCity,
                description,
                imageUrl,
            });
            cards++;
        }

        ctx.log(`  extracted ${cards} events`);

        // Fallback: inga <time datetime>-kort — vissa SiteVision-sajter (museer
        // med "aktiviteter"-struktur, t.ex. textilmuseet.se) länkar i stället
        // eventsidor med datumet i URL-sluggen: /aktiviteter/.../2026-06-05-visning.
        // Datum ur sluggen, titel ur länktexten. Klockslag saknas → runnerns
        // midnatts-heuristik + nattens fix-times hämtar tid från detaljsidan.
        if (cards === 0) {
            let slugCards = 0;
            $('a[href]').each((_, a) => {
                if (slugCards >= maxItems) return;
                const href = $(a).attr('href') ?? '';
                const m = href.match(/\/(20\d{2}-\d{2}-\d{2})[-/][a-z0-9]/i);
                if (!m) return;
                let abs: string;
                try { abs = href.startsWith('http') ? href : new URL(href, url).toString(); } catch { return; }
                if (seenUrls.has(abs)) return;
                let startDate = new Date(m[1]);
                // Sluggens datum är ofta PUBLICERINGSdatum (varberg.se: /2026-04-09-
                // teach-me… visas 30 maj–23 aug). Finns ett svenskt datum i kortets
                // egen text vinner det. Splittade intervall "30 - 23 / maj - augusti"
                // normaliseras till "30 maj - 23 augusti" först.
                const card = $(a).closest('li, article, [class*="item"], [class*="card"]').first();
                if (card.length > 0) {
                    // html→text med mellanslag mellan element: annars klistras
                    // spans ihop ("26 augusti 2026" + "26 augusti 2026" → år 202626).
                    const cardText = (card.html() ?? '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')
                        .replace(/(\d{1,2})\s*[-–]\s*(\d{1,2})\s+([a-zåäö]+)\s*[-–]\s*([a-zåäö]+)/i, '$1 $3 - $2 $4')
                        .trim();
                    const fromText = findFirstDateInText(cardText, new Date());
                    if (fromText) startDate = fromText;
                }
                if (isNaN(startDate.getTime())) return;
                // Länken kan omsluta hela kortet (ydre.se: datumspans + <h2>Titel</h2>):
                // rubrik inne i länken vinner, annars title-attribut, annars text utan datumbarn.
                const innerHeading = $(a).find('h1, h2, h3, h4').first();
                const aClone = $(a).clone();
                aClone.find('time, [class*="date"], [class*="datum"], [class*="day"], [class*="month"], .env-assistive-text, [aria-hidden="true"]').remove();
                const title = (innerHeading.length > 0 ? innerHeading.text() : ($(a).attr('title') || aClone.text())).replace(/\s+/g, ' ').trim();
                if (title.length < 3 || title.length > 150) return;
                if (/^(läs mer|visa alla|visa mer|mer info|boka|anmäl dig|till evenemanget)\.?$/i.test(title)) return;   // länktext, inte titel
                // Samma filter som i huvudloopen — Botkyrkas kalender når hit
                // (inga <time datetime>) och blandar in nämndsammanträden.
                if (config.dropMunicipalMeetings && isMunicipalMeeting(title, abs)) return;
                seenUrls.add(abs);
                events.push({ title, startDate, url: abs, city: config.defaultCity });
                slugCards++;
            });
            if (slugCards > 0) ctx.log(`  datum-slugg-fallback: ${slugCards} events`);
        }
    }

    await backfillDetails(events, config, ctx);

    return events;
};
