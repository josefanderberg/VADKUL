import { upsertKnownVenue, lookupVenueExact, lookupVenueSmart, lookupVenueNear, getAllKnownVenues, countKnownVenues, geocodeCacheGet, geocodeCacheSet, lookupTatortNear, lookupTownCentroid, isPlaceName, findTatortInText, venueTownConflict } from './sqliteHelper';
import { cleanLocationName } from './text';

// Växjö venue coordinates lookup table — källa för initial DB-seedning.
// Lägg inte till nya venues här; använd manage-venues.ts eller known_venues-tabellen direkt.
//
// 2026-10-02: tabellen var HANDSKRIVEN (juni) — gissade punkter klumpade runt
// Stortorget, 200 m–4 km fel (ägarrapport: domkyrkan/konserthuset/teatern).
// Allt som går att verifiera är nu OSM-objektets punkt (5 decimaler); rader
// med 4 decimaler är fortfarande ogranskade gissningar. Hovshaga Arena (okänd,
// 4 km fel) och Quality Hotel Ekoxen (ligger i Linköping!) är borttagna.
// oneoff-fix-vaxjo-handseed.ts synkar rättelserna till known_venues.
export const VAXJO_VENUES: Record<string, [number, number]> = {
    // ─── Sports & Entertainment ────────────────────────────────────────────────
    'Vida Arena': [56.87966, 14.77277],
    'Vida arena': [56.87966, 14.77277],
    'vida arena': [56.87966, 14.77277],
    'Fortnox Arena': [56.88230, 14.77604],
    'fortnox arena': [56.88230, 14.77604],
    'Myresjöhus Arena': [56.88009, 14.77684],
    'myresjöhus arena': [56.88009, 14.77684],
    'Visma Arena': [56.88009, 14.77684],
    'Campushallen': [56.8545, 14.8320],
    'campushallen': [56.8545, 14.8320],
    'Grönahuset': [56.8558, 14.8305],

    // ─── Culture & Music ────────────────────────────────────────────────────────
    'Växjö Konserthus': [56.88040, 14.80302],
    'Vaxjo Konserthus': [56.88040, 14.80302],
    'växjö konserthus': [56.88040, 14.80302],
    'Konserthuset': [56.88040, 14.80302],
    'konserthuset': [56.88040, 14.80302],
    'Konserthuset i Växjö': [56.88040, 14.80302],

    'Nygatan 6': [56.8796, 14.8061],
    'nygatan 6': [56.8796, 14.8061],

    'Växjö Teater': [56.87986, 14.80348],
    'Vaxjo Teater': [56.87986, 14.80348],
    'växjö teater': [56.87986, 14.80348],
    'Teatern': [56.87986, 14.80348],

    'Palladium Folkets Bio Växjö': [56.87881, 14.80675],
    'Palladium Växjö': [56.87881, 14.80675],
    'Palladium': [56.87881, 14.80675],
    'palladium': [56.87881, 14.80675],

    'IOGT Vattentorget': [56.87597, 14.81084],
    'iogt vattentorget': [56.87597, 14.81084],
    'Vattentorget': [56.87597, 14.81084],

    'Kulturhuset Prisma': [56.8783, 14.8050],
    'kulturhuset prisma': [56.8783, 14.8050],
    'Prisma': [56.8783, 14.8050],

    'Nöjesfabriken': [56.8810, 14.8145],
    'nöjesfabriken': [56.8810, 14.8145],

    'Filmstaden Växjö': [56.87889, 14.79793],
    'filmstaden': [56.87889, 14.79793],

    'Wasa Teater': [56.8789, 14.8067],

    // ─── University & Campus ────────────────────────────────────────────────────
    'Linnéuniversitetet': [56.8558, 14.8305],
    'Linneuniversitetet': [56.8558, 14.8305],
    'linnéuniversitetet': [56.8558, 14.8305],
    'Linnéuniversitetet, Växjö': [56.8558, 14.8305],
    'LNU Campus Växjö': [56.8558, 14.8305],
    'LNU': [56.8558, 14.8305],
    'Linnéuniversitetet Växjö': [56.8558, 14.8305],
    'Linnékåren': [56.8552, 14.8298],
    'linnékåren': [56.8552, 14.8298],
    'Kårhuset': [56.8552, 14.8298],
    'kårhuset': [56.8552, 14.8298],

    // ─── Parks & Outdoor ────────────────────────────────────────────────────────
    'Stadsparken': [56.8780, 14.8020],
    'stadsparken': [56.8780, 14.8020],
    'Linnéparken': [56.87656, 14.81273],
    'linnéparken': [56.87656, 14.81273],
    'Växjösjön': [56.8750, 14.8050],
    'Evedals badplats': [56.8600, 14.8500],
    'Kronobergsruinen': [56.8820, 14.8400],
    'Kronobergs slottsruin': [56.8820, 14.8400],

    // ─── City Centre & Squares ──────────────────────────────────────────────────
    'Stortorget': [56.87852, 14.80935],
    'stortorget': [56.87852, 14.80935],
    'Tegnérplatsen': [56.8792, 14.8085],
    'Rådhuset': [56.8790, 14.8082],
    'Rådhustorget': [56.8790, 14.8082],
    'Residenset': [56.87895, 14.80949],

    // ─── Restaurants & Cafés ────────────────────────────────────────────────────
    'PM & Vänner': [56.87900, 14.80410],
    'pm & vänner': [56.87900, 14.80410],
    'PM och Vänner': [56.87900, 14.80410],
    'Bishops Arms Växjö': [56.87771, 14.80904],
    'Bishops Arms': [56.87771, 14.80904],
    'bishops arms': [56.87771, 14.80904],
    'Kafé de Luxe': [56.87777, 14.80625],
    'Res Thai': [56.8798, 14.8072],
    'Södra Bar': [56.8780, 14.8070],

    // ─── Hotels ─────────────────────────────────────────────────────────────────
    'Elite Hotel Växjö': [56.8791, 14.8068],
    'Elite Hotel': [56.8791, 14.8068],
    'Clarion Collection Hotel Cardinal': [56.87854, 14.80525],
    'Hotel Cardinal': [56.87854, 14.80525],
    'Clarion Hotel Växjö': [56.8795, 14.8072],

    // ─── Shopping & Markets ──────────────────────────────────────────────────────
    'Grand Samarkand': [56.88521, 14.76620],
    'Samarkand': [56.88521, 14.76620],
    'samarkand': [56.88521, 14.76620],
    'Teleborgscentrum': [56.85214, 14.82091],

    // ─── Community & Libraries ──────────────────────────────────────────────────
    'Växjö Bibliotek': [56.88047, 14.80058],
    'Stadsbiblioteket': [56.88047, 14.80058],
    'Folkets Park': [56.8830, 14.8030],
    'folkets park': [56.8830, 14.8030],

    // ─── Churches ───────────────────────────────────────────────────────────────
    'Domkyrkan': [56.87740, 14.81213],
    'Växjö Domkyrka': [56.87740, 14.81213],
    'Heliga Kors kyrka': [56.8805, 14.8153],

    'Teleborgshallen': [56.84989, 14.82124],
    'Arabyvalen': [56.8870, 14.7930],
    'Bäckaslöv': [56.8740, 14.7950],
    'Växjö Cricket Club': [56.8870, 14.7930],
    'Sigfridbassängen': [56.8650, 14.8250],
    'Sigfridsområdet': [56.8650, 14.8250],

    // ─── Default fallback (Växjö centrum – Stortorget) ──────────────────────────
    'DEFAULT': [56.8796, 14.8094]
};

/**
 * Seed the known_venues SQLite table from VAXJO_VENUES on first run.
 * De-duplicates by JS toLowerCase() before inserting so only one row
 * per case-insensitive name is written.
 */
function seedKnownVenues(): void {
    const seen = new Set<string>();
    for (const [name, [lat, lng]] of Object.entries(VAXJO_VENUES)) {
        if (name === 'DEFAULT') continue;
        const lower = name.toLowerCase();
        if (seen.has(lower)) continue;
        seen.add(lower);
        upsertKnownVenue(name, lat, lng, 'Växjö');
    }
}

// Seed once on first import if the table is empty.
if (countKnownVenues() === 0) {
    seedKnownVenues();
}

/**
 * Generiska venue-ord som finns i nästan varje svensk stad. Substring-matchning
 * på dessa ger cross-city-fel: "Stora Teatern" (Göteborg) får INTE matcha
 * "Teatern" (Växjö), och bare "Domkyrkan" i Lund-kontext ska inte ge Växjö-koords.
 * Exakta träffar tillåts fortfarande — alla nuvarande anropare är Växjö-kontext
 * (create-event.ts interaktivt + geocodeVenue som söker inom ~80 km från Växjö).
 */
const GENERIC_VENUE_TERMS = new Set([
    'teatern', 'stadsteatern', 'konserthuset', 'domkyrkan', 'stadsbiblioteket',
    'biblioteket', 'folkets park', 'folkets hus', 'stadsparken', 'stortorget',
    'rådhuset', 'rådhustorget', 'kårhuset', 'kulturhuset', 'residenset',
    'stadshuset', 'filmstaden', 'hemvärnsgården', 'församlingshemmet',
]);

/** Hus som finns i nästan varje socken: geokodas aldrig utan ort (se geocodeVenueSweden). */
const GENERIC_HOUSE_MAX_KM = 8;
export const GENERIC_HOUSE_RE = /^(?:kyrkans\s+hus|församlings(?:hem(?:met)?|gården|huset|salen)|prästgården|sockenstugan|bygdegården|folkets\s+hus|medborgarhuset|kyrkan|kyrkstugan|kapellet)$/i;

/** Är termen specifik nog för substring-matchning mot known_venues? */
function isSpecificVenueTerm(nameLower: string): boolean {
    return nameLower.length >= 6 && !GENERIC_VENUE_TERMS.has(nameLower.trim());
}

/**
 * Hitta en känd stad inbäddad i en textsträng (t.ex. "Stadsbiblioteket, Stockholm").
 * Ord-gräns via separator-normalisering — JS \b är opålitligt intill åäö.
 */
function findEmbeddedCity(text: string): string | null {
    const padded = ' ' + text.toLowerCase().replace(/[^a-zåäöéü0-9]+/gi, ' ').trim() + ' ';
    return SWEDISH_GEO_CITIES.find((c) => padded.includes(` ${c.toLowerCase()} `)) ?? null;
}

/** Case-okänslig kontroll mot SWEDISH_GEO_CITIES. Returnerar kanonisk stavning eller null. */
export function knownGeoCity(name: string): string | null {
    const t = (name || '').trim().toLowerCase();
    if (!t) return null;
    return SWEDISH_GEO_CITIES.find((c) => c.toLowerCase() === t) ?? null;
}

/**
 * Get coordinates for a venue name.
 * Queries the known_venues SQLite table (exact, then case-insensitive substring).
 *
 * Cross-city-skydd: nämner frågan en annan stad än radens city-kolumn hoppas
 * raden över, och substring-matchning kräver att den kortare termen är specifik
 * (≥6 tecken och inte ett generiskt venue-ord som "Teatern"/"Stadsbiblioteket").
 */
export function getVenueCoordinates(venueName: string): [number, number] | null {
    if (!venueName) return null;
    const trimmed = venueName.trim();
    const lower = trimmed.toLowerCase();

    // Stad inbäddad i frågan? Då får bara rader från SAMMA stad matcha.
    const queryCity = findEmbeddedCity(trimmed)?.toLowerCase() ?? null;

    // 1. Exact match (fastest path — relies on UNIQUE index).
    //    Bara när frågan inte pekar ut en stad — annars måste city-kolumnen jämföras.
    if (!queryCity) {
        const exact = lookupVenueExact(trimmed);
        if (exact) return exact;
    }

    // 2. Case-insensitive + partial match in JS (table is small, ~70 rows)
    for (const row of getAllKnownVenues()) {
        const rowLower = row.name.toLowerCase();
        const rowCity = (row.city || '').toLowerCase();
        if (queryCity && rowCity && rowCity !== queryCity) continue;   // annan stad → aldrig match
        if (rowLower === lower) return [row.lat, row.lng];
        // Substring bara när den KORTARE (inneslutna) termen är specifik nog
        if (lower.includes(rowLower) && isSpecificVenueTerm(rowLower)) return [row.lat, row.lng];
        if (rowLower.includes(lower) && isSpecificVenueTerm(lower)) return [row.lat, row.lng];
    }

    return null;
}

// Används av geocodeVenueSweden för att skanna adresser efter inbäddad stad.
export const SWEDISH_GEO_CITIES = [
    'Stockholm', 'Göteborg', 'Malmö', 'Uppsala', 'Linköping', 'Örebro', 'Helsingborg',
    'Norrköping', 'Jönköping', 'Umeå', 'Lund', 'Västerås', 'Sundsvall', 'Karlstad',
    'Växjö', 'Gävle', 'Borås', 'Eskilstuna', 'Halmstad', 'Östersund', 'Kalmar',
    'Trollhättan', 'Luleå', 'Skellefteå', 'Kristianstad', 'Falun', 'Karlskrona',
    'Skövde', 'Motala', 'Nyköping', 'Örnsköldsvik', 'Varberg', 'Visby', 'Lidköping',
    'Alingsås', 'Borlänge', 'Trelleborg', 'Ystad', 'Västervik', 'Katrineholm',
    'Norrtälje', 'Enköping', 'Hässleholm', 'Piteå', 'Uddevalla', 'Kungsbacka',
    'Falkenberg', 'Ängelholm', 'Landskrona', 'Karlshamn', 'Ronneby', 'Oskarshamn',
    'Nässjö', 'Ljungby', 'Arvika', 'Kristinehamn', 'Mariestad', 'Sandviken',
    'Söderhamn', 'Hudiksvall', 'Härnösand', 'Boden', 'Kiruna', 'Gällivare',
    'Lycksele', 'Eslöv', 'Staffanstorp', 'Sjöbo', 'Simrishamn', 'Laholm',
    'Eksjö', 'Vimmerby', 'Nybro', 'Sölvesborg', 'Olofström', 'Älmhult',
    'Finspång', 'Mjölby', 'Strängnäs', 'Nora', 'Lindesberg',
    // Gotland-orter (2026-07-27): ankrar FB-events adress-skan på rätt ö.
    // 'Roma' utelämnad — \b-regexen skulle träffa italienska adresser;
    // countrycodes=se skyddar geokodningen men sökbruset är inte värt det.
    'Hemse', 'Slite', 'Klintehamn', 'Fårösund', 'Ljugarn', 'Burgsvik',
    'Katthammarsvik', 'Lärbro', 'Stånga', 'Havdhem', 'Tingstäde',
    'Romakloster', 'Fårö',
];

/**
 * Nordisk bounding box — Sverige + Norge + Danmark + Finland.
 * Används som skyddsnät mot event från t.ex. Moldavien, Bangladesh, USA m.m.
 * Norge och Danmark tillåts passera igenom.
 */
export const NORDIC_BOUNDS = {
    latMin: 54.5,   // Sydligaste Danmark (Gedser)
    latMax: 71.5,   // Nordligaste Norge (Nordkapp)
    lngMin:  4.5,   // Västligaste Norge (Stad)
    lngMax: 31.5,   // Östligaste Finland (Nuorgam)
} as const;

export function isInNordic(lat: number, lng: number): boolean {
    return (
        lat >= NORDIC_BOUNDS.latMin && lat <= NORDIC_BOUNDS.latMax &&
        lng >= NORDIC_BOUNDS.lngMin && lng <= NORDIC_BOUNDS.lngMax
    );
}

/**
 * Ligger koordinaten EXAKT på hela bågminuter i båda leden (57.05 = 57°03',
 * 14.316667 = 14°19')? Då är det en ortsmittpunkt ur ett ortnamnsregister
 * (GeoNames, Wikipedia), inte en lokal. Riktiga platskoordinater hamnar
 * praktiskt taget aldrig där: 13/11 2026 gällde det 5 av 8 546 kommande
 * event med källkoordinater, och alla fem var ortsmittpunkter. Värnamo
 * kommuns Cruncho-kalender lade "Affärsmöjligheter i Asien" (Hestra Handsken,
 * Hestra i Gislaved kommun) på byn Hestra vid Rydaholm så här (#199).
 *
 * Toleransen 1e-4 bågminuter (~0,2 m) täcker sexdecimalsavrundning
 * (14.316667 * 60 = 859.00002) men släpper igenom riktiga punkter.
 */
export function isCoarseSourceCoord(lat: number, lng: number): boolean {
    if (!isFinite(lat) || !isFinite(lng) || (lat === 0 && lng === 0)) return false;
    const onArcminute = (v: number) => Math.abs(v * 60 - Math.round(v * 60)) < 1e-4;
    return onArcminute(lat) && onArcminute(lng);
}

/** Behålls för bakåtkompatibilitet — föredra isInNordic() för ny kod. */
export function isInSweden(lat: number, lng: number): boolean {
    return lat >= 55.0 && lat <= 69.5 && lng >= 10.5 && lng <= 24.5;
}

/**
 * Checks if the address contains foreign indicators (outside Sweden, Denmark, Norway, Finland)
 * to avoid false partial matches in Nominatim geocoding.
 */
export function isForeignAddress(address: string): boolean {
    if (!address) return false;

    // Snabb check: icke-latinska tecken → definitivt utlandet
    // Kyrilliska (Moldavien, Ryssland...), bengali, arabiska, devanagari m.fl.
    if (/[Ѐ-ӿ؀-ۿऀ-ॿঀ-৿฀-๿一-鿿]/.test(address)) {
        return true;
    }

    const lower = address.toLowerCase();
    const foreignIndicators = [
        // Engelsktalande länder
        // SVENSKA landsnamn (2026-08-23: "Pontefract, Storbritannien" geokodades
        // till Stockholms mittpunkt — stads-skanningen tog landsnamnet som ort).
        // Grannländerna (Danmark/Norge/Finland) medvetet INTE med, se nedan.
        'storbritannien', 'tyskland', 'frankrike', 'spanien', 'italien', 'portugal',
        'nederländerna', 'holland', 'belgien', 'österrike', 'schweiz', 'polen', 'tjeckien',
        'estland', 'lettland', 'litauen', 'ryssland', 'ukraina', 'grekland', 'turkiet',
        'irland', 'skottland', 'wales', 'kanada', 'australien', 'nya zeeland', 'brasilien',
        'mexiko', 'argentina', 'thailand', 'indien', 'kina', 'japan', 'sydkorea', 'israel',
        'egypten', 'marocko', 'sydafrika', 'förenade arabemiraten', 'dubai', 'island',
        'usa', 'united states', 'new zealand', 'united kingdom', 'great britain', 'england',
        'australia', 'canada', 'germany', 'deutschland', 'france', 'spain', 'italy',
        'new york', 'london', 'auckland', 'california', 'florida', 'texas',
        'switzerland', 'belgium', 'austria', 'netherlands',
        // FB skriver landet på SVENSKA i adressraden (svensk locale) — 2026-09-11:
        // "Salem, Amerikas förenta stater" och "West Salem, Amerikas förenta
        // stater" geokodades till Salems mittpunkt via stadssöket.
        'amerikas förenta stater', 'förenta staterna', 'förenade kungariket', 'nordirland',
        'rumänien', 'ungern', 'slovakien', 'slovenien', 'kroatien', 'serbien', 'bosnien',
        'bulgarien', 'moldavien', 'vitryssland', 'albanien', 'nordmakedonien', 'luxemburg',
        'colombia', 'venezuela', 'filippinerna', 'indonesien', 'saudiarabien',
        // Inhemska landsnamn som skrivs in för hand ("Liège, Belgique"). Bara
        // namn som inte förekommer som lokalnamn i Sverige — INTE italia/españa/
        // polska/eesti (Pizzeria Italia, Eesti Maja m.fl. finns här).
        'belgique', 'belgië', 'nederland', 'österreich', 'magyarország', 'românia',
        'lietuva', 'latvija', 'česká republika', 'slovensko', 'slovenija',
        // OBS 2026-07-02: danska/norska städer BORTTAGNA — grannländerna ingår
        // nu "på ytan" (NORDIC_BOUNDS + countrycodes=se,dk,no fanns redan;
        // tickster-sitemap-no m.fl. behöver kunna geokoda "venue, Drammen").
        // Veckodagarna togs också bort: onsdag/torsdag/fredag är IDENTISKA på
        // svenska och flaggade svenska strängar som utländska (latent bugg).
        // Finska städer (ej del av nordiska bbox)
        'helsinki', 'helsingfors', 'tampere', 'turku', 'oulu',
        // Moldavien/Östeuropa (Cyrillic filtreras ovan, men latin-varianter)
        'moldova', 'chisinau',
        // Bangladesh/Indien (latin-varianter)
        'dhaka', 'nakhalpara', 'shaheen bagh',
    ];
    // Unicode-medveten ordgräns: `\b` är ASCII-bara och matchade aldrig ord som
    // börjar på å/ä/ö ("österrike", "österreich" träffade inte före 2026-09-11).
    return foreignIndicators.some(indicator => {
        const regex = new RegExp(`(?<![\\p{L}\\p{N}])${indicator}(?![\\p{L}\\p{N}])`, 'iu');
        return regex.test(lower);
    });
}

// respect 1 req/sec (env-override finns för att testerna inte ska sova på riktigt)
const NOMINATIM_DELAY_MS = parseInt(process.env.NOMINATIM_DELAY_MS || '1100', 10);

/**
 * HTTP-fel (429 rate-limit, 5xx) får ALDRIG tolkas som "platsen finns inte" —
 * en 429-miss som cachas ligger kvar i 14 dagar och förgiftar geokodningen
 * (incident 2026-07-02: parallella skript → 429 → 306 falska cache-misses).
 * Kasta istället; cache-lagren fångar och returnerar null UTAN att skriva cache.
 */
class NominatimHttpError extends Error {
    constructor(public status: number) { super(`Nominatim HTTP ${status}`); }
}

// Lokalt (Växjö-region, ~80 km)
async function nominatimSearch(query: string): Promise<[number, number] | null> {
    const url = `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(query)}&format=json&limit=3&countrycodes=se`;
    const response = await fetch(url, {
        headers: { 'User-Agent': 'VadkulScraperBot/1.0 (admin@vadkul.se)' }
    });
    if (!response.ok) throw new NominatimHttpError(response.status);

    const data = await response.json();
    for (const result of data ?? []) {
        const lat = parseFloat(result.lat);
        const lng = parseFloat(result.lon);
        // Sanity check: must be within ~80 km of Växjö centrum
        if (Math.abs(lat - 56.88) < 0.7 && Math.abs(lng - 14.81) < 0.7) {
            return [lat, lng];
        }
    }
    return null;
}

// Nordic-bred (Sverige, Danmark, Norge). Valfritt accept-predikat filtrerar
// träffarna (limit=3) — används av nearCity-valideringen för att välja träffen
// nära rätt stad istället för Nominatims mest "prominenta" (Örebro-buggen).
/**
 * Nominatims svarstyper som är bebyggelse — för sökningar där svaret ska
 * vara en by eller ort. "Roslagens, Norrtälje" gav en järnväg, "Clas,
 * Leksand" en park och "Plats, Ängelholm" flygplatsen (#247, 16/11).
 */
const SETTLEMENT_TYPES = new Set(['city', 'town', 'village', 'hamlet', 'suburb', 'neighbourhood', 'quarter', 'isolated_dwelling', 'locality', 'farm', 'borough']);
export function isSettlementResult(r: { class?: string; addresstype?: string; type?: string }): boolean {
    return r.class === 'place' || SETTLEMENT_TYPES.has(r.addresstype ?? '') ;
}

async function nominatimSearchSweden(
    query: string,
    accept?: (lat: number, lng: number) => boolean,
    settlementsOnly = false,
): Promise<[number, number] | null> {
    const url = `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(query)}&format=json&limit=${settlementsOnly ? 6 : 3}&countrycodes=se,dk,no`;
    const response = await fetch(url, {
        headers: { 'User-Agent': 'VadkulScraperBot/1.0 (admin@vadkul.se)' }
    });
    if (!response.ok) throw new NominatimHttpError(response.status);

    const data = await response.json();
    for (const result of data ?? []) {
        const lat = parseFloat(result.lat);
        const lng = parseFloat(result.lon);
        // Sanity check: must be within Nordic bounding box (SE/DK/NO)
        if (lat >= 54.5 && lat <= 71.5 && lng >= 4.0 && lng <= 31.5) {
            if (accept && !accept(lat, lng)) continue;
            if (settlementsOnly && !isSettlementResult(result)) continue;
            return [lat, lng];
        }
    }
    return null;
}

export function cleanVenueName(name: string): string {
    if (!name) return '';
    let cleaned = name.trim();
    
    // 1. Remove redundant country names
    cleaned = cleaned.replace(/\b(SWEDEN|Sweden|Sverige)\b/gi, '');
    
    // 2. Remove duplicate city names (Växjö)
    const matchCount = (cleaned.match(/växjö/gi) || []).length;
    if (matchCount > 1) {
        cleaned = cleaned.replace(/växjö/gi, '');
        cleaned = cleaned.trim().replace(/,$/, '') + ', Växjö';
    }
    
    // 3. Clean up multiple commas, spaces, and trailing/leading punctuation
    cleaned = cleaned.replace(/\s+/g, ' ');
    cleaned = cleaned.replace(/,\s*,/g, ',');
    cleaned = cleaned.trim().replace(/^,|,$/g, '');
    
    return cleaned.trim();
}

/**
 * Geocode a venue name via OpenStreetMap Nominatim.
 * Respects the 1 req/sec rate limit.
 */
export async function geocodeVenue(rawVenueName: string): Promise<[number, number] | null> {
    if (!rawVenueName) return null;

    if (isForeignAddress(rawVenueName)) {
        console.log(`[Geocoding] Skipped foreign venue: "${rawVenueName}"`);
        return null;
    }

    const venueName = cleanVenueName(rawVenueName);

    // Check local list first (fast path)
    const local = getVenueCoordinates(venueName);
    if (local) return local;

    console.log(`[Geocoding] Querying Nominatim for: "${venueName}" (original: "${rawVenueName}")`);

    try {
        // Strategy 1: full name + Växjö
        let result = await nominatimSearch(`${venueName}, Växjö, Sverige`);
        await new Promise(r => setTimeout(r, NOMINATIM_DELAY_MS));
        if (result) {
            console.log(`[Geocoding] Found (strategy 1) "${venueName}": [${result[0]}, ${result[1]}]`);
            return result;
        }

        // Strategy 2: just name + Växjö (without "Sverige" to widen search)
        result = await nominatimSearch(`${venueName}, Växjö`);
        await new Promise(r => setTimeout(r, NOMINATIM_DELAY_MS));
        if (result) {
            console.log(`[Geocoding] Found (strategy 2) "${venueName}": [${result[0]}, ${result[1]}]`);
            return result;
        }

        // Strategy 3: strip common prefix words and retry
        const simplified = venueName.replace(/^(scenen på|i |på |vid )/gi, '').trim();
        if (simplified !== venueName) {
            result = await nominatimSearch(`${simplified}, Växjö, Sverige`);
            await new Promise(r => setTimeout(r, NOMINATIM_DELAY_MS));
            if (result) {
                console.log(`[Geocoding] Found (strategy 3) "${simplified}": [${result[0]}, ${result[1]}]`);
                return result;
            }
        }

        // Strategy 4: If there is a comma, try only the part after the first comma (often the address)
        if (venueName.includes(',')) {
            const parts = venueName.split(',');
            const addressOnly = parts.slice(1).join(',').trim();
            if (addressOnly.length > 5) {
                console.log(`[Geocoding] Trying strategy 4 (address only): "${addressOnly}"`);
                result = await nominatimSearch(addressOnly);
                await new Promise(r => setTimeout(r, NOMINATIM_DELAY_MS));
                if (result) {
                    console.log(`[Geocoding] Found (strategy 4) "${addressOnly}": [${result[0]}, ${result[1]}]`);
                    return result;
                }
            }
        }
    } catch (e) {
        // 429/5xx: avbryt hela kedjan — fler strategier bränner bara mer kvot.
        if (e instanceof NominatimHttpError) {
            console.warn(`[Geocoding] Nominatim ${e.status} för "${venueName}" — avbryter (ej cachat)`);
            return null;
        }
        throw e;
    }

    console.log(`[Geocoding] No results for "${venueName}".`);
    return null;
}

/** Haversine-avstånd i km mellan två WGS84-punkter. */
export function distanceKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
    const R = 6371;
    const toRad = (d: number) => (d * Math.PI) / 180;
    const dLat = toRad(lat2 - lat1);
    const dLng = toRad(lng2 - lng1);
    const a = Math.sin(dLat / 2) ** 2 +
        Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(a));
}

/** Max-avstånd från stadscentroiden för att en nearCity-validerad träff ska godkännas. */
export const NEAR_CITY_MAX_KM = 60;

/**
 * Radie för registerträff på namn utan stadsmatch (lookupVenueNear). Snävare
 * än Nominatim-valideringen: namnet är allt som binder träffen till orten, så
 * den ska ligga i kommunen, inte i grannstaden.
 */
export const KNOWN_VENUE_NEAR_KM = 25;

/**
 * Geokoda en STAD (stadsnivå-precision). Cachas i geocode_cache med egen
 * "city:"-nyckel så centroiderna aldrig blandas med venue-svar. Används av
 * nearCity-valideringen — en centroid per stad, sedan lokala lookups.
 * Exporterad för repair-misplaced-geo (batch-validering av gamla event).
 */
export async function geocodeCityCentroid(city: string): Promise<[number, number] | null> {
    const name = (city || '').trim();
    if (!name) return null;
    const tatort = lookupTownCentroid(name);

    const key = `city:${name.toLowerCase()}`;
    const cached = geocodeCacheGet(key);
    if (cached && (cached.ok ? cached.ageDays < 90 : cached.ageDays < 14)) {
        return reconcileCityCentroid(cached.ok ? [cached.lat, cached.lng] : null, tatort);
    }

    await new Promise(r => setTimeout(r, NOMINATIM_DELAY_MS));
    try {
        // Bara bebyggelse: utan filtret svarar Nominatim ofta med kommunens
        // gränsyta (Svedala 4 km från orten, Strömsund 45 km) i stället för orten.
        const result = await nominatimSearchSweden(`${name}, Sverige`, undefined, true);
        geocodeCacheSet(key, result);
        return reconcileCityCentroid(result, tatort);
    } catch (e) {
        if (e instanceof NominatimHttpError) {
            console.warn(`[Geocoding/SE] Nominatim ${e.status} för centroid "${name}" — ej cachat`);
            return tatort;
        }
        throw e;
    }
}

/** Så långt får Nominatims ortspunkt ligga från tätortens punkt innan den räknas som en namne. */
export const CITY_CENTROID_MAX_DRIFT_KM = 5;

/**
 * Stadsmittpunkten: Nominatims ortspunkt (place-noden, se geocodeCityCentroid),
 * utom när den är kommunens mitt (hela bågminuter: Strömsund låg 45 km från
 * orten) eller en namne (Torsåker, 292 km). Då vinner SCB:s tätortspunkt.
 * Tätortens geometriska mitt duger inte som förstahandsval: Karlskronas låg
 * 4,4 km från Stortorget (16/11). Ren funktion, exporterad för test.
 */
export function reconcileCityCentroid(
    nominatim: [number, number] | null, tatort: [number, number] | null,
): [number, number] | null {
    if (!tatort) return nominatim;
    if (!nominatim || isCoarseSourceCoord(nominatim[0], nominatim[1])) return tatort;
    return distanceKm(nominatim[0], nominatim[1], tatort[0], tatort[1]) > CITY_CENTROID_MAX_DRIFT_KM ? tatort : nominatim;
}

/** "Strömsunds kommun" → "Strömsund", "Östersund centrum" → "Östersund". */
function stripPlaceSuffix(seg: string): string {
    return seg.trim().replace(/\s+(kommun|stad|tätort|centrum)$/i, '').trim();
}

/**
 * Är segmentet bara en ort? Staden själv, en känd stad, en SCB-tätort eller
 * kommun ("Strömsunds kommun" också), eller "Sverige". isPlace injiceras så
 * att funktionen är ren (produktion: sqliteHelper.isPlaceName).
 */
export function isPlaceSegment(seg: string, cityHint: string | undefined, isPlace: (s: string) => boolean): boolean {
    const s = stripPlaceSuffix(seg);
    if (!s || /\d/.test(s)) return false;
    if (/^(sverige|sweden)$/i.test(s)) return true;
    const l = s.toLowerCase();
    if (cityHint && l === cityHint.trim().toLowerCase()) return true;
    if (SWEDISH_GEO_CITIES.some(c => c.toLowerCase() === l)) return true;
    if (isPlace(s)) return true;
    // Genitiv före "kommun": "Strömsunds kommun".
    return /\s+kommun$/i.test(seg.trim()) && /s$/i.test(s) && isPlace(s.slice(0, -1));
}

/** Ortnamnet i segmentet, i originalskiftläge (registret slås upp med det). */
function placeName(seg: string, isPlace: (s: string) => boolean): string {
    const s = stripPlaceSuffix(seg);
    return /\s+kommun$/i.test(seg.trim()) && /s$/i.test(s) && !isPlace(s) ? s.slice(0, -1) : s;
}
function placeKey(seg: string, isPlace: (s: string) => boolean): string {
    return placeName(seg, isPlace).toLowerCase();
}

/**
 * Märkning för en fråga som BARA består av orter (#247, platsgranskningen
 * 15/11): studieförbunden anger orten som lokal, så frågan blev "Östersund,
 * Östersund". Kommat fällde isCityOnlyQuery och träffen märktes 'poi' — 600
 * event i förvalet låg på stadens mitt som om de var "på lokalen".
 *   'stad-centroid'  frågan är bara eventets egen ort (hur många gånger den än står)
 *   'ort-centroid'   huvudsegmentet är en annan, mer specifik ort ("Gemla, Växjö")
 *   null             frågan nämner något annat än orter — vanlig märkning gäller
 * Ren funktion, exporterad för test.
 */
export function placeOnlyPrecision(
    cleaned: string, cityHint: string | undefined, isPlace: (s: string) => boolean,
): 'stad-centroid' | 'ort-centroid' | null {
    const segs = cleaned.split(',').map(s => s.trim()).filter(Boolean);
    if (segs.length === 0 || !segs.every(s => isPlaceSegment(s, cityHint, isPlace))) return null;
    const names = segs.map(s => placeKey(s, isPlace)).filter(n => n !== 'sverige' && n !== 'sweden');
    if (names.length === 0) return null;
    const head = names[0];
    const city = cityHint?.trim().toLowerCase();
    const context = [...names.slice(1), ...(city ? [city] : [])];
    return context.some(n => n !== head) ? 'ort-centroid' : 'stad-centroid';
}

/**
 * Den sparade märkningen, rättad för rena ortsfrågor: "Östersund, Östersund"
 * märktes 'poi' före #247 men är stadens (eller ortens) mittpunkt.
 */
export function storedPrecisionOf(row: {
    geocodedQuery?: string | null; geoPrecision?: string | null; lat?: number | null; lng?: number | null;
}): string | null {
    const q = (row.geocodedQuery ?? '').replace(/^stad:\s*/i, '').trim();
    if (row.geoPrecision === 'poi' && q && row.lat != null && row.lng != null) {
        const label = placeOnlyPrecision(q, undefined, isPlaceName);
        // Bara när punkten ÄR ortens mitt. Malmö Arena bar frågan "Malmö" men
        // låg rätt i Hyllie — den flyttades till stadens mitt (16/11).
        if (label && isAtPlaceCentroid(q, row.lat, row.lng)) return label;
    }
    return row.geoPrecision ?? null;
}

/** Ligger punkten på ortens mitt (tätortens punkt eller den cachade stadsmittpunkten)? */
const AT_CENTROID_KM = 1.5;
function isAtPlaceCentroid(q: string, lat: number, lng: number): boolean {
    const head = placeName(q.split(',')[0] ?? '', isPlaceName);
    const pts: [number, number][] = [];
    const t = lookupTatortNear(head, lat, lng, 10);
    if (t) pts.push(t);
    for (const key of [`city:${head.toLowerCase()}`, q]) {
        const c = geocodeCacheGet(key);
        if (c?.ok) pts.push([c.lat, c.lng]);
    }
    return pts.some(p => distanceKm(lat, lng, p[0], p[1]) <= AT_CENTROID_KM);
}

/**
 * Punkten för en ren ortsfråga: huvudortens tätort, ankrad i nästa ort i
 * frågan eller i nearCity när de skiljer sig ("Gemla, Växjö" → Gemla nära
 * Växjö). Annars stadsmittpunkten (tätortsjusterad, se geocodeCityCentroid).
 */
async function placeOnlyCentroid(cleaned: string, nearCity: string): Promise<[number, number] | null> {
    const segs = cleaned.split(',').map(s => placeName(s, isPlaceName)).filter(s => s && !/^(sverige|sweden)$/i.test(s));
    const head = segs[0];
    if (!head) return null;
    const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
    const ctxName = segs.slice(1).find(s => !same(s, head))
        ?? (nearCity && !same(nearCity, head) ? nearCity : '');
    if (!ctxName) return geocodeCityCentroid(head);
    const ctx = await geocodeCityCentroid(ctxName);
    return ctx ? lookupTownCentroid(head, ctx[0], ctx[1]) : null;
}

/**
 * Sanningsmärkning av en geokodningsträff (ägarbeslut 24/8 — Växjö-granskningen):
 *   'kallkoordinat'  källan levererade koordinaterna själv
 *   'poi'            namngiven plats träffad (known_venues eller Nominatim)
 *   'gata'           gatuadress-träff
 *   'ort-centroid'   by/tätort ur platssträngan — rätt trakt, inte rätt hus
 *   'stad-centroid'  stadens mittpunkt — sista fallbacken, positionen gissad
 */
export type GeoPrecision = 'kallkoordinat' | 'poi' | 'gata' | 'ort-centroid' | 'stad-centroid';

/** [lat, lng, precision] — tredje elementet null när vägen är okänd (gammal cache). */
export type GeoHit = [number, number, GeoPrecision | null];

/**
 * Stryk administrativa segment (", Växjö stads- och domkyrkoförsamling") ur
 * frågan — Nominatim missar "Växjö domkyrka, X-församling" men träffar
 * "Växjö domkyrka". Segment som är RIKTIGA hus (församlingsHEM/-GÅRD) berörs
 * inte: mönstret kräver att segmentet SLUTAR på församling/pastorat/stift.
 */
export function stripParishSegments(q: string): string {
    const parts = q.split(',').map(s => s.trim()).filter(Boolean);
    const kept = parts.filter(p => !/(församling(en)?|pastorat(et)?|kontrakt(et)?|stift(et)?)$/i.test(p));
    return (kept.length > 0 ? kept : parts).join(', ');
}

/** Grov gata-vs-POI-klassning av en fråga som träffade: "Storgatan 12" → gata. */
export function classifyQueryPrecision(q: string): 'gata' | 'poi' {
    return /[\p{L}.]+\s+\d{1,4}\s*[A-Za-z]?\s*(,|$)/u.test(q) ? 'gata' : 'poi';
}

/**
 * Mellansegment-fallbacken: suffixkedjan för "VAIS-torpet, Fylleryd, Växjö" =
 * ["Fylleryd, Växjö", "Växjö"]. Ortnamnet i mitten ska vinna över kommun-
 * huvudorten — Fylleryd finns i OSM och eventet hamnar i rätt skog.
 */
export function suffixQueries(cleaned: string): string[] {
    const parts = cleaned.split(',').map(s => s.trim()).filter(Boolean);
    const out: string[] = [];
    for (let i = 1; i < parts.length; i++) out.push(parts.slice(i).join(', '));
    return out;
}

/** Adjektiv/genrer som inleder venuenamn — aldrig ortskandidater. */
const FIRST_WORD_STOP = /^(stora|lilla|gamla|nya|norra|södra|östra|västra|övre|nedre|hotell|restaurang|caf[ée]|teater(n)?|bio(grafen)?|salong(en)?|galleri(et)?|hall(en)?|plats|datum|the|el|la|de|den|det)$/i;

/**
 * "Gemla bibliotek" (stad: Växjö) → "Gemla, Växjö". Första ordet i ett
 * platsnamn är ofta byn/tätorten — en träff där är mycket bättre än
 * kommuncentroiden. nearCity-accept-predikatet vaktar mot fel landsände.
 */
export function firstWordPlaceQuery(cleaned: string, city: string): string | null {
    const head = cleaned.split(',')[0].trim();
    const words = head.split(/\s+/);
    if (words.length < 2) return null;
    const w = words[0].replace(/[^\p{L}\-]/gu, '');
    if (w.length < 4 || FIRST_WORD_STOP.test(w)) return null;
    // Studentnationer heter efter en ort men ligger i Uppsala och Lund:
    // "Kalmar nation, Uppsala" gav Kalmar, 360 km fel (23 event, #298).
    if (/\bnation(?:en|s)?$/i.test(head)) return null;
    // Stadens eget namn — även i genitiv ("Linköpings huvudbibliotek") — är
    // ingen by: tätortsuppslaget gav stadscentroiden märkt som ort-centroid,
    // och 48 Götabibliotek-event låg kvar mitt i stan (2/10).
    const wl = w.toLowerCase(), cl = city.trim().toLowerCase();
    if (wl === cl || wl === cl + 's') return null;
    return `${w}, ${city.trim()}`;
}

/** Kedjor/genrer som finns i varje stad. Ensamma hittar de en namne, inte platsen. */
const STANDALONE_STOP = /^(folkets|scandic|quality|clarion|comfort|elite|first|best|ica|coop|systembolaget)$/i;

/**
 * "Ovikens gamla kyrka, Östersund" → "Ovikens gamla kyrka". Regionala källor
 * (Visit Östersund) lägger platser i GRANNKOMMUNER under sin defaultCity.
 * Nominatim hittar inte kyrkan i Oviken med ", Östersund" på slutet, och
 * eventet föll till Östersunds mittpunkt (community-kritik 2026-10-08).
 * Huvudsegmentet ensamt, med nearCity-predikatet som vakt. Samma krav som
 * firstWordPlaceQuery (första ordet ska kunna vara en ort), plus att resten
 * av frågan bara är staden; mellansegment sköts av suffixkedjan.
 */
export function standaloneVenueQuery(cleaned: string, city: string): string | null {
    const parts = cleaned.split(',').map(s => s.trim()).filter(Boolean);
    if (parts.length !== 2 || parts[1].toLowerCase() !== city.trim().toLowerCase()) return null;
    if (!firstWordPlaceQuery(cleaned, city)) return null;
    const first = parts[0].split(/\s+/)[0].replace(/[^\p{L}\-]/gu, '');
    return STANDALONE_STOP.test(first) ? null : parts[0];
}

/** Strippa genitiv-s ur FÖRSTA ordet: "Ingelstads bibliotek" → "Ingelstad bibliotek".
 *  Rör inte ord som slutar på dubbel-s/-ås/-us/-es (Braås!) eller är för korta. */
export function deGenitiveFirstWord(name: string): string | null {
    const words = name.trim().split(/\s+/);
    const w = words[0];
    if (words.length < 2 || w.length < 5 || !/s$/i.test(w) || /(ss|ås|us|es)$/i.test(w)) return null;
    const out = [w.slice(0, -1), ...words.slice(1)].join(' ');
    return out === name.trim() ? null : out;
}

/** Svaret ligger i stadens mitt (ankaret) — då är det staden, inte en by i den. */
export const CITY_ITSELF_KM = 1.5;
function isCityItself(p: [number, number], anchor?: [number, number]): boolean {
    return !!anchor && distanceKm(p[0], p[1], anchor[0], anchor[1]) < CITY_ITSELF_KM;
}

/** Är frågan i praktiken bara ett stadsnamn? ("Växjö", "Växjö, Sverige") */
function isCityOnlyQuery(cleaned: string, cityHint?: string): boolean {
    const q = cleaned.replace(/,\s*(sverige|sweden)\s*$/i, '').trim();
    if (q.includes(',')) return false;
    if (cityHint && q.toLowerCase() === cityHint.trim().toLowerCase()) return true;
    return SWEDISH_GEO_CITIES.some(c => c.toLowerCase() === q.toLowerCase());
}

export interface GeocodeSwedenOpts {
    /**
     * Förväntad stad/ort. Sätts den valideras ALLA svar (även cachade) mot
     * stadscentroiden: träffar längre bort än NEAR_CITY_MAX_KM underkänns och
     * frågan provas igen som "<query>, <nearCity>". Skyddet mot att Nominatim
     * tappar termer och returnerar Sveriges mest prominenta namne — t.ex.
     * "S:t Nikolai kyrka" (Halmstad) → Örebro-koordinater.
     */
    nearCity?: string;
}

/**
 * Sverige-bred geocoding — söker i hela Sverige via Nominatim.
 * Används av Tickster-scrapen och andra rikstäckande scrapers.
 *
 * Persistent cache (geocode_cache i SQLite): träffar återanvänds i 90 dagar
 * (venues flyttar inte), missar provas om efter 14 dagar (OSM kompletteras).
 * Paraply-källorna (SvK 577 församlingar, PRO ~970 föreningar, Hembygd) frågar
 * efter samma platser varje körning — utan cachen kostar det 1,1s+ per fråga
 * och natt, med cachen är det en lokal lookup.
 *
 * Utan opts.nearCity: exakt samma beteende som tidigare (bakåtkompatibelt).
 */
export async function geocodeVenueSweden(
    rawQuery: string,
    opts: GeocodeSwedenOpts = {},
): Promise<GeoHit | null> {
    if (!rawQuery) return null;

    if (isForeignAddress(rawQuery)) {
        console.log(`[Geocoding/SE] Skipped foreign query: "${rawQuery}"`);
        return null;
    }

    // Skippa endast Ticksters faktiska kontoradress (Magasinsgatan 8, 411 18 Göteborg).
    // Tidigare strippade vi "Magasinsgatan 8" globalt, vilket förstörde adresser
    // som "Fat Daves, Magasinsgatan 8, Malmö" (samma gatunamn finns i andra städer).
    // Församlings-/pastoratsegment strippas också — de får Nominatim att missa
    // platser den annars hittar ("Växjö domkyrka, Växjö stads- och domkyrkoförsamling").
    // cleanLocationName: UI-rester ur källornas platsfält — "Linköping Konsert
    // & Kongress (Öppnas i ett nytt fönster)" missade registret OCH Nominatim
    // och föll till stadscentroiden (Visit Linköping, 2/10). Det sparade
    // locationName sanerades redan; frågan gjorde det inte.
    const cleaned = stripParishSegments(cleanLocationName(rawQuery)
        .replace(/^\s*plats\s*:\s*/i, '')   // "Plats: Munka Ljungby bibliotek" (engelholm.se)
        .replace(/Magasinsgatan\s*8\s*,?\s*\d{3}\s*\d{2}\s+Göteborg/gi, '')
        .replace(/Magasinsgatan\s*8\s*,\s*Göteborg\b/gi, '')
        .trim()
        .replace(/^,\s*|\s*,\s*$/g, '')
        .replace(/,\s*,/g, ','));
    if (!cleaned) return null;
    let nearCityRaw = (opts.nearCity || '').trim();

    // Generiskt hus utan ort: "Kyrkans hus", "Församlingshemmet" finns i varje
    // socken. Utan ort gav Nominatim Svenska kyrkans kansli i Uppsala, och 87
    // event från Mullsjö, Rimbo, Lysekil, Eda m.fl. stod där (29/11 2026, #298).
    // Står en ort i frågan (också i det strippade församlingsnamnet) blir den
    // nearCity; annars gissar vi inte.
    //    Huset ska dessutom ligga i orten (8 km): Uppsalas Kyrkans hus ligger
    //    inom de vanliga 60 km från Enköping och Fjärdhundra. Annars blir det
    //    ortens mittpunkt, ärligt märkt.
    const houseHead = cleaned.split(',')[0].trim();
    let houseTown: { name: string; lat: number; lng: number } | null = null;
    if (!nearCityRaw && GENERIC_HOUSE_RE.test(houseHead)) {
        houseTown = findTatortInText(cleaned.slice(houseHead.length))
            ?? findTatortInText(rawQuery.replace(houseHead, ' '));
        if (!houseTown) {
            console.log(`[Geocoding/SE] "${rawQuery}": generiskt hus utan ort — geokodas inte`);
            return null;
        }
        nearCityRaw = houseTown.name;
    }
    if (houseTown) {
        const hit = await geocodeVenueSwedenInner(cleaned, nearCityRaw);
        if (hit && distanceKm(hit[0], hit[1], houseTown.lat, houseTown.lng) <= GENERIC_HOUSE_MAX_KM) return hit;
        return [houseTown.lat, houseTown.lng, 'ort-centroid'];
    }
    return geocodeVenueSwedenInner(cleaned, nearCityRaw);
}

async function geocodeVenueSwedenInner(cleaned: string, nearCityRaw: string): Promise<GeoHit | null> {

    // Ren ortsfråga ("Östersund, Östersund", "Vilhelmina", "Gemla, Växjö"):
    // svaret ÄR en mittpunkt. Slå upp den lokalt (tätortsregistret, cachade
    // stadsmittpunkter) och märk den ärligt — även när Nominatim-kedjan nedan
    // får svara, och även för cachade svar som märktes 'poi' förr (#247).
    const placeOnly = placeOnlyPrecision(cleaned, nearCityRaw || undefined, isPlaceName);
    if (placeOnly) {
        const p = await placeOnlyCentroid(cleaned, nearCityRaw);
        const center = p && nearCityRaw ? await geocodeCityCentroid(nearCityRaw) : null;
        if (p && (!center || distanceKm(p[0], p[1], center[0], center[1]) <= NEAR_CITY_MAX_KM)) {
            return [p[0], p[1], placeOnly];
        }
    }
    const hit = await geocodeVenueSwedenChain(cleaned, nearCityRaw);
    if (hit && placeOnly) return [hit[0], hit[1], placeOnly];
    // Samma vakt på slutsvaret: cachade och Nominatim-svar kan också missa
    // orten i lokalens namn ("Malå bibliotek" → Norsjö låg även i cachen).
    if (hit && (hit[2] === 'poi' || hit[2] === 'gata')) {
        const head = cleaned.split(',')[0].trim();
        const ctx = nearCityRaw ? await geocodeCityCentroid(nearCityRaw) : null;
        const town = venueTownConflict(head, hit[0], hit[1], ctx);
        if (town) {
            console.log(`[Geocoding/SE] "${cleaned}" → [${hit[0]}, ${hit[1]}] ligger långt från ${town} — förkastas`);
            return null;
        }
    }
    return hit;
}

async function geocodeVenueSwedenChain(cleaned: string, nearCityRaw: string): Promise<GeoHit | null> {
    // 0. Verifierade venues (known_venues) — gratis, exakta, byggs upp av
    // geo-refines nattliga träffar. Prova hela frågan och segmentet före
    // första kommat ("Åhaga, Borås" → "Åhaga"). Stadskrav när nearCity finns;
    // utan stad krävs att namnet är unikt i tabellen (se lookupVenueSmart).
    const head = cleaned.includes(',') ? cleaned.split(',')[0].trim() : cleaned;
    const headDeGen = deGenitiveFirstWord(head);   // "Ingelstads bibliotek" ↔ OSM "Ingelstad bibliotek"
    const venueHit = lookupVenueSmart(cleaned, nearCityRaw || undefined)
        ?? (head !== cleaned ? lookupVenueSmart(head, nearCityRaw || undefined) : null)
        ?? (headDeGen ? lookupVenueSmart(headDeGen, nearCityRaw || undefined) : null);
    // Registerraden får inte ligga långt från orten i sitt eget namn (#247).
    // Stadens punkt behövs för vakten; den är cachad och billig.
    const ctx = nearCityRaw ? await geocodeCityCentroid(nearCityRaw) : null;
    if (venueHit && !venueTownConflict(head, venueHit[0], venueHit[1], ctx)) return [venueHit[0], venueHit[1], 'poi'];

    // nearCity-validering: geokoda stadens centroid (cachad) och bygg predikatet.
    // Kan centroiden inte lösas (okänd småort) → kör oskyddat som tidigare.
    const nearCity = nearCityRaw;
    const cityCenter = nearCity ? await geocodeCityCentroid(nearCity) : null;
    const accept = cityCenter
        ? (lat: number, lng: number) => distanceKm(lat, lng, cityCenter[0], cityCenter[1]) <= NEAR_CITY_MAX_KM
        : undefined;

    // 0b. Registret igen, nu på NÄRHET i stället för stadsnamn. Källan anger
    // ofta kommunen ("Fittja bibliotek, Botkyrka") medan registret bär
    // postorten (Norsborg) — stadskravet i steg 0 missade då en plats som
    // redan var känd, och eventet föll till kommunens mittpunkt.
    if (cityCenter) {
        const nearHit = lookupVenueNear(cleaned, cityCenter[0], cityCenter[1], KNOWN_VENUE_NEAR_KM)
            ?? (head !== cleaned ? lookupVenueNear(head, cityCenter[0], cityCenter[1], KNOWN_VENUE_NEAR_KM) : null)
            ?? (headDeGen ? lookupVenueNear(headDeGen, cityCenter[0], cityCenter[1], KNOWN_VENUE_NEAR_KM) : null);
        if (nearHit && !venueTownConflict(head, nearHit[0], nearHit[1], cityCenter)) return [nearHit[0], nearHit[1], 'poi'];
    }

    if (!accept) {
        // Bakåtkompatibla vägen — exakt gamla beteendet.
        const cached = geocodeCacheGet(cleaned);
        if (cached && (cached.ok ? cached.ageDays < 90 : cached.ageDays < 14)) {
            return cached.ok ? [cached.lat, cached.lng, (cached.precision as GeoPrecision | null)] : null;
        }
        try {
            const result = await geocodeVenueSwedenLive(cleaned, undefined, nearCity || undefined);
            geocodeCacheSet(cleaned, result);
            return result;
        } catch (e) {
            if (e instanceof NominatimHttpError) {
                console.warn(`[Geocoding/SE] Nominatim ${e.status} för "${cleaned}" — ej cachat`);
                return null;
            }
            throw e;
        }
    }

    // 1. Bas-cachens svar återanvänds BARA om det klarar stadsvalideringen.
    //    Cachen är förgiftad med 90-dagars felträffar (bare "S:t Nikolai kyrka"
    //    → Örebro) — sådana släpps inte igenom, men bas-nyckeln lämnas orörd
    //    (den kan vara "rätt" för anropare utan nearCity-kontext).
    const cached = geocodeCacheGet(cleaned);
    if (cached && cached.ok && cached.ageDays < 90 && accept(cached.lat, cached.lng)) {
        return [cached.lat, cached.lng, (cached.precision as GeoPrecision | null)];
    }

    // 2. Stads-ankrad variant med egen cache-nyckel (svaret gäller PER stad).
    const anchored = cleaned.toLowerCase().includes(nearCity.toLowerCase())
        ? cleaned
        : `${cleaned}, ${nearCity}`;
    const nearKey = `near:${nearCity.toLowerCase()}|${anchored.toLowerCase()}`;
    const nearCached = geocodeCacheGet(nearKey);
    if (nearCached && (nearCached.ok ? nearCached.ageDays < 90 : nearCached.ageDays < 14)) {
        // Validera även denna — nycklar skrivna före valideringen kan vara fel.
        if (nearCached.ok && accept(nearCached.lat, nearCached.lng)) {
            return [nearCached.lat, nearCached.lng, (nearCached.precision as GeoPrecision | null)];
        }
        if (!nearCached.ok) return null;
        // ok men fel stad → fall igenom till live-omkörning (skriver om nyckeln)
    }

    try {
        const result = await geocodeVenueSwedenLive(anchored, accept, nearCity, cityCenter ?? undefined);
        geocodeCacheSet(nearKey, result);
        if (!result) {
            console.log(`[Geocoding/SE] "${anchored}" underkänd av nearCity-validering (${nearCity}, max ${NEAR_CITY_MAX_KM} km)`);
        }
        return result;
    } catch (e) {
        if (e instanceof NominatimHttpError) {
            console.warn(`[Geocoding/SE] Nominatim ${e.status} för "${anchored}" — ej cachat`);
            return null;
        }
        throw e;
    }
}

/**
 * Själva Nominatim-kedjan, utan cache. Anropa geocodeVenueSweden istället.
 * accept-predikatet (nearCity-validering) appliceras på ALLA steg — även
 * suffix- och stads-skanningsfallbacken får inte returnera fel stad.
 * Varje träff märks med GeoPrecision — degraderingen till stadsnivå får
 * aldrig mer ske tyst (Växjö-granskningen 24/8).
 */
async function geocodeVenueSwedenLive(
    cleaned: string,
    accept?: (lat: number, lng: number) => boolean,
    cityHint?: string,
    anchor?: [number, number],
): Promise<GeoHit | null> {
    // Försök 0: SCB:s tätortsregister — när frågan i praktiken är "ort(, stad)"
    // slås centroiden upp LOKALT (CC0-data, ingen Nominatim). Gäller bara när
    // huvudsegmentet är hela informationen (resten stadssuffix).
    const headSeg = cleaned.split(',')[0].trim();
    const restCityOnly = suffixQueries(cleaned).every(sfx => isCityOnlyQuery(sfx, cityHint));
    if (headSeg.length >= 4 && !/\d/.test(headSeg) && restCityOnly && !isCityOnlyQuery(headSeg, cityHint)) {
        const t = lookupTatortNear(headSeg, anchor?.[0], anchor?.[1]);
        if (t && (!accept || accept(t[0], t[1]))) {
            console.log(`[Geocoding/SE] Tätortsregistret "${headSeg}": [${t[0]}, ${t[1]}]`);
            return [t[0], t[1], 'ort-centroid'];
        }
    }

    await new Promise(r => setTimeout(r, NOMINATIM_DELAY_MS));

    // Försök 1: full fråga. En ren stadsnamnsfråga ("Växjö") ÄR en centroid.
    let result = await nominatimSearchSweden(cleaned, accept);
    if (result) {
        console.log(`[Geocoding/SE] Found "${cleaned}": [${result[0]}, ${result[1]}]`);
        return [result[0], result[1], isCityOnlyQuery(cleaned, cityHint) ? 'stad-centroid' : classifyQueryPrecision(cleaned)];
    }

    // Försök 2: suffixkedjan — mellansegmenten FÖRE sista delen, så
    // "VAIS-torpet, Fylleryd, Växjö" provar "Fylleryd, Växjö" (rätt skog)
    // innan den ger upp till "Växjö" (kommuncentroiden). Rena stads-suffix
    // SPARAS till sist — första-ords-orten (2b) måste få chansen före dem,
    // annars vinner centroiden över "Gemla, Växjö".
    const citySuffixes: string[] = [];
    for (const sfx of suffixQueries(cleaned)) {
        if (isCityOnlyQuery(sfx, cityHint)) { citySuffixes.push(sfx); continue; }
        // Sista segmentet ensamt utan stadskontext är frågans ANKARSTAD, inte
        // en ort i platsnamnet: "Sturefors bibliotek, Söderköping" (konsortiets
        // medlemsort) gav Söderköpings mittpunkt märkt som ort-centroid, och den
        // vann över allt annat (#247). Ort-centroid betyder en ort som är mer
        // specifik än eventets stad — den kräver en stad att jämföra med.
        const anchorTown = !sfx.includes(',') && !cityHint;
        const sfxHead = sfx.split(',')[0].trim();
        const tt = sfxHead.length >= 4 && !/\d/.test(sfxHead)
            ? lookupTatortNear(sfxHead, anchor?.[0], anchor?.[1]) : null;
        if (tt && (!accept || accept(tt[0], tt[1]))) {
            console.log(`[Geocoding/SE] Tätortsregistret (suffix) "${sfxHead}": [${tt[0]}, ${tt[1]}]`);
            return [tt[0], tt[1], anchorTown ? 'stad-centroid' : 'ort-centroid'];
        }
        await new Promise(r => setTimeout(r, NOMINATIM_DELAY_MS));
        const gata = classifyQueryPrecision(sfx) === 'gata';
        // Ett mellansegment utan husnummer ska vara en by/ort ("Fylleryd,
        // Växjö"), inte "Arenan, Klippan" (#247).
        result = await nominatimSearchSweden(sfx, accept, !gata);
        // Mellansegmentet gav bara stadens mitt: ingen by — låt 2a/2b försöka.
        if (result && !gata && !anchorTown && isCityItself(result, anchor)) continue;
        if (result) {
            const precision: GeoPrecision = gata ? 'gata' : anchorTown ? 'stad-centroid' : 'ort-centroid';
            console.log(`[Geocoding/SE] Found suffix "${sfx}" (${precision}): [${result[0]}, ${result[1]}]`);
            return [result[0], result[1], precision];
        }
    }

    // Försök 2a: platsnamnet UTAN stadsankaret ("Ovikens gamla kyrka"):
    // platsen ligger i en grannkommun. Bara med accept-predikatet som vakt.
    if (cityHint && accept) {
        const solo = standaloneVenueQuery(cleaned, cityHint);
        if (solo) {
            await new Promise(r => setTimeout(r, NOMINATIM_DELAY_MS));
            result = await nominatimSearchSweden(solo, accept);
            if (result) {
                console.log(`[Geocoding/SE] Found venue without city "${solo}": [${result[0]}, ${result[1]}]`);
                return [result[0], result[1], classifyQueryPrecision(solo)];
            }
        }
    }

    // Försök 2b: första ordet i platsnamnet som ort ("Gemla bibliotek" →
    // "Gemla, Växjö"). Bara med stadskontext, och accept-predikatet vaktar.
    if (cityHint) {
        const fw = firstWordPlaceQuery(cleaned, cityHint);
        if (fw) {
            const fwOrt = fw.split(',')[0].trim();
            const ft = lookupTatortNear(fwOrt, anchor?.[0], anchor?.[1]);
            if (ft && (!accept || accept(ft[0], ft[1]))) {
                console.log(`[Geocoding/SE] Tätortsregistret (första ordet) "${fwOrt}": [${ft[0]}, ${ft[1]}]`);
                return [ft[0], ft[1], 'ort-centroid'];
            }
            await new Promise(r => setTimeout(r, NOMINATIM_DELAY_MS));
            result = await nominatimSearchSweden(fw, accept, true);
            // Bara bebyggelse (isSettlementResult). Och Nominatim tappar byn och svarar med staden ("Storfors, Arvika" →
            // Arvika): det är ingen by, och kedjan ska gå vidare.
            if (result && !isCityItself(result, anchor)) {
                console.log(`[Geocoding/SE] Found first-word place "${fw}": [${result[0]}, ${result[1]}]`);
                return [result[0], result[1], 'ort-centroid'];
            }
        }
    }

    // Försök 2c: de uppskjutna stads-suffixen — ärligt märkta som centroid.
    // Stadsmittpunkten, inte Nominatims svar på "Vilhelmina": det är ofta
    // kommunens mitt, mil från orten (se reconcileCityCentroid).
    for (const sfx of citySuffixes) {
        const c = await geocodeCityCentroid(sfx.replace(/,\s*(sverige|sweden)\s*$/i, '').trim());
        if (c && (!accept || accept(c[0], c[1]))) {
            console.log(`[Geocoding/SE] City-suffix fallback "${sfx}": [${c[0]}, ${c[1]}]`);
            return [c[0], c[1], 'stad-centroid'];
        }
    }

    // Försök 3: skanna query efter inbäddad stad (hanterar "Foajén - Örebro Konserthus" etc.)
    const foundCity = SWEDISH_GEO_CITIES.find(c => {
        const pattern = new RegExp(`\\b${c}\\b`, 'i');
        return pattern.test(cleaned);
    });
    if (foundCity) {
        const withCity = cleaned.toLowerCase().endsWith(foundCity.toLowerCase())
            ? cleaned
            : `${cleaned}, ${foundCity}`;
        if (withCity !== cleaned) {
            await new Promise(r => setTimeout(r, NOMINATIM_DELAY_MS));
            result = await nominatimSearchSweden(withCity, accept);
            if (result) {
                console.log(`[Geocoding/SE] Found via city-scan "${withCity}": [${result[0]}, ${result[1]}]`);
                return [result[0], result[1], classifyQueryPrecision(withCity)];
            }
        }
        // Sista chansen: bara stadsnamnet — STAD-NIVÅ, märks som centroid.
        const c = await geocodeCityCentroid(foundCity);
        if (c && (!accept || accept(c[0], c[1]))) {
            console.log(`[Geocoding/SE] City-level fallback "${foundCity}": [${c[0]}, ${c[1]}]`);
            return [c[0], c[1], 'stad-centroid'];
        }
    }

    // Försök 4 (sista utvägen): ORTNAMN INBÄDDAT I STRÄNGEN, mot hela
    // SCB-tätortsregistret. Paraply-källorna sätter arrangören som plats —
    // "Naturskyddsföreningen i Töreboda", "Mariestads Naturskyddsförening" —
    // och då failar allt ovan. Försök 3 skannar bara SWEDISH_GEO_CITIES (~95
    // orter); registret har 2 017. Mätning 9/9 2026: 1 588 kommande event låg
    // helt utan koordinat och 555 av dem bar ett tätortsnamn på det här viset.
    // Ortcentroid, alltså — märks som sådan och aldrig som en exakt plats.
    const embedded = findTatortInText(cleaned);
    if (embedded && (!accept || accept(embedded.lat, embedded.lng))) {
        console.log(`[Geocoding/SE] Inbäddat ortnamn "${embedded.name}" i "${cleaned}": [${embedded.lat}, ${embedded.lng}]`);
        return [embedded.lat, embedded.lng, 'ort-centroid'];
    }

    console.log(`[Geocoding/SE] No results for "${cleaned}".`);
    return null;
}

/**
 * STRIKT Sverige-geokodning — EN Nominatim-fråga med hela strängen, ingen
 * komma-tail- eller stads-fallback. För geo-refine: en fallback hade bara
 * flyttat eventet från ett stadscentrum-kluster till ett annat (kommun-
 * centroiden). Antingen träffar hela "Venue, Stad"-frågan en POI, eller null.
 * Cachas med egen nyckel så den inte blandas med fallback-kedjans svar.
 */
export async function geocodeVenueSwedenStrict(rawQuery: string): Promise<[number, number] | null> {
    if (!rawQuery) return null;
    if (isForeignAddress(rawQuery)) return null;
    const cleaned = rawQuery.trim().replace(/\s+/g, ' ');
    if (cleaned.length < 3) return null;

    const key = `strict:${cleaned.toLowerCase()}`;
    const cached = geocodeCacheGet(key);
    if (cached && (cached.ok ? cached.ageDays < 90 : cached.ageDays < 14)) {
        return cached.ok ? [cached.lat, cached.lng] : null;
    }

    await new Promise(r => setTimeout(r, NOMINATIM_DELAY_MS));
    try {
        const result = await nominatimSearchSweden(cleaned);
        geocodeCacheSet(key, result);
        return result;
    } catch (e) {
        if (e instanceof NominatimHttpError) {
            console.warn(`[Geocoding/SE] Nominatim ${e.status} för strict "${cleaned}" — ej cachat`);
            return null;
        }
        throw e;
    }
}

/**
 * Strukturerad gatuadress-geokodning — för geo-refine när vi har en explicit
 * adress ("Storgatan 12") + stad. Till skillnad från geocodeVenueSweden finns
 * INGEN stads-fallback här: antingen får vi en adress-precis träff eller null.
 * Cachas i geocode_cache med strukturerad nyckel.
 */
export async function geocodeStreetSweden(street: string, city: string): Promise<[number, number] | null> {
    if (!street || !city) return null;
    if (isForeignAddress(`${street}, ${city}`)) return null;

    const key = `street:${street.trim().toLowerCase()}|${city.trim().toLowerCase()}`;
    const cached = geocodeCacheGet(key);
    if (cached && (cached.ok ? cached.ageDays < 90 : cached.ageDays < 14)) {
        return cached.ok ? [cached.lat, cached.lng] : null;
    }

    await new Promise(r => setTimeout(r, NOMINATIM_DELAY_MS));
    let result: [number, number] | null = null;
    try {
        const url = 'https://nominatim.openstreetmap.org/search?format=json&limit=3&countrycodes=se'
            + `&street=${encodeURIComponent(street)}&city=${encodeURIComponent(city)}`;
        const res = await fetch(url, {
            headers: { 'User-Agent': 'VadkulScraperBot/1.0 (admin@vadkul.se)' },
        });
        // HTTP-fel (429/5xx) = transient — returnera null UTAN att cacha miss
        if (!res.ok) {
            console.warn(`[Geocoding/SE] Nominatim ${res.status} för street "${street}, ${city}" — ej cachat`);
            return null;
        }
        const data: any = await res.json();
        for (const hit of data ?? []) {
            const lat = parseFloat(hit.lat);
            const lng = parseFloat(hit.lon);
            if (isInNordic(lat, lng)) { result = [lat, lng]; break; }
        }
    } catch {
        // nätfel = transient → ej cachat
        return null;
    }

    geocodeCacheSet(key, result);
    return result;
}

export interface ReverseGeocodeResult {
    /** Hela display-strängen från Nominatim (t.ex. "Vida Arena, Lyckhems väg, Växjö, ...") */
    displayName: string;
    /** city / town / village (best-effort, kan vara null när Nominatim bara har municipality) */
    city: string | null;
    countryCode: string | null;
}

/**
 * Reverse-geokoda en koordinat via Nominatim. Respekterar 1 req/sec.
 * Returnerar null vid HTTP-fel eller tomt svar — kallaren får anta "okänt".
 */
export async function reverseGeocode(lat: number, lng: number): Promise<ReverseGeocodeResult | null> {
    if (!lat && !lng) return null;
    await new Promise(r => setTimeout(r, NOMINATIM_DELAY_MS));
    const url = `https://nominatim.openstreetmap.org/reverse?lat=${lat}&lon=${lng}&format=json&zoom=14&addressdetails=1`;
    try {
        const res = await fetch(url, {
            headers: { 'User-Agent': 'VadkulScraperBot/1.0 (admin@vadkul.se)' },
        });
        if (!res.ok) return null;
        const data: any = await res.json();
        if (!data || !data.display_name) return null;
        const a = data.address || {};
        const city = a.city || a.town || a.village || a.municipality || a.county || null;
        const countryCode = (a.country_code || '').toLowerCase() || null;
        return {
            displayName: data.display_name,
            city,
            countryCode,
        };
    } catch {
        return null;
    }
}
