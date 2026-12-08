/**
 * Silverstjärnan (#365, Josef 8/12 2026) - nivån per aktivt event, läst ur
 * eventStats och bakad i destinations-lagret som fältet `st`.
 *
 *   silver ('s') = någon har klickat på Anmäl/Boka (eventStats.clicks >= 1)
 *
 * (En bronsstjärna för visningar byggdes och revs samma dag - ägarbeslut,
 * se kontraktets starTier.ts.)
 *
 * KOSTNADEN ÄR BEGRÄNSAD AV ANTALET AKTIVA EVENT, inte av kollektionen:
 * eventStats växer för alltid (passerade event ligger kvar), så frågan går på
 * `eventId in [30 st]` + `clicks >= 1` med fältmask i stället för "alla med
 * klick". Det ger en fråga per 30 aktiva event och en read per träff (en tom
 * fråga kostar en read) - cirka 1 500 frågor och knappt 2 000 reads per
 * läsning (8/12: under 1 % av eventen har klick). Frågan använder det
 * sammansatta indexet eventId + clicks (infra/firebase/firestore.indexes.json,
 * samma som arrangörsstatistiken).
 *
 * Audit-daemonen kör aggregatet många gånger per dygn, så svaret sparas på
 * disk och läses om högst var sjätte timme (STAR_TIER_CACHE_TTL_MS). Ett
 * nyskrapat event som saknas i sparfilen har inga klick ännu och får sin
 * nivå vid nästa läsning. Går Firestore inte att nå används den gamla
 * sparfilen hellre än att alla stjärnor släcks.
 */
import type { Firestore } from 'firebase-admin/firestore';
import * as fs from 'fs';
import * as path from 'path';
import { mapPool } from './mapPool';

// ── KOPIA av kontraktets regel (packages/kontrakt/src/starTier.ts) ──────────
// ts-node kan inte läsa ESM-paketet; starTiers.test.ts håller kopian i synk.
export type StarTierCode = 's';
export const STAR_TIER_MIN_CLICKS = 1;

const antal = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0);

export function starTierCode(stats: { clicks?: unknown }): StarTierCode | undefined {
    return antal(stats.clicks) >= STAR_TIER_MIN_CLICKS ? 's' : undefined;
}
// ── slut på kopian ──────────────────────────────────────────────────────────

/** Sparfilen (gitignorerad, maskin-lokal). */
export const STAR_TIER_CACHE_PATH = path.resolve(__dirname, '../../star-tiers-cache.json');

/** Så länge gäller en läsning innan eventStats frågas igen. */
export const STAR_TIER_CACHE_TTL_MS = 6 * 60 * 60_000;

/** Firestores tak för värden i en `in`-fråga. */
const IN_MAX = 30;

export interface StarStatsRow { eventId: unknown; clicks?: unknown }

/** eventStats-rader till `eventId -> nivå`. Rader utan id eller utan nivå utelämnas. */
export function starTiersFromRows(rows: Iterable<StarStatsRow>): Map<string, StarTierCode> {
    const out = new Map<string, StarTierCode>();
    for (const r of rows) {
        if (typeof r.eventId !== 'string' || !r.eventId) continue;
        const tier = starTierCode(r);
        if (tier) out.set(r.eventId, tier);
    }
    return out;
}

/** Unika, icke-tomma id:n i bitar om 30. */
export function starTierChunks(eventIds: readonly string[]): string[][] {
    const ids = [...new Set(eventIds.filter(id => typeof id === 'string' && id !== ''))];
    const out: string[][] = [];
    for (let i = 0; i < ids.length; i += IN_MAX) out.push(ids.slice(i, i + IN_MAX));
    return out;
}

export interface StarTierCache { at: string; tiers: Record<string, StarTierCode> }

/** Tolka sparfilens innehåll; null när det inte går (saknas, trasig, fel form). */
export function parseStarTierCache(raw: string | null): { atMs: number; tiers: Map<string, StarTierCode> } | null {
    if (!raw) return null;
    try {
        const data = JSON.parse(raw) as Partial<StarTierCache> | null;
        const atMs = Date.parse(String(data?.at));
        if (!Number.isFinite(atMs) || !data?.tiers || typeof data.tiers !== 'object') return null;
        const tiers = new Map<string, StarTierCode>();
        for (const [id, t] of Object.entries(data.tiers)) {
            // Bara 's' - en sparfil från bronsens korta tid kan bära 'b'.
            if (id && t === 's') tiers.set(id, t);
        }
        return { atMs, tiers };
    } catch {
        return null;
    }
}

/** Är läsningen från `atMs` färsk nog vid `nowMs`? En tidpunkt i framtiden (ställd klocka) räknas som gammal. */
export function starTierCacheFresh(atMs: number, nowMs: number, ttlMs = STAR_TIER_CACHE_TTL_MS): boolean {
    return atMs <= nowMs && nowMs - atMs < ttlMs;
}

/**
 * Läs nivåerna för `eventIds` ur eventStats: bara dokument med klick, och
 * bara fälten eventId och clicks. En bit som faller provas en gång till; faller den igen
 * avbryts hela läsningen (kastar) så anroparen kan ta sparfilen i stället för
 * ett halvt svar.
 */
export async function readStarTiers(db: Firestore, eventIds: readonly string[], concurrency = 8): Promise<{ tiers: Map<string, StarTierCode>; queries: number }> {
    const chunks = starTierChunks(eventIds);
    let avbruten = false;
    let queries = 0;
    const fraga = async (part: string[]): Promise<StarStatsRow[]> => {
        queries++;
        const snap = await db.collection('eventStats')
            .where('eventId', 'in', part)
            .where('clicks', '>=', STAR_TIER_MIN_CLICKS)
            .select('eventId', 'clicks')
            .get();
        return snap.docs.map(d => ({ eventId: d.get('eventId'), clicks: d.get('clicks') }));
    };
    const perBit = await mapPool(chunks, concurrency, async (part) => {
        if (avbruten) return [];
        try {
            return await fraga(part);
        } catch {
            if (avbruten) return [];
            try {
                return await fraga(part);
            } catch (e) {
                avbruten = true;
                throw e;
            }
        }
    });
    return { tiers: starTiersFromRows(perBit.flat()), queries };
}

/**
 * Nivåerna för aggregatet: sparfilen om den är färsk, annars en ny läsning
 * som sparas. Kastar aldrig - ett fel ger den gamla sparfilen, eller en tom
 * mapp (inga stjärnor) om ingen finns.
 */
export async function loadStarTiers(
    db: Firestore | null | undefined,
    eventIds: readonly string[],
    opts: { nowMs?: number; cachePath?: string; log?: (msg: string) => void } = {},
): Promise<Map<string, StarTierCode>> {
    const nowMs = opts.nowMs ?? Date.now();
    const cachePath = opts.cachePath ?? STAR_TIER_CACHE_PATH;
    const log = opts.log ?? ((msg: string) => console.log(msg));
    let raw: string | null = null;
    try { raw = fs.readFileSync(cachePath, 'utf-8'); } catch { /* ingen sparfil ännu */ }
    const sparad = parseStarTierCache(raw);
    if (sparad && starTierCacheFresh(sparad.atMs, nowMs)) return sparad.tiers;
    try {
        if (!db) throw new Error('Firestore är inte initierad');
        const t0 = Date.now();
        const { tiers, queries } = await readStarTiers(db, eventIds);
        const fil: StarTierCache = { at: new Date(nowMs).toISOString(), tiers: Object.fromEntries(tiers) };
        const tmp = `${cachePath}.tmp`;
        fs.writeFileSync(tmp, JSON.stringify(fil));
        fs.renameSync(tmp, cachePath);
        log(`   ⭐ Stjärnnivåerna lästa ur eventStats: ${queries} frågor, ${Math.round((Date.now() - t0) / 1000)} s`);
        return tiers;
    } catch (e) {
        log(`   ⚠️  Kunde inte läsa stjärnnivåerna ur eventStats - ${sparad ? 'den gamla sparfilen används' : 'aggregatet byggs utan silverstjärnor'}. ${(e as Error).message}`);
        return sparad?.tiers ?? new Map();
    }
}
