import { BRICKA_IMG_S, BRICKA_SAT_DX, BRICKA_SAT_R, GL_ICON_SIZE_STOPS, PHOTO_BRICKA_SCALE, interpolateZoomStops } from './v2MapBricka';

/**
 * BILDBRICKOR SOM LIGGER PÅ VARANDRA SLÅS IHOP (#399, ägarbeslut 9/12, Josef:
 * "Jag vill att bollarna ska vara för de som ändå är på varandra. alltså
 * kombinera om det är fler som visar bild på kartan och vi är så utzoomade så
 * att de [krockar] ... Eller zooma in för att de ska delas upp i fler" och
 * "så vi inte ser 3 bilder med 4 texter, arrangör och tid, utan att koppla den
 * till bild eller symbol").
 *
 * Bildcirklarna (#383) och bildkarusellen (#392) gällde bara högar på SAMMA
 * plats (groupKeyOf, ~11 m). Nu slås också öppna bildbrickor från OLIKA
 * platser ihop när de täcker varandra på skärmen vid kartans zoom: den
 * viktigaste blir högens ledare (brickan står på dess plats), de andra
 * följer med i karusellen som cirklar, och bara den stora i mitten har text
 * under sig. Zoomar man in glider de isär och delas upp igen.
 *
 * Avståndet räknas i världspixlar vid zoomen (Web Mercator, 512 px-rutor som
 * MapLibre), inte på skärmen - då ändras högarna bara när man zoomar, aldrig
 * när man panorerar (kartans lutning hade annars flyttat gränsen).
 */

export type PhotoMergeCandidate = { key: string; lat: number; lng: number; rank: number };

/** Punkten i världspixlar vid `zoom` (MapLibres 512 px-rutor). */
export function worldPx(lat: number, lng: number, zoom: number): { x: number; y: number } {
    const size = 512 * Math.pow(2, zoom);
    const s = Math.max(-0.9999, Math.min(0.9999, Math.sin(lat * Math.PI / 180)));
    return {
        x: (lng + 180) / 360 * size,
        y: (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * size,
    };
}

/**
 * Hur nära (brickbildens logiska px, före icon-size och PHOTO_BRICKA_SCALE)
 * två bildbrickor får stå innan de slås ihop: kroppens halva diagonal plus
 * cirklarnas utsträckning. Närmare än så täcker en granne den sammanslagna
 * högens cirklar, och titlarna under dem trängs om samma plats.
 */
export const PHOTO_MERGE_RADIUS = Math.round(BRICKA_IMG_S * Math.SQRT2 / 2 + BRICKA_SAT_DX + BRICKA_SAT_R) - 8;

/** Sammanslagningsradien i skärm-px vid `zoom` (bildbrickans faktiska skala). */
export function photoMergeRadiusPx(zoom: number): number {
    return PHOTO_MERGE_RADIUS * interpolateZoomStops(GL_ICON_SIZE_STOPS, zoom) * PHOTO_BRICKA_SCALE;
}

/**
 * Högst så många bilder bläddrar en hög mellan. Utzoomat över en storstad kan
 * en hög samla dussintals populära - resten syns i "+N" och när man zoomar in.
 */
export const PHOTO_CAROUSEL_MAX = 12;

/**
 * Ledarens rang: fler öppna bilder i högen först, sedan 🔥-populära, sedan
 * pipelinens poäng. Lika rang avgörs av nyckeln, så samma läge alltid ger
 * samma högar.
 */
export function photoMergeRank(openCount: number, pop: boolean, rankScore?: number): number {
    const score = typeof rankScore === 'number' && Number.isFinite(rankScore) ? Math.max(0, Math.min(rankScore, 99_999)) : 0;
    return openCount * 1_000_000 + (pop ? 100_000 : 0) + score;
}

/**
 * Högarna vid `zoom`: ledarens nyckel -> de andra brickornas nycklar (i rang-
 * ordning). Bara högar med minst en granne kommer med. Girigt i rangordning:
 * varje bricka går med i den närmaste ledaren inom radien, annars blir den
 * själv ledare - så en hög aldrig sträcker sig längre än radien från ledaren.
 */
export function photoMergeClusters(
    cands: readonly PhotoMergeCandidate[],
    zoom: number,
    radiusPx: number = photoMergeRadiusPx(zoom),
): Map<string, string[]> {
    const order = [...cands].sort((a, b) => b.rank - a.rank || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
    const leaders: { key: string; x: number; y: number; members: string[] }[] = [];
    const r2 = radiusPx * radiusPx;
    for (const c of order) {
        if (!Number.isFinite(c.lat) || !Number.isFinite(c.lng)) continue;
        const p = worldPx(c.lat, c.lng, zoom);
        let best = -1;
        let bestD = Infinity;
        for (let i = 0; i < leaders.length; i++) {
            const dx = leaders[i].x - p.x;
            const dy = leaders[i].y - p.y;
            const d = dx * dx + dy * dy;
            if (d <= r2 && d < bestD) { best = i; bestD = d; }
        }
        if (best >= 0) leaders[best].members.push(c.key);
        else leaders.push({ key: c.key, x: p.x, y: p.y, members: [] });
    }
    const out = new Map<string, string[]>();
    for (const l of leaders) if (l.members.length) out.set(l.key, l.members);
    return out;
}

/**
 * Högarna som sträng, så kartan bygger om sina grupper bara när högarna
 * faktiskt ändras (inte vid varje zoomsteg). Nycklarna är "lat,lng" och bär
 * aldrig '>', '|' eller radbrytning.
 */
export function photoMergeKeyOf(clusters: ReadonlyMap<string, readonly string[]>): string {
    return [...clusters].map(([leader, members]) => `${leader}>${members.join('|')}`).join('\n');
}

export function parsePhotoMergeKey(key: string): Map<string, string[]> {
    const out = new Map<string, string[]>();
    if (!key) return out;
    for (const line of key.split('\n')) {
        const i = line.indexOf('>');
        if (i <= 0) continue;
        const members = line.slice(i + 1).split('|').filter(Boolean);
        if (members.length) out.set(line.slice(0, i), members);
    }
    return out;
}

/**
 * Grupperna med högarna sammanslagna: ledaren får sina egna event först och
 * sedan grannarnas (i rangordning), grannarnas egna poster försvinner.
 * Ordningen i övrigt behålls. Inga högar = samma Map tillbaka.
 */
export function applyPhotoMerge<T>(groups: Map<string, T[]>, clusters: ReadonlyMap<string, readonly string[]>): Map<string, T[]> {
    if (clusters.size === 0) return groups;
    const memberOf = new Set<string>();
    for (const [leader, members] of clusters) {
        if (!groups.has(leader)) continue;
        for (const m of members) if (m !== leader && groups.has(m)) memberOf.add(m);
    }
    if (memberOf.size === 0) return groups;
    const out = new Map<string, T[]>();
    for (const [key, group] of groups) {
        if (memberOf.has(key)) continue;
        const members = clusters.get(key);
        if (!members) { out.set(key, group); continue; }
        const merged = [...group];
        for (const m of members) if (memberOf.has(m)) merged.push(...groups.get(m)!);
        out.set(key, merged);
    }
    return out;
}
