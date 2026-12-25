/**
 * Source-registry — deklarativ lista över alla eventkällor.
 *
 * ─── PROBE-RESULTAT 2026-06-01 ────────────────────────────────────────────
 * 58 kommuner probade. 7 träffar — men VIKTIG SKILLNAD MELLAN varianter:
 *
 *   ✅ Tribe (The Events Calendar): har start_date/end_date som riktiga
 *      event-datum. Användbar direkt.
 *
 *   ❌ wp/v2/event (eller /evenemang): exponerar bara WP:s publication date,
 *      INTE event-startdatum. Datum ligger i fritext i content.rendered eller
 *      i ACF-fält som inte är publika i REST. Kräver html-cheerio på
 *      detaljsidan ELLER content.rendered-parsing innan den är användbar.
 *
 * Aktiverade (Tribe):       1 källa,   ~48 events
 * Avstängda (wp/v2):        6 källor, ~1864 events — väntar på datum-extraktor
 * ─────────────────────────────────────────────────────────────────────────
 */

import { Source } from './types';
import { SNOWBALL_SOURCES } from './registry-snowball';

/**
 * Orter vars stadssida är tunn och vars scener säljer via Tickster (mätt
 * 2026-09-07). Orter som gav NOLL på ortssidan är medvetet utelämnade:
 * Sölvesborg, Borgholm, Olofström. `slug` bara när ortsnamnet inte duger
 * som URL-segment.
 */
const TICKSTER_TOWNS: Array<{ city: string; region: string; slug?: string }> = [
    { city: 'Ljungby', region: 'ljungby-tickster' },
    { city: 'Enköping', region: 'enkoping-tickster' },
    { city: 'Markaryd', region: 'markaryd-tickster' },
    { city: 'Älmhult', region: 'almhult-tickster' },
    { city: 'Säffle', region: 'saffle-tickster' },
    { city: 'Tranås', region: 'tranas-tickster' },
    { city: 'Karlshamn', region: 'karlshamn-tickster' },
    { city: 'Kinna', region: 'kinna-tickster' },
    { city: 'Östhammar', region: 'osthammar-tickster' },
    { city: 'Stenungsund', region: 'stenungsund-tickster' },
    { city: 'Skövde', region: 'skovde-tickster' },
    { city: 'Laholm', region: 'laholm-tickster' },
    { city: 'Höör', region: 'hoor-tickster' },
    // 29/11 (#298): biograferna som säljer via Tickster och saknades mot Runt knuten
    // (438 av deras 1 025 Tickster-event, mest visningar). Antal på ortssidan 29/11
    // inom parentes. Älvdalen (2) utelämnad.
    { city: 'Hudiksvall', region: 'hudiksvall-tickster' },     // 75
    { city: 'Ystad', region: 'ystad-tickster' },               // 67
    { city: 'Katrineholm', region: 'katrineholm-tickster' },   // 67
    { city: 'Strängnäs', region: 'strangnas-tickster' },       // 66
    { city: 'Söderhamn', region: 'soderhamn-tickster' },       // 63
    { city: 'Söderköping', region: 'soderkoping-tickster' },   // 51
    { city: 'Kiruna', region: 'kiruna-tickster' },             // 46
    { city: 'Vimmerby', region: 'vimmerby-tickster' },         // 28
    { city: 'Norrtälje', region: 'norrtalje-tickster' },       // 18
    { city: 'Filipstad', region: 'filipstad-tickster' },       // 17
    { city: 'Sjöbo', region: 'sjobo-tickster' },               // 14
    { city: 'Alvesta', region: 'alvesta-tickster' },           // 13
];

/**
 * STÄDER vars Tickster-inventarie kräver flera sidor (?skip/take, take max
 * 100 — verifierat 13/9). `base` = ASCII-bas för käll-id/region (Uppsala
 * behåller sina redan körda id:n tickster-ort-uppsala-1..4); URL-sluggen
 * bildas ur stadsnamnet med åäö (encodeURIComponent), precis som småorterna.
 * Volymer vid proben 13/9: Lund 370, Uppsala 341, Örebro 337, Jönköping 263,
 * Umeå 210, Gävle 188, Karlstad 188, Västerås 180, Luleå 175, Norrköping 174,
 * Linköping 106, Eskilstuna 105, Östersund 99, Borås 63, Helsingborg 57,
 * Kristianstad 55, Växjö 42, Halmstad 29, Sundsvall 21, Kalmar 17,
 * Karlskrona 6. `pages` har marginal för växande säsong.
 */
const TICKSTER_CITIES: Array<{ city: string; base: string; slug?: string; pages: number }> = [
    { city: 'Uppsala',      base: 'uppsala',      pages: 4 },
    { city: 'Lund',         base: 'lund',         pages: 4 },
    { city: 'Örebro',       base: 'orebro',       pages: 4 },
    { city: 'Jönköping',    base: 'jonkoping',    pages: 3 },
    { city: 'Umeå',         base: 'umea',         pages: 3 },
    { city: 'Västerås',     base: 'vasteras',     pages: 2 },
    { city: 'Gävle',        base: 'gavle',        pages: 2 },
    { city: 'Karlstad',     base: 'karlstad',     pages: 2 },
    { city: 'Norrköping',   base: 'norrkoping',   pages: 2 },
    { city: 'Luleå',        base: 'lulea',        pages: 2 },
    { city: 'Linköping',    base: 'linkoping',    pages: 2 },
    { city: 'Eskilstuna',   base: 'eskilstuna',   pages: 2 },
    { city: 'Östersund',    base: 'ostersund',    pages: 2 },
    { city: 'Helsingborg',  base: 'helsingborg',  pages: 1 },
    // Skellefteå (13/9, Josefs "lite tunt"): 78 event varav 73 på Sara
    // Kulturhus — stadens storscen säljer HELA sin säsong via Tickster, så
    // den här raden ersätter en egen Sara-källa (deras sajt är Umbraco med
    // JS-lista, samma återvändsgränd som Göta Lejon/Oscars/China 4/9).
    { city: 'Skellefteå',   base: 'skelleftea',   pages: 1 },
    { city: 'Borås',        base: 'boras',        pages: 1 },
    { city: 'Kristianstad', base: 'kristianstad', pages: 1 },
    { city: 'Växjö',        base: 'vaxjo',        pages: 1 },
    { city: 'Halmstad',     base: 'halmstad',     pages: 1 },
    { city: 'Sundsvall',    base: 'sundsvall',    pages: 1 },
    { city: 'Kalmar',       base: 'kalmar',       pages: 1 },
    { city: 'Karlskrona',   base: 'karlskrona',   pages: 1 },
];

/**
 * Equmeniakyrkans församlingar på samfundets gemensamma WordPress (#246, #305;
 * källgranskningen 29/11 2026). Varje församling har The Events Calendar under
 * equmeniakyrkan.se/<slug>/ med öppet REST-API (wp-rest, variant tribe). Listan
 * är de 65 som Runt knuten läser (813 kommande event hos dem, 16 hos oss).
 *
 * AVSTÄNGDA tills #305 är ute: ägarbeslut 29/11 (Josef) att frikyrkor bara ska
 * synas inzoomat, inte i listorna. Slå på genom att ta bort `disabled`, efter
 * att webben känner igen equmeniakyrkan.se som inzoom-källa.
 */
const EQUMENIA_FORSAMLINGAR: Array<{ slug: string; ort: string; kommun: string; namn: string }> = [
    { slug: 'abybergskyrkan', ort: 'Vallentuna', kommun: 'Vallentuna', namn: 'Åbybergskyrkan (Equmeniakyrkan Vallentuna)' },
    { slug: 'alstermo', ort: 'Alstermo', kommun: 'Uppvidinge', namn: 'Equmeniakyrkan Alstermo' },
    { slug: 'alvangen', ort: 'Älvängen', kommun: 'Ale', namn: 'Equmeniakyrkan Älvängen' },
    { slug: 'alvesta-moheda', ort: 'Alvesta', kommun: 'Alvesta', namn: 'Equmeniakyrkan Alvesta-Moheda' },
    { slug: 'amal', ort: 'Åmål', kommun: 'Åmål', namn: 'Equmeniakyrkan Åmål' },
    { slug: 'amtervik', ort: 'Amtervik', kommun: 'Sunne', namn: 'Equmeniakyrkan Amtervik' },
    { slug: 'andreaskyrkanlulea', ort: 'Luleå', kommun: 'Luleå', namn: 'Andreaskyrkan Luleå (Equmeniakyrkan)' },
    { slug: 'backefors', ort: 'Bäckefors', kommun: 'Bengtsfors', namn: 'Equmeniakyrkan Bäckefors' },
    { slug: 'bodakyrkan', ort: 'Borås', kommun: 'Borås', namn: 'Bodakyrkan – Borås Baptistförsamling (Equmeniakyrkan)' },
    { slug: 'borlange', ort: 'Borlänge', kommun: 'Borlänge', namn: 'Equmeniakyrkan Borlänge' },
    { slug: 'braas', ort: 'Braås', kommun: 'Växjö', namn: 'Equmeniakyrkan Braås' },
    { slug: 'brunflo', ort: 'Brunflo', kommun: 'Östersund', namn: 'Equmeniakyrkan Brunflo' },
    { slug: 'by', ort: 'By', kommun: 'Avesta', namn: 'Equmeniakyrkan By (By missionsförsamling)' },
    { slug: 'dalsed', ort: 'Dals-Ed', kommun: 'Dals-Ed', namn: 'Equmeniakyrkan Dals-Ed' },
    { slug: 'djupvikskyrkan', ort: 'Piteå', kommun: 'Piteå', namn: 'Djupvikskyrkan' },
    { slug: 'fors', ort: 'Fors', kommun: 'Avesta', namn: 'Equmeniakyrkan Fors (Fors missionskyrka)' },
    { slug: 'forshaga', ort: 'Forshaga', kommun: 'Forshaga', namn: 'Equmeniakyrkan Forshaga' },
    { slug: 'fridhemskyrkan', ort: 'Mora', kommun: 'Mora', namn: 'Fridhemskyrkan Mora' },
    { slug: 'furulund', ort: 'Furulund', kommun: 'Kävlinge', namn: 'Equmeniakyrkan Furulund' },
    { slug: 'gotland', ort: 'Gotland', kommun: 'Gotland', namn: 'Equmeniakyrkan Gotland' },
    { slug: 'gotlunda', ort: 'Götlunda', kommun: 'Arboga', namn: 'Equmeniakyrkan Götlunda' },
    { slug: 'gullspang', ort: 'Gullspång', kommun: 'Gullspång', namn: 'Equmeniakyrkan Gullspång' },
    { slug: 'hallnas-skarplinge', ort: 'Tierp', kommun: 'Tierp', namn: 'Equmeniakyrkan Hållnäs-Skärplinge' },
    { slug: 'hallstahammar', ort: 'Hallstahammar', kommun: 'Hallstahammar', namn: 'Equmeniakyrkan Hallstahammar' },
    { slug: 'hassleholm', ort: 'Hässleholm', kommun: 'Hässleholm', namn: 'Missionskyrkan Hässleholm (Equmeniakyrkan)' },
    { slug: 'hemse', ort: 'Hemse', kommun: 'Gotland', namn: 'Equmeniakyrkan Hemse' },
    { slug: 'himmeta', ort: 'Himmeta', kommun: 'Köping', namn: 'Equmeniakyrkan Himmeta (Himmeta Missionsförsamling)' },
    { slug: 'holmedalblomskog', ort: 'Årjäng', kommun: 'Årjäng', namn: 'Equmeniakyrkan Holmedal-Blomskog' },
    { slug: 'hoor', ort: 'Höör', kommun: 'Höör', namn: 'Equmeniakyrkan Höör' },
    { slug: 'hornsjo', ort: 'Nordmaling', kommun: 'Nordmaling', namn: 'Hörnsjö Missionsförsamling' },
    { slug: 'kungalv', ort: 'Kungälv', kommun: 'Kungälv', namn: 'Equmeniakyrkan Kungälv' },
    { slug: 'kvillsfors', ort: 'Kvillsfors', kommun: 'Vetlanda', namn: 'Equmeniakyrkan Kvillsfors' },
    { slug: 'lillaedet', ort: 'Lilla Edet', kommun: 'Lilla Edet', namn: 'Equmeniakyrkan Lilla Edet' },
    { slug: 'luleamissionskyrka', ort: 'Luleå', kommun: 'Luleå', namn: 'Luleå Missionskyrka (Equmeniakyrkan)' },
    { slug: 'malmkoping', ort: 'Malmköping', kommun: 'Flen', namn: 'Equmeniakyrkan Malmköping' },
    { slug: 'mariestad', ort: 'Mariestad', kommun: 'Mariestad', namn: 'Equmeniakyrkan Mariestad' },
    { slug: 'mohed', ort: 'Mohed', kommun: 'Söderhamn', namn: 'Equmeniakyrkan Mohed' },
    { slug: 'molkom', ort: 'Molkom', kommun: 'Karlstad', namn: 'Equmeniakyrkan Molkom' },
    { slug: 'munktorp', ort: 'Munktorp', kommun: 'Köping', namn: 'Equmeniakyrkan Munktorp (Sorbykyrkan)' },
    { slug: 'nora', ort: 'Nora', kommun: 'Nora', namn: 'Equmeniakyrkan Nora' },
    { slug: 'ockelbo', ort: 'Ockelbo', kommun: 'Ockelbo', namn: 'Missionskyrkan Ockelbo' },
    { slug: 'ostervala', ort: 'Östervåla', kommun: 'Heby', namn: 'Equmeniakyrkan Östervåla' },
    { slug: 'rattvik', ort: 'Rättvik', kommun: 'Rättvik', namn: 'Equmeniakyrkan Rättvik (Missionskyrkan)' },
    { slug: 'sabykyrkan', ort: 'Österåker', kommun: 'Österåker', namn: 'Säbykyrkan' },
    { slug: 'skarblacka', ort: 'Skärblacka', kommun: 'Norrköping', namn: 'Equmeniakyrkan Skärblacka' },
    { slug: 'smalandsstenar', ort: 'Smålandsstenar', kommun: 'Gislaved', namn: 'Equmeniakyrkan Smålandsstenar' },
    { slug: 'sodertalje', ort: 'Södertälje', kommun: 'Södertälje', namn: 'Equmeniakyrkan Södertälje' },
    { slug: 'strandkyrkan', ort: 'Lomma', kommun: 'Lomma', namn: 'Strandkyrkan Lomma (Equmeniakyrkan)' },
    { slug: 'styrso', ort: 'Styrsö', kommun: 'Göteborg', namn: 'Equmeniakyrkan Styrsö' },
    { slug: 'surte', ort: 'Surte', kommun: 'Ale', namn: 'Equmeniakyrkan i Surte' },
    { slug: 'timmele', ort: 'Timmele', kommun: 'Ulricehamn', namn: 'Equmeniakyrkan Timmele' },
    { slug: 'tocksfors', ort: 'Töcksfors', kommun: 'Årjäng', namn: 'Equmeniakyrkan Töcksfors' },
    { slug: 'trollhattan', ort: 'Trollhättan', kommun: 'Trollhättan', namn: 'Equmeniakyrkan Trollhättan (Missionskyrkan)' },
    { slug: 'tumba', ort: 'Tumba', kommun: 'Botkyrka', namn: 'Equmeniakyrkan Tumba (Centrumkyrkan)' },
    { slug: 'ulricehamn', ort: 'Ulricehamn', kommun: 'Ulricehamn', namn: 'Equmeniakyrkan Ulricehamn' },
    { slug: 'upplandsvasby', ort: 'Upplands Väsby', kommun: 'Upplands Väsby', namn: 'Equmeniakyrkan Upplands Väsby' },
    { slug: 'vallakyrkan', ort: 'Degerfors', kommun: 'Degerfors', namn: 'Vallakyrkan Degerfors (Equmeniakyrkan)' },
    { slug: 'vara', ort: 'Vara', kommun: 'Vara', namn: 'Equmeniakyrkan Vara' },
    { slug: 'varberg', ort: 'Varberg – Håstenskyrkan', kommun: 'Varberg', namn: 'Equmeniakyrkan Varberg – Håstenskyrkan' },
    { slug: 'vargarda', ort: 'Vårgårda', kommun: 'Vårgårda', namn: 'Equmeniakyrkan Vårgårda' },
    { slug: 'varmlandsnas', ort: 'Värmlandsnäs', kommun: 'Säffle', namn: 'Equmeniakyrkan Värmlandsnäs' },
    { slug: 'varsas', ort: 'Skövde', kommun: 'Skövde', namn: 'Värsås Missionsförsamling (Equmeniakyrkan)' },
    { slug: 'varstakyrkan', ort: 'Botkyrka', kommun: 'Botkyrka', namn: 'Vårstakyrkan (Grödinge-Tumba Baptistförsamling)' },
    { slug: 'vinslov', ort: 'Hässleholm', kommun: 'Hässleholm', namn: 'Vinslövs Missionsförsamling (Equmeniakyrkan)' },
    { slug: 'visnum', ort: 'Visnum', kommun: 'Kristinehamn', namn: 'Equmeniakyrkan Visnum' },
];

/**
 * Ticksters riktiga beskrivning står i #event-description. Meta-description
 * är en mall per sida ("Billy Opel - Växjö Teater på Växjö Teater i Växjö den
 * 20 november - Tickster.com") och var allt 3 712 av 3 723 Tickster-event
 * visade (21/10). Blockets sista stycke är "Framträdanden av <artist>" och
 * strippas. Samma uppbyggnad på /no/nb/-sidorna.
 */
const TICKSTER_DESC = {
    detailDescSelector: '#event-description',
    detailDescStrip: 'p:has(.performer)',
};
/** Engångssvep: kända Tickster-event får texten (contentRefresh byter mallen). */
const TICKSTER_DESC_SWEEP = '2026-10-21';

/**
 * Kommunsajter på Municipio-temat (helsingborg.se, eslov.se, alingsas.se):
 * wp/v2-API:t bär ingen plats, men detaljsidan har ett Plats-kort och, på
 * helsingborg.se och eslov.se, koordinater i sin JSON-LD (alingsas.se oftast
 * bara namn + adress). Utan det låg i stort sett alla deras event på stadens
 * mittpunkt, och fritextgissningen gav namn som "Dunkers" (14/11 2026).
 *   <h2 …> Plats </h2></div></div><div class="c-element c-card__content" …>
 *   Sollebrunns bibliotek<br>Skolgatan 4f, 441 70, Sollebrunn, Sverige </div>
 *   JSON-LD: "location":[{"@type":"Place",…,"latitude":56.0628971,"longitude":12.7128959,…}]
 * Kräver fetchDetailPage på källan.
 */
const MUNICIPIO_DETAIL_PLACE = {
    venue: />\s*Plats\s*<\/h2>\s*<\/div>\s*<\/div>\s*<div class="c-element c-card__content"[^>]*>\s*([^<]+?)\s*(?:<br\s*\/?>|<\/div>)/,
    address: />\s*Plats\s*<\/h2>\s*<\/div>\s*<\/div>\s*<div class="c-element c-card__content"[^>]*>[^<]*<br\s*\/?>\s*([^<]+?)(?:,\s*Sverige)?\s*<\/div>/,
    coords: /"latitude":\s*(-?\d+\.\d+),\s*"longitude":\s*(-?\d+\.\d+)/,
};

export const SOURCES: Source[] = [
    // ─── BILJETTPLATTFORMAR (sitemap → detaljsidans JSON-LD Event) ───────────
    {
        id: 'billetto',
        hostName: 'Billetto',
        region: 'national',
        engine: 'sitemap',
        config: {
            // Årsuppdelad event-sitemap (gzippad). UPPDATERA året årligen (2027 …).
            sitemapUrl: 'https://billetto.se/sitemapevents-2026.xml.gz',
            // Bara sv-default /e/ — ej /en/e/ resp. /no/e/ språk-dubbletter.
            urlPatterns: [/^https:\/\/billetto\.se\/e\/[^/]+/],
            defaultCity: '',
            maxUrls: 400,
            // JSON-LD:ns description är KAPAD (~230 tecken + "..."), hela
            // texten står i sidans brödtext (1/10: 374 av 414 kommande event
            // visade bara början, "…massor av skra...").
            detailDescSelector: '.event-description',
            // En inställd annons ligger kvar i sitemapen men tappar sin
            // Event-JSON-LD (#352, 7/12): sex inställda konserter lästes ur
            // sidtexten och visades som aktiva.
            detailCancelled: /"event_status":"cancell?ed"/,
            // Sidor där JSON-LD:n inte ger något event (flerdagarsannonser har
            // startDate null) gav bara en gatuadress ur sidtexten, utan ort:
            // "Universitetsplatsen 1" i Göteborg hamnade i Växjö. Sidans eget
            // platsblock och kartans punkt bär samma uppgifter som JSON-LD:n.
            detailPlaceFallback: {
                venue: /scrollIntoView\([^)]*\)['"]>\s*<span class=['"]block['"]>\s*([^<]+?)\s*<\/span>/,
                address: /scrollIntoView\([^)]*\)['"]>\s*<span class=['"]block['"]>[^<]*<\/span>\s*([^<]+?)\s*<\/button>/,
                coords: /data-latitude=['"](-?\d+(?:\.\d+)?)['"]\s+data-longitude=['"](-?\d+(?:\.\d+)?)['"]/,
            },
        },
        updateFrequency: 'every-3d',
        status: 'experimental',
        notes: 'Probe 2026-06-10: 5160 sv /e/-URLs i 2026-sitemap. JSON-LD Event + startDate (med tid), addressCountry=Sverige. 30d-fönstret filtrerar passerade. UPPDATERA sitemapUrl årligen.',
        lastVerified: '2026-06-10',
    },

    // ─── WP-REST KOMMUNER (auto-upptäckta via probe-wp) ──────────────────────

    // ─── VENUES (dedikerade event-sitemaps, JSON-LD Event) ──────────────────
    {
        id: 'berns',
        hostName: 'Berns',
        region: 'stockholm',
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://berns.se/event-sitemap.xml',
            // Bara sv-default /sv/kalender/, ej /calendar/-engelska dubbletter.
            urlPatterns: [/\/sv\/kalender\/[^/]+\/?$/i],
            defaultCity: 'Stockholm', defaultVenue: 'Berns',
        },
        updateFrequency: 'every-3d',
        status: 'experimental',
        notes: 'Probe 2026-06-10: 168 event-URLs i event-sitemap.xml. JSON-LD Event saknar startDate → datum ur text-fallback ("18 oktober 2026"), date-only (ingen tid på sidan). Verifierad 2026-06-09 (äldre probe-config): 2 sparade, spridda datum (rena).',
        lastVerified: '2026-06-10',
        discovery: { method: 'probe-sitemap', probeUrl: 'https://www.berns.se/sitemap_index.xml', date: '2026-06-09' },
    },
    {
        id: 'stockholms-stadsbibliotek',
        hostName: 'Stockholms Stadsbibliotek',
        region: 'stockholm',
        engine: 'sitemap',
        config: {
            // JS-renderad katalog: isHtmlCatalog + useBrowser renderar listsidan
            // och plockar event-länkarna (annars är statiska HTML:en tom).
            sitemapUrl: 'https://biblioteket.stockholm.se/evenemang',
            isHtmlCatalog: true,
            useBrowser: true,
            browserSettleMs: 4000,   // event-korten laddas sent av JS
            urlPatterns: [/\/evenemang\/[a-z][a-z0-9-]{3,}/i],
            urlBlacklist: [/\/filter/i],
            defaultCity: 'Stockholm',
            maxUrls: 100,
            // Filialen står som länk i eventets sidhuvud (14/11 2026):
            //   <a href="/bibliotek/kungsholmens-bibliotek-internationella-biblioteket">
            //   <span>Kungsholmens bibliotek Internationella biblioteket</span></a>
            // Utan den låg alla 47 event på Stockholms mittpunkt.
            detailVenueSelector: 'article a[href^="/bibliotek/"]',
        },
        // Läker de kända eventen efter platsfixen 14/11.
        contentSweep: '2026-11-14',
        updateFrequency: 'every-3d',
        status: 'experimental',
        notes: 'Probe 2026-06-10: JS-renderad katalog (21 event-länkar via isHtmlCatalog+useBrowser). Detaljsidor date-i-text ("10 juni"), date-only.',
        lastVerified: '2026-06-10',
    },
    {
        id: 'kungliga-operan',
        hostName: 'Kungliga Operan',
        region: 'stockholm',
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://www.operan.se/site-map.xml',
            urlPatterns: [/\/forestallningar\/[a-z0-9-]{4,}/i],
            defaultCity: 'Stockholm', defaultVenue: 'Kungliga Operan',
        },
        updateFrequency: 'every-3d',
        status: 'experimental',
        notes: 'Probe 2026-06-10: 86 föreställnings-URLs (site-map.xml). JSON-LD utan startDate → datum ur text-fallback ("23 juni 2026").',
        lastVerified: '2026-06-10',
    },
    {
        id: 'dramaten',
        hostName: 'Dramaten',
        region: 'stockholm',
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://www.dramaten.se/sitemap.xml',
            urlPatterns: [/\/repertoar\/[a-z0-9-]{4,}/i],
            defaultCity: 'Stockholm',
            // En-venue-sajt (#298, 29/11 2026): eventen stod på stadens mittpunkt med
            // staden som plats. Lokalen geokodas på egen punkt (kontrollerat).
            defaultVenue: 'Dramaten',
        },
        updateFrequency: 'every-3d',
        status: 'experimental',
        notes: 'Probe 2026-06-10: 31 repertoar-URLs. JSON-LD utan startDate → datum+tid ur text-fallback ("13 juni 11:00").',
        lastVerified: '2026-06-10',
    },

    // ─── STOCKHOLM LIVE-ARENORNA (källsvep 2026-09-04) ──────────────────────
    // Stockholms största scener saknades helt: Ticketmasters Discovery-API
    // exponerar bara ~200 SE-event/90 dagar (verifierat med egen nyckel), så
    // arenaeventen kom aldrig in den vägen. Stockholm Live driver en WP-sajt
    // per arena (samma plattform, eventadmin.stockholmlive.com). Sitemap →
    // detaljsida med JSON-LD Event (startDate m. tid, location.name, bild).
    // Fälla: sportsidor har "Entréer öppnar" som första Event-nod — hanteras
    // av titel-blacklisten i sitemap-motorn (noden hoppas över, inte sidan).
    // stockholmlive.com/evenemang bär bara namn+datum+länk — skippad.
    {
        id: 'avicii-arena',
        hostName: 'Avicii Arena',
        region: 'stockholm',
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://aviciiarena.se/sitemap.xml',
            urlPatterns: [/^https:\/\/aviciiarena\.se\/evenemang\/[a-z0-9-]+\/[a-z0-9-]+\/?$/i],
            defaultCity: 'Stockholm',
            defaultVenue: 'Avicii Arena',
            maxUrls: 300,
        },
        updateFrequency: 'every-3d',
        status: 'experimental',
        discovery: { method: 'probe-sitemap', probeUrl: 'https://aviciiarena.se/sitemap.xml', date: '2026-09-04', rawEventCount: 219 },
        notes: 'Källsvep 2026-09-04: 219 /evenemang/<kategori>/<slug>/-URLs. JSON-LD MusicEvent/Event med startDate+tid, location "Avicii Arena", bild från eventadmin.stockholmlive.com. Flerdagarsshower ger bara första datumet i JSON-LD (Killinggänget 3–17 juli).',
        lastVerified: '2026-09-04',
    },
    {
        id: '3arena',
        hostName: '3Arena',
        region: 'stockholm',
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://3arena.se/sitemap.xml',
            urlPatterns: [/^https:\/\/3arena\.se\/evenemang\/[a-z0-9-]+\/[a-z0-9-]+\/?$/i],
            defaultCity: 'Stockholm',
            defaultVenue: '3Arena',
            maxUrls: 200,
        },
        updateFrequency: 'every-3d',
        status: 'experimental',
        discovery: { method: 'probe-sitemap', probeUrl: 'https://3arena.se/sitemap.xml', date: '2026-09-04', rawEventCount: 8 },
        notes: 'Källsvep 2026-09-04: f.d. Tele2 Arena (tele2arena.se 301:ar hit). Samma plattform som Avicii Arena. Hammarby/Djurgården-matcherna ligger här utöver konserterna.',
        lastVerified: '2026-09-04',
    },
    {
        id: 'hovet',
        hostName: 'Hovet',
        region: 'stockholm',
        engine: 'sitemap',
        // Triagen 14/9: bara ~6 eventsidor med korrekt JSON-LD, men arena-
        // konserter släpps månader i förväg — 30-dagarsfönstret slängde
        // allt (skipped_outside_window) tills det var nästan för sent.
        // Sex URL:er kostar inget: vidga (jfr Visit Västra Mälardalen 120).
        windowDays: 120,
        config: {
            sitemapUrl: 'https://hovetarena.se/sitemap.xml',
            urlPatterns: [/^https:\/\/hovetarena\.se\/evenemang\/[a-z0-9-]+\/[a-z0-9-]+\/?$/i],
            defaultCity: 'Stockholm',
            defaultVenue: 'Hovet',
            maxUrls: 200,
        },
        updateFrequency: 'every-3d',
        status: 'experimental',
        discovery: { method: 'probe-sitemap', probeUrl: 'https://hovetarena.se/sitemap.xml', date: '2026-09-04', rawEventCount: 6 },
        notes: 'Källsvep 2026-09-04: AIK Hockeys hemmasidor + konserter. Sportsidorna har "Entréer öppnar"-nod före matchen i JSON-LD.',
        lastVerified: '2026-09-04',
    },
    {
        id: 'annexet',
        hostName: 'Annexet',
        region: 'stockholm',
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://annexet.se/sitemap.xml',
            urlPatterns: [/^https:\/\/annexet\.se\/evenemang\/[a-z0-9-]+\/[a-z0-9-]+\/?$/i],
            defaultCity: 'Stockholm',
            defaultVenue: 'Annexet',
            maxUrls: 200,
        },
        updateFrequency: 'every-3d',
        status: 'experimental',
        discovery: { method: 'probe-sitemap', probeUrl: 'https://annexet.se/sitemap.xml', date: '2026-09-04', rawEventCount: 21 },
        notes: 'Källsvep 2026-09-04: 21 konserter (klubbstorlek, Globenområdet). Samma plattform som Avicii Arena.',
        lastVerified: '2026-09-04',
    },
    {
        id: 'strawberry-arena',
        hostName: 'Strawberry Arena',
        region: 'stockholm',
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://strawberryarena.se/sitemap.xml',
            // Sitemapen har undersidor per event (/premiumexperience/, /infor-ditt-besok/)
            // — exakt två segment efter /evenemang/ är själva eventsidan.
            urlPatterns: [/^https:\/\/strawberryarena\.se\/evenemang\/[a-z0-9-]+\/[a-z0-9-]+\/?$/i],
            defaultCity: 'Solna',
            defaultVenue: 'Strawberry Arena',
            maxUrls: 200,
        },
        updateFrequency: 'every-3d',
        status: 'experimental',
        discovery: { method: 'probe-sitemap', probeUrl: 'https://strawberryarena.se/sitemap.xml', date: '2026-09-04', rawEventCount: 7 },
        notes: 'Källsvep 2026-09-04: f.d. Friends Arena (landskamper, stadionkonserter). Samma plattform som Avicii Arena.',
        lastVerified: '2026-09-04',
    },
    {
        id: 'berwaldhallen',
        hostName: 'Berwaldhallen',
        region: 'stockholm',
        engine: 'json-ld',
        config: {
            // Kalendariet är en SPA utan sitemap/detaljsidor, men sidan bär ett
            // EventSeries-block med subEvent[] för innevarande månad: startDate
            // +tid, koordinater, bild, pris och offers.url (bokningssidan) som
            // blir eventets URL. Ingen månadsparameter — bara ~9 event i taget.
            urls: ['https://www.berwaldhallen.se/kalendarium'],
        },
        updateFrequency: 'every-3d',
        status: 'experimental',
        discovery: { method: 'probe-jsonld', probeUrl: 'https://www.berwaldhallen.se/kalendarium', date: '2026-09-04', rawEventCount: 9 },
        notes: 'Källsvep 2026-09-04: Sveriges Radios Symfoniorkester/Radiokören. subEvent.@id (berwaldhallen.se/event/<id>) 404:ar — offers.url (boka.berwaldhallen.se) är den länk som fungerar.',
        lastVerified: '2026-09-04',
    },
    {
        id: 'debaser',
        hostName: 'Debaser',
        region: 'stockholm',
        engine: 'sitemap',
        config: {
            // Webflow-sajt: sitemap.xml saknar eventsidorna, men /kalender/
            // listar ~100 /events/<slug>-länkar server-renderat. Detaljsidan
            // har ingen JSON-LD — cheerio-fallbacken läser "Lör 19 Sep 2026"
            // + "Scen Debaser Nova" ur texten (verifierat mot swedishDate).
            sitemapUrl: 'https://debaser.se/kalender/',
            isHtmlCatalog: true,
            urlPatterns: [/^https:\/\/debaser\.se\/events\/[a-z0-9-]+\/?$/i],
            defaultCity: 'Stockholm',
            defaultVenue: 'Debaser',
            maxUrls: 150,
        },
        updateFrequency: 'every-3d',
        status: 'experimental',
        discovery: { method: 'manual', probeUrl: 'https://debaser.se/kalender/', date: '2026-09-04', rawEventCount: 100, notes: 'Hittad i källsvepet 2026-09-04 — Stockholms mest bokade klubbscen saknades (bara 32 träffar via Tickster/TM).' },
        notes: 'Källsvep 2026-09-04: Debaser Strand/Nova/Pontonen (Hornstull). Tider ligger som "Dörrar 18.00" utan kl-prefix → date-only tills text-tidsparsern lär sig "Dörrar".',
        lastVerified: '2026-09-04',
    },
    {
        id: 'gotevent',
        hostName: 'Got Event',
        region: 'goteborg',
        engine: 'gotevent',
        config: {
            baseUrl: 'https://gotevent.se',
            defaultCity: 'Göteborg',
        },
        updateFrequency: 'every-3d',
        status: 'experimental',
        discovery: { method: 'probe-xhr', probeUrl: 'https://gotevent.se/api/v2/event/GetEventsTeasers', date: '2026-09-04', rawEventCount: 28, notes: 'network-scout på /evenemang fångade bara GetUniqueEventDates; POST-routen + bodyn grävdes ur dist/gotevent.js.' },
        notes: 'Källsvep 2026-09-04: Scandinavium/Ullevi/Gamla Ullevi/Valhalla/Frölundaborg — Göteborgs stora arenor saknades (3 träffar via kommunen). Lagsidorna (dateSpan "Fotbollssäsongen 2026") filtreras bort i motorn; matcherna tas av sport-motorerna.',
        lastVerified: '2026-09-04',
    },
    {
        id: 'visitlulea',
        hostName: 'Visit Luleå',
        region: 'lulea',
        engine: 'visitlulea',
        config: {
            baseUrl: 'https://visitlulea.se',
            pageId: 3925,
            defaultCity: 'Luleå',
        },
        updateFrequency: 'every-3d',
        status: 'experimental',
        discovery: { method: 'probe-xhr', probeUrl: 'https://visitlulea.se/umbraco/api/eventsapi/filter', date: '2026-09-04', rawEventCount: 53, notes: 'network-scout på /evenemang. GET 405:ar; POST utan HitsPerPage ger tomma Hits trots TotalHits 53.' },
        notes: 'Källsvep 2026-09-04: Luleå låg på 9 lokala event (city-gaps). 53 event/30 dagar, venue-namn på alla, inga klockslag i API:t (date-only).',
        lastVerified: '2026-09-04',
    },
    {
        id: 'visit-roslagen',
        hostName: 'Visit Roslagen',
        region: 'norrtalje',
        engine: 'wp-rest',
        config: {
            baseUrl: 'https://roslagen.se',
            variant: 'tribe',
            defaultCity: 'Norrtälje',
        },
        updateFrequency: 'every-3d',
        status: 'experimental',
        discovery: { method: 'probe-wp', probeUrl: 'https://roslagen.se/wp-json/tribe/events/v1/events', date: '2026-09-04', rawEventCount: 288 },
        notes: 'Källsvep 2026-09-04: Norrtälje låg på 20 lokala event (city-gaps) — destinationsbolagets kalender (The Events Calendar) har 288 framtida. Venue.city saknas på många → defaultCity Norrtälje; geokodaren får jobba på venue-namnet.',
        lastVerified: '2026-09-04',
    },
    {
        id: 'malmo-pride',
        hostName: 'Malmö Pride',
        region: 'malmo',
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://www.malmopride.com/sitemap.xml',
            // /programYYYY/ — år-flexibelt (program2026, program2027 …).
            urlPatterns: [/\/program\d{4}\/[a-z0-9-]+/i],
            defaultCity: 'Malmö',
        },
        updateFrequency: 'every-3d',
        status: 'experimental',
        notes: 'Probe 2026-06-10: 95 program-events (/program2026/). JSON-LD Event + startDate (tid) + venue, alla under Pride-veckan (juli) → i fönstret. Säsongs-event (sommar).',
        lastVerified: '2026-06-10',
    },
    {
        id: 'kulturbolaget',
        hostName: 'Kulturbolaget',
        region: 'malmo',
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://kulturbolaget.se/sitemap.xml',
            // /konserter/YYYY/ — år-flexibelt.
            urlPatterns: [/\/konserter\/\d{4}\/[a-z0-9-]+/i],
            defaultCity: 'Malmö',
        },
        updateFrequency: 'every-3d',
        status: 'experimental',
        notes: 'Probe 2026-06-10: ~112 /konserter/YYYY/-URLs, datum+venue+bild ur sidan (även Malmö Arena-shows: Jack White, Fleetwood Mac-tribute). Konsertbokare Malmö (KB). '
            + '2026-08-31: sidfotens "Rekommenderade evenemang"-karusell bär egen microdata (startDate/location) medan sidans EGET event bara har text — 36 event låg på 2026-09-09 och 26 på 2026-09-23 på fel spelplats. Motorn strippar nu related-block (stripRelatedBlocks). '
            + 'KB bokar i HELA landet (Göteborg/Lund/Stockholm/Jönköping…) — defaultCity gäller bara sidor utan egen addressLocality-microdata.',
        lastVerified: '2026-08-31',
    },
    {
        id: 'tickster-sitemap',
        hostName: 'Tickster',
        region: 'national',
        engine: 'sitemap',
        config: {
            // 9000+ event-URLs med datum-i-URL. urlDateRegex förfiltrerar till
            // fönstret innan detalj-fetch. Samma URL-format som befintliga
            // Tickster-scrapern → dedup-säkert (adderar de ~9000 vi missar).
            sitemapUrl: 'https://www.tickster.com/sitemap.xml',
            urlPatterns: [/\/se\/sv\/events\/[a-z0-9]+\/\d{4}-\d{2}-\d{2}/i],
            urlDateRegex: /\/events\/[a-z0-9]+\/(?<year>\d{4})-(?<month>\d{2})-(?<day>\d{2})/,
            maxUrls: 2500,
            ...TICKSTER_DESC,
        },
        updateFrequency: 'weekly',
        contentSweep: TICKSTER_DESC_SWEEP,
        status: 'experimental',
        discovery: { method: 'probe-sitemap', probeUrl: 'https://www.tickster.com/sitemap.xml', date: '2026-06-11' },
        notes: 'Probe 2026-06-11: sitemap har 9104 framtida event-URLs (datum-i-URL). Ingen JSON-LD men og:title + "DD månad"/ISO i text → cheerie-fallback. urlDateRegex förfiltrerar till fönstret. 2026-07-02: exakta koordinater plockas nu ur sidans Google Maps-länk + ort ur location-microdata (backfillPlaceFromHtml i sitemap-motorn) — tidigare var ~46% o-geokodade (venue utan ort) och alla fick footerns kontorsadress "Magasinsgatan 8" som extractedAddress.',
        lastVerified: '2026-07-02',
    },
    {
        id: 'visitumea',
        hostName: 'Visit Umeå',
        region: 'umea',
        engine: 'cbis',
        config: {
            baseUrl: 'https://visitumea.se',
            nodeId: 1262,
            defaultCity: 'Umeå',
        },
        updateFrequency: 'every-3d',
        status: 'experimental',
        discovery: { method: 'probe-xhr', probeUrl: 'https://visitumea.se/sv/api/cbis-product-list?nodeId=1262&page=0', date: '2026-07-02' },
        notes: 'Probe 2026-07-02: Visit Group/CBIS-Drupal, öppet JSON-API med server-renderade HTML-kort (183 event). Kort: titel/datum/venue/bild; detaljsida ger meta-desc + klockslag. nodeId sniffad ur listsidans XHR.',
        lastVerified: '2026-07-02',
    },
    {
        id: 'oland',
        hostName: 'Visit Öland',
        region: 'oland',
        engine: 'cbis',
        config: {
            baseUrl: 'https://www.oland.se',
            nodeId: 1510,            // /kalender — hela öns evenemangskalender
            defaultCity: 'Öland',
        },
        updateFrequency: 'every-3d',
        // Fönstret vidgat 3/9 2026: dry-run visade +15 event mellan 30 och 180
        // dagar fram som 30-dagarsfiltret slängde (småortssvepet).
        windowDays: 180,
        status: 'active',
        discovery: { method: 'probe-xhr', probeUrl: 'https://www.oland.se/sv/api/cbis-product-list?nodeId=1510&page=0', date: '2026-08-31', rawEventCount: 46, notes: 'nodeId låg i drupal-settings-json (productList-nyckeln) på /kalender.' },
        notes: 'Probe 2026-08-31: samma CBIS-plattform, tredje temat (.body-title/.body-desc-text) och datum med MÅNADEN FÖRE dagen ("sep 02 - dec 16 16:00") → flipMonthFirst i motorn. /map-endpointen ger exakta koordinater för nästan alla → spridda över hela ön i stället för kommun-centroider. Subnoder 2355/2356/2359 (guidningar/mat/kultur) är delmängder av 1510 — kör inte separat.',
        lastVerified: '2026-08-31',
    },
    {
        id: 'skordefest',
        hostName: 'Ölands Skördefest',
        region: 'oland',
        engine: 'skordefest',
        config: {
            baseUrl: 'https://skordefest.nu',
            defaultCity: 'Öland',
        },
        updateFrequency: 'weekly',
        status: 'experimental',
        discovery: { method: 'probe-sitemap', probeUrl: 'https://skordefest.nu/activity-sitemap.xml', date: '2026-08-31', rawEventCount: 25, notes: 'Aktivitets-CPT:n. Deltagar-CPT:n (~330 st) nås via POST admin-ajax action=filter_projects — medvetet bortvald, se motorns filhuvud.' },
        notes: 'Probe 2026-08-31: 25 programpunkter för Skördefesten 23–27 sep 2026 (dockparad, konstnatt, fårets dagar, byarnas program). Datumspannet läses ur startsidans text varje körning → följer med till nästa år. VIKTIGT: slug-året ljuger (/aktivitet/ostfestivalen-2024/ heter "Ostfestivalen … 2026") — filtrera aldrig på det. Sajtens ~330 deltagarsidor tas MEDVETET inte in (Josef 2026-08-31): volymen dränker kartan och digest-dailys 10-urval.',
        lastVerified: '2026-08-31',
    },
    {
        id: 'borgholmsslott',
        hostName: 'Borgholms Slott',
        region: 'borgholm',
        engine: 'sitemap',
        config: {
            // Arkivsidan, inte sitemapen: DÄR står event-datumet (ACF → .dateoftheitem).
            sitemapUrl: 'https://www.borgholmsslott.se/evenemang/',
            isHtmlCatalog: true,
            catalogDates: { itemSelector: 'article', linkSelector: 'a.read-more', dateSelector: '.dateoftheitem' },
            urlPatterns: [/\/evenemang\/[a-z0-9-]{4,}\/?$/i],
            defaultCity: 'Borgholm',
            defaultVenue: 'Borgholms Slott',   // finns i known_venues → exakta koordinater
            maxUrls: 60,
        },
        updateFrequency: 'every-3d',
        status: 'experimental',
        discovery: { method: 'probe-sitemap', probeUrl: 'https://www.borgholmsslott.se/sitemap_index.xml', date: '2026-08-31', rawEventCount: 10 },
        notes: 'Probe 2026-08-31: 10 event i /evenemang/-arkivet. Detaljsidan saknar JSON-LD OCH pålitligt datum — textfallbacken plockade "Fler tips"-sektionens ANDRA events datum (7/10 fick 2026-09-11). Därför catalogDates: arkivets .dateoftheitem (ISO) styr dagen. Kör INTE via event-sitemap.xml.',
        lastVerified: '2026-08-31',
    },
    {
        // Kulturhuset i Sävsjö (Röda Kvarn-salongen). Arrangören hörde av sig
        // 2/10: "en del av våra evenemang syns, men långt ifrån allt" — Nortic
        // gav bara de biljetterade (och serie-dedupen tog första tillfället).
        id: 'kulturhuset-savsjo',
        hostName: 'Kulturhuset i Sävsjö',
        region: 'savsjo',
        engine: 'sitemap',
        config: {
            // "Kommande"-listan, inte evenemang-sitemap.xml (218 URL:er sedan 2024).
            sitemapUrl: 'https://kulturhuset.com/evenemang/',
            isHtmlCatalog: true,
            urlPatterns: [/^https:\/\/kulturhuset\.com\/evenemang\/[a-z0-9-]{3,}\/?$/i],
            defaultCity: 'Sävsjö',
            defaultVenue: 'Kulturhuset Sävsjö',   // venueFixes → OSM-punkten
            // YOOtheme: sidans EGET datum står i första listraden ("söndag
            // 1 november," + "kl. 15:00", inget år — veckodagen avgör året).
            // Längre ner finns kort för andra event (Live på bio) — därför
            // utpekat fält i stället för textfallbacken.
            detailDateSelector: 'ul.uk-list li.el-item',
            detailDescSelector: '.uk-panel.uk-text-lead',
            // Värden svarar 466 (WAF) på Mozilla-UA från node — vår egen UA går igenom.
            userAgent: 'VadKul/1.0 (+https://vadkul.se)',
            maxUrls: 60,
        },
        windowDays: 180,
        updateFrequency: 'every-3d',
        status: 'experimental',
        discovery: { method: 'manual', probeUrl: 'https://kulturhuset.com/evenemang/', date: '2026-10-02' },
        notes: 'Arrangörsförfrågan 2026-10-02 (Tobias Wigstrand). WordPress/YOOtheme, ingen event-REST. Bion ligger i egen källa (kulturhuset-savsjo-bio).',
        lastVerified: '2026-10-02',
    },
    {
        // Bion i samma hus (Röda Kvarn, drivs av föreningen Friskt Vågat).
        // /film/<slug> är per FILM, inte per visning — samma film flera
        // kvällar ger samma URL ⇒ runnerns URL-dedup behåller första
        // visningen (samma medvetna serie-beteende som Bergmancenter/Nortic).
        // Live på bio-kvällarna länkar till /evenemang/ och tas av huvudkällan.
        id: 'kulturhuset-savsjo-bio',
        hostName: 'Kulturhuset i Sävsjö',
        region: 'savsjo',
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://kulturhuset.com/bio/',
            isHtmlCatalog: true,
            urlPatterns: [/^https:\/\/kulturhuset\.com\/film\/[a-z0-9-]{3,}\/?$/i],
            defaultCity: 'Sävsjö',
            defaultVenue: 'Röda Kvarn, Kulturhuset Sävsjö',   // venueFixes → OSM-punkten
            detailDateSelector: 'ul.uk-list li.el-item',
            detailDescSelector: '.uk-panel.uk-text-lead',
            userAgent: 'VadKul/1.0 (+https://vadkul.se)',
            maxUrls: 40,
        },
        windowDays: 60,
        updateFrequency: 'every-3d',
        status: 'experimental',
        discovery: { method: 'manual', probeUrl: 'https://kulturhuset.com/bio/', date: '2026-10-02' },
        notes: 'Arrangörsförfrågan 2026-10-02. 9 aktuella filmer, 1–3 visningar var; en karta-bricka per film (första visningen).',
        lastVerified: '2026-10-02',
    },
    {
        id: 'ekerum',
        hostName: 'Ekerum Resort Öland',
        region: 'borgholm',
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://www.ekerum.com/sitemap.xml',
            urlPatterns: [/\/kalender\/[a-z0-9-]{4,}\/?$/i],
            defaultCity: 'Borgholm',
            defaultVenue: 'Ekerum Resort Öland',
            maxUrls: 60,
        },
        updateFrequency: 'every-3d',
        status: 'experimental',
        discovery: { method: 'probe-sitemap', probeUrl: 'https://www.ekerum.com/sitemap.xml', date: '2026-08-31', rawEventCount: 37 },
        notes: 'Probe 2026-08-31: 37 /kalender/-URLs (många är evergreen-sidor från tidigare år — fönstret filtrerar). Datum i brödtext som "24/10".',
        lastVerified: '2026-08-31',
    },
    {
        id: 'visitkarlskrona',
        hostName: 'Visit Karlskrona',
        region: 'karlskrona',
        engine: 'cbis',
        config: {
            baseUrl: 'https://www.visitkarlskrona.se',
            nodeId: 318,
            defaultCity: 'Karlskrona',
        },
        updateFrequency: 'every-3d',
        status: 'active',
        discovery: { method: 'probe-xhr', probeUrl: 'https://www.visitkarlskrona.se/sv/api/cbis-product-list?nodeId=318&page=0', date: '2026-07-02' },
        notes: 'Probe 2026-07-02: samma CBIS-plattform som visitumea men Bootstrap-tema (card-title/cbis-occasions-intervall/card-text-desc), 185 event. /map-endpointen ger EXAKTA koordinater (name-join i motorn). OBS nodeId 960 = boende-listan — 318 är eventen. visitgavle probades men deras nod gav totalCount=0.',
        lastVerified: '2026-07-02',
    },
    {
        id: 'kulturbiljetter',
        hostName: 'Kulturbiljetter',
        region: 'national',
        engine: 'sitemap',
        config: {
            // 214 event-URLs i sitemapen (/evenemang/<id>/<slug>/). Ingen JSON-LD —
            // svensk text-datum ("3 juli") + klockslag + pris i brödtexten →
            // cheerio-fallback. Plats saknar etikett; geokodning via titel/stad-scan.
            sitemapUrl: 'https://kulturbiljetter.se/sitemap.xml',
            urlPatterns: [/\/evenemang\/\d+\/[^/]+\/?$/i],
            maxUrls: 250,
            // Venue/adress/stad ligger på separat kart-sida (JS-popup på
            // detaljsidan): /evenemang/<id>/ → /evenemang/map/<id>/
            placeUrlReplace: [/\/evenemang\//, '/evenemang/map/'],
        },
        updateFrequency: 'every-3d',
        status: 'active',
        discovery: { method: 'probe-sitemap', probeUrl: 'https://kulturbiljetter.se/sitemap.xml', date: '2026-07-02' },
        notes: 'Probe 2026-07-02: 214 event-URLs, ingen JSON-LD, text-datum/tid/pris i brödtext. Scenkonst-fokus (fria teatergrupper).',
        lastVerified: '2026-07-02',
    },

    // ─── Gotland-maxning 2026-07-27 ───────────────────────────────────────
    {
        id: 'gotlandcom',
        hostName: 'Gotland.com',
        region: 'gotland',
        engine: 'gotlandcom',
        config: { defaultCity: 'Gotland' },
        updateFrequency: 'every-3d',
        status: 'experimental',
        discovery: { method: 'manual', probeUrl: 'https://gotland.com/wp-json/api/v1/export/events', date: '2026-07-27' },
        notes: 'Öns officiella besöksnärings-kalender (GFB, ~1650 företag). Öppen WP-export: 394 event i ETT anrop, 269 i 30d-fönstret vid upptäckt. Koordinater ~98 %, bild ~99 %, adress/ort/socken/kategori/arrangör/pris. URL:er matchas mot events-sitemap.xml (WP -N-suffix). SvK-event skippas i motorn (täcks av svenskakyrkan-källan, svk-flood-policyn).',
        lastVerified: '2026-07-27',
    },

    // Länsstyrelsen Gotland PROBAD & AVFÄRDAD 2026-07-27: sitemapens
    // kalenderhandelse-slugs har PUBLICERINGSdatum (inte eventdatum), inga
    // framtida event publicerade i juli, och detaljsidornas textdatum
    // ("31 jul 2026 10.00") parsas inte av sitemap-motorn (0/4 extraherade).
    // Mest fack-webbinarier. Ej värd bespoke — re-proba tidigast i höst.

    {
        id: 'bergmancenter',
        hostName: 'Bergmancenter',
        region: 'gotland',
        engine: 'bergmancenter',
        config: {},
        updateFrequency: 'every-3d',
        status: 'experimental',
        discovery: { method: 'manual', probeUrl: 'https://bergmancenter.se/kalender?dateRange=anytime', date: '2026-07-27' },
        notes: 'Gotland-maxning 2026-07-27: Fårö (bio/guidningar/cykelsafari/samtal). Custom CMS — server-renderad listsida, detaljsidor SAKNAR datum. ~6 tillfällen vid bygget.',
        lastVerified: '2026-07-27',
    },
    {
        id: 'blacksheeparms',
        hostName: 'Black Sheep Arms',
        region: 'gotland',
        engine: 'wp-rest',
        config: {
            baseUrl: 'https://blacksheeparms.se',
            variant: 'wp-v2',
            fetchDetailPage: true,
            detailDateRegex: /jet-listing-dynamic-field__content"\s*>([^<]{3,40})</,
            embed: true,
            defaultCity: 'Visby',
        },
        updateFrequency: 'every-3d',
        status: 'experimental',
        discovery: { method: 'probe-wp', probeUrl: 'https://blacksheeparms.se/wp-json/wp/v2/event', date: '2026-07-27' },
        notes: 'Gotland-maxning 2026-07-27: Visby-pub med livemusik/quiz flera ggr/vecka. JetEngine event-CPT; eventdatum EJ i REST (meta/acf tomma, date=publicering) — ligger som "24 juli, 2026" i jet-listing-div på detaljsidan → fetchDetailPage + detailDateRegex (helsides-skanning nappade på footerns "Öppettider Medeltidsveckan 2-12 augusti").',
        lastVerified: '2026-07-27',
    },

    // ─── Länsmuseer (agent-probe 2026-07-03: 4 rena tribe + 1 sitemap + 2 wp-v2+detalj) ──
    {
        id: 'gotlandsmuseum',
        hostName: 'Gotlands Museum',
        region: 'gotland',
        engine: 'wp-rest',
        config: { baseUrl: 'https://gotlandsmuseum.se', variant: 'tribe', defaultCity: 'Visby' },
        updateFrequency: 'every-3d',
        // Engångssvep: tribe-varianten ignorerade defaultCity — kända event på null-ön flyttas till Visby.
        contentSweep: '2026-10-13',
        status: 'experimental',
        discovery: { method: 'probe-wp', probeUrl: 'https://gotlandsmuseum.se/wp-json/tribe/events/v1/events', date: '2026-07-03' },
        notes: 'Agent-probe 2026-07-03: tribe-REST, 133 event i juli-aug (stadsvandringar/visningar). venue ofta null → defaultCity Visby.',
        lastVerified: '2026-07-03',
    },
    {
        id: 'regionmuseet',
        hostName: 'Regionmuseet Skåne',
        region: 'kristianstad',
        engine: 'wp-rest',
        config: { baseUrl: 'https://regionmuseet.se', variant: 'tribe', defaultCity: 'Kristianstad' },
        updateFrequency: 'every-3d',
        status: 'experimental',
        discovery: { method: 'probe-wp', probeUrl: 'https://regionmuseet.se/wp-json/tribe/events/v1/events', date: '2026-07-03' },
        notes: 'Agent-probe 2026-07-03: tribe-REST med venue+city i svaret, 51 event i juli-aug.',
        lastVerified: '2026-07-03',
    },
    {
        id: 'kulturparken-smaland',
        hostName: 'Kulturparken Småland',
        region: 'vaxjo',
        engine: 'wp-rest',
        config: { baseUrl: 'https://kulturparkensmaland.se', variant: 'tribe', defaultCity: 'Växjö' },
        updateFrequency: 'every-3d',
        status: 'active',
        discovery: { method: 'probe-wp', probeUrl: 'https://kulturparkensmaland.se/wp-json/tribe/events/v1/events', date: '2026-07-03' },
        notes: 'Agent-probe 2026-07-03: tribe-REST, 40 event i juli-aug; flera venues (Utvandrarnas hus, Sveriges glasmuseum).',
        lastVerified: '2026-07-03',
    },
    {
        id: 'bohuslansmuseum',
        hostName: 'Bohusläns Museum',
        region: 'uddevalla',
        engine: 'wp-rest',
        config: {
            // OBS: kräver www — apex-domänen 302:ar till startsidan.
            baseUrl: 'https://www.bohuslansmuseum.se',
            variant: 'tribe',
            defaultCity: 'Uddevalla',
        },
        updateFrequency: 'every-3d',
        status: 'experimental',
        discovery: { method: 'probe-wp', probeUrl: 'https://www.bohuslansmuseum.se/wp-json/tribe/events/v1/events', date: '2026-07-03' },
        notes: 'Agent-probe 2026-07-03: tribe-REST, 41 event i juli-aug.',
        lastVerified: '2026-07-03',
    },
    {
        id: 'flygvapenmuseum',
        hostName: 'Flygvapenmuseum',
        region: 'linkoping',
        engine: 'wp-rest',
        config: {
            // wp-v2:event ger bara pubdatum → fetchDetailPage plockar svensk
            // text-datum ur detaljsidan (Stora Teatern-mönstret).
            baseUrl: 'https://flygvapenmuseum.se',
            variant: 'wp-v2',
            endpoint: '/wp-json/wp/v2/event',
            fetchDetailPage: true,
            defaultCity: 'Linköping',
            maxPages: 3,
        },
        updateFrequency: 'every-3d',
        status: 'experimental',
        discovery: { method: 'probe-wp', probeUrl: 'https://flygvapenmuseum.se/wp-json/wp/v2/event', date: '2026-07-03' },
        notes: 'Agent-probe 2026-07-03: ~12 unika juli/aug-datum via detaljsidor (sommarvisningar, återkommande tillfällen).',
        lastVerified: '2026-07-03',
    },
    {
        id: 'olm',
        hostName: 'Örebro läns museum',
        region: 'orebro',
        engine: 'wp-rest',
        config: {
            baseUrl: 'https://olm.se',
            variant: 'wp-v2',
            endpoint: '/wp-json/wp/v2/kalenderhandelse',
            fetchDetailPage: true,
            // 12/10: API:ts content renderar hela sidan inkl. tre "puffar" med
            // ANDRA events datum. Passerade event ("Datum: fredag 7 augusti"
            // föll på veckodagskontrollen) fick puffens "26 oktober" — 14 av
            // 19 på 2026-10-26. Datumet BARA ur "Bra att veta"-rutan.
            contentDateRegex: /class="custom-info"[^>]*>([\s\S]*?)<\/div>/,
            defaultCity: 'Örebro',
            maxPages: 3,
        },
        updateFrequency: 'every-3d',
        // Engångssvep 12/10: kända kommande event får rätt dag + klockslag.
        contentSweep: '2026-10-12',
        status: 'active',
        discovery: { method: 'probe-wp', probeUrl: 'https://olm.se/wp-json/wp/v2/kalenderhandelse', date: '2026-07-03' },
        notes: 'Agent-probe 2026-07-03: ~15 unika juli/aug-datum via detaljsidor. Venues i hela länet (Bofors/Kopparberg) — geokodas per event.',
        lastVerified: '2026-07-03',
    },
    {
        id: 'visithemavantarnaby',
        hostName: 'Visit Hemavan Tärnaby',
        region: 'storuman',
        engine: 'sitemap',
        config: {
            // Server-renderad kalendersida som HTML-katalog — länkar spänner
            // över tre domäner (visithemavantarnaby.se/storumanlapland.se/
            // hemavan.nu); detaljsidorna har sv-text-datum + ibland ISO-tid.
            sitemapUrl: 'https://visithemavantarnaby.se/sv/evenemang',
            isHtmlCatalog: true,
            urlPatterns: [/\/(evenemang|evenemangskalender)\/[^/]+/i],
            urlBlacklist: [/\/(categories|category|kategori)/i],
            defaultCity: 'Hemavan',
            maxUrls: 40,
        },
        updateFrequency: 'every-3d',
        status: 'experimental',
        discovery: { method: 'probe-sitemap', probeUrl: 'https://visithemavantarnaby.se/sv/evenemang', date: '2026-07-03' },
        notes: 'Agent-probe 2026-07-03: ~14 event i fönstret (Fiskefestival Tärnafjällen, Storuman Gravel). venue/city svagt → defaultCity Hemavan (fjälldestination).',
        lastVerified: '2026-07-03',
    },
    {
        id: 'folketshusochparker',
        hostName: 'Folkets Hus och Parker',
        region: 'national',
        engine: 'fhp',
        config: {},
        updateFrequency: 'every-3d',
        status: 'experimental',
        maxSavedPerRun: 600,
        discovery: { method: 'probe-xhr', probeUrl: 'https://www.folketshusochparker.se/wp-content/themes/fhp/inc/ajax.php', date: '2026-07-03' },
        notes: 'Agent-probe 2026-07-03 (bundle-dyk i app.min.js), byggd 2026-07-04: odokumenterat theme-ajax-API — get_events (69 produktioner) + get_event_members per produktion (occasion-nivå: VERSAL stad + venue + d/m + års-rubrik). 17k occasion-sidor är JS-vägg; API:t kringgår helt. Inget klockslag → heldags-event.',
        lastVerified: '2026-07-04',
    },
    {
        id: 'tickster-sitemap-no',
        hostName: 'Tickster Norge',
        region: 'norge',
        engine: 'sitemap',
        config: {
            // Samma sitemap som tickster-sitemap men norska event-URL:erna
            // (/no/nb/events/<id>/<datum>/<slug>). Datum ur URL:en är språk-
            // oberoende; ort ur location-scopad microdata ("Drammen"). NO-sidorna
            // saknar .se-sidornas Google Maps-länk → geokodning via "venue, ort"
            // (countrycodes=se,dk,no i Nominatim; isForeignAddress släppte NO/DK
            // 2026-07-02). "På ytan"-täckning av Norge per användarbeslut.
            sitemapUrl: 'https://www.tickster.com/sitemap.xml',
            urlPatterns: [/\/no\/nb\/events\/[a-z0-9]+\/\d{4}-\d{2}-\d{2}/i],
            urlDateRegex: /\/events\/[a-z0-9]+\/(?<year>\d{4})-(?<month>\d{2})-(?<day>\d{2})/,
            maxUrls: 400,
            ...TICKSTER_DESC,
        },
        updateFrequency: 'every-3d',
        contentSweep: TICKSTER_DESC_SWEEP,
        status: 'experimental',
        maxSavedPerRun: 300,
        discovery: { method: 'probe-sitemap', probeUrl: 'https://www.tickster.com/sitemap.xml', date: '2026-07-02' },
        notes: 'Probe 2026-07-02: 389 /no/nb/events/-URL:er i samma sitemap som tickster-sitemap (urlDateRegex förfiltrerar fönstret; många är arkiv 2022–2024). Norska grannevent "på ytan".',
        lastVerified: '2026-07-02',
    },
    {
        id: 'nortic',
        hostName: 'Nortic',
        region: 'national',
        engine: 'nortic',
        config: {},
        updateFrequency: 'every-3d',
        status: 'active',
        maxSavedPerRun: 1200,
        discovery: { method: 'manual', probeUrl: 'https://www.nortic.se/api/json/shows', date: '2026-07-02' },
        notes: 'Probe 2026-07-02: DOKUMENTERAT öppet API (nortic.se/api/events) — /api/json/shows ger ~3000 produktioner/~14000 föreställningar i ETT anrop. Smoke: 5497 shows i 30d-fönstret → ~930 event efter serie-dedup per (produktion, arena). 100% pris (minPrice/maxPrice!), 99,9% koordinater — MEN arenaLongitude/arenaLatitude är FÖRVÄXLADE (swappas + bounds-valideras i motorn). Tyngd i sydost (Karlskrona/Kalmar/Visby/Ystad). Egen URL-domän → dedup-säkert mot Tickster.',
        lastVerified: '2026-07-02',
    },
    {
        id: 'sodra-teatern',
        hostName: 'Södra Teatern',
        region: 'stockholm',
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://sodrateatern.com/sitemap.xml',
            // /evenemang/<kategori>/<slug>/ — musik-show, annat, etc.
            urlPatterns: [/\/evenemang\/[a-z0-9-]+\/[a-z0-9-]+\/?$/i],
            defaultCity: 'Stockholm',
        },
        updateFrequency: 'every-3d',
        status: 'experimental',
        discovery: { method: 'probe-sitemap', probeUrl: 'https://sodrateatern.com/sitemap.xml', date: '2026-06-10' },
        notes: 'Probe 2026-06-10: DevTools-scout visade 0 XHR (server-renderat). Sitemap har 54 /evenemang/-URLs; JSON-LD saknar Event/startDate så datum (t.ex. "14 juni 2026") + "kl HH.MM" plockas ur sidtext via cheerie-fallback.',
        lastVerified: '2026-06-10',
    },
    {
        id: 'visit-ostersund',
        hostName: 'Visit Östersund',
        region: 'ostersund',
        engine: 'sitemap',
        config: {
            // sitemap_index → enginen expanderar evenemang-sitemap{1,2}.xml (~245 URLs).
            sitemapUrl: 'https://visitostersund.se/sitemap_index.xml',
            urlPatterns: [/\/evenemang\/[a-z0-9][a-z0-9-]{2,}\/?$/i],
            defaultCity: 'Östersund',
            maxUrls: 300,
            // Fakta-rutans platsfält (14/11 2026) bär lokalnamnet ("Storsjö-
            // teatern") ELLER, när lokalen saknar namn, hela adressen:
            //   <div class="plats data-field"> Arenavägen 27, 83132 Östersund, Sweden </div>
            // Adressformen (postnummer i fältet) läses som gatuadress, så
            // hockeymatcherna m.fl. geokodas på gatan i stället för på orten.
            detailPlaceRegex: {
                address: /<div class="plats data-field">\s*([^<]*?\b\d{3} ?\d{2} [^<,]+?)(?:,\s*Sweden)?\s*<\/div>/,
            },
            // 28/11 (#300): faktarutan skriver "04 december - 12 december 2026" och motorn
            // tog slutdagen (17 event stod på fel dag, t.ex. Julbord på Tiki 12/12 i stället
            // för 4/12). Nu startdagen med klockslag; slutdagen följer med som endDate, så
            // pågående event ligger kvar. Provkört: 219 event, 135 i fönstret.
            detailDateSelector: '.kontakt-wrap',
            detailDateRangeStart: true,
        },
        // Läker de kända eventen efter datumfixen 28/11 (före: platsfixen 14/11).
        contentSweep: '2026-11-28',
        // Fokusstad 2026-08-09: 129 av 137 hittade event låg utanför 30d-fönstret.
        windowDays: 180,
        updateFrequency: 'every-3d',
        status: 'experimental',
        discovery: { method: 'probe-sitemap', probeUrl: 'https://visitostersund.se/sitemap_index.xml', date: '2026-06-11' },
        notes: 'Probe 2026-06-11: dedikerade evenemang-sitemap{1,2}.xml (~245 URLs). JSON-LD @type=Event men utan startDate → datum ("14 juni 2026") ur sidtext via cheerie-fallback. Turistbyråns officiella evenemangskalender (Jamtli, biathlon-VM m.m.). Dry-run: 74 i 30d-fönstret.',
        lastVerified: '2026-06-11',
    },
    {
        id: 'fhosd-osd',
        hostName: 'OSD / Folkets Hus Östersund',
        region: 'ostersund',
        engine: 'sitemap',
        config: {
            // osd.nu är en tom WP-placeholder — riktiga sajten är fhosd.se
            // (Joomla). Joomla-sitemapen saknar detaljsidorna, men översikts-
            // sidan listar allt i statisk HTML → HTML-katalog-läget.
            sitemapUrl: 'https://www.fhosd.se/evenemang/oversikt',
            isHtmlCatalog: true,
            urlPatterns: [/\/evenemang\/evenemangskalender\/[a-z0-9][a-z0-9-]{2,}\/?$/i],
            defaultCity: 'Östersund',
            maxUrls: 100,
        },
        // Fokusstad 2026-08-09: hela höst/vår-programmet t.o.m. mars 2027 låg utanför fönstret.
        windowDays: 180,
        updateFrequency: 'every-3d',
        status: 'experimental',
        notes: 'Agent-probe 2026-07-27: 27 kommande event t.o.m. mars 2027 (PB-Hallen/Arnljotsalen — Dina Ögon, Babblarna m.fl.). Datum radbrutet "21 mar." + "2027" — textparsern klarar det.',
        lastVerified: '2026-07-27',
        discovery: { method: 'probe-sitemap', probeUrl: 'https://www.fhosd.se/evenemang/oversikt', date: '2026-07-27', rawEventCount: 27, notes: 'osd.nu = placeholder; fhosd.se är den levande sajten.' },
    },
    {
        id: 'storsjoyran',
        hostName: 'Storsjöyran',
        region: 'ostersund',
        engine: 'sitemap',
        config: {
            // Säsongskälla: festivalen 31 juli–1 aug 2026. Artistsidorna har
            // "fredag 31 juli"-text som parsern tar; klockslag finns bara på
            // /spelschema/ (ej maskinläsbart) → hasSpecificTime=false.
            sitemapUrl: 'https://www.yran.se/artist-sitemap.xml',
            urlPatterns: [/\/artist\/[a-z0-9][a-z0-9-]{2,}\/?$/i],
            defaultCity: 'Östersund',
            maxUrls: 50,
        },
        updateFrequency: 'daily',
        status: 'experimental',
        notes: 'Agent-probe 2026-07-27: 36 artistsidor (The Ark, Golf m.fl.). SÄSONG: stäng av/låt fönstret klippa efter 1 aug. Krogstråket (~56 punkter) är en enda sida — går ej med befintliga engines.',
        lastVerified: '2026-07-27',
        discovery: { method: 'probe-sitemap', probeUrl: 'https://www.yran.se/artist-sitemap.xml', date: '2026-07-27', rawEventCount: 36 },
    },
    {
        id: 'jamtli',
        hostName: 'Jamtli',
        region: 'ostersund',
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://www.jamtli.com/ajde_events-sitemap.xml',
            // /kalendarium/<slug>/ på svenska; blacklista engelska /en/-dubbletter.
            urlPatterns: [/\/kalendarium\/[a-z0-9][a-z0-9-]{2,}\/?$/i],
            urlBlacklist: [/\/en\//i],
            defaultCity: 'Östersund',
            maxUrls: 200,
            // EN anläggning (14/11 2026): adress och kartnål står i sidfoten
            // på varje sida - "Museiplan 2, 831 31 Östersund" och länken
            // google.se/maps/place/Jamtli/@…!3d63.1874871!4d14.6366452.
            // Utan dem låg 39 av 42 event på Östersunds mittpunkt. Sidans
            // egen "Plats:"-rad ("Start på Torget, friluftsmuseet.") behålls
            // som namn när den finns.
            defaultVenue: 'Jamtli',
            detailPlaceRegex: {
                address: /(Museiplan 2, 831 31 Östersund)/,
                coords: /google\.se\/maps\/place\/Jamtli\/[^"]*!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/,
            },
        },
        // Läker de kända eventen efter platsfixen 14/11.
        contentSweep: '2026-11-14',
        // Fokusstad 2026-08-09: 87 av 89 hittade event låg utanför 30d-fönstret.
        windowDays: 180,
        updateFrequency: 'every-3d',
        status: 'experimental',
        notes: 'Probe 2026-06-24 (round3): 177 URLs i ajde_events-sitemap.xml (sv + en). Ingen JSON-LD startDate → datum ur sidtext. Friluftsmuseum i Östersund (defaultCity korrigerad från auto-genererade venue-namnet "Jamtli").',
        lastVerified: '2026-07-02',
        discovery: { method: 'probe-sitemap', probeUrl: 'https://www.jamtli.com/ajde_events-sitemap.xml', date: '2026-06-24' },
    },
    // ─── CIRKUS STOCKHOLM — Puppeteer hela vägen (WAF blockerar vanlig fetch) ─
    // Gamla `cirkus`-källan (sitemap-events.xml) somnade 27/7: Vercel-WAF:en
    // svarar 429 "blocked" på ALLT som inte är en riktig browser — men den
    // SLÄPPER headless Chrome (reprobat 13/9). Sajten är dessutom ombyggd
    // (Next.js/Payload, Payload-API:t är låst med 403): kalendern bor på
    // /sv/evenemang/<kategori>/ med lazy-loadade kort (browserScrolls) och
    // detaljsidor på /sv/evenemang/<slug>/ med full JSON-LD @type=Event.
    // useBrowser täcker BÅDE katalog och detaljsidor i sitemap-motorn, så
    // ingen egen motor behövs. ~21 aktiva föreställningar vid bygget.
    ...['konsert', 'musikal', 'humor', 'dans'].map((cat): Source => ({
        id: `cirkus-${cat}`,
        hostName: 'Cirkus Stockholm',
        region: 'stockholm',
        engine: 'sitemap',
        config: {
            sitemapUrl: `https://cirkus.se/sv/evenemang/${cat}/`,
            isHtmlCatalog: true,
            useBrowser: true,
            browserSettleMs: 3000,
            browserScrolls: 8,
            // Detaljsidor direkt under /sv/evenemang/ — kategorisidorna själva
            // exkluderas (annars skrapas landningssidor som "event").
            urlPatterns: [/\/sv\/evenemang\/(?!(?:konsert|musikal|humor|dans|show|familj|teater)\/?$)[^/#?]+\/?$/i],
            defaultCity: 'Stockholm', defaultVenue: 'Cirkus',
            maxUrls: 40,
        },
        updateFrequency: 'weekly',
        status: 'experimental',
        windowDays: 180,
        notes: `Cirkus kategorisida ${cat} — Puppeteer för katalog OCH detalj (WAF:en 429:ar vanlig fetch). Detaljsidorna bär JSON-LD Event.`,
        lastVerified: '2026-09-13',
        discovery: { method: 'manual', probeUrl: `https://cirkus.se/sv/evenemang/${cat}/`, date: '2026-09-13' },
    })),
    {
        id: 'dansenshus',
        hostName: 'Dansens Hus',
        region: 'stockholm',
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://dansenshus.se/sitemap-post-type-dh_event.xml',
            // /program/SLUG/ på svenska; blacklista engelska /en/program/-dubbletter.
            urlPatterns: [/\/program\/[^/]+\/?$/i],
            urlBlacklist: [/\/en\//i],
            defaultCity: 'Stockholm',
            // "Spelas på" (14/11 2026) pekar ut scenen per föreställning, med
            // husets egen kartnål i länken (!3d<lat>!4d<lng>):
            //   <strong>Spelas på</strong></p><p> <a href="https://www.google.com/maps/place/
            //   Dansens+Hus+Elverket/@…!3d59.3358014!4d18.0881043">Elverket, Linnégatan 69 </a>
            // Spelplatserna är FLERA (Barnhusgatan 12-14, Elverket på Linnégatan
            // 69, Mårbackagatan 11), så adress och nål läses per sida. Namnet
            // är alltid "Dansens Hus". Alla 44 låg på Stockholms mittpunkt.
            defaultVenue: 'Dansens Hus',
            detailPlaceRegex: {
                address: /<strong>\s*Spelas på\s*<\/strong>\s*<\/p>\s*<p>\s*<a[^>]*>\s*[^<,]+,\s*([^<]+?)\s*</,
                coords: /<strong>\s*Spelas på\s*<\/strong>\s*<\/p>\s*<p>\s*<a[^>]*href="https:\/\/www\.google\.com\/maps\/place\/[^"]*!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)"/,
            },
        },
        // Läker de kända eventen efter platsfixen 14/11.
        contentSweep: '2026-11-14',
        updateFrequency: 'every-3d',
        notes: 'Probe 2026-06-08: 1338 URLs i sitemap-post-type-dh_event.xml (sv + en).',
        lastVerified: '2026-06-08',
    },

    {
        id: 'gso',
        hostName: 'Göteborgs Symfoniker',
        region: 'goteborg',
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://www.gso.se/wp-sitemap-posts-event-1.xml',
            urlPatterns: [/\/program\/[^/]+\/[^/]+\/?$/i],
            defaultCity: 'Göteborg',
        },
        updateFrequency: 'every-3d',
        notes: 'Probe 2026-06-08: wp-sitemap-posts-event, JSON-LD @type=Event + startDate.',
        lastVerified: '2026-06-08',
    },
    {
        id: 'stora-teatern-gbg',
        hostName: 'Stora Teatern',
        region: 'goteborg',
        engine: 'wp-rest',
        config: {
            // sitemap.xml serverar HTML (trasig) → wp/v2-REST är enda strukturerade
            // vägen. API:t ger bara publiceringsdatum, så fetchDetailPage skannar
            // /sv/program/<slug> efter svensk text-datum ("22 aug 2026").
            baseUrl: 'https://storateatern.se',
            variant: 'wp-v2',
            defaultCity: 'Göteborg',
            // En-venue-sajt (#298, 29/11 2026): eventen stod på stadens mittpunkt med
            // staden som plats. Lokalen geokodas på egen punkt (kontrollerat).
            defaultVenue: 'Stora Teatern',
            fetchDetailPage: true,
            // 12/10: helsides-skanningen tog "På gång"-hjulets första kort
            // ("15 okt 2026") på passerade föreställningar — 70 av 106 på
            // 2026-10-15 utan klockslag. Datumet BARA ur sidans egen
            // "Speltillfällen"-lista (första kommande, med klockslag).
            detailDateRegex: /event__sidebar__dates"[^>]*>([\s\S]*?)event__sidebar__prices/,
            // 1345 event-poster totalt (mest arkiv). API:t sorterar på publicerings-
            // datum desc → nyast publicerat = aktuell/kommande säsong. Cap 5 sidor
            // (250) räcker för det kommande programmet; resten är passerade.
            maxPages: 5,
            // EN lokal (14/11 2026): namn ur sidans JSON-LD ("location": Place,
            // "name": "Stora Teatern"), adress och kartlänk ur sidfoten:
            //   Stora Teatern<br />Kungsparken 1<br> <a href="http://maps.google.com/?q=57.70260450000001,11.97059319999994">
            // Utan dem låg 39 av 52 event på Göteborgs mittpunkt.
            detailPlace: {
                venue: /"@type":\s*"Place",\s*"name":\s*"(Stora Teatern)"/,
                address: /Stora Teatern<br\s*\/?>\s*([^<]+?)\s*<br/,
                coords: /maps\.google\.com\/\?q=(-?\d+\.\d+),(-?\d+\.\d+)/,
            },
        },
        updateFrequency: 'every-3d',
        // Engångssvep 14/11: kända event får lokal och koordinater (förra
        // svepet 12/10 gällde dag + klockslag).
        contentSweep: '2026-11-14',
        status: 'experimental',
        notes: 'Probe 2026-06-30: /wp-json/wp/v2/event (1345 poster, mest arkiv). Ingen användbar XML-sitemap (sitemap.xml=HTML). API-date=publiceringsdatum → fetchDetailPage extraherar riktigt event-datum ur detaljsidans text ("22 aug 2026"). maxPages=5 (nyast publicerat = kommande säsong). Spelhus i Göteborg.',
        lastVerified: '2026-06-30',
        discovery: { method: 'probe-wp', probeUrl: 'https://storateatern.se/wp-json/wp/v2/event', date: '2026-06-30' },
    },
    {
        id: 'liljevalchs',
        hostName: 'Liljevalchs Konsthall',
        region: 'stockholm',
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://liljevalchs.se/tribe_events-sitemap.xml',
            urlPatterns: [/\/kalender\/[^/]+\/?$/i],
            defaultCity: 'Stockholm',
            // En-venue-sajt (#298, 29/11 2026): eventen stod på stadens mittpunkt med
            // staden som plats. Lokalen geokodas på egen punkt (kontrollerat).
            defaultVenue: 'Liljevalchs konsthall',
        },
        updateFrequency: 'every-3d',
        notes: 'Probe 2026-06-08: Tribe Events Calendar sitemap, svensk text-datum.',
        lastVerified: '2026-06-08',
    },
    {
        id: 'stampen',
        hostName: 'Stampen',
        region: 'stockholm',
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://stampen.se/mec-events-sitemap.xml',
            urlPatterns: [/\/events\/[a-z0-9][a-z0-9-]{2,}\/?$/i],
            defaultCity: 'Stockholm',
            // 727 URLs varav merparten arkiv sedan 2017 — lastmod-sortering
            // + cap plockar de 200 senast ändrade (= aktuellt program).
            maxUrls: 200,
        },
        updateFrequency: 'every-3d',
        status: 'experimental',
        notes: 'Probe 2026-06-24 (round3): 727 URLs i mec-events-sitemap.xml (Modern Events Calendar), JSON-LD Event + startDate per sida. Jazzpub i Gamla Stan, Stockholm (defaultCity korrigerad från auto-genererade venue-namnet "Stampen").',
        lastVerified: '2026-07-02',
        discovery: { method: 'probe-sitemap', probeUrl: 'https://stampen.se/mec-events-sitemap.xml', date: '2026-06-24' },
    },
    {
        id: 'tekniskamuseet',
        hostName: 'Tekniska Museet',
        region: 'stockholm',
        engine: 'sitemap',
        config: {
            // 29/11 2026 (#298): sajten bytte sajtkarta (calendar-event-sitemap.xml
            // gav 404 sedan 22/11, 0 event tre körningar i rad). Eventen ligger nu
            // under /event/ i event-sitemap.xml.
            sitemapUrl: 'https://www.tekniskamuseet.se/event-sitemap.xml',
            urlPatterns: [/\/event\/[^/]+\/?$/i],
            defaultCity: 'Stockholm',
            // En-venue-sajt (#298, 29/11 2026): eventen stod på stadens mittpunkt med
            // staden som plats. Lokalen geokodas på egen punkt (kontrollerat).
            defaultVenue: 'Tekniska museet',
        },
        updateFrequency: 'every-3d',
        notes: 'Probe 2026-06-08: calendar-event-sitemap, svensk text-datum.',
        lastVerified: '2026-06-08',
    },

    {
        id: 'hallwylska',
        hostName: 'Hallwylska Museet',
        region: 'stockholm',
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://hallwylskamuseet.se/wp-sitemap-posts-shm_event-1.xml',
            urlPatterns: [/\/pa-gang\/kalender\/[^/]+\/?$/i],
            defaultCity: 'Stockholm',
        },
        updateFrequency: 'every-3d',
        notes: 'Probe 2026-06-08: wp-sitemap-posts-shm_event, /pa-gang/kalender/-events.',
        lastVerified: '2026-06-08',
    },
    {
        id: 'visiteskilstuna',
        hostName: 'Visit Eskilstuna — Evenemangsguiden',
        region: 'eskilstuna',
        engine: 'sitevision',
        config: {
            urls: ['https://visiteskilstuna.se/evenemangsguiden/evenemangsguiden'],
            defaultCity: 'Eskilstuna',
            restApi: { url: 'https://visiteskilstuna.se/rest-api/Evenemang' },
            // Arrangörerna registrerar själva sina event — guiden är källan,
            // inte arrangören (Visit Eskilstuna mejlade 12/10: "missvisande
            // att Visit Eskilstuna står som arrangör"). hostName ovan är bara
            // reserv när detaljsidan saknar arrangör.
            detailOrganizer: true,
        },
        updateFrequency: 'every-3d',
        // Engångssvep: kända event byter guidens namn mot arrangören.
        contentSweep: '2026-10-12',
        status: 'experimental',
        notes: 'Eskilstuna kommuns/Visit Eskilstunas gemensamma eventguide (SiteVision RESTApp "Evenemang"). ETT anrop bär hela kalendern: 556 event vid upptäckt, alla framtida, 98,6 % med klockslag, 100 % bild, venue-namn (geocodas mot Eskilstuna). Beskrivningar är API-trunkerade (~200 tecken). type=other (~26) = utställningar, ej hämtade.',
        lastVerified: '2026-07-22',
        discovery: {
            method: 'manual',
            probeUrl: 'https://visiteskilstuna.se/rest-api/Evenemang/events?num=200&query=&count=0&page=1&type=event&timestamp=0&filters=%7B%22type%22%3A%22event%22%7D',
            date: '2026-07-22',
            rawEventCount: 556,
            notes: 'API-URL ur AppRegistry.registerInitialState i sid-HTML; param-signaturen (num/query/count/page/type/timestamp/filters) ur Vue-bundelns query-builder — filters-param obligatorisk, annars 500.',
        },
    },
    {
        id: 'parkenzoo',
        hostName: 'Parken Zoo',
        region: 'eskilstuna',
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://parkenzoo.se/event-sitemap.xml',
            urlPatterns: [/\/kalender\/[^/]+\/?$/i],
            defaultCity: 'Eskilstuna',
        },
        updateFrequency: 'every-3d',
        notes: 'Probe 2026-06-08: event-sitemap.xml, /kalender/-events (nöjespark).',
        lastVerified: '2026-06-08',
    },
    {
        id: 'louisdegeer',
        hostName: 'Louis De Geer Konsert & Kongress',
        region: 'norrkoping',
        // OMBYGGD 13/9 efter karantän 30/8: sajten gjordes om och
        // evenemang-sitemap.xml försvann (404, ingen robots.txt) — men wp-json
        // lever med posttypen `evenemang`. API-contentet saknar eventdatum;
        // det står på detaljsidan efter kalenderikonen
        // (<i class="… fa-calendar-days"></i>5 mars 2027) → detailDateRegex.
        engine: 'wp-rest',
        config: {
            baseUrl: 'https://louisdegeer.se',
            variant: 'wp-v2',
            endpoint: '/wp-json/wp/v2/evenemang',
            defaultCity: 'Norrköping',
            detailDateRegex: /fa-calendar-days"><\/i>([^<]+)</,
        },
        // Fokusstad 2026-08-09: 208 av 214 hittade event låg utanför 30d-fönstret
        // — konserthuset släpper hela säsongen på en gång.
        windowDays: 180,
        updateFrequency: 'every-3d',
        notes: 'Probe 2026-06-08: evenemang-sitemap.xml (konserthus Norrköping). 13/9: sitemap borta → wp-v2/evenemang + detailDateRegex på kalenderikonen.',
        lastVerified: '2026-09-13',
    },
    {
        id: 'nbv',
        hostName: 'NBV',
        region: 'riks',
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://nbv.se/event-sitemap.xml',
            urlPatterns: [/\/arrangemang\/[^/]+\/?$/i],
            // "Om arrangemanget"-kortet (bg-blue-100): "Venue, Gata" + "123 45 ORT".
            // "Fler arrangemang"-korten längre ned har samma <p> men med SIN ort — därav scopningen.
            detailPlaceSelector: 'section.bg-blue-100[aria-labelledby^="eventcard-title"] p.flex-col',
        },
        updateFrequency: 'every-3d',
        // Engångssvep: kända event på null-ön får eventkortets plats.
        contentSweep: '2026-10-13',
        notes: 'Probe 2026-06-08: event-sitemap.xml, /arrangemang/ (studieförbund, rikstäckande). '
            + '12/10: ingen JSON-LD Event → 50 event på null-ön som "Sverige"; platsen ur eventkortet via detailPlaceSelector.',
        lastVerified: '2026-06-08',
    },

    {
        id: 'varmlandsmuseum',
        hostName: 'Värmlands Museum',
        region: 'karlstad',
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://varmlandsmuseum.se/event-sitemap.xml',
            urlPatterns: [/\/aktivitet\/[^/]+\/?$/i],
            defaultCity: 'Karlstad', defaultVenue: 'Värmlands museum',
        },
        updateFrequency: 'every-3d',
        notes: 'Probe 2026-06-08: event-sitemap.xml, /aktivitet/ (länsmuseum).',
        lastVerified: '2026-06-08',
    },
    {
        id: 'kalmarlansmuseum',
        hostName: 'Kalmar Läns Museum',
        region: 'kalmar',
        engine: 'sitemap',
        // Återaktiverad 2026-07-04: multi-h1-fixen i cheerioFallback tar nu
        // eventtitelns h1 (den som matchar og:title) istället för sajtloggan.
        config: {
            sitemapUrl: 'https://kalmarlansmuseum.se/events-sitemap.xml',
            urlPatterns: [/\/evenemang\/[^/]+\/?$/i],
            defaultCity: 'Kalmar',
            // En-venue-sajt (#298, 29/11 2026): eventen stod på stadens mittpunkt med
            // staden som plats. Lokalen geokodas på egen punkt (kontrollerat).
            defaultVenue: 'Kalmar läns museum',
        },
        // Fokusstad 2026-08-09.
        windowDays: 180,
        updateFrequency: 'every-3d',
        notes: 'Probe 2026-06-08: events-sitemap.xml, /evenemang/ (länsmuseum).',
        lastVerified: '2026-06-08',
    },
    {
        id: 'kalmar-konstmuseum',
        hostName: 'Kalmar Konstmuseum',
        region: 'kalmar',
        engine: 'wp-rest',
        config: {
            baseUrl: 'https://www.kalmarkonstmuseum.se',
            variant: 'tribe',
            defaultCity: 'Kalmar',
        },
        windowDays: 180,
        updateFrequency: 'every-3d',
        status: 'experimental',
        notes: 'Fokusstad Kalmar 2026-08-09. The Events Calendar med ÖPPEN tribe-REST '
            + '— men tom vid upptäckt ("0 evenemang har hittats", sista eventet 8 aug). '
            + 'Lagd som beredskap: höstprogrammet dyker upp av sig självt. '
            + 'OBS: wp-sitemap-taxonomies-tribe_events_cat-1.xml är en FÄLLA — dess 49 '
            + 'URL:er är kategorisidor, inte event (bulk-probe rapporterar PASS på dem).',
        lastVerified: '2026-08-09',
        discovery: { method: 'probe-wp', probeUrl: 'https://www.kalmarkonstmuseum.se/wp-json/tribe/events/v1/events', date: '2026-08-09', rawEventCount: 0 },
    },
    {
        id: 'kalmar-slott',
        hostName: 'Kalmar Slott',
        region: 'kalmar',
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://kalmarslott.se/events-sitemap.xml',
            urlPatterns: [/\/evenemang\/[a-z0-9][a-z0-9-]{2,}\/?$/i],
            // Samma event finns på /en/, /de/ och /da/ — bara svenska.
            urlBlacklist: [/\/(?:en|de|da)\//i],
            defaultCity: 'Kalmar',
            // En-venue-sajt (#298, 29/11 2026): eventen stod på stadens mittpunkt med
            // staden som plats. Lokalen geokodas på egen punkt (kontrollerat).
            defaultVenue: 'Kalmar slott',
            maxUrls: 200,
        },
        windowDays: 180,
        updateFrequency: 'every-3d',
        status: 'experimental',
        notes: 'Bulk-probe 2026-08-09 (fokusstad Kalmar): 31 event-URLs i dedikerad events-sitemap.',
        lastVerified: '2026-08-09',
        discovery: { method: 'probe-sitemap', probeUrl: 'https://kalmarslott.se/events-sitemap.xml', date: '2026-08-09', rawEventCount: 31 },
    },
    // Avfärdade i fokusstadsrundan 2026-08-09 (Kalmar/Borås/Norrköping/
    // Östersund) — proba INTE om utan ny information:
    //   byteatern.se        — ajde_events-CPT finns men REST ger [] och det
    //                         saknas ajde_events-sitemap; produktionerna är
    //                         vanliga sidor utan datum i markup.
    //   estradnorr.se       — SiteVision (kulturjamtlandharjedalen.se), 17
    //                         programsidor utan speldatum i sidtexten.
    //   cnema.se            — post-sitemap har 5 URL:er totalt.
    //   son.se              — SPA som svarar 200 på allt; konserterna bärs
    //                         ändå av 'louisdegeer' (SON spelar där).
    //   textilmuseet.se, boraskonstmuseum.se, kulturhuset.boras.se,
    //   boraszoo.se, gamlateatern.se — ingen sitemap/DNS-svar; Borås
    //                         kulturhus-program ligger i 'boras-com'.
    //   kolmarden.com       — sitemap utan event-URL:er (nöjespark = öppettider).
    {
        id: 'dalarnasmuseum',
        hostName: 'Dalarnas Museum',
        region: 'dalarna',
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://dalarnasmuseum.se/ajde_events-sitemap.xml',
            urlPatterns: [/\/events\/[^/]+\/?$/i],
            defaultCity: 'Falun',
            // En-venue-sajt (#298, 29/11 2026): eventen stod på stadens mittpunkt med
            // staden som plats. Lokalen geokodas på egen punkt (kontrollerat).
            defaultVenue: 'Dalarnas museum',
        },
        updateFrequency: 'every-3d',
        notes: 'Probe 2026-06-08: ajde_events-sitemap.xml, /events/ (länsmuseum).',
        lastVerified: '2026-06-08',
    },
    {
        id: 'skokloster',
        hostName: 'Skoklosters Slott',
        region: 'uppsala',
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://skoklostersslott.se/wp-sitemap-posts-shm_event-1.xml',
            urlPatterns: [/\/kalender\/[^/]+\/?$/i],
            defaultCity: 'Bålsta',
        },
        updateFrequency: 'every-3d',
        notes: 'Probe 2026-06-08: wp-sitemap-posts-shm_event (SHM-nätverket), /kalender/.',
        lastVerified: '2026-06-08',
    },
    {
        id: 'blekingemuseum',
        hostName: 'Blekinge Museum',
        region: 'karlskrona',
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://blekingemuseum.se/event-sitemap.xml',
            urlPatterns: [/\/events\/[^/]+\/?$/i],
            defaultCity: 'Karlskrona',
        },
        updateFrequency: 'every-3d',
        notes: 'Probe 2026-06-08: event-sitemap.xml, /events/ (länsmuseum).',
        lastVerified: '2026-06-08',
    },
    {
        id: 'vastmanlandsmuseum',
        hostName: 'Västmanlands Läns Museum',
        region: 'vasteras',
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://vastmanlandslansmuseum.se/wp-sitemap-posts-evenemang-1.xml',
            urlPatterns: [/\/evenemang\/[^/]+\/?$/i],
            defaultCity: 'Västerås',
            // En-venue-sajt (#298, 29/11 2026): eventen stod på stadens mittpunkt med
            // staden som plats. Lokalen geokodas på egen punkt (kontrollerat).
            defaultVenue: 'Västmanlands läns museum, Karlsgatan 2',
        },
        updateFrequency: 'every-3d',
        notes: 'Probe 2026-06-08: wp-sitemap-posts-evenemang, /evenemang/ (länsmuseum).',
        lastVerified: '2026-06-08',
    },
    {
        id: 'kulturen',
        hostName: 'Kulturen i Lund',
        region: 'lund',
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://www.kulturen.com/intervaro_event-sitemap.xml',
            urlPatterns: [/\/program\/kalendarium\/[^/]+\/?$/i],
            defaultCity: 'Lund',
        },
        updateFrequency: 'every-3d',
        notes: 'Probe 2026-06-08: intervaro_event-sitemap, /program/kalendarium/ (friluftsmuseum).',
        lastVerified: '2026-06-08',
    },
    {
        id: 'lunds-universitet',
        hostName: 'Lunds universitet',
        region: 'lund',
        engine: 'sitemap',
        config: {
            // Drupal-kalendern exponerar event bara via RSS (<link>-element, ej
            // <loc>/<a href>). isHtmlCatalog + RSS-link-extraktorn plockar de 50
            // /evenemang/-URL:erna; detaljsidan saknar JSON-LD men har svensk
            // text-datum ("30 juni 2026" + "kl 10:00") som fältplockas vidare.
            sitemapUrl: 'https://www.lu.se/calendar/rss',
            isHtmlCatalog: true,
            urlPatterns: [/\/evenemang\/[a-z0-9][a-z0-9-]+/i],
            defaultCity: 'Lund',
            maxUrls: 60,
        },
        updateFrequency: 'every-3d',
        status: 'experimental',
        notes: 'Probe 2026-06-30: /calendar/rss = 50 framtida event (Tid: i description). Ingen XML-sitemap/JSON-LD; RSS <link> → detaljsidans text-datum. Universitet, Lund.',
        lastVerified: '2026-06-30',
        discovery: { method: 'probe-sitemap', probeUrl: 'https://www.lu.se/calendar/rss', date: '2026-06-30' },
    },
    {
        id: 'livrustkammaren',
        hostName: 'Livrustkammaren',
        region: 'stockholm',
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://livrustkammaren.se/wp-sitemap-posts-shm_event-1.xml',
            urlPatterns: [/\/besok\/kalender\/[^/]+\/?$/i],
            defaultCity: 'Stockholm',
        },
        updateFrequency: 'every-3d',
        notes: 'Probe 2026-06-08: SHM-nätverket, /besok/kalender/.',
        lastVerified: '2026-06-08',
    },
    {
        id: 'armemuseum',
        hostName: 'Armémuseum',
        region: 'stockholm',
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://armemuseum.se/event-sitemap.xml',
            urlPatterns: [/\/event\/[^/]+\/?$/i],
            defaultCity: 'Stockholm',
            // En-venue-sajt (#298, 29/11 2026): eventen stod på stadens mittpunkt med
            // staden som plats. Lokalen geokodas på egen punkt (kontrollerat).
            defaultVenue: 'Armémuseum',
        },
        updateFrequency: 'every-3d',
        notes: 'Probe 2026-06-08: event-sitemap.xml, /event/ (museum).',
        lastVerified: '2026-06-08',
    },

    {
        id: 'uppsala',
        hostName: 'Destination Uppsala',
        region: 'uppsala',
        engine: 'wp-rest',
        config: {
            // 1/11: www. 301:ar till apex-domänen UTAN sökväg (BunnyCDN) — alla
            // www-anrop gav startsidan → 0 event sedan 9/10. Apex-domänen direkt.
            baseUrl: 'https://destinationuppsala.se',
            variant: 'wp-v2',
            defaultCity: 'Uppsala',
            fetchDetailPage: true,
            maxPages: 6,  // 300 events max — annars tar fetch-loopen 30+ min
        },
        // 14/11: 238-245 av 300 hämtade poster föll utanför 30-dagarsfönstret
        // (volymlarmet: 300 mot golvet 608). Uppsala är orten där Happymap
        // leder mest (945 mot 336 i förvalet) - julens och vårens program
        // ligger i API:t men kastades. Samma spak som fokusstäderna 9/8.
        windowDays: 180,
        updateFrequency: 'every-3d',
        lastVerified: '2026-11-01',
        notes: 'Probe 2026-06: 1217 events totalt. fetchDetailPage cap=300 för rimlig körtid. API:t (wp/v2) har TOMT excerpt/content/featuredmedia — bild hämtas via detalj-sidans og:image (event-specifik). Beskrivning saknas helt på sidorna (ingen og:description/JSON-LD). '
            + '1/11: www-hosten tappade sökvägen i redirecten → apex-domän (se config).',
    },
    {
        id: 'helsingborg',
        hostName: 'Helsingborgs Stad',
        region: 'helsingborg',
        engine: 'wp-rest',
        config: {
            baseUrl: 'https://www.helsingborg.se',
            variant: 'wp-v2',
            defaultCity: 'Helsingborg',
            // Plats ur detaljsidan (14/11 2026, se MUNICIPIO_DETAIL_PLACE):
            // 120 kommande event låg på stadens mittpunkt.
            fetchDetailPage: true,
            detailPlace: MUNICIPIO_DETAIL_PLACE,
            // fetchDetailPage slår annars också på detaljsidans DATUM-reserv
            // för poster utan datum i API-texten (ca 45 av 100) — då hämtas
            // de sidorna vid VARJE körning, ~12 min per natt. Av här: datum-
            // urvalet ska vara oförändrat av platsfixen. (Sidans JSON-LD bär
            // "startDate" - se notes om man vill ta in de eventen.)
            detailDateFallback: false,
        },
        // Läker de kända eventen efter platsfixen 14/11.
        contentSweep: '2026-11-14',
        updateFrequency: 'daily',
        disabled: true,
        notes: 'AVSTÄNGD 28/11 2026 (#300) — ERSATT av `helsingborg-event` (sitemap + JSON-LD, samma adresser). '
            + 'Probe 2026-06: 369 events. wp/v2 + content-parser + _embed (image + terms). '
            + '14/11: plats ur detaljsidan (detailPlace), med detailDateFallback: false så de ~450 av 1 000 poster som saknar datum i '
            + 'API-texten inte hämtas varje natt. De posterna har riktigt datum i sidans JSON-LD ("startDate"): en detailDateRegex mot '
            + 'den skulle kunna ge upp till ~450 event till (ej gjort: ändrar urvalet, och kräver ett sätt att minnas passerade poster).',
    },
    {
        id: 'helsingborg-event',
        hostName: 'Helsingborgs Stad',
        region: 'helsingborg',
        // 28/11 (#300): ersätter wp-rest-posten `helsingborg`, som hoppade över de
        // ~450 poster som saknar datum i API-texten (53 event i fönstret mot Runt
        // knutens 151). Sitemapen bär alla 892 /event/-sidor och varje sida har
        // JSON-LD med startDate (nästa tillfälle), eventSchedule, lokal, adress och
        // koordinater. Samma adresser som wp-rest-posten sparade.
        // Två fällor, båda med eget val i motorn:
        //  - JSON-LD-tiden är lokal tid märkt UTC ("13:00:00+00:00" för ett event
        //    kl 13 enligt sidan): jsonLdUtcIsLocal.
        //  - Municipios import skriver om ALLA eventsidor varje timme, så lastmod
        //    släppte fram varje passerad sida varje körning: dateMemoryIgnoresLastmod.
        // Provkört 80 sidor: 70 event, 52 i fönstret, klockslag på alla, lokal på 44.
        // De första körningarna går igenom arkivet med maxUrls i taget; datumminnet
        // lär sig sedan passerade och avlägsna sidor.
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://helsingborg.se/sitemap.xml',
            urlPatterns: [/^https:\/\/helsingborg\.se\/event\/[^/]+\/$/],
            defaultCity: 'Helsingborg',
            dateMemoryIgnoresLastmod: true,
            jsonLdUtcIsLocal: true,
            maxUrls: 300,
        },
        updateFrequency: 'daily',
        lastVerified: '2026-11-28',
        discovery: { method: 'probe-sitemap', probeUrl: 'https://helsingborg.se/sitemap.xml', date: '2026-11-28', rawEventCount: 892 },
    },
    {
        id: 'dunkers-kulturhus',
        hostName: 'Dunkers Kulturhus',
        region: 'helsingborg',
        engine: 'wp-rest',
        config: {
            baseUrl: 'https://dunkerskulturhus.se',
            variant: 'wp-v2',
            defaultCity: 'Helsingborg',
            // API-date=publiceringsdatum → detaljsidan skannas efter text-datum.
            fetchDetailPage: true,
            maxPages: 5,
        },
        updateFrequency: 'every-3d',
        status: 'experimental',
        notes: 'Probe 2026-06-24 (round3): /wp-json/wp/v2/event (99 poster, X-WP-Total). Kulturhus i Helsingborg (defaultCity korrigerad från auto-genererade venue-namnet "Dunkers Kulturhus").',
        lastVerified: '2026-07-02',
        discovery: { method: 'probe-wp', probeUrl: 'https://dunkerskulturhus.se/wp-json/wp/v2/event', date: '2026-06-24' },
    },
    {
        id: 'ostersund',
        hostName: 'Visit Östersund',
        region: 'ostersund',
        engine: 'wp-rest',
        config: {
            baseUrl: 'https://www.visitostersund.se',
            variant: 'wp-v2',
            endpoint: '/wp-json/wp/v2/evenemang',
            defaultCity: 'Östersund',
        },
        // Fokusstad 2026-08-09: 106 av 155 hittade event låg utanför 30d-fönstret.
        windowDays: 180,
        updateFrequency: 'every-3d',
        disabled: true,
        notes: 'AVSTÄNGD 28/11 2026 (#300) — ERSATT av `visit-ostersund`. Samma adresser '
            + '(visitostersund.se/evenemang/…), men den här vägen gav 107 event, lokal på 30 av 54 '
            + 'och inga klockslag, mot sitemap-postens 219 med lokal och klockslag på alla. '
            + 'Probe 2026-06: 226 events. Svensk CPT + content-parser.',
    },
    {
        id: 'bastad',
        hostName: 'Båstad',
        region: 'bastad',
        // 28/11 (#300): detaljsidan har fått ny mall (h1.ev-title + dl.ev-facts).
        // De tre gamla selektorerna träffade inget, så källan gav "97 utan
        // event-struktur" och 0 event. Kalendern ligger kvar som JS-array i
        // kalendersidan (isJsonCatalog). 27 event i fönstret, klockslag på 24.
        // Båstad (bastad.com): detaljsidan fick ny mall i november 2026 (h1.ev-title + dl.ev-facts).
        // De gamla selektorerna (h1 ~ div > div > span, #event-location-link, .article-body) träffar inget,
        // så motorn gav "97 utan event-struktur" och 0 event. Samma post som i dag, bara nya selektorer.
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://bastad.com/evenemangskalender',
            isJsonCatalog: true,
            urlPatterns: [/^https:\/\/bastad\.com\/events\/[a-z0-9-]+$/i],
            // "När"-raden: <dd><span class="ev-v">Fredag 4 december 2026</span><span class="ev-s">kl. 18.00</span> … (ett par per tillfälle)
            detailDateSelector: '.ev-facts .ev-fact:first-child dd',
            // "Var"-raden
            detailVenueSelector: '.ev-facts .ev-fact:nth-child(2) dd .ev-v',
            detailDescSelector: '.ev-body',
            defaultCity: 'Båstad',
            maxUrls: 120,
        },
        updateFrequency: 'daily',
        notes: 'Probe 2026-06: 48 events. The Events Calendar (Tribe). 28/9: sajten ombyggd till '
            + 'Statamic — tribe-API:t borta; nu JS-inbäddad kalender via sitemap/isJsonCatalog.',
        lastVerified: '2026-11-28',
    },
    {
        id: 'trelleborg',
        hostName: 'Trelleborgs Kommun',
        region: 'trelleborg',
        engine: 'wp-rest',
        config: {
            baseUrl: 'https://www.trelleborg.se',
            variant: 'wp-v2',
            defaultCity: 'Trelleborg',
            // Karantän-triagen 14/9: list-svaret bär inte längre content/acf-
            // datum — datumet finns bara serverrenderat på detaljsidan
            // ("7 december 2026"). Samma konfig som fungerande eslov.
            fetchDetailPage: true,
        },
        updateFrequency: 'every-3d',
        notes: 'Probe 2026-06: 33 events. wp/v2 + content-parser. 14/9: detaljsida krävs för datum (listan strippad) — fetchDetailPage.',
    },
    {
        id: 'lidingo',
        hostName: 'Lidingö Stad',
        region: 'lidingo',
        engine: 'wp-rest',
        config: {
            baseUrl: 'https://www.lidingo.se',
            variant: 'wp-v2',
            endpoint: '/wp-json/wp/v2/evenemang',
            defaultCity: 'Lidingö',
        },
        updateFrequency: 'every-3d',
        notes: 'Probe 2026-06: 18 events. Svensk CPT + content-parser.',
    },
    {
        id: 'orebro',
        hostName: 'Visit Örebro',
        region: 'orebro',
        engine: 'wp-rest',
        config: {
            baseUrl: 'https://www.visitorebro.se',
            variant: 'wp-v2',
            defaultCity: 'Örebro',
        },
        updateFrequency: 'weekly',
        status: 'experimental',
        disabled: true,
        notes: 'AVSTÄNGD 9/9 2026 — ERSATT av `visitorebro-accent`. wp/v2/evenemang har svarat '
            + '404 sedan 27/7; sajten bytte plattform till Accent, och feeden ger 356 event '
            + 'mot den här källans 0. Behåll inte båda: samma kalender, olika väg in.',
        lastVerified: '2026-09-09',
    },
    {
        id: 'conventum',
        hostName: 'Conventum',
        region: 'orebro',
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://www.conventum.se/wp-sitemap-posts-event-1.xml',
            // OBS: event-URLs ligger under /arrangemang/ — INTE /evenemang/
            // som auto-probens förslag antog (det hade matchat 0).
            urlPatterns: [/\/arrangemang\/[a-z0-9][a-z0-9-]{2,}\/?$/i],
            defaultCity: 'Örebro', defaultVenue: 'Conventum',
            maxUrls: 200,
        },
        updateFrequency: 'every-3d',
        status: 'experimental',
        notes: 'Probe 2026-06-24 (round3): 410 URLs i wp-sitemap-posts-event-1.xml (mycket arkiv). Ingen JSON-LD startDate → datum ur sidtext. Kongress/arenahus i Örebro (defaultCity korrigerad från auto-genererade venue-namnet "Conventum").',
        lastVerified: '2026-07-02',
        discovery: { method: 'probe-sitemap', probeUrl: 'https://www.conventum.se/wp-sitemap-posts-event-1.xml', date: '2026-06-24' },
    },

    // ─── ADDITIONAL FROM 290-KOMMUN PROBE (2026-06-02) ───────────────────────

    {
        id: 'eslov',
        hostName: 'Eslövs Kommun',
        region: 'eslov',
        engine: 'wp-rest',
        config: {
            baseUrl: 'https://www.eslov.se',
            variant: 'wp-v2',
            defaultCity: 'Eslöv',
            fetchDetailPage: true,
            // Plats ur detaljsidan (14/11 2026): 38 av 47 låg på mittpunkten.
            detailPlace: MUNICIPIO_DETAIL_PLACE,
        },
        // Läker de kända eventen efter platsfixen 14/11.
        contentSweep: '2026-11-14',
        updateFrequency: 'every-3d',
        notes: 'Probe 2026-06: 141 events. fetchDetailPage extraherar datum från HTML.',
    },
    {
        id: 'alingsas',
        hostName: 'Alingsås Kommun',
        region: 'alingsas',
        engine: 'wp-rest',
        config: {
            baseUrl: 'https://www.alingsas.se',
            variant: 'wp-v2',
            defaultCity: 'Alingsås',
            fetchDetailPage: true,
            // Plats ur detaljsidan (14/11 2026): 41 av 42 låg på mittpunkten,
            // även biblioteken i Sollebrunn.
            detailPlace: MUNICIPIO_DETAIL_PLACE,
        },
        // Läker de kända eventen efter platsfixen 14/11.
        contentSweep: '2026-11-14',
        updateFrequency: 'every-3d',
        notes: 'Probe 2026-06: 108 events. fetchDetailPage.',
    },
    {
        id: 'tranas',
        hostName: 'Tranås Kommun',
        region: 'tranas',
        engine: 'wp-rest',
        config: {
            baseUrl: 'https://www.tranas.se',
            variant: 'wp-v2',
            defaultCity: 'Tranås',
        },
        updateFrequency: 'every-3d',
        // Fönstret vidgat 3/9 2026: dry-run visade +14 event mellan 30 och 180
        // dagar fram som 30-dagarsfiltret slängde. Orten är en av de nya
        // småortssidorna och tål inte att tappa dem.
        windowDays: 180,
        notes: 'Probe 2026-06: 53 events.',
    },
    {
        id: 'entre-tranas',
        hostName: 'Entré Tranås',
        region: 'tranas-entre',
        engine: 'sitevision',
        config: {
            // Tranås turistsajt. 54 event server-renderade på listsidan, ingen
            // paginering — "Hitta fler evenemang"-knappen länkar bara vidare
            // till kommunens kalender (källan `tranas`).
            urls: ['https://entretranas.se/upplev-tranas/evenemang/'],
            defaultCity: 'Tranås',
            maxItems: 120,
            // Korten kapar långa titlar med ellips ("Musikcafé: Miraim Aïda – …")
            // och saknar brödtext — detaljsidans og:title/og:description lagar båda.
            fetchDetailDesc: true,
        },
        updateFrequency: 'every-3d',
        status: 'experimental',
        windowDays: 180,
        notes: 'Kompletterar `tranas` (kommunkalendern) med turistsidans egna arrangörer — '
            + 'vinfestival, utställningar, Parkhallen-danser, musikcaféer. Detaljsidorna bär '
            + '<time datetime> med år.',
        lastVerified: '2026-09-07',
        discovery: { method: 'hint', probeUrl: 'https://entretranas.se/upplev-tranas/evenemang/', date: '2026-09-07', rawEventCount: 54, notes: 'Domänen skördad ur runtknuten.se/tranas.' },
    },
    {
        id: 'gummifabriken',
        hostName: 'Gummifabriken',
        region: 'varnamo-gummifabriken',
        engine: 'sitemap',
        config: {
            // Värnamos kulturhus (bibliotek, scen, mötesplats). 212 event-URLer
            // i sitemapen. Ingen JSON-LD och ingen <time datetime> — datumet
            // står som "Datum 15 juni 2026" i texten, MED år, så textfallbacken
            // räcker och ingen årsgissning behövs.
            sitemapUrl: 'https://www.gummifabriken.se/sitemap.xml',
            urlPatterns: [/\/evenemang\/[a-z0-9-]+$/i],
            // Samma /evenemang/<slug> bär kalenderns KATEGORIFILTER (h1
            // "Evenemang", datumet från första kortet i listan — 12/10 låg 5
            // sådana "Evenemang" på kartan) och CMS-mallar ("Här ska titeln
            // in"). Inga event — hoppa över dem före fetch.
            urlBlacklist: [
                /\/evenemang\/(?:barn-och-ungdom|festival-och-fest|film|forelasning-och-samtal|humor-och-show|konst|litteratur|marknad-och-massa|mat-och-socialt|musik|nycirkus|spel-och-sport|teater-och-dans|workshop-och-skapande)$/i,
                /\/evenemang\/(?:pausochmeny|pausservering|forestallningsmeny|mall-[a-z0-9-]+)$/i,
            ],
            defaultCity: 'Värnamo',
            maxUrls: 250,
        },
        updateFrequency: 'every-3d',
        status: 'experimental',
        windowDays: 180,
        notes: 'Hittad 7/9 2026 i runtknuten-svepet över 57 kommuner (94 event i Värnamo kom härifrån). '
            + 'Eventen ligger på olika platser i huset OCH på filialbiblioteken — ingen defaultVenue, '
            + 'platsen tas ur sidans Plats-fält.',
        lastVerified: '2026-09-07',
        discovery: { method: 'hint', probeUrl: 'https://www.gummifabriken.se/sitemap.xml', date: '2026-09-07', rawEventCount: 212 },
    },
    {
        id: 'norsjo',
        hostName: 'Norsjö Kommun',
        region: 'norsjo',
        engine: 'wp-rest',
        config: {
            baseUrl: 'https://www.norsjo.se',
            variant: 'tribe',
        },
        updateFrequency: 'every-3d',
        notes: 'Probe 2026-06: 47 events. The Events Calendar (Tribe) — guld!',
    },
    {
        id: 'hoor',
        hostName: 'Höörs Kommun',
        region: 'hoor',
        engine: 'wp-rest',
        config: {
            baseUrl: 'https://www.hoor.se',
            variant: 'wp-v2',
            defaultCity: 'Höör',
            fetchDetailPage: true,
        },
        updateFrequency: 'every-3d',
        // Fönstret vidgat 3/9 2026: dry-run visade +6 event mellan 30 och 180
        // dagar fram som 30-dagarsfiltret slängde (småortssvepet).
        windowDays: 180,
        notes: 'Probe 2026-06: 23 events. fetchDetailPage.',
    },
    {
        id: 'horby',
        hostName: 'Hörby Kommun',
        region: 'horby',
        engine: 'wp-rest',
        config: {
            baseUrl: 'https://www.horby.se',
            variant: 'wp-v2',
            defaultCity: 'Hörby',
            fetchDetailPage: true,
        },
        updateFrequency: 'every-3d',
        notes: 'Probe 2026-06: 21 events. fetchDetailPage.',
    },
    {
        id: 'tingsryd',
        hostName: 'Tingsryds Kommun',
        region: 'tingsryd',
        engine: 'sitemap',
        config: {
            // 1/11: wp/v2/event finns inte längre (posttypen heter "evenemang",
            // utan datumfält i REST, och detaljsidan skriver inte ut datumet alls).
            // Datumet står bara i arkivets datumbricka (c-datebadge: "nov" + "1")
            // → html-katalog med catalogDates. Arkivet är sorterat på eventstart.
            sitemapUrl: 'https://tingsryd.se/evenemang/',
            isHtmlCatalog: true,
            urlPatterns: [/^https:\/\/tingsryd\.se\/evenemang\/[a-z0-9-]{3,}\/?$/i],
            urlBlacklist: [/\/evenemang\/feed\/?$/i],
            catalogDates: { itemSelector: '.js-async-posts > .c-element', linkSelector: 'a.c-card', dateSelector: '.c-datebadge__container' },
            defaultCity: 'Tingsryd',
            maxUrls: 40,
        },
        updateFrequency: 'every-3d',
        lastVerified: '2026-11-01',
        notes: 'Probe 2026-06: 15 events. fetchDetailPage. '
            + '1/11: REST-rutten borta, datum bara i arkivbrickan → sitemap/html-katalog + catalogDates.',
    },
    {
        id: 'sater',
        hostName: 'Säters Kommun',
        region: 'sater',
        // Karantän-triagen 14/9: sajten replatformad — wp/v2-API:t 301:ar till
        // 404 på nya sater.se. Nya sajten har sitemap_index.xml med
        // /evenemang/<slug>/-sidor, serverrenderade med "Startdatum
        // 2026-10-14 11:00" + plats/pris/arrangör → sitemap-motorn räcker.
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://sater.se/sitemap_index.xml',
            urlPatterns: [/\/evenemang\/[^/]+\/?$/i],
            defaultCity: 'Säter',
        },
        updateFrequency: 'weekly',
        notes: 'Probe 2026-06: 5 events. fetchDetailPage.',
    },
    // ─── NEXT.JS-DATA KÄLLOR (storstäderna är Next.js SSR) ───────────────────

    {
        id: 'visit-stockholm',
        hostName: 'Visit Stockholm',
        region: 'stockholm',
        engine: 'nextjs-data',
        config: {
            urls: ['https://www.visitstockholm.com/events/'],
            defaultCity: 'Stockholm',
        },
        updateFrequency: 'daily',
        notes: 'Next.js __NEXT_DATA__ extraction — events i contentBlocks[].value.items.',
    },

    {
        id: 'goteborgstad',
        hostName: 'Göteborgs Stad',
        region: 'goteborg',
        engine: 'goteborgstad',
        config: {
            defaultCity: 'Göteborg',
        },
        updateFrequency: 'every-3d',
        status: 'experimental',
        notes: 'Kommunens EGEN kalender på goteborg.se (bibliotek/kulturhus/parker/sommarlov) — skild från goteborg.com. Öppen mikrotjänst med Spring-paginering: ~5500 kommande tillfällen vid upptäckt, EXAKTA koordinater 92 %, bild 97 %, unit=per-event-värd. Serie-dedup på parent-id i motorn.',
        lastVerified: '2026-07-23',
        discovery: {
            method: 'manual',
            probeUrl: 'https://microservices.goteborg.se/ua/kalendariet/public/activities/?page=0&size=200',
            date: '2026-07-23',
            rawEventCount: 5531,
            notes: 'serviceUrl i klartext i kalendarium-sidans data-settings-attribut (och i kalendarium-frontend__0.0:config_js-bundeln). robots.txt vitlistar ?activityId=-detaljsidorna.',
        },
    },
    {
        id: 'goteborg-co',
        hostName: 'Göteborg & Co',
        region: 'goteborg',
        engine: 'nuxt-data',
        config: {
            urls: ['https://www.goteborg.com/en/events'],
            defaultCity: 'Göteborg',
        },
        updateFrequency: 'daily',
        notes: 'Nuxt 3 __NUXT_DATA__ (devalue-format) dereferensering.',
    },

    // ─── SITEVISION KÄLLOR (svenska kommun-CMS) ──────────────────────────────

    {
        id: 'malmo',
        hostName: 'Malmö Stad',
        region: 'malmo',
        engine: 'sitevision',
        config: {
            // Klockslaget ur detaljsidan: listan visar bara datumet (#298, mot Runt knuten 29/11).
            detailTime: true,
            urls: ['https://malmo.se/evenemangskalender'],
            defaultCity: 'Malmö',
            // Soleil items-API (2026-07-09): HTML-listan server-renderar bara
            // första dagens ~18 kort — API:t bär hela kalendern (357 event vid
            // upptäckt, inkl Sommarscen). Id:n sniffade ur "Visa fler"-XHR:en.
            itemsApi: {
                pageId: '4.50574bcf196ed960a55408d',
                portletId: '12.50574bcf196ed960a55409f',
            },
            // Kalendern ger bara teaterns spelperiod, så föreställningarna låg på varje
            // dag. Källan malmo-stadsteater läser speldagarna ur teaterns egen kalender (#483).
            excludeUrlPattern: /^https?:\/\/(?:www\.)?malmostadsteater\.se\//i,
        },
        updateFrequency: 'daily',
        notes: 'SiteVision se.soleil.eventListingLocal + items-API (18→357 event 2026-07-09). Pågående utställningar (dates.date i det förflutna) klipps av fönstret — medveten begränsning.',
        lastVerified: '2026-07-09',
        discovery: {
            method: 'probe-xhr',
            probeUrl: 'https://malmo.se/appresource/4.50574bcf196ed960a55408d/12.50574bcf196ed960a55409f/items?start=0&num=100',
            date: '2026-07-09',
            rawEventCount: 357,
            notes: '"Visa fler evenemang"-knappens XHR avslöjade appresource-endpointen; num=100 funkar (server-default 18/sida).',
        },
        // Läser om kända event en gång så detailTime når dem (#298, 29/11 2026).
        contentSweep: '2026-11-29',
    },
    {
        id: 'visitlund',
        hostName: 'Visit Lund',
        region: 'lund',
        // 28/11 (#300): lund.se och visitlund.se kör samma Cruncho-webapp med olika
        // urval: lund.se visar 325 event, visitlund.se 214. De 113 som bara står på
        // lund.se är invånarutbudet (biblioteken, arenan). pageUrl pekar därför på
        // lund.se, och eventUrlTemplate behåller visitlund-adresserna så att de
        // sparade eventen inte dubbleras. 259 event i 30-dagarsfönstret.
        engine: 'cruncho',
        config: {
            pageUrl: 'https://lund.se/uppleva-och-gora/vad-hander-i-lunds-kommun/evenemangskalender',
            eventUrlTemplate: 'https://visitlund.se/evenemangskalender/evenemang?id={id}',
            defaultCity: 'Lund',
        },
        updateFrequency: 'every-3d',
        status: 'experimental',
        notes: 'Cruncho-driven kalender (lnd-cruncho-events-webapp): hela listan som JSON i sidans initial state, ?offset= är kumulativ. 297 event vid upptäckt, 100 % koordinater, gratis-flagga, förekomstserier. Lunds kommun (lund.se) länkar hit som sin eventhubb.',
        lastVerified: '2026-11-28',
        discovery: {
            method: 'manual',
            probeUrl: 'https://visitlund.se/evenemangskalender?offset=400',
            date: '2026-07-09',
            rawEventCount: 297,
            notes: 'AppRegistry.registerInitialState-blob i sid-HTML; direkta api.cruncho.co-gissningar gav 404 — sidvägen är enda öppna dörren.',
        },
    },

    // SiteVision-källor från probe 2026-06-02 (31 träffar utöver Malmö, ~836 events totalt)
    {
        id: 'nykvarn',
        hostName: 'Nykvarn Kommun',
        region: 'nykvarn',
        // 28/11 (#300): kalendern är SiteVisions marketplace-app "events": 12 kort
        // och paginering, resten bakom appens /page-route (pageApi). Grundläget mot
        // www.nykvarn.se/uppleva-och-gora/evenemang såg 3 event; pageApi ger alla 22
        // med klockslag, och platsen står i detaljsidans "Var"-ruta. portletId är
        // "Alla evenemang" (sidan har fyra portletar). Datumet i adressen är
        // PUBLICERINGSDAGEN ("2026-09-15-funkisfika" är 2/12): sätt aldrig urlDateRegex.
        engine: 'sitevision',
        config: {
            urls: ['https://nykvarn.se/uppleva-och-gora/evenemang/evenemangskalendern'],
            defaultCity: 'Nykvarn',
            pageApi: { pageId: '4.397cb58618160dd9eae25b', portletId: '12.494239e71a1f885dab42a4e3' },
            dropMunicipalMeetings: true,
            detailPlace: { venue: /<div id="Var">[\s\S]{0,200}?<strong>Var<\/strong>\s*<br\s*\/?>\s*([^<]+)/ },
        },
        updateFrequency: 'every-3d',
        lastVerified: '2026-11-28',
    },
    {
        id: 'sigtuna',
        hostName: 'Sigtuna Kommun',
        region: 'sigtuna',
        // 28/11 (#300): kalendern är Innocode BestEvent på kalender.sigtuna.se.
        // Sitevision-läget mot www.sigtuna.se/evenemang såg bara dagens nio kort
        // (9 event per körning, 0 kommande efter i dag) fast kalendern har 162
        // inom 30 dagar. Samma adresser som förut (kalender.sigtuna.se/events/…),
        // så inga dubbletter. Kommunens säte är Märsta.
        engine: 'bestevent',
        config: { baseUrl: 'https://kalender.sigtuna.se', defaultCity: 'Märsta' },
        updateFrequency: 'every-3d',
        discovery: { method: 'probe-xhr', probeUrl: 'https://kalender.sigtuna.se/api/events?page=1', date: '2026-11-28', rawEventCount: 167 },
        lastVerified: '2026-11-28',
    },
    {
        id: 'sundbyberg',
        hostName: 'Sundbyberg Kommun',
        region: 'sundbyberg',
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://www.sundbyberg.se/sitemap.xml',
            urlPatterns: [/\/arkiv\/evenemang-och-aktiviteter\/[^/]+\/\d{4}-\d{2}-\d{2}-[^/]+(?:\.html)?$/i],
            // 28/11 (#300): urlDateRegex borttagen. Datumet i SiteVisions adress är publicerings-
            // dagen, inte eventets, så filtret släppte bort kommande event. Datumminnet (#303)
            // håller nu passerade sidor borta från taket.
            defaultCity: 'Sundbyberg',
            maxUrls: 250,
        },
        updateFrequency: 'every-3d',
        windowDays: 180,
        notes: 'Bytt från sitevision- till sitemap-motorn 9/9 2026 (probe-datumslug). '
            + 'Arkivet är uppdelat per typ (kulturevenemang, idrott …) — därför ett fritt '
            + 'segment mellan arkivroten och datum-slugen.',
        lastVerified: '2026-09-09',
    },
    {
        id: 'taby',
        hostName: 'Täby Kommun',
        region: 'taby',
        engine: 'sitevision',
        config: { urls: ['https://www.taby.se/evenemang'], defaultCity: 'Täby', detailTime: true },
        updateFrequency: 'every-3d',
        // Läser om kända event en gång så detailTime når dem (#298, 29/11 2026).
        contentSweep: '2026-11-29',
    },
    {
        id: 'nynashamn',
        hostName: 'Nynäshamn Kommun',
        region: 'nynashamn',
        engine: 'sitevision',
        config: { urls: ['https://www.nynashamn.se/evenemang'], defaultCity: 'Nynäshamn' },
        updateFrequency: 'every-3d',
    },
    {
        id: 'gnesta',
        hostName: 'Gnesta Kommun',
        region: 'gnesta',
        // 28/11 (#300): listan är sidindelad och motorn läste bara sida 1 (11 event
        // per körning). 64 tillfällen i 30-dagarsfönstret.
        // Kalendern är Limeparks event-calendar: server-renderad men sidindelad (10 per sida,
        // ?lp-page=N, 65 tillfällen = 7 sidor 28/11). Motorn följer inte "Nästa", så sidorna räknas
        // upp med marginal; bortom slutet kommer 0 kort. Adresserna (?occasion=…) är samma som förut.
        // Kända skavanker i HTML-läget: ett spökevent per sida ur sidfotens "Senast publicerad"
        // (utanför fönstret), klockslaget tappas och ortsbrickan blir lokal.
        engine: 'sitevision',
        config: {
            // Klockslaget ur detaljsidan: listan visar bara datumet (#298, mot Runt knuten 29/11).
            detailTime: true,
            urls: [
                'https://www.gnesta.se/kulturfritid/evenemang.4.490d4736114bc27b92980007758.html?lp-page=1',
                'https://www.gnesta.se/kulturfritid/evenemang.4.490d4736114bc27b92980007758.html?lp-page=2',
                'https://www.gnesta.se/kulturfritid/evenemang.4.490d4736114bc27b92980007758.html?lp-page=3',
                'https://www.gnesta.se/kulturfritid/evenemang.4.490d4736114bc27b92980007758.html?lp-page=4',
                'https://www.gnesta.se/kulturfritid/evenemang.4.490d4736114bc27b92980007758.html?lp-page=5',
                'https://www.gnesta.se/kulturfritid/evenemang.4.490d4736114bc27b92980007758.html?lp-page=6',
                'https://www.gnesta.se/kulturfritid/evenemang.4.490d4736114bc27b92980007758.html?lp-page=7',
                'https://www.gnesta.se/kulturfritid/evenemang.4.490d4736114bc27b92980007758.html?lp-page=8',
                'https://www.gnesta.se/kulturfritid/evenemang.4.490d4736114bc27b92980007758.html?lp-page=9',
                'https://www.gnesta.se/kulturfritid/evenemang.4.490d4736114bc27b92980007758.html?lp-page=10',
            ],
            defaultCity: 'Gnesta',
            dropMunicipalMeetings: true,
        },
        updateFrequency: 'every-3d',
        lastVerified: '2026-11-28',
        // Läser om kända event en gång så detailTime når dem (#298, 29/11 2026).
        contentSweep: '2026-11-29',
    },
    {
        id: 'vetlanda',
        hostName: 'Vetlanda Kommun',
        region: 'vetlanda',
        engine: 'sitemap',
        config: {
            // Kalendersidan renderar bara ett fåtal kort och har varken
            // "visa fler"-knapp eller items-API (sniffat 7/9 2026) — men
            // sitemapen bär hela arkivet: 90 event med datum-prefixad slug.
            sitemapUrl: 'https://vetlanda.se/sitemap.xml',
            // 28/11 (#300): urlDateRegex borttagen. Datumet i sluggen är
            // PUBLICERINGSDAGEN ("2026-09-24-familjejulbord" går 20/12), samma fälla
            // som upplev.vaxjo.se (#257): 18 av 53 adresser hämtades aldrig om, och
            // event som lades upp mer än ett fönster i förväg kom aldrig in. Sex
            // adresser saknar datumslugg (<namn>.5.<id>.html) och får ett eget mönster.
            urlPatterns: [
                /\/evenemang[^/]*\/\d{4}-\d{2}-\d{2}-[^/]+(?:\.html)?$/i,
                /\/upplevaochgora\/evenemangskalender\/evenemang\/[^/]+\.5\.[0-9a-f]+\.html$/i,
            ],
            defaultCity: 'Vetlanda',
            maxUrls: 250,
        },
        updateFrequency: 'every-3d',
        windowDays: 180,
        notes: 'Bytt från sitevision- till sitemap-motorn 7/9 2026 (4 → 90 event i arkivet). '
            + 'Hittad i runtknuten-svepet över 57 kommuner.',
        lastVerified: '2026-11-28',
    },
    {
        id: 'ljungby',
        hostName: 'Ljungby Kommun',
        region: 'ljungby',
        engine: 'sitevision',
        config: {
            // Listsidan server-renderar bara 6 kort och "Se fler evenemang"
            // hämtar 6 åt gången — därför såg källan 6 event medan kalendern
            // har 208. Soleil items-API:t bär hela listan (samma mönster som
            // malmo ovan); id:n sniffade ur "Se fler"-XHR:en 2026-09-07.
            urls: ['https://www.ljungby.se/arkiv/evenemang/'],
            itemsApi: {
                pageId: '4.39b9eecc18df28a9e455e93',
                portletId: '12.427d197819121133d79576cd',
            },
            defaultCity: 'Ljungby',
        },
        updateFrequency: 'every-3d',
        windowDays: 180,
        notes: 'items-API tillagt 7/9 2026: 6 → 208 event i kalendern. '
            + 'start.iso.full bär färdig ISO med år, så ingen årsgissning behövs.',
        lastVerified: '2026-09-07',
        discovery: { method: 'probe-xhr', probeUrl: 'https://www.ljungby.se/appresource/4.39b9eecc18df28a9e455e93/12.427d197819121133d79576cd/items?start=0&num=100', date: '2026-09-07', rawEventCount: 208 },
    },
    {
        id: 'sagobygden',
        hostName: 'Sagomuseet',
        region: 'ljungby',
        engine: 'sitemap',
        config: {
            // KATALOG, inte wp-json: /wp-json/wp/v2/event svarar med 20 poster
            // varav merparten är AVPUBLICERADE arkivsidor (t.ex. "Kulturarvsdag
            // 2024") som kalendern själv inte längre listar. Datumen står bara
            // som "7 september" i brödtexten utan årtal → textparsern skjuter
            // dem till nästa förekomst och gamla event återuppstår varje år.
            // Listsidan bär exakt de 6 aktuella — den är sanningen här.
            sitemapUrl: 'https://sagobygden.se/sv/evenemang/',
            isHtmlCatalog: true,
            urlPatterns: [/sagobygden\.se\/sv\/evenemang\/[a-z0-9-]{3,}\/?$/i],
            defaultCity: 'Ljungby',
            maxUrls: 40,
        },
        updateFrequency: 'every-3d',
        status: 'experimental',
        windowDays: 180,
        notes: 'Dry-run 2026-09-03: 6 event (= listsidans alla), 3 i 30d-fönstret, 100 % bild/beskrivning/venue/ort. Datum ur brödtext utan klockslag → heldag. Ljungby var tunnast av de 40 nya småortssidorna (4 lokala event) och detta är stadens enda egna kulturarrangör i pipelinen vid sidan av kommunkalendern.',
        lastVerified: '2026-09-03',
        discovery: { method: 'probe-wp', probeUrl: 'https://www.sagomuseet.se', date: '2026-09-03', rawEventCount: 6, notes: 'bulk-probe träffade wp-v2 på sagomuseet.se → sagobygden.se; wp-v2-vägen förkastad (spökevent), katalogsidan vald.' },
    },
    {
        id: 'uppvidinge',
        hostName: 'Uppvidinge Kommun',
        region: 'uppvidinge',
        engine: 'sitevision',
        config: { urls: ['https://www.uppvidinge.se/uppleva-och-gora/evenemang'], defaultCity: 'Uppvidinge' },
        updateFrequency: 'every-3d',
    },
    {
        id: 'lessebo',
        hostName: 'Lessebo Kommun',
        region: 'lessebo',
        engine: 'sitevision',
        config: { urls: ['https://www.lessebo.se/evenemang'], defaultCity: 'Lessebo' },
        updateFrequency: 'every-3d',
    },
    {
        id: 'kalmar-stad',
        hostName: 'Kalmar Kommun',
        region: 'kalmar',
        engine: 'sitevision',
        config: {
            urls: ['https://kalmar.com/evenemang/'],
            defaultCity: 'Kalmar',
            // soleilit.eventSearch:s events-API — hittat via nätverks-sniff av
            // kalmar.com/evenemang 2026-07-27 (samma metod som malmo itemsApi).
            // Ger name/URl/description/local(venue)/location(gatuadress)/bild/
            // fullStartDate+startTime — 171 träffar för jul-sep vid upptäckt.
            eventSearchApi: {
                pageId: '4.2a057aed1776e064a774f0',
                portletId: '12.2a057aed1776e064a77113f',
            },
        },
        // Fokusstad 2026-08-09: destinationskalendern publicerar kvartal framåt.
        windowDays: 180,
        updateFrequency: 'daily',
        // Historik: tyst 2026-06-22 → 2026-07-27 (kalmar.se/evenemang blev
        // landningssida; eventen bor på kalmar.com som JS-renderad webapp).
        // Löst 2026-07-27 med webappens interna events-endpoint.
        notes: 'kalmar.com (Destination Kalmar) via soleilit.eventSearch events-API. Väckt ur tystnad 2026-07-27: 171 event jul–sep, gatuadresser med.',
        lastVerified: '2026-07-27',
        discovery: {
            method: 'probe-xhr',
            probeUrl: 'https://kalmar.com/appresource/4.2a057aed1776e064a774f0/12.2a057aed1776e064a77113f/events?fromDate=2026-07-27T00:00:00.000Z&toDate=2026-09-30T21:59:59.999Z&categories=&limit=500',
            date: '2026-07-27',
            rawEventCount: 171,
            notes: 'Kalendersidans egna XHR (fromDate/toDate/limit). Fältet "URl" (sic). local=venue, location=gatuadress.',
        },
    },
    {
        id: 'gotland-kommun',
        hostName: 'Gotland Kommun',
        region: 'gotland',
        engine: 'sitevision',
        config: { urls: ['https://www.gotland.se/evenemang'], defaultCity: 'Gotland' },
        updateFrequency: 'every-3d',
        // Inaktiverad 2026-07-27: sitemap-källan 'gotland' täcker nu samma arkiv
        // med lagat mönster — denna gav www-prefixade URL:er (sitemapen är utan
        // www) → dubblettrisk på samma event under två URL-PK:n.
        disabled: true,
    },
    {
        id: 'klippan',
        hostName: 'Klippan Kommun',
        region: 'klippan',
        engine: 'sitevision',
        config: { urls: ['https://www.klippan.se/evenemang'], defaultCity: 'Klippan' },
        updateFrequency: 'every-3d',
    },
    {
        id: 'ostra-goinge',
        hostName: 'Östra Göinge Kommun',
        region: 'ostra-goinge',
        engine: 'sitemap',
        config: {
            // Kalendersidan renderar bara det närmaste; sitemapen bär hela
            // årets kalender med datum-prefixad slug (65 KOMMANDE 8/9 2026).
            sitemapUrl: 'https://ostragoinge.se/sitemap.xml',
            urlPatterns: [/\/evenemang[^/]*\/\d{4}-\d{2}-\d{2}-[^/]+(?:\.html)?$/i],
            // 28/11 (#300): urlDateRegex borttagen. Datumet i SiteVisions adress är publicerings-
            // dagen, inte eventets, så filtret släppte bort kommande event. Datumminnet (#303)
            // håller nu passerade sidor borta från taket.
            // 28/11 (#300): sidans eget datum står i Soleils datumruta. Utan den tog
            // tolken första framtida datum på sidan, och listan "Fler evenemang" bär
            // andra event ("Sticka för fred … till 14 jan 2027"): Byakvällen 26/11
            // flyttades till 14 januari. Med rutan: 12 i fönstret, klockslag på alla.
            //   <div class="sv-se-soleil-eventDates">… <time datetime="2026-11-26">26 nov 2026</time> … 17:00 ‐ 20:00
            detailDateSelector: '.sv-se-soleil-eventDates',
            detailDateRangeStart: true,
            defaultCity: 'Östra Göinge',
            maxUrls: 200,
        },
        updateFrequency: 'every-3d',
        windowDays: 180,
        notes: 'Bytt från sitevision- till sitemap-motorn 8/9 2026 efter probe-datumslug.',
        lastVerified: '2026-09-08',
    },
    {
        id: 'bengtsfors',
        hostName: 'Bengtsfors Kommun',
        region: 'bengtsfors',
        engine: 'sitevision',
        config: { urls: ['https://www.bengtsfors.se/uppleva-och-gora/evenemang'], defaultCity: 'Bengtsfors' },
        updateFrequency: 'every-3d',
    },
    {
        id: 'herrljunga',
        hostName: 'Herrljunga Kommun',
        region: 'herrljunga',
        engine: 'sitevision',
        config: { urls: ['https://www.herrljunga.se/uppleva-och-gora/evenemang'], defaultCity: 'Herrljunga' },
        updateFrequency: 'every-3d',
    },
    {
        id: 'lysekil',
        hostName: 'Lysekil Kommun',
        region: 'lysekil',
        engine: 'sitevision',
        config: { urls: ['https://www.lysekil.se/kalender'], defaultCity: 'Lysekil' },
        updateFrequency: 'every-3d',
    },
    {
        id: 'molndal',
        hostName: 'Mölndal Kommun',
        region: 'molndal',
        // 28/11 (#300): grundläget läste de 9 kort som sidan ritar först (13 event
        // per körning mot kalenderns 105). 68 tillfällen i 30-dagarsfönstret med
        // lokal och klockslag.
        // Kalendern är webappen calendar-listning: 9 kort i sidan, resten bakom /getPages. Appen
        // kräver pageSize (utan den: numHits=106 men pages=[]). En rad per tillfälle; adressen
        // byggs som webappen gör (uri?selectedDate=…&startTime=…), samma form som de sparade.
        // Sluggens datumprefix (2026-04-28-…) är publiceringsdagen, inte eventdagen.
        engine: 'sitevision',
        config: {
            urls: ['https://www.molndal.se/evenemang'],
            defaultCity: 'Mölndal',
            calendarListApi: { pageId: '4.5e2bbd0c196f631153c60c4a', portletId: '12.2c6ddd88198e56a39b732ec', pageSize: 200 },
            dropMunicipalMeetings: true,
        },
        updateFrequency: 'every-3d',
        lastVerified: '2026-11-28',
    },
    {
        id: 'svenljunga',
        hostName: 'Svenljunga Kommun',
        region: 'svenljunga',
        engine: 'sitevision',
        // OBS: detaljsidorna ligger på ic-calendar.svenljunga.se (Innocode Best
        // Event, Next.js-SPA utan meta-desc) → fetchDetailDesc ger inget här.
        // Öppet JSON-API finns (/api/events, vecko-intervall) men saknar också
        // description-fält — 30 event motiverar ingen bespoke-motor (2026-07-02).
        config: { urls: ['https://www.svenljunga.se/evenemangskalender'], defaultCity: 'Svenljunga', fetchDetailDesc: true },
        updateFrequency: 'every-3d',
    },
    {
        id: 'tranemo',
        hostName: 'Tranemo Kommun',
        region: 'tranemo',
        engine: 'sitemap',
        config: {
            // Kalendersidan renderar bara det närmaste; arkivet ligger i
            // sitemapen under /arkiv/evenemang/<år>/ (77 kommande 9/9 2026).
            sitemapUrl: 'https://www.tranemo.se/sitemap.xml',
            urlPatterns: [/\/arkiv\/evenemang\/\d{4}\/\d{4}-\d{2}-\d{2}-[^/]+(?:\.html)?$/i],
            // 28/11 (#300): urlDateRegex borttagen. Datumet i SiteVisions adress är publicerings-
            // dagen, inte eventets, så filtret släppte bort kommande event. Datumminnet (#303)
            // håller nu passerade sidor borta från taket.
            defaultCity: 'Tranemo',
            maxUrls: 250,
        },
        updateFrequency: 'every-3d',
        windowDays: 180,
        notes: 'Bytt från sitevision- till sitemap-motorn 9/9 2026 (probe-datumslug).',
        lastVerified: '2026-09-09',
    },
    {
        id: 'vargarda',
        hostName: 'Vårgårda Kommun',
        region: 'vargarda',
        engine: 'sitevision',
        config: { urls: ['https://www.vargarda.se/evenemang'], defaultCity: 'Vårgårda' },
        updateFrequency: 'every-3d',
    },
    {
        id: 'forshaga',
        hostName: 'Forshaga Kommun',
        region: 'forshaga',
        engine: 'sitevision',
        config: { urls: ['https://www.forshaga.se/evenemang'], defaultCity: 'Forshaga' },
        updateFrequency: 'every-3d',
    },
    {
        id: 'hammaro',
        hostName: 'Hammarö Kommun',
        region: 'hammaro',
        engine: 'sitevision',
        config: { urls: ['https://www.hammaro.se/uppleva-och-gora/evenemang'], defaultCity: 'Hammarö' },
        updateFrequency: 'every-3d',
    },
    {
        id: 'kil',
        hostName: 'Kil Kommun',
        region: 'kil',
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://kil.se/sitemap.xml',
            urlPatterns: [/\/evenemang[^/]*\/\d{4}-\d{2}-\d{2}-[^/]+(?:\.html)?$/i],
            // 28/11 (#300): urlDateRegex borttagen. Datumet i SiteVisions adress är publicerings-
            // dagen, inte eventets, så filtret släppte bort kommande event. Datumminnet (#303)
            // håller nu passerade sidor borta från taket.
            defaultCity: 'Kil',
            maxUrls: 200,
        },
        updateFrequency: 'every-3d',
        windowDays: 180,
        notes: 'Bytt från sitevision- till sitemap-motorn 8/9 2026 efter probe-datumslug (15 kommande i arkivet).',
        lastVerified: '2026-09-08',
    },
    {
        id: 'fagersta',
        hostName: 'Fagersta Kommun',
        region: 'fagersta',
        // 28/11 (#300): grundläget läste de 6 kort som sidan ritar först, av 33.
        // itemsApi ger alla; lokalen ur detaljsidans Plats-rubrik (24 av 24). 24
        // event i 30-dagarsfönstret.
        // Fagersta kommun: Soleils eventListing 1.0.3. Sidan serverrenderar 6 kort (config.num = 6) av
        // count = 33; resten kommer med "Visa fler" (?start=6). Dagens post läser bara de sex korten.
        // itemsApi hämtar hela listan: /appresource/<pageId>/<portletId>/items?start=0&num=100
        // (33 tillfällen, 25 unika adresser; motorn behåller första tillfället per adress och hoppar inställda).
        engine: 'sitevision',
        config: {
            urls: ['https://www.fagersta.se/evenemang'],
            defaultCity: 'Fagersta',
            itemsApi: { pageId: '4.63fa991d192709474e832f8', portletId: '12.5e445489192704b53fb3b66' },
            // API:t bär bara kategori, ingen plats. Detaljsidan:
            //   <h3 class="subheading3 …">Plats</h3> <p class="normal …">Västanfors kyrka<br>Fagersta<br> </p>
            detailPlace: {
                venue: /<h3[^>]*>\s*Plats\s*<\/h3>\s*<p[^>]*>\s*([^<]+?)\s*</,
                address: /<h3[^>]*>\s*Plats\s*<\/h3>\s*<p[^>]*>[^<]*<br[^>]*>\s*([^<]+?)\s*</,
            },
        },
        updateFrequency: 'every-3d',
        lastVerified: '2026-11-28',
    },
    {
        id: 'ljusnarsberg',
        hostName: 'Ljusnarsberg Kommun',
        region: 'ljusnarsberg',
        engine: 'sitevision',
        config: { urls: ['https://www.ljusnarsberg.se/evenemang'], defaultCity: 'Ljusnarsberg' },
        updateFrequency: 'every-3d',
    },
    {
        id: 'borlange-stad',
        hostName: 'Borlänge Kommun',
        region: 'borlange',
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://www.borlange.se/sitemap.xml',
            urlPatterns: [/\/evenemangskalender\/visit-events\/\d{4}-\d{2}-\d{2}-[^/]+(?:\.html)?$/i],
            // 28/11 (#300): urlDateRegex borttagen. Datumet i SiteVisions adress är publicerings-
            // dagen, inte eventets, så filtret släppte bort kommande event. Datumminnet (#303)
            // håller nu passerade sidor borta från taket.
            defaultCity: 'Borlänge',
            maxUrls: 250,
        },
        updateFrequency: 'every-3d',
        windowDays: 180,
        notes: 'Bytt från sitevision- till sitemap-motorn 9/9 2026 (probe-datumslug).',
        lastVerified: '2026-09-09',
    },
    {
        id: 'malung-salen',
        hostName: 'Malung-Sälen Kommun',
        region: 'malung-salen',
        engine: 'sitevision',
        config: { urls: ['https://www.malung-salen.se/evenemang'], defaultCity: 'Malung-Sälen' },
        updateFrequency: 'every-3d',
    },
    {
        id: 'sandviken',
        hostName: 'Sandviken Kommun',
        region: 'sandviken',
        engine: 'sitevision',
        config: { urls: ['https://www.sandviken.se/evenemang'], defaultCity: 'Sandviken' },
        updateFrequency: 'every-3d',
    },
    {
        id: 'stromsund',
        hostName: 'Strömsund Kommun',
        region: 'stromsund',
        engine: 'sitevision',
        config: { urls: ['https://www.stromsund.se/evenemang'], defaultCity: 'Strömsund', fetchDetailDesc: true },
        updateFrequency: 'every-3d',
    },
    {
        id: 'haparanda',
        hostName: 'Haparanda Kommun',
        region: 'haparanda',
        engine: 'sitevision',
        config: { urls: ['https://www.haparanda.se/evenemang'], defaultCity: 'Haparanda' },
        updateFrequency: 'every-3d',
    },

    {
        id: 'staffanstorp',
        hostName: 'Staffanstorps Kommun',
        region: 'staffanstorp',
        engine: 'wp-rest',
        config: {
            baseUrl: 'https://www.staffanstorp.se',
            variant: 'wp-v2',
            defaultCity: 'Staffanstorp',
        },
        updateFrequency: 'weekly',
        status: 'dead',
        notes: 'DEAD 2026-11-28 (#300): kommunens kalender är den gemensamma Cruncho-widgeten för Burlöv, Lomma och Staffanstorp, som cruncho-burlov-lomma-staffanstorp redan läser (75 event i fönstret). Den här posten gav noll sedan juni. '
            + 'Probe 2026-06: 0 events vid probe (men endpoint finns). Kollar veckovis ifall de fyller på.',
    },

    // ─── SITEMAP-KÄLLOR (probe-sitemap 2026-06-03) ──────────────────────────
    // Discovery via /sitemap.xml. Datum extraheras via JSON-LD/microdata
    // när det finns, annars svensk text-parser. URL-blacklist (default i
    // engine) skippar protokoll/nämnd-möten som ligger i samma kalender.

    {
        id: 'motala',
        hostName: 'Motala Kommun',
        region: 'motala',
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://www.motala.se/sitemap_index.xml',
            urlPatterns: [/\/(?:sv\/)?aktivitet(?:er)?\/[^/]+\/?$/i],
            defaultCity: 'Motala',
        },
        updateFrequency: 'every-3d',
        notes: 'Probe-sitemap 2026-06-03: 131 aktivitet-URLs. Text-parser hittar datum i body.',
        lastVerified: '2026-06-04',
    },
    {
        id: 'linkoping',
        hostName: 'Visit Linköping',
        region: 'linkoping',
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://www.visitlinkoping.se/sitemap.xml',
            urlPatterns: [/\/(?:sv\/)?evenemang\/[^/]+\/?$/i],
            defaultCity: 'Linköping',
        },
        updateFrequency: 'every-3d',
        notes: 'Probe-sitemap 2026-06-03: 187 evenemang-URLs. <time datetime> finns.',
        lastVerified: '2026-06-04',
    },
    {
        id: 'morbylanga',
        hostName: 'Mörbylånga Kommun',
        region: 'morbylanga',
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://www.morbylanga.se/sitemap.xml',
            urlPatterns: [/\/(?:sv\/)?aktivitet(?:er)?\/[^/]+\/?$/i],
            defaultCity: 'Mörbylånga',
        },
        updateFrequency: 'every-3d',
        notes: 'Probe-sitemap 2026-06-03: 12 aktivitet-URLs. microdata startDate.',
        lastVerified: '2026-06-04',
    },
    {
        id: 'monsteras',
        hostName: 'Mönsterås Kommun',
        region: 'monsteras',
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://www.monsteras.se/sitemap.xml',
            urlPatterns: [/\/event\/[^/]+\/?$/i],
            defaultCity: 'Mönsterås',
        },
        updateFrequency: 'every-3d',
        notes: 'Probe-sitemap 2026-06-03: 649 event-URLs. Text-parser ur #event-dates-list.',
        lastVerified: '2026-06-04',
    },
    {
        id: 'landskrona',
        hostName: 'Landskrona Stad',
        region: 'landskrona',
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://www.landskrona.se/sitemap.xml',
            urlPatterns: [/\/(?:sv\/)?evenemang\/[^/]+\/?$/i],
            defaultCity: 'Landskrona',
            // Platsrutan och dragspelets adress (14/11 2026):
            //   <h3 class="h5">…Plats</h3><p>Häljarps bibliotek</p>
            //   <a href="…maps/search/?api=1&amp;query=…">Häljarps bibliotek</a>
            //   <address><p>Sandåkerskolan</p><p>26173</p><p>Landskrona</p></address>
            // Rubriken är en <h3> utan kolon, så motorns "Plats:"-letare såg
            // den aldrig: 41 av 44 event låg på Landskronas mittpunkt.
            detailPlaceRegex: {
                venue: /Plats<\/h3>\s*<p>\s*([^<]+?)\s*<\/p>/,
                address: /maps\/search\/\?api=1[^>]*>[^<]*<\/a>\s*<address>([\s\S]*?)<\/address>/,
            },
        },
        // Läker de kända eventen efter platsfixen 14/11.
        contentSweep: '2026-11-14',
        updateFrequency: 'every-3d',
        notes: 'Probe-sitemap 2026-06-03: 180 evenemang-URLs. <time datetime>.',
        lastVerified: '2026-06-04',
    },
    {
        id: 'karlsborg',
        hostName: 'Karlsborg Kommun',
        region: 'karlsborg',
        engine: 'sitemap',
        config: {
            // Gamla aktivitet-mönstret gav 0 träffar 28/9 och har aldrig gett
            // ett enda event i DB (sidorna var verksamhetssidor, inte event). Det
            // riktiga utbudet är bibliotekets "Händer på biblioteket" — en
            // sida per event, datum i löptext ("Måndag 26 oktober kl. 17.00").
            // Bara direkta barn: /aterkommande/ är lovprogram-samlingar.
            sitemapUrl: 'https://karlsborg.se/sitemap.xml',
            urlPatterns: [/\/kultur--fritid\/bibliotek\/hander-pa-biblioteket\/[^/]+\/$/i],
            // Fritext-parsern tog ett datum ur sidkromen (alla 11 → 2 okt);
            // brödtexten är sanningen ("Måndag 26 oktober kl. 17.00").
            detailDateSelector: '.article-editor',
            defaultCity: 'Karlsborg',
            defaultVenue: 'Karlsborgs bibliotek',
        },
        updateFrequency: 'weekly',
        notes: 'Probe-sitemap 2026-06-03: 15 aktivitet-URLs. Text-parser. 28/9: bytt till '
            + 'bibliotekets eventsidor (11 URL:er); inga gamla URL:er i DB → ingen canonicalUrl.',
        lastVerified: '2026-09-28',
    },
    {
        id: 'arjeplog',
        hostName: 'Arjeplog Kommun',
        region: 'arjeplog',
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://www.arjeplog.se/sitemap.xml',
            urlPatterns: [/\/(?:sv\/)?evenemang\/[^/]+\/?$/i],
            defaultCity: 'Arjeplog',
        },
        updateFrequency: 'weekly',
        notes: 'Probe-sitemap 2026-06-03: 7 evenemang-URLs. Text-parser.',
        lastVerified: '2026-06-04',
    },
    {
        id: 'jokkmokk',
        hostName: 'Jokkmokks Kommun',
        region: 'jokkmokk',
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://www.jokkmokk.se/sitemap.xml',
            urlPatterns: [/\/(?:sv\/)?evenemang\/[^/]+\/?$/i],
            defaultCity: 'Jokkmokk',
        },
        updateFrequency: 'every-3d',
        notes: 'Probe-sitemap 2026-06-03: 463 evenemang-URLs. Text-parser. OBS: många historiska — runner-fönster filtrerar.',
        lastVerified: '2026-06-04',
    },
    {
        id: 'pitea',
        hostName: 'Piteå Kommun',
        region: 'pitea',
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://www.pitea.se/sitemap.xml',
            urlPatterns: [/\/Upplev\/Evenemang\/[^/]+\/?$/i],
            defaultCity: 'Piteå',
        },
        updateFrequency: 'every-3d',
        disabled: true,
        notes: 'AVSTÄNGD 9/9 2026 — ÖVERFLÖDIG. /Upplev/Evenemang/ finns inte kvar på '
            + 'pitea.se (av 7663 sitemap-URLer är de "event-ordiga" skolklassers kalendrar), '
            + 'och stadens utbud täcks redan av snöbollskällan `sb-visitpitea-se` som '
            + 'hittade 135 event i nattkörningen 8/9. Två vägar till samma kalender '
            + 'behövs inte.',
        lastVerified: '2026-09-09',
    },
    {
        id: 'dorotea',
        hostName: 'Dorotea Kommun',
        region: 'dorotea',
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://www.dorotea.se/sitemap.xml',
            urlPatterns: [/\/kalender\/[^/]+\/?$/i],
            defaultCity: 'Dorotea',
        },
        updateFrequency: 'weekly',
        notes: 'Probe-sitemap 2026-06-03: 10 kalender-URLs. Text-parser. Liten kommun, sparsam volym.',
        lastVerified: '2026-06-04',
    },

    // ─── NATIONELLA KÄLLOR (täcker flera kommuner från en endpoint) ─────────
    // Studiefrämjandet publicerar event från hela Sverige under
    // /<län>/<förbund>/kalenderhandelser/<år>/<månad>/<slug>/. urlDateRegex
    // pre-filtrerar till veckans fönster utan att fetcha tusentals historiska
    // sidor. 1500+ event-URLs totalt → ~30-50 per vecka.
    {
        id: 'studieframjandet',
        hostName: 'Studiefrämjandet',
        region: 'national',
        engine: 'sitemap',
        config: {
            // Sajtens sitemap-infra dog (301→/Error) — kurssök-JSON:et är nya
            // vägen: samma URL content-förhandlar på X-Requested-With och
            // page=N är KUMULATIV (page=100 → första 1000 träffarna i ETT
            // anrop; page>~150 ger 500). 1972 event-träffar totalt, varav
            // ~200/mån i fönstret. urlDateRegex pre-filtrerar som förut.
            sitemapUrl: 'https://www.studieframjandet.se/kurssok/?type=event&page=100',
            isJsonCatalog: true,
            urlPatterns: [/\/kalenderhandelser\/\d{4}\/\w+\/[^/]+\/?$/i],
            urlDateRegex: /\/(?<year>\d{4})\/(?<month>\w+)\//,
            maxUrls: 300,
        },
        updateFrequency: 'every-3d',
        notes: 'Probe 2026-06-04: sitemap (död 2026-07-02, 301→/Error). OMLAGD 2026-07-03 till kurssök-JSON via isJsonCatalog (X-Requested-With-negotiation, kumulativ page-param). Venue via #placeItem i c-articlemeta (fix 2026-07-02).',
        lastVerified: '2026-07-03',
    },

    // Bilda — studieförbund med kursdatabas på /arr/<id>/<slug>/. Detaljsidan
    // har `<dt>Start</dt><dd>YYYY-MM-DD</dd>` som text-parser plockar via
    // ISO-mönster. 494 arrangemang i sitemap, riktiga datum för framtida event.
    {
        // bilda (sitemap-varianten från 2026-06-04) ERSATT 2026-06-12 av
        // WP-REST-källan med samma id längre ner — den filtrerar på
        // Kulturprogram (arr-type=674) och ger exakt adress + klockslag ur
        // arr-meta-data istället för text-parse av detaljsidor.
        id: 'bilda-sitemap-ersatt',
        hostName: 'Bilda',
        region: 'national',
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://www.bilda.nu/arr-sitemap.xml',
            urlPatterns: [/\/arr\/\d+\/[^/]+\/?$/i],
            maxUrls: 300,
        },
        disabled: true,
        updateFrequency: 'every-3d',
        notes: 'ERSATT av wp-rest-källan "bilda" (arr-type=674). Behålls som dokumentation.',
        lastVerified: '2026-06-04',
    },

    // ─── SITEMAP-KÄLLOR PROBE 2026-06-04 (med gzip-stöd) ──────────────────────
    // 38 nya kommun-sajter funna via probe-sitemap efter att vi lagt in
    // gzip-stöd för komprimerade sitemap1.xml.gz-filer. Sorterade på volym.
    // URL-blacklist (default i engine) skippar kommunala möten/protokoll.
    {
        id: 'nykoping',
        hostName: 'Nyköping Kommun',
        region: 'nykoping',
        engine: 'sitemap',
        config: {
                    sitemapUrl: 'https://www.nykoping.se/sitemap.xml',
                    urlPatterns: [/\/(?:sv\/)?kalender\/[^/]+\/?$/i],
                    defaultCity: 'Nyköping',
                },
        disabled: true,
        updateFrequency: 'every-3d',
        notes: 'AVSTÄNGD 2026-09-07. "2404 event-URLs" var fel läsning: 2534 av 2535 '
            + 'kalender-URL:er ligger under /arkiv/kalender/ och är NÄMNDSPROTOKOLL '
            + '2018-2026 ("2021-06-14_1330_sammantrade_kommunstyrelsens-protokoll"). '
            + 'Dry-run 7/9: 300 sidor hämtade, 300 utan event-struktur, 0 event — '
            + '7,5 minuter av nattkedjan per körning för ingenting. Nyköping behöver '
            + 'en RIKTIG källa (kommunens kalender ligger inte i sitemapen); '
            + 'visitsormland täcker länet men inte staden.',
        lastVerified: '2026-09-07',
    },
    {
        id: 'svalov',
        hostName: 'Svalöv Kommun',
        region: 'svalov',
        engine: 'sitemap',
        config: {
                    sitemapUrl: 'https://www.svalov.se/sitemap.xml',
                    urlPatterns: [/\/(?:sv\/)?evenemang\/[^/]+\/?$/i],
                    defaultCity: 'Svalöv',
                },
        updateFrequency: 'every-3d',
        notes: 'Probe-sitemap 2026-06-04: 1183 event-URLs (evenemang-mönster).',
        lastVerified: '2026-06-04',
    },
    {
        id: 'jonkoping',
        hostName: 'Jönköping Kommun',
        region: 'jonkoping',
        // 28/11 (#300): 9 event per körning mot kalenderns 460. Sedan sitemapen
        // försvann 1/11 lästes bara korten som sidan ritar först. searchAppApi når
        // hela listan; motorn läser nu appens fältnamn (structuredStartDate,
        // location, locationCoordinates). 228 event i 30-dagarsfönstret med lokal,
        // klockslag och koordinater, samma adresser som de sparade.
        // Kalendern är webappen volunteer-list med /search-route (searchAppApi). allInOne hämtar
        // hela listan (467 träffar 28/11) i ett svar i stället för 52 sidanrop.
        engine: 'sitevision',
        config: {
            urls: ['https://www.jonkoping.se/evenemangskalender/evenemangskalender'],
            defaultCity: 'Jönköping',
            searchAppApi: { portletId: '12.76dae31e19adea1251f4cb88', allInOne: true },
            dropMunicipalMeetings: true,
        },
        updateFrequency: 'every-3d',
        notes: 'Probe-sitemap 2026-06-04: 925 event-URLs (evenemang-mönster). '
            + '1/11: sitemapen borta → sitevision + useBrowser på evenemangskalendern.',
        lastVerified: '2026-11-28',
    },
    {
        id: 'mora',
        hostName: 'Mora Kommun',
        region: 'mora',
        engine: 'sitemap',
        config: {
                    sitemapUrl: 'https://www.visitdalarna.se/sitemap.xml',
                    urlPatterns: [/\/(?:sv\/)?aktivitet(?:er)?\/[^/]+\/?$/i],
                    defaultCity: 'Mora',
                },
        updateFrequency: 'every-3d',
        notes: 'Probe-sitemap 2026-06-04: 904 event-URLs (aktivitet-mönster).',
        lastVerified: '2026-06-04',
    },
    {
        id: 'goteborg',
        hostName: 'Göteborg Kommun',
        region: 'goteborg',
        engine: 'sitemap',
        config: {
                    sitemapUrl: 'https://www.goteborg.com/sitemap.xml',
                    urlPatterns: [/\/(?:sv\/)?evenemang\/[^/]+\/?$/i],
                    defaultCity: 'Göteborg',
                },
        updateFrequency: 'every-3d',
        notes: 'Probe-sitemap 2026-06-04: 594 event-URLs (evenemang-mönster).',
        lastVerified: '2026-06-04',
    },
    {
        id: 'saffle',
        hostName: 'Säffle Kommun',
        region: 'saffle',
        engine: 'sitemap',
        config: {
                    sitemapUrl: 'https://www.saffle.se/sitemap.xml',
                    urlPatterns: [/\/(?:sv\/)?evenemang\/[^/]+\/?$/i],
                    defaultCity: 'Säffle',
                },
        updateFrequency: 'every-3d',
        // Fönstret vidgat 3/9 2026: dry-run visade +35 event mellan 30 och 180
        // dagar fram som 30-dagarsfiltret slängde. Orten är en av de nya
        // småortssidorna och tål inte att tappa dem.
        windowDays: 180,
        notes: 'Probe-sitemap 2026-06-04: 554 event-URLs (evenemang-mönster).',
        lastVerified: '2026-06-04',
    },
    {
        id: 'sodertalje',
        hostName: 'Södertälje Kommun',
        region: 'sodertalje',
        engine: 'sitemap',
        config: {
                    sitemapUrl: 'https://www.sodertalje.se/sitemap.xml',
                    urlPatterns: [/\/(?:sv\/)?aktivitet(?:er)?\/[^/]+\/?$/i],
                    defaultCity: 'Södertälje',
                },
        updateFrequency: 'every-3d',
        notes: 'Probe-sitemap 2026-06-04: 316 event-URLs (aktivitet-mönster).',
        lastVerified: '2026-06-04',
    },
    {
        id: 'falkenberg',
        hostName: 'Falkenberg Kommun',
        region: 'falkenberg',
        engine: 'sitemap',
        config: {
                    sitemapUrl: 'https://www.falkenberg.se/sitemap.xml',
                    urlPatterns: [/\/(?:sv\/)?evenemang\/[^/]+\/?$/i],
                    defaultCity: 'Falkenberg',
                    // Platsraden under rubriken: "Lokal - Gata 1 - Ort - 311 35".
                    // Lokalnamnet kan självt bära " - " ("Falkenberg - Teater
                    // Storan"), så de TRE sista leden är gata, ort, postnummer.
                    detailPlaceRegex: {
                        venue: /<!-- Location Information -->\s*<div[^>]*>\s*([^<]+?)\s+-\s+(?:(?! - )[^<])+\s+-\s+(?:(?! - )[^<])+\s+-\s+\d{3} ?\d{2}\s*</,
                        address: /<!-- Location Information -->\s*<div[^>]*>\s*[^<]+?\s+-\s+((?:(?! - )[^<])+\s+-\s+(?:(?! - )[^<])+\s+-\s+\d{3} ?\d{2})\s*</,
                    },
                    // Sajtens reservpunkt när lokalen saknar egen koordinat.
                    placeholderCoords: [[56.904894, 12.4912926]],
                    // Pristabellen (Kategori | PRIS): andra cellen per rad.
                    detailPriceSelector: 'table:has(th:contains("PRIS")) tbody td:nth-child(2)',
                },
        // Mätt 2026-09-07: samma 124 sidor hämtas oavsett fönster, men med
        // default-fönstret (30 d) sparades bara 41 av dem — 81 färdighämtade
        // höstevent kastades. Med 180 d: 122. Sitemap-källor filtrerar först
        // vid sparning, så bredden är gratis här (till skillnad från källor
        // med urlDateRegex, där fönstret styr hur mycket som hämtas).
        windowDays: 180,
        // Läker de kända eventen efter platsfixen 13/11 (#228): koordinater,
        // lokal och pris läses om på nästa körning.
        contentSweep: '2026-11-13',
        updateFrequency: 'every-3d',
        notes: 'Probe-sitemap 2026-06-04: 287 event-URLs (evenemang-mönster). '
            + 'Fönstret breddat 7/9 efter mätning (41 → 122 sparade). '
            + 'OBS: samma mätning på karlshamn/saffle/solvesborg gav NOLL skillnad — '
            + 'deras "outside" är passerade event, inte framtida. Mät innan du breddar.',
        lastVerified: '2026-09-07',
    },
    {
        id: 'katrineholm',
        hostName: 'Katrineholm Kommun',
        region: 'katrineholm',
        engine: 'sitemap',
        config: {
                    sitemapUrl: 'https://www.katrineholm.se/sitemap.xml',
                    urlPatterns: [/\/(?:sv\/)?evenemang\/[^/]+\/?$/i],
                    defaultCity: 'Katrineholm',
                },
        updateFrequency: 'every-3d',
        notes: 'Probe-sitemap 2026-06-04: 286 event-URLs (evenemang-mönster).',
        lastVerified: '2026-06-04',
    },
    {
        id: 'robertsfors',
        hostName: 'Robertsfors Kommun',
        region: 'robertsfors',
        engine: 'sitemap',
        config: {
                    sitemapUrl: 'https://www.robertsfors.se/sitemap.xml',
                    urlPatterns: [/\/(?:sv\/)?evenemang\/[^/]+\/?$/i],
                    defaultCity: 'Robertsfors',
                },
        updateFrequency: 'every-3d',
        notes: 'Probe-sitemap 2026-06-04: 285 event-URLs (evenemang-mönster).',
        lastVerified: '2026-06-04',
    },
    {
        id: 'krokom',
        hostName: 'Krokom Kommun',
        region: 'krokom',
        engine: 'sitemap',
        config: {
                    sitemapUrl: 'https://www.krokom.se/sitemap.xml',
                    urlPatterns: [/\/(?:sv\/)?evenemang\/[^/]+\/?$/i],
                    defaultCity: 'Krokom',
                },
        updateFrequency: 'every-3d',
        notes: 'Probe-sitemap 2026-06-04: 266 event-URLs (evenemang-mönster).',
        lastVerified: '2026-06-04',
    },
    {
        id: 'nassjo',
        hostName: 'Nässjö Kommun',
        region: 'nassjo',
        // 28/11 (#300): datumet i sluggen är PUBLICERINGSDAGEN
        // ("2026-04-02-konsert-west-of-eden" spelas 10 december), så urlDateRegex
        // gjorde att allt som lagts upp mer än 31 dagar före fönstret aldrig
        // hämtades. Kalendern är SiteVisions Events-modul: pageApi läser alla 66
        // (hitCount 66), 26 i 30-dagarsfönstret. Samma adresser och samma
        // platsregexar som förut.
        // Nässjö: kalendern är SiteVisions egen Events-modul (marketplace.sitevision.events 1.1.3), samma som
        // Värmdö och Degerfors → sitevision-motorns pageApi. pageId ur sv.PageContext, portletId = modulen.
        engine: 'sitevision',
        config: {
            urls: ['https://nassjo.se/uppleva-och-gora/evenemang.html'],
            defaultCity: 'Nässjö',
            pageApi: { pageId: '4.68f76f00163d8f4d6eb1da2', portletId: '12.5a24de3619dd3768148258d7' },
            // Samma platsblock som dagens sitemap-post läser (sidopanelens "Plats" + egen textruta).
            detailPlace: {
                venue: /<p class="sv-font-sidopanel-rubrik">\s*Plats\s*<\/p>[\s\S]{0,400}?<div class="sv-text-portlet-content">\s*<p[^>]*>\s*([^<]+?)\s*(?:<br\s*\/?>|<\/p>)/,
                address: /<p class="sv-font-sidopanel-rubrik">\s*Plats\s*<\/p>[\s\S]{0,400}?<div class="sv-text-portlet-content">\s*<p[^>]*>[^<]*<br\s*\/?>\s*([^<]+?)\s*<\/p>/,
            },
        },
        // Läker de kända eventen efter platsfixen 14/11.
        contentSweep: '2026-11-14',
        updateFrequency: 'every-3d',
        notes: 'Om-probad 7/9 2026 i runtknuten-svepet: eventen ligger djupt i arkivet med '
            + 'datum-prefixad slug (…/evenemang/ÅÅÅÅ-MM-DD-slug), inte på /evenemang/<slug> som '
            + 'det gamla mönstret letade efter. Runt Knuten ser 36 event här.',
        lastVerified: '2026-11-28',
        windowDays: 180,
    },
    {
        id: 'upplands-vasby',
        hostName: 'Upplands Väsby Kommun',
        region: 'upplands-vasby',
        engine: 'sitemap',
        config: {
                    sitemapUrl: 'https://upplandsvasby.se/sitemap.xml',
                    urlPatterns: [/\/(?:sv\/)?evenemang\/[^/]+\/?$/i],
                    defaultCity: 'Upplands Väsby',
                },
        updateFrequency: 'every-3d',
        notes: 'Probe-sitemap 2026-06-04: 244 event-URLs (evenemang-mönster).',
        lastVerified: '2026-06-04',
    },
    {
        id: 'alvdalen',
        hostName: 'Älvdalen Kommun',
        region: 'alvdalen',
        engine: 'sitemap',
        config: {
                    sitemapUrl: 'https://www.alvdalen.se/sitemap.xml',
                    urlPatterns: [/\/(?:sv\/)?evenemang\/[^/]+\/?$/i],
                    defaultCity: 'Älvdalen',
                },
        updateFrequency: 'every-3d',
        notes: 'Probe-sitemap 2026-06-04: 231 event-URLs (evenemang-mönster).',
        lastVerified: '2026-06-04',
    },
    {
        id: 'arvidsjaur',
        hostName: 'Arvidsjaur Kommun',
        region: 'arvidsjaur',
        engine: 'sitemap',
        config: {
                    sitemapUrl: 'https://www.arvidsjaur.se/sitemap.xml',
                    urlPatterns: [/\/(?:sv\/)?evenemang\/[^/]+\/?$/i],
                    defaultCity: 'Arvidsjaur',
                },
        updateFrequency: 'every-3d',
        notes: 'Probe-sitemap 2026-06-04: 226 event-URLs (evenemang-mönster).',
        lastVerified: '2026-06-04',
    },
    {
        id: 'solvesborg',
        hostName: 'Sölvesborg Kommun',
        region: 'solvesborg',
        engine: 'sitemap',
        config: {
                    sitemapUrl: 'https://www.solvesborg.se/sitemap.xml',
                    urlPatterns: [/\/(?:sv\/)?evenemang\/[^/]+\/?$/i],
                    defaultCity: 'Sölvesborg',
                },
        updateFrequency: 'every-3d',
        // Fönstret vidgat 3/9 2026: dry-run visade +4 event mellan 30 och 180
        // dagar fram som 30-dagarsfiltret slängde. Orten är en av de nya
        // småortssidorna och tål inte att tappa dem.
        windowDays: 180,
        notes: 'Probe-sitemap 2026-06-04: 212 event-URLs (evenemang-mönster).',
        lastVerified: '2026-06-04',
    },
    {
        id: 'bollnas',
        hostName: 'Bollnäs Kommun',
        region: 'bollnas',
        engine: 'sitemap',
        config: {
                    sitemapUrl: 'https://bollnas.se/sitemap.xml',
                    urlPatterns: [/\/(?:sv\/)?evenemang\/[^/]+\/?$/i],
                    defaultCity: 'Bollnäs',
                },
        updateFrequency: 'every-3d',
        notes: 'Probe-sitemap 2026-06-04: 210 event-URLs (evenemang-mönster).',
        lastVerified: '2026-06-04',
    },
    {
        id: 'hedemora',
        hostName: 'Hedemora Kommun',
        region: 'hedemora',
        engine: 'sitemap',
        config: {
                    sitemapUrl: 'https://www.hedemora.se/sitemap_index.xml',
                    urlPatterns: [/\/(?:sv\/)?evenemang\/[^/]+\/?$/i],
                    defaultCity: 'Hedemora',
                },
        updateFrequency: 'every-3d',
        notes: 'Probe-sitemap 2026-06-04: 170 event-URLs (evenemang-mönster).',
        lastVerified: '2026-06-04',
    },
    {
        id: 'orsa',
        hostName: 'Orsa Kommun',
        region: 'orsa',
        engine: 'sitemap',
        config: {
                    sitemapUrl: 'https://www.orsa.se/sitemap.xml',
                    urlPatterns: [/\/(?:sv\/)?evenemang\/[^/]+\/?$/i],
                    defaultCity: 'Orsa',
                },
        updateFrequency: 'every-3d',
        notes: 'Probe-sitemap 2026-06-04: 168 event-URLs (evenemang-mönster).',
        lastVerified: '2026-06-04',
    },
    {
        id: 'hoganas',
        hostName: 'Höganäs Kommun',
        region: 'hoganas',
        engine: 'sitemap',
        config: {
                    sitemapUrl: 'https://www.hoganas.se/sitemap.xml',
                    urlPatterns: [/\/(?:sv\/)?evenemang\/[^/]+\/?$/i],
                    defaultCity: 'Höganäs',
                },
        updateFrequency: 'every-3d',
        notes: 'Probe-sitemap 2026-06-04: 166 event-URLs (evenemang-mönster).',
        lastVerified: '2026-06-04',
    },
    {
        id: 'ale',
        hostName: 'Ale Kommun',
        region: 'ale',
        engine: 'sitemap',
        config: {
                    sitemapUrl: 'https://www.ale.se/sitemap.xml',
                    urlPatterns: [/\/(?:sv\/)?evenemang\/[^/]+\/?$/i],
                    defaultCity: 'Ale',
                },
        updateFrequency: 'every-3d',
        notes: 'Probe-sitemap 2026-06-04: 157 event-URLs (evenemang-mönster).',
        lastVerified: '2026-06-04',
    },
    {
        id: 'osby',
        hostName: 'Osby Kommun',
        region: 'osby',
        engine: 'sitemap',
        config: {
                    sitemapUrl: 'https://www.osby.se/sitemap.xml',
                    urlPatterns: [/\/(?:sv\/)?evenemang\/[^/]+\/?$/i],
                    defaultCity: 'Osby',
                },
        updateFrequency: 'every-3d',
        notes: 'Probe-sitemap 2026-06-04: 118 event-URLs (evenemang-mönster).',
        lastVerified: '2026-06-04',
    },
    {
        id: 'savsjo',
        hostName: 'Sävsjö Kommun',
        region: 'savsjo',
        engine: 'sitemap',
        config: {
                    sitemapUrl: 'https://www.savsjo.se/sitemap.xml',
                    urlPatterns: [/\/(?:sv\/)?evenemang\/[^/]+\/?$/i],
                    defaultCity: 'Sävsjö',
                },
        updateFrequency: 'every-3d',
        notes: 'Probe-sitemap 2026-06-04: 107 event-URLs (evenemang-mönster).',
        lastVerified: '2026-06-04',
    },
    {
        id: 'ystad',
        hostName: 'Ystad Kommun',
        region: 'ystad',
        engine: 'sitemap',
        config: {
                    sitemapUrl: 'https://www.ystad.se/sitemap.xml',
                    urlPatterns: [/\/(?:sv\/)?evenemang\/[^/]+\/?$/i],
                    defaultCity: 'Ystad',
                },
        updateFrequency: 'every-3d',
        // Fönstret vidgat 3/9 2026: dry-run visade +37 event mellan 30 och 180
        // dagar fram som 30-dagarsfiltret slängde. Orten är en av de nya
        // småortssidorna och tål inte att tappa dem.
        windowDays: 180,
        notes: 'Probe-sitemap 2026-06-04: 107 event-URLs (evenemang-mönster).',
        lastVerified: '2026-06-04',
    },
    {
        id: 'visitystadosterlen',
        hostName: 'Visit Ystad & Österlen',
        region: 'ystad',
        engine: 'sitemap',
        config: {
            // Sitemap-INDEX → två dynamic-evenemang-delar (~4 980 URLs).
            sitemapUrl: 'https://www.visitystadosterlen.se/sitemap.xml',
            urlPatterns: [/\/evenemang-1\/[^/]+\/\d+\/?$/i],
            // Wix-sidan är enorm (~500 KB) och FULL av datum (relaterade
            // event, brödtext) — datumet tas BARA ur "När:"-fältet: rubriken
            // <h2>När:</h2> följs av värde-diven ("tisdag 29 september",
            // "från fredag 3 juli till fredag 31 juli" — utan år). Vecko-
            // dagen valideras av shiftYearToWeekday (11/9-bygget): spökdatum
            // som inte går ihop med något närliggande år KASTAS.
            detailDateSelector: 'div:has(> h2:contains("När")) + div',
            defaultCity: 'Ystad',
            // "Var:"-fältets värde (14/11 2026) ligger INTE intill sin rubrik
            // i DOM:en utan i mallens egen komponent, samma id på varje
            // eventsida: <div id="comp-lesmkhog"><p><span>Glimmingehus<br>
            // Borgvägen 6<br> 27556 Hammenhög</span></p></div>. Selektorn ger
            // lokal + postort, regexen lägger till gatan. Utan dem låg alla
            // 78 event på Ystads mittpunkt, även de i Simrishamn/Tomelilla.
            detailPlaceSelector: '#comp-lesmkhog',
            detailPlaceRegex: {
                address: /id="comp-lesmkhog"[^>]*>\s*<p[^>]*>\s*<span[^>]*>[^<]*<br\s*\/?>\s*([\s\S]*?)\s*<\/span>/,
            },
            // SPÖK-URL-FARAN (probe 13/9): Wix återanvänder/behåller gamla
            // item-URL:er som svarar 200 med ETT ANNAT events innehåll
            // (medeltidsläger-slug visade Late Night Comedy). lastmod-desc-
            // sorteringen + måttligt cap håller körningen på färska items;
            // veckodagsvakten kastar de flesta spökdatumen. Höj inte capet
            // oprövat — då börjar svansen av döda URLs skrapas.
            maxUrls: 120,
        },
        // Läker de kända eventen efter platsfixen 14/11.
        contentSweep: '2026-11-14',
        updateFrequency: 'weekly',
        status: 'experimental',
        windowDays: 120,
        notes: 'Receptet från källsvepet 4/9 — byggbart först när veckodagsvaliderad årsinferens fanns (Norrköping 11/9). Regionen spänner Ystad/Simrishamn/Tomelilla — defaultCity Ystad är fallback, pipelinens platsextraktion får göra resten.',
        lastVerified: '2026-09-13',
        discovery: { method: 'probe-sitemap', probeUrl: 'https://www.visitystadosterlen.se/sitemap.xml', date: '2026-09-04', rawEventCount: 4982 },
    },
    {
        id: 'karlstad',
        hostName: 'Karlstad Kommun',
        region: 'karlstad',
        engine: 'sitemap',
        config: {
                    sitemapUrl: 'https://karlstad.se/sitemap.xml',
                    urlPatterns: [/\/(?:sv\/)?kalender\/[^/]+\/?$/i],
                    defaultCity: 'Karlstad',
                },
        updateFrequency: 'every-3d',
        notes: 'Probe-sitemap 2026-06-04: 103 event-URLs (kalender-mönster).',
        lastVerified: '2026-06-04',
    },
    {
        id: 'uddevalla',
        hostName: 'Uddevalla Kommun',
        region: 'uddevalla',
        engine: 'sitemap',
        config: {
                    sitemapUrl: 'https://uddevalla.se/sitemap.xml',
                    urlPatterns: [/\/(?:sv\/)?event\/[^/]+\/?$/i],
                    defaultCity: 'Uddevalla',
                },
        updateFrequency: 'every-3d',
        notes: 'Probe-sitemap 2026-06-04: 100 event-URLs (event-mönster).',
        lastVerified: '2026-06-04',
    },
    {
        id: 'skelleftea',
        hostName: 'Skellefteå Kommun',
        region: 'skelleftea',
        // 28/11 (#300): den gamla posten läste 97 gamla /aktiviteter/-sidor ur
        // sitemapen och sparade 0 per körning. Kommunens kalender är en hostad
        // Cruncho-widget: 129 poster i 30-dagarsfönstret. 112 av titlarna finns
        // redan från visit-skelleftea (gotohub) under andra adresser, så nettot är
        // cirka 17 event och resten ska dubblettrensningen slå ihop.
        // Skellefteå: kommunens evenemangskalender är en inbäddad hostad Cruncho-widget (skelleftea.cruncho.co),
        // destination "skelleftea". Nuvarande post (sitemap, /aktivitet(er)/) läser gamla aktivitetssidor: 97 funna, 0 sparade.
        engine: 'cruncho',
        config: {
            pageUrl: 'https://skelleftea.se/invanare/startsida/uppleva-och-gora/evenemang/evenemangskalender',
            hostedApi: { destination: 'skelleftea', siteBase: 'https://skelleftea.cruncho.co' },
            defaultCity: 'Skellefteå',
        },
        updateFrequency: 'every-3d',
        notes: 'Probe-sitemap 2026-06-04: 95 event-URLs (aktivitet-mönster).',
        lastVerified: '2026-11-28',
    },
    {
        id: 'visit-skelleftea',
        hostName: 'Visit Skellefteå',
        region: 'skelleftea',
        engine: 'gotohub',
        config: {
            baseUrl: 'https://visitskelleftea.se',
            detailPattern: /\/evenemangsarkiv\//i,
            defaultCity: 'Skellefteå',
        },
        updateFrequency: 'daily',
        status: 'experimental',
        expectedMinEvents: 20,
        discovery: {
            method: 'manual',
            probeUrl: 'https://visitskelleftea.se/front/components/List/Search?locale=sv-SE&view=ListView&page=1&pageSize=16&types=event&categories=events',
            date: '2026-08-20',
            rawEventCount: 169,
            notes: 'GoToHub/Visit Group-plattform (Umbraco-front). List/Search-fragment med page-total-header, detaljsidor med JSON-LD Event + Maps-länk med exakta koordinater.',
        },
        notes: 'Skellefteås turistkalender — 169 event vid upptäckt (staden hade 156 totalt, 35 lokala innan). JSON-LD:s PostalAddress är TOM men kartlänken ger exakta koordinater (100 % täckning i test). Datum är date-only → fix-times tar klockslag. Skrapades fram som Citybreak-spår 2026-08-20; visitlulea/visitumea/hogakusten kör INTE samma komponent.',
        lastVerified: '2026-08-20',
    },
    {
        id: 'angelholm',
        hostName: 'Ängelholm Kommun',
        region: 'angelholm',
        engine: 'sitemap',
        config: {
                    sitemapUrl: 'https://www.engelholm.se/sitemap.xml',
                    urlPatterns: [/\/(?:sv\/)?evenemang\/[^/]+\/?$/i],
                    defaultCity: 'Ängelholm',
                    // Platsraden bär en skärmläsaretikett som följde med i
                    // namnet ("Plats: Hjärnarps bibliotek" → ingen geokodträff):
                    //   <div class="location …"><i …></i> <span class="env-assistive-text" …>Plats: </span>Hjärnarps bibliotek</div>
                    detailPlaceRegex: {
                        venue: /<span class="env-assistive-text"[^>]*>\s*Plats:\s*<\/span>\s*([^<]+?)\s*<\/div>/,
                    },
                },
        // Läker de kända eventen efter platsfixen 14/11.
        contentSweep: '2026-11-14',
        updateFrequency: 'every-3d',
        notes: 'Probe-sitemap 2026-06-04: 92 event-URLs (evenemang-mönster).',
        lastVerified: '2026-06-04',
    },
    {
        id: 'upplands-bro',
        hostName: 'Upplands-Bro Kommun',
        region: 'upplands-bro',
        engine: 'sitemap',
        config: {
                    sitemapUrl: 'https://www.upplands-bro.se/sitemap.xml',
                    urlPatterns: [/\/(?:sv\/)?evenemang\/[^/]+\/?$/i],
                    defaultCity: 'Upplands-Bro',
                    // Platsraden i sidhuvudet, före "Hitta hit"-länken:
                    // "Ekhammarhallen, Skolvägen 20, 196 34, Kungsängen" eller
                    // bara "Brohuset/Biblioteket, Bro" (#229).
                    detailPlaceRegex: {
                        venue: /<span>\s*([^<,]+?)\s*(?:,[^<]*)?<\/span>\s*<a href="https:\/\/www\.google\.com\/maps\?q=/,
                        address: /<span>[^<,]+,\s*([^<]*\d[^<]*?)\s*<\/span>\s*<a href="https:\/\/www\.google\.com\/maps\?q=/,
                    },
                    // Kommunens två tätorter, när lokalen bär ortsnamnet
                    // ("Danssalen Brohuset", "Kungsängens bibliotek") och raden
                    // saknar postort. Bro skiftlägeskänsligt och inte efter
                    // bindestreck, så varken "bro" eller "Upplands-Bro" träffar.
                    titlePlaces: [
                        { re: /\bKungsängen/i, city: 'Kungsängen' },
                        { re: /(?<![\wåäöÅÄÖ-])Bro(?:huset)?(?![\wåäö])/, city: 'Bro' },
                    ],
                },
        contentSweep: '2026-11-14',
        updateFrequency: 'every-3d',
        notes: 'Probe-sitemap 2026-06-04: 79 event-URLs (evenemang-mönster).',
        lastVerified: '2026-06-04',
    },
    {
        id: 'asele',
        hostName: 'Åsele Kommun',
        region: 'asele',
        engine: 'sitemap',
        config: {
                    sitemapUrl: 'https://www.asele.se/sitemap.xml',
                    urlPatterns: [/\/(?:sv\/)?evenemang\/[^/]+\/?$/i],
                    defaultCity: 'Åsele',
                },
        updateFrequency: 'every-3d',
        notes: 'Probe-sitemap 2026-06-04: 69 event-URLs (evenemang-mönster).',
        lastVerified: '2026-06-04',
    },
    {
        id: 'vingaker',
        hostName: 'Vingåker Kommun',
        region: 'vingaker',
        // 28/11 (#300): Limeparks "filterable list" läses direkt (limeListApi), 77 poster
        // och 60 i fönstret mot sitemapens 59 och 42. Kopiorna av återkommande event
        // (/visitvingaker/…/<slug>.5.<id>.html) finns bara i listan. Klockslaget ur
        // postens tidsstämpel, lokalen ur listan eller faktarutan på detaljsidan:
        //   <div class="…list-item--plats"><dt>Plats:</dt><dd …>Vingåkers biograf</dd></div>
        // Samma adresser som sitemap-posten sparade.
        engine: 'sitevision',
        config: {
            // Klockslaget ur detaljsidan: listan visar bara datumet (#298, mot Runt knuten 29/11).
            detailTime: true,
            urls: ['https://vingaker.se/visit-vingaker/evenemangskalender'],
            limeListApi: { portletId: '12.3bd80ad31932973acc5cab9' },
            detailPlace: {
                venue: /list-item--plats">\s*<dt[\s\S]*?<\/dt>\s*<dd class="lp-metadata-box__value">([\s\S]*?)<\/dd>/,
            },
            fetchDetailDesc: true,
            defaultCity: 'Vingåker',
        },
        updateFrequency: 'every-3d',
        notes: 'Probe-sitemap 2026-06-04: 66 event-URLs (kalender-mönster).',
        lastVerified: '2026-11-28',
        // Läser om kända event en gång så detailTime når dem (#298, 29/11 2026).
        contentSweep: '2026-11-29',
    },
    {
        id: 'tyreso',
        hostName: 'Tyresö Kommun',
        region: 'tyreso',
        engine: 'sitemap',
        config: {
                    sitemapUrl: 'https://www.tyreso.se/sitemap.xml',
                    urlPatterns: [/\/(?:sv\/)?evenemang\/[^/]+\/?$/i],
                    defaultCity: 'Tyresö',
                    // Faktarutans platsrad (14/11 2026):
                    //   <div class="sol-event-info-field"><span>Plats:</span> Biblioteket i Tyresö centrum, Östangränd 7 </div>
                    // Motorn läste den aldrig (etiketten är en <span>), och
                    // adressgissningen tog i stället SIDFOTENS besöksadress:
                    // 39 event hade "Marknadsgränd 2" (kommunhuset) som adress.
                    // Namnet är ledet före första kommat; HELA raden sätts som
                    // adress så att sidfoten aldrig vinner när raden finns.
                    detailPlaceRegex: {
                        venue: /<span>\s*Plats:\s*<\/span>\s*([^<,]+?)\s*[,<]/,
                        address: /<span>\s*Plats:\s*<\/span>\s*([^<]+?)\s*<\/div>/,
                    },
                },
        // Läker de kända eventen efter platsfixen 14/11.
        contentSweep: '2026-11-14',
        updateFrequency: 'every-3d',
        notes: 'Probe-sitemap 2026-06-04: 53 event-URLs (evenemang-mönster).',
        lastVerified: '2026-06-04',
    },
    {
        id: 'mullsjo',
        hostName: 'Mullsjö Kommun',
        region: 'mullsjo',
        engine: 'sitemap',
        config: {
                    sitemapUrl: 'https://mullsjo.se/sitemap.xml',
                    urlPatterns: [/\/(?:sv\/)?evenemang\/[^/]+\/?$/i],
                    defaultCity: 'Mullsjö',
                },
        updateFrequency: 'every-3d',
        // Fönstret vidgat 3/9 2026: dry-run visade +13 event mellan 30 och 180
        // dagar fram som 30-dagarsfiltret slängde (småortssvepet).
        windowDays: 180,
        notes: 'Probe-sitemap 2026-06-04: 53 event-URLs (evenemang-mönster).',
        lastVerified: '2026-06-04',
    },
    {
        id: 'gotland',
        hostName: 'Region Gotland',
        region: 'gotland',
        engine: 'sitemap',
        config: {
                    sitemapUrl: 'https://www.gotland.se/sitemap.xml',
                    // Sajten omlagd: event ligger under /arkiv/evenemang/arkiv/<ISO-datum>-<slug>
                    // samt underverksamheter /rg/<x>/evenemang/evenemang/<ISO-datum>-<slug>
                    // (Revet/Energicentrum/Almedalsveckan). Gamla mönstret /evenemang/<slug>
                    // gav ~0. Datum i URL:en → urlDateRegex förfiltrerar;
                    // detaljsidor har <time datetime>.
                    urlPatterns: [/\/evenemang\/(?:arkiv|evenemang)\/\d{4}-\d{2}-\d{2}-[^/]+\/?$/i],
                    urlDateRegex: /\/(?<year>\d{4})-(?<month>\d{2})-(?<day>\d{2})-/,
                    defaultCity: 'Visby',
                },
        updateFrequency: 'every-3d',
        notes: 'Gotland-maxning 2026-07-27: URL-mönster lagat (302 event-URLs i sitemap, ~13 framtida — Region Gotlands egna arrangemang, ej öns turistkalender; den är gotland.com).',
        lastVerified: '2026-07-27',
    },
    {
        id: 'emmaboda',
        hostName: 'Emmaboda Kommun',
        region: 'emmaboda',
        engine: 'sitemap',
        config: {
                    sitemapUrl: 'https://www.emmaboda.se/sitemap.xml',
                    urlPatterns: [/\/(?:sv\/)?evenemang\/[^/]+\/?$/i],
                    defaultCity: 'Emmaboda',
                },
        updateFrequency: 'every-3d',
        notes: 'Probe-sitemap 2026-06-04: 50 event-URLs (evenemang-mönster).',
        lastVerified: '2026-06-04',
    },
    {
        id: 'leksand',
        hostName: 'Leksand Kommun',
        region: 'leksand',
        engine: 'sitemap',
        config: {
                    sitemapUrl: 'https://www.leksand.se/sitemap.xml',
                    urlPatterns: [/\/(?:sv\/)?evenemang\/[^/]+\/?$/i],
                    defaultCity: 'Leksand',
                },
        updateFrequency: 'weekly',
        notes: 'Probe-sitemap 2026-06-04: 44 event-URLs (evenemang-mönster).',
        lastVerified: '2026-06-04',
    },
    {
        id: 'halmstad',
        hostName: 'Halmstad Kommun',
        region: 'halmstad',
        engine: 'sitemap',
        config: {
                    sitemapUrl: 'https://www.destinationhalmstad.se/sitemap.xml',
                    urlPatterns: [/\/(?:sv\/)?evenemang\/[^/]+\/?$/i],
                    defaultCity: 'Halmstad',
                },
        updateFrequency: 'weekly',
        notes: 'Probe-sitemap 2026-06-04: 41 event-URLs (evenemang-mönster).',
        lastVerified: '2026-06-04',
    },
    {
        id: 'bjurholm',
        hostName: 'Bjurholm Kommun',
        region: 'bjurholm',
        engine: 'sitemap',
        config: {
                    sitemapUrl: 'https://www.bjurholm.se/sitemap.xml',
                    urlPatterns: [/\/(?:sv\/)?evenemang\/[^/]+\/?$/i],
                    defaultCity: 'Bjurholm',
                },
        updateFrequency: 'weekly',
        notes: 'Probe-sitemap 2026-06-04: 32 event-URLs (evenemang-mönster).',
        lastVerified: '2026-06-04',
    },

    // ─── SITEMAP-KÄLLOR PROBE 2026-06-04 (lägre tröskel min=5) ──────────────
    // 30 till mindre kommuner. URL-blacklist + title-blacklist hindrar
    // falska positiva (cookie-banners, parkeringsavstängningar etc).
    {
        id: 'amal',
        hostName: 'Åmål Kommun',
        region: 'amal',
        engine: 'sitemap',
        config: {
                    sitemapUrl: 'https://www.amal.se/sitemap.xml',
                    urlPatterns: [/\/(?:sv\/)?evenemang\/[^/]+\/?$/i],
                    defaultCity: 'Åmål',
                },
        updateFrequency: 'weekly',
        notes: 'Probe-sitemap 2026-06-04: 29 event-URLs (evenemang-mönster).',
        lastVerified: '2026-06-04',
    },
    {
        id: 'alvkarleby',
        hostName: 'Älvkarleby Kommun',
        region: 'alvkarleby',
        // 28/11 (#300): listan är inte kapad, men källan gick weekly och
        // bioprogrammet läggs upp tätare (14 av 24 event kom efter senaste
        // körningen). Listsidan läses nu som katalog och datumet ur eventets
        // faktatabell: fritextdateringen satte två event på fel dag och tog med
        // sidan "Pågående evenemang" som event. canonicalUrl behåller dagens
        // nycklar (nollbreddsblanksteg i åtta sidnamn).
        // Älvkarleby evenemang (www.alvkarleby.se/uppleva-och-gora/evenemang.html): klassisk SiteVision-arkivlista, hela
        // kalendern (24 kort) på EN sida, utan paginering. Listsidan som katalog i stället för sitemap.xml:
        //  - /evenemang/evenemang/ släpper inte in sidan "Pågående evenemang" (ligger som event 11/12 i spegeln i dag),
        //  - datumet tas ur eventets egen faktatabell ("Tid: 6 december kl 19.00"), inte ur sidans fritext.
        // Detaljsidans första <h1> är sidhuvudets "Kontakta kommunen…"; eventets tabell är .pagecontent .lp-event-details-first.
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://www.alvkarleby.se/uppleva-och-gora/evenemang.html',
            isHtmlCatalog: true,
            urlPatterns: [/\/evenemang\/evenemang\/[^/]+\.html$/i],
            detailDateSelector: '.pagecontent .lp-event-details-first',
            // Åtta sidnamn bär ett nollbreddsblanksteg (U+200B) efter datumet. Katalogläget procentkodar det, spegeln har
            // det rått (från sitemapen): skriv tillbaka, så att adressen (nyckeln) blir densamma som i dag.
            canonicalUrl: [/%E2%80%8B/i, '\u200B'],
            defaultCity: 'Älvkarleby',
        },
        updateFrequency: 'every-3d',
        notes: 'Probe-sitemap 2026-06-04: 23 event-URLs (evenemang-mönster).',
        lastVerified: '2026-11-28',
    },
    {
        id: 'boras',
        hostName: 'Borås Kommun',
        region: 'boras',
        engine: 'sitemap',
        config: {
                    sitemapUrl: 'https://www.boras.se/sitemap.xml',
                    urlPatterns: [/\/(?:sv\/)?evenemang\/[^/]+\/?$/i],
                    defaultCity: 'Borås',
                },
        // Fokusstad 2026-08-09: 55 av 62 hittade event låg utanför 30d-fönstret.
        windowDays: 180,
        updateFrequency: 'weekly',
        notes: 'Probe-sitemap 2026-06-04: 23 event-URLs (evenemang-mönster).',
        lastVerified: '2026-06-04',
    },
    {
        id: 'boras-com',
        // Hette Borås TME till 20/8 2025 (pressmeddelande via TT). Sparade
        // event döptes om av oneoff-boras-co-2026-10-09.ts.
        hostName: 'Borås & Co',
        region: 'boras',
        engine: 'wp-graphql',
        config: {
            // Destinationssajten (boras.com) är Next.js mot headless WP på
            // cms.boras.com. wp/v2-REST:en har acf:[] — datumen bor BARA i
            // WPGraphQL. Aggregerar stadens kalender (bibliotek, museer m.m.).
            endpoint: 'https://cms.boras.com/graphql',
            eventBaseUrl: 'https://www.boras.com',
            defaultCity: 'Borås',
        },
        // Fokusstad 2026-08-09: 169 av 256 hittade event låg utanför 30d-fönstret.
        windowDays: 180,
        updateFrequency: 'daily',
        notes: 'Agent-probe 2026-07-27: 246 event varav 74 i 30d-fönstret. Självstädande (WP trashar passerade event). language:SV-filter i queryn — inga EN-dubbletter.',
        lastVerified: '2026-07-27',
        discovery: {
            method: 'probe-xhr',
            probeUrl: 'https://cms.boras.com/graphql',
            date: '2026-07-27',
            rawEventCount: 246,
            notes: 'WPGraphQL med öppen introspection; acfEvents-fältgruppen bär eventDateFrom/eventTime/eventPlace/eventVisitingAddress.',
        },
    },
    {
        id: 'ahaga',
        hostName: 'Åhaga',
        region: 'boras',
        engine: 'sitemap',
        config: {
            // WP utan event-CPT: eventen är vanliga posts under /evenemang/<slug>/;
            // passerade flyttas till /passerad/ (självstädande). Svensk datumtext
            // server-renderad — cheerio-fallbacken tar den.
            sitemapUrl: 'https://ahaga.se/wp-sitemap-posts-post-1.xml',
            urlPatterns: [/\/evenemang\/[^/]+\/?$/i],
            defaultCity: 'Borås',
            maxUrls: 50,
        },
        // Fokusstad 2026-08-09: 23 av 25 hittade event låg utanför 30d-fönstret.
        windowDays: 180,
        updateFrequency: 'every-3d',
        status: 'experimental',
        notes: 'Agent-probe 2026-07-27: 24 kommande /evenemang/-URLs (mäss- och konserthall). Ingen JSON-LD Event.',
        lastVerified: '2026-07-27',
        discovery: { method: 'probe-sitemap', probeUrl: 'https://ahaga.se/wp-sitemap-posts-post-1.xml', date: '2026-07-27', rawEventCount: 24 },
    },
    {
        id: 'boras-stadsteater',
        hostName: 'Borås Stadsteater',
        region: 'boras',
        engine: 'sitemap',
        config: {
            // SiteVision-index → sitemap1.xml.gz (gzippad — enginen hanterar .gz).
            // En URL = en produktion med datumintervall; slugens datum är
            // publiceringsdatum, speldatum står i sidtexten.
            sitemapUrl: 'https://borasstadsteater.se/sitemap.xml',
            urlPatterns: [/\/forestallningar\/[^/]+\/?$/i],
            defaultCity: 'Borås',
            maxUrls: 40,
        },
        // Fokusstad 2026-08-09: 23 av 24 hittade event låg utanför 30d-fönstret
        // (teatersäsongen släpps i klump). Passerade produktioner klipps ändå
        // av fönstrets startkant.
        windowDays: 180,
        updateFrequency: 'every-3d',
        status: 'experimental',
        notes: 'Agent-probe 2026-07-27: 29 /forestallningar/-URLs i sitemap1.xml.gz (~8 aktuella produktioner). Gamla produktioner ligger kvar — fönstret klipper.',
        lastVerified: '2026-07-27',
        discovery: { method: 'probe-sitemap', probeUrl: 'https://borasstadsteater.se/sitemap.xml', date: '2026-07-27', rawEventCount: 29 },
    },
    {
        id: 'navet',
        hostName: 'Navet Science Center',
        region: 'boras',
        engine: 'sitemap',
        config: {
            // Yoast events-sitemap. URL:erna är nästlade per kategori
            // (/evenemang/<kategori>/<slug>/) — ta bara publika kategorier,
            // skippa för-lärare/för-skolor och "Stängt". Datumtext ofta utan
            // årtal ("14 augusti").
            sitemapUrl: 'https://www.navet.com/events-sitemap.xml',
            urlPatterns: [/\/evenemang\/(?:allmanhet|lovaktiviteter|for-alla)\/[^/]+\/?$/i],
            urlBlacklist: [/\/stangt\/?$/i],
            defaultCity: 'Borås',
            maxUrls: 30,
        },
        updateFrequency: 'every-3d',
        status: 'experimental',
        notes: 'Agent-probe 2026-07-27: 11 URLs. wp/v2/events finns men acf:[] — inga datum via REST.',
        lastVerified: '2026-07-27',
        discovery: { method: 'probe-sitemap', probeUrl: 'https://www.navet.com/events-sitemap.xml', date: '2026-07-27', rawEventCount: 11 },
    },
    {
        id: 'falkoping',
        hostName: 'Falköping Kommun',
        region: 'falkoping',
        engine: 'sitemap',
        config: {
                    sitemapUrl: 'https://falkoping.se/sitemap.xml',
                    urlPatterns: [/\/(?:sv\/)?kalender\/[^/]+\/?$/i],
                    defaultCity: 'Falköping',
                },
        updateFrequency: 'weekly',
        notes: 'Probe-sitemap 2026-06-04: 22 event-URLs (kalender-mönster).',
        lastVerified: '2026-06-04',
    },
    {
        id: 'nacka',
        hostName: 'Nacka Kommun',
        region: 'nacka',
        // 28/11 (#300): posten läste fel sidor. Sitemap-mönstret /evenemang/<slug>
        // träffade Kulturhuset Älta, musikskolan och personalens träning, inte
        // kalendern "På gång i Nacka" (2 event per körning mot kalenderns 50).
        // Listan är kumulativ: ?panel=list&page=100 ger alla kort i ett anrop. Ett
        // kort per tillfälle med egen adress (?occurrence=…): 103 tillfällen av 45
        // event i 30-dagarsfönstret, så en utställning blir ett event per dag.
        // Nacka: kalendern "På gång i Nacka" (Episerver). Listan är KUMULATIV: ?panel=list&page=N ger de första N*6 korten,
        // så ett högt sidnummer ger hela kalendern i ett anrop (page=100 = 600 kort; 149 kort 28/11 2026).
        // Korten bär <time datetime>, så sitevision-motorns grundläge läser dem. Ett kort per tillfälle, adressen bär ?occurrence=.
        engine: 'sitevision',
        config: {
            urls: ['https://www.nacka.se/pa-gang-i-nacka/?panel=list&page=100'],
            defaultCity: 'Nacka',
            pathFilter: '/pa-gang-i-nacka/',
            maxItems: 600,
            // Kortets "Plats:" ligger i ett element utan location/venue/place-klass, så lokalen tas ur detaljsidans faktaruta:
            //   <dt>Plats:</dt><dd><a href="#dialog-map"> Nacka konsthall, Dieselverkstaden, Marcusplatsen 17 </a></dd>
            detailPlace: {
              venue: /<dt[^>]*>\s*Plats:\s*<\/dt>\s*<dd[^>]*>\s*(?:<a[^>]*>)?\s*([^<,]+?)\s*[<,]/,
              address: /<dt[^>]*>\s*Plats:\s*<\/dt>\s*<dd[^>]*>\s*(?:<a[^>]*>)?\s*[^<,]+,\s*([^<]+?)\s*</,
            },
        },
        updateFrequency: 'weekly',
        notes: 'Probe-sitemap 2026-06-04: 21 event-URLs (evenemang-mönster).',
        lastVerified: '2026-11-28',
    },
    {
        id: 'ockero',
        hostName: 'Öckerö Kommun',
        region: 'ockero',
        engine: 'sitemap',
        config: {
                    sitemapUrl: 'https://www.ockero.se/sitemap.xml',
                    urlPatterns: [/\/(?:sv\/)?evenemang\/[^/]+\/?$/i],
                    defaultCity: 'Öckerö',
                },
        updateFrequency: 'weekly',
        notes: 'Probe-sitemap 2026-06-04: 21 event-URLs (evenemang-mönster).',
        lastVerified: '2026-06-04',
    },
    {
        id: 'kalmar',
        hostName: 'Kalmar Kommun',
        region: 'kalmar',
        // 28/11 (#300): sitemap-mönstret krävde datumprefix i sluggen och träffade
        // 1 sida. itemsApi läser hela listan; motorn läser nu CGI-appens fältnamn.
        // 85 event på kalmar.se, 79 i 30-dagarsfönstret, lokal och klockslag på
        // alla.
        // kalmar.se/arkiv/evenemang.html är CGI:s eventListing: 9 kort i sidan, resten via /items
        // (273 poster 28/11, 9 per svar). 187 av posterna ligger på kalmar.com och läses redan av
        // kalmar-stad; pathFilter behåller kommunens egna (kalmar.se/arkiv/evenemang/).
        engine: 'sitevision',
        config: {
            urls: ['https://kalmar.se/arkiv/evenemang.html'],
            defaultCity: 'Kalmar',
            itemsApi: { pageId: '4.52a9a2e615abe2be36c167c7', portletId: '12.f5f3d9319eb4aabd3ddab2' },
            pathFilter: 'kalmar.se/arkiv/evenemang/',
            dropMunicipalMeetings: true,
        },
        updateFrequency: 'weekly',
        notes: 'Om-probad 7/9 2026 i runtknuten-svepet: eventen ligger djupt i arkivet med '
            + 'datum-prefixad slug (…/evenemang/ÅÅÅÅ-MM-DD-slug), inte på /evenemang/<slug> som '
            + 'det gamla mönstret letade efter. Runt Knuten ser 22 event här.',
        lastVerified: '2026-11-28',
        windowDays: 180,
    },
    {
        id: 'skara',
        hostName: 'Skara Kommun',
        region: 'skara',
        engine: 'sitemap',
        config: {
                    sitemapUrl: 'https://www.skara.se/sitemap.xml',
                    urlPatterns: [/\/(?:sv\/)?evenemang\/[^/]+\/?$/i],
                    defaultCity: 'Skara',
                },
        updateFrequency: 'weekly',
        notes: 'Probe-sitemap 2026-06-04: 19 event-URLs (evenemang-mönster).',
        lastVerified: '2026-06-04',
    },
    {
        id: 'hallsberg',
        hostName: 'Hallsberg Kommun',
        region: 'hallsberg',
        engine: 'sitemap',
        config: {
                    sitemapUrl: 'https://www.hallsberg.se/sitemap.xml',
                    urlPatterns: [/\/(?:sv\/)?evenemang\/[^/]+\/?$/i],
                    defaultCity: 'Hallsberg',
                },
        updateFrequency: 'weekly',
        notes: 'Probe-sitemap 2026-06-04: 19 event-URLs (evenemang-mönster).',
        lastVerified: '2026-06-04',
    },
    {
        id: 'falun',
        hostName: 'Falun Kommun',
        region: 'falun',
        engine: 'sitemap',
        config: {
                    sitemapUrl: 'https://www.falun.se/sitemap.xml',
                    urlPatterns: [/\/(?:sv\/)?evenemang\/[^/]+\/?$/i],
                    defaultCity: 'Falun',
                },
        updateFrequency: 'weekly',
        notes: 'Probe-sitemap 2026-06-04: 19 event-URLs (evenemang-mönster).',
        lastVerified: '2026-06-04',
    },
    {
        id: 'gislaved',
        hostName: 'Gislaved Kommun',
        region: 'gislaved',
        engine: 'sitemap',
        config: {
                    sitemapUrl: 'https://gislaved.se/sitemap.xml',
                    urlPatterns: [/\/(?:sv\/)?evenemang\/[^/]+\/?$/i],
                    defaultCity: 'Gislaved',
                },
        updateFrequency: 'weekly',
        notes: 'Probe-sitemap 2026-06-04: 18 event-URLs (evenemang-mönster).',
        lastVerified: '2026-06-04',
    },
    {
        id: 'kristianstad',
        hostName: 'Kristianstad Kommun',
        region: 'kristianstad',
        engine: 'sitemap',
        config: {
                    sitemapUrl: 'https://www.kristianstad.se/sitemap.xml',
                    urlPatterns: [/\/(?:sv\/)?aktivitet(?:er)?\/[^/]+\/?$/i],
                    defaultCity: 'Kristianstad',
                },
        updateFrequency: 'weekly',
        notes: 'Probe-sitemap 2026-06-04: 14 event-URLs (aktivitet-mönster).',
        lastVerified: '2026-06-04',
    },
    {
        id: 'enkoping',
        hostName: 'Enköping Kommun',
        region: 'enkoping',
        // 28/11 (#300): sidan bär bara de första korten; hela listan ligger bakom
        // Soleils items-API. itemsApi-läget mappar 0 av posterna (en form
        // mapSoleilItem inte läser), så adresserna tas ur JSON-svaret och datum och
        // plats ur detaljsidan. Lovaktiviteterna (ett eget arkiv) kom inte med
        // förut. 26 event i 30-dagarsfönstret.
        // Enköping (underwebben Upplev Enköping): Soleil eventListing (se.soleil.eventListing 1.1.0), count 41.
        // sitevision-motorns itemsApi-läge når API:t men mappar 0 av 41 (start.full/start.millis, ingen start.iso),
        // se resultatfilen. Tills mappern kan formen: sitemap-motorn med items-API:t som JSON-katalog.
        // Dagens sitemap-post missar dessutom lovaktiviteterna, som ligger under …/tipsa-lovaktiviteter/lista-lov/.
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://enkoping.se/appresource/4.1680c631864a7495f6465b9/12.608a717e187eae696ad175e2/items?start=0&num=200',
            isJsonCatalog: true,
            urlPatterns: [
                /\/evenemangskalender\/lista\/[^/]+\.html$/i,
                /\/tipsa-?lovaktiviteter\/lista-?lov\/[^/]+\.html$/i,
            ],
            // Faktarutan "Praktisk information": <dt>Adress:</dt><dd><span>Konstfönster Joar, Ågatan 29, Enköping</span></dd>
            // Fältet är fritext (lokal och gata i valfri ordning): hela fältet blir adress, och första ledet blir
            // lokalnamn bara när det saknar siffror ("Konsthallen i Tingshuset", inte "Torggatan 2").
            detailPlaceRegex: {
                venue: /Adress:<\/dt>\s*<dd[^>]*>\s*<span[^>]*>\s*([^<,.\d]+?)\s*(?:[,.]|<\/span>)/,
                address: /Adress:<\/dt>\s*<dd[^>]*>\s*<span[^>]*>\s*([^<]+?)\s*<\/span>/,
            },
            defaultCity: 'Enköping',
            maxUrls: 150,
        },
        updateFrequency: 'weekly',
        // Fönstret vidgat 3/9 2026: dry-run visade +4 event mellan 30 och 180
        // dagar fram som 30-dagarsfiltret slängde. Orten är en av de nya
        // småortssidorna och tål inte att tappa dem.
        windowDays: 180,
        notes: 'Om-probad 7/9 2026: 76 event-URLer i sitemapen under '
            + 'upplev-enkoping/evenemang/evenemangskalender/lista/. Ingen JSON-LD, men '
            + 'detaljsidan bär <time datetime> och "Datum: 6 oktober 2026" i texten — '
            + 'år finns, ingen gissning behövs.',
        lastVerified: '2026-11-28',
    },
    {
        id: 'habo',
        hostName: 'Habo Kommun',
        region: 'habo',
        engine: 'sitemap',
        config: {
                    sitemapUrl: 'https://www.habokommun.se/sitemap.xml',
                    urlPatterns: [/\/(?:sv\/)?kalender\/[^/]+\/?$/i],
                    defaultCity: 'Habo',
                },
        updateFrequency: 'weekly',
        notes: 'Probe-sitemap 2026-06-04: 12 event-URLs (kalender-mönster).',
        lastVerified: '2026-06-04',
    },
    {
        id: 'almhult',
        hostName: 'Älmhult Kommun',
        region: 'almhult',
        engine: 'sitemap',
        config: {
                    sitemapUrl: 'https://www.almhult.se/sitemap.xml',
                    urlPatterns: [/\/(?:sv\/)?evenemang\/[^/]+\/?$/i],
                    defaultCity: 'Älmhult',
                },
        updateFrequency: 'weekly',
        // Fönstret vidgat 3/9 2026: dry-run visade +3 event mellan 30 och 180
        // dagar fram som 30-dagarsfiltret slängde. Orten är en av de nya
        // småortssidorna och tål inte att tappa dem.
        windowDays: 180,
        notes: 'Probe-sitemap 2026-06-04: 12 event-URLs (evenemang-mönster). '
            + 'ÖPPET (7/9 2026): almhult.se/evenemang kör en CRUNCHO-kalender med 143 event — vi ser 12. '
            + 'Eventlistan ligger i registerInitialState-bloben 12.18df5c9518529a085143c84a (sidan har NIO '
            + 'blobbar; den första är bara filterinställningar, och /events-routen svarar tom JSON). '
            + 'Cruncho-motorn känner inte igen formen: datumen är {nextDate: \'tisdag 8 sep\'} utan år, inte ISO. '
            + 'Kräver en tredje variant i engines/cruncho.ts med veckodagsvaliderad årsinferens — samma krav '
            + 'som stoppade Ystad-Österlen 4/9.',
        lastVerified: '2026-06-04',
    },
    {
        id: 'almhult-cruncho',
        hostName: 'Upplev Älmhult',
        region: 'almhult-cruncho',
        engine: 'cruncho',
        config: {
            pageUrl: 'https://www.almhult.se/evenemang',
            // Rot-route-varianten, inte /events (den svarar tomt här). portletId
            // är den blob som bär events[] — sidan har nio, och den FÖRSTA är
            // bara filterinställningar. Se pageRoute i engines/cruncho.ts.
            pageRoute: { portletId: '12.18df5c9518529a085143c84a' },
            defaultCity: 'Älmhult',
        },
        updateFrequency: 'every-3d',
        status: 'experimental',
        windowDays: 180,
        notes: 'Hittad 7/9 2026 genom att skörda VILKA domäner som publicerar Älmhults-event: '
            + '143 kom härifrån medan sitemap-källan `almhult` ovan såg 12. Datumen saknar år '
            + '("fredag 11 sep") — veckodagen används som facit, och poster där ingen närliggande '
            + 'årgång ger rätt veckodag SLÄNGS hellre än dateras fel.',
        lastVerified: '2026-09-07',
        discovery: { method: 'probe-xhr', probeUrl: 'https://www.almhult.se/evenemang', date: '2026-09-07', rawEventCount: 143, notes: 'Rot-routen sniffad genom att klicka "Läs in fler evenemang" i Puppeteer.' },
    },
    {
        id: 'stromstad',
        hostName: 'Strömstad Kommun',
        region: 'stromstad',
        engine: 'sitemap',
        config: {
                    sitemapUrl: 'https://www.stromstad.se/sitemap.xml',
                    urlPatterns: [/\/(?:sv\/)?evenemang\/[^/]+\/?$/i],
                    defaultCity: 'Strömstad',
                },
        updateFrequency: 'weekly',
        notes: 'Probe-sitemap 2026-06-04: 12 event-URLs (evenemang-mönster).',
        lastVerified: '2026-06-04',
    },
    {
        id: 'karlskoga',
        hostName: 'Karlskoga Kommun',
        region: 'karlskoga',
        engine: 'sitemap',
        config: {
                    sitemapUrl: 'https://www.karlskoga.se/sitemap.xml',
                    urlPatterns: [/\/(?:sv\/)?aktivitet(?:er)?\/[^/]+\/?$/i],
                    defaultCity: 'Karlskoga',
                },
        updateFrequency: 'weekly',
        notes: 'Probe-sitemap 2026-06-04: 12 event-URLs (aktivitet-mönster).',
        lastVerified: '2026-06-04',
    },
    {
        id: 'tanum',
        hostName: 'Tanum Kommun',
        region: 'tanum',
        engine: 'sitemap',
        config: {
                    sitemapUrl: 'https://www.tanum.se/sitemap.xml',
                    urlPatterns: [/\/(?:sv\/)?evenemang\/[^/]+\/?$/i],
                    defaultCity: 'Tanum',
                },
        updateFrequency: 'weekly',
        notes: 'Probe-sitemap 2026-06-04: 11 event-URLs (evenemang-mönster).',
        lastVerified: '2026-06-04',
    },
    {
        id: 'rattvik',
        hostName: 'Rättvik Kommun',
        region: 'rattvik',
        engine: 'sitemap',
        config: {
                    sitemapUrl: 'https://www.rattvik.se/sitemap.xml',
                    urlPatterns: [/\/(?:sv\/)?evenemang\/[^/]+\/?$/i],
                    defaultCity: 'Rättvik',
                },
        updateFrequency: 'weekly',
        notes: 'Probe-sitemap 2026-06-04: 10 event-URLs (evenemang-mönster).',
        lastVerified: '2026-06-04',
    },
    {
        id: 'borlange',
        hostName: 'Borlänge Kommun',
        region: 'borlange',
        engine: 'sitemap',
        config: {
                    sitemapUrl: 'https://www.borlange.se/sitemap.xml',
                    urlPatterns: [/\/(?:sv\/)?evenemang\/[^/]+\/?$/i],
                    defaultCity: 'Borlänge',
                },
        updateFrequency: 'weekly',
        notes: 'Probe-sitemap 2026-06-04: 9 event-URLs (evenemang-mönster).',
        lastVerified: '2026-06-04',
    },
    {
        id: 'eksjo',
        hostName: 'Eksjö Kommun',
        region: 'eksjo',
        engine: 'sitemap',
        config: {
                    sitemapUrl: 'https://www.eksjo.se/sitemap.xml',
                    urlPatterns: [/\/evenemang[^/]*\/\d{4}-\d{2}-\d{2}-[^/]+(?:\.html)?$/i],
                    // 28/11 (#300): urlDateRegex borttagen. Datumet i SiteVisions adress är publicerings-
                    // dagen, inte eventets, så filtret släppte bort kommande event. Datumminnet (#303)
                    // håller nu passerade sidor borta från taket.
                    maxUrls: 250,
                    defaultCity: 'Eksjö',
                },
        updateFrequency: 'weekly',
        notes: 'Om-probad 7/9 2026 i runtknuten-svepet: eventen ligger djupt i arkivet med '
            + 'datum-prefixad slug (…/evenemang/ÅÅÅÅ-MM-DD-slug), inte på /evenemang/<slug> som '
            + 'det gamla mönstret letade efter. Runt Knuten ser 31 event här.',
        lastVerified: '2026-06-04',
        windowDays: 180,
    },
    {
        id: 'visiteksjo',
        hostName: 'Visit Eksjö',
        region: 'eksjo-turism',
        engine: 'sitemap',
        config: {
            // Turistsajten, skild från kommunens `eksjo` ovan (som bara bär
            // bibliotekets arkiv). Samma datum-slug-form: 71 event-URLer.
            sitemapUrl: 'https://visiteksjo.se/sitemap.xml',
            urlPatterns: [/\/evenemang\/\d{4}-\d{2}-\d{2}-[^/]+(?:\.html)?$/i],
            // 28/11 (#300): urlDateRegex borttagen. Datumet i SiteVisions adress är publicerings-
            // dagen, inte eventets, så filtret släppte bort kommande event. Datumminnet (#303)
            // håller nu passerade sidor borta från taket.
            defaultCity: 'Eksjö',
            maxUrls: 200,
        },
        updateFrequency: 'every-3d',
        status: 'experimental',
        windowDays: 180,
        notes: 'Hittad 8/9 2026 i runtknuten-svepet (40 event i Eksjö kom härifrån).',
        lastVerified: '2026-09-08',
        discovery: { method: 'hint', probeUrl: 'https://visiteksjo.se/sitemap.xml', date: '2026-09-08', rawEventCount: 71 },
    },
    {
        id: 'musikhuset-gavle',
        hostName: 'Musikhuset Gävle',
        region: 'gavle-musikhuset',
        engine: 'sitemap',
        config: {
            // WordPress, men wp/v2/event ger PUBLICERINGSdatum och ACF-fälten
            // är inte exponerade i REST — därför katalogsidan + textfallback.
            // Datumen står i löptext utan år ("onsdagen den 28 oktober kl
            // 19.00"); veckodagen validerar årsgissningen i swedishDate.
            sitemapUrl: 'https://musikhuset.nu/event/',
            isHtmlCatalog: true,
            urlPatterns: [/musikhuset\.nu\/event\/[a-z0-9-]{4,}\/$/i],
            defaultCity: 'Gävle',
            defaultVenue: 'Musikhuset Gävle',
            maxUrls: 60,
        },
        updateFrequency: 'every-3d',
        status: 'experimental',
        windowDays: 180,
        notes: 'Hittad 8/9 2026 i runtknuten-svepet (33 event i Gävle kom härifrån).',
        lastVerified: '2026-09-08',
        discovery: { method: 'hint', probeUrl: 'https://musikhuset.nu/event/', date: '2026-09-08', rawEventCount: 33 },
    },
    {
        id: 'visitisabergsregionen',
        hostName: 'Visit Isabergsregionen',
        region: 'gislaved',
        engine: 'sitemap',
        config: {
            // Ingen sitemap och ingen JSON-LD — listsidan bär länkarna och
            // detaljsidans datum står i löptext ("Lördag 12 september").
            // Sajten bytte struktur ~23/9: www-host och svenska UTAN /sv/-
            // prefix (gamla /sv/-mönstret gav 0 träffar → den äkta orsaken
            // till karantänen 25/9). Gamla URL:er redirectar och slugsen är
            // samma → canonicalUrl behåller den gamla formen som nyckel.
            sitemapUrl: 'https://www.visitisabergsregionen.se/evenemang/',
            isHtmlCatalog: true,
            urlPatterns: [/visitisabergsregionen\.se\/evenemang\/[a-z0-9-]{4,}\/$/i],
            canonicalUrl: [/^https:\/\/www\.visitisabergsregionen\.se\/evenemang\//, 'https://visitisabergsregionen.se/sv/evenemang/'],
            // Nya sajten har strukturerade fält: "Datum 26-10-02 12:30 - 15:00"
            // och "Plats Torghuset i Smålandsstenar". Löptextdatumet saknas på
            // hälften av sidorna (19/33 gav "utan event-struktur" utan dessa).
            detailDateSelector: '.date-list li',
            detailVenueSelector: '.info-container p',
            defaultCity: 'Gislaved',
            // Sidorna saknar location-markup; orten står i titeln ("Soppbio,
            // Torghuset Smålandsstenar"). Utan reglerna låg allt på Gislaveds
            // centroid — Torghuset (Smålandsstenar) lägger upp sina event här
            // (Robie Aqvilin, FB-gruppen Smålandsstenar med omnejd 28/9).
            titlePlaces: [
                { re: /torghuset/i, city: 'Smålandsstenar', venue: 'Torghuset Smålandsstenar' },
                { re: /smålandsstenar/i, city: 'Smålandsstenar' },
                { re: /anderstorp/i, city: 'Anderstorp' },
                { re: /\bhestra\b|isaberg/i, city: 'Hestra' },  // \b: inte "Orchestra"
                { re: /reftele/i, city: 'Reftele' },
                { re: /burseryd/i, city: 'Burseryd' },
                { re: /skeppshult/i, city: 'Skeppshult' },
                { re: /broaryd/i, city: 'Broaryd' },
                { re: /hillerstorp/i, city: 'Hillerstorp' },
                { re: /gnosjö/i, city: 'Gnosjö' },
            ],
            maxUrls: 60,
        },
        updateFrequency: 'every-3d',
        status: 'experimental',
        windowDays: 180,
        notes: 'Hittad 8/9 2026 i runtknuten-svepet (41 event i Gislaved). OBS: detaljsidorna '
            + 'innehåller hela dagsprogram med många klockslag — kontrollera vid nästa '
            + 'verifiering att rätt datum valts. 28/9: karantänen 25/9 var falsk — alla '
            + 'katalog-URL:er fanns redan i DB (runtknuten-svepet) och kända-skippen räknades '
            + 'inte som liv; fixat i runner.ts.',
        lastVerified: '2026-09-28',
        discovery: { method: 'hint', probeUrl: 'https://visitisabergsregionen.se/evenemang', date: '2026-09-08', rawEventCount: 46 },
    },
    {
        id: 'tjorn',
        hostName: 'Visit Tjörn',
        region: 'tjorn',
        engine: 'sitemap',
        // Karantän-triagen 14/9: kommunen har OUTSOURCAT kalendern —
        // tjorn.se/evenemang 301:ar till vastsverige.com/tjorn/evenemang/.
        // Samma JS-renderade katalog som vastsverige-trollhattan-vanersborg
        // (7/9-mallen): isHtmlCatalog + useBrowser.
        config: {
            sitemapUrl: 'https://www.vastsverige.com/tjorn/evenemang/',
            isHtmlCatalog: true,
            useBrowser: true,
            browserSettleMs: 5000,
            urlPatterns: [/\/tjorn\/evenemang\/[a-z0-9-]{3,}/i],
            // Kategori-/portalsidor på samma URL-form (jfr Trollhättans
            // blacklist) — justera efter första körningens junk.
            urlBlacklist: [/\/evenemang\/(hojdpunkter|portal|kalender|tjorn)\/?$/i],
            defaultCity: 'Tjörn',
            maxUrls: 60,
        },
        updateFrequency: 'weekly',
        windowDays: 180,
        notes: 'T.o.m. 14/9 skrapades tjorn.se/sitemap.xml — replatformad till vastsverige.com (kommunsidan redirectar dit).',
        lastVerified: '2026-06-04',
    },
    {
        id: 'solleftea',
        hostName: 'Sollefteå Kommun',
        region: 'solleftea',
        engine: 'sitemap',
        config: {
                    sitemapUrl: 'https://www.solleftea.se/sitemap.xml',
                    urlPatterns: [/\/(?:sv\/)?evenemang\/[^/]+\/?$/i],
                    defaultCity: 'Sollefteå',
                },
        updateFrequency: 'weekly',
        notes: 'Probe-sitemap 2026-06-04: 8 event-URLs (evenemang-mönster).',
        lastVerified: '2026-06-04',
    },
    {
        id: 'heby',
        hostName: 'Heby Kommun',
        region: 'heby',
        engine: 'sitemap',
        config: {
                    sitemapUrl: 'https://www.heby.se/sitemap.xml',
                    urlPatterns: [/\/(?:sv\/)?aktivitet(?:er)?\/[^/]+\/?$/i],
                    defaultCity: 'Heby',
                },
        updateFrequency: 'weekly',
        notes: 'Probe-sitemap 2026-06-04: 6 event-URLs (aktivitet-mönster).',
        lastVerified: '2026-06-04',
    },
    {
        id: 'gotene',
        hostName: 'Götene Kommun',
        region: 'gotene',
        // 28/11 (#300): mönstret träffade listsidorna själva (de låg som event
        // 3/12). Listsidan läses nu som katalog. Rätt dag på alla 11, men inget
        // klockslag: "klockan 15.00" läses inte av datumtolken än (se ticketen).
        // Götene evenemangskalender (www.gotene.se/…/evenemang/evenemangskalender.6339.html): klassisk SiteVision-arkivlista,
        // alla 17 kort på EN sida. Nuvarande mönster /evenemang/[^/]+$ träffar LISTSIDORNA själva: "Evenemangskalender" och
        // "Kulturprogram" ligger som event 3/12 i spegeln, och eventsidorna (ett led djupare) läses aldrig.
        // Datumet står i rubriken ("Lions Julmarknad med tomteparad - 29 november", "… - 5-6 december", "… - 7 december -
        // 8 januari") och som fritext i brödtexten ("Lördag 5 december klockan 15.00"). FÄLLA: detaljsidans <time> är
        // "Publicerad 17 november 2026 klockan 07.59". Utan utpekat datumfält blir publiceringsklockan eventets klockslag.
        // Rubriken ger rätt dag men inget klockslag (motorn läser inte "klockan 15.00", se motorönskemålet).
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://www.gotene.se/upplevaochgora/kulturochevenemang/evenemang/evenemangskalender.6339.html',
            isHtmlCatalog: true,
            // Tre grenar: kulturprogrammet, externa evenemang och bibliotekets kulturprogram (egen gren under /bibliotek/).
            urlPatterns: [
                /\/kulturochevenemang\/evenemang\/(?:kulturprogram|evenemangskalender)\/[^/]+\/[^/]+\.\d+\.html$/i,
                /\/bibliotek\/biblioteketskulturprogram\/biblioteketskulturprogram\/[^/]+\.\d+\.html$/i,
            ],
            detailDateSelector: 'h1',
            detailDateRangeStart: true,
            detailPlaceRegex: { venue: /<strong>\s*Plats:\s*(?:<\/strong>)?\s*([^<]+)/i },
            defaultCity: 'Götene',
        },
        updateFrequency: 'weekly',
        notes: 'Probe-sitemap 2026-06-04: 6 event-URLs (evenemang-mönster).',
        lastVerified: '2026-11-28',
    },
    {
        id: 'lidkoping',
        hostName: 'Lidköping Kommun',
        region: 'lidkoping',
        engine: 'sitemap',
        config: {
                    sitemapUrl: 'https://www.lidkoping.se/sitemap.xml',
                    urlPatterns: [/\/(?:sv\/)?evenemang\/[^/]+\/?$/i],
                    defaultCity: 'Lidköping',
                },
        updateFrequency: 'weekly',
        notes: 'Probe-sitemap 2026-06-04: 6 event-URLs (evenemang-mönster).',
        lastVerified: '2026-06-04',
    },
    {
        id: 'harjedalen',
        hostName: 'Härjedalen Kommun',
        region: 'harjedalen',
        engine: 'sitemap',
        config: {
                    sitemapUrl: 'https://www.herjedalen.se/sitemap.xml',
                    urlPatterns: [/\/(?:sv\/)?evenemang\/[^/]+\/?$/i],
                    defaultCity: 'Härjedalen',
                },
        updateFrequency: 'weekly',
        notes: 'Probe-sitemap 2026-06-04: 6 event-URLs (evenemang-mönster).',
        lastVerified: '2026-06-04',
    },
    {
        id: 'lulea',
        hostName: 'Luleå Kommun',
        region: 'lulea',
        engine: 'sitemap',
        config: {
                    sitemapUrl: 'https://www.lulea.se/sitemap.xml',
                    urlPatterns: [/\/(?:sv\/)?aktivitet(?:er)?\/[^/]+\/?$/i],
                    defaultCity: 'Luleå',
                },
        updateFrequency: 'weekly',
        notes: 'Probe-sitemap 2026-06-04: 6 event-URLs (aktivitet-mönster).',
        lastVerified: '2026-06-04',
    },
    {
        id: 'nybro',
        hostName: 'Upplev Nybro',
        region: 'nybro',
        engine: 'wp-rest',
        config: {
            // 1/11: nybro.se har inte längre någon event-posttyp — kommunens
            // evenemang bor på upplevnybro.se (WP, CPT "evenemang" utan datumfält
            // i REST; detaljsidan har <time datetime='2026-11-01'> + klockslag).
            baseUrl: 'https://upplevnybro.se',
            variant: 'wp-v2',
            endpoint: '/wp-json/wp/v2/evenemang',
            defaultCity: 'Nybro',
            fetchDetailPage: true,
            detailDateRegex: /(<time datetime='\d{4}-\d{2}-\d{2}'>[^<]+<\/time>(?:[\s\S]{0,400}?<time datetime='\d{2}:\d{2}'>[^<]+<\/time>)?)/,
            maxPages: 3,
        },
        updateFrequency: 'every-3d',
        notes: 'Probe-sitemap 2026-06-04: 5 event-URLs (evenemang-mönster). '
            + '1/11: flyttad till upplevnybro.se (wp-v2, endpoint evenemang, datum ur detaljsidans <time>).',
        lastVerified: '2026-11-01',
    },
    {
        id: 'soderhamn',
        hostName: 'Söderhamn Kommun',
        region: 'soderhamn',
        engine: 'sitemap',
        config: {
                    sitemapUrl: 'https://www.soderhamn.se/sitemap.xml',
                    urlPatterns: [/\/(?:sv\/)?aktivitet(?:er)?\/[^/]+\/?$/i],
                    defaultCity: 'Söderhamn',
                },
        updateFrequency: 'weekly',
        notes: 'Probe-sitemap 2026-06-04: 5 event-URLs (aktivitet-mönster).',
        lastVerified: '2026-06-04',
    },

    // ─── SITEMAP-KÄLLOR PROBE 2026-06-04 (svag tröskel min=2) ──────────────
    // 22 till stora/medel-städer som har sparse sitemap-event (2-4 URLs):
    // Växjö, Västerås, Sundsvall, Karlskrona, Kiruna, Norrtälje, Ronneby m.fl.
    // Få events men viktig täckning.
    {
        id: 'salem',
        hostName: 'Salem Kommun',
        region: 'salem',
        // 28/11 (#300): mönstret /arrangemang/ träffade 4 gamla sidor, 0 sparade.
        // Kalendern är webappen "events": alla 19 poster ligger i sidans blob
        // (isJsonCatalog). Detaljsidans <time> är "Publicerad"; datum och plats tas
        // ur faktarutan. 18 event i 30-dagarsfönstret.
        // Salems kommun – evenemang (salem.se/evenemang.4.31f8a54518fa4be5f64b5138.html). Webappen "events" (1.0.1) bär ALLA
        // 19 poster i sidans registerInitialState-blob ("URL":"https://salem.se/evenemang/evenemangsarkiv/….html"), men ritar
        // bara 6 åt gången (paginering i webbläsaren). isJsonCatalog läser de citerade adresserna ur blobben.
        // Nuvarande post letar /arrangemang/ i www.salem.se/sitemap.xml: 4 gamla sidor, 0 sparade.
        // FÄLLA: detaljsidans <time datetime> är "Publicerad"/"Senast uppdaterad". Eventets dag står i faktarutan:
        //   <div class="ws-eventArticle"> Kl. 11:00 - 11:30 | Lilla Murgrönan, Säbyhallsvägen 34 | 2026-12-05 (eller "2026-12-12 - 2027-01-09")
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://salem.se/evenemang.4.31f8a54518fa4be5f64b5138.html',
            isJsonCatalog: true,
            urlPatterns: [/\/evenemang\/evenemangsarkiv\/[^/]+\.html$/i],
            detailDateSelector: '.ws-eventArticle:has(.ws-eventArticle__time)',
            detailDateRangeStart: true,
            detailVenueSelector: '.ws-eventArticle__place',
            defaultCity: 'Salem',
        },
        updateFrequency: 'weekly',
        notes: 'Probe-sitemap 2026-06-04: 4 event-URLs (arrangemang-mönster).',
        lastVerified: '2026-11-28',
    },
    {
        id: 'olofstrom',
        hostName: 'Olofström Kommun',
        region: 'olofstrom',
        engine: 'sitemap',
        config: {
                    sitemapUrl: 'https://www.olofstrom.se/sitemap.xml',
                    urlPatterns: [/\/(?:sv\/)?evenemang\/[^/]+\/?$/i],
                    defaultCity: 'Olofström',
                },
        updateFrequency: 'weekly',
        notes: 'Probe-sitemap 2026-06-04: 4 event-URLs (evenemang-mönster).',
        lastVerified: '2026-06-04',
    },
    {
        id: 'tomelilla',
        hostName: 'Tomelilla Kommun',
        region: 'tomelilla',
        engine: 'sitemap',
        config: {
                    sitemapUrl: 'https://www.tomelilla.se/sitemap.xml',
                    urlPatterns: [/\/(?:sv\/)?evenemang\/[^/]+\/?$/i],
                    defaultCity: 'Tomelilla',
                },
        updateFrequency: 'weekly',
        notes: 'Probe-sitemap 2026-06-04: 4 event-URLs (evenemang-mönster).',
        lastVerified: '2026-06-04',
    },
    {
        id: 'arvika',
        hostName: 'Arvika Kommun',
        region: 'arvika',
        engine: 'sitemap',
        config: {
                    sitemapUrl: 'https://www.arvika.se/sitemap.xml',
                    urlPatterns: [/\/(?:sv\/)?event\/[^/]+\/?$/i],
                    defaultCity: 'Arvika',
                },
        updateFrequency: 'weekly',
        notes: 'Probe-sitemap 2026-06-04: 4 event-URLs (event-mönster).',
        lastVerified: '2026-06-04',
    },
    {
        id: 'vanersborg',
        hostName: 'Vänersborg Kommun',
        region: 'vanersborg',
        engine: 'sitemap',
        config: {
                    sitemapUrl: 'https://www.vanersborg.se/sitemap.xml',
                    urlPatterns: [/\/(?:sv\/)?evenemang\/[^/]+\/?$/i],
                    defaultCity: 'Vänersborg',
                },
        updateFrequency: 'weekly',
        notes: 'Probe-sitemap 2026-06-04: 4 event-URLs (evenemang-mönster).',
        lastVerified: '2026-06-04',
    },
    {
        id: 'sunne',
        hostName: 'Sunne Kommun',
        region: 'sunne',
        engine: 'sitemap',
        config: {
                    sitemapUrl: 'https://www.sunne.se/sitemap.xml',
                    urlPatterns: [/\/(?:sv\/)?evenemang\/[^/]+\/?$/i],
                    defaultCity: 'Sunne',
                },
        updateFrequency: 'weekly',
        notes: 'Probe-sitemap 2026-06-04: 4 event-URLs (evenemang-mönster).',
        lastVerified: '2026-06-04',
    },
    {
        id: 'vasteras',
        hostName: 'Västerås Kommun',
        region: 'vasteras',
        // 28/11 (#300): kalenderns eget API (HiQ:s event-calendar-new, POST /search) i
        // stället för sitemapen. Sitemapen saknade 5 av kalenderns 67 event, bar gamla
        // kopior och gav 38. API:t ger hela listan med dag och klockslag, 9 av 66 är
        // nämndsammanträden. Lokalen står bara i faktarutan på detaljsidan:
        //   <p><span>Plats:</span> Vallby Friluftsmuseum, Skerikesvägen 2</p>
        // Samma adresser som sitemap-posten sparade, så inga dubbletter.
        engine: 'sitevision',
        config: {
            urls: ['https://www.vasteras.se/kalender.html'],
            hiqSearchApi: {
                pageId: '4.7f771e6f148c737db085556',
                portletId: '12.5dbd94c219b2bf8e3dc64f07',
            },
            detailPlace: {
                venue: /Plats:<\/span>\s*([^<,]+?)\s*(?:,|<)/,
                address: /Plats:<\/span>\s*[^<,]+,\s*([^<]+?)\s*</,
            },
            fetchDetailDesc: true,
            dropMunicipalMeetings: true,
            defaultCity: 'Västerås',
        },
        updateFrequency: 'weekly',
        notes: 'LAGAD 9/9 2026: 636 event under /kalender/kalenderhandelser/. '
            + 'Diagnosen 7/9 ("inga riktiga event-URLer finns kvar") var FEL — jag sökte '
            + 'bara efter /evenemang*/, och Västerås kallar segmentet kalenderhandelser. '
            + 'Släppt ur karantän i samma veva.',
        lastVerified: '2026-11-28',
    },
    {
        id: 'tierp',
        hostName: 'Tierp Kommun',
        region: 'tierp',
        // 28/11 (#300): Limeparks "filterable list" läses direkt (limeListApi), 67 poster
        // mot sitemapens 58. Listan bär dag och klockslag men ingen lokal; den står i
        // textportleten #Plats på detaljsidan och adressen under "Besöksadress".
        // FÄLLA: detaljsidans <time datetime> är INTE eventets dag på kopierade sidor
        // (dagen mallen skapades), så sitemap-vägen krävde #Platsort. Två adressformer:
        // /tierp.se/kommun-och-politik/… och /tierpse/kommunochpolitik/…, samma som förut.
        engine: 'sitevision',
        config: {
            urls: ['https://www.tierp.se/tierp.se/kommun-och-politik/kommunkalender.html'],
            limeListApi: { portletId: '12.20181137187faec3b3797d7a' },
            detailPlace: {
                venue: /id="Plats"><!--[^>]*--><\/div><div class="sv-text-portlet-content"><p[^>]*>([^<]+?)\s*<\/p>/,
                address: /id="h-Besoksadress"[^>]*>[^<]*<\/h3>\s*<p[^>]*>(?:<span>)?([^<]+?)\s*</,
            },
            fetchDetailDesc: true,
            dropMunicipalMeetings: true,
            defaultCity: 'Tierp',
        },
        updateFrequency: 'weekly',
        notes: 'Probe-sitemap 2026-06-04: 3 event-URLs (evenemang-mönster).',
        lastVerified: '2026-11-28',
    },
    {
        id: 'karlskrona',
        hostName: 'Karlskrona Kommun',
        region: 'karlskrona',
        engine: 'sitemap',
        config: {
                    sitemapUrl: 'https://www.karlskrona.se/sitemap.xml',
                    urlPatterns: [/\/(?:sv\/)?aktivitet(?:er)?\/[^/]+\/?$/i],
                    defaultCity: 'Karlskrona',
                },
        updateFrequency: 'weekly',
        status: 'dead',
        notes: 'Probe-sitemap 2026-06-04: 3 event-URLs (aktivitet-mönster). '
            + '1/11: DÖD — WAF svarar 403 "Åtkomst nekad" på sitemap, startsida och evenemangssida oavsett UA; sajten blockerar botar medvetet och det respekteras.',
        lastVerified: '2026-11-01',
    },
    {
        id: 'partille',
        hostName: 'Partille Kommun',
        region: 'partille',
        // 28/11 (#300): sitemapen bär 8 av kalenderns 84 event, därav 11 per
        // körning. 84 event ur API:t, 44 i 30-dagarsfönstret, lokal och klockslag
        // på alla. Samma adresser som de sparade.
        // Listan ritas av Vue-komponenten <events-search> ur ett öppet API (se
        // scrapers/optimizely-events.ts, varianten eventlistpage). Ett anrop ger alla event.
        engine: 'optimizely-events',
        config: { baseUrl: 'https://www.partille.se', listApi: 'eventlistpage', defaultCity: 'Partille' },
        updateFrequency: 'every-3d',
        notes: 'Probe-sitemap 2026-06-04: 3 event-URLs (evenemang-mönster).',
        lastVerified: '2026-11-28',
    },
    {
        id: 'berg',
        hostName: 'Berg Kommun',
        region: 'berg',
        engine: 'sitemap',
        config: {
                    sitemapUrl: 'https://www.berg.se/sitemap.xml',
                    urlPatterns: [/\/(?:sv\/)?events\/[^/]+\/?$/i],
                    defaultCity: 'Berg',
                },
        updateFrequency: 'weekly',
        notes: 'Probe-sitemap 2026-06-04: 3 event-URLs (events-mönster).',
        lastVerified: '2026-06-04',
    },
    {
        id: 'kiruna',
        hostName: 'Kiruna Kommun',
        region: 'kiruna',
        engine: 'sitemap',
        config: {
                    sitemapUrl: 'https://kiruna.se/sitemap.xml',
                    urlPatterns: [/\/(?:sv\/)?evenemang\/[^/]+\/?$/i],
                    defaultCity: 'Kiruna',
                },
        updateFrequency: 'weekly',
        notes: 'Probe-sitemap 2026-06-04: 3 event-URLs (evenemang-mönster).',
        lastVerified: '2026-06-04',
    },
    {
        id: 'norrtalje',
        hostName: 'Norrtälje Kommun',
        region: 'norrtalje',
        engine: 'sitemap',
        config: {
                    sitemapUrl: 'https://www.norrtalje.se/sitemap.xml',
                    // Kalendern flyttade till /evenemang/<år>/<månad>/<slug>/ —
                    // det gamla enslags-mönstret matchade 2 URL:er av 139 och
                    // körde källan tom (karantän sedan 19/8).
                    urlPatterns: [/\/evenemang\/\d{4}\/[a-zåäö]+\/[^/]+\/?$/i],
                    defaultCity: 'Norrtälje',
                    // 28/11 (#300): sitemapen har 217 eventadresser; taket 200 kapade 17, alla kommande.
                    maxUrls: 300,
                    // Faktarutans platsrad skrivs "Ort, Lokal" (14/11 2026):
                    //   <dt>Plats:</dt> <dd>Rimbo, Tolvmansgården</dd>
                    //   <div class="address"><h2>Hitta hit</h2><p>Liestavägen 44</p>…
                    // Motorns nyckel/värde-letare kräver etiketten "Plats" utan
                    // kolon, så ingen plats lästes: alla event hette "Norrtälje",
                    // även de i Rimbo, Hallstavik och på Blidö. Orten
                    // "Norrtälje," kapas ur namnet (den är defaultCity); övriga
                    // orter står kvar först i namnet och sätter city nedan.
                    // Gatan ur "Hitta hit"-blockets första rad (ersätter motorns
                    // gissning, som tog med rubriken "Hitta hit" i adressen).
                    detailPlaceRegex: {
                        // Sidan skriver å/ä/ö som entiteter ("Norrt&#228;lje, Kapellet").
                        venue: /<dt>\s*Plats:?\s*<\/dt>\s*<dd>\s*(?:Norrt(?:ä|&#228;|&auml;)lje,\s*)?([^<]+?)\s*<\/dd>/,
                        address: /<div class="address">\s*<h2>\s*Hitta hit\s*<\/h2>\s*<p>\s*([^<]+?)\s*<\/p>/,
                        // Lokalens egen punkt i sidans JSON-LD, med decimalkomma:
                        //   "schema:latitude": "59,7571716", "schema:longitude": "18,6954447"
                        // (Kapellet i Norrtälje; Grosshandlartorget på Marholmen har 59,6858 / 18,7045).
                        coords: /"schema:latitude":\s*"([\d.,]+)",\s*"schema:longitude":\s*"([\d.,]+)"/,
                    },
                    // Orterna som förekom först i platsraden på de 180
                    // eventsidorna 14/11 - förankrat i början ("Rimbo, …").
                    titlePlaces: ['Rimbo', 'Hallstavik', 'Lohärad', 'Blidö', 'Skebobruk', 'Rådmansö', 'Älmsta',
                        'Marholmen', 'Röksta', 'Grisslehamn', 'Herräng', 'Singö', 'Yxlan', 'Rånäs', 'Kapellskär',
                        'Överby', 'Bergshamra', 'Furusund', 'Väddö', 'Edsbro',
                    ].map(city => ({ re: new RegExp(`^${city}(?:,|$)`, 'i'), city })),
                },
        // Läker de kända eventen efter platsfixen 14/11.
        contentSweep: '2026-11-14',
        // Sitemapen hämtas i sin helhet oavsett fönster — 30 dagar hade kastat
        // höstens spelningar efter att sidorna redan var hämtade.
        windowDays: 180,
        updateFrequency: 'every-3d',
        notes: 'Om-probad 2026-09-07: 139 event-URLs i sitemapen. OBS månaden i URL:en är PUBLICERINGSmånad, inte eventets — datumet måste komma ur sidan.',
        lastVerified: '2026-09-07',
    },
    {
        id: 'vaxholm',
        hostName: 'Vaxholm Kommun',
        region: 'vaxholm',
        engine: 'sitemap',
        config: {
                    sitemapUrl: 'https://www.vaxholm.se/sitemap.xml',
                    urlPatterns: [/\/(?:sv\/)?evenemang\/[^/]+\/?$/i],
                    defaultCity: 'Vaxholm',
                },
        updateFrequency: 'weekly',
        notes: 'Probe-sitemap 2026-06-04: 2 event-URLs (evenemang-mönster).',
        lastVerified: '2026-06-04',
    },
    {
        id: 'vaxjo',
        hostName: 'Växjö Kommun',
        region: 'vaxjo',
        engine: 'sitemap',
        config: {
                    // Kalendern bor på underwebben upplev.vaxjo.se, inte på
                    // vaxjo.se — det gamla mönstret hittade 2 URLer, den här
                    // sitemapen har 221.
                    // Datumet i URL:en är när sidan PUBLICERADES, inte eventets
                    // dag ("2026-09-28-vit-pals" är konserten 20/11). Ingen
                    // urlDateRegex: förfiltret släppte bara URL:er högst 31 dagar
                    // gamla, så 100 av 141 sidor (även kommande event) hämtades
                    // aldrig om (#257, 17/11).
                    sitemapUrl: 'https://upplev.vaxjo.se/sitemap.xml',
                    urlPatterns: [/\/evenemang\/evenemang\/\d{4}-\d{2}-\d{2}-[^/]+$/i],
                    defaultCity: 'Växjö',
                    maxUrls: 250,
                    // Lokalen står bara i SiteVision-datat ("place":"Kafe de luxe",
                    // "address":"Sandgärdsgatan 19"). Utan den sparades "Växjö",
                    // och dubblettrensningen såg aldrig att kommunens Vit Päls
                    // och husets egen var samma kväll (#257, 17/11).
                    detailPlaceRegex: { venue: /"place":"([^"]{2,80})"/, address: /"address":"([^"]{3,80})"/ },
                    // Meta-description och JSON-LD:s "preamble" är bara ingressen
                    // ("Julbord & lagtävling"); brödtexten står i SiteVision-blocket
                    // efter <div id="Brodtext">. 38 av 88 kommande event hade under
                    // 60 tecken (#391, 8/12).
                    detailDescSelector: '#Brodtext + .sv-text-portlet-content',
                    detailLeadSelector: '#Ingress + .sv-text-portlet-content',
                    // Faktarutans prisrad ("695 kr"). Text före beloppet ("Julbord
                    // från 532 kr") läses inte, se priceFromDetailSelector.
                    detailPriceSelector: '.uv-listpage-info__value-icon--price + .uv-listpage-info__value-text',
                },
        updateFrequency: 'every-3d',
        windowDays: 180,
        // 18/11: kända event hade "Växjö" som plats. 8/12 (#391): brödtext och
        // pris till de kända eventen.
        contentSweep: '2026-12-08',
        notes: 'Om-probad 7/9 2026 i runtknuten-svepet: 221 event-URLer på upplev.vaxjo.se '
            + '(gamla mönstret mot vaxjo.se gav 2).',
        lastVerified: '2026-09-07',
    },
    {
        id: 'alvesta',
        hostName: 'Alvesta Kommun',
        region: 'alvesta',
        engine: 'sitemap',
        config: {
                    sitemapUrl: 'https://www.alvesta.se/sitemap.xml',
                    urlPatterns: [/\/(?:sv\/)?evenemang\/[^/]+\/?$/i],
                    defaultCity: 'Alvesta',
                },
        updateFrequency: 'weekly',
        notes: 'Probe-sitemap 2026-06-04: 2 event-URLs (evenemang-mönster).',
        lastVerified: '2026-06-04',
    },
    {
        id: 'karlshamn',
        hostName: 'Karlshamn Kommun',
        region: 'karlshamn',
        engine: 'sitemap',
        config: {
                    sitemapUrl: 'https://www.karlshamn.se/sitemap.xml',
                    urlPatterns: [/\/(?:sv\/)?evenemang\/[^/]+\/?$/i],
                    defaultCity: 'Karlshamn',
                },
        updateFrequency: 'weekly',
        // Fönstret vidgat 3/9 2026: dry-run visade +9 event mellan 30 och 180
        // dagar fram som 30-dagarsfiltret slängde. Orten är en av de nya
        // småortssidorna och tål inte att tappa dem.
        windowDays: 180,
        notes: 'Probe-sitemap 2026-06-04: 2 event-URLs (evenemang-mönster).',
        lastVerified: '2026-06-04',
    },
    {
        id: 'ronneby',
        hostName: 'Ronneby Kommun',
        region: 'ronneby',
        engine: 'sitemap',
        config: {
                    sitemapUrl: 'https://www.ronneby.se/sitemap.xml',
                    urlPatterns: [/\/(?:sv\/)?kalender\/[^/]+\/?$/i],
                    defaultCity: 'Ronneby',
                },
        updateFrequency: 'weekly',
        notes: 'Probe-sitemap 2026-06-04: 2 event-URLs (kalender-mönster).',
        lastVerified: '2026-06-04',
    },
    {
        id: 'orkelljunga',
        hostName: 'Örkelljunga Kommun',
        region: 'orkelljunga',
        engine: 'sitemap',
        config: {
                    sitemapUrl: 'https://www.orkelljunga.se/sitemap.xml',
                    urlPatterns: [/\/(?:sv\/)?evenemang\/[^/]+\/?$/i],
                    defaultCity: 'Örkelljunga',
                },
        updateFrequency: 'weekly',
        notes: 'Probe-sitemap 2026-06-04: 2 event-URLs (evenemang-mönster).',
        lastVerified: '2026-06-04',
    },
    {
        id: 'vara',
        hostName: 'Vara Kommun',
        region: 'vara',
        engine: 'sitemap',
        config: {
                    sitemapUrl: 'https://www.vara.se/sitemap.xml',
                    urlPatterns: [/\/(?:sv\/)?evenemang\/[^/]+\/?$/i],
                    defaultCity: 'Vara',
                },
        updateFrequency: 'weekly',
        notes: 'Probe-sitemap 2026-06-04: 2 event-URLs (evenemang-mönster).',
        lastVerified: '2026-06-04',
    },
    {
        id: 'kramfors',
        hostName: 'Kramfors Kommun',
        region: 'kramfors',
        engine: 'sitemap',
        config: {
                    sitemapUrl: 'https://www.kramfors.se/sitemap.xml',
                    urlPatterns: [/\/(?:sv\/)?evenemang\/[^/]+\/?$/i],
                    defaultCity: 'Kramfors',
                },
        updateFrequency: 'weekly',
        notes: 'Probe-sitemap 2026-06-04: 2 event-URLs (evenemang-mönster).',
        lastVerified: '2026-06-04',
    },
    {
        id: 'sundsvall',
        hostName: 'Sundsvall Kommun',
        region: 'sundsvall',
        engine: 'sitemap',
        config: {
                    sitemapUrl: 'https://www.sundsvall.se/sitemap.xml',
                    urlPatterns: [/\/(?:sv\/)?evenemang\/[^/]+\/?$/i],
                    defaultCity: 'Sundsvall',
                },
        updateFrequency: 'weekly',
        notes: 'Probe-sitemap 2026-06-04: 2 event-URLs (evenemang-mönster).',
        lastVerified: '2026-06-04',
    },

    // ─── VENUES PROBE 2026-06-09 (museer, teatrar, operahus, konserthus, arenor) ───
    // Kurerad lista av kända svenska venues probade via sitemap.xml. ~14 900
    // event-URLs över 42 nya källor (dedup mot Moderna Museet Malmö som delar
    // sitemap med Moderna Museet, och Malmö Museer som krockar med malmo
    // SiteVision-källan). Riksteatern cap:as via maxUrls=300.
    {
        id: 'nordiska-museet',
        hostName: 'Nordiska Museet',
        region: 'stockholm',
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://www.nordiskamuseet.se/sitemap.xml',
            urlPatterns: [/\/(?:sv\/)?evenemang\/[^/]+\/?$/i],
            defaultCity: 'Stockholm', defaultVenue: 'Nordiska museet',
        },
        updateFrequency: 'every-3d',
        notes: 'Probe-venues 2026-06-09: 104 event-URLs (evenemang-mönster) — museum.',
        lastVerified: '2026-06-09',
    },
    {
        id: 'naturhistoriska-riksmuseet',
        hostName: 'Naturhistoriska Riksmuseet',
        region: 'stockholm',
        // 28/11 (#300): DELVIS. Kalendariet visar en dag i taget via en
        // /search-route. Den här vägen ger 10 av 15 unika evenemang på sitt nästa
        // tillfälle; 5 enstaka saknar datum på sin sida. Hela dagsprogrammet (en
        // rad per visning) kräver ett eget läge, se ticketen.
        // Naturhistoriska riksmuseet, kalendariet (SiteVision, egen webapp "eventListing 0.0.5").
        // Sidan visar EN dag i taget. Appens /search-route UTAN datum ger de unika evenemangssidorna
        // (15 st, utan datum); MED ?date=ÅÅÅÅ-MM-DD ger den dagens program med klockslag.
        // Den här configen tar vägen som en befintlig motor klarar: katalogen utan datum + detaljsidans
        // modul "EventTimes" (<div class="sv-EventTimes"><h2>Datum</h2><ul><li><time dateTime="2026-11-29T11:15">…).
        // Fälla 1: sidans andra <time> är "Sidan uppdaterad". Fälla 2: enstaka evenemang (Fika med experter
        // 17/12) har TOM EventTimes fast dagsprogrammet bär dem. De faller bort här (se slutrapporten).
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://www.nrm.se/vart-utbud/kalendarium'
                + '?sv.target=12.3fcad20519d04843eac29f8b&sv.12.3fcad20519d04843eac29f8b.route=/search&svAjaxReqParam=ajax&date=',
            isJsonCatalog: true,
            urlPatterns: [/\/vart-utbud\/kalendarium\/evenemangsfakta\/[^/?#]+$/i],
            detailDateSelector: '.sv-EventTimes',
            defaultCity: 'Stockholm',
            defaultVenue: 'Naturhistoriska riksmuseet',
        },
        updateFrequency: 'weekly',
        status: 'experimental',
        notes: 'Probe-venues 2026-06-09: 12 event-URLs (utstallning-mönster) — museum. Inspekterad 2026-06-09: permanenta salar (dinosaurier m.m.) med bogus startDate 2026-06-01, 0/12 endDate → "alltid öppet", ej daterade events. Overlap-fönster hjälper EJ (inget slutdatum att överlappa). Låg prio.',
        lastVerified: '2026-11-28',
    },
    {
        id: 'historiska-museet',
        hostName: 'Historiska Museet',
        region: 'stockholm',
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://www.historiska.se/sitemap.xml',
            urlPatterns: [/\/(?:sv\/)?utstallning(?:ar)?\/[^/]+\/?$/i],
            defaultCity: 'Stockholm',
        },
        updateFrequency: 'weekly',
        status: 'experimental',
        notes: 'Probe-venues 2026-06-09: 15 event-URLs (utstallning-mönster) — museum. Inspekterad 2026-06-09: 7 events, alla FRAMTIDA startdatum, 0 endDate. Glider in via weekly — ingen fix behövs, bara tid.',
        lastVerified: '2026-06-09',
    },
    {
        id: 'artipelag',
        hostName: 'Artipelag',
        region: 'stockholm',
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://www.artipelag.se/sitemap.xml',
            urlPatterns: [/\/(?:sv\/)?utstallning(?:ar)?\/[^/]+\/?$/i],
            defaultCity: 'Värmdö',
            // 12/10: fritext-fallbacken tog "Mer på gång"-kortets "27 mar 2026
            // – 31 okt 2026" (MUCHA) → 20 av 20 på 2026-10-31, mest
            // utställningar från 2013–2025. Datumet BARA ur rubrikblockets
            // period, och STARTdagen av den ("Permanent" → hoppas över).
            detailDateSelector: '[id^="standalone-block-header-calendar-"] .is-style-preamble-large',
            detailDateRangeStart: true,
        },
        updateFrequency: 'every-3d',
        // Engångssvep 12/10: kända URL:er re-fetchas med det nya datumfältet.
        contentSweep: '2026-10-12',
        notes: 'Probe-venues 2026-06-09: 38 event-URLs (utstallning-mönster) — museum.',
        lastVerified: '2026-06-09',
    },
    {
        id: 'ostasiatiska-museet',
        hostName: 'Östasiatiska Museet',
        region: 'stockholm',
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://www.ostasiatiskamuseet.se/sv/sitemap.xml',
            urlPatterns: [/\/(?:sv\/)?utstallning(?:ar)?\/[^/]+\/?$/i],
            defaultCity: 'Stockholm',
        },
        updateFrequency: 'weekly',
        status: 'experimental',
        notes: 'Probe-venues 2026-06-09: 9 event-URLs (utstallning-mönster) — museum (SHM). Inspekterad 2026-06-09: brusig datum-parsing ("Boro 2021" → 2027-03-29), 0 endDate. Mest framtida → glider in via weekly. Parsing kan skärpas vid behov.',
        lastVerified: '2026-06-09',
    },
    {
        id: 'medelhavsmuseet',
        hostName: 'Medelhavsmuseet',
        region: 'stockholm',
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://www.medelhavsmuseet.se/sv/sitemap.xml',
            urlPatterns: [/\/(?:sv\/)?utstallning(?:ar)?\/[^/]+\/?$/i],
            defaultCity: 'Stockholm',
        },
        updateFrequency: 'every-3d',
        notes: 'Probe-venues 2026-06-09: 15 event-URLs (utstallning-mönster) — museum (SHM).',
        lastVerified: '2026-06-09',
    },
    {
        id: 'millesgarden',
        hostName: 'Millesgården',
        region: 'stockholm',
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://www.millesgarden.se/sitemap.xml',
            urlPatterns: [/\/(?:sv\/)?utstallning(?:ar)?\/[^/]+\/?$/i],
            defaultCity: 'Lidingö',
        },
        updateFrequency: 'every-3d',
        notes: 'Probe-venues 2026-06-09: 11 event-URLs (utstallning-mönster) — museum.',
        lastVerified: '2026-06-09',
    },
    {
        id: 'universeum',
        hostName: 'Universeum',
        region: 'goteborg',
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://www.universeum.se/sitemap.xml',
            urlPatterns: [/\/(?:sv\/)?utstallning(?:ar)?\/[^/]+\/?$/i],
            defaultCity: 'Göteborg',
        },
        updateFrequency: 'weekly',
        status: 'experimental',
        notes: 'Probe-venues 2026-06-09: 25 event-URLs (utstallning-mönster) — museum. Inspekterad 2026-06-09: bara 1 daterad URL (framtida), 0 endDate. För tunn — låg prio.',
        lastVerified: '2026-06-09',
    },
    {
        id: 'goteborgs-konstmuseum',
        hostName: 'Göteborgs Konstmuseum',
        region: 'goteborg',
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://www.goteborgskonstmuseum.se/sitemap.xml',
            urlPatterns: [/\/(?:sv\/)?utstallning(?:ar)?\/[^/]+\/?$/i],
            defaultCity: 'Göteborg',
        },
        updateFrequency: 'every-3d',
        notes: 'Probe-venues 2026-06-09: 7 event-URLs (utstallning-mönster) — museum.',
        lastVerified: '2026-06-09',
    },
    {
        id: 'bonniers-konsthall',
        hostName: 'Bonniers Konsthall',
        region: 'stockholm',
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://www.bonnierskonsthall.se/sitemap.xml',
            urlPatterns: [/\/(?:sv\/)?kalender\/[^/]+\/?$/i],
            defaultCity: 'Stockholm',
        },
        updateFrequency: 'every-3d',
        notes: 'Probe-venues 2026-06-09: 4 event-URLs (kalender-mönster) — museum.',
        lastVerified: '2026-06-09',
    },
    {
        id: 'goteborgs-stadsmuseum',
        hostName: 'Göteborgs Stadsmuseum',
        region: 'goteborg',
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://www.goteborgsstadsmuseum.se/sitemap.xml',
            urlPatterns: [/\/(?:sv\/)?aktivitet(?:er)?\/[^/]+\/?$/i],
            defaultCity: 'Göteborg',
        },
        updateFrequency: 'every-3d',
        notes: 'Probe-venues 2026-06-09: 52 event-URLs (aktivitet-mönster) — museum.',
        lastVerified: '2026-06-09',
    },
    {
        id: 'prins-eugens-waldemarsudde',
        hostName: 'Prins Eugens Waldemarsudde',
        region: 'stockholm',
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://www.waldemarsudde.se/sitemap_index.xml',
            urlPatterns: [/\/(?:sv\/)?aktivitet(?:er)?\/[^/]+\/?$/i],
            defaultCity: 'Stockholm', defaultVenue: 'Prins Eugens Waldemarsudde',
            // Sajtens WAF (nginx) svarar 403 på "Mozilla/…"-UA som inte kommer
            // från en riktig webbläsare (TLS-fingeravtrycket avslöjar node) —
            // curl med samma UA släpps igenom. En ärlig bot-UA utan "Mozilla"
            // släpps igenom (verifierat 28/9). Sitemapen och URL:erna är
            // oförändrade, så nycklarna i DB består.
            userAgent: 'VadKul/1.0 (+https://vadkul.se)',
        },
        updateFrequency: 'every-3d',
        notes: 'Probe-venues 2026-06-09: 539 event-URLs (aktivitet-mönster) — museum. '
            + '28/9: 0 event — WAF:en började ge 403 på vår Chrome-UA; ärlig VadKul-UA löser det.',
        lastVerified: '2026-09-28',
    },
    {
        id: 'rohsska-museet',
        hostName: 'Röhsska Museet',
        region: 'goteborg',
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://www.rohsska.se/sitemap.xml',
            urlPatterns: [/\/(?:sv\/)?aktivitet(?:er)?\/[^/]+\/?$/i],
            defaultCity: 'Göteborg',
            // En-venue-sajt (#298, 29/11 2026): eventen stod på stadens mittpunkt med
            // staden som plats. Lokalen geokodas på egen punkt (kontrollerat).
            defaultVenue: 'Röhsska museet',
        },
        updateFrequency: 'every-3d',
        notes: 'Probe-venues 2026-06-09: 323 event-URLs (aktivitet-mönster) — museum.',
        lastVerified: '2026-06-09',
    },
    {
        id: 'spritmuseum',
        hostName: 'Spritmuseum',
        region: 'stockholm',
        engine: 'sitemap',
        config: {
            // Sajten flyttade eventen till WooCommerce ~sep 2026: event-sitemap
            // borta, /event/<slug>/ → /product/<slug>/ (samma slug, 301). Gamla
            // mönstret gav 0 av ~50 produkt-URL:er. /en/product/ = engelska
            // dubbletter → bara svenska. canonicalUrl MEDVETET utelämnad: de
            // tre /event/-URL:erna i DB är alla passerade (9–27/9) — ingen
            // överlapp att skydda, och nyckeln ska inte hänga på en redirect.
            sitemapUrl: 'https://spritmuseum.se/product-sitemap.xml',
            urlPatterns: [/^https:\/\/spritmuseum\.se\/product\/[^/]+\/$/i],
            // Produktsidorna saknar JSON-LD-event; datumet står i huvudets
            // info-lista ("595 sek (entré ingår) · 10 oktober, kl. 13.00–17.00").
            // "Flera tillfällen" (provningar, visningar) ger inget datum →
            // hoppas över i stället för att fritexten gissar ett.
            detailDateSelector: '.article-header_list-info',
            defaultCity: 'Stockholm',
            defaultVenue: 'Spritmuseum',
        },
        updateFrequency: 'every-3d',
        notes: 'Probe-venues 2026-06-09: 253 event-URLs (event-mönster) — museum. 28/9: '
            + 'eventen flyttade till /product/ (WooCommerce) → nytt sitemap + mönster.',
        lastVerified: '2026-09-28',
    },
    {
        id: 'form-design-center',
        hostName: 'Form/Design Center',
        region: 'malmo',
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://www.formdesigncenter.com/sitemap.xml',
            urlPatterns: [/\/(?:sv\/)?program\/[^/]+\/?$/i],
            defaultCity: 'Malmö', defaultVenue: 'Form/Design Center',
        },
        updateFrequency: 'every-3d',
        notes: 'Probe-venues 2026-06-09: 1487 event-URLs (program-mönster) — museum.',
        lastVerified: '2026-06-09',
    },
    {
        id: 'kulturhuset-stadsteatern',
        hostName: 'Kulturhuset Stadsteatern',
        region: 'stockholm',
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://www.kulturhusetstadsteatern.se/sitemap.xml',
            urlPatterns: [/\/(?:sv\/)?konsert(?:er)?\/[^/]+\/?$/i],
            defaultCity: 'Stockholm',
        },
        updateFrequency: 'every-3d',
        notes: 'Probe-venues 2026-06-09: 65 event-URLs (konsert-mönster) — teater.',
        lastVerified: '2026-06-09',
    },
    {
        id: 'varldskulturmuseet',
        hostName: 'Världskulturmuseet',
        region: 'goteborg',
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://www.varldskulturmuseet.se/sv/sitemap.xml',
            urlPatterns: [/\/(?:sv\/)?program\/[^/]+\/?$/i],
            defaultCity: 'Göteborg',
            // En-venue-sajt (#298, 29/11 2026): eventen stod på stadens mittpunkt med
            // staden som plats. Lokalen geokodas på egen punkt (kontrollerat).
            defaultVenue: 'Världskulturmuseet',
        },
        updateFrequency: 'every-3d',
        notes: 'Probe-venues 2026-06-09: 15 event-URLs (program-mönster) — museum.',
        lastVerified: '2026-06-09',
    },
    {
        id: 'sven-harrys',
        hostName: 'Sven-Harrys Konstmuseum',
        region: 'stockholm',
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://www.sven-harrys.se/sitemap.xml',
            urlPatterns: [/\/(?:sv\/)?events\/[^/]+\/?$/i],
            defaultCity: 'Stockholm',
        },
        updateFrequency: 'weekly',
        status: 'experimental',
        notes: 'Probe-venues 2026-06-09: 10 event-URLs (events-mönster) — museum. Inspekterad 2026-06-09: bara 1 daterad URL (framtida), 0 endDate. För tunn — låg prio.',
        lastVerified: '2026-06-09',
    },
    {
        id: 'moderna-museet',
        hostName: 'Moderna Museet',
        region: 'stockholm',
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://www.modernamuseet.se/sitemap.xml',
            urlPatterns: [/\/(?:sv\/)?program\/[^/]+\/?$/i],
            defaultCity: 'Stockholm', defaultVenue: 'Moderna Museet',
        },
        updateFrequency: 'every-3d',
        notes: 'Probe-venues 2026-06-09: 980 event-URLs (program-mönster) — museum (Stockholm + Malmö delar sitemap).',
        lastVerified: '2026-06-09',
    },
    {
        id: 'goteborgsoperan',
        hostName: 'Göteborgsoperan',
        region: 'goteborg',
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://www.opera.se/sitemap.xml',
            urlPatterns: [/\/(?:sv\/)?forestallning(?:ar)?\/[^/]+\/?$/i],
            defaultCity: 'Göteborg',
        },
        updateFrequency: 'weekly',
        status: 'experimental',
        notes: 'Probe-venues 2026-06-09: 8 event-URLs (forestallning-mönster) — opera. Inspekterad 2026-06-09: av 1029 sitemap-URLs är bara 8 forestallningar, ALLA säsongs-/kalendersidor — enskilda föreställningar saknas helt i sitemapen. Sitemap-motorn är en återvändsgränd; kräver annan motor (xhr/kalender-API) el. skrotas.',
        lastVerified: '2026-06-09',
    },
    {
        id: 'folkteatern-goteborg',
        hostName: 'Folkteatern Göteborg',
        region: 'goteborg',
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://www.folkteatern.se/sitemap.xml',
            urlPatterns: [/\/(?:sv\/)?events\/[^/]+\/?$/i],
            defaultCity: 'Göteborg',
        },
        updateFrequency: 'every-3d',
        notes: 'Probe-venues 2026-06-09: 249 event-URLs (events-mönster) — teater.',
        lastVerified: '2026-06-09',
    },
    {
        id: 'hagabion',
        hostName: 'Hagabion',
        region: 'goteborg',
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://hagabion.se/event-sitemap.xml',
            urlPatterns: [/\/event\/[^/]+\/?$/i],
            defaultCity: 'Göteborg',
            maxUrls: 300,
        },
        updateFrequency: 'every-3d',
        status: 'dead',
        notes: 'Probe 2026-06-22: event-sitemap.xml med 221 /event/-URLs. DÖD 2026-08-20: filmsidorna saknar visningstider (laddas via JS) — text-läget tog menyposten "Smygöppning helgen 4–6 september" som datum för 152 filmer; alla dolda. Kräver egen visningsprogram-motor om den ska återupplivas.',
        lastVerified: '2026-06-22',
    },
    {
        id: 'malmo-opera',
        hostName: 'Malmö Opera',
        region: 'malmo',
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://www.malmoopera.se/sitemap.xml',
            urlPatterns: [/\/(?:sv\/)?forestallning(?:ar)?\/[^/]+\/?$/i],
            defaultCity: 'Malmö',
        },
        updateFrequency: 'every-3d',
        notes: 'Probe-venues 2026-06-09: 352 event-URLs (forestallning-mönster) — opera.',
        lastVerified: '2026-06-09',
    },
    {
        id: 'skanes-dansteater',
        hostName: 'Skånes Dansteater',
        region: 'malmo',
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://www.skanesdansteater.se/sitemap.xml',
            urlPatterns: [/\/(?:sv\/)?forestallning(?:ar)?\/[^/]+\/?$/i],
            defaultCity: 'Malmö',
        },
        updateFrequency: 'every-3d',
        notes: 'Probe-venues 2026-06-09: 42 event-URLs (forestallning-mönster) — dans.',
        lastVerified: '2026-06-09',
    },
    {
        id: 'slagthuset',
        hostName: 'Slagthuset',
        region: 'malmo',
        engine: 'slagthuset',
        config: {
            apiUrl: 'https://slagthuset.se/api/events',
            eventBaseUrl: 'https://slagthuset.se',
            defaultCity: 'Malmö',
        },
        updateFrequency: 'every-3d',
        status: 'experimental',
        notes: 'Recon 2026-06-22: Next.js-sajt med rent JSON-API /api/events (~73 framtida event, redan kommande-filtrerade). Bespoke-motor pga acf.startdatum=YYYYMMDD. Scen/konsert/klubb (Saluhallen m.fl.) — musik dominerar.',
        lastVerified: '2026-06-22',
    },
    {
        id: 'malmo-stadsteater',
        hostName: 'Malmö Stadsteater',
        region: 'malmo',
        engine: 'malmostadsteater',
        config: { defaultCity: 'Malmö' },
        updateFrequency: 'daily',
        notes: '25/12 2026 (#483): teaterns egen kalender, ett event per speltillfälle med klockslag. Hela spelåret på en sida (199 tillfällen). Ersätter posterna ur Malmö stads kalender, som bara bar spelperioden och därför låg på varje dag.',
        lastVerified: '2026-12-25',
        discovery: {
            method: 'manual',
            probeUrl: 'https://www.malmostadsteater.se/kalender',
            date: '2026-12-25',
            rawEventCount: 199,
        },
    },
    {
        id: 'mejeriet',
        hostName: 'Kulturmejeriet',
        region: 'lund',
        engine: 'slagthuset',
        config: {
            // Headless WP — SAMMA ACF-schema som Slagthuset (se motorns header).
            // acf_format=standard krävs för utfällda ACF-fält.
            apiUrl: 'https://cms.mejeriet.net/wp-json/wp/v2/program?per_page=100&acf_format=standard',
            eventBaseUrl: 'https://mejeriet.se/program',
            defaultCity: 'Lund',
        },
        updateFrequency: 'every-3d',
        status: 'experimental',
        notes: 'Lunds stora konsert-/kulturscen. wp/v2/program är publiceringssorterad (per_page=100 täckte 99 framtida vid upptäckt: 31 i juli, 29 i aug). Bild i fimg_url/large, plats är sträng, kategori i typ_av_arrangemang.',
        lastVerified: '2026-07-10',
        discovery: {
            method: 'manual',
            probeUrl: 'https://cms.mejeriet.net/wp-json/wp/v2/program?per_page=3&acf_format=standard',
            date: '2026-07-10',
            rawEventCount: 99,
            notes: 'bulk-probe FAIL:ade (Next-frontend utan sitemap/JSON-LD) men bild-URL:erna i sid-HTML avslöjade cms.mejeriet.net — öppen wp/v2 med samma ACF-schema som Slagthuset.',
        },
    },
    {
        id: 'moriska-paviljongen',
        hostName: 'Moriska Paviljongen',
        region: 'malmo',
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://moriskapaviljongen.se/mp_event-sitemap.xml',
            urlPatterns: [/\/program\/[^/]+\/?$/i],
            defaultCity: 'Malmö',
            maxUrls: 300,
        },
        updateFrequency: 'every-3d',
        status: 'experimental',
        notes: 'Probe 2026-06-22: mp_event-sitemap.xml med JSON-LD @type=Event. Arkiv-tungt (event sedan 2020) men lastmod-desc-sortering hämtar kommande först; runnern fönsterfiltrerar. Konsert/dans/klubb i Folkets Park.',
        lastVerified: '2026-06-22',
    },
    {
        id: 'far-i-hatten',
        hostName: 'Far i Hatten',
        region: 'malmo',
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://www.farihatten.se/sitemap.xml',
            urlPatterns: [/\/calendar\/[^/]+\/?$/i],
            defaultCity: 'Malmö',
            maxUrls: 300,
        },
        updateFrequency: 'every-3d',
        status: 'experimental',
        notes: 'Probe 2026-06-22: Squarespace, ~625 /calendar/-URLs med JSON-LD @type=Event (startDate inkl klockslag+TZ). Arkiv-tungt (quiz varje vecka sedan 2022) men lastmod-desc hämtar kommande först. Scen/krog i Folkets Park (livemusik, quiz, klubb).',
        lastVerified: '2026-06-22',
    },
    {
        id: 'norrbottensteatern',
        hostName: 'Norrbottensteatern',
        region: 'lulea',
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://www.norrbottensteatern.se/sitemap.xml',
            urlPatterns: [/\/(?:sv\/)?forestallning(?:ar)?\/[^/]+\/?$/i],
            defaultCity: 'Luleå',
        },
        updateFrequency: 'every-3d',
        notes: 'Probe-venues 2026-06-09: 7 event-URLs (forestallning-mönster) — länsteater.',
        lastVerified: '2026-06-09',
    },
    {
        id: 'vasterbottensteatern',
        hostName: 'Västerbottensteatern',
        region: 'skelleftea',
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://www.vasterbottensteatern.se/sitemap.xml',
            urlPatterns: [/\/(?:sv\/)?forestallning(?:ar)?\/[^/]+\/?$/i],
            defaultCity: 'Skellefteå', defaultVenue: 'Västerbottensteatern',
        },
        updateFrequency: 'every-3d',
        notes: 'Probe-venues 2026-06-09: 654 event-URLs (forestallning-mönster) — länsteater.',
        lastVerified: '2026-06-09',
    },
    // riksteatern (sitemap-varianten från 2026-06-09) ERSATT 2026-06-12 av
    // API-källan med samma id längre ner — sitemapens produktions-sidor saknar
    // tillfälles-datum (126/126 hamnade utanför fönstret), API:t ger ISO-datum
    // per speltillfälle.
    {
        id: 'regionteater-vast',
        hostName: 'Regionteater Väst',
        region: 'goteborg',
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://www.regionteatervast.se/sitemap.xml',
            urlPatterns: [/\/(?:sv\/)?forestallning(?:ar)?\/[^/]+\/?$/i],
        },
        updateFrequency: 'every-3d',
        notes: 'Probe-venues 2026-06-09: 115 event-URLs (forestallning-mönster) — regionteater.',
        lastVerified: '2026-06-09',
    },
    {
        id: 'malmo-live',
        hostName: 'Malmö Live Konserthus',
        region: 'malmo',
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://www.malmolive.se/sitemap.xml',
            urlPatterns: [/\/(?:sv\/)?program\/[^/]+\/?$/i],
            // Föreställningslistan: ett .event--date per tillfälle ("Ons 29 Apr
            // 20:00"), passerade märkta .event--passed → första KOMMANDE
            // tillfället. Alla passerade/ingen lista → sidan hoppas över.
            // Utan fältet vann sajtbannerns "Lördagen den 3 oktober passerar
            // Malmö Marathon" (28/9: 64/87 event på 2026-10-03).
            detailDateSelector: '.event--date:not(:has(.event--passed)) .event--date--detail',
            defaultCity: 'Malmö',
        },
        updateFrequency: 'every-3d',
        notes: 'Probe-venues 2026-06-09: 1726 event-URLs (program-mönster) — konserthus. 28/9: fritext-fallbacken tog sajtbannerns Malmö Marathon-datum (3 okt) på passerade konserter → detailDateSelector på föreställningslistan (första ej passerade tillfället).',
        lastVerified: '2026-09-28',
    },
    {
        id: 'malmoarena',
        hostName: 'Malmö Arena',
        region: 'malmo',
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://www.malmoarena.com/sitemap.xml',
            // Bara svenska event-sidor — /en/events/ är samma event på engelska.
            urlPatterns: [/malmoarena\.com\/evenemang\/[^/]+\/?$/i],
            // Datumet ligger månad-FÖRST i tre divar (januari / 30 / Kl 14:30)
            // i datecost-containern; cheerio-fallbacken nappade annars på
            // beskrivningens datum (4/9-receptet). Vändningen till svensk
            // ordning sker i dateFromDetailSelector.
            detailDateSelector: '.event-single-view__datecost-container',
            defaultCity: 'Malmö',
        },
        updateFrequency: 'every-3d',
        status: 'experimental',
        windowDays: 180,
        notes: 'Receptet från källsvepet 4/9 (HubSpot-sajt, 117 evenemang-URLs). Byggd 13/9 när dateFromDetailSelector fick månad-först-vändningen. Multipla föreställningar på en sida → första datumet vinner.',
        lastVerified: '2026-09-13',
        discovery: { method: 'probe-sitemap', probeUrl: 'https://www.malmoarena.com/sitemap.xml', date: '2026-09-04', rawEventCount: 117 },
    },
    {
        id: 'konserthuset-stockholm',
        hostName: 'Konserthuset Stockholm',
        region: 'stockholm',
        engine: 'sitemap',
        config: {
            // 1/11: sitemapen är INAKTUELL — 9 133 kalender-URL:er men inget efter
            // oktober 2026 fast kalendern är full → 0 hittade sedan 12/10. Kalenderns
            // "Visa fler" är ett Episerver-block som bara svarar på POST (JSON med
            // HTML-listan, data-fulldate per rad). take=200 ≈ fyra månader framåt.
            sitemapUrl: 'https://www.konserthuset.se/CalendarSlideBlock/LoadMore/',
            isJsonCatalog: true,
            catalogPost: 'date={{today}}&skip=0&take=200&lang=sv&viewType=normal&currentBlockId=0&contentGuid=7734c4c5-5c58-4872-a98b-6b5501531aca',
            // Sajten byggdes om: 9 133 kalender-URLs med datum+tid sist i
            // sökvägen (/kalender/<serie>/<år>/<slug>/20260906-1900/). Det
            // gamla /konsert/-mönstret matchade inget → 0 hittade i månader.
            urlPatterns: [/\/program-och-biljetter\/kalender\/.+\/\d{8}-\d{4}\/?$/i],
            // Förfiltrera på datumet i URL:en — annars hämtas 9 000 sidor.
            urlDateRegex: /\/(?<year>\d{4})(?<month>\d{2})(?<day>\d{2})-\d{4}\/?$/,
            defaultCity: 'Stockholm',
            defaultVenue: 'Konserthuset Stockholm',
            maxUrls: 300,
        },
        updateFrequency: 'every-3d',
        notes: 'Probe-venues 2026-06-09: 12 event-URLs (konsert-mönster). OMPROBAD 2026-09-04 efter 0 hittade: ny URL-struktur, ingen JSON-LD → cheerio-fallback läser "Söndag 6 september 2026 kl 19.00" ur sidtexten. '
            + '1/11: sitemapen slutade uppdateras → kalenderns LoadMore-endpoint (POST, catalogPost).',
        lastVerified: '2026-11-01',
    },
    {
        id: 'helsingborgs-konserthus',
        hostName: 'Helsingborgs Konserthus',
        region: 'helsingborg',
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://www.helsingborgskonserthus.se/sitemap.xml',
            urlPatterns: [/\/(?:sv\/)?event\/[^/]+\/?$/i],
            defaultCity: 'Helsingborg',
        },
        updateFrequency: 'weekly',
        status: 'experimental',
        notes: 'Probe-venues 2026-06-09: 76 event-URLs (event-mönster) — konserthus. 0 sparade: sannolikt sommaruppehåll, konserter återupptas till hösten. Kolla om i sep.',
        lastVerified: '2026-06-09',
    },
    {
        id: 'helsingborg-arena',
        hostName: 'Helsingborg Arena',
        region: 'helsingborg',
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://www.hbgarena.se/event-sitemap.xml',
            urlPatterns: [/\/event\/[a-z0-9][a-z0-9-]{2,}\/?$/i],
            defaultCity: 'Helsingborg',
            maxUrls: 200,
        },
        updateFrequency: 'every-3d',
        status: 'experimental',
        notes: 'Probe 2026-06-24 (round3): 69 URLs i event-sitemap.xml (inkl. passerade matcher — 30d-fönstret filtrerar). Ingen JSON-LD startDate → datum ur sidtext. Sport/evenemangsarena i Helsingborg (defaultCity korrigerad från auto-genererade venue-namnet "Helsingborg Arena").',
        lastVerified: '2026-07-02',
        discovery: { method: 'probe-sitemap', probeUrl: 'https://www.hbgarena.se/event-sitemap.xml', date: '2026-06-24' },
    },
    {
        id: 'vara-konserthus',
        hostName: 'Vara Konserthus',
        region: 'vara',
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://www.varakonserthus.se/sitemap.xml',
            urlPatterns: [/\/(?:sv\/)?evenemang\/[^/]+\/?$/i],
            defaultCity: 'Vara',
            // Kategorisidorna (/evenemang/dans/, /evenemang/barn-och-familj/,
            // /evenemang/julkonsert/ …) delar adressform med eventen och
            // sparades som event med en listad konserts datum (#303, 15/12).
            // Bara eventsidorna bär sidmallen event-template.
            detailRequire: /class="[^"]*\bevent-template\b/,
            // Datumet ur sidans EGNA tillfällen (Next.js-datan): bara de bär
            // tixlyOccasionId, inte de relaterade eventen eller sajtbannern
            // ("Humorfesten 19 dec"), som flyttade fem passerade konserter
            // till 19/12 (#303, 15/12). Första tillfället, med klockslag.
            detailDateRegex: /"startDate":"(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?[+-]\d{2}:\d{2})","tixlyOccasionId"/,
        },
        updateFrequency: 'weekly',
        status: 'experimental',
        notes: 'Probe-venues 2026-06-09: 521 event-URLs (evenemang-mönster) — konserthus. Inspekterad 2026-06-09: extraherar PERFEKT (rena titlar+datum) men hela säsongen ligger aug 2026→apr 2027 = sommaruppehåll, 0 i fönstret nu. Blir active automatiskt i aug. OBS: 0 med lastmod + cap 300/520 → närmaste kan kapas i höst. ' +
            '15/12 (#303): borttagna event omdirigeras till /evenemang/ (motorn minns dem som borta), kategorisidorna stoppas av detailRequire och datumet läses ur sidans egna tillfällen (detailDateRegex).',
        lastVerified: '2026-12-15',
    },
    {
        id: 'norrlandsoperan',
        hostName: 'Norrlandsoperan',
        region: 'umea',
        engine: 'sitemap',
        disabled: true,
        status: 'experimental',
        config: {
            sitemapUrl: 'https://www.norrlandsoperan.se/sitemap.xml',
            urlPatterns: [/\/(?:sv\/)?forestallning(?:ar)?\/[^/]+\/?$/i],
            defaultCity: 'Umeå',
            // Showtiden renderas av JS → krävs för text-tidsparsning (annars 00:00).
            useBrowser: true,
        },
        updateFrequency: 'every-3d',
        notes: 'AVSTÄNGD 2026-06-11: föreställningssidorna delar ett "denna vecka"-block → ' +
            'findFirstDateInText tog närmsta speldatum ur det för ALLA sidor (99 event "idag", t.ex. ' +
            'hela vårrepertoaren på samma dag). JSON-LD finns men utan Event/startDate. ' +
            'Återaktivera först med pålitlig datumkälla (kalendarium-sida eller spelschema-API).',
        troubleshooting: ['Sidtexten börjar med dagens program — datum-fallback är opålitlig här.'],
        lastVerified: '2026-06-09',
    },
    {
        id: 'folkets-hus-och-parker',
        hostName: 'Folkets Hus och Parker',
        region: 'national',
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://www.folketshusochparker.se/sitemap.xml',
            urlPatterns: [/\/(?:sv\/)?utstallning(?:ar)?\/[^/]+\/?$/i],
        },
        updateFrequency: 'weekly',
        status: 'dead',
        notes: 'DÖD (2026-06-09): utstallning-mönster gav 0 events; paraplyorg utan egen daterad kalender (0/0 sparade). Hoppas över av schemaläggare + runner.',
        lastVerified: '2026-06-09',
    },
    {
        id: 'vida-arena',
        hostName: 'Vida Arena',
        region: 'vaxjo',
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://www.vidaarena.se/sitemap.xml',
            urlPatterns: [/\/(?:sv\/)?events\/[^/]+\/?$/i],
            defaultCity: 'Växjö',
        },
        updateFrequency: 'weekly',
        status: 'experimental',
        notes: 'Probe-venues 2026-06-09: 53 event-URLs (events-mönster) — arena. 0 sparade: hockey-säsong startar i höst, allt >30 dagar bort. Kolla om i sep.',
        lastVerified: '2026-06-09',
    },
    {
        id: 'malmo-konsthall',
        hostName: 'Malmö Konsthall',
        region: 'malmo',
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://www.malmokonsthall.se/sitemap.xml',
            urlPatterns: [/\/(?:sv\/)?utstallning(?:ar)?\/[^/]+\/?$/i],
            defaultCity: 'Malmö',
        },
        updateFrequency: 'every-3d',
        notes: 'Probe-venues 2026-06-09: 929 event-URLs (utstallning-mönster) — konsthall.',
        lastVerified: '2026-06-09',
    },
    {
        id: 'liseberg',
        hostName: 'Liseberg',
        region: 'goteborg',
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://www.liseberg.se/sitemap.xml',
            urlPatterns: [/\/(?:sv\/)?evenemang\/[^/]+\/?$/i],
            defaultCity: 'Göteborg',
        },
        updateFrequency: 'every-3d',
        notes: 'Probe-venues 2026-06-09: 4 event-URLs (evenemang-mönster) — nöjespark.',
        lastVerified: '2026-06-09',
    },
    {
        id: 'folkuniversitetet',
        hostName: 'Folkuniversitetet',
        region: 'national',
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://www.folkuniversitetet.se/sitemap.xml',
            urlPatterns: [/\/(?:sv\/)?arrangemang\/[^/]+\/?$/i],
        },
        updateFrequency: 'weekly',
        status: 'dead',
        notes: 'DÖD (2026-06-09): arrangemang-URLs är regionala landningssidor, 0 daterade events (0/0 sparade). Hoppas över av schemaläggare + runner.',
        lastVerified: '2026-06-09',
    },
    {
        id: 'marabouparken',
        hostName: 'Marabouparken',
        region: 'stockholm',
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://www.marabouparken.se/sitemap.xml',
            urlPatterns: [/\/(?:sv\/)?utstallning(?:ar)?\/[^/]+\/?$/i],
            defaultCity: 'Sundbyberg',
        },
        updateFrequency: 'weekly',
        status: 'experimental',
        notes: 'Probe-venues 2026-06-09: 23 event-URLs (utstallning-mönster) — konsthall. Inspekterad 2026-06-09: 23 framtida (brusig parse, "P.A.N.K. 2008" → 2027), 0 endDate. Glider in via weekly.',
        lastVerified: '2026-06-09',
    },
    {
        id: 'norrkopings-konstmuseum',
        hostName: 'Norrköpings Konstmuseum',
        region: 'norrkoping',
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://www.norrkopingskonstmuseum.se/sitemap.xml',
            urlPatterns: [/\/(?:sv\/)?kalender\/[^/]+\/?$/i],
            defaultCity: 'Norrköping',
            // 2026-09-11: datumet BARA ur sidans eget fält ("lör 15 augusti kl
            // 11:00–15:00") — fritexten bär "Mer i kalendariet"-kort och
            // utställningsperioder som kapade datumen (~108 fel event).
            detailDateSelector: '.calendar-date',
        },
        // Fokusstad 2026-08-09: 254 av 254 hittade event låg utanför 30d-fönstret.
        windowDays: 180,
        updateFrequency: 'every-3d',
        notes: 'Probe-venues 2026-06-09: 328 event-URLs (kalender-mönster) — museum.',
        lastVerified: '2026-06-09',
    },
    {
        id: 'visit-norrkoping',
        hostName: 'Visit Norrköping',
        region: 'norrkoping',
        engine: 'sitevision',
        config: {
            urls: ['https://visit.norrkoping.se/kalender'],
            defaultCity: 'Norrköping',
            // SiteVision-webappens /search-route (se searchAppApi i sitevision.ts).
            // Portlet-id sniffat ur "Visa fler"-XHR:en 2026-08-09.
            searchAppApi: {
                portletId: '12.5ff942e1184b3f255e27f786',
                fetchDetail: true,
            },
            maxItems: 800,
        },
        // Kalendern sträcker sig mars 2026–maj 2027; 30d-fönstret hade kastat
        // ~80 % av det som gör Norrköping till en fokusstad.
        windowDays: 180,
        updateFrequency: 'daily',
        notes: 'Norrköpings officiella evenemangskalender (kommunen + Visit Norrköping). '
            + '445 tillfällen / 356 unika event vid upptäckt 2026-08-09, mars 2026–maj 2027. '
            + 'Bär det som saknades helt i regionen: Augustifesten (84), Kulturnatten (73), '
            + 'Flygeln, Arbis, To Decay, Östgötateatern, stadsmuseet. Listan saknar tid och '
            + 'plats — fetchDetail hämtar varje unik URL en gång och ger klockslag, venue, '
            + 'gatuadress OCH exakta koordinater ur kart-iframen (ingen geokodning behövs). '
            + 'Kostar ~356 throttlade detalj-fetch (~9 min) per körning.',
        lastVerified: '2026-08-09',
        discovery: {
            method: 'probe-xhr',
            probeUrl: 'https://visit.norrkoping.se/kalender?filters=%7B%7D&query=&page=1'
                + '&sv.12.5ff942e1184b3f255e27f786.route=%2Fsearch'
                + '&sv.target=12.5ff942e1184b3f255e27f786&timestamp=0',
            date: '2026-08-09',
            rawEventCount: 445,
        },
    },
    // Avfärdade i Norrköping-maxningen 2026-08-09 — proba INTE om:
    //   arbetetsmuseum.se, visualiseringscenter.se — bulk-probe rapporterar
    //     PASS (wp/v2/event, 20 "framtida"), men det är en FÄLLA: REST-fältet
    //     `date` är PUBLICERINGSdatum och eventdatumet finns ingenstans i
    //     API:t (meta=null, acf=[]). Inspect gav 44 event på ETT datum,
    //     inkl. "WorkLab General Conference 2024". Båda husens program bärs
    //     ändå av 'visit-norrkoping' med klockslag och koordinater.
    {
        id: 'fargfabriken',
        hostName: 'Färgfabriken',
        region: 'stockholm',
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://www.fargfabriken.se/sitemap_index.xml',
            urlPatterns: [/\/(?:sv\/)?pa-gang\/[^/]+\/?$/i],
            defaultCity: 'Stockholm', defaultVenue: 'Färgfabriken',
        },
        updateFrequency: 'every-3d',
        notes: 'Probe-venues 2026-06-09: 860 event-URLs (pa-gang-mönster) — konsthall.',
        lastVerified: '2026-06-09',
    },
    {
        id: 'stockholmsmassan',
        hostName: 'Stockholmsmässan',
        region: 'stockholm',
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://www.stockholmsmassan.se/sitemap_index.xml',
            urlPatterns: [/\/(?:sv\/)?kalender\/[^/]+\/?$/i],
            defaultCity: 'Stockholm',
        },
        updateFrequency: 'every-3d',
        notes: 'Probe-venues 2026-06-09: 121 event-URLs (kalender-mönster) — mässhall.',
        lastVerified: '2026-06-09',
    },
    {
        id: 'ibn-rushd',
        hostName: 'Ibn Rushd',
        region: 'national',
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://www.ibnrushd.se/sitemap.xml',
            urlPatterns: [/\/(?:sv\/)?event\/[^/]+\/?$/i],
        },
        updateFrequency: 'weekly',
        status: 'dead',
        notes: 'DÖD (2026-06-09): sitemapen innehåller bara historiska 2021-events, 0 i framtiden. Körning gav 0/120 sparade. Hoppas över av schemaläggare + runner.',
        lastVerified: '2026-06-09',
    },
    {
        id: 'havremagasinet',
        hostName: 'Havremagasinet',
        region: 'boden',
        engine: 'sitemap',
        config: {
            // Programkalendern, inte sitemapen: detaljsidorna saknar eget
            // datumfält (fritext i brödtexten, ofta utan år) men avslutas med
            // "Andra event"-korten (rubriken är en <h1> → når inte
            // stripRelatedBlocks). Fritext-fallbacken tog kortens "10 okt." på
            // gamla sidor (28/9: 47/55 event på 2026-10-10, vernissage och
            // finissage samma dag). Kalenderns kort bär tillfällets dag
            // (<h2>10 OKT</h2>); återkommande aktiviteter listas per tillfälle
            // → första kommande (extractCatalogDates).
            sitemapUrl: 'https://havremagasinet.se/program/',
            isHtmlCatalog: true,
            catalogDates: { itemSelector: 'article.h-grid-card', linkSelector: 'a', dateSelector: 'h2' },
            urlPatterns: [/\/(?:sv\/)?event\/[^/]+\/?$/i],
            defaultCity: 'Boden',
        },
        updateFrequency: 'every-3d',
        notes: 'Probe-venues 2026-06-09: 246 event-URLs (event-mönster) — konsthall. 28/9: bytt från event-sitemapen (mest passerade sidor) till /program/ med catalogDates — sitemapsidorna fick "Andra event"-kortens datum. Kör INTE via sitemapen.',
        lastVerified: '2026-09-28',
    },

    // ─── BATCH 2 (2026-06-09): live-musik / sommarscener / familj ─────────
    // Probe-hit men ej körd i prod än → status 'experimental' tills verifierad.
    {
        id: 'tradgarn',
        hostName: "Trädgår'n",
        region: 'goteborg',
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://www.tradgarn.se/sitemap.xml',
            urlPatterns: [/\/(?:sv\/)?kalender\/[^/]+\/?$/i],
            defaultCity: 'Göteborg',
            // En-venue-sajt (#298, 29/11 2026): eventen stod på stadens mittpunkt med
            // staden som plats. Lokalen geokodas på egen punkt (kontrollerat).
            defaultVenue: 'Trädgår\'n',
        },
        updateFrequency: 'every-3d',
        status: 'active',
        lastVerified: '2026-06-09',
        notes: 'Probe-venues 2026-06-09: 317 event-URLs (kalender-mönster) — livemusik (Göteborg). Verifierad: 27 sparade, 15 distinkta datum (rena).',
        discovery: { method: 'probe-sitemap', probeUrl: 'https://www.tradgarn.se/sitemap.xml', date: '2026-06-09' },
    },
    {
        id: 'nalen',
        hostName: 'Nalen',
        region: 'stockholm',
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://www.nalen.com/sitemap.xml',
            urlPatterns: [/\/(?:sv\/)?konsert(?:er)?\/[^/]+\/?$/i],
            defaultCity: 'Stockholm',
        },
        updateFrequency: 'every-3d',
        status: 'dead',
        notes: 'DÖD (2026-06-09): konsert-detaljsidor saknar parsbart datum → motorn defaultade 192 events till 2026-06-24T22:00 ("test", restaurang-promo). Skräp gömt. Kräver annan motor/datumkälla innan återaktivering.',
        discovery: { method: 'probe-sitemap', probeUrl: 'https://www.nalen.com/sitemap.xml', date: '2026-06-09' },
    },
    {
        id: 'slaktkyrkan',
        hostName: 'Slaktkyrkan',
        region: 'stockholm',
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://www.slaktkyrkan.se/wp-sitemap.xml',
            urlPatterns: [/\/(?:sv\/)?kalender\/[^/]+\/?$/i],
            defaultCity: 'Stockholm',
            // En-venue-sajt (#298, 29/11 2026): eventen stod på stadens mittpunkt med
            // staden som plats. Lokalen geokodas på egen punkt (kontrollerat).
            defaultVenue: 'Slaktkyrkan',
        },
        updateFrequency: 'every-3d',
        status: 'active',
        lastVerified: '2026-06-09',
        notes: 'Probe-venues 2026-06-09: 522 event-URLs (kalender-mönster) — livemusik (Stockholm). Verifierad: 11 sparade, 9 distinkta datum (rena).',
        discovery: { method: 'probe-sitemap', probeUrl: 'https://www.slaktkyrkan.se/wp-sitemap.xml', date: '2026-06-09' },
    },
    {
        id: 'munchenbryggeriet',
        hostName: 'Münchenbryggeriet',
        region: 'stockholm',
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://www.munchenbryggeriet.se/sitemap_index.xml',
            urlPatterns: [/\/(?:sv\/)?event\/[^/]+\/?$/i],
            defaultCity: 'Stockholm',
        },
        updateFrequency: 'every-3d',
        status: 'active',
        lastVerified: '2026-06-09',
        notes: 'Probe-venues 2026-06-09: 59 event-URLs (event-mönster) — livemusik (Stockholm). Verifierad: 10 sparade, 6 distinkta datum (rena).',
        discovery: { method: 'probe-sitemap', probeUrl: 'https://www.munchenbryggeriet.se/sitemap_index.xml', date: '2026-06-09' },
    },
    {
        id: 'katalin',
        hostName: 'Katalin',
        region: 'uppsala',
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://www.katalin.com/sitemap.xml',
            urlPatterns: [/\/(?:sv\/)?events\/[^/]+\/?$/i],
            defaultCity: 'Uppsala',
            maxUrls: 300,
        },
        updateFrequency: 'weekly',
        status: 'experimental',
        notes: 'Probe-venues 2026-06-09: 4000 event-URLs (events-mönster) — livemusik. Körd: 5 events med riktiga datum OK, men 21/26 fick default-datum 2026-06-24 (gömt). Detaljsido-datum opålitligt — kräver datum-fix innan active.',
        discovery: { method: 'probe-sitemap', probeUrl: 'https://www.katalin.com/sitemap.xml', date: '2026-06-09' },
    },
    {
        id: 'pustervik',
        hostName: 'Pustervik',
        region: 'goteborg',
        engine: 'sitemap',
        config: {
            // Ny sajt 2026 (pustervik.nu, DatoCMS): 91 /evenemang/<slug>-URLs med
            // JSON-LD Event (startDate+tid, location "Matsalen Göteborg", bild).
            // Gamla pustervik.se/event-sitemap.xml gav 0 hittade sedan juli.
            sitemapUrl: 'https://www.pustervik.nu/sitemap.xml',
            urlPatterns: [/^https:\/\/www\.pustervik\.nu\/evenemang\/[a-z0-9-]+\/?$/i],
            defaultCity: 'Göteborg',
            defaultVenue: 'Pustervik',
            maxUrls: 300,
        },
        updateFrequency: 'every-3d',
        status: 'active',
        lastVerified: '2026-09-04',
        notes: 'Probe-venues 2026-06-09: 1000 event-URLs (event-mönster) — livemusik (Göteborg). Verifierad: 31 sparade, 23 distinkta datum (rena). OMPROBAD 2026-09-04: domänbyte till pustervik.nu, JSON-LD i stället för browser-rendering (useBrowser borttagen).',
        discovery: { method: 'probe-sitemap', probeUrl: 'https://www.pustervik.se/event-sitemap.xml', date: '2026-06-09' },
    },
    {
        id: 'dalhalla',
        hostName: 'Dalhalla',
        region: 'dalarna',
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://www.dalhalla.se/sitemap.xml',
            urlPatterns: [/\/(?:sv\/)?evenemang\/[^/]+\/?$/i],
            defaultCity: 'Rättvik',
        },
        updateFrequency: 'every-3d',
        status: 'experimental',
        notes: 'Probe-venues 2026-06-09: 19 event-URLs (evenemang-mönster) — sommarscen (utomhus). Körd: 0/0 extraherade — evenemang-URLs är landningssidor utan event-struktur. Kräver annan approach. '
            + '13/9: LEGITIMT TOM — säsongen slut, sitemapen listar RADERADE 2026-sidor (p-floyd → 404), 2027 opublicerad. Låt karantänens självläkning återproba; proba om ordentligt när vårsäsongen släpps (typiskt jan–mars).',
        discovery: { method: 'probe-sitemap', probeUrl: 'https://www.dalhalla.se/sitemap.xml', date: '2026-06-09' },
    },
    {
        id: 'sofiero',
        hostName: 'Sofiero Slott',
        region: 'helsingborg',
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://www.sofiero.se/sitemap.xml',
            urlPatterns: [/\/(?:sv\/)?event\/[^/]+\/?$/i],
            defaultCity: 'Helsingborg',
        },
        updateFrequency: 'every-3d',
        status: 'experimental',
        notes: 'Probe-venues 2026-06-09: 15 event-URLs (event-mönster) — sommarscen (slott). Körd: 1 sparat, de flesta konserter ligger sommaren framåt. Kolla i juli.',
        discovery: { method: 'probe-sitemap', probeUrl: 'https://www.sofiero.se/sitemap.xml', date: '2026-06-09' },
    },
    {
        id: 'parken-zoo',
        hostName: 'Parken Zoo',
        region: 'eskilstuna',
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://www.parkenzoo.se/sitemap_index.xml',
            urlPatterns: [/\/(?:sv\/)?kalender\/[^/]+\/?$/i],
            defaultCity: 'Eskilstuna',
        },
        updateFrequency: 'every-3d',
        status: 'experimental',
        notes: 'Probe-venues 2026-06-09: 106 event-URLs (kalender-mönster) — familj/nöjespark. Körd: 0/6 i fönstret — få event extraherade, inga nära. Kolla igen senare.',
        discovery: { method: 'probe-sitemap', probeUrl: 'https://www.parkenzoo.se/sitemap_index.xml', date: '2026-06-09' },
    },

    // ─── NÖJESFÄLT / FAMILJEPARKER (2026-06-23) ──────────────────────────
    // Probe 2026-06-23: Liseberg & Universeum redan i registry. Parks & Resorts-
    // koncernen (Gröna Lund, Kolmården, Furuvik, Skara Sommarland) kör Gatsby SSG
    // utan fungerande sitemap (robots → /sitemap.xml men den svarar 404-SPA) →
    // events JS-renderas, ingen statisk källa. High Chaparral: bara 9 odaterade
    // /shower/-sidor. Junibacken: /upplevelse/ = permanenta upplevelser, WebPage-
    // JSON-LD utan startDate. Tosselilla: /aktiviteter/ = permanenta attraktioner
    // (JSON-LD Place, ej Event). ALV är den enda med riktiga daterade Event.
    {
        id: 'astrid-lindgrens-varld',
        hostName: 'Astrid Lindgrens Värld',
        region: 'kalmar',
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://astridlindgrensvarld.se/sitemap_index.xml',
            // /teatern/forestallning/<slug> — TheaterEvent-JSON-LD med startDate.
            urlPatterns: [/\/teatern\/forestallning\/[^/]+\/?$/i],
            defaultCity: 'Vimmerby',
        },
        updateFrequency: 'every-3d',
        status: 'experimental',
        notes: 'Probe 2026-06-23: shows-sitemap, /teatern/forestallning/ TheaterEvent-JSON-LD. Datum ligger i eventSchedule[] (veckovisa Schedule-objekt, ingen direkt startDate) — json-ld-engine läser nu närmaste kommande schemadatum. Dry-run 120d: 22 distinkta föreställningar sparade (varje URL 3× i sitemap → dedupas i engine). Nöjespark/teater. '
            + '12/10: datumklustret 16/10 (18 av 18) är RÄTT — nästa spelperiod i alla scheman är helgen 16–18/10 (sedan 24/10–1/11), och parkens program (admin-ajax get_program_by_date) listar samtliga 16/10 men är tomt 14/10. Klockslaget läses nu ur Schedule.startTime — alla 18 stämmer mot programmet (10:30, 14:35 …).',
        discovery: { method: 'probe-sitemap', probeUrl: 'https://astridlindgrensvarld.se/sitemap_index.xml', date: '2026-06-23' },
        sampleEventUrl: 'https://astridlindgrensvarld.se/teatern/forestallning/min-bror-jonatan-lejonhjarta/',
        lastVerified: '2026-10-12',
    },
    {
        id: 'skansen',
        hostName: 'Skansen',
        region: 'stockholm',
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://www.skansen.se/sitemap_index.xml',
            // on-stage-activities: /se-och-gora/konsert-dans/<slug> (sommarkonserter).
            urlPatterns: [/\/se-och-gora\/konsert-dans\/[^/]+\/?$/i],
            defaultCity: 'Stockholm',
        },
        updateFrequency: 'every-3d',
        status: 'experimental',
        notes: 'Probe 2026-06-23: on-stage-activities-sitemap, /se-och-gora/konsert-dans/ (25 URLs, sommarscen — Tomas Ledin, Tommy Körberg, Jazz på Skansen m.fl.). Ingen Event-JSON-LD → datum ur text-fallback; dry-run 120d gav 16 sparade med korrekta 2026-datum (titlar kan ha gammalt år i texten men parsad startDate blev rätt). Nöjespark/sommarscen.',
        discovery: { method: 'probe-sitemap', probeUrl: 'https://www.skansen.se/sitemap_index.xml', date: '2026-06-23' },
        lastVerified: '2026-06-23',
    },

    // ─── BATCH 3 (2026-06-09): Stockholm-scener ──────────────────────────
    // Probe-hit; körs + verifieras (datum-spridning) innan promotion till active.
    {
        id: 'dansens-hus',
        hostName: 'Dansens Hus',
        region: 'stockholm',
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://www.dansenshus.se/sitemap.xml',
            urlPatterns: [/\/(?:sv\/)?program\/[^/]+\/?$/i],
            defaultCity: 'Stockholm',
            maxUrls: 300,
            // Samma platsläsning som källan dansenshus ovan: "Spelas på" pekar
            // ut scenen per föreställning (14/11 2026), med
            // husets egen kartnål i länken (!3d<lat>!4d<lng>):
            //   <strong>Spelas på</strong></p><p> <a href="https://www.google.com/maps/place/
            //   Dansens+Hus+Elverket/@…!3d59.3358014!4d18.0881043">Elverket, Linnégatan 69 </a>
            // Spelplatserna är FLERA (Barnhusgatan 12-14, Elverket på Linnégatan
            // 69, Mårbackagatan 11), så adress och nål läses per sida. Namnet
            // är alltid "Dansens Hus". Alla 44 låg på Stockholms mittpunkt.
            defaultVenue: 'Dansens Hus',
            detailPlaceRegex: {
                address: /<strong>\s*Spelas på\s*<\/strong>\s*<\/p>\s*<p>\s*<a[^>]*>\s*[^<,]+,\s*([^<]+?)\s*</,
                coords: /<strong>\s*Spelas på\s*<\/strong>\s*<\/p>\s*<p>\s*<a[^>]*href="https:\/\/www\.google\.com\/maps\/place\/[^"]*!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)"/,
            },
        },
        // Läker de kända eventen efter platsfixen 14/11.
        contentSweep: '2026-11-14',
        updateFrequency: 'every-3d',
        status: 'active',
        lastVerified: '2026-06-09',
        notes: 'Probe-venues 2026-06-09: 1348 event-URLs (program-mönster) — dansscen. Verifierad: spridda datum, 100% bild (rena). Få i fönstret nu (säsong).',
        discovery: { method: 'probe-sitemap', probeUrl: 'https://www.dansenshus.se/sitemap.xml', date: '2026-06-09' },
    },
    {
        id: 'thielska-galleriet',
        hostName: 'Thielska Galleriet',
        region: 'stockholm',
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://www.thielskagalleriet.se/sitemap.xml',
            urlPatterns: [/\/(?:sv\/)?kalender\/[^/]+\/?$/i],
            defaultCity: 'Stockholm',
        },
        updateFrequency: 'weekly',
        status: 'active',
        lastVerified: '2026-06-09',
        notes: 'Probe-venues 2026-06-09: 436 event-URLs (kalender-mönster) — konstmuseum/visningar. Verifierad: 23 sparade, 16 distinkta datum, 23/23 med bild (rena).',
        discovery: { method: 'probe-sitemap', probeUrl: 'https://www.thielskagalleriet.se/sitemap.xml', date: '2026-06-09' },
    },
    {
        id: 'turteatern',
        hostName: 'Turteatern',
        region: 'stockholm',
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://www.turteatern.se/sitemap.xml',
            urlPatterns: [/\/(?:sv\/)?event\/[^/]+\/?$/i],
            defaultCity: 'Kärrtorp',
        },
        updateFrequency: 'weekly',
        status: 'experimental',
        notes: 'Probe-venues 2026-06-09: 28 event-URLs (event-mönster) — teater. Körd: 0 i fönstret (teater sommarstängt). Kolla i sep.',
        discovery: { method: 'probe-sitemap', probeUrl: 'https://www.turteatern.se/sitemap.xml', date: '2026-06-09' },
    },
    {
        id: 'teater-galeasen',
        hostName: 'Teater Galeasen',
        region: 'stockholm',
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://www.galeasen.se/sitemap.xml',
            urlPatterns: [/\/(?:sv\/)?forestallning(?:ar)?\/[^/]+\/?$/i],
            defaultCity: 'Stockholm',
        },
        updateFrequency: 'weekly',
        status: 'experimental',
        notes: 'Probe-venues 2026-06-09: 21 event-URLs (forestallning-mönster) — fri teater. Körd: 0 i fönstret (teater sommarstängt). Kolla i sep.',
        discovery: { method: 'probe-sitemap', probeUrl: 'https://www.galeasen.se/sitemap.xml', date: '2026-06-09' },
    },
    {
        id: 'musikaliska-kvarteret',
        hostName: 'Musikaliska Kvarteret',
        region: 'stockholm',
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://www.musikaliska.se/sitemap_index.xml',
            urlPatterns: [/\/(?:sv\/)?evenemang\/[^/]+\/?$/i],
            defaultCity: 'Stockholm',
        },
        updateFrequency: 'every-3d',
        status: 'experimental',
        notes: 'Probe-venues 2026-06-09: 14 event-URLs (evenemang-mönster) — konsertscen. Körd: 0/14 i fönstret (få event, säsong). Kolla i höst.',
        discovery: { method: 'probe-sitemap', probeUrl: 'https://www.musikaliska.se/sitemap_index.xml', date: '2026-06-09' },
    },

    // ─── BATCH 4 (2026-06-09): regionteatrar, konserthus, arthouse-bio ───
    // Probe-hit; körs + verifieras (datum-spridning) innan promotion till active.
    {
        id: 'helsingborgs-stadsteater',
        hostName: 'Helsingborgs Stadsteater',
        region: 'helsingborg',
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://www.helsingborgsstadsteater.se/sitemap.xml',
            urlPatterns: [/\/(?:sv\/)?shows?\/[^/]+\/?$/i],
            defaultCity: 'Helsingborg',
        },
        updateFrequency: 'every-3d',
        status: 'experimental',
        notes: 'Probe-venues 2026-06-09: 122 event-URLs (shows-mönster) — stadsteater. Körd: 3 i fönstret (mest sommarstängt/framåt). Kolla i sep.',
        discovery: { method: 'probe-sitemap', probeUrl: 'https://www.helsingborgsstadsteater.se/sitemap.xml', date: '2026-06-09' },
    },
    {
        id: 'dalateatern',
        hostName: 'Dalateatern',
        region: 'dalarna',
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://www.dalateatern.se/sitemap.xml',
            urlPatterns: [/\/(?:sv\/)?evenemang\/[^/]+\/?$/i],
            defaultCity: 'Falun',
        },
        updateFrequency: 'every-3d',
        status: 'experimental',
        notes: 'Probe-venues 2026-06-09: 89 event-URLs (evenemang-mönster) — länsteater. Körd: 0/18 (sommarstängt). Kolla i sep.',
        discovery: { method: 'probe-sitemap', probeUrl: 'https://www.dalateatern.se/sitemap.xml', date: '2026-06-09' },
    },
    {
        id: 'bio-roy',
        hostName: 'Bio Roy',
        region: 'goteborg',
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://www.bioroy.se/sitemap.xml',
            urlPatterns: [/\/(?:sv\/)?program\/[^/]+\/?$/i],
            defaultCity: 'Göteborg',
            // Adressen i namnet: OSM kallar biografen "Roy", och registrets
            // enda "Bio Roy" ligger i Fårösund (#247).
            defaultVenue: 'Bio Roy, Kungsportsavenyen 45',
        },
        updateFrequency: 'every-3d',
        status: 'active',
        lastVerified: '2026-06-09',
        notes: 'Probe-venues 2026-06-09: 92 event-URLs (program-mönster) — arthouse-bio. Verifierad: 32 sparade, 16 distinkta datum (rena). OBS: 0 bilder (bio-sidor saknar JSON-LD-bild).',
        discovery: { method: 'probe-sitemap', probeUrl: 'https://www.bioroy.se/sitemap.xml', date: '2026-06-09' },
    },
    {
        id: 'regionteatern-blekinge-kronoberg',
        hostName: 'Regionteatern Blekinge Kronoberg',
        region: 'kronoberg',
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://www.regionteatern.se/sitemap.xml',
            urlPatterns: [/\/(?:sv\/)?events\/[^/]+\/?$/i],
            defaultCity: 'Växjö',
        },
        updateFrequency: 'weekly',
        status: 'experimental',
        notes: 'Probe-venues 2026-06-09: 41 event-URLs. OBS turnerande regionteater: spelplatsen ligger i schema-rader ("<h3>Fredag 28 augusti</h3><p>Lokstallarna, Karlshamn | 20:00") som backfillPlaceFromHtml läser sedan 2026-08-20 — innan dess fick ALLT defaultCity Växjö + platshållartid (21 event reparerade via oneoff-regionteatern-repair).',
        discovery: { method: 'probe-sitemap', probeUrl: 'https://www.regionteatern.se/sitemap.xml', date: '2026-06-09' },
        lastVerified: '2026-08-20',
    },
    // 'louis-de-geer' borttagen 2026-08-09: dubblett av 'louisdegeer'. Dess
    // sitemap_index pekar på SAMMA evenemang-sitemap.xml som den redan hämtar
    // direkt, så de två källorna skapade samma konserter under två hostNames
    // ("Louis De Geer" / "Louis De Geer Konsert & Kongress").
    {
        id: 'oceanen',
        hostName: 'Oceanen',
        region: 'goteborg',
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://www.oceanen.com/sitemap.xml',
            urlPatterns: [/\/(?:sv\/)?event\/[^/]+\/?$/i],
            defaultCity: 'Göteborg',
            maxUrls: 300,
        },
        updateFrequency: 'every-3d',
        status: 'dead',
        notes: 'DÖD (2026-06-09): event-detaljsidor saknar parsbart datum → ~300 events defaultade till 2026-06-12T15:30 (riktiga band, fel datum, + dubbletter). Skräp gömt. Kräver datum-fix innan återaktivering.',
        discovery: { method: 'probe-sitemap', probeUrl: 'https://www.oceanen.com/sitemap.xml', date: '2026-06-09' },
    },

    // ─── BATCH 5 (2026-06-09): regionala turism/visit-sajter ─────────────
    // Probe-hit; körs + verifieras (datum-spridning + multilang) innan active.
    {
        id: 'visit-blekinge',
        hostName: 'Visit Blekinge',
        region: 'blekinge',
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://www.visitblekinge.se/sitemap.xml',
            urlPatterns: [/\/(?:sv\/)?evenemang\/[^/]+\/?$/i],
            defaultCity: 'Karlskrona',
        },
        updateFrequency: 'weekly',
        status: 'experimental',
        notes: 'Probe-venues 2026-06-09: 15 event-URLs (evenemang-mönster) — regional turism. Körd: 1/3 (liten). Spridda datum men lågt utbyte.',
        discovery: { method: 'probe-sitemap', probeUrl: 'https://www.visitblekinge.se/sitemap.xml', date: '2026-06-09' },
    },
    {
        id: 'visit-karlstad',
        hostName: 'Visit Karlstad',
        region: 'varmland',
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://www.visitkarlstad.se/sitemap.xml',
            urlPatterns: [/\/(?:sv\/)?kalender\/[^/]+\/?$/i],
            defaultCity: 'Karlstad',
        },
        updateFrequency: 'every-3d',
        status: 'experimental',
        notes: 'Probe-venues 2026-06-09: 103 event-URLs (kalender-mönster) — regional turism. Körd: 0/103 — kalender pekar på karlstad.se-arkiv (passerade datum). Kräver datum-filter.',
        discovery: { method: 'probe-sitemap', probeUrl: 'https://www.visitkarlstad.se/sitemap.xml', date: '2026-06-09' },
    },
    {
        id: 'visit-linkoping',
        hostName: 'Visit Linköping',
        region: 'ostergotland',
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://www.visitlinkoping.se/sitemap.xml',
            urlPatterns: [/\/(?:sv\/)?evenemang\/[^/]+\/?$/i],
            defaultCity: 'Linköping',
        },
        updateFrequency: 'every-3d',
        status: 'experimental',
        notes: 'Probe-venues 2026-06-09: 178 event-URLs (evenemang-mönster) — regional turism. Körd: 0/175 — mönstret fångar kategorisidor utan datum. Kräver skärpt mönster.',
        discovery: { method: 'probe-sitemap', probeUrl: 'https://www.visitlinkoping.se/sitemap.xml', date: '2026-06-09' },
    },
    {
        id: 'visit-helsingborg',
        hostName: 'Visit Helsingborg',
        region: 'helsingborg',
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://www.visithelsingborg.com/sitemap.xml',
            urlPatterns: [/\/(?:sv\/)?event\/[^/]+\/?$/i],
            defaultCity: 'Helsingborg',
            maxUrls: 250,
            // Samma plattform som helsingborg.se: JSON-LD skriver lokal tid med
            // "+00:00" ("Sofiero Novent" 12.00 stod som 13.00). 30 av 32 event en
            // timme fel mot Runt knuten 29/11 2026 (#298).
            jsonLdUtcIsLocal: true,
        },
        updateFrequency: 'every-3d',
        status: 'active',
        lastVerified: '2026-06-09',
        notes: 'Probe-venues 2026-06-09: 318 event-URLs (event-mönster) — regional turism. Verifierad: 16 sparade, 10 distinkta datum, 88% bild (rena).',
        discovery: { method: 'probe-sitemap', probeUrl: 'https://www.visithelsingborg.com/sitemap.xml', date: '2026-06-09' },
    },
    {
        id: 'destination-uppsala',
        hostName: 'Destination Uppsala',
        region: 'uppsala',
        engine: 'sitemap',
        config: {
            // 1/11: www. 301:ar till apex-domänen utan sökväg — sitemapen hämtades
            // som startsidan → 0 event sedan 10/10. Apex-domänen direkt.
            sitemapUrl: 'https://destinationuppsala.se/sitemap_index.xml',
            urlPatterns: [/\/(?:sv\/)?event\/[^/]+\/?$/i],
            urlBlacklist: [/\/en\//],
            defaultCity: 'Uppsala',
            maxUrls: 200,
        },
        updateFrequency: 'every-3d',
        status: 'active',
        lastVerified: '2026-11-01',
        notes: 'Probe-venues 2026-06-09: 1907 event-URLs (event-mönster) — regional turism. Verifierad: 24 spridda datum, 91% bild. urlBlacklist /en/ tillagd (engelska dubbletter); 22 äldre /en/-rader kan dedupas senare. '
            + '1/11: www-hosten tappade sökvägen i redirecten → apex-domän (se config).',
        discovery: { method: 'probe-sitemap', probeUrl: 'https://www.destinationuppsala.se/sitemap_index.xml', date: '2026-06-09' },
    },

    // ─── BATCH 6 (2026-06-09): mellanstora kulturhus, slott, botaniska ───
    {
        id: 'storsjoteatern',
        hostName: 'Storsjöteatern',
        region: 'jamtland',
        engine: 'sitemap',
        // 2026-07-27: rot-sitemapen är numera ett WIX-index — peka direkt på
        // event-pages-sitemap.xml (348 URLs, inkl. år av historik — fönstret
        // klipper). Detaljsidorna har JSON-LD Event MED startDate.
        config: { sitemapUrl: 'https://www.storsjoteatern.se/event-pages-sitemap.xml', urlPatterns: [/\/(?:sv\/)?events\/[^/]+\/?$/i], defaultCity: 'Östersund', maxUrls: 300 },
        updateFrequency: 'every-3d',
        status: 'experimental',
        notes: 'Probe-venues 2026-06-09: 346 event-URLs (events-mönster) — teater. Körd: 0/296 (sommarstängt, allt framåt). 2026-07-27: WIX-index → direktpekad på event-pages-sitemap.xml (348 URLs, lastmod 2026-07-16); höstsäsongen bör ge utslag nu.',
        discovery: { method: 'probe-sitemap', probeUrl: 'https://www.storsjoteatern.se/sitemap.xml', date: '2026-06-09' },
    },
    {
        id: 'teater-halland',
        hostName: 'Teater Halland',
        region: 'halland',
        engine: 'sitemap',
        config: { sitemapUrl: 'https://www.teaterhalland.se/sitemap.xml', urlPatterns: [/\/(?:sv\/)?event\/[^/]+\/?$/i], defaultCity: 'Varberg' },
        updateFrequency: 'every-3d',
        status: 'experimental',
        notes: 'Probe-venues 2026-06-09: 134 event-URLs (event-mönster) — länsteater. Körd: 0/117 (sommarstängt). Kolla i sep.',
        discovery: { method: 'probe-sitemap', probeUrl: 'https://www.teaterhalland.se/sitemap.xml', date: '2026-06-09' },
    },
    {
        id: 'kalmarsalen',
        hostName: 'Kalmarsalen',
        region: 'kalmar',
        engine: 'sitemap',
        config: { sitemapUrl: 'https://www.kalmarsalen.se/sitemap.xml', urlPatterns: [/\/(?:sv\/)?evenemang\/[^/]+\/?$/i], defaultCity: 'Kalmar' },
        updateFrequency: 'every-3d',
        status: 'experimental',
        notes: 'Probe-venues 2026-06-09: 46 event-URLs (evenemang-mönster) — konsert/kongress. Körd: 0/0 extraherade — detaljsidor utan event-struktur. Kräver annan approach.',
        discovery: { method: 'probe-sitemap', probeUrl: 'https://www.kalmarsalen.se/sitemap.xml', date: '2026-06-09' },
    },
    {
        id: 'wisby-strand',
        hostName: 'Wisby Strand',
        region: 'gotland',
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://www.wisbystrand.se/sitemap_index.xml',
            urlPatterns: [/\/(?:sv\/)?event\/[^/]+\/?$/i],
            // 1/11: sidan (645 kB) listar ALLA andra event FÖRE artikeln, så
            // fritext-skanningen tog första listkortets datum — 32 av 33 event
            // låg på 2026-11-26. Artikeln bär eventets eget datum ("Datum: 14
            // november", "den 14 november kliver …").
            detailDateSelector: 'article.js-progress-bar__article',
            defaultCity: 'Visby', defaultVenue: 'Wisby Strand',
        },
        updateFrequency: 'every-3d',
        status: 'experimental',
        lastVerified: '2026-11-01',
        // Engångssvep: kända event får artikelns datum i stället för listans.
        contentSweep: '2026-11-01',
        notes: 'Probe-venues 2026-06-09: 48 event-URLs (event-mönster) — kongress/konsert (Gotland). Körd: 0/33 (allt framåt). Kolla senare. '
            + '1/11: datumkluster (listan före artikeln) → detailDateSelector på artikeln + contentSweep.',
        discovery: { method: 'probe-sitemap', probeUrl: 'https://www.wisbystrand.se/sitemap_index.xml', date: '2026-06-09' },
    },
    {
        id: 'kulturkvarteret-kristianstad',
        hostName: 'Kulturkvarteret Kristianstad',
        region: 'skane',
        engine: 'sitemap',
        config: { sitemapUrl: 'https://www.kulturkvarteret.com/sitemap.xml', urlPatterns: [/\/(?:sv\/)?kalender\/[^/]+\/?$/i], defaultCity: 'Kristianstad' },
        updateFrequency: 'every-3d',
        status: 'active',
        lastVerified: '2026-06-09',
        notes: 'Probe-venues 2026-06-09: 59 event-URLs (kalender-mönster) — kulturhus. Verifierad: 2 sparade, spridda datum, 2/2 bild (rena). Lågt nu (säsong).',
        discovery: { method: 'probe-sitemap', probeUrl: 'https://www.kulturkvarteret.com/sitemap.xml', date: '2026-06-09' },
    },
    {
        id: 'gunnebo-slott',
        hostName: 'Gunnebo Slott',
        region: 'vastra-gotaland',
        engine: 'sitemap',
        config: { sitemapUrl: 'https://www.gunneboslott.se/sitemap.xml', urlPatterns: [/\/(?:sv\/)?kalender\/[^/]+\/?$/i], defaultCity: 'Mölndal' },
        updateFrequency: 'weekly',
        status: 'active',
        lastVerified: '2026-06-09',
        notes: 'Probe-venues 2026-06-09: 63 event-URLs (kalender-mönster) — slott (sommarprogram). Verifierad: 4 sparade, spridda datum (rena).',
        discovery: { method: 'probe-sitemap', probeUrl: 'https://www.gunneboslott.se/sitemap.xml', date: '2026-06-09' },
    },
    {
        id: 'drottningholms-slottsteater',
        hostName: 'Drottningholms Slottsteater',
        region: 'stockholm',
        engine: 'sitemap',
        config: { sitemapUrl: 'https://www.dtm.se/sitemap.xml', urlPatterns: [/\/(?:sv\/)?forestallning(?:ar)?\/[^/]+\/?$/i], defaultCity: 'Drottningholm' },
        updateFrequency: 'weekly',
        status: 'experimental',
        notes: 'Probe-venues 2026-06-09: 12 event-URLs (forestallning-mönster) — barockopera (sommar). Körd: 0/6 (säsong startar senare). Kolla i juli.',
        discovery: { method: 'probe-sitemap', probeUrl: 'https://www.dtm.se/sitemap.xml', date: '2026-06-09' },
    },
    {
        id: 'rosendals-tradgard',
        hostName: 'Rosendals Trädgård',
        region: 'stockholm',
        engine: 'sitemap',
        config: { sitemapUrl: 'https://www.rosendalstradgard.se/sitemap.xml', urlPatterns: [/\/(?:sv\/)?event\/[^/]+\/?$/i], defaultCity: 'Stockholm' },
        updateFrequency: 'weekly',
        status: 'experimental',
        notes: 'Probe-venues 2026-06-09: 6 event-URLs (event-mönster) — trädgård (sommar). Körd: 0/0 extraherade — event-URLs utan struktur.',
        discovery: { method: 'probe-sitemap', probeUrl: 'https://www.rosendalstradgard.se/sitemap.xml', date: '2026-06-09' },
    },
    {
        id: 'halmstads-teater',
        hostName: 'Halmstads Teater',
        region: 'halland',
        engine: 'sitemap',
        config: { sitemapUrl: 'https://www.halmstadsteater.se/sitemap.xml', urlPatterns: [/\/(?:sv\/)?evenemang\/[^/]+\/?$/i], defaultCity: 'Halmstad' },
        updateFrequency: 'weekly',
        status: 'experimental',
        notes: 'Probe-venues 2026-06-09: 41 event-URLs (evenemang-mönster) — teater. Körd: 0/13 (sommarstängt, cross-domain aggregator). Kolla i sep.',
        discovery: { method: 'probe-sitemap', probeUrl: 'https://www.halmstadsteater.se/sitemap.xml', date: '2026-06-09' },
    },
    {
        id: 'folk-goteborg',
        hostName: 'Folk Göteborg',
        region: 'goteborg',
        engine: 'sitemap',
        config: { sitemapUrl: 'https://www.folkgbg.se/sitemap.xml', urlPatterns: [/\/(?:sv\/)?event\/[^/]+\/?$/i], defaultCity: 'Göteborg', maxUrls: 200 },
        updateFrequency: 'every-3d',
        status: 'experimental',
        notes: 'Probe-venues 2026-06-09: 645 event-URLs (event-mönster) — livemusik. Körd: 0/0 extraherade — "event-N" template-URLs utan riktig eventdata. Sannolik återvändsgränd (men inget skräp sparades).',
        discovery: { method: 'probe-sitemap', probeUrl: 'https://www.folkgbg.se/sitemap.xml', date: '2026-06-09' },
    },
    {
        id: 'borgholm',
        hostName: 'Borgholm',
        region: 'borgholm',
        engine: 'wp-rest',
        config: {
            baseUrl: 'https://www.borgholm.com',
            variant: 'wp-v2',
            endpoint: '/wp-json/wp/v2/evenemang',
            defaultCity: 'Borgholm',
            fetchDetailPage: true,
            maxPages: 5,
        },
        updateFrequency: 'every-3d',
        status: 'experimental',
        discovery: { method: 'probe-wp', probeUrl: 'https://www.borgholm.com', date: '2026-06-11' },
        notes: 'Bulk-probe 2026-06-11: wp-v2, ~17 event upptäckta. Första vågen (lägre tröskel) — verifiera vid behov.',
        lastVerified: '2026-06-11',
    },
    {
        id: 'hassleholm',
        hostName: 'Hässleholm',
        region: 'hassleholm',
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://www.hassleholm.se/rest-api/sitemap/',
            urlPatterns: [/\/evenemang\/[a-z0-9][a-z0-9-]{2,}/i],
            defaultCity: 'Hässleholm',
            maxUrls: 200,
        },
        updateFrequency: 'every-3d',
        status: 'experimental',
        discovery: { method: 'probe-sitemap', probeUrl: 'https://www.hassleholm.se/rest-api/sitemap/', date: '2026-06-11' },
        notes: 'Bulk-probe 2026-06-11: sitemap-text, ~7 event upptäckta. Första vågen (lägre tröskel) — verifiera vid behov.',
        lastVerified: '2026-06-11',
    },
    {
        id: 'katrineholm-katrineholm',
        hostName: 'Katrineholm',
        region: 'katrineholm',
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://visitkatrineholm.se/wp-sitemap-posts-mec-events-1.xml',
            urlPatterns: [/\/events\/[a-z0-9][a-z0-9-]{2,}/i],
            defaultCity: 'Katrineholm',
            maxUrls: 200,
        },
        updateFrequency: 'every-3d',
        status: 'experimental',
        discovery: { method: 'probe-sitemap', probeUrl: 'https://visitkatrineholm.se/wp-sitemap-posts-mec-events-1.xml', date: '2026-06-11' },
        notes: 'Bulk-probe 2026-06-11: sitemap-json-ld, ~7 event upptäckta. Första vågen (lägre tröskel) — verifiera vid behov.',
        lastVerified: '2026-06-11',
    },
    {
        id: 'kiruna-kiruna',
        hostName: 'Kiruna',
        region: 'kiruna',
        engine: 'wp-rest',
        config: {
            baseUrl: 'https://visitkiruna.se',
            variant: 'wp-v2',
            endpoint: '/wp-json/wp/v2/evenemang',
            defaultCity: 'Kiruna',
            fetchDetailPage: true,
            maxPages: 5,
        },
        updateFrequency: 'every-3d',
        status: 'experimental',
        discovery: { method: 'probe-wp', probeUrl: 'https://visitkiruna.se', date: '2026-06-11' },
        notes: 'Bulk-probe 2026-06-11: wp-v2, ~20 event upptäckta. Första vågen (lägre tröskel) — verifiera vid behov.',
        lastVerified: '2026-06-11',
    },
    {
        id: 'knivsta',
        hostName: 'Knivsta',
        region: 'knivsta',
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://www.visitknivsta.se/ajde_events-sitemap.xml',
            urlPatterns: [/\/events\/[a-z0-9][a-z0-9-]{2,}/i],
            defaultCity: 'Knivsta',
            maxUrls: 200,
        },
        updateFrequency: 'every-3d',
        status: 'experimental',
        discovery: { method: 'probe-sitemap', probeUrl: 'https://www.visitknivsta.se/ajde_events-sitemap.xml', date: '2026-06-11' },
        notes: 'Bulk-probe 2026-06-11: sitemap-json-ld, ~223 event upptäckta. Första vågen (lägre tröskel) — verifiera vid behov.',
        lastVerified: '2026-06-11',
    },
    {
        id: 'nordmaling',
        hostName: 'Nordmaling',
        region: 'nordmaling',
        engine: 'sitemap',
        config: {
            // 1/11: visitnordmaling.se bytte WordPress → SiteVision; wp-sitemapen
            // är borta. Kalenderlistan är server-renderad och detaljsidans datum
            // står i rutan .lp-event-date ("2 november 2026"; #Evenemangsdatum intill är en tom platshållare).
            sitemapUrl: 'https://visitnordmaling.se/besoka-och-uppleva/evenemang/',
            isHtmlCatalog: true,
            urlPatterns: [/\/besoka-och-uppleva\/evenemang\/kalender\/\d{4}-\d{2}-\d{2}-[a-z0-9-]+/i],
            detailDateSelector: '.lp-event-date',
            // Servern skickar bara löv-certet (mellancertet Sectigo DV R36 saknas) →
            // node-fetch faller på UNABLE_TO_VERIFY_LEAF_SIGNATURE medan webbläsare
            // hämtar mellancertet själva (AIA). Puppeteer tills de lagar kedjan.
            useBrowser: true,
            defaultCity: 'Nordmaling',
            maxUrls: 60,
        },
        updateFrequency: 'every-3d',
        status: 'experimental',
        discovery: { method: 'probe-sitemap', probeUrl: 'https://visitnordmaling.se/wp-sitemap-posts-event-1.xml', date: '2026-06-11' },
        notes: 'Bulk-probe 2026-06-11: sitemap-text, ~17 event upptäckta. Första vågen (lägre tröskel) — verifiera vid behov. '
            + '1/11: ny SiteVision-sajt — html-katalog på evenemangslistan + .lp-event-date; useBrowser p.g.a. deras ofullständiga TLS-kedja.',
        lastVerified: '2026-11-01',
    },
    {
        id: 'oskarshamn',
        hostName: 'Oskarshamn',
        region: 'oskarshamn',
        // 28/11 (#300): datumet finns bara i ACF-fält i REST-svaret. Sajtens kort
        // skriver "16/12 kl. 19.00" utan år, så motorn gissade ur brödtexten: 16
        // event av 40 poster, flera på fel dag och de flesta utan klockslag.
        // acfDate läser fälten: 72 event, 50 i 30-dagarsfönstret med lokal och
        // klockslag.
        // Oskarshamn.com – evenemangskalendern (WordPress, posttyp event, ACF-fält).
        // KRÄVER MOTORÄNDRING: wp-rest läser inte datumet ur ACF (acf['aoh-date'] 'ÅÅÅÅMMDD',
        // acf['aoh-start-time'] 'HH:MM', acf['aoh-dates'] [{date,start,end}]). Utan det skannas
        // detaljsidans text, där datumrutan står som "16/12 kl. 19.00" (tolkas inte) och brödtexten
        // bär andra datum. Se out/batch2-resultat.json. acfDate nedan är ett FÖRSLAG på hur läget
        // kan heta; resten är dagens fält.
        engine: 'wp-rest',
        config: {
            baseUrl: 'https://oskarshamn.com',
            variant: 'wp-v2',
            defaultCity: 'Oskarshamn',
            pageSize: 100,
            maxPages: 2,
            acfDate: { date: 'aoh-date', time: 'aoh-start-time', endTime: 'aoh-end-time', occurrences: 'aoh-dates' },
            // Lokalen står bara på detaljsidan: rutan "Evenemangsinformation" (rad 3) och
            // kartans inbäddade `const coordinates = {"address":…,"lat":…,"lng":…}`.
            fetchDetailPage: true,
            detailDateFallback: false,
            detailPlace: {
                venue: /Evenemangsinformation<\/span>\s*<span[^>]*>[\s\S]*?<\/span>\s*<\/span>\s*<span[^>]*>([^<]+)<\/span>/,
                // Ingen address-regex: fältet är en JSON-sträng med \uXXXX-escapes ("S\u00f6dra L\u00e5nggatan").
                coords: /const coordinates = \{[^}]*?"lat":(-?\d+\.\d+),"lng":(-?\d+\.\d+)/,
            },
        },
        updateFrequency: 'every-3d',
        status: 'experimental',
        discovery: { method: 'probe-wp', probeUrl: 'https://www.oskarshamn.com', date: '2026-06-11' },
        notes: 'Bulk-probe 2026-06-11: wp-v2, ~20 event upptäckta. Första vågen (lägre tröskel) — verifiera vid behov.',
        lastVerified: '2026-11-28',
    },
    {
        id: 'pajala',
        hostName: 'Pajala',
        region: 'pajala',
        engine: 'wp-rest',
        config: {
            baseUrl: 'https://visitpajala.se',
            variant: 'tribe',
            defaultCity: 'Pajala',
            fetchDetailPage: false,
            maxPages: 4,
        },
        updateFrequency: 'every-3d',
        status: 'experimental',
        discovery: { method: 'probe-wp', probeUrl: 'https://visitpajala.se', date: '2026-06-11' },
        notes: 'Bulk-probe 2026-06-11: tribe, ~16 event upptäckta. Första vågen (lägre tröskel) — verifiera vid behov.',
        lastVerified: '2026-06-11',
    },
    {
        id: 'perstorp',
        hostName: 'Perstorp',
        region: 'perstorp',
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://www.perstorp.com/sitemap.xml',
            urlPatterns: [/\/events\/[a-z0-9][a-z0-9-]{2,}/i],
            defaultCity: 'Perstorp',
            maxUrls: 200,
        },
        updateFrequency: 'every-3d',
        status: 'dead',
        discovery: { method: 'probe-sitemap', probeUrl: 'https://www.perstorp.com/sitemap.xml', date: '2026-06-11' },
        notes: 'DEAD 2026-11-28 (#300): perstorp.com är kemikoncernen Perstorp, inte kommunen. Sidorna under /events/ är mässor världen över: 113 hittade och 0 sparade per körning sedan juni. Kommunens kalender läses av cruncho-perstorp. '
            + 'Bulk-probe 2026-06-11: sitemap-text, ~142 event upptäckta. Första vågen (lägre tröskel) — verifiera vid behov.',
        lastVerified: '2026-06-11',
    },
    {
        id: 'stockholm',
        hostName: 'Stockholm',
        region: 'stockholm',
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://visitstockholm.se/sitemap.xml',
            urlPatterns: [/\/evenemang\/[a-z0-9][a-z0-9-]{2,}/i],
            defaultCity: 'Stockholm',
            maxUrls: 200,
        },
        updateFrequency: 'every-3d',
        status: 'experimental',
        disabled: true,
        discovery: { method: 'probe-sitemap', probeUrl: 'https://visitstockholm.se/sitemap.xml', date: '2026-06-11' },
        // Tyst källa (0 event). Diagnos 2026-06-22: sajten är ombyggd till en
        // ren turist-/POI-katalog. Sitemap (1711 URL:er) saknar daterade event —
        // /evenemang/ finns inte längre, innehållet ligger under /o/ (restauranger,
        // barer, sevärdheter, evergreen-artiklar). 0 av 1711 matchar urlPatterns.
        // Ingen daterad evenemangsfeed kvar att skrapa → inte en selektor-fix.
        notes: 'AVSTÄNGD 9/9 2026. visitstockholm.se är ombyggd till POI-katalog utan '
            + 'daterade event. Kalendern finns på visitstockholm.COM/events/ men listas INTE '
            + 'i deras sitemap (4 av 2056 URLer rör /events/, alla sektionssidor) och '
            + 'detaljsidornas JSON-LD bär bara en Organization-nod — det hade krävt '
            + 'katalogskrapning plus textdatum. Marginalnyttan är låg: Stockholm har landets '
            + 'rikaste utbud redan, och de ~28 posterna är mest långkörande utställningar '
            + 'vi får via andra källor.',
        lastVerified: '2026-09-09',
    },
    {
        id: 'trosa',
        hostName: 'Trosa',
        region: 'trosa',
        engine: 'wp-rest',
        config: {
            baseUrl: 'https://www.trosa.com',
            variant: 'tribe',
            defaultCity: 'Trosa',
            fetchDetailPage: false,
            maxPages: 4,
        },
        updateFrequency: 'every-3d',
        // Fönstret vidgat 3/9 2026: dry-run visade +98 event mellan 30 och 180
        // dagar fram som 30-dagarsfiltret slängde (småortssvepet).
        windowDays: 180,
        status: 'experimental',
        discovery: { method: 'probe-wp', probeUrl: 'https://www.trosa.com', date: '2026-06-11' },
        notes: 'Bulk-probe 2026-06-11: tribe, ~445 event upptäckta. Första vågen (lägre tröskel) — verifiera vid behov.',
        lastVerified: '2026-06-11',
    },
    {
        id: 'vaxholm-vaxholm',
        hostName: 'Vaxholm',
        region: 'vaxholm',
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://www.destinationvaxholm.se/sitemap.xml',
            urlPatterns: [/\/events\/[a-z0-9][a-z0-9-]{2,}/i],
            defaultCity: 'Vaxholm',
            maxUrls: 200,
        },
        updateFrequency: 'every-3d',
        status: 'experimental',
        discovery: { method: 'probe-sitemap', probeUrl: 'https://www.destinationvaxholm.se/sitemap.xml', date: '2026-06-11' },
        notes: 'Bulk-probe 2026-06-11: sitemap-json-ld, ~143 event upptäckta. Första vågen (lägre tröskel) — verifiera vid behov.',
        lastVerified: '2026-06-11',
    },
    {
        id: 'vilhelmina',
        hostName: 'Vilhelmina',
        region: 'vilhelmina',
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://visitvilhelmina.com/evenemang-sitemap.xml',
            urlPatterns: [/\/evenemang\/[a-z0-9][a-z0-9-]{2,}/i],
            defaultCity: 'Vilhelmina',
            maxUrls: 200,
        },
        updateFrequency: 'every-3d',
        status: 'experimental',
        discovery: { method: 'probe-sitemap', probeUrl: 'https://visitvilhelmina.com/evenemang-sitemap.xml', date: '2026-06-11' },
        notes: 'Bulk-probe 2026-06-11: sitemap-text, ~76 event upptäckta. Första vågen (lägre tröskel) — verifiera vid behov.',
        lastVerified: '2026-06-11',
    },
    {
        id: 'vimmerby',
        hostName: 'Vimmerby',
        region: 'vimmerby',
        engine: 'wp-rest',
        config: {
            baseUrl: 'https://www.vimmerby.com',
            variant: 'tribe',
            defaultCity: 'Vimmerby',
            fetchDetailPage: false,
            maxPages: 4,
        },
        updateFrequency: 'every-3d',
        // Fönstret vidgat 3/9 2026: dry-run visade +82 event mellan 30 och 180
        // dagar fram som 30-dagarsfiltret slängde (småortssvepet).
        windowDays: 180,
        status: 'experimental',
        discovery: { method: 'probe-wp', probeUrl: 'https://www.vimmerby.com', date: '2026-06-11' },
        notes: 'Bulk-probe 2026-06-11: tribe, ~725 event upptäckta. Första vågen (lägre tröskel) — verifiera vid behov.',
        lastVerified: '2026-06-11',
    },
    {
        id: 'vastervik',
        hostName: 'Västervik',
        region: 'vastervik',
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://www.vastervik.com/vvikcom_event-sitemap.xml',
            urlPatterns: [/\/evenemang\/[a-z0-9][a-z0-9-]{2,}/i],
            defaultCity: 'Västervik',
            maxUrls: 200,
            // Informationsrutans adressrad (14/11 2026):
            //   <li class="location-info-holder"><strong>Adress: </strong>
            //   <span>Västerviksvägen 4B, 59430 Gamleby</span></li>
            // Lokalnamnet ("Plats:") lästes redan, men utan adressen föll
            // namn som Nominatim inte känner till stadens mittpunkt, och
            // postorten (t.ex. Gamleby) gick förlorad.
            // OBS kartans lat/lng i sidans skript (57.756084, 16.634746) är
            // samma på varje sida: kartans startläge, ingen plats.
            detailPlaceRegex: {
                address: /<strong>\s*Adress:\s*<\/strong>\s*<span>\s*([^<]+?)\s*<\/span>/,
            },
        },
        // Läker de kända eventen efter platsfixen 14/11.
        contentSweep: '2026-11-14',
        updateFrequency: 'every-3d',
        // Fönstret vidgat 3/9 2026: dry-run visade +36 event mellan 30 och 180
        // dagar fram som 30-dagarsfiltret slängde (småortssvepet).
        windowDays: 180,
        status: 'experimental',
        discovery: { method: 'probe-sitemap', probeUrl: 'https://www.vastervik.com/vvikcom_event-sitemap.xml', date: '2026-06-11' },
        notes: 'Bulk-probe 2026-06-11: sitemap-text, ~185 event upptäckta. Första vågen (lägre tröskel) — verifiera vid behov.',
        lastVerified: '2026-06-11',
    },
    {
        id: 'alvsbyn',
        hostName: 'Älvsbyn',
        region: 'alvsbyn',
        engine: 'wp-rest',
        config: {
            baseUrl: 'https://visitalvsbyn.se',
            variant: 'wp-v2',
            endpoint: '/wp-json/wp/v2/events',
            defaultCity: 'Älvsbyn',
            fetchDetailPage: true,
            maxPages: 5,
        },
        updateFrequency: 'every-3d',
        status: 'experimental',
        discovery: { method: 'probe-wp', probeUrl: 'https://visitalvsbyn.se', date: '2026-06-11' },
        notes: 'Bulk-probe 2026-06-11: wp-v2, ~20 event upptäckta. Första vågen (lägre tröskel) — verifiera vid behov.',
        lastVerified: '2026-06-11',
    },
    {
        id: 'visit-sormland',
        hostName: 'Visit Sörmland',
        region: 'sormland',
        engine: 'wp-rest',
        config: {
            baseUrl: 'https://visitsormland.se',
            variant: 'tribe',
            defaultCity: 'Visit Sörmland',
            fetchDetailPage: false,
            maxPages: 4,
        },
        updateFrequency: 'every-3d',
        status: 'experimental',
        discovery: { method: 'probe-wp', probeUrl: 'https://visitsormland.se', date: '2026-06-11' },
        notes: 'Bulk-probe 2026-06-11: tribe, ~48 event upptäckta. Första vågen (lägre tröskel) — verifiera vid behov.',
        lastVerified: '2026-06-11',
    },
    {
        id: 'hembygdsforeningen-i-ransater',
        hostName: 'Hembygdsföreningen i Ransäter',
        region: 'hembygd',
        engine: 'wp-rest',
        config: {
            baseUrl: 'http://www.ransater.com',
            variant: 'wp-v2',
            defaultCity: 'Hembygdsföreningen i Ransäter',
            fetchDetailPage: true,
            maxPages: 5,
            endpoint: '/wp-json/wp/v2/evenemang',
        },
        updateFrequency: 'weekly',
        status: 'experimental',
        discovery: { method: 'probe-wp', probeUrl: 'http://www.ransater.com', date: '2026-06-11' },
        notes: 'Bulk-probe 2026-06-11: wp-v2, ~9 event upptäckta. Medlemslista-runda (lägre tröskel ≥3).',
        lastVerified: '2026-06-11',
    },
    {
        id: 'wermlandska-sallskapet-i-stockholm',
        hostName: 'Wermländska Sällskapet i Stockholm',
        region: 'hembygd',
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://www.wermlandskasallskapet.se/sitemap.xml',
            urlPatterns: [/\/evenemang\/[a-z0-9][a-z0-9-]{2,}/i],
            defaultCity: 'Wermländska Sällskapet i Stockholm',
            maxUrls: 200,
        },
        updateFrequency: 'weekly',
        status: 'experimental',
        discovery: { method: 'probe-sitemap', probeUrl: 'https://www.wermlandskasallskapet.se/sitemap.xml', date: '2026-06-11' },
        notes: 'Bulk-probe 2026-06-11: sitemap-json-ld, ~21 event upptäckta. Medlemslista-runda (lägre tröskel ≥3).',
        lastVerified: '2026-06-11',
    },
    {
        id: 'ortraskbygdens-intresse-och-hembygdsfor',
        hostName: 'Örträskbygdens intresse- och hembygdsför',
        region: 'hembygd',
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://ortrask.se/post-sitemap.xml',
            urlPatterns: [/\/evenemang\/[a-z0-9][a-z0-9-]{2,}/i],
            defaultCity: 'Örträskbygdens intresse- och hembygdsför',
            maxUrls: 200,
        },
        updateFrequency: 'weekly',
        status: 'experimental',
        discovery: { method: 'probe-sitemap', probeUrl: 'https://ortrask.se/post-sitemap.xml', date: '2026-06-11' },
        notes: 'Bulk-probe 2026-06-11: sitemap-text, ~4 event upptäckta. Medlemslista-runda (lägre tröskel ≥3).',
        lastVerified: '2026-06-11',
    },
    {
        id: 'hultsfreds-hembygdsforening',
        hostName: 'Hultsfreds Hembygdsförening',
        region: 'hembygd',
        engine: 'wp-rest',
        config: {
            baseUrl: 'https://www.hembygdhultsfred.se',
            variant: 'tribe',
            defaultCity: 'Hultsfreds Hembygdsförening',
            fetchDetailPage: false,
            maxPages: 4,
        },
        updateFrequency: 'weekly',
        status: 'experimental',
        discovery: { method: 'probe-wp', probeUrl: 'https://www.hembygdhultsfred.se', date: '2026-06-11' },
        notes: 'Bulk-probe 2026-06-11: tribe, ~29 event upptäckta. Medlemslista-runda (lägre tröskel ≥3).',
        lastVerified: '2026-06-11',
    },
    {
        id: 'rumskulla-hembygdsforening',
        hostName: 'Rumskulla Hembygdsförening',
        region: 'hembygd',
        engine: 'wp-rest',
        config: {
            baseUrl: 'http://www.rumskulla.se',
            variant: 'tribe',
            defaultCity: 'Rumskulla Hembygdsförening',
            fetchDetailPage: false,
            maxPages: 4,
        },
        updateFrequency: 'weekly',
        status: 'experimental',
        discovery: { method: 'probe-wp', probeUrl: 'http://www.rumskulla.se', date: '2026-06-11' },
        notes: 'Bulk-probe 2026-06-11: tribe, ~3 event upptäckta. Medlemslista-runda (lägre tröskel ≥3).',
        lastVerified: '2026-06-11',
    },
    {
        id: 'femsjo-hembygdsforening',
        hostName: 'Femsjö Hembygdsförening',
        region: 'hembygd',
        engine: 'wp-rest',
        config: {
            baseUrl: 'https://femsjo.com',
            variant: 'tribe',
            defaultCity: 'Femsjö Hembygdsförening',
            fetchDetailPage: false,
            maxPages: 4,
        },
        updateFrequency: 'weekly',
        status: 'experimental',
        discovery: { method: 'probe-wp', probeUrl: 'https://femsjo.com', date: '2026-06-11' },
        notes: 'Bulk-probe 2026-06-11: tribe, ~8 event upptäckta. Medlemslista-runda (lägre tröskel ≥3).',
        lastVerified: '2026-06-11',
    },
    {
        id: 'floda-hembygdsforening',
        hostName: 'Floda Hembygdsförening',
        region: 'hembygd',
        engine: 'wp-rest',
        config: {
            baseUrl: 'http://www.flodahembygd.se',
            variant: 'tribe',
            defaultCity: 'Floda Hembygdsförening',
            fetchDetailPage: false,
            maxPages: 4,
        },
        updateFrequency: 'weekly',
        status: 'experimental',
        discovery: { method: 'probe-wp', probeUrl: 'http://www.flodahembygd.se', date: '2026-06-11' },
        notes: 'Bulk-probe 2026-06-11: tribe, ~8 event upptäckta. Medlemslista-runda (lägre tröskel ≥3).',
        lastVerified: '2026-06-11',
    },
    {
        id: 'sollero-hembygdsforening',
        hostName: 'Sollerö Hembygdsförening',
        region: 'hembygd',
        engine: 'wp-rest',
        config: {
            baseUrl: 'https://www.sollero-hembygd.se',
            variant: 'tribe',
            defaultCity: 'Sollerö Hembygdsförening',
            fetchDetailPage: false,
            maxPages: 4,
        },
        updateFrequency: 'weekly',
        status: 'experimental',
        discovery: { method: 'probe-wp', probeUrl: 'https://www.sollero-hembygd.se', date: '2026-06-11' },
        notes: 'Bulk-probe 2026-06-11: tribe, ~4 event upptäckta. Medlemslista-runda (lägre tröskel ≥3).',
        lastVerified: '2026-06-11',
    },
    {
        id: 'engso-hembygds-och-intresseforening',
        hostName: 'Engsö Hembygds och Intresseförening',
        region: 'hembygd',
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://engsohembygdsforening.se/post-sitemap.xml',
            urlPatterns: [/\/evenemang\/[a-z0-9][a-z0-9-]{2,}/i],
            defaultCity: 'Engsö Hembygds och Intresseförening',
            maxUrls: 200,
        },
        updateFrequency: 'weekly',
        status: 'experimental',
        discovery: { method: 'probe-sitemap', probeUrl: 'https://engsohembygdsforening.se/post-sitemap.xml', date: '2026-06-11' },
        notes: 'Bulk-probe 2026-06-11: sitemap-text, ~3 event upptäckta. Medlemslista-runda (lägre tröskel ≥3).',
        lastVerified: '2026-06-11',
    },
    {
        id: 'elin-sundbergs-vanforening',
        hostName: 'Elin Sundbergs vänförening',
        region: 'hembygd',
        engine: 'wp-rest',
        config: {
            baseUrl: 'https://elinsundberg.se',
            variant: 'tribe',
            defaultCity: 'Elin Sundbergs vänförening',
            fetchDetailPage: false,
            maxPages: 4,
        },
        updateFrequency: 'weekly',
        status: 'experimental',
        discovery: { method: 'probe-wp', probeUrl: 'https://elinsundberg.se', date: '2026-06-11' },
        notes: 'Bulk-probe 2026-06-11: tribe, ~24 event upptäckta. Medlemslista-runda (lägre tröskel ≥3).',
        lastVerified: '2026-06-11',
    },
    {
        id: 'tjorns-hembygdsforening',
        hostName: 'Tjörns Hembygdsförening',
        region: 'hembygd',
        engine: 'wp-rest',
        config: {
            baseUrl: 'http://www.tjornshembygdsforening.se',
            variant: 'wp-v2',
            defaultCity: 'Tjörns Hembygdsförening',
            fetchDetailPage: true,
            maxPages: 5,
            endpoint: '/wp-json/wp/v2/tribe_events',
        },
        updateFrequency: 'weekly',
        status: 'experimental',
        discovery: { method: 'probe-wp', probeUrl: 'http://www.tjornshembygdsforening.se', date: '2026-06-11' },
        notes: 'Bulk-probe 2026-06-11: wp-v2, ~5 event upptäckta. Medlemslista-runda (lägre tröskel ≥3).',
        lastVerified: '2026-06-11',
    },
    {
        id: 'husabyortens-hembygdsforening',
        hostName: 'Husabyortens Hembygdsförening',
        region: 'hembygd',
        engine: 'wp-rest',
        config: {
            baseUrl: 'http://husabyhembygd.se',
            variant: 'tribe',
            defaultCity: 'Husabyortens Hembygdsförening',
            fetchDetailPage: false,
            maxPages: 4,
        },
        updateFrequency: 'weekly',
        status: 'experimental',
        discovery: { method: 'probe-wp', probeUrl: 'http://husabyhembygd.se', date: '2026-06-11' },
        notes: 'Bulk-probe 2026-06-11: tribe, ~5 event upptäckta. Medlemslista-runda (lägre tröskel ≥3).',
        lastVerified: '2026-06-11',
    },
    {
        id: 'kinnekulle-hembygdsforening',
        hostName: 'Kinnekulle Hembygdsförening',
        region: 'hembygd',
        engine: 'wp-rest',
        config: {
            baseUrl: 'https://kinnekullehembygd.se',
            variant: 'tribe',
            defaultCity: 'Kinnekulle Hembygdsförening',
            fetchDetailPage: false,
            maxPages: 4,
        },
        updateFrequency: 'weekly',
        status: 'experimental',
        discovery: { method: 'probe-wp', probeUrl: 'https://kinnekullehembygd.se', date: '2026-06-11' },
        notes: 'Bulk-probe 2026-06-11: tribe, ~6 event upptäckta. Medlemslista-runda (lägre tröskel ≥3).',
        lastVerified: '2026-06-11',
    },
    {
        id: 'blase-kalkbruksmuseum',
        hostName: 'Bläse kalkbruksmuseum',
        region: 'hembygd',
        engine: 'wp-rest',
        config: {
            baseUrl: 'http://blase.se',
            variant: 'wp-v2',
            defaultCity: 'Bläse kalkbruksmuseum',
            fetchDetailPage: true,
            maxPages: 5,
            endpoint: '/wp-json/wp/v2/evenemang',
        },
        updateFrequency: 'weekly',
        status: 'experimental',
        discovery: { method: 'probe-wp', probeUrl: 'http://blase.se', date: '2026-06-11' },
        notes: 'Bulk-probe 2026-06-11: wp-v2, ~5 event upptäckta. Medlemslista-runda (lägre tröskel ≥3).',
        lastVerified: '2026-06-11',
    },
    {
        id: 'gotska-sandons-hembygdsforening',
        hostName: 'Gotska Sandöns Hembygdsförening',
        region: 'hembygd',
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://www.gsh.nu/wp-sitemap-posts-post-1.xml',
            urlPatterns: [/\/evenemang\/[a-z0-9][a-z0-9-]{2,}/i],
            defaultCity: 'Gotska Sandöns Hembygdsförening',
            maxUrls: 200,
        },
        updateFrequency: 'weekly',
        status: 'experimental',
        discovery: { method: 'probe-sitemap', probeUrl: 'https://www.gsh.nu/wp-sitemap-posts-post-1.xml', date: '2026-06-11' },
        notes: 'Bulk-probe 2026-06-11: sitemap-text, ~4 event upptäckta. Medlemslista-runda (lägre tröskel ≥3).',
        lastVerified: '2026-06-11',
    },
    {
        id: 'huddinge-hembygdsforening',
        hostName: 'Huddinge Hembygdsförening',
        region: 'hembygd',
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://www.hembygdhuddinge.se/wp-sitemap-posts-tribe_events-1.xml',
            urlPatterns: [/\/event\/[a-z0-9][a-z0-9-]{2,}/i],
            defaultCity: 'Huddinge Hembygdsförening',
            maxUrls: 200,
        },
        updateFrequency: 'weekly',
        status: 'experimental',
        discovery: { method: 'probe-sitemap', probeUrl: 'https://www.hembygdhuddinge.se/wp-sitemap-posts-tribe_events-1.xml', date: '2026-06-11' },
        notes: 'Bulk-probe 2026-06-11: sitemap-json-ld, ~3 event upptäckta. Medlemslista-runda (lägre tröskel ≥3).',
        lastVerified: '2026-06-11',
    },
    {
        id: 'stiftelsen-storholmen-norden',
        hostName: 'Stiftelsen Storholmen Norden',
        region: 'hembygd',
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://www.storholmen.org/post-sitemap.xml',
            urlPatterns: [/\/evenemang\/[a-z0-9][a-z0-9-]{2,}/i],
            defaultCity: 'Stiftelsen Storholmen Norden',
            maxUrls: 200,
        },
        updateFrequency: 'weekly',
        status: 'experimental',
        discovery: { method: 'probe-sitemap', probeUrl: 'https://www.storholmen.org/post-sitemap.xml', date: '2026-06-11' },
        notes: 'Bulk-probe 2026-06-11: sitemap-text, ~14 event upptäckta. Medlemslista-runda (lägre tröskel ≥3).',
        lastVerified: '2026-06-11',
    },
    {
        id: 'bjorndammens-masugn',
        hostName: 'Björndammens Masugn',
        region: 'hembygd',
        engine: 'wp-rest',
        config: {
            baseUrl: 'http://bjorndammensmasugn.se',
            variant: 'tribe',
            defaultCity: 'Björndammens Masugn',
            fetchDetailPage: false,
            maxPages: 4,
        },
        updateFrequency: 'weekly',
        status: 'experimental',
        discovery: { method: 'probe-wp', probeUrl: 'http://bjorndammensmasugn.se', date: '2026-06-11' },
        notes: 'Bulk-probe 2026-06-11: tribe, ~6 event upptäckta. Medlemslista-runda (lägre tröskel ≥3).',
        lastVerified: '2026-06-11',
    },

    // ─── NÄTVERK (paraply-API:er — EN källa = hela nätverket) ────────────────
    // Engines bor i src/scrapers/<id>.ts. hostName nedan är fallback;
    // engines sätter per-event-värd (församling/klubb/krets/förening).
    {
        id: 'hembygd',
        hostName: 'Hembygdsförbundet',
        region: 'national',
        engine: 'hembygd',
        config: {},   // config.maxSites för smoke-test
        windowDays: 180,
        updateFrequency: 'daily',
        status: 'active',
        expectedMinEvents: 200,
        notes: 'Hela Hembygdsförbundet (~1988 föreningar) via plattforms-API. ' +
            'Discovery: /api/siteSearch/GetAllSites → per-region childSites → /api/<siteId>/activities.',
        lastVerified: '2026-06-11',
    },
    {
        id: 'svenska-kyrkan',
        hostName: 'Svenska kyrkan',
        region: 'national',
        engine: 'svenskakyrkan',
        config: {},
        // 30d-fönster (default). Volymen följer kyrkoåret: 9 249 filtrerade i juni,
        // 21 491 i advent (28/11: 852 sidor, 42 577 skannade). Sidtaket i motorn
        // kapade fönstret vid 9 december tills #299; nu varnar motorn om den inte
        // når listans slut.
        updateFrequency: 'daily',
        // Engångssvep 13/10: ~520 kända event låg på null-ön (Nominatim-fel vid
        // sparandet) — refresh geokodar om dem, med tätortsgolvet som reserv.
        contentSweep: '2026-10-13',
        status: 'active',
        expectedMinEvents: 500,
        // Första importen efter filtret är ~9 250 — taket släpper igenom den men
        // stoppar en ny ofiltrerad flod (~19 700). Sänk till ~3000 efter importen.
        maxSavedPerRun: 12000,
        discovery: {
            method: 'manual',
            probeUrl: 'https://svk-apim-prod.azure-api.net/calendar/v1/event/search/',
            date: '2026-06-11',
            notes: 'Subscription-key hittad i /kalender-sidans XHR (Chromium-UA krävs mot svenskakyrkan.se).',
        },
        notes: 'ETT nationellt endpoint för alla församlingar. owner.type=Utlandet (SKUT) filtreras bort. Inga bilder i API:t. ' +
            'HÅRT FILTER sedan 2026-06-11 (incident: ofiltrerat = ~19 700/30d, mest gudstjänster/ceremonier): ' +
            'eventType gudstjanstOchMassa + stodOchOmsorg bort, online-only bort, öppettidsnotiser bort — se isPublicSvkEvent. ' +
            'Filtrerad volym uppmätt 2026-06-11: 9 249/30d (53 % bort). Nästa ratt om det är för mycket: släpp motasOchUmgas.',
        lastVerified: '2026-06-11',
    },
    {
        id: 'bio-rio',
        hostName: 'Bio Rio',
        region: 'stockholm',
        engine: 'json-ld',
        config: {
            // Startsidan bär de närmaste dagarnas visningar som ScreeningEvent
            // med en boknings-URL per visning; daglig körning fångar varje dag.
            urls: ['https://www.biorio.se/sv'],
            userAgent: 'VadKul/1.0 (+https://vadkul.se)',
        },
        updateFrequency: 'daily',
        status: 'experimental',
        discovery: {
            method: 'manual',
            probeUrl: 'https://www.biorio.se/sv',
            date: '2026-11-15',
            rawEventCount: 20,
            notes: 'Happymaps Stockholmslista 15/11: Bio Rio 48 visningar på två veckor, vi 0.',
        },
        notes: 'Kvartersbio på Hornstull. Kalendersidan (/sv/kalender) bär ingen JSON-LD — startsidan gör.',
        lastVerified: '2026-11-15',
    },
    {
        id: 'sensus',
        hostName: 'Sensus',
        region: 'national',
        engine: 'sitemap',
        config: {
            // robots.txt stänger /wt/api/ — sajtkartan och sidorna är öppna.
            sitemapUrl: 'https://www.sensus.se/wt/sitemap.xml',
            urlPatterns: [/^https:\/\/www\.sensus\.se\/kurser-och-evenemang\/[a-z0-9-]+-\d+\/?$/],
            // Kurser och evenemang delar adress; bara evenemangen har fältet "Datum".
            detailRequire: />Datum<\/h2>/,
            // Faktarutans kartlänk: "?q=Sankt Lars kyrka,Sankt Larsgatan,58224 LINKÖPING".
            detailPlaceRegex: {
                venue: /maps\.google\.com\/\?q=([^,"]+),[^"]*\d{3}\s?\d{2}/,
                address: /maps\.google\.com\/\?q=[^,"]+,([^"]+)"/,
            },
            userAgent: 'VadKul/1.0 (+https://vadkul.se)',
            maxUrls: 900,
        },
        windowDays: 60,
        updateFrequency: 'every-3d',
        status: 'experimental',
        discovery: {
            method: 'manual',
            probeUrl: 'https://www.sensus.se/wt/sitemap.xml',
            date: '2026-11-15',
            notes: 'Sajtkartan har ~750 sidor under /kurser-och-evenemang/; evenemangen känns igen på faktarutans "Datum".',
        },
        notes: 'Studieförbundet Sensus: konserter, föreläsningar, samtal i hela landet. Saknades helt mot Happymap (oktobermätningen).',
        lastVerified: '2026-11-15',
    },
    {
        id: 'nationsguiden',
        hostName: 'Nationsguiden',
        region: 'uppsala',
        engine: 'nationsguiden',
        config: {},
        windowDays: 30,
        updateFrequency: 'daily',
        status: 'experimental',
        expectedMinEvents: 150,
        discovery: {
            method: 'manual',
            probeUrl: 'https://www.nationsguiden.se/wp-admin/admin-ajax.php',
            date: '2026-11-15',
            rawEventCount: 50,
            notes: 'Temats eget anrop di_filter_events, en dag per anrop. Nonce ur startsidans DI_FILTER_EVENTS.',
        },
        notes: 'Uppsalas tretton nationer (pubar, klubbar, gasker, brunch, kultur, sport). Jämförelsen mot Happymap 14/11: förklarar större delen av Uppsalagapet. Studieplatser, mottagningstider, lunch och frukost hoppas.',
        lastVerified: '2026-11-15',
    },
    {
        id: 'naturskyddsforeningen',
        hostName: 'Naturskyddsföreningen',
        region: 'national',
        engine: 'naturskyddsforeningen',
        config: {},
        windowDays: 180,
        updateFrequency: 'daily',
        status: 'active',
        expectedMinEvents: 100,
        discovery: {
            method: 'manual',
            probeUrl: 'https://admin.naturskyddsforeningen.se/graphql',
            date: '2026-06-11',
            notes: 'Öppet GraphQL (searchContent context:"calendar"). Koordinater + bild i payloaden.',
        },
        notes: 'Alla kretsar via nationellt GraphQL. ISO-datum ur URL-slugen (dateString kan vara intervall).',
        lastVerified: '2026-06-11',
    },
    {
        id: 'rotary',
        hostName: 'Rotary',
        region: 'national',
        engine: 'rotary',
        config: { districts: ['2325', '2335', '2355', '2365', '2395', '2405'] },
        windowDays: 180,   // klubb-event är glesa; distrikten publicerar långt fram
        updateFrequency: 'daily',
        // Ägarbeslut 2026-09-04 (community-kritik: "blandar evenemang för
        // allmänheten med slutna sällskap"): Rotarys klubbmöten är lunchmöten
        // för medlemmar, inte publika event. Dold; run-daily gömmer befintliga
        // clubrunner-rader nattligt (hide-source --url-like=clubrunner.ca).
        status: 'dead',
        expectedMinEvents: 50,
        discovery: {
            method: 'manual',
            probeUrl: 'https://rotary2325.se/<siteId>/Event/GetDistrictEvents',
            date: '2026-06-11',
            notes: 'ClubRunner per distrikt; siteId runtime-upptäcks från /events. US-datumformat "MMM d, yyyy" KRÄVS (ISO ger 0).',
        },
        notes: '6 distrikt, bara 3 exponerar endpointen (övriga widget-iframes). ~370 event/180d. Dold 2026-09-04 (ägarbeslut): slutna klubbmöten, inte publika event.',
        lastVerified: '2026-09-04',
    },
    {
        id: 'pro',
        hostName: 'PRO',
        region: 'national',
        engine: 'pro',
        config: {},   // config.maxSites för smoke-test
        windowDays: 60,
        updateFrequency: 'daily',
        status: 'active',
        expectedMinEvents: 200,
        discovery: {
            method: 'manual',
            probeUrl: 'https://pro.se/appresource/4.<pageId>/12.4d4eef20190100e8b7a784c7/activities',
            date: '2026-06-11',
            notes: 'SiteVision WebApp-portlet (id konstant över alla föreningar — delad mall). ' +
                'JSESSIONID från valfri sida räcker; pageId per förening ur HTML (pageId: \'4.<hex>\').',
        },
        notes: '~970 föreningar via sitemapindex.xml (gzippade sitemaps) → vara-aktiviteter-sidor. ' +
            'Datum+tid direkt i API-svaret. Serie-dedup i engine (veckoåterkommande Boule/gympa → ' +
            'första tillfället per förening+namn). Geocoding: location.name → kommun-slug ur URL.',
        lastVerified: '2026-06-11',
    },
    {
        id: 'korpen',
        hostName: 'Korpen',
        region: 'national',
        engine: 'korpen',
        config: {},   // config.maxAssociations för smoke-test
        updateFrequency: 'every-3d',
        status: 'active',
        expectedMinEvents: 100,
        maxSavedPerRun: 2500,
        discovery: {
            method: 'manual',
            probeUrl: 'https://korpenlund.zoezi.se/api/public/workout/get/all?fromDate=2026-06-12&toDate=2026-07-12',
            date: '2026-06-12',
            rediscoverCommand: 'curl -s "https://www.korpen.se/foreningar/" | grep -oE \'href="/[a-z0-9-]+"\'',
            notes: 'Katalogen korpen.se/foreningar/ är statisk SSR — slug = Zoezi-subdomän (1:1). ' +
                '~102/136 slugs har live Zoezi-instans. Inget centralt Zoezi-register finns.',
        },
        fieldMap: {
            title: 'workouts[].extra_title (fallback workoutType.name)',
            startDate: 'workouts[].startTime ("YYYY-MM-DD HH:mm:ss" lokal väggtid)',
            venueName: 'workouts[].resources[resourceType=location].lastname',
            city: 'workouts[].resources[].city (ibland VERSALER)',
            coords: 'workouts[].resources[].position — STRÄNG "lat,lng", LATITUD FÖRST',
            other: { status: 'workouts[].status — filtrera "Cancelled"' },
        },
        sampleEventUrl: 'https://korpenlund.zoezi.se/schema',
        notes: 'Motionspass i hela landet (småorts-täckning: Orsa, Vadstena, Sveg, Haparanda …). ' +
            'Datum MÅSTE vara YYYY-MM-DD med bindestreck — fel format ger HTTP 200 med TOM lista. ' +
            'Serie-dedup i engine (veckopass → första tillfället per förening+namn). ' +
            'Pris/bild opålitliga i publika endpointet — utelämnas. Tomma instanser är normalt ' +
            '(säsongsvila) — behåll och låt dem vakna.',
        troubleshooting: [
            'Tom workouts-lista överallt? Kolla datumformatet (bindestreck!) före allt annat.',
            'korpen.se/sitemap.xml ger ASP.NET 500 — använd /foreningar/-HTML:en för enumeration.',
        ],
        lastVerified: '2026-06-12',
    },
    {
        id: 'riksteatern',
        hostName: 'Riksteatern',
        region: 'national',
        engine: 'riksteatern',
        config: {},
        updateFrequency: 'every-3d',
        status: 'active',
        expectedMinEvents: 10,
        discovery: {
            method: 'manual',
            probeUrl: 'https://www.riksteatern.se/api/performance/filter/all?onlyNationalProductions=false&showSubscribedPerformances=false&startDate=2026-06-12&endDate=2026-07-12&page=1&itemsPerPage=2000',
            date: '2026-06-12',
            notes: 'Öppet JSON-API hittat i performances.service.es5.js (AngularJS-bundle). ' +
                'itemsPerPage ignoreras — page=1 ger ALLT i datumfönstret, page=2 är tom.',
        },
        fieldMap: {
            title: 'title', startDate: 'date (ISO8601 — använd ALDRIG day/month/year, month är svensk text)',
            venueName: 'locationInfo ("Gräsplanen bakom Flora Biografteater, Sjöbo")',
            city: 'municipality', organizer: 'orgName (lokalföreningen)', imageUrl: 'imageUrl (relativ)',
            other: { dubbletter: 'isCrossReference=true skippas', url: 'produktions-URL — unikgörs med #YYYY-MM-DD' },
        },
        sampleEventUrl: 'https://www.riksteatern.se/forening/fars-riksteaterforening/bravissimo/',
        notes: '~220 lokala riksteaterföreningar, ETT anrop för hela rikskalendern (854 tillfällen/12 mån; ' +
            'sommaren är lågsäsong ~35/30d). Scenkonst i småorter. Inga koordinater — geokodning via ' +
            'locationInfo+kommun. scenkonstportalen är B2B-Blazor — ingen publik data, skippa den.',
        lastVerified: '2026-06-12',
    },
    {
        id: 'bibliotek',
        hostName: 'Biblioteken',
        region: 'national',
        engine: 'bibliotek',
        config: {},   // config.tenantIds=['uppsala'] för smoke-test
        updateFrequency: 'every-3d',
        // Engångssvep: event utan location i API:t får filialen ur titel/"Plats:"-rad.
        contentSweep: '2026-10-13',
        status: 'active',
        expectedMinEvents: 300,
        maxSavedPerRun: 3000,
        discovery: {
            method: 'manual',
            probeUrl: 'https://api.axiell.com/event/api/customers/5de8fb519cf47722f2bb9871/search?queryString=*&size=2',
            date: '2026-06-12',
            notes: 'Axiell Arena Nova — ETT delat auth-fritt API för alla tenants (api.axiell.com/event/api). ' +
                'Kontraktet hittat i calendar-impl.service.js. API-roten är 401 men per-tenant-sök öppet. ' +
                'Nya tenants: hämta sajtens HTML → scopeGroupId via regex return"(\\d{4,})" → ' +
                'GET <sajt>/api/jsonws/arenacalendar.calendar/get-calendar-config/group-id/<id> → customerId. ' +
                'Kandidatlista: axiell.com/se/bibliotek-med-arena-nova/ + bibliotek.<kommun>.se-mönstret.',
        },
        fieldMap: {
            title: 'hits[].event.title', startDate: 'event.startDate (ISO UTC)',
            venueName: 'event.location.value (FILIALEN — konsortier har 18–27 filialer per tenant)',
            description: 'event.description (HTML — strippas)', imageUrl: 'event.images[primaryImage].imageUrl',
            other: { status: 'PUBLISHED filtreras i query', audience: 'event.targetAudiences[].value' },
        },
        notes: 'Folkbibliotekens evenemang (sagostunder/pyssel/författarkvällar) — 8 verifierade tenants ' +
            '≈1300 event: Uppsala/Örebro/Göta/Snoka/Familjen Helsingborg/Kalmar/Huddinge/Värmland. ' +
            '~250/290 kommuner kör Axiell → väx seed-listan i scrapers/bibliotek.ts via discovery-rutinen. ' +
            'Sthlm/Malmö/Gbg är bespoke-CMS — INTE detta API.',
        lastVerified: '2026-06-12',
    },
    {
        id: 'raceid',
        hostName: 'RaceID',
        region: 'national',
        engine: 'raceid',
        config: {},
        updateFrequency: 'every-3d',
        status: 'active',
        expectedMinEvents: 50,
        discovery: {
            method: 'manual',
            probeUrl: 'https://api.raceid.com/api/v2/web/races?limit=200&page=1',
            date: '2026-06-12',
            notes: 'Endpoint ur static.raceid.com/main.*.js. 5583 lopp totalt sedan 2019, id ASC — ' +
                'INGA server-side datumfilter fungerar; paginera allt + filtrera klient-side. ' +
                'POST /api/v1/web/search finns (GET=405) om server-filter behövs senare.',
        },
        fieldMap: {
            title: 'name', startDate: 'race_date (YYYY-MM-DD, INGET klockslag → hasSpecificTime=false)',
            city: 'location.city', address: 'location.street_address (ofta null)',
            imageUrl: 'image', other: { filter: 'published && !is_secret && is_searchable && country=Sweden' },
        },
        sampleEventUrl: 'https://raceid.com/races/11',
        notes: 'Motionslopp/trail/OCR i hela landet — småorts-tungt. Inga koordinater (stad geokodas). ' +
            'Lopp utan klockslag visas som datum-utan-tid (starttider skiljer per distans).',
        lastVerified: '2026-06-12',
    },
    {
        id: 'equmenia',
        hostName: 'Equmenia',
        region: 'national',
        engine: 'wp-rest',
        config: {
            baseUrl: 'https://equmenia.se',
            variant: 'tribe',
            defaultCity: '',
        },
        updateFrequency: 'every-3d',
        status: 'active',
        expectedMinEvents: 20,
        discovery: {
            method: 'probe-wp',
            probeUrl: 'https://equmenia.se/wp-json/tribe/events/v1/events?per_page=50&start_date=2026-06-12',
            date: '2026-06-12',
            notes: 'The Events Calendar REST, öppen. ~61 kommande (scoutläger, barn/ungdom). ' +
                'venue är oftast bara ett NAMN utan geo_lat/adress → geokodas.',
        },
        notes: 'Kyrklig barn-/ungdomsverksamhet (scoutläger m.m.) i hela landet via Tribe-REST.',
        lastVerified: '2026-06-12',
    },

    {
        id: 'bilda',
        hostName: 'Bilda',
        region: 'national',
        engine: 'bilda',
        config: {},
        updateFrequency: 'every-3d',
        status: 'active',
        expectedMinEvents: 30,
        discovery: {
            method: 'probe-wp',
            probeUrl: 'https://www.bilda.nu/wp-json/wp/v2/arr?arr-type=674&per_page=2',
            date: '2026-06-12',
            notes: 'CPT arr; arr-type=674 = Kulturprogram (publika kulturarrangemang, skiljer från ' +
                'studiecirklar 673 / annan folkbildning 672). meta["arr-meta-data"] = JSON-sträng med ' +
                'HELA interna Gustav-posten: starttid (klockslag), lokaladress+postnr+ort, avgift.',
        },
        fieldMap: {
            title: 'arr-meta-data.webbrubrik', startDate: 'arr-meta-data.starttid (ISO m. klockslag, lokal tid)',
            venueName: 'arr-meta-data.lokal', address: 'arr-meta-data.lokaladress (+postnr+ort — EXAKT)',
            city: 'arr-meta-data.lokalort (VERSALER → titleCase)',
            other: { koordinater: 'longitud/latitud i posten är AVRUNDADE/0 — använd ALDRIG, geokoda adressen' },
        },
        notes: 'Studieförbundet Bilda: ~209 kulturprogram med exakt gatuadress + klockslag — bästa ' +
            'datakvaliteten bland studieförbunden. robots disallow:ar /wp-json/ men REST:en är öppen/cachad.',
        lastVerified: '2026-06-12',
    },
    {
        id: 'abf',
        hostName: 'ABF',
        region: 'national',
        engine: 'abf',
        config: {},
        updateFrequency: 'every-3d',
        status: 'active',
        expectedMinEvents: 100,
        discovery: {
            method: 'manual',
            probeUrl: 'https://www.abf.se/kurs-sok/?type=event&page=1',
            date: '2026-06-12',
            notes: 'WordPress + HTMX — söksidan ÄR API:et (server-renderad HTML, EventCard-BEM-klasser). ' +
                'type=event skiljer Evenemang (736) från Kurser (1639). /wp-json/abf/v1/* är nonce-401.',
        },
        fieldMap: {
            title: '.EventCard-title a', startDate: '.EventCard-date time[datetime=YYYY-MM-DD] + .EventCard-time time[datetime=HH.MM]',
            city: '.EventCard-location strong (BARA ort i listan; detaljsidan har gatuadress om det behövs senare)',
            imageUrl: '.EventCard-image img[src]',
        },
        notes: 'Största studieförbundet: ~736 publika evenemang i hela landet. Ort-nivå-geokodning ' +
            '(godkänd fallback) — detaljsidornas gatuadresser kan hämtas i framtida förbättring.',
        lastVerified: '2026-06-12',
    },
    {
        id: 'medborgarskolan',
        hostName: 'Medborgarskolan',
        region: 'national',
        engine: 'medborgarskolan',
        config: {},
        updateFrequency: 'every-3d',
        status: 'active',
        expectedMinEvents: 50,
        discovery: {
            method: 'manual',
            probeUrl: 'https://www.medborgarskolan.se/wt/api/v2/eventsearch/?type=10000,10090,10020,30150,10060,10030&sort=date&p=1',
            date: '2026-06-12',
            notes: 'Wagtail-API (samma plattform som Sensus men ANNAN route — eventsearch vs search). ' +
                'type-id:n filtrerar arrangemang ur 4676-kurskatalogen: 10000 Föreläsning, 10090 Konsert, ' +
                '10020 Workshop, 30150 Prova på, 10060 Utställning, 10030 Föreställning → ~404.',
        },
        fieldMap: {
            title: 'list.items[].title', startDate: 'meta[type=start].text ("30 Sep 2025") + meta[type=time] ("10:00-15:00")',
            city: 'meta[type=location].text (BARA ort — ingen adress finns)', imageUrl: 'ld_entity.image.url',
        },
        notes: 'Föreläsningar/konserter/workshops/prova-på i hela landet. Stad-nivå-geokodning ' +
            '(ingen adress i API:t — detaljsidan har inte heller). sort=date + paginering med fönster-klipp.',
        lastVerified: '2026-06-12',
    },
    {
        id: 'sv-vuxenskolan',
        hostName: 'Studieförbundet Vuxenskolan',
        region: 'national',
        engine: 'sv-vuxenskolan',
        config: {},
        updateFrequency: 'every-3d',
        status: 'experimental',
        expectedMinEvents: 50,
        discovery: {
            method: 'manual',
            probeUrl: 'https://www.sv.se/kurser-och-evenemang?g_EventType=culture&sort_by=startdate&page=1',
            date: '2026-07-02',
            rawEventCount: 560,
            notes: 'Litium-plattform. JSON-API:t (/api/productFilter + litium-request-context-header ur ' +
                'window.__litium.requestContext) ger BARA facetter — produktkorten är enbart SSR-HTML. ' +
                'g_EventType=culture skiljer kulturarrangemang (~35 sidor á 16 kort) från kurskatalogen.',
        },
        fieldMap: {
            title: 'article.event-list__event-item .event-list__title', startDate: '.event-list__date ("tis 2026-08-18") + .event-list__time ("19:00")',
            city: '.event-list__location (BARA ort — ingen gatuadress i listan)', imageUrl: 'img.event-list__image[src] (relativ /storage/-URL)',
        },
        notes: 'Studieförbundet Vuxenskolan: ~560 kulturarrangemang i hela landet, mycket småorter. ' +
            'Ort-nivå-geokodning (godkänd fallback, som ABF). sort_by=startdate + paginering med fönster-klipp.',
        lastVerified: '2026-07-02',
    },

    // ─── KOMMUNER: bulk-probe-runda 2026-06-12 (8/128 otäckta PASS:ade) ──────
    // Alla sitemap-text (datum ur sidtext, ej JSON-LD) → EXPERIMENTAL tills
    // datum-spridningen verifierats (inspect + GROUP BY dag — gaten!).
    {
        id: 'haninge-kommun',
        hostName: 'Haninge Kommun',
        region: 'haninge',
        // 28/11 (#300): var dödmärkt sedan juni ("kalendern är JS-renderad"). Den
        // är serverrenderad nu: 100 rader per sida med ?&page=N, en rad per
        // tillfälle med egen adress (?d=ÅÅÅÅ-MM-DD). 173 tillfällen i
        // 30-dagarsfönstret (77 unika eventsidor). Biblioteksprogrammet finns också
        // under bibliotek.haninge.se med andra adresser.
        // Haninge kommun: Episerver-kalendern är serverrenderad med ?&page=N (100 rader/sida,
        // en rad per tillfälle, adress <slug>/?d=ÅÅÅÅ-MM-DD). Sitevision-motorns kortläsare
        // (<time datetime>) läser raderna rakt av. Sidor bortom den sista ger 0 kort.
        engine: 'sitevision',
        config: {
            urls: [
                'https://www.haninge.se/evenemang-och-aktiviteter/?&page=1',
                'https://www.haninge.se/evenemang-och-aktiviteter/?&page=2',
                'https://www.haninge.se/evenemang-och-aktiviteter/?&page=3',
                'https://www.haninge.se/evenemang-och-aktiviteter/?&page=4',
                'https://www.haninge.se/evenemang-och-aktiviteter/?&page=5',
            ],
            defaultCity: 'Haninge',
            // Rubriken bär ett dolt datum före titeln: "28 november  Adventsmys …"
            titleStripRe: /^\s*\d{1,2}\s+(?:januari|februari|mars|april|maj|juni|juli|augusti|september|oktober|november|december)\s+/i,
            dropMunicipalMeetings: true,
            // Kortets plats står i .spriteIcon.address, som kortläsaren inte känner. Detaljsidan:
            //   <span class="fw-bold">Plats: </span> Västerhaninge bibliotek, Centrumvägen 7, 137 38
            // En hämtning per NYTT tillfälle (273 första gången). Se anteckningen om kortets platsfält.
            detailPlace: {
                venue: /Plats:\s*<\/span>\s*([^,<]+)/,
                address: /Plats:\s*<\/span>\s*[^,<]+,\s*([^<]+)/,
            },
        },
        updateFrequency: 'every-3d',
        status: 'experimental',
        discovery: { method: 'probe-sitemap', probeUrl: 'https://www.haninge.se/sitemap.xml', date: '2026-06-12', rawEventCount: 192 },
        notes: 'DEAD 2026-06-12: sitemapen saknar event-detalj-URL:er (bara statiska /uppleva-och-gora/-sidor, ' +
            'tidigare-utstallningar/2019 etc). Probens 192 var substring-träffar på "evenemang", inte kalender. ' +
            'Kalendern är JS-renderad — kräver scout av XHR-API om kommunen ska täckas.',
        lastVerified: '2026-11-28',
    },
    {
        id: 'sollentuna-kommun',
        hostName: 'Sollentuna Kommun',
        region: 'sollentuna',
        engine: 'sitemap',
        // 28/11 (#300): var dödmärkt sedan juni för att sitemapen saknar kalendern.
        // Hela listan ligger som JSON i kalendersidan (window.eventsListConfig.events:
        // 87 tillfällen, 40 adresser), så isJsonCatalog mot själva sidan hittar alla
        // adresser. Detaljsidans faktaruta bär datum, tid och plats.
        config: {
            sitemapUrl: 'https://www.sollentuna.se/aktuell-kalender/',
            isJsonCatalog: true,
            urlPatterns: [/^https:\/\/www\.sollentuna\.se\/aktuell-kalender\/[a-z0-9][a-z0-9-]{2,}\/$/i],
            defaultCity: 'Sollentuna',
            maxUrls: 200,
            detailDateSelector: '.c-event-info__wrapper',
            detailVenueSelector: '.c-event-info__infoitem.c-event-info__location span',
        },
        updateFrequency: 'every-3d',
        status: 'experimental',
        discovery: { method: 'probe-xhr', probeUrl: 'https://www.sollentuna.se/aktuell-kalender/', date: '2026-11-28', rawEventCount: 40 },
        notes: '28/11: 31 event i 30-dagarsfönstret (40 adresser), lokal på alla. 12 adresser har flera tillfällen; detaljsidan visar nästa, så varje adress blir ett event.',
        lastVerified: '2026-11-28',
    },
    {
        id: 'valdemarsvik-kommun',
        hostName: 'Valdemarsviks Kommun',
        region: 'valdemarsvik',
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://www.valdemarsvik.se/post-sitemap.xml',
            urlPatterns: [/\/evenemang\/[a-z0-9][a-z0-9-]{2,}/i],
            defaultCity: 'Valdemarsvik',
            maxUrls: 200,
        },
        updateFrequency: 'every-3d',
        status: 'dead',
        discovery: { method: 'probe-sitemap', probeUrl: 'https://www.valdemarsvik.se/post-sitemap.xml', date: '2026-06-12', rawEventCount: 10 },
        notes: 'DEAD 2026-06-12: 0 kalender-URL:er i post-sitemapen (921 sidor).',
        lastVerified: '2026-06-12',
    },
    {
        id: 'svedala-kommun',
        hostName: 'Svedala Kommun',
        region: 'svedala',
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://www.svedala.se/sitemap.xml',
            // /uppleva/kalender/<SKAPELSE-år>/<månad>/<slug>/<datum-kl-tid>/ —
            // mappens år/månad är PUBLICERINGS-datum; förekomstens datum ligger
            // i LÖV-segmentet ("9-juni-2026-kl-1700"). urlDateRegex förfiltrerar.
            urlPatterns: [/\/uppleva\/kalender\/\d{4}\//i],
            urlDateRegex: /\/(?<day>\d{1,2})-(?<month>[a-zåäö]+)-(?<year>\d{4})(?:-kl-\d{3,4})?\/?$/i,
            defaultCity: 'Svedala',
            maxUrls: 250,
        },
        updateFrequency: 'every-3d',
        status: 'active',
        discovery: { method: 'probe-sitemap', probeUrl: 'https://www.svedala.se/sitemap.xml', date: '2026-06-12', rawEventCount: 545 },
        notes: 'Verifierad 2026-06-12: 155 sparade över 22 dagar (gate OK) → active. ' +
            'Nämnd-möten i samma kalender filtreras av default-URL-blacklisten (\\bnamnd\\b).',
        lastVerified: '2026-06-12',
    },
    {
        id: 'hjo-kommun',
        hostName: 'Hjo Kommun',
        region: 'hjo',
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://www.hjo.se/sitemap.xml',
            urlPatterns: [/\/evenemang\/[a-z0-9][a-z0-9-]{2,}/i],
            defaultCity: 'Hjo',
            maxUrls: 200,
        },
        updateFrequency: 'every-3d',
        status: 'dead',
        discovery: { method: 'probe-sitemap', probeUrl: 'https://www.hjo.se/sitemap.xml', date: '2026-06-12', rawEventCount: 5 },
        notes: 'DEAD 2026-06-12: 0 kalender-URL:er i sitemapen (1311 sidor).',
        lastVerified: '2026-06-12',
    },
    {
        id: 'skovde-kommun',
        hostName: 'Skövde Kommun',
        region: 'skovde',
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://www.skovde.se/sitemap.xml',
            urlPatterns: [/\/evenemang\/[a-z0-9][a-z0-9-]{2,}/i],
            defaultCity: 'Skövde',
            maxUrls: 200,
        },
        updateFrequency: 'every-3d',
        status: 'dead',
        discovery: { method: 'probe-sitemap', probeUrl: 'https://www.skovde.se/sitemap.xml', date: '2026-06-12', rawEventCount: 14 },
        notes: 'DEAD 2026-06-12: 0 kalender-URL:er i sitemapen (1121 sidor) — JS-kalender (näst-störst otäckt, värd XHR-scout).',
        lastVerified: '2026-06-12',
    },
    {
        id: 'tibro-kommun',
        hostName: 'Tibro Kommun',
        region: 'tibro',
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://www.tibro.se/sitemap.xml',
            urlPatterns: [/\/evenemang\/[a-z0-9][a-z0-9-]{2,}/i],
            defaultCity: 'Tibro',
            maxUrls: 200,
        },
        updateFrequency: 'every-3d',
        status: 'dead',
        discovery: { method: 'probe-sitemap', probeUrl: 'https://www.tibro.se/sitemap.xml', date: '2026-06-12', rawEventCount: 60 },
        notes: 'DEAD 2026-06-12: bara 2 kalender-URL:er i sitemapen (kulturskolans sida) — ingen riktig kalender.',
        lastVerified: '2026-06-12',
    },
    {
        id: 'gavle-kommun',
        hostName: 'Gävle Kommun',
        region: 'gavle',
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://www.gavle.se/wp-sitemap-posts-gk_event-1.xml',
            urlPatterns: [/\/evenemang\/[a-z0-9][a-z0-9-]{2,}/i],
            defaultCity: 'Gävle',
            maxUrls: 250,
            // Platsrutan: <b>Bomhus Hembygdsgård</b><br>Furuviksvägen 5 (#229).
            // Adressen läses till rutans slut, så postorten på raden under
            // följer med: <b>Agnes Kulturhus</b><br> Slottstorget 1<br>802 50
            // Gävle. Utan den geokodas Hamrånge kyrka (817 40 Bergby) i Gävle.
            detailPlaceRegex: {
                venue: /event-place-information">\s*<b>\s*([^<]+?)\s*<\/b>/,
                address: /event-place-information">\s*<b>[^<]*<\/b>\s*<br\s*\/?>\s*((?:[^<]|<br\s*\/?>)*?\d(?:[^<]|<br\s*\/?>)*?)[\s.]*<\/p>/,
            },
        },
        contentSweep: '2026-11-14',
        updateFrequency: 'every-3d',
        status: 'active',
        discovery: { method: 'probe-sitemap', probeUrl: 'https://www.gavle.se/wp-sitemap-posts-gk_event-1.xml', date: '2026-06-12', rawEventCount: 171, notes: 'Dedikerad event-post-type-sitemap (gk_event) — bra signal.' },
        notes: 'Verifierad 2026-06-12: 96 sparade över 26 distinkta dagar (spridnings-gaten OK) → active.',
        lastVerified: '2026-06-12',
    },
    {
        id: 'friluftsframjandet',
        hostName: 'Friluftsfrämjandet',
        region: 'national',
        engine: 'friluftsframjandet',
        config: {},
        windowDays: 180,
        updateFrequency: 'daily',
        status: 'active',
        expectedMinEvents: 100,
        discovery: {
            method: 'manual',
            probeUrl: 'https://www.friluftsframjandet.se/Search/AdventureSearch/Search',
            date: '2026-06-11',
            notes: 'JSON-POST bakom ASP.NET anti-forgery (token ur hidden input + cookies från söksidan). ' +
                'Endpoint hittad i /assets/build/index-bundlens fetch-anrop.',
        },
        notes: 'Hela äventyrssöket (~300 lokalavdelningar, ~535 kommande äventyr 2026-06). Koordinater+arrangör+gren ' +
            'i sök-payloaden; exakt start/slut från detaljsidans "Anmälan, tid & plats". Ledarutbildningar filtreras. ' +
            'OBS: departments-API:ts lat/lng är förväxlade — sökets är korrekta.',
        lastVerified: '2026-06-11',
    },
    {
        id: 'roda-korset',
        hostName: 'Röda Korset',
        region: 'national',
        engine: 'rodakorset',
        config: {},
        windowDays: 180,
        updateFrequency: 'daily',
        status: 'active',
        expectedMinEvents: 30,
        discovery: {
            method: 'manual',
            probeUrl: 'https://www.rodakorset.se/api/episerver/v3.0/content?contentUrl=<url>',
            date: '2026-06-11',
            notes: 'EPiServer/Optimizely Content API, öppen. Sitemap → /kalendarium/-URL:er → resolva var och en.',
        },
        notes: 'Lokalkretsars kalendarium (~100 event). Kända URL:er hoppas över före API-anrop (ctx.isKnownUrl).',
        lastVerified: '2026-06-11',
    },

    {
        id: 'everysport-matcher',
        hostName: 'Everysport',
        region: 'national',
        engine: 'everysport',
        config: { country: 'se' },
        updateFrequency: 'daily',
        status: 'experimental',
        // AKTIVERAS när EVERYSPORT_API_KEY finns (mejla support@everysport.com).
        // Utan nyckel returnerar motorn [] → skulle karantäneras i onödan.
        disabled: true,
        discovery: {
            method: 'manual',
            probeUrl: 'https://app.swaggerhub.com/apis-docs/esmg/Everysport/1.0',
            date: '2026-08-23',
            notes: 'Officiella API:t (api.everysport.com/v1). /events med country=se, fromDate/toDate; Event.facts.arena bär namn/stad/koordinater (position eller RT90 → rt90ToWgs84). Åskådarsport ner till division 3 — luckan Ticketmaster inte täcker (SHL=AXS, Allsvenskan=klubbkanaler).',
        },
        notes: 'Matcher som event: "Hemmalag – Bortalag", kategori sport, arenaplacerade. VERIFIERA url-mallen (everysport.com/game/<id>) och fältmappningen mot riktiga svar vid aktivering — byggd mot swagger-specen utan nyckel.',
        lastVerified: '2026-08-23',
    },

    // ─── KOMMUN-SVANSEN 2026-08-26 (svep över de 99 utan egen källa) ────────
    // Metod: fingeravtryck av kommunsajt → RESTApp-/API-grävning → motor-probe.
    // Facit + recept för de kvarvarande: docs/scrapers/kommun-svansen.md.
    {
        id: 'visitvastramalardalen',
        hostName: 'Visit Västra Mälardalen',
        region: 'koping',
        engine: 'sitevision',
        config: {
            urls: ['https://visitvastramalardalen.se/evenemang'],
            restApi: { url: 'https://visitvastramalardalen.se/rest-api/evenemang' },
            // API:ts content="" och meta-desc är tom — brödtexten är enda
            // beskrivningskällan (Arboga-klagomålet 11/9: 275 event utan text).
            detailBodyDesc: true,
            // Arrangören per event ur detaljsidan (samma guide-produkt som
            // visiteskilstuna — se där).
            detailOrganizer: true,
            cities: ['Köping', 'Arboga', 'Kungsör'],
            // ~24 % av korten saknar venue helt — de ankras på regionens största
            // ort hellre än att bli koordinatlösa (och därmed osynliga på kartan).
            defaultCity: 'Köping',
        },
        updateFrequency: 'every-3d',
        // 30-dagarsdefaulten nådde aldrig de lagrade eventen 1–3 månader fram —
        // beskrivnings-refreshen 13/9 läkte 1 av 152 tomma tills fönstret
        // vidgades (146 av dem låg bortom 30 dagar).
        windowDays: 120,
        contentSweep: '2026-10-12',
        status: 'experimental',
        notes: 'Gemensam eventguide för Köping, Arboga och Kungsör (två av tre saknade egen källa). Samma SiteVision-RESTApp som visiteskilstuna — 204 event i ETT anrop, 198 framtida, venue-namn med ortsuffix (därför cities-listan). Pagineringen är KUMULATIV: page=2 returnerar alla 204.',
        lastVerified: '2026-08-26',
        discovery: {
            method: 'manual',
            probeUrl: 'https://visitvastramalardalen.se/rest-api/evenemang/events?num=200&query=&count=0&page=1&type=event&timestamp=0&filters=%7B%22type%22%3A%22event%22%7D',
            date: '2026-08-26',
            rawEventCount: 204,
            notes: 'API-URL:en stod som "api"-nyckel i koping.se/evenemang:s registerInitialState-blob. Param-signaturen är Eskilstunas — filters obligatorisk.',
        },
    },
    {
        id: 'visithallstahammar',
        hostName: 'Visit Hallstahammar',
        region: 'hallstahammar',
        engine: 'sitevision',
        config: {
            urls: ['https://visithallstahammar.se/evenemang'],
            restApi: { url: 'https://visithallstahammar.se/rest-api/events-rest' },
            // Meta-desc = eventtiteln (falsk) — brödtexten är beskrivningen.
            detailBodyDesc: true,
            defaultCity: 'Hallstahammar',
            // API:t saknar plats för en del event (15 av 61 hette bara
            // "Hallstahammar" 14/11) fast faktarutan på sidan har den:
            //   <strong>Plats:</strong> Kulturhuset, biblioteket </p>
            // Bara NAMNET finns - varken adress eller koordinater - så
            // punkten på kartan hänger på att namnet går att geokoda.
            detailPlace: { venue: /<strong>\s*Plats:\s*<\/strong>\s*([^<]+?)\s*<\/p>/ },
        },
        // Läker de kända eventen efter platsfixen 14/11.
        contentSweep: '2026-11-14',
        updateFrequency: 'every-3d',
        status: 'experimental',
        notes: 'Hallstahammars turistsajt, samma RESTApp-motor som Visit Västra Mälardalen men rutten heter events-rest. 61 event, 59 framtida.',
        lastVerified: '2026-08-26',
        discovery: {
            method: 'manual',
            probeUrl: 'https://visithallstahammar.se/rest-api/events-rest/events?num=200&query=&count=0&page=1&type=event&timestamp=0&filters=%7B%22type%22%3A%22event%22%7D',
            date: '2026-08-26',
            rawEventCount: 61,
            notes: 'Rutten hittad via /rest-api/-grep på hallstahammar.se:s kalendersida (turistsajten länkas därifrån).',
        },
    },
    {
        id: 'overtornea-evenemang',
        hostName: 'Övertorneå Evenemang',
        region: 'overtornea',
        engine: 'wp-rest',
        config: {
            baseUrl: 'https://overtorneaevenemang.se',
            variant: 'tribe',
            defaultCity: 'Övertorneå',
        },
        updateFrequency: 'every-3d',
        status: 'experimental',
        notes: 'Kommunens SEPARATA evenemangssajt (overtorneaevenemang.se, inte overtornea.se) — WordPress med The Events Calendar. 134 framtida event i en kommun som hade 4. Störst enskild vinst i svans-svepet.',
        lastVerified: '2026-08-26',
        discovery: {
            method: 'probe-wp',
            probeUrl: 'https://overtorneaevenemang.se/wp-json/tribe/events/v1/events?per_page=50',
            date: '2026-08-26',
            rawEventCount: 134,
            notes: 'Domänen hittad som oembed-länk i overtornea.se/uppleva-och-gora/evenemang.',
        },
    },
    {
        id: 'osthammar-kommun',
        hostName: 'Östhammars Kommun',
        region: 'osthammar',
        engine: 'sitevision',
        config: {
            urls: ['https://www.osthammar.se/roslagen/evenemang'],
            defaultCity: 'Östhammar',
        },
        updateFrequency: 'every-3d',
        status: 'experimental',
        notes: 'Roslagens evenemangskalender på kommunsajten — server-renderad SiteVision, 35 framtida event i 30-dagarsfönstret.',
        lastVerified: '2026-08-26',
        discovery: { method: 'probe-sitevision', probeUrl: 'https://www.osthammar.se/roslagen/evenemang', date: '2026-08-26', rawEventCount: 35 },
    },
    {
        id: 'bjuv-kommun',
        hostName: 'Bjuvs Kommun',
        region: 'bjuv',
        engine: 'sitevision',
        config: {
            urls: ['https://www.bjuv.se/kultur-och-fritid/evenemangskalender.html'],
            defaultCity: 'Bjuv',
        },
        updateFrequency: 'every-3d',
        status: 'experimental',
        notes: 'Server-renderad SiteVision-kalender, 10 framtida event. Bär även Åstorps arrangemang (grannsamverkan) — de geokodas på venue-namnet.',
        lastVerified: '2026-08-26',
        discovery: { method: 'probe-sitevision', probeUrl: 'https://www.bjuv.se/kultur-och-fritid/evenemangskalender.html', date: '2026-08-26', rawEventCount: 10 },
    },
    {
        id: 'lillaedet-kommun',
        hostName: 'Lilla Edets Kommun',
        region: 'lillaedet',
        // 28/11 (#300): samma app som Värmdö (marketplace.sitevision.events), 12
        // kort per sida och 6 sidor. HTML-läget läste bara första sidan. pageApi
        // ger alla 69, 38 i 30-dagarsfönstret, lokal ur detaljsidan på 37 av 38.
        // Lilla Edets kommun – evenemangskalendern (marketplace.sitevision.events 1.1.3).
        // Samma app som varmdo.se → pageApi läser alla sidor (12/sida här) i stället för
        // bara de första korten. Listsvaret saknar lokal → detailPlace ur detaljsidans
        // "<strong>Plats:</strong> Bens Burger, Göteborgsvägen 29, Lilla Edet".
        engine: 'sitevision',
        config: {
            urls: ['https://lillaedet.se/uppleva-och-gora/evenemang-och-aktiviteter/evenemangskalender'],
            defaultCity: 'Lilla Edet',
            pageApi: { pageId: '4.6143a66b199c9110b221757', portletId: '12.6143a66b199c9110b225a55' },
            detailPlace: {
                venue: /<strong>Plats:\s*<\/strong>\s*([^<,]+)/,
                address: /<strong>Plats:\s*<\/strong>\s*[^<,]+,\s*([^<]+)</,
            },
            dropMunicipalMeetings: true,
        },
        updateFrequency: 'every-3d',
        status: 'experimental',
        notes: 'Server-renderad SiteVision-kalender, 10 framtida event.',
        lastVerified: '2026-11-28',
        discovery: { method: 'probe-sitevision', probeUrl: 'https://lillaedet.se/uppleva-och-gora/evenemang-och-aktiviteter/evenemangskalender', date: '2026-08-26', rawEventCount: 10 },
    },
    {
        id: 'nordanstig-bibliotek',
        hostName: 'Nordanstigs Bibliotek',
        region: 'nordanstig',
        engine: 'sitevision',
        config: {
            urls: ['https://nordanstig.se/startsida/sidor/uppleva-och-gora/bibliotek.html'],
            defaultCity: 'Nordanstig',
        },
        updateFrequency: 'every-3d',
        status: 'experimental',
        notes: 'Nordanstig har ingen kommun-kalender alls — men biblioteket lägger sitt program på kommunsajten (23 framtida event). Biblioteket är inte Axiell Arena här, så bibliotek-scrapern når det inte.',
        lastVerified: '2026-08-26',
        discovery: { method: 'probe-sitevision', probeUrl: 'https://nordanstig.se/startsida/sidor/uppleva-och-gora/bibliotek.html', date: '2026-08-26', rawEventCount: 23 },
    },
    {
        id: 'visitvarmland',
        hostName: 'Visit Värmland',
        region: 'varmland',
        engine: 'turid',
        config: {
            apiBase: 'https://turid.visitvarmland.com',
            siteBase: 'https://visitvarmland.com',
            defaultCity: 'Karlstad',
        },
        updateFrequency: 'every-3d',
        status: 'experimental',
        notes: 'Hela Värmlands turistdatabas i ETT öppet API — svans-svepets största fynd. 664 event / 2569 tillfällen, 96 % exakta koordinater, 100 % bild, 88 % klockslag. Bär nio kommuner som saknade egen källa (Eda, Filipstad, Grums, Hagfors, Kristinehamn, Munkfors, Storfors, Torsby, Årjäng) plus Karlstad/Arvika/Sunne m.fl. Serie-dedup krävs: utställningar ligger som ett tillfälle per öppetdag.',
        lastVerified: '2026-08-26',
        discovery: {
            method: 'manual',
            probeUrl: 'https://turid.visitvarmland.com/api/v8/events?limit=50&page=1',
            date: '2026-08-26',
            rawEventCount: 664,
            notes: 'Hittad bakifrån: hagfors.se:s SiteVision-kalender proxade /rest-api/visit-varmland/events, och proxysvarets img.turid.visitvarmland.com-URL:er pekade ut ursprungs-API:t. Leta samma /api/v8/events på andra destinationsbolag.',
        },
    },
    {
        id: 'vaggeryd-kommun',
        hostName: 'Vaggeryds Kommun',
        region: 'vaggeryd',
        engine: 'sitevision',
        config: {
            // Klockslaget ur detaljsidan: listan visar bara datumet (#298, mot Runt knuten 29/11).
            detailTime: true,
            urls: ['https://www.vaggeryd.se/uppleva-och-gora/upplev-vaggeryds--kommun.html'],
            defaultCity: 'Vaggeryd',
            // Korten renderar rubriken som "Evenemang <titel> <venue>" —
            // etiketten bort, venue-svansen kapas (venue extraheras separat).
            titleStripRe: /^Evenemang\s+/i,
            stripVenueFromTitle: true,
        },
        updateFrequency: 'every-3d',
        status: 'experimental',
        notes: 'Server-renderad SiteVision-kalender, 19 framtida event. Venue-fältet bär ofta hela gatuadressen ("Storgatan 39, 56730 Vaggeryd") — bra för geokodningen. Täcker både Vaggeryd och Skillingaryd.',
        lastVerified: '2026-08-26',
        discovery: { method: 'probe-sitevision', probeUrl: 'https://www.vaggeryd.se/uppleva-och-gora/upplev-vaggeryds--kommun.html', date: '2026-08-26', rawEventCount: 19 },
        // Läser om kända event en gång så detailTime når dem (#298, 29/11 2026).
        contentSweep: '2026-11-29',
    },
    {
        id: 'astorp-kommun',
        hostName: 'Åstorps Kommun',
        region: 'astorp',
        engine: 'hbgevent',
        config: {
            groupId: 549,
            urlTemplate: 'https://astorp.se/arkiv/evenemang/evenemang.html?id={id}',
            defaultCity: 'Åstorp',
        },
        updateFrequency: 'every-3d',
        status: 'experimental',
        notes: 'Åstorps kalender är en JS-vy mot Helsingborgs stads öppna Event Manager-API. 42 event / 54 tillfällen i fönstret, 80 % exakta koordinater. OBS: kommunen har TVÅ grupp-id (549 och 753) med identiskt innehåll — bara ett får användas.',
        lastVerified: '2026-08-26',
        discovery: {
            method: 'probe-xhr',
            probeUrl: 'https://api.helsingborg.se/event/json/wp/v2/event/time?group-id=549&start=2026-08-26&end=2026-09-26&per_page=100',
            date: '2026-08-26',
            rawEventCount: 42,
            notes: 'Fångad med apps/scraper/scout/xhr-batch-scout.cjs mot astorp.se/evenemang — kalendern anropar en ANNAN kommuns API. URL-mallen läst ur listsidans renderade länkar.',
        },
    },
    {
        id: 'skurup-kommun',
        hostName: 'Skurups Kommun',
        region: 'skurup',
        engine: 'hbgevent',
        config: {
            groupId: 5287,
            urlTemplate: 'https://www.skurup.se/evenemang/visa-evenemang/{id}',
            defaultCity: 'Skurup',
        },
        updateFrequency: 'every-3d',
        status: 'experimental',
        notes: 'Samma Event Manager-plattform som Åstorp, men URL-mönstret är ett HELT ANNAT (/evenemang/visa-evenemang/<id> — inte ?id=). 18 event / 38 tillfällen i fönstret, 100 % koordinater.',
        lastVerified: '2026-08-26',
        discovery: {
            method: 'probe-xhr',
            probeUrl: 'https://api.helsingborg.se/event/json/wp/v2/event/time?group-id=5287&start=2026-08-26&end=2026-09-26&per_page=100',
            date: '2026-08-26',
            rawEventCount: 18,
            notes: 'Grupp-id ur /event/json/wp/v2/user_groups. URL-mallen läst ur listsidans renderade länkar (den gissade ?id=-formen gav 404).',
        },
    },
    {
        id: 'osteraker-kommun',
        hostName: 'Österåkers Kommun',
        region: 'osteraker',
        engine: 'sitevision',
        config: {
            urls: ['https://www.osteraker.se/uppleva-och-gora/evenemang'],
            eventSearchApi: { pageId: '4.592cfecd176fc0db87818e', portletId: '12.367d658917909e8fc2b8984' },
            defaultCity: 'Åkersberga',
        },
        updateFrequency: 'every-3d',
        status: 'experimental',
        notes: 'Samma soleilit.eventSearch-API som kalmar.com, men fältet heter URL (versaler) i stället för URl och varje hit bär egen ort — motorn accepterar båda sedan 2026-08-26. 44 event i fönstret, ort + venue/adress på alla.',
        lastVerified: '2026-08-26',
        discovery: {
            method: 'probe-xhr',
            probeUrl: 'https://www.osteraker.se/appresource/4.592cfecd176fc0db87818e/12.367d658917909e8fc2b8984/events?fromDate=2026-08-26T00:00:00.000Z&toDate=2026-09-26T23:59:59.999Z&categories=&limit=500',
            date: '2026-08-26',
            rawEventCount: 44,
            notes: 'pageId/portletId sniffade med apps/scraper/scout/xhr-batch-scout.cjs mot osteraker.se/uppleva-och-gora/evenemang.',
        },
    },
    {
        id: 'lerum-kalender',
        hostName: 'Lerums Kommun',
        region: 'lerum',
        engine: 'bestevent',
        config: { baseUrl: 'https://kalender.lerum.se', defaultCity: 'Lerum' },
        updateFrequency: 'every-3d',
        status: 'experimental',
        notes: 'Innocode BestEvent på egen subdomän — kommunsajten länkar den knappt. 289 event i kalendern vid upptäckt. Störst av de tre. Venue-NAMN utan adress/koordinater → geokodas mot orten.',
        lastVerified: '2026-08-26',
        discovery: { method: 'probe-xhr', probeUrl: 'https://kalender.lerum.se/api/events?page=1', date: '2026-08-26', rawEventCount: 289, notes: 'Hittad med apps/scraper/scout/bestevent-probe.cjs (kalender.<kommun>.se/api/events över alla 99 otäckta).' },
    },
    {
        id: 'hylte-kalender',
        hostName: 'Hylte Kommun',
        region: 'hylte',
        engine: 'bestevent',
        config: { baseUrl: 'https://kalender.hylte.se', defaultCity: 'Hyltebruk' },
        updateFrequency: 'every-3d',
        status: 'experimental',
        notes: 'Innocode BestEvent på egen subdomän — kommunsajten länkar den knappt. 40 event i kalendern vid upptäckt. Venue-NAMN utan adress/koordinater → geokodas mot orten.',
        lastVerified: '2026-08-26',
        discovery: { method: 'probe-xhr', probeUrl: 'https://kalender.hylte.se/api/events?page=1', date: '2026-08-26', rawEventCount: 40, notes: 'Hittad med apps/scraper/scout/bestevent-probe.cjs (kalender.<kommun>.se/api/events över alla 99 otäckta).' },
    },
    {
        id: 'danderyd-kalender',
        hostName: 'Danderyds Kommun',
        region: 'danderyd',
        engine: 'bestevent',
        config: { baseUrl: 'https://kalender.danderyd.se', defaultCity: 'Danderyd' },
        updateFrequency: 'every-3d',
        status: 'experimental',
        notes: 'Innocode BestEvent på egen subdomän — kommunsajten länkar den knappt. 28 event i kalendern vid upptäckt. Venue-NAMN utan adress/koordinater → geokodas mot orten.',
        lastVerified: '2026-08-26',
        discovery: { method: 'probe-xhr', probeUrl: 'https://kalender.danderyd.se/api/events?page=1', date: '2026-08-26', rawEventCount: 28, notes: 'Hittad med apps/scraper/scout/bestevent-probe.cjs (kalender.<kommun>.se/api/events över alla 99 otäckta).' },
    },
    {
        // 28/11 (#300): augustisvepet provade bara de 99 kommuner som saknade källa.
        // Södertälje räknades som täckt (sitemap-källan `sodertalje` läser
        // äldreomsorgens och Futurums sidor), så kommunens egentliga kalender på
        // kalender.sodertalje.se provades aldrig. Hittad när BestEvent-proben
        // kördes över alla 290 kommuner. Egen adressrymd; `sodertalje` behålls.
        id: 'sodertalje-kalender',
        hostName: 'Södertälje Kommun',
        region: 'sodertalje',
        engine: 'bestevent',
        config: { baseUrl: 'https://kalender.sodertalje.se', defaultCity: 'Södertälje' },
        updateFrequency: 'every-3d',
        status: 'experimental',
        notes: 'Innocode BestEvent på egen subdomän. 143 event i kalendern, 108 inom 30 dagar vid upptäckt (provkört med scout/try-source.ts). Venue-NAMN utan adress → geokodas mot orten.',
        lastVerified: '2026-11-28',
        discovery: { method: 'probe-xhr', probeUrl: 'https://kalender.sodertalje.se/api/events?page=1', date: '2026-11-28', rawEventCount: 143 },
    },
    {
        id: 'varmdo-kommun',
        hostName: 'Värmdö Kommun',
        region: 'varmdo',
        engine: 'sitevision',
        config: {
            urls: ['https://www.varmdo.se/upplevaochgora/evenemang.4.62b6567e177d2c33d13c3489.html'],
            pageApi: { pageId: '4.62b6567e177d2c33d13c3489', portletId: '12.467d267619ed4689c71a97c' },
            defaultCity: 'Gustavsberg',
            maxItems: 400,
            // "Plats: Seniorcenter Diamanten Stavsnäs, Skolvägen 17" (#229). Bara
            // lokalen: gatan saknar ort och skulle geokodas i Gustavsberg fast
            // lokalen ligger i Stavsnäs eller Hemmesta.
            detailPlace: { venue: /env-ui-text-overline">\s*Plats:\s*([^<,]+?)\s*[,<]/ },
        },
        contentSweep: '2026-11-14',
        updateFrequency: 'every-3d',
        status: 'experimental',
        notes: 'Värmdös kalender är en JS-webapp mot SiteVisions /page-route — 274 event i kalendern, störst av svansens JS-väggar. startDate/endDate är epoch-ms med riktig tid. Ingen venue i listsvaret; geokodas mot Gustavsberg (centralorten).',
        lastVerified: '2026-08-26',
        discovery: { method: 'probe-xhr', probeUrl: 'https://www.varmdo.se/appresource/4.62b6567e177d2c33d13c3489/12.467d267619ed4689c71a97c/page?p=1&f=&t=&c=&svAjaxReqParam=ajax', date: '2026-08-26', rawEventCount: 274, notes: 'pageId/portletId sniffade med apps/scraper/scout/xhr-batch-scout.cjs.' },
    },
    {
        id: 'degerfors-kommun',
        hostName: 'Degerfors Kommun',
        region: 'degerfors',
        engine: 'sitevision',
        config: {
            urls: ['https://degerfors.se/naringsliv-och-arbete/evenemang.html'],
            pageApi: { pageId: '4.357048be19c479905119628', portletId: '12.357048be19c47990511965f' },
            defaultCity: 'Degerfors',
        },
        updateFrequency: 'every-3d',
        status: 'experimental',
        notes: 'Samma /page-route som Värmdö. TUNN källa — 1 event vid upptäckt, men kommunen hade 3 event totalt så den bär ändå. Håll ögonen på auto-karantänen: en tom kalender ser ut som en trasig källa.',
        lastVerified: '2026-08-26',
        discovery: { method: 'probe-xhr', probeUrl: 'https://degerfors.se/appresource/4.357048be19c479905119628/12.357048be19c47990511965f/page?p=1&f=&t=&svAjaxReqParam=ajax', date: '2026-08-26', rawEventCount: 1 },
    },
    {
        id: 'ange-kommun',
        hostName: 'Ånge Kommun',
        region: 'ange',
        engine: 'cruncho',
        config: {
            pageUrl: 'https://www.ange.se/evenemang',
            eventsRoute: { portletId: '12.4f871cfb198bb7d44fb63e' },
            defaultCity: 'Ånge',
        },
        updateFrequency: 'every-3d',
        status: 'experimental',
        disabled: true,
        notes: 'AVSTÄNGD 28/11 2026 (#300) — dubblett av `cruncho-destinationsundsvall`: 28 av 29 kommande '
            + 'event fanns där också, med källans egna koordinater, medan den här vägen lade flera på Ånges '
            + 'mittpunkt (FORUM BIO i Ljungaverk 21 km fel). Dubblettrensningen kräver samma hus inom 200 m, '
            + 'så paren låg dubbelt på kartan. '
            + 'Nyare Cruncho-webapp där listan ligger bakom portletens /events-route i stället för i sidans initialState (X-Requested-With krävs). 51 tillfällen, full gatuadress + arrangör + bild. Serie-dedup nödvändig: samma event listas per dag, och dess uri skiljer sig mellan tillfällena.',
        lastVerified: '2026-08-26',
        discovery: { method: 'probe-xhr', probeUrl: 'https://www.ange.se/evenemang?sv.target=12.4f871cfb198bb7d44fb63e&sv.12.4f871cfb198bb7d44fb63e.route=/events&fromDate=2026-08-26&selectedTags=&page=1&svAjaxReqParam=ajax', date: '2026-08-26', rawEventCount: 51, notes: 'portletId sniffad med apps/scraper/scout/xhr-batch-scout.cjs mot ange.se/evenemang.' },
    },
    {
        id: 'kalix-kommun',
        hostName: 'Kalix Kommun',
        region: 'kalix',
        engine: 'accentfeed',
        config: { feedId: '35230', defaultCity: 'Kalix' },
        updateFrequency: 'every-3d',
        status: 'experimental',
        notes: 'Kalix kalender är en kurerad ström av lokala Facebook-event (Accent API). 26 poster, 96 % exakta koordinater, 100 % bild. Vid upptäckt fanns 0 av de 16 i fönstret redan i DB:n — feeden når FB-sidor vårt eget flöde missar. URL:erna normaliseras till slash-formen så de dedupar mot facebook-scrapern.',
        lastVerified: '2026-08-26',
        discovery: { method: 'probe-xhr', probeUrl: 'https://data.accentapi.com/feed/35230.json', date: '2026-08-26', rawEventCount: 26, notes: 'Feed-id sniffat med apps/scraper/scout/xhr-batch-scout.cjs mot kalix.se/evenemang. Ingen katalog över feeds finns — id:t står i widgetens script-tagg.' },
    },
    {
        id: 'visitorebro-accent',
        hostName: 'Visit Örebro',
        region: 'orebro-accent',
        engine: 'accentfeed',
        config: { feedId: '25634810', defaultCity: 'Örebro' },
        updateFrequency: 'every-3d',
        status: 'experimental',
        windowDays: 180,
        notes: 'Ersätter den karantänsatta `orebro` (wp/v2/evenemang svarar 404 sedan 27/7). '
            + 'Visit Örebros kalender bytte plattform till Accent: 356 poster i feeden med '
            + 'färdig event_start_utc. GOTCHA: visitorebro.se svarar 454 på vanlig curl '
            + '(inte UA-baserat — även Chrome-UA blockas), så sajten går bara att probea i '
            + 'Puppeteer. Själva feeden på data.accentapi.com är däremot öppen.',
        lastVerified: '2026-09-09',
        discovery: { method: 'probe-xhr', probeUrl: 'https://data.accentapi.com/feed/25634810.json', date: '2026-09-09', rawEventCount: 356, notes: 'Feed-id sniffat ur XHR:erna på visitorebro.se/evenemangskalender i Puppeteer.' },
    },
    {
        id: 'soderkoping-guide',
        hostName: 'Söderköpingsguiden',
        region: 'soderkoping',
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://www.soderkoping.guide/sitemap.xml',
            urlPatterns: [/\/sv\/evenemang\/[^/]+\/?$/i],
            defaultCity: 'Söderköping',
            maxUrls: 220,
        },
        updateFrequency: 'every-3d',
        status: 'experimental',
        notes: 'Söderköpings kommun har ingen egen kalender — turistguiden har 212 event-URL:er med JSON-LD Event (startDate + Place). Hittad som utgående länk från soderkoping.se/turism/evenemang. Next.js, server-renderad. '
            + '12/10: 38 av 54 på 2026-10-14 = passerade filmer som fått "Fler filmvisningar"-kortens "ons 14 okt" via cheerio-fallbacken (sidan saknade då Event-JSON-LD). '
            + 'Rubriken stryks nu som främmande lista (RELATED_HEADING i sitemap.ts); med JSON-LD ger källan rätt datum (torrkörning 12/10: 28 event, inga passerade).',
        lastVerified: '2026-10-12',
        discovery: { method: 'probe-sitemap', probeUrl: 'https://www.soderkoping.guide/sitemap.xml', date: '2026-08-26', rawEventCount: 212, notes: 'Domänen skördad ur kommunsajtens externa länkar med apps/scraper/scout/deep-scout.cjs.' },
    },
    {
        id: 'cruncho-burlov-lomma-staffanstorp',
        hostName: 'Burlöv, Lomma & Staffanstorp',
        region: 'skane',
        engine: 'cruncho',
        config: {
            pageUrl: 'https://lomma.se/evenemang',
            hostedApi: { destination: 'lomma', siteBase: 'https://burlovlommastaffanstorp.cruncho.co' },
            defaultCity: 'Lomma',
        },
        updateFrequency: 'every-3d',
        status: 'experimental',
        notes: 'Tre kommuner delar EN hostad Cruncho-widget (Burlöv/Arlöv/Åkarp, Lomma/Bjärred, Staffanstorp/Hjärup) — två av dem saknade egen källa. 97 poster, 100 % koordinater/bild/beskrivning/venue. Orten står per event, så defaultCity används sällan.',
        lastVerified: '2026-08-26',
        discovery: { method: 'probe-xhr', probeUrl: 'https://api-ts.cruncho.co/landing-page/recommendations?destination=lomma&size=200&offset=0&sponsored=false', date: '2026-08-26', rawEventCount: 97, notes: 'POST-anropet sniffat inifrån iframen (burlovlommastaffanstorp.cruncho.co) med apps/scraper/scout/sniff-one.cjs — kommunsajtens egen trafik visar bara featured-anropet.' },
    },
    {
        id: 'cruncho-vellinge',
        hostName: 'Vellinge Kommun',
        region: 'vellinge',
        engine: 'cruncho',
        config: {
            pageUrl: 'https://vellinge.se/evenemang',
            hostedApi: { destination: 'vellinge', siteBase: 'https://vellinge.cruncho.co' },
            defaultCity: 'Vellinge',
        },
        updateFrequency: 'every-3d',
        status: 'experimental',
        notes: 'Samma hostade Cruncho-widget som Burlöv/Lomma men egen destination. 49 poster med koordinater och bild; orterna är Falsterbo/Höllviken/Skanör m.fl.',
        lastVerified: '2026-08-26',
        discovery: { method: 'probe-xhr', probeUrl: 'https://api-ts.cruncho.co/landing-page/recommendations?destination=vellinge&size=200&offset=0&sponsored=false', date: '2026-08-26', rawEventCount: 49 },
    },
    {
        id: 'skinnskatteberg-kommun',
        hostName: 'Skinnskattebergs Kommun',
        region: 'skinnskatteberg',
        engine: 'accentfeed',
        config: { feedId: '25407127', defaultCity: 'Skinnskatteberg' },
        updateFrequency: 'every-3d',
        status: 'experimental',
        notes: 'Andra Accent-feeden i svansen (efter Kalix) — 21 poster, 100 % koordinater. Höst-tung: bara 7 i 30-dagarsfönstret vid upptäckt, resten ligger nov–dec.',
        lastVerified: '2026-08-26',
        discovery: { method: 'probe-xhr', probeUrl: 'https://data.accentapi.com/feed/25407127.json', date: '2026-08-26', rawEventCount: 21, notes: 'Feed-id:t injiceras av JS — syns bara i browsern, inte i server-HTML:en (apps/scraper/scout/accent-sweep.cjs hittade noll). Fångat med apps/scraper/scout/deep-scout.cjs.' },
    },
    {
        id: 'cruncho-varnamo',
        hostName: 'Värnamo Kommun',
        region: 'varnamo',
        engine: 'cruncho',
        config: {
            pageUrl: 'https://varnamo.cruncho.co/sv-SE',
            hostedApi: { destination: 'varnamo', siteBase: 'https://varnamo.cruncho.co' },
            defaultCity: 'Värnamo',
        },
        updateFrequency: 'every-3d',
        // Fönstret vidgat 3/9 2026: dry-run visade +77 event mellan 30 och 180
        // dagar fram som 30-dagarsfiltret slängde (småortssvepet).
        windowDays: 180,
        status: 'experimental',
        notes: 'Hostad Cruncho-widget inbäddad i kommunsajten. 108 poster vid upptäckt. Hittad genom att testa varje kommunslug mot /categories/with-events/ — ett billigt GET som avslöjar om destinationen finns.',
        lastVerified: '2026-08-26',
        discovery: { method: 'probe-xhr', probeUrl: 'https://api-ts.cruncho.co/categories/with-events/varnamo?destination=varnamo&l1=events', date: '2026-08-26', rawEventCount: 108, notes: 'apps/scraper/scout/cruncho-dest-sweep.cjs. Värdnamnet är <destination>.cruncho.co — verifiera det, Åtvidaberg har destination men ingen nåbar värd.' },
    },
    {
        id: 'cruncho-kungsbacka',
        hostName: 'Kungsbacka Kommun',
        region: 'kungsbacka',
        engine: 'cruncho',
        config: {
            pageUrl: 'https://kungsbacka.cruncho.co/sv-SE',
            hostedApi: { destination: 'kungsbacka', siteBase: 'https://kungsbacka.cruncho.co' },
            defaultCity: 'Kungsbacka',
        },
        updateFrequency: 'every-3d',
        status: 'experimental',
        notes: 'Hostad Cruncho-widget inbäddad i kommunsajten. 85 poster vid upptäckt. Hittad genom att testa varje kommunslug mot /categories/with-events/ — ett billigt GET som avslöjar om destinationen finns.',
        lastVerified: '2026-08-26',
        discovery: { method: 'probe-xhr', probeUrl: 'https://api-ts.cruncho.co/categories/with-events/kungsbacka?destination=kungsbacka&l1=events', date: '2026-08-26', rawEventCount: 85, notes: 'apps/scraper/scout/cruncho-dest-sweep.cjs. Värdnamnet är <destination>.cruncho.co — verifiera det, Åtvidaberg har destination men ingen nåbar värd.' },
    },
    {
        id: 'cruncho-strangnas',
        hostName: 'Strängnäs Kommun',
        region: 'strangnas',
        engine: 'cruncho',
        config: {
            pageUrl: 'https://strangnas.cruncho.co/sv-SE',
            hostedApi: { destination: 'strangnas', siteBase: 'https://strangnas.cruncho.co' },
            defaultCity: 'Strängnäs',
        },
        updateFrequency: 'every-3d',
        // Fönstret vidgat 3/9 2026: dry-run visade +40 event mellan 30 och 180
        // dagar fram som 30-dagarsfiltret slängde (småortssvepet).
        windowDays: 180,
        status: 'experimental',
        notes: 'Hostad Cruncho-widget inbäddad i kommunsajten. 45 poster vid upptäckt. Hittad genom att testa varje kommunslug mot /categories/with-events/ — ett billigt GET som avslöjar om destinationen finns.',
        lastVerified: '2026-08-26',
        discovery: { method: 'probe-xhr', probeUrl: 'https://api-ts.cruncho.co/categories/with-events/strangnas?destination=strangnas&l1=events', date: '2026-08-26', rawEventCount: 45, notes: 'apps/scraper/scout/cruncho-dest-sweep.cjs. Värdnamnet är <destination>.cruncho.co — verifiera det, Åtvidaberg har destination men ingen nåbar värd.' },
    },
    {
        id: 'cruncho-ljusdal',
        hostName: 'Ljusdals Kommun',
        region: 'ljusdal',
        engine: 'cruncho',
        config: {
            pageUrl: 'https://ljusdal.cruncho.co/sv-SE',
            hostedApi: { destination: 'ljusdal', siteBase: 'https://ljusdal.cruncho.co' },
            defaultCity: 'Ljusdal',
        },
        updateFrequency: 'every-3d',
        status: 'experimental',
        notes: 'Hostad Cruncho-widget inbäddad i kommunsajten. 29 poster vid upptäckt. Hittad genom att testa varje kommunslug mot /categories/with-events/ — ett billigt GET som avslöjar om destinationen finns.',
        lastVerified: '2026-08-26',
        discovery: { method: 'probe-xhr', probeUrl: 'https://api-ts.cruncho.co/categories/with-events/ljusdal?destination=ljusdal&l1=events', date: '2026-08-26', rawEventCount: 29, notes: 'apps/scraper/scout/cruncho-dest-sweep.cjs. Värdnamnet är <destination>.cruncho.co — verifiera det, Åtvidaberg har destination men ingen nåbar värd.' },
    },
    {
        id: 'vallentuna-kommun',
        hostName: 'Vallentuna Kommun',
        region: 'vallentuna',
        engine: 'sitevision',
        config: {
            // Klockslaget ur detaljsidan: listan visar bara datumet (#298, mot Runt knuten 29/11).
            detailTime: true,
            // 1/11: kommunen bytte Optimizely → SiteVision; /api/v1/eventsselection
            // ger 404. 15/11: sidan bär bara de nio första korten och resten
            // laddas med "Visa fler" — Puppeteer såg 11 av 69. Kalenderappens
            // egen /getPages-rutt ger alla, med plats och kategori.
            urls: ['https://www.vallentuna.se/uppleva-och-gora/evenemang-och-motesplatser/evenemang'],
            defaultCity: 'Vallentuna',
            calendarListApi: { pageId: '4.2d6cb2d919d85cc2d2563f8', portletId: '12.2d6cb2d919d85cc2d251d377' },
            dropMunicipalMeetings: true,
        },
        updateFrequency: 'every-3d',
        status: 'experimental',
        notes: 'Optimizely-kommunens egen /api/v1/eventsselection — 82 event i ETT anrop, ingen paginering. FÄLLA: toppnivåns StartDate är null för återkommande event, datumen ligger bara i Dates[]. '
            + '1/11: Optimizely-API:t borta (SiteVision nu) → sitevision + useBrowser. '
            + '15/11: calendarListApi (Consids calendar-list-app, /getPages) i stället för Puppeteer: 69 event mot 11.',
        lastVerified: '2026-11-15',
        discovery: { method: 'probe-xhr', probeUrl: 'https://www.vallentuna.se/api/v1/eventsselection?CurrentPageId=c36b6e1a-5da0-4719-9b5e-c586df601ec6', date: '2026-08-26', rawEventCount: 82, notes: 'CurrentPageId sniffat med apps/scraper/scout/deep-scout.cjs. Prova samma endpoint på andra Optimizely-kommuner.' },
        // Läser om kända event en gång så detailTime når dem (#298, 29/11 2026).
        contentSweep: '2026-11-29',
    },
    {
        id: 'kinda-turism',
        hostName: 'Kinda Turism',
        region: 'kinda',
        engine: 'cbis',
        config: {
            baseUrl: 'https://evenemang.kindaturism.se',
            nodeId: 409,
            apiPath: '/api/cbis-product-list',
            defaultCity: 'Kisa',
            maxPages: 4,
        },
        updateFrequency: 'every-3d',
        status: 'experimental',
        notes: 'Kindas evenemangssajt kör Visit Group/CBIS. TREDJE korttemat (efter Umeå och Karlskrona): .cbis-product-title, .cbis-occasions med VECKODAGSPREFIX ("ons 26 aug – sön 06 sep 11:00") och beskrivning i bar <p>. Parsern hanterar alla tre sedan 2026-08-26. 29 event.',
        lastVerified: '2026-08-26',
        discovery: { method: 'probe-xhr', probeUrl: 'https://evenemang.kindaturism.se/api/cbis-product-list?nodeId=409&page=0', date: '2026-08-26', rawEventCount: 29, notes: 'nodeId sniffat med apps/scraper/scout/deep-scout.cjs mot kinda.se.' },
    },
    {
        id: 'boxholm-kommun',
        hostName: 'Boxholms Kommun',
        region: 'boxholm',
        engine: 'sitevision',
        config: {
            urls: ['https://www.boxholm.se/uppleva-och-gora/evenemang'],
            pageApi: { pageId: '4.4b8466c719b081a49ec12fef', portletId: '12.4b8466c719b081a49ec48a57' },
            defaultCity: 'Boxholm',
        },
        updateFrequency: 'every-3d',
        status: 'experimental',
        notes: 'Samma /page-route som Värmdö och Degerfors.',
        lastVerified: '2026-08-26',
        discovery: { method: 'probe-xhr', probeUrl: 'https://www.boxholm.se/appresource/4.4b8466c719b081a49ec12fef/12.4b8466c719b081a49ec48a57/page?p=1&f=&t=&c=&svAjaxReqParam=ajax', date: '2026-08-26' },
    },
    {
        id: 'vansbro-kommun',
        hostName: 'Vansbro Kommun',
        region: 'vansbro',
        engine: 'sitevision',
        config: {
            urls: ['https://www.vansbro.se/arkiv/evenemang.html'],
            eventServiceApi: { paths: '3.2a0514cf167c6092224998a4' },
            defaultCity: 'Vansbro',
        },
        updateFrequency: 'every-3d',
        status: 'experimental',
        notes: 'Dalarna-mallens EventService. Liten kalender (30 poster) men bär full gatuadress och klockslag. OBS: Vansbros sida listar ÄVEN Moras, Orsas och Älvdalens endpoints med deras paths — de tre täcks redan av sitemap-källor, men EventService är en bättre datakälla om de någon gång ska bytas.',
        lastVerified: '2026-08-26',
        discovery: { method: 'probe-xhr', probeUrl: 'https://www.vansbro.se/rest-api/EventService/items?start=0&num=200&paths=3.2a0514cf167c6092224998a4', date: '2026-08-26', rawEventCount: 30, notes: 'paths-id ur "paths":["3.…"] intill "eventServiceRoute" i kalendersidans registerInitialState.' },
    },
    {
        id: 'botkyrka-kommun',
        hostName: 'Botkyrka Kommun',
        region: 'botkyrka',
        engine: 'sitevision',
        config: {
            urls: ['https://www.botkyrka.se/evenemang'],
            defaultCity: 'Tumba',
            // Skal-HTML utan kort — allt byggs i JS. Utan useBrowser ger motorn 0.
            useBrowser: true,
            dropMunicipalMeetings: true,
            maxItems: 200,
        },
        updateFrequency: 'every-3d',
        status: 'experimental',
        notes: 'JS-renderad kommunkalender — hämtas via Puppeteer (delad browser med sitemap-motorn) och extraheras sedan som vanligt. 10 event i fönstret vid upptäckt. Kalendern blandar in nämndsammanträden, därav dropMunicipalMeetings.',
        lastVerified: '2026-08-26',
        discovery: { method: 'probe-sitevision', probeUrl: 'https://www.botkyrka.se/evenemang', date: '2026-08-26', rawEventCount: 10, notes: 'Ingen XHR att fånga (apps/scraper/scout/deep-scout.cjs hittade inget API) — men sidan renderar datumen i DOM:en, så browser-läget räcker.' },
    },
    {
        id: 'mark-kommun',
        hostName: 'Marks Kommun',
        region: 'mark',
        engine: 'sitevision',
        config: {
            urls: ['https://www.mark.se/kommunkalender'],
            defaultCity: 'Kinna',
            // Skal-HTML utan kort — allt byggs i JS. Utan useBrowser ger motorn 0.
            useBrowser: true,
            dropMunicipalMeetings: true,
            maxItems: 200,
        },
        updateFrequency: 'every-3d',
        // Fönstret vidgat 3/9 2026: dry-run visade +7 event mellan 30 och 180
        // dagar fram som 30-dagarsfiltret slängde. Orten är en av de nya
        // småortssidorna och tål inte att tappa dem.
        windowDays: 180,
        status: 'experimental',
        notes: 'JS-renderad kommunkalender — hämtas via Puppeteer (delad browser med sitemap-motorn) och extraheras sedan som vanligt. 10 event i fönstret vid upptäckt. Kalendern blandar in nämndsammanträden, därav dropMunicipalMeetings.',
        lastVerified: '2026-08-26',
        discovery: { method: 'probe-sitevision', probeUrl: 'https://www.mark.se/kommunkalender', date: '2026-08-26', rawEventCount: 10, notes: 'Ingen XHR att fånga (apps/scraper/scout/deep-scout.cjs hittade inget API) — men sidan renderar datumen i DOM:en, så browser-läget räcker.' },
    },

    // ─── VASTSVERIGE.COM — Turistrådets destinationssajt ─────────────────────
    // Flera Bohuslän-/Sjuhärads-kommuner har LAGT NER sin egen kalender och
    // länkar i stället hit: stenungsund.se/uppleva-och-gora/evenemang är en
    // ren landningssida vars enda kalenderlänk går till vastsverige.com. Utan
    // de här källorna finns ingen väg till kommunernas eventutbud alls.
    //
    // Discovery går via LISTSIDAN, inte sitemapen: vastsverige.com/sitemap.xml
    // innehåller 24 535 URL:er som ALLA pekar på demo.vgregion.se (fel-
    // konfigurerad staging-host) — noll produktions-URL:er. Befintliga
    // sb-vastsverige-com i registry-snowball.ts jagar `/events/`-mönstret i
    // just den sitemapen och ger därför ~0 event; den lämnas orörd (annan
    // domänroll) men är i praktiken död.
    //
    // Listsidan bygger korten i JS → isHtmlCatalog + useBrowser. Detaljsidorna
    // bär komplett JSON-LD Event (startDate med tid, endDate, image, location
    // med gatuadress och ort). OBS: script-taggen skrivs som
    // `application/ld&#x2B;json` och name/description är SPRÅKTAGGADE objekt
    // ({'@value','@language'}) — se plainText() i engines/json-ld.ts, utan den
    // fick varje event titeln "[object Object]".
    {
        id: 'vastsverige-stenungsund',
        hostName: 'Vastsverige Stenungsund',
        region: 'stenungsund',
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://www.vastsverige.com/stenungsund/evenemang/',
            isHtmlCatalog: true,
            useBrowser: true,
            browserSettleMs: 5000,   // korten injiceras sent
            urlPatterns: [/\/stenungsund\/evenemang\/[a-z0-9-]{3,}/i],
            defaultCity: 'Stenungsund',
            maxUrls: 60,
        },
        updateFrequency: 'every-3d',
        status: 'experimental',
        windowDays: 180,
        notes: 'Dry-run 2026-09-03: 12 event ur listsidan, 6 i 30d-fönstret. 100 % datum/tid/bild/beskrivning/venue/ort. Pris saknas i källan (JSON-LD har ingen offers-nod). Listsidan lazy-laddar — settle-tiden styr hur många kort som hinner renderas.',
        lastVerified: '2026-09-03',
        discovery: { method: 'hint', probeUrl: 'https://www.stenungsund.se/uppleva-och-gora/evenemang', date: '2026-09-03', rawEventCount: 12, notes: 'Hittad genom att följa kommunsajtens enda kalenderlänk.' },
    },
    {
        id: 'vastsverige-mark',
        hostName: 'Vastsverige Mark',
        region: 'mark',
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://www.vastsverige.com/mark/evenemang/',
            isHtmlCatalog: true,
            useBrowser: true,
            browserSettleMs: 5000,
            urlPatterns: [/\/mark\/evenemang\/[a-z0-9-]{3,}/i],
            defaultCity: 'Kinna',
            maxUrls: 60,
        },
        updateFrequency: 'every-3d',
        status: 'experimental',
        windowDays: 180,
        notes: 'Dry-run 2026-09-03: 12 event, 5 i 30d-fönstret, 100 % datum/bild/beskrivning/ort. Komplement till mark-kommun (kommunkalendern) — egen domän och andra arrangörer (Rydals museum, hembygdsföreningar, Hyssnamakarna), så dedupen krockar inte.',
        lastVerified: '2026-09-03',
        discovery: { method: 'hint', probeUrl: 'https://www.rydalsmuseum.se', date: '2026-09-03', rawEventCount: 12, notes: 'Rydals museum länkar sin kalender hit.' },
    },
    {
        id: 'vastsverige-trollhattan-vanersborg',
        hostName: 'Visit Trollhättan Vänersborg',
        region: 'trollhattan',
        engine: 'sitemap',
        config: {
            // Trollhättans kommun har ingen egen kalender: www.trollhattan.se/evenemang
            // är en landningssida vars ENDA eventlänkar går hit (?site=563).
            // Samma mönster som Stenungsund/Mark ovan.
            sitemapUrl: 'https://www.vastsverige.com/visittrollhattanvanersborg/evenemang/',
            isHtmlCatalog: true,
            useBrowser: true,
            browserSettleMs: 5000,
            urlPatterns: [/\/visittrollhattanvanersborg\/evenemang\/[a-z0-9-]{3,}/i],
            // Listsidans egna kategori-/undersidor ligger på samma URL-form och
            // extraheras annars som "event" ("Årets höjdpunkter", "Evenemang i
            // Trollhättan", "Matiga evenemang").
            urlBlacklist: [/\/evenemang\/(hojdpunkter|portal|matevenemang|trollhattan|vanersborg)\/?$/i],
            defaultCity: 'Trollhättan',
            maxUrls: 80,
        },
        updateFrequency: 'every-3d',
        status: 'experimental',
        windowDays: 180,
        notes: 'Täcker BÅDE Trollhättan och Vänersborg (destinationen är gemensam) — orten kommer ur JSON-LD:ns location, defaultCity är bara fallback.',
        lastVerified: '2026-09-07',
        discovery: { method: 'hint', probeUrl: 'https://www.trollhattan.se/evenemang', date: '2026-09-07', notes: 'Kommunsajtens kalenderlänkar pekar allihop på vastsverige.com/visittrollhattanvanersborg.' },
    },
    {
        id: 'folkets-hus-trollhattan',
        hostName: 'Folkets Hus Kulturhuset',
        region: 'trollhattan',
        engine: 'sitemap',
        config: {
            // 1/11: sajten byggdes om (DatoCMS + Next.js). event-sitemap.xml är
            // borta och den nya sitemapen listar bara /en/-URL:er. Den svenska
            // listsidan /sv/events bär alla kommande (61 st 1/11); datumet finns
            // bara i RSC-strömmen (Tickster-objektets startUtc) — inte i DOM:en
            // utöver "29 november" utan år.
            sitemapUrl: 'https://www.trollhattan.fh.se/sv/events',
            isHtmlCatalog: true,
            urlPatterns: [/^https:\/\/www\.trollhattan\.fh\.se\/sv\/events\/[a-z0-9-]{3,}\/?$/i],
            detailDateRegex: /\\"startUtc\\":\\"\$D(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z)\\"/,
            defaultCity: 'Trollhättan',
            defaultVenue: 'Folkets Hus Kulturhuset',
            maxUrls: 120,
            // Husets egen platspost i RSC-strömmen (14/11 2026):
            //   \"title\":\"Folkets Hus Kulturhuset\",\"id\":\"…\",\"geolocation\":{\"latitude\":58.286293,
            //   \"longitude\":12.291213},\"address\":\"Kungsgatan 25\",\"city\":\"Trollhättan\"
            // Alla salonger (Hebeteatern, Clio, Kulturbaren, Apollon) ligger i
            // huset. "Folkets Hus Kulturhuset, Trollhättan" geokodade annars
            // bara till ortens mittpunkt (54 event). Se även venueFixes.ts.
            detailPlaceRegex: {
                address: /\\"title\\":\\"Folkets Hus Kulturhuset\\",\\"id\\":\\"[^"\\]+\\",\\"geolocation\\":\{[^}]*\},\\"address\\":\\"([^"\\]+)\\"/,
                coords: /\\"title\\":\\"Folkets Hus Kulturhuset\\",\\"id\\":\\"[^"\\]+\\",\\"geolocation\\":\{\\"latitude\\":(-?\d+\.\d+),\\"longitude\\":(-?\d+\.\d+)\}/,
            },
        },
        // Läker de kända eventen efter platsfixen 14/11.
        contentSweep: '2026-11-14',
        updateFrequency: 'every-3d',
        status: 'experimental',
        // Scenen släpper hela höst- och julsäsongen på en gång. Med default-
        // fönstret (30 d) hade 48 av 70 event kastats EFTER att sidorna redan
        // hämtats — fönstret filtrerar först vid sparning, så bredden är gratis.
        windowDays: 180,
        notes: 'Yoast-JSON-LD:n är WebPage-graf UTAN Event-nod — datumet kommer ur textfallbacken ("23 oktober, KL 19:30"). OBS sidhuvudet skriver ut DAGENS datum ("Måndag 7 September 2026"); kontrollera vid nästa verifiering att inte alla event daterats till körningsdagen (Kulturbolaget-buggen). '
            + '1/11: ny sajt (DatoCMS/Next.js) — listsidan /sv/events + startUtc ur RSC-strömmen (detailDateRegex), exakt klockslag.',
        lastVerified: '2026-11-01',
        discovery: { method: 'manual', probeUrl: 'https://www.trollhattan.fh.se/event-sitemap.xml', date: '2026-09-07', rawEventCount: 72, notes: 'Trollhättan saknade helt lokala scener — 84 event i stan på en vecka men 3 från lokala arrangörer.' },
    },
    {
        id: 'vastsverige-skovde',
        hostName: 'Vastsverige Skövde',
        region: 'skovde',
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://www.vastsverige.com/skovde/evenemang/',
            isHtmlCatalog: true,
            useBrowser: true,
            browserSettleMs: 5000,
            urlPatterns: [/\/skovde\/evenemang\/[a-z0-9-]{4,}/i],
            urlBlacklist: [/\/evenemang\/(hojdpunkter|portal|matevenemang|evenemangskalendern)\/?$/i],
            defaultCity: 'Skövde',
            maxUrls: 60,
        },
        updateFrequency: 'every-3d',
        status: 'experimental',
        windowDays: 180,
        notes: 'Skövdes kommunsajt och upplevskovde.se länkar båda hit som sin kalender. 11 event på listsidan 7/9.',
        lastVerified: '2026-09-07',
        discovery: { method: 'hint', probeUrl: 'https://www.vastsverige.com/skovde/evenemang/', date: '2026-09-07', rawEventCount: 11 },
    },
    {
        id: 'vastsverige-alingsas',
        hostName: 'Vastsverige Alingsås',
        region: 'alingsas',
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://www.vastsverige.com/alingsas/evenemang/',
            isHtmlCatalog: true,
            useBrowser: true,
            browserSettleMs: 5000,
            urlPatterns: [/\/alingsas\/evenemang\/[a-z0-9-]{4,}/i],
            urlBlacklist: [/\/evenemang\/(hojdpunkter|portal|matevenemang|evenemangskalendern)\/?$/i],
            defaultCity: 'Alingsås',
            maxUrls: 60,
        },
        updateFrequency: 'every-3d',
        status: 'experimental',
        windowDays: 180,
        notes: 'Komplement till alingsas-kommun (kommunkalendern) — andra arrangörer, egen domän, så dedupen krockar inte. 12 event på listsidan 7/9.',
        lastVerified: '2026-09-07',
        discovery: { method: 'hint', probeUrl: 'https://www.vastsverige.com/alingsas/evenemang/', date: '2026-09-07', rawEventCount: 11 },
    },
    {
        id: 'markaryd-turism',
        hostName: 'c/o Markaryd',
        region: 'markaryd',
        engine: 'ical',
        config: {
            // markaryd.com/evenemang-i-markaryd renderar en INBÄDDAD publik
            // Google Calendar (inga event i HTML:en, allt via clients6.google.com).
            // Feeden är samma kalender som .ics — stabilare än att rendera sidan.
            urls: ['https://calendar.google.com/calendar/ical/4bd8fed0205452afd9ada9ecd14d7d6214aed320b0a4d954ee976f05c6b06b33%40group.calendar.google.com/public/basic.ics'],
            defaultUrl: 'https://www.markaryd.com/evenemang-i-markaryd',
            defaultCity: 'Markaryd',
        },
        updateFrequency: 'every-3d',
        status: 'experimental',
        windowDays: 180,
        notes: 'Markaryd låg SIST av alla stadssidor 7/9 (39 event totalt, 7 på en vecka, '
            + 'event bara 3 av 8 dagar) och kommunen saknade källa helt. Feeden har 422 VEVENT, '
            + '45 kommande, med adress och beskrivning. VEVENT saknar URL-rad — motorn syntetiserar '
            + 'url ur UID (se synthesizeUrl i engines/ical.ts), annars kollapsar hela feeden till '
            + 'ETT event på den delade nyckeln. Första ical-källan i registryt.',
        lastVerified: '2026-09-07',
        discovery: { method: 'manual', probeUrl: 'https://www.markaryd.com/evenemang-i-markaryd', date: '2026-09-07', rawEventCount: 45, notes: 'Kalender-ID sniffat ur sidans clients6.google.com-anrop.' },
    },
    // ─── TICKSTER PER ORT — småorternas höstsäsong ───────────────────────────
    // Problemet (mätt 7/9): de nya småortssidorna visar ~0 event i november och
    // december. Orternas scener SÄLJER säsongen — den ligger på Tickster — men
    // `tickster-sitemap` har urlDateRegex, och där STYR fönstret hur mycket som
    // hämtas: att bredda 30 → 180 dagar hade tagit körningen från ~1 000 till
    // ~5 000 detaljsidor (~1 h → ~5 h i nattkedjan, varje vecka).
    //
    // 13/9: sidan visade sig vara SERVERRENDERAD (Uppsala-proben) och paginera
    // med ?skip/take (take max 100) — useBrowser + 4 s settle är borttaget och
    // en sida täcker numera hela ortens inventarie (3–34 event/ort vid ompro-
    // ben, ASCII- och åäö-slugs verifierade). urlDateRegex förfiltrerar mot
    // fönstret (datumet ligger i URL:en). Dubbletter mot tickster-sitemap
    // faller på url-dedupen i runnern. Städer med >100 event bor i
    // TICKSTER_CITIES nedan (flera skip-sidor per stad).
    ...TICKSTER_TOWNS.map(({ city, region, slug }): Source => ({
        id: `tickster-ort-${region}`,
        hostName: 'Tickster',
        region,
        engine: 'sitemap',
        config: {
            sitemapUrl: `https://www.tickster.com/se/sv/events/in/${encodeURIComponent(slug ?? city.toLowerCase())}?skip=0&take=100&sort=eventstart`,
            isHtmlCatalog: true,
            urlPatterns: [/\/se\/sv\/events\/[a-z0-9]+\/\d{4}-\d{2}-\d{2}/i],
            urlDateRegex: /\/events\/[a-z0-9]+\/(?<year>\d{4})-(?<month>\d{2})-(?<day>\d{2})/,
            defaultCity: city,
            maxUrls: 100,
            ...TICKSTER_DESC,
        },
        updateFrequency: 'weekly',
        contentSweep: TICKSTER_DESC_SWEEP,
        status: 'experimental',
        windowDays: 180,
        notes: `Ticksters ortssida för ${city} — hela inventariet på en sida via ?take=100 (serverrenderad, ingen Puppeteer sedan 13/9). Går orten förbi 100 event: flytta till TICKSTER_CITIES med fler sidor.`,
        lastVerified: '2026-09-13',
        discovery: { method: 'manual', probeUrl: `https://www.tickster.com/se/sv/events/in/${encodeURIComponent(slug ?? city.toLowerCase())}`, date: '2026-09-07' },
    })),
    {
        id: 'svenskjazz',
        hostName: 'Svensk Jazz',
        region: 'national',
        engine: 'svenskjazz',
        config: {},
        updateFrequency: 'weekly',
        status: 'experimental',
        windowDays: 180,
        notes: 'Svensk Jazz riksförbunds spelningskalender (~239 gig nationellt vid bygget 13/9). '
            + 'wp-json ger bara länk+titel — datum/ort/scen skrapas ur detaljsidans sjz_event_post_*-spans '
            + '(datum UTAN år → nästa förekomst antas; klockslag ur locationraden). '
            + 'Gig som länkar till Nortic HOPPAS ÖVER — de ingestas redan via nortic-källans API '
            + '(Fasching-gig låg trippelt redan: nortic + tickets.nortic + Facebook). '
            + 'Unika värdet = jazzklubbar som säljer i dörren, ofta i de tunna städerna.',
        lastVerified: '2026-09-13',
        discovery: { method: 'probe-wp', probeUrl: 'https://svenskjazz.se/wp-json/wp/v2/event', date: '2026-09-04', rawEventCount: 239, notes: 'Receptet från källsvepet 4/9 (docs/scrapers/runs/2026-09-04.md).' },
    },
    // ─── TICKSTER STÄDER — hela säsongen via skip/take, flera sidor ──────────
    // Städerna nådde bara tickster-sitemapens datumfönster (~2 veckors
    // horisont) medan ortssidan bär HELA inventariet — Uppsala-proben 13/9
    // visade 341 event t.o.m. okt 2027 mot sitemapfönstrets 28 (UKK:s säsong,
    // Katalin/Bakfickan, Klubb Uffe, Vasaborgen, Flustret …). Sidan är
    // serverrenderad och paginerar med ?skip/take där take accepterar max
    // 100 → `pages` källor per stad täcker inventariet med marginal.
    // urlDateRegex förfiltrerar mot fönstret (datumet ligger i URL:en) så
    // långsvansen aldrig detalj-hämtas. Skip-fönstren glider när event
    // passerar — överlapp är ofarligt (url-dedupen i runnern). Skarp körning
    // Uppsala 13/9: 262 nya event, music ≤10 km 82→228.
    ...TICKSTER_CITIES.flatMap(({ city, base, slug, pages }) =>
        Array.from({ length: pages }, (_, i): Source => ({
            id: `tickster-ort-${base}-${i + 1}`,
            hostName: 'Tickster',
            region: `${base}-tickster`,
            engine: 'sitemap',
            config: {
                sitemapUrl: `https://www.tickster.com/se/sv/events/in/${encodeURIComponent(slug ?? city.toLowerCase())}?skip=${i * 100}&take=100&sort=eventstart`,
                isHtmlCatalog: true,
                urlPatterns: [/\/se\/sv\/events\/[a-z0-9]+\/\d{4}-\d{2}-\d{2}/i],
                urlDateRegex: /\/events\/[a-z0-9]+\/(?<year>\d{4})-(?<month>\d{2})-(?<day>\d{2})/,
                defaultCity: city,
                maxUrls: 100,
                ...TICKSTER_DESC,
            },
            updateFrequency: 'weekly',
            contentSweep: TICKSTER_DESC_SWEEP,
            status: 'experimental',
            windowDays: 180,
            notes: `Sida ${i + 1} av ${pages} (skip=${i * 100}) av Ticksters ${city}-inventarie. Växer staden förbi ~${pages * 100} event tappas svansen tills en sida till läggs till i TICKSTER_CITIES.`,
            lastVerified: '2026-09-13',
            discovery: { method: 'manual', probeUrl: `https://www.tickster.com/se/sv/events/in/${encodeURIComponent(slug ?? city.toLowerCase())}?skip=${i * 100}&take=100&sort=eventstart`, date: '2026-09-13' },
        })),
    ),
    {
        id: 'visittorsas',
        hostName: 'Visit Torsås',
        region: 'torsas',
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://visittorsas.se/krea_evenemang-sitemap.xml',
            urlPatterns: [/\/evenemangslista\/[^/]+\/?$/i],
            defaultCity: 'Torsås',
            maxUrls: 80,
        },
        updateFrequency: 'every-3d',
        status: 'experimental',
        notes: 'Torsås kommunsajt har bara nyhetsdatum i sina <time>-taggar — de riktiga eventen ligger på turistsajten (48 URL:er i krea_evenemang-sitemap, 44 efter att default-blacklisten rensat kommunfullmäktige). Ingen JSON-LD; datum ur text ("16 november, klockan 18").',
        lastVerified: '2026-08-26',
        discovery: { method: 'probe-sitemap', probeUrl: 'https://visittorsas.se/krea_evenemang-sitemap.xml', date: '2026-08-26', rawEventCount: 44, notes: 'Domänen hittad som utgående länk från torsas.se/evenemang.' },
    },
    {
        id: 'bollebygd-kommun',
        hostName: 'Bollebygds Kommun',
        region: 'bollebygd',
        engine: 'sitevision',
        config: { urls: ['https://www.bollebygd.se/arkiv/evenemang'], defaultCity: 'Bollebygd', useBrowser: true, dropMunicipalMeetings: true, maxItems: 100 },
        updateFrequency: 'every-3d',
        status: 'experimental',
        notes: 'JS-renderad kalender, hämtas via Puppeteer. TUNN — 2 event i fönstret vid upptäckt. Auto-karantänen triggar inte på tomma fönster (found>0), men kolla källan om den ligger på noll i månader. '
            + '1/11: gamla kalender-URL:en 404 → /arkiv/evenemang (soleil eventListing, server-renderad).',
        lastVerified: '2026-11-01',
        discovery: { method: 'probe-sitevision', probeUrl: 'https://www.bollebygd.se/upplevaochgora/evenemangskalender.4.17a5ac7215f413283d8601e2.html', date: '2026-08-26', rawEventCount: 2 },
    },
    {
        id: 'aneby-kommun',
        hostName: 'Aneby Kommun',
        region: 'aneby',
        engine: 'sitevision',
        config: { urls: ['https://aneby.se/arkiv/evenemang.html'], defaultCity: 'Aneby', useBrowser: true, dropMunicipalMeetings: true, maxItems: 100 },
        updateFrequency: 'every-3d',
        status: 'experimental',
        notes: 'JS-renderad kalender, hämtas via Puppeteer. TUNN — 1 event i fönstret vid upptäckt. Auto-karantänen triggar inte på tomma fönster (found>0), men kolla källan om den ligger på noll i månader.',
        lastVerified: '2026-08-26',
        discovery: { method: 'probe-sitevision', probeUrl: 'https://aneby.se/arkiv/evenemang.html', date: '2026-08-26', rawEventCount: 1 },
    },
    {
        id: 'shl',
        hostName: 'SHL',
        region: 'national',
        engine: 'sportality',
        config: { baseUrl: 'https://www.shl.se', leagueName: 'SHL', sport: 'ishockey' },
        updateFrequency: 'daily',
        status: 'experimental',
        notes: 'Sveriges högsta hockeyliga — publikmatcher med arena och exakt starttid. Rullande ~5-dagarsfönster (gameheader tar inga datumparametrar), därför daglig kadens — matcherna fångas in efterhand ~5 dagar i förväg. Matcher med utländskt hemmalag (CHL) filtreras bort; arenan ligger där hemmalaget spelar.',
        lastVerified: '2026-08-26',
        discovery: { method: 'probe-xhr', probeUrl: 'https://www.shl.se/api/gameday/gameheader', date: '2026-08-26', notes: 'Hittad med scout/sniff-one.cjs mot https://www.shl.se/spelschema. Samma API på alla tre hockeyligor.' },
    },
    // ─── SVENSKA ISHOCKEYFÖRBUNDET — hela säsongen ──────────────────────────
    // sportality-motorn ovan ser bara ett rullande ~5-dagarsfönster (ligans
    // eget säsongs-API är bevisat stängt, se scrapers/sportality.ts). Förbundet
    // publicerar samma scheman öppet och server-renderat, hela säsongen på en
    // sida. Dessa fem är åskådarserierna; övriga ligor där är ungdom,
    // preseason, distriktsserier och cuper. Hockeyettan (Västerviks IK m.fl.)
    // saknades till 10/10 — dess arenor behöver ort, se data/hockeyArenas.ts.
    // Liga-id:na byts varje säsong. U18/U20 upptäcks i stället (källan nedan).
    //
    // Dubbletter mot sportality faller på url-dedupen? NEJ — olika domäner ger
    // olika url. Cross-source-dedupen (npm run dedupe-cross) matchar på titel +
    // tid och tar hand om överlappet; behåll båda tills den är verifierad, för
    // sportality bär matcher som flyttats i sista stund.
    ...([
        { id: 'swehockey-shl', league: '20961', name: 'SHL' },
        { id: 'swehockey-hockeyallsvenskan', league: '20962', name: 'HockeyAllsvenskan' },
        { id: 'swehockey-ndhl', league: '20958', name: 'NDHL' },
        { id: 'swehockey-hockeyettan-norra', league: '21043', name: 'Hockeyettan Norra', verified: '2026-10-10' },
        { id: 'swehockey-hockeyettan-sodra', league: '21044', name: 'Hockeyettan Södra', verified: '2026-10-10' },
    ].map(({ id, league, name, verified = '2026-09-09' }: { id: string; league: string; name: string; verified?: string }): Source => ({
        id,
        hostName: name,
        region: 'national',
        engine: 'swehockey',
        config: { leagueId: league, leagueName: name, sport: 'ishockey' },
        updateFrequency: 'weekly',
        // Engångssvep 13/10: matcher sparade på null-ön (Nominatim-fel) geokodas om.
        contentSweep: '2026-10-13',
        status: 'experimental',
        windowDays: 240,
        notes: `${name}:s hela säsongsschema från stats.swehockey.se. `
            + 'Tabellen är grupperad per datum — första matchen en speldag bär datumet, '
            + 'resten ärver det (306 av 364 matcher saknar eget datum). Veckokadens räcker: '
            + 'ett säsongsschema ändras sällan.',
        lastVerified: verified,
        discovery: { method: 'manual', probeUrl: `https://stats.swehockey.se/ScheduleAndResults/Schedule/${league}`, date: verified, notes: 'Hittad efter att ligans eget API visat sig ha ett rullande 5-dagarsfönster.' },
    }))),
    {
        // U18/U20 — publikmatcher i lokala hallar (tips från Västervik 10/10).
        // ~40 serier från Nationell till Div 2, vars id:n byts varje säsong och
        // där vårserier tillkommer mitt i säsongen → motorn UPPTÄCKER serierna
        // via swehockeys navigering i stället för fasta id:n. U16 och yngre
        // ingår inte (barnmatcher, få åskådare, mångdubbel volym).
        id: 'swehockey-u18-u20',
        hostName: 'U18/U20',
        region: 'national',
        engine: 'swehockey',
        config: {
            leagueName: 'U18/U20',
            sport: 'ishockey',
            discover: { series: '^U ?(18|20)', exclude: 'dam|women|preseason|cup|challenge|nations|iihf' },
        },
        // Daglig: ungdomsscheman får klockslag i efterhand (00:00 = ej satt)
        // och matcher flyttas oftare än i seniorligorna; var 4:e körning
        // uppdaterar tiden på kända matcher.
        updateFrequency: 'daily',
        // Engångssvep 13/10: 245 matcher från första importen låg på null-ön
        // fast arenornas orter var kända ("NickBack Arena, Valbo" geokodar fint
        // när Nominatim svarar) — refresh geokodar om dem, tätortsgolvet som reserv.
        contentSweep: '2026-10-13',
        status: 'experimental',
        windowDays: 240,
        notes: 'Alla U18/U20-serier från stats.swehockey.se (~2 150 kommande matcher 10/10). '
            + 'Titeln bär åldersklassen ("Västerviks IK – Tranås AIF (U20)"), värden serien. '
            + 'Uppskjutna matcher hoppas över; matcher på utländska arenor (danska lag i södra serierna) likaså. '
            + 'Okända arenor loggas — lägg till dem i data/hockeyArenas.ts.',
        lastVerified: '2026-10-10',
        discovery: { method: 'manual', probeUrl: 'https://stats.swehockey.se/', date: '2026-10-10', notes: 'Serierna hittas via rotsidans navigering och syskonlänkarna på varje seriesida.' },
    },
    {
        id: 'hockeyallsvenskan',
        hostName: 'HockeyAllsvenskan',
        region: 'national',
        // Lämnade Sportality hösten 2026 — egen Next/Strapi-plattform, se
        // scrapers/hockeyallsvenskan.ts. Hela säsongen på en sida, därav 240 d.
        engine: 'hockeyallsvenskan',
        config: { baseUrl: 'https://hockeyallsvenskan.se', leagueName: 'HockeyAllsvenskan', sport: 'ishockey' },
        // AVSTÄNGD (28/9): swehockey-hockeyallsvenskan täcker redan hela säsongen
        // (321 kommande matcher) med andra titlar ("Almtuna IS – Södertälje SK"
        // mot "Almtuna – Södertälje") — dedupe-cross matchar inte dem, så båda
        // påslagna = varje match dubbelt på kartan. Motorn står kvar som reserv
        // om swehockey-vägen dör; stäng då av den och slå på den här.
        disabled: true,
        updateFrequency: 'daily',
        status: 'experimental',
        windowDays: 240,
        notes: 'Hockeyns andraliga. Bytte plattform hösten 2026: sportality-API:t (/api/site/settings, /api/gameday/gameheader) svarar med en HTML-404 sedan dess (dry-run 28/9: "Unexpected token \'<\'"). Nya sajten server-renderar HELA säsongsschemat (364 matcher) som RSC-flight på /pages/matcher, med hemmalagets arena + ligans egna arenakoordinater. Daglig kadens fångar flyttade matcher.',
        lastVerified: '2026-09-28',
        discovery: { method: 'manual', probeUrl: 'https://hockeyallsvenskan.se/pages/matcher', date: '2026-09-28', notes: 'Hittad när sportality-vägen dog: /pages/matcher bär komponent-props {"season":"current","games":[…]}. /api/games kräver documentIds, Strapi-CMS:et svarar 404 utan token.' },
    },
    {
        id: 'sdhl',
        hostName: 'SDHL',
        region: 'national',
        engine: 'sportality',
        config: { baseUrl: 'https://www.sdhl.se', leagueName: 'SDHL', sport: 'ishockey' },
        updateFrequency: 'daily',
        status: 'experimental',
        notes: 'Damernas högsta hockeyliga, samma plattform som SHL. Rullande ~5-dagarsfönster (gameheader tar inga datumparametrar), därför daglig kadens — matcherna fångas in efterhand ~5 dagar i förväg. Matcher med utländskt hemmalag (CHL) filtreras bort; arenan ligger där hemmalaget spelar.',
        lastVerified: '2026-08-26',
        discovery: { method: 'probe-xhr', probeUrl: 'https://www.sdhl.se/api/gameday/gameheader', date: '2026-08-26', notes: 'Hittad med scout/sniff-one.cjs mot https://www.sdhl.se/spelschema. Samma API på alla tre hockeyligor.' },
    },
    {
        id: 'ssl-innebandy',
        hostName: 'SSL Innebandy',
        region: 'national',
        engine: 'sportality',
        config: { baseUrl: 'https://www.ssl.se', leagueName: 'SSL', sport: 'innebandy' },
        updateFrequency: 'daily',
        status: 'experimental',
        notes: 'Svenska Superligan innebandy (herr + dam). 23 svenska lag. OBS: matcher utan fastställd tid hamnar i en 2001-01-01-hink och filtreras bort på årtal.',
        lastVerified: '2026-08-26',
        discovery: { method: 'probe-xhr', probeUrl: 'https://www.ssl.se/api/gameday/gameheader', date: '2026-08-26', notes: 'Hittad med scout/sportality-sweep.cjs — svep över svenska ligasajter efter /api/gameday/gameheader.' },
    },
    {
        id: 'sbl-dam',
        hostName: 'Basketligan Dam',
        region: 'national',
        engine: 'sportality',
        config: { baseUrl: 'https://www.sbldam.se', leagueName: 'Basketligan Dam', sport: 'basket' },
        updateFrequency: 'daily',
        status: 'experimental',
        notes: 'Damernas högsta basketliga. OBS: basketligandam.se 302:ar hit — konfigurera sbldam.se direkt.',
        lastVerified: '2026-08-26',
        discovery: { method: 'probe-xhr', probeUrl: 'https://www.sbldam.se/api/gameday/gameheader', date: '2026-08-26', notes: 'Hittad med scout/sportality-sweep.cjs — svep över svenska ligasajter efter /api/gameday/gameheader.' },
    },
    {
        id: 'allsvenskan',
        hostName: 'Allsvenskan',
        region: 'national',
        engine: 'sportomedia',
        config: { league: 'allsvenskan', leagueName: 'Allsvenskan', siteBase: 'https://allsvenskan.se', sport: 'fotboll' },
        updateFrequency: 'daily',
        status: 'experimental',
        notes: '98 matcher i resten av säsongen vid upptäckt, alla med arena och exakt avsparkstid. Till skillnad från hockeyns rullande fönster ger GraphQL-API:t hela spelschemat i förväg. OBS: ligasajten svarar 403 på curl men länkarna fungerar i webbläsare.',
        lastVerified: '2026-08-26',
        discovery: { method: 'probe-xhr', probeUrl: 'https://gql.sportomedia.se/graphql (matchesForLeague, configLeagueName=allsvenskan)', date: '2026-08-26', rawEventCount: 98, notes: 'GraphQL-anropet sniffat med scout/gql-sniff.cjs mot ligasajtens spelschema; fältnamn verifierade via introspection.' },
    },
    {
        id: 'superettan',
        hostName: 'Superettan',
        region: 'national',
        engine: 'sportomedia',
        config: { league: 'superettan', leagueName: 'Superettan', siteBase: 'https://superettan.se', sport: 'fotboll' },
        updateFrequency: 'daily',
        status: 'experimental',
        notes: '80 matcher i resten av säsongen vid upptäckt, alla med arena och exakt avsparkstid. Till skillnad från hockeyns rullande fönster ger GraphQL-API:t hela spelschemat i förväg. OBS: ligasajten svarar 403 på curl men länkarna fungerar i webbläsare.',
        lastVerified: '2026-08-26',
        discovery: { method: 'probe-xhr', probeUrl: 'https://gql.sportomedia.se/graphql (matchesForLeague, configLeagueName=superettan)', date: '2026-08-26', rawEventCount: 80, notes: 'GraphQL-anropet sniffat med scout/gql-sniff.cjs mot ligasajtens spelschema; fältnamn verifierade via introspection.' },
    },
    {
        id: 'damallsvenskan',
        hostName: 'Damallsvenskan',
        region: 'national',
        engine: 'sportomedia',
        config: { league: 'damallsvenskan', leagueName: 'Damallsvenskan', siteBase: 'https://damallsvenskan.se', sport: 'fotboll' },
        updateFrequency: 'daily',
        status: 'experimental',
        notes: '77 matcher i resten av säsongen vid upptäckt, alla med arena och exakt avsparkstid. Till skillnad från hockeyns rullande fönster ger GraphQL-API:t hela spelschemat i förväg. OBS: ligasajten svarar 403 på curl men länkarna fungerar i webbläsare.',
        lastVerified: '2026-08-26',
        discovery: { method: 'probe-xhr', probeUrl: 'https://gql.sportomedia.se/graphql (matchesForLeague, configLeagueName=damallsvenskan)', date: '2026-08-26', rawEventCount: 77, notes: 'GraphQL-anropet sniffat med scout/gql-sniff.cjs mot ligasajtens spelschema; fältnamn verifierade via introspection.' },
    },
    {
        id: 'elitettan',
        hostName: 'Elitettan',
        region: 'national',
        engine: 'sportomedia',
        config: { league: 'elitettan', leagueName: 'Elitettan', siteBase: 'https://elitettan.se', sport: 'fotboll' },
        updateFrequency: 'daily',
        status: 'experimental',
        notes: '77 matcher i resten av säsongen vid upptäckt, alla med arena och exakt avsparkstid. Till skillnad från hockeyns rullande fönster ger GraphQL-API:t hela spelschemat i förväg. OBS: ligasajten svarar 403 på curl men länkarna fungerar i webbläsare.',
        lastVerified: '2026-08-26',
        discovery: { method: 'probe-xhr', probeUrl: 'https://gql.sportomedia.se/graphql (matchesForLeague, configLeagueName=elitettan)', date: '2026-08-26', rawEventCount: 77, notes: 'GraphQL-anropet sniffat med scout/gql-sniff.cjs mot ligasajtens spelschema; fältnamn verifierade via introspection.' },
    },
    {
        id: 'wermlandopera',
        hostName: 'Wermland Opera',
        region: 'karlstad',
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://www.wermlandopera.com/evenemang-sitemap.xml',
            urlPatterns: [/\/evenemang\/[^/]+\/[^/]+\/?$/i],
            defaultCity: 'Karlstad', defaultVenue: 'Wermland Opera',
            maxUrls: 120,
        },
        updateFrequency: 'every-3d',
        status: 'experimental',
        notes: 'Värmlands opera- och musikteaterhus. OBS: URL:erna har en kategorinivå (/evenemang/<kategori>/<slug>/) — ett mönster med bara ett segment ger noll. 17 event i 30-dagarsfönstret vid upptäckt.',
        lastVerified: '2026-08-28',
        discovery: { method: 'probe-sitemap', probeUrl: 'https://www.wermlandopera.com/evenemang-sitemap.xml', date: '2026-08-28', rawEventCount: 17, notes: 'Hittad med scout/venue-probe.cjs — svep över Karlstads och Västerås egna scener.' },
    },
    {
        id: 'nojesfabriken',
        hostName: 'Nöjesfabriken',
        region: 'karlstad',
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://www.nojesfabriken.se/event-sitemap.xml',
            urlPatterns: [/\/event\/[^/]+\/?$/i],
            defaultCity: 'Karlstad', defaultVenue: 'Nöjesfabriken',
            maxUrls: 120,
            // 7/12 2026 (#354): sitemapen bär hela arkivet sedan 2023, och varje
            // sida har ett bildspel med husets nästa konsert ("Stora Scen 11 dec").
            // Det lästes som eventets datum: 66 gamla sidor stod på 11 december.
            // Sidans eget datum står i faktarutan under "Datum", utan klockslag.
            detailDateSelector: 'div:has(> .nojes-headline__meta:contains("Datum")) > .nojes-headline__info',
            // Passerade sidor säger det själva. Faktarutan skriver årtalet bara
            // för tidigare år, så en sida från i våras ("14 mars") hade annars
            // lästs som nästa års. Sparade event med markeringen döljs av runnern.
            detailCancelled: /Evenemanget har redan ägt rum/,
        },
        updateFrequency: 'every-3d',
        status: 'experimental',
        notes: 'Karlstads största nöjesscen (konserter, klubb, comedy). 5 event i 30-dagarsfönstret vid upptäckt.',
        lastVerified: '2026-08-28',
        discovery: { method: 'probe-sitemap', probeUrl: 'https://www.nojesfabriken.se/event-sitemap.xml', date: '2026-08-28', rawEventCount: 5, notes: 'Hittad med scout/venue-probe.cjs — svep över Karlstads och Västerås egna scener.' },
    },
    {
        id: 'vastmanlandsteater',
        hostName: 'Västmanlands Teater',
        region: 'vasteras',
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://vastmanlandsteater.se/sitemap.xml',
            urlPatterns: [/\/forestallningar\/[^/]+\/?$/i],
            defaultCity: 'Västerås',
            maxUrls: 120,
        },
        updateFrequency: 'every-3d',
        status: 'experimental',
        notes: 'Länsteatern i Västerås. Föreställningarna ligger under /forestallningar/ — sitemapen är osegmenterad och rymmer mest nyheter. 8 event i 30-dagarsfönstret vid upptäckt.',
        lastVerified: '2026-08-28',
        discovery: { method: 'probe-sitemap', probeUrl: 'https://vastmanlandsteater.se/sitemap.xml', date: '2026-08-28', rawEventCount: 8, notes: 'Hittad med scout/venue-probe.cjs — svep över Karlstads och Västerås egna scener.' },
    },
    {
        id: 'vastmanlandsmusiken',
        hostName: 'Västmanlandsmusiken',
        region: 'vasteras',
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://vastmanlandsmusiken.se/wp-sitemap-posts-event-1.xml',
            urlPatterns: [/\/event\/[^/]+\/?$/i],
            defaultCity: 'Västerås',
            maxUrls: 120,
        },
        updateFrequency: 'every-3d',
        status: 'experimental',
        notes: 'Västerås Konserthus — vasteraskonserthus.se 302:ar till vastmanlandsmusiken.se, konfigurera slutdomänen. 2 event i 30-dagarsfönstret vid upptäckt.',
        lastVerified: '2026-08-28',
        discovery: { method: 'probe-sitemap', probeUrl: 'https://vastmanlandsmusiken.se/wp-sitemap-posts-event-1.xml', date: '2026-08-28', rawEventCount: 2, notes: 'Hittad med scout/venue-probe.cjs — svep över Karlstads och Västerås egna scener.' },
    },
    {
        id: 'karlstadccc',
        hostName: 'Karlstad CCC',
        region: 'karlstad',
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://www.karlstadccc.se/17/38/program-biljetter/',
            isHtmlCatalog: true,
            urlPatterns: [/\/17\/\d+\/[a-z0-9-]+\/$/i],
            urlBlacklist: [
                /kontakta|offert|om-kccc|konferens|motesstaden|konsert-noje|infor-besoket|program-biljetter|moten-events|referenser|hallbarhet|massa|mat-dryck|restaurang|integritet/i,
                // Gamla årssidor ligger kvar i programmet och år-inferensen
                // skjuter dem framåt (musikhjalpen-karlstad-2025 blev dec 2026).
                /-(201\d|202[0-5])\/?$/i,
            ],
            defaultCity: 'Karlstad',
            maxUrls: 60,
        },
        updateFrequency: 'every-3d',
        status: 'experimental',
        notes: 'Karlstads kongress- och konserthus. Ingen sitemap — programsidan som HTML-katalog, textdatum på detaljsidorna. 28 event vid upptäckt. Byggd efter användarrapport på Facebook om att KCCC-afterworken saknades.',
        lastVerified: '2026-08-28',
        discovery: { method: 'manual', probeUrl: 'https://www.karlstadccc.se/17/38/program-biljetter/', date: '2026-08-28', rawEventCount: 28 },
    },
    {
        id: 'cruncho-halmstad',
        hostName: 'Destination Halmstad',
        region: 'halmstad',
        engine: 'cruncho',
        config: {
            pageUrl: 'https://www.destinationhalmstad.se/evenemang',
            hostedApi: { destination: 'halmstad', siteBase: 'https://halmstad.cruncho.co' },
            defaultCity: 'Halmstad',
        },
        updateFrequency: 'every-3d',
        status: 'experimental',
        notes: 'Destination Halmstads kalender är en SiteVision-portlet mot Crunchos hostade API — 194+ event, långt mer än gamla halmstad-källans 41 sitemap-URL:er (behålls, olika URL-rymder). OBS: svaret klipps vid 200 poster oavsett size-param — event kan falla utanför (Laxön Hälsofestival gjorde det; skrevs in för hand 2026-08-28). Kolla offset-paginering vid tillfälle.',
        lastVerified: '2026-08-28',
        discovery: { method: 'probe-xhr', probeUrl: 'https://api-ts.cruncho.co/categories/with-events/halmstad?destination=halmstad&l1=events', date: '2026-08-28', rawEventCount: 194, notes: 'Avslöjades av ik.imagekit.io/cruncho-bilder i portlettens initialState efter ett community-tips om ett saknat event.' },
    },

    // ─── WEBB-SNÖBOLLEN (auto-upptäckta, se registry-snowball.ts) ───────────
    ...SNOWBALL_SOURCES,
    // ─── KOMMUNKALENDRAR: källgranskningen 28/11 (#300, #301) ────────────────
    // Varje post är provkörd med scout/try-source.ts mot en extern mätning av hur
    // många event kalendern har (antal i 30-dagarsfönstret står i notes).
    {
        id: 'are-destination',
        hostName: 'Åre Destination',
        region: 'are',
        engine: 'wp-rest',
        config: { baseUrl: 'https://aresweden.com', variant: 'tribe', defaultCity: 'Åre' },
        updateFrequency: 'every-3d',
        status: 'experimental',
        notes: '28/11 (#301): The Events Calendar, 547 kommande, 174 tillfällen i 30-dagarsfönstret (87 serier, varje tillfälle har egen adress). Lokal på 166 av 174. Kalendern blandar in butikserbjudanden ("25% på Houdini"); de stoppas av isOfferTitle i runnern.',
        lastVerified: '2026-11-28',
        discovery: { method: 'probe-xhr', probeUrl: 'https://aresweden.com/wp-json/tribe/events/v1/events', date: '2026-11-28', rawEventCount: 547 },
    },
    {
        id: 'gallivare-kommun',
        hostName: 'Gällivare Kommun',
        region: 'gallivare',
        engine: 'sitemap',
        // Soleils eventlista: sidan visar 10 kort, hela listan ligger bakom
        // /appresource/…/items. Svaret har en form som sitevision-motorns itemsApi
        // inte läser (start.fullDate/start.time), så adresserna tas ur JSON-svaret
        // och datum, tid och plats ur detaljsidan.
        config: {
            sitemapUrl: 'https://gallivare.se/appresource/4.4b2099d3183113ac8362ac/12.339ffdfc1864bae19af19524/items?start=0&num=500',
            isJsonCatalog: true,
            urlPatterns: [/^https:\/\/gallivare\.se\/arkiv\/evenemang\/20\d\d\/[^/?#]+$/i],
            defaultCity: 'Gällivare',
            maxUrls: 300,
            detailDateSelector: '.sv-se-soleil-eventDates',
            detailDateRangeStart: true,
            detailPlaceRegex: {
                venue: /<dt[^>]*>Plats<\/dt>\s*<dd[^>]*>(?:\s*<!--[^>]*-->)?\s*([^<,]+?)(?:\s+-\s+|,|<)/,
                address: /<dt[^>]*>Plats<\/dt>\s*<dd[^>]*>([\s\S]*?)<\/dd>/,
            },
        },
        updateFrequency: 'every-3d',
        status: 'experimental',
        notes: '28/11 (#301): 43 event i kalendern, 27 i 30-dagarsfönstret, lokal på alla. Ersätter sb-visitgallivare-se (samma sajt under annat värdnamn, 5 event per körning).',
        lastVerified: '2026-11-28',
        discovery: { method: 'probe-xhr', probeUrl: 'https://gallivare.se/appresource/4.4b2099d3183113ac8362ac/12.339ffdfc1864bae19af19524/items?start=0&num=100', date: '2026-11-28', rawEventCount: 43 },
    },
    {
        id: 'cruncho-perstorp',
        hostName: 'Perstorps Kommun',
        region: 'perstorp',
        engine: 'cruncho',
        config: {
            pageUrl: 'https://perstorp.cruncho.co/sv-SE',
            hostedApi: { destination: 'perstorp', siteBase: 'https://perstorp.cruncho.co' },
            defaultCity: 'Perstorp',
        },
        updateFrequency: 'every-3d',
        status: 'experimental',
        notes: '28/11 (#301): hostad Cruncho, samma mall som cruncho-varnamo. 28 event i 30-dagarsfönstret, lokal på alla. Den gamla posten perstorp läste kemikoncernens sajt.',
        lastVerified: '2026-11-28',
        discovery: { method: 'probe-xhr', probeUrl: 'https://perstorp.cruncho.co/sv-SE', date: '2026-11-28', rawEventCount: 28 },
    },
    {
        id: 'avesta-kommun',
        hostName: 'Avesta Kommun',
        region: 'avesta',
        engine: 'sitemap',
        // Listan på avesta.se/-/evenemang/ har ociterade länkar som katalogläsarna
        // inte fångar. Sitemapen bär alla 529 eventsidor (arkiv sedan 2017) med
        // lastmod; de kommande låg bland de 16 senast ändrade, så maxUrls 40 räcker
        // och datumminnet håller de passerade borta. Datum ur sidans egen rad:
        // kontaktrutan på varje sida bär veckodagar och klockslag.
        config: {
            sitemapUrl: 'https://avesta.se/sitemap.xml',
            urlPatterns: [/^https:\/\/avesta\.se\/-\/evenemang\/[^/]+\/.+\/$/i],
            defaultCity: 'Avesta',
            maxUrls: 40,
            detailDateSelector: 'div.strong-bold',
            detailPlaceRegex: {
                venue: /<strong class="strong-bold">Plats:<\/strong>\s*<span\s*>\s*([^<,]+)/,
                address: /<strong class="strong-bold">Plats:<\/strong>\s*<span\s*>\s*([^<]*,[^<]*\d[^<]*)<\/span>/,
            },
        },
        updateFrequency: 'every-3d',
        status: 'experimental',
        notes: '28/11 (#301): 12 kommande event, 10 i 30-dagarsfönstret, lokal på alla. Flera poster är näringslivsträffar; det är vad kalendern innehåller.',
        lastVerified: '2026-11-28',
        discovery: { method: 'probe-sitemap', probeUrl: 'https://avesta.se/sitemap.xml', date: '2026-11-28', rawEventCount: 12 },
    },
    {
        id: 'imariefred',
        hostName: 'imariefred.nu',
        region: 'strangnas',
        // Strängnäs/Mariefred: imariefred.nu kör The Events Calendar (Tribe) → wp-rest, variant tribe.
        engine: 'wp-rest',
        config: {
            baseUrl: 'https://www.imariefred.nu',
            variant: 'tribe',
            defaultCity: 'Mariefred',
        },
        updateFrequency: 'every-3d',
        status: 'experimental',
        notes: '28/11 (#301): The Events Calendar på imariefred.nu (Mariefred, med lokaler även i Åker och Skottvång). 43 event, 41 i 30-dagarsfönstret, lokal och klockslag på alla. Återkommande event har en adress per tillfälle.',
        lastVerified: '2026-11-28',
        discovery: { method: 'probe-xhr', probeUrl: 'https://www.imariefred.nu/wp-json/tribe/events/v1/events', date: '2026-11-28', rawEventCount: 43 },
    },
    {
        id: 'cruncho-destinationsundsvall',
        hostName: 'Destination Sundsvall',
        region: 'sundsvall',
        // Destination Sundsvalls hostade Cruncho-kalender (Sundsvall + Timrå + Ånge m.fl.), hela destinationen.
        engine: 'cruncho',
        config: {
            pageUrl: 'https://destinationsundsvall.cruncho.co/sv-SE',
            hostedApi: { destination: 'destinationsundsvall', siteBase: 'https://destinationsundsvall.cruncho.co' },
            defaultCity: 'Sundsvall',
        },
        updateFrequency: 'every-3d',
        status: 'experimental',
        notes: '28/11 (#300): Destination Sundsvalls hostade Cruncho, som även timra.se bäddar in (Sundsvall, Timrå, Ånge). 245 poster i 30-dagarsfönstret, 231 event efter serie-dedup, lokal på alla. Ersätter sb-visitsundsvall-se, som läste samma kalender via SiteVision-arkivet och gav 4 event per körning; de 26 sparade visitsundsvall.se-eventen dubbleras tills de åldras ut. Ånges event läses också av ange-kommun under andra adresser.',
        lastVerified: '2026-11-28',
        discovery: { method: 'probe-xhr', probeUrl: 'https://destinationsundsvall.cruncho.co/sv-SE', date: '2026-11-28', rawEventCount: 245 },
    },
    {
        id: 'visit-varberg',
        hostName: 'Visit Varberg',
        region: 'varberg',
        // Visit Varberg: SiteVision + Cruncho-webappen "cruncho-event-list" (1.0.4).
        // Sidans registerInitialState bär 12 event (limit=12). Motorns ?offset=1000 biter inte här,
        // men ?limit=N gör det: limit=500 lägger hela listan (115 av totalEvents=115) i samma blob.
        // Motorn lägger själv till &offset=1000, som den här appen struntar i.
        engine: 'cruncho',
        config: {
            pageUrl: 'https://visitvarberg.se/evenemang?limit=500',
            // Sajtens egna kortlänkar: /evenemang/tillfalle?eventId=<id>
            eventUrlTemplate: 'https://visitvarberg.se/evenemang/tillfalle?eventId={id}',
            defaultCity: 'Varberg',
        },
        updateFrequency: 'every-3d',
        status: 'experimental',
        notes: '28/11 (#301): 115 event i sidans blob med ?limit=500, 66 i 30-dagarsfönstret, lokal på alla. Överlappar delvis sb-varberg-se (varberg.se/kalender) under andra adresser.',
        lastVerified: '2026-11-28',
        discovery: { method: 'probe-xhr', probeUrl: 'https://visitvarberg.se/evenemang?limit=500', date: '2026-11-28', rawEventCount: 115 },
    },
    {
        id: 'harryda',
        hostName: 'Härryda Kommun',
        region: 'harryda',
        // Härryda kommun: HiQ:s "event-list"-webapp i SiteVision. Sidan bär 24 kort, resten kommer med
        // "Visa fler" = POST till portletens /search-route med numberToShow=N (KUMULATIV, total=68).
        // Svaret är JSON ({ items:[{title,url,startDate(ms),…}], total }), så sitemap-motorn läser
        // adresserna med isJsonCatalog + catalogPost och datum/plats ur detaljsidans faktaruta.
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://www.harryda.se/upplevaochgora/evenemangochmoten.4.24ed023b18093f73c8783a28.html'
                + '?sv.target=12.24ed023b18093f73c8783a4f&sv.12.24ed023b18093f73c8783a4f.route=/search',
            isJsonCatalog: true,
            catalogPost: 'categories=&city=&end=&numberToShow=500&onlyCultur=false&onlyFreeEvent=false&query=&start=',
            // Två arkiv: föreningarnas /evenemang/ (12 st) och kulturhusets /kulturverksamhetensevenemang/ (56 st).
            urlPatterns: [/\/evenemangochmoten\/(?:evenemang|kulturverksamhetensevenemang)\/[^/]+\.html$/i],
            // <div class="hiq-event-info__content"> <p …__date>Datum: 28 nov</p> <p …__time>Tid: 11:00 - 14:00</p>
            //     <p …__location>Plats:        Solsten, Mölnlycke    Mölnlycke      </p>
            detailDateSelector: '.hiq-event-info__content',
            // Utställningar skriver "Datum: 24 okt - 29 nov": ta startdagen, inte första kommande (= slutdagen).
            detailDateRangeStart: true,
            detailPlaceRegex: {
                venue: /hiq-event-info__location">\s*Plats:\s+(\S[^<]*?),?(?:\s{2,}|\s*<)/,
                address: /hiq-event-info__location">\s*Plats:\s+\S[^<]*?\s{2,}(\S[^<]*?)\s*</,
            },
            titlePlaces: [
                { re: /\bHindås\b/i, city: 'Hindås' },
                { re: /\bLandvetter\b/i, city: 'Landvetter' },
                { re: /\bRävlanda\b/i, city: 'Rävlanda' },
                { re: /\bHällingsjö\b/i, city: 'Hällingsjö' },
                { re: /\bPixbo\b/i, city: 'Pixbo' },
            ],
            defaultCity: 'Mölnlycke',
            maxUrls: 200,
        },
        updateFrequency: 'every-3d',
        status: 'experimental',
        notes: '28/11 (#301): 68 event i listan, 40 i 30-dagarsfönstret, lokal på alla. Två arkiv: föreningarnas och kulturhusets.',
        lastVerified: '2026-11-28',
        discovery: { method: 'probe-xhr', probeUrl: 'https://www.harryda.se/upplevaochgora/evenemangochmoten.4.24ed023b18093f73c8783a28.html', date: '2026-11-28', rawEventCount: 68 },
    },
    {
        id: 'kungalv',
        hostName: 'Kungälvs Kommun',
        region: 'kungalv',
        // Kungälvs kommun (Episerver, HiQ): kalendersidan är en Angular-vy som hämtar listan med
        //   POST /Search/InitialSearch/   (searchObjectType 8 = evenemang)
        // → { PageResultCategorized: { <kategori>: [{ Title, Url, Description:"<strong>15 dec</strong>", … }] } }
        // Formulärkodad kropp godtas (provat), så sitemap-motorns isJsonCatalog + catalogPost räcker.
        // Datum, tid och plats står bara på detaljsidan (ul.vcard.event).
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://www.kungalv.se/Search/InitialSearch/',
            isJsonCatalog: true,
            catalogPost: 'maxItemsPerCategory=500&useCategorizedInitialResult=True&searchObjectType=8&language=sv',
            urlPatterns: [/\/kultur--fritid\/evenemang-kungalv\/[^/]+\/$/i],
            // Svaret skriver adresserna med http://; sajten är https.
            canonicalUrl: [/^http:\/\//, 'https://'],
            // <li class="date"><span class="type semibold">Datum</span> 15 december, kl 18:00 </li>
            // Serier skriver ett intervall UTAN år: "25 augusti - 15 december, kl 16:00 - 18:00".
            // detailDateSelector gör då "25 augusti" till 2027-08-25 (25 av 51 event hamnade i aug–sep 2027
            // i provkörningen). Regexen hoppar över intervallets början, så serien får sin SISTA dag
            // (ett riktigt tillfälle) och ett ensamt datum läses som det står.
            detailDateRegex: /<li class="date">\s*<span[^>]*>\s*Datum\s*<\/span>\s*(?:\d{1,2}\s+[a-zåäö]+(?:\s+\d{4})?\s*[-–]\s*(?=\d{1,2}\s+[a-zåäö]))?([^<]+?)\s*<\/li>/i,
            // <li class="locality"><span class="type semibold">Plats: </span>Kungälvs kyrka</li>
            detailPlaceRegex: { venue: /<li class="locality">\s*<span[^>]*>\s*Plats:\s*<\/span>\s*([^<]+?)\s*<\/li>/ },
            detailDescSelector: 'article.article section',
            defaultCity: 'Kungälv',
            maxUrls: 300,
        },
        updateFrequency: 'every-3d',
        status: 'experimental',
        notes: '28/11 (#301): 51 event i listan, 26 i 30-dagarsfönstret, lokal på alla. Serier med årlöst intervall får sin sista dag (se detailDateRegex); regexen är provad på 10 sidor.',
        lastVerified: '2026-11-28',
        discovery: { method: 'probe-xhr', probeUrl: 'https://www.kungalv.se/Search/InitialSearch/', date: '2026-11-28', rawEventCount: 51 },
    },
    {
        id: 'bergsliv',
        hostName: 'Bergsliv (Bergs kommun)',
        region: 'berg',
        // Bergsliv (Bergs kommun): SiteVision med Limeparks "filterable list" (eventmallen).
        // Listan är paginerad (12 per sida) och har inga <time datetime>; sitevision-motorns datumslugg-läge
        // tar publiceringsdagen ur adressen (22 av 22 "passerade" i provet, se out/berg-forsok-…js).
        // Sitemapen bär däremot precis de aktuella eventsidorna (24 = listans totalCount), och detaljsidan
        // har egna fält: <div class="lp-metadata-event"> med .lp-event-time ("19.00-21.00"),
        // .lp-event-date ("5 december 2026") och Evenemangsplats ("Orrgården Oviken").
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://bergsliv.se/sitemapindex.xml',
            // Två adressformer: /vad-hander/evenemang/2026-11-10-country-christmas (datumet är
            // PUBLICERINGSDAGEN, sätt aldrig urlDateRegex) och /vadhander/evenemang/<slug>.5.<id>.html
            urlPatterns: [/\/vad-?hander\/evenemang\/[^/]+$/i],
            detailDateSelector: '.lp-metadata-event',
            // "16 november 2026 – 30 december 2026" (pågående utställning) → startdagen, som övriga källor.
            detailDateRangeStart: true,
            detailPlaceRegex: {
                venue: /<!--\s*Evenemangsplats\s*-->\s*<\/div>\s*<div class="sv-text-portlet-content">\s*<p[^>]*>\s*([^<]+?)\s*<\/p>/,
            },
            defaultCity: 'Svenstavik',
            maxUrls: 200,
        },
        updateFrequency: 'every-3d',
        status: 'experimental',
        notes: '28/11 (#301): sitemapen bär de 24 aktuella eventsidorna, 23 i 30-dagarsfönstret, lokal på alla.',
        lastVerified: '2026-11-28',
        discovery: { method: 'probe-sitemap', probeUrl: 'https://bergsliv.se/sitemapindex.xml', date: '2026-11-28', rawEventCount: 24 },
    },
    {
        id: 'cruncho-atvidaberg',
        hostName: 'Visit Åtvidaberg',
        region: 'atvidaberg',
        // Visit Åtvidaberg: kalendern är Crunchos HOSTADE widget (iframe mot visitatvidaberg.cruncho.co),
        // samma som Värnamo, Vellinge och Lomma. Destinationen heter 'atvidaberg' (avläst i iframens egna
        // anrop mot api-ts.cruncho.co); 'visitatvidaberg' ger "inga event-kategorier".
        engine: 'cruncho',
        config: {
            pageUrl: 'https://www.visitatvidaberg.se/evenemang',
            hostedApi: { destination: 'atvidaberg', siteBase: 'https://visitatvidaberg.cruncho.co' },
            defaultCity: 'Åtvidaberg',
        },
        updateFrequency: 'every-3d',
        status: 'experimental',
        notes: '28/11 (#301): hostad Cruncho, 23 poster och 22 event i 30-dagarsfönstret, lokal på alla.',
        lastVerified: '2026-11-28',
        discovery: { method: 'probe-xhr', probeUrl: 'https://visitatvidaberg.cruncho.co/sv-SE', date: '2026-11-28', rawEventCount: 23 },
    },
    {
        id: 'umea-universitet',
        hostName: 'Umeå universitet',
        region: 'umea',
        // Umeå universitets kalendarium (umu.se/kalender). Listsidan bär ALLA kommande
        // event som <a class="eventlink"> (124 umu.se + 256 bildmuseet.umu.se 28/11) —
        // html-katalog; Bildmuseets länkar utesluts (egen källa sb-umu-se).
        // maxUrls 200 i registret (124 sidor i dag). Provkörningen 28/11 kördes med
        // maxUrls 70 (artighetstak) — listan är kronologisk, så de 70 första täcker fönstret.
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://www.umu.se/kalender/',
            isHtmlCatalog: true,
            urlPatterns: [/^https:\/\/www\.umu\.se\/kalender\/[^\/?#]+_\d+\/?$/i],
            detailDateSelector: '.timeAndPlace',
            detailVenueSelector: '.location.timeAndPlaceText',
            detailDescSelector: '.eventText',
            defaultCity: 'Umeå',
            maxUrls: 200,
        },
        updateFrequency: 'every-3d',
        status: 'experimental',
        notes: '28/11 (#301): universitetets kalendarium, 124 event på www.umu.se (Bildmuseet och Curiosum läses av sb-umu-se och sb-umu-se-2). 64 i 30-dagarsfönstret i en körning på 70 adresser. Innehållet är akademiskt (disputationer, seminarier) och 29 av 124 har "Online" som plats.',
        lastVerified: '2026-11-28',
        discovery: { method: 'probe-xhr', probeUrl: 'https://www.umu.se/kalender/', date: '2026-11-28', rawEventCount: 124 },
    },
    {
        id: 'nora-kommun',
        hostName: 'Nora Kommun',
        region: 'nora',
        // Nora kommun – evenemang (WordPress/Municipio med event-manager, posttyp event, arkiv på /event/).
        // Samma mönster som helsingborg/eslov/alingsas (wp-v2 + detaljsida), men Plats-kortet ser
        // annorlunda ut än registrets MUNICIPIO_DETAIL_PLACE:
        //   <h2 class="c-typography c-card__heading …"> Plats </h2> <p> Nora Teaterbiograf <br/> Svartälvsgatan 19 <br/> 71331 Nora </p>
        // Ger ETT event per post (första kommande tillfället). Sajtens arkiv listar varje tillfälle
        // med egen adress (?date=ÅÅÅÅMMDDHHMMSS) över /event/?archive_page=1…4, se resultatfilen.
        engine: 'wp-rest',
        config: {
            baseUrl: 'https://www.nora.se',
            variant: 'wp-v2',
            defaultCity: 'Nora',
            fetchDetailPage: true,
            detailPlace: {
                venue: />\s*Plats\s*<\/h2>\s*<p>\s*([^<]+?)\s*(?:<br\s*\/?>|<\/p>)/,
                // Bara gatuadressraden: wp-rest:s placeFromDetailHtml tar inte bort taggar ur gruppen,
                // så "<br/> 71331 Nora" får inte följa med.
                address: />\s*Plats\s*<\/h2>\s*<p>\s*[^<]+<br\s*\/?>\s*([^<]+?)\s*(?:<br\s*\/?>|<\/p>)/,
            },
        },
        updateFrequency: 'every-3d',
        status: 'experimental',
        notes: '28/11 (#301): WordPress/Municipio, 19 eventposter, 16 i 30-dagarsfönstret, lokal på 15. Ett event per post på nästa tillfälle; sajten har 27 tillfällen med egna adresser (?date=). Kommunstyrelse och kommunfullmäktige ligger i kalendern.',
        lastVerified: '2026-11-28',
        discovery: { method: 'probe-xhr', probeUrl: 'https://www.nora.se/wp-json/wp/v2/event', date: '2026-11-28', rawEventCount: 19 },
    },
    {
        id: 'arjeplog-lapland',
        hostName: 'Arjeplog Lapland',
        region: 'arjeplog',
        // Arjeplog Lapland – evenemangskalendern (WordPress + Modern Events Calendar Lite).
        // Listsidan visar 12 tillfällen och resten bakom "Visa fler" (admin-ajax). Varje event har
        // en egen sida /events/<slug>/ med JSON-LD Event, och alla står i mec-events-sitemap{,2,3}.xml
        // (2 014 matchande adresser: hela arkivet; /en/-dubbletterna faller på mönstret). Motorn
        // sorterar på lastmod, så taket tar de senast ändrade = det kommande programmet.
        // maxUrls 120: ett kommande event (Julbord på Hornavan Hotell 4–5/12) låg på rang 75 den 28/11.
        // Provkörningen 28/11 gjordes med maxUrls 60 och maxSubSitemaps 30 (alla 23 delsitemaps);
        // standardvärdet 10 räcker, eftersom mec-events-filerna prioriteras på "event" i namnet.
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://www.arjeploglapland.se/wp-sitemap.xml',
            urlPatterns: [/^https:\/\/www\.arjeploglapland\.se\/events\/[^\/?#]+\/$/i],
            maxUrls: 120,
            defaultCity: 'Arjeplog',
        },
        updateFrequency: 'every-3d',
        status: 'experimental',
        notes: '28/11 (#301): varje event har egen sida med JSON-LD; sitemapen sorteras på lastmod. 13 event i 30-dagarsfönstret i en körning på de 60 senast ändrade sidorna.',
        lastVerified: '2026-11-28',
        discovery: { method: 'probe-sitemap', probeUrl: 'https://www.arjeploglapland.se/wp-sitemap.xml', date: '2026-11-28', rawEventCount: 13 },
    },
    {
        id: 'ovanaker-kommun',
        hostName: 'Ovanåkers Kommun',
        region: 'ovanaker',
        // Ovanåkers kommun – "Detta händer". Hela kalendern (21 event 28/11) står server-renderad på
        // EN sida som <li class="eventcalendar-item"><a href="…/evenemangsarkiv/<slug>.<id>.html">,
        // utan <time>-taggar → html-katalog. Datum, tid och plats ur detaljsidans ruta:
        //   <b>Datum: </b> 2 dec 2026 <br> <b>Tid:</b> 18.30 <br> <b>Plats:</b> St: Olofs kapell, Edsbyn <br><b>Adress:</b> Uraforsvägen 12, Edsbyn
        // Sidans enda <time> är "Senast uppdaterad" (publiceringsfällan) → datumet tas BARA ur rutan.
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://www.ovanaker.se/kulturochfritid/upplevovanakerskommun/dettahander.11286.html',
            isHtmlCatalog: true,
            urlPatterns: [
                /\/dettahander\/evenemangsarkiv\/[^\/]+\.html$/i,
                /\/kulturochfritid\/utstallningar\/konstutstallningar\/[^\/]+\.html$/i,
            ],
            detailDateRegex: /<b>Datum:\s*<\/b>\s*([^<]+(?:<br>\s*<b>Tid:<\/b>\s*[^<]+)?)/,
            detailDateRangeStart: true,
            detailPlaceRegex: {
                venue: /<b>Plats:<\/b>\s*([^<]+)</,
                address: /<b>Adress:<\/b>\s*([^<]+)</,
            },
            detailDescSelector: '.pagecontent',
            defaultCity: 'Edsbyn',
            maxUrls: 80,
        },
        updateFrequency: 'every-3d',
        status: 'experimental',
        notes: '28/11 (#301): hela listan står på en sida; datum, tid och plats ur detaljsidans ruta. 17 event i 30-dagarsfönstret.',
        lastVerified: '2026-11-28',
        discovery: { method: 'probe-xhr', probeUrl: 'https://www.ovanaker.se/kulturochfritid/upplevovanakerskommun/dettahander.11286.html', date: '2026-11-28', rawEventCount: 17 },
    },
    {
        id: 'cruncho-boden',
        hostName: 'Bodens Kommun',
        region: 'boden',
        // Boden: boden.se/uppleva-och-gora/evenemang bäddar in den hostade Cruncho-widgeten
        // bodenskommun.cruncho.co (iframe). Destination "bodenskommun" (står i widgetens postOptions).
        engine: 'cruncho',
        config: {
            pageUrl: 'https://boden.se/uppleva-och-gora/evenemang',
            hostedApi: { destination: 'bodenskommun', siteBase: 'https://bodenskommun.cruncho.co' },
            defaultCity: 'Boden',
        },
        updateFrequency: 'every-3d',
        status: 'experimental',
        notes: '28/11 (#301): hostad Cruncho (destination bodenskommun), 68 poster och 67 event i 30-dagarsfönstret, lokal på 65.',
        lastVerified: '2026-11-28',
        discovery: { method: 'probe-xhr', probeUrl: 'https://bodenskommun.cruncho.co/sv-SE', date: '2026-11-28', rawEventCount: 68 },
    },
    {
        id: 'huddinge-kommun',
        hostName: 'Huddinge Kommun',
        region: 'huddinge',
        // Huddinge kommunkalender (Consids calendar-list-app, www.huddinge.se/kommunkalender).
        // Appens /getPages har här en ANNAN form än Vallentunas (title/uri/assistiveTextFromDate i stället för
        // linkHtml/fromDateIso), så sitevision-motorns calendarListApi ger 0 event (numHits=68).
        // Alla 68 kalenderposter står i sitemapen, och detaljsidans faktaruta bär datum, tid, plats och kostnad:
        //   <ul class="con-event-page__details-list"> <li><b>Datum:</b> 6 december 2026</li> <li><b>Tid:</b> 14:00 - 14:40</li>
        //   <li><b>Plats:</b> Teater Sláva/Tonsalen</li> <li><b>Kostnad:</b> 60 kr</li>
        // detailDateRangeStart: pågående serier ("31 augusti 2026 - 31 december 2026", Torsdagar) får STARTdagen och
        // faller på fönsterfiltret, i stället för att hamna på seriens sista dag.
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://www.huddinge.se/sitemapindex.xml',
            urlPatterns: [/\/kommunkalender\/kommunkalender\/[^/]+$/i],
            detailDateSelector: '.con-event-page__details-list',
            detailDateRangeStart: true,
            detailPlaceRegex: { venue: /<b>\s*Plats:\s*<\/b>\s*([^<]+)</i },
            defaultCity: 'Huddinge',
        },
        updateFrequency: 'every-3d',
        status: 'experimental',
        notes: '28/11 (#301): kommunkalendern (vi läste bara biblioteket). Alla 68 poster står i sitemapen, 32 i 30-dagarsfönstret, lokal på alla. 23 pågående veckoserier ("31 augusti - 31 december, Torsdagar 10:30") faller bort tills motorn kan räkna fram nästa tillfälle.',
        lastVerified: '2026-11-28',
        discovery: { method: 'probe-sitemap', probeUrl: 'https://www.huddinge.se/sitemapindex.xml', date: '2026-11-28', rawEventCount: 68 },
    },
    {
        id: 'habo-kommun',
        hostName: 'Håbo Kommun',
        region: 'habo',
        // Håbo evenemangskalender (www.habo.se/evenemangskalendern.html): SiteVisions klassiska eventkalender-portlet
        // plus en arkivlista med 20 kort, utan datum i listan. Ingen sitemap (sitemap.xml och sitemapindex.xml ger 404).
        // Datumet står i detaljsidans faktastycke: <p><strong>Datum:</strong> 13 december<br><strong>Tid: </strong>klockan 15:00-16:30
        // <br><strong>Plats:</strong> Fridegårds café</p>. FÄLLA: sidans enda <time datetime> är publiceringsdagen i sidfoten.
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://www.habo.se/evenemangskalendern.html',
            isHtmlCatalog: true,
            urlPatterns: [
                /\/evenemangskalendern\/evenemang\/[^/]+\.html$/i,
                /\/evenemang-finskt-forvaltningsomrade\/[^/]+\.html$/i,
                /\/naringslivsevenemang\/[^/]+\.html$/i,
            ],
            detailDateSelector: 'p:has(strong:contains("Datum"))',
            // "28–29 november" och utställningar ("30 november – 15 januari"): ta STARTdagen.
            detailDateRangeStart: true,
            detailPlaceRegex: { venue: /<strong>\s*Plats:?\s*<\/strong>:?\s*([^<]+)/i },
            defaultCity: 'Bålsta',
        },
        updateFrequency: 'every-3d',
        status: 'experimental',
        notes: '28/11 (#301): arkivlistan visar de 20 närmaste eventen (senare månader nås bara med session). 20 i 30-dagarsfönstret, lokal på 18.',
        lastVerified: '2026-11-28',
        discovery: { method: 'probe-xhr', probeUrl: 'https://www.habo.se/evenemangskalendern.html', date: '2026-11-28', rawEventCount: 20 },
    },
    {
        id: 'linkoping-kommun',
        hostName: 'Linköpings Kommun',
        region: 'linkoping',
        // Linköpings kommun – evenemangskalendern (www.linkoping.se/uppleva-och-gora/evenemang-i-linkoping/evenemangskalender).
        // Webappen "event-listing" (1.0.8): 15 kort i HTML, resten via POST …/search (högst 50 per sida, 152 poster, se
        // motorönskemålet i resultatfilen: fyra anrop ger allt med start/slut, plats, arrangör, pris).
        // Med BEFINTLIG motor: sitemapen bär 148 av de 152 sidorna (plus cirka 230 passerade, 384 träffar på mönstren),
        // och detaljsidans faktaruta .b3-event-info bär "Datum: 28 nov 2026 Tid: Kl. 11:30 - 12:00 Plats: … Arrangör: …".
        // Kalendern samlar sju grenar: evenemangskalendern, biblioteken, Agora och Skylten (två adressformer vardera).
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://www.linkoping.se/sitemapindex.xml',
            urlPatterns: [
                /\/(?:uppleva-och-gora\/evenemang-i-linkoping|upplevaochgora\/evenemangilinkoping)\/evenemangskalender\/evenemangskalender\/[^/]+$/i,
                /\/(?:uppleva-och-gora\/bibliotek\/evenemang-pa-biblioteken|upplevaochgora\/bibliotek\/evenemangpabiblioteken)\/kalender\/[^/]+$/i,
                /\/agora\/(?:evenemangpaagora\/evenemangpaagora|evenemang-pa-agora\/evenemang-pa-agora)\/[^/]+$/i,
                /\/skylten\/evenemang-pa-skylten\/evenemang\/[^/]+$/i,
            ],
            detailDateSelector: '.b3-event-info',
            // "5 nov 2026, kl. 16:00 - 29 nov 2026, kl. 22:00": ta STARTdagen.
            detailDateRangeStart: true,
            detailPlaceRegex: { venue: /<strong>\s*Plats:\s*<\/strong>\s*<span>([^<]+)</i },
            defaultCity: 'Linköping',
            // Första körningen läser alla 384 sidorna; datumminnet (#303) hoppar sedan över de passerade.
            maxUrls: 400,
        },
        updateFrequency: 'every-3d',
        status: 'experimental',
        notes: '28/11 (#300): kommunens kalender saknade post sedan september. Sitemapen bär 148 av kalenderns 152 kommande event (384 sidor första körningen; datumminnet håller de passerade borta sedan). Provkörd på 45 sidor: 42 i fönstret, lokal och klockslag på alla. Samma adresser som de 34 event som ligger kvar i spegeln.',
        lastVerified: '2026-11-28',
        discovery: { method: 'probe-sitemap', probeUrl: 'https://www.linkoping.se/sitemapindex.xml', date: '2026-11-28', rawEventCount: 152 },
    },
    {
        id: 'dals-ed',
        hostName: 'Dals-Eds Kommun',
        region: 'dals-ed',
        // Dals-Ed: kommunens kalender (Umbraco). Listsidan server-renderar HELA kalendern (25 kort 28/11 2026): 20 egna
        // eventsidor under /uppleva-och-gora/evenemang/<slug>/ och 5 kort som länkar ut till vastsverige.com/dalsed/.
        // Bara de egna sidorna läses här (de externa har annan mall och saknar datumfältet nedan, så de faller bort).
        engine: 'sitemap',
        config: {
            sitemapUrl: 'https://www.dalsed.se/uppleva-och-gora/evenemang/',
            isHtmlCatalog: true,
            urlPatterns: [/^https:\/\/www\.dalsed\.se\/uppleva-och-gora\/evenemang\/[^/?#]+\/$/],
            urlBlacklist: [/\/evenemangsanmalan\/$/],
            defaultCity: 'Ed',
            // Detaljsidans tillfällen står först i listan under rubriken, även passerade:
            //   <h1>Arne Goes to Space</h1><div class="row"><ul class="list-unstyled">
            //     <li><span class="event-date">Söndag 22 november 2026</span> <span class="event-time">19:00</span></li>
            //     <li><span class="event-date">Söndag 29 november 2026</span> <span class="event-time">19:00</span></li> …
            // Hela listan pekas ut så att första KOMMANDE tillfälle vinner och klockslaget följer med
            // ('.event-date' ensamt ger första raden, passerad, och inget klockslag).
            detailDateSelector: 'h1 + .row ul',
            //   <li><a href="https://www.google.se/maps/search/?api=1&query=58.907411,11.94186" target="_blank">Svea Bio, Stallbacken, Ed</a></li>
            detailPlaceRegex: {
              venue: /<a href="https:\/\/www\.google\.se\/maps\/search\/\?api=1&(?:amp;)?query=[\d.,-]+"[^>]*>\s*([^<]+?)\s*<\/a>/,
              coords: /google\.se\/maps\/search\/\?api=1&(?:amp;)?query=(-?[\d.]+),(-?[\d.]+)/,
            },
        },
        updateFrequency: 'every-3d',
        status: 'experimental',
        notes: '28/11 (#301): Umbraco. Listsidan bär hela kalendern, 20 egna eventsidor, 11 i 30-dagarsfönstret. Koordinater ur sidans kartlänk.',
        lastVerified: '2026-11-28',
        discovery: { method: 'probe-xhr', probeUrl: 'https://www.dalsed.se/uppleva-och-gora/evenemang/', date: '2026-11-28', rawEventCount: 20 },
    },
    {
        // 28/11 (#300): Stockholms stads samlade kalendarium. Den gamla skraparen
        // upplev-stockholm (körs utanför registret) utgår från att listan är kapad
        // till 9 kort; den bläddras med ?t=event&sida=N. Spegeln hade 9 kommande
        // event härifrån när kalendariet hade 397. Samma adresser som den gamla
        // skraparen sparar, så inga dubbletter. Motorn hämtar över IPv4: sajtens
        // IPv6-väg svarar inte från minin.
        id: 'stockholm-kalendarium',
        hostName: 'Stockholms stad',
        region: 'stockholm',
        engine: 'stockholm-kalendarium',
        config: {},
        updateFrequency: 'daily',
        status: 'experimental',
        expectedMinEvents: 150,
        notes: '28/11: 45 sidor, 405 kort, 397 event, 385 i 30-dagarsfönstret (lokal på 341, klockslag på 384). Samlar upplev., ung., senior., stadsmuseet., stadsarkivet., grundskola. och gymnasieskola.stockholm. Nämndsammanträden och rent digitala träffar väljs bort.',
        lastVerified: '2026-11-28',
        discovery: { method: 'manual', probeUrl: 'https://start.stockholm/aktuellt/?t=event&sida=1', date: '2026-11-28', rawEventCount: 405 },
    },
    {
        id: 'bio-se',
        hostName: 'bio.se',
        region: 'national',
        // 29/11 (#298): biografernas visningar på bio.se, cirka 260 biografer (mest
        // Folkets Bio och föreningsbiografer). Runt knuten läste 1 552 visningar
        // härifrån i jämförelsefönstret; vi hade 0. En rad per visning med egen
        // bokningsadress, biografens koordinater och adress ur sajtens API.
        // Provkört: 258 biografer, 182 med program, 2 434 visningar i 30 dagar,
        // lokal och klockslag på alla. Cirka 13 minuter per körning.
        engine: 'bio-se',
        config: {},
        updateFrequency: 'daily',
        status: 'experimental',
        maxSavedPerRun: 4000,
        expectedMinEvents: 1000,
        notes: 'bio.se: GET /api/cinemas/slug/<slug> (koordinater, adress) och POST /api/cinemas/films {cinemaId} (filmer med visningar). Slugs ur /sitemap.xml. robots.txt stänger bara /api/session/.',
        lastVerified: '2026-11-29',
        discovery: { method: 'manual', probeUrl: 'https://bio.se/api/cinemas/slug/folkets-bio-vaxjo-2', date: '2026-11-29', rawEventCount: 2434 },
    },
    ...EQUMENIA_FORSAMLINGAR.map(({ slug, ort, kommun, namn }): Source => ({
        id: `equmenia-${slug}`,
        hostName: namn,
        region: kommun.toLowerCase().replace(/å|ä/g, 'a').replace(/ö/g, 'o').replace(/[^a-z0-9]+/g, '-'),
        engine: 'wp-rest',
        config: { baseUrl: `https://equmeniakyrkan.se/${slug}`, defaultCity: ort },
        updateFrequency: 'every-3d',
        status: 'experimental',
        disabled: true,
        notes: `${namn} (${kommun}). Avstängd tills #305 (frikyrkor bara inzoomat) är ute.`,
        lastVerified: '2026-11-29',
    })),
    {
        id: 'solna-stad',
        hostName: 'Solna Stad',
        region: 'solna',
        // Websteps ws-event-calendar: 5 kort i sidan, resten bakom "Visa fler". Hela kalendern
        // kommer i ett anrop (/more, kumulativ). Posterna har ingen egen adress och fälls ut på
        // listsidan, så adressen byggs som <listsidan>#<slug>-<dag>.
        engine: 'sitevision',
        config: {
            urls: ['https://www.solna.se/uppleva--gora/evenemang'],
            defaultCity: 'Solna',
            webstepApi: { pageId: '4.1a9e7def18d82bc32d23ebd2', portletId: '12.1a9e7def18d82bc32d23ebdc', route: 'more', query: 'length=200&name=' },
            dropMunicipalMeetings: true,
        },
        updateFrequency: 'every-3d',
        status: 'experimental',
        notes: '28/11 (#301): stadens kalender (vi läste bara biblioteket). 25 poster, 23 event i 30-dagarsfönstret, lokal på 22 och klockslag på alla.',
        lastVerified: '2026-11-28',
        discovery: { method: 'probe-xhr', probeUrl: 'https://www.solna.se/appresource/4.1a9e7def18d82bc32d23ebd2/12.1a9e7def18d82bc32d23ebdc/more?length=200&name=', date: '2026-11-28', rawEventCount: 25 },
    },
    {
        id: 'bastad-kommun',
        hostName: 'Båstads Kommun',
        region: 'bastad',
        // Kommunens egen kalender på bastad.se (källan `bastad` läser bastad.com, en annan
        // kalender). Websteps webstep-event-calendar: 12 kort i sidan, hela listan i /filter.
        // Detaljsidorna bär inget eventdatum, bara "Senast uppdaterad".
        engine: 'sitevision',
        config: {
            urls: ['https://www.bastad.se/uppleva-och-gora/evenemang.html'],
            defaultCity: 'Båstad',
            webstepApi: { pageId: '4.4583d8ee18a7517cf6a14acc', portletId: '12.3ce5848118e1912311246a50', route: 'filter' },
            dropMunicipalMeetings: true,
        },
        updateFrequency: 'every-3d',
        status: 'experimental',
        notes: '28/11 (#301): kommunens kalender på bastad.se. 28 poster, 23 event i 30-dagarsfönstret, lokal och klockslag på alla.',
        lastVerified: '2026-11-28',
        discovery: { method: 'probe-xhr', probeUrl: 'https://www.bastad.se/appresource/4.4583d8ee18a7517cf6a14acc/12.3ce5848118e1912311246a50/filter', date: '2026-11-28', rawEventCount: 28 },
    },
];

/**
 * Filtrera registry på id-prefix eller region — användbart för debugging:
 *   const stockholm = filterSources({ region: 'stockholm' });
 */
export function filterSources(opts: { id?: string; region?: string; engine?: string; verified?: string; ids?: string[] }): Source[] {
    return SOURCES.filter((s) => {
        if (opts.id && !s.id.includes(opts.id)) return false;
        if (opts.ids && !opts.ids.includes(s.id)) return false;   // exakt id-lista
        if (opts.region && s.region !== opts.region) return false;
        if (opts.engine && s.engine !== opts.engine) return false;
        if (opts.verified && s.lastVerified !== opts.verified) return false;
        return true;
    });
}
