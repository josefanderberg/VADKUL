import { readFile } from 'fs/promises';
import path from 'path';
import { emojiForCategory } from '@/utils/categories';
import { classifySource } from '@/utils/sources';
import { planCategoryChips, CATEGORY_PAGE_MIN_BIG } from '@/utils/categoryChips';
import { usableImageUrl } from '@/lib/deepLinkEventIndex';
import { isAffiliateUrl } from '@/utils/ticketmasterEvent';
import { applyVenueFixInPlace } from '@/data/venueFixes';
import { buildCardIndex } from '@/utils/eventKey';
import { organizerPageSlug } from '@/utils/organizerPages';
import { ärJulmarknadSäsong, antalJulmarknader, julmarknadsLedning } from './julmarknader';

// Stadssidornas dataunderlag. Läser samma events-JSON som kartan använder som
// fallback (public/events-*.json) — vid BUILD, så sidorna är helt statiska.
// Datat uppdateras alltså vid deploy; kartan själv hämtar färskare data via
// Firestore-aggregaten i drift. För SEO räcker deploy-takten gott.

// Stadslistan (City + CITIES) bor sedan 2/9 i utils/cityPages — klientsäker
// (ingen fs) så kartans stadsnamns-länk kan slå upp närmaste stadssida.
// Re-exporteras här så stadssidorna, sitemapen och API-routerna importerar
// som förut.
import { CITIES, type City } from '@/utils/cityPages';
export { CITIES };
export type { City };

// "I {stad}" = inom den här radien från stadskärnan. 35 km täcker pendlings-
// omland utan att t.ex. Malmö-sidan fylls av Helsingborg.
export const CITY_RADIUS_KM = 35;
// Småorternas radie är snävare: 20 km är ett rimligt "med omnejd" för en
// mindre ort — 35 km hade dammsugit grannstädernas utbud och gjort sid-
// rubriken osann (tätortsandelsgolvet ovan räknades mot just 20 km).
export const SMALL_TOWN_RADIUS_KM = 20;
// Under så här få event är en småortssida tunnare än den gör nytta — sidan
// byggs fortfarande (länkar ska inte 404:a) men får noindex och hålls ur
// sitemapen tills utbudet kommer tillbaka. Säsongsvakt: golvet på 40 event
// är satt på septemberdata, och t.ex. Borgholm i november är en annan sak.
export const MIN_INDEXABLE_EVENTS = 15;

export type CityEvent = {
    id: string;
    title: string;
    time: string; // ISO-sträng (UTC)
    hasSpecificTime: boolean;
    /** Eventets koordinat — kart-heron placerar brickor med den. */
    lat: number;
    lng: number;
    locationName: string;
    category: string;
    emoji: string;
    hostName?: string;
    /** Arrangörssidans slug (/arrangor/<slug>) när eventet har en sådan -
     *  utils/organizerPages. Värdnamnet i utfällningen länkar dit. */
    hostSlug?: string;
    coverImage?: string;
    price?: string;
    attendees?: number;
    /** Kort beskrivning (max ~300 tecken, trimmad vid inläsning) — används i
     *  sidornas schema.org-Event så Google får description-fältet. */
    description?: string;
    /** Hur många gånger samma (normaliserade) titel förekommer i HELA datat.
     *  1 = engångshändelse; 400 = rutinverksamhet typ "sommarcafé". Grunden
     *  för rekommendations-rankingen. */
    repeatCount: number;
    /** 🔥 Populär — klassad av pipelinen (apps/scraper utils/popularEvent),
     *  bakad i events-destinations.json. Utelämnas när inte populär. */
    pop?: boolean;
    /** AFFILIATELÄNKEN (Impact-redirecten ur cards-lagrets url) — bara på
     *  biljettevent där klicket ger provision (utils/ticketmasterEvent.
     *  isAffiliateUrl). Stadssidornas BOKA-knapp + guldkant (Josef 10/9). */
    bookUrl?: string;
    /** Gilla-antal (eventStats.likes) bakat i aggregatet - bara på event med
     *  minst en gillning. Upp till ett dygn gammalt; radernas hjärtan
     *  justerar egna tryck optimistiskt (utils/likeCount). */
    likes?: number;
    /** true = koordinaten är bara stadens/ortens mittpunkt: ingen
     *  vägbeskrivning i utfällningen (#306). */
    approxGeo?: boolean;
};

type RawDest = {
    id: string; title: string; time: string; hasSpecificTime: boolean;
    lat: number; lng: number; locationName: string; category: string;
    /** 🔥-flaggan ur aggregatet — bara på flaggade event. */
    pop?: boolean;
    /** Gilla-antalet ur aggregatet - bara på event med minst en gillning. */
    likes?: number;
    /** FINNS INTE i events-destinations.json — bara i kartans min-lager, där en
     *  LLM valt en fri emoji per event. Stod som `emoji: string` fram till 1/9,
     *  vilket dolde att stadssidorna visade 📍 på varje rad. Optional nu, och
     *  emojin härleds ur category vid mappningen nedan. */
    emoji?: string;
};
/** Kortlagret i något av sina två format: `h` = slankt (hash), `id` = gammalt. */
type RawCard = { id?: string; h?: string; hostName?: string; coverImage?: string; price?: string; attendees?: number; url?: string; approxGeo?: boolean };

// Speglas av normTitlePop i apps/scraper/src/utils/popularEvent.ts (🔥-
// klassningens repeatCount) — ändras den ena måste den andra med.
const normTitle = (t: string) => t.toLowerCase().replace(/[^a-z0-9åäö]+/g, ' ').trim();

// Bildvakten (data:-platshållare, rotrelativa sökvägar, port-mismatch) delas
// med /api/event — EN implementation, EN testsvit: usableImageUrl i
// lib/deepLinkEventIndex. Historiken (Search Console 9/8, Uppsala 1/9) bor där.

// Modulnivå-cache: JSON-filerna (~21k event) läses en gång per build-process,
// inte en gång per stad.
let dataPromise: Promise<{ dests: RawDest[]; card: (destId: string) => RawCard | undefined; descs: Map<string, string>; titleFreq: Map<string, number>; updatedAt: string }> | null = null;

function loadData() {
    if (!dataPromise) {
        dataPromise = (async () => {
            const pub = (f: string) => readFile(path.join(process.cwd(), 'public', f), 'utf8');
            const [destRaw, cardRaw, descRaw] = await Promise.all([
                pub('events-destinations.json'),
                pub('events-cards.json'),
                // Beskrivningarna är trevliga-att-ha (schema.org) — saknas
                // filen ska stadssidorna INTE krascha.
                pub('events-descriptions.json').catch(() => null),
            ]);
            const destJson = JSON.parse(destRaw) as { updatedAt?: string; events: RawDest[] };
            // Verifierade venue-koordinater tvingas även i build-datat (Piteå
            // 5/9): deploy-snapshoten kan vara dragen mitt i ett fel-aggregat.
            for (const e of destJson.events) applyVenueFixInPlace(e);
            const cardJson = JSON.parse(cardRaw) as { events: RawCard[] };
            // Tolerant uppslag: aggregatet kan vara i gammalt eller slankt format
            // beroende på när minin senast byggde om det (se utils/eventKey).
            const card = buildCardIndex(cardJson.events);
            // Beskrivningslagret är { data: { [id]: text } }. Trimmas hårt här
            // (en gång per build) — schemat behöver en aptitretare, inte hela
            // programtexten i varje sidas JSON-LD.
            const descs = new Map<string, string>();
            if (descRaw) {
                const descJson = JSON.parse(descRaw) as { data?: Record<string, string> };
                for (const [id, text] of Object.entries(descJson.data ?? {})) {
                    const t = (text || '').replace(/\s+/g, ' ').trim();
                    if (t.length < 20) continue; // för kort för att vara en beskrivning
                    descs.set(id, t.length > 300 ? `${t.slice(0, 297).replace(/\s+\S*$/, '')}…` : t);
                }
            }
            // Global titel-frekvens (hela Sverige, inte per stad): en "vägkyrka"
            // är rutin även om den bara finns en gång i just den här staden.
            const titleFreq = new Map<string, number>();
            for (const e of destJson.events) {
                const k = normTitle(e.title);
                titleFreq.set(k, (titleFreq.get(k) ?? 0) + 1);
            }
            return { dests: destJson.events, card, descs, titleFreq, updatedAt: destJson.updatedAt ?? new Date().toISOString() };
        })();
    }
    return dataPromise;
}

/** Storcirkelavstånd i km — exporterad för "fler städer"-länkarnas närhetsurval. */
export function distKm(lat1: number, lng1: number, lat2: number, lng2: number) {
    const R = 6371;
    const toRad = (d: number) => (d * Math.PI) / 180;
    const dLat = toRad(lat2 - lat1);
    const dLng = toRad(lng2 - lng1);
    const a = Math.sin(dLat / 2) ** 2 +
        Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(a));
}

// Närmsta-stad-tilldelning: varje event tillhör EN stad — den närmaste vars
// radie (35 km, småorter 20 km) det ligger inom. Utan detta överlappade
// radierna så att t.ex. hela Stockholms utbud även räknades in i Södertälje:
// topplistan dubbelräknade och stadssidorna mixades ihop. Byggs en gång per
// build-process.
//
// KÄLLFILTRET (1/9): opt-in-källorna (Svenska kyrkan/PRO/Korpen) räknas bort
// här — stadssidorna är utloggade ytor och ska visa samma utbud som kartan
// visar en utloggad besökare (categoryDefaults: inga opt-in förvalda). Innan
// filtret var 39 % av eventen på sidorna sådant kartan döljer, och siffrorna
// i metadata/FAQ ljög mot Google-besökaren. Klassningen går på event-URL:ens
// värdnamn precis som kartans filter — destinationslagrets id ÄR url:en.
// Tilldelningen körs i TVÅ hinkar med samma närmsta-stad-regel: SEO-ytornas
// event (utan opt-in-källorna) och opt-in-eventen (Svenska kyrkan/PRO/Korpen),
// som bara serveras som stadens opt-in.json när växeln på sidan slås på
// (Josef 2/9) — de ska aldrig in i server-HTML, siffror eller metadata.
function assignNearestCity(keep: (e: RawDest) => boolean): Promise<Map<string, RawDest[]>> {
    return loadData().then(({ dests }) => {
        const bySlug = new Map<string, RawDest[]>(CITIES.map(c => [c.slug, []]));
        for (const e of dests) {
            if (!e.lat || !e.lng) continue;
            if (!keep(e)) continue;
            let best: City | null = null;
            let bestD = Infinity;
            for (const c of CITIES) {
                const d = distKm(c.lat, c.lng, e.lat, e.lng);
                const limit = c.small ? SMALL_TOWN_RADIUS_KM : CITY_RADIUS_KM;
                if (d <= limit && d < bestD) { best = c; bestD = d; }
            }
            if (best) bySlug.get(best.slug)!.push(e);
        }
        return bySlug;
    });
}
let assignPromise: Promise<Map<string, RawDest[]>> | null = null;
function assignEvents() {
    // opt-in-källa → inte på SEO-ytorna
    if (!assignPromise) assignPromise = assignNearestCity(e => !classifySource(e.id));
    return assignPromise;
}
let assignOptInPromise: Promise<Map<string, RawDest[]>> | null = null;
function assignOptInEvents() {
    if (!assignOptInPromise) assignOptInPromise = assignNearestCity(e => !!classifySource(e.id));
    return assignOptInPromise;
}

/** Stadens kommande event (närmsta-stad-tilldelade, tidssorterade).
 *  "Kommande" = IDAG eller senare (svensk tid) — inte `time >= nu`: scrapade
 *  event har ofta midnatt som starttid, så en ren tidsjämförelse slänger hela
 *  dagens utbud så fort dagen börjat. */
export async function getCityEvents(city: City): Promise<{ events: CityEvent[]; updatedAt: string }> {
    return upcomingCityEvents(city, await assignEvents());
}

/** Stadens kommande OPT-IN-event (Svenska kyrkan/PRO/Korpen) — för stadens
 *  opt-in.json (route handler) och Fler-radens siffror, aldrig för sidornas
 *  HTML-lista, intro-siffror eller metadata. */
export async function getCityOptInEvents(city: City): Promise<{ events: CityEvent[]; updatedAt: string }> {
    return upcomingCityEvents(city, await assignOptInEvents());
}

/** Antal event per opt-in-källa ('svenskakyrkan' | 'pro' | 'korpen'). */
export function countBySource(events: CityEvent[]): Record<string, number> {
    const totals: Record<string, number> = {};
    for (const e of events) {
        const k = classifySource(e.id);
        if (k) totals[k] = (totals[k] ?? 0) + 1;
    }
    return totals;
}

async function upcomingCityEvents(city: City, assigned: Map<string, RawDest[]>): Promise<{ events: CityEvent[]; updatedAt: string }> {
    const { card: lookupCard, descs, titleFreq, updatedAt } = await loadData();
    const todayK = dayKey(new Date().toISOString());
    const events = (assigned.get(city.slug) ?? [])
        .filter(e => dayKey(e.time) >= todayK)
        .sort((a, b) => Date.parse(a.time) - Date.parse(b.time))
        .map(e => {
            const card = lookupCard(e.id);
            // Slanka kortlagret skickar url bara när publicUrl() skrivit om den;
            // annars ÄR destinations-id:t länken. Utan fallbacken skulle ett
            // event vars råa url redan är en affiliate-länk tappa BOKA-knappen.
            const href = card?.url ?? e.id;
            return {
                id: e.id,
                title: e.title,
                time: e.time,
                hasSpecificTime: !!e.hasSpecificTime,
                lat: e.lat,
                lng: e.lng,
                locationName: e.locationName,
                category: e.category,
                // Kategorins emoji när eventet saknar egen (= alltid, i det
                // här lagret). 📍-fallbacken nedströms blir därmed död kod.
                emoji: e.emoji || emojiForCategory(e.category),
                hostName: card?.hostName || undefined,
                hostSlug: organizerPageSlug(card?.hostName, e.id) ?? undefined,
                coverImage: usableImageUrl(card?.coverImage),
                price: card?.price || undefined,
                attendees: card?.attendees || undefined,
                description: descs.get(e.id),
                repeatCount: titleFreq.get(normTitle(e.title)) ?? 1,
                pop: e.pop || undefined,
                bookUrl: isAffiliateUrl(href) ? href : undefined,
                likes: e.likes || undefined,
                approxGeo: card?.approxGeo || undefined,
            };
        });
    return { events, updatedAt };
}

// ── Rekommenderade event ──────────────────────────────────────────────────────
// Rankar stadens event efter "unikt + viktigt att känna till" i stället för
// tidsordning. Helt heuristiskt vid build, ingen AI. Tyngsta signalen är
// UNIKHET: titlar som återkommer många gånger i datat (sommarcafé 400×,
// vägkyrka 214×, morgonbön 98×…) är rutinverksamhet, inte händelser. Därtill
// belönas bild, biljettpris, värd, händelse-ord (festival/premiär/…), närhet
// i tid och KVÄLLSTID — de bästa eventen börjar oftast kl 19–20, medan
// morgon/dagtid mest är rutinverksamhet. Vikterna är känsel, inte vetenskap —
// justera fritt.

// Speglas (tillsammans med ROUTINE_WORDS nedan) i apps/scraper/src/utils/
// popularEvent.ts — 🔥-klassningen använder samma ordlistor. Ändras den ena
// måste den andra med.
const SPECIAL_WORDS = /festival|premiär|vernissage|invigning|turné|mässa|stand.?up|konsert|final|release|cirkus|opera|musikal|nationaldag|midsommar|utställning|föreställning/;

// Rutinverksamhet som ska bort även när titeln råkar vara unik (varje församling
// namnger sin "öppen kyrka" lite olika → repeatCount biter inte). Medvetet
// smal — "mässa"/"konsert i kyrkan" ska INTE straffas.
const ROUTINE_WORDS = /gudstjänst|morgonbön|middagsbön|aftonbön|vägkyrka|sommarkyrka|öppen kyrka|sommarcafé|drop.?in|öppen förskola|språkcafé|stickcafé|promenadgrupp|bokcirkel/;

function scoreEvent(e: CityEvent, now: number): number {
    let s = 0;
    // Unikhet — engångstitel = riktig händelse, mångfaldig titel = rutin.
    s += e.repeatCount <= 1 ? 30 : -12 * Math.log2(e.repeatCount);
    if (e.coverImage) s += 14;          // arrangören har lagt jobb på eventet
    if (e.price) s += 6;                // biljettbelagt = arrangemang, inte drop-in
    if ((e.attendees ?? 0) > 0) s += 10;
    if (e.hasSpecificTime) s += 4;
    if (e.hostName) s += 3;
    // Kvällsbonus: riktiga arrangemang (konsert, föreställning, festival­kväll)
    // börjar oftast kl 19–20 — dagtid är mer rutin. Topp 19–20, avtrappat runt.
    if (e.hasSpecificTime) {
        const h = hourOf(e.time);
        if (h === 19 || h === 20) s += 12;
        else if (h === 18 || h === 21) s += 7;
        else if (h === 17 || h === 22) s += 3;
    }
    const nt = normTitle(e.title);
    if (SPECIAL_WORDS.test(nt)) s += 10;
    if (ROUTINE_WORDS.test(nt)) s -= 20;
    const days = (Date.parse(e.time) - now) / 86_400_000;
    s += 14 * Math.exp(-days / 12);     // snart slår långt-fram, mjukt avtagande
    return s;
}

/** Poängfloor för att alls rekommenderas — hellre en kort lista än utfylld. */
const MIN_RECOMMEND_SCORE = 18;

// Dedup-nyckel: samma händelse i flera upplagor ("Föreställning 6"/"…7",
// "EFTERFESTEN FREDAG"/"…LÖRDAG") ska bara ta EN rekommendationsplats —
// siffror och veckodagar strippas ur titeln innan jämförelse.
const WEEKDAYS = new Set(['måndag', 'tisdag', 'onsdag', 'torsdag', 'fredag', 'lördag', 'söndag']);
const dedupKey = (t: string) =>
    normTitle(t).split(' ').filter(w => w && !WEEKDAYS.has(w) && !/^\d+$/.test(w)).join(' ');

/** Stadens topp-N "värda att känna till"-event, med spridning över
 *  kategorier/värdar/platser så listan inte blir åtta konserter från samma
 *  arrangör (eller samma festival under två namn). */
export function pickRecommended(events: CityEvent[], n = 8): CityEvent[] {
    const now = Date.now();
    const scored = events
        .map(e => ({ e, s: scoreEvent(e, now) }))
        .sort((a, b) => b.s - a.s);
    const picks: CityEvent[] = [];
    const perCat = new Map<string, number>();
    const perHost = new Map<string, number>();
    const seenTitle = new Set<string>();
    const seenPlaceDay = new Set<string>();
    for (const { e, s } of scored) {
        if (picks.length >= n || s < MIN_RECOMMEND_SCORE) break;
        const t = dedupKey(e.title);
        if (seenTitle.has(t)) continue;
        // Samma plats + samma dag = med stor sannolikhet samma arrangemang
        // under olika namn ("Fittja festival" + "Fittja Familjefestival").
        const pd = e.locationName ? `${e.locationName}|${dayKey(e.time)}` : '';
        if (pd && seenPlaceDay.has(pd)) continue;
        if ((perCat.get(e.category) ?? 0) >= 2) continue;
        const host = e.hostName ?? '';
        if (host && (perHost.get(host) ?? 0) >= 2) continue;
        picks.push(e);
        seenTitle.add(t);
        if (pd) seenPlaceDay.add(pd);
        perCat.set(e.category, (perCat.get(e.category) ?? 0) + 1);
        if (host) perHost.set(host, (perHost.get(host) ?? 0) + 1);
    }
    return picks;
}

/**
 * Antal kommande event i HELA landet — siffran i toppnavens kart-ingång
 * ("Se alla N event på kartan").
 *
 * ETT enda villkor utöver "kommande": eventet måste ha en koordinat.
 * Null island (0,0) döljs från kartan, så de eventen finns inte bakom
 * länken och ska inte räknas.
 *
 * OPT-IN-KÄLLORNA RÄKNAS MED (ägarbeslut 20/9). De var uteslutna först,
 * men Svenska kyrkan, PRO och Korpen ligger faktiskt PÅ kartan — de är
 * bara dolda som förval och tänds med ett kryss. Siffran lovar "alla event
 * på kartan", och då hör de dit: 17 639 av 49 647 är opt-in.
 *
 * Till skillnad från getCityCounts summeras inte städerna — radierna
 * överlappar, så det hade dubbelräknat.
 */
export async function getNationalUpcomingCount(): Promise<number> {
    const { dests } = await loadData();
    const todayK = dayKey(new Date().toISOString());
    let n = 0;
    for (const e of dests) {
        if (!e.lat || !e.lng) continue;        // null island syns inte på kartan
        if (dayKey(e.time) >= todayK) n++;
    }
    return n;
}

/** Antal kommande event per arrangörssida (slug) i hela landet - sitemapen
 *  tar med sidorna över ORGANIZER_PAGE_INDEX_MIN. Samma urval som sidan själv
 *  räknar i drift (app/(v1)/arrangor): koordinat, idag eller senare, och
 *  organizerPageSlug (inga opt-in-källor, inga plattformar). */
export async function getOrganizerPageCounts(): Promise<Map<string, number>> {
    const { dests, card } = await loadData();
    const todayK = dayKey(new Date().toISOString());
    const counts = new Map<string, number>();
    for (const e of dests) {
        if (!e.lat || !e.lng) continue;
        if (dayKey(e.time) < todayK) continue;
        const slug = organizerPageSlug(card(e.id)?.hostName, e.id);
        if (slug) counts.set(slug, (counts.get(slug) ?? 0) + 1);
    }
    return counts;
}

/** Antal kommande event per stad — för indexsidan och sitemapen. */
export async function getCityCounts(): Promise<{ city: City; count: number }[]> {
    const counts = await Promise.all(
        CITIES.map(async city => ({ city, count: (await getCityEvents(city)).events.length })),
    );
    return counts.sort((a, b) => b.count - a.count);
}

// ── Stad-för-stad-topplistan (indexsidan) ─────────────────────────────────────
// Sidan är statisk men ska kunna filtrera på "Idag"/"I helgen" — så vi bakar
// in antal per DAG (svensk tidszon) de närmaste dagarna, och låter klienten
// räkna ut vilka datum "idag"/"helgen" är mot riktiga klockan. Då pekar
// filtren rätt även om deployen är några dagar gammal (datat är förstås
// deploy-färskt, men dag-bucketarna hamnar inte fel).

export const DAY_COUNT_HORIZON_DAYS = 30;

export type CityShowcaseItem = {
    id: string;
    href: string;
    title: string;
    emoji: string;
    coverImage: string;
    locationName: string;
    /** T.ex. "Torsdag 17 juli · kl 19.00" — versaliserad dag, klockslag om känt. */
    when: string;
};

const SHOWCASE_SIZE = 10;
/** Färre bildsatta event än så → ingen bildspels-sektion alls för staden
 *  (samma tröskel-idé som Rekommenderat-karusellen: hellre ingen sektion än
 *  en tunn en). */
const MIN_SHOWCASE = 3;
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Bildsatta KOMMANDE event för stadsindexets "bildspel" (/evenemang) — de
 *  närmaste i tid som faktiskt har en omslagsbild (annars blir det inget
 *  bildspel att visa). `events` kommer redan tidssorterat från getCityEvents,
 *  så ordningen bevaras rakt av. */
function buildShowcase(events: CityEvent[]): CityShowcaseItem[] {
    const withImage = events.filter(e => !!e.coverImage);
    if (withImage.length < MIN_SHOWCASE) return [];
    return withImage.slice(0, SHOWCASE_SIZE).map(e => ({
        id: e.id,
        href: `/?event=${encodeURIComponent(e.id)}`,
        title: e.title,
        emoji: e.emoji || '📍',
        coverImage: e.coverImage!,
        locationName: e.locationName,
        when: cap(dayLabel(e.time)) + (e.hasSpecificTime ? ` · kl ${clockLabel(e.time)}` : ''),
    }));
}

export type CityDayCounts = {
    slug: string;
    name: string;
    population: number;
    total: number;
    /** 'YYYY-MM-DD' (svensk tid) → antal event den dagen. Bara dagar inom
     *  DAY_COUNT_HORIZON_DAYS tas med — 31 städer × 30 dagar är pyttelitet. */
    byDay: Record<string, number>;
    /** Bildsatta framtida höjdpunkter — "bildspelet" under staden på
     *  stadsindexet. Tom array döljer sektionen (för få bildsatta event). */
    showcase: CityShowcaseItem[];
};

export async function getCityDayCounts(): Promise<CityDayCounts[]> {
    const horizon = Date.now() + DAY_COUNT_HORIZON_DAYS * 86_400_000;
    return Promise.all(CITIES.map(async city => {
        const { events } = await getCityEvents(city);
        const byDay: Record<string, number> = {};
        for (const e of events) {
            if (Date.parse(e.time) > horizon) continue;
            const k = dayKey(e.time);
            byDay[k] = (byDay[k] ?? 0) + 1;
        }
        return {
            slug: city.slug, name: city.name, population: city.population,
            total: events.length, byDay,
            showcase: buildShowcase(events),
        };
    }));
}

// ── Kategorisidor ─────────────────────────────────────────────────────────────
// Sökvänliga kategorisidor per stad ("Konserter i Malmö", "Saker att göra med
// barn i Stockholm"). Bara kategorier med tydlig sökintention — `social` och
// `other` är för vaga för att fånga riktiga sökfraser. En sida genereras BARA
// när staden har ≥ MIN_CATEGORY_EVENTS kommande event i kategorin, så vi aldrig
// publicerar tunna/tomma sidor (Google straffar dem).
// Trösklarna bor i utils/categoryChips sedan 3/9 (chip 3, undersida 5/10) —
// den här konstanten är storstädernas undersidetröskel, kvar för importer.
export const MIN_CATEGORY_EVENTS = CATEGORY_PAGE_MIN_BIG;

export type CategoryPage = {
    slug: string;      // URL-segment: /evenemang/[stad]/[slug]
    dataKey: string;   // kategorinyckeln i eventdatat
    label: string;     // kort namn för länk-chips
    emoji: string;
    h1: (city: string) => string;
    intro: (city: string) => string; // vad sidan täcker, används i beskrivningen
    /** Substantiv i plural för löptext/FAQ ("Vilka {noun} är det i X idag?").
     *  `label` funkar inte där ("För barn" böjs inte). */
    noun: string;
    /** Årtalet efter stadsnamnet i titel och rubrik (#372): "Konserter &
     *  livemusik i Göteborg 2026". Bara där folk söker med årtal - Google
     *  Trends 8/12 2026: "loppis stockholm 2026", "hörby marknad 2026",
     *  "konserter 2027". Se categoryYears. */
    year?: boolean;
};

export const CATEGORY_PAGES: CategoryPage[] = [
    { slug: 'konserter', dataKey: 'music', label: 'Konserter', emoji: '🎵',
        h1: c => `Konserter & livemusik i ${c}`,
        intro: () => 'konserter, spelningar, festivaler och klubbkvällar',
        noun: 'konserter', year: true },
    { slug: 'barn', dataKey: 'family', label: 'För barn', emoji: '🧸',
        h1: c => `Saker att göra med barn i ${c}`,
        intro: () => 'sagostunder, familjedagar, lek och barnföreställningar',
        noun: 'barnaktiviteter' },
    { slug: 'sport', dataKey: 'sport', label: 'Sport & träning', emoji: '⚽',
        h1: c => `Sport & träning i ${c}`,
        intro: () => 'matcher, lopp, pass och prova-på-aktiviteter',
        noun: 'sportevenemang' },
    { slug: 'marknader', dataKey: 'market', label: 'Marknader', emoji: '🛍️',
        h1: c => `Marknader & loppisar i ${c}`,
        intro: () => 'marknader, loppisar, mässor och försäljningar',
        noun: 'marknader och loppisar', year: true },
    { slug: 'konst', dataKey: 'art', label: 'Konst', emoji: '🎨',
        h1: c => `Konst & utställningar i ${c}`,
        intro: () => 'utställningar, vernissager och gallerier',
        noun: 'utställningar' },
    { slug: 'teater', dataKey: 'stage', label: 'Teater & scen', emoji: '🎭',
        h1: c => `Teater, standup & scenkonst i ${c}`,
        intro: () => 'teater, standup, dans, opera och film',
        noun: 'föreställningar' },
    { slug: 'kurser', dataKey: 'course', label: 'Kurser', emoji: '📚',
        h1: c => `Kurser & föreläsningar i ${c}`,
        intro: () => 'kurser, föreläsningar, workshops och studiecirklar',
        noun: 'kurser och föreläsningar' },
    { slug: 'fest', dataKey: 'party', label: 'Fest & nattliv', emoji: '🎉',
        h1: c => `Fest & nattliv i ${c}`,
        intro: () => 'fester, klubbar och nattliv',
        noun: 'fester och klubbkvällar' },
    { slug: 'mat', dataKey: 'food', label: 'Mat & dryck', emoji: '🍽️',
        h1: c => `Mat & dryck i ${c}`,
        intro: () => 'matmarknader, provningar och matfestivaler',
        noun: 'matevenemang' },
];

export const categoryBySlug = (slug: string) => CATEGORY_PAGES.find(c => c.slug === slug);

/** Stads- och kategorisidornas <title> — EN källa, för både metadata och
 *  dokumenttiteln vid kategoribytet på plats (CategoryChips). */
// Sökfrasen ordagrant först ("vad händer i örebro idag", "... i helgen"),
// antalet sist (#463). Folk söker "idag" och "i helgen" i ungefär lika stor
// volym, och helgfrågorna var de som tappade mest i november 2026.
export const cityTitle = (cityName: string, count?: number) =>
    `Vad händer i ${cityName} idag och i helgen?${count ? ` ${count} evenemang` : ''}`;
export const categoryTitle = (cat: CategoryPage, cityName: string) => `${cat.h1(cityName)} — idag & i helgen`;

/** Marknadssidans julvariant (#364): se julmarknader.ts för varför och när.
 *  "marknader" och "loppisar" står kvar i alla tre, de bär sidans vanliga
 *  sökfraser. */
const JULMARKNADER: Pick<CategoryPage, 'h1' | 'intro' | 'noun'> = {
    h1: c => `Julmarknader, marknader & loppisar i ${c}`,
    intro: () => 'julmarknader, marknader, loppisar, mässor och försäljningar',
    noun: 'julmarknader, marknader och loppisar',
};

type SäsongsEvent = { category: string; title: string; time?: string };

/** Julmarknader bland eventen - 0 för andra kategorier och utanför säsongen. */
function julmarknaderPåSidan(cat: CategoryPage, events: readonly SäsongsEvent[], dagKey: string): number {
    return cat.dataKey === 'market' && ärJulmarknadSäsong(dagKey) ? antalJulmarknader(events) : 0;
}

/** Årtalen i kategorins egna event, i svensk tid: "2026", "2026/2027" när
 *  listan spänner över årsskiftet, eller tom sträng för kategorier utan
 *  `year` och för listor utan tider. Ur datat och inte ur kalendern: titeln
 *  ska säga det år som eventen på sidan faktiskt ligger i, också i december
 *  när konserterna mest är nästa års. Högst två år. */
export function categoryYears(cat: CategoryPage, events: readonly SäsongsEvent[]): string {
    if (!cat.year) return '';
    const år = new Set<string>();
    for (const e of events) if (e.category === cat.dataKey && e.time) år.add(dayKey(e.time).slice(0, 4));
    return [...år].sort().slice(0, 2).join('/');
}

/** Kategorin som den ska heta IDAG. Två saker kan ändra rubriken (h1, som
 *  också bär titeln via categoryTitle):
 *  - marknadssidan blir "Julmarknader, …" under säsongen när listan har
 *    minst en julmarknad (#364),
 *  - kategorier med `year` får årtalet efter stadsnamnet (#372).
 *  Annars kategorin oförändrad, samma objekt. `events` får vara stadens alla
 *  event eller bara kategorins. Slug, dataKey, label och emoji rörs aldrig -
 *  adressen och chippet är desamma året runt. */
export function seasonalCategory(cat: CategoryPage, events: readonly SäsongsEvent[], dagKey: string = todayKey()): CategoryPage {
    const säsong = julmarknaderPåSidan(cat, events, dagKey) > 0 ? { ...cat, ...JULMARKNADER } : cat;
    const år = categoryYears(cat, events);
    return år ? { ...säsong, h1: c => `${säsong.h1(c)} ${år}` } : säsong;
}

/** Första meningen i kategorisidans meta-beskrivning. Julvarianten leder
 *  med julmarknadernas eget antal - det är talet den som sökte "julmarknad
 *  <stad>" vill se i utdraget. */
export function categoryLead(cat: CategoryPage, events: readonly SäsongsEvent[], cityName: string, dagKey: string = todayKey()): string {
    const antal = events.filter(e => e.category === cat.dataKey).length;
    const jul = julmarknaderPåSidan(cat, events, dagKey);
    return jul > 0
        ? julmarknadsLedning(jul, antal, cityName)
        : `${antal} kommande evenemang: ${cat.intro(cityName)} i ${cityName} med omnejd.`;
}

/** Stadens kommande event i en kategori (tidssorterade). */
export async function getCityCategoryEvents(city: City, dataKey: string) {
    const { events, updatedAt } = await getCityEvents(city);
    return { events: events.filter(e => e.category === dataKey), updatedAt };
}

/** Stadens kategorichips (filter) + vilka som har en egen undersida — EN
 *  regel för stads- och kategorisidan (utils/categoryChips: chip från 3
 *  event, undersida från 5 i storstad / 10 i småort). */
export function getCityCategoryChips(city: City, events: CityEvent[]): { cat: CategoryPage; count: number; hasPage: boolean; indexable: boolean }[] {
    const perKey = new Map<string, number>();
    for (const e of events) perKey.set(e.category, (perKey.get(e.category) ?? 0) + 1);
    const byKey = new Map(CATEGORY_PAGES.map(c => [c.dataKey, c]));
    return planCategoryChips(CATEGORY_PAGES.map(c => c.dataKey), perKey, city.small)
        .map(p => ({ cat: byKey.get(p.dataKey)!, count: p.count, hasPage: p.hasPage, indexable: p.indexable }));
}

/** Alla (stad, kategori)-kombinationer värda en egen sida. Småorterna är MED
 *  sedan 3/9 (ägarbeslut, river 1/9-regeln "inga kategorisidor på småorter")
 *  — men med den högre tröskeln (CATEGORY_PAGE_MIN_SMALL), så bara kategorier
 *  med substans får en indexerbar sida; resten är chips som filtrerar på
 *  plats (getCityCategoryChips). indexable = över index-gränsen (#467);
 *  sitemapen tar bara dem, sidan själv sätter noindex på resten. */
export async function getCategoryCombos(): Promise<{ city: City; cat: CategoryPage; count: number; indexable: boolean }[]> {
    const combos: { city: City; cat: CategoryPage; count: number; indexable: boolean }[] = [];
    for (const city of CITIES) {
        const { events } = await getCityEvents(city);
        for (const { cat, count, hasPage, indexable } of getCityCategoryChips(city, events)) {
            if (hasPage) combos.push({ city, cat, count, indexable });
        }
    }
    return combos;
}

// Datum/tid i svensk tidszon — byggmaskinens zon ska inte spela roll.
const TZ = 'Europe/Stockholm';
const keyFmt = new Intl.DateTimeFormat('sv-SE', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' });
const labelFmt = new Intl.DateTimeFormat('sv-SE', { timeZone: TZ, weekday: 'long', day: 'numeric', month: 'long' });
const clockFmt = new Intl.DateTimeFormat('sv-SE', { timeZone: TZ, hour: '2-digit', minute: '2-digit' });

/** 'YYYY-MM-DD' i svensk tid — grupperingsnyckel per dag. */
export function dayKey(iso: string) { return keyFmt.format(new Date(iso)); }
/** T.ex. "onsdag 2 juli" (versaliseras i UI:t). */
export function dayLabel(iso: string) { return labelFmt.format(new Date(iso)); }
/** T.ex. "18.30". */
export function clockLabel(iso: string) { return clockFmt.format(new Date(iso)); }
/** T.ex. "Lör 11/7" — dagchipsen på stads-/kategorisidorna. */
export function shortDayLabel(iso: string) {
    const s = chipFmt.format(new Date(iso));
    return s.charAt(0).toUpperCase() + s.slice(1);
}
const chipFmt = new Intl.DateTimeFormat('sv-SE', { timeZone: TZ, weekday: 'short', day: 'numeric', month: 'numeric' });
/** Starttimme 0–23 i svensk tid. */
export function hourOf(iso: string) { return parseInt(hourFmt.format(new Date(iso)), 10); }
const hourFmt = new Intl.DateTimeFormat('sv-SE', { timeZone: TZ, hour: '2-digit', hourCycle: 'h23' });

// ── Sidtext ur datat (SEO) ────────────────────────────────────────────────────
// Folk googlar "vad händer i {stad} IDAG" och "konserter {stad} I HELGEN" —
// helpers nedan bakar de svaren ur eventdatat vid build (unik text per sida,
// dagsfärsk via den dagliga auto-deployen).

/** Dagens 'YYYY-MM-DD' (svensk tid) — vid build, dvs. deploydagens. */
export function todayKey() { return dayKey(new Date().toISOString()); }

/** Innevarande/nästa helgs dagnycklar: första lör/sön framåt + resten av den
 *  helgen. Pågår helgen redan (idag är lör/sön) = det som är kvar av den. */
export function weekendKeys(): string[] {
    const wdFmt = new Intl.DateTimeFormat('en-US', { timeZone: TZ, weekday: 'short' });
    const keys: string[] = [];
    for (let i = 0; i < 8; i++) {
        const d = new Date(Date.now() + i * 86_400_000);
        const wd = wdFmt.format(d);
        if (wd === 'Sat' || wd === 'Sun') keys.push(keyFmt.format(d));
        else if (keys.length) break; // helgen är slut
    }
    return keys;
}

/** Kommande veckans dagnycklar: idag + 6 dagar framåt. Intro-raden på
 *  stadssidorna säger "N i veckan" (Josef 11/8, ersatte "i helgen" —
 *  veckotalet visar volymen bättre). */
export function weekKeys(): string[] {
    const keys: string[] = [];
    for (let i = 0; i < 7; i++) keys.push(keyFmt.format(new Date(Date.now() + i * 86_400_000)));
    return keys;
}

/**
 * Sifferfrasen i sidornas metabeskrivning: " 9 idag, 8 i helgen, 53 i veckan."
 *
 * ORDNINGEN är ett ägarbeslut (Josef 20/8): helgen står kvar eftersom "i
 * helgen" är en egen sökfras folk faktiskt skriver, och veckotalet läggs
 * EFTER som volymmått (helgsiffran ensam är noll halva veckan och sa inget
 * om hur mycket som finns).
 *
 * Talen är ÖVERLAPPANDE delmängder, inte poster att summera: veckan = idag +
 * 6 dagar och rymmer både dagens och helgens event.
 *
 * Nolltal utelämnas — "0 i helgen" i ett sökresultat säljer ingenting. Och
 * veckotalet tas bara med när det säger något NYTT (större än både dagens och
 * helgens), annars blir det "3 idag, 3 i veckan" på tunna orter.
 *
 * Längden spelar roll: Google kapar utdraget vid ~155 tecken, och frasen ska
 * rymmas FÖRE svansen. Håll den kort om den byggs ut.
 */
export function countsSentence(today: number, weekend: number, week: number): string {
    const parts = [
        today > 0 ? `${today} idag` : '',
        weekend > 0 ? `${weekend} i helgen` : '',
        week > Math.max(today, weekend) ? `${week} i veckan` : '',
    ].filter(Boolean);
    return parts.length ? ` ${parts.join(', ')}.` : '';
}

/** Antal event som infaller på någon av dagarna. */
export function countByDayKeys(events: CityEvent[], keys: string[]): number {
    const set = new Set(keys);
    let n = 0;
    for (const e of events) if (set.has(dayKey(e.time))) n++;
    return n;
}

/** Platserna med flest kommande event — entitetsrik löptext ("Mest händer på
 *  Kalmar Slott, Larmtorget…"). Korta/tomma namn hoppas över, liksom kladdiga
 *  kompositsträngar ("Kackelstugan och Jonas Mat och Event, Rotaryklubb…") —
 *  komma eller överlängd = ingen ren platsentitet, förstör uppräkningen.
 *  `cityName` filtreras också bort: "Mest händer på … Växjö" på Växjö-sidan
 *  säger inget (skrapade event har ofta bara stadsnamnet som plats). */
export function topVenues(events: CityEvent[], cityName: string, n = 4): string[] {
    const freq = new Map<string, number>();
    const cityLc = cityName.toLowerCase();
    for (const e of events) {
        const name = e.locationName?.replace(/\s+/g, ' ').trim();
        if (!name || name.length < 3 || name.length > 40 || name.includes(',')) continue;
        if (name.toLowerCase() === cityLc) continue;
        freq.set(name, (freq.get(name) ?? 0) + 1);
    }
    return [...freq.entries()]
        .filter(([, c]) => c >= 2) // en enstaka träff är ingen "vanlig plats"
        .sort((a, b) => b[1] - a[1])
        .slice(0, n)
        .map(([name]) => name);
}

/** Exempeltitlar för FAQ-svaren — bildsatta event först (arrangören har lagt
 *  jobb = oftast riktiga händelser), dubbletter bort, trimmade för löptext. */
export function exampleTitles(events: CityEvent[], keys: string[], n = 3): string[] {
    const set = new Set(keys);
    const picked = events.filter(e => set.has(dayKey(e.time)));
    // 🔥 först (pipelinens klassning, inte ett eget urval - #463), sedan
    // bildsatta, sedan resten. Tidsordningen bevaras inom varje grupp.
    const rank = (e: CityEvent) => (e.pop ? 0 : 2) + (e.coverImage ? 0 : 1);
    const sorted = [...picked].sort((a, b) => rank(a) - rank(b));
    const seen = new Set<string>();
    const out: string[] = [];
    for (const e of sorted) {
        const t = e.title.replace(/\s+/g, ' ').trim();
        const k = normTitle(t);
        if (!t || seen.has(k)) continue;
        seen.add(k);
        out.push(t.length > 60 ? `${t.slice(0, 57).replace(/\s+\S*$/, '')}…` : t);
        if (out.length >= n) break;
    }
    return out;
}

/** Svensk uppräkning: "A, B och C". */
export function svList(xs: string[]): string {
    if (xs.length <= 1) return xs.join('');
    return `${xs.slice(0, -1).join(', ')} och ${xs[xs.length - 1]}`;
}

// ── Utdrag med eventnamn (#463) ───────────────────────────────────────────────
// Google visar sällan bara siffror som utdrag ("464 evenemang ... 20 idag"):
// konkurrenterna som gick om oss i november nämner riktiga event. Texten
// byggs ur samma build-data som listan och är därför dagsfärsk.

/** Googles utdrag kapas kring 155 tecken. */
export const META_DESCRIPTION_MAX = 155;

/** Avslutar en mening: en kapad titel slutar redan på "…", och då blir
 *  en punkt till "…." (sågs i helgsidans utdrag 17/12). */
export function endSentence(s: string): string {
    return /[….!?]$/.test(s) ? s : `${s}.`;
}

/** Bygger "Etikett: A, B och C." och tar med så många namn som ryms inom
 *  `budget` tecken (minst ett namn, annars tom sträng). */
function namedClause(label: string, names: string[], budget: number): string {
    for (let n = names.length; n >= 1; n--) {
        const s = ` ${endSentence(`${label}: ${svList(names.slice(0, n))}`)}`;
        if (s.length <= budget) return s;
    }
    return '';
}

/**
 * Stadssidans meta description: antalet, sedan dagens och helgens event vid
 * namn, så många som ryms. Utan några namn (tom dag och tom helg) blir det
 * den gamla sifferraden.
 */
export function cityMetaDescription(
    cityName: string, total: number, todayEx: string[], weekendEx: string[], counts: string,
): string {
    const head = `${total} evenemang i ${cityName}.`;
    const tail = ' Gratis på VADKUL.';
    let s = head;
    // Helgens namn får inte upprepa dagens (på en lördag är idag en del av helgen).
    const todaySet = new Set(todayEx);
    const weekendOnly = weekendEx.filter(t => !todaySet.has(t));
    // Högst två namn för idag när helgen har egna, så att helgen också ryms.
    s += namedClause('Idag', weekendOnly.length ? todayEx.slice(0, 2) : todayEx, META_DESCRIPTION_MAX - s.length);
    s += namedClause('I helgen', weekendOnly, META_DESCRIPTION_MAX - s.length);
    if (s === head) s = `${total} evenemang i ${cityName} med omnejd.${counts}`;
    if (s.length + tail.length <= META_DESCRIPTION_MAX) s += tail;
    return s;
}

/**
 * Första meningen i stadssidans ingress. Google tar ofta utdraget härifrån
 * snarare än ur meta description, så den ska svara på "vad händer idag" med
 * namn. Tom dag: helgen i stället. Tom dag och tom helg: tom sträng.
 */
export function cityLeadSentence(
    cityName: string, todayCount: number, todayEx: string[], weekendCount: number, weekendEx: string[],
): string {
    if (todayCount > 0) {
        const ex = todayEx.length ? `, bland annat ${svList(todayEx)}` : '';
        return endSentence(`Idag händer ${todayCount} saker i ${cityName} med omnejd${ex}`);
    }
    if (weekendCount > 0) {
        const ex = weekendEx.length ? `, bland annat ${svList(weekendEx)}` : '';
        return endSentence(`I helgen händer ${weekendCount} saker i ${cityName} med omnejd${ex}`);
    }
    return '';
}

// ── Helgsidan /evenemang/<stad>/i-helgen (#463) ──────────────────────────────

/** Helgsidan indexeras (och står i sitemapen) först från så här många event -
 *  en tunn helg i en småort ska inte bjudas ut till Google. */
export const WEEKEND_PAGE_INDEX_MIN = 5;

export const weekendTitle = (cityName: string, count: number) =>
    `Vad händer i ${cityName} i helgen? ${count} evenemang`;

/** Helgens event: de som infaller på någon av helgdagarna, i tidsordning. */
export function weekendEventsOf(events: CityEvent[], keys: string[] = weekendKeys()): CityEvent[] {
    const set = new Set(keys);
    return events.filter(e => set.has(dayKey(e.time)));
}

const spanDayFmt = new Intl.DateTimeFormat('sv-SE', { timeZone: TZ, day: 'numeric' });
const spanMonthFmt = new Intl.DateTimeFormat('sv-SE', { timeZone: TZ, month: 'long' });
/** 'YYYY-MM-DD' -> Date mitt på dagen (svensk tid är UTC+1/+2, så 12 UTC är
 *  alltid samma dag). */
const keyDate = (k: string) => new Date(`${k}T12:00:00Z`);

/** Helgens datum i klartext: "19-20 december", "31 januari-1 februari",
 *  "20 december" (pågående helg, bara söndagen kvar). */
export function weekendSpanLabel(keys: string[]): string {
    if (!keys.length) return '';
    const a = keyDate(keys[0]);
    const b = keyDate(keys[keys.length - 1]);
    const d = (x: Date) => spanDayFmt.format(x);
    const m = (x: Date) => spanMonthFmt.format(x);
    if (keys.length === 1) return `${d(a)} ${m(a)}`;
    return m(a) === m(b) ? `${d(a)}-${d(b)} ${m(b)}` : `${d(a)} ${m(a)}-${d(b)} ${m(b)}`;
}

/** Sajtens totala eventantal, avrundat NEDÅT till närmaste 5 000 — för
 *  "Över X evenemang"-påståendet i root-metadatan. Nedåtavrundat så att
 *  påståendet alltid är sant; räknat OFILTRERAT (inkl. opt-in-källorna)
 *  eftersom kartan faktiskt har dem, bakom kryss. Hårdkodade "Över 20 000"
 *  hann bli 44 000+ i verkligheten — den dagliga auto-deployen håller nu
 *  siffran ikapp av sig själv.
 *
 *  Egen läsare (INTE loadData): root-layouten anropar den här, och loadData
 *  parsar alla tre JSON-lagren (~60 MB) — onödigt dyrt om en dynamisk
 *  rendering någonsin träffar layouten i SSR-bundlen. Faller tillbaka på
 *  20 000 om filen saknas (t.ex. CI-bygge utan data). */
let totalPromise: Promise<number> | null = null;
export function roundedEventTotal(): Promise<number> {
    if (!totalPromise) {
        totalPromise = readFile(path.join(process.cwd(), 'public', 'events-destinations.json'), 'utf8')
            .then(raw => {
                const n = (JSON.parse(raw) as { events: unknown[] }).events.length;
                return Math.max(20_000, Math.floor(n / 5000) * 5000);
            })
            .catch(() => 20_000);
    }
    return totalPromise;
}
