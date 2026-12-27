/**
 * Tester för sitemap-motorns backfillPlaceFromHtml — koordinater ur kart-
 * länkar + ort ur location-scopad microdata. Fixtures är nedskalade utsnitt
 * ur riktiga Tickster-detaljsidor (probade 2026-07-02).
 */
import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';
import { backfillPlaceFromHtml, extractCatalogDates, cheerioFallback, extractFromHtml, isVendorFooterAddress, dateFromDetailSelector, startInsteadOfEnd, applyTitlePlaces, extractJsonCatalogUrls, descFromDetailSelector, applyDetailPlace, dateFromDetailRegex, applyDetailPlaceRegex, catalogPostBody, priceFromDetailSelector, isPlaceholderCoord, isRememberedGone, nextGoneMemory, rememberedOutside, nextDateMemory, localDay, utcPartsAsLocal, stripPublishTimes, stripSiteNameTail, meetsDetailRequirement, pickStartClock, rangeClocks, venueIsJustCity, labeledSingleDate, isCancelledPage, isPlaceless, withLeadText, redirectedToParent, stripOpeningHours } from './sitemap';
import { pickBetterDescription } from '../../utils/contentRefresh';
import type { RawEvent } from '../types';
import { SOURCES } from '../registry';
import { placeFromDetailHtml } from './wp-rest';

/** Minimal RawEvent-fabrik — bara fälten som backfillPlaceFromHtml rör. */
function ev(partial: Partial<RawEvent> = {}): RawEvent {
    return {
        title: 'Testevent',
        startDate: new Date('2026-08-01T19:00:00'),
        url: 'https://example.com/e/1',
        ...partial,
    } as RawEvent;
}

// Utsnitt ur riktig Tickster-sida (Sängfabriken, Rävlanda) — location-microdata
// + Google Maps-länk + staticmap + footer med Tickster AB:s kontorsadresser.
const TICKSTER_HTML = `
<span itemscope itemtype="http://schema.org/Place" itemprop="location">
    <a href="/se/sv/events/at/x/sangfabriken"><span itemprop="name">S&#228;ngfabriken</span></a>
    i
    <span itemprop="address" itemscope itemtype="http://schema.org/PostalAddress">
        <a href="/se/sv/events/in/r%c3%a4vlanda"><span itemprop="addressLocality">R&#228;vlanda</span></a>
    </span>
</span>
<a href="https://www.google.com/maps/search/?api=1&query=57.657,12.5106" title="S&#228;ngfabriken">
    <img class="c-map" src="https://maps.tickster.com/maps/api/staticmap?center=57.657,12.5106&zoom=13&format=png" alt="karta" />
</a>
<footer itemscope itemtype="http://schema.org/LocalBusiness">
    <span itemprop="name">Tickster AB</span>
    <span itemprop="address" itemscope itemtype="http://schema.org/PostalAddress">
        <span itemprop="streetAddress">Magasinsgatan 8</span>
        <span itemprop="addressLocality">Arvika</span>
    </span>
</footer>`;

describe('backfillPlaceFromHtml', () => {
    it('plockar exakta koordinater ur Google Maps-länken', () => {
        const e = ev();
        backfillPlaceFromHtml(TICKSTER_HTML, e);
        expect(e.coords).toEqual([57.657, 12.5106]);
    });

    it('plockar ort ur location-microdata — INTE footerns kontorsort (Arvika)', () => {
        const e = ev();
        backfillPlaceFromHtml(TICKSTER_HTML, e);
        expect(e.city).toBe('Rävlanda');
    });

    it('versaliserar gement skriven ort ("karlstad" → "Karlstad")', () => {
        const html = `<span itemprop="location"><span itemprop="addressLocality">karlstad</span></span>`;
        const e = ev();
        backfillPlaceFromHtml(html, e);
        expect(e.city).toBe('Karlstad');
    });

    it('skriver ALDRIG över redan satta fält', () => {
        const e = ev({ coords: [59.33, 18.06], city: 'Stockholm' });
        backfillPlaceFromHtml(TICKSTER_HTML, e);
        expect(e.coords).toEqual([59.33, 18.06]);
        expect(e.city).toBe('Stockholm');
    });

    it('plockar koordinater ur staticmap-center när maps-länk saknas', () => {
        const html = `<img src="https://maps.tickster.com/maps/api/staticmap?center=59.3216,14.5256&zoom=13" />`;
        const e = ev();
        backfillPlaceFromHtml(html, e);
        expect(e.coords).toEqual([59.3216, 14.5256]);
    });

    it('avvisar koordinater utanför Norden (junk-skydd)', () => {
        const html = `<a href="https://www.google.com/maps/search/?api=1&query=40.7128,-74.006">karta</a>`;
        const e = ev();
        backfillPlaceFromHtml(html, e);
        expect(e.coords).toBeUndefined();
    });

    it('avvisar ort med siffror eller orimlig längd', () => {
        const html = `<span itemprop="location"><span itemprop="addressLocality">Box 334 SE-671 27</span></span>`;
        const e = ev();
        backfillPlaceFromHtml(html, e);
        expect(e.city).toBeUndefined();
    });

    it('gör inget alls när sidan saknar kart-länk och microdata', () => {
        const e = ev();
        backfillPlaceFromHtml('<p>Bara text utan struktur</p>', e);
        expect(e.coords).toBeUndefined();
        expect(e.city).toBeUndefined();
    });
});

// Utsnitt ur Borgholms slotts /evenemang/-arkiv (probat 2026-08-31): datumet
// finns BARA här, detaljsidan har det inte. Ett kort saknar datum helt.
const BORGHOLM_ARCHIVE = `
<div class="archive-list__items">
  <article id="post-5279" class="event">
    <div class="text-content"><h1 class="post-title">Spökvandring på Borgholms Slott</h1></div>
    <a href="https://www.borgholmsslott.se/evenemang/spokvandring-pa-borgholms-slott/" class="read-more"></a>
  </article>
  <article id="post-5282" class="event">
    <div class="text-content">
      <h1 class="post-title">Specialguidning: Slottets baksida</h1>
      <div class="dateoftheitem"><svg></svg> 2026-09-05 </div>
    </div>
    <a href="/evenemang/specialguidning-slottets-baksida/" class="read-more"></a>
  </article>
  <article id="post-5301" class="event">
    <div class="text-content">
      <h1 class="post-title">Fårets Dagar</h1>
      <div class="dateoftheitem"> 2026-09-25 till 2026-09-27 </div>
    </div>
    <a href="/evenemang/farets-dagar/" class="read-more"></a>
  </article>
</div>`;

const CATALOG_SEL = { itemSelector: 'article', linkSelector: 'a.read-more', dateSelector: '.dateoftheitem' };

describe('extractCatalogDates', () => {
    // Pinna klockan: findFirstDateInText hoppar över datum som är IDAG
    // (build-datum-skyddet), så testet gick rött just 2026-09-25 när
    // verkligheten hann ikapp Fårets Dagar-fixturens startdatum.
    beforeAll(() => { vi.useFakeTimers(); vi.setSystemTime(new Date(2026, 7, 31, 10, 0)); });
    afterAll(() => { vi.useRealTimers(); });

    it('läser datum per kort och nycklar på absolut URL utan avslutande slash', () => {
        const m = extractCatalogDates(BORGHOLM_ARCHIVE, 'https://www.borgholmsslott.se/evenemang/', CATALOG_SEL);
        const d = m.get('https://www.borgholmsslott.se/evenemang/specialguidning-slottets-baksida');
        expect(d).toBeInstanceOf(Date);
        expect(d!.getFullYear()).toBe(2026);
        expect(d!.getMonth()).toBe(8);      // september
        expect(d!.getDate()).toBe(5);
    });

    it('tar intervallets FÖRSTA datum', () => {
        const m = extractCatalogDates(BORGHOLM_ARCHIVE, 'https://www.borgholmsslott.se/evenemang/', CATALOG_SEL);
        const d = m.get('https://www.borgholmsslott.se/evenemang/farets-dagar')!;
        expect(d.getMonth()).toBe(8);
        expect(d.getDate()).toBe(25);
    });

    it('kort utan datum kommer inte med — motorn hoppar dem hellre än gissar', () => {
        const m = extractCatalogDates(BORGHOLM_ARCHIVE, 'https://www.borgholmsslott.se/evenemang/', CATALOG_SEL);
        expect(m.has('https://www.borgholmsslott.se/evenemang/spokvandring-pa-borgholms-slott')).toBe(false);
        expect(m.size).toBe(2);
    });
});

// Utsnitt ur havremagasinet.se/program/ (28/9): ett kort per TILLFÄLLE i
// kronologisk ordning; stängningskortet länkar till vernissagen.
const HAVRE_PROGRAM = `
<article class="h-grid-card"><a href="https://havremagasinet.se/event/vernissage-10-okt/"><h2>23 SEP - 9 OKT</h2><p>STÄNGT för omhängning</p></a></article>
<article class="h-grid-card"><a href="https://havremagasinet.se/event/skapa-pa-havre/"><h2>28 SEP</h2></a></article>
<article class="h-grid-card"><a href="https://havremagasinet.se/event/skapa-pa-havre/"><h2>5 OKT</h2></a></article>
<article class="h-grid-card"><a href="https://havremagasinet.se/event/vernissage-10-okt/"><h2>10 OKT</h2></a></article>
<article class="h-grid-card"><a href="https://havremagasinet.se/event/hostlov/"><h2>27 - 29 OKT</h2></a></article>
<article class="h-grid-card"><a href="https://havremagasinet.se/event/skapa-pa-havre/"><h2>14 DEC</h2></a></article>`;

describe('extractCatalogDates — kalender med ett kort per tillfälle', () => {
    beforeAll(() => { vi.useFakeTimers(); vi.setSystemTime(new Date(2026, 8, 28, 10, 0)); });
    afterAll(() => { vi.useRealTimers(); });
    const SEL = { itemSelector: 'article.h-grid-card', linkSelector: 'a', dateSelector: 'h2' };
    const md = (d?: Date) => d && [d.getFullYear(), d.getMonth() + 1, d.getDate()];

    it('återkommande aktivitet → första kommande tillfället, inte sista', () => {
        const m = extractCatalogDates(HAVRE_PROGRAM, 'https://havremagasinet.se/program/', SEL);
        expect(md(m.get('https://havremagasinet.se/event/skapa-pa-havre'))).toEqual([2026, 9, 28]);
    });

    it('intervallkort ger STARTdagen — passerad start ger plats åt nästa kort', () => {
        const m = extractCatalogDates(HAVRE_PROGRAM, 'https://havremagasinet.se/program/', SEL);
        expect(md(m.get('https://havremagasinet.se/event/hostlov'))).toEqual([2026, 10, 27]);
        // "23 SEP - 9 OKT" (stängt) gav förr slutdagen 9 okt åt vernissagen.
        expect(md(m.get('https://havremagasinet.se/event/vernissage-10-okt'))).toEqual([2026, 10, 10]);
    });
});

// Utsnitt ur morbylanga.se/aktiviteter/ (probat 2026-08-31): platsen står i en
// info-ruta med etiketten i <strong>, utan microdata.
const MORBYLANGA_PAGE = `
<html><body>
  <main><h1>Musikcafé på Ladan</h1><p>Välkommen på musikcafé.</p></main>
  <aside class="sidebar-right"><div class="card-wrap">
    <h4>Mer information</h4>
    <p><strong>Tid:</strong><span class="card-date-item">Fredag 4 sep 2026, 10.00-11.30</span></p>
    <p><strong>Plats:</strong>
    Ladan , Näckrosgatan 9 Färjestaden</p>
    <p><strong>Arrangör:</strong> Mörbylånga kommun</p>
  </div></aside>
</body></html>`;

describe('cheerioFallback — plats ur fet etikett', () => {
    it('läser "<strong>Plats:</strong> …" och normaliserar mellanslaget före kommat', () => {
        const ev = cheerioFallback(MORBYLANGA_PAGE, 'https://www.morbylanga.se/aktiviteter/musikcafe-pa-ladan/', 'Mörbylånga')!;
        expect(ev.venueName).toBe('Ladan, Näckrosgatan 9 Färjestaden');
        expect(ev.city).toBe('Mörbylånga');
    });

    it('plockar inte "Arrangör"-raden som plats', () => {
        const ev = cheerioFallback(MORBYLANGA_PAGE, 'https://www.morbylanga.se/aktiviteter/x/', 'Mörbylånga')!;
        expect(ev.venueName).not.toContain('Mörbylånga kommun');
    });

    it('sida utan platsetikett ger ingen venue (i stället för skräp)', () => {
        const html = '<html><body><main><h1>Event</h1><p>2026-09-04</p></main></body></html>';
        const ev = cheerioFallback(html, 'https://example.se/e/1', 'Kalmar')!;
        expect(ev.venueName).toBeUndefined();
    });
});

// Nedskalat utsnitt ur en riktig Kulturbolaget-detaljsida (probad 2026-08-31).
// Sidans EGET event har bara text i faktarutan; "Rekommenderade evenemang"-
// karusellen längst ned bär däremot full microdata per kort — startDate,
// location och egen h1. Det var korten som förgiftade extraktionen: 36 KB-event
// hamnade på 2026-09-09 och 26 på 2026-09-23, alla på fel spelplats.
const KB_PAGE = `<html><head><title>The Proclaimers | Kulturbolaget</title></head><body>
<article itemscope itemtype="http://schema.org/MusicEvent">
  <header><h1 itemprop="name">The Proclaimers</h1></header>
  <section>
    <div class="InformationBox__header">
      <div class="InformationBox__meta-data">
        <i class="material-icons InformationBox__meta-icon">calendar_today</i>
        <span class="InformationBox__meta-content">23 september</span>
      </div>
      <div class="InformationBox__meta-data" itemscope itemprop="location"
           itemtype="http://schema.org/PostalAddress">
        <i class="material-icons InformationBox__meta-icon">location_on</i>
        <span class="InformationBox__meta-content">Tr&auml;dg&aring;r'n,&nbsp;
          <span class="event-city" itemprop="addressLocality">G&ouml;teborg</span>
        </span>
      </div>
    </div>
    <ul class="Details"><li><i class="material-icons">schedule</i><span>18:00</span></li></ul>
  </section>
</article>
<section id="highlights">
  <div class="section-title"><h2>Rekommenderade evenemang</h2></div>
  <div class="highlight" itemscope itemtype="http://schema.org/MusicEvent">
    <a href="/konserter/2025/jazz-sabbath-mlm/"><h1 itemprop="name">Jazz Sabbath</h1></a>
    <h3><meta itemprop="startDate" content="2026-09-09T19:00">9 september</h3>
    <div itemscope itemprop="location" itemtype="http://schema.org/PostalAddress">
      <span itemprop="name">Inkonst</span>
      <span itemprop="addressLocality">Malm&ouml;</span>
    </div>
  </div>
  <div class="highlight" itemscope itemtype="http://schema.org/MusicEvent">
    <a href="/konserter/2025/jazz-sabbath-gbg/"><h1 itemprop="name">Jazz Sabbath</h1></a>
    <h3><meta itemprop="startDate" content="2026-09-10T18:00">10 september</h3>
  </div>
</section>
</body></html>`;

describe('cheerioFallback — "Rekommenderade evenemang" förgiftar inte sidan', () => {
    const URL = 'https://kulturbolaget.se/konserter/2026/the-proclaimers-gbg/';

    it('tar INTE karusellens startDate-microdata', () => {
        const ev = cheerioFallback(KB_PAGE, URL, 'Malmö')!;
        expect(ev.startDate.getMonth()).toBe(8);
        expect(ev.startDate.getDate()).toBe(23);   // sidans egen "23 september"
    });

    it('tar INTE karusellens venue', () => {
        const ev = cheerioFallback(KB_PAGE, URL, 'Malmö')!;
        expect(ev.venueName).not.toContain('Inkonst');
        expect(ev.venueName).toBe("Trädgår'n, Göteborg");
    });

    it('ligatur-ikoner ("location_on") följer inte med i platssträngen', () => {
        const ev = cheerioFallback(KB_PAGE, URL, 'Malmö')!;
        expect(ev.venueName).not.toMatch(/location_on|calendar_today/);
    });

    it('ort ur eventets egen microdata slår defaultCity', () => {
        const ev = cheerioFallback(KB_PAGE, URL, 'Malmö')!;
        expect(ev.city).toBe('Göteborg');
    });

    it('sida utan location-microdata behåller defaultCity', () => {
        const html = '<html><body><main><h1>Event</h1><p>4 september 2026</p></main></body></html>';
        expect(cheerioFallback(html, 'https://example.se/e/1', 'Kalmar')!.city).toBe('Kalmar');
    });

    it('rör inte huvudinnehållet när "relaterat"-rubriken saknas', () => {
        const html = KB_PAGE.replace('Rekommenderade evenemang', 'Om artisten');
        const ev = cheerioFallback(html, URL, 'Malmö')!;
        expect(ev.title).toBe('The Proclaimers');
    });
});

// Stockholm Lives arenasajter (hovetarena.se, aviciiarena.se …) lägger
// insläppet "Entréer öppnar" som FÖRSTA Event-nod i JSON-LD:n och själva
// matchen som andra. Före 2026-09-04 dödade blacklistträffen hela sidan.
const HOVET_PAGE = `<html><head><title>AIK Hockey - Hovet</title>
<script type="application/ld+json">{"@context":"https://schema.org","@graph":[
 {"@type":"SportsEvent","name":"Entréer öppnar","url":"https://hovetarena.se/evenemang/sport/aik-hockey/","startDate":"2026-09-04T18:00:00+02:00","location":{"@type":"Place","name":"Hovet"}},
 {"@type":"SportsEvent","name":"AIK - Sparta Sarpsborg (Försäsongsmatch)","url":"https://hovetarena.se/evenemang/sport/aik-hockey/","startDate":"2026-09-04T19:00:00+02:00","location":{"@type":"Place","name":"Hovet"},"image":["https://eventadmin.stockholmlive.com/uploads/img/x.jpg"]}
]}</script></head><body><main><h1>AIK Hockey</h1></main></body></html>`;

describe('extractFromHtml — blacklistad JSON-LD-nod diskvalificerar bara sig själv', () => {
    it('hoppar över "Entréer öppnar" och tar matchen som följer', () => {
        const ev = extractFromHtml(HOVET_PAGE, 'https://hovetarena.se/evenemang/sport/aik-hockey/', 'Stockholm')!;
        expect(ev).not.toBeNull();
        expect(ev.title).toBe('AIK - Sparta Sarpsborg (Försäsongsmatch)');
        expect(ev.startDate.toISOString()).toBe('2026-09-04T17:00:00.000Z');
        expect(ev.venueName).toBe('Hovet');
        expect(ev.city).toBe('Stockholm');
    });

    it('sida med ENBART junk-noder ger fortfarande inget event (ingen cheerio-återuppståndelse)', () => {
        const html = `<html><head><title>Kommunen</title>
<script type="application/ld+json">{"@type":"Event","name":"Startsida","url":"https://example.se/","startDate":"2026-09-10"}</script>
</head><body><main><h1>Startsida</h1><p>10 september 2026</p></main></body></html>`;
        expect(extractFromHtml(html, 'https://example.se/', 'Kalmar')).toBeNull();
    });
});

// Nedskalat utsnitt ur Norrköpings Konstmuseums detaljsida (probad 2026-09-11):
// sidans eget datum står bara som text i .calendar-date, och "Mer i
// kalendariet" längre ner är LÄNKKORT (<a class="calendar-item">) med egna
// datum. Rubriken ligger i en annan kolumn än korten. Före fixen fick ~88
// event kortens "fre 11 sep" + sidans egen klocktid.
const NKM_PAGE = `<html><head><title>Augustifesten: Familjedag i Skulpturparken | Evenemang på Norrköpings Konstmuseum</title></head><body>
<div class="fusion-row">
 <div class="fusion-title"><h1 class="fusion-title-heading">Augustifesten: Familjedag i Skulpturparken</h1></div>
 <div class="fusion-text"><p><div class="calendar-date"> lör 15 augusti kl 11:00&#8211;15:00 </div></p></div>
 <div class="fusion-text"><p>Välkommen till en dag i Skulpturparken med workshops och musik.</p></div>
</div>
<div class="fusion-row">
 <div class="fusion-title"><h2>Mer i kalendariet</h2></div>
</div>
<div class="fusion-row calendar-list">
 <a class="calendar-item link-decoration-hover" href="https://www.norrkopingskonstmuseum.se/kalender/fredagsvisning-subterranean-hunger/">
  <img src="https://www.norrkopingskonstmuseum.se/wp-content/uploads/x-150x150.jpg" />
  <div class="calendar-description"><h4><span>Fredagsvisning: Subterranean Hunger – Sara-Vide Ericson</span></h4>
  <span class="calendar-item-date"> fre 11 sep </span></div>
 </a>
 <a class="calendar-item link-decoration-hover" href="https://www.norrkopingskonstmuseum.se/kalender/lordagsvisning/">
  <img src="https://www.norrkopingskonstmuseum.se/wp-content/uploads/y-150x150.jpg" />
  <div class="calendar-description"><h4><span>Lördagsvisning</span></h4>
  <span class="calendar-item-date"> lör 12 sep </span></div>
 </a>
</div>
</body></html>`;

describe('cheerioFallback — "Mer i kalendariet"-korten förgiftar inte sidan', () => {
    const URL = 'https://www.norrkopingskonstmuseum.se/kalender/augustifesten-familjedag/';

    // cheerioFallback läser `new Date()` internt (ingen injicerbar NOW) och
    // årsgissningen/veckodagskontrollen beror på dagens datum. Fixturens
    // "15 augusti" resp. "fre 11 sep" måste bedömas mot SAMMA nu som när
    // fixturen skrevs (11 sep 2026, precis som systerblocket nedan) — annars
    // blir testet en tidsbomb som slår rött när båda datumen glidit förbi.
    beforeAll(() => { vi.useFakeTimers(); vi.setSystemTime(new Date(2026, 8, 11, 10, 0)); });
    afterAll(() => { vi.useRealTimers(); });

    it('tar sidans egna datum (15 augusti kl 11), inte kortens "fre 11 sep"', () => {
        const ev = cheerioFallback(NKM_PAGE, URL, 'Norrköping')!;
        expect(ev.startDate.getMonth()).toBe(7);    // augusti
        expect(ev.startDate.getDate()).toBe(15);
        expect(ev.startDate.getHours()).toBe(11);
    });

    it('titeln är sidans egen, inte ett korts', () => {
        expect(cheerioFallback(NKM_PAGE, URL, 'Norrköping')!.title).toBe('Augustifesten: Familjedag i Skulpturparken');
    });
});

// Söderköpingsguiden (12/10): en PASSERAD filmvisning (Vaiana, 12 juli) vars
// sida saknade Event-JSON-LD. Fritexten tog "Fler filmvisningar"-kortens
// "ons 14 okt" → 38 av 54 event på 2026-10-14. Nedskalat utsnitt ur
// soderkoping.guide/sv/evenemang/vaiana (probad 2026-10-12, JSON-LD bortplockad).
const SODERKOPING_PAGE = `<html><head><title>Vaiana | 12 juli 2026 | Söderköpingsguiden</title></head><body>
<main>
 <div><h1>Vaiana</h1><p>Njut av Disneys drama med människor som skådespelare.</p></div>
 <dl><div><dt>Tid<!-- -->:</dt><dd><span>14:00–15:55</span></dd></div><div><dt>När<!-- -->:</dt><dd><span>Söndag 12 juli 2026</span></dd></div><div><dt>Var<!-- -->:</dt><dd><span>Söderköpings Bio</span></dd></div></dl>
 <p>Evenemanget har passerat</p>
 <section><div><div><h2>Fler filmvisningar</h2><a href="/sv/evenemang/filmvisningar">Alla filmvisningar</a></div>
  <div><div><p><span>ons 14 okt · 13:00–14:47, 18:30–20:17</span></p></div><h3>Arkipelag</h3><div><span>Söderköpings Bio</span></div></div><a href="/sv/evenemang/arkipelag"><span>Läs mer om Arkipelag</span></a>
  <div><div><p><span>ons 14 okt · 15:30–17:56</span></p></div><h3>Fjord</h3><div><span>Söderköpings Bio</span></div></div><a href="/sv/evenemang/fjord"><span>Läs mer om Fjord</span></a>
 </div></section>
</main>
</body></html>`;

describe('cheerioFallback — "Fler filmvisningar"-korten förgiftar inte sidan', () => {
    const URL = 'https://www.soderkoping.guide/sv/evenemang/vaiana';
    beforeAll(() => { vi.useFakeTimers(); vi.setSystemTime(new Date(2026, 9, 12, 10, 0)); });
    afterAll(() => { vi.useRealTimers(); });

    it('tar sidans egna (passerade) 12 juli, inte kortens "ons 14 okt"', () => {
        const ev = cheerioFallback(SODERKOPING_PAGE, URL, 'Söderköping')!;
        expect(ev.startDate.getFullYear()).toBe(2026);
        expect(ev.startDate.getMonth()).toBe(6);    // juli → faller på fönsterfiltret
        expect(ev.startDate.getDate()).toBe(12);
    });

    it('"Fler filmer" räknas också som främmande lista', () => {
        const ev = cheerioFallback(SODERKOPING_PAGE.replace('Fler filmvisningar', 'Fler filmer'), URL, 'Söderköping')!;
        expect(ev.startDate.getMonth()).toBe(6);
    });
});

// Andra Konstmuseum-buggen (2026-09-11): gamla "Barnens Konstfredag"-sidor
// ("fre 10 april kl 14:00–16:00" — passerad fredag) kastades rätt av
// veckodagskontrollen, och fritexten tog då en utställningsperiod längre ner
// ("t.o.m. 6 februari 2027") + sidans klocktid → framtida kluster.
describe('dateFromDetailSelector — bara sidans eget datumfält', () => {
    const NOW = new Date(2026, 8, 11, 10, 0);   // fre 11 sep 2026
    const page = (own: string) => `<html><body><h1>Barnens Konstfredag: Grafik</h1>
<div class="calendar-date"> ${own} </div>
<p>Utställningen Healing the Earth pågår t.o.m. 6 februari 2027.</p></body></html>`;

    it('passerad fredag utan årtal → null (hoppas över), inte bannerns 6 februari 2027', () => {
        expect(dateFromDetailSelector(page('fre 10 april kl 14:00&#8211;16:00'), '.calendar-date', NOW)).toBeNull();
    });

    it('fritext-fallbacken hade tagit bannerns datum — det är därför fältet behövs', () => {
        const ev = cheerioFallback(page('fre 10 april kl 14:00&#8211;16:00'), 'https://www.norrkopingskonstmuseum.se/kalender/x/', 'Norrköping');
        expect(ev?.startDate.getFullYear()).toBe(2027);
    });

    it('kommande datum med rätt veckodag + klocktid', () => {
        const r = dateFromDetailSelector(page('fre 25 september kl 14:00&#8211;16:00'), '.calendar-date', NOW)!;
        expect([r.date.getFullYear(), r.date.getMonth(), r.date.getDate(), r.date.getHours()]).toEqual([2026, 8, 25, 14]);
        expect(r.hasTime).toBe(true);
    });

    it('datum utan klocktid → hasTime false', () => {
        expect(dateFromDetailSelector(page('lör 26 september'), '.calendar-date', NOW)!.hasTime).toBe(false);
    });

    it('fältet saknas → null', () => {
        expect(dateFromDetailSelector('<html><body><h1>X</h1><p>26 september</p></body></html>', '.calendar-date', NOW)).toBeNull();
    });

    // Malmö Arena 13/9: datumet ligger månad-FÖRST i tre divar
    // (januari / 30 / Kl 14:30) — texten blir "januari 30 Kl 14:30".
    it('månad-först ("januari 30 Kl 14:30") vänds och parsas', () => {
        const html = `<div class="event-single-view__datecost-container"><div><div>januari</div>
<div class="event-single-view__datecost-big">30</div><div>Kl 14:30</div></div></div>`;
        const r = dateFromDetailSelector(html, '.event-single-view__datecost-container', NOW)!;
        expect([r.date.getFullYear(), r.date.getMonth(), r.date.getDate(), r.date.getHours(), r.date.getMinutes()]).toEqual([2027, 0, 30, 14, 30]);
        expect(r.hasTime).toBe(true);
    });

    // Spritmuseum 28/9: dag-först följt av klockslag vändes till "24 17
    // oktober.00" → 17 oktober. Månad-först-vändningen får inte röra det.
    it('dag-först + klockslag ("24 oktober 17.00") vänds INTE', () => {
        const html = `<ul class="article-header_list-info"><li><em>750 sek (entré ingår)</em></li>
<li><em>24 oktober 17.00</em></li></ul>`;
        const r = dateFromDetailSelector(html, '.article-header_list-info', NOW)!;
        expect([r.date.getMonth(), r.date.getDate(), r.date.getHours()]).toEqual([9, 24, 17]);
    });

    it('månad-först följt av klockslag ("oktober 17.00") är inget datum', () => {
        expect(dateFromDetailSelector('<div class="d">oktober 17.00</div>', '.d', NOW)).toBeNull();
    });

    // Malmö Live 28/9: "Ons 29 Apr 20:00" är redan svensk ordning — vändningen
    // gjorde "Ons 29 20 Apr:00" (null) och "Ons 20 Maj 19:00" → 19 maj.
    it('dag FÖRE månaden + klockslag vänds inte', () => {
        const at = (t: string) => dateFromDetailSelector(`<span class="d">${t}</span>`, '.d', NOW)!;
        const a = at('Lör 3 Okt 18:00');
        expect([a.date.getFullYear(), a.date.getMonth(), a.date.getDate(), a.date.getHours()]).toEqual([2026, 9, 3, 18]);
        expect(a.hasTime).toBe(true);
        const b = at('Tors 20 Maj 19:00');
        expect([b.date.getFullYear(), b.date.getMonth(), b.date.getDate(), b.date.getHours()]).toEqual([2027, 4, 20, 19]);
        const c = at('Fre 20 november 19:30');
        expect([c.date.getMonth(), c.date.getDate(), c.date.getHours(), c.date.getMinutes()]).toEqual([10, 20, 19, 30]);
    });

    it('första KOMMANDE föreställning via :has-selektor (passerade märkta)', () => {
        const html = `<div class="event--dates">
<div class="event--date"><span class="event--date--detail">Ons 9 Sep 19:00</span><span class="event--passed">Passerat</span></div>
<div class="event--date"><span class="event--date--detail">Lör 3 Okt 18:00</span></div>
<div class="event--date"><span class="event--date--detail">Sön 4 Okt 15:00</span></div></div>`;
        const r = dateFromDetailSelector(html, '.event--date:not(:has(.event--passed)) .event--date--detail', NOW)!;
        expect([r.date.getMonth(), r.date.getDate(), r.date.getHours()]).toEqual([9, 3, 18]);
        const allPassed = html.replace(/<span class="event--date--detail">(?:Lör|Sön)[^<]*<\/span>/g, '');
        expect(dateFromDetailSelector(allPassed, '.event--date:not(:has(.event--passed)) .event--date--detail', NOW)).toBeNull();
    });

    it('månad-först med flera föreställningar — första vinner', () => {
        const html = `<div class="dc"><div><div>oktober</div><div>30</div><div>Kl 19:30</div></div>
<div><div>oktober</div><div>31</div><div>Kl 15:00</div></div></div>`;
        const r = dateFromDetailSelector(html, '.dc', NOW)!;
        expect([r.date.getMonth(), r.date.getDate(), r.date.getHours()]).toEqual([9, 30, 19]);
    });
});

// Artipelag 12/10: fritext-fallbacken tog "Mer på gång"-kortets "27 mar 2026 –
// 31 okt 2026" (en ANNAN utställning) → 20 av 20 på 2026-10-31.
describe('dateFromDetailSelector med rangeStart — utställningsperiod (Artipelag)', () => {
    const NOW = new Date(2026, 9, 12, 10, 0);   // mån 12 okt 2026
    const SEL = '[id^="standalone-block-header-calendar-"] .is-style-preamble-large';
    const page = (period: string) => `<html><body><main><article class="calendar-article">
<section id="standalone-block-header-calendar-4691" class="block standalone-block-header"><div class="block-header__content">
<p class="wp-block-paragraph is-style-pre-heading">Utställning</p>
<h1 class="wp-block-heading">Roy Andersson</h1>
<p class="wp-block-paragraph is-style-preamble-large uppercase">${period}</p></div></section>
<section class="block standalone-block-header"><p class="is-style-preamble-large wp-block-paragraph">Roy Andersson (f. 1943) är en svensk filmskapare.</p></section>
<section class="block calendar-list"><h2>Mer på gång</h2><article class="calendar-listing__item">
<h3>MUCHA – Beyond Art Nouveau</h3><p class="is-style-pre-heading mb-6!">27 mar 2026 – 31 okt 2026</p></article></section>
</article></main></body></html>`;
    const ymd = (d: Date) => [d.getFullYear(), d.getMonth() + 1, d.getDate()];
    // cheerioFallback räknar "framtida" mot systemklockan — lås den till
    // fixturens dag, annars tidsbomb när kortets 31 okt glidit förbi.
    beforeAll(() => { vi.useFakeTimers(); vi.setSystemTime(NOW); });
    afterAll(() => { vi.useRealTimers(); });

    it('passerad utställning → sitt eget (passerade) startdatum, inte kortets 31 okt', () => {
        const r = dateFromDetailSelector(page('13 jan 2023 – 30 apr 2023'), SEL, NOW, { rangeStart: true })!;
        expect(ymd(r.date)).toEqual([2023, 1, 13]);
        expect(r.hasTime).toBe(false);
    });

    it('fritext-fallbacken hade tagit kortets datum — det är därför fältet behövs', () => {
        const ev = cheerioFallback(page('13 jan 2023 – 30 apr 2023'), 'https://artipelag.se/pa-gang/utstallning/roy-andersson/', 'Värmdö');
        expect(ymd(ev!.startDate)).toEqual([2026, 10, 31]);
    });

    it('pågående utställning → STARTdagen (klipps av fönstret), inte slutdagen', () => {
        const period = '10 okt 2026 – 11 apr 2027';
        expect(ymd(dateFromDetailSelector(page(period), SEL, NOW, { rangeStart: true })!.date)).toEqual([2026, 10, 10]);
        // Utan flaggan: första framtida datum = slutdagen (oförändrat för andra källor).
        expect(ymd(dateFromDetailSelector(page(period), SEL, NOW)!.date)).toEqual([2027, 4, 11]);
    });

    it('kommande utställning → startdagen', () => {
        expect(ymd(dateFromDetailSelector(page('24 okt 2026 – 7 mar 2027'), SEL, NOW, { rangeStart: true })!.date)).toEqual([2026, 10, 24]);
    });

    it('"Permanent" och sidor utan rubrikblocket → null (hoppas över)', () => {
        expect(dateFromDetailSelector(page('Permanent'), SEL, NOW, { rangeStart: true })).toBeNull();
        expect(dateFromDetailSelector('<html><body><h1>Konstmuseum på Värmdö</h1><p>9 okt 2026 – 15 nov 2026</p></body></html>', SEL, NOW, { rangeStart: true })).toBeNull();
    });
});

describe('Växjö-sluttiden: SiteVision-props skriver endDate före startDate', () => {
    // Nedskalat ur upplev.vaxjo.se (Tengstrandfestivalen 5/10, 19.00-20.00).
    // Sidans ld+json är inte schema.org → cheerioFallback, vars textskanning
    // tar med <script> och hittade endDate först.
    const PAGE = `<html><head><title>Tengstrandfestivalen: Staffan Mårtensson - Växjös officiella upplevelseguide</title></head>
<body><main><h1>Tengstrandfestivalen: Staffan Mårtensson</h1>
<script>AppRegistry.registerInitialState('12.x',{"next":{"date":"5","endDate":"2027-10-05T20:00","city":"Växjö","startTime":"19.00","endTime":"20.00","place":"Nygatan 6","startDate":"2027-10-05T19:00","title":"Tengstrandfestivalen: Staffan Mårtensson"}});</script>
</main></body></html>`;

    it('eventet får starttiden, inte sluttiden', () => {
        const ev = cheerioFallback(PAGE, 'https://upplev.vaxjo.se/evenemang/evenemang/2026-08-19-x', 'Växjö')!;
        const s = ev.startDate;
        expect([s.getMonth(), s.getDate(), s.getHours(), s.getMinutes()]).toEqual([9, 5, 19, 0]);
    });

    it('rör inte ett datum som inte är ett endDate', () => {
        const picked = new Date('2027-10-05T19:00');
        expect(startInsteadOfEnd(PAGE, picked)).toBe(picked);
    });

    it('byter aldrig till en annan dags startDate (relaterade evenemang)', () => {
        const html = '{"endDate":"2027-10-05T20:00"} {"startDate":"2027-10-04T18:00"}';
        const picked = new Date('2027-10-05T20:00');
        expect(startInsteadOfEnd(html, picked)).toBe(picked);
    });
});

describe('cheerioFallback - titel med eget bindestreck slår logga-h1:an', () => {
    // upplev.vaxjo.se 28/9: första h1 är loggan, sidtiteln har bindestreck i
    // själva eventnamnet → 19 event hette "Upplev Växjö".
    const PAGE = `<html><head><title>Kicki i Soläng – en helt vanlig person från Småland - Växjös officiella upplevelseguide</title>
<meta property="og:title" content="Kicki i Soläng – en helt vanlig person från Småland"></head>
<body><header><h1> <b>Upplev Växjö</b> </h1></header>
<main><h1>Kicki i Soläng – en helt vanlig person från Småland</h1><p>30 september 2027 kl 18.00</p></main></body></html>`;

    it('eventets h1 vinner, inte sajtloggan', () => {
        const ev = cheerioFallback(PAGE, 'https://upplev.vaxjo.se/evenemang/evenemang/2026-08-27-kicki', 'Växjö')!;
        expect(ev.title).toBe('Kicki i Soläng – en helt vanlig person från Småland');
    });
});

// Visit Isabergsregionen 28/9: sidorna saknar location-markup och allt landade
// på Gislaveds centroid — även Torghusets event i Smålandsstenar.
describe('applyTitlePlaces', () => {
    const rules = [
        { re: /torghuset/i, city: 'Smålandsstenar', venue: 'Torghuset Smålandsstenar' },
        { re: /smålandsstenar/i, city: 'Smålandsstenar' },
        { re: /anderstorp/i, city: 'Anderstorp' },
    ];
    const ev = (title: string, extra: Record<string, unknown> = {}) =>
        ({ title, url: 'https://x.se/e', startDate: new Date(), city: 'Gislaved', ...extra }) as any;

    it('Torghuset → Smålandsstenar med regelns venue', () => {
        const e = ev('Soppbio, Torghuset Smålandsstenar');
        applyTitlePlaces(e, rules, 'Gislaved');
        expect(e.city).toBe('Smålandsstenar');
        expect(e.venueName).toBe('Torghuset Smålandsstenar');
    });

    it('venue ur titelns komma-suffix när regeln saknar venue', () => {
        const e = ev('Näverworkshop, Anderstorps bibliotek');
        applyTitlePlaces(e, rules, 'Gislaved');
        expect(e.city).toBe('Anderstorp');
        expect(e.venueName).toBe('Anderstorps bibliotek');
    });

    it('suffix som bara är orten → city men ingen venue', () => {
        const e = ev('Berättelsen om Fornbolmen, Smålandsstenar');
        applyTitlePlaces(e, rules, 'Gislaved');
        expect(e.city).toBe('Smålandsstenar');
        expect(e.venueName).toBeUndefined();
    });

    it('ort i löptext utan komma → bara city', () => {
        const e = ev('Jobbmässa i Smålandsstenar');
        applyTitlePlaces(e, rules, 'Gislaved');
        expect(e.city).toBe('Smålandsstenar');
        expect(e.venueName).toBeUndefined();
    });

    it('rör inte sidans egen ort eller venue', () => {
        const own = ev('Soppbio på Torghuset', { city: 'Värnamo' });
        applyTitlePlaces(own, rules, 'Gislaved');
        expect(own.city).toBe('Värnamo');
        const venue = ev('Konsert, Smålandsstenar', { venueName: 'Kyrkan' });
        applyTitlePlaces(venue, rules, 'Gislaved');
        expect(venue.venueName).toBe('Kyrkan');
        expect(venue.city).toBe('Smålandsstenar');
    });

    it('ort ur sidans venue när titeln saknar ort', () => {
        const e = ev('Konsert med kören', { venueName: 'Anderstorps kyrka' });
        applyTitlePlaces(e, rules, 'Gislaved');
        expect(e.city).toBe('Anderstorp');
        expect(e.venueName).toBe('Anderstorps kyrka');
    });

    it('ingen träff → oförändrat', () => {
        const e = ev('Hur redo är du?, Torget i Gislaved');
        applyTitlePlaces(e, rules, 'Gislaved');
        expect(e.city).toBe('Gislaved');
        expect(e.venueName).toBeUndefined();
    });
});

// Visit Isabergsregionen 28/9: nya sajtens datumfält är "26-10-02 12:30 - 15:00".
describe('dateFromDetailSelector - numeriskt ÅÅ-MM-DD', () => {
    const now = new Date('2026-09-28T12:00:00');
    const at = (t: string) => dateFromDetailSelector(`<div class="d">${t}</div>`, '.d', now);

    it('ÅÅ-MM-DD med klockslag → rätt dag och tid', () => {
        const r = at('26-10-02 <div class="time">12:30 - 15:00</div>')!;
        expect([r.date.getFullYear(), r.date.getMonth(), r.date.getDate(), r.date.getHours(), r.date.getMinutes()]).toEqual([2026, 9, 2, 12, 30]);
        expect(r.hasTime).toBe(true);
    });

    it('start–slut utan tid → startdagen, ingen tid', () => {
        const r = at('26-10-21 26-10-22')!;
        expect([r.date.getMonth(), r.date.getDate()]).toEqual([9, 21]);
        expect(r.hasTime).toBe(false);
    });

    it('ÅÅÅÅ-MM-DD fungerar också; ogiltig månad rörs inte', () => {
        expect(at('2026-11-07')!.date.getDate()).toBe(7);
        expect(at('26-13-02')).toBeNull();
    });
});

describe('cheerioFallback - reservdatum ur datumfältet', () => {
    const html = '<html><head><title>Den stora schlagerfesten</title></head><body><h1>Den stora schlagerfesten</h1><p>En glittrande kavalkad.</p></body></html>';
    it('utan löptextdatum → null, med reservdatum → event', () => {
        expect(cheerioFallback(html, 'https://x.se/e')).toBeNull();
        const d = new Date('2026-11-07T00:00:00');
        const ev = cheerioFallback(html, 'https://x.se/e', 'Gislaved', d);
        expect(ev?.title).toBe('Den stora schlagerfesten');
        expect(ev?.startDate.getTime()).toBe(d.getTime());
    });
});

// Utsnitt ur bastad.com/evenemangskalender (Statamic, probad 2026-09-28): hela
// kalendern ligger som JS-array med json_encode-escapade snedstreck.
describe('extractJsonCatalogUrls - JSON-escapade snedstreck', () => {
    const js = `var BASTAD_EVENTS = [
    { id: "e878", title: "KULTURNATT i B\\u00e5stad", date: "2026-10-10",
      listBookingUrl: null, url: "\\/events\\/kulturnatt-i-bastad",
      image: "/assets/kulturnatten.jpg" },
    ];
    var SEARCH = [{ type: 'event', url: "https:\\/\\/bastad.com\\/events\\/kulturnatt-i-bastad" },
                  { type: 'event', url: "https:\\/\\/bastad.com\\/events\\/oppen-atelje3" }];`;
    const urls = extractJsonCatalogUrls(js, 'https://bastad.com/evenemangskalender').map(e => e.url);

    it('avkodar \\/ och löser relativa paths mot katalogens origin', () => {
        expect(urls).toContain('https://bastad.com/events/kulturnatt-i-bastad');
        expect(urls).toContain('https://bastad.com/events/oppen-atelje3');
        expect(urls).toContain('https://bastad.com/assets/kulturnatten.jpg');
    });

    it('relativ + absolut form av samma URL slås ihop', () => {
        expect(urls.filter(u => u.endsWith('/kulturnatt-i-bastad'))).toHaveLength(1);
    });

    it('vanlig JSON utan escapning fungerar som förut (Studiefrämjandet-formen)', () => {
        const r = extractJsonCatalogUrls('{"hits":[{"url":"/kurser/a-b-c"},{"u":"https://x.se/y/z"}]}', 'https://x.se/sok');
        expect(r.map(e => e.url)).toEqual(['https://x.se/kurser/a-b-c', 'https://x.se/y/z']);
    });
});

// Utsnitt ur bastad.com/events/kulturnatt-i-bastad (28/9): meta-description är
// sajtvid, den riktiga texten ligger i .article-body med <br />-radbrytningar.
describe('descFromDetailSelector', () => {
    const html = `<html><head><meta name="description" content="Allt om Båstad - besöksmål, evenemang, leder, boende och näringsliv på Bjärehalvön."></head><body>
        <h2>KULTURNATT i Båstad</h2>
        <div class="article-body">KULTURNATT i Båstad är en kväll där konst, musik &amp; kultur får ta plats!<br />
<br />
Programmet hittar du på vår hemsida.</div></body></html>`;

    it('tar brödtexten, <br> blir mellanslag, entiteter avkodas', () => {
        expect(descFromDetailSelector(html, '.article-body'))
            .toBe('KULTURNATT i Båstad är en kväll där konst, musik & kultur får ta plats! Programmet hittar du på vår hemsida.');
    });

    it('saknat eller för kort fält → null (meta-beskrivningen behålls)', () => {
        expect(descFromDetailSelector(html, '.finns-inte')).toBeNull();
        expect(descFromDetailSelector('<div class="b">Kort.</div>', '.b')).toBeNull();
    });

    // Ticksters markup (Billy Opel, Växjö Teater 21/10) med påhittad text:
    // meta-description är en mall, texten står i #event-description och
    // blockets sista stycke är "Framträdanden av <artist>".
    const tickster = (body: string) => `<html><head>
<meta name="description" content="Billy Opel - V&#228;xj&#246; Teater p&#229; V&#228;xj&#246; Teater i V&#228;xj&#246; den 20 november - Tickster.com" />
</head><body><div id="event-description">
    ${body}
    <p itemprop="description">
        <span class="title">Framtr&#228;danden av</span>
        <span class="contents"><a class="performer" href="/se/sv/events/with/billy%20opel">Billy Opel</a></span>
    </p>
</div></body></html>`;

    it('Tickster: tar #event-description utan Framträdanden-raden', () => {
        const page = tickster(`<p>En kväll med visor om
takboxar och bröllop.</p>
<p>Välkommen!</p>`);
        expect(descFromDetailSelector(page, '#event-description', 'p:has(.performer)'))
            .toBe('En kväll med visor om takboxar och bröllop. Välkommen!');
    });

    it('Tickster utan egen text → null, inte artistraden', () => {
        expect(descFromDetailSelector(tickster(''), '#event-description', 'p:has(.performer)')).toBeNull();
    });
});

// upplev.vaxjo.se:s SiteVision-mall (#391, 8/12) med påhittad text: meta och
// JSON-LD bär bara ingressen, brödtexten står i blocket efter #Brodtext och
// priset i faktarutan.
describe('upplev.vaxjo.se: ingress + brödtext och faktarutans pris (#391)', () => {
    const BODY_SEL = '#Brodtext + .sv-text-portlet-content';
    const LEAD_SEL = '#Ingress + .sv-text-portlet-content';
    const PRICE_SEL = '.uv-listpage-info__value-icon--price + .uv-listpage-info__value-text';
    const page = (lead: string, price: string) => `<html><head>
<meta property="og:description" content="${lead}" /></head><body>
<div class="sv-text-portlet"><div id="Rubrik"></div><div class="sv-text-portlet-content"><h1>Julkväll på bowlinghallen</h1></div></div>
<div class="sv-text-portlet"><div id="Ingress"><!-- Ingress --></div><div class="sv-text-portlet-content"><p class="uv-preamble">${lead}</p></div></div>
<div class="sv-text-portlet"><div id="Arrangor"></div><div class="sv-text-portlet-content"><p class="uv-preamble">Arrangör: Bowlinghallen</p></div></div>
<div class="sv-text-portlet"><div id="Brodtext"><!-- Brödtext --></div><div class="sv-text-portlet-content"><p class="normal">Först äter ni julbord, sedan spelar ni bowling i lag. <br><br> Barn får vara med i en vuxens lag.</p></div></div>
<div class="uv-listpage-info__value"><span class="uv-listpage-info__value-icon uv-listpage-info__value-icon--price"></span>
<span class="uv-listpage-info__value-text">${price}</span></div>
</body></html>`;
    const BODY = 'Först äter ni julbord, sedan spelar ni bowling i lag. Barn får vara med i en vuxens lag.';

    it('brödtexten ur blocket efter #Brodtext, inte arrangörsraden', () => {
        expect(descFromDetailSelector(page('Julbord &amp; lagtävling', ''), BODY_SEL)).toBe(BODY);
    });

    it('ingressen först, med punkt när den saknar skiljetecken', () => {
        const html = page('Julbord &amp; lagtävling', '');
        expect(withLeadText(html, LEAD_SEL, BODY, 'Julkväll på bowlinghallen'))
            .toBe(`Julbord & lagtävling. ${BODY}`);
        const med = page('Julbord och lagtävling!', '');
        expect(withLeadText(med, LEAD_SEL, BODY, 'Julkväll på bowlinghallen'))
            .toBe(`Julbord och lagtävling! ${BODY}`);
    });

    it('ingressen hoppas över när den är titeln eller redan brödtextens början', () => {
        expect(withLeadText(page('Julkväll på bowlinghallen', ''), LEAD_SEL, BODY, 'Julkväll på bowlinghallen')).toBe(BODY);
        expect(withLeadText(page('Först äter ni julbord', ''), LEAD_SEL, BODY, 'Julkväll på bowlinghallen')).toBe(BODY);
        expect(withLeadText(page('', ''), LEAD_SEL, BODY, 'Julkväll på bowlinghallen')).toBe(BODY);
    });

    it('svepet byter ut den sparade ingressen mot ingress + brödtext', () => {
        const fresh = withLeadText(page('Julbord &amp; lagtävling', ''), LEAD_SEL, BODY, 'Julkväll på bowlinghallen');
        expect(pickBetterDescription('Julbord & lagtävling', fresh)).toBe(fresh);
        const lang = 'Bowlinghallen firar 30 år med ett stort julkalas för alla';
        const fresh2 = withLeadText(page(lang, ''), LEAD_SEL, BODY, 'Julkväll på bowlinghallen');
        expect(pickBetterDescription(lang, fresh2)).toBe(fresh2);
    });

    it('faktarutans pris: bara beloppet läses, text före beloppet inte', () => {
        expect(priceFromDetailSelector(page('x', '695 kr'), PRICE_SEL)).toBe('695 kr');
        expect(priceFromDetailSelector(page('x', 'Gratis'), PRICE_SEL)).toBe('Gratis');
        expect(priceFromDetailSelector(page('x', 'Julbord från 532 kr'), PRICE_SEL)).toBeUndefined();
    });
});

describe('Tickster-sidfotens kontorsadress (2/10)', () => {
    // Tickster-sida UTAN Google Maps-länk: venue + ort i location-microdata,
    // sidfoten med Tickster AB:s Magasinsgatan 8. Förr blev sidfoten
    // eventets adress och "Magasinsgatan 8, Växjö" geokodades först.
    const PAGE = `<html><head><title>Mårten Cvetkovic | Tickster</title>
<script type="application/ld+json">{"@type":"Event","name":"Mårten Cvetkovic","startDate":"2026-10-20T19:00:00+02:00","location":{"@type":"Place","name":"Växjö Teater"}}</script>
</head><body>
<span itemscope itemtype="http://schema.org/Place" itemprop="location"><span itemprop="name">Växjö Teater</span> i
<span itemprop="address" itemscope itemtype="http://schema.org/PostalAddress"><span itemprop="addressLocality">Växjö</span></span></span>
<footer><p>Tickster AB, Magasinsgatan 8, 411 18 Göteborg</p></footer>
</body></html>`;

    it('Tickster-sidans fallback-adress blir INTE sidfotens kontor', () => {
        const ev = extractFromHtml(PAGE, 'https://www.tickster.com/se/sv/events/ef2xwnlx2u3z/2026-10-20/marten', 'Göteborg')!;
        expect(ev).not.toBeNull();
        expect(ev.venueName).toBe('Växjö Teater');
        expect(ev.address).toBeUndefined();
    });

    it('vakten är snäv: bara Magasinsgatan 8 på tickster.com', () => {
        expect(isVendorFooterAddress('Magasinsgatan 8', 'https://www.tickster.com/se/sv/events/x')).toBe(true);
        expect(isVendorFooterAddress('Storgatan 8', 'https://www.tickster.com/se/sv/events/x')).toBe(false);
        // Fat Daves på Magasinsgatan 8 i Malmö — egen sajt, riktig adress
        expect(isVendorFooterAddress('Magasinsgatan 8', 'https://fatdaves.se/event/x')).toBe(false);
        expect(isVendorFooterAddress('Magasinsgatan 8', 'inte en url')).toBe(false);
    });
});

describe('applyDetailPlace (NBV:s eventkort, 12/10)', () => {
    const SEL = 'section.bg-blue-100[aria-labelledby^="eventcard-title"] p.flex-col';
    // Utsnitt ur nbv.se/arrangemang/tisdagstraffar-pa-ersboda/: huvudkortet med
    // adressen + ett "Fler arrangemang"-kort med SIN ort i samma <p>-slot.
    const card = (lines: string) => `
<section aria-labelledby="eventcard-title-7534" class="flex flex-col w-full bg-blue-100 px-horizontal-blocks md:px-12">
 <h2 id="eventcard-title-7534">Om arrangemanget</h2>
 <div class="flex gap-2 items-center">${lines}</div>
 <time datetime="2026-09-29">2026-09-29</time>
</section>`;
    const RELATED = `<h2>Fler arrangemang</h2>
<section aria-labelledby="eventcard-title-6897" class="flex flex-col h-full w-full">
 <p class="flex flex-col text-start text-base font-normal">Skellefteå</p>
</section>`;

    it('venue, adress och postort ur huvudkortet — inte "Fler arrangemang"-kortens ort', () => {
        const html = card(`<p class="flex flex-col text-start text-base font-normal">
  <span class="text-start">Ersboda Folkets Hus, Byttgr&auml;nd 13</span>
   <span class="text-start">906 27  UME&Aring;</span>
  </p>`) + RELATED;
        const e = ev({ venueName: 'Gissning ur sidtexten', address: 'Byttgränd 13' });
        expect(applyDetailPlace(html, SEL, e)).toBe(true);
        expect(e.venueName).toBe('Ersboda Folkets Hus');
        expect(e.address).toBe('Ersboda Folkets Hus, Byttgränd 13');
        expect(e.city).toBe('Umeå');
    });

    it('huvudkort utan platsrad → orten lånas INTE från ett annat kort', () => {
        const e = ev({ city: undefined });
        expect(applyDetailPlace(card('') + RELATED, SEL, e)).toBe(false);
        expect(e.city).toBeUndefined();
    });

    it('"Online" i blocket rensar sidtextens platsgissningar', () => {
        const e = ev({ venueName: 'Gissning', address: 'Storgatan 1' });
        applyDetailPlace(card('<p class="flex flex-col"><span>Online</span></p>'), SEL, e);
        expect(e.venueName).toBeUndefined();
        expect(e.address).toBeUndefined();
    });

    it('rader avskilda med <br>, och hoplimmade <span>-rader', () => {
        const e = ev();
        applyDetailPlace('<div class="plats">Jönköpings bibliotek, Dag Hammarskjölds plats 1<br>55322 Jönköping.</div>', '.plats', e);
        expect(e).toMatchObject({ venueName: 'Jönköpings bibliotek', city: 'Jönköping' });
        const g = ev();
        applyDetailPlace('<p class="plats"><span>Källgatan 11</span><span>826 30 Söderhamn</span></p>', '.plats', g);
        expect(g).toMatchObject({ venueName: 'Källgatan 11', city: 'Söderhamn' });
    });
});

// 1/11 2026: datum och plats som bara finns i sidans inbäddade data.
describe('dateFromDetailRegex — datum ur inbäddad data', () => {
    const NOW = new Date(2026, 10, 1, 12, 0);   // sön 1 nov 2026

    it('Trollhättans RSC-ström: ISO med Z tolkas exakt (UTC → lokal tid)', () => {
        const html = 'x{\\"ticksterEvent\\":{\\"id\\":\\"7z\\",\\"startUtc\\":\\"$D2026-11-29T15:00:00.000Z\\",\\"endUtc\\":\\"$D2026-11-29T17:00:00.000Z\\"}}';
        const re = /\\"startUtc\\":\\"\$D(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z)\\"/;
        const r = dateFromDetailRegex(html, re, NOW)!;
        expect(r.date.toISOString()).toBe('2026-11-29T15:00:00.000Z');
        expect(r.hasTime).toBe(true);
    });

    it('Vemdalens occurrences: flera tillfällen → första kommande, med klockslag', () => {
        const html = 'occurrences:$R[109]=[$R[110]={date:"25 oktober 2026",time:"17:00–20:00"},$R[111]={date:"8 november 2026",time:"17:00–20:00"},$R[112]={date:"15 november 2026",time:"17:00–20:00"}],organizer:$R[115]={name:"Björns Kök"}';
        const r = dateFromDetailRegex(html, /occurrences:\$R\[\d+\]=\[((?:\$R\[\d+\]|[^\]])*)\]/, NOW)!;
        expect([r.date.getFullYear(), r.date.getMonth(), r.date.getDate(), r.date.getHours()]).toEqual([2026, 10, 8, 17]);
        expect(r.hasTime).toBe(true);
    });

    it('intervall utan klockslag ("27 november–28 november 2026") → startdagen, hasTime false', () => {
        const html = 'occurrences:$R[109]=[$R[110]={date:"27 november–28 november 2026"}],organizer:$R[111]={}';
        const r = dateFromDetailRegex(html, /occurrences:\$R\[\d+\]=\[((?:\$R\[\d+\]|[^\]])*)\]/, NOW, { rangeStart: true })!;
        expect([r.date.getMonth(), r.date.getDate()]).toEqual([10, 27]);
        expect(r.hasTime).toBe(false);
    });

    it('ingen träff eller inget datum i gruppen → null', () => {
        expect(dateFromDetailRegex('<p>inget</p>', /occurrences:\[([^\]]*)\]/, NOW)).toBeNull();
        expect(dateFromDetailRegex('occurrences:[{foo:"bar"}]', /occurrences:\[([^\]]*)\]/, NOW)).toBeNull();
    });
});

describe('applyDetailPlaceRegex — plats ur inbäddad data (Vemdalen)', () => {
    const html = 'placeName:"Björns Kök",addressLines:$R[117]=["Åsgatan 4","846 71 Vemdalen"],mapLat:62.4495666,mapLng:13.8607021}}';
    const rx = {
        venue: /placeName:"([^"]+)"/,
        address: /addressLines:\$R\[\d+\]=\[([^\]]+)\]/,
        coords: /mapLat:(-?\d{1,2}\.\d+),mapLng:(-?\d{1,3}\.\d+)/,
    };
    const base = (): RawEvent => ({ title: 'Söndagsmiddag', startDate: new Date(2026, 10, 8), url: 'https://vemdalen.se/evenemang/x', city: 'Vemdalen' });

    it('venue, adress utan citattecken, postort och koordinater', () => {
        const ev = base();
        expect(applyDetailPlaceRegex(html, rx, ev)).toBe(true);
        expect(ev.venueName).toBe('Björns Kök');
        expect(ev.address).toBe('Åsgatan 4, 846 71 Vemdalen');
        expect(ev.city).toBe('Vemdalen');
        expect(ev.coords).toEqual([62.4495666, 13.8607021]);
    });

    it('koordinater utanför Norden ignoreras, inget block → false och orört', () => {
        const ev = base();
        expect(applyDetailPlaceRegex('mapLat:40.7,mapLng:-74.0', { coords: rx.coords }, ev)).toBe(false);
        expect(ev.coords).toBeUndefined();
        expect(ev.venueName).toBeUndefined();
    });
});

describe('catalogPostBody — {{today}} i POST-kroppen (Konserthuset)', () => {
    it('byter platshållaren mot lokalt YYYY-MM-DD', () => {
        expect(catalogPostBody('date={{today}}&skip=0&take=200', new Date(2026, 10, 1, 23, 30)))
            .toBe('date=2026-11-01&skip=0&take=200');
    });
});

describe('extractJsonCatalogUrls — HTML inbäddad i JSON-sträng', () => {
    it('Konserthusets {"html": "…href=\\"…\\"…"}: escapade citattecken och snedstreck avkodas', () => {
        const json = '{"html":"<li><a href=\\"https://www.konserthuset.se/program-och-biljetter/kalender/konsert/2026/x/20261108-1930/\\">x</a><a href=\\"\\/program-och-biljetter\\/kalender\\/konsert\\/2026\\/y\\/20261110-2000\\/\\">y</a></li>"}';
        const urls = extractJsonCatalogUrls(json, 'https://www.konserthuset.se/CalendarSlideBlock/LoadMore/').map((e) => e.url);
        expect(urls).toContain('https://www.konserthuset.se/program-och-biljetter/kalender/konsert/2026/x/20261108-1930/');
        expect(urls).toContain('https://www.konserthuset.se/program-och-biljetter/kalender/konsert/2026/y/20261110-2000/');
    });
});

describe('extractCatalogDates — datumbricka med månaden först (Tingsryd)', () => {
    it('"nov 1" i brickan ger 1 november', () => {
        const html = `<div class="js-async-posts">
  <div class="c-element"><a class="c-card" href="https://tingsryd.se/evenemang/bio-i-konga/">
    <div class="c-datebadge__container"><span class="c-datebadge__month"> nov </span><span class="c-datebadge__date"> 1 </span></div>
    <h2>BIO i Konga</h2></a></div>
  <div class="c-element"><a class="c-card" href="https://tingsryd.se/evenemang/hostfest/">
    <div class="c-datebadge__container"><span class="c-datebadge__month"> dec </span><span class="c-datebadge__date"> 12 </span></div>
    <h2>Höstfest</h2></a></div>
</div>`;
        const dates = extractCatalogDates(html, 'https://tingsryd.se/evenemang/', { itemSelector: '.js-async-posts > .c-element', linkSelector: 'a.c-card', dateSelector: '.c-datebadge__container' });
        const a = dates.get('https://tingsryd.se/evenemang/bio-i-konga')!;
        const b = dates.get('https://tingsryd.se/evenemang/hostfest')!;
        expect([a.getMonth(), a.getDate()]).toEqual([10, 1]);
        expect([b.getMonth(), b.getDate()]).toEqual([11, 12]);
    });
});

// Falkenberg (#228, 13/11 2026): utsnitt ur riktiga detaljsidor. Kartlänken är
// WordPress-kodad (&#038;), platsraden "Lokal - Gata - Ort - Postnr" och priset
// står i en tabell utan etikett i löptexten.
describe('Falkenbergs detaljsidor', () => {
    const PLACE_RX = {
        venue: /<!-- Location Information -->\s*<div[^>]*>\s*([^<]+?)\s+-\s+(?:(?! - )[^<])+\s+-\s+(?:(?! - )[^<])+\s+-\s+\d{3} ?\d{2}\s*</,
        address: /<!-- Location Information -->\s*<div[^>]*>\s*[^<]+?\s+-\s+((?:(?! - )[^<])+\s+-\s+(?:(?! - )[^<])+\s+-\s+\d{3} ?\d{2})\s*</,
    };
    const PRICE_SEL = 'table:has(th:contains("PRIS")) tbody td:nth-child(2)';
    const page = (loc: string, rows: string) => `
        <!-- Location Information -->
        <div class="mb-8 text-lg text-gray-700">
            ${loc}                    </div>
        <table class="w-full"><thead><tr><th>Kategori</th><th>PRIS</th></tr></thead>
        <tbody>${rows}</tbody></table>
        <a href="https://www.google.com/maps/search/?api=1&#038;query=56.907357416048725%2C12.492169907115334" class="google-maps-link">Karta</a>`;
    const BLACK_BOX = page('Blackboxen Falkhallen - Nyhems Plan 1 - Falkenberg - 31135', '<tr><td>Vuxen</td><td> 420 SEK </td></tr>');

    it('läser koordinaterna ur den WordPress-kodade kartlänken (&#038;)', () => {
        const e = ev();
        backfillPlaceFromHtml(BLACK_BOX, e);
        expect(e.coords).toEqual([56.907357416048725, 12.492169907115334]);
    });

    it('platsraden ger lokal och adress', () => {
        const e = ev();
        applyDetailPlaceRegex(BLACK_BOX, PLACE_RX, e);
        expect(e.venueName).toBe('Blackboxen Falkhallen');
        expect(e.address).toBe('Nyhems Plan 1, Falkenberg, 31135');
    });

    it('lokalnamn med eget " - " behålls helt', () => {
        const e = ev();
        applyDetailPlaceRegex(page('Falkenberg - Teater Storan - Torggatan 10 - Falkenberg - 311 47', ''), PLACE_RX, e);
        expect(e.venueName).toBe('Falkenberg - Teater Storan');
        expect(e.address).toBe('Torggatan 10, Falkenberg, 311 47');
    });

    it('sajtens reservpunkt räknas inte som plats', () => {
        expect(isPlaceholderCoord([56.904894, 12.4912926], [[56.904894, 12.4912926]])).toBe(true);
        expect(isPlaceholderCoord([56.9073574, 12.4921699], [[56.904894, 12.4912926]])).toBe(false);
        expect(isPlaceholderCoord(undefined, [[56.904894, 12.4912926]])).toBe(false);
        expect(isPlaceholderCoord([56.904894, 12.4912926], undefined)).toBe(false);
    });

    it('pristabellen: ett pris, intervall, gratis och inget', () => {
        expect(priceFromDetailSelector(BLACK_BOX, PRICE_SEL)).toBe('420 kr');
        expect(priceFromDetailSelector(page('x', '<tr><td>Vuxen</td><td>470 SEK</td></tr><tr><td>Barn</td><td>250 SEK</td></tr>'), PRICE_SEL)).toBe('250–470 kr');
        expect(priceFromDetailSelector(page('x', '<tr><td>Vuxen</td><td>100 kr</td></tr><tr><td>Barn</td><td>0 SEK</td></tr>'), PRICE_SEL)).toBe('0–100 kr');
        expect(priceFromDetailSelector(page('x', '<tr><td>Alla</td><td>0 SEK</td></tr>'), PRICE_SEL)).toBe('Gratis');
        expect(priceFromDetailSelector(page('x', '<tr><td>Info</td><td>Begränsat antal platser</td></tr>'), PRICE_SEL)).toBeUndefined();
        expect(priceFromDetailSelector('<p>Ingen tabell</p>', PRICE_SEL)).toBeUndefined();
    });
});

// Borta-minnet (#228): 404-sidor som ligger kvar i sitemapen ska inte äta taket.
describe('borta-minnet', () => {
    const A = 'https://falkenberg.se/evenemang/a/';
    const B = 'https://falkenberg.se/evenemang/b/';
    const C = 'https://falkenberg.se/evenemang/c/';
    const at = (url: string, iso?: string) => ({ url, lastmod: iso ? new Date(iso) : undefined });

    it('hoppar över en URL som setts borta med samma lastmod', () => {
        const gone = { [A]: '2026-06-16T10:00:00.000Z' };
        expect(isRememberedGone(at(A, '2026-06-16T10:00:00Z'), gone)).toBe(true);
        expect(isRememberedGone(at(B, '2026-06-16T10:00:00Z'), gone)).toBe(false);
    });

    it('prövar igen när sitemapen ger ett nyare lastmod', () => {
        const gone = { [A]: '2026-06-16T10:00:00.000Z' };
        expect(isRememberedGone(at(A, '2026-11-01T08:00:00Z'), gone)).toBe(false);
    });

    it('URL utan lastmod: borta tills den får ett', () => {
        expect(isRememberedGone(at(A), { [A]: '' })).toBe(true);
        expect(isRememberedGone(at(A, '2026-11-01T08:00:00Z'), { [A]: '' })).toBe(false);
    });

    it('nästa minne: lägger till nya 404, rensar det som lämnat sitemapen eller svarar igen', () => {
        const old = { [A]: '2026-06-16T10:00:00.000Z', [B]: '', 'https://falkenberg.se/evenemang/utgangen/': '' };
        const next = nextGoneMemory(old, [at(A), at(B), at(C)], [at(C, '2026-10-01T00:00:00Z')], [B]);
        expect(next).toEqual({ [A]: '2026-06-16T10:00:00.000Z', [C]: '2026-10-01T00:00:00.000Z' });
    });
});

// Datumminnet (#303): sidor med passerade event, eller event långt bortom
// fönstret, ska inte äta taket. Vara Konserthus hämtade samma 300 gamla sidor
// varje vecka och nådde aldrig höstens konserter.
describe('datumminnet', () => {
    const A = 'https://www.varakonserthus.se/evenemang/a/';
    const B = 'https://www.varakonserthus.se/evenemang/b/';
    const C = 'https://www.varakonserthus.se/evenemang/c/';
    const at = (url: string, iso?: string) => ({ url, lastmod: iso ? new Date(iso) : undefined });
    const TODAY = '2026-11-28';
    const WINDOW_END = '2026-12-28';

    it('dateMemoryIgnoresLastmod: ett nyare lastmod släpper inte fram sidan (Helsingborg skriver om alla varje timme)', () => {
        const mem = { [A]: { d: '2026-11-20', s: '2026-11-21', m: '2026-11-21T10:20:00.000Z' } };
        const touched = at(A, '2026-11-28T13:20:19Z');
        expect(rememberedOutside(touched, mem, TODAY, WINDOW_END)).toBeNull();
        expect(rememberedOutside(touched, mem, TODAY, WINDOW_END, true)).toBe('past');
    });

    it('utcPartsAsLocal: 13:00 märkt UTC blir 13:00 lokal tid', () => {
        const d = utcPartsAsLocal(new Date('2026-11-28T13:00:00+00:00'));
        expect(d).toEqual(new Date(2026, 10, 28, 13, 0));
    });

    it('hoppar över en sida vars event har passerat', () => {
        const mem = { [A]: { d: '2026-03-14', s: '2026-11-21', m: '' } };
        expect(rememberedOutside(at(A), mem, TODAY, WINDOW_END)).toBe('past');
        expect(rememberedOutside(at(B), mem, TODAY, WINDOW_END)).toBeNull();
    });

    it('provar en passerad sida igen efter 45 dagar: adressen kan återanvändas', () => {
        const mem = { [A]: { d: '2026-03-14', s: '2026-10-14', m: '' } };
        expect(rememberedOutside(at(A), mem, '2026-11-27', WINDOW_END)).toBe('past');
        expect(rememberedOutside(at(A), mem, TODAY, WINDOW_END)).toBeNull();
    });

    it('hoppar över ett event bortom fönstret, men läser det när dagen kommer in', () => {
        const mem = { [A]: { d: '2027-01-10', s: '2026-11-25', m: '' } };
        expect(rememberedOutside(at(A), mem, TODAY, WINDOW_END)).toBe('future');
        // 13/12 går fönstret till 12/1: dagen är inne, sidan ska läsas och sparas.
        expect(rememberedOutside(at(A), mem, '2026-12-08', '2027-01-07')).toBe('future');
        expect(rememberedOutside(at(A), mem, '2026-12-13', '2027-01-12')).toBeNull();
    });

    it('kollar om ett framtida event efter 14 dagar: datum flyttas', () => {
        const mem = { [A]: { d: '2027-04-10', s: '2026-11-14', m: '' } };
        expect(rememberedOutside(at(A), mem, '2026-11-27', WINDOW_END)).toBe('future');
        expect(rememberedOutside(at(A), mem, TODAY, WINDOW_END)).toBeNull();
    });

    it('ett nyare lastmod släpper alltid fram sidan', () => {
        const mem = { [A]: { d: '2026-03-14', s: '2026-11-21', m: '2026-03-01T08:00:00.000Z' } };
        expect(rememberedOutside(at(A, '2026-03-01T08:00:00Z'), mem, TODAY, WINDOW_END)).toBe('past');
        expect(rememberedOutside(at(A, '2026-11-20T08:00:00Z'), mem, TODAY, WINDOW_END)).toBeNull();
        // Sidan saknade lastmod när den sågs och har fått ett: läs om.
        expect(rememberedOutside(at(A, '2026-11-20T08:00:00Z'), { [A]: { d: '2026-03-14', s: '2026-11-21', m: '' } }, TODAY, WINDOW_END)).toBeNull();
    });

    it('nästa minne: nya sidor utanför in, omlästa och försvunna ut', () => {
        const old = {
            [A]: { d: '2026-03-14', s: '2026-11-21', m: '' },                       // lästes inte nu: kvar
            [B]: { d: '2027-01-10', s: '2026-11-14', m: '' },                       // lästes om, är i fönstret nu: ut
            'https://www.varakonserthus.se/evenemang/utgangen/': { d: '2026-01-02', s: '2026-11-21', m: '' },
        };
        const next = nextDateMemory(old, [at(A), at(B), at(C)], [B, C], [{ entry: at(C, '2026-05-01T00:00:00Z'), day: '2026-05-09' }], TODAY);
        expect(next).toEqual({
            [A]: { d: '2026-03-14', s: '2026-11-21', m: '' },
            [C]: { d: '2026-05-09', s: TODAY, m: '2026-05-01T00:00:00.000Z' },
        });
    });

    it('localDay ger den lokala kalenderdagen', () => {
        expect(localDay(new Date(2026, 10, 28, 0, 0, 0))).toBe('2026-11-28');
        expect(localDay(new Date(2026, 0, 5, 23, 59, 0))).toBe('2026-01-05');
    });
});

// Kommunkällor som låg på ortens mittpunkt (#229, 14/11 2026): utsnitt ur
// riktiga detaljsidor, tolkade med källornas egna regexar ur registret.
describe('platsfältet på kommunernas detaljsidor', () => {
    const rxOf = (id: string) => {
        const cfg: any = (SOURCES as any[]).find(s => s.id === id)!.config;
        return cfg.detailPlaceRegex ?? cfg.detailPlace;
    };
    const place = (id: string, html: string, city: string) => {
        const e = ev({ city });
        applyDetailPlaceRegex(html, rxOf(id), e);
        return { venue: e.venueName, address: e.address, city: e.city };
    };

    it('Gävle: lokal i fetstil, gatan på raden under', () => {
        const html = '<p class="event-place-information">\n <b>Bomhus Hembygdsgård</b><br>\n Furuviksvägen 5 </p>';
        expect(place('gavle-kommun', html, 'Gävle')).toEqual({ venue: 'Bomhus Hembygdsgård', address: 'Furuviksvägen 5', city: 'Gävle' });
    });

    it('Gävle: postorten på raden under gatan följer med (riktiga sidor 14/11)', () => {
        const agnes = '<p class="event-place-information">\n <b>Agnes Kulturhus</b><br>\n Slottstorget 1<br>802 50 Gävle </p>';
        expect(place('gavle-kommun', agnes, 'Gävle')).toEqual({ venue: 'Agnes Kulturhus', address: 'Slottstorget 1 802 50 Gävle', city: 'Gävle' });
        // Orten utanför Gävle är hela poängen: kyrkan i Bergby ska inte geokodas i stan.
        const bergby = '<p class="event-place-information"><b>Hamrånge kyrka</b><br> Kyrkvägen 2<br>817 40 Bergby</p>';
        expect(place('gavle-kommun', bergby, 'Gävle')).toMatchObject({ venue: 'Hamrånge kyrka', city: 'Bergby' });
        const tullbom = '<p class="event-place-information"> <b>Tullbomsgården</b><br> Södra Kopparslagargatan 7, Gävle. </p>';
        expect(place('gavle-kommun', tullbom, 'Gävle')).toMatchObject({ venue: 'Tullbomsgården', address: 'Södra Kopparslagargatan 7, Gävle' });
        // Utan lokal i fetstil (digitalt evenemang) läses ingenting.
        expect(place('gavle-kommun', '<p class="event-place-information">Digitalt evenemang</p>', 'Gävle')).toEqual({ venue: undefined, address: undefined, city: 'Gävle' });
    });

    it('Upplands-Bro: lokal, gata och postort före "Hitta hit"', () => {
        const html = '<span>Ekhammarhallen, Skolvägen 20, 196 34, Kungsängen </span> <a href="https://www.google.com/maps?q=Ekhammarhallen" target="_blank"> Hitta hit </a>';
        expect(place('upplands-bro', html, 'Upplands-Bro')).toEqual({ venue: 'Ekhammarhallen', address: 'Skolvägen 20, 196 34 Kungsängen', city: 'Kungsängen' });
    });

    it('Upplands-Bro: bara lokal och ort ger ingen adress', () => {
        const html = '<span>Brohuset/Biblioteket, Bro</span> <a href="https://www.google.com/maps?q=Brohuset%2FBiblioteket%2C%20Bro" target="_blank"> Hitta hit </a>';
        expect(place('upplands-bro', html, 'Upplands-Bro')).toEqual({ venue: 'Brohuset/Biblioteket', address: undefined, city: 'Upplands-Bro' });
    });

    it('Värmdö: bara lokalen, gatan lämnas (ort saknas)', () => {
        const html = '<p class="env-ui-text-overline"> Plats: Seniorcenter Diamanten Stavsnäs, Skolvägen 17 </p>';
        expect(place('varmdo-kommun', html, 'Gustavsberg')).toEqual({ venue: 'Seniorcenter Diamanten Stavsnäs', address: undefined, city: 'Gustavsberg' });
        expect(place('varmdo-kommun', '<p class="env-ui-text-overline"> Plats: Gustavsbergs Porslinsmuseum </p>', 'Gustavsberg').venue).toBe('Gustavsbergs Porslinsmuseum');
    });

    it('Varberg: länkad lokal och adress på nästa rad', () => {
        const html = '<h2 class="vbg-event-info__heading"> Plats </h2> <ul> <li> <a href="/kulturhuset-komedianten/stadsbiblioteket"> Stadsbiblioteket </a> </li> <li> Engelbrektsgatan 7, 432 41 Varberg </li> </ul>';
        expect(place('sb-varberg-se', html, 'Varberg')).toEqual({ venue: 'Stadsbiblioteket', address: 'Engelbrektsgatan 7, 432 41 Varberg', city: 'Varberg' });
    });
});

// Mittpunkts-svepet 14/11 2026: källor som lade nästan alla event på ortens
// mittpunkt fast detaljsidan bär lokal, adress eller koordinater. Configen
// läses ur registret (som ovan) och körs mot utsnitt ur de riktiga sidorna,
// i motorns ordning: detailPlaceSelector → detailPlaceRegex → titlePlaces →
// defaultVenue.
describe('platsfälten i mittpunkts-svepet 14/11', () => {
    const cfgOf = (id: string): any => (SOURCES as any[]).find(s => s.id === id)!.config;
    const place = (id: string, html: string) => {
        const cfg = cfgOf(id);
        const e = ev({ city: cfg.defaultCity });
        if (cfg.detailPlaceSelector) applyDetailPlace(html, cfg.detailPlaceSelector, e);
        const rx = cfg.detailPlaceRegex ?? cfg.detailPlace;
        if (rx) applyDetailPlaceRegex(html, rx, e);
        if (cfg.titlePlaces) applyTitlePlaces(e, cfg.titlePlaces, cfg.defaultCity);
        if (!e.venueName && cfg.defaultVenue) e.venueName = cfg.defaultVenue;
        return { venue: e.venueName, address: e.address, city: e.city, coords: e.coords };
    };

    it('Visit Ystad & Österlen: "Var:"-komponenten ger lokal, gata och postort', () => {
        const html = '<div id="comp-lesmkhog" class="UwkEpO comp-lesmkhog wixui-rich-text" data-testid="richTextElement"><p class="font_8 wixui-rich-text__text"><span class="wixui-rich-text__text">Glimmingehus<br> Borgvägen 6<br> 27556 Hammenhög</span></p></div>';
        expect(place('visitystadosterlen', html)).toEqual({ venue: 'Glimmingehus', address: 'Borgvägen 6 27556 Hammenhög', city: 'Hammenhög', coords: undefined });
    });

    it('Norrtälje: "Ort, Lokal" sätter orten; "Norrtälje," kapas ur namnet', () => {
        const page = (plats: string) => `<dt>Plats:</dt> <dd>${plats}</dd> <div class="address"> <h2>Hitta hit</h2> <p>Liestav&#228;gen 44</p> <p>Skylt finns l&#228;ngs v&#228;g 77</p> </div>`;
        expect(place('norrtalje', page('Rimbo, Tolvmansg&#229;rden'))).toEqual({ venue: 'Rimbo, Tolvmansgården', address: 'Liestavägen 44', city: 'Rimbo', coords: undefined });
        expect(place('norrtalje', page('Norrt&#228;lje, Kapellet'))).toMatchObject({ venue: 'Kapellet', city: 'Norrtälje' });
        // Orten måste stå FÖRST: en lokal som bara nämner en ort flyttar inget.
        expect(place('norrtalje', page('Norrt&#228;lje, Rimbo-salen')).city).toBe('Norrtälje');
    });

    it('Upplands-Bro: orten ur lokalnamnet när raden saknar postort', () => {
        const row = (text: string) => `<span>${text}</span> <a href="https://www.google.com/maps?q=x" target="_blank"> Hitta hit </a>`;
        expect(place('upplands-bro', row('Brohuset/Biblioteket, Bro'))).toMatchObject({ venue: 'Brohuset/Biblioteket', city: 'Bro' });
        expect(place('upplands-bro', row('Kungsängens bibliotek'))).toMatchObject({ venue: 'Kungsängens bibliotek', city: 'Kungsängen' });
        // Postorten vinner när den finns, och kommunnamnet är ingen ort.
        expect(place('upplands-bro', row('Ekhammarhallen, Skolvägen 20, 196 34, Kungsängen')).city).toBe('Kungsängen');
        expect(place('upplands-bro', row('Kommunhuset')).city).toBe('Upplands-Bro');
    });

    it('Norrtälje: lokalens punkt ur JSON-LD, skriven med decimalkomma', () => {
        // Riktig rad 14/11 (Recall The Sixties, Kapellet). parseFloat stannade
        // vid kommat och gav 59 / 18 — en punkt i Östersjön.
        const html = '<dt>Plats:</dt> <dd>Norrt&#228;lje, Kapellet</dd> <script type="application/ld+json">{ "schema:geo": { "@type": "schema:GeoCoordinates", "schema:latitude": "59,7571716", "schema:longitude": "18,6954447" }, "@type": "schema:Event" }</script>';
        expect(place('norrtalje', html)).toMatchObject({ venue: 'Kapellet', coords: [59.7571716, 18.6954447] });
        // Punkt som decimaltecken fungerar som förut (Vemdalen).
        const e = ev({});
        applyDetailPlaceRegex('mapLat:62.4461,mapLng:13.8612', { coords: /mapLat:([\d.]+),mapLng:([\d.]+)/ }, e);
        expect(e.coords).toEqual([62.4461, 13.8612]);
    });

    it('Visit Östersund: platsfält med postnummer blir adress, lokalnamn lämnas', () => {
        expect(place('visit-ostersund', '<div class="plats data-field"> Arenavägen 27, 83132 Östersund, Sweden </div>'))
            .toMatchObject({ address: 'Arenavägen 27, 83132 Östersund', city: 'Östersund' });
        expect(place('visit-ostersund', '<div class="plats data-field"> Lillänge Köpcentrum </div>').address).toBeUndefined();
    });

    it('Västervik: adressraden ger gata och postort', () => {
        const html = '<li class="location-info-holder"> <strong>Adress: </strong><span>Västerviksvägen 4B, 59430 Gamleby</span> </li>';
        expect(place('vastervik', html)).toMatchObject({ address: 'Västerviksvägen 4B, 59430 Gamleby', city: 'Gamleby' });
    });

    it('Ängelholms kommun: skärmläsaretiketten "Plats:" följer inte med i namnet', () => {
        const html = '<div class="location information-ikqgj1"><i class="fa-light fa-location-dot" aria-hidden="true"></i> <span class="env-assistive-text" data-svelte-h="svelte-16nbpa8">Plats: </span>Hjärnarps bibliotek</div>';
        expect(place('angelholm', html).venue).toBe('Hjärnarps bibliotek');
    });

    it('Dansens Hus (båda källorna): adress och kartnål per spelplats', () => {
        const html = '<strong>Spelas på</strong></p><p>\n<a class="flexLink" href="https://www.google.com/maps/place/Dansens+Hus+Elverket/@59.3358041,18.0859156,17z/data=!3m1!4b1!4m5!3m4!1s0x465f9d5cd4cc76e9:0xbd5cb91953b0c8b8!8m2!3d59.3358014!4d18.0881043" target="_blank" rel="nofollow noopener noreferrer">Elverket, Linnégatan 69<svg width="25" height="25"></svg></a></p>';
        for (const id of ['dansenshus', 'dansens-hus']) {
            // Nålen (!3d/!4d), inte kartvyns mittpunkt (@59.3358041,18.0859156).
            expect(place(id, html), id).toEqual({ venue: 'Dansens Hus', address: 'Linnégatan 69', city: 'Stockholm', coords: [59.3358014, 18.0881043] });
        }
    });

    it('Jamtli: sidfotens adress och kartnål; sidans egen platsrad behålls som namn', () => {
        const html = '<p>Museiplan 2, 831 31 Östersund</p>\n<a target="_blank" href="https://www.google.se/maps/place/Jamtli/@63.1815642,14.6422702,16.35z/data=!4m8!3m7!1s0x0:0x5a2b93bd2f10262e!5m2!4m1!1i2!8m2!3d63.1874871!4d14.6366452">Hitta hit</a>';
        expect(place('jamtli', html)).toEqual({ venue: 'Jamtli', address: 'Museiplan 2, 831 31 Östersund', city: 'Östersund', coords: [63.1874871, 14.6366452] });
    });

    it('Landskrona: lokal under <h3>Plats</h3>, adress ur dragspelets <address>', () => {
        const html = '<h3 class="h5"> <span class="Icon-module--component--t781L"></span> Plats</h3><p>Häljarps bibliotek</p>'
            + '<a href="https://www.google.com/maps/search/?api=1&amp;query=Sandåkerskolan+26173+Landskrona&amp;zoom=18" class="Link-module--component--AwBbM">Häljarps bibliotek</a><address><p>Sandåkerskolan</p><p>26173</p><p>Landskrona</p></address>';
        expect(place('landskrona', html)).toEqual({ venue: 'Häljarps bibliotek', address: 'Sandåkerskolan 26173 Landskrona', city: 'Landskrona', coords: undefined });
    });

    it('Tyresö: namnet är ledet före kommat, hela platsraden blir adress', () => {
        const html = '<div class="sol-event-info-field"> <span>Plats:</span> Biblioteket i Tyresö centrum, Östangränd 7 </div>';
        expect(place('tyreso', html)).toMatchObject({ venue: 'Biblioteket i Tyresö centrum', address: 'Biblioteket i Tyresö centrum, Östangränd 7', city: 'Tyresö' });
    });

    it('Nässjö: värdet står i textrutan EFTER Plats-rubrikens ruta', () => {
        const html = '<div id="Plats"><!-- Plats --></div><div class="sv-text-portlet-content"><p class="sv-font-sidopanel-rubrik">Plats</p></div></div>\n<div class="sv-text-portlet sv-use-margins" id="svid12_aa25"><div id="Text"><!-- Text --></div><div class="sv-text-portlet-content"><p class="normal">Kulturhuset Pigalle<br>Mariagatan 2, Nässjö</p></div></div>';
        expect(place('nassjo', html)).toMatchObject({ venue: 'Kulturhuset Pigalle', address: 'Mariagatan 2, Nässjö', city: 'Nässjö' });
    });

    it('Folkets Hus Kulturhuset: husets egen platspost i RSC-strömmen', () => {
        const html = String.raw`{\"title\":\"Konferera\",\"id\":\"Gc8w\",\"geolocation\":{\"latitude\":58.2861747,\"longitude\":12.2917679},\"address\":\"Kungsgatan 25\"},{\"__typename\":\"GeographicalLocationRecord\",\"title\":\"Folkets Hus Kulturhuset\",\"id\":\"Gvow5AX4QP-5pUktflamNQ\",\"geolocation\":{\"latitude\":58.286293,\"longitude\":12.291213},\"address\":\"Kungsgatan 25\",\"city\":\"Trollhättan\"}`;
        expect(place('folkets-hus-trollhattan', html)).toEqual({ venue: 'Folkets Hus Kulturhuset', address: 'Kungsgatan 25', city: 'Trollhättan', coords: [58.286293, 12.291213] });
    });

    it('Visit Hallstahammar: faktarutans "Plats:" när API:t saknar lokal', () => {
        const html = '<p class="hiq-p hiq-event-facts__text"> <strong>Plats:</strong> Kulturhuset, biblioteket </p>';
        expect(place('visithallstahammar', html).venue).toBe('Kulturhuset, biblioteket');
    });

    // wp-rest-källorna tolkas av motorns egen placeFromDetailHtml.
    const wpPlace = (id: string, html: string) => placeFromDetailHtml(html, cfgOf(id).detailPlace);

    it('Visit Ängelholm: "Hitta hit"-blockets namn, adress och ACF-markör', () => {
        const html = '<div class="ui-accordion__map-place">Ängelholms Stadsbibliotek</div><div class="ui-accordion__map-address">Stortorget 2, 26232, Ängelholm, Sverige</div>'
            + '<div class="acf-map" data-zoom="16"> <div class="marker" data-lat="56.243092" data-lng="12.860295"></div> </div>';
        expect(wpPlace('sb-visitangelholm-se', html)).toEqual({ venueName: 'Ängelholms Stadsbibliotek', address: 'Stortorget 2, 26232, Ängelholm', coords: [56.243092, 12.860295] });
        // En e-postadress i namnfältet är inget platsnamn.
        expect(wpPlace('sb-visitangelholm-se', '<div class="ui-accordion__map-place">info@hembygdsparken</div>').venueName).toBeUndefined();
    });

    it('Visit Piteå: Plats-kortets namn; utan kort blir adressraden namn', () => {
        const address = '<div class="font-semibold" data-component="heading">\n    Storgatan 44\n</div>\n<a class="inline-flex" data-component="link" href="https://www.google.com/maps/search/?api=1&amp;query=65.31628,21.48264" target="_blank">Open in Google Maps</a>';
        const card = '<div class="font-semibold text-lg" data-component="heading"> Plats </div> <div data-component="media"><div class="text-base" data-component="heading"> <a class="x" href="https://visitpitea.se/platser/kaleido/"> Kaleido </a> </div></div>';
        // Adressraden står FÖRE Plats-kortet i sidan - kortet ska ändå vinna.
        expect(wpPlace('sb-visitpitea-se', `<main>${address}${card}</main>`)).toEqual({ venueName: 'Kaleido', address: 'Storgatan 44', coords: [65.31628, 21.48264] });
        expect(wpPlace('sb-visitpitea-se', `<main>${address}</main>`)).toEqual({ venueName: 'Storgatan 44', address: 'Storgatan 44', coords: [65.31628, 21.48264] });
    });

    it('Municipio-kommunerna (Helsingborg, Eslöv, Alingsås): Plats-kortet och JSON-LD', () => {
        const card = (inner: string) => `<h2 class="c-typography c-card__heading" data-uid="6af8" data-component="typography"> Plats </h2> </div> </div> <div class="c-element c-card__content" data-uid="6af9" data-component="element"> ${inner} </div><a class="c-link" href="https://www.google.com/maps/search/?api=1&amp;query=x">Hitta hit</a>`;
        const ld = '"location":[{"@type":"Place","address":"Östergatan 5, 241 39, Eslöv","latitude":55.839555400000002,"longitude":13.3052853,"name":"Eslöfs museiförening"}]';
        expect(wpPlace('eslov', card('Eslöfs museiförening<br>Östergatan 5, 241 39, Eslöv') + ld))
            .toEqual({ venueName: 'Eslöfs museiförening', address: 'Östergatan 5, 241 39, Eslöv', coords: [55.8395554, 13.3052853] });
        // Alingsås saknar oftast koordinater; ", Sverige" hör inte till adressen.
        expect(wpPlace('alingsas', card('Sollebrunns bibliotek<br>Skolgatan 4f, 441 70, Sollebrunn, Sverige')))
            .toEqual({ venueName: 'Sollebrunns bibliotek', address: 'Skolgatan 4f, 441 70, Sollebrunn' });
        expect(wpPlace('helsingborg', card('Aktivitetshuset Tryckeriet<br> Vasatorpsvägen 1A, Helsingborg, Sverige')))
            .toEqual({ venueName: 'Aktivitetshuset Tryckeriet', address: 'Vasatorpsvägen 1A, Helsingborg' });
    });

    it('Helsingborg: platsfixen slår inte på detaljsidans datumgissning', () => {
        // fetchDetailPage krävs för platsen men aktiverar också datum-reserven.
        // detailDateFallback: false håller datumurvalet oförändrat OCH sparar
        // hämtningen av de ~450 poster som saknar datum (se wp-rest.test.ts).
        const cfg = cfgOf('helsingborg');
        expect(cfg.fetchDetailPage).toBe(true);
        expect(cfg.detailDateFallback).toBe(false);
        expect(cfg.detailDateRegex).toBeUndefined();
    });

    it('Stora Teatern: en lokal - namn ur JSON-LD, adress och kartlänk ur sidfoten', () => {
        const html = '"location": {\n        "@type": "Place",\n        "name": "Stora Teatern",\n        "address": {"@type": "PostalAddress", "streetAddress": "Stora Teatern\\r\\nKungsparken 1"},\n        "url": "http:\\/\\/maps.google.com\\/?q=57.70260450000001,11.97059319999994"\n    }'
            + '<span> Stora Teatern<br />\nKungsparken 1<br>\n<a class="border-a" target="_blank" href="http://maps.google.com/?q=57.70260450000001,11.97059319999994"> Hitta hit</a></span>';
        expect(wpPlace('stora-teatern-gbg', html)).toEqual({ venueName: 'Stora Teatern', address: 'Kungsparken 1', coords: [57.70260450000001, 11.97059319999994] });
    });
});

describe('stripPublishTimes — inläggets publiceringsdatum är inget eventdatum (keun joo 14/11)', () => {
    const post = (body: string) => `<html><head><meta property="article:published_time" content="2026-11-01T00:16:08+01:00"><title>Zatori duo - keun joo</title></head>
        <body><article><h1>Zatori duo rockar källarn</h1>
        <time class="entry-date published" datetime="2026-11-01T00:16:08+01:00">2026-11-01</time>
        <time class="updated" datetime="2026-11-01T00:16:08+01:00">1 november 2026</time>
        ${body}</article></body></html>`;

    it('publicerings- och ändringstider tas bort, eventets egen <time> står kvar', () => {
        const out = stripPublishTimes(post('<time datetime="2026-11-21T22:00">21 november kl 22</time>'));
        expect(out).not.toMatch(/entry-date|class="updated"|published_time/);
        expect(out).toContain('<time datetime="2026-11-21T22:00">');
    });

    it('med tiderna borta ger ett inlägg utan eventdatum inget event', () => {
        const html = post('<p>Denna afton kan ni dansa järnet på dansgolvet.</p>');
        expect(cheerioFallback(html, 'https://keunjoo.se/zatori-duo/')?.startDate.toISOString().slice(0, 10)).toBe('2026-10-31');
        expect(cheerioFallback(stripPublishTimes(html), 'https://keunjoo.se/zatori-duo/')).toBeNull();
    });
});

describe('stripSiteNameTail — sajtnamnet som svans på og:title (Växjö Konserthus 14/11)', () => {
    it('svansen tas bort bara när den är sajtens eget namn', () => {
        expect(stripSiteNameTail('EVIGT EDVIN - Växjö Konserthus', 'Växjö Konserthus')).toBe('EVIGT EDVIN');
        expect(stripSiteNameTail('Sven Ingvars - Igår. Idag. Imorgon. 70 år. - Växjö Konserthus', 'Växjö Konserthus')).toBe('Sven Ingvars - Igår. Idag. Imorgon. 70 år.');
        expect(stripSiteNameTail('Julkonsert | växjö konserthus', 'Växjö Konserthus')).toBe('Julkonsert');
        expect(stripSiteNameTail('Niklas Strömstedt - Tyck OM mig', 'Växjö Konserthus')).toBe('Niklas Strömstedt - Tyck OM mig');
        expect(stripSiteNameTail('Växjö Konserthus', 'Växjö Konserthus')).toBe('Växjö Konserthus');
        expect(stripSiteNameTail('EVIGT EDVIN - Växjö Konserthus', '')).toBe('EVIGT EDVIN - Växjö Konserthus');
    });

    it('en sida utan h1 får titeln ur og:title utan sajtnamnet', () => {
        const html = `<html><head><title>EVIGT EDVIN - Växjö Konserthus</title>
            <meta property="og:title" content="EVIGT EDVIN - Växjö Konserthus" /><meta property="og:site_name" content="Växjö Konserthus" /></head>
            <body><main><p>2027-03-18, 19.30</p><h2>EVIGT EDVIN</h2></main></body></html>`;
        expect(cheerioFallback(html, 'https://www.vaxjokonserthus.se/event/evigt-edvin/')?.title).toBe('EVIGT EDVIN');
    });

    it('JSON-LD-namnet tappar också sajtnamnet (Squarespace, Garage Bar 17/11)', () => {
        const page = (name: string) => `<html><head><meta property="og:site_name" content="garage bar" />
            <script type="application/ld+json">{"@context":"https://schema.org","@type":"Event","name":"${name}","startDate":"2027-01-29T20:00:00+01:00","location":{"@type":"Place","name":"Garage Bar"}}</script></head><body></body></html>`;
        expect(extractFromHtml(page('Open Mic Night  — garage bar'), 'https://www.garagebar.se/program/x')?.title).toBe('Open Mic Night');
        expect(extractFromHtml(page('Garage Rock — The Band'), 'https://www.garagebar.se/program/y')?.title).toBe('Garage Rock — The Band');
    });
});

describe('meetsDetailRequirement — evenemang och kurser på samma adress (Sensus 15/11)', () => {
    const fact = (label: string, value: string) => `<div class="ArrangementFacts__Fact"><h2 class="ArrangementFacts__FactText--Title">${label}</h2><p>${value}</p></div>`;
    const require = />Datum<\/h2>/;
    it('evenemangets faktaruta har "Datum", kursens har "Startdatum"', () => {
        expect(meetsDetailRequirement(fact('Datum', '17 december 2026') + fact('Tid', 'Kl 19:00 - 20:00'), require)).toBe(true);
        expect(meetsDetailRequirement(fact('Startdatum', '12 januari 2027') + fact('Antal tillfällen', '10'), require)).toBe(false);
    });
    it('utan krav räknas alla sidor', () => {
        expect(meetsDetailRequirement('<html></html>', undefined)).toBe(true);
    });
});

describe('Vara Konserthus: bara eventsidorna är event (#303, 15/12)', () => {
    const vara = SOURCES.find(s => s.id === 'vara-konserthus');
    const require = (vara?.config as { detailRequire?: RegExp } | undefined)?.detailRequire;
    it('eventsidan bär sidmallen event-template, kategori- och listsidan gör det inte', () => {
        expect(require).toBeDefined();
        expect(meetsDetailRequirement('<main class="event-template relative"><h1>Jul med AMB</h1></main>', require)).toBe(true);
        expect(meetsDetailRequirement('<main class="category-template"><h1>Barn &amp; familj</h1></main>', require)).toBe(false);
        expect(meetsDetailRequirement('<main class="archive"><h1>Evenemang</h1></main>', require)).toBe(false);
    });
    it('datumet kommer ur sidans egna tillfällen, inte bannern eller de relaterade eventen', () => {
        const re = (vara?.config as { detailDateRegex?: RegExp } | undefined)?.detailDateRegex;
        expect(re).toBeDefined();
        const html = '<p>50% rabatt på standupkvällen Humorfesten 19 dec</p>'
            + '<script>{"infoBanner":{"endDate":"2026-12-03T22:59:00.000Z","startDate":"2026-11-30T23:00:00.000Z"},'
            + '"occasions":[{"saleStart":"2026-10-24T10:00:00+02:00","startDate":"2026-12-15T16:00:00+01:00","tixlyOccasionId":136896},'
            + '{"startDate":"2026-12-15T19:00:00+01:00","tixlyOccasionId":136897}],'
            + '"related":[{"occasions":[{"price":585,"startDate":"2026-12-18T19:00:00+01:00","venue":"Stora salen"}]}]}</script>';
        const d = dateFromDetailRegex(html, re!, new Date('2026-12-15T08:00:00Z'));
        expect(d?.date.toISOString()).toBe('2026-12-15T15:00:00.000Z');
        expect(d?.hasTime).toBe(true);
        // En passerad konsert flyttas inte till bannerns 19 dec.
        const passerad = '<p>Humorfesten 19 dec</p><script>{"startDate":"2026-12-03T19:00:00+01:00","tixlyOccasionId":1}</script>';
        expect(dateFromDetailRegex(passerad, re!)?.date.toISOString()).toBe('2026-12-03T18:00:00.000Z');
    });
});

describe('redirectedToParent: borttaget event omdirigerat till listsidan (#303, 15/12)', () => {
    it('ett steg upp till listsidan eller till startsidan är borta', () => {
        expect(redirectedToParent('https://www.varakonserthus.se/evenemang/zirkonen/', 'https://www.varakonserthus.se/evenemang/')).toBe(true);
        expect(redirectedToParent('https://www.varakonserthus.se/evenemang/zirkonen/', 'https://www.varakonserthus.se/')).toBe(true);
        expect(redirectedToParent('https://example.se/evenemang/2026/zirkonen', 'https://example.se/evenemang')).toBe(true);
    });
    it('www. och protokollet spelar ingen roll för förälderskapet', () => {
        expect(redirectedToParent('http://varakonserthus.se/evenemang/zirkonen/', 'https://www.varakonserthus.se/evenemang/')).toBe(true);
    });
    it('ingen omdirigering, samma sida eller ett tillagt snedstreck är inte borta', () => {
        expect(redirectedToParent('https://a.se/evenemang/x/', undefined)).toBe(false);
        expect(redirectedToParent('https://a.se/evenemang/x/', 'https://a.se/evenemang/x/')).toBe(false);
        expect(redirectedToParent('https://a.se/evenemang/x', 'https://a.se/evenemang/x/')).toBe(false);
        expect(redirectedToParent('http://a.se/evenemang/x/', 'https://a.se/evenemang/x/')).toBe(false);
    });
    it('en ny adress för samma event är inte borta', () => {
        expect(redirectedToParent('https://a.se/sv/evenemang/x/', 'https://a.se/evenemang/x/')).toBe(false);
        expect(redirectedToParent('https://a.se/evenemang/x/', 'https://a.se/sv/evenemang/x/')).toBe(false);
        expect(redirectedToParent('https://a.se/evenemang/x/', 'https://a.se/program/x/')).toBe(false);
        expect(redirectedToParent('https://a.se/event/gammal-slug/', 'https://a.se/event/ny-slug/')).toBe(false);
    });
    it('en annan sajt räknas aldrig som förälder', () => {
        expect(redirectedToParent('https://a.se/evenemang/x/', 'https://b.se/evenemang/')).toBe(false);
        expect(redirectedToParent('https://a.se/evenemang/x/', 'https://tickster.com/')).toBe(false);
    });
    it('trasiga adresser ger aldrig borta', () => {
        expect(redirectedToParent('inte en adress', 'https://a.se/')).toBe(false);
    });
});

describe('Nygatan 6: datum och klockslag i tillfälles-rubriken (#257)', () => {
    // Nedskalat ur nygatan6.se/kalender/kom-som-du-ar-musica-vitae/ (17/11).
    const PAGE = `<html><body><div class="eventDateGroup"><div class="eventDate"><accordion id="eventDate_0">
<div class="accordion"><button class="eventDate__header flex" type="button"><div class="eventDateHeader__left">
<div class="eventDate__heading h3">fredag 20 nov <span class="eventDate__year">2026</span></div>
<div class="eventDate__details eventDate__smallText">Växjö <span class="eventDate__detailSep">|</span> Nygatan 6 <span class="eventDate__detailSep">|</span> 10:30 - 11:15</div>
</div></button></div></accordion></div></div></body></html>`;

    it('ger förmiddagens starttid, inte bara dagen', () => {
        const hit = dateFromDetailSelector(PAGE, '.eventDate__header', new Date('2026-11-17T12:00:00'))!;
        const d = hit.date;
        expect([d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes()]).toEqual([2026, 10, 20, 10, 30]);
        expect(hit.hasTime).toBe(true);
    });

    it('"20.11" utan kl är ett datum, inte klockan 20:11', () => {
        const page = '<html><body><div class="d">fredag 20.11.2026 | Nygatan 6 | se 20.11</div></body></html>';
        const hit = dateFromDetailSelector(page, '.d', new Date('2026-11-17T12:00:00'));
        if (hit) expect([hit.date.getHours(), hit.date.getMinutes()]).toEqual([0, 0]);
    });
});

// Datumfältets intervall (#300, 28/11 2026).
describe('dateFromDetailSelector — intervall utan årtal och "klockan"', () => {
    const NOW = new Date(2026, 10, 28, 10, 0);
    const field = (t: string) => `<div class="datum">${t}</div>`;

    it('årlöst intervall med passerad start rullas inte till nästa år (Kungälv)', () => {
        const r = dateFromDetailSelector(field('25 augusti - 15 december, kl 16:00 - 18:00'), '.datum', NOW, { rangeStart: true })!;
        expect(r.date.getFullYear()).toBe(2026);
        expect(r.date.getMonth()).toBe(7);
        expect(r.date.getDate()).toBe(25);
        expect(r.end).toEqual(new Date(2026, 11, 15, 23, 59));
    });

    it('intervall över årsskiftet: starten i år, slutet nästa år (Laholm)', () => {
        const r = dateFromDetailSelector(field('3 okt–17 jan'), '.datum', NOW, { rangeStart: true })!;
        expect([r.date.getFullYear(), r.date.getMonth(), r.date.getDate()]).toEqual([2026, 9, 3]);
        expect(r.end).toEqual(new Date(2027, 0, 17, 23, 59));
    });

    it('intervall med år: startdagen och slutdagen följer med (Östersund)', () => {
        const r = dateFromDetailSelector(field('04 december - 12 december 2026'), '.datum', NOW, { rangeStart: true })!;
        expect([r.date.getMonth(), r.date.getDate()]).toEqual([11, 4]);
        expect(r.end).toEqual(new Date(2026, 11, 12, 23, 59));
    });

    it('ensamt datum ger inget slut, och utan rangeStart sätts inget slut', () => {
        expect(dateFromDetailSelector(field('15 december, kl 18:00'), '.datum', NOW, { rangeStart: true })!.end).toBeUndefined();
        expect(dateFromDetailSelector(field('25 augusti - 15 december'), '.datum', NOW)!.end).toBeUndefined();
    });

    it('"klockan 15.00" läses som klockslag (Götene)', () => {
        const r = dateFromDetailSelector(field('29 november klockan 15.00'), '.datum', NOW)!;
        expect([r.date.getDate(), r.date.getHours(), r.date.getMinutes()]).toEqual([29, 15, 0]);
    });
});

describe('starttiden när datumet saknar klockslag (#298, mot Runt knuten 29/11)', () => {
    const pick = (semantic: string, title = 'Eventet', anchored = '', timeEls: { h: number; m: number }[] = []) =>
        pickStartClock({ timeEls, semantic, anchored: () => anchored, title });

    it('intervallets start, inte slut (Mullsjö, Tyresö, Upplands Väsby)', () => {
        expect(pick('Eventet Datum: 1 december Tid: 08.00 - 18.00')).toEqual({ h: 8, m: 0 });
        expect(pick('Eventet söndag 29 november Kl. 11.00 – 18.00')).toEqual({ h: 11, m: 0 });
        expect(pick('Eventet Tisdagen den 1 december klockan 16.30 - 18.00')).toEqual({ h: 16, m: 30 });
        // SiteVisions skärmläsartext: "14.00 – till 18.00".
        expect(pick('Eventet 29 november 2026 klockan 14.00 – till 18.00')).toEqual({ h: 14, m: 0 });
    });

    it('intervallet vinner över lösa klockslag längre ner (Norrtälje)', () => {
        expect(pick('Eventet Datum: 29 november Tid: 15.00–17.00 Cafeterian kommer att vara öppen från 13:00'))
            .toEqual({ h: 15, m: 0 });
    });

    it('öppettider och telefontider räknas inte (Avesta)', () => {
        const avesta = 'Telefontider: Måndag–tisdag, torsdag–fredag klockan 08.00–16.30, onsdag klockan 09.00–16.30. '
            + 'Besök: Kungsgatan 18, Avesta. Måndag–fredag klockan 10.00 – 16.00. Luciakonsert Datum: 2026-12-12, kl 18.00 - 19.00';
        expect(pick(avesta, 'Luciakonsert')).toEqual({ h: 18, m: 0 });
        expect(rangeClocks('Öppet 10.00–16.00').map((r) => r.opening)).toEqual([true]);
    });

    it('första klockslaget, inte kvällstiden längre ner (Operan, Nygatan 6)', () => {
        expect(pick('Eventet Program 17.45: Huset och Nyfiket öppnar 18.30–19.30: Dansstuga')).toEqual({ h: 17, m: 45 });
        expect(pick('Eventet Från kl 10.00 lekar och visningar. Föreställning 19.30')).toEqual({ h: 10, m: 0 });
    });

    it('publiceringstiden är inte eventets (Motala)', () => {
        expect(pick('Publicerad: 26 november, 2026 kl 11:49 Eventet', 'Eventet', 'Eventet Tid: 15 december klockan 09.30-11.00'))
            .toEqual({ h: 9, m: 30 });
    });

    it('huvudrutan utan klockslag: läs från rubriken (Kulturkvarteret)', () => {
        expect(pick('Välkommen till en kväll med vintermusik.', 'Vinterkonsert', 'Vinterkonsert Lilla salen | 18:00 Biljetter'))
            .toEqual({ h: 18, m: 0 });
    });

    it('<time>-elementens start före texten (Bollnäs)', () => {
        expect(pick('Jul i Hå 11:00 – till 17:00', 'Jul i Hå', '', [{ h: 11, m: 0 }, { h: 17, m: 0 }])).toEqual({ h: 11, m: 0 });
    });
});

describe('SiteVisions Svelte-mall: slutet i datumelementet (Vetlanda)', () => {
    it('tar klockan ur första syskonet', () => {
        const html = `<html><head><title>Julmarknad - Vetlanda</title></head><body><main><h1>Julmarknad</h1>
            <dl><dt>Datum</dt><dd class="time"><time datetime="2099-11-29T17:00:00.000Z">29 november 2099</time>
            <span>klockan</span> <time datetime="14:00">14.00</time> <span>–</span> <span class="sr-only">till</span>
            <time datetime="18:00">18.00</time></dd></dl></main></body></html>`;
        const ev = extractFromHtml(html, 'https://vetlanda.se/evenemang/2099-11-09-julmarknad', 'Vetlanda')!;
        expect(ev.startDate.getFullYear()).toBe(2099);
        expect([ev.startDate.getMonth(), ev.startDate.getDate(), ev.startDate.getHours(), ev.startDate.getMinutes()]).toEqual([10, 29, 14, 0]);
    });
});

describe('venueIsJustCity (#298: Bio Roy och Form/Design Center hade staden som plats)', () => {
    it('staden, också dubblerad, är ingen lokal', () => {
        expect(venueIsJustCity('Göteborg', 'Göteborg')).toBe(true);
        expect(venueIsJustCity('Göteborg, Göteborg', 'Göteborg')).toBe(true);
        expect(venueIsJustCity('malmö', undefined, 'Malmö')).toBe(true);
        expect(venueIsJustCity('Bio Roy', 'Göteborg')).toBe(false);
        expect(venueIsJustCity('Göteborgs konserthus', 'Göteborg')).toBe(false);
    });
});

describe('labeledSingleDate (#298: Tekniska museets fredagar)', () => {
    const NOW = new Date(2026, 10, 29, 16, 0);
    it('"Datum: 4 december" vinner över "fram till 18 december" i ingressen', () => {
        const text = 'Varje helgfri fredag fram till 18 december kan föräldralediga upptäcka museet. Praktisk information Datum: 4 december Tid: 10:00-13:00 Plats: Tekniska museet';
        const d = labeledSingleDate(text, NOW)!;
        expect([d.getMonth(), d.getDate()]).toEqual([11, 4]);
    });
    it('passerat etiketterat datum stannar i det förflutna (eventet har varit)', () => {
        const d = labeledSingleDate('Datum: 13 november Tid: 10:00-13:00', NOW)!;
        expect([d.getFullYear(), d.getMonth(), d.getDate()]).toEqual([2026, 10, 13]);
    });
    it('intervall och listor lämnas åt den vanliga tolkningen', () => {
        expect(labeledSingleDate('Datum: 13 november – 18 december Tid: 10:00', NOW)).toBeNull();
        expect(labeledSingleDate('Datum: 4 och 11 december', NOW)).toBeNull();
        expect(labeledSingleDate('Inget datum här', NOW)).toBeNull();
    });
});

// Billetto 7/12 2026 (#352): utsnitt ur riktiga detaljsidor, tolkade med
// källans egna mönster ur registret. "Julkonsert i luciatid" (Vasaaulan,
// Göteborg) var inställd, saknade Event-JSON-LD och visades i Växjö.
describe('Billetto: inställda sidor och reservplatsen', () => {
    const cfg: any = (SOURCES as any[]).find(s => s.id === 'billetto')!.config;
    const gaData = (status: string) => `"event_construct":"non_seated / regular","event_status":"${status}","event_type":"concert","affiliation":"website"`;
    const placeButton = (venue: string, address: string) =>
        "<button class='text-left' onClick='document.querySelector(&#39;#venue&#39;).open = true; document.querySelector(&#39;#venue&#39;).scrollIntoView({behavior: &#39;smooth&#39;})'>\n"
        + `<span class='block'>\n${venue}\n</span>\n${address}\n</button>`;
    const mapDiv = (lat: string, lng: string) => `<div class='min-w-full' data-latitude='${lat}' data-longitude='${lng}' id='map' style='min-height: 480px'></div>`;

    it('sidans data säger "canceled" → inställd; "published" och andra källor → inte', () => {
        expect(isCancelledPage(gaData('canceled'), cfg.detailCancelled)).toBe(true);
        expect(isCancelledPage(gaData('published'), cfg.detailCancelled)).toBe(false);
        // "completed_cancelled_event_page" står i rekommendationslänkar även på andra sidor.
        expect(isCancelledPage('"placement":"completed_cancelled_event_page_above_event_details"', cfg.detailCancelled)).toBe(false);
        expect(isCancelledPage(gaData('canceled'), undefined)).toBe(false);
    });

    it('platsblocket ger lokal, adress, postort och kartans punkt', () => {
        const e = ev({ address: 'Universitetsplatsen 1' });
        const html = placeButton('Vasaaulan, Göteborgs Universitet', 'Universitetsplatsen 1, 405 30 Göteborg') + mapDiv('57.6987', '11.971');
        expect(applyDetailPlaceRegex(html, cfg.detailPlaceFallback, e)).toBe(true);
        expect(e).toMatchObject({
            venueName: 'Vasaaulan, Göteborgs Universitet', address: 'Universitetsplatsen 1, 405 30 Göteborg',
            city: 'Göteborg', coords: [57.6987, 11.971],
        });
    });

    it('adress utan postnummer: lokal och punkt ändå, ingen påhittad ort', () => {
        const e = ev();
        applyDetailPlaceRegex(placeButton('Dolores', 'Solnavägen 1B, Solna') + mapDiv('59.3591', '18.0021'), cfg.detailPlaceFallback, e);
        expect(e).toMatchObject({ venueName: 'Dolores', address: 'Solnavägen 1B, Solna', coords: [59.3591, 18.0021] });
        expect(e.city).toBeUndefined();
    });

    it('reservplatsen läses bara när sidan inte gav någon plats', () => {
        expect(isPlaceless(ev({ address: 'Universitetsplatsen 1' }), '')).toBe(true);
        expect(isPlaceless(ev({ city: 'Växjö' }), 'Växjö')).toBe(true);
        expect(isPlaceless(ev({ venueName: 'Vasaaulan' }), '')).toBe(false);
        expect(isPlaceless(ev({ coords: [57.6987, 11.971] }), '')).toBe(false);
        expect(isPlaceless(ev({ city: 'Göteborg' }), '')).toBe(false);
    });
});

// Älmhults kommun 27/12 2026 (#485): sidfotens öppettidsruta, avkortad.
const ALMHULT_PAGE = `<html><head><title>Midsommar | Älmhults kommun</title></head><body>
<h1>Midsommar</h1><p>Här hittar du platser där det arrangeras firanden.</p>
<time class="lp-pubdate small" datetime="2026-06-16T11:48:34+02:00">Uppdaterades: <span>16 juni 2026</span></time>
<div class="lp-openhours-today"><span class="lp-openhours-today__next-state">Öppnar 28 dec kl 08.00</span></div>
<script>AppRegistry.registerInitialState('12.825d',{"nextState":{"type":"OPENS","openhours":[{"opens":"2026-12-28T07:00:00.202Z","closes":"2026-12-28T15:00:00.202Z"}]}});</script>
</body></html>`;

describe('stripOpeningHours — Servicecenters öppettider är inget eventdatum', () => {
    const URL = 'https://www.almhult.se/upplevgora/evenemang/midsommar.6478.html';
    beforeAll(() => { vi.useFakeTimers(); vi.setSystemTime(new Date(2026, 11, 27, 11, 0)); });
    afterAll(() => { vi.useRealTimers(); });

    it('nästa öppning blir inte eventets datum', () => {
        const ev = cheerioFallback(ALMHULT_PAGE, URL, 'Älmhult');
        // Kvar är sidans uppdateringsdag i juni, som faller på fönsterfiltret.
        expect(ev!.startDate.getMonth()).toBe(5);
    });

    it('eventets eget datum på samma sida läses', () => {
        const ev = cheerioFallback(ALMHULT_PAGE.replace('Här hittar', '30 december 2026 kl 18.00. Här hittar'), URL, 'Älmhult')!;
        expect([ev.startDate.getMonth(), ev.startDate.getDate(), ev.startDate.getHours()]).toEqual([11, 30, 18]);
    });

    it('sidor utan öppettidsruta lämnas orörda', () => {
        const html = '<h1>Konsert</h1><p>Öppet 28 dec</p>';
        expect(stripOpeningHours(html)).toBe(html);
    });
});
