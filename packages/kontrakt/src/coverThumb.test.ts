import { describe, expect, it } from 'vitest';
import { COVER_THUMB_SUFFIX, coverThumbPath, coverThumbUrl, isCoverThumbPath } from './coverThumb';

const HASH = '0123456789abcdef0123456789abcdef01234567';
const BASE = 'https://storage.googleapis.com/vadkul-f2cb2.firebasestorage.app/';

describe('coverThumbPath', () => {
    it('byter ändelsen mot miniatyrens svans, för delade och gamla per-event-objekt', () => {
        expect(coverThumbPath(`scraped-events/shared/${HASH}.png`)).toBe(`scraped-events/shared/${HASH}-t96.jpg`);
        expect(coverThumbPath(`scraped-events/shared/${HASH}.jpg`)).toBe(`scraped-events/shared/${HASH}-t96.jpg`);
        expect(coverThumbPath(`scraped-events/${HASH}.webp`)).toBe(`scraped-events/${HASH}-t96.jpg`);
        expect(COVER_THUMB_SUFFIX).toBe('-t96.jpg');
    });

    it('ger null för allt som inte är pipelinens omslag', () => {
        expect(coverThumbPath(`scraped-events/shared/${HASH}-t96.jpg`)).toBeNull(); // redan en miniatyr
        expect(coverThumbPath(`user-events/${HASH}.jpg`)).toBeNull();
        expect(coverThumbPath(`scraped-events/shared/abc.jpg`)).toBeNull();
        expect(coverThumbPath(`scraped-events/shared/${HASH}.svg`)).toBeNull();
        expect(coverThumbPath(`scraped-events/shared/${HASH.toUpperCase()}.jpg`)).toBeNull();
        expect(coverThumbPath(`scraped-events/other/${HASH}.jpg`)).toBeNull();
        expect(coverThumbPath('')).toBeNull();
    });
});

describe('isCoverThumbPath', () => {
    it('känner igen miniatyrer men inte original', () => {
        expect(isCoverThumbPath(`scraped-events/shared/${HASH}-t96.jpg`)).toBe(true);
        expect(isCoverThumbPath(`scraped-events/${HASH}-t96.jpg`)).toBe(true);
        expect(isCoverThumbPath(`scraped-events/shared/${HASH}.jpg`)).toBe(false);
        expect(isCoverThumbPath(`other/${HASH}-t96.jpg`)).toBe(false);
    });

    it('varje miniatyr som coverThumbPath ger räknas som miniatyr', () => {
        for (const ext of ['jpg', 'png', 'webp', 'gif', 'avif']) {
            const t = coverThumbPath(`scraped-events/shared/${HASH}.${ext}`)!;
            expect(isCoverThumbPath(t)).toBe(true);
        }
    });
});

describe('coverThumbUrl', () => {
    it('pekar på miniatyren bredvid omslaget i vår bucket', () => {
        expect(coverThumbUrl(`${BASE}scraped-events/shared/${HASH}.png`)).toBe(`${BASE}scraped-events/shared/${HASH}-t96.jpg`);
    });

    it('ger null när det inte finns någon miniatyr att visa', () => {
        expect(coverThumbUrl(null)).toBeNull();
        expect(coverThumbUrl(undefined)).toBeNull();
        expect(coverThumbUrl('')).toBeNull();
        expect(coverThumbUrl(`https://scontent.fbcdn.net/${HASH}.jpg`)).toBeNull();
        expect(coverThumbUrl(`https://storage.googleapis.com/annan-bucket/scraped-events/shared/${HASH}.jpg`)).toBeNull();
        expect(coverThumbUrl(`${BASE}scraped-events/shared/${HASH}.jpg?v=2`)).toBeNull();
        expect(coverThumbUrl(`${BASE}user-events/abc/${HASH}.jpg`)).toBeNull();
        expect(coverThumbUrl(`${BASE}scraped-events/shared/${HASH}-t96.jpg`)).toBeNull();
    });
});
