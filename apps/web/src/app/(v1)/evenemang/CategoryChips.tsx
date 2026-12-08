'use client';

import EventSymbol from '@/components/ui/EventSymbol';
import { Flamma } from '@/components/ui/LevandeIkoner';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { ChevronDown, Loader2 } from 'lucide-react';
import { useDayFilter } from './dayFilter';
import { isPlainClick } from '@/utils/eventExpand';
import { useAuth } from '@/context/AuthContext';
import { userService } from '@/services/userService';
import { SOURCE_DEFS } from '@/utils/sources';
import { cityOptInDefault, cityOptInJsonHref } from '@/utils/cityOptIn';
import { categoryChipHref, activeCategorySlug } from '@/utils/categoryChips';
import HScrollRow from '@/components/ui/HScrollRow';

/**
 * Kategorichipsen på stads- och kategorisidorna ("Populärt i Stockholm") +
 * FLER-CHIPPEN sist i raden med opt-in-källorna.
 *
 * BYTE UTAN SIDLADDNING (Josef 2/9: "jag tycker ändå byte utan sidladdning
 * låter bättre"): chipsen är RIKTIGA länkar till kategorisidorna
 * (/evenemang/stockholm/barn) — det är dem Google följer och indexerar, och
 * cmd/ctrl-klick öppnar dem i ny flik — men ett vanligt klick på STADSSIDAN
 * navigerar inte: det byter URL:en med history.pushState (Next synkar
 * usePathname) och listan filtreras på plats, med dagfilter och scroll-
 * position kvar. Aktiv kategori läses ur URL:en, så bakåt/framåt i
 * webbläsaren fungerar av sig självt, och en omladdning ger den riktiga,
 * förrenderade kategorisidan.
 *
 * På KATEGORISIDAN (inPlace=false) saknar listan de andra kategoriernas
 * rader, så där är chipsen vanliga länkar (Nexts mjuka navigering); "Alla"
 * går till stadssidan — det är "man ska såklart kunna klicka för att komma
 * tillbaka och se alla event".
 *
 * FLER (Josef 2/9: "en Fler-knapp i slutet av kategorierna, och i den dyker
 * de tre upp som alternativ man kan aktivera"): sist i raden ligger en chip
 * som fäller ut Svenska kyrkan / PRO / Korpen som egna chips (SourceChips).
 * Källorna ligger utanför sidornas HTML, siffror och metadata (SEO-beslutet
 * 1/9) — väljer man en hämtas stadens opt-in.json. SEDAN 10/9 är de VAL
 * SOM KATEGORIERNA (Josef: "om man väljer någon av dem ska vi bara se den"):
 * PRO vald = bara PRO-rader (dayFilter.sourceOnly), och kategori, 🔥 och
 * källa är antingen–eller. Förr var de "Visa även"-tillägg som syddes in
 * under vald kategori — med Fest vald syntes då inga PRO-event alls. Bara på
 * stadssidan (inPlace). Kartans 65+-regel (kyrkan + PRO tyst inblandade i
 * Alla för inloggade 65+) gäller fortfarande via optInSources.
 */
export type CategoryChip = {
    slug: string;
    dataKey: string;
    emoji: string;
    label: string;
    count: number;
    /** Har kategorin en egen undersida (/evenemang/stad/kategori)? Annars är
     *  chippen bara ett filter och bär stadssidans adress + ?kategori=
     *  (utils/categoryChips — Josef 3/9: filter alltid, undersida bara med
     *  substans). */
    hasPage: boolean;
    /** Dokumenttiteln när kategorin är vald på plats (= kategorisidans
     *  <title>), så fliken säger samma sak som efter en omladdning. Används
     *  bara för chips MED undersida — en omladdning av ?kategori= ger
     *  stadssidans titel, så den behålls där. */
    title: string;
};

const BASE = 'shrink-0 whitespace-nowrap inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-xs font-bold transition-colors';
const IDLE = 'bg-white dark:bg-zinc-900 border-slate-200 dark:border-zinc-800 text-slate-700 dark:text-zinc-300 hover:border-[#006AA7]/40 dark:hover:border-sky-400/40 hover:text-[#006AA7] dark:hover:text-sky-400';
const ON = 'bg-[#006AA7] border-[#006AA7] text-white';
// 🔥-chippet sticker ut även avslaget: eldorange kant + text (samma orange som
// kartans 🔥-knapp), fylld när det är på.
const POP_IDLE = 'bg-white dark:bg-zinc-900 border-[#E8590C]/60 text-[#E8590C] hover:border-[#E8590C] hover:bg-[#E8590C]/5';
const POP_ON = 'bg-[#E8590C] border-[#E8590C] text-white shadow-sm shadow-[#E8590C]/30';

export default function CategoryChips({ citySlug, cityName, cityTitle, allCount, categories, sourceCounts, inPlace, popCount = 0 }: {
    citySlug: string;
    cityName: string;
    /** Stadssidans <title> — återställs när man går tillbaka till Alla. */
    cityTitle: string;
    allCount: number;
    /** Tom på småorterna (inga kategorisidor) — då visas bara Fler-chippen. */
    categories: CategoryChip[];
    /** Antal event per opt-in-källa (från servern) — Fler-radens siffror
     *  redan innan något hämtats. */
    sourceCounts: Record<string, number>;
    inPlace: boolean;
    /** Antal 🔥-flaggade rader i stadens lista (från servern). 0 → chippen
     *  renderas inte alls (gamla lager utan pop-fältet, eller stad utan
     *  populära event — ett filter som tömmer listan ska inte erbjudas). */
    popCount?: number;
}) {
    const pathname = usePathname();
    const { setCategory, popularOnly, setPopularOnly, sourceOnly, setSourceOnly } = useDayFilter();
    // Frågedelen (?kategori=) läses EFTER mount och hålls i egen state — inte
    // useSearchParams, som kräver en Suspense-gräns på statiska sidor. Vår
    // egen pushState uppdaterar den direkt; bakåt/framåt via popstate.
    // SSR: '' → ingen aktiv fråga, deterministisk hydrering.
    const [search, setSearch] = useState('');
    useEffect(() => {
        const read = () => setSearch(window.location.search);
        read();
        window.addEventListener('popstate', read);
        return () => window.removeEventListener('popstate', read);
    }, []);
    // /evenemang/<stad>/<kategori> eller /evenemang/<stad>?kategori=<slug>
    // → slug; stadssidan utan fråga → null (utils/categoryChips).
    const activeSlug = activeCategorySlug(pathname, search, citySlug);
    const active = activeSlug ? categories.find(c => c.slug === activeSlug) ?? null : null;

    // Kontexten (listan + heron) följer URL:en. Effekt, inte render: SSR:en
    // och första klientrendern ska vara identiska (category null = alla).
    useEffect(() => {
        setCategory(active?.dataKey ?? null);
    }, [active?.dataKey, setCategory]);

    // Dokumenttiteln följer med vid platsbytet (bara när vi bytt själva —
    // vid mount är titeln redan rätt från servern). Suffixet är rotlayoutens
    // title-template ('%s – VADKUL') — samma flik-titel som efter en riktig
    // sidladdning.
    const titleTouchedRef = useRef(false);
    useEffect(() => {
        if (!inPlace) return;
        if (active?.hasPage) {
            document.title = `${active.title} – VADKUL`;
            titleTouchedRef.current = true;
        } else if (titleTouchedRef.current) {
            document.title = `${cityTitle} – VADKUL`;
            titleTouchedRef.current = false;
        }
    }, [inPlace, active, cityTitle]);

    const go = (href: string) => (ev: React.MouseEvent<HTMLAnchorElement>) => {
        if (!inPlace || !isPlainClick(ev)) return; // modifierat klick → ny flik som vanligt
        ev.preventDefault();
        const cur = window.location.pathname + window.location.search;
        if (cur !== href) window.history.pushState(null, '', href);
        // Frågedelen är vår egen state (se ovan) — popstate fyrar inte för
        // pushState, så spegla den direkt.
        setSearch(window.location.search);
    };

    // 🔥 Populära och kategorierna är ANTINGEN–ELLER (Josef 10/9 kväll: "om
    // jag väljer populära ska väl alla kategorier avmarkeras? så man fattar
    // att vi kör populära"). En vald kategori — klick, bakåt/framåt, ?kategori=
    // — släcker 🔥; 🔥 går tillbaka till stadssidan utan kategori.
    // Samma sak för en vald Fler-källa (PRO/kyrkan/Korpen, 10/9).
    useEffect(() => {
        if (active) { setPopularOnly(false); setSourceOnly(null); }
    }, [active, setPopularOnly, setSourceOnly]);

    const hasCategories = categories.length > 0;
    const allHref = `/evenemang/${citySlug}`;
    const clearCategory = () => {
        if (!active) return;
        window.history.pushState(null, '', allHref);
        setSearch(window.location.search);
    };
    const togglePopular = () => {
        if (!popularOnly) { clearCategory(); setSourceOnly(null); }
        setPopularOnly(!popularOnly);
    };
    const selectSource = (key: string) => {
        if (sourceOnly === key) { setSourceOnly(null); return; }
        clearCategory();
        setPopularOnly(false);
        setSourceOnly(key);
    };
    const allOn = !active && !popularOnly && !sourceOnly;

    // DET VALDA SYNS ALLTID (8/10, Josef: "se vilka man valt att visa"):
    // raden är EN rad som rullar i sidled, så ett val längre bort kunde
    // ligga utanför bild. Vid varje byte rullas raden så det påslagna
    // chippet står synligt (Alla = raden från början).
    const rowRef = useRef<HTMLDivElement | null>(null);
    const activeKey = active?.slug ?? (popularOnly ? 'pop' : sourceOnly ? `src:${sourceOnly}` : '');
    useEffect(() => {
        const row = rowRef.current;
        if (!row) return;
        if (!activeKey) { row.scrollTo({ left: 0, behavior: 'smooth' }); return; }
        const chip = row.querySelector('[data-on="true"]') as HTMLElement | null;
        if (!chip) return;
        const r = row.getBoundingClientRect();
        const c = chip.getBoundingClientRect();
        if (c.left >= r.left + 16 && c.right <= r.right - 16) return;
        row.scrollTo({ left: row.scrollLeft + (c.left - r.left) - 20, behavior: 'smooth' });
    }, [activeKey]);

    return (
        <>
            {/* "Populärt i {stad}" → "Utforska": 🔥-chippen äger ordet
                Populära sedan 10/9 — två "populär" på samma skärm förvirrar. */}
            {hasCategories && (
                <h2 className="mt-8 text-sm font-black text-slate-900 dark:text-zinc-100">Utforska {cityName}</h2>
            )}
            {/* KLISTRAD UNDER TOPPNAVEN (ägarbeslut 8/10, Josef: "kategorierna
                ska vara sticky över dagen och navbaren. fast filtret ska bara
                vara på en rad då, så får man scrolla i sidled"): raden står
                kvar på skärmen genom hela listan, dagrubrikerna fäster under
                den (--chips-h i DayFilteredList, fast höjd 46 px - ändras den
                måste värdet där följa med). Komponenten returnerar ett
                fragment så raden är ett direkt barn till listans rot -
                sticky håller bara inom föräldern. Bakgrunden går ut till
                kolumnens kanter (-mx-5) som dagrubrikernas. panY: ett
                lodrätt svep på raden scrollar sidan som vanligt. Småorterna
                (bara Fler-chippen) klistrar inte - där finns inget att välja
                mellan under scrollen. */}
            <div
                data-sticky-chips={hasCategories ? '' : undefined}
                className={hasCategories
                    ? 'sticky top-[57px] z-30 -mx-5 mt-1 bg-slate-50/95 dark:bg-zinc-950/95 backdrop-blur-sm'
                    : '-mx-5 mt-8'}
            >
            <HScrollRow ref={rowRef} panY className="h-[46px] gap-2 px-5">
                {/* 🔥 Populära (Josef 10/9) — ett FILTER, ingen kategorilänk:
                    ren knapp (ingen undersida att indexera), smalnar listan på
                    plats via kontexten. Bara på stadssidan (inPlace) — på
                    kategorisidan navigerar chipsen och filtret saknar yta.
                    FÖRST i raden och orange (Josef 10/9 kväll: "får gärna vara
                    den första kategorin, samt utmärka sig lite"). */}
                {inPlace && popCount > 0 && (
                    <button
                        type="button"
                        onClick={togglePopular}
                        aria-pressed={popularOnly}
                        data-on={popularOnly}
                        className={`${BASE} ${popularOnly ? POP_ON : POP_IDLE}`}
                    >
                        <Flamma ink={popularOnly ? 'text' : 'farg'} />
                        {/* Vandrande eldgradient som navbarens kartlänk (22/9). */}
                        <span className={popularOnly ? '' : 'fire-sweep'}>Populära</span>
                        <span className={`font-black ${popularOnly ? 'text-white/75' : 'text-[#E8590C]/60'}`}>{popCount}</span>
                    </button>
                )}
                {hasCategories && (
                    <Link
                        href={allHref}
                        prefetch={inPlace ? false : undefined}
                        onClick={(ev) => { if (inPlace && isPlainClick(ev)) { setPopularOnly(false); setSourceOnly(null); } go(allHref)(ev); }}
                        aria-current={allOn ? 'page' : undefined}
                        data-on={allOn}
                        className={`${BASE} ${allOn ? ON : IDLE}`}
                    >
                        Alla
                        <span className={`font-black ${allOn ? 'text-white/70' : 'text-slate-400 dark:text-zinc-500'}`}>{allCount}</span>
                    </Link>
                )}
                {categories.map(cat => {
                    const href = categoryChipHref(citySlug, cat.slug, cat.hasPage);
                    const isOn = active?.slug === cat.slug;
                    return (
                        <Link
                            key={cat.slug}
                            href={href}
                            prefetch={inPlace ? false : undefined}
                            onClick={go(href)}
                            aria-current={isOn ? 'page' : undefined}
                            data-on={isOn}
                            className={`${BASE} ${isOn ? ON : IDLE}`}
                        >
                            <span aria-hidden><EventSymbol emoji={cat.emoji} ink="text" /></span>
                            {cat.label}
                            <span className={`font-black ${isOn ? 'text-white/70' : 'text-slate-400 dark:text-zinc-500'}`}>{cat.count}</span>
                        </Link>
                    );
                })}
                {inPlace && (
                    <SourceChips citySlug={citySlug} sourceCounts={sourceCounts} sourceOnly={sourceOnly} onSelect={selectSource} />
                )}
            </HScrollRow>
            </div>
        </>
    );
}

/** FLER-chippen + de utfällda källorna (se filhuvudet). Sedan 8/10 är
 *  chip-raden EN rad som rullar i sidled, så källorna fälls ut PÅ RADEN
 *  efter Fler (förr bröt de till en egen rad under). Är en källa vald och
 *  raden hopfälld står källans namn i Fler-chippen - valet syns ändå. */
function SourceChips({ citySlug, sourceCounts, sourceOnly, onSelect }: {
    citySlug: string;
    sourceCounts: Record<string, number>;
    /** Vald källa (dayFilter.sourceOnly) — chippen är på när den är vald. */
    sourceOnly: string | null;
    /** Välj/avvälj en källa — föräldern släcker kategori + 🔥 (antingen–eller). */
    onSelect: (key: string) => void;
}) {
    const { optInSources, setOptInSources, optInDays, setOptInDays, optInTotals, setOptInTotals, setSourceOnly } = useDayFilter();
    const { user } = useAuth();
    const [open, setOpen] = useState(false);
    const [status, setStatus] = useState<'idle' | 'loading' | 'failed'>('idle');

    // 65+-REGELN efter mount (aldrig vid SSR): inloggade 65+ får kyrkan + PRO
    // tyst inblandade i Alla-listan, som på kartan (profilens ålder =
    // Firestore-läsning, bara för inloggade). Det sparade egna valet i
    // localStorage läses inte längre (10/9) — chipsen är numera val, inte
    // tillägg, och ett gammalt "visa även" hade annars legat kvar utan väg ut.
    useEffect(() => {
        if (!user) { setOptInSources([]); return; }
        let cancelled = false;
        userService.getUserProfile(user.uid)
            .then(profile => {
                if (cancelled) return;
                const age = (profile as { age?: unknown } | null)?.age;
                setOptInSources(cityOptInDefault(null, true, age));
            })
            .catch(() => { /* ingen profil → förblir tomt */ });
        return () => { cancelled = true; };
    }, [user, setOptInSources]);

    // Hämta stadens opt-in-lista (alla tre källorna) första gången en källa
    // väljs eller 65+-regeln blandar in någon — sedan filtreras den i klienten.
    useEffect(() => {
        if ((optInSources.length === 0 && !sourceOnly) || optInDays !== null || status === 'loading') return;
        let cancelled = false;
        setStatus('loading');
        fetch(cityOptInJsonHref(citySlug))
            .then(r => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
            .then((json: { totals?: Record<string, number>; days: unknown[] }) => {
                if (cancelled) return;
                setOptInDays(json.days as never);
                if (json.totals) setOptInTotals(json.totals);
                setStatus('idle');
            })
            // Misslyckat → tillbaka till Alla (annars snurrar listans laddrader
            // för evigt); "Kunde inte hämtas — tryck igen" står kvar i raden.
            .catch(() => { if (!cancelled) { setStatus('failed'); setSourceOnly(null); } });
        return () => { cancelled = true; };
        // status medvetet utanför deps: effekten ska inte köras om av sin egen
        // 'loading'-skrivning, bara av att en källa slås på.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [optInSources, sourceOnly, optInDays, citySlug, setOptInDays, setOptInTotals]);

    const pick = (key: string) => {
        if (status === 'failed') setStatus('idle'); // nytt försök
        onSelect(key);
    };

    const anyOn = sourceOnly !== null;
    const counts = optInTotals ?? sourceCounts;

    return (
        <>
            <button
                type="button"
                onClick={() => setOpen(o => !o)}
                aria-expanded={open}
                aria-label={open ? 'Dölj fler källor' : 'Visa fler källor'}
                data-on={anyOn && !open}
                className={`${BASE} ${anyOn ? ON : IDLE}`}
            >
                {anyOn && !open ? (SOURCE_DEFS.find(s => s.key === sourceOnly)?.label ?? 'Fler') : 'Fler'}
                <ChevronDown size={12} className={`transition-transform ${open ? 'rotate-90' : '-rotate-90'}`} aria-hidden />
            </button>
            {open && (
                <>
                    {SOURCE_DEFS.map(s => {
                        const on = sourceOnly === s.key;
                        const n = counts[s.key];
                        return (
                            <button
                                key={s.key}
                                type="button"
                                onClick={() => pick(s.key)}
                                aria-pressed={on}
                                data-on={on}
                                aria-busy={on && status === 'loading'}
                                className={`${BASE} ${on ? ON : IDLE}`}
                            >
                                {on && status === 'loading' && <Loader2 size={12} className="animate-spin" aria-hidden />}
                                {s.label}
                                {n !== undefined && (
                                    <span className={`font-black ${on ? 'text-white/70' : 'text-slate-400 dark:text-zinc-500'}`}>{n}</span>
                                )}
                            </button>
                        );
                    })}
                    {/* Stockholms källista är ~1 MB — på mobil flera sekunder.
                        Laddningen ska SYNAS (Josef 10/9: "nu ser det ut som det
                        inte funkar"): snurra i chippet + pulserande text här,
                        och laddrader i listan (DayFilteredList). */}
                    {status === 'loading' && (
                        <span role="status" className="shrink-0 whitespace-nowrap inline-flex items-center gap-1.5 text-[11px] font-black text-[#006AA7] dark:text-sky-400 animate-pulse">
                            Hämtar {SOURCE_DEFS.find(s => s.key === sourceOnly)?.label ?? ''}…
                        </span>
                    )}
                    {status === 'failed' && <span className="shrink-0 whitespace-nowrap text-[11px] font-bold text-rose-500">Kunde inte hämtas — tryck igen</span>}
                </>
            )}
        </>
    );
}
