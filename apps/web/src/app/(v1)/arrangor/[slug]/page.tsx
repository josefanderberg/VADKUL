import { safeJsonLd } from '@/utils/jsonLd';
import Link from 'next/link';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { svList, weekendKeys, dayKey } from '../../evenemang/cityData';
import { EventDayList, FaqSection, buildEventsJsonLd, buildBreadcrumbJsonLd, buildFaqJsonLd } from '../../evenemang/EventList';
import TopNav from '../../evenemang/TopNav';
import CityMapHero, { cityMapHref } from '../../evenemang/CityMapHero';
import { DayFilterProvider } from '../../evenemang/dayFilter';
import { getOrganizer, getNationalUpcomingCountRuntime, type Organizer } from '../organizerData';
import { ORGANIZER_PAGE_INDEX_MIN, organizerHref, withOrganizerFilter } from '@/utils/organizerPages';
import { organizerTitle, organizerDescription, organizerFaqs } from '@/utils/organizerMeta';

// Arrangörssidan (29/9): alla kommande event från en arrangör, för besökarna
// (och Google). Statistiken för arrangören visas ALDRIG här - besökssiffror
// är inte publika (ägarbeslut 29/8); den går till arrangören per mejl.
//
// Renderas på begäran och cachas (ISR): 2 000+ arrangörer går inte att
// förrendera vid deploy. Datat ändras bara vid deploy, och varje deploy
// tömmer cachen; revalidate håller "kommande"-urvalet dagsfärskt däremellan.
// Listan filtrerar dessutom bort gårdagar i klienten (DayFilteredList).
export const revalidate = 21600;
export const dynamicParams = true;

export function generateStaticParams() {
    return [];
}

/** Arrangörens egen sajt, när den finns (inte för Facebook-arrangörer). */
function siteUrl(o: Organizer): string | null {
    const d = o.domains.find(x => !/(^|\.)facebook\.com$/.test(x));
    return d ? `https://${d}` : null;
}

// Titel och beskrivning bor i utils/organizerMeta (#319): staden in i titeln
// och beskrivningen leder med nästa konkreta event och datum - snippeten ska
// ge något som arrangörens egen träff inte ger.
function description(o: Organizer): string {
    return organizerDescription(o.name, o.events, o.cities.length ? svList(o.cities.map(c => c.name)) : '');
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
    const { slug } = await params;
    const o = await getOrganizer(slug);
    if (!o) return { title: 'Arrangör', robots: { index: false } };
    const desc = description(o);
    return {
        title: organizerTitle(o.name, o.cities[0]?.name),
        description: desc,
        // Tunna sidor finns (länkarna ska inte 404:a) men bjuds inte ut.
        ...(o.events.length < ORGANIZER_PAGE_INDEX_MIN ? { robots: { index: false, follow: true } } : {}),
        alternates: { canonical: organizerHref(o.slug) },
        openGraph: {
            title: `${o.name} på VADKUL: ${o.events.length} kommande evenemang`,
            description: desc,
            url: organizerHref(o.slug),
            type: 'website',
            siteName: 'VADKUL',
            locale: 'sv_SE',
        },
    };
}

export default async function OrganizerPage({ params }: { params: Promise<{ slug: string }> }) {
    const { slug } = await params;
    const o = await getOrganizer(slug);
    if (!o) notFound();
    const nationalCount = await getNationalUpcomingCountRuntime();
    const home = o.cities[0] ?? null;
    const site = siteUrl(o);
    const path = organizerHref(o.slug);

    const jsonLd = buildEventsJsonLd(`Evenemang från ${o.name}`, o.events, home?.name ?? 'Sverige', path);
    const breadcrumbLd = buildBreadcrumbJsonLd([
        { name: 'VADKUL', path: '/' },
        ...(home ? [{ name: home.name, path: `/evenemang/${home.slug}` }] : []),
        { name: o.name, path },
    ]);
    const orgLd = {
        '@context': 'https://schema.org',
        '@type': 'Organization',
        name: o.name,
        ...(site ? { url: site } : {}),
    };
    // Vanliga frågor (#368): program-, helg-, adress- och biljettfrågorna
    // besvarade med arrangörens egna event - se utils/organizerMeta.
    const faqs = organizerFaqs(o.name, o.events, weekendKeys(), dayKey, site ? site.replace(/^https:\/\//, '') : null);

    return (
        <main className="min-h-screen bg-slate-50 dark:bg-zinc-950 text-slate-800 dark:text-zinc-200">
            <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: safeJsonLd(jsonLd) }} />
            <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: safeJsonLd(breadcrumbLd) }} />
            <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: safeJsonLd(orgLd) }} />
            {faqs.length > 0 && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: safeJsonLd(buildFaqJsonLd(faqs)) }} />}
            <TopNav ctaHref={home ? cityMapHref(home) : '/'} ctaCount={nationalCount} />
            <div className="max-w-2xl mx-auto px-5 pt-6 pb-10">
                <p className="text-xs font-black uppercase tracking-widest text-slate-400 dark:text-zinc-500">Arrangör</p>
                <h1 className="mt-1 text-3xl font-black text-[#006AA7] dark:text-sky-400 tracking-tight">{o.name}</h1>
                <p className="mt-3 text-sm leading-relaxed text-slate-600 dark:text-zinc-400 font-medium">
                    Just nu ligger <strong className="text-slate-900 dark:text-zinc-100">{o.events.length} kommande evenemang</strong> från
                    {' '}{o.name} på VADKUL
                    {o.cities.length > 0 && <>, i {svList(o.cities.map(c => c.name))}</>}.
                    {' '}Klicka på ett event för tid, plats och biljetter, eller se alla på kartan.
                </p>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                    {site && (
                        <a
                            href={site}
                            target="_blank"
                            rel="noopener"
                            className="px-3 py-1.5 rounded-full bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 text-xs font-bold text-slate-600 dark:text-zinc-400 hover:border-[#006AA7]/40 hover:text-[#006AA7] dark:hover:text-sky-400 transition-colors"
                        >
                            {site.replace(/^https:\/\//, '')} ↗
                        </a>
                    )}
                    {/* Kartan filtrerad till arrangören (?arrangor=, 29/9):
                        alla deras kommande event, bricka överst för att släppa. */}
                    <Link
                        href={withOrganizerFilter(home ? cityMapHref(home) : '/', o.slug)}
                        className="px-3 py-1.5 rounded-full bg-[#006AA7] border border-[#006AA7] text-xs font-bold text-white hover:bg-[#00598c] transition-colors"
                    >
                        Se alla på kartan →
                    </Link>
                </div>

                {/* "Program" som rubrik (#368): ordet stod bara i titeln, och
                    det är program-sökningarna som klickas. */}
                <h2 className="mt-6 text-xs font-black uppercase tracking-widest text-slate-400 dark:text-zinc-500">Program och kommande evenemang</h2>
                <DayFilterProvider>
                    {/* KART-HERON (7/10, Josef: "kan vi inte bara ha en karta
                        också inne på arrangören ... så man kan se eventen
                        utplacerade"): samma förrenderade stadsbild + levande
                        brickor som stadssidorna, fast med BARA arrangörens
                        event. Periodchipsen i heron styr listan nedanför via
                        samma delade dagfilter. */}
                    {home && <CityMapHero city={home} events={o.events} recommended={[]} organizerSlug={o.slug} />}
                    <EventDayList events={o.events} cityName={home?.name ?? o.name} />
                </DayFilterProvider>

                <FaqSection faqs={faqs} />

                <div className="mt-10 pt-6 border-t border-slate-200 dark:border-zinc-800">
                    {o.neighbours.length > 0 && home && (
                        <>
                            <h2 className="text-xs font-black uppercase tracking-widest text-slate-400 dark:text-zinc-500 mb-3">Fler arrangörer i {home.name}</h2>
                            <div className="flex flex-wrap gap-2 mb-6">
                                {o.neighbours.map(n => (
                                    <Link
                                        key={n.slug}
                                        href={organizerHref(n.slug)}
                                        className="px-3 py-1.5 rounded-full bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 text-xs font-bold text-slate-600 dark:text-zinc-400 hover:border-[#006AA7]/40 dark:hover:border-sky-400/40 hover:text-[#006AA7] dark:hover:text-sky-400 transition-colors"
                                    >
                                        {n.name}
                                    </Link>
                                ))}
                            </div>
                        </>
                    )}
                    {home && (
                        <Link
                            href={`/evenemang/${home.slug}`}
                            className="text-sm font-black text-[#006AA7] dark:text-sky-400"
                        >
                            Allt som händer i {home.name} →
                        </Link>
                    )}
                    {/* Lägg till-vägen (7/10, Josef: "man måste kunna lägga
                        till event"): samma platsval-först-flöde (&skapa=1)
                        som stadssidornas skapa-knappar - saknades här. */}
                    <p className="mt-4">
                        <Link
                            href={home ? `${cityMapHref(home)}&skapa=1` : '/?skapa=1'}
                            className="inline-flex items-center gap-1.5 rounded-full bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 px-3.5 py-2 text-xs font-black text-slate-600 dark:text-zinc-400 hover:border-[#006AA7]/40 hover:text-[#006AA7] dark:hover:text-sky-400 transition-colors"
                        >
                            + Lägg till ett event{home ? ` i ${home.name}` : ''}
                        </Link>
                    </p>
                    <p className="mt-6 text-xs text-slate-400 dark:text-zinc-500 font-medium">
                        Eventen hämtas automatiskt från {site ? site.replace(/^https:\/\//, '') : 'arrangörens egna kanaler'} och
                        {' '}visas gratis på VADKUL. Är du från {o.name}? Hör av dig till{' '}
                        <a href="mailto:info@vadkul.se" className="text-[#006AA7] dark:text-sky-400">info@vadkul.se</a>.
                    </p>
                </div>
            </div>
        </main>
    );
}
