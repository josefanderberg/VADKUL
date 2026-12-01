/**
 * Klick på ett moln (#313, Josef 1/12: "kan du göra så att om man klickar på
 * ett moln så ska det försvinna"): molnet pyser bort - det sväller lite och
 * tonar ut - och håller sig borta tills molnen tonat bort helt inzoomat, som
 * knuffarna. Här finns träffen och pysets kurva; ritningen bor i
 * components/v2/v2MapClouds.
 *
 * Träffen räknas mot molnets PUFFAR (spritens cirklar), inte hela rutan - ett
 * klick i luckan bredvid ett moln ska göra det som ett klick på kartan alltid
 * gjort.
 */

/** Så länge pyset tar. */
export const CLOUD_POOF_MS = 480;
/** Så mycket molnet sväller medan det pyser bort. */
export const CLOUD_POOF_GROW = 0.22;
/** Puffarnas kant är nästan genomskinlig - bara kärnan räknas som molnet. */
export const CLOUD_HIT_CORE = 0.85;
/** Ett moln som knappt syns går inte att träffa (ritad täthet 0-1). */
export const CLOUD_HIT_MIN_ALPHA = 0.08;

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

/**
 * Molnets utseende medan det pyser bort, `t` 0-1: `alpha` multipliceras på
 * tätheten, `scale` på storleken. Svällningen är snabb i början och mjuk mot
 * slutet; tätheten går mjukt ner till noll.
 */
export function poofLook(t: number): { alpha: number; scale: number } {
    const p = Number.isFinite(t) ? clamp01(t) : 1;
    const grow = 1 - Math.pow(1 - p, 3);
    const fade = p * p * (3 - 2 * p);
    return { alpha: 1 - fade, scale: 1 + CLOUD_POOF_GROW * grow };
}

/** Där en sprite är ritad på skärmen (px), och om den är spegelvänd. */
export interface CloudStamp {
    x: number;
    y: number;
    w: number;
    h: number;
    mirror: boolean;
}

/**
 * Träffar punkten (`px`, `py`) någon av puffarna i en sprite som är ritad i
 * `stamp`? Puffarna är (x, y, r) i spritens egna koordinater
 * (`spriteW` x `spriteH`); bara kärnan (`core` av radien) räknas.
 */
export function puffHit(
    puffs: ReadonlyArray<readonly [number, number, number]>,
    spriteW: number,
    spriteH: number,
    stamp: CloudStamp,
    px: number,
    py: number,
    core = CLOUD_HIT_CORE,
): boolean {
    if (!(stamp.w > 0) || !(stamp.h > 0) || !(spriteW > 0) || !(spriteH > 0)) return false;
    // Punkten i spritens koordinater (en spegelvänd sprite speglas tillbaka).
    let lx = ((px - stamp.x) / stamp.w) * spriteW;
    const ly = ((py - stamp.y) / stamp.h) * spriteH;
    if (stamp.mirror) lx = spriteW - lx;
    for (const [cx, cy, r] of puffs) {
        const rr = r * core;
        const dx = lx - cx;
        const dy = ly - cy;
        if (dx * dx + dy * dy <= rr * rr) return true;
    }
    return false;
}

/**
 * Det översta molnet under punkten: `regions` i ritordning (sist ritad =
 * överst), så sökningen går bakifrån. null = inget moln där.
 */
export function topCloudHit<R extends CloudStamp & { puffs: ReadonlyArray<readonly [number, number, number]> }>(
    regions: readonly R[],
    spriteW: number,
    spriteH: number,
    px: number,
    py: number,
): R | null {
    for (let i = regions.length - 1; i >= 0; i--) {
        const r = regions[i];
        if (puffHit(r.puffs, spriteW, spriteH, r, px, py)) return r;
    }
    return null;
}
