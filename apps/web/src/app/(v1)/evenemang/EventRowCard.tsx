'use client';

import EventSymbol from '@/components/ui/EventSymbol';
import Link from 'next/link';
import { useEffect, useRef, useState, type MouseEvent as ReactMouseEvent, type ReactNode } from 'react';
import { Heart, MapPin, Star, Ticket, Users } from 'lucide-react';

// EVENTRADEN PÅ STADSSIDORNA I LISTANS NYA STIL (#442, Josef 9/12: "detta är
// nya eventlist stilen. Så att vi kan uppdatera stadssidorna och
// arrangörssidorna till samma stil på event" och "Ja, bygg om dem"). Samma
// rad som listan under eventkortet på kartan (EventCard NearbyRow, #427/#438):
//   - ihopfälld: fyrkantig bild kant i kant till vänster i radens hela höjd
//     (symbolen i samma ruta när bild saknas, så raden aldrig byter form),
//     titeln med symbolen framför på två rader, inforaden med TIDEN FÖRST,
//     brickorna längst ner (status, Gratis, ×N ...) och hjärtat mitt i
//     höjdled;
//   - utfälld: bilden i 16:9 överst, samma titel, inforad och brickor under,
//     hjärtat på bilden. Utfällningen (EventExpanded) läggs under av
//     föräldern.
// Delas av daglistan (DayFilteredList: stads-, kategori- och arrangörs-
// sidorna) och spotlighten (CityVadkulSpotlight). Raden är en riktig länk
// (/?event=) i HTML:n - crawlbar, och cmd/ctrl-klick öppnar kartan i ny
// flik; föräldern fångar det vanliga klicket och fäller ut. Allt utom
// bildens laddning är deterministiskt vid SSR.

/** Omslagsbild som laddas när raden närmar sig (IntersectionObserver), fast
 *  storlek via className så inget hoppar; trasig länk rapporteras via
 *  onFailed (raden visar då symbolen i rutan).
 *
 *  FÖRHÄMTNING ~8 RADER FRAM (Josef 24/9: "de flesta scrollar och får vänta
 *  hela tiden"): IO:n tänder bilden 1200 px under skärmkanten. Inget
 *  `loading="lazy"` på <img>: IO:n ÄR latheten, och Safaris egen lazy väntade
 *  tills bilden nästan syntes och åt upp hela förhämtningen. */
const ROW_IMAGE_PREFETCH_MARGIN = '0px 0px 1200px 0px';
export function LazyRowImage({ src, className, onFailed }: {
    src: string; className?: string; onFailed?: () => void;
}) {
    const holderRef = useRef<HTMLSpanElement>(null);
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
        <span ref={holderRef} className={`block overflow-hidden bg-slate-200 dark:bg-zinc-800 ${className ?? ''}`}>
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
        </span>
    );
}

/** Gratis som bricka (#427): priset står då inte i inforaden. */
function FreeChip() {
    return (
        <span className="inline-flex items-center text-[10px] font-black uppercase tracking-wider px-2 py-px rounded-full whitespace-nowrap shrink-0 border border-emerald-500 text-emerald-700 dark:border-emerald-400 dark:text-emerald-300">
            Gratis
        </span>
    );
}

/** ×N på en grupprad: hur många tillfällen raden bär. */
export function DupCountChip({ count }: { count: number }) {
    return (
        <span className="shrink-0 px-1.5 py-0.5 rounded-full bg-slate-100 dark:bg-zinc-800 text-[10px] font-black text-slate-500 dark:text-zinc-400 tabular-nums" title={`${count} tillfällen`}>
            ×{count}
        </span>
    );
}

export interface EventRowCardProps {
    href: string;
    /** Radens klick: föräldern fäller ut vid ett vanligt klick (isPlainClick)
     *  och skriver kartans seed vid cmd/ctrl-klick. */
    onLinkClick: (ev: ReactMouseEvent<HTMLAnchorElement>) => void;
    expanded: boolean;
    coverImage?: string;
    emoji: string;
    category: string;
    title: string;
    /** Boostat event: guldstjärnan framför titeln i stället för symbolen. */
    star?: boolean;
    /** Tiden först i inforaden: "18:30" i daglistan (dagen står i rubriken),
     *  "Idag 18:30" i spotlighten. null = inget klockslag. */
    time: string | null;
    place: string;
    /** Normaliserad prisetikett. "Gratis" blir en bricka i stället. */
    price: string | null;
    attendees: number;
    /** Brickorna längst ner, före Gratis (status, ×N, Skapat ...). */
    chips?: ReactNode;
    saved: boolean;
    /** Gilla-siffran under hjärtat. 0 = bara hjärtat. */
    likeCount?: number;
    onToggleSave: () => void;
    /** BOKA i guld på provisionsraderna (Josef 10/9), bara ihopfälld: utfälld
     *  står BOKA i svarsraden. Ligger utanför radens länk. */
    book?: { href: string; onClick: () => void } | null;
}

/** Radens huvud: länken med bild, titel, inforad och brickor, plus hjärtat
 *  och BOKA. Föräldern äger ramen (<li>/<div> med overflow-hidden och
 *  rundade hörn) och lägger dubbletterna och utfällningen under. */
export default function EventRowCard({
    href, onLinkClick, expanded, coverImage, emoji, category, title, star = false,
    time, place, price, attendees, chips, saved, likeCount = 0, onToggleSave, book = null,
}: EventRowCardProps) {
    const [imgFailed, setImgFailed] = useState(false);
    const hasImage = !!coverImage && !imgFailed;
    const isFree = price === 'Gratis';
    const showBook = !!book && !expanded;
    const hasChips = !!chips || isFree || showBook;

    const textBlock = (
        <>
            <h4 className="font-black text-sm leading-snug text-slate-900 dark:text-white line-clamp-2 mb-0.5">
                <span aria-hidden className="mr-1.5">
                    {star
                        ? <Star size={14} strokeWidth={2.6} className="inline-block -mt-0.5 text-[#f59e0b] fill-[#fbbf24]" />
                        : <EventSymbol emoji={emoji} category={category} />}
                </span>
                {title}
            </h4>
            {/* TIDEN FÖRST (#370, #427): samma grå vikt som resten av raden,
                platsen är det enda som kortas när det blir trångt. */}
            <div className="flex items-center gap-x-2 text-[11px] font-bold text-slate-500 dark:text-zinc-400 overflow-hidden">
                {time && <span className="shrink-0 whitespace-nowrap">{time}</span>}
                {/* Platsen får alltid lite plats (en 375 px-telefon med pris
                    och "N kommer" tryckte annars ihop den till ingenting);
                    på mobil står bara siffran vid ikonen. */}
                <span className="inline-flex items-center gap-1 min-w-[4.5rem]">
                    <MapPin size={11} className="text-[#006AA7] dark:text-sky-400 shrink-0" />
                    <span className="truncate">{place}</span>
                </span>
                {price && !isFree && (
                    <span className="inline-flex items-center gap-1 shrink-0 whitespace-nowrap">
                        <Ticket size={11} className="text-[#006AA7] dark:text-sky-400" />
                        {price}
                    </span>
                )}
                {attendees > 0 && (
                    <span className="inline-flex items-center gap-1 shrink-0 whitespace-nowrap" title={`${attendees} kommer`}>
                        <Users size={11} className="text-[#006AA7] dark:text-sky-400" />
                        {attendees}<span className="hidden sm:inline"> kommer</span>
                    </span>
                )}
            </div>
            {/* Brickraden längst ner. Med BOKA (ihopfälld) får raden alltid
                plats och luft till höger, där BOKA står. */}
            {hasChips && (
                <div className={`mt-1.5 flex items-center gap-1.5 overflow-hidden ${showBook ? 'min-h-8 pr-[4.75rem]' : ''}`}>
                    {chips}
                    {isFree && <FreeChip />}
                </div>
            )}
        </>
    );

    const onImage = expanded && hasImage;
    // relative: hjärtat och BOKA placeras mot radens huvud, inte mot hela
    // ramen (dubbletterna och utfällningen ligger under i samma ram).
    return (
        <div className="relative">
            {onImage ? (
                <Link href={href} onClick={onLinkClick} aria-expanded={expanded} className="block hover:bg-slate-50/60 dark:hover:bg-zinc-800/40 transition-colors">
                    {/* Ingen höjdanimation: EventExpanded mäter panelens läge
                        synkront vid mount och behöver den slutliga höjden. */}
                    <LazyRowImage src={coverImage!} className="w-full aspect-[16/9]" onFailed={() => setImgFailed(true)} />
                    <div className="px-4 pt-2.5">{textBlock}</div>
                </Link>
            ) : (
                <Link
                    href={href}
                    onClick={onLinkClick}
                    aria-expanded={expanded}
                    className="flex items-stretch min-h-24 pr-12 hover:bg-slate-50/60 dark:hover:bg-zinc-800/40 transition-colors"
                >
                    {/* Bildrutan kant i kant: bilden, eller symbolen i samma
                        ruta när bild saknas eller inte laddar. */}
                    <span className="relative shrink-0 w-24 self-stretch">
                        {hasImage ? (
                            <LazyRowImage src={coverImage!} className="absolute inset-0" onFailed={() => setImgFailed(true)} />
                        ) : (
                            <span aria-hidden className="absolute inset-0 flex items-center justify-center bg-slate-100 dark:bg-zinc-800">
                                {star
                                    ? <Star size={30} strokeWidth={2.2} className="text-[#f59e0b] fill-[#fbbf24]" />
                                    : <EventSymbol emoji={emoji} category={category} size="30px" />}
                            </span>
                        )}
                    </span>
                    <div className="flex-1 min-w-0 py-2.5 pl-3">{textBlock}</div>
                </Link>
            )}
            {showBook && (
                <a
                    href={book!.href}
                    target="_blank"
                    rel="sponsored noopener noreferrer"
                    onClick={book!.onClick}
                    className="absolute bottom-2.5 right-12 z-10 inline-flex items-center justify-center h-8 px-3.5 rounded-full bg-gradient-to-r from-[#fbbf24] to-[#d97706] hover:from-[#fcd34d] hover:to-[#f59e0b] text-amber-950 text-[11px] font-black uppercase tracking-widest shadow-md shadow-amber-900/30 ring-1 ring-inset ring-white/40 active:scale-[0.97] transition-all"
                >
                    Boka
                </a>
            )}
            {/* Hjärtat: på bilden med mörk platta när raden är utfälld,
                annars mitt i höjdled i radens högerkant med gilla-siffran
                under. Utanför länken: knapp-i-länk är ogiltig HTML. */}
            <button
                type="button"
                onClick={onToggleSave}
                aria-pressed={saved}
                aria-label={saved ? 'Ta bort från sparade' : 'Spara eventet'}
                title={likeCount ? `${likeCount} har gillat det här eventet` : (saved ? 'Sparat - finns under Sparade i din profil' : 'Spara eventet')}
                className={onImage
                    ? `absolute top-2 right-2.5 z-10 flex items-center justify-center h-8 rounded-full bg-black/40 backdrop-blur-sm transition-colors ${likeCount ? 'px-2.5 gap-1' : 'w-8'} ${saved ? 'text-rose-500' : 'text-white hover:text-rose-300'}`
                    : `absolute right-1.5 top-1/2 -translate-y-1/2 z-10 w-9 py-1.5 flex flex-col items-center justify-center gap-0.5 rounded-full transition-colors ${saved ? 'text-rose-500' : 'text-slate-400 dark:text-zinc-500 hover:text-rose-400'}`}
            >
                <Heart size={16} fill={saved ? 'currentColor' : 'none'} />
                {likeCount ? (
                    <span className="text-[10px] font-black tabular-nums leading-none">{likeCount}</span>
                ) : null}
            </button>
        </div>
    );
}
