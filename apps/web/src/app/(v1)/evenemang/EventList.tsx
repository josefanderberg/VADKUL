import type { ReactNode } from 'react';
import { dayKey, dayLabel, shortDayLabel, clockLabel, hourOf, type CityEvent } from './cityData';
import DayFilteredList, { type ListedDay, type ListedEvent } from './DayFilteredList';
import { groupDayDuplicates } from '@/utils/groupDups';
import { normalizePriceLabel } from '@/utils/priceLabel';
import { classifySource } from '@/utils/sources';
import { planCategoryExtras } from '@/utils/listHorizon';

const sourceField = (id: string): { source?: string } => {
    const s = classifySource(id);
    return s ? { source: s } : {};
};

// Delade byggstenar för stads- och kategorisidorna: dag-grupperad eventlista
// + schema.org-markup. Sidorna ska se ut och bete sig identiskt — bara
// urvalet av event skiljer.

// Hur många dagar som listas dag-för-dag. Varje listad dag tar med ALLA sina
// event — klienten avtäcker dagarna en i taget vid scroll (DayFilteredList),
// så allt renderas ändå inte på en gång. Event bortom horisonten sammanfattas
// med "…längre fram"-raden; kartan är alltid den fulla vyn.
export const DAYS_LISTED = 14;

export const mapHref = (id: string) => `/?event=${encodeURIComponent(id)}`;

const SITE = 'https://vadkul.se';

// Generisk fallback (sajtens OG-kort) för event utan egen bild — Google
// flaggar Event-poster som helt saknar image.
const FALLBACK_EVENT_IMAGE = `${SITE}/opengraph-image`;

/** Prisetikett ("Gratis", "160 kr", "20–50 kr") → schema.org-Offer.
 *  Intervall ger lägsta priset; oigenkännligt format ger inget offer alls
 *  (hellre inget än fel siffra). */
function offerFromPrice(price: string | undefined, url: string) {
    const label = normalizePriceLabel(price);
    if (!label) return null;
    const free = label === 'Gratis';
    const m = label.match(/\d+(?:[.,]\d+)?/);
    if (!free && !m) return null;
    return {
        '@type': 'Offer',
        price: free ? 0 : Number(m![0].replace(',', '.')),
        priceCurrency: 'SEK',
        url,
        availability: 'https://schema.org/InStock',
    };
}

/** Källsajtens origin — event-id:t för scrapade event ÄR källans URL, så
 *  arrangörens webbplats är id:ts origin. null för ett icke-URL-id. */
function organizerUrl(id: string): string | null {
    try { return new URL(id).origin; } catch { return null; }
}

/** schema.org ItemList med Event-poster för de ~25 närmaste eventen.
 *  Fälten utöver minimum (endDate/description/image/offers/organizer.url/
 *  performer) fylls i så långt datat räcker — Search Console flaggar annars
 *  varje post som "kan förbättras". endDate finns inte i källdatat: tidsatta
 *  event antas pågå 2 h, heldagsevent (utan klockslag) dygnet ut. performer
 *  sätts till värden (PerformingGroup) — närmare än så kommer vi inte utan
 *  artistdata. */
export function buildEventsJsonLd(listName: string, events: CityEvent[], cityName: string, pageUrl: string) {
    return {
        '@context': 'https://schema.org',
        '@type': 'ItemList',
        name: listName,
        url: `${SITE}${pageUrl}`,
        numberOfItems: events.length,
        itemListElement: events.slice(0, 25).map((e, i) => {
            const eventUrl = `${SITE}${mapHref(e.id)}`;
            const startMs = Date.parse(e.time);
            const endDate = new Date(startMs + (e.hasSpecificTime ? 2 * 3_600_000 : 24 * 3_600_000 - 1000)).toISOString();
            const offer = offerFromPrice(e.price, eventUrl);
            const orgUrl = organizerUrl(e.id);
            return {
                '@type': 'ListItem',
                position: i + 1,
                item: {
                    '@type': 'Event',
                    name: e.title,
                    startDate: e.time,
                    endDate,
                    eventStatus: 'https://schema.org/EventScheduled',
                    eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
                    location: {
                        '@type': 'Place',
                        name: e.locationName || cityName,
                        address: { '@type': 'PostalAddress', addressLocality: cityName, addressCountry: 'SE' },
                    },
                    image: e.coverImage || FALLBACK_EVENT_IMAGE,
                    ...(e.description ? { description: e.description } : {}),
                    ...(e.hostName
                        ? {
                            organizer: { '@type': 'Organization', name: e.hostName, ...(orgUrl ? { url: orgUrl } : {}) },
                            performer: { '@type': 'PerformingGroup', name: e.hostName },
                        }
                        : {}),
                    ...(offer ? { offers: offer } : {}),
                    url: eventUrl,
                },
            };
        }),
    };
}

/** schema.org BreadcrumbList (Hem → Evenemang → Stad → ev. kategori) — ger
 *  Google sökvägen och snyggare brödsmulor i träfflistan. */
export function buildBreadcrumbJsonLd(crumbs: { name: string; path: string }[]) {
    return {
        '@context': 'https://schema.org',
        '@type': 'BreadcrumbList',
        itemListElement: crumbs.map((c, i) => ({
            '@type': 'ListItem',
            position: i + 1,
            name: c.name,
            item: `${SITE}${c.path}`,
        })),
    };
}

export type Faq = { q: string; a: string };

export function buildFaqJsonLd(faqs: Faq[]) {
    return {
        '@context': 'https://schema.org',
        '@type': 'FAQPage',
        mainEntity: faqs.map(f => ({
            '@type': 'Question',
            name: f.q,
            acceptedAnswer: { '@type': 'Answer', text: f.a },
        })),
    };
}

/** Synlig FAQ ("Vad händer i X idag?" …) — svaren bakas ur eventdatat i
 *  sidorna, så texten är unik per sida och färsk per deploy. FAQPage-schemat
 *  kräver att frågorna faktiskt SYNS på sidan — den här sektionen är den
 *  synliga halvan, buildFaqJsonLd den maskinläsbara. */
export function FaqSection({ faqs }: { faqs: Faq[] }) {
    if (!faqs.length) return null;
    return (
        <section className="mt-10 pt-6 border-t border-slate-200 dark:border-zinc-800">
            <h2 className="text-sm font-black text-slate-900 dark:text-zinc-100 mb-3">Vanliga frågor</h2>
            <dl className="space-y-4">
                {faqs.map(f => (
                    <div key={f.q}>
                        <dt className="text-sm font-black text-slate-800 dark:text-zinc-200">{f.q}</dt>
                        <dd className="mt-1 text-sm leading-relaxed text-slate-600 dark:text-zinc-400 font-medium">{f.a}</dd>
                    </div>
                ))}
            </dl>
        </section>
    );
}

/** Hela eventsektionen: filterrad överst (Idag/Imorgon/I helgen + timstaplar),
 *  därefter `children` (t.ex. kategorichips) och den dag-grupperade listan.
 *  Servern förbygger raderna till rena strängar här — cityData (fs) kan inte
 *  importeras från klientkomponenter.
 *  (Rekommenderat-karusellen låg här tidigare — borttagen 9/8 på ägarbeslut:
 *  urvalet höll inte måttet. Lägg inte tillbaka den utan ett bättre urval.) */
export function EventDayList({ events, cityName, children }: {
    events: CityEvent[];
    cityName: string;
    children?: ReactNode;
}) {
    const { days, restCount, restByCategory } = buildListedDays(events, cityName);
    return (
        <DayFilteredList days={days} restCount={restCount} restByCategory={restByCategory} cityName={cityName}>
            {children}
        </DayFilteredList>
    );
}

/** Event → klientens färdiga dagar (rena strängar). Delas av sidornas
 *  EventDayList och stadens opt-in.json (route handler), så opt-in-raderna
 *  får EXAKT samma form som serverns och kan sys in i listan i klienten.
 *  De första DAYS_LISTED dagarna är listans fönster; därefter följer
 *  `beyond`-dagar med glesa kategoriers senare event (utils/listHorizon),
 *  som klienten visar bara när kategorin är vald. */
export function buildListedDays(events: CityEvent[], cityName: string): { days: ListedDay[]; restCount: number; restByCategory: Record<string, number> } {
    const byDay = new Map<string, CityEvent[]>();
    for (const e of events) {
        const k = dayKey(e.time);
        const list = byDay.get(k);
        if (list) list.push(e); else byDay.set(k, [e]);
    }
    const allDays = [...byDay.entries()];
    const days = allDays.slice(0, DAYS_LISTED);
    // Glesa kategoriers senare event → extra `beyond`-dagar (se filhuvudet).
    const { extras, restByCategory } = planCategoryExtras(
        days.flatMap(([, l]) => l),
        allDays.slice(DAYS_LISTED).flatMap(([, l]) => l),
    );
    const beyondByDay = new Map<string, CityEvent[]>();
    for (const e of extras) {
        const k = dayKey(e.time);
        const list = beyondByDay.get(k);
        if (list) list.push(e); else beyondByDay.set(k, [e]);
    }
    let listed = 0;
    // En CityEvent → en färdig klientrad (rena strängar, se ovan).
    const toRow = (e: CityEvent, cityName: string): Omit<ListedEvent, 'dups'> => ({
        id: e.id,
        href: mapHref(e.id),
        emoji: e.emoji || '📍',
        title: e.title,
        meta: (e.hasSpecificTime ? `kl ${clockLabel(e.time)} · ` : '')
            + (e.locationName || cityName)
            + (e.hostName && e.hostName !== e.locationName ? ` · ${e.hostName}` : ''),
        // Fält för bildkorts-raden (samma stil som eventkortets
        // närhetslista): omslagsbild + inforad (plats · tid · pris · antal).
        coverImage: e.coverImage,
        place: e.locationName || cityName,
        clock: e.hasSpecificTime ? clockLabel(e.time) : null,
        price: normalizePriceLabel(e.price),
        attendees: e.attendees ?? 0,
        hour: e.hasSpecificTime ? hourOf(e.time) : null,
        t: Date.parse(e.time),
        // Överlämningen till kartan (sessionStorage-seed vid klick,
        // se utils/eventSeed): kortet på /?event= öppnar direkt på
        // radens data i stället för att vänta på Sverige-lagren.
        lat: e.lat,
        lng: e.lng,
        category: e.category,
        hostName: e.hostName ?? null,
        // Arrangörssidan - bara när den finns, samma mindre-HTML-mönster.
        ...(e.hostSlug ? { hostSlug: e.hostSlug } : {}),
        description: e.description ?? null,
        // Källnyckeln finns bara på opt-in-raderna (stadens opt-in.json) —
        // Fler-radens chips filtrerar per källa. Sidornas egna rader är
        // aldrig från en opt-in-källa, så fältet uteblir där (mindre HTML).
        ...sourceField(e.id),
        // 🔥-flaggan bara när satt — samma mindre-HTML-mönster som source.
        ...(e.pop ? { pop: true } : {}),
        // Affiliatelänken (BOKA + guldkant) — bara på provisionsraderna.
        ...(e.bookUrl ? { bookUrl: e.bookUrl } : {}),
        // Gilla-antalet bara när det finns - samma mindre-HTML-mönster.
        ...(e.likes ? { likes: e.likes } : {}),
        // Mittpunkts-positioner: ingen vägbeskrivning (#306).
        ...(e.approxGeo ? { approxGeo: true } : {}),
    });
    const buildDay = (k: string, list: CityEvent[], beyond: boolean): ListedDay => {
        // ALLA dagens event listas (ingen budget). Dagens dubbletter
        // (samma titel — biblioteksfilialernas kopior) grupperas till EN
        // rad var (groupDups); övriga tillfällen följer med raden som
        // dups och radas upp bakom utfällningen i klienten. Bild först
        // inom dagen: grupper vars representant har omslagsbild överst,
        // bildlösa under; tidsordningen (listan kommer tidssorterad)
        // bevaras inbördes.
        const groups = groupDayDuplicates(list);
        const shown = [...groups.filter(g => !!g.rep.coverImage), ...groups.filter(g => !g.rep.coverImage)];
        return {
            key: k,
            label: dayLabel(list[0].time),
            short: shortDayLabel(list[0].time),
            ...(beyond ? { beyond: true } : {}),
            events: shown.map(g => ({
                ...toRow(g.rep, cityName),
                ...(g.dups.length > 0 ? { dups: g.dups.map(d => toRow(d, cityName)) } : {}),
            })),
        };
    };
    const shownDays: ListedDay[] = days
        .map(([k, list]) => {
            listed += list.length;
            return buildDay(k, list, false);
        })
        .filter(d => d.events.length > 0);
    const beyondDays = [...beyondByDay.entries()].map(([k, list]) => buildDay(k, list, true));
    // "…längre fram" i Alla-vyn räknar allt utanför fönstret — även de
    // extra-rader som bara syns under en vald kategori.
    const restCount = events.length - listed;
    return { days: [...shownDays, ...beyondDays], restCount, restByCategory };
}
