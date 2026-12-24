/** Firebase kräver en inloggning nyare än fem minuter för att radera ett
 *  konto. En halv minuts marginal, så raderingen hinner fram. */
export const FARSK_INLOGGNING_MS = 4.5 * 60 * 1000;

/** authTime = ID-tokenens inloggningstid. Går den inte att tolka: inte färsk. */
export function inloggningFarsk(authTime: string | undefined, now: number): boolean {
    const t = Date.parse(authTime ?? '');
    return Number.isFinite(t) && now - t < FARSK_INLOGGNING_MS;
}
