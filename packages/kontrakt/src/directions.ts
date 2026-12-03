/**
 * Vägbeskrivning till eventets plats (#306, Josef 30/11 2026: "en knapp ...
 * att man ska öppna i en karta så man kan få vägbeskrivning dit ... Dock inte
 * de som är placerade centralt i en stad där vi inte har exakta positioner").
 *
 * DELAS AV WEBBEN OCH APPEN: eventkortet, skyltrutan och stadssidornas kort på
 * webben (shim apps/web/src/utils/directions.ts), EventKort och SkyltRuta i
 * appen. Länken är en vanlig https-länk, så den fungerar likadant överallt:
 *
 *  - Apple (iPhone, iPad): maps.apple.com öppnar Apple Kartor med
 *    vägbeskrivning dit (universell länk, ingen app-specifik schema-URL).
 *  - Mac-datorn (#336): Apple Kartors platskort, nålen med platsens namn.
 *    Datorn har ingen GPS, så en vägbeskrivning utan startpunkt visar Apple
 *    Kartors gissning ur internetuppkopplingen (Josef i Växjö fick Malmö)
 *    tills man väljer var man är. Platskortet visar rätt ställe direkt och
 *    har vägbeskrivningen ett klick bort.
 *  - Övriga (Android, Windows, Linux): Google Maps dir-API:t öppnar Google
 *    Maps-appen när den finns, annars Google Maps i webbläsaren.
 *
 * Positionen är ungefärlig när pipelinen bara hittade en mittpunkt
 * (geoPrecision 'stad-centroid' eller 'ort-centroid', se scraperns
 * sqliteHelper). Aggregatet bär det som `approxGeo`, Firestore-dokumenten som
 * `geoPrecision`. Då visas ingen knapp: en vägbeskrivning till torget är
 * värre än ingen. Okänd precision (äldre geokodningar, användarskapade event
 * med egen nål) räknas som exakt.
 *
 * Ren modul: inga webbläsar- eller RN-API:er, plattformen skickas in.
 */

export type DirectionsProvider = 'apple' | 'google';

/** geoPrecision-värden där koordinaten bara är en mittpunkt, inte platsen. */
export const APPROX_GEO_PRECISIONS: readonly string[] = ['stad-centroid', 'ort-centroid'];

export function isApproxGeoPrecision(geoPrecision: string | null | undefined): boolean {
    return !!geoPrecision && APPROX_GEO_PRECISIONS.includes(geoPrecision);
}

export interface DirectionsTarget {
    lat: number;
    lng: number;
    /** Aggregatets flagga: koordinaten är en mittpunkt. */
    approxGeo?: boolean;
    /** Firestore-dokumentets kvalitetsmärkning (appen läser den direkt). */
    geoPrecision?: string | null;
    /** Platsens namn på nålen när Mac-datorn får platskortet (#336). */
    name?: string | null;
}

function validCoord(lat: unknown, lng: unknown): lat is number {
    return typeof lat === 'number' && typeof lng === 'number'
        && Number.isFinite(lat) && Number.isFinite(lng)
        && Math.abs(lat) <= 90 && Math.abs(lng) <= 180
        // 0,0 = "ingen position" i pipelinen (ogeokodade rader).
        && !(lat === 0 && lng === 0);
}

/** Ska knappen visas? Bara när vi har en riktig koordinat som pekar på platsen. */
export function hasExactPosition(target: DirectionsTarget | null | undefined): boolean {
    if (!target) return false;
    if (!validCoord(target.lat, target.lng)) return false;
    if (target.approxGeo) return false;
    if (isApproxGeoPrecision(target.geoPrecision)) return false;
    return true;
}

/** Sex decimaler = ~10 cm, mer än nog och håller länken kort. */
function coord(n: number): string {
    return String(Math.round(n * 1e6) / 1e6);
}

/** Länken som öppnar vägbeskrivningen. Förutsätter hasExactPosition. */
export function directionsUrl(target: { lat: number; lng: number }, provider: DirectionsProvider): string {
    const dest = `${coord(target.lat)},${coord(target.lng)}`;
    if (provider === 'apple') return `https://maps.apple.com/?daddr=${dest}`;
    return `https://www.google.com/maps/dir/?api=1&destination=${dest}`;
}

/** Längre namn kortas, så länken håller sig kort. */
const PLACE_NAME_MAX = 80;

/**
 * Apple Kartors platskort (#336): nålen på koordinaten med namnet i kortet.
 * Apples "unified Maps URLs" (macOS 15.4+, iOS 18.4+):
 * /place?coordinate=lat,lng&name=... Utan namn står bara nålen där.
 */
export function applePlaceUrl(target: { lat: number; lng: number }, name?: string | null): string {
    const url = `https://maps.apple.com/place?coordinate=${coord(target.lat)},${coord(target.lng)}`;
    const namn = (name ?? '').replace(/\s+/g, ' ').trim().slice(0, PLACE_NAME_MAX).trim();
    return namn ? `${url}&name=${encodeURIComponent(namn)}` : url;
}

/**
 * En Mac-dator, inte en telefon eller platta? User agent säger Mac och
 * skärmen saknar pekpunkter. iPadOS Safari utger sig för att vara en Mac
 * men har pekpunkter (navigator.maxTouchPoints 5), en Mac har 0.
 */
export function isMacComputer(userAgent: string | null | undefined, maxTouchPoints: number | null | undefined): boolean {
    const ua = userAgent ?? '';
    // iPhone-agenten innehåller "like Mac OS X", så telefonerna sållas först.
    if (/iPhone|iPad|iPod|Android/i.test(ua)) return false;
    if (!/Macintosh|Mac OS X/i.test(ua)) return false;
    return !(typeof maxTouchPoints === 'number' && maxTouchPoints > 1);
}

/**
 * Webbens länk för just den här webbläsaren: Mac-datorn får Apple Kartors
 * platskort (#336), iPhone och iPad vägbeskrivningen i Apple Kartor, övriga
 * vägbeskrivningen i Google Maps. Förutsätter hasExactPosition.
 */
export function browserDirectionsUrl(
    target: { lat: number; lng: number; name?: string | null },
    userAgent: string | null | undefined,
    maxTouchPoints: number | null | undefined,
): string {
    const provider = directionsProviderForUserAgent(userAgent);
    if (provider === 'apple' && isMacComputer(userAgent, maxTouchPoints)) return applePlaceUrl(target, target.name);
    return directionsUrl(target, provider);
}

/**
 * Vilken kartapp webben ska öppna, ur user agent. iPhone, iPad (även iPadOS
 * som utger sig för att vara en Mac) och Mac får Apple Kartor, allt annat
 * Google Maps.
 */
export function directionsProviderForUserAgent(userAgent: string | null | undefined): DirectionsProvider {
    const ua = userAgent ?? '';
    if (/Android/i.test(ua)) return 'google';
    if (/iPhone|iPad|iPod|Macintosh|Mac OS X/i.test(ua)) return 'apple';
    return 'google';
}

/** Appens val: iOS får Apple Kartor, Android Google Maps. */
export function directionsProviderForOs(os: string): DirectionsProvider {
    return os === 'ios' || os === 'macos' ? 'apple' : 'google';
}
