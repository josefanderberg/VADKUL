/**
 * Glitter över event som öppnats idag (#318, Josef 1/12: "kan vi ha de event
 * som öppnats av flera idag. att de kan ha lite sånt över sig", och om
 * tröskeln: "bara de som är öppna. men så att det blir iaf några som
 * glittrar. så det blir ingen större extrakostnad").
 *
 * Flödet:
 *  1. Kortöppningen räknas redan i eventStats/{slug} (recordEventView, en gång
 *     per event och besök). Samma skrivning bär nu också dagens hink
 *     `viewsByDay.<dag>`, så räkningen kostar ingen extra skrivning.
 *  2. /api/events/hett frågar efter dagens mest öppnade (och fyller på med
 *     gårdagens, så det glittrar även tidigt på morgonen). CDN-cachat: Firestore
 *     läses några gånger i timmen totalt, oavsett antal besökare.
 *  3. Kartan glittrar runt de mest öppnade i bild (v2MapGlitter), högst
 *     HOT_GLITTER_MAX_IN_VIEW åt gången.
 *
 * Ren logik här - inget nät, ingen karta - så den kan testas.
 */

/** Så många event svarar routen med (rangordnade). Taket håller läsningarna
 *  nere: högst så här många dokument per fråga och CDN-miss. */
export const HOT_TODAY_MAX = 100;

/** Högst så här många glittrande brickor i bild samtidigt - de mest öppnade. */
export const HOT_GLITTER_MAX_IN_VIEW = 8;

/** Webbläsaren hämtar listan så här ofta medan kartan är öppen. */
export const HOT_TODAY_POLL_MS = 10 * 60_000;

/** Fältet i eventStats som bär dagshinkarna: viewsByDay.<ÅÅÅÅ-MM-DD>. */
export const VIEWS_BY_DAY_FIELD = 'viewsByDay';

const STOCKHOLM_DAY = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Europe/Stockholm', year: 'numeric', month: '2-digit', day: '2-digit',
});

/**
 * Dagen i svensk tid som 'ÅÅÅÅ-MM-DD'. Svensk tid och inte UTC, så att
 * "idag" byter vid midnatt här - en kvällsöppning kl 00:30 hör till nästa dag.
 */
export function stockholmDay(at: Date): string {
    const parts = STOCKHOLM_DAY.formatToParts(at);
    const get = (type: string) => parts.find(p => p.type === type)?.value ?? '';
    return `${get('year')}-${get('month')}-${get('day')}`;
}

/** Dagen före 'ÅÅÅÅ-MM-DD' (kalenderdag, så sommartiden spelar ingen roll). */
export function previousDay(day: string): string {
    const [y, m, d] = day.split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, d - 1)).toISOString().slice(0, 10);
}

export interface HotRow { eventId: unknown; views: unknown }

function sortedIds(rows: readonly HotRow[]): string[] {
    return rows
        .filter((r): r is { eventId: string; views: number } =>
            typeof r.eventId === 'string' && r.eventId !== ''
            && typeof r.views === 'number' && r.views >= 1)
        .map((r, i) => ({ id: r.eventId, views: r.views, i }))
        // Flest öppningar först; lika många behåller frågans ordning.
        .sort((a, b) => b.views - a.views || a.i - b.i)
        .map(r => r.id);
}

/**
 * Rangordna: dagens öppnade först (flest överst), sedan gårdagens som inte
 * redan är med - så det alltid finns några att glittra, även strax efter
 * midnatt. Varje event en gång, högst `max`.
 */
export function rankHotEvents(today: readonly HotRow[], yesterday: readonly HotRow[], max = HOT_TODAY_MAX): string[] {
    const out: string[] = [];
    const seen = new Set<string>();
    for (const id of [...sortedIds(today), ...sortedIds(yesterday)]) {
        if (out.length >= max) break;
        if (seen.has(id)) continue;
        seen.add(id);
        out.push(id);
    }
    return out;
}

/** En glittrande bricka: gruppens nyckel i brick-lagret och var den står. */
export interface GlitterTarget {
    key: string;
    lng: number;
    lat: number;
    /** Nedtonad av emoji-raden (brickans `dim`) - glittret följer med. */
    dim: boolean;
}

export interface GlitterFeature {
    geometry: { coordinates: number[] };
    properties: { key: string; past: boolean; dim: boolean };
}

/**
 * Vilka brickor som glittrar, mest öppnade först. En grupp glittrar om något
 * av dess event som inte har varit finns i listan; den räknas på sitt bäst
 * placerade event. Den valda gruppen hoppas över (den är en egen, dubbelt så
 * stor DOM-bricka), liksom passerade grupper och önskningar.
 */
export function hotGlitterTargets<E extends { id: string }>(
    features: readonly GlitterFeature[],
    groups: ReadonlyMap<string, readonly E[]>,
    hotIds: readonly string[] | null,
    selectedId: string | null | undefined,
    isLive: (e: E) => boolean,
): GlitterTarget[] {
    if (!hotIds || hotIds.length === 0) return [];
    const rank = new Map<string, number>();
    hotIds.forEach((id, i) => { if (!rank.has(id)) rank.set(id, i); });
    const hits: { target: GlitterTarget; rank: number }[] = [];
    for (const f of features) {
        const { key, past, dim } = f.properties;
        if (past || key.startsWith('wish:')) continue;
        const group = groups.get(key);
        if (!group || group.length === 0) continue;
        if (selectedId != null && group.some(e => e.id === selectedId)) continue;
        let best = Infinity;
        for (const e of group) {
            const r = rank.get(e.id);
            if (r != null && r < best && isLive(e)) best = r;
        }
        if (best === Infinity) continue;
        const [lng, lat] = f.geometry.coordinates;
        hits.push({ target: { key, lng, lat, dim }, rank: best });
    }
    return hits.sort((a, b) => a.rank - b.rank).map(h => h.target);
}
