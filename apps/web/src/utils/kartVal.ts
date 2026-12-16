/**
 * SHIM + enhetens lagring för kartvalet i profilen (#459). Reglerna bor i
 * @vadkul/kontrakt (packages/kontrakt/src/kartVal.ts), där hela bakgrunden
 * står. Sidan håller valet i hooks/useKartVal, kartan lägger skyltvalet på
 * lagren i components/v2/v2MapSkyltVal.
 */
import { KARTVAL_LAGRING, lasKartVal, type KartVal } from '@vadkul/kontrakt';

export {
    allaSkyltar, KARTVAL_FALT, KARTVAL_LAGRING, KARTVAL_STANDARD, lasKartVal, sammaKartVal, skyltarSomSyns,
    skyltFilterMedVal, vaxlaSkylt, type KartVal,
} from '@vadkul/kontrakt';

/** Enhetens sparade val, eller null när inget är sparat. */
export function lasEnhetensKartVal(): KartVal | null {
    if (typeof window === 'undefined') return null;
    try { return lasKartVal(window.localStorage.getItem(KARTVAL_LAGRING)); } catch { return null; }
}

export function sparaEnhetensKartVal(val: KartVal): void {
    if (typeof window === 'undefined') return;
    try { window.localStorage.setItem(KARTVAL_LAGRING, JSON.stringify(val)); } catch { /* privat läge - valet gäller besöket */ }
}
