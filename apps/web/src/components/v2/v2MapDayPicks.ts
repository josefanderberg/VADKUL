/**
 * DE BÄSTA I BILD ÖPPNAS PÅ ANDRA DAGAR ÄN IDAG (#393, ägarbeslut 8/12 kväll,
 * Josef: "Ja, gör det" på förslaget att öppna de bästa i kartans bild, inte
 * bara de populära, så att de kommande dagarna ger publicitet åt eventen i
 * varje ort).
 *
 * #389 öppnade bara 🔥-populära på andra dagar. Ribban (40 poäng) är absolut,
 * så storstäderna fick 10-80 bildbrickor per dag medan Växjö fick 0-4 och
 * Alvesta inga. Nu öppnas de populära OCH de högst rankade eventen inom
 * kartans synliga yta, upp till DAY_PICKS_MAX. Rangen är pipelinens poäng
 * (`rankScore`: `ps` för populära, `rs` för övriga med bild över golvet 20),
 * så de populära kommer först och räknas in i de fem: har rutan fem populära
 * tillkommer inget. SEDAN #449 ÄVEN IDAG (Josef 11/12: "det funkar ju inte nu
 * när man är på idag. bara om man är på imorgon och framt"): kartan räknar
 * urvalet för varje dag, och det som pågår eller börjar snart har kvar sin
 * relativa tid.
 *
 * `OpenOnDay` är det kartan skickar runt: false = bara snart-regeln
 * (förbakningen av grannperioderna), true = de populära (gamla anropet), en
 * mängd = de populära plus de valda id:na.
 */

export type OpenOnDay = boolean | ReadonlySet<string>;

/** Högst så många i bild får rangen att öppna dem (populära inräknade). */
export const DAY_PICKS_MAX = 5;

/** Populära i ett lager från före rangpoängen (#393) bär bara flaggan:
 *  räkna dem som precis på ribban, som helgtipset gör. */
const POP_FALLBACK_SCORE = 40;

export type DayPickEvent = {
    id: string;
    lat?: number | null;
    lng?: number | null;
    time?: Date | null;
    pop?: boolean;
    rankScore?: number;
};

export type ViewBox = { west: number; south: number; east: number; north: number };

/** Är eventet öppet på en annan dag än idag? Populära alltid, valda id:n också. */
export function isOpenOnDay(ev: { id?: string; pop?: boolean }, open: OpenOnDay): boolean {
    if (open === false) return false;
    if (ev.pop === true) return true;
    return open !== true && ev.id != null && open.has(ev.id);
}

/** Eventets rang, eller undefined när det inte rankas in alls. */
export function dayRankOf(ev: Pick<DayPickEvent, 'pop' | 'rankScore'>): number | undefined {
    if (typeof ev.rankScore === 'number' && Number.isFinite(ev.rankScore)) return ev.rankScore;
    return ev.pop === true ? POP_FALLBACK_SCORE : undefined;
}

function inBox(lat: number, lng: number, box: ViewBox): boolean {
    return lat >= box.south && lat <= box.north && lng >= box.west && lng <= box.east;
}

/**
 * Id:na för de högst rankade eventen inom rutan, högst `max`, bästa först.
 * Lika rang: tidigast först, sedan id (samma svar varje gång för samma data,
 * så urvalet inte hoppar mellan två lika bra event). Utan ruta (kartan har
 * inte mätt sig än) väljs inget. `skip` = passerade och bortsvepta.
 */
export function pickDayOpenIds(
    events: Iterable<DayPickEvent>,
    box: ViewBox | null,
    max = DAY_PICKS_MAX,
    skip: (ev: DayPickEvent) => boolean = () => false,
): string[] {
    if (!box || max <= 0) return [];
    const ranked: { id: string; rank: number; t: number }[] = [];
    const seen = new Set<string>();
    for (const ev of events) {
        if (seen.has(ev.id)) continue;
        const rank = dayRankOf(ev);
        if (rank === undefined) continue;
        if (typeof ev.lat !== 'number' || typeof ev.lng !== 'number') continue;
        if (!inBox(ev.lat, ev.lng, box) || skip(ev)) continue;
        seen.add(ev.id);
        ranked.push({ id: ev.id, rank, t: ev.time ? ev.time.getTime() : Number.POSITIVE_INFINITY });
    }
    ranked.sort((a, b) => b.rank - a.rank || a.t - b.t || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    return ranked.slice(0, max).map(r => r.id);
}
