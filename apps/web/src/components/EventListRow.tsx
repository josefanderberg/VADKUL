'use client';

import EventSymbol from '@/components/ui/EventSymbol';
import { MapPin, Star, Ticket, Users } from 'lucide-react';
import type { ReactNode } from 'react';

// EN RAD FÖR ALLA EVENTLISTOR (#451, ägarbeslut 11/12, Josef: "alla listor
// med event kan egentligen se likadana ut när de ändå är så lika nu. Känns
// som det bästa alternativet, för bilder säljer ändå bra"). Listan under
// eventkortet, sökarket och listvyn (EventCard NearbyRow), multieventlistan
// (EventCardGroupList) och stads-, kategori- och arrangörssidorna
// (EventRowCard) ritar alla raden med de här två delarna:
//   - EventRowSquare: bilden 144 px i fyrkant kant i kant till vänster i
//     radens hela höjd (#448: "fylla mer grafiskt även om raderna i listan
//     blir högre"), symbolen i samma ruta när bild saknas;
//   - EventRowText: titeln med symbolen framför på upp till TRE rader, infon
//     på TVÅ rader - "19:00 · Plats" (eller arrangören i söket och
//     multieventlistan) och sedan avstånd, pris och kommer - och brickraden
//     längst ner.
// Varje lista behåller sitt eget beteende (utfällning, val, länk, hjärta,
// BOKA); bara utseendet är gemensamt. Ändras raden här ändras den överallt,
// och appens ListRad/ValjarRad ska följa.

/** Bildrutans sida och radens minsta höjd i px (Tailwinds w-36/min-h-36). */
export const EVENT_ROW_PX = 144;
/** Indrag för det som står under radens text (dubbletternas lista):
 *  bildrutan plus avståndet till texten (gap-3). */
export const EVENT_ROW_TEXT_INSET = 'pl-[156px]';
/** Bandet mellan två rader (#370): 8 px i hela bredden, inte över första. */
export const EVENT_ROW_BAND = '!border-t-8 !border-slate-200 dark:!border-zinc-950';

/** Bildrutan. `image` är listans egen bild (den äger laddning och fel);
 *  null = symbolen i rutan. `overlay` = stjärnorna i hörnet. */
export function EventRowSquare({ image, emoji, category, star = false, overlay, symbolBg, onDark = false }: {
    image: ReactNode | null;
    emoji: string;
    category?: string | null;
    /** Boostat utan bild: guldstjärnan i rutan i stället för symbolen. */
    star?: boolean;
    overlay?: ReactNode;
    /** Rutans bakgrund bakom symbolen (VADKUL-värdade är gröna). */
    symbolBg?: string;
    /** Raden är mörk (vald rad i multieventlistan): symbolen i vitt. */
    onDark?: boolean;
}) {
    return (
        <span className="relative shrink-0 w-36 self-stretch overflow-hidden">
            {image ?? (
                <span aria-hidden className={`absolute inset-0 flex items-center justify-center ${symbolBg ?? 'bg-slate-100 dark:bg-zinc-800'}`}>
                    {star
                        ? <Star size={36} strokeWidth={2.2} className="text-[#f59e0b] fill-[#fbbf24]" />
                        : <EventSymbol emoji={emoji} category={category} size="36px" ink={onDark ? 'text' : 'kategori'} />}
                </span>
            )}
            {overlay}
        </span>
    );
}

/** Gratis som ramad bricka (#427) - priset står då inte i inforaden. */
export function FreeChip() {
    return (
        <span className="inline-flex items-center text-[10px] font-black uppercase tracking-wider px-2 py-px rounded-full whitespace-nowrap shrink-0 border border-emerald-500 text-emerald-700 dark:border-emerald-400 dark:text-emerald-300">
            Gratis
        </span>
    );
}

/** VADKUL-värdat event. */
export function VadkulChip() {
    return (
        <span className="inline-flex items-center text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full whitespace-nowrap shrink-0 bg-emerald-500 text-white">
            VADKUL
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

/** "Har varit" som grå bricka (multieventlistans passerade rader). */
export function PastChip() {
    return (
        <span className="inline-flex items-center text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full whitespace-nowrap shrink-0 bg-slate-300 text-slate-700">
            Har varit
        </span>
    );
}

/** Radens text: titel, två inforader och brickraden. */
export function EventRowText({
    title, emoji, category, star = false, time, where, distance = null, price = null, attendees = 0,
    chips, chipsClassName = '', alwaysChips = false, onDark = false,
}: {
    title: ReactNode;
    emoji: string;
    category?: string | null;
    /** Boostat: guldstjärnan framför titeln i stället för symbolen. */
    star?: boolean;
    /** Tiden först ("19:00", "Imorgon 19:00"); null = inget klockslag. */
    time: string | null;
    /** Efter tiden: platsen, eller arrangören (söket #400, multieventlistan
     *  #227). Det enda som kortas på första raden. */
    where: string | null;
    distance?: string | null;
    /** Normaliserad prisetikett. "Gratis" står inte här - lägg FreeChip i
     *  brickraden. */
    price?: string | null;
    attendees?: number;
    /** Brickraden längst ner (status, Gratis, VADKUL, ×N ...). */
    chips?: ReactNode;
    chipsClassName?: string;
    /** Rita brickraden även utan brickor (plats åt BOKA på stadssidorna). */
    alwaysChips?: boolean;
    /** Vald rad i multieventlistan: vit text på blått. */
    onDark?: boolean;
}) {
    const muted = onDark ? 'text-white/80' : 'text-slate-500 dark:text-zinc-400';
    const dot = onDark ? 'text-white/50' : 'text-slate-300 dark:text-zinc-600';
    const icon = onDark ? 'text-white/80' : 'text-[#006AA7] dark:text-sky-400';
    const showPrice = !!price && price !== 'Gratis';
    const hasLine2 = !!distance || showPrice || attendees > 0;
    return (
        <>
            <h4 className={`font-black text-sm leading-snug line-clamp-3 mb-0.5 ${onDark ? 'text-white' : 'text-black dark:text-white'}`}>
                <span aria-hidden className="mr-1.5">
                    {star
                        ? <Star size={14} strokeWidth={2.6} className="inline-block -mt-0.5 text-[#f59e0b] fill-[#fbbf24]" />
                        : <EventSymbol emoji={emoji} category={category} ink={onDark ? 'text' : 'kategori'} />}
                </span>
                {title}
            </h4>
            <div className={`text-[11px] font-bold ${muted}`}>
                {/* NÄR OCH VAR: tiden först (#370), sedan platsen eller
                    arrangören - det enda som kortas. */}
                {(time || where) && (
                    <div className="flex items-center gap-x-1.5 overflow-hidden">
                        {time && <span className="shrink-0 whitespace-nowrap tabular-nums">{time}</span>}
                        {time && where && <span aria-hidden className={`shrink-0 ${dot}`}>·</span>}
                        {where && <span className="truncate min-w-0">{where}</span>}
                    </div>
                )}
                {/* Avstånd, pris och kommer - bryts hellre än klipps. */}
                {hasLine2 && (
                    <div className="mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
                        {distance && (
                            <span className="inline-flex items-center gap-1 whitespace-nowrap">
                                <MapPin size={11} className={icon} />
                                {distance}
                            </span>
                        )}
                        {showPrice && (
                            <span className="inline-flex items-center gap-1 whitespace-nowrap">
                                <Ticket size={11} className={icon} />
                                {price}
                            </span>
                        )}
                        {attendees > 0 && (
                            <span className="inline-flex items-center gap-1 whitespace-nowrap">
                                <Users size={11} className={icon} />
                                {attendees} kommer
                            </span>
                        )}
                    </div>
                )}
            </div>
            {(chips || alwaysChips) && (
                <div className={`mt-1.5 flex items-center gap-1.5 overflow-hidden ${chipsClassName}`}>
                    {chips}
                </div>
            )}
        </>
    );
}
