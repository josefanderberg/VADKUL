/**
 * Utkastet till en plats på kartan (#500), som köpsidan sparar i webbläsaren.
 * Platsvalet på kartan läser utseendet ur det, så att man flyttar runt sin
 * egen symbol (#506).
 */
import { HUS_FARG_FORST, lasHyrtHus, lasSkyltSymbol, type HusFarg, type SkyltSymbol } from '@vadkul/kontrakt';
import { lasBilder } from './husBilder';

export const SKYLT_UTKAST = 'vadkul-hus-utkast';
/** Bildens nyckel i husBilder. */
export const SKYLT_UTKAST_LOGGA = 'logga';

export interface SkyltLogga { url: string; fyll: boolean; ljus: boolean; fri: boolean }
export interface SkyltUtseende { namn: string; farg: HusFarg | null; logga: SkyltLogga | null; symbol: SkyltSymbol | null }

/** VADKULs moln (#507): exemplet på en egen bild för den som saknar profilbild (useExempelBild). Laddas aldrig upp. */
export const EXEMPEL_BILD = '/skyltloggor/exempel-egen-bild.png';
/** Bilden att visa: den egna, molnet när Egen bild är vald utan bild, annars ingen (namnet på skylten). */
export function visadLogga(logga: SkyltLogga | null, farg: HusFarg | null, fri: boolean, exempel = EXEMPEL_BILD): SkyltLogga | null {
    return logga ?? (fri && !farg ? { url: exempel, fyll: false, ljus: false, fri: true } : null);
}

/** Matsymbolen hör till skylten (Josef 30/12: "bara när man har en skylt"): ett hus och en egen bild står utan. */
export function visadSymbol(v: { symbol: SkyltSymbol | null; farg: HusFarg | null; fri: boolean }): SkyltSymbol | null {
    return v.farg || v.fri ? null : v.symbol;
}

/** Utseendet ur utkastet. Inget eller trasigt utkast ger köpsidans första hus. */
export function lasUtseende(json: string | null, logga: string | null): SkyltUtseende {
    let u: Record<string, unknown> = {};
    try {
        u = (JSON.parse(json ?? '{}') ?? {}) as Record<string, unknown>;
    } catch { /* trasigt: börja om */ }
    const hus = lasHyrtHus({ farg: u.farg });
    const farg = hus.ok ? hus.hus.farg : u.farg === null ? null : HUS_FARG_FORST;
    return {
        namn: typeof u.namn === 'string' ? u.namn : '',
        farg,
        symbol: visadSymbol({ symbol: lasSkyltSymbol(u.symbol), farg, fri: u.fri === true }),
        logga: visadLogga(logga ? { url: logga, fyll: u.fyll === true, ljus: u.ljus === true, fri: u.fri === true } : null, farg, u.fri === true),
    };
}
export function utkastetsUtseende(): SkyltUtseende {
    let json: string | null = null;
    try {
        json = sessionStorage.getItem(SKYLT_UTKAST);
    } catch { /* privat läge */ }
    return lasUtseende(json, lasBilder([SKYLT_UTKAST_LOGGA])[SKYLT_UTKAST_LOGGA] ?? null);
}
