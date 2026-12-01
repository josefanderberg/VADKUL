/**
 * KOPIA av packages/kontrakt/src/coverThumb.ts (#316) - ts-node kan inte
 * läsa ESM-paketet. Var omslagens 96 px-miniatyrer ligger i bucketen:
 *
 *   scraped-events/shared/<sha1>.png  ->  scraped-events/shared/<sha1>-t96.jpg
 *
 * coverThumb.test.ts håller kopian lik originalet. Ändra i kontraktet först.
 */

export const COVER_THUMB_SIZE = 96;
export const COVER_THUMB_SUFFIX = `-t${COVER_THUMB_SIZE}.jpg`;
export const COVER_BUCKET = 'vadkul-f2cb2.firebasestorage.app';

const COVER_URL_PREFIX = `https://storage.googleapis.com/${COVER_BUCKET}/`;
const COVER_PATH_RE = /^(scraped-events\/(?:shared\/)?[0-9a-f]{40})\.(?:jpg|png|webp|gif|avif)$/;

export function coverThumbPath(path: string): string | null {
    const m = COVER_PATH_RE.exec(path);
    return m ? `${m[1]}${COVER_THUMB_SUFFIX}` : null;
}

export function isCoverThumbPath(path: string): boolean {
    return /^scraped-events\/(?:shared\/)?[0-9a-f]{40}-t\d+\.jpg$/.test(path);
}

export function coverThumbUrl(coverUrl: string | null | undefined): string | null {
    if (!coverUrl || !coverUrl.startsWith(COVER_URL_PREFIX)) return null;
    const thumb = coverThumbPath(coverUrl.slice(COVER_URL_PREFIX.length));
    return thumb ? COVER_URL_PREFIX + thumb : null;
}

/** Omslagets sökväg i bucketen ur dess publika adress, null om den inte är vår. */
export function coverPathFromUrl(coverUrl: string | null | undefined): string | null {
    if (!coverUrl || !coverUrl.startsWith(COVER_URL_PREFIX)) return null;
    return coverUrl.slice(COVER_URL_PREFIX.length);
}
