// Metadata-texter för arrangörssidorna (#319): Search Console visade stora
// exponeringstal med nära noll klick på arrangörsfrågor (bio roy: 6 595
// exponeringar, 0,2 % CTR) - snippeten ska leda med nästa konkreta event och
// datum i stället för en generisk rad. Ren modul - testas i
// organizerMeta.test.ts.

const TZ = 'Europe/Stockholm';
const shortDateFmt = new Intl.DateTimeFormat('sv-SE', { timeZone: TZ, day: 'numeric', month: 'short' });

/** "5 dec" - svensk kortform utan punkt ("dec." → "dec"). */
export function shortDate(timeIso: string): string {
    return shortDateFmt.format(new Date(timeIso)).replace(/\./g, '');
}

/** Sidtiteln: staden in när den finns - "Bio Roy i Göteborg: program och
 *  evenemang" känns igen och matchar frågor som "bio roy göteborg". */
export function organizerTitle(name: string, city?: string | null): string {
    return city
        ? `${name} i ${city}: program och evenemang`
        : `${name}: evenemang och program`;
}

/** Eventtitlar kan vara långa kompositsträngar - klipp så snippeten rymmer
 *  två event plus svansen. */
const EVENT_TITLE_MAX = 38;
const DESC_MAX = 170;

function trimEventTitle(title: string): string {
    const clean = title.replace(/\s+/g, ' ').trim();
    return clean.length > EVENT_TITLE_MAX ? `${clean.slice(0, EVENT_TITLE_MAX - 1).trimEnd()}…` : clean;
}

/** Beskrivningen leder med nästa 1-2 event med datum ("Härnäst: X 5 dec,
 *  Y 12 dec.") och slutar i den gamla sammanfattningen. Två event när de
 *  ryms inom DESC_MAX, annars ett; utan event: gamla generiska formen.
 *  `citiesText` är en färdig svensk lista ("Göteborg" eller "Lund, Malmö
 *  och Eslöv") eller tom sträng. */
export function organizerDescription(
    name: string,
    events: { title: string; time: string }[],
    citiesText: string,
): string {
    const where = citiesText ? ` i ${citiesText}` : '';
    const tail = `Alla ${events.length} kommande evenemang från ${name}${where} med tider och platser - gratis på VADKUL-kartan.`;
    for (const take of [2, 1]) {
        const picked = events.slice(0, take);
        if (!picked.length) break;
        const lead = `Härnäst: ${picked
            .map(e => `${trimEventTitle(e.title)} ${shortDate(e.time)}`)
            .join(', ')}. `;
        if (take === 1 || (lead + tail).length <= DESC_MAX) return lead + tail;
    }
    return `${events.length} kommande evenemang från ${name}${where}. Se datum, tider och platser - gratis på VADKUL-kartan.`;
}
