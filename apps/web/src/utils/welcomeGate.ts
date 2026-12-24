/**
 * Välkomstrutan visas EN GÅNG per webbläsare (ägarbeslut 24/12 2026, Josef:
 * "Det räcker att den visas en gång. Den dyker upp för ofta just nu"). Den går
 * att öppna igen via Om VADKUL i profilen och inloggningsrutan.
 *
 * Ersätter "alltid för utloggade vid ny navigering" och 30-minutersregeln
 * (8/10). En omladdning mitt i ett besök visar den inte heller längre.
 */
export const WELCOME_SEEN_KEY = 'vadkul_valkomst_visad';

/** Har rutan inte visats än? Går lagringen inte att läsa (spärrad) visas den
 *  inte: vi kan inte minnas svaret, och då hade den kommit varje gång. */
export function shouldAutoShowWelcome(storage: Pick<Storage, 'getItem'> | null): boolean {
    try {
        return !!storage && storage.getItem(WELCOME_SEEN_KEY) === null;
    } catch {
        return false;
    }
}

/** window.localStorage kastar redan vid åtkomst när lagringen är spärrad. */
function lagring(): Storage | null {
    try { return window.localStorage; } catch { return null; }
}

export const readShouldAutoShowWelcome = (): boolean => shouldAutoShowWelcome(lagring());

/** Kom ihåg att rutan visats. Sätts när den ÖPPNAS, inte när den stängs: laddas
 *  sidan om medan den är uppe ska den inte komma en gång till. */
export function markWelcomeSeen(): void {
    try { lagring()?.setItem(WELCOME_SEEN_KEY, '1'); } catch { /* full lagring */ }
}
