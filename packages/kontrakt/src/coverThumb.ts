/**
 * OMSLAGENS MINIATYRER (#316, 1/12 2026) - var den lilla bilden ligger.
 *
 * Pipelinen lägger en 96x96 px mittbeskuren JPEG (q60, ~3 kB) bredvid varje
 * omslag i bucketen:
 *
 *   scraped-events/shared/<sha1>.png  ->  scraped-events/shared/<sha1>-t96.jpg
 *
 * Originalen är i snitt ~110 kB och räcker för eventkortet, men en bricka,
 * en sökpill-fyrkant eller en listrad visar 28-48 px. Miniatyren är ~35
 * gånger mindre, och bucketen går inte genom någon CDN: varje visning är
 * full egress.
 *
 * Bara omslag som pipelinen själv lagt i bucketen har en miniatyr (sha1-
 * namnet under scraped-events/). Allt annat (användarnas egna bilder,
 * externa adresser) ger null, och då visar klienten originalet. En miniatyr
 * kan också saknas en stund (ny bild före nattens ifyllnad), så klienten ska
 * falla tillbaka på originalet om den inte laddar.
 *
 * Kopia i apps/scraper/src/utils/coverThumb.ts (ts-node läser inte ESM-
 * paketet) - coverThumb.test.ts där håller dem lika.
 */

/** Kantlängden i px (kvadrat, mittbeskuren). */
export const COVER_THUMB_SIZE = 96;

/** Svansen som ersätter originalets filändelse. */
export const COVER_THUMB_SUFFIX = `-t${COVER_THUMB_SIZE}.jpg`;

/** Bucketen där pipelinen lägger omslagen. */
export const COVER_BUCKET = 'vadkul-f2cb2.firebasestorage.app';

const COVER_URL_PREFIX = `https://storage.googleapis.com/${COVER_BUCKET}/`;

/** Ett omslag som pipelinen lagt i bucketen: sha1-namn med bildändelse. */
const COVER_PATH_RE = /^(scraped-events\/(?:shared\/)?[0-9a-f]{40})\.(?:jpg|png|webp|gif|avif)$/;

/**
 * Miniatyrens sökväg i bucketen för ett omslags sökväg, t.ex.
 * "scraped-events/shared/<sha1>.png" -> "scraped-events/shared/<sha1>-t96.jpg".
 * null när sökvägen inte är ett omslag från pipelinen (då finns ingen miniatyr).
 */
export function coverThumbPath(path: string): string | null {
    const m = COVER_PATH_RE.exec(path);
    return m ? `${m[1]}${COVER_THUMB_SUFFIX}` : null;
}

/** Är sökvägen en miniatyr (och inte ett original)? */
export function isCoverThumbPath(path: string): boolean {
    return /^scraped-events\/(?:shared\/)?[0-9a-f]{40}-t\d+\.jpg$/.test(path);
}

/**
 * Miniatyrens adress för ett omslag, eller null när omslaget saknar
 * miniatyr (inte vår bucket, inte pipelinens namnform, frågetecken eller
 * fragment i adressen). null = visa originalet.
 */
export function coverThumbUrl(coverUrl: string | null | undefined): string | null {
    if (!coverUrl || !coverUrl.startsWith(COVER_URL_PREFIX)) return null;
    const thumb = coverThumbPath(coverUrl.slice(COVER_URL_PREFIX.length));
    return thumb ? COVER_URL_PREFIX + thumb : null;
}
