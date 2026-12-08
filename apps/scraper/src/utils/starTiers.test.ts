import { describe, expect, it } from 'vitest';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import * as original from '@vadkul/kontrakt';
import {
    loadStarTiers, parseStarTierCache, starTierCacheFresh, starTierChunks, starTierCode, starTiersFromRows,
    STAR_TIER_CACHE_TTL_MS, STAR_TIER_MIN_CLICKS,
} from './starTiers';

// Kopian (ts-node kan inte läsa ESM-paketet) måste räkna EXAKT som
// originalet i packages/kontrakt - annars bakar pipelinen en nivå som webben
// och appen tolkar annorlunda. Går det här rött: synka kopian.
describe('starTierCode-kopian räknar som kontraktet', () => {
    it('tröskeln', () => {
        expect(STAR_TIER_MIN_CLICKS).toBe(original.STAR_TIER_MIN_CLICKS);
    });
    it('samma nivå för samma räknare', () => {
        const fall: { clicks?: unknown }[] = [
            {}, { clicks: 0 }, { clicks: 1 }, { clicks: 500 }, { clicks: '4' }, { clicks: null }, { clicks: NaN }, { clicks: -1 },
        ];
        for (const f of fall) expect(starTierCode(f)).toBe(original.starTierCode(f));
    });
    it('bokstaven är den webben tolkar', () => {
        expect(original.starTierFromCode(starTierCode({ clicks: 1 }))).toBe('silver');
    });
});

describe('starTiersFromRows', () => {
    it('silver för klick, inget utan', () => {
        const tiers = starTiersFromRows([
            { eventId: 'https://a.se/1', clicks: 2 },
            { eventId: 'https://a.se/2', clicks: 0 },
            { eventId: 'https://a.se/3' },
        ]);
        expect([...tiers]).toEqual([['https://a.se/1', 's']]);
    });
    it('rader utan giltigt id hoppas över', () => {
        expect(starTiersFromRows([{ eventId: '', clicks: 5 }, { eventId: 7, clicks: 5 }, { eventId: undefined, clicks: 1 }]).size).toBe(0);
    });
    it('dubbla dokument för samma event ger en post', () => {
        const tiers = starTiersFromRows([{ eventId: 'x', clicks: 1 }, { eventId: 'x', clicks: 0 }]);
        expect([...tiers]).toEqual([['x', 's']]);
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

    it('tolkar en giltig fil och släpper skräpvärden och den rivna bronsbokstaven', () => {
        const c = parseStarTierCache(JSON.stringify({ at: '2026-12-08T10:00:00Z', tiers: { a: 's', b: 'b', c: 'g', '': 's' } }));
        expect(c?.atMs).toBe(Date.parse('2026-12-08T10:00:00Z'));
        expect([...(c?.tiers ?? [])]).toEqual([['a', 's']]);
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

    /**
     * Låtsas-Firestore: första where = bitens id:n, andra where = klickgränsen.
     * Svarar med raderna i biten som når gränsen, som den riktiga frågan.
     */
    const fakeDb = (rows: { eventId: string; clicks?: number }[], räknare = { frågor: 0 }, fel = false) => ({
        collection: () => ({
            where: (_f: string, _op: string, part: string[]) => ({
                where: (_f2: string, _op2: string, min: number) => ({
                    select: () => ({
                        get: async () => {
                            räknare.frågor++;
                            if (fel) throw new Error('nere');
                            return {
                                docs: rows.filter(r => part.includes(r.eventId) && (r.clicks ?? 0) >= min)
                                    .map(r => ({ get: (k: string) => (r as Record<string, unknown>)[k] })),
                            };
                        },
                    }),
                }),
            }),
        }),
    }) as never;

    it('läser eventStats, sparar svaret och återanvänder det medan det är färskt', async () => {
        const cachePath = tmpFil();
        const räknare = { frågor: 0 };
        const db = fakeDb([{ eventId: 'a', clicks: 1 }, { eventId: 'b', clicks: 0 }, { eventId: 'c' }], räknare);
        const första = await loadStarTiers(db, ['a', 'b', 'c'], { nowMs: NU, cachePath, log: tyst });
        expect([...första]).toEqual([['a', 's']]);
        expect(räknare.frågor).toBe(1);

        const andra = await loadStarTiers(db, ['a', 'b', 'c'], { nowMs: NU + 60 * 60_000, cachePath, log: tyst });
        expect([...andra]).toEqual([['a', 's']]);
        expect(räknare.frågor).toBe(1);

        await loadStarTiers(db, ['a', 'b', 'c'], { nowMs: NU + STAR_TIER_CACHE_TTL_MS, cachePath, log: tyst });
        expect(räknare.frågor).toBe(2);
    });

    it('Firestore nere: den gamla sparfilen används hellre än inga stjärnor', async () => {
        const cachePath = tmpFil();
        fs.writeFileSync(cachePath, JSON.stringify({ at: new Date(NU - 2 * STAR_TIER_CACHE_TTL_MS).toISOString(), tiers: { a: 's' } }));
        const tiers = await loadStarTiers(fakeDb([], { frågor: 0 }, true), ['a'], { nowMs: NU, cachePath, log: tyst });
        expect([...tiers]).toEqual([['a', 's']]);
    });

    it('utan Firestore och utan sparfil byggs aggregatet utan stjärnor', async () => {
        const tiers = await loadStarTiers(null, ['a'], { nowMs: NU, cachePath: tmpFil(), log: tyst });
        expect(tiers.size).toBe(0);
    });
});
