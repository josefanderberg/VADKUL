// Delade period-helpers för klientfiltren ("Idag"/"Imorgon"/"I veckan") på
// /evenemang-sidorna (topplistan + stads-/kategorisidornas daglista). Ingen
// fs-import här — filen måste gå att importera från klientkomponenter
// (cityData.ts är server-only). Sidorna är statiskt byggda; datumen räknas
// mot användarens RIKTIGA klocka i svensk tidszon, så filtren pekar rätt
// även om deployen är några dagar gammal.

// 'week' ersatte 'weekend' 18/8 (Josef): veckan visar volymen bättre — samma
// byte som intro-radens "N i veckan" och topplistans "Mest i veckan".
// 'weekend' TILLBAKA 10/9 som eget val bredvid veckan (Josef: "det är ju ändå
// det många söker efter") — bara chippet, inga egna helgsidor.
export type Period = 'all' | 'today' | 'tomorrow' | 'weekend' | 'week';

const TZ = 'Europe/Stockholm';
const keyFmt = new Intl.DateTimeFormat('sv-SE', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' });
const dowFmt = new Intl.DateTimeFormat('en-US', { timeZone: TZ, weekday: 'short' });
const hourFmt = new Intl.DateTimeFormat('sv-SE', { timeZone: TZ, hour: '2-digit', hourCycle: 'h23' });
const dateKey = (d: Date) => keyFmt.format(d);
const addDays = (d: Date, n: number) => new Date(d.getTime() + n * 86_400_000);

/** Uppslagstabellen för alla perioder (etikett + enheten i listans tomtext).
 *  Vilka som visas som chips avgör heroPeriods. */
export const PERIODS: { key: Period; label: string; unit: string }[] = [
    { key: 'all', label: 'Alla', unit: 'event' },
    { key: 'today', label: 'Idag', unit: 'idag' },
    { key: 'tomorrow', label: 'Imorgon', unit: 'imorgon' },
    { key: 'weekend', label: 'I helgen', unit: 'i helgen' },
    { key: 'week', label: 'I veckan', unit: 'i veckan' },
];

/**
 * Klockslaget (svensk tid) då dagen räknas som slut i periodchipsen (#398,
 * Josef 8/12: "kanske räcker med idag/imorgon beroende på vad klockan är och
 * sen hela veckan"). Från kl 20 heter dagchippet Imorgon i stället för Idag,
 * och en söndagskväll pekar I helgen på nästa helg. Samma kvällsgräns som
 * "har varit" för event utan klockslag (NO_TIME_PAST_HOUR).
 */
export const DAY_OVER_HOUR = 20;

/** Är dagen slut i svensk tid (kl DAY_OVER_HOUR eller senare)? */
export function isDayOver(now: Date = new Date()): boolean {
    return parseInt(hourFmt.format(now), 10) >= DAY_OVER_HOUR;
}

/**
 * Periodchipsen i heron, i ordning (#398): Alla, ETT dagchip (Idag, efter kl
 * 20 Imorgon), I helgen, I veckan. Idag och Imorgon var förr två chips, men
 * sent på kvällen var Idag tomt och Imorgon samma sak som veckans början.
 * `now` = null före mount: då Idag, så serverns HTML är deterministisk.
 */
export function heroPeriods(now: Date | null): { key: Period; label: string; unit: string }[] {
    const hidden: Period = now && isDayOver(now) ? 'today' : 'tomorrow';
    return PERIODS.filter(p => p.key !== hidden);
}

/** "Idag"/"Imorgon" för en dagnyckel, annars null (t.ex. "Lör"). Klockberoende
 *  precis som periodKeys — får bara kallas EFTER mount, annars kan byggdagens
 *  "idag" krocka med besökarens och hydreringen spricka. */
export function relativeDayLabel(key: string): string | null {
    const now = new Date();
    if (key === dateKey(now)) return 'Idag';
    if (key === dateKey(addDays(now, 1))) return 'Imorgon';
    return null;
}

/** Dagens nyckel (svensk tid). Klockberoende — bara efter mount. */
export function todayKey(): string {
    return dateKey(new Date());
}

/** Kommande veckans dagnycklar: idag + 6 dagar framåt. Samma definition som
 *  cityData.weekKeys — den är server-only (fs-import), och stadsindexets rader
 *  ska visa exakt samma "i veckan"-tal som stadssidornas intro-rad. Ändras den
 *  ena måste den andra följa med. */
export function weekKeys(): string[] {
    const now = new Date();
    return Array.from({ length: 7 }, (_, i) => dateKey(addDays(now, i)));
}

/** Vilka 'YYYY-MM-DD'-nycklar (svensk tid) perioden motsvarar just nu.
 *  null = ingen dagbegränsning (Alla). */
export function periodKeys(period: Period): string[] | null {
    if (period === 'all') return null;
    const now = new Date();
    if (period === 'today') return [dateKey(now)];
    if (period === 'tomorrow') return [dateKey(addDays(now, 1))];
    if (period === 'weekend') {
        // I helgen = nästkommande lör+sön; på lördag = idag+imorgon, på söndag
        // = idag. Söndag kväll (från DAY_OVER_HOUR) är helgen slut: då nästa
        // helg, annars är chippet tomt (#398).
        const dow = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(dowFmt.format(now));
        if (dow === 0 && !isDayOver(now)) return [dateKey(now)];
        const sat = addDays(now, 6 - dow);
        return [dateKey(sat), dateKey(addDays(sat, 1))];
    }
    // I veckan = idag + 6 dagar framåt (samma definition som weekKeys).
    return weekKeys();
}
