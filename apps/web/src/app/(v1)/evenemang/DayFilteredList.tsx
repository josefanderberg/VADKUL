'use client';

import EventSymbol from '@/components/ui/EventSymbol';
import Link from 'next/link';
import { writeEventSeed } from '@/utils/eventSeed';
import dynamic from 'next/dynamic';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, useTransition, type MouseEvent as ReactMouseEvent, type ReactNode } from 'react';
import { mergeListedDays, filterDaysBySource } from '@/utils/cityOptIn';
import { Heart, ChevronDown, Clock, Loader2, Search } from 'lucide-react';
import { SOURCE_DEFS } from '@/utils/sources';
import { PERIODS, periodKeys, relativeDayLabel, todayKey } from './periods';
import { NO_TIME_PAST_HOUR } from '@/components/v2/v2MapBricka';
import { useDayFilter } from './dayFilter';
import { dupKey } from '@/utils/groupDups';
import { useAuth } from '@/context/AuthContext';
import { anchorScrollDelta, EXPAND_ANCHOR_HEADER_PX, isPlainClick, stickyChipsPx } from '@/utils/eventExpand';
import { recordEventClick, recordEventLike } from '@/services/eventStatsService';
import { userService } from '@/services/userService';
import { displayedLikeCount } from '@/utils/likeCount';
// Kartans ettords-kategorietiketter (Musik, Sport, Familj …) — kategori-
// chipet nere till höger på raden (Josef 2/9), vänster om statusbadgen.
import { categoryLabel } from '@/components/v2/v2MapLabel';
import EventExpanded, { type ExpandedOrganizerItem, type ExpandedOrganizerRow } from './EventExpanded';
import EventInfoRow from './EventInfoRow';

// Inloggningsmodalen (samma som kartans) — laddas först när någon utloggad
// trycker på ett hjärta. Stadssidorna är SEO-ytor och ska inte bära
// registreringsformuläret i sitt förstabundle.
const AuthModal = dynamic(() => import('@/components/v2/AuthModal'), { ssr: false });

// Klientdelen av stads-/kategorisidornas eventsektion.
//
// LISTAN HAR INGEN EGEN FILTERRAD sedan 20/9 (ägarbeslut). Borta är
// period-chipsen (Alla/Idag/Imorgon/I helgen/I veckan), dag-chipsen och
// stapeldiagrammet "När på dagen?". Perioden väljs i kart-heron ovanför —
// samma delade dayFilter-state, och heron finns på både stads- och
// kategorisidan — medan dagarna nås genom att scrolla: listan är ordnad dag
// för dag med klistrade dagrubriker, och tid för tid inom dagen.
// Timfiltret finns inte längre alls. Bygg inte tillbaka någon av dem.
//
// Kvar i sektionen:
//  - FRÅN NU OCH FRAMÅT: event som redan varit (startade >1 h sedan; utan
//    klockslag: efter kl 20 — samma gränser som kartans "har varit") göms
//    bakom en "har redan varit"-knapp
//    per dag. nowTs sätts först EFTER mount — SSR-HTML:en innehåller hela
//    listan (crawlbar) och är deterministisk (ingen hydreringsmiss).
//  - HJÄRTAN: varje rad har en spara-knapp längst till höger. Samma
//    localStorage-nyckel som kartan ('vadkul_saved_events') — sparade event
//    dyker upp under Sparade i profilen. Gilla KRÄVER konto (22/8): utloggad
//    öppnar hjärtat inloggningsmodalen i stället för att spara.
// Servern (EventDayList) har förbyggt raderna till rena strängar; varje listad
// dag innehåller ALLA sina event. Default-filtret är 'Alla', och dag-
// filtreringen slår till först EFTER mount (nowTs) — SSR-HTML:en visar hela
// listan (deterministisk + crawlbar) och hydreringen matchar.
//  - DAG-FÖR-DAG-AVTÄCKNING: efter mount renderas dagarna en i taget — nästa
//    dag monteras först när man scrollar nära listans slut (sentinel +
//    scroll-lyssnare). Pre-mount renderas alla dagar (crawlbart); filterbyte
//    nollställer avtäckningen.
//  - BILDLÖSA KAPAS: max IMGLESS_SHOWN rader utan omslagsbild per dag, resten
//    bakom en "Visa fler"-rad (Josef 30/8) — bildkorten ska bära listan.
//  - UTFÄLLNING PÅ PLATS (Josef 2/9): ett klick på en rad öppnar eventet HÄR
//    (EventExpanded: beskrivning, Anmäl/Boka, Karta, Dela) i stället för att
//    hoppa till kartan. Ett i taget, som ett kort. Radens <a href=/?event=>
//    står kvar i HTML:n — crawlbar, och cmd/ctrl-klick öppnar kartan i ny
//    flik som förut; bara det vanliga klicket fångas (isPlainClick).

export type ListedEvent = {
    id: string;
    href: string;
    emoji: string;
    title: string;
    /** Färdig underrad: "kl 18.30 · Platsen · Värden" (byggd på servern). */
    meta: string;
    /** Omslagsbild — finns → raden ritas som bildkort (som eventkortets
     *  närhetslista); saknas → kompakt emoji-rad. */
    coverImage?: string;
    /** Platsnamn för inforaden. */
    place: string;
    /** Klockslag "18.30", eller null för event utan specifik tid. */
    clock: string | null;
    /** Normaliserad prisetikett ("120 kr"/"Gratis"), eller null. */
    price: string | null;
    /** Antal anmälda (0 = dölj). */
    attendees: number;
    /** Starttimme 0–23 i svensk tid; null när eventet saknar klockslag. */
    hour: number | null;
    /** Epoch-ms — "har varit"-historiken jämför mot klientens klocka. */
    t: number;
    /** Överlämningen till kartan (sessionStorage-seed vid klick, se
     *  utils/eventSeed): eventkortet på /?event= öppnar direkt på radens data
     *  i stället för att vänta på Sverige-lagren. description är stadssidans
     *  schema.org-trimmade (~300 tecken) — kartan fyller på med hela texten. */
    lat: number;
    lng: number;
    category: string;
    hostName: string | null;
    /** Arrangörssidans slug - värdnamnet i utfällningen länkar till
     *  /arrangor/<slug>. Bara när eventet har en sida (utils/organizerPages). */
    hostSlug?: string;
    description: string | null;
    /** Opt-in-källans nyckel ('svenskakyrkan' | 'pro' | 'korpen') — bara på
     *  raderna i stadens opt-in.json; sidornas egna rader saknar fältet. */
    source?: string;
    /** 🔥 Populär (pipeline-klassad, apps/scraper utils/popularEvent) — bara
     *  på flaggade rader, samma mindre-HTML-mönster som source. */
    pop?: boolean;
    /** AFFILIATELÄNKEN (Josef 10/9: "de vi kan tjäna pengar på … måste vara
     *  mer synliga") — bara på biljettevent med provisionslänk (cityData,
     *  isAffiliateUrl). Raden får guldkant + BOKA i guld vänster om hjärtat. */
    bookUrl?: string;
    /** Gilla-antal ur nattens aggregat (eventStats.likes bakat i
     *  events-destinations.json) - bara på event med minst en gillning.
     *  Visas vid radens hjärta; egna tryck justeras optimistiskt i klienten
     *  (utils/likeCount) eftersom bakningen är upp till ett dygn gammal. */
    likes?: number;
    /** Koordinaten är bara stadens/ortens mittpunkt: utfällningen visar
     *  ingen vägbeskrivning (#306). */
    approxGeo?: boolean;
    /** Dagens dubbletter (samma titel eller omslagsbild — groupDups): ÖVRIGA tillfällen utöver
     *  radens representant. Det som skiljer (tid & plats) radas upp bakom
     *  radens utfällning; representanten bär bild, status och hjärta. */
    dups?: Omit<ListedEvent, 'dups'>[];
};

/** Skriv klick-överlämningen — kortet på /?event= läser den vid boot.
 *  hasSpecificTime återskapas ur clock (null ⇔ inget klockslag, samma
 *  biconditional som radbygget i EventList). */
function seedMapHandoff(e: ListedEvent): void {
    writeEventSeed({
        id: e.id,
        title: e.title,
        t: e.t,
        hasSpecificTime: e.clock !== null,
        lat: e.lat,
        lng: e.lng,
        locationName: e.place,
        category: e.category,
        emoji: e.emoji,
        hostName: e.hostName ?? undefined,
        coverImage: e.coverImage,
        price: e.price ?? undefined,
        attendees: e.attendees,
        description: e.description ?? undefined,
        approxGeo: e.approxGeo || undefined,
    });
}

export type ListedDay = {
    /** 'YYYY-MM-DD' (svensk tid) — matchas mot periodKeys. */
    key: string;
    /** T.ex. "torsdag 9 juli". */
    label: string;
    /** Chip-etikett, t.ex. "Lör 11/7". */
    short: string;
    events: ListedEvent[];
    /** Dag BORTOM listans 14-dagarsfönster med glesa kategoriers senare event
     *  (utils/listHorizon) — visas bara när en kategori är vald, aldrig i
     *  Alla-vyn och aldrig som dagchip. */
    beyond?: boolean;
};

// Urvals-typen (dag/period/nästa timmen) bor numera i dayFilter.tsx (DaySel)
// — staten delas med kart-heron via DayFilterProvider.

const HOUR_MS = 3_600_000;

// Dagrubrikens "N event" ska räkna EVENT, inte rader — en grupprad (dups)
// bär flera tillfällen.
const countEvents = (rows: ListedEvent[]) => rows.reduce((sum, e) => sum + 1 + (e.dups?.length ?? 0), 0);
// Max antal BILDLÖSA rader som visas per dag — bildkorten gör listan visuellt
// tilltalande, de kompakta raderna får inte dränka dem (Josef 30/8). Resten
// ligger bakom en "Visa fler"-rad per dag. SSR:en renderar allt (crawlbart);
// kapningen slår till först efter mount (nowTs), precis som dagfiltren.
const IMGLESS_SHOWN = 3;
// Samma nyckel som kartan — hjärtan här hamnar i kartans Sparat-panel.
const SAVED_KEY = 'vadkul_saved_events';

// Tidsstatus för en rad (samma trappa som eventkortets NearbyRow): beräknas
// mot klientens klocka (nowTs) och får därför bara köras EFTER mount.
type RowStatus = 'past' | 'ongoing' | 'soon' | 'within3' | 'within5' | 'later' | 'today';
function statusOf(e: { hour: number | null; t: number }, now: number): RowStatus {
    if (e.hour === null) {
        // Utan klockslag: neutral "Idag" fram till kl 20, sedan "har varit".
        const cutoff = new Date(e.t); cutoff.setHours(NO_TIME_PAST_HOUR, 0, 0, 0);
        if (now >= cutoff.getTime()) return 'past';
        const sameDay = new Date(e.t).toDateString() === new Date(now).toDateString();
        return sameDay ? 'today' : 'later';
    }
    const end = e.t + HOUR_MS;
    if (now >= end) return 'past';
    if (now >= e.t) return 'ongoing';
    const until = e.t - now;
    if (until <= HOUR_MS) return 'soon';
    if (until <= 3 * HOUR_MS) return 'within3';
    if (until <= 5 * HOUR_MS) return 'within5';
    return 'later';
}

function StatusBadge({ status }: { status: RowStatus }) {
    if (status === 'later') return null;
    const cfg = {
        ongoing: { label: 'Pågår', cls: 'bg-emerald-500 text-white' },
        today: { label: 'Idag', cls: 'bg-emerald-300 text-emerald-900' },
        soon: { label: 'Snart', cls: 'bg-amber-500 text-white' },
        within3: { label: 'Inom 3h', cls: 'bg-amber-300 text-amber-900' },
        within5: { label: 'Inom 5h', cls: 'bg-sky-300 text-sky-900' },
        past: { label: 'Har varit', cls: 'bg-slate-300 dark:bg-zinc-700 text-slate-700 dark:text-zinc-300' },
    }[status];
    return (
        <span className={`inline-flex items-center text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full whitespace-nowrap shrink-0 ${cfg.cls}`}>
            {cfg.label}
        </span>
    );
}

/** Omslagsbild som laddas när raden närmar sig (IntersectionObserver). Fast
 *  höjd via className så inget hoppar; trasig länk rapporteras via onFailed
 *  (→ bildlös layout).
 *
 *  FÖRHÄMTNING ~8 RADER FRAM (Josef 24/9: "de flesta scrollar och får vänta
 *  hela tiden"): IO:n tänder bilden 1200 px under skärmkanten (en bildrad är
 *  ~180 px, en bildlös ~70) - förut 150 px, så bilden började hämtas först när
 *  raden redan var på väg in. Inget `loading="lazy"` på <img>: IO:n ÄR
 *  latheten, och Safaris egen lazy väntade tills bilden nästan syntes och åt
 *  upp hela förhämtningen. Marginalen gäller bara nedåt - uppåt är redan läst. */
const ROW_IMAGE_PREFETCH_MARGIN = '0px 0px 1200px 0px';
function LazyRowImage({ src, className, onFailed }: {
    src: string; className?: string; onFailed?: () => void;
}) {
    const holderRef = useRef<HTMLDivElement>(null);
    const [inView, setInView] = useState(false);
    useEffect(() => {
        const el = holderRef.current;
        if (!el || typeof IntersectionObserver === 'undefined') return;
        const io = new IntersectionObserver(entries => {
            if (entries.some(en => en.isIntersecting)) { setInView(true); io.disconnect(); }
        }, { rootMargin: ROW_IMAGE_PREFETCH_MARGIN });
        io.observe(el);
        return () => io.disconnect();
    }, []);
    return (
        <div ref={holderRef} className={`overflow-hidden bg-slate-200 dark:bg-zinc-800 ${className ?? ''}`}>
            {inView && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                    src={src}
                    alt=""
                    decoding="async"
                    referrerPolicy="no-referrer"
                    onError={onFailed}
                    className="w-full h-full object-cover animate-in fade-in duration-300"
                />
            )}
        </div>
    );
}

// Utfällningen på en GRUPPRAD (dups): övriga tillfällen — bara det som
// skiljer sig: tid & plats, ev. pris, och TITELN när den avviker från radens
// (bildgrupperna — "Förtidsröstning Tenhult" under "Förtidsröstning i stan").
// <details> i stället för state så SSR-HTML:en är komplett och länkarna
// fungerar redan före hydreringen. Ligger UTANFÖR radens Link (klick ska
// fälla ut, inte navigera). Tillfällenas egna länkar fäller sedan 2/9 ut
// tillfället i gruppradens panel (onPick), precis som radklicket.
type RowPick = (ev: ReactMouseEvent<HTMLAnchorElement>, target: Omit<ListedEvent, 'dups'>) => void;

function DupList({ dups, repTitle, onPick, activeId }: {
    dups: NonNullable<ListedEvent['dups']>;
    repTitle: string;
    /** Radklicket (EventRow.pick): vanligt klick fäller ut tillfället under
     *  gruppraden, modifierat klick går till kartan som förut. */
    onPick: RowPick;
    /** Det utfällda tillfällets id — raden markeras blå. */
    activeId: string | null;
}) {
    const repKey = dupKey(repTitle);
    return (
        <details className="group/dups">
            <summary className="inline-flex items-center gap-1 cursor-pointer select-none list-none [&::-webkit-details-marker]:hidden text-[11px] font-black text-[#006AA7] dark:text-sky-400 hover:underline">
                <ChevronDown size={12} strokeWidth={3} className="transition-transform group-open/dups:rotate-180" aria-hidden />
                {dups.length === 1 ? '+1 tillfälle till' : `+${dups.length} fler tider & platser`}
            </summary>
            <ul className="mt-1.5 flex flex-col gap-1.5 border-l-2 border-slate-200 dark:border-zinc-800 pl-3">
                {dups.map(d => (
                    <li key={d.id}>
                        <Link
                            href={d.href}
                            onClick={ev => onPick(ev, d)}
                            aria-expanded={activeId === d.id}
                            className={`flex items-center gap-x-2 max-w-full text-[11px] font-bold transition-colors hover:text-[#006AA7] dark:hover:text-sky-400 ${
                                activeId === d.id ? 'text-[#006AA7] dark:text-sky-400' : 'text-slate-500 dark:text-zinc-400'
                            }`}
                        >
                            {dupKey(d.title) !== repKey && (
                                <span className="min-w-0 shrink truncate font-black text-slate-700 dark:text-zinc-300">{d.title}</span>
                            )}
                            {d.clock && <span className="shrink-0 tabular-nums">kl {d.clock}</span>}
                            <span className="min-w-0 shrink truncate">{d.place}</span>
                            {d.price && <span className="shrink-0 text-slate-400 dark:text-zinc-500">{d.price}</span>}
                        </Link>
                    </li>
                ))}
            </ul>
        </details>
    );
}

function EventRow({ e, dimmed, isSaved, likeCount = 0, onToggleSave, nowTs, expandedId, onToggleExpand, dayLabel, organizerRowFor, onPickOrganizerEvent }: {
    e: ListedEvent;
    dimmed?: boolean;
    isSaved: boolean;
    /** Gilla-siffran vid hjärtat - nattens bakade antal, redan justerat för
     *  egna tryck av föräldern (rowLikes). 0 = visa bara hjärtat. */
    likeCount?: number;
    onToggleSave: (id: string) => void;
    nowTs: number;
    /** Id:t på det UTFÄLLDA eventet i listan (ett i taget) — radens eget
     *  eller ett av dess dups → panelen renderas under den här raden. */
    expandedId: string | null;
    /** anchor = radens <li>: hålls kvar på samma plats på skärmen över
     *  bytet (scrollkompensationen i DayFilteredList). */
    onToggleExpand: (id: string, anchor?: HTMLElement | null) => void;
    /** Dagrubriken ("torsdag 9 juli") — panelens datumrad. */
    dayLabel: string;
    /** "Fler från samma arrangör" i utfällningen (7/10) — föräldern räknar
     *  fram raden ur stadens lista; brickklicket hoppar dit. */
    organizerRowFor?: (e: Omit<ListedEvent, 'dups'>) => ExpandedOrganizerRow | null;
    onPickOrganizerEvent?: (item: ExpandedOrganizerItem) => void;
}) {
    const [imgFailed, setImgFailed] = useState(false);
    const liRef = useRef<HTMLLIElement>(null);
    const hasImage = !!e.coverImage && !imgFailed;
    const dups = e.dups ?? [];
    // Statusbadgen är klockberoende → bara efter mount (deterministisk SSR).
    const status = nowTs === 0 ? null : statusOf(e, nowTs);

    // UTFÄLLNINGEN (Josef 2/9): ett vanligt klick på raden öppnar eventet HÄR
    // på stadssidan (EventExpanded) i stället för att hoppa till kartan.
    // Länken är kvar i HTML:n — crawlbar, och cmd/ctrl-klick öppnar kartan i
    // ny flik som förut (då skrivs seeden precis som innan). Ett av grupp-
    // radens övriga tillfällen (dups) fälls ut under SAMMA rad.
    const shown = expandedId === e.id ? e : (dups.find(d => d.id === expandedId) ?? null);
    const expanded = shown !== null;
    const pick: RowPick = (ev, target) => {
        if (isPlainClick(ev)) {
            ev.preventDefault();
            // Ankaret är radens <li> (dup-länkarna ligger i gruppradens li).
            onToggleExpand(target.id, ev.currentTarget.closest('li'));
            return;
        }
        seedMapHandoff(target);
    };
    const panel = shown && (
        <EventExpanded
            key={shown.id}
            e={shown}
            isDup={shown.id !== e.id}
            dayLabel={dayLabel}
            onClose={() => onToggleExpand(shown.id, liRef.current)}
            onMapClick={() => seedMapHandoff(shown)}
            organizerRow={organizerRowFor ? organizerRowFor(shown) : null}
            onPickOrganizerEvent={onPickOrganizerEvent}
        />
    );
    // AFFILIATE-RADEN (Josef 10/9): guldkant + BOKA i guld vänster om hjärtat
    // — klicket ger provision. Inte på passerade rader (går inte att boka).
    const book = dimmed ? undefined : e.bookUrl;
    const bookLink = (className: string) => book && (
        <a
            href={book}
            target="_blank"
            rel="sponsored noopener noreferrer"
            onClick={() => recordEventClick({ id: e.id, url: book, title: e.title, hostName: e.hostName ?? undefined })}
            className={`${className} z-10 inline-flex items-center justify-center h-8 px-3.5 rounded-full bg-gradient-to-r from-[#fbbf24] to-[#d97706] hover:from-[#fcd34d] hover:to-[#f59e0b] text-amber-950 text-[11px] font-black uppercase tracking-widest shadow-md shadow-amber-900/30 ring-1 ring-inset ring-white/40 active:scale-[0.97] transition-all`}
        >
            Boka
        </a>
    );
    // Utfälld rad markeras med blå kant (samma blå som chipsen/dagpillen).
    const liBase = `rounded-xl bg-white dark:bg-zinc-900 border transition-all [content-visibility:auto] ${
        expanded
            ? 'border-[#006AA7]/60 dark:border-sky-400/60 shadow-md'
            : book
                ? 'border-[#FECC02] ring-1 ring-[#FECC02] shadow-sm shadow-amber-500/20 hover:shadow-md'
                : 'border-slate-200 dark:border-zinc-800 hover:border-[#006AA7]/40 dark:hover:border-sky-400/40 hover:shadow-sm'
    } ${dimmed ? 'opacity-55' : ''}`;

    // Inforad (plats · tid · pris · antal) — delad med spotlight-raderna.
    const infoRow = <EventInfoRow place={e.place} when={e.clock ? `kl ${e.clock}` : null} price={e.price} attendees={e.attendees} />;

    // MED bild: omslagsbild kant till kant, titel + emoji + statusbadge överlagd
    // på en mörk gradient, inforaden under — spara-hjärtat överlagrat uppe till
    // höger (utanför Link:en så det inte navigerar). Utfälld växer bilden
    // (h-28 → h-52, utan animation) så man ser mer av den, och panelen ligger
    // under inforaden.
    // content-visibility:auto på raderna: rader utanför viewporten kostar
    // ingen layout/paint (stora listor = stor INP/LCP-vinst på mobil);
    // contain-intrinsic-size håller scrollhöjden någorlunda stabil.
    if (hasImage) {
        return (
            <li ref={liRef} data-row-id={e.id} className={`relative overflow-hidden [contain-intrinsic-size:auto_10rem] ${liBase}`}>
                <Link href={e.href} className="block" onClick={ev => pick(ev, e)} aria-expanded={expanded}>
                    <div className="relative">
                        {/* Ingen höjdanimation: EventExpanded mäter panelens läge
                            synkront vid mount och behöver den slutliga höjden. */}
                        <LazyRowImage
                            src={e.coverImage!}
                            className={expanded ? 'h-52' : 'h-28'}
                            onFailed={() => setImgFailed(true)}
                        />
                        <div className="absolute inset-x-0 bottom-0 flex items-center gap-2 px-4 pb-2 pt-8 bg-gradient-to-t from-black/75 via-black/35 to-transparent">
                            <span className="text-lg leading-none shrink-0 drop-shadow text-white" aria-hidden><EventSymbol emoji={e.emoji} category={e.category} ink="text" /></span>
                            <h4 className="flex-1 min-w-0 font-black text-sm text-white truncate [text-shadow:0_1px_2px_rgba(0,0,0,0.8)]">{e.title}</h4>
                            {dups.length > 0 && (
                                <span className="shrink-0 px-1.5 py-0.5 rounded-full bg-white/25 backdrop-blur-sm text-[10px] font-black text-white tabular-nums" title={`${dups.length + 1} tillfällen`}>
                                    ×{dups.length + 1}
                                </span>
                            )}
                            {/* Kategorin nere till höger på bilden, vänster om
                                statusbadgen (Josef 2/9). */}
                            <span className="shrink-0 px-1.5 py-0.5 rounded-full bg-white/25 backdrop-blur-sm text-[10px] font-black text-white">
                                {categoryLabel(e.category)}
                            </span>
                            {status && <StatusBadge status={status} />}
                        </div>
                    </div>
                    {/* Inforaden under bilden döljs när eventet är öppet —
                        panelen visar samma uppgifter (Josef 2/9: "står 2 gånger"). */}
                    {!expanded && <div className="px-4 py-2">{infoRow}</div>}
                </Link>
                {dups.length > 0 && <div className="px-4 pb-2.5 -mt-0.5"><DupList dups={dups} repTitle={e.title} onPick={pick} activeId={expandedId} /></div>}
                {panel}
                {bookLink('absolute top-2 right-12')}
                <button
                    type="button"
                    onClick={() => onToggleSave(e.id)}
                    aria-pressed={isSaved}
                    aria-label={isSaved ? 'Ta bort från sparade' : 'Spara eventet'}
                    title={likeCount ? `${likeCount} har gillat det här eventet` : (isSaved ? 'Sparat — finns under Sparade i din profil' : 'Spara eventet')}
                    className={`absolute top-2 right-2 z-10 flex items-center justify-center h-8 rounded-full bg-white/90 dark:bg-zinc-900/90 backdrop-blur shadow transition-colors ${
                        likeCount ? 'px-2.5 gap-1' : 'w-8'
                    } ${
                        isSaved ? 'text-rose-500' : 'text-slate-400 dark:text-zinc-500 hover:text-rose-400'
                    }`}
                >
                    <Heart size={16} fill={isSaved ? 'currentColor' : 'none'} />
                    {likeCount ? (
                        <span className="text-[11px] font-black tabular-nums leading-none">{likeCount}</span>
                    ) : null}
                </button>
            </li>
        );
    }

    // UTAN bild: kompakt rad — emoji-bricka, titel + statusbadge, inforad under.
    // En grupprad får dessutom ×N-brickan vid titeln och utfällningen under —
    // utfällningen ligger utanför Link:en (klick ska fälla ut, inte navigera),
    // så li:t är en kolumn med radinnehållet i en egen flex-div. Panelen
    // (EventExpanded) ligger sist i kolumnen.
    return (
        <li ref={liRef} data-row-id={e.id} className={`[contain-intrinsic-size:auto_4.5rem] ${liBase}`}>
            <div className="flex items-stretch">
                <Link href={e.href} className="flex-1 min-w-0 flex items-start gap-3 pl-4 py-3" onClick={ev => pick(ev, e)} aria-expanded={expanded}>
                    <span className="shrink-0 w-9 h-9 rounded-full bg-slate-100 dark:bg-zinc-800 flex items-center justify-center text-lg leading-none mt-0.5" aria-hidden><EventSymbol emoji={e.emoji} category={e.category} /></span>
                    <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-2">
                            <span className="text-sm font-bold text-slate-900 dark:text-zinc-100 leading-snug truncate">{e.title}</span>
                            {dups.length > 0 && (
                                <span className="shrink-0 px-1.5 py-0.5 rounded-full bg-slate-100 dark:bg-zinc-800 text-[10px] font-black text-slate-500 dark:text-zinc-400 tabular-nums" title={`${dups.length + 1} tillfällen`}>
                                    ×{dups.length + 1}
                                </span>
                            )}
                            {/* Kategorin — samma plats som på bildraderna (vänster
                                om statusbadgen), i den kompakta radens färger. */}
                            <span className="shrink-0 px-1.5 py-0.5 rounded-full bg-slate-100 dark:bg-zinc-800 text-[10px] font-black text-slate-500 dark:text-zinc-400">
                                {categoryLabel(e.category)}
                            </span>
                            {status && <StatusBadge status={status} />}
                        </span>
                        {!expanded && <span className="block mt-1">{infoRow}</span>}
                    </span>
                </Link>
                {bookLink('shrink-0 self-center ml-2')}
                <button
                    type="button"
                    onClick={() => onToggleSave(e.id)}
                    aria-pressed={isSaved}
                    aria-label={isSaved ? 'Ta bort från sparade' : 'Spara eventet'}
                    title={likeCount ? `${likeCount} har gillat det här eventet` : (isSaved ? 'Sparat — finns under Sparade i din profil' : 'Spara eventet')}
                    className={`shrink-0 flex items-center gap-1 px-3.5 rounded-r-xl transition-colors ${
                        isSaved ? 'text-rose-500' : 'text-slate-300 dark:text-zinc-600 hover:text-rose-400'
                    }`}
                >
                    <Heart size={17} fill={isSaved ? 'currentColor' : 'none'} />
                    {likeCount ? (
                        <span className="text-[11px] font-black tabular-nums leading-none">{likeCount}</span>
                    ) : null}
                </button>
            </div>
            {dups.length > 0 && <div className="pl-16 pr-4 pb-3 -mt-1"><DupList dups={dups} repTitle={e.title} onPick={pick} activeId={expandedId} /></div>}
            {panel}
        </li>
    );
}

export default function DayFilteredList({ days: serverDays, restCount, restByCategory, cityName, children }: {
    days: ListedDay[];
    restCount: number;
    /** Event per kategori som varken fick plats i fönstret eller som extra-
     *  rad (utils/listHorizon) — "…och N till längre fram" i kategoriläget. */
    restByCategory?: Record<string, number>;
    cityName: string;
    /** Renderas mellan filterraden och daglistan (t.ex. kategorichips). */
    children?: ReactNode;
}) {
    // Urvalet bor i det DELADE dagfiltret (dayFilter.tsx) så att kart-heron
    // ovanför visar samma dag som listan. Listan har sedan 20/9 INGEN egen
    // filterrad — perioden väljs i heron, och listan är redan ordnad dag för
    // dag och tid för tid (ägarbeslut: "onödig filtrering när det redan är i
    // ordning"). setSel finns kvar för tomlägets "Visa alla"-knappar.
    const { sel, setSel, category, optInSources, optInDays, popularOnly, setPopularOnly, sourceOnly } = useDayFilter();
    // OPT-IN-KÄLLORNA (Josef 2/9): de valda källornas rader ur stadens hämtade
    // opt-in-dagar sys in i serverns lista (samma radform; utils/cityOptIn).
    // Inget valt/ej hämtat → serverns lista orörd, samma referens.
    // VALD KÄLLA (sourceOnly, Josef 10/9: "ska funka som de andra
    // kategorierna"): listan är BARA den källans rader — de finns inte i
    // serverns lista alls, så en påsydd källa under t.ex. Fest syntes aldrig.
    const days = useMemo(
        () => (sourceOnly
            ? (optInDays ? filterDaysBySource(optInDays as ListedDay[], [sourceOnly]) : [])
            : optInSources.length > 0 && optInDays
                ? mergeListedDays(serverDays, filterDaysBySource(optInDays as ListedDay[], optInSources))
                : serverDays),
        [serverDays, optInSources, optInDays, sourceOnly],
    );
    // Källans lista hämtas vid första valet — tomläget ska inte blinka förbi.
    const sourceLoading = sourceOnly !== null && optInDays === null;
    // Alla filterbyten (och mount-kollapsen nedan) renderar om stora listor —
    // som transitions är omrenderingen avbrytbar och blockerar aldrig tappen
    // (INP på mobil låg >500 ms när hela dagslistan ritades i klick-handlern).
    const [, startTransition] = useTransition();
    // Sparade event (hjärtan) + klockan. Båda sätts efter mount så att
    // SSR-HTML:en är deterministisk; innan dess är inget sparat/passerat.
    const [saved, setSaved] = useState<Set<string>>(new Set());
    // Inloggningsmodalen — öppnas när en utloggad trycker på ett hjärta.
    const { user } = useAuth();
    const [authOpen, setAuthOpen] = useState(false);
    const [nowTs, setNowTs] = useState(0);
    // Sökterm från kartan (?q=, 6/10) — appliceras först efter mount så
    // serverns HTML är hel och crawlbar; se qMatch nedan.
    const [searchQ, setSearchQ] = useState('');
    useEffect(() => {
        try {
            const q = new URLSearchParams(window.location.search).get('q');
            if (q && q.trim()) setSearchQ(q.trim());
        } catch { /* ingen sökning */ }
    }, []);
    // Dagar vars "har redan varit"-sektion är uppfälld.
    const [openPast, setOpenPast] = useState<Set<string>>(new Set());
    // Dagar vars bildlösa svans är uppfälld — se IMGLESS_SHOWN.
    const [openImgless, setOpenImgless] = useState<Set<string>>(new Set());
    // Dag-för-dag-avtäckning (se filhuvudet): antal dagar som renderats.
    // Gäller först efter mount (nowTs) — pre-mount renderas alla dagar.
    const [revealed, setRevealed] = useState(1);
    // Det UTFÄLLDA eventet (Josef 2/9) — ett i taget, som ett kort. Id:t kan
    // vara en rads eget eller ett av dess dups; raden hittar det själv.
    const [expandedId, setExpandedId] = useState<string | null>(null);
    // SCROLLKOMPENSATION (Josef 2/9: "scrollar man ner förbi en jättelång
    // beskrivning och klickar på nästa hamnar man helt off"): när rad A:s
    // panel fälls ihop ovanför den rad B man just klickade på rycker B upp
    // lika många px som panelen var hög, och skärmen står kvar långt ner i
    // listan utan att B syns. Raden man klickade på hålls därför på SAMMA
    // plats på skärmen: toppen mäts i klicket, och skillnaden mot toppen
    // efter DOM-uppdateringen scrollas bort FÖRE målningen (layout-effekt,
    // instant) — sedan får panelens egen mjuka scroll visa resten. Att stänga
    // en rad man scrollat djupt ner i lyfter i stället fram den under naven
    // (anchorScrollDelta i utils/eventExpand).
    const scrollAnchorRef = useRef<{ el: HTMLElement; top: number } | null>(null);
    const toggleExpand = (id: string, anchor?: HTMLElement | null) => {
        scrollAnchorRef.current = anchor ? { el: anchor, top: anchor.getBoundingClientRect().top } : null;
        setExpandedId(prev => (prev === id ? null : id));
    };
    useLayoutEffect(() => {
        const a = scrollAnchorRef.current;
        if (!a) return;
        scrollAnchorRef.current = null;
        const delta = anchorScrollDelta(a.top, a.el.getBoundingClientRect().top, expandedId === null, EXPAND_ANCHOR_HEADER_PX + stickyChipsPx());
        if (delta) window.scrollBy({ top: delta, behavior: 'instant' });
    }, [expandedId]);
    const sentinelRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        try {
            const initialSaved = new Set(JSON.parse(localStorage.getItem(SAVED_KEY) ?? '[]') as string[]);
            // Gilla-siffrornas baslinje: läget när sidan laddades. Nattens
            // bakade antal antas inkludera dessa - bara tryck gjorda EFTER
            // laddningen justerar siffran (rowLikes nedan).
            savedAtMountRef.current = initialSaved;
            setSaved(initialSaved);
        } catch { /* trasig post — börja med tom lista */ }
        // Kollapsen från SSR:ens ALLA dagar (kan vara 1000+ rader) till
        // dag-för-dag-avtäckningen är sidans tyngsta omrendering — körd som
        // transition kan React avbryta den för en inkommande tapp i stället
        // för att blockera tråden direkt efter hydreringen.
        startTransition(() => setNowTs(Date.now()));
    }, []);

    const toggleImgless = (key: string) =>
        setOpenImgless(prev => {
            const next = new Set(prev);
            if (next.has(key)) next.delete(key); else next.add(key);
            return next;
        });

    // Gilla-siffran vid radens hjärta: nattens bakade antal (e.likes) +-1 för
    // tryck gjorda efter sidladdningen - samma formel som kartkortet
    // (utils/likeCount). Vid SSR är båda seten tomma → serverns siffra rakt
    // av, så hydreringen aldrig spricker.
    const savedAtMountRef = useRef<Set<string> | null>(null);
    const rowLikes = (e: ListedEvent) =>
        displayedLikeCount(e.likes ?? 0, savedAtMountRef.current?.has(e.id) ?? false, saved.has(e.id));

    const toggleSave = (id: string) => {
        // Gilla kräver konto (Josef 22/8) — samma regel som på kartan. Redan
        // sparade rader får plockas bort utan inloggning: det är gamla poster
        // från localStorage-tiden, och de ska gå att städa bort.
        if (!user && !saved.has(id)) { setAuthOpen(true); return; }
        // Gilla-räknaren (eventStats.likes) - samma siffra som vid hjärtat på
        // kartkortet. Kartan räknar inte om localStorage-mergen vid nästa
        // besök, så tryckningen ska bokföras här.
        recordEventLike(id, saved.has(id) ? -1 : 1);
        // Gillningen till KONTOT direkt (fire-and-forget): påminnelsen 1 h
        // före går till kontots savedEventIds (functions/reminders), och den
        // som aldrig öppnar kartan får annars ingen - localStorage synkas
        // först vid nästa kartbesök. Misslyckas skrivningen tar den mergen.
        if (user) {
            (saved.has(id)
                ? userService.removeSavedEventId(user.uid, id)
                : userService.addSavedEventId(user.uid, id)
            ).catch(() => { /* offline - kartans merge tar den */ });
        }
        setSaved(prev => {
            const next = new Set(prev);
            if (next.has(id)) next.delete(id); else next.add(id);
            try { localStorage.setItem(SAVED_KEY, JSON.stringify([...next])); } catch { /* privat läge */ }
            return next;
        });
    };

    // "Har varit" = specifikt klockslag som passerade för >1 h sedan, eller —
    // för event utan klockslag (midnatt = bara datum från källan) — kl 20 sin
    // dag. Samma gränser som kartans isEventPast (NO_TIME_PAST_HOUR).
    const isPast = (e: { hour: number | null; t: number }) => {
        if (nowTs === 0) return false;
        if (e.hour !== null) return e.t < nowTs - HOUR_MS;
        return new Date(e.t).setHours(NO_TIME_PAST_HOUR, 0, 0, 0) <= nowTs;
    };

    // Period-dagfiltret räknas mot användarens RIKTIGA klocka (periodKeys →
    // new Date()) och får därför inte köras vid SSR/första klient-rendern —
    // annars skiljer sig byggdagens "idag" från besökarens och hydreringen
    // spricker (+ server-HTML:en skulle bara innehålla byggdagens event, inte
    // hela den crawlbara listan). Före mount (nowTs === 0) behandlas perioden
    // som 'Alla' (null) — vilket med default 'Alla' är samma urval efter mount.
    const periodReady = nowTs !== 0;
    const dayKeys = sel.kind === 'period' ? (periodReady ? periodKeys(sel.period) : null)
        : [sel.key];
    // GÅRDAGAR SKA BORT (Josef 7/9): sidan är statiskt byggd och bakningens
    // "idag" är deploydagens — nattens datapush rebygger inte. Dagar FÖRE
    // besökarens riktiga idag (svensk tid) slängs helt efter mount; bara
    // DAGENS passerade event ska ligga bakom "har redan varit", inte hela
    // gårdagar. Pre-mount renderas allt (deterministisk + crawlbar SSR).
    const freshDays = periodReady ? days.filter(d => d.key >= todayKey()) : days;
    // `beyond`-dagarna (glesa kategoriers senare event, utanför 14-dagars-
    // fönstret) finns bara i kategoriläget — i Alla-vyn är listan fönstret
    // + "…längre fram"-raden som förut (Josef 3/9: chippen sa 5, listan 1).
    const horizonDays = category === null ? freshDays.filter(d => !d.beyond) : freshDays;
    const visDays = dayKeys ? horizonDays.filter(d => dayKeys.includes(d.key)) : horizonDays;

    // KATEGORIN (CategoryChips → kontexten, Josef 2/9): stadssidans rader
    // bär alla kategorier och filtreras här på plats; på kategorisidan är
    // raderna redan servern-filtrerade och matchar alla.
    const catMatch = (e: { category?: string }) => category === null || e.category === category;
    // 🔥 POPULÄRA (Josef 10/9): en grupprad matchar om representanten ELLER
    // någon dup är flaggad — "något tillfälle räcker". Av vid SSR (kontexten
    // är alltid false där).
    const popMatch = (e: ListedEvent) =>
        !popularOnly || e.pop === true || (e.dups ?? []).some(d => d.pop === true);
    // SÖKET FRÅN KARTAN (6/10): kortsökets term följer med hit som ?q= och
    // filtrerar raderna (titel + plats) tills chippen under rubriken kryssas
    // bort — "ett sök kan välja att behållas när man kommer till sidan".
    // Läses först efter mount (effekten vid nowTs) så serverns HTML förblir
    // hel och crawlbar; en grupprad matchar om något tillfälle gör det.
    const qNorm = searchQ.trim().toLowerCase();
    const qMatchOne = (e: { title: string; place?: string }) =>
        e.title.toLowerCase().includes(qNorm) || (e.place ?? '').toLowerCase().includes(qNorm);
    const qMatch = (e: ListedEvent) => !qNorm || qMatchOne(e) || (e.dups ?? []).some(qMatchOne);
    // En grupprad räknas som "har varit" först när ALLA tillfällen passerat —
    // annars försvinner kvällens sagostund för att morgonens redan varit.
    const rowMatch = (e: ListedEvent) => catMatch(e) && popMatch(e) && qMatch(e);
    const rowPast = (e: ListedEvent) => isPast(e) && (e.dups ?? []).every(isPast);
    // Från nu och framåt: passerade rader göms bakom "har redan varit".
    const shownDays = visDays
        .map(d => {
            const rows = d.events.filter(rowMatch);
            return { ...d, upcoming: rows.filter(e => !rowPast(e)), past: rows.filter(rowPast) };
        })
        .filter(d => d.upcoming.length > 0 || d.past.length > 0);

    // Dag-för-dag-avtäckningen: pre-mount (nowTs 0) renderas ALLT — serverns
    // HTML ska vara hel och crawlbar. Efter mount renderas `revealed` dagar;
    // sentineln under listan fyller på nästa dag när den scrollas inom räckhåll.
    const dayLimit = nowTs === 0 ? shownDays.length : revealed;
    const renderDays = shownDays.slice(0, dayLimit);
    const hasMoreDays = renderDays.length < shownDays.length;

    // ── FLER FRÅN SAMMA ARRANGÖR i utfällningen (7/10, Josef: "precis som i
    // eventkorten på kartan") ─────────────────────────────────────────────
    // Brickorna plockas ur stadens redan laddade lista: ALLA kommande dagar
    // (freshDays, inte bara periodens) men bara rader som klarar kategori-/
    // 🔥-/sökfiltret — ett brickklick ska alltid kunna landa på en rad som
    // faktiskt går att visa. Perioden hanteras i hoppet (sel byts till Alla
    // när måldagen inte visas). hostSlug matchar som arrangörssidan; utan
    // slug (biljettplattform m.m.) matchas värdnamnet rakt av.
    const organizerRowFor = (target: Omit<ListedEvent, 'dups'>): ExpandedOrganizerRow | null => {
        const name = (target.hostName ?? '').replace(/\s+/g, ' ').trim();
        const slug = target.hostSlug ?? null;
        if (!slug && name.length < 3) return null;
        const nameNorm = name.toLowerCase();
        const matches = (c: { hostSlug?: string; hostName: string | null }) => (slug
            ? c.hostSlug === slug
            : (c.hostName ?? '').replace(/\s+/g, ' ').trim().toLowerCase() === nameNorm);
        const items: ExpandedOrganizerItem[] = [];
        outer: for (const d of freshDays) {
            for (const r of d.events) {
                if (!rowMatch(r)) continue;
                for (const cand of [r as Omit<ListedEvent, 'dups'>, ...(r.dups ?? [])]) {
                    if (cand.id === target.id || !matches(cand) || isPast(cand)) continue;
                    items.push({
                        id: cand.id, repId: r.id, dayKey: d.key, dayLabel: d.label,
                        title: cand.title, emoji: cand.emoji, coverImage: cand.coverImage, clock: cand.clock,
                    });
                    if (items.length >= 12) break outer;
                }
            }
        }
        return items.length > 0 ? { slug, name: name || 'arrangören', items } : null;
    };

    // Hoppet från en arrangörsbricka: måldagen kan vara OAVTÄCKT (dag-för-
    // dag-avtäckningen) eller utanför den valda perioden. pendingJumpRef
    // överlever sel-bytet — reset-effekten ovan nollar expandedId/revealed på
    // sel-ändring, och hopp-effekten (deklarerad EFTER den) applicerar målet
    // i samma varv, när dagen väl finns i shownDays.
    const pendingJumpRef = useRef<ExpandedOrganizerItem | null>(null);
    const [rowScrollId, setRowScrollId] = useState<string | null>(null);
    const jumpToOrganizerEvent = (item: ExpandedOrganizerItem) => {
        pendingJumpRef.current = item;
        if (!shownDays.some(d => d.key === item.dayKey)) setSel({ kind: 'period', period: 'all' });
        // Stäng nuvarande utfällning direkt — triggar också en render när
        // perioden redan var rätt.
        setExpandedId(null);
    };
    useEffect(() => {
        const jump = pendingJumpRef.current;
        if (!jump) return;
        const di = shownDays.findIndex(d => d.key === jump.dayKey);
        if (di < 0) return; // sel-bytet har inte slagit igenom än — nästa varv
        pendingJumpRef.current = null;
        setRevealed(r => Math.max(r, di + 1));
        setExpandedId(jump.id);
        setRowScrollId(jump.repId);
    });
    // Scrolla till målraden när den står i DOM (avtäckningen kan ta en render
    // till) — radens övre kant strax under toppnaven, som panelens egen
    // under-vecket-kompensation (~120 px).
    useEffect(() => {
        if (!rowScrollId) return;
        const el = document.querySelector(`li[data-row-id="${CSS.escape(rowScrollId)}"]`);
        if (!el) return;
        setRowScrollId(null);
        const top = el.getBoundingClientRect().top + window.scrollY - 120 - stickyChipsPx();
        window.scrollTo({ top: Math.max(0, top), behavior: 'instant' as ScrollBehavior });
    });

    // Filterbyte → börja om från första dagen i det nya urvalet, och fäll
    // ihop det öppna eventet (raden kan ha filtrerats bort).
    useEffect(() => { setRevealed(1); setExpandedId(null); }, [sel, category, sourceOnly, searchQ]);

    // NÄSTA DAG-PILEN i dagrubriken (Josef 31/8): hoppar/scrollar till nästa
    // dags rubrik. Nästa dag kan vara OAVTÄCKT (dag-för-dag-avtäckningen
    // ovan) — då höjs revealed först och scrollen körs i effekten nedan när
    // sektionen faktiskt står i DOM (pendingScrollKey ligger kvar tills dess).
    const dayRefs = useRef(new Map<string, HTMLElement>());
    const [pendingScrollKey, setPendingScrollKey] = useState<string | null>(null);
    useEffect(() => {
        if (!pendingScrollKey) return;
        const el = dayRefs.current.get(pendingScrollKey);
        if (!el) return; // sektionen monteras av reveal-rendern — effekten körs om då
        setPendingScrollKey(null);
        // 57 px toppnav (+ den klistrade kategoriraden, 8/10) — nästa dags
        // rubrik ska landa strax under dem, precis där den sedan klistrar sig.
        window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - 56 - stickyChipsPx(), behavior: 'smooth' });
    }, [pendingScrollKey, revealed]);

    // Nästa dag monteras när sentineln ligger OVANFÖR laddlinjen (viewport-
    // botten + 700 px) — "ovanför" i stället för "inom" så att en snabb
    // scroll förbi (t.ex. rakt till sidfoten, ~1700 px under sentineln) inte
    // parkerar den utanför räckhåll och låser listan (IntersectionObserver
    // med rootMargin gjorde precis det). `done` = max EN dag per varv;
    // effekten körs om efter varje reveal och check():en direkt vid setup
    // ger kaskaden som fyller skärmen utan scroll. Utan fler dagar renderas
    // ingen sentinel (el null) och effekten är passiv.
    useEffect(() => {
        if (!hasMoreDays) return;
        let done = false;
        const check = () => {
            const el = sentinelRef.current;
            if (!el || done) return;
            if (el.getBoundingClientRect().top < window.innerHeight + 700) {
                done = true;
                setRevealed(r => r + 1);
            }
        };
        check();
        window.addEventListener('scroll', check, { passive: true });
        window.addEventListener('resize', check);
        return () => {
            window.removeEventListener('scroll', check);
            window.removeEventListener('resize', check);
        };
    }, [revealed, hasMoreDays, sel, category]);

    const togglePast = (key: string) =>
        setOpenPast(prev => {
            const next = new Set(prev);
            if (next.has(key)) next.delete(key); else next.add(key);
            return next;
        });

    const selDayLabel = sel.kind === 'day' ? (freshDays.find(d => d.key === sel.key)?.label ?? 'den dagen') : null;
    const unit = sel.kind === 'period'
        ? (sel.period === 'all' ? 'just nu' : PERIODS.find(p => p.key === sel.period)!.unit)
        : '';
    const emptyPhrase = selDayLabel ?? unit;

    return (
        // --chips-h: den klistrade kategoriradens höjd (CategoryChips, 8/10)
        // när den finns i listan - dagrubrikerna fäster under den.
        <div className="mt-7 has-[[data-sticky-chips]]:[--chips-h:46px]">
            {/* FILTERRADEN ÄR BORTTAGEN 20/9 (ägarbeslut). Låg här: period-
                chipsen (Alla/Idag/Imorgon/I helgen/I veckan), en chip per
                listad dag, och timstaplarna "När på dagen?".
                Skälet: perioderna är en dubblett av kart-heron ovanför (samma
                delade dayFilter-state, och heron finns på BÅDE stads- och
                kategorisidan), dagchipsen gör det klistrade dagrubrikerna
                redan gör när man scrollar, och listan är ordnad dag för dag
                och tid för tid — "onödig filtrering när det redan är i
                ordning". Lägg inte tillbaka den; periodvalet hör hemma i
                heron. (Timfiltret försvann helt i och med detta.) */}

            {children}

            {/* SÖKCHIPPEN (6/10): kartans kortsök följde med hit som ?q= och
                filtrerar listan — ett tryck släpper sökningen. "Ett sök kan
                VÄLJA att behållas": chippen är valet, krysset är nej tack. */}
            {qNorm && (
                <button
                    type="button"
                    onClick={() => {
                        setSearchQ('');
                        // Städa adressen så en omladdning inte tar tillbaka sökningen.
                        try {
                            const url = new URL(window.location.href);
                            url.searchParams.delete('q');
                            window.history.replaceState(null, '', url.pathname + (url.search || ''));
                        } catch { /* adressen står kvar — filtret är ändå släppt */ }
                    }}
                    aria-label={`Visar bara träffar på "${searchQ}" — tryck för att visa allt`}
                    className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-[#006AA7] text-white px-3.5 py-1.5 text-xs font-black shadow-sm hover:bg-[#005590] active:scale-95 transition"
                >
                    <Search aria-hidden size={13} strokeWidth={2.6} />
                    Sök: {searchQ}
                    <span aria-hidden className="font-black">✕</span>
                </button>
            )}

            <div className="mt-6 flex flex-col gap-10">
                {renderDays.map((day, di) => {
                    const pastOpen = openPast.has(day.key);
                    // Bildsatta rader visas alltid; av de bildlösa visas max
                    // IMGLESS_SHOWN tills dagens "Visa fler" fälls upp.
                    // (Servern sorterar redan bild-först — splitten här gör
                    // kapningen robust även om ordningen skulle ändras.)
                    const withImg = day.upcoming.filter(e => !!e.coverImage);
                    const imgless = day.upcoming.filter(e => !e.coverImage);
                    const imglessOpen = openImgless.has(day.key);
                    const shownImgless = (nowTs === 0 || imglessOpen) ? imgless : imgless.slice(0, IMGLESS_SHOWN);
                    const imglessMore = imgless.length - IMGLESS_SHOWN;
                    // "Idag"/"Imorgon" är klockberoende → bara efter mount.
                    const rel = nowTs === 0 ? null : relativeDayLabel(day.key);
                    const nextDay = shownDays[di + 1];
                    return (
                        <section
                            key={day.key}
                            // Rad i pil-hoppens register (nästa dag-pilen scrollar hit).
                            ref={el => { if (el) dayRefs.current.set(day.key, el); else dayRefs.current.delete(day.key); }}
                        >
                            {/* DAGRUBRIKEN: klistrad under toppnaven (57 px) så länge
                                dagens egna rader rullar förbi, och knuffas sedan upp
                                av nästa dags rubrik. Man ska aldrig kunna scrolla in
                                i en ny dag utan att se vilken dag man är på. Bakgrunden
                                går ut till kolumnens kanter (-mx-5 px-5) så raderna
                                inte skymtar bakom rubriken när de passerar. */}
                            {/* Avgränsare mot dagen ovanför — ligger UTANFÖR den
                                klistrade rutan så den rullar bort som vanligt
                                (annars hänger en lös linje kvar under naven).
                                Första dagen har filterraden över sig i stället. */}
                            {di > 0 && <span aria-hidden className="block mb-3 h-px bg-slate-200 dark:bg-zinc-800" />}
                            <div className="sticky top-[calc(57px_+_var(--chips-h,0px))] z-20 -mx-5 px-5 pt-2 pb-2.5 bg-slate-50/95 dark:bg-zinc-950/95 backdrop-blur-sm flex items-center gap-2">
                                {/* En RUBRIK, inte en knapp (Josef 22/9: den blå pillen
                                    med gul IDAG-bricka inuti såg ut att gå att klicka
                                    på). Smalt streck + "Idag" stort i blått och datumet
                                    dämpat efter; andra dagar bara datumet som rubrik.
                                    Antalet står till höger, bredvid nästa dag-pilen. */}
                                <h2 className="flex items-center gap-2.5 min-w-0">
                                    <span aria-hidden className="shrink-0 h-5 w-1 rounded-full bg-[#006AA7] dark:bg-sky-400" />
                                    {rel ? (
                                        <span className="flex items-baseline gap-2 min-w-0">
                                            <span className="text-lg font-black text-[#006AA7] dark:text-sky-400">{rel}</span>
                                            <span className="truncate text-sm font-bold text-slate-500 dark:text-zinc-400">{day.label}</span>
                                        </span>
                                    ) : (
                                        // first-letter, inte capitalize: svenska skriver
                                        // "lördag 8 augusti", inte "Lördag 8 Augusti".
                                        <span className="truncate text-lg font-black text-slate-900 dark:text-zinc-100 first-letter:uppercase">{day.label}</span>
                                    )}
                                </h2>
                                {day.upcoming.length > 0 && (
                                    <span className="ml-auto shrink-0 text-[11px] font-black text-slate-400 dark:text-zinc-500 tabular-nums">
                                        {countEvents(day.upcoming)} event
                                    </span>
                                )}
                                {/* NÄSTA DAG-PILEN (Josef 31/8): längst till höger i
                                    rubrikraden — hoppar till nästa dags rubrik. Sitter
                                    i den KLISTRADE rubriken, så den finns alltid till
                                    hands medan dagens rader rullar förbi. Renderas
                                    inte på sista dagen (finns inget att hoppa till).
                                    Utanför h2:n — en knapp är inte en del av
                                    rubrikens text. */}
                                {nextDay && (
                                    <button
                                        type="button"
                                        onClick={() => {
                                            // Oavtäckt nästa dag? Montera den först —
                                            // scrollen körs av pendingScrollKey-effekten
                                            // när sektionen finns.
                                            if (di + 1 >= renderDays.length) setRevealed(di + 2);
                                            setPendingScrollKey(nextDay.key);
                                        }}
                                        aria-label={`Hoppa till nästa dag — ${nextDay.label}`}
                                        title={`Nästa dag: ${nextDay.label}`}
                                        className={`${day.upcoming.length > 0 ? '' : 'ml-auto '}shrink-0 flex h-8 w-8 items-center justify-center rounded-full bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 text-slate-500 dark:text-zinc-400 shadow-sm hover:text-[#006AA7] dark:hover:text-sky-400 hover:border-[#006AA7]/40 dark:hover:border-sky-400/40 active:scale-95 transition-all`}
                                    >
                                        <ChevronDown size={16} strokeWidth={2.5} />
                                    </button>
                                )}
                            </div>
                            {/* Historik: det som redan varit ligger hopfällt överst. */}
                            {day.past.length > 0 && (
                                <button
                                    type="button"
                                    onClick={() => togglePast(day.key)}
                                    aria-expanded={pastOpen}
                                    className="mb-2 inline-flex items-center gap-1.5 text-[11px] font-black text-slate-400 dark:text-zinc-500 hover:text-[#006AA7] dark:hover:text-sky-400 transition-colors"
                                >
                                    <Clock aria-hidden size={12} strokeWidth={2.6} />
                                    {countEvents(day.past)} har redan varit · {pastOpen ? 'Dölj' : 'Visa'}
                                </button>
                            )}
                            <ul className="flex flex-col gap-2">
                                {pastOpen && day.past.map(e => (
                                    <EventRow key={e.id} e={e} dimmed isSaved={saved.has(e.id)} likeCount={rowLikes(e)} onToggleSave={toggleSave} nowTs={nowTs} expandedId={expandedId} onToggleExpand={toggleExpand} dayLabel={day.label} organizerRowFor={organizerRowFor} onPickOrganizerEvent={jumpToOrganizerEvent} />
                                ))}
                                {withImg.map(e => (
                                    <EventRow key={e.id} e={e} isSaved={saved.has(e.id)} likeCount={rowLikes(e)} onToggleSave={toggleSave} nowTs={nowTs} expandedId={expandedId} onToggleExpand={toggleExpand} dayLabel={day.label} organizerRowFor={organizerRowFor} onPickOrganizerEvent={jumpToOrganizerEvent} />
                                ))}
                                {shownImgless.map(e => (
                                    <EventRow key={e.id} e={e} isSaved={saved.has(e.id)} likeCount={rowLikes(e)} onToggleSave={toggleSave} nowTs={nowTs} expandedId={expandedId} onToggleExpand={toggleExpand} dayLabel={day.label} organizerRowFor={organizerRowFor} onPickOrganizerEvent={jumpToOrganizerEvent} />
                                ))}
                                {nowTs !== 0 && imglessMore > 0 && (
                                    <li>
                                        <button
                                            type="button"
                                            onClick={() => toggleImgless(day.key)}
                                            aria-expanded={imglessOpen}
                                            className="w-full py-2.5 rounded-xl border border-dashed border-slate-300 dark:border-zinc-700 text-xs font-black text-slate-500 dark:text-zinc-400 hover:text-[#006AA7] dark:hover:text-sky-400 hover:border-[#006AA7]/40 dark:hover:border-sky-400/40 transition-colors"
                                        >
                                            {imglessOpen ? 'Visa färre ▴' : `Visa ${imglessMore} evenemang till ▾`}
                                        </button>
                                    </li>
                                )}
                            </ul>
                        </section>
                    );
                })}
            </div>

            {/* Sentinel för dag-för-dag-avtäckningen — renderas bara när fler
                dagar väntar (aldrig i SSR:en, där allt redan är utskrivet). */}
            {hasMoreDays && <div ref={sentinelRef} aria-hidden className="h-px" />}

            {/* Vald källa hämtas (stadens opt-in.json, ~1 MB i Stockholm):
                laddrader i stället för en tom lista (Josef 10/9). */}
            {sourceLoading && (
                <div role="status" aria-live="polite" className="mt-6 flex flex-col gap-2">
                    <p className="flex items-center gap-2 text-sm font-black text-[#006AA7] dark:text-sky-400">
                        <Loader2 size={16} className="animate-spin" aria-hidden />
                        Hämtar {SOURCE_DEFS.find(s => s.key === sourceOnly)?.label ?? ''}-event…
                    </p>
                    {[0, 1, 2, 3].map(i => (
                        <div key={i} className="h-16 rounded-xl bg-slate-100 dark:bg-zinc-800 animate-pulse" style={{ animationDelay: `${i * 120}ms` }} />
                    ))}
                </div>
            )}
            {shownDays.length === 0 && !sourceLoading && (
                popularOnly ? (
                    // 🔥-läget tömde listan — svaret är "släpp filtret", inte
                    // "gå till kartan" (samma ribba överallt, ägarbeslut 10/9).
                    <p className="mt-6 text-sm font-bold text-slate-500 dark:text-zinc-400">
                        Inga populära event {emptyPhrase} i {cityName}.{' '}
                        <button
                            type="button"
                            onClick={() => setPopularOnly(false)}
                            className="text-[#006AA7] dark:text-sky-400 font-bold"
                        >
                            Visa alla event
                        </button>
                    </p>
                ) : (
                    <p className="mt-6 text-sm font-bold text-slate-500 dark:text-zinc-400">
                        Inga listade event {emptyPhrase} i {cityName}.{' '}
                        <Link href="/" className="text-[#006AA7] dark:text-sky-400">Se hela utbudet på kartan</Link>
                    </p>
                )
            )}

            {/* Visas först när alla dagar är avtäckta — annars ser det ut som
                att listan tar slut fast sentineln fyller på fler dagar. */}
            {sel.kind === 'period' && sel.period === 'all' && category === null && !popularOnly && !sourceOnly && !hasMoreDays && restCount > 0 && (
                <p className="mt-8 text-sm font-bold text-slate-500 dark:text-zinc-400">
                    …och {restCount} evenemang längre fram.{' '}
                    <Link href="/" className="text-[#006AA7] dark:text-sky-400">Utforska hela utbudet på kartan</Link>
                </p>
            )}
            {/* Kategoriläget: extra-raderna täcker det mesta (utils/listHorizon),
                men slår taket till står resten här i stället för att tyst
                saknas. */}
            {sel.kind === 'period' && sel.period === 'all' && category !== null && !popularOnly && !hasMoreDays && (restByCategory?.[category] ?? 0) > 0 && (
                <p className="mt-8 text-sm font-bold text-slate-500 dark:text-zinc-400">
                    …och {restByCategory![category]} till längre fram.{' '}
                    <Link href="/" className="text-[#006AA7] dark:text-sky-400">Utforska hela utbudet på kartan</Link>
                </p>
            )}

            {/* Utloggad tryckte på ett hjärta → samma inloggning som kartan. */}
            {authOpen && (
                <AuthModal
                    open
                    reason="Logga in för att gilla event"
                    onClose={() => setAuthOpen(false)}
                />
            )}
        </div>
    );
}
