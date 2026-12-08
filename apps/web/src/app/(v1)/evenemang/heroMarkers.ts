import { NO_TIME_PAST_HOUR } from '@/components/v2/v2MapBricka';

/**
 * heroMarkers.ts — vilka brickor stads-heron ritar för ett givet filter.
 *
 * Bruten ur CityMapHeroCanvas 20/9 när heron slutade rendera en MapLibre-
 * canvas. Kartbilden ÄR sedan dess bara de statiska OSM-kaklen, och brickorna
 * placeras som vanliga DOM-element ovanpå dem — heron har aldrig kunnat dras
 * eller zoomas, så en hel GL-motor (≈800 kB JS + stil-hämtning) betalade bara
 * för en bild vi redan hade.
 *
 * Positionerna (dx/dy) räknas på SERVERN i CityMapHero, i kakelrutnätets egen
 * skala. Den här modulen gör bara urvalet, och är därför ren och testbar.
 */

const HOUR_MS = 3_600_000;

/** Min-avstånd i px mellan två brickor + tak på antalet. */
export const MIN_DIST_PX = 40;
export const MAX_LIVE = 140;

/**
 * Hur många dagar framåt heron ALLTID ska ha data för (#398): veckan (idag +
 * 6 dagar, det längsta periodchipsen når) plus två dagars marginal. Sidan
 * byggs varje morgon, så en besökare efter midnatt, eller en dag när
 * morgonbygget uteblivit, har sin vecka en eller två dagar efter byggdagens.
 */
export const HERO_DATA_DAYS = 9;

/**
 * Tak på hur många event som serialiseras till heron (#398). Ersätter det
 * gamla taket "de 350 första i tidsordning", som i Stockholm och Göteborg tog
 * slut mitt i morgondagen: I helgen blev tom och Imorgon och I veckan visade
 * samma brickor. Med bara event inom kartbilden behöver Stockholm ~720 för
 * nio dagar (9/12 2026); taket ska sällan behöva bita inom dem.
 */
export const HERO_DATA_MAX = 900;

/** `n` dagnycklar framåt från `todayKey` ('YYYY-MM-DD'), idag först. Räknar
 *  på datumet självt (UTC-middag), så sommartidsbytet kan inte hoppa över
 *  eller dubbla en dag. REN. */
export function heroDataDays(todayKey: string, n: number = HERO_DATA_DAYS): string[] {
    const base = Date.parse(`${todayKey}T12:00:00Z`);
    if (!Number.isFinite(base)) return [];
    return Array.from({ length: n }, (_, i) => new Date(base + i * 86_400_000).toISOString().slice(0, 10));
}

/**
 * Vilka av stadens event som skickas med till heron (#398). `items` ska vara
 * tidssorterade och redan begränsade till kartbilden; ordningen bevaras,
 * eftersom pickHeroMarkers låter tidigast vinna.
 *
 *  - Ryms allt under taket: allt (småorterna, där Alla når veckor fram).
 *  - Annars: HELA horisonten (`horizon`, dagarna periodchipsen kan nå) och
 *    inget bortom den, där inget chip ändå når. Varje dag i veckan har alla
 *    sina event, så brickornas siffror (multibrickan) stämmer.
 *  - Ryms inte ens horisonten: varje horisontdag får en lika stor kvot (dagar
 *    under kvoten behåller allt), och en dag över kvoten glesas ut jämnt över
 *    dygnet, så kvällens event finns kvar när morgonens har varit.
 *
 * REN.
 */
export function selectHeroData<T extends { day: string }>(
    items: readonly T[],
    opts: { horizon: readonly string[]; max: number },
): T[] {
    const { max } = opts;
    if (items.length <= max) return items.slice();
    const horizon = new Set(opts.horizon);
    const inHorizon = items.filter(e => horizon.has(e.day));
    if (inHorizon.length <= max) return inHorizon;

    const byDay = new Map<string, T[]>();
    for (const e of inHorizon) {
        const g = byDay.get(e.day);
        if (g) g.push(e); else byDay.set(e.day, [e]);
    }
    // Största kvoten q där summan av min(dagens antal, q) ryms under taket.
    const counts = [...byDay.values()].map(g => g.length);
    const fits = (q: number) => counts.reduce((s, c) => s + Math.min(c, q), 0) <= max;
    let lo = 0;
    let hi = Math.max(...counts);
    while (lo < hi) {
        const mid = Math.ceil((lo + hi) / 2);
        if (fits(mid)) lo = mid; else hi = mid - 1;
    }
    const keep = new Set<T>();
    for (const g of byDay.values()) {
        if (g.length <= lo) { g.forEach(e => keep.add(e)); continue; }
        for (let i = 0; i < lo; i++) keep.add(g[Math.floor(((i + 0.5) * g.length) / lo)]);
    }
    return inHorizon.filter(e => keep.has(e));
}

/**
 * Ett event heron kan visa. `dx`/`dy` = pixel-offset från heronas mitt vid
 * hero-zoomen, färdigräknat på servern (samma projektion som kaklen).
 * `hex` i stället för färdig gradient-CSS: gradienten byggs i komponenten
 * (sparar ~30 kB HTML på stora städer). `day` = 'YYYY-MM-DD' (svensk tid).
 * `href` = stora kartan med eventet uppslaget (?event=).
 */
export type HeroLiveEvent = {
    id: string;
    href: string;
    /** Pixel-offset från heronas mitt — bildvägen (CityMapHeroMarkers). */
    dx: number;
    dy: number;
    /** Koordinaten — behövs bara av GL-reservvägen (CityMapHeroCanvas), som
     *  projicerar själv. Byggs av samma buildLiveEvents, så de kan aldrig
     *  peka på olika platser. */
    lat: number;
    lng: number;
    emoji: string;
    /** Titeln vid brickan (#267, 20/11), redan kapad på servern med stora
     *  kartans truncateLabel (18 tecken) så HTML:n inte sväller. */
    title: string;
    hex: string | null;
    t: number;
    hour: number | null;
    day: string;
    /** Kategorinyckeln — heron följer kategorichipsen precis som listan. */
    category: string;
    /** 🔥 Populär (pipelinens klassning) — heron följer 🔥-chippet (7/10,
     *  "inne på stadssidan ska ju de event man vill se visas"). Utelämnas
     *  när inte populär (mindre HTML). */
    pop?: boolean;
};

/** En placerad bricka: gruppens tidigaste event + hur många som delar platsen. */
/** `lastDay` = gruppens senaste dag ('YYYY-MM-DD') - styr hur många dagar
 *  stora kartan ska visa när man trycker på en multibricka (#273). */
export type HeroMarker = { e: HeroLiveEvent; count: number; lastDay: string };

/** Senaste dagen i en grupp (dagnycklarna sorterar som text). REN. */
export function lastDayOf(group: readonly { day: string }[]): string {
    return group.reduce((max, e) => (e.day > max ? e.day : max), group[0]?.day ?? '');
}

/** Flest dagar länken ber kartan visa (kartans eget tak för ?dagar=). */
export const HERO_RANGE_MAX_DAYS = 31;

/**
 * Länken en herobricka öppnar (#273, Josef 22/11: "om jag klickar på typ en
 * eventbricka som säger 41 ... så ska jag ju komma till hela veckan och visa
 * det multieventet. nu kommer jag till området men för idag").
 *
 * Brickans siffra räknar alla event på platsen i den valda PERIODEN, men
 * `href` öppnar bara det tidigaste eventet på dess egen dag. Spänner gruppen
 * över fler dagar än så bär länken därför med sig `dag=0&dagar=N` (idag till
 * och med gruppens sista dag), så stora kartan visar samma urval som brickan
 * räknade. En ensam bricka, eller en grupp på en enda dag, får länken orörd.
 * REN: `todayKey` = dagens dagnyckel i svensk tid.
 */
export function heroBrickHref(href: string, count: number, lastDay: string, todayKey: string): string {
    if (count < 2 || !lastDay || !todayKey || lastDay <= todayKey) return href;
    const dagar = Math.round((Date.parse(`${lastDay}T00:00:00Z`) - Date.parse(`${todayKey}T00:00:00Z`)) / 86_400_000) + 1;
    if (!Number.isFinite(dagar) || dagar < 2) return href;
    return `${href}${href.includes('?') ? '&' : '?'}dag=0&dagar=${Math.min(dagar, HERO_RANGE_MAX_DAYS)}`;
}

/**
 * Samma "har varit"-trappa som daglistan och stora kartan: med klockslag är
 * eventet passerat 1 h efter start; utan klockslag vid NO_TIME_PAST_HOUR sin
 * dag. Delas av alla ytor — uppfinn ingen egen gräns.
 */
export function isPastEv(e: { t: number; hour: number | null }, now: number): boolean {
    if (e.hour !== null) return e.t < now - HOUR_MS;
    return new Date(e.t).setHours(NO_TIME_PAST_HOUR, 0, 0, 0) <= now;
}

/**
 * Brickorna som ska ritas, i ritordning.
 *
 * Ordningen i `markers` är prioritetsordningen (servern skickar dem
 * tidigast-först). Tre steg, i tur och ordning:
 *  1. Filtrera bort passerade, event utanför dagurvalet och fel kategori.
 *  2. Gruppera per plats — flera event på samma koordinat blir EN bricka med
 *     en räknare, precis som stora kartans klumpar.
 *  3. Greedy gallring: en grupp hoppas över om den hamnar närmare än
 *     MIN_DIST_PX från en redan placerad bricka. Tidigast-först vinner.
 *
 * `dayKeys = null` betyder "alla dagar" (perioden Alla).
 */
export function pickHeroMarkers(
    markers: readonly HeroLiveEvent[],
    opts: {
        /** Dagnycklar urvalet tillåter, eller null för alla. */
        dayKeys: readonly string[] | null;
        /** Vald kategorinyckel, eller null för alla. */
        category: string | null;
        /** 🔥-chippet: bara pipelineklassade populära event (7/10). */
        popularOnly?: boolean;
        /** Klockan nu — styr "har varit". */
        now: number;
        maxLive?: number;
        minDistPx?: number;
    },
): HeroMarker[] {
    const { dayKeys, category, popularOnly = false, now } = opts;
    const maxLive = opts.maxLive ?? MAX_LIVE;
    const minDist = opts.minDistPx ?? MIN_DIST_PX;

    // 1 + 2: filtrera och gruppera per plats. Map bevarar insättningsordning,
    // så grupperna kommer i prioritetsordning och gruppens första event är
    // det tidigaste — det blir brickans ansikte.
    const byCoord = new Map<string, HeroLiveEvent[]>();
    for (const e of markers) {
        if (isPastEv(e, now)) continue;
        if (dayKeys && !dayKeys.includes(e.day)) continue;
        if (category !== null && e.category !== category) continue;
        if (popularOnly && e.pop !== true) continue;
        const k = `${e.dx},${e.dy}`;
        const g = byCoord.get(k);
        if (g) g.push(e); else byCoord.set(k, [e]);
    }

    // 3: greedy gallring i px.
    const out: HeroMarker[] = [];
    for (const group of byCoord.values()) {
        if (out.length >= maxLive) break;
        const rep = group[0];
        if (out.some(m => (m.e.dx - rep.dx) ** 2 + (m.e.dy - rep.dy) ** 2 < minDist ** 2)) continue;
        out.push({ e: rep, count: group.length, lastDay: lastDayOf(group) });
    }
    return out;
}
