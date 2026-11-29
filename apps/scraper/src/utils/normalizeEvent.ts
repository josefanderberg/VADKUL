/**
 * normalizeEvent.ts — CENTRAL städning av RawEvent innan geokodning/spar.
 *
 * Revisionen 2026-08-20 (31 915 framtida event) visade att varje engine
 * städade själv — och några missade: wp-rest lämnade &amp;/&#8217; i 180+
 * beskrivningar (Visit Piteå/Östersund), Visit Helsingborg lämnade <p>-taggar,
 * Jokkmokk lade vägbeskrivningar med radbrytningar i platsnamnet, Facebook
 * sparade sidfoten ("Integritet · Användarvillkor …") som beskrivning och
 * Tickster-titlar bär arrangörens "11/9 TITEL | VENUE"-prefix/suffix.
 * Runnern kör detta för ALLA engines så ingen behöver komma ihåg det.
 *
 * Ren modul (ingen I/O) — testad i normalizeEvent.test.ts.
 */

import { RawEvent } from '../sources/types';
import { decodeHtmlEntities, cleanDescription, truncateAtBoundary } from './text';
import { extractPriceFromText } from './priceFromText';

/** Beskrivningar som egentligen är sajt-chrome (FB-sidfot m.fl.) → töm. */
const JUNK_DESCRIPTION = [
    /^\s*Integritet\s*[·•]?\s*(?:\n\s*)?·?\s*Användarvillkor/i,   // Facebook-sidfot
    /^\s*Hoppa till huvudinnehåll/i,
    /^\s*(?:Vi använder|Denna webbplats använder) cookies/i,
    // Billettos egen säljtext, som sidan bär när arrangören inte skrivit
    // någon beskrivning (1/10: 5 event visade reklam för Billetto i kortet).
    /^\s*Maximera ditt events framgång med Billetto/i,
];

const MAX_DESCRIPTION = 12000;  // bara städning — engines bestämmer själva längd (max i DB ~9.7k)
const MAX_LOCATION = 120;

function collapse(s: string): string {
    return s.replace(/\s+/g, ' ').trim();
}

/**
 * Titel: avkoda, strippa taggar, kollapsa whitespace. Arrangörs-prefix med
 * datum ("11/9 SHREK RAVE") bort — datumet bor i time-fältet. Trailing
 * " | X" / " – X" bort när X är venue/stad/värd (Tickster/FB-vana), annars
 * lämnas det (kan vara del av titeln: "Ah! Kosmos & Hainbach | Fasching").
 */
export function normalizeTitle(title: string, ctx: { venueName?: string; city?: string; hostName?: string } = {}): string {
    let t = collapse(decodeHtmlEntities(String(title ?? '')).replace(/<[^>]+>/g, ' '));
    t = t.replace(/^\d{1,2}\/\d{1,2}(?:\/\d{2,4})?\s*[-–:]?\s+(?=\S)/, '');
    // Inklistrad datumtext i början ("26 augusti 202626 augusti 2026Lunchwebbinarium"):
    // strippa upprepade "D månad [ÅÅÅÅ]"-prefix, även utan mellanslag efter.
    t = t.replace(/^(?:\d{1,2}\s+(?:januari|februari|mars|april|maj|juni|juli|augusti|september|oktober|november|december)(?:\s*20\d{2})?\s*[-–,]?\s*)+(?=\S)/i, '');
    const tail = t.match(/^(.*\S)\s+[|–-]\s+([^|–-]{2,60})$/);
    if (tail) {
        const suffix = tail[2].trim().toLowerCase();
        // Staden bara när suffixet ÄR staden ("… | Lund", "… | Lund, Skåne").
        // "Sunderby SK – Luleå HF" med city Luleå är en match, inte en
        // ortsangivelse — includes klippte bort bortalaget (swehockey 10/10).
        const city = (ctx.city ?? '').trim().toLowerCase();
        // En venue som bara är orten följer stadsregeln, inte includes:
        // Vuxenskolan sätter venue = ort, och "Föreläsning - Digital säkerhet
        // och risker med AI, Kalmar" blev "Föreläsning" (15/11 2026).
        const known = [ctx.venueName, ctx.hostName]
            .filter((x): x is string => !!x && x.length >= 3)
            .map((x) => x.trim().toLowerCase())
            .filter((x) => x !== city);
        const isCity = city.length >= 3 && (suffix === city || suffix.startsWith(`${city},`));
        if (isCity || known.some((k) => suffix === k || suffix.includes(k) || k.includes(suffix))) t = tail[1].trim();
    }
    return t;
}

/**
 * Den sparade titeln är en avkapad början av den färska ("Föreläsning" av
 * "Föreläsning - Digital säkerhet …"): kapningen skedde vid ett skiljetecken.
 * Används av scripts/refresh-truncated-titles.ts.
 */
export function isTruncationOf(stored: string, fresh: string): boolean {
    const s = stored.trim();
    const f = fresh.trim();
    if (!s || f.length <= s.length || !f.startsWith(s)) return false;
    return /^\s*[-–|:,]/.test(f.slice(s.length));
}

/** Beskrivning: cleanDescription (taggar → \n, entiteter, whitespace) + chrome-spärr. */
export function normalizeDescription(description: unknown): string {
    const d = cleanDescription(description, MAX_DESCRIPTION);
    if (!d) return '';
    if (JUNK_DESCRIPTION.some((re) => re.test(d))) return '';
    return d;
}

/**
 * Platsnamn: avkoda, första raden = venue; övriga rader (vägbeskrivning,
 * postadress, telefon) → address om tom, så geokodningen får nytta av dem
 * i stället för att de skräpar ner kartkortet. Cap 120 tecken.
 */
/** Datum- och tidsord som kan stå efter "Datum:"/"Tid:" i ett platsfält. */
const DT_TOKEN = String.raw`(?:\d{1,4}(?:[.:]\d{2})?(?:\s*[-–]\s*\d{1,2}(?:[.:]\d{2})?)?\+?|(?:mån|tis|ons|tors|fre|lör|sön)\p{L}*|(?:jan|feb|mar|apr|maj|jun|jul|aug|sep|okt|nov|dec)\p{L}*\.?|den|och|samt|till|mellan|varannan|varje|klockan|kl\.?|programstart|[,/–&.-])`;
const LEADING_DT_RE = new RegExp(String.raw`^\s*(?:datum|tid|när)\s*:?\s*(?:${DT_TOKEN}\s*)+`, 'iu');
/** Etiketter i en faktaruta: allt från den första är inte platsen. */
const FACT_LABEL_RE = /\s*(?:\b(?:datum|tid|när|ålder|pris|kostnad|entré|längd|info|anmälan|start|biljetter|dörrar öppnar)\s*:|\b(?:tid|datum)\s+(?=den\b|\d|(?:mån|tis|ons|tors|fre|lör|sön)\p{L}*\s)|\bbiljetter\b|\bköp biljett|\bboka\s*$)/iu;

/**
 * Platsfält som fått med sidans faktaruta (#298, 29/11 2026: 80 kommande event):
 * ": Nya Allén 11, Trädgår'n Datum: 13 December Ålder: 25+ Dörrar öppnar: 22:00",
 * "Datum: 9 november och 7 decemberTid: 16.30–18.30Konstmuseet, Skövde Kulturhus",
 * "Information Tid 17 och 18 februari kl. 13.00 Inre borggården Biljetter … Boka, Kalmar".
 * Ledande datum/tid bort, sedan klipps texten vid första kvarvarande etikett.
 * Ett avslutande ortsled (", Kalmar") behålls. Exporterad för test.
 */
export function stripLabelSoup(name: string): string {
    if (!/(?:datum|tid|när|ålder|pris|kostnad|biljetter|dörrar öppnar)\s*:|^\s*:|^\s*information\b|\btid\s+(?:den\b|\d)|köp biljett/iu.test(name)) return name;
    const tailCity = name.match(/,\s*(\p{Lu}[\p{L} -]{1,24})\s*$/u)?.[1]?.trim();
    let s = name
        .replace(/(\d)(?=\p{Lu}\p{Ll})/gu, '$1 ')                         // "18.30Konstmuseet"
        .replace(/(\p{Ll})(?=(?:Tid|Datum|Pris|Ålder|Köp|Start|Anmäl|Entré)(?!\p{L}))/gu, '$1 ')    // "decemberTid", "KulturhusKöp"
        .replace(/^\s*(?:plats\s*)?:\s*/iu, '')
        .replace(/^\s*information\s*:?\s*/iu, '');
    for (let i = 0; i < 3; i++) {
        const next = s.replace(LEADING_DT_RE, '');
        if (next === s) break;
        s = next;
    }
    const cut = s.search(FACT_LABEL_RE);
    if (cut >= 0) s = s.slice(0, cut);
    s = collapse(s.replace(/\s+,/g, ',').replace(/^[\s,:.–&-]+|[\s,:.–&-]+$/g, ''));
    if (s.length < 3) return '';
    if (tailCity && !s.toLowerCase().includes(tailCity.toLowerCase()) && !FACT_LABEL_RE.test(tailCity)) s = `${s}, ${tailCity}`;
    return s;
}

export function normalizeLocation(venueName: string | undefined, address: string | undefined): { venueName?: string; address?: string } {
    if (!venueName) return { venueName, address };
    const decoded = decodeHtmlEntities(String(venueName)).replace(/<[^>]+>/g, ' ');
    const lines = decoded.split(/\r?\n/).map(collapse).map(stripLabelSoup).filter(Boolean);
    if (lines.length === 0) return { venueName: undefined, address };
    let venue = lines[0];
    let addr = address;
    if (lines.length > 1 && !addr) {
        // Rester som inte är telefon/mejl → adresskandidat
        const rest = lines.slice(1).filter((l) => !/^\+?\d[\d\s-]{6,}$|@/.test(l)).join(', ');
        if (rest) addr = rest.slice(0, 200);
    }
    if (venue.length > MAX_LOCATION) {
        const cut = venue.slice(0, MAX_LOCATION).lastIndexOf(',');
        venue = (cut > 20 ? venue.slice(0, cut) : venue.slice(0, MAX_LOCATION)).trim();
    }
    return { venueName: venue, address: addr };
}

/** Ord som gör ett sifferlöst prisfält meningsfullt ("Fri entré", "Kollekt", "Det kostar inget"). */
const PRICE_WORD_RE = /(?:gratis|fri(?:tt)?(?!\p{L})|kostnadsfri|avgiftsfri|free|ingen\s+(?:avgift|kostnad|entr)|utan\s+(?:kostnad|avgift)|kostar\s+inget|självkostnad|frivillig|donation|gåva|ingår|kollekt|valfri|swish)/iu;
const MAX_PRICE_LEN = 60;

/**
 * Prisfält från källan: entiteter/taggar bort, skräp utan siffra och utan
 * gratis-ord ("P", "ordi", "Avgift", "kronor" — 29 st i revisionen 2026-09-03)
 * → tomt, och lång pristext ("Pris: 100 kr, Ungdom: 80 kr, barn: 60 kr.
 * Biljetter via …") → intervall via priceFromText, annars ordgräns-klipp.
 */
export function sanitizePriceField(price: unknown): string | undefined {
    const p = collapse(decodeHtmlEntities(String(price ?? '')).replace(/<[^>]+>/g, ' '));
    if (!p) return undefined;
    if (!/\d/.test(p) && !PRICE_WORD_RE.test(p)) return undefined;
    if (p.length > MAX_PRICE_LEN) return extractPriceFromText(p) ?? truncateAtBoundary(p, MAX_PRICE_LEN);
    return p;
}

const CANCELLED_WORD = String.raw`(?:inst[äa]ll(?:d|t|da)|cancell?ed)`;
const CANCELLED_HEAD_RE = new RegExp(String.raw`^\s*${CANCELLED_WORD}\s*[:!–—-]`, 'iu');
const CANCELLED_TAIL_RE = new RegExp(String.raw`[:–—(|-]\s*${CANCELLED_WORD}[)!.\s]*$`, 'iu');

/**
 * Inställt event där arrangören skrivit om titeln i stället för att ta bort
 * sidan: "Inställd: Tysta bokklubben" (Aurora i Kiruna, stadssvepet 17/11),
 * "Drop in vigsel - INSTÄLLT!". Bara ordet först eller sist, med skiljetecken,
 * så "Inställda tåg och andra berättelser" inte räknas.
 */
export function isCancelledTitle(title: string): boolean {
    return CANCELLED_HEAD_RE.test(title) || CANCELLED_TAIL_RE.test(title);
}

/**
 * Titeln anger ett TIDIGARE år än eventets datum: sidan gäller ett passerat
 * event vars datum saknar år och gissades framåt (#298, mot Runt knuten
 * 29/11 2026: "JULSHOW 2025" på 3/12 2026, Stora Teaterns "Rytmus Jul 2024"
 * på 18/12 2026, "Melodifestivalen 2026" i februari 2027, Dansens Hus
 * program från 2023). Undantag: år inom parentes (filmår "Black Dog
 * (2024)"), spann ("2025/26", "från 1988 till 2025") och "-talet".
 */
export function titleNamesEarlierYear(title: string, start: Date): boolean {
    const t = title || '';
    const y = start.getFullYear();
    if (/\b(?:19|20)\d{2}\s*(?:[/–—-]|till|och)\s*(?:19|20)?\d{2}\b/i.test(t)) return false;
    const years = [...t.matchAll(/(?<![\d(/–-])(20\d{2})(?![\d)]|-?talet|\s*[/–-]\s*\d)/g)]
        // Året som ämne: "gått bort i suicid 2025", "minnen från 2024".
        .filter((m) => !/\b(?:i|under|efter|sedan|från|till|född|år|anno)\s+(?:[\p{L}-]+\s+)?$/iu.test(t.slice(Math.max(0, (m.index ?? 0) - 25), m.index ?? 0)))
        .map((m) => parseInt(m[1], 10));
    // Året före är tvetydigt i början av året: "Retro- & Antikmässa 2026" går
    // 6–7 februari 2027 och "Stipendiater 2026" visas till januari 2027. Från
    // april är det ett passerat event (Julshow 2025 i december 2026).
    const prevYearIsPast = start.getMonth() >= 3;
    return years.length > 0 && years.every((x) => x <= y - 2 ? x >= y - 5 : x === y - 1 && prevYearIsPast);
}

/**
 * Butikserbjudande som ligger i en eventkalender: "25% på Houdini", "30 % på
 * Odlo" (Åre Destination 28/11, 11 av 180 tillfällen, och API:ts kategorier
 * skiljer dem inte ut). Bara titlar som BÖRJAR med en procentsats, så
 * "Julkonsert – 50 % av intäkterna till Musikhjälpen" inte räknas.
 */
export function isOfferTitle(title: string): boolean {
    return /^\s*[-–]?\s*\d{1,2}\s?%\s/u.test(title);
}

/** Applicera allt på ett RawEvent (muterar). Returnerar eventet för kedjning. */
export function normalizeRawEvent(e: RawEvent, hostName?: string): RawEvent {
    const loc = normalizeLocation(e.venueName, e.address);
    e.venueName = loc.venueName;
    e.address = loc.address;
    if (e.city) e.city = collapse(decodeHtmlEntities(e.city));
    e.title = normalizeTitle(e.title, { venueName: e.venueName, city: e.city, hostName: e.hostName ?? hostName });
    e.description = normalizeDescription(e.description) || undefined;
    // Pris: källans strukturerade pris vinner (sanerat — skräp/långtext bort);
    // saknas det plockas ett SÄKERT pris ur beskrivningstexten (etiketterat
    // belopp / entré-fras — se priceFromText). 81 % av eventen saknade pris
    // fast det ofta stod i texten.
    e.price = sanitizePriceField(e.price);
    if (!e.price) {
        const fromText = extractPriceFromText(e.description);
        if (fromText) e.price = fromText;
    }
    return e;
}
