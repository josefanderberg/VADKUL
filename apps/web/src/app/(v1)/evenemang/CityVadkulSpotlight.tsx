'use client';

import EventSymbol from '@/components/ui/EventSymbol';
import { useState, useEffect, useLayoutEffect, useRef } from 'react';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { Heart, Rocket, Star } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { db } from '@/lib/firebase';
import { collection, query, where, getDocs, Timestamp } from 'firebase/firestore';
import {
    composeSpotlightRows, spotDistKm, spotWhen, spotFrame, SPOTLIGHT_VISIBLE_ROWS, spotlightCapPx,
    spotRangeWhen, spotRangeDayLabel, spotSpanTag,
    type SpotEvent, type SpotRow, type SpotFrame,
} from '@/utils/citySpotlight';
import { expandSeries, isSeriesEvent, normalizeRepeatDays, seriesRhythmLabel } from '@/utils/weeklySeries';
import { isVadkulHostedEvent } from '@/types';
import { normalizePriceLabel } from '@/utils/priceLabel';
import { writeEventSeed } from '@/utils/eventSeed';
import { isPlainClick } from '@/utils/eventExpand';
import { categoryLabel } from '@/components/v2/v2MapLabel';
import { emojiForCategory } from '@/utils/categories';
import { recordEventLike, getEventLikesBatch } from '@/services/eventStatsService';
import { userService } from '@/services/userService';
import { displayedLikeCount } from '@/utils/likeCount';
import EventExpanded from './EventExpanded';
import EventInfoRow from './EventInfoRow';

// Lazy som i listan: inloggningsmodalen laddas först när ett hjärta trycks.
const AuthModal = dynamic(() => import('@/components/v2/AuthModal'), { ssr: false });
// Samma nyckel som kartan/listan — hjärtan här hamnar i kartans Sparat-panel.
const SAVED_KEY = 'vadkul_saved_events';

// Exponeringstrappans nivå 2–3 överst på stadssidan: boostade event (guld,
// syns mest) och VADKUL-skapade event (syns mer), ovanför den externa
// dag-för-dag-listan (syns bra). Sidan är statisk, men de här eventen bor i
// Firestore (linkEvents userCreated / eventBoosts) — därför en klient-
// komponent med två små filtrerade frågor, samma som kartan redan gör.
// Raderna beter sig som LISTANS rader (Josef 4/9: "vi ska kunna öppna upp de
// som de andra, samma info"): ett vanligt klick fäller ut eventet PÅ PLATS
// (EventExpanded — beskrivning, Anmäl/Boka, Karta, Dela; /api/event fyller
// luckorna, userCreated-fallbacken sedan 4/9), cmd/ctrl-klick öppnar kartan.
// Finns inget att visa blir sektionen en SMAL inbjudan (aldrig en stor tom
// hylla). Ägarbeslut 4/9: ingen Patreon/donationsrad här.

interface Props {
    cityName: string;
    cityLat: number;
    cityLng: number;
    radiusKm: number;
    /** Sidans externa event, trimmade — för boost-matchning och radvisning;
     *  description m.m. fylls av /api/event vid utfällning. */
    staticEvents: SpotEvent[];
    /** Kartlänk med &skapa=1 — öppnar platsval-först-flödet över staden. */
    createHref: string;
}

async function fetchCityRows(p: Props): Promise<{ boosted: SpotRow[]; vadkul: SpotRow[] }> {
    if (!db) return { boosted: [], vadkul: [] };
    const [boostSnap, userSnap] = await Promise.all([
        getDocs(query(collection(db, 'eventBoosts'), where('featuredUntil', '>', Timestamp.now()))),
        getDocs(query(collection(db, 'linkEvents'), where('userCreated', '==', true))),
    ]);
    const boostedIds = new Set<string>();
    for (const d of boostSnap.docs) {
        const id = (d.data() as { eventId?: unknown }).eventId;
        if (typeof id === 'string' && id) boostedIds.add(id);
    }
    const userCreated: SpotEvent[] = [];
    // Serier vecklas ut med SAMMA regler som kartan (expandSeries, från idag
    // 00:00) och slås sedan ihop till en rad av composeSpotlightRows. Förr
    // visades bara basdokumentet: en veckoserie som startat förra veckan
    // föll bort helt, och en dagsserie hade bara visat första dagen.
    const today0 = new Date(); today0.setHours(0, 0, 0, 0);
    for (const d of userSnap.docs) {
        const v = d.data() as Record<string, unknown>;
        if (v.hidden === true) continue;
        const time = v.time instanceof Timestamp ? v.time.toDate() : new Date(String(v.time ?? ''));
        const lat = Number(v.lat), lng = Number(v.lng);
        if (isNaN(time.getTime()) || !lat || !lng) continue;
        if (spotDistKm(lat, lng, p.cityLat, p.cityLng) > p.radiusKm) continue;
        const rule = {
            id: d.id,
            time,
            repeatWeekly: v.repeatWeekly === true,
            repeatWeeks: typeof v.repeatWeeks === 'number' ? v.repeatWeeks : undefined,
            repeatIntervalWeeks: typeof v.repeatIntervalWeeks === 'number' ? v.repeatIntervalWeeks : undefined,
            repeatDays: normalizeRepeatDays(typeof v.repeatDays === 'number' ? v.repeatDays : undefined) ?? undefined,
        };
        const series = isSeriesEvent(rule);
        const occurrences = series ? expandSeries(rule, today0) : [rule];
        // Veckoserier bär sin rytm som chip; dagsserier grupperas som "N dagar".
        const rhythm = series && rule.repeatDays === undefined ? seriesRhythmLabel(rule) : undefined;
        for (const o of occurrences) userCreated.push({
            id: o.id,
            seriesId: series ? d.id : undefined,
            rhythm,
            title: String(v.title ?? ''),
            time: o.time.toISOString(),
            emoji: typeof v.emoji === 'string' ? v.emoji : undefined,
            locationName: typeof v.locationName === 'string' ? v.locationName : undefined,
            lat, lng,
            category: typeof v.category === 'string' ? v.category : 'other',
            hostName: typeof v.hostName === 'string' ? v.hostName : undefined,
            coverImage: typeof v.coverImage === 'string' && v.coverImage ? v.coverImage : undefined,
            price: typeof v.price === 'string' ? v.price : undefined,
            description: typeof v.description === 'string' ? v.description : undefined,
            attendees: typeof v.attendees === 'number' ? v.attendees : 0,
            isTip: v.isTip === true,
            hosted: isVadkulHostedEvent({ userCreated: true, url: typeof v.url === 'string' ? v.url : '', isTip: v.isTip === true }),
        });
        // Ett boostat VADKUL-event kan vara boostat på doc-id:t.
        const fu = v.featuredUntil instanceof Timestamp ? v.featuredUntil.toDate() : null;
        if (fu && fu.getTime() > Date.now()) boostedIds.add(d.id);
    }
    return composeSpotlightRows(userCreated, p.staticEvents, boostedIds);
}

/** Radens emoji: sparad emoji om den finns, annars kategorins (som kartan) —
 *  aldrig 🎉-fallback (Josef 4/9: sport/familj-event visades som fest). */
function spotEmoji(e: SpotRow): string {
    return e.emoji || emojiForCategory(e.category);
}

const DAY_LABEL_FMT = new Intl.DateTimeFormat('sv-SE', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Europe/Stockholm' });
const CLOCK_FMT = new Intl.DateTimeFormat('sv-SE', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Stockholm' });
const HOUR_FMT = new Intl.DateTimeFormat('sv-SE', { hour: 'numeric', hour12: false, timeZone: 'Europe/Stockholm' });

/** Radens data i EventExpandeds format (ListedEvent utan dups) — luckor
 *  (beskrivning, utlänk) fylls av /api/event inne i utfällningen. */
function toExpanded(e: SpotRow, cityName: string) {
    const t = new Date(e.time);
    const clock = CLOCK_FMT.format(t) === '00:00' ? null : CLOCK_FMT.format(t);
    const place = e.locationName || cityName;
    return {
        id: e.id,
        href: `/?event=${encodeURIComponent(e.id)}`,
        emoji: spotEmoji(e),
        title: e.title,
        meta: [clock ? `kl ${clock}` : null, place || null, e.hostName ?? null].filter(Boolean).join(' · '),
        coverImage: e.coverImage,
        place,
        clock,
        price: normalizePriceLabel(e.price),
        attendees: e.attendees ?? 0,
        hour: clock ? parseInt(HOUR_FMT.format(t), 10) : null,
        t: t.getTime(),
        lat: e.lat ?? 0,
        lng: e.lng ?? 0,
        category: e.category ?? 'other',
        hostName: e.hostName ?? null,
        description: e.description ?? null,
    };
}

/** Kart-överlämningen (samma som listradernas seedMapHandoff). */
function seedMap(e: SpotRow): void {
    writeEventSeed({
        id: e.id,
        title: e.title,
        t: new Date(e.time).getTime(),
        hasSpecificTime: CLOCK_FMT.format(new Date(e.time)) !== '00:00',
        lat: e.lat ?? 0,
        lng: e.lng ?? 0,
        locationName: e.locationName ?? '',
        category: e.category ?? 'other',
        emoji: spotEmoji(e),
        hostName: e.hostName,
        coverImage: e.coverImage,
        price: e.price,
        attendees: e.attendees ?? 0,
        description: e.description,
    });
}

// Ramen per rad (Josef 6/9): guld = boostat, grön = arrangerat på VADKUL
// (samma gröna som kartbrickan), blå = tips (som förut). Badge-färgerna
// följer ramen.
const FRAME: Record<SpotFrame, { box: string; bubble: string; badge: string; badgeOnImage: string }> = {
    gold: {
        box: 'border-2 bg-amber-50 dark:bg-amber-950/30 border-amber-400/80 dark:border-amber-500/50',
        bubble: 'bg-amber-100 dark:bg-amber-900/40',
        badge: 'bg-amber-200/70 text-amber-900 dark:bg-amber-500/20 dark:text-amber-300',
        badgeOnImage: 'text-amber-600 dark:text-amber-400',
    },
    hosted: {
        box: 'border-2 bg-white dark:bg-zinc-900 border-emerald-500/80 dark:border-emerald-400/60',
        bubble: 'bg-emerald-50 dark:bg-emerald-900/30',
        badge: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300',
        badgeOnImage: 'text-emerald-700 dark:text-emerald-400',
    },
    tip: {
        box: 'border bg-white dark:bg-zinc-900 border-sky-200 dark:border-sky-500/30',
        bubble: 'bg-sky-50 dark:bg-sky-950/40',
        badge: 'bg-sky-100 text-sky-800 dark:bg-sky-500/15 dark:text-sky-300',
        badgeOnImage: 'text-sky-700 dark:text-sky-300',
    },
};

function Row({ e, cityName, expanded, onToggle, isSaved, likeCount = 0, onToggleSave }: {
    e: SpotRow; cityName: string; expanded: boolean; onToggle: () => void;
    isSaved: boolean;
    /** Gilla-siffran vid hjärtat (klumpläst ur eventStats + egna tryck
     *  justerade av föräldern). 0 = visa bara hjärtat. */
    likeCount?: number;
    onToggleSave: (id: string) => void;
}) {
    // Bildvakt som listradernas: trasig bild → kompakta emoji-raden.
    const [imgFailed, setImgFailed] = useState(false);
    const hasImage = !!e.coverImage && !imgFailed;
    const frame = FRAME[spotFrame(e)];
    const gold = e.boosted;

    // Skapat/Tipsat: uppe till VÄNSTER på bildkortet (Josef 4/9), i höger-
    // kolumnen på den kompakta raden.
    const badge = e.vadkul && (
        <span className={`shrink-0 px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider ${
            hasImage ? `bg-white/90 dark:bg-zinc-900/90 backdrop-blur shadow ${frame.badgeOnImage}` : frame.badge
        }`}>
            {e.isTip ? 'Tipsat' : 'Skapat'}
        </span>
    );
    // Spara-hjärtat: samma knapp och regler som listans rader, med
    // gilla-siffran bredvid när den finns.
    const heartOverlay = (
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
    );
    // "2 dagar" / "Varje vecka" på en sammanslagen rad (22/9). Kategorin
    // viker undan på smala skärmar när chippet finns: emojin säger redan
    // kategorin, och titeln ska inte klämmas av tre chip.
    const spanTag = spotSpanTag(e);
    const spanChip = spanTag && (
        <span className={`shrink-0 px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider ${
            hasImage ? 'bg-white text-[#006AA7] shadow' : 'bg-[#006AA7]/10 text-[#006AA7] dark:bg-sky-400/15 dark:text-sky-300'
        }`}>
            {spanTag}
        </span>
    );
    const catChip = e.category && (
        <span className={`shrink-0 px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider ${spanTag ? 'hidden sm:inline' : ''} ${
            hasImage ? 'bg-white/25 backdrop-blur-sm text-white' : 'bg-slate-100 text-slate-600 dark:bg-zinc-800 dark:text-zinc-400'
        }`}>
            {categoryLabel(e.category)}
        </span>
    );
    // Inforaden — SAMMA som listans rader (plats → tid → pris → antal), fast
    // med dagen i tiden ("Idag 19:00") eftersom raderna saknar dagrubrik.
    const infoRow = (
        <EventInfoRow
            place={e.locationName || cityName}
            when={(e.days && e.lastTime ? spotRangeWhen(e.time, e.lastTime) : spotWhen(e.time)) || null}
            price={normalizePriceLabel(e.price)}
            attendees={e.attendees ?? 0}
        />
    );
    const onClick = (ev: React.MouseEvent) => {
        if (!isPlainClick(ev)) { seedMap(e); return; }
        ev.preventDefault();
        onToggle();
    };

    return (
        // shrink-0: raden är flex-barn i den maxHeight-kapade listan, och med
        // overflow-hidden är dess automatiska min-höjd 0 — utan shrink-0
        // klämde flexbox ihop ALLA rader i taket i stället för att scrolla
        // (och ResizeObservern mätte om taket från de hopklämda raderna, så
        // höjden spiralerade ner mot noll i städer med många rader).
        <div className={`relative shrink-0 rounded-2xl overflow-hidden transition-colors ${frame.box}`}>
            {/* <a href=/?event=> står kvar för crawl + cmd/ctrl-klick (kartan i
                ny flik) — vanligt klick fäller ut på plats, som listraderna. */}
            {hasImage ? (
                // Bildkort som listans rader (Josef 4/9: "bilden kommer ju inte
                // med"): omslagsbild kant till kant, titel + kategori på mörk
                // gradient, Skapat/Tipsat uppe till vänster, hjärtat uppe till
                // höger (utanför länken). Bilden växer utfälld — UTAN
                // animation, EventExpanded mäter sin höjd synkront.
                <>
                    <a href={`/?event=${encodeURIComponent(e.id)}`} onClick={onClick} className="block">
                        <div className="relative">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                                src={e.coverImage}
                                alt=""
                                loading="lazy"
                                onError={() => setImgFailed(true)}
                                className={`w-full object-cover ${expanded ? 'h-52' : 'h-28'}`}
                            />
                            {badge && <span className="absolute top-2 left-2 z-10 flex">{badge}</span>}
                            <div className="absolute inset-x-0 bottom-0 flex items-center gap-2 px-4 pb-2 pt-8 bg-gradient-to-t from-black/75 via-black/35 to-transparent">
                                <span className="text-lg leading-none shrink-0 drop-shadow text-white" aria-hidden>{gold ? <Star size={18} strokeWidth={2.4} className="text-[#fbbf24] fill-[#fbbf24]" /> : <EventSymbol emoji={spotEmoji(e)} category={e.category} ink="text" />}</span>
                                <h4 className="flex-1 min-w-0 font-black text-sm text-white truncate [text-shadow:0_1px_2px_rgba(0,0,0,0.8)]">{e.title}</h4>
                                {spanChip}
                                {catChip}
                            </div>
                        </div>
                        {!expanded && <div className="px-4 py-2">{infoRow}</div>}
                    </a>
                    {heartOverlay}
                </>
            ) : (
                <div className="flex items-stretch">
                    <a href={`/?event=${encodeURIComponent(e.id)}`} onClick={onClick} className="flex flex-1 min-w-0 items-start gap-3 pl-4 py-3">
                        <span aria-hidden className={`w-9 h-9 shrink-0 rounded-full flex items-center justify-center text-lg leading-none mt-0.5 ${frame.bubble}`}>
                            <EventSymbol emoji={spotEmoji(e)} category={e.category} />
                        </span>
                        <span className="min-w-0 flex-1">
                            <span className="flex items-center gap-2">
                                <span className="text-sm font-bold text-slate-900 dark:text-zinc-100 leading-snug truncate">
                                    {gold && <Star size={13} strokeWidth={2.6} aria-hidden className="inline-block mr-1 -mt-0.5 text-[#f59e0b] fill-[#fbbf24]" />}{e.title}
                                </span>
                                {spanChip}
                                {catChip}
                                {badge}
                            </span>
                            {!expanded && <span className="block mt-1">{infoRow}</span>}
                        </span>
                    </a>
                    {/* Hjärtat i radens högerkant — samma som listans bildlösa rader. */}
                    <button
                        type="button"
                        onClick={() => onToggleSave(e.id)}
                        aria-pressed={isSaved}
                        aria-label={isSaved ? 'Ta bort från sparade' : 'Spara eventet'}
                        title={likeCount ? `${likeCount} har gillat det här eventet` : (isSaved ? 'Sparat — finns under Sparade i din profil' : 'Spara eventet')}
                        className={`shrink-0 flex items-center gap-1 px-3.5 rounded-r-2xl transition-colors ${
                            isSaved ? 'text-rose-500' : 'text-slate-300 dark:text-zinc-600 hover:text-rose-400'
                        }`}
                    >
                        <Heart size={17} fill={isSaved ? 'currentColor' : 'none'} />
                        {likeCount ? (
                            <span className="text-[11px] font-black tabular-nums leading-none">{likeCount}</span>
                        ) : null}
                    </button>
                </div>
            )}
            {expanded && (
                <EventExpanded
                    e={toExpanded(e, cityName)}
                    dayLabel={e.days && e.lastTime ? spotRangeDayLabel(e.time, e.lastTime) : DAY_LABEL_FMT.format(new Date(e.time))}
                    onClose={onToggle}
                    onMapClick={() => seedMap(e)}
                    hosted={!!e.hosted}
                />
            )}
        </div>
    );
}

export default function CityVadkulSpotlight(props: Props) {
    const [rows, setRows] = useState<{ boosted: SpotRow[]; vadkul: SpotRow[] } | null>(null);
    const [expandedId, setExpandedId] = useState<string | null>(null);
    // Spara-hjärtan: samma nyckel och regler som listan (gilla kräver konto,
    // redan sparade får plockas bort utan).
    const { user } = useAuth();
    const [saved, setSaved] = useState<Set<string>>(new Set());
    const [authOpen, setAuthOpen] = useState(false);
    useEffect(() => {
        try {
            setSaved(new Set(JSON.parse(localStorage.getItem(SAVED_KEY) ?? '[]') as string[]));
        } catch { /* trasig post — börja med tom lista */ }
    }, []);
    const toggleSave = (id: string) => {
        if (!user && !saved.has(id)) { setAuthOpen(true); return; }
        // Gilla-räknaren (eventStats.likes) - samma siffra som vid hjärtat på
        // kartkortet; se toggleSave i DayFilteredList.
        recordEventLike(id, saved.has(id) ? -1 : 1);
        // Gillningen till kontot direkt så påminnelsejobbet ser den - se
        // toggleSave i DayFilteredList.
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
    // SCROLL-TAKET (Josef 6/9): fler än SPOTLIGHT_VISIBLE_ROWS rader → listan
    // kapas till de första radernas höjd (+ en skymt av nästa som scrollvink)
    // och scrollar inuti, så man kan bläddra igenom VADKUL-eventen innan
    // man går vidare till de andra. Höjden MÄTS (bildkort och kompakta rader
    // är olika höga) i en layout-effekt; taket lyfts medan ett event är
    // utfällt — panelen ska inte bläddras i en liten ruta.
    const listRef = useRef<HTMLDivElement>(null);
    const [capPx, setCapPx] = useState<number | null>(null);
    const rowCount = rows ? rows.boosted.length + rows.vadkul.length : 0;
    const capped = rowCount > SPOTLIGHT_VISIBLE_ROWS && expandedId === null;
    useLayoutEffect(() => {
        const el = listRef.current;
        if (!capped || !el) { setCapPx(null); return; }
        const kids = Array.from(el.children).slice(0, SPOTLIGHT_VISIBLE_ROWS + 1) as HTMLElement[];
        // offsetTop/offsetHeight, inte getBoundingClientRect: måttet får inte
        // bero på hur långt man scrollat inuti listan (#172, se spotlightCapPx).
        const measure = () => setCapPx(spotlightCapPx(kids.map(k => ({ top: k.offsetTop, height: k.offsetHeight }))));
        measure();
        if (typeof ResizeObserver === 'undefined') return;
        const ro = new ResizeObserver(measure);
        kids.forEach(k => ro.observe(k));
        return () => ro.disconnect();
    }, [capped, rows]);
    useEffect(() => {
        let active = true;
        fetchCityRows(props)
            .then(r => { if (active) setRows(r); })
            // Sektionen är ren bonus ovanpå den statiska sidan — ett hämtfel
            // ger inbjudningsbannern, aldrig ett brutet sidhuvud.
            .catch(() => { if (active) setRows({ boosted: [], vadkul: [] }); });
        return () => { active = false; };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // Gilla-siffrorna för spotlightens rader: raderna läses live ur linkEvents
    // och står utanför aggregatets bakade siffror (daglistan får sina därifrån
    // i stället) - EN klumpläsning för en handfull rader (getEventLikesBatch).
    // savedAtFetch = gillat-läget när siffrorna hämtades; egna tryck efteråt
    // justeras med samma formel som kartkortet (utils/likeCount).
    const [likesFetch, setLikesFetch] = useState<{ byId: Map<string, number>; savedAtFetch: Set<string> } | null>(null);
    const savedNowRef = useRef(saved);
    savedNowRef.current = saved;
    useEffect(() => {
        if (!rows) return;
        let active = true;
        const ids = [...rows.boosted, ...rows.vadkul].map(e => e.id);
        getEventLikesBatch(ids).then(byId => {
            if (active) setLikesFetch({ byId, savedAtFetch: new Set(savedNowRef.current) });
        });
        return () => { active = false; };
    }, [rows]);
    const rowLikes = (id: string) => likesFetch === null
        ? 0
        : displayedLikeCount(likesFetch.byId.get(id) ?? 0, likesFetch.savedAtFetch.has(id), saved.has(id));

    // Innan svaret landat: rendera ingenting (sidan är läsbar ändå, och en
    // skeleton här skulle knuffa listan för de flesta städer som saknar rader).
    if (!rows) return null;

    const { boosted, vadkul } = rows;
    if (boosted.length === 0 && vadkul.length === 0) {
        return (
            <div className="mt-4 flex items-center gap-3 rounded-2xl border border-dashed border-[#006AA7]/40 dark:border-sky-400/40 bg-sky-50/60 dark:bg-sky-950/20 px-4 py-3">
                <Rocket aria-hidden size={22} strokeWidth={2.2} className="shrink-0 text-[#006AA7] dark:text-sky-400" />
                <p className="flex-1 text-xs leading-snug font-medium text-slate-600 dark:text-zinc-400">
                    {/* Eventidé-vinkeln (Josef 7/9): exemplen ska låta som något
                        man kan bygga vidare på — inte privata hemmakvällar
                        ("middag, vinprovning" revs). */}
                    <strong className="text-slate-900 dark:text-zinc-100">Ditt event överst här.</strong>{' '}
                    Quizkväll, kurs, popup-marknad — testa din eventidé gratis, den visas först på den här sidan.
                </p>
                <Link href={props.createHref} className="shrink-0 rounded-full bg-[#006AA7] px-3.5 py-2 text-xs font-black text-white hover:bg-[#00598c] transition-colors">
                    Skapa event
                </Link>
            </div>
        );
    }

    const toggle = (id: string) => setExpandedId(prev => (prev === id ? null : id));
    return (
        <section className="mt-4">
            <div className="flex items-baseline justify-between gap-3">
                <h2 className="text-xs font-black tracking-widest text-[#006AA7] dark:text-sky-400 uppercase">
                    Skapade på VADKUL
                </h2>
                {/* Ingen vandrande gradient här (prövad och backad 22/9: "för
                    mycket"), den bor bara på navbarens kartlänk och Populära. */}
                <Link href={props.createHref} className="text-xs font-bold text-[#006AA7] dark:text-sky-400 hover:underline">
                    Skapa ditt →
                </Link>
            </div>
            <div
                ref={listRef}
                // INGEN overscroll-contain här (borttagen 20/9): den stoppade
                // scrollen död när listan nått sin botten, så sidan såg ut att
                // ta slut mitt i. Webbläsarens default (overscroll-behavior:
                // auto) låter scrollen gå vidare till sidan när listan är
                // slut — det är precis vad vi vill. Lägg inte tillbaka den.
                className={`mt-2 flex flex-col gap-2 ${capped ? 'overflow-y-auto pr-0.5 [scrollbar-width:thin]' : ''}`}
                style={capped && capPx !== null ? { maxHeight: capPx } : undefined}
            >
                {[...boosted, ...vadkul].map(e => (
                    <Row key={e.id} e={e} cityName={props.cityName} expanded={expandedId === e.id} onToggle={() => toggle(e.id)} isSaved={saved.has(e.id)} likeCount={rowLikes(e.id)} onToggleSave={toggleSave} />
                ))}
            </div>
            <p className="mt-1.5 text-[11px] font-medium text-slate-400 dark:text-zinc-500">
                {capped ? `${rowCount} event skapade på VADKUL — scrolla i listan. ` : 'Event skapade på VADKUL visas överst här — '}
                <Star size={11} strokeWidth={2.6} aria-hidden className="inline-block -mt-0.5 text-[#f59e0b] fill-[#fbbf24]" /> boostade syns allra mest, även på kartan.
            </p>
            {authOpen && (
                <AuthModal
                    open
                    reason="Logga in för att gilla event"
                    onClose={() => setAuthOpen(false)}
                />
            )}
        </section>
    );
}
