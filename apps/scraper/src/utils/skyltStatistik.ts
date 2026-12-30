/**
 * Raderna i npm run skyltstatistik (#502). Dokumenten skrivs av webbens
 * /api/stats/skylt. Ren modul.
 */
export const SKYLT_STATISTIK_COLLECTION = 'skyltStatistik';

export interface SkyltStatistikRad { namn: string; oppnad: number; vidare: number; vecka: number }

const tal = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);

/** Mest öppnad först. `vecka` = öppningar från och med `fran` (ÅÅÅÅ-MM-DD). */
export function skyltStatistikRader(poster: readonly Record<string, unknown>[], fran: string): SkyltStatistikRad[] {
    return poster.map(p => ({
        namn: typeof p.namn === 'string' ? p.namn : 'Okänd',
        oppnad: tal(p.oppnad),
        vidare: tal(p.vidare),
        vecka: Object.entries((p.dagar ?? {}) as Record<string, { oppnad?: unknown }>)
            .filter(([dag]) => dag >= fran)
            .reduce((summa, [, d]) => summa + tal(d?.oppnad), 0),
    })).sort((a, b) => b.oppnad - a.oppnad || b.vidare - a.vidare);
}
