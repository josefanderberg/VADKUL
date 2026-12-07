/**
 * Runner — kör en Source genom dess engine och tar hand om gemensam pipeline:
 *   1. Datum-filter (inom fönstret)
 *   2. Validering (har titel, har URL, har datum)
 *   3. Dedup mot DB
 *   4. Geocoding via venueCoordinates (om engine inte gav coords)
 *   5. Klassificering via classifyEvent (om engine inte gav category)
 *   6. Skrivning till DB
 *
 * Engines är "rena" — de gör bara extraction.
 */

import { Source, Engine, EngineContext, RawEvent, SourceRunResult } from './types';
import { addEventsBatch, eventExistsInDb, refreshEventTime, refreshEventPlace, refreshEventEndDate, refreshEventContent, hideCancelledEvent } from '../utils/dbHelper';
import { isBareStreetAddress } from '../utils/swedishAddress';
import { pickBetterDescription, pickBetterHost, pickBetterPrice } from '../utils/contentRefresh';
import { buildingCandidatesOf } from '../utils/venueFromText';
import { looksLikeCinema } from '../utils/cinema';
import { ruleEmojiFor } from '../utils/emojiRules';
import { validEventEnd } from '../utils/eventEnd';
import { getSqliteEvent, lookupTatortNear, isPlaceName, sqlite } from '../utils/sqliteHelper';
import { buildLocalityIndex, findLocalityInText, LocalityIndex, TatortRow } from '../utils/localityFromText';
import { isRefreshRun } from './schedule';
import { geocodeVenueSweden, isCoarseSourceCoord, isInNordic, distanceKm, storedPrecisionOf, type GeoHit } from '../utils/venueCoordinates';
import { firstPreciseHit, shouldMovePlace, precisionRank } from '../utils/geocodeChain';
import { cleanLocationName } from '../utils/text';
import { classifyEvent } from '../utils/classify';
import { normalizeCategory } from '../utils/categoryNormalize';
import { normalizeRawEvent, isCancelledTitle, isOfferTitle, titleNamesEarlierYear } from '../utils/normalizeEvent';
import { uploadEventImage, isOurStorageUrl } from '../utils/storageHelper';
import { isLikelyLogoOrPlaceholderImage, normalizeImagePort, publishableImageUrl } from '../utils/imageFilter';
import { recordScrapeRun, setEventAudit, getSyncMeta, setSyncMeta } from '../utils/sqliteHelper';
import { auditEvent, ollamaIsAvailable } from '../utils/llmAudit';

const AUDIT_ENABLED = process.env.AUDIT_ENABLED === 'true';

/**
 * Innehålls-svep (2026-09-03): när tolkningen av beskrivning/pris ändras
 * (1500-tak i stället för 500, pris ur texten, contentRefresh) ska VARJE
 * källa göra EN full-refresh vid sin nästa körning så kända event läks
 * direkt — inte först vid var 4:e körning (upp till fyra veckor för
 * veckokällor). Stämplas per källa i sync_meta när motorn gått igenom;
 * dry-run och motorkrasch stämplar inte. Bumpa datumet när nästa sådan
 * ändring landar, så går svepet igen. Gäller ändringen bara några källor:
 * sätt `contentSweep` på dem i stället (sweepVersionFor).
 */
export const CONTENT_SWEEP_VERSION = '2026-09-03';
const sweepKey = (sourceId: string): string => `contentSweep.${sourceId}`;

/**
 * Svep per motor: när en motors tolkning ändras läser alla dess källor om sina
 * kända sidor en gång, vid sin nästa ordinarie körning (lasten sprids över
 * källornas egna intervall).
 *  - sitemap 2026-11-29 (#298): starttiden. Sluttiden ur "08.00 - 18.00"
 *    valdes som start, Vetlandas mall bar slutet i datumelementet, och
 *    klockslag efter 4 000 tecken indrag kom aldrig med. Mätt mot Runt
 *    knuten: 507 → 597 rätt av 715 sidor.
 */
export const ENGINE_SWEEP_VERSIONS: Partial<Record<string, string>> = {
    sitemap: '2026-11-29',
    // wp-rest 2026-11-29 (#298): klockslaget ur texten när datumet saknar det
    // (wp-v2) och när Tribe märker eventet heldag (Roslagen, Eslöv, Alingsås …).
    'wp-rest': '2026-11-29',
};

/** Svep-versionen som gäller för källan: den globala, motorns eller källans egen, den nyaste. */
export function sweepVersionFor(source: Pick<Source, 'contentSweep'> & { engine?: string }): string {
    const candidates = [CONTENT_SWEEP_VERSION, source.contentSweep, source.engine ? ENGINE_SWEEP_VERSIONS[source.engine] : undefined];
    return candidates.filter((v): v is string => !!v).sort().pop()!;
}

// 30 dagar. Håller databasen lean — events längre fram fångas ändå senare när
// de glider in i fönstret (och med färskare info då). Detalj-sidorna hämtas
// ändå för att FÅ event-datumet; fönstret avgör bara save/skip. Tillsammans
// med sitemap-datum-fixen (föredra framtida text-datum framför fel publicerings-
// datum) får near-term-events korrekt datum istället för att felaktigt
// filtreras bort. Override med SCRAPE_WINDOW_DAYS=N för bredare svep vid behov.
const DEFAULT_WINDOW_DAYS = parseInt(process.env.SCRAPE_WINDOW_DAYS || '30', 10);
/** Volym-säkring: max sparade event per källa & körning (override: source.maxSavedPerRun). */
const DEFAULT_SAVE_CAP = 3000;

/** Så länge efter ett passerat tillfälle provas adressen igen för ett nytt. */
export const STALE_REFETCH_DAYS = 45;
/**
 * Ett passerat tillfälle flyttas bara fram till ett nytt som ligger högst så
 * många dagar fram (#303, 28/11). En sida för ett engångsevent kan bära andra
 * event ("Fler evenemang": "Sticka för fred … till 14 jan 2027"), och datum-
 * tolken tar då det första framtida datumet på sidan. Östra Göinge flyttade så
 * "Byakväll med julskyltning" (26/11) till 14 januari. En verklig serie har
 * sitt nästa tillfälle inom några veckor; ett längre hopp får vänta till
 * refresh-körningen.
 */
export const STALE_MOVE_MAX_DAYS = 35;

/**
 * Är det sparade tillfället passerat, men så nyligen att sidan kan ha fått ett
 * nytt? Slutdatumet räknas: ett pågående event är inte passerat. Exporterad
 * för test.
 */
export function isStaleStored(
    row: { time?: string | null; endDate?: string | null } | null | undefined,
    windowStart: Date,
): boolean {
    if (!row?.time) return false;
    const time = new Date(row.time);
    if (isNaN(time.getTime()) || time >= windowStart) return false;
    const end = row.endDate ? new Date(row.endDate) : null;
    if (end && !isNaN(end.getTime()) && end >= windowStart) return false;
    return windowStart.getTime() - time.getTime() <= STALE_REFETCH_DAYS * 86_400_000;
}

function buildWindow(days: number): { windowStart: Date; windowEnd: Date } {
    const windowStart = new Date();
    windowStart.setHours(0, 0, 0, 0);
    const windowEnd = new Date(windowStart.getTime() + days * 24 * 60 * 60 * 1000);
    return { windowStart, windowEnd };
}

function isValidEvent(e: RawEvent): boolean {
    if (!e.title || e.title.trim().length < 2) return false;
    if (!e.url) return false;
    if (!e.startDate || isNaN(e.startDate.getTime())) return false;
    return true;
}

/**
 * hasSpecificTime: källans explicita flagga vinner (engines som har t.ex.
 * isFullDayEvent VET). Annars heuristik: false om tiden är midnatt i ANTINGEN
 * UTC eller lokal tid.
 *  - Lokal midnatt: ParseSwedishDate skapar lokal Date(y,m,d) → CEST 00:00
 *  - UTC midnatt:   ISO "2026-06-06" parsas av JS som UTC midnatt → 02:00 CEST
 * Båda är "fake-tider" där källan bara hade ett datum, ingen klocka.
 */
export function deriveHasSpecificTime(startDate: Date, explicit?: boolean): boolean {
    if (explicit !== undefined) return explicit;
    const isMidnightLocal = startDate.getHours() === 0 && startDate.getMinutes() === 0;
    const isMidnightUtc   = startDate.getUTCHours() === 0 && startDate.getUTCMinutes() === 0;
    return !(isMidnightLocal || isMidnightUtc);
}

/**
 * Geocoding-frågor i prioritetsordning för ett event: källans egna kandidater
 * om de finns (paraply-källors fallback-kedjor). Annars: gatuadress först
 * (mest precis när källan gav en — JSON-LD streetAddress t.ex.), sedan
 * "venueName, city", sist bara staden.
 */
export function geocodeQueriesFor(e: RawEvent): string[] {
    const candidates = e.geocodeCandidates?.length
        ? e.geocodeCandidates
        : [
            e.address ? [e.address, e.city].filter(Boolean).join(', ') : '',
            // "Saga - Bio 3:an", "Kino 2", "Norrbottensteatern Scen 2" → byggnaden
            // först; salongsnamnet träffar annars fel ort eller ingenting (#247).
            // En by i lokalnamnet följer med: "Folkets Hus, Biolokalen, Boliden"
            // (Skellefteå) blev annars Folkets Hus i Skellefteå, 45 km fel.
            ...buildingCandidatesOf(e.venueName).map((b) => [b, villageIn(e.venueName, e.city), e.city].filter(Boolean).join(', ')),
            e.venueName ? [e.venueName, e.city].filter(Boolean).join(', ') : '',
            e.city ?? '',
        ];
    // En ren gatuadress utan ort är ingen fråga att ställa till hela landet
    // (#352): Nominatim svarar med samma gata i en annan stad, och träffen
    // sparades som exakt. Har eventet en ort står den redan i frågan, eller
    // så håller nearCity svaret nära den.
    const anchored = !!e.city?.trim();
    // Dedupa (address kan vara identisk med venueName) och släng korta/tomma.
    return [...new Set(candidates)].filter((q) => q && q.trim().length > 2 && (anchored || !isBareStreetAddress(q)));
}

/** En ort i lokalnamnets senare segment som inte är eventets stad ("…, Boliden" i Skellefteå). */
export function villageIn(venueName: string | undefined, city: string | undefined): string | undefined {
    const segs = (venueName ?? '').split(',').map((s) => s.trim()).filter(Boolean).slice(1);
    const c = (city ?? '').trim().toLowerCase();
    return segs.find((s) => s.toLowerCase() !== c && isPlaceName(s));
}

/**
 * Offline-golv när INGEN geokodningskandidat gav något men källan angav ort:
 * ortens centroid ur SCB:s tätortsregister (lokal SQLite, ingen Nominatim,
 * bara entydiga namn). Fångar Nominatim-fel vid sparandet — 12/10 låg 255
 * swehockey-matcher på null-ön fast arenornas orter (Valbo, Älta, Kållered …)
 * var kända, och "NickBack Arena, Valbo" geokodar fint när Nominatim svarar.
 * Märks 'stad-centroid' så att geo-refine tar vid.
 */
export function tatortFloor(city: string | undefined): GeoHit | null {
    const name = (city ?? '').trim();
    if (name.length < 2) return null;
    const t = lookupTatortNear(name);
    return t ? [t[0], t[1], 'stad-centroid'] : null;
}

let localityIndex: LocalityIndex | null = null;
/**
 * Mittpunkt → orten i eventets egen text (#298, 29/11 2026): "Biblioteket i
 * Rockneby" på Kalmars mitt flyttas till Rockneby. Se utils/localityFromText.
 * Registret läses en gång per process. null = ingen bättre ort.
 */
export function localityUpgrade(e: RawEvent, lat: number, lng: number): GeoHit | null {
    try {
        localityIndex ??= buildLocalityIndex(sqlite.prepare('SELECT name, lat, lng, kommun FROM tatorter').all() as TatortRow[]);
    } catch {
        return null;   // inget tätortsregister (t.ex. tom testdatabas)
    }
    const hit = findLocalityInText({ address: e.address, venueName: e.venueName, title: e.title, city: e.city }, lat, lng, localityIndex);
    return hit ? [hit.lat, hit.lng, 'ort-centroid'] : null;
}

/** geocodedQuery för en grov källkoordinat (se isCoarseSourceCoord). */
export const COARSE_SOURCE_QUERY = 'källans ortskoordinat (grov)';

/**
 * Slår en geokodningsträff en grov källkoordinat (ortsmittpunkt, #199)? Bara
 * på plats- eller gatunivå: en ort- eller stadscentroid är inte bättre än
 * källans egen ortsmittpunkt, och träffar utan känd väg (gammal cache) kan
 * vara gamla stadsfallbackar.
 */
export function beatsCoarseSource(hit: GeoHit): boolean {
    return hit[2] === 'poi' || hit[2] === 'gata';
}

/**
 * Kända URL:er som motorn släppte helt (returnerade inte). Motorer som frågar
 * isKnownUrl men ändå returnerar eventet (wp-rest, bestevent) räknas i
 * found/duplicate-loopen — de får inte dubbelräknas här.
 */
export function countKnownDropped(knownUrls: Set<string>, rawEvents: { url?: string }[]): number {
    if (knownUrls.size === 0) return 0;
    const returned = new Set(rawEvents.map(e => e.url));
    let n = 0;
    for (const u of knownUrls) if (!returned.has(u)) n++;
    return n;
}

export async function runSource(
    source: Source,
    engines: Record<string, Engine>,
    opts: { dryRun?: boolean } = {},
): Promise<SourceRunResult> {
    const startedAt = Date.now();
    const result: SourceRunResult = {
        sourceId: source.id,
        durationMs: 0,
        found: 0,
        saved: 0,
        updated: 0,
        skipped: { duplicate: 0, outsideWindow: 0, invalid: 0 },
        errors: [],
        audited: 0,
        autoHidden: 0,
    };

    // Kontrollera Ollama-tillgänglighet en gång per source-körning (inte per event).
    // Om nere: stäng av audit för hela denna körning och logga en warning.
    let auditAvailable = false;
    if (AUDIT_ENABLED && !opts.dryRun) {
        auditAvailable = await ollamaIsAvailable();
        if (!auditAvailable) {
            console.warn(`  [${source.id}] ⚠️  AUDIT_ENABLED men Ollama svarar inte — audit hoppas över`);
        }
    }

    if (source.disabled || source.status === 'dead') {
        // Inget körförsök — registreras avsiktligt INTE i run-historiken.
        result.errors.push(source.status === 'dead' ? 'source is dead' : 'source is disabled');
        result.durationMs = Date.now() - startedAt;
        return result;
    }

    const engine = engines[source.engine];
    if (!engine) {
        result.errors.push(`Unknown engine: ${source.engine}`);
        result.durationMs = Date.now() - startedAt;
        if (!opts.dryRun) persistRun(source, startedAt, result);   // felkonfig ska synas i daily-report
        return result;
    }

    const { windowStart, windowEnd } = buildWindow(source.windowDays ?? DEFAULT_WINDOW_DAYS);
    // Var 4:e körning per källa är en full-refresh: skip-känt-optimeringen
    // stängs av så ändrade/flyttade event på kända URL:er fångas upp.
    // SCRAPE_FORCE_REFRESH=1 tvingar refresh (reparationer efter motorfixar).
    const sweepVersion = sweepVersionFor(source);
    const sweepDue = !opts.dryRun && getSyncMeta(sweepKey(source.id)) !== sweepVersion;
    const refreshKnown = !opts.dryRun && (isRefreshRun(source) || process.env.SCRAPE_FORCE_REFRESH === '1' || sweepDue);
    // URL:er motorn hoppade över FÖRE fetch för att de redan finns i DB.
    // De måste synas i run-historiken — annars ser en frisk källa utan NYA
    // event helt tom ut (found=0, inga skips) och auto-karantänen pausar den
    // (Visit Isabergsregionen 25/9: alla katalog-URL:er var redan kända).
    const knownUrls = new Set<string>();
    // Sidor som källan själv markerar som inställda (#352), och hur många
    // redan sparade event som doldes för det.
    const cancelledUrls = new Set<string>();
    let hiddenCancelled = 0;
    const ctx: EngineContext = {
        windowStart,
        windowEnd,
        log: (msg) => console.log(`  [${source.id}] ${msg}`),
        warn: (msg) => {
            result.errors.push(`ofullständig läsning: ${msg}`);
            console.warn(`  [${source.id}] ⚠️  ofullständig läsning: ${msg}`);
        },
        noteOutside: (n) => { if (n > 0) result.skipped.outsideWindow += n; },
        isStaleKnown: opts.dryRun ? async () => false : async (url) => isStaleStored(getSqliteEvent(url), windowStart),
        // Kostnadsoptimering för engines med dyra per-event-hämtningar.
        // I dry-run svarar vi alltid "okänd" så hela flödet syns i utskriften.
        isKnownUrl: opts.dryRun ? async () => false : async (url) => {
            const known = await eventExistsInDb(url);
            if (known) knownUrls.add(url);
            return known;
        },
        // Inställt hos källan: motorn returnerar inget event för sidan, så nya
        // sparas aldrig. Ett som redan är sparat döljs här — ingenting annat
        // rör event som motorn slutat ge. En torrkörning döljer inget, och då
        // får motorn inte heller glömma sidan.
        noteCancelled: async (url) => {
            cancelledUrls.add(url);
            const stored = getSqliteEvent(url);
            if (!stored || stored.hidden) return true;
            if (opts.dryRun) return false;
            const hidden = await hideCancelledEvent(url);
            if (hidden) hiddenCancelled++;
            return hidden;
        },
        refreshKnown,
    };
    if (refreshKnown) ctx.log(sweepDue ? `full-refresh-körning (innehålls-svep ${sweepVersion}): kända URL:er re-fetchas` : 'full-refresh-körning: kända URL:er re-fetchas');

    // Geocode-cache per källkörning — paraplyn återanvänder samma församling/
    // klubb/ort många gånger; spara Nominatim-anropen.
    const geoCache = new Map<string, GeoHit | null>();
    // Kandidatkedjan för ett event (adress → venue+stad → stad).
    // nearCity-validering: känner källan till staden får Nominatim inte
    // returnera en namne i fel stad ("S:t Nikolai kyrka" → Örebro för
    // Halmstad-event). Cache-nyckeln MÅSTE inkludera staden — samma fråga kan
    // ge olika svar för olika städer.
    const geocodeChainFor = (e: RawEvent) => firstPreciseHit(geocodeQueriesFor(e), async (q) => {
        const cacheKey = e.city ? `${q}|near:${e.city}` : q;
        if (!geoCache.has(cacheKey)) {
            geoCache.set(cacheKey, await geocodeVenueSweden(q, e.city ? { nearCity: e.city } : undefined));
        }
        return geoCache.get(cacheKey);
    });

    let rawEvents: RawEvent[];
    try {
        rawEvents = await engine(source.config, ctx);
    } catch (err) {
        result.errors.push(`engine threw: ${(err as Error).message}`);
        result.durationMs = Date.now() - startedAt;
        if (!opts.dryRun) persistRun(source, startedAt, result);   // krascher ska synas i run-historiken
        return result;
    }

    result.found = rawEvents.length;
    ctx.log(`engine returned ${rawEvents.length} events`);
    const knownDropped = countKnownDropped(knownUrls, rawEvents);
    if (knownDropped > 0) {
        // Räknas som dubbletter: källan lever, det fanns bara inget nytt.
        result.skipped.duplicate += knownDropped;
        ctx.log(`${knownDropped} kända URL:er skippade av motorn (räknas som dubbletter)`);
    }
    if (cancelledUrls.size > 0) {
        result.updated += hiddenCancelled;
        ctx.log(`${cancelledUrls.size} sidor inställda hos källan${hiddenCancelled > 0 ? `, ${hiddenCancelled} sparade event dolda` : ''}`);
    }

    // Volym-säkring (lärdom från SvK-floden 2026-06-11: ~19 700 ofiltrerade event
    // autopublicerades tills jobbet stoppades manuellt). En källa som plötsligt
    // levererar mångdubbel volym ska stanna vid taket och SYNAS som fel i
    // daily-report — inte tyst dränka databasen. Per-källa-override i registryt.
    const saveCap = source.maxSavedPerRun ?? DEFAULT_SAVE_CAP;

    // Firestore-skrivningar samlas och committas batchat efter loopen (i stället
    // för en `.add()` per event) — skonar Firestore vid stora körningar.
    const pendingWrites: any[] = [];

    for (const e of rawEvents) {
        if (result.saved >= saveCap) {
            // Golv 0: dubbletter och utanför-fönstret räknar även sidor som motorn
            // hoppade över före hämtning, och de finns inte i rawEvents.
            const unprocessed = Math.max(0, rawEvents.length - result.saved - result.skipped.duplicate
                - result.skipped.outsideWindow - result.skipped.invalid - result.autoHidden);
            result.errors.push(`volym-säkring: maxSavedPerRun=${saveCap} nått — ${unprocessed} event osparade (källan levererar onormalt mycket?)`);
            ctx.log(`🛑 ${result.errors[result.errors.length - 1]}`);
            break;
        }
        try {
            if (!isValidEvent(e)) {
                result.skipped.invalid++;
                continue;
            }
            // Central städning (normalizeEvent.ts): entiteter/taggar i titel,
            // beskrivning och platsnamn, FB-sidfot som beskrivning, arrangörs-
            // prefix "11/9 …" och " | VENUE"-suffix i titlar, flerradiga
            // platsnamn → venue + address. Revisionen 2026-08-20 visade att
            // per-engine-städning missade på 4 ställen — en plats, för alla.
            // Registrets lokal när motorn inte gav någon. Sitemap, wp-rest och listing
            // gör det själva; sitevision m.fl. gjorde det inte (Aurora i Kiruna 17/11
            // hamnade på ortens mittpunkt trots defaultVenue).
            const defaultVenue = (source.config as { defaultVenue?: string } | undefined)?.defaultVenue;
            if (defaultVenue && !e.venueName) e.venueName = defaultVenue;
            normalizeRawEvent(e, source.hostName);
            if (isCancelledTitle(e.title) || isOfferTitle(e.title)) {
                result.skipped.invalid++;
                continue;
            }
            // Titeln säger ett tidigare år: ett passerat event med framgissat år.
            if (titleNamesEarlierYear(e.title, e.startDate)) {
                result.skipped.outsideWindow++;
                continue;
            }
            // Ett event som började före i dag men pågår hör hemma i fönstret
            // (#303): en julmarknad eller utställning som vi ser första gången
            // dag två kastades förr som "utanför", och kom aldrig in. Slutdatumet
            // måste klara validEventEnd (högst 30 dygns spann), samma regel som
            // avgör om något får visas som pågående.
            const ongoingEnd = e.startDate < windowStart ? validEventEnd(e.startDate, e.endDate) : null;
            const ongoing = !!ongoingEnd && ongoingEnd >= windowStart;
            if ((e.startDate < windowStart && !ongoing) || e.startDate >= windowEnd) {
                result.skipped.outsideWindow++;
                continue;
            }
            if (!opts.dryRun && await eventExistsInDb(e.url)) {
                // Återkommande event under EN adress: det sparade tillfället har
                // passerat och källan visar nu nästa. Flytta fram tiden på en vanlig
                // körning också, annars står eventet på en passerad dag till nästa
                // full-refresh (Gävle 28/11: 15 av 92 poster i fönstret).
                if (!refreshKnown && isStaleStored(getSqliteEvent(e.url), windowStart)
                    && e.startDate.getTime() - windowStart.getTime() <= STALE_MOVE_MAX_DAYS * 86_400_000) {
                    const moved = await refreshEventTime(
                        e.url, e.startDate, deriveHasSpecificTime(e.startDate, e.hasSpecificTime),
                    );
                    if (moved) {
                        result.updated++;
                        ctx.log(`  ⏭️  nästa tillfälle: ${e.title.slice(0, 50)} → ${e.startDate.toISOString()}`);
                        const nextEnd = validEventEnd(e.startDate, e.endDate);
                        if (nextEnd) await refreshEventEndDate(e.url, nextEnd.toISOString());
                    }
                }
                // Refresh-körning: uppdatera tiden om källan nu säger något
                // annat (flyttat datum, eller klockslag publicerat i efterhand).
                if (refreshKnown) {
                    const changed = await refreshEventTime(
                        e.url, e.startDate, deriveHasSpecificTime(e.startDate, e.hasSpecificTime),
                    );
                    if (changed) {
                        result.updated++;
                        ctx.log(`  🔄 tid uppdaterad: ${e.title.slice(0, 50)} → ${e.startDate.toISOString()}`);
                    }
                    // Plats: källan ger nu en venue medan det sparade bara var
                    // stads-fallbacken (defaultCity) → geokoda och flytta.
                    const storedRow = getSqliteEvent(e.url);
                    const storedLoc = (storedRow?.locationName ?? '').trim().toLowerCase();
                    const storedUngeocoded = !(storedRow?.lat) || !(storedRow?.lng);
                    // Sparad helt utan plats: null-ön med fallbacknamnet "Sverige" (eller
                    // tomt). Då räcker det att källan NU ger en ort — Gotlands Museum/
                    // Medley/NBV-eventen (12/10) läks annars aldrig, eftersom backfill-
                    // geocode hoppar över "Sverige" (ingen ledtråd att geokoda).
                    const storedPlaceless = !!storedRow && storedUngeocoded && (storedLoc === '' || storedLoc === 'sverige');
                    const cityLower = (e.city ?? '').trim().toLowerCase();
                    // Sparad på källans defaultCity-fallback medan titeln/sidan nu
                    // pekar ut en ANNAN ort (Visit Isabergsregionen 28/9: Torghuset
                    // → Smålandsstenar, "… Reftele" → Reftele, allt låg i Gislaved).
                    const defaultLower = String((source.config as { defaultCity?: string })?.defaultCity ?? '').trim().toLowerCase();
                    const movedFromDefault = !!defaultLower && storedLoc === defaultLower && !!cityLower && cityLower !== defaultLower;
                    // Källan levererar nu EGNA koordinater medan det sparade bara
                    // var stadscentroid/ogeokodat → flytta eventet dit. Utan detta
                    // fastnar event som sparades innan källans koordinat-join
                    // började täcka dem på centroiden för alltid (oland.se 2026-08-31).
                    if (e.coords && (storedUngeocoded || storedRow?.geoPrecision === 'stad-centroid')) {
                        // "Sverige" är bara fallbacken — källans venue/ort ersätter den.
                        const loc = (storedPlaceless ? '' : storedRow?.locationName) || e.venueName || e.city || storedRow?.locationName || '';
                        const coarse = isCoarseSourceCoord(e.coords[0], e.coords[1]);
                        if (await refreshEventPlace(e.url, loc, e.coords[0], e.coords[1],
                            coarse ? COARSE_SOURCE_QUERY : 'källans egna koordinater', true, coarse ? 'ort-centroid' : 'kallkoordinat')) {
                            result.updated++;
                            ctx.log(`  📍 koordinater från källan: ${e.title.slice(0, 50)}`);
                        }
                    } else if (storedRow && storedRow.geoPrecision === 'kallkoordinat'
                        && isCoarseSourceCoord(storedRow.lat ?? 0, storedRow.lng ?? 0)) {
                        // Sparad på en grov källkoordinat (ortsmittpunkt, #199) från
                        // innan vakten fanns: prova adressen/venuen nu. Bara en träff
                        // på plats- eller gatunivå flyttar eventet.
                        const best = await geocodeChainFor(e);
                        if (best && beatsCoarseSource(best.hit)
                            && await refreshEventPlace(e.url, storedRow.locationName || e.venueName || best.query, best.hit[0], best.hit[1], best.query, true, best.hit[2] ?? null)) {
                            result.updated++;
                            ctx.log(`  📍 grov källkoordinat ersatt: ${e.title.slice(0, 50)} → ${best.query}`);
                        }
                    } else if ((e.venueName || movedFromDefault || storedPlaceless) && cityLower && (storedLoc === cityLower || storedLoc === '' || storedLoc === 'sverige' || storedUngeocoded || movedFromDefault)) {
                        const q = e.venueName ? `${e.venueName}, ${e.city}` : e.city!;
                        // Kandidatkedjan (t.ex. bibliotekskonsortiers medlemsorter) först, annars venue+stad.
                        let hit: GeoHit | null = e.coords ? [e.coords[0], e.coords[1], 'kallkoordinat'] : null;
                        // Bara ort (ingen venue) → rakt till overifierad centroid nedan.
                        if (!hit) {
                            const best = await firstPreciseHit(
                                [...(e.geocodeCandidates ?? []), ...(e.venueName ? [q] : [])],
                                (cand) => geocodeVenueSweden(cand, { nearCity: e.city! }),
                            );
                            hit = best?.hit ?? null;
                        }
                        // Sista utväg för OGEOKODADE: stadscentrum (synligt på kartan, och
                        // geo-refine-klustren tar det vidare) — men märk som overifierat.
                        let verified = true;
                        if (!hit && (storedUngeocoded || movedFromDefault)) {
                            hit = (await geocodeVenueSweden(e.city!)) ?? tatortFloor(e.city);
                            verified = false;
                            if (hit) hit = [hit[0], hit[1], 'stad-centroid'];
                        }
                        if (hit && await refreshEventPlace(e.url, q, hit[0], hit[1], e.coords ? 'källans egna koordinater' : (verified ? q : `stad: ${e.city}`), verified, hit[2])) {
                            result.updated++;
                            ctx.log(`  📍 plats uppdaterad: ${e.title.slice(0, 50)} → ${q}`);
                        }
                    } else if (storedRow && !e.coords && storedRow.lat && storedRow.lng
                        && precisionRank(storedPrecisionOf(storedRow)) < 3
                        && (e.venueName || e.address || e.geocodeCandidates?.length)) {
                        // Sparad på en mittpunkt (#247): kedjan har kanske blivit bättre
                        // sedan dess — lokalen hittas nu, eller mittpunkten var fel ort
                        // (kommunens mitt, en annan medlemsort). Rättelser i kedjan når
                        // annars aldrig gamla event. Bara uppåt i precision eller till en
                        // annan punkt av samma slag (shouldMovePlace).
                        const stored = { lat: storedRow.lat, lng: storedRow.lng, precision: storedPrecisionOf(storedRow) };
                        const best = await geocodeChainFor(e);
                        // "Östersund, Östersund" sparad som 'poi': märkningen ska rättas även när punkten står kvar.
                        const relabel = stored.precision !== (storedRow.geoPrecision ?? null);
                        if (best && (shouldMovePlace(stored, best.hit, distanceKm) || relabel)
                            && await refreshEventPlace(e.url, storedRow.locationName || e.venueName || best.query, best.hit[0], best.hit[1], best.query, true, best.hit[2] ?? null)) {
                            result.updated++;
                            ctx.log(`  📍 mittpunkt läkt: ${e.title.slice(0, 50)} → ${best.query} (${best.hit[2] ?? '?'})`);
                        }
                    } else if (storedPlaceless && (e.venueName || e.geocodeCandidates?.length)) {
                        // Plats men ingen ort (konsortiefilial ur titeln, NBV-venue utan
                        // postort): samma kandidatkedja som för ett nytt event.
                        const best = await firstPreciseHit(geocodeQueriesFor(e), (cand) => geocodeVenueSweden(cand));
                        const loc = e.venueName || best?.query || '';
                        if (best && await refreshEventPlace(e.url, loc, best.hit[0], best.hit[1], best.query, true, best.hit[2] ?? null)) {
                            result.updated++;
                            ctx.log(`  📍 plats uppdaterad: ${e.title.slice(0, 50)} → ${loc}`);
                        }
                    }
                    // Slutdatum: kända event fylls på när källan ger ett
                    // GILTIGT (slut > start, max 30 dygn) — så flerdagars-
                    // festivaler som redan låg i DB (Live at Heart) får sitt
                    // spann utan re-skrapning från noll.
                    const validEnd = validEventEnd(e.startDate, e.endDate);
                    if (validEnd && await refreshEventEndDate(e.url, validEnd.toISOString())) {
                        result.updated++;
                        ctx.log(`  📅 slutdatum satt: ${e.title.slice(0, 50)} → ${validEnd.toISOString().slice(0, 10)}`);
                    }
                    // Innehåll: byt beskrivning BARA när källan nu bevisligen ger
                    // bättre (hel text där den sparade kapades vid gammalt tak,
                    // återfunna å/ä/ö, borttaget �, platshållare → riktig text —
                    // se utils/contentRefresh). Pris fylls bara på där det saknas;
                    // normalizeRawEvent har redan plockat pris ur texten om källan
                    // inte gav något. Utan detta låg 1 509 kapade och 159 å/ä/ö-
                    // lösa beskrivningar kvar för alltid (kända URL:er hoppas över).
                    // Värd: källans eget namn → arrangören per event, när källan
                    // nu ger en (evenemangsguiderna, detailOrganizer 12/10).
                    const betterDesc = pickBetterDescription(storedRow?.description, e.description);
                    const betterPrice = pickBetterPrice(storedRow?.price, e.price);
                    const betterHost = pickBetterHost(storedRow?.hostName, e.hostName, source.hostName);
                    if ((betterDesc || betterPrice || betterHost) && await refreshEventContent(e.url, {
                        ...(betterDesc ? { description: betterDesc } : {}),
                        ...(betterPrice ? { price: betterPrice } : {}),
                        ...(betterHost ? { hostName: betterHost } : {}),
                    })) {
                        result.updated++;
                        const what = [betterDesc ? 'beskrivning' : '', betterPrice ? `pris ${betterPrice}` : '', betterHost ? `värd ${betterHost}` : ''].filter(Boolean).join(' + ');
                        ctx.log(`  📝 ${what} uppdaterad: ${e.title.slice(0, 50)}`);
                    }
                }
                result.skipped.duplicate++;
                continue;
            }

            // Geocoding: använd engine-koords om de finns, annars prova källans
            // kandidat-kedja (default: adress → venue+stad → stad) tills träff.
            // geocodedQuery sparas i DB så geo-refine/admin ser provenansen.
            let lat = e.coords?.[0] ?? 0;
            let lng = e.coords?.[1] ?? 0;
            let geocodedQuery = e.coords ? 'källans egna koordinater' : '';
            let geoPrecision: string | null = e.coords ? 'kallkoordinat' : null;
            // Validera källans koordinater: paraply-API:er (Naturskydd/Hembygd)
            // levererar ibland PROJICERADE koordinater (SWEREF99/RT90, t.ex.
            // lat=6129956) som spränger WGS84-intervallet och kraschar kartan.
            // Lita bara på koords inom nordiska bounds; annars kasta + geokoda.
            if ((lat || lng) && !isInNordic(lat, lng)) {
                ctx.log(`⚠️ ogiltiga koords [${lat},${lng}] från källan för "${e.title.slice(0, 40)}" — geokodar på namn`);
                lat = 0; lng = 0; geocodedQuery = ''; geoPrecision = null;
            }
            // Grov källkoordinat = ortsmittpunkt på exakta bågminuter (#199):
            // rätt trakt i bästa fall, fel by i värsta (Hestra Handsken låg vid
            // Rydaholm). Den får aldrig märkas som exakt — den står kvar som
            // reserv, märkt ort-centroid, och adressen/venuen provas först.
            const coarseSource = isCoarseSourceCoord(lat, lng);
            if (coarseSource) { geocodedQuery = COARSE_SOURCE_QUERY; geoPrecision = 'ort-centroid'; }
            if (!opts.dryRun && coarseSource) {
                const best = await geocodeChainFor(e);
                if (best && beatsCoarseSource(best.hit)) {
                    ctx.log(`  📍 grov källkoordinat [${lat},${lng}] ersatt av "${best.query}": ${e.title.slice(0, 40)}`);
                    lat = best.hit[0]; lng = best.hit[1];
                    geocodedQuery = best.query; geoPrecision = best.hit[2];
                }
            } else if (!opts.dryRun && !lat && !lng) {
                const best = await geocodeChainFor(e);
                if (best) {
                    lat = best.hit[0]; lng = best.hit[1];
                    geocodedQuery = best.query; geoPrecision = best.hit[2] ?? null;
                } else {
                    const floor = tatortFloor(e.city);
                    if (floor) {
                        lat = floor[0]; lng = floor[1];
                        geocodedQuery = `tätort: ${e.city}`; geoPrecision = floor[2];
                    }
                }
            }
            // Mittpunkt: står en annan ort i adressen, lokalnamnet eller titeln?
            if (!opts.dryRun && (lat || lng) && (geoPrecision === 'stad-centroid' || geoPrecision === 'ort-centroid')) {
                const up = localityUpgrade(e, lat, lng);
                if (up) {
                    lat = up[0]; lng = up[1];
                    geocodedQuery = `tätort i texten (${geocodedQuery || 'mittpunkt'})`; geoPrecision = up[2];
                }
            }

            // classifyHints (t.ex. WP-termer) går till klassificeraren men sparas
            // aldrig i beskrivningen — förr hamnade "aktiviteter & upplevelser
            // kultur & nöje …" sist i 30 Visit Piteå-texter (2026-09-04).
            const category = normalizeCategory(e.category || classifyEvent(e.title, [e.description, e.classifyHints].filter(Boolean).join(' ')));

            // ── LLM-audit (opt-in, kräver AUDIT_ENABLED=true + Ollama uppe) ──
            let auditVerdict: string | undefined;
            let auditConfidence: string | undefined;
            if (auditAvailable) {
                try {
                    const auditResult = await auditEvent({
                        title: e.title,
                        locationName: cleanLocationName(e.venueName || e.city),
                        extractedAddress: e.address,
                        description: e.description,
                        hostName: source.hostName,
                        url: e.url,
                    });
                    result.audited++;
                    auditVerdict    = auditResult.verdict;
                    auditConfidence = auditResult.confidence;

                    if (auditResult.verdict === 'junk' && auditResult.confidence === 'high') {
                        result.autoHidden++;
                        ctx.log(`  🗑️  auto-hide (junk/high): ${e.title.slice(0, 60)}`);
                        continue;
                    }
                } catch (auditErr) {
                    // Audit-fel bryter aldrig pipeline — logga och gå vidare.
                    ctx.log(`  ⚠️  audit-fel på "${e.title.slice(0, 40)}": ${(auditErr as Error).message}`);
                }
            }

            // Port-mismatch ("https://…:80/", Axiell-sajterna) lagas INNAN
            // logo-filtret och Storage-uppladdningen — fetch mot :80 över TLS
            // kan aldrig lyckas, så bilden blev annars kvar som död remote-URL.
            if (e.imageUrl) e.imageUrl = normalizeImagePort(e.imageUrl);
            // Rotrelativa sökvägar (Sitevision-kommunerna Norrtälje, Borås,
            // Gislaved: "/images/18.…", 12/10) löses mot eventets sida —
            // annars kan varken Storage-uppladdningen eller webben ladda dem.
            // data:-platshållare blir ingen bild alls.
            if (e.imageUrl && !/^https?:\/\//i.test(e.imageUrl)) e.imageUrl = publishableImageUrl(e.imageUrl, e.url);
            // Loggor/platshållare (kommunsajters generiska og:image) blir
            // hellre bildlöst kort än en stadssida full av samma logga.
            if (isLikelyLogoOrPlaceholderImage(e.imageUrl)) e.imageUrl = undefined;

            if (opts.dryRun) {
                const fieldHealth = {
                    title: !!e.title,
                    date: !!e.startDate,
                    venue: !!e.venueName,
                    city: !!e.city,
                    desc: !!(e.description && e.description.length > 10),
                    img: !!e.imageUrl,
                };
                const filled = Object.values(fieldHealth).filter(Boolean).length;
                const flags = Object.entries(fieldHealth).map(([k,v]) => v ? k : `~${k}`).join(' ');
                ctx.log(`[DRY ${filled}/6] ${e.startDate.toISOString().slice(0,10)} | ${e.title.slice(0,50)} | ${e.venueName || e.city || '?'} | ${flags}`);
                result.saved++;
                continue;
            }

            const hasSpecificTime = deriveHasSpecificTime(e.startDate, e.hasSpecificTime);

            // Ladda upp bild till vår Storage — så vi inte är beroende av att
            // remote-URL inte expirar (typ FB CDN som expirar var 7:e dag).
            let finalImageUrl: string | null = e.imageUrl || null;
            if (finalImageUrl && !isOurStorageUrl(finalImageUrl)) {
                const hosted = await uploadEventImage(finalImageUrl, e.url);
                if (hosted) finalImageUrl = hosted;
                // Om upload misslyckas: behåll originalet (kanske funkar ett tag)
            }

            // Slutdatum bara när källan ger ett GILTIGT (slut > start, max
            // 30 dygn — utils/eventEnd); annars utelämnat helt så Firestore-
            // dokumentet inte bär ett null-fält i onödan.
            const validEnd = validEventEnd(e.startDate, e.endDate);

            // Regelstyrd emoji (🎬 bio, 🏑 ligamatch, 🥏 discgolf …) sätts redan vid spar;
            // övriga event lämnar emoji åt auditen/kategoridefaulten.
            const ruleEmoji = ruleEmojiFor(e.title, e.venueName, e.url);

            pendingWrites.push({
                title: e.title,
                url: e.url,
                time: e.startDate,
                ...(validEnd ? { endDate: validEnd } : {}),
                hasSpecificTime,
                locationName: cleanLocationName(e.venueName || e.city || 'Sverige') || 'Sverige',
                extractedAddress: e.address || '',
                geocodedQuery,
                lat,
                lng,
                geoPrecision,
                // Paraply-källor (församling/klubb/krets) sätter värd per event.
                hostName: e.hostName || source.hostName,
                // Biovisningar är alltid scen (taxonomin: film → stage) — klassificeraren
                // gissade musik/familj/kurs på filmtitlar (158 av 619 låg fel 2026-09-04).
                category: looksLikeCinema(e.title, e.venueName) ? 'stage' : category,
                description: e.description || '',
                coverImage: finalImageUrl,
                // null (ej undefined) när pris saknas: Firestore vägrar undefined,
                // och SQLite-upsert COALESCE:ar null → bevarar LLM-extraherat pris.
                price: e.price || null,
                ...(ruleEmoji ? { emoji: ruleEmoji } : {}),
                createdAt: new Date(),
                // OBS: betyder "har koordinater" (även stad-centroid) — kvalitets-
                // sanningen bor i geoPrecision. Semantiken låst av konsumenterna
                // (stadsinlägg/digest/aggregat filtrerar på flaggan).
                isLocationVerified: lat !== 0 || lng !== 0,
                // 'raw' när audit är på så eventet väntar på granskning;
                // 'published' direkt annars — annars syns det inte i webben.
                status: process.env.AUDIT_ENABLED === 'true' ? 'raw' : 'published',
            });
            result.saved++;

            if (auditVerdict && auditConfidence) {
                setEventAudit(e.url, auditVerdict, auditConfidence);
            }
        } catch (err) {
            result.errors.push(`event "${e.title}": ${(err as Error).message}`);
        }
    }

    // Flusha alla nya event i batchade Firestore-skrivningar (SQLite skrivs alltid,
    // även om en commit fallerar). Dedup mot existerande är redan gjord i loopen.
    if (!opts.dryRun && pendingWrites.length > 0) {
        const { written, errors } = await addEventsBatch(pendingWrites);
        errors.forEach((er) => result.errors.push(er));
        ctx.log(`batch: ${written}/${pendingWrites.length} event skrivna till Firestore`);
    }

    result.durationMs = Date.now() - startedAt;
    const auditSuffix = result.audited > 0
        ? `, audited ${result.audited}, auto-hidden ${result.autoHidden}`
        : '';
    const updatedSuffix = result.updated > 0 ? `, updated ${result.updated}` : '';
    ctx.log(
        `done in ${result.durationMs}ms — saved ${result.saved}${updatedSuffix}, ` +
        `dup ${result.skipped.duplicate}, outside ${result.skipped.outsideWindow}, ` +
        `invalid ${result.skipped.invalid}, errors ${result.errors.length}${auditSuffix}`,
    );

    // Dry-run lämnar inga spår: en "would save 19686"-rad i scrape_runs skulle
    // förgifta daily-report och expectedMinEvents-regressionen.
    if (!opts.dryRun) persistRun(source, startedAt, result);
    // Motorn gick igenom → svepet är gjort för den här källan (per-event-fel
    // hindrar inte; en motorkrasch returnerar tidigare och stämplar inte).
    if (sweepDue) setSyncMeta(sweepKey(source.id), sweepVersion);
    return result;
}

/** Persist run-history för observability — anropas även vid engine-krasch/felkonfig. */
function persistRun(source: Source, startedAt: number, result: SourceRunResult): void {
    recordScrapeRun({
        sourceId: source.id,
        hostName: source.hostName,
        startedAt: new Date(startedAt),
        durationMs: result.durationMs,
        found: result.found,
        saved: result.saved,
        skippedDuplicate: result.skipped.duplicate,
        skippedOutsideWindow: result.skipped.outsideWindow,
        skippedInvalid: result.skipped.invalid,
        errorCount: result.errors.length,
        firstError: result.errors[0]?.slice(0, 300),
        hiddenCount: 0,
        errors: result.errors.map(e => e.slice(0, 300)),
        auditedCount: result.audited,
        autoHiddenCount: result.autoHidden,
    });
}

/**
 * Enkel parallell-pool utan extra deps. Kör upp till `concurrency` källor
 * samtidigt; nästa hämtas från kön när en blir klar.
 */
async function runWithConcurrency<T, R>(
    items: T[],
    concurrency: number,
    fn: (item: T) => Promise<R>,
): Promise<R[]> {
    const queue = items.slice();
    const results: R[] = [];
    const workers = Array.from({ length: Math.max(1, Math.min(concurrency, items.length)) }, async () => {
        while (queue.length > 0) {
            const item = queue.shift();
            if (item === undefined) break;
            const r = await fn(item);
            results.push(r);
        }
    });
    await Promise.all(workers);
    return results;
}

export interface RunSourcesOptions {
    /** Hur många källor som körs parallellt (default 4). */
    concurrency?: number;
    /** Om true: hämta + validera men SKRIV INTE till DB. Bra för testning. */
    dryRun?: boolean;
}

/**
 * Kör flera källor parallellt (begränsat antal samtidigt).
 *
 * OBS: per-domän rate limiting sköts inom motorerna när det behövs. Nominatim
 * (geocoding) är fortfarande seriellt eftersom de delar global throttle inne
 * i `geocodeVenueSweden`.
 */
export async function runSources(
    sources: Source[],
    engines: Record<string, Engine>,
    opts: RunSourcesOptions = {},
): Promise<SourceRunResult[]> {
    const concurrency = opts.concurrency ?? 4;
    console.log(`\n[Sources] Running ${sources.length} sources, concurrency=${concurrency}\n`);

    return runWithConcurrency(sources, concurrency, async (src) => {
        console.log(`=== ${src.id} (${src.engine}) START ===`);
        const r = await runSource(src, engines, { dryRun: opts.dryRun });
        console.log(`=== ${src.id} END — ${opts.dryRun ? 'would save' : 'saved'} ${r.saved}/${r.found} in ${r.durationMs}ms ===`);
        return r;
    });
}

/**
 * Sammanställ resultat efter en körning — tabell + totaler.
 */
export function summarize(results: SourceRunResult[]): void {
    console.log('\n=== SOURCES SUMMARY ===');
    let totalSaved = 0;
    let totalFound = 0;
    let totalErrors = 0;
    for (const r of results) {
        totalSaved += r.saved;
        totalFound += r.found;
        totalErrors += r.errors.length;
        const status = r.errors.length > 0 ? '⚠️' : (r.saved > 0 ? '✅' : '○');
        console.log(
            `${status} ${r.sourceId.padEnd(28)} ` +
            `saved=${String(r.saved).padStart(4)}  ` +
            `found=${String(r.found).padStart(4)}  ` +
            `dup=${String(r.skipped.duplicate).padStart(3)}  ` +
            `outside=${String(r.skipped.outsideWindow).padStart(3)}  ` +
            `err=${r.errors.length}  ` +
            `${r.durationMs}ms`,
        );
    }
    console.log('─'.repeat(50));
    console.log(`TOTAL: saved=${totalSaved}, found=${totalFound}, errors=${totalErrors}\n`);
}
