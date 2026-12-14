import Database from 'better-sqlite3';
import path from 'path';
import fs from 'fs';

/**
 * Lokal SQLite-spegel av `linkEvents`. Skriver parallellt med Firestore så vi
 * alltid har en lokal upplaga (för Mac Mini-körningar utan nätberoende, snabba
 * queries, och som källa när vi byter ut Firestore framöver).
 *
 * DB-fil: apps/scraper/events.db (övergripande för alla DB_TARGETs — lokal SQLite
 * är samma oavsett om Firestore pekar mot prod/emulator).
 * Kan overridas med env SCRAPER_SQLITE_PATH.
 */

// ':memory:' stöds för tester — ren in-memory-DB utan filsystem.
const dbPath = process.env.SCRAPER_SQLITE_PATH === ':memory:'
    ? ':memory:'
    : process.env.SCRAPER_SQLITE_PATH
        ? path.resolve(process.env.SCRAPER_SQLITE_PATH)
        : path.resolve(__dirname, '../../events.db');

// Säkerställ att katalogen finns
if (dbPath !== ':memory:') fs.mkdirSync(path.dirname(dbPath), { recursive: true });

const sqlite = new Database(dbPath);
sqlite.pragma('journal_mode = WAL');

sqlite.exec(`
    CREATE TABLE IF NOT EXISTS link_events (
        url                  TEXT PRIMARY KEY,
        title                TEXT,
        time                 TEXT,           -- ISO-8601
        locationName         TEXT,
        extractedAddress     TEXT,
        geocodedQuery        TEXT,
        lat                  REAL,
        lng                  REAL,
        hostName             TEXT,
        category             TEXT,
        coverImage           TEXT,
        description          TEXT,
        attendees            INTEGER,
        createdAt            TEXT,           -- ISO-8601
        isLocationVerified   INTEGER DEFAULT 0,
        isHostVerified       INTEGER DEFAULT 0,
        hidden               INTEGER DEFAULT 0,
        firestoreId          TEXT,
        updatedAt            TEXT
    );

    CREATE INDEX IF NOT EXISTS idx_link_events_time     ON link_events(time);
    CREATE INDEX IF NOT EXISTS idx_link_events_hidden   ON link_events(hidden);
    CREATE INDEX IF NOT EXISTS idx_link_events_verified ON link_events(isLocationVerified);

    -- Run-history: en rad per scraper-körning så vi kan se trender och regressioner.
    CREATE TABLE IF NOT EXISTS scrape_runs (
        id                       INTEGER PRIMARY KEY AUTOINCREMENT,
        source_id                TEXT    NOT NULL,
        host_name                TEXT    NOT NULL,
        started_at               TEXT    NOT NULL,            -- ISO timestamp
        duration_ms              INTEGER,
        found                    INTEGER DEFAULT 0,
        saved                    INTEGER DEFAULT 0,
        skipped_duplicate        INTEGER DEFAULT 0,
        skipped_outside_window   INTEGER DEFAULT 0,
        skipped_invalid          INTEGER DEFAULT 0,
        error_count              INTEGER DEFAULT 0,
        first_error              TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_scrape_runs_source     ON scrape_runs(source_id, started_at);
    CREATE INDEX IF NOT EXISTS idx_scrape_runs_started_at ON scrape_runs(started_at);

    -- Known venues: manuell koordinattabell för Växjö + övriga orter.
    -- Ersätter det hårdkodade VAXJO_VENUES-objektet. Administreras via manage-venues.ts.
    CREATE TABLE IF NOT EXISTS known_venues (
        id         INTEGER PRIMARY KEY AUTOINCREMENT,
        name       TEXT    NOT NULL UNIQUE,
        lat        REAL    NOT NULL,
        lng        REAL    NOT NULL,
        city       TEXT    DEFAULT 'Växjö',
        notes      TEXT,
        created_at TEXT    NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_known_venues_name ON known_venues(name);

    -- Persistent geocoding-cache: Nominatim-svar per normaliserad query.
    -- ok=1 → lat/lng giltiga; ok=0 → query gav inget (negativ cache, så vi
    -- inte hamrar Nominatim med samma misslyckade fråga varje natt).
    CREATE TABLE IF NOT EXISTS geocode_cache (
        query      TEXT PRIMARY KEY,
        lat        REAL,
        lng        REAL,
        ok         INTEGER NOT NULL,
        checked_at TEXT    NOT NULL
    );

    -- SCB:s tätorter (CC0, seed-tatorter-scb.ts): deterministiska ortcentroider
    -- för suffix-/förenings-/första-ords-fallbacken — noll Nominatim-beroende.
    CREATE TABLE IF NOT EXISTS tatorter (
        id     INTEGER PRIMARY KEY AUTOINCREMENT,
        name   TEXT NOT NULL,
        kommun TEXT,
        lan    TEXT,
        lat    REAL NOT NULL,
        lng    REAL NOT NULL,
        bef    INTEGER
    );
    CREATE INDEX IF NOT EXISTS idx_tatorter_name ON tatorter(name COLLATE NOCASE);

    -- Sync-metadata (nyckel/värde): cursors för inkrementell Firestore→SQLite-sync.
    CREATE TABLE IF NOT EXISTS sync_meta (
        key   TEXT PRIMARY KEY,
        value TEXT NOT NULL
    );
`);

// ─── Additive migrations ────────────────────────────────────────────────────

function addColumnIfMissing(table: string, column: string, definition: string): boolean {
    const cols = (sqlite.pragma(`table_info(${table})`) as Array<{ name: string }>).map(r => r.name);
    if (!cols.includes(column)) {
        sqlite.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
        return true;
    }
    return false;
}

addColumnIfMissing('link_events', 'aiVerdict',            'TEXT');
addColumnIfMissing('link_events', 'aiConfidence',         'TEXT');
addColumnIfMissing('link_events', 'category_confidence',  'TEXT');
addColumnIfMissing('link_events', 'emoji',                'TEXT');
addColumnIfMissing('link_events', 'price',                'TEXT');
addColumnIfMissing('scrape_runs', 'hidden_count',         'INTEGER DEFAULT 0');
addColumnIfMissing('scrape_runs', 'errors_json',          'TEXT');
addColumnIfMissing('scrape_runs', 'audited_count',        'INTEGER DEFAULT 0');
addColumnIfMissing('scrape_runs', 'auto_hidden_count',    'INTEGER DEFAULT 0');

// hasSpecificTime: 1 = källan gav ett riktigt klockslag, 0 = bara datum
// (midnatt är platshållare). NULL på legacy-rader backfillas nedan.
// timeFixAttempts: hur många gånger fix-event-times försökt hitta klockslag
// på detaljsidan — efter 3 försök ger vi upp (sidan saknar tid).
addColumnIfMissing('link_events', 'hasSpecificTime', 'INTEGER');
addColumnIfMissing('link_events', 'timeFixAttempts', 'INTEGER DEFAULT 0');
// geoRefineAttempts: hur många nätter geo-refine försökt förfina eventets
// koordinater utan träff — efter 3 hoppas raden så budgeten når nya event.
addColumnIfMissing('link_events', 'geoRefineAttempts', 'INTEGER DEFAULT 0');
// priceRefineAttempts: hur många gånger price-refine hämtat detaljsidan utan
// att hitta ett pris i faktarutan/JSON-LD — efter 2 hoppas raden (sidan bär
// inget pris). Bara SQLite, som de andra försöksräknarna.
addColumnIfMissing('link_events', 'priceRefineAttempts', 'INTEGER DEFAULT 0');
// geoPrecision: sanningsmärkning av koordinatens kvalitet (ägarbeslut 24/8):
//   'kallkoordinat'  källan levererade egna koordinater
//   'poi'            namngiven plats träffad (known_venues eller Nominatim)
//   'gata'           gatuadress-träff
//   'ort-centroid'   by/tätort — mer precist än kommunen, men inte platsen
//   'stad-centroid'  stadens mittpunkt — fallback, positionen är en gissning
//   NULL             geokodad före 2026-08-24 eller okänd väg (t.ex. gammal cache)
// OBS: isLocationVerified behåller sin gamla betydelse ("har koordinater") —
// den filtrerar stadsinlägg/digest/aggregat och får inte byta semantik utan
// att alla konsumenter ses över. geoPrecision är kvalitetssanningen.
addColumnIfMissing('link_events', 'geoPrecision', 'TEXT');
// endDate (ISO): eventets SLUTTID när källan ger en giltig (validEventEnd i
// utils/eventEnd — slut > start, max 30 dygn). NULL = okänd/en-dags. Infört
// 26/8: flerdagarsfestivaler (Live at Heart ons–lör) visades bara på startdagen.
addColumnIfMissing('link_events', 'endDate', 'TEXT');
// precision i geocode_cache: cache-träffar ska inte tappa kvalitetsmärkningen.
addColumnIfMissing('geocode_cache', 'precision', 'TEXT');
{
    // Backfill av NULL-rader (legacy + rader skrivna av äldre processer):
    // midnatt i ANTINGEN lokal tid eller UTC = "bara datum". Körs i JS (inte
    // SQL) eftersom lokal midnatt beror på DST (T22/T23 i UTC). Körs vid varje
    // uppstart — billig no-op när alla rader redan har flaggan.
    const rows = sqlite.prepare('SELECT url, time FROM link_events WHERE hasSpecificTime IS NULL').all() as Array<{ url: string; time: string | null }>;
    if (rows.length > 0) {
        const upd = sqlite.prepare('UPDATE link_events SET hasSpecificTime = ? WHERE url = ?');
        const backfill = sqlite.transaction((rs: Array<{ url: string; time: string | null }>) => {
            for (const r of rs) {
                const d = r.time ? new Date(r.time) : null;
                const midnightish = !d || isNaN(d.getTime())
                    || (d.getHours() === 0 && d.getMinutes() === 0)
                    || (d.getUTCHours() === 0 && d.getUTCMinutes() === 0);
                upd.run(midnightish ? 0 : 1, r.url);
            }
        });
        backfill(rows);
        console.log(`  ℹ️  link_events.hasSpecificTime: ${rows.length} NULL-rader backfillade`);
    }
}

// status-kolumn: 'raw' | 'audited' | 'published'
// Backfillas direkt till 'published' för alla befintliga rader — de var redan
// synliga i webben och ska förbli det utan manuellt steg.
const statusAdded = addColumnIfMissing('link_events', 'status', "TEXT NOT NULL DEFAULT 'raw'");
if (statusAdded) {
    sqlite.exec("UPDATE link_events SET status = 'published' WHERE status = 'raw'");
    console.log('  ℹ️  link_events.status: kolumn tillagd, befintliga rader backfillades till "published"');
}
// Index on status must come after column migration (column may not exist at CREATE TABLE time).
sqlite.exec("CREATE INDEX IF NOT EXISTS idx_link_events_status ON link_events(status)");

const insertRunStmt = sqlite.prepare(`
    INSERT INTO scrape_runs (source_id, host_name, started_at, duration_ms,
        found, saved, skipped_duplicate, skipped_outside_window, skipped_invalid,
        error_count, first_error, hidden_count, errors_json, audited_count, auto_hidden_count)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
`);

export interface ScrapeRunRow {
    sourceId: string;
    hostName: string;
    startedAt: Date;
    durationMs: number;
    found: number;
    saved: number;
    skippedDuplicate: number;
    skippedOutsideWindow: number;
    skippedInvalid: number;
    errorCount: number;
    firstError?: string;
    hiddenCount?: number;
    errors?: string[];
    auditedCount?: number;
    autoHiddenCount?: number;
}

export function recordScrapeRun(run: ScrapeRunRow): void {
    try {
        insertRunStmt.run(
            run.sourceId, run.hostName, run.startedAt.toISOString(),
            run.durationMs, run.found, run.saved,
            run.skippedDuplicate, run.skippedOutsideWindow, run.skippedInvalid,
            run.errorCount, run.firstError ?? null,
            run.hiddenCount ?? 0,
            run.errors && run.errors.length > 0 ? JSON.stringify(run.errors) : null,
            run.auditedCount ?? 0,
            run.autoHiddenCount ?? 0,
        );
    } catch (err) {
        console.error('Failed to record scrape run:', err);
    }
}

// ─── Query helpers for show-runs CLI ────────────────────────────────────────

export interface ScrapeRunRecord {
    id: number;
    source_id: string;
    host_name: string;
    started_at: string;
    duration_ms: number;
    found: number;
    saved: number;
    skipped_duplicate: number;
    skipped_outside_window: number;
    skipped_invalid: number;
    error_count: number;
    first_error: string | null;
    hidden_count: number;
    errors_json: string | null;
}

const recentRunsStmt = sqlite.prepare<[number], ScrapeRunRecord>(`
    SELECT * FROM scrape_runs ORDER BY started_at DESC LIMIT ?
`);

const runsBySourceStmt = sqlite.prepare<[string, number], ScrapeRunRecord>(`
    SELECT * FROM scrape_runs WHERE source_id = ? ORDER BY started_at DESC LIMIT ?
`);

const sourceStatsStmt = sqlite.prepare<[], { source_id: string; host_name: string; runs: number; last_run: string; total_saved: number; total_errors: number }>(`
    SELECT
        source_id,
        host_name,
        COUNT(*)        AS runs,
        MAX(started_at) AS last_run,
        SUM(saved)      AS total_saved,
        SUM(error_count) AS total_errors
    FROM scrape_runs
    GROUP BY source_id
    ORDER BY last_run DESC
`);

export function getRecentRuns(limit = 50): ScrapeRunRecord[] {
    return recentRunsStmt.all(limit);
}

export function getRunsBySource(sourceId: string, limit = 20): ScrapeRunRecord[] {
    return runsBySourceStmt.all(sourceId, limit);
}

export function getSourceStats(): Array<{ source_id: string; host_name: string; runs: number; last_run: string; total_saved: number; total_errors: number }> {
    return sourceStatsStmt.all();
}

// ─── Audit helpers ───────────────────────────────────────────────────────────

const setAuditStmt = sqlite.prepare(
    'UPDATE link_events SET aiVerdict = ?, aiConfidence = ?, updatedAt = ? WHERE url = ?',
);

export function setEventAudit(url: string, verdict: string, confidence: string): void {
    try {
        setAuditStmt.run(verdict, confidence, new Date().toISOString(), url);
    } catch (err) {
        console.error('Failed to set event audit:', err);
    }
}

// Priset FYLLS bara: källans pris (strukturerat, ur sidans eget fält) vinner
// alltid över LLM:ens gissning ur beskrivningen. Förr stod här `price = ?` —
// då nollade varje granskning källans pris när LLM:en inte hittade något i
// texten, och nya event gick ut prislösa tills nästa sync läkte spegeln
// (Sensus 15/11: 203 rader med "Gratis" i källan, NULL i spegeln).
const setAuditFullStmt = sqlite.prepare(
    `UPDATE link_events
     SET aiVerdict = ?, aiConfidence = ?, category = ?, category_confidence = ?,
         emoji = ?,
         price = CASE WHEN price IS NULL OR TRIM(price) = '' THEN ? ELSE price END,
         updatedAt = ?
     WHERE url = ?`,
);

export interface EventAuditWrite {
    verdict: string;
    confidence: string;
    category: string;
    categoryConfidence: string;
    emoji: string;
    price: string | null;
}

/**
 * Skriver hela LLM-auditresultatet (verdict + kategori + emoji + pris) atomiskt.
 * Priset skrivs bara där raden saknar pris — källans pris skrivs aldrig över.
 */
export function setEventAuditWithCategory(url: string, a: EventAuditWrite): void {
    try {
        setAuditFullStmt.run(
            a.verdict, a.confidence, a.category, a.categoryConfidence,
            a.emoji, a.price ?? null, new Date().toISOString(), url,
        );
    } catch (err) {
        console.error('Failed to set event audit with category:', err);
    }
}

const upsertStmt = sqlite.prepare(`
    INSERT INTO link_events (
        url, title, time, hasSpecificTime, locationName, extractedAddress, geocodedQuery,
        lat, lng, geoPrecision, hostName, category, coverImage, description,
        attendees, createdAt, isLocationVerified, isHostVerified, hidden,
        firestoreId, updatedAt, status, price, endDate, emoji
    ) VALUES (
        @url, @title, @time, @hasSpecificTime, @locationName, @extractedAddress, @geocodedQuery,
        @lat, @lng, @geoPrecision, @hostName, @category, @coverImage, @description,
        @attendees, @createdAt, @isLocationVerified, @isHostVerified, @hidden,
        @firestoreId, @updatedAt, @status, @price, @endDate, @emoji
    )
    ON CONFLICT(url) DO UPDATE SET
        title              = excluded.title,
        time               = excluded.time,
        hasSpecificTime    = COALESCE(excluded.hasSpecificTime, link_events.hasSpecificTime),
        locationName       = excluded.locationName,
        extractedAddress   = excluded.extractedAddress,
        geocodedQuery      = excluded.geocodedQuery,
        lat                = excluded.lat,
        lng                = excluded.lng,
        -- geoPrecision: bevara känd märkning när nya skrivningen saknar en
        -- (geo-refine-förbättringar och backfill får inte nollas av re-scrape
        -- eller Firestore-sync som saknar fältet).
        geoPrecision       = COALESCE(NULLIF(excluded.geoPrecision, ''), link_events.geoPrecision),
        hostName           = excluded.hostName,
        category           = excluded.category,
        coverImage         = excluded.coverImage,
        description        = excluded.description,
        attendees          = excluded.attendees,
        isLocationVerified = excluded.isLocationVerified,
        isHostVerified     = excluded.isHostVerified,
        firestoreId        = COALESCE(excluded.firestoreId, link_events.firestoreId),
        updatedAt          = excluded.updatedAt,
        -- price: bevara LLM-extraherat pris även om scrapern råkar skicka ''
        --        NULLIF tomma strängar till NULL så COALESCE faller tillbaka på sparat värde.
        price              = COALESCE(NULLIF(excluded.price, ''), link_events.price),
        -- endDate: bevara känt slutdatum när en skrivning saknar det (t.ex.
        -- Firestore-sync av äldre dokument eller källa som slutat leverera).
        endDate            = COALESCE(NULLIF(excluded.endDate, ''), link_events.endDate),
        -- emoji: LLM-auditens per-event-emoji. Samma COALESCE-skydd som price —
        -- en scraper-upsert (som aldrig har en emoji) får inte nolla auditens
        -- val. Fältet SAKNADES helt i upserten fram till 1/9, vilket gjorde att
        -- Firestore→SQLite-syncen tappade emojin: 2 av 82 621 rader hade en i
        -- MacBookens spegel medan minins egen db hade 88 321 av 90 494. Följden
        -- var att aggregaten publicerades UTAN emoji och att varje event på
        -- kartan visade kategorins default (⚽ för allt som klassats sport).
        emoji              = COALESCE(NULLIF(excluded.emoji, ''), link_events.emoji)
        -- status bevaras avsiktligt vid re-scrape; ändras bara via setEventStatus()
`);

const existsStmt    = sqlite.prepare('SELECT 1 FROM link_events WHERE url = ?');
const getByUrlStmt  = sqlite.prepare('SELECT * FROM link_events WHERE url = ?');
const setHiddenStmt = sqlite.prepare('UPDATE link_events SET hidden = ?, updatedAt = ? WHERE url = ?');
const countStmt     = sqlite.prepare('SELECT COUNT(*) AS n FROM link_events');

function toIso(value: unknown): string | null {
    if (!value) return null;
    if (value instanceof Date) return value.toISOString();
    if (typeof value === 'string') return value;
    if (typeof value === 'object' && value !== null && typeof (value as any).toDate === 'function') {
        return (value as any).toDate().toISOString();
    }
    return String(value);
}

export type EventStatus = 'raw' | 'audited' | 'published';

export interface SqliteEvent {
    url: string;
    title: string;
    time: Date | string;
    /** true = riktigt klockslag från källan; false = bara datum (midnatt är platshållare). */
    hasSpecificTime?: boolean;
    locationName?: string;
    extractedAddress?: string;
    geocodedQuery?: string;
    lat?: number;
    lng?: number;
    /** Koordinatens kvalitet — se migrationskommentaren för värdena. */
    geoPrecision?: string | null;
    hostName?: string;
    category?: string;
    coverImage?: string;
    description?: string;
    attendees?: number;
    createdAt?: Date | string;
    isLocationVerified?: boolean;
    isHostVerified?: boolean;
    hidden?: boolean;
    firestoreId?: string;
    /** Entrépris från strukturerad källa (t.ex. json-ld offers.price). */
    price?: string;
    /** Validerat slutdatum (utils/eventEnd) — null/utelämnad = okänd/en-dags. */
    endDate?: Date | string | null;
    /** Per-event-emoji från LLM-auditen (🧘/🥾/🐴 …). Sätts normalt av
     *  setEventAuditWithCategory, men MÅSTE finnas här också: annars tappar
     *  Firestore→SQLite-syncen fältet vid varje upsert. */
    emoji?: string | null;
    /**
     * Pipeline-status. Default 'published' för bakåtkompatibilitet —
     * alla gamla anropare som inte sätter status får published direkt.
     * Sätt 'raw' explicit när AUDIT_ENABLED=true för att markera att
     * eventet väntar på granskning.
     */
    status?: EventStatus;
}

export function upsertEvent(event: SqliteEvent): void {
    upsertStmt.run({
        url:                event.url,
        title:              event.title ?? '',
        time:               toIso(event.time),
        hasSpecificTime:    event.hasSpecificTime === undefined ? null : (event.hasSpecificTime ? 1 : 0),
        locationName:       event.locationName ?? '',
        extractedAddress:   event.extractedAddress ?? '',
        geocodedQuery:      event.geocodedQuery ?? '',
        lat:                event.lat ?? 0,
        lng:                event.lng ?? 0,
        geoPrecision:       event.geoPrecision ?? null,
        hostName:           event.hostName ?? '',
        category:           event.category ?? 'other',
        coverImage:         event.coverImage ?? '',
        description:        event.description ?? '',
        attendees:          event.attendees ?? 0,
        createdAt:          toIso(event.createdAt) ?? new Date().toISOString(),
        isLocationVerified: event.isLocationVerified ? 1 : 0,
        isHostVerified:     event.isHostVerified ? 1 : 0,
        hidden:             event.hidden ? 1 : 0,
        firestoreId:        event.firestoreId ?? null,
        updatedAt:          new Date().toISOString(),
        status:             event.status ?? 'published',
        price:              event.price ?? null,
        endDate:            toIso(event.endDate),
        emoji:              event.emoji ?? null,
    });
}

export function sqliteEventExists(url: string): boolean {
    return !!existsStmt.get(url);
}

export function getSqliteEvent(url: string): any | null {
    return getByUrlStmt.get(url) ?? null;
}

export function setHidden(url: string, hidden: boolean): void {
    setHiddenStmt.run(hidden ? 1 : 0, new Date().toISOString(), url);
}

const setStatusStmt = sqlite.prepare(
    'UPDATE link_events SET status = ?, updatedAt = ? WHERE url = ?',
);

export function setEventStatus(url: string, status: EventStatus): void {
    try {
        setStatusStmt.run(status, new Date().toISOString(), url);
    } catch (err) {
        console.error('Failed to set event status:', err);
    }
}

/**
 * Plocka bort rader ur spegeln via Firestore-dokumentets id (inte url:en).
 * Används av synken för att rensa användarskapade event som slunkit in —
 * se syncSkipReason i utils/syncPlan. Returnerar antal raderade rader.
 */
export function deleteEventsByFirestoreIds(ids: string[]): number {
    if (!ids.length) return 0;
    const stmt = sqlite.prepare('DELETE FROM link_events WHERE firestoreId = ?');
    let n = 0;
    sqlite.transaction((batch: string[]) => {
        for (const id of batch) n += stmt.run(id).changes;
    })(ids);
    return n;
}

export function countSqliteEvents(): number {
    const row = countStmt.get() as { n: number };
    return row.n;
}

export function getSqlitePath(): string {
    return dbPath;
}

// ─── Known Venues ──────────────────────────────────────────────────────────────

export interface KnownVenueRow {
    id: number;
    name: string;
    lat: number;
    lng: number;
    city: string | null;
    notes: string | null;
    created_at: string;
}

const venueUpsertStmt = sqlite.prepare(`
    INSERT INTO known_venues (name, lat, lng, city, notes)
    VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(name) DO UPDATE SET
        lat   = excluded.lat,
        lng   = excluded.lng,
        city  = excluded.city,
        notes = COALESCE(excluded.notes, known_venues.notes)
`);

const venueDeleteStmt   = sqlite.prepare('DELETE FROM known_venues WHERE name = ?');
const venueExactStmt    = sqlite.prepare('SELECT lat, lng FROM known_venues WHERE name = ? LIMIT 1');
const venueAllStmt      = sqlite.prepare('SELECT id, name, lat, lng, city, notes, created_at FROM known_venues ORDER BY name ASC');
const venueByCityStmt   = sqlite.prepare('SELECT id, name, lat, lng, city, notes, created_at FROM known_venues WHERE city = ? ORDER BY name ASC');
const venueCountStmt    = sqlite.prepare('SELECT COUNT(*) AS n FROM known_venues');

export function upsertKnownVenue(name: string, lat: number, lng: number, city?: string, notes?: string): void {
    venueUpsertStmt.run(name, lat, lng, city ?? 'Växjö', notes ?? null);
}

export function deleteKnownVenue(name: string): boolean {
    const info = venueDeleteStmt.run(name);
    return info.changes > 0;
}

export function lookupVenueExact(name: string): [number, number] | null {
    const row = venueExactStmt.get(name) as { lat: number; lng: number } | undefined;
    return row ? [row.lat, row.lng] : null;
}

const venueSmartCityStmt = sqlite.prepare(
    'SELECT lat, lng FROM known_venues WHERE LOWER(name) = LOWER(?) AND LOWER(city) = LOWER(?) LIMIT 1',
);
const venueSmartUniqueStmt = sqlite.prepare(
    'SELECT lat, lng, COUNT(*) OVER () AS n FROM known_venues WHERE LOWER(name) = LOWER(?) LIMIT 1',
);

/**
 * Namn som finns i nästan varje svensk stad — de får ALDRIG matchas utan
 * stadskontext, även om tabellen råkar ha exakt en rad (Malmö Seriefest-
 * incidenten 24/8: "Folkets Park" var unik i tabellen = Växjö-seedens rad,
 * och ett Malmö-event utan stadskontext kapades till Växjö).
 */
export const GENERIC_LOOKUP_NAMES = /^(folkets (park|hus)|teatern|stadsteatern|konserthuset|domkyrkan|stadsbiblioteket|biblioteket|stadsparken|stortorget|rådhus(et|torget)|kårhuset|kulturhuset|residenset|stadshuset|filmstaden|palladium|prisma|samarkand|vattentorget|linnéparken|hemvärnsgården|församlingshemmet|kyrkans hus|församlingsgården|församlingshuset|prästgården|bygdegården|bishops arms|elite hotel|folkan|sporthallen|ishallen|simhallen|medborgarhuset|missionskyrkan|pingstkyrkan|allianskyrkan|equmeniakyrkan|frälsningsarmén|nöjesfabriken)$/i;

/** Är namnet för generiskt för uppslag utan stadskontext? Exporterad för test. */
export function isGenericLookupName(name: string): boolean {
    return GENERIC_LOOKUP_NAMES.test(name.trim());
}

/**
 * Case-okänslig venue-lookup för geokodningskedjan (geocodeVenueSweden steg 0).
 * Med stad: kräver stadsmatch — "Konserthuset" finns i många städer och fel
 * träff vore värre än Nominatim-vägen. Utan stad: träff bara om namnet är
 * UNIKT i tabellen OCH inte generiskt — tabell-unikhet bevisar inte att
 * platsen är unik i Sverige (se GENERIC_LOOKUP_NAMES).
 */
export function lookupVenueSmart(name: string, city?: string): [number, number] | null {
    const n = name.trim();
    if (n.length < 4) return null;
    if (city && city.trim()) {
        const row = venueSmartCityStmt.get(n, city.trim()) as { lat: number; lng: number } | undefined;
        return row ? [row.lat, row.lng] : null;
    }
    if (isGenericLookupName(n)) return null;
    const row = venueSmartUniqueStmt.get(n) as { lat: number; lng: number; n: number } | undefined;
    return row && row.n === 1 ? [row.lat, row.lng] : null;
}

const venueByNameStmt = sqlite.prepare('SELECT lat, lng FROM known_venues WHERE LOWER(name) = LOWER(?)');

const CHURCH_NAME_RE = /kyrka|kapell|församlingshem|församlingsgård|s:t(?:a)?\s|sankt(?:a)?\s/i;

/**
 * Föreningsnamn som platsnamn ("PRO Vallentuna"): eventet saknar lokal, och
 * registrets rad med samma namn är en punkt geo-refine lärt sig av ETT event
 * (9 km från Vallentuna centrum), inte föreningens hus.
 */
const ORG_NAME_RE = /^(?:PRO|SPF|SKPF|Korpen|ABF|NBV|Sensus|Bilda|Friluftsfrämjandet|Naturskyddsföreningen|Röda Korset|Studiefrämjandet|Medborgarskolan|Vuxenskolan|Rotary|Lions)\s/i;

/** Rum, scener och salar — delar av en lokal, inte en plats ("Stora Scen", "Hörsalen", "Scen 2"). */
const ROOM_NAME_RE = /^(?:(?:stora|lilla|nya|gamla|övre|nedre)\s+)?(?:scen(?:en)?|sal(?:en)?|salong(?:en)?|foaj[ée]n?|hörsal(?:en)?|studio(?:n)?|aulan?|matsal(?:en)?|caf[ée](?:et)?|restaurang(?:en)?|entr[ée]n?|huvudbiblioteket|bibliotek(?:et)?|kyrkan|kapellet|bygdegården|hembygdsgården|idrottshallen|skolan|torget|parken|black\s?box(?:en)?)(?:\s*\d+)?$/i;

function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
    const toRad = (d: number) => (d * Math.PI) / 180;
    const h = Math.sin(toRad(lat2 - lat1) / 2) ** 2
        + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(toRad(lng2 - lng1) / 2) ** 2;
    return 6371 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

/**
 * Registeruppslag på NAMN inom en radie från en punkt — för när stadsnamnen
 * inte går att jämföra som text. Källan anger kommunen ("Fittja bibliotek,
 * Botkyrka") medan registret bär postorten (Norsborg), så lookupVenueSmart:s
 * stadskrav missade och 77 event låg på Botkyrkas mittpunkt (14/11 2026).
 * Närheten till ortens mittpunkt är samma skydd mot namnar i fel stad.
 *
 * Matchas ALDRIG så här (mätt mot 13 420 mittpunktsevent 14/11):
 *   - generiska namn (Stadsbiblioteket, Folkets Hus): grannkommunens ligger
 *     också inom radien,
 *   - rums- och scennamn ("Stora Scen", "Hörsalen", "Scen 2"): 19 event hade
 *     flyttat till en annan teaters stora scen,
 *   - rena ortnamn ("Gustavsberg", "Norrtälje"): ett platsnamn som bara är
 *     orten ÄR mittpunkten — registrets rad med samma namn är en inlärd
 *     punkt, inte eventets lokal (253 event hade flyttat).
 * Flera rader med samma namn godtas bara om de är samma plats (inom 300 m
 * från varandra).
 */
export function lookupVenueNear(name: string, lat: number, lng: number, maxKm: number): [number, number] | null {
    const n = name.trim();
    if (n.length < 4 || isGenericLookupName(n) || ROOM_NAME_RE.test(n) || ORG_NAME_RE.test(n)) return null;
    if (tatortRowsNamed(n).length > 0 || tatortIdx().kommuner.has(n.toLowerCase())) return null;
    // Kyrkonamn återkommer från ort till ort ("S:t Mikaels kyrka") och registret
    // rymmer bara EN rad per namn — grannortens får inte duga. Snävare radie.
    if (CHURCH_NAME_RE.test(n)) maxKm = Math.min(maxKm, 10);
    const near = (venueByNameStmt.all(n) as Array<{ lat: number; lng: number }>)
        .filter((r) => haversineKm(r.lat, r.lng, lat, lng) <= maxKm);
    if (near.length === 0) return null;
    const first = near[0];
    if (near.some((r) => haversineKm(r.lat, r.lng, first.lat, first.lng) > 0.3)) return null;
    return [first.lat, first.lng];
}

export function getAllKnownVenues(): KnownVenueRow[] {
    return venueAllStmt.all() as KnownVenueRow[];
}

export function listKnownVenues(city?: string): KnownVenueRow[] {
    return city
        ? (venueByCityStmt.all(city) as KnownVenueRow[])
        : (venueAllStmt.all() as KnownVenueRow[]);
}

export function countKnownVenues(): number {
    return (venueCountStmt.get() as { n: number }).n;
}

// ─── Tids- och koordinat-uppdateringar (fix-times, refresh-körningar, geo-refine) ──

const setTimeStmt = sqlite.prepare(
    'UPDATE link_events SET time = ?, hasSpecificTime = ?, updatedAt = ? WHERE url = ?',
);

/** Sätt ny tid + tidskvalitets-flagga för ett event (SQLite-delen). */
export function setEventTime(url: string, timeIso: string, hasSpecificTime: boolean): void {
    setTimeStmt.run(timeIso, hasSpecificTime ? 1 : 0, new Date().toISOString(), url);
}

const setEndDateStmt = sqlite.prepare('UPDATE link_events SET endDate = ?, updatedAt = ? WHERE url = ?');
/** Sätt validerat slutdatum (refresh-körningar fyller på kända event). */
export function setEventEndDate(url: string, endIso: string): void {
    setEndDateStmt.run(endIso, new Date().toISOString(), url);
}

const bumpAttemptsStmt = sqlite.prepare(
    'UPDATE link_events SET timeFixAttempts = COALESCE(timeFixAttempts, 0) + 1 WHERE url = ?',
);

/** Räkna upp antalet misslyckade tids-fix-försök (fix-event-times ger upp efter 3). */
export function bumpTimeFixAttempts(url: string): void {
    bumpAttemptsStmt.run(url);
}

const setLocStmt = sqlite.prepare('UPDATE link_events SET locationName = ?, updatedAt = ? WHERE url = ?');
export function setEventLocationName(url: string, locationName: string): void {
    setLocStmt.run(locationName, new Date().toISOString(), url);
}

const setHostStmt = sqlite.prepare('UPDATE link_events SET hostName = ?, updatedAt = ? WHERE url = ?');
/** Värdnamn för ett känt event (FB-omskrapning som hittade en riktig värd). */
export function setEventHost(url: string, hostName: string): void {
    setHostStmt.run(hostName, new Date().toISOString(), url);
}

const setDescriptionStmt = sqlite.prepare('UPDATE link_events SET description = ?, updatedAt = ? WHERE url = ?');
const setPriceStmt = sqlite.prepare('UPDATE link_events SET price = ?, updatedAt = ? WHERE url = ?');

/**
 * Innehålls-refresh (runnerns refresh-körningar, backfill-content-quality,
 * Ticketmaster-berikningen): ny beskrivning, värd och/eller pris för ett
 * KÄNT event. Anroparen avgör om texten är bättre (utils/contentRefresh,
 * ticketmaster.enrichmentPatch) — här skrivs bara. Utelämnade fält rörs inte.
 */
const setEmojiStmt = sqlite.prepare('UPDATE link_events SET emoji = ?, updatedAt = ? WHERE url = ?');
const setCategoryStmt = sqlite.prepare('UPDATE link_events SET category = ?, updatedAt = ? WHERE url = ?');
export function setEventContent(url: string, patch: { description?: string; hostName?: string; price?: string; emoji?: string; category?: string }): void {
    const now = new Date().toISOString();
    if (patch.description !== undefined) setDescriptionStmt.run(patch.description, now, url);
    if (patch.hostName !== undefined) setHostStmt.run(patch.hostName, now, url);
    if (patch.price !== undefined) setPriceStmt.run(patch.price, now, url);
    if (patch.emoji !== undefined) setEmojiStmt.run(patch.emoji, now, url);
    if (patch.category !== undefined) setCategoryStmt.run(patch.category, now, url);
}

const bumpGeoRefineStmt = sqlite.prepare(
    'UPDATE link_events SET geoRefineAttempts = COALESCE(geoRefineAttempts, 0) + 1 WHERE url = ?',
);

/** Räkna upp antalet resultatlösa geo-refine-försök (ger upp efter 3). */
export function bumpGeoRefineAttempts(url: string): void {
    bumpGeoRefineStmt.run(url);
}

const bumpPriceRefineStmt = sqlite.prepare(
    'UPDATE link_events SET priceRefineAttempts = COALESCE(priceRefineAttempts, 0) + 1 WHERE url = ?',
);

/** Räkna upp antalet resultatlösa price-refine-försök (ger upp efter 2). */
export function bumpPriceRefineAttempts(url: string): void {
    bumpPriceRefineStmt.run(url);
}

const setCoordsStmt = sqlite.prepare(`
    UPDATE link_events
    SET lat = ?, lng = ?, geocodedQuery = ?, geoPrecision = COALESCE(?, geoPrecision),
        isLocationVerified = 1, updatedAt = ?
    WHERE url = ?
`);

/** Sätt förfinade koordinater + vilken query som gav träffen (geo-refine).
 *  precision märker kvaliteten ('poi'/'gata'/'stad-centroid' …); null = behåll. */
export function setEventCoords(url: string, lat: number, lng: number, geocodedQuery: string, precision: string | null = null): void {
    setCoordsStmt.run(lat, lng, geocodedQuery, precision, new Date().toISOString(), url);
}

// ─── Tätortsregistret (SCB, CC0) ─────────────────────────────────────────────

const tatortUpsertStmt = sqlite.prepare(
    'INSERT INTO tatorter (name, kommun, lan, lat, lng, bef) VALUES (?, ?, ?, ?, ?, ?)',
);
const tatortClearStmt = sqlite.prepare('DELETE FROM tatorter');

export function replaceTatorter(rows: { name: string; kommun: string; lan: string; lat: number; lng: number; bef: number }[]): void {
    const tx = sqlite.transaction(() => {
        tatortClearStmt.run();
        for (const r of rows) tatortUpsertStmt.run(r.name, r.kommun, r.lan, r.lat, r.lng, r.bef);
    });
    tx();
    tatortIndex = null;
    tatortScanList = null;
    uniqueTatortScanList = null;
}

export interface TatortRow { name: string; kommun: string | null; lat: number; lng: number; bef: number | null }

/**
 * Registret i minnet, nycklat på namnet med JS-gemener. SQLites NOCASE viker
 * bara ASCII: "överkalix" hittade aldrig "Överkalix", och Överkalix, Åmål och
 * Ånge fick Nominatims kommunmitt i stället för orten (#247, 16/11).
 */
let tatortIndex: { byName: Map<string, TatortRow[]>; kommuner: Set<string> } | null = null;
function tatortIdx(): { byName: Map<string, TatortRow[]>; kommuner: Set<string> } {
    if (!tatortIndex) {
        const byName = new Map<string, TatortRow[]>();
        const kommuner = new Set<string>();
        for (const r of sqlite.prepare('SELECT name, kommun, lat, lng, bef FROM tatorter').all() as TatortRow[]) {
            const k = r.name.trim().toLowerCase();
            const list = byName.get(k);
            if (list) list.push(r); else byName.set(k, [r]);
            if (r.kommun) kommuner.add(r.kommun.trim().toLowerCase());
        }
        tatortIndex = { byName, kommuner };
    }
    return tatortIndex;
}
/** Alla tätorter med namnet (namnar i flera kommuner), med kommun. */
export function lookupTatortRows(name: string): TatortRow[] {
    return tatortRowsNamed(name);
}

function tatortRowsNamed(name: string): TatortRow[] {
    return tatortIdx().byName.get((name || '').trim().toLowerCase()) ?? [];
}

export function countTatorter(): number {
    return (sqlite.prepare('SELECT COUNT(*) n FROM tatorter').get() as { n: number }).n;
}

/** Alla tätortsnamn ur SCB-registret — 🔥-klassarens ortdags-uppslag
 *  (isTownDay i popularEvent). Tom lista när registret inte seedats
 *  (lokala dev-speglar) — regeln faller då tillbaka på platsnamnet. */
export function allTatortNames(): string[] {
    return (sqlite.prepare('SELECT name FROM tatorter').all() as { name: string }[]).map(r => r.name);
}

/**
 * Ortcentroid ur SCB-registret: närmaste tätorten med namnet inom maxKm från
 * ankaret (samma namn finns i flera kommuner — ankaret väljer rätt). Utan
 * ankare krävs att namnet är UNIKT i registret.
 */
export function lookupTatortNear(
    name: string, anchorLat?: number, anchorLng?: number, maxKm = 75,
): [number, number] | null {
    const rows = tatortRowsNamed(name);
    if (rows.length === 0) return null;
    if (anchorLat === undefined || anchorLng === undefined) {
        return rows.length === 1 ? [rows[0].lat, rows[0].lng] : null;
    }
    const toRad = (d: number) => (d * Math.PI) / 180;
    let best: { lat: number; lng: number; d: number } | null = null;
    for (const r of rows) {
        const h = Math.sin(toRad(r.lat - anchorLat) / 2) ** 2
            + Math.cos(toRad(anchorLat)) * Math.cos(toRad(r.lat)) * Math.sin(toRad(r.lng - anchorLng) / 2) ** 2;
        const d = 6371 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
        if (d <= maxKm && (!best || d < best.d)) best = { ...r, d };
    }
    return best ? [best.lat, best.lng] : null;
}

/**
 * Välj tätort för ett ortnamn UTAN ankare: entydigt namn, annars tätorten som
 * bär kommunens namn ("Ljungby" i Ljungby kommun). Annars null — en gissning
 * bland namnar blir fel halva tiden. Ren funktion, exporterad för test.
 */
export function pickTownRow<T extends { kommun: string | null }>(rows: T[], name: string): T | null {
    if (rows.length === 1) return rows[0];
    const own = rows.filter(r => (r.kommun ?? '').trim().toLowerCase() === name.trim().toLowerCase());
    return own.length === 1 ? own[0] : null;
}

/**
 * Ortens punkt ur SCB-registret, med eller utan ankare (se lookupTatortNear
 * och pickTownRow). För stadsmittpunkter: Nominatims svar för "Strömsund,
 * Sverige" är kommunens mitt, 45 km ut i skogen (platsgranskningen 15/11, #247).
 */
export function lookupTownCentroid(
    name: string, anchorLat?: number, anchorLng?: number, maxKm = 75,
): [number, number] | null {
    if (anchorLat !== undefined && anchorLng !== undefined) return lookupTatortNear(name, anchorLat, anchorLng, maxKm);
    const r = lookupTownRow(name);
    return r ? [r.lat, r.lng] : null;
}

/** Tätortsraden (med befolkning) för ett entydigt namn, se pickTownRow. */
export function lookupTownRow(name: string): TatortRow | null {
    return pickTownRow(tatortRowsNamed(name), name);
}

/** Flera tätorter med namnet och ingen av dem är kommunens egen ("Ekeby", "Torup")? */
export function isAmbiguousTownName(name: string): boolean {
    const rows = tatortRowsNamed(name);
    return rows.length > 1 && !pickTownRow(rows, name);
}

/**
 * Är namnet en ort (SCB-tätort eller kommun)? Tätortsnamn som också är vanliga
 * ord ("Hamnen", "Kyrkan") räknas inte — se TATORT_STOPPORD.
 */
export function isPlaceName(name: string): boolean {
    const n = (name || '').trim();
    if (n.length < 2 || TATORT_STOPPORD.has(n.toLowerCase())) return false;
    return tatortRowsNamed(n).length > 0 || tatortIdx().kommuner.has(n.toLowerCase());
}

/**
 * Tätortsnamn som ALDRIG får matchas fritt i en textsträng — de är också
 * vanliga svenska ord och skulle placera event i fel del av landet
 * ("Vi ses i…" → tätorten Vi, "bara för medlemmar" → tätorten Bara).
 * Femteckensgolvet nedan fångar de kortaste; det här är resten.
 */
const TATORT_STOPPORD = new Set([
    // Ortnamn som lika gärna är vanliga ord i en venue-sträng.
    'hamnen', 'kyrkan', 'staden', 'centrum', 'skogen', 'stranden', 'graven',
    'valla', 'kärna', 'backe', 'floda', 'björna', 'norrby', 'söderby',
]);

/** Hur långt från orten i namnet en lokal får ligga ("Malå bibliotek" ≤ 30 km från Malå). */
export const VENUE_TOWN_MAX_KM = 30;
/** Längre bort än så är tätorten en namne, inte lokalens ort (Alby i Ånge ≠ Alby i Botkyrka). */
export const VENUE_TOWN_HOMONYM_KM = 150;

/**
 * Pekar lokalnamnets första ord ut en ort som punkten missar? Vakten mot
 * förgiftade registerrader: geo-refine lärde sig "Malå bibliotek" på Norsjös
 * koordinater, 46 km bort, och 9 event låg fel med märkningen 'poi' (#247).
 *
 * Konflikt = punkten ligger mer än maxKm från närmaste tätort med namnet,
 * MEN inom VENUE_TOWN_HOMONYM_KM (längre bort är det en namne: "Alby
 * bibliotek" i Botkyrka, tätorten Alby ligger i Ånge). Med context (eventets
 * ort) är det ingen konflikt när punkten ligger i den orten: "Bergshamra
 * bibliotek" i Solna, fast tätorten Bergshamra ligger 45 km bort i Norrtälje.
 * Kräver två ord (ett rent ortnamn är ingen lokal); genitiv prövas.
 */
export function venueTownConflict(
    name: string, lat: number, lng: number, context?: [number, number] | null, maxKm = VENUE_TOWN_MAX_KM,
): string | null {
    const words = (name || '').trim().split(/\s+/);
    if (words.length < 2) return null;
    const first = words[0].replace(/[^\p{L}-]/gu, '');
    if (first.length < 4) return null;
    if (context && haversineKm(lat, lng, context[0], context[1]) <= maxKm) return null;
    const variants = /s$/i.test(first) && first.length > 4 ? [first, first.slice(0, -1)] : [first];
    for (const v of variants) {
        if (TATORT_STOPPORD.has(v.toLowerCase())) continue;
        const rows = tatortRowsNamed(v);
        if (rows.length === 0) continue;
        const nearest = Math.min(...rows.map(r => haversineKm(r.lat, r.lng, lat, lng)));
        return nearest > maxKm && nearest <= VENUE_TOWN_HOMONYM_KM ? v : null;
    }
    return null;
}

/** Alla tätortsnamn ≥5 tecken, längsta först. Laddas en gång per process. */
let tatortScanList: string[] | null = null;
function tatortNamesForScan(): string[] {
    if (tatortScanList) return tatortScanList;
    const rows = sqlite.prepare('SELECT DISTINCT name FROM tatorter').all() as { name: string }[];
    tatortScanList = namesEligibleForScan(rows.map(r => r.name));
    return tatortScanList;
}

/** Skanningsbara namn (se nedan) som dessutom är ENTYDIGA i registret, längsta först. */
let uniqueTatortScanList: string[] | null = null;
export function uniqueTatortNamesForScan(): string[] {
    if (uniqueTatortScanList) return uniqueTatortScanList;
    uniqueTatortScanList = tatortNamesForScan().filter(n => tatortRowsNamed(n).length === 1);
    return uniqueTatortScanList;
}

/**
 * Vilka ortnamn får skannas fritt i en textsträng, längsta först.
 *
 * Golvet på 5 tecken är MÄTT, inte tyckt (2026-09-09): registrets kortare namn
 * är Vi, Vad, Ås, Ed, Bara, Berg, Sund, Holm, Lund … som alla är vanliga ord
 * och skulle placera event i fel del av landet. Att sänka till 4 gav 19 fler
 * träffar av 1 588 — inte värt risken. Ren funktion, exporterad för test.
 */
export function namesEligibleForScan(names: string[]): string[] {
    return names
        .map(n => (n || '').trim())
        .filter(n => n.length >= 5 && !TATORT_STOPPORD.has(n.toLowerCase()))
        .sort((a, b) => b.length - a.length);   // Västerhaninge före Haninge
}

/**
 * Hitta ett ORTNAMN inbäddat i en fri textsträng. Ren funktion — `names` ska
 * vara sorterad med längsta först (se namesEligibleForScan). Exporterad för test.
 *
 * Ordgräns på båda sidor och valfritt genitiv-s, så "Mariestads
 * Naturskyddsförening" träffar Mariestad men "Lundgrensgatan" inte träffar Lund.
 */
export function matchTatortInText(text: string, names: string[]): string | null {
    const t = (text || '').toLowerCase();
    if (t.length < 5) return null;
    for (const name of names) {
        const lower = name.toLowerCase();
        const idx = t.indexOf(lower);
        if (idx === -1) continue;
        const before = idx === 0 ? '' : t[idx - 1];
        let after = t.slice(idx + lower.length);
        if (after.startsWith('s')) after = after.slice(1);      // "Mariestads …"
        if (before && /\p{L}/u.test(before)) continue;
        if (after && /\p{L}/u.test(after[0])) continue;
        return name;
    }
    return null;
}

/**
 * Ortnamn inbäddat i en textsträng → koordinat ur SCB-registret.
 *
 * Paraply-källorna sätter ARRANGÖREN som locationName — "Naturskyddsföreningen
 * i Töreboda", "Mariestads Naturskyddsförening". Geokodningen misslyckas på hela
 * strängen, men ortnamnet sitter inuti den. Mätning 2026-09-09: av 1 588
 * kommande event utan koordinat bar 555 (35 %) ett tätortsnamn på det viset.
 *
 * Tvetydiga namn (samma tätortsnamn i flera kommuner) hoppas över — utan ankare
 * går det inte att välja rätt, och en gissning hade blivit fel halva tiden.
 * Resultatet är en ORTCENTROID och ska märkas som sådan, aldrig som exakt plats.
 */
export function findTatortInText(text: string): { name: string; lat: number; lng: number } | null {
    const name = matchTatortInText(text, tatortNamesForScan());
    if (!name) return null;
    const rows = tatortRowsNamed(name);
    if (rows.length !== 1) return null;
    return { name, lat: rows[0].lat, lng: rows[0].lng };
}

// ─── Geocode-cache ───────────────────────────────────────────────────────────

export interface GeocodeCacheHit {
    lat: number;
    lng: number;
    ok: boolean;
    ageDays: number;
    /** Kvalitetsmärkning från live-svaret; null för rader cachade före 24/8. */
    precision: string | null;
}

const geoCacheGetStmt = sqlite.prepare('SELECT lat, lng, ok, checked_at, precision FROM geocode_cache WHERE query = ?');
const geoCacheSetStmt = sqlite.prepare(`
    INSERT INTO geocode_cache (query, lat, lng, ok, checked_at, precision)
    VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT(query) DO UPDATE SET
        lat = excluded.lat, lng = excluded.lng, ok = excluded.ok,
        checked_at = excluded.checked_at, precision = excluded.precision
`);

export function geocodeCacheGet(query: string): GeocodeCacheHit | null {
    const row = geoCacheGetStmt.get(query) as { lat: number; lng: number; ok: number; checked_at: string; precision: string | null } | undefined;
    if (!row) return null;
    const ageDays = (Date.now() - new Date(row.checked_at).getTime()) / 86_400_000;
    return { lat: row.lat, lng: row.lng, ok: row.ok === 1, ageDays, precision: row.precision ?? null };
}

/** coords tredje element (precision) lagras när den finns — cache-träffar ska
 *  bära samma kvalitetsmärkning som live-svaret de speglar. */
export function geocodeCacheSet(query: string, coords: [number, number] | null | readonly [number, number, string | null]): void {
    geoCacheSetStmt.run(query, coords?.[0] ?? null, coords?.[1] ?? null, coords ? 1 : 0, new Date().toISOString(), (coords as any)?.[2] ?? null);
}

// ─── Sync-metadata (cursors för inkrementell sync) ──────────────────────────

const syncMetaGetStmt = sqlite.prepare('SELECT value FROM sync_meta WHERE key = ?');
const syncMetaSetStmt = sqlite.prepare(`
    INSERT INTO sync_meta (key, value) VALUES (?, ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value
`);

export function getSyncMeta(key: string): string | null {
    const row = syncMetaGetStmt.get(key) as { value: string } | undefined;
    return row?.value ?? null;
}

export function setSyncMeta(key: string, value: string): void {
    syncMetaSetStmt.run(key, value);
}

export { sqlite };
