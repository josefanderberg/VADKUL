import EventSymbol from '@/components/ui/EventSymbol';
import { safeJsonLd } from '@/utils/jsonLd';
import Link from 'next/link';
import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import {
    CITIES, CATEGORY_PAGES,
    categoryBySlug, getCityCategoryEvents, getCityEvents, getCityOptInEvents, getNationalUpcomingCount, getCityCategoryChips, countBySource, getCategoryCombos, dayLabel, cityTitle, categoryTitle, seasonalCategory, categoryLead,
    todayKey, weekendKeys, weekKeys, countByDayKeys, countsSentence, topVenues, exampleTitles, svList,
} from '../../cityData';
import { categoryChipHref } from '@/utils/categoryChips';
import { showForFunOnCategoryPage } from '@/utils/partnerLinks';
import ForFunTips from '../../ForFunTips';
import CategoryChips from '../../CategoryChips';
import { EventDayList, buildEventsJsonLd, buildBreadcrumbJsonLd, buildFaqJsonLd, FaqSection, type Faq } from '../../EventList';
import TopNav from '../../TopNav';
import IntegritetsRad from '../../IntegritetsRad';
import CityMapHero, { cityMapHref } from '../../CityMapHero';
import { DayFilterProvider } from '../../dayFilter';
import CityVisitBeacon from '@/components/analytics/CityVisitBeacon';
// Kartans ettords-etiketter för chipsen — se stadssidan.
import { categoryLabel } from '@/components/v2/v2MapLabel';

// Kategorisidor per stad ("Konserter i Malmö", "Saker att göra med barn i
// Stockholm") — fångar de SPECIFIKA sökfraserna folk faktiskt googlar, som
// stadssidan är för bred för. Riktig sida BARA för kombinationer över
// undersidetröskeln (inga tunna sidor) — men ALLA giltiga stad×kategori-
// adresser prerendras: under tröskeln blir adressen en redirect till
// stadssidan med kategorifiltret på. Undersidorna kommer och går med
// säsongen (trösklarna räknas om per build), så externa länkar till t.ex.
// /evenemang/trosa/barn ska landa rätt året runt, aldrig i en 404.
export const dynamic = 'force-static';
export const dynamicParams = false;

export async function generateStaticParams() {
    return CITIES.flatMap(city => CATEGORY_PAGES.map(cat => ({ stad: city.slug, kategori: cat.slug })));
}

/** Stad + kategori ur adressen, med dagens tröskelbesked: hasPage = false
 *  betyder redirect till stadssidan (sidan är under undersidetröskeln). */
async function resolveCombo(stad: string, kategori: string) {
    const city = CITIES.find(c => c.slug === stad);
    const cat = categoryBySlug(kategori);
    if (!city || !cat) return null;
    const { events } = await getCityEvents(city);
    const chip = getCityCategoryChips(city, events).find(c => c.cat.slug === cat.slug);
    return { city, cat, hasPage: !!chip?.hasPage, indexable: !!chip?.indexable };
}

export async function generateMetadata({ params }: { params: Promise<{ stad: string; kategori: string }> }): Promise<Metadata> {
    const { stad, kategori } = await params;
    const combo = await resolveCombo(stad, kategori);
    if (!combo || !combo.hasPage) return {}; // redirect-stubbar behöver ingen metadata
    const { city, cat: baseCat } = combo;
    const { events } = await getCityCategoryEvents(city, baseCat.dataKey);
    // Marknadssidan heter "Julmarknader, …" över jul när listan har
    // julmarknader (#364, julmarknader.ts) - annars är cat = baseCat.
    const cat = seasonalCategory(baseCat, events);
    // "idag & i helgen" i titeln fångar långsvansen ("konserter kalmar i
    // helgen") — siffrorna hålls färska av den dagliga auto-deployen.
    // Beskrivningen tar med både helg- och vecko-talet (countsSentence i
    // cityData; ordning och nollhantering dokumenterad där).
    const todayCount = countByDayKeys(events, [todayKey()]);
    const weekendCountMeta = countByDayKeys(events, weekendKeys());
    const weekCount = countByDayKeys(events, weekKeys());
    const counts = countsSentence(todayCount, weekendCountMeta, weekCount);
    const description = `${categoryLead(baseCat, events, city.name)}${counts} Se allt som händer på VADKUL-kartan, gratis.`;
    return {
        title: categoryTitle(cat, city.name),
        description,
        // Under index-gränsen (#467): sidan finns för besökarna och chipsen,
        // men bjuds inte ut till Google (samma gräns som sitemapen).
        ...(combo.indexable ? {} : { robots: { index: false, follow: true } }),
        alternates: { canonical: `/evenemang/${city.slug}/${cat.slug}` },
        openGraph: {
            title: `${cat.h1(city.name)} — ${events.length} evenemang på kartan`,
            description,
            url: `/evenemang/${city.slug}/${cat.slug}`,
            // Sidans openGraph ERSÄTTER rotens (Next slår inte ihop nästlade fält) —
            // utan de här saknade Facebook og:type/siteName (Sharing Debugger 4/9).
            type: 'website',
            siteName: 'VADKUL',
            locale: 'sv_SE',
            // Daglig ?v=-cache-bust mot Facebooks bild-CDN — se stadssidan.
            images: [{
                url: `/evenemang/${city.slug}/${cat.slug}/delningsbild.png?v=${todayKey()}`,
                width: 1200,
                height: 630,
                type: 'image/png',
                alt: 'Evenemang i staden på VADKUL-kartan',
            }],
        },
    };
}

export default async function CityCategoryPage({ params }: { params: Promise<{ stad: string; kategori: string }> }) {
    const { stad, kategori } = await params;
    const combo = await resolveCombo(stad, kategori);
    if (!combo) notFound();
    const { city, cat: baseCat } = combo;
    // Under tröskeln → stadssidan med kategorifiltret på (samma adress som
    // chips utan undersida länkar till). redirect(), inte permanentRedirect:
    // kategorin kan växa tillbaka över tröskeln nästa säsong.
    if (!combo.hasPage) redirect(categoryChipHref(city.slug, baseCat.slug, false));
    const { events, updatedAt } = await getCityCategoryEvents(city, baseCat.dataKey);
    // Rubrik, intro, FAQ och JSON-LD följer säsongen (#364) - se generateMetadata.
    const cat = seasonalCategory(baseCat, events);

    // Korslänkar: stadens övriga kategorisidor + samma kategori i andra städer.
    const combos = await getCategoryCombos();
    const siblingCategories = combos
        .filter(c => c.city.slug === city.slug && c.cat.slug !== cat.slug);
    // Chip-raden ovanför listan: ALLA stadens kategorichips (den här markerad)
    // + "Alla" med stadens totala antal — vägen tillbaka till hela listan.
    // Samma regel som stadssidan: chips utan undersida länkar till stads-
    // sidan med ?kategori= och filtrerar där.
    const { events: allCityEvents } = await getCityEvents(city);
    const nationalCount = await getNationalUpcomingCount();
    const cityCategoryChips = getCityCategoryChips(city, allCityEvents);
    // Fler-radens siffror: opt-in-källornas event i JUST den här kategorin
    // (kategorifiltret gäller även de hämtade raderna).
    const sourceCounts = countBySource((await getCityOptInEvents(city)).events.filter(e => e.category === cat.dataKey));
    const sameCategoryElsewhere = combos
        .filter(c => c.cat.slug === cat.slug && c.city.slug !== city.slug)
        .sort((a, b) => b.count - a.count)
        .slice(0, 12);

    // Idag/helg-siffror + exempel + vanligaste platserna — samma sökfras-
    // matchande build-text som stadssidan, men kategorispecifik ("vilka
    // konserter är det i kalmar i helgen").
    const tKey = todayKey();
    const wkKeys = weekendKeys();
    const todayCount = countByDayKeys(events, [tKey]);
    const weekendCount = countByDayKeys(events, wkKeys);
    // Intro-raden visar VECKANS antal, precis som stadssidan (Josef 11/8 för
    // stadssidan, kategorisidan följde efter 20/8) — helg-siffran lever kvar i
    // FAQ:n som svarar på helg-frågan.
    const weekCount = countByDayKeys(events, weekKeys());
    const venues = topVenues(events, city.name);
    const todayEx = exampleTitles(events, [tKey]);
    const weekendEx = exampleTitles(events, wkKeys);

    const faqs: Faq[] = [
        {
            q: `Vilka ${cat.noun} är det i ${city.name} idag?`,
            a: todayCount > 0
                ? `Idag finns ${todayCount} ${cat.noun} i ${city.name} med omnejd${todayEx.length ? ` — till exempel ${svList(todayEx)}` : ''}.`
                : `Inga ${cat.noun} är listade i ${city.name} just idag — men ${events.length} kommande ligger i listan ovan och på VADKUL-kartan.`,
        },
        {
            q: `Vilka ${cat.noun} är det i helgen i ${city.name}?`,
            a: weekendCount > 0
                ? `I helgen finns ${weekendCount} ${cat.noun} i ${city.name}${weekendEx.length ? `, bland annat ${svList(weekendEx)}` : ''}.`
                : `Helgen har inga listade ${cat.noun} än — håll utkik i listan ovan, den uppdateras varje dag.`,
        },
        ...(venues.length >= 2 ? [{
            q: `Var brukar ${cat.noun} hållas i ${city.name}?`,
            a: `Platserna med flest kommande ${cat.noun} är ${svList(venues)}.`,
        }] : []),
    ];

    const jsonLd = buildEventsJsonLd(cat.h1(city.name), events, city.name, `/evenemang/${city.slug}/${cat.slug}`);
    const breadcrumbLd = buildBreadcrumbJsonLd([
        { name: 'VADKUL', path: '/' },
        { name: 'Evenemang', path: '/evenemang' },
        { name: city.name, path: `/evenemang/${city.slug}` },
        { name: cat.label, path: `/evenemang/${city.slug}/${cat.slug}` },
    ]);
    const faqLd = buildFaqJsonLd(faqs);

    return (
        <main className="min-h-screen bg-slate-50 dark:bg-zinc-950 text-slate-800 dark:text-zinc-200">
            {/* Kategorisidan räknas som besök på SIN STAD i topplistans
                besök-kolumn (beaconen dedupar per dag, så stad+kategori
                samma dag blir ändå ett besök). */}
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
                    <span aria-hidden><EventSymbol emoji={cat.emoji} ink="text" /></span> {cat.h1(city.name)}
                </h1>
                {/* Samma delade dagfilter som stadssidan: kart-heron och
                    daglistan är ETT filter (dayFilter.tsx). */}
                <DayFilterProvider>
                {/* Samma kart-hero som stadssidan, men bara kategorins event
                    som brickor (ingen Rekommenderat-ranking här — bildsatta
                    event prioriteras av pickBricks fallbacken). */}
                <CityMapHero
                    city={city}
                    events={events}
                    recommended={[]}
                />
                <p className="mt-3 text-sm leading-relaxed text-slate-600 dark:text-zinc-400 font-medium">
                    Just nu ligger <strong className="text-slate-900 dark:text-zinc-100">{events.length} kommande evenemang</strong> med
                    {' '}{cat.intro(city.name)} i {city.name} med omnejd på VADKUL
                    {(todayCount > 0 || weekCount > 0) && (
                        <> — <strong className="text-slate-900 dark:text-zinc-100">{todayCount} idag</strong> och{' '}
                        <strong className="text-slate-900 dark:text-zinc-100">{weekCount} i veckan</strong></>
                    )}.
                    Allt är gratis att utforska, utan konto.
                    {venues.length >= 2 && <> Vanliga platser: {svList(venues)}.</>}
                </p>
                <p className="mt-1 text-xs font-bold text-slate-400 dark:text-zinc-500">Uppdaterad {dayLabel(updatedAt)}</p>

                <EventDayList events={events} cityName={city.name}>
                    {/* Samma chip-rad som stadssidan, men som vanliga länkar:
                        listan här har bara kategorins rader, så ett byte
                        måste hämta sidan. "Alla" → stadssidan (Josef 2/9:
                        "man ska såklart kunna klicka för att komma tillbaka
                        och se alla event"). */}
                    <CategoryChips
                        inPlace={false}
                        citySlug={city.slug}
                        cityName={city.name}
                        cityTitle={cityTitle(city.name)}
                        allCount={allCityEvents.length}
                        categories={cityCategoryChips.map(({ cat: c, count, hasPage }) => ({
                            slug: c.slug,
                            dataKey: c.dataKey,
                            emoji: c.emoji,
                            label: categoryLabel(c.dataKey),
                            count,
                            hasPage,
                            title: categoryTitle(seasonalCategory(c, allCityEvents), city.name),
                        }))}
                        sourceCounts={sourceCounts}
                    />
                </EventDayList>
                </DayFilterProvider>

                <FaqSection faqs={faqs} />

                {/* Länkbytet med ForFun (se utils/partnerLinks.ts) — direkt
                    under vanliga frågor (Josef 27/9: "längst ner" var för
                    långt ner), inte som FAQ-post: FAQ:n går in i JSON-LD:n
                    och partnerlänkar hör inte hemma i schema-datat. */}
                {showForFunOnCategoryPage(city.slug, cat.slug) && <ForFunTips cityName={city.name} citySlug={city.slug} />}

                {siblingCategories.length > 0 && (
                    <div className="mt-10 pt-6 border-t border-slate-200 dark:border-zinc-800">
                        <h2 className="text-sm font-black text-slate-900 dark:text-zinc-100 mb-3">Mer i {city.name}</h2>
                        <div className="flex flex-wrap gap-2">
                            {siblingCategories.map(({ cat: c, count }) => (
                                <Link
                                    key={c.slug}
                                    href={`/evenemang/${city.slug}/${c.slug}`}
                                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 text-xs font-bold text-slate-700 dark:text-zinc-300 hover:border-[#006AA7]/40 dark:hover:border-sky-400/40 hover:text-[#006AA7] dark:hover:text-sky-400 transition-colors"
                                >
                                    <span aria-hidden><EventSymbol emoji={c.emoji} ink="text" /></span>
                                    {categoryLabel(c.dataKey)}
                                    <span className="text-slate-400 dark:text-zinc-500 font-black">{count}</span>
                                </Link>
                            ))}
                        </div>
                    </div>
                )}

                {sameCategoryElsewhere.length > 0 && (
                    <div className="mt-8">
                        <h2 className="text-sm font-black text-slate-900 dark:text-zinc-100 mb-3">{cat.label} i fler städer</h2>
                        <div className="flex flex-wrap gap-2">
                            {sameCategoryElsewhere.map(({ city: c }) => (
                                <Link
                                    key={c.slug}
                                    href={`/evenemang/${c.slug}/${cat.slug}`}
                                    className="px-3 py-1.5 rounded-full bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 text-xs font-bold text-slate-600 dark:text-zinc-400 hover:border-[#006AA7]/40 dark:hover:border-sky-400/40 hover:text-[#006AA7] dark:hover:text-sky-400 transition-colors"
                                >
                                    {c.name}
                                </Link>
                            ))}
                        </div>
                    </div>
                )}

                <IntegritetsRad />
            </div>
        </main>
    );
}
