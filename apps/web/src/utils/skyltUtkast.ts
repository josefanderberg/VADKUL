/**
 * Utkastet till en plats på kartan (#500), som köpsidan sparar i webbläsaren.
 * Platsvalet på kartan läser utseendet ur det, så att man flyttar runt sin
 * egen symbol (#506).
 */
import { HUS_FARG_FORST, lasHyrtHus, type HusFarg } from '@vadkul/kontrakt';
import { lasBilder } from './husBilder';

export const SKYLT_UTKAST = 'vadkul-hus-utkast';
/** Bildens nyckel i husBilder. */
export const SKYLT_UTKAST_LOGGA = 'logga';

export interface SkyltLogga { url: string; fyll: boolean; ljus: boolean; fri: boolean }
export interface SkyltUtseende { namn: string; farg: HusFarg | null; logga: SkyltLogga | null }

/** Utseendet ur utkastet. Inget eller trasigt utkast ger köpsidans första hus. */
export function lasUtseende(json: string | null, logga: string | null): SkyltUtseende {
    let u: Record<string, unknown> = {};
    try {
        u = (JSON.parse(json ?? '{}') ?? {}) as Record<string, unknown>;
    } catch { /* trasigt: börja om */ }
    const hus = lasHyrtHus({ farg: u.farg });
    return {
        namn: typeof u.namn === 'string' ? u.namn : '',
        farg: hus.ok ? hus.hus.farg : u.farg === null ? null : HUS_FARG_FORST,
        logga: logga ? { url: logga, fyll: u.fyll === true, ljus: u.ljus === true, fri: u.fri === true } : null,
    };
}
export function utkastetsUtseende(): SkyltUtseende {
    let json: string | null = null;
    try {
        json = sessionStorage.getItem(SKYLT_UTKAST);
    } catch { /* privat läge */ }
    return lasUtseende(json, lasBilder([SKYLT_UTKAST_LOGGA])[SKYLT_UTKAST_LOGGA] ?? null);
}
