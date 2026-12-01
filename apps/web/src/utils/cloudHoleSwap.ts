/**
 * MOLNHÅLETS BYTE (#309, ägarbeslut 1/12, Josef: "gör istället där man klickar
 * eller håller att de försvinner en och en snabbt på det förra stället och de
 * 10 närmsta där man är nu. så ploppar de upp 1 och en snabbt också").
 *
 * Hålet (#195) följer inte längre muspekaren. När man klickar eller håller på
 * ett nytt ställe byts brickorna i hålet i små steg: i varje steg släcks en av
 * förra hålets brickor och en av det nya hålets tänds. Förra hålets släcks
 * baklänges (den senast tända först), det nya tänds närmast först.
 *
 * Brickor som lyser ändå (seedet kring mitten, valt/sticky) ändras inte
 * synligt av bytet - de flyttas direkt så att stegen bara går åt det man ser.
 */

/** Tid mellan två steg (ms). Tio brickor = drygt en tredjedels sekund. */
export const CLOUD_HOLE_STEP_MS = 40;

export interface HoleSwapStep {
    /** Förra hålets bricka som släcks i steget. */
    remove: string | null;
    /** Nya hålets bricka som tänds i steget. */
    add: string | null;
}

export interface HoleSwapPlan {
    /** Läggs in i hålet direkt - brickan är tänd ändå. */
    immediateAdd: string[];
    /** Tas ur hålet direkt - brickan är tänd ändå. */
    immediateRemove: string[];
    /** Ett steg per tick. */
    steps: HoleSwapStep[];
}

/**
 * Planera bytet från brickorna som står i hålet nu (`shown`, i den ordning de
 * tändes) till det nya hålets (`next`, närmast först). `litAnyway` svarar ja
 * för brickor som lyser oavsett hålet.
 */
export function planHoleSwap(
    shown: readonly string[],
    next: readonly string[],
    litAnyway: (key: string) => boolean,
): HoleSwapPlan {
    const nextSet = new Set(next);
    const shownSet = new Set(shown);
    const immediateAdd: string[] = [];
    const immediateRemove: string[] = [];
    const leaving: string[] = [];
    const entering: string[] = [];
    for (let i = shown.length - 1; i >= 0; i--) {
        const k = shown[i];
        if (nextSet.has(k)) continue;
        if (litAnyway(k)) immediateRemove.push(k);
        else leaving.push(k);
    }
    for (const k of next) {
        if (shownSet.has(k)) continue;
        if (litAnyway(k)) immediateAdd.push(k);
        else entering.push(k);
    }
    const steps: HoleSwapStep[] = [];
    const n = Math.max(leaving.length, entering.length);
    for (let i = 0; i < n; i++) {
        steps.push({ remove: leaving[i] ?? null, add: entering[i] ?? null });
    }
    return { immediateAdd, immediateRemove, steps };
}

/** Samma nycklar i samma ordning? */
export function sameHoleKeys(a: readonly string[], b: readonly string[]): boolean {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
    return true;
}
