/**
 * Svensk datumtolkare — fristående utility som flera scrapers kan dela.
 *
 * Hanterar de vanligaste formaten på svenska eventsajter:
 *   - "20 juni"                  → år gissas baserat på nutid
 *   - "20 juni 2026"             → exakt datum
 *   - "20 juni kl 19:00"
 *   - "20 juni 2026 kl. 19:00"
 *   - "Torsdag 20 juni"
 *   - "20/6 19:00"
 *   - "2026-06-20"               → ISO
 *   - "idag kl 19:00", "imorgon kl 18:00"
 *
 * findFirstDateInText() är huvudfunktionen för fri-text-extraktion:
 * scannar igenom en lång sträng och returnerar första rimliga datum.
 */

const MONTH_MAP: Record<string, number> = {
    jan: 0, januari: 0,
    feb: 1, februari: 1,
    mar: 2, mars: 2,
    apr: 3, april: 3,
    maj: 4,
    jun: 5, juni: 5,
    jul: 6, juli: 6,
    aug: 7, augusti: 7,
    sep: 8, september: 8,
    okt: 9, oktober: 9,
    nov: 10, november: 10,
    dec: 11, december: 11,
};

const WEEKDAY_MAP: Record<string, number> = {
    'måndag': 1, 'mån': 1,
    'tisdag': 2, 'tis': 2,
    'onsdag': 3, 'ons': 3,
    'torsdag': 4, 'tors': 4, 'tor': 4,
    'fredag': 5, 'fre': 5,
    'lördag': 6, 'lör': 6,
    'söndag': 0, 'sön': 0,
};

const MONTH_PATTERN = Object.keys(MONTH_MAP).sort((a, b) => b.length - a.length).join('|');
const WEEKDAY_PATTERN = Object.keys(WEEKDAY_MAP).sort((a, b) => b.length - a.length).join('|');

/**
 * Bygg datum från komponenter — om datumet är mer än 30 dagar i bakåt antas
 * det vara nästa år (vanligt för listor som inte specar år).
 */
function buildDate(day: number, month: number, year: number, hour = 0, minute = 0, now = new Date()): Date | null {
    if (day < 1 || day > 31 || month < 0 || month > 11) return null;
    const d = new Date(year, month, day, hour, minute, 0, 0);
    if (isNaN(d.getTime())) return null;
    // Round-trip-validering: JS rullar över omöjliga datum (t.ex. 30 feb → 2 mars,
    // 31 nov → 1 dec) tyst. Avvisa dem hellre än att publicera fel dag.
    if (d.getFullYear() !== year || d.getMonth() !== month || d.getDate() !== day) return null;
    return d;
}

function inferYearForward(day: number, month: number, hour: number, minute: number, now: Date): Date | null {
    const year = now.getFullYear();
    const d = buildDate(day, month, year, hour, minute);
    if (!d) return null;
    // Om datumet är mer än 30 dagar i bakåt → nästa år
    const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
    if (d < thirtyDaysAgo) {
        return buildDate(day, month, year + 1, hour, minute);
    }
    return d;
}

/**
 * Tolka en SINGLE datum-sträng. Hittar inte datum i fritext — använd
 * findFirstDateInText för det.
 */
export function parseSwedishDate(dateStr: string, now: Date = new Date()): Date | null {
    if (!dateStr) return null;
    const s = dateStr.toLowerCase().trim();

    // ISO: 2026-06-20 eller 2026-06-20T19:00:00
    const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})(?:[t\s](\d{1,2}):(\d{2}))?/);
    if (iso) {
        return buildDate(parseInt(iso[3], 10), parseInt(iso[2], 10) - 1, parseInt(iso[1], 10),
            iso[4] ? parseInt(iso[4], 10) : 0, iso[5] ? parseInt(iso[5], 10) : 0);
    }

    // "idag kl 19:00"
    if (s.startsWith('idag')) {
        const m = s.match(/(\d{1,2})[:.](\d{2})/);
        const d = new Date(now); d.setHours(0, 0, 0, 0);
        if (m) d.setHours(parseInt(m[1], 10), parseInt(m[2], 10), 0, 0);
        return d;
    }
    // "imorgon kl 18:00"
    if (s.startsWith('imorgon')) {
        const m = s.match(/(\d{1,2})[:.](\d{2})/);
        const d = new Date(now); d.setHours(0, 0, 0, 0);
        d.setDate(d.getDate() + 1);
        if (m) d.setHours(parseInt(m[1], 10), parseInt(m[2], 10), 0, 0);
        return d;
    }

    // "DD/MM YYYY" eller "DD/M"
    const slash = s.match(/^(\d{1,2})\/(\d{1,2})(?:\s+(\d{4}))?(?:\s+(?:kl\.?\s*)?(\d{1,2})[:.](\d{2}))?/);
    if (slash) {
        const day = parseInt(slash[1], 10);
        const month = parseInt(slash[2], 10) - 1;
        const year = slash[3] ? parseInt(slash[3], 10) : now.getFullYear();
        const hour = slash[4] ? parseInt(slash[4], 10) : 0;
        const min = slash[5] ? parseInt(slash[5], 10) : 0;
        if (slash[3]) return buildDate(day, month, year, hour, min);
        return inferYearForward(day, month, hour, min, now);
    }

    // "(weekday)? DD month (YYYY)? (kl)? HH:MM"
    const re = new RegExp(
        `(?:${WEEKDAY_PATTERN})?\\s*(?<!\\d)(\\d{1,2})\\s+(${MONTH_PATTERN})(?:,?\\s+(\\d{4}))?(?:[\\s,]+(?:kl\\.?\\s*|·\\s*)?(\\d{1,2})[:.](\\d{2}))?`,
    );
    const m = s.match(re);
    if (m) {
        const day = parseInt(m[1], 10);
        const month = MONTH_MAP[m[2]];
        const year = m[3] ? parseInt(m[3], 10) : null;
        const hour = m[4] ? parseInt(m[4], 10) : 0;
        const min = m[5] ? parseInt(m[5], 10) : 0;
        if (year !== null) return buildDate(day, month, year, hour, min);
        return inferYearForward(day, month, hour, min, now);
    }

    return null;
}

/**
 * Flytta året FRAMÅT tills veckodagen stämmer, eller ge null. Bakåt provas
 * aldrig: rätt veckodag finns alltid ~6 och ~11 år åt andra hållet också, och
 * ett passerat datum är aldrig ett kommande event. Samma 30-dagarsgolv bakåt
 * som inferYearForward, för flerdagarsevent som redan börjat.
 */
function shiftYearToWeekday(d: Date, wanted: number, now: Date): Date | null {
    const floor = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
    for (const delta of [1, 2, -1]) {
        const cand = new Date(d);
        cand.setFullYear(d.getFullYear() + delta);
        if (cand.getDate() !== d.getDate() || cand.getMonth() !== d.getMonth()) continue;
        if (cand.getDay() !== wanted) continue;
        if (cand < floor) continue;
        return cand;
    }
    return null;
}

/**
 * Datum utan år MEN med veckodag ("fredag 11 sep", "tisdag 8 sep 15.00").
 *
 * `parseSwedishDate` gissar året framåt (inferYearForward) och struntar i
 * veckodagen. För källor som skriver ut veckodagen är den en GRATIS
 * facitkontroll: stämmer inte veckodagen med det gissade året är gissningen
 * fel. Vi provar därför året före och efter, och returnerar null hellre än ett
 * datum vi vet är fel dag — ett event på fel dag är värre än inget event.
 *
 * Byggd 2026-09-07 för Älmhults Cruncho-kalender, men det var samma krav som
 * stoppade Ystad-Österlen 4/9 ("kräver veckodagsvaliderad årsinferens").
 *
 * Saknar strängen veckodag beter sig funktionen exakt som parseSwedishDate.
 */
export function parseSwedishDateWeekdayChecked(dateStr: string, now: Date = new Date()): Date | null {
    const first = parseSwedishDate(dateStr, now);
    if (!first) return null;

    const wd = dateStr.toLowerCase().match(new RegExp(`\\b(${WEEKDAY_PATTERN})\\b`));
    if (!wd) return first;                       // ingen veckodag att validera mot
    const want = WEEKDAY_MAP[wd[1]];
    if (first.getDay() === want) return first;

    // Fel veckodag ⇒ fel år. Prova grannåren, men BARA framåt i tiden: rätt
    // veckodag ligger alltid ~6 eller ~11 år bort åt andra hållet också, och
    // ett passerat datum är aldrig ett kommande event. Samma 30-dagarsgräns
    // bakåt som inferYearForward använder (flerdagarsevent som redan börjat).
    const floor = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
    for (const delta of [1, 2, -1]) {
        const cand = new Date(first);
        cand.setFullYear(first.getFullYear() + delta);
        // setFullYear kan rulla över (29 feb) — kontrollera att dagen står kvar.
        if (cand.getDate() !== first.getDate() || cand.getMonth() !== first.getMonth()) continue;
        if (cand.getDay() !== want) continue;
        if (cand < floor) continue;
        return cand;
    }
    return null;
}

/**
 * Scanna en längre text efter ALLA datum och returnera bästa kandidaten.
 *
 * "Bästa" = första **framtida** datum (>= idag), eller idag.
 * Detta undviker att vi snappar upp publish-datum / skapad-datum som ofta
 * finns längre upp i HTML:n och är tidigare än själva eventet.
 *
 * Fall tillbaka på första datumet om inget framtida hittas.
 */
export function findFirstDateInText(text: string, now: Date = new Date()): Date | null {
    if (!text) return null;
    const clean = text
        .replace(/<[^>]+>/g, ' ')
        .replace(/&nbsp;/g, ' ')
        .replace(/&#8211;/g, '–')
        .replace(/\s+/g, ' ')
        .toLowerCase();

    const todayStart = new Date(now); todayStart.setHours(0, 0, 0, 0);
    const candidates: Date[] = [];
    // Dag+månad som står med UTSKRIVET år någonstans i texten. År-gissade
    // träffar på samma dag+månad hoppas över i steg 3 — annars föddes ett
    // spök-event ett år fram varje gång brödtexten upprepade ett PASSERAT
    // datum utan år ("8 juni, 2026" i faktarutan + "Den 8 juni intar han
    // scenen" i ingressen → 2027-06-08 vann som "första framtida datum").
    const datedKeys = new Set<string>();
    const dayKey = (d: Date) => `${d.getMonth()}-${d.getDate()}`;
    const pushDated = (d: Date) => { candidates.push(d); datedKeys.add(dayKey(d)); };

    // 1. ISO (med eller utan tid)
    const isoRe = /(\d{4})-(\d{2})-(\d{2})(?:t(\d{1,2}):(\d{2}))?/g;
    let i: RegExpExecArray | null;
    while ((i = isoRe.exec(clean)) !== null) {
        const d = buildDate(
            parseInt(i[3], 10), parseInt(i[2], 10) - 1, parseInt(i[1], 10),
            i[4] ? parseInt(i[4], 10) : 0, i[5] ? parseInt(i[5], 10) : 0,
        );
        if (d) pushDated(d);
    }

    // 2. "DD MONTH YYYY [HH:MM]". Dagen får inte vara slutet av ett tal: en
    //    månadsväljare "november 2026 december 2026" gav annars "26 december 2026"
    //    (Destination Uppsala 28/11 2026: 161 event på 26/12).
    const yearRe = new RegExp(
        `(?<!\\d)(\\d{1,2})\\s+(${MONTH_PATTERN}),?\\s+(\\d{4})(?:[\\s,]+(?:kl\\.?\\s*)?(\\d{1,2})[:.](\\d{2}))?`,
        'g',
    );
    let y: RegExpExecArray | null;
    while ((y = yearRe.exec(clean)) !== null) {
        const d = buildDate(
            parseInt(y[1], 10), MONTH_MAP[y[2]], parseInt(y[3], 10),
            y[4] ? parseInt(y[4], 10) : 0, y[5] ? parseInt(y[5], 10) : 0,
        );
        if (d) pushDated(d);
    }

    // 2b. "MONTH DD, YYYY [HH:MM:SS [fm/em]]" — amerikansk ordning, ofta hos
    // sajter som använder Tribe Events Calendar eller liknande engelska teman
    // även med svenska månadsnamn. Ex: "juni 6, 2026 10:00:00 fm CEST".
    const usOrderRe = new RegExp(
        `(${MONTH_PATTERN})\\s+(\\d{1,2}),?\\s*(\\d{4})(?:[\\s,]+(?:kl\\.?\\s*)?(\\d{1,2})[:.](\\d{2})(?::(\\d{2}))?\\s*(fm|em)?)?`,
        'g',
    );
    let u: RegExpExecArray | null;
    while ((u = usOrderRe.exec(clean)) !== null) {
        let hour = u[4] ? parseInt(u[4], 10) : 0;
        const minute = u[5] ? parseInt(u[5], 10) : 0;
        const ampm = u[7];
        if (ampm === 'em' && hour < 12) hour += 12;
        if (ampm === 'fm' && hour === 12) hour = 0;
        const d = buildDate(
            parseInt(u[2], 10), MONTH_MAP[u[1]], parseInt(u[3], 10),
            hour, minute,
        );
        if (d) pushDated(d);
    }

    // 3. "[veckodag] DD MONTH [HH:MM]" utan år — gissa år framåt.
    //
    // Står VECKODAGEN utskriven ("onsdagen den 28 oktober") är den gratis facit
    // på gissningen: stämmer den inte med det gissade året är gissningen fel.
    // Vi flyttar då fram året tills veckodagen går ihop, och slänger
    // kandidaten om ingen närliggande årgång stämmer — ett event på fel dag är
    // värre än ett event mindre. Saknas veckodag är beteendet oförändrat.
    const noYearRe = new RegExp(
        `(?:(${WEEKDAY_PATTERN})(?:en)?\\s+(?:den\\s+)?)?(?<!\\d)(\\d{1,2})\\s+(${MONTH_PATTERN})(?:[\\s,]+(?:kl\\.?\\s*)?(\\d{1,2})[:.](\\d{2}))?`,
        'g',
    );
    let n: RegExpExecArray | null;
    while ((n = noYearRe.exec(clean)) !== null) {
        const wanted = n[1] !== undefined ? WEEKDAY_MAP[n[1]] : undefined;
        const day = parseInt(n[2], 10);
        const month = MONTH_MAP[n[3]];
        const hour = n[4] ? parseInt(n[4], 10) : 0;
        const minute = n[5] ? parseInt(n[5], 10) : 0;
        let d = inferYearForward(day, month, hour, minute, now);
        if (d && wanted !== undefined && d.getDay() !== wanted) {
            d = shiftYearToWeekday(d, wanted, now);
        }
        if (d && !datedKeys.has(dayKey(d))) candidates.push(d);
    }

    if (candidates.length === 0) return null;

    // Föredra första framtida datum (>= idag).
    const futureDates = candidates.filter((d) => d >= todayStart);
    if (futureDates.length === 0) return candidates[0];

    // Skydd: om första framtida datumet är IDAG, hoppa över det och leta nästa
    // (idag är ofta build-/publication-/last-updated-datum i HTML:n). Använd
    // bara "idag" om inget senare datum finns.
    const tomorrowStart = new Date(todayStart.getTime() + 24 * 60 * 60 * 1000);
    const isToday = (d: Date) => d >= todayStart && d < tomorrowStart;
    const afterToday = futureDates.filter((d) => !isToday(d));
    if (afterToday.length > 0) return afterToday[0];

    // Bara "idag"-datum finns — använd det
    return futureDates[0];
}

/**
 * Datumintervall → bara STARTdagen, för text ur ett utpekat datumfält.
 *
 * findFirstDateInText föredrar första FRAMTIDA datum, så ett pågående
 * intervall ("27 mar 2026 – 31 okt 2026") gav SLUTdagen: Artipelag 12/10
 * fick 20 av 20 utställningar på 2026-10-31. Konventionen är att en
 * utställning är sin startdag (pågående klipps av fönstret, längre spann än
 * 30 dygn blir inget endDate — se utils/eventEnd).
 *
 *   "27 mar 2026 – 31 okt 2026"  → "27 mar 2026"
 *   "26–27 oktober"              → "26 oktober"       (månad/år lånas från slutet)
 *   "lördag 26 – söndag 27 september 2026" → "lördag 26 september 2026"
 *   "26 dec – 2 jan 2027"        → "26 dec 2026"      (startmånad efter slutmånad ⇒ året innan)
 *
 * Klockslagsintervall ("11.00–12.30") rörs inte. Medvetet INTE inbyggd i
 * findFirstDateInText — i fritext kan bindestrecket stå mellan två olika
 * saker; anroparen väljer det för fält som bevisligen är sidans eget datum.
 */
const RANGE_RE = new RegExp(
    `(?<![\\d.:])(\\d{1,2})(?:\\s+(${MONTH_PATTERN})\\.?(?![a-zåäö])(?:\\s+(\\d{4}))?)?`
    + `\\s*[-–—]\\s*(?:(?:${WEEKDAY_PATTERN})(?:en)?\\s+)?`
    + `\\d{1,2}\\s+(${MONTH_PATTERN})\\.?(?![a-zåäö])(?:\\s+(\\d{4}))?`,
    'gi',
);

/**
 * Ett intervall HELT utan årtal får explicita år (28/11 2026, #300):
 *   "25 augusti - 15 december" sett 28/11 → "25 augusti 2026 - 15 december 2026"
 *   "3 okt–17 jan"             sett 28/11 → "3 okt 2026–17 jan 2027"
 * Utan det tolkas startdagen för sig, ligger i det förflutna och rullas till
 * NÄSTA år: Kungälvs serier hamnade i augusti 2027, Laholms pågående
 * utställningar i oktober 2027. Slutdagen bestämmer året (den är i dag eller
 * senare, annars avser intervallet nästa år) och starten sätts relativt den.
 * Bara för fält som bevisligen är sidans eget datum, som rangeToStartText.
 */
const YEARLESS_RANGE_RE = new RegExp(
    `(?<![\\d.:])(\\d{1,2})(?:(\\s+)(${MONTH_PATTERN})(\\.?)(?![a-zåäö]))?`
    + `(\\s*[-–—]\\s*(?:(?:${WEEKDAY_PATTERN})(?:en)?\\s+)?)`
    + `(\\d{1,2})(\\s+)(${MONTH_PATTERN})(\\.?)(?![a-zåäö])(?!\\s+\\d{4})`,
    'gi',
);

export function anchorYearlessRange(text: string, now: Date = new Date()): string {
    return text.replace(YEARLESS_RANGE_RE, (
        m: string, d1: string, _sp1: string | undefined, m1: string | undefined, _dot1: string | undefined,
        sep: string, d2: string, _sp2: string, m2: string,
    ) => {
        const endMonth = MONTH_MAP[m2.toLowerCase()];
        const startMonth = m1 ? MONTH_MAP[m1.toLowerCase()] : endMonth;
        if (endMonth === undefined || startMonth === undefined) return m;
        const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
        let endYear = now.getFullYear();
        if (new Date(endYear, endMonth, Number(d2)) < today) endYear++;
        const startYear = startMonth > endMonth || (startMonth === endMonth && Number(d1) > Number(d2)) ? endYear - 1 : endYear;
        return `${d1} ${m1 ?? m2} ${startYear}${sep}${d2} ${m2} ${endYear}`;
    });
}

/** Slutdagen (23:59 lokal tid) i ett intervall vars slut har årtal, annars null. */
const EXPLICIT_RANGE_RE = new RegExp(
    `(?<![\\d.:])\\d{1,2}(?:\\s+(?:${MONTH_PATTERN})\\.?(?![a-zåäö])(?:\\s+\\d{4})?)?\\s*[-–—]\\s*(?:(?:${WEEKDAY_PATTERN})(?:en)?\\s+)?`
    + `(\\d{1,2})\\s+(${MONTH_PATTERN})\\.?\\s+(\\d{4})`,
    'i',
);

export function rangeEndDate(text: string): Date | null {
    const m = EXPLICIT_RANGE_RE.exec(text);
    if (!m) return null;
    const month = MONTH_MAP[m[2].toLowerCase()];
    const d = new Date(Number(m[3]), month, Number(m[1]), 23, 59);
    return isNaN(d.getTime()) || d.getMonth() !== month ? null : d;
}

export function rangeToStartText(text: string): string {
    return text.replace(RANGE_RE, (_m, day: string, startMonth: string | undefined, startYear: string | undefined, endMonth: string, endYear: string | undefined) => {
        const month = startMonth ?? endMonth;
        let year = startYear;
        if (!year && endYear) {
            year = MONTH_MAP[month.toLowerCase()] > MONTH_MAP[endMonth.toLowerCase()]
                ? String(Number(endYear) - 1)
                : endYear;
        }
        return `${day} ${month}${year ? ` ${year}` : ''}`;
    });
}

/**
 * Normalisera ett "bara datum"-event (hasSpecificTime=false) till en neutral
 * eftermiddagstid i stället för lokal midnatt.
 *
 * Bakgrund: buildDate() skapar `new Date(y, m, d, 0, 0)` = LOKAL midnatt. När
 * det serialiseras med toISOString() blir det 22:00Z (sommar/CEST) eller
 * 23:00Z (vinter/CET) FÖREGÅENDE dag. Det ser ut som ett riktigt klockslag
 * (00:00 lokalt) OCH kan rulla över dygnsgränsen vid rendering.
 *
 * Lösning: pinna 12:00 UTC på eventets STOCKHOLMS-lokala kalenderdag. Stockholm
 * är UTC+1/+2, så 12:00Z = 13:00 (vinter) / 14:00 (sommar) lokalt — tydligt
 * dagtid (≈14:00 som önskat) och datumet rullar aldrig. Intl-baserad så den är
 * oberoende av maskinens tidszon.
 */
export function normalizeDateOnlyTime(d: Date): Date {
    if (isNaN(d.getTime())) return d;
    const ymd = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Europe/Stockholm',
        year: 'numeric', month: '2-digit', day: '2-digit',
    }).format(d); // "YYYY-MM-DD"
    return new Date(`${ymd}T12:00:00.000Z`);
}
