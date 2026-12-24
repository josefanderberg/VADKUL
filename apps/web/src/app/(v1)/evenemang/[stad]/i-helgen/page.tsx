import { safeJsonLd } from '@/utils/jsonLd';
import Link from 'next/link';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import {
    CITIES, getCityEvents, getNationalUpcomingCount, dayLabel, weekendKeys, topVenues, exampleTitles, svList,
    weekendEventsOf, weekendSpanLabel, weekendTitle, distKm, endSentence, WEEKEND_PAGE_INDEX_MIN, META_DESCRIPTION_MAX,
} from '../../cityData';
import { EventDayList, buildEventsJsonLd, buildBreadcrumbJsonLd, buildFaqJsonLd, FaqSection, type Faq } from '../../EventList';
import TopNav from '../../TopNav';
import IntegritetsRad from '../../IntegritetsRad';
import { cityMapHref } from '../../CityMapHero';
import { DayFilterProvider } from '../../dayFilter';
import CityVisitBeacon from '@/components/analytics/CityVisitBeacon';

// Helgsidan per stad (#463): "vad händer i örebro i helgen" är en egen
// sökfras med egen volym, och det var helgfrågorna som tappade mest efter
// Googles core-uppdatering i november 2026. Sidan har bara helgens event,
// med 🔥 Populära (pipelinens klassning, apps/scraper utils/popularEvent)
// överst inom varje dag och resten i tidsordning. Inget eget urval: den
// handplockade Rekommenderat-karusellen revs 9/8 för att urvalet inte höll.
//
// Ingen kart-hero här: heronas dagchips (Idag/Imorgon) blir tomma på en sida
// som bara har helgen. Länken till kartan står i toppnaven och under listan.
//
// "Helgen" = weekendKeys(): kommande lör+sön, eller det som är kvar av en
// pågående helg. Bakas vid build, och morgonbygget håller sidan dagsfärsk.
export const dynamic = 'force-static';
export const dynamicParams = false;

export function generateStaticParams() {
    return CITIES.map(c => ({ stad: c.slug }));
}

async function load(stad: string) {
    const city = CITIES.find(c => c.slug === stad);
    if (!city) return null;
    const { events: all, updatedAt } = await getCityEvents(city);
    const keys = weekendKeys();
    const events = weekendEventsOf(all, keys);
    return { city, all, events, keys, updatedAt };
}

/** "I helgen 19-20 december i Örebro: A, B och C. 37 evenemang, populära först."
 *  Så många namn som ryms inom Googles utdrag. */
function weekendDescription(cityName: string, span: string, count: number, ex: string[]): string {
    const tail = ` ${count} evenemang, populära först.`;
    for (let n = ex.length; n >= 1; n--) {
        const s = `${endSentence(`I helgen ${span} i ${cityName}: ${svList(ex.slice(0, n))}`)}${tail}`;
        if (s.length <= META_DESCRIPTION_MAX) return s;
    }
    return `I helgen ${span} händer ${count} saker i ${cityName} med omnejd. Populära först, gratis på VADKUL.`;
}

export async function generateMetadata({ params }: { params: Promise<{ stad: string }> }): Promise<Metadata> {
    const { stad } = await params;
    const d = await load(stad);
    if (!d) return {};
    const { city, events, keys } = d;
    const description = weekendDescription(city.name, weekendSpanLabel(keys), events.length, exampleTitles(events, keys));
    const path = `/evenemang/${city.slug}/i-helgen`;
    return {
        title: weekendTitle(city.name, events.length),
        description,
        // Tunn helg (småorter, mellandagar) -> noindex och ur sitemapen, men
        // sidan finns kvar så att länkar inte 404:ar.
        ...(events.length < WEEKEND_PAGE_INDEX_MIN ? { robots: { index: false, follow: true } } : {}),
        alternates: { canonical: path },
        openGraph: {
            title: weekendTitle(city.name, events.length),
            description,
            url: path,
            type: 'website',
            siteName: 'VADKUL',
            locale: 'sv_SE',
            // Stadens delningsbild (samma kartbild), daglig cache-bust som stadssidan.
            images: [{
                url: `/evenemang/${city.slug}/delningsbild.png?v=${keys[0] ?? ''}`,
                width: 1200,
                height: 630,
                type: 'image/png',
                alt: 'Evenemang i staden på VADKUL-kartan',
            }],
        },
    };
}

export default async function CityWeekendPage({ params }: { params: Promise<{ stad: string }> }) {
    const { stad } = await params;
    const d = await load(stad);
    if (!d) notFound();
    const { city, all, events, keys, updatedAt } = d;
    const nationalCount = await getNationalUpcomingCount();
    const span = weekendSpanLabel(keys);
    const popCount = events.filter(e => e.pop).length;
    const ex = exampleTitles(events, keys);
    const venues = topVenues(events, city.name, 3);
    const path = `/evenemang/${city.slug}/i-helgen`;

    const faqs: Faq[] = [
        {
            q: `Vad händer i ${city.name} i helgen?`,
            a: events.length > 0
                ? endSentence(`I helgen ${span} finns ${events.length} evenemang i ${city.name} med omnejd${ex.length ? `, bland annat ${svList(ex)}` : ''}`)
                : `Helgens program är inte publicerat än. Just nu ligger ${all.length} kommande evenemang i ${city.name} på VADKUL.`,
        },
        ...(venues.length >= 2 ? [{
            q: `Var händer det mest i ${city.name} i helgen?`,
            a: `Flest evenemang i helgen är det på ${svList(venues)}.`,
        }] : []),
        {
            q: 'Vilka event räknas som populära?',
            a: 'Populära är de event som drar mest folk och intresse, till exempel stora konserter, festivaler och föreställningar. De står först varje dag i listan.',
        },
    ];

    const jsonLd = buildEventsJsonLd(`Evenemang i ${city.name} i helgen`, events, city.name, path);
    const breadcrumbLd = buildBreadcrumbJsonLd([
        { name: 'VADKUL', path: '/' },
        { name: 'Evenemang', path: '/evenemang' },
        { name: city.name, path: `/evenemang/${city.slug}` },
        { name: 'I helgen', path },
    ]);
    const faqLd = buildFaqJsonLd(faqs);

    // Helgsidorna i de närmaste städerna - samma närhetsurval som stadssidan.
    const nearby = CITIES
        .filter(c => c.slug !== city.slug)
        .map(c => ({ c, d: distKm(city.lat, city.lng, c.lat, c.lng) }))
        .sort((a, b) => a.d - b.d)
        .slice(0, 8)
        .map(x => x.c);

    return (
        <main className="min-h-screen bg-slate-50 dark:bg-zinc-950 text-slate-800 dark:text-zinc-200">
            <CityVisitBeacon stad={city.slug} />
            <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: safeJsonLd(jsonLd) }} />
            <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: safeJsonLd(breadcrumbLd) }} />
            <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: safeJsonLd(faqLd) }} />
            <TopNav
                backHref={`/evenemang/${city.slug}`}
                backLabel={`Alla evenemang i ${city.name}`}
                ctaHref={cityMapHref(city)}
                ctaCount={nationalCount}
            />
            <div className="max-w-2xl mx-auto px-5 pt-6 pb-10">
                <h1 className="text-3xl font-black text-[#006AA7] dark:text-sky-400 tracking-tight">
                    Vad händer i {city.name} i helgen?
                </h1>
                <p className="mt-3 text-sm leading-relaxed text-slate-600 dark:text-zinc-400 font-medium">
                    {events.length > 0 ? (
                        <>
                            I helgen {span} händer <strong className="text-slate-900 dark:text-zinc-100">{events.length} saker</strong> i
                            {' '}{endSentence(`${city.name} med omnejd${ex.length > 0 ? `, bland annat ${svList(ex)}` : ''}`)}
                            {popCount > 0 && <> De {popCount} populäraste står först varje dag, resten i tidsordning.</>}
                            {venues.length >= 2 && <> Mest händer på {svList(venues)}.</>}
                        </>
                    ) : (
                        <>Helgens program är inte publicerat än. Se <Link href={`/evenemang/${city.slug}`} className="text-[#006AA7] dark:text-sky-400 font-bold">alla {all.length} kommande evenemang i {city.name}</Link>.</>
                    )}
                </p>
                <p className="mt-1 text-xs font-bold text-slate-400 dark:text-zinc-500">Uppdaterad {dayLabel(updatedAt)}</p>

                {events.length > 0 && (
                    <DayFilterProvider>
                        <EventDayList events={events} cityName={city.name} popFirst />
                    </DayFilterProvider>
                )}

                <FaqSection faqs={faqs} />

                <div className="mt-10 pt-6 border-t border-slate-200 dark:border-zinc-800">
                    <h2 className="text-xs font-black uppercase tracking-widest text-slate-400 dark:text-zinc-500 mb-3">I helgen i fler städer</h2>
                    <div className="flex flex-wrap gap-2">
                        {nearby.map(c => (
                            <Link
                                key={c.slug}
                                href={`/evenemang/${c.slug}/i-helgen`}
                                className="px-3 py-1.5 rounded-full bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 text-xs font-bold text-slate-600 dark:text-zinc-400 hover:border-[#006AA7]/40 dark:hover:border-sky-400/40 hover:text-[#006AA7] dark:hover:text-sky-400 transition-colors"
                            >
                                {c.name}
                            </Link>
                        ))}
                        <Link
                            href={cityMapHref(city)}
                            className="px-3 py-1.5 rounded-full bg-[#006AA7] border border-[#006AA7] text-xs font-bold text-white hover:bg-[#00598c] transition-colors"
                        >
                            Se alla event på kartan →
                        </Link>
                    </div>
                </div>

                <IntegritetsRad />
            </div>
        </main>
    );
}
