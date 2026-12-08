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

// ─── Vanliga frågor (#368) ───────────────────────────────────────────────
// Search Console 8/11-5/12 2026: sökningar med "program" eller "evenemang"
// klickas 3-25 % på arrangörssidorna (frölunda kulturhus program, kåken
// program), bara namnet 0,1-0,8 % (bio roy: 4 154 exponeringar, 3 klick).
// Den som söker bara namnet vill till stället självt - vinsten ligger i att
// svara på program-, helg-, adress- och biljettfrågorna med arrangörens egna
// event. Svaren bär alltid datum, så de är sanna även när sidan legat i
// cachen några timmar (arrangörssidan är ISR).

const weekdayFmt = new Intl.DateTimeFormat('sv-SE', { timeZone: TZ, weekday: 'long' });

/** "tisdag 8 dec" */
function weekdayDate(timeIso: string): string {
    return `${weekdayFmt.format(new Date(timeIso))} ${shortDate(timeIso)}`;
}

/** "A, B och C" */
function ochLista(xs: string[]): string {
    return xs.length <= 1 ? (xs[0] ?? '') : `${xs.slice(0, -1).join(', ')} och ${xs[xs.length - 1]}`;
}

export type OrganizerFaq = { q: string; a: string };
type FaqEvent = { title: string; time: string; locationName?: string | null };

const FAQ_EXEMPEL = 3;
/** Platsen ska bära en majoritet av eventen för att nämnas som "här". */
const PLATS_ANDEL = 0.6;
const PLATS_MAX = 80;

/** Platsen där arrangören håller de flesta av sina event, om en sådan finns
 *  och säger mer än bara arrangörens namn. */
function huvudplats(name: string, events: FaqEvent[]): { plats: string; antal: number } | null {
    const antalPer = new Map<string, number>();
    for (const e of events) {
        const plats = (e.locationName ?? '').replace(/\s+/g, ' ').trim();
        if (plats) antalPer.set(plats, (antalPer.get(plats) ?? 0) + 1);
    }
    let bäst: { plats: string; antal: number } | null = null;
    for (const [plats, antal] of antalPer) if (!bäst || antal > bäst.antal) bäst = { plats, antal };
    if (!bäst || bäst.antal < 2 || bäst.antal < events.length * PLATS_ANDEL) return null;
    if (bäst.plats.length > PLATS_MAX || bäst.plats.toLowerCase() === name.toLowerCase()) return null;
    return bäst;
}

/**
 * Arrangörssidans vanliga frågor. `events` är arrangörens kommande event i
 * tidsordning, `weekendKeys` helgens dagnycklar och `dayKey` nyckeln för en
 * tid (båda ur cityData, så helgen räknas som på stadssidorna). `site` är
 * arrangörens egen sajt utan protokoll ("bioroy.se"), eller null.
 */
export function organizerFaqs(
    name: string,
    events: FaqEvent[],
    weekendKeys: string[],
    dayKey: (timeIso: string) => string,
    site?: string | null,
): OrganizerFaq[] {
    if (!events.length) return [];
    const medDag = (e: FaqEvent) => `${trimEventTitle(e.title)} ${weekdayDate(e.time)}`;
    const faqs: OrganizerFaq[] = [];

    const närmast = events.slice(0, FAQ_EXEMPEL).map(medDag);
    faqs.push({
        q: `Vad står på programmet hos ${name}?`,
        a: `Närmast: ${ochLista(närmast)}.${events.length > FAQ_EXEMPEL ? ` Hela programmet, ${events.length} kommande evenemang, står i listan ovan.` : ''}`,
    });

    const helg = events.filter(e => weekendKeys.includes(dayKey(e.time)));
    const fler = helg.length - FAQ_EXEMPEL;
    faqs.push({
        q: `Vad händer hos ${name} i helgen?`,
        a: helg.length
            ? `I helgen: ${ochLista(helg.slice(0, FAQ_EXEMPEL).map(medDag))}${fler > 0 ? `, och ${fler} till` : ''}.`
            : `Inget är listat i helgen just nu. Nästa evenemang är ${medDag(events[0])}.`,
    });

    const plats = huvudplats(name, events);
    if (plats) {
        faqs.push({
            q: `Var håller ${name} till?`,
            a: plats.antal === events.length
                ? `Alla ${events.length} kommande evenemang hålls på ${plats.plats}.`
                : `${plats.antal} av ${events.length} kommande evenemang hålls på ${plats.plats}.`,
        });
    }

    if (site) {
        faqs.push({
            q: `Hur köper man biljetter eller anmäler sig hos ${name}?`,
            // Bara det vi vet: källan kan vara kommunens kalender (Frölunda
            // Kulturhus ligger på goteborg.se), så svaret säger inte vem
            // som säljer.
            a: `VADKUL säljer inga biljetter. Varje evenemang i listan länkar vidare till sin egen sida på ${site}, med uppgifterna om biljetter och anmälan.`,
        });
    }
    return faqs;
}
