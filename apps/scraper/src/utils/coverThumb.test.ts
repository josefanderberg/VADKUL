import { describe, expect, it } from 'vitest';
import * as original from '@vadkul/kontrakt';
import * as kopia from './coverThumb';

// Kopian (ts-node kan inte läsa ESM-paketet) måste räkna EXAKT som
// originalet i packages/kontrakt - annars lägger pipelinen miniatyrerna där
// webben och appen inte letar. Går det här rött: synka kopian.
const HASH = '0123456789abcdef0123456789abcdef01234567';
const BASE = `https://storage.googleapis.com/${kopia.COVER_BUCKET}/`;
const SÖKVÄGAR = [
    `scraped-events/shared/${HASH}.jpg`, `scraped-events/shared/${HASH}.png`,
    `scraped-events/${HASH}.webp`, `scraped-events/shared/${HASH}.gif`, `scraped-events/shared/${HASH}.avif`,
    `scraped-events/shared/${HASH}-t96.jpg`, `scraped-events/${HASH}-t96.jpg`, `scraped-events/shared/${HASH}.svg`,
    `user-events/${HASH}.jpg`, 'scraped-events/shared/abc.jpg', '',
];

describe('coverThumb-kopian räknar som kontraktet', () => {
    it('konstanterna och bucketen', () => {
        expect(kopia.COVER_THUMB_SIZE).toBe(original.COVER_THUMB_SIZE);
        expect(kopia.COVER_THUMB_SUFFIX).toBe(original.COVER_THUMB_SUFFIX);
        expect(kopia.COVER_BUCKET).toBe(original.COVER_BUCKET);
        // Samma bucket som config/firebase (STORAGE_BUCKET) - importeras inte här,
        // den modulen startar firebase-admin.
        expect(kopia.COVER_BUCKET).toBe('vadkul-f2cb2.firebasestorage.app');
    });

    it('coverThumbPath, isCoverThumbPath och coverThumbUrl', () => {
        for (const p of SÖKVÄGAR) {
            expect(kopia.coverThumbPath(p)).toBe(original.coverThumbPath(p));
            expect(kopia.isCoverThumbPath(p)).toBe(original.isCoverThumbPath(p));
            expect(kopia.coverThumbUrl(BASE + p)).toBe(original.coverThumbUrl(BASE + p));
        }
        expect(kopia.coverThumbUrl(null)).toBe(original.coverThumbUrl(null));
        expect(kopia.coverThumbUrl(`https://scontent.fbcdn.net/${HASH}.jpg`)).toBe(original.coverThumbUrl(`https://scontent.fbcdn.net/${HASH}.jpg`));
    });

    it('coverPathFromUrl tar fram sökvägen ur vår adress', () => {
        expect(kopia.coverPathFromUrl(`${BASE}scraped-events/shared/${HASH}.png`)).toBe(`scraped-events/shared/${HASH}.png`);
        expect(kopia.coverPathFromUrl(`https://scontent.fbcdn.net/${HASH}.jpg`)).toBeNull();
        expect(kopia.coverPathFromUrl(null)).toBeNull();
    });
});
