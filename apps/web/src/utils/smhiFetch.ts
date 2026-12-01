/**
 * Webbens hämtning från SMHI:s öppna API (#323) - dagchipets punktprognos
 * (hooks/useCityWeather) och molnens rutnät (hooks/useCloudCover). Appens
 * motsvarighet är vadkul-app/src/api/smhi.ts, med samma regler:
 *
 * - 404 = SMHI har ingen data för platsen eller tiden: null, och laddaren i
 *   kontraktet minns det en halvtimme.
 * - Allt annat som inte är ok (500 när SMHI är överlastat, hastighetsspärren
 *   406) och nätfel kastar, så att laddaren försöker igen efter en minut.
 *   Förut räknades varje felsvar som "orten saknas", och när SMHI svarade 500
 *   den 1/12 2026 kom vädret inte tillbaka förrän en halvtimme efter att SMHI
 *   var uppe igen.
 * - Tidsgräns: webbläsarens fetch har ingen egen. När SMHI hängde 1/12 tog
 *   ett svar över två minuter, och så länge stod dagchipet med en tom,
 *   osynlig platshållare. Nu ges hämtningen upp efter SMHI_TIMEOUT_MS.
 */

/** Så länge får SMHI på sig, svaret inräknat (samma som appen). */
export const SMHI_TIMEOUT_MS = 15_000;

/** Svarets JSON, null när SMHI saknar data (404). Kastar vid serverfel, nätfel och tidsgräns. */
export async function fetchSmhiJson(url: string): Promise<unknown> {
    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), SMHI_TIMEOUT_MS);
    try {
        const res = await fetch(url, { signal: abort.signal });
        if (res.ok) return await res.json();
        if (res.status === 404) return null;
        throw new Error(`SMHI svarade ${res.status}`);
    } finally {
        clearTimeout(timer);
    }
}
