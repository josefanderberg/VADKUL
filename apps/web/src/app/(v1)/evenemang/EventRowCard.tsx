'use client';

import Link from 'next/link';
import { useEffect, useRef, useState, type MouseEvent as ReactMouseEvent, type ReactNode } from 'react';
import { Heart } from 'lucide-react';
import { EventRowSquare, EventRowText, FreeChip } from '@/components/EventListRow';

export { DupCountChip } from '@/components/EventListRow';

// EVENTRADEN PÅ STADSSIDORNA I LISTANS NYA STIL (#442, Josef 9/12: "detta är
// nya eventlist stilen. Så att vi kan uppdatera stadssidorna och
// arrangörssidorna till samma stil på event" och "Ja, bygg om dem"). Samma
// rad som listan under eventkortet på kartan (EventCard NearbyRow, #427/#438):
//   - ihopfälld: fyrkantig bild kant i kant till vänster i radens hela höjd
//     (symbolen i samma ruta när bild saknas, så raden aldrig byter form),
//     titeln med symbolen framför (tre rader sedan #451), TIDEN FÖRST,
//     brickorna längst ner (status, Gratis, ×N ...) och hjärtat mitt i
//     höjdled;
//   - utfälld: bilden i 16:9 överst, samma titel, inforad och brickor under,
//     hjärtat på bilden. Utfällningen (EventExpanded) läggs under av
//     föräldern.
// SAMMA RAD SOM ALLA LISTOR (#451, ägarbeslut 11/12, Josef: "alla listor med
// event kan egentligen se likadana ut när de ändå är så lika nu"): bildrutan
// och texten är components/EventListRow, samma som kartans listor - bilden
// 144 px (#448), titeln på upp till tre rader och infon på två ("18:30 ·
// Plats", sedan pris och kommer).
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
    
    // Brickraden längst ner. Med BOKA (ihopfälld) får raden alltid plats och
    // luft till höger, där BOKA står.
    const textBlock = (
        <EventRowText
            title={title}
            emoji={emoji}
            category={category}
            star={star}
            time={time}
            where={place || null}
            price={price}
            attendees={attendees}
            chips={chips || isFree ? <>{chips}{isFree && <FreeChip />}</> : null}
            alwaysChips={showBook}
            chipsClassName={showBook ? 'min-h-8 pr-[4.75rem]' : ''}
        />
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
                    className="flex items-stretch min-h-36 pr-12 hover:bg-slate-50/60 dark:hover:bg-zinc-800/40 transition-colors"
                >
                    {/* Bildrutan kant i kant: bilden, eller symbolen i samma
                        ruta när bild saknas eller inte laddar. */}
                    <EventRowSquare
                        image={hasImage ? <LazyRowImage src={coverImage!} className="absolute inset-0" onFailed={() => setImgFailed(true)} /> : null}
                        emoji={emoji}
                        category={category}
                        star={star}
                    />
                    <div className="flex-1 min-w-0 py-2.5 pl-3 self-center">{textBlock}</div>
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
