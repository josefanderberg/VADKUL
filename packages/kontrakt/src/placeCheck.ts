/**
 * Platskollen i skapa-flödet (#326): står nålen där platstexten säger?
 *
 * BAKGRUND (#325, 1/12 2026): i skapa-formuläret sätts platstexten och nålen
 * var för sig. Nålen hamnar där kartan står när man trycker på plusset, och
 * flyttas bara om man själv gör "Ändra plats på kartan". En arrangör skrev
 * "Torggatan 1 Smålandsstenar" men nålen blev kvar i Huddinge, 35 mil fel, och
 * eventet syntes inte för någon i Smålandsstenar.
 *
 * KOLLEN: platstexten slås upp i Photon (OSM-data, byggt för sök från
 * webbläsare, ingen nyckel) med nålen som bias. Varning ges bara när texten
 * NÄMNER EN ORT och alla träffar i den orten ligger långt från nålen:
 *
 *  - "Torggatan 1 Smålandsstenar" ger också Torggatan i Stockholm nära nålen.
 *    Ren avståndskoll mot närmaste träff hade alltså friat felet. Därför räknas
 *    bara träffar vars ort står i texten.
 *  - Text utan ortnamn ("Vasaparken", "Kyrkan", "Hemma hos mig") ger aldrig
 *    varning: Photon hittar då något med samma namn någon annanstans i landet,
 *    och det säger inget om var eventet är.
 *
 * Varningen blockerar inget. Den visar hur långt bort nålen står och erbjuder
 * att flytta nålen till träffen.
 *
 * DELAS AV WEBBEN OCH APPEN. Ren modul: hämtningen gör klienten själv
 * (fetch med timeout), här finns URL:en, tolkningen av svaret och beslutet.
 */

/** Längre än så här från nålen = fel plats. Grannorter 10-15 km bort ska klara sig. */
export const PLACE_MISMATCH_KM = 20;

/** Kortare platstext än så här slås inte upp. */
export const PLACE_CHECK_MIN_CHARS = 4;

/** Väntetid efter sista tangenttrycket innan uppslaget görs. */
export const PLACE_CHECK_DEBOUNCE_MS = 800;

/** Så många träffar begärs. Fler ger nålens närområde chansen att synas. */
const PHOTON_LIMIT = 8;

/** Norden ungefär (minLng, minLat, maxLng, maxLat): inga Paris i Frankrike. */
const PHOTON_BBOX = '10.0,54.9,24.3,69.2';

export interface PlaceHit {
    lat: number;
    lng: number;
    /** Orten träffen ligger i, utan " kommun" (eller orten själv). */
    places: string[];
}

/**
 * place-värden som är orter. "Kyrkan" finns som place=locality, islet och
 * city_block runt om i landet: räknades de hade texten "Kyrkan" gett varning.
 */
const SETTLEMENTS: ReadonlySet<string> = new Set(['city', 'town', 'village', 'hamlet', 'suburb']);

export interface PlaceMismatch {
    /** Träffen nålen kan flyttas till. */
    lat: number;
    lng: number;
    /** Orten i texten, så som den står i OSM ("Smålandsstenar"). */
    town: string;
    /** Avståndet från nålen till träffen. */
    distanceKm: number;
}

/** Platstexten som ska slås upp, eller null om den är för kort. */
export function placeCheckQuery(text: string | null | undefined): string | null {
    const q = (text ?? '').replace(/\s+/g, ' ').trim();
    return q.length >= PLACE_CHECK_MIN_CHARS ? q : null;
}

export function photonSearchUrl(query: string, lat: number, lng: number): string {
    const params = [
        `q=${encodeURIComponent(query)}`,
        `lat=${lat.toFixed(5)}`,
        `lon=${lng.toFixed(5)}`,
        `limit=${PHOTON_LIMIT}`,
        `bbox=${PHOTON_BBOX}`,
    ];
    return `https://photon.komoot.io/api/?${params.join('&')}`;
}

const cleanPlace = (s: unknown): string | null => {
    if (typeof s !== 'string') return null;
    const t = s.replace(/\s+kommun$/i, '').trim();
    return t || null;
};

/** Photons GeoJSON till träffar. Allt som inte går att läsa hoppas över. */
export function parsePhotonHits(json: unknown): PlaceHit[] {
    const features = (json as { features?: unknown })?.features;
    if (!Array.isArray(features)) return [];
    const hits: PlaceHit[] = [];
    for (const f of features) {
        const coords = (f as { geometry?: { coordinates?: unknown } })?.geometry?.coordinates;
        if (!Array.isArray(coords) || coords.length < 2) continue;
        const [lng, lat] = coords;
        if (typeof lat !== 'number' || typeof lng !== 'number' || !isFinite(lat) || !isFinite(lng)) continue;
        const p = ((f as { properties?: Record<string, unknown> }).properties ?? {});
        // Bara ORTEN räknas, inte stadsdel eller område: "Vasaparken" i
        // Göteborg gav annars varning, eftersom ett område i Linköping heter
        // Vasaparken och då "nämndes" i texten.
        const places = [p.city]
            // En ort som träff ("Smålandsstenar" som place=village) saknar
            // city: då är namnet självt orten.
            .concat(p.osm_key === 'place' && SETTLEMENTS.has(String(p.osm_value)) ? [p.name] : [])
            .map(cleanPlace)
            .filter((s): s is string => !!s);
        hits.push({ lat, lng, places: [...new Set(places)] });
    }
    return hits;
}

const R = 6371;
const rad = (d: number) => (d * Math.PI) / 180;

function distanceKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
    const dLat = rad(lat2 - lat1), dLng = rad(lng2 - lng1);
    const a = Math.sin(dLat / 2) ** 2 +
        Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLng / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(a));
}

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Står `place` som eget ord i texten? Egen ordgräns som tål åäö: JS \b räknar
 * å/ä/ö som icke-bokstäver, och "Stockholm" får inte matcha i
 * "Stockholmsvägen". Ingen \p{L}, så att samma kod går i appens Hermes.
 */
export function mentionsPlace(text: string, place: string): boolean {
    if (!place) return false;
    const w = 'a-zåäöæøéèüA-ZÅÄÖÆØÉÈÜ0-9';
    return new RegExp(`(^|[^${w}])${escapeRegex(place)}($|[^${w}])`, 'i').test(text);
}

/**
 * Varningen, eller null när nålen kan stå där den står.
 *
 * Bara träffar vars ort nämns i texten räknas. Ligger någon av dem inom
 * `maxKm` från nålen är allt i sin ordning. Annars pekar varningen på den
 * första av dem (Photons bästa), och orten är det längsta namnet som nämns.
 */
export function findPlaceMismatch(
    text: string,
    pin: { lat: number; lng: number },
    hits: readonly PlaceHit[],
    maxKm: number = PLACE_MISMATCH_KM,
): PlaceMismatch | null {
    const named = hits
        .map(h => ({ hit: h, towns: h.places.filter(p => mentionsPlace(text, p)) }))
        .filter(x => x.towns.length > 0);
    if (named.length === 0) return null;
    const dist = (h: PlaceHit) => distanceKm(pin.lat, pin.lng, h.lat, h.lng);
    if (named.some(x => dist(x.hit) <= maxKm)) return null;
    const best = named[0];
    const town = [...best.towns].sort((a, b) => b.length - a.length)[0];
    return { lat: best.hit.lat, lng: best.hit.lng, town, distanceKm: dist(best.hit) };
}

/** "35 mil" från 100 km och uppåt, annars "24 km". */
export function formatPinDistance(km: number): string {
    return km >= 100 ? `${Math.round(km / 10)} mil` : `${Math.round(km)} km`;
}
