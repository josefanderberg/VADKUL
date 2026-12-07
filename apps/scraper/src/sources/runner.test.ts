/**
 * Runner-pipeline — integrationstester med fejk-engine och mockat IO.
 *
 * ALLT IO mockas: dbHelper (Firestore+SQLite), geocoding (Nominatim),
 * storage (Firebase), audit (Ollama). Testerna pinnar pipeline-semantiken:
 * validera → fönster → dedup → geocode → klassificera → skriv → run-historik.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../utils/dbHelper', () => ({
    addEventsBatch: vi.fn(async (evs: any[]) => ({ written: evs.length, errors: [] })),
    eventExistsInDb: vi.fn(async () => false),
    refreshEventTime: vi.fn(async () => false),
    refreshEventPlace: vi.fn(async () => false),
    refreshEventEndDate: vi.fn(async () => false),
    refreshEventContent: vi.fn(async () => false),
    hideCancelledEvent: vi.fn(async () => true),
}));
vi.mock('../utils/venueCoordinates', () => ({
    geocodeVenueSweden: vi.fn(async () => null),
    // Nordisk bbox-validering — speglar den riktiga så koord-vakten i runnern
    // släpper igenom giltiga koords och kastar projicerade.
    isInNordic: (lat: number, lng: number) =>
        lat >= 54.5 && lat <= 71.5 && lng >= 4.5 && lng <= 31.5,
    // Speglar den riktiga: ortsmittpunkt = exakta bågminuter i båda leden.
    isCoarseSourceCoord: (lat: number, lng: number) => !(lat === 0 && lng === 0)
        && Math.abs(lat * 60 - Math.round(lat * 60)) < 1e-4
        && Math.abs(lng * 60 - Math.round(lng * 60)) < 1e-4,
    distanceKm: (a: number, b: number, c: number, d: number) => Math.hypot(a - c, (b - d) * 0.55) * 111,
    storedPrecisionOf: (row: { geoPrecision?: string | null }) => row.geoPrecision ?? null,
}));
vi.mock('../utils/classify', () => ({
    classifyEvent: vi.fn(() => 'community'),
}));
vi.mock('../utils/storageHelper', () => ({
    uploadEventImage: vi.fn(async () => 'https://storage.example/hosted.jpg'),
    isOurStorageUrl: vi.fn(() => false),
}));
vi.mock('../utils/sqliteHelper', () => ({
    recordScrapeRun: vi.fn(),
    setEventAudit: vi.fn(),
    getSqliteEvent: vi.fn(() => undefined),
    getSyncMeta: vi.fn(() => null),
    setSyncMeta: vi.fn(),
    lookupTatortNear: vi.fn(() => null),
    isPlaceName: vi.fn((n: string) => ['boliden', 'skellefteå'].includes(n.toLowerCase())),
}));
// Var 4:e-körning-logiken är datum/hash-styrd — pinna av så testerna inte
// blir beroende av vilken dag de körs.
vi.mock('./schedule', () => ({
    isRefreshRun: vi.fn(() => false),
}));
vi.mock('../utils/llmAudit', () => ({
    auditEvent: vi.fn(),
    ollamaIsAvailable: vi.fn(async () => false),
}));

import { runSource, deriveHasSpecificTime, geocodeQueriesFor, countKnownDropped, sweepVersionFor, CONTENT_SWEEP_VERSION, COARSE_SOURCE_QUERY, beatsCoarseSource, isStaleStored, STALE_REFETCH_DAYS, STALE_MOVE_MAX_DAYS } from './runner';
import { Source, RawEvent, Engine } from './types';
import { addEventsBatch, eventExistsInDb, refreshEventContent, refreshEventPlace, refreshEventTime, hideCancelledEvent } from '../utils/dbHelper';
import { geocodeVenueSweden } from '../utils/venueCoordinates';
import { recordScrapeRun, getSyncMeta, setSyncMeta, getSqliteEvent, lookupTatortNear } from '../utils/sqliteHelper';

const batchMock = vi.mocked(addEventsBatch);
// Runnern batchar skrivningar: alla event från en körning kommer i ETT
// addEventsBatch(array)-anrop. Platta ut till "alla skrivna event" så testerna
// kan asserta på enskilda event oavsett batch-gruppering.
const writtenEvents = (): any[] => batchMock.mock.calls.flatMap((c) => c[0]);
const existsMock = vi.mocked(eventExistsInDb);
const geocodeMock = vi.mocked(geocodeVenueSweden);
const recordRunMock = vi.mocked(recordScrapeRun);
const syncMetaGetMock = vi.mocked(getSyncMeta);
const syncMetaSetMock = vi.mocked(setSyncMeta);

/** Imorgon kl 19:00 lokal tid — alltid inne i 30-dagarsfönstret. */
function tomorrow19(): Date {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    d.setHours(19, 0, 0, 0);
    return d;
}

function makeSource(overrides: Partial<Source> = {}): Source {
    return {
        id: 'test-source',
        hostName: 'Testvärd',
        engine: 'sitemap',
        config: {},
        ...overrides,
    } as Source;
}

function makeEvent(overrides: Partial<RawEvent> = {}): RawEvent {
    return {
        title: 'Testevent',
        url: `https://example.se/e/${Math.random().toString(36).slice(2)}`,
        startDate: tomorrow19(),
        ...overrides,
    };
}

async function run(
    events: RawEvent[] | Engine,
    opts: { dryRun?: boolean } = {},
    sourceOverrides: Partial<Source> = {},
) {
    const engine: Engine = typeof events === 'function' ? events : async () => events;
    const source = makeSource(sourceOverrides);
    return runSource(source, { [source.engine]: engine }, opts);
}

beforeEach(() => {
    vi.clearAllMocks();
    existsMock.mockResolvedValue(false);
    geocodeMock.mockResolvedValue(null);
    // Default: svepet är redan gjort — övriga tester ska inte köra i refresh-läge.
    syncMetaGetMock.mockReturnValue(sweepVersionFor({ engine: 'sitemap' }));
});

describe('runSource — innehålls-svep (engångs full-refresh per källa)', () => {
    const capture = () => {
        let seen: boolean | undefined;
        const engine: Engine = async (_cfg, ctx) => { seen = ctx.refreshKnown; return []; };
        return { engine, refreshKnown: () => seen };
    };

    it('ostämplad källa → full-refresh, stämplas efter genomförd körning', async () => {
        syncMetaGetMock.mockReturnValue(null);
        const c = capture();
        await run(c.engine);
        expect(c.refreshKnown()).toBe(true);
        expect(syncMetaSetMock).toHaveBeenCalledWith('contentSweep.test-source', sweepVersionFor({ engine: 'sitemap' }));
    });

    it('gammal stämpel räknas som ostämplad', async () => {
        syncMetaGetMock.mockReturnValue('2026-01-01');
        const c = capture();
        await run(c.engine);
        expect(c.refreshKnown()).toBe(true);
        expect(syncMetaSetMock).toHaveBeenCalledTimes(1);
    });

    it('redan svept → ingen tvingad refresh, ingen ny stämpel', async () => {
        const c = capture();
        await run(c.engine);
        expect(c.refreshKnown()).toBe(false);
        expect(syncMetaSetMock).not.toHaveBeenCalled();
    });

    it('dry-run varken refreshar eller stämplar', async () => {
        syncMetaGetMock.mockReturnValue(null);
        const c = capture();
        await run(c.engine, { dryRun: true });
        expect(c.refreshKnown()).toBe(false);
        expect(syncMetaSetMock).not.toHaveBeenCalled();
    });

    it('motorkrasch stämplar inte — svepet försöks igen nästa körning', async () => {
        syncMetaGetMock.mockReturnValue(null);
        const result = await run(async () => { throw new Error('boom'); });
        expect(result.errors[0]).toContain('boom');
        expect(syncMetaSetMock).not.toHaveBeenCalled();
    });
});

describe('runSource — per-källa-svep (contentSweep)', () => {
    it('källans datum gäller bara när det är nyare än det globala', () => {
        expect(sweepVersionFor({})).toBe(CONTENT_SWEEP_VERSION);
        expect(sweepVersionFor({ contentSweep: '2026-01-01' })).toBe(CONTENT_SWEEP_VERSION);
        expect(sweepVersionFor({ contentSweep: '2099-01-01' })).toBe('2099-01-01');
        // Motorns svep gäller alla dess källor, men en nyare egen vinner.
        expect(sweepVersionFor({ engine: 'sitemap' })).toBe('2026-11-29');
        expect(sweepVersionFor({ engine: 'sitemap', contentSweep: '2099-01-01' })).toBe('2099-01-01');
        expect(sweepVersionFor({ engine: 'sitevision' })).toBe(CONTENT_SWEEP_VERSION);
    });

    it('nyare contentSweep än stämpeln → full-refresh, stämplas med källans datum', async () => {
        let seen: boolean | undefined;
        await run(async (_cfg, ctx) => { seen = ctx.refreshKnown; return []; }, {}, { contentSweep: '2099-01-01' });
        expect(seen).toBe(true);
        expect(syncMetaSetMock).toHaveBeenCalledWith('contentSweep.test-source', '2099-01-01');
    });

    it('redan svept med källans datum → ingen ny refresh', async () => {
        syncMetaGetMock.mockReturnValue('2099-01-01');
        let seen: boolean | undefined;
        await run(async (_cfg, ctx) => { seen = ctx.refreshKnown; return []; }, {}, { contentSweep: '2099-01-01' });
        expect(seen).toBe(false);
        expect(syncMetaSetMock).not.toHaveBeenCalled();
    });
});

describe('runSource — refresh byter källans namn mot arrangören', () => {
    const contentMock = vi.mocked(refreshEventContent);
    const sqliteMock = vi.mocked(getSqliteEvent);

    beforeEach(() => {
        existsMock.mockResolvedValue(true);
        syncMetaGetMock.mockReturnValue(null);   // svep förfallet → refresh-läge
        contentMock.mockResolvedValue(true);
    });

    it('sparad källvärd + arrangör från källan → värden byts', async () => {
        sqliteMock.mockReturnValue({ hostName: 'Testvärd', locationName: 'Stadsbiblioteket', lat: 59.37, lng: 16.51 } as any);
        const result = await run([makeEvent({ hostName: 'Eskilstuna bibliotek' })]);
        expect(contentMock).toHaveBeenCalledWith(expect.any(String), { hostName: 'Eskilstuna bibliotek' });
        expect(result.updated).toBe(1);
    });

    it('sparad arrangör rörs inte', async () => {
        sqliteMock.mockReturnValue({ hostName: 'Parken Zoo i Eskilstuna', locationName: 'Parken Zoo', lat: 59.36, lng: 16.48 } as any);
        await run([makeEvent({ hostName: 'Parken Zoo' })]);
        expect(contentMock).not.toHaveBeenCalled();
    });
});

describe('runSource — grundpipeline', () => {
    it('sparar giltigt event med källans hostName, published-status och hostad bild', async () => {
        const e = makeEvent({ venueName: 'Folkets Hus', imageUrl: 'https://cdn.example/img.jpg' });
        const result = await run([e]);

        expect(result.saved).toBe(1);
        expect(writtenEvents()).toHaveLength(1);
        const written = writtenEvents()[0];
        expect(written.hostName).toBe('Testvärd');
        expect(written.locationName).toBe('Folkets Hus');
        expect(written.status).toBe('published');       // AUDIT_ENABLED ej satt
        expect(written.price).toBeNull();
        expect(written.coverImage).toBe('https://storage.example/hosted.jpg');
        expect(written.hasSpecificTime).toBe(true);     // 19:00 ≠ midnatt
    });

    it('biovisning får 🎬 redan vid spar', async () => {
        await run([makeEvent({ title: 'The Invite', venueName: 'Metropol - Bio 3:an', city: 'Piteå' })]);
        expect(writtenEvents()[0].emoji).toBe('🎬');
        expect(writtenEvents()[0].category).toBe('stage');
        await run([makeEvent({ title: 'Konsert', venueName: 'Konserthuset' })]);
        expect(writtenEvents()[1].emoji).toBeUndefined();
        // Entydig aktivitet får sin regel-emoji redan vid spar (utils/activityEmoji).
        await run([makeEvent({ title: 'KM Piteå discgolf', venueName: 'Norrfjärdens discgolfbana', city: 'Piteå' })]);
        expect(writtenEvents()[2].emoji).toBe('🥏');
    });

    it('per-event hostName (paraply-källor) vinner över source.hostName', async () => {
        await run([makeEvent({ hostName: 'Sundbybergs församling' })]);
        expect(writtenEvents()[0].hostName).toBe('Sundbybergs församling');
    });

    it('skippar ogiltiga event (kort titel, saknad url, trasigt datum)', async () => {
        const result = await run([
            makeEvent({ title: 'x' }),
            makeEvent({ url: '' }),
            makeEvent({ startDate: new Date('not-a-date') }),
        ]);
        expect(result.saved).toBe(0);
        expect(result.skipped.invalid).toBe(3);
        expect(writtenEvents()).toHaveLength(0);
    });

    it('registrets defaultVenue fyller en tom lokal i alla motorer (Aurora Kiruna 17/11)', async () => {
        const src = { engine: 'sitevision', config: { defaultVenue: 'Aurora kultur och kongress' } } as Partial<Source>;
        await run([makeEvent({ city: 'Kiruna' }), makeEvent({ venueName: 'Kiruna kyrka', city: 'Kiruna' })], {}, src);
        expect(writtenEvents().map((w) => w.locationName)).toEqual(['Aurora kultur och kongress', 'Kiruna kyrka']);
    });

    it('inställda event sparas inte', async () => {
        const result = await run([makeEvent({ title: 'Inställd: Tysta bokklubben' }), makeEvent({ title: 'Romantasy på 30 minuter' })]);
        expect(result.saved).toBe(1);
        expect(result.skipped.invalid).toBe(1);
        expect(writtenEvents()[0].title).toBe('Romantasy på 30 minuter');
    });

    it('skippar event utanför fönstret (igår + bortom windowDays)', async () => {
        const yesterday = new Date(Date.now() - 24 * 3600_000);
        const farFuture = new Date(Date.now() + 40 * 24 * 3600_000);
        const result = await run(
            [makeEvent({ startDate: yesterday }), makeEvent({ startDate: farFuture })],
            {},
            { windowDays: 30 },
        );
        expect(result.skipped.outsideWindow).toBe(2);
        expect(result.saved).toBe(0);
    });

    it('sparar ett pågående event som började före i dag (#303)', async () => {
        const day = 24 * 3600_000;
        const result = await run(
            [
                // Julmarknad som började i förrgår och håller på i fyra dagar till: in.
                makeEvent({ url: 'https://ex.se/julmarknad', startDate: new Date(Date.now() - 2 * day), endDate: new Date(Date.now() + 4 * day) }),
                // Slutade i går: ut.
                makeEvent({ url: 'https://ex.se/slut', startDate: new Date(Date.now() - 5 * day), endDate: new Date(Date.now() - 1.5 * day) }),
                // Säsongslång "utställning" (över 30 dygn) räknas inte som pågående: ut.
                makeEvent({ url: 'https://ex.se/sasong', startDate: new Date(Date.now() - 20 * day), endDate: new Date(Date.now() + 60 * day) }),
            ],
            {},
            { windowDays: 30 },
        );
        expect(result.saved).toBe(1);
        expect(result.skipped.outsideWindow).toBe(2);
        expect(writtenEvents()[0].url).toBe('https://ex.se/julmarknad');
    });

    it('skippar dubbletter utan att skriva', async () => {
        existsMock.mockResolvedValue(true);
        const result = await run([makeEvent()]);
        expect(result.skipped.duplicate).toBe(1);
        expect(writtenEvents()).toHaveLength(0);
    });

    it('dry-run skriver ingenting men räknar', async () => {
        const result = await run([makeEvent()], { dryRun: true });
        expect(result.saved).toBe(1);
        expect(writtenEvents()).toHaveLength(0);
        expect(geocodeMock).not.toHaveBeenCalled();
    });
});

describe('runSource — geocoding', () => {
    it('engine-koordinater används utan geocoding', async () => {
        await run([makeEvent({ coords: [56.88, 14.81] })]);
        expect(geocodeMock).not.toHaveBeenCalled();
        const written = writtenEvents()[0];
        expect(written.lat).toBe(56.88);
        expect(written.isLocationVerified).toBe(true);
    });

    it('projicerade koordinater (SWEREF99/RT90) kastas och ersätts av geokodning', async () => {
        // lat=6129956 spränger WGS84 → ska INTE skrivas; geokodning tar över.
        geocodeMock.mockResolvedValueOnce([59.0, 18.0, 'poi']);
        await run([makeEvent({ coords: [6129956, 1703467], venueName: 'X', city: 'Y' })]);
        expect(geocodeMock).toHaveBeenCalled();
        const written = writtenEvents()[0];
        expect(written.lat).toBe(59.0);
        expect(written.lng).toBe(18.0);
    });

    // #199: Värnamo kommuns Cruncho lade Hestra Handsken på byn Hestra vid
    // Rydaholm (57°03', 14°19') och eventet märktes som exakt.
    it('grov källkoordinat (exakta bågminuter) → venuen provas först, träff på platsnivå vinner', async () => {
        geocodeMock.mockResolvedValue([57.44829, 13.58983, 'poi']);
        await run([makeEvent({ coords: [57.05, 14.316667], venueName: 'Hestra Handsken', city: 'Hestra, Rydaholm' })]);
        expect(geocodeMock).toHaveBeenCalled();
        const w = writtenEvents()[0];
        expect([w.lat, w.lng]).toEqual([57.44829, 13.58983]);
        expect(w.geoPrecision).toBe('poi');
    });

    it('grov källkoordinat utan bättre träff står kvar, men märkt ort-centroid', async () => {
        geocodeMock.mockResolvedValue([57.06, 14.3, 'stad-centroid']);
        await run([makeEvent({ coords: [57.05, 14.316667], venueName: 'Hestra Handsken', city: 'Hestra, Rydaholm' })]);
        const w = writtenEvents()[0];
        expect([w.lat, w.lng]).toEqual([57.05, 14.316667]);
        expect(w.geoPrecision).toBe('ort-centroid');
        expect(w.geocodedQuery).toBe(COARSE_SOURCE_QUERY);
    });

    it('vanliga källkoordinater rörs inte av grov-vakten', async () => {
        await run([makeEvent({ coords: [57.0523419, 14.3171234], venueName: 'X', city: 'Y' })]);
        expect(geocodeMock).not.toHaveBeenCalled();
        expect(writtenEvents()[0].geoPrecision).toBe('kallkoordinat');
    });

    it('giltig koord utanför Norden (utländsk) kastas också', async () => {
        geocodeMock.mockResolvedValueOnce(null);
        await run([makeEvent({ coords: [40.7, -74.0], venueName: 'NYC' })]);  // New York
        expect(geocodeMock).toHaveBeenCalled();   // koorden förkastades → fallback
        const written = writtenEvents()[0];
        expect(written.lat).toBe(0);
    });

    it('kandidat-kedjan provas i ordning, första träff vinner', async () => {
        geocodeMock
            .mockResolvedValueOnce(null)              // "Storkyrkan" → miss
            .mockResolvedValueOnce([59.32, 18.07, 'poi']);   // "Stockholms domkyrkoförsamling" → träff
        await run([makeEvent({
            geocodeCandidates: ['Storkyrkan', 'Stockholms domkyrkoförsamling', 'Stockholm'],
        })]);
        expect(geocodeMock).toHaveBeenCalledTimes(2);  // tredje kandidaten provas aldrig
        expect(geocodeMock.mock.calls.map(c => c[0]))
            .toEqual(['Storkyrkan', 'Stockholms domkyrkoförsamling']);
        expect(writtenEvents()[0].lat).toBe(59.32);
    });

    it('en stadscentroid stoppar INTE kedjan — senare venue-träff vinner (Tickster 2/10)', async () => {
        geocodeMock
            .mockResolvedValueOnce([56.8787, 14.8094, 'stad-centroid'])   // "Magasinsgatan 8, Växjö" → mittpunkten
            .mockResolvedValueOnce([56.87986, 14.80348, 'poi']);         // "Växjö Teater, Växjö" → registret
        await run([makeEvent({ address: 'Magasinsgatan 8', venueName: 'Växjö Teater', city: 'Växjö' })]);
        const w = writtenEvents()[0];
        expect(w.lat).toBe(56.87986);
        expect(w.geoPrecision).toBe('poi');
        expect(w.geocodedQuery).toBe('Växjö Teater, Växjö');
        expect(geocodeMock).toHaveBeenCalledTimes(2);   // stads-kandidaten provas aldrig
    });

    it('ger ingen kandidat mer än centroid används FÖRSTA centroiden som reserv', async () => {
        geocodeMock
            .mockResolvedValueOnce([58.4098, 15.6245, 'stad-centroid'])   // "Tjällmo bibliotek, Linköping"
            .mockResolvedValueOnce(null)
            .mockResolvedValueOnce([58.5877, 16.1924, 'stad-centroid']);  // "…, Norrköping"
        await run([makeEvent({
            geocodeCandidates: ['Tjällmo bibliotek, Linköping', 'Tjällmo bibliotek, Motala', 'Tjällmo bibliotek, Norrköping'],
        })]);
        const w = writtenEvents()[0];
        expect(w.lat).toBe(58.4098);
        expect(w.geoPrecision).toBe('stad-centroid');
        expect(w.geocodedQuery).toBe('Tjällmo bibliotek, Linköping');
    });

    it('geo-cachen återanvänder svar inom körningen (paraply: samma församling × N event)', async () => {
        geocodeMock.mockResolvedValue([57.0, 15.0, 'poi']);
        await run([
            makeEvent({ geocodeCandidates: ['Växjö domkyrka'] }),
            makeEvent({ geocodeCandidates: ['Växjö domkyrka'] }),
        ]);
        expect(geocodeMock).toHaveBeenCalledTimes(1);
    });

    it('default-kedjan provar adress → venue+stad → stad, med nearCity-validering', () => {
        return run([makeEvent({ address: 'Storgatan 1', venueName: 'Folkets Hus', city: 'Växjö' })]).then(() => {
            // Känner källan staden skickas den som nearCity så Nominatim inte får
            // returnera en namne i fel stad (Örebro-buggen).
            expect(geocodeMock).toHaveBeenNthCalledWith(1, 'Storgatan 1, Växjö', { nearCity: 'Växjö' });
            expect(geocodeMock).toHaveBeenNthCalledWith(2, 'Folkets Hus, Växjö', { nearCity: 'Växjö' });
            expect(geocodeMock).toHaveBeenNthCalledWith(3, 'Växjö', { nearCity: 'Växjö' });
        });
    });

    it('utan stad skickas ingen nearCity (bakåtkompatibelt)', async () => {
        await run([makeEvent({ geocodeCandidates: ['Storkyrkan'] })]);
        expect(geocodeMock).toHaveBeenNthCalledWith(1, 'Storkyrkan', undefined);
    });
});

describe('runSource — fel & run-historik', () => {
    it('engine-krasch registreras i run-historiken', async () => {
        const result = await run(async () => { throw new Error('boom'); });
        expect(result.errors[0]).toContain('boom');
        expect(recordRunMock).toHaveBeenCalledTimes(1);
        expect(recordRunMock.mock.calls[0][0].errorCount).toBe(1);
    });

    it('okänd engine registreras i run-historiken', async () => {
        const source = makeSource({ engine: 'finns-inte' as any });
        const result = await runSource(source, {});
        expect(result.errors[0]).toContain('Unknown engine');
        expect(recordRunMock).toHaveBeenCalledTimes(1);
    });

    it('dead source hoppar över utan run-historik (inget körförsök)', async () => {
        const result = await run([makeEvent()], {}, { status: 'dead' });
        expect(result.saved).toBe(0);
        expect(recordRunMock).not.toHaveBeenCalled();
    });

    it('lyckad körning registrerar totaler', async () => {
        existsMock.mockResolvedValueOnce(false).mockResolvedValueOnce(true);
        await run([makeEvent(), makeEvent()]);
        const row = recordRunMock.mock.calls[0][0];
        expect(row.found).toBe(2);
        expect(row.saved).toBe(1);
        expect(row.skippedDuplicate).toBe(1);
    });

    // Visit Isabergsregionen 25/9: alla katalog-URL:er fanns redan i DB, motorn
    // skippade dem före fetch → found=0 utan skips → falsk auto-karantän.
    it('kända URL:er som motorn skippar räknas som dubbletter i run-historiken', async () => {
        existsMock.mockResolvedValue(true);
        await run(async (_cfg, ctx) => {
            for (const u of ['https://x.se/a', 'https://x.se/b']) await ctx.isKnownUrl!(u);
            return [];
        });
        const row = recordRunMock.mock.calls[0][0];
        expect(row.found).toBe(0);
        expect(row.skippedDuplicate).toBe(2);
    });

    it('känd URL som motorn ändå returnerar dubbelräknas inte', async () => {
        existsMock.mockResolvedValue(true);
        const ev = makeEvent({ url: 'https://x.se/a' });
        await run(async (_cfg, ctx) => { await ctx.isKnownUrl!(ev.url); return [ev]; });
        const row = recordRunMock.mock.calls[0][0];
        expect(row.found).toBe(1);
        expect(row.skippedDuplicate).toBe(1);
    });

    // Incident 2026-06-11: en dry-run skrev "saved 19686" till scrape_runs och
    // förgiftade daily-report/regressionsdata. Dry-run får ALDRIG lämna spår.
    it('dry-run registrerar INGET i run-historiken — varken lyckad körning eller krasch', async () => {
        await run([makeEvent()], { dryRun: true });
        const crashed = await run(async () => { throw new Error('boom'); }, { dryRun: true });
        expect(crashed.errors[0]).toContain('boom');   // felet rapporteras ändå i resultatet
        expect(recordRunMock).not.toHaveBeenCalled();
    });

    // SvK-floden 2026-06-11: en källa som plötsligt levererar mångdubbel volym
    // ska stanna vid taket och synas som fel — inte tyst dränka databasen.
    it('volym-säkringen stoppar vid maxSavedPerRun och rapporterar fel', async () => {
        const result = await run(
            Array.from({ length: 5 }, () => makeEvent()),
            {},
            { maxSavedPerRun: 2 },
        );
        expect(result.saved).toBe(2);
        expect(writtenEvents()).toHaveLength(2);
        expect(result.errors[0]).toContain('volym-säkring');
        expect(result.errors[0]).toContain('3 event osparade');
    });
});

describe('deriveHasSpecificTime', () => {
    it('explicit flagga vinner alltid (källan VET)', () => {
        const at19 = new Date(2026, 5, 15, 19, 0);
        expect(deriveHasSpecificTime(at19, false)).toBe(false);   // HasStartsAt=false
        const atMidnight = new Date(2026, 5, 15, 0, 0);
        expect(deriveHasSpecificTime(atMidnight, true)).toBe(true);
    });

    it('lokal midnatt = heldag', () => {
        expect(deriveHasSpecificTime(new Date(2026, 5, 15, 0, 0))).toBe(false);
    });

    it('UTC-midnatt = heldag ("2026-06-15" parsas som 02:00 CEST)', () => {
        expect(deriveHasSpecificTime(new Date('2026-06-15T00:00:00Z'))).toBe(false);
    });

    it('riktig klocktid = specifik', () => {
        expect(deriveHasSpecificTime(new Date(2026, 5, 15, 19, 30))).toBe(true);
    });
});

describe('geocodeQueriesFor', () => {
    it('salong-venue ("Saga - Bio 3:an") får byggnaden som kandidat före hela strängen', () => {
        const queries = geocodeQueriesFor({ title: 'x', url: 'u', startDate: new Date(), venueName: 'Saga - Bio 3:an', city: 'Piteå' });
        expect(queries.indexOf('Bio 3:an, Piteå')).toBeLessThan(queries.indexOf('Saga - Bio 3:an, Piteå'));
    });

    it('källans kandidater används när de finns, tomma/korta filtreras', () => {
        const queries = geocodeQueriesFor({
            title: 't', url: 'u', startDate: new Date(),
            geocodeCandidates: ['Storkyrkan', '', 'AB', 'Stockholm'],
        });
        expect(queries).toEqual(['Storkyrkan', 'Stockholm']);
    });

    it('faller tillbaka på "venueName, city" + ren stad', () => {
        expect(geocodeQueriesFor({
            title: 't', url: 'u', startDate: new Date(),
            venueName: 'Folkets Hus', city: 'Växjö',
        })).toEqual(['Folkets Hus, Växjö', 'Växjö']);
    });

    it('gatuadress prioriteras före venue-namn', () => {
        expect(geocodeQueriesFor({
            title: 't', url: 'u', startDate: new Date(),
            address: 'Storgatan 1', venueName: 'Folkets Hus', city: 'Växjö',
        })).toEqual(['Storgatan 1, Växjö', 'Folkets Hus, Växjö', 'Växjö']);
    });

    it('salongsnumret och rummet sist: byggnaden provas före salongen (#247)', () => {
        const kino = geocodeQueriesFor({ title: 'x', url: 'u', startDate: new Date(), venueName: 'Kino 2', city: 'Lund' });
        expect(kino.indexOf('Kino, Lund')).toBeLessThan(kino.indexOf('Kino 2, Lund'));
        const nbt = geocodeQueriesFor({ title: 'x', url: 'u', startDate: new Date(), venueName: 'Norrbottensteatern Scen 2', city: 'Luleå' });
        expect(nbt[0]).toBe('Norrbottensteatern, Luleå');
    });

    it('en by i lokalnamnet följer med byggnaden (Boliden i Skellefteå, #247)', () => {
        const q = geocodeQueriesFor({ title: 'x', url: 'u', startDate: new Date(), venueName: 'Folkets Hus, Biolokalen, Boliden', city: 'Skellefteå' });
        expect(q[0]).toBe('Folkets Hus, Boliden, Skellefteå');
        expect(q).not.toContain('Folkets Hus, Skellefteå');
    });

    it('ingen platsinfo alls → inga frågor', () => {
        expect(geocodeQueriesFor({ title: 't', url: 'u', startDate: new Date() })).toEqual([]);
    });

    // #352: "Universitetsplatsen 1" utan ort → Nominatim svarade Växjö för en konsert i Göteborg.
    it('ren gatuadress utan ort är ingen fråga; med ort eller postort är den det', () => {
        const base = { title: 't', url: 'u', startDate: new Date() };
        expect(geocodeQueriesFor({ ...base, address: 'Universitetsplatsen 1' })).toEqual([]);
        expect(geocodeQueriesFor({ ...base, address: 'Universitetsplatsen 1', city: 'Göteborg' }))
            .toEqual(['Universitetsplatsen 1, Göteborg', 'Göteborg']);
        expect(geocodeQueriesFor({ ...base, address: 'Universitetsplatsen 1, 405 30 Göteborg' }))
            .toEqual(['Universitetsplatsen 1, 405 30 Göteborg']);
    });

    it('utan ort: lokalnamnet provas fortfarande, bara gatan faller bort — även bland källans kandidater', () => {
        const base = { title: 't', url: 'u', startDate: new Date() };
        expect(geocodeQueriesFor({ ...base, address: 'Kungsgatan 9', venueName: 'Landskrona Teater' })).toEqual(['Landskrona Teater']);
        expect(geocodeQueriesFor({ ...base, geocodeCandidates: ['Kyrkvägen 28', 'Edsbyns kyrka'] })).toEqual(['Edsbyns kyrka']);
        expect(geocodeQueriesFor({ ...base, geocodeCandidates: ['Kyrkvägen 28', 'Edsbyns kyrka'], city: 'Edsbyn' })).toEqual(['Kyrkvägen 28', 'Edsbyns kyrka']);
    });
});

describe('runSource — gatuadress utan ort geokodas inte (#352)', () => {
    it('eventet sparas utan position i stället för på samma gata i en annan stad', async () => {
        geocodeMock.mockResolvedValue([56.8547257, 14.8311069, 'gata']);   // Linnéuniversitetet i Växjö
        await run([makeEvent({ address: 'Universitetsplatsen 1' })]);
        expect(geocodeMock).not.toHaveBeenCalled();
        const w = writtenEvents()[0];
        expect([w.lat, w.lng]).toEqual([0, 0]);
        expect(w.isLocationVerified).toBe(false);
    });

    it('med ort geokodas adressen som förut, nära orten', async () => {
        geocodeMock.mockResolvedValue([57.6987, 11.971, 'gata']);
        await run([makeEvent({ address: 'Universitetsplatsen 1', city: 'Göteborg' })]);
        expect(geocodeMock).toHaveBeenCalledWith('Universitetsplatsen 1, Göteborg', { nearCity: 'Göteborg' });
        expect(writtenEvents()[0].lat).toBe(57.6987);
    });
});

describe('runSource — inställt hos källan (#352)', () => {
    const hideMock = vi.mocked(hideCancelledEvent);
    const storedMock = vi.mocked(getSqliteEvent);
    const URL_X = 'https://billetto.se/e/julkonsert-i-luciatid-biljetter-2027320';
    /** Fejkmotor som bara rapporterar en inställd sida, och minns runnerns svar. */
    const cancelledEngine = (answers: boolean[]): Engine => async (_cfg, ctx) => {
        answers.push(await ctx.noteCancelled!(URL_X));
        return [];
    };

    it('ett sparat, synligt event döljs och räknas som uppdaterat; motorn får glömma sidan', async () => {
        storedMock.mockReturnValue({ url: URL_X, hidden: 0 } as any);
        const answers: boolean[] = [];
        const result = await run(cancelledEngine(answers));
        expect(hideMock).toHaveBeenCalledWith(URL_X);
        expect(answers).toEqual([true]);
        expect(result.updated).toBe(1);
        expect(writtenEvents()).toEqual([]);
        storedMock.mockReturnValue(undefined as any);
    });

    it('okänt eller redan dolt event: inget att dölja, sidan får glömmas', async () => {
        const answers: boolean[] = [];
        await run(cancelledEngine(answers));
        storedMock.mockReturnValue({ url: URL_X, hidden: 1 } as any);
        await run(cancelledEngine(answers));
        expect(hideMock).not.toHaveBeenCalled();
        expect(answers).toEqual([true, true]);
        storedMock.mockReturnValue(undefined as any);
    });

    it('torrkörning döljer inget, och sidan får inte glömmas medan eventet syns', async () => {
        storedMock.mockReturnValue({ url: URL_X, hidden: 0 } as any);
        const answers: boolean[] = [];
        const result = await run(cancelledEngine(answers), { dryRun: true });
        expect(hideMock).not.toHaveBeenCalled();
        expect(answers).toEqual([false]);
        expect(result.updated).toBe(0);
        storedMock.mockReturnValue(undefined as any);
    });

    it('misslyckad döljning: sidan glöms inte, så nästa körning försöker igen', async () => {
        storedMock.mockReturnValue({ url: URL_X, hidden: 0 } as any);
        hideMock.mockResolvedValueOnce(false);
        const answers: boolean[] = [];
        const result = await run(cancelledEngine(answers));
        expect(answers).toEqual([false]);
        expect(result.updated).toBe(0);
        storedMock.mockReturnValue(undefined as any);
    });
});

describe('countKnownDropped', () => {
    it('räknar bara kända URL:er som inte returnerades', () => {
        const known = new Set(['a', 'b', 'c']);
        expect(countKnownDropped(known, [{ url: 'b' }, { url: 'z' }])).toBe(2);
        expect(countKnownDropped(new Set(), [{ url: 'a' }])).toBe(0);
    });
});

// Visit Isabergsregionen 28/9: allt låg på defaultCity (Gislaved) fast titeln
// pekade ut Smålandsstenar/Reftele. Refresh ska flytta dem — men bara dem.
describe('runSource — refresh flyttar event från defaultCity-fallbacken', () => {
    const placeMock = vi.mocked(refreshEventPlace);
    const sqliteMock = vi.mocked(getSqliteEvent);
    const src = { config: { defaultCity: 'Gislaved' } } as Partial<Source>;
    const stored = (over: Record<string, unknown> = {}) =>
        ({ locationName: 'Gislaved', lat: 57.303, lng: 13.539, geoPrecision: 'gata', ...over }) as any;

    beforeEach(() => {
        existsMock.mockResolvedValue(true);
        syncMetaGetMock.mockReturnValue(null);   // svep förfallet → refresh-läge
        placeMock.mockResolvedValue(true);
    });

    it('venue i annan ort → venue-geokodning och flytt', async () => {
        sqliteMock.mockReturnValue(stored());
        geocodeMock.mockResolvedValue([57.16, 13.41, 'gata'] as any);
        await run([makeEvent({ city: 'Smålandsstenar', venueName: 'Torghuset Smålandsstenar' })], {}, src);
        expect(geocodeMock).toHaveBeenCalledWith('Torghuset Smålandsstenar, Smålandsstenar', { nearCity: 'Smålandsstenar' });
        expect(placeMock.mock.calls[0].slice(1, 3)).toEqual(['Torghuset Smålandsstenar, Smålandsstenar', 57.16]);
    });

    it('bara ort ur titeln → overifierad centroid för nya orten', async () => {
        sqliteMock.mockReturnValue(stored());
        geocodeMock.mockResolvedValue([57.18, 13.57, 'ort'] as any);
        await run([makeEvent({ city: 'Reftele' })], {}, src);
        expect(geocodeMock).toHaveBeenCalledTimes(1);
        expect(geocodeMock).toHaveBeenCalledWith('Reftele');
        const call = placeMock.mock.calls[0];
        expect(call[1]).toBe('Reftele');
        expect(call[5]).toBe(false);
        expect(call[6]).toBe('stad-centroid');
    });

    it('samma ort som defaultCity eller redan flyttad → rörs inte', async () => {
        sqliteMock.mockReturnValue(stored());
        await run([makeEvent({ city: 'Gislaved' })], {}, src);
        sqliteMock.mockReturnValue(stored({ locationName: 'Reftele' }));
        await run([makeEvent({ city: 'Reftele' })], {}, src);
        expect(geocodeMock).not.toHaveBeenCalled();
        expect(placeMock).not.toHaveBeenCalled();
    });

    it('lokal-lagrat event (poi/gata) geokodas inte om', async () => {
        sqliteMock.mockReturnValue(stored({ locationName: 'Kulturhuset', geoPrecision: 'poi' }));
        await run([makeEvent({ city: 'Växjö', venueName: 'Kulturhuset' })], {}, { config: {} } as Partial<Source>);
        expect(geocodeMock).not.toHaveBeenCalled();
    });

    // #247: rättelser i kedjan nådde aldrig gamla mittpunktsevent.
    it('mittpunktslagrat event med lokal: kedjan körs, en lokalträff flyttar eventet', async () => {
        sqliteMock.mockReturnValue(stored({ locationName: 'Kulturhuset', geoPrecision: 'stad-centroid', lat: 56.879, lng: 14.806 }));
        geocodeMock.mockResolvedValue([56.8800, 14.8000, 'poi'] as any);
        const res = await run([makeEvent({ city: 'Växjö', venueName: 'Kulturhuset' })], {}, { config: {} } as Partial<Source>);
        expect(res.errors).toEqual([]);
        expect(geocodeMock).toHaveBeenCalledWith('Kulturhuset, Växjö', { nearCity: 'Växjö' });
        expect(placeMock.mock.calls[0].slice(1, 3)).toEqual(['Kulturhuset', 56.88]);
        expect(placeMock.mock.calls[0][6]).toBe('poi');
    });

    it('mittpunktslagrat event: samma mittpunkt igen flyttar inget', async () => {
        sqliteMock.mockReturnValue(stored({ locationName: 'Kulturhuset', geoPrecision: 'stad-centroid', lat: 56.879, lng: 14.806 }));
        geocodeMock.mockResolvedValue([56.879, 14.806, 'stad-centroid'] as any);
        await run([makeEvent({ city: 'Växjö', venueName: 'Kulturhuset' })], {}, { config: {} } as Partial<Source>);
        expect(placeMock).not.toHaveBeenCalled();
    });
});

// 12/10: 1 298 kommande event låg på null-ön (0,0), de flesta med fallback-
// namnet "Sverige". När källan nu ger ort/koordinater ska refresh läka dem.
describe('runSource — refresh läker event på null-ön', () => {
    const placeMock = vi.mocked(refreshEventPlace);
    const sqliteMock = vi.mocked(getSqliteEvent);
    const tatortMock = vi.mocked(lookupTatortNear);
    const nullIsland = (over: Record<string, unknown> = {}) =>
        ({ locationName: 'Sverige', lat: 0, lng: 0, geoPrecision: null, ...over }) as any;

    beforeEach(() => {
        existsMock.mockResolvedValue(true);
        syncMetaGetMock.mockReturnValue(null);   // svep förfallet → refresh-läge
        placeMock.mockResolvedValue(true);
    });

    it('"Sverige" + källan ger nu bara ort → overifierad centroid, platsnamnet blir orten', async () => {
        sqliteMock.mockReturnValue(nullIsland());
        geocodeMock.mockResolvedValue([57.64, 18.29, 'stad-centroid'] as any);
        const result = await run([makeEvent({ city: 'Visby' })], {}, { config: { defaultCity: 'Visby' } } as Partial<Source>);
        expect(geocodeMock).toHaveBeenCalledWith('Visby');
        const call = placeMock.mock.calls[0];
        expect(call.slice(1, 4)).toEqual(['Visby', 57.64, 18.29]);
        expect(call[5]).toBe(false);
        expect(call[6]).toBe('stad-centroid');
        expect(result.updated).toBe(1);
    });

    it('Nominatim svarar inte → ortens centroid ur tätortsregistret', async () => {
        sqliteMock.mockReturnValue(nullIsland({ locationName: 'Saltsjöbadens Ishall' }));
        tatortMock.mockReturnValueOnce([59.28, 18.30]);
        await run([makeEvent({ city: 'Saltsjöbaden', venueName: 'Saltsjöbadens Ishall' })]);
        expect(tatortMock).toHaveBeenCalledWith('Saltsjöbaden');
        expect(placeMock.mock.calls[0].slice(1, 4)).toEqual(['Saltsjöbadens Ishall, Saltsjöbaden', 59.28, 18.30]);
    });

    it('källans koordinater ersätter "Sverige" med källans venue', async () => {
        sqliteMock.mockReturnValue(nullIsland());
        await run([makeEvent({ venueName: 'Hovde Kök & Bar', city: 'Vemdalen', coords: [62.48, 13.97] })]);
        expect(placeMock.mock.calls[0].slice(1, 4)).toEqual(['Hovde Kök & Bar', 62.48, 13.97]);
    });

    it('ett riktigt sparat platsnamn behålls när koordinaterna kommer', async () => {
        sqliteMock.mockReturnValue(nullIsland({ locationName: 'Fornsalen' }));
        await run([makeEvent({ venueName: 'Annat namn', coords: [57.64, 18.29] })]);
        expect(placeMock.mock.calls[0][1]).toBe('Fornsalen');
    });

    it('venue men ingen ort (konsortiefilial ur titeln) → kandidatkedjan som för nya event', async () => {
        sqliteMock.mockReturnValue(nullIsland());
        geocodeMock.mockImplementation(async (q: string) => (q === 'Linghems bibliotek, Linköping' ? [58.43, 15.79, 'poi'] : null) as any);
        await run([makeEvent({ venueName: 'Linghems bibliotek', geocodeCandidates: ['Linghems bibliotek, Linköping', 'Linghems bibliotek'] })]);
        const call = placeMock.mock.calls[0];
        expect(call.slice(1, 5)).toEqual(['Linghems bibliotek', 58.43, 15.79, 'Linghems bibliotek, Linköping']);
        expect(call[6]).toBe('poi');
    });

    it('utan någon ledtråd (ingen ort, venue eller kandidat) → rörs inte', async () => {
        sqliteMock.mockReturnValue(nullIsland());
        await run([makeEvent()]);
        expect(geocodeMock).not.toHaveBeenCalled();
        expect(placeMock).not.toHaveBeenCalled();
    });

    it('geokodat event utan ort-ändring rörs inte', async () => {
        sqliteMock.mockReturnValue(nullIsland({ lat: 57.64, lng: 18.29 }));
        await run([makeEvent({ city: 'Visby' })]);
        expect(geocodeMock).not.toHaveBeenCalled();
        expect(placeMock).not.toHaveBeenCalled();
    });

    it('sparad på grov källkoordinat → flyttas när venuen nu träffar på platsnivå (#199)', async () => {
        sqliteMock.mockReturnValue(nullIsland({ locationName: 'Breared Kannesten 650', lat: 56.733333, lng: 13.116667, geoPrecision: 'kallkoordinat' }));
        geocodeMock.mockResolvedValue([56.7412, 13.0987, 'gata'] as any);
        await run([makeEvent({ address: 'Breared Kannesten 650', city: 'Simlångsdalen', coords: [56.733333, 13.116667] })]);
        const call = placeMock.mock.calls[0];
        expect(call.slice(1, 4)).toEqual(['Breared Kannesten 650', 56.7412, 13.0987]);
        expect(call[6]).toBe('gata');
    });

    it('sparad på grov källkoordinat → står kvar när geokodningen bara ger en centroid', async () => {
        sqliteMock.mockReturnValue(nullIsland({ locationName: 'Hestra Handsken', lat: 57.05, lng: 14.316667, geoPrecision: 'kallkoordinat' }));
        geocodeMock.mockResolvedValue([57.06, 14.3, 'stad-centroid'] as any);
        await run([makeEvent({ venueName: 'Hestra Handsken', city: 'Hestra, Rydaholm', coords: [57.05, 14.316667] })]);
        expect(placeMock).not.toHaveBeenCalled();
    });
});

describe('runSource — tätortsgolvet för nya event', () => {
    const tatortMock = vi.mocked(lookupTatortNear);

    it('ingen kandidat träffar men källan har ort → tätortens centroid, märkt stad-centroid', async () => {
        tatortMock.mockReturnValueOnce([60.64, 17.01]);
        await run([makeEvent({ venueName: 'NickBack Arena', city: 'Valbo' })]);
        const w = writtenEvents()[0];
        expect([w.lat, w.lng]).toEqual([60.64, 17.01]);
        expect(w.geoPrecision).toBe('stad-centroid');
        expect(w.geocodedQuery).toBe('tätort: Valbo');
        expect(w.isLocationVerified).toBe(true);
    });

    it('utan ort, eller okänd tätort → null-ön som förut', async () => {
        await run([makeEvent({ venueName: 'Okänd plats' }), makeEvent({ city: 'Förlösa-Kläckeberga' })]);
        expect(writtenEvents().map((w) => [w.lat, w.lng])).toEqual([[0, 0], [0, 0]]);
    });
});

describe('beatsCoarseSource (#199)', () => {
    it('bara träffar på plats- eller gatunivå slår källans ortsmittpunkt', () => {
        expect(beatsCoarseSource([1, 1, 'poi'])).toBe(true);
        expect(beatsCoarseSource([1, 1, 'gata'])).toBe(true);
        expect(beatsCoarseSource([1, 1, 'ort-centroid'])).toBe(false);
        expect(beatsCoarseSource([1, 1, 'stad-centroid'])).toBe(false);
        expect(beatsCoarseSource([1, 1, null])).toBe(false);   // gammal cache, okänd väg
    });
});

// Återkommande event under EN adress (#303): det sparade tillfället har passerat
// och sidan visar nästa. Gävle 28/11: 15 av 92 poster i fönstret stod på en
// passerad dag, eftersom tiden bara flyttades på var fjärde körning.
describe('runSource — sparat tillfälle har passerat, källan visar nästa', () => {
    const sqliteMock = vi.mocked(getSqliteEvent);
    const timeMock = vi.mocked(refreshEventTime);
    const iso = (daysFromNow: number) => new Date(Date.now() + daysFromNow * 86_400_000).toISOString();

    beforeEach(() => {
        existsMock.mockResolvedValue(true);
        syncMetaGetMock.mockReturnValue(sweepVersionFor({ engine: 'sitemap' }));   // inget svep → vanlig körning
        timeMock.mockResolvedValue(true);
    });

    it('flyttar fram tiden på en vanlig körning', async () => {
        sqliteMock.mockReturnValue({ time: iso(-3), endDate: null } as any);
        const ev = makeEvent({ url: 'https://www.gavle.se/kalender/sprakcafe/' });
        const result = await run([ev]);
        expect(timeMock).toHaveBeenCalledTimes(1);
        expect(timeMock.mock.calls[0][0]).toBe('https://www.gavle.se/kalender/sprakcafe/');
        expect(result.updated).toBe(1);
        expect(result.skipped.duplicate).toBe(1);
        expect(writtenEvents()).toHaveLength(0);
    });

    it('rör inte ett sparat tillfälle som är kommande eller pågår', async () => {
        sqliteMock.mockReturnValue({ time: iso(5), endDate: null } as any);
        await run([makeEvent()]);
        sqliteMock.mockReturnValue({ time: iso(-3), endDate: iso(4) } as any);
        await run([makeEvent()]);
        expect(timeMock).not.toHaveBeenCalled();
    });

    it('flyttar inte till ett tillfälle längre fram än STALE_MOVE_MAX_DAYS (datum ur "Fler evenemang")', async () => {
        sqliteMock.mockReturnValue({ time: iso(-2), endDate: null } as any);
        const far = new Date(Date.now() + (STALE_MOVE_MAX_DAYS + 12) * 86_400_000);
        const result = await run([makeEvent({ startDate: far })], {}, { windowDays: 180 });
        expect(timeMock).not.toHaveBeenCalled();
        expect(result.updated).toBe(0);
        expect(result.skipped.duplicate).toBe(1);
    });

    it('isStaleStored: passerat nyligen ja, passerat för länge sedan nej', () => {
        const start = new Date(); start.setHours(0, 0, 0, 0);
        expect(isStaleStored({ time: iso(-3) }, start)).toBe(true);
        expect(isStaleStored({ time: iso(-(STALE_REFETCH_DAYS + 5)) }, start)).toBe(false);
        expect(isStaleStored({ time: iso(2) }, start)).toBe(false);
        expect(isStaleStored({ time: iso(-3), endDate: iso(1) }, start)).toBe(false);
        expect(isStaleStored(null, start)).toBe(false);
        expect(isStaleStored({ time: 'skräp' }, start)).toBe(false);
    });
});
