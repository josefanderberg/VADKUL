/**
 * svenskakyrkan — Engine för hela Svenska kyrkans kalender via ETT nationellt API.
 *
 * Till skillnad från Hembygd (per-förening) exponerar Svenska kyrkan EN rikstäckande
 * sök-endpoint på Azure API Management som returnerar event från ALLA församlingar/
 * pastorat i landet. Ingen enhets-enumerering behövs.
 *
 *   POST https://svk-apim-prod.azure-api.net/calendar/v1/event/search/
 *   headers: ocp-apim-subscription-key: <SUB_KEY>, content-type: x-www-form-urlencoded
 *   body:    access=external&expand=place,owner&limit=50&from=<ISO>&to=<ISO>
 *   svar:    { limit, next, continuation, result: [event…], … }
 *
 * Paginering: POSTa samma body + &continuation=<token> tills `continuation` saknas.
 * (next-URL:en går EJ att GET:a — 404. Bara POST med continuation i body fungerar.)
 *
 * Varje event har `start` som ISO med offset → tolkas direkt som korrekt UTC.
 * isFullDayEvent / time "00:00:00" → ingen specifik tid (heldagsmarkering).
 * owner.type === 'Utlandet' = SKUT-församlingar utomlands → hoppas över (Sverige-only).
 * Inga bild-fält i API:t. Geocoding: kyrkonamnet ankras ALLTID med ort/församling
 * ("<kyrka>, <ort>" → "<kyrka>, <församling>" → församling → ort) — bare kyrkonamn
 * ("S:t Nikolai kyrka") lät Nominatim returnera namnen i FEL stad (Örebro-buggen).
 * city sätts på RawEvent så runnern kan nearCity-validera Nominatim-svaren.
 *
 * URL: www.svenskakyrkan.se/kalender?event=<id> är dedup-nyckeln och får inte
 * ändras (primärnyckel + delningslänkar). Kyrkans sida har bytt till
 * ?eventId=<id>, så klienterna översätter vid klick (eventOutlink, #493).
 *
 * Körs via registryt: `npm run sources -- --ids=svenska-kyrkan [--dry-run]`
 */

import { Engine, RawEvent } from '../sources/types';
import { cleanDescription } from '../utils/text';
import { knownGeoCity } from '../utils/venueCoordinates';

/**
 * Äkta -s-orter som INTE ligger i SWEDISH_GEO_CITIES men vars namn slutar på
 * native -s (genitiv lägger inte till ett extra s). Utan skydd skulle steg 4
 * kapa det: "Höganäs"→"Höganä", "Degerfors"→"Degerfor". De stora (Borås,
 * Västerås, Alingsås, Sölvesborg, Nässjö) fångas redan av knownGeoCity.
 */
const NATIVE_S_TOWNS = new Set([
    'höganäs', 'degerfors', 'grums', 'mönsterås', 'vännäs', 'hagfors', 'surahammar',
    'grästorp', 'åtvidaberg', 'hofors', 'storfors', 'robertsfors', 'markaryd',
]);

/**
 * Ändelser där s:et hör till ortnamnet och aldrig är genitiv: -ås (Torsås,
 * Aspås), -näs (Ramnäs), -fors (Björkfors), -hus, och dubbelt s. Listan
 * NATIVE_S_TOWNS ovan räcker inte: landet har hundratals sådana småorter, och
 * varje missad kapades till ett namn som inte finns ("Torsås" → "Torså") och
 * geokodades till en namne 58 mil bort (#353, 7/12 2026). Orter på -å, -nä
 * osv. som faktiskt står i genitiv ("Umeås") är kända orter och fångas redan
 * i steg 2, före den här regeln.
 */
const NATIVE_S_ENDING = /(?:ås|näs|fors|hus|ss)$/i;

/**
 * Härled orten ur ett församlings-/pastoratsnamn med suffixet redan strippat.
 * Genitiv-s tas bort BARA när det inte förstör en äkta -s-ort: Västerås/Borås/
 * Höganäs/Alingsås bevaras (kända orter eller NATIVE_S_TOWNS), medan
 * "Halmstads"→Halmstad, "Sundbybergs"→Sundbyberg normaliseras. Flerords-namn
 * ("Göteborgs Vasa") faller tillbaka på första ordet om det är en känd ort.
 *
 * 1/11 2026 (366 församlingsevent på null-ön): "-bygden"-församlingar ger orten
 * före suffixet ("Katrineholmsbygdens"→Katrineholm) — bygden ÄR trakten kring
 * den orten. Bindestrecks-församlingar ("Söndrum-Vapnö", "Mosjö-Täby",
 * "Nora-Skogs") lämnas medvetet: leden är småorter som Nominatim löser till fel
 * landsände (Mosjö → Ångermanland, Nora-Skogs ≠ Nora), och API:t ger ingen
 * adress att disambiguera med. Hellre null-ön än fel nål.
 */
export function deriveTown(parishBase: string): string {
    let base = (parishBase || '').trim();
    if (!base) return '';
    // 0. "Katrineholmsbygdens"/"Herrljungabygdens" → "Katrineholms"/"Herrljunga";
    //    genitiv-s:et hanteras sedan av steg 1–4 som för alla andra namn.
    const bygd = base.match(/^(.{3,}?)bygdens?$/i);
    if (bygd) base = bygd[1];
    // 1. Redan en känd ort (skyddar Västerås/Borås m.fl. mot genitiv-strip)
    const direct = knownGeoCity(base);
    if (direct) return direct;
    if (NATIVE_S_TOWNS.has(base.toLowerCase())) return base;
    // 2. Genitiv-s bort → känd ort ("Halmstads"→Halmstad, "Sundbybergs"→Sundbyberg)
    if (base.endsWith('s')) {
        const noGen = knownGeoCity(base.slice(0, -1));
        if (noGen) return noGen;
    }
    // 3. Flerord: första ordet en känd ort ("Göteborgs Vasa"→Göteborg)
    const first = base.split(/\s+/)[0];
    if (first !== base) {
        const fw = knownGeoCity(first) || (first.endsWith('s') ? knownGeoCity(first.slice(0, -1)) : null);
        if (fw) return fw;
    }
    // 4. Okänd småort: strippa avslutande genitiv-s bäst-effort (gammalt beteende),
    //    men aldrig ur en ändelse där s:et hör till namnet (NATIVE_S_ENDING).
    if (NATIVE_S_ENDING.test(base)) return base;
    return base.endsWith('s') && base.length > 4 ? base.slice(0, -1) : base;
}

const API = 'https://svk-apim-prod.azure-api.net/calendar/v1/event/search/';
const SUB_KEY = process.env.SVK_SUB_KEY || 'f6937363a4d94012a78a32442752cf5c';
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';
const PAGE_DELAY_MS = 300;          // artig paus mellan sidor mot Azure-endpointen
// Skydd mot oändlig paginering, inte en volymgräns: 1 500 × 50 = 75 000 skannade.
// Taket låg på 400 (20 000) och räckte i juni, men i advent tog 20 000 slut redan
// efter tolv dagar, så fönstret kapades tyst vid 9 december (#299). Slår taket
// till igen säger motorn det med ctx.warn i stället för att gå grön.
const SAFETY_PAGE_CAP = 1500;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Formatera Date som ISO med offset-suffix (API:t tolkar). */
function toApiTime(d: Date): string {
    return d.toISOString().replace('Z', '+00:00');
}

async function searchPage(body: string, log: (msg: string) => void): Promise<any | null> {
    try {
        const r = await fetch(API, {
            method: 'POST',
            headers: {
                'ocp-apim-subscription-key': SUB_KEY,
                'content-type': 'application/x-www-form-urlencoded',
                'origin': 'https://www.svenskakyrkan.se',
                'referer': 'https://www.svenskakyrkan.se/',
                'user-agent': UA,
            },
            body,
            signal: AbortSignal.timeout(25_000),
        });
        if (!r.ok) {
            log(`HTTP ${r.status} på sök-endpoint`);
            return null;
        }
        return await r.json();
    } catch (err) {
        log(`fetch-fel: ${(err as Error).message}`);
        return null;
    }
}

/**
 * Hårt publikt-event-filter (beslut 2026-06-11 efter floden: API:t ger ~19 700
 * event/30d varav majoriteten gudstjänster och privata ceremonier).
 *
 * eventType-nycklarna är API:ts egen taxonomi:
 *   gudstjanstOchMassa  → BORT (ordinarie gudstjänster; täcker även dop/vigsel/
 *                         konfirmation/begravning — de är gudstjänster i API:t)
 *   stodOchOmsorg       → BORT (sorgegrupper/samtalsstöd — inte event-innehåll)
 *   konstOchKultur, motasOchUmgas, kroppOchSjal, barnverksamhet, dropIn → KVAR
 *
 * Event UTAN eventType (~16 %) bedöms på titeln. Svenska sammansättningar gör
 * \b-matchning träffsäker: fristående "Gudstjänst" fastnar, "Musikgudstjänst" inte.
 */
const DROP_TYPES = ['gudstjanstOchMassa', 'stodOchOmsorg'];
// Tre klasser: ceremoni-prefix (även sammansatta: "Dopgudstjänst"), fristående
// gudstjänstord (sammansättningar som "Musikgudstjänst"/"Julmässa" ÖVERLEVER —
// de är konsert-/marknadsinnehåll), och helgmåls-stammar (alltid junk, även
// sammansatta: "Helgmålsbön", "Helgsmålsringning"). OBS: JS \b är opålitligt
// intill åäö — därför stam-matchning utan \b där sammansättningar ska fångas.
const CEREMONY_TITLE =
    /\b(dop|vigsel|konfirmation|begravning)|\b(gudstjänst|mässa|högmässa|veckomässa|andakt|vesper|bön)\b|helgs?mål/i;
const NOTICE_TITLE = /stängd|stängt|^öppe[tn]\b|öppen klockan|öppet kl|expedition/i;

/** Exporterad för test. true = publikt event vi vill ha på kartan. */
export function isPublicSvkEvent(e: any): boolean {
    const title = (e?.title || '').toString();
    if (NOTICE_TITLE.test(title)) return false;            // öppettider/stängt-notiser

    const mode = e?.attendanceMode || {};
    if (mode.online && !mode.offline) return false;         // digitala event — ingen plats att kartlägga

    const typeKeys = Object.keys(e?.eventType || {});
    if (typeKeys.length > 0) return !typeKeys.some((k) => DROP_TYPES.includes(k));
    return !CEREMONY_TITLE.test(title);                     // typlösa: titel-heuristik
}

/**
 * Mappa ett API-event → RawEvent. null = hoppa över (utlandsförsamling/
 * icke-publikt/ogiltigt). Exporterad för test.
 */
export function mapSvkEvent(e: any): RawEvent | null {
    const owner = e?.owner || {};
    if (owner.type === 'Utlandet') return null;   // SKUT utomlands — Sverige-only
    if (!isPublicSvkEvent(e)) return null;

    const title = (e.title || '').toString().trim();
    if (!title || !e.start || !e.id) return null;   // utan id blir URL:en obrukbar

    const startDate = new Date(e.start);   // ISO med offset → korrekt UTC
    if (isNaN(startDate.getTime())) return null;

    const localTime = (e.startLocalTime || {}).time || '';
    const hasSpecificTime = !e.isFullDayEvent && localTime !== '00:00:00' && localTime !== '';

    const parish = (owner.name || '').toString().trim();
    const placeName = ((e.place || {}).name || '').toString().trim();
    const venueLabel = placeName || parish || 'Svenska kyrkan';
    // Ort: strippa församlings-suffixet, sedan genitiv-normalisera säkert (deriveTown
    // skyddar äkta -s-orter som Västerås mot att bli "Västerå").
    const parishBase = parish
        .replace(/\s+(pastorat|församling|distrikt|domkyrkoförsamling|kyrkliga samfällighet)$/i, '')
        .trim();
    const town = deriveTown(parishBase);

    // Geocoding-kandidater: ALLTID ankrat med ort/församling först. Bare kyrkonamn
    // ("S:t Nikolai kyrka") lät Nominatim välja namnen i mest prominenta staden
    // (Örebro-buggen) → placeName ensamt provas SIST, och bara som nödutgång
    // (runnerns nearCity-validering skyddar det ytterligare via city-fältet).
    const cand: string[] = [];
    if (placeName && town && !placeName.toLowerCase().includes(town.toLowerCase())) {
        cand.push(`${placeName}, ${town}`);
    }
    if (placeName && parish && placeName !== parish) cand.push(`${placeName}, ${parish}`);
    if (parish) cand.push(parish);
    if (town) cand.push(town);
    if (placeName) cand.push(placeName);
    const geocodeCandidates = [...new Set(cand)].filter((c) => c.length > 2);

    return {
        title,
        url: `https://www.svenskakyrkan.se/kalender?event=${e.id}`,
        startDate,
        hasSpecificTime,
        venueName: placeName && parish ? `${placeName}, ${parish}` : venueLabel,
        city: town || undefined,
        geocodeCandidates,
        hostName: parish || 'Svenska kyrkan',
        description: cleanDescription(e.description),
    };
}

export const svenskaKyrkanEngine: Engine = async (_config, ctx) => {
    const baseBody =
        `access=external&expand=${encodeURIComponent('place,owner')}&limit=50` +
        `&from=${encodeURIComponent(toApiTime(ctx.windowStart))}&to=${encodeURIComponent(toApiTime(ctx.windowEnd))}`;

    const events: RawEvent[] = [];
    let scanned = 0, skipped = 0, pages = 0;
    let continuation: string | null = null;
    let lastStart = '';          // sista skannade eventets dag: visar hur långt vi kom
    let reachedEnd = false;      // API:t sa själv att listan är slut

    while (pages < SAFETY_PAGE_CAP) {
        const body = continuation ? `${baseBody}&continuation=${encodeURIComponent(continuation)}` : baseBody;
        const data = await searchPage(body, ctx.log);
        if (!data || !Array.isArray(data.result)) break;
        pages++;

        for (const e of data.result) {
            scanned++;
            if (typeof e?.start === 'string') lastStart = e.start.slice(0, 10);
            const mapped = mapSvkEvent(e);
            if (mapped) events.push(mapped);
            else skipped++;
        }

        if (pages % 10 === 0) ctx.log(`…${pages} sidor, ${scanned} skannade, ${events.length} kandidater`);

        continuation = data.continuation || null;
        if (!continuation) { reachedEnd = true; break; }
        await sleep(PAGE_DELAY_MS);
    }

    const windowEndDay = ctx.windowEnd.toISOString().slice(0, 10);
    if (!reachedEnd) {
        const why = pages >= SAFETY_PAGE_CAP ? `sidtaket ${SAFETY_PAGE_CAP} nått` : `pagineringen bröts efter sida ${pages}`;
        ctx.warn?.(`${why}: ${scanned} skannade, sista dag ${lastStart || 'okänd'} av fönstret till ${windowEndDay}`);
    }
    ctx.log(`${pages} sidor, ${events.length} kandidater (${skipped} utlands/ogiltiga hoppade), sista dag ${lastStart || 'okänd'}${reachedEnd ? ', listans slut nått' : ''}`);
    return events;
};
