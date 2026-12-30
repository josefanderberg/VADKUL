/**
 * SHIM + serverns del av loggskyltarna (#332, del av #232). Reglerna bor i
 * @vadkul/kontrakt (packages/kontrakt/src/loggskyltar.ts), där hela
 * bakgrunden står. Kartan ritar skyltarna i components/v2/v2MapLoggskyltar,
 * listan byggs av app/api/skyltar.
 */
import { loggskyltFranPost, medHusskyltar, type Loggskylt, type LoggskyltPost } from '@vadkul/kontrakt';

export {
    doljUnderLoggskyltar, lasLoggskyltar, LOGGA_MAPP, LOGGSKYLT_HIT, LOGGSKYLT_LAYER_ID, LOGGSKYLT_MIN_ZOOM,
    LOGGSKYLT_SOURCE_ID, LOGGSKYLT_SYMBOL_HOJD, LOGGSKYLT_VERKSAMHET_KIND, loggskyltBildId, loggskyltHarSymbol, loggskyltGeoJson, loggskyltIdFranBild, loggskyltLayer, LOGGSKYLTAR_PATH,
    LOGGSKYLT_LAYER_IDS, loggskyltLayers, husskyltNamn, husskyltText, medHusskyltar,
    SKYLT_LEVANDE_STATUSAR, SKYLT_PRENUMERATION_COLLECTION, type Loggskylt,
} from '@vadkul/kontrakt';

/** Fälten listan behöver ur posten (Firestore-frågans select). */
export const LOGGSKYLT_POST_FALT = [
    'skyltId', 'typ', 'namn', 'lat', 'lng', 'adress', 'sajt', 'logga', 'loggaLjus', 'loggaFyll', 'loggaFri', 'status', 'periodSlut', 'avslutas', 'niva',
    'husTillagg', 'hyrtHus', 'varor', 'varuBilder', 'varuFilmer',
] as const;

/** Firestores Timestamp (Admin SDK) som ms, strukturellt. */
function millis(v: unknown): number | null {
    const t = v as { toMillis?: () => number } | null | undefined;
    if (!t || typeof t.toMillis !== 'function') return null;
    const ms = t.toMillis();
    return Number.isFinite(ms) ? ms : null;
}

/**
 * Posterna (data ur Firestore) som listan kartan läser: bara de som syns nu,
 * sorterade på nyckeln så att svaret blir detsamma för samma data. Med
 * `husskyltar` läggs våra "Vill du synas här?"-skyltar till (#465) där ingen
 * tecknad skylt tagit platsen.
 */
export function loggskyltarFranPoster(poster: readonly Record<string, unknown>[], nuMs: number, husskyltar = false): Loggskylt[] {
    const ut: Loggskylt[] = [];
    for (const d of poster) {
        const post: LoggskyltPost = {
            ...d,
            status: typeof d.status === 'string' ? d.status : '',
            periodSlutMs: millis(d.periodSlut),
            avslutasMs: millis(d.avslutas),
        };
        const s = loggskyltFranPost(post, nuMs);
        if (s) ut.push(s);
    }
    const sorterad = ut.sort((a, b) => a.skyltId.localeCompare(b.skyltId));
    return husskyltar ? medHusskyltar(sorterad) : sorterad;
}
