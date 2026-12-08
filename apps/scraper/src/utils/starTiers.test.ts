import { describe, expect, it } from 'vitest';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import * as original from '@vadkul/kontrakt';
import {
    loadStarTiers, parseStarTierCache, starTierCacheFresh, starTierChunks, starTierCode, starTiersFromRows,
    STAR_TIER_CACHE_TTL_MS, STAR_TIER_MIN_CLICKS, STAR_TIER_MIN_VIEWS,
} from './starTiers';

// Kopian (ts-node kan inte läsa ESM-paketet) måste räkna EXAKT som
// originalet i packages/kontrakt - annars bakar pipelinen en nivå som webben
// och appen tolkar annorlunda. Går det här rött: synka kopian.
describe('starTierCode-kopian räknar som kontraktet', () => {
    it('trösklarna', () => {
        expect(STAR_TIER_MIN_CLICKS).toBe(original.STAR_TIER_MIN_CLICKS);
        expect(STAR_TIER_MIN_VIEWS).toBe(original.STAR_TIER_MIN_VIEWS);
    });
    it('samma nivå för samma räknare', () => {
        const fall: { views?: unknown; clicks?: unknown }[] = [
            {}, { views: 0 }, { views: 1 }, { views: 500 }, { clicks: 1 }, { clicks: 0, views: 3 },
            { clicks: 2, views: 0 }, { views: '4' }, { clicks: null, views: NaN }, { clicks: -1, views: -1 },
        ];
        for (const f of fall) expect(starTierCode(f)).toBe(original.starTierCode(f));
    });
    it('bokstäverna är de webben tolkar', () => {
        expect(original.starTierFromCode(starTierCode({ clicks: 1 }))).toBe('silver');
        expect(original.starTierFromCode(starTierCode({ views: 1 }))).toBe('bronze');
    });
});

describe('starTiersFromRows', () => {
    it('silver för klick, brons för visningar, inget utan räknare', () => {
        const tiers = starTiersFromRows([
            { eventId: 'https://a.se/1', views: 12, clicks: 2 },
            { eventId: 'https://a.se/2', views: 3 },
            { eventId: 'https://a.se/3', views: 0, clicks: 0 },
            { eventId: 'https://a.se/4' },
        ]);
        expect([...tiers]).toEqual([['https://a.se/1', 's'], ['https://a.se/2', 'b']]);
    });
    it('rader utan giltigt id hoppas över', () => {
        expect(starTiersFromRows([{ eventId: '', views: 5 }, { eventId: 7, views: 5 }, { eventId: undefined, clicks: 1 }]).size).toBe(0);
    });
    it('dubbla dokument för samma event sänker aldrig nivån', () => {
        const tiers = starTiersFromRows([
            { eventId: 'x', clicks: 1 },
            { eventId: 'x', views: 9 },
        ]);
        expect(tiers.get('x')).toBe('s');
    });
});

describe('starTierChunks', () => {
    it('bitar om 30, utan dubbletter och tomma id:n', () => {
        const ids = Array.from({ length: 65 }, (_, i) => `e${i}`);
        const chunks = starTierChunks([...ids, 'e0', '', 'e1']);
        expect(chunks.map(c => c.length)).toEqual([30, 30, 5]);
        expect(new Set(chunks.flat()).size).toBe(65);
    });
    it('inga id:n ger inga frågor', () => {
        expect(starTierChunks([])).toEqual([]);
        expect(starTierChunks([''])).toEqual([]);
    });
});

describe('sparfilen', () => {
    const NU = Date.parse('2026-12-08T12:00:00Z');

    it('tolkar en giltig fil och släpper skräpvärden', () => {
        const c = parseStarTierCache(JSON.stringify({ at: '2026-12-08T10:00:00Z', tiers: { a: 's', b: 'b', c: 'g', '': 's' } }));
        expect(c?.atMs).toBe(Date.parse('2026-12-08T10:00:00Z'));
        expect([...(c?.tiers ?? [])]).toEqual([['a', 's'], ['b', 'b']]);
    });
    it('saknad, trasig eller felformad fil ger null', () => {
        expect(parseStarTierCache(null)).toBeNull();
        expect(parseStarTierCache('{')).toBeNull();
        expect(parseStarTierCache('null')).toBeNull();
        expect(parseStarTierCache(JSON.stringify({ at: 'igår', tiers: {} }))).toBeNull();
        expect(parseStarTierCache(JSON.stringify({ at: '2026-12-08T10:00:00Z' }))).toBeNull();
    });
    it('färsk inom sex timmar, gammal efter, och aldrig färsk från framtiden', () => {
        expect(starTierCacheFresh(NU - 60_000, NU)).toBe(true);
        expect(starTierCacheFresh(NU - STAR_TIER_CACHE_TTL_MS + 1, NU)).toBe(true);
        expect(starTierCacheFresh(NU - STAR_TIER_CACHE_TTL_MS, NU)).toBe(false);
        expect(starTierCacheFresh(NU + 60_000, NU)).toBe(false);
    });
});

describe('loadStarTiers', () => {
    const NU = Date.parse('2026-12-08T12:00:00Z');
    const tmpFil = () => path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'stjarnor-')), 'cache.json');
    const tyst = () => { /* ingen logg i testerna */ };

    /** Låtsas-Firestore: svarar med raderna vars eventId finns i frågans bit. */
    const fakeDb = (rows: { eventId: string; views?: number; clicks?: number }[], räknare = { frågor: 0 }, fel = false) => ({
        collection: () => ({
            where: (_f: string, _op: string, part: string[]) => ({
                select: () => ({
                    get: async () => {
                        räknare.frågor++;
                        if (fel) throw new Error('nere');
                        return {
                            docs: rows.filter(r => part.includes(r.eventId))
                                .map(r => ({ get: (k: string) => (r as Record<string, unknown>)[k] })),
                        };
                    },
                }),
            }),
        }),
    }) as never;

    it('läser eventStats, sparar svaret och återanvänder det medan det är färskt', async () => {
        const cachePath = tmpFil();
        const räknare = { frågor: 0 };
        const db = fakeDb([{ eventId: 'a', clicks: 1, views: 4 }, { eventId: 'b', views: 2 }], räknare);
        const första = await loadStarTiers(db, ['a', 'b', 'c'], { nowMs: NU, cachePath, log: tyst });
        expect([...första]).toEqual([['a', 's'], ['b', 'b']]);
        expect(räknare.frågor).toBe(1);

        const andra = await loadStarTiers(db, ['a', 'b', 'c'], { nowMs: NU + 60 * 60_000, cachePath, log: tyst });
        expect([...andra]).toEqual([['a', 's'], ['b', 'b']]);
        expect(räknare.frågor).toBe(1);

        await loadStarTiers(db, ['a', 'b', 'c'], { nowMs: NU + STAR_TIER_CACHE_TTL_MS, cachePath, log: tyst });
        expect(räknare.frågor).toBe(2);
    });

    it('Firestore nere: den gamla sparfilen används hellre än inga stjärnor', async () => {
        const cachePath = tmpFil();
        fs.writeFileSync(cachePath, JSON.stringify({ at: new Date(NU - 2 * STAR_TIER_CACHE_TTL_MS).toISOString(), tiers: { a: 'b' } }));
        const tiers = await loadStarTiers(fakeDb([], { frågor: 0 }, true), ['a'], { nowMs: NU, cachePath, log: tyst });
        expect([...tiers]).toEqual([['a', 'b']]);
    });

    it('utan Firestore och utan sparfil byggs aggregatet utan stjärnor', async () => {
        const tiers = await loadStarTiers(null, ['a'], { nowMs: NU, cachePath: tmpFil(), log: tyst });
        expect(tiers.size).toBe(0);
    });
});
