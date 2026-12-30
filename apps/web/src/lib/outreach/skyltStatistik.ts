// lib/outreach/skyltStatistik.ts
//
// Hur många som öppnar varje skylt och hus på kartan, och hur många som går
// vidare (#502, Josef 30/12: "så jag ser hur många som klickar på objekt även
// den skyltarna som visas i början"). Ett dokument per objekt i
// skyltStatistik/{skyltId}: { namn, oppnad, vidare, dagar.<dag>.{oppnad, vidare} }.
// Kollektionen har ingen regel i firestore.rules och är därmed stängd för
// klienter. INTERN statistik: läses med npm run skyltstatistik (apps/scraper).

import { egenSkyltId, HUSSKYLT_PLATSER, PROVHUS, SKYLT_NIVA_INFO, skyltNyckel } from '@vadkul/kontrakt';

export const SKYLT_STATISTIK_COLLECTION = 'skyltStatistik';

/** oppnad = kortet öppnades på kartan, vidare = knappen till sidan eller köpet. */
export const SKYLT_HANDELSER = ['oppnad', 'vidare'] as const;
export type SkyltHandelse = typeof SKYLT_HANDELSER[number];

/** Våra egna skyltar ("Vill du synas på kartan?") och exempelhuset, med namn som går att skilja åt. */
const VARA_EGNA = new Map<string, string>([
    ...HUSSKYLT_PLATSER.map(p => [egenSkyltId(p.nr) as string, `Vår skylt i ${p.stad}, ${SKYLT_NIVA_INFO[p.niva].namn}`] as const),
    [PROVHUS.skyltId, 'Exempelhuset i Växjö'],
]);
export function vartEgetNamn(skyltId: string): string | null {
    return VARA_EGNA.get(skyltId) ?? null;
}

/** Kroppen från kartan, eller null när den inte går att räkna. */
export function lasSkyltHandelse(raw: unknown): { skyltId: string; vad: SkyltHandelse } | null {
    const r = (raw ?? {}) as Record<string, unknown>;
    const skyltId = typeof r.id === 'string' ? skyltNyckel(r.id) : null;
    const vad = SKYLT_HANDELSER.find(h => h === r.vad);
    return skyltId && vad ? { skyltId, vad } : null;
}
