'use client';

import { useEffect, useRef, useState } from 'react';
import { ListFilter as FilterIcon } from 'lucide-react';
import type { LinkEvent } from '@/types';
import type { SearchPeekItem } from '@/utils/searchPeek';

interface SearchPeekButtonProps {
    /** Listans översta event med bild (utils/searchPeek), i listans ordning.
     *  Gärna några fler än som visas: en bild som inte laddar ersätts av nästa. */
    peek: SearchPeekItem<LinkEvent>[];
    /** Kartans filter är på → blå prick på filtersymbolen (6/10-receptet). */
    filterOn: boolean;
    onClick: () => void;
    /** Pillens bredd i px - sidan håller stadsplattan fri från den. */
    onWidthChange?: (px: number) => void;
}

/**
 * SÖKPILLEN UPPE TILL HÖGER (#310, ägarbeslut 1/12, Josef: "så man fattar
 * att det är både sök och filter ... kanske bara stå sök vänster om den
 * symbolen som är nu. minimalistisk" + "den ska alltid visa bilder eventen
 * som är under ... åt vänster i fyrkanter ... direkt på varandra" + "de
 * som har bilder. så när man klickar på sök alltså de som visas i listan").
 * Ersätter den runda 44px-filterknappen (7/10 kväll) med EN pill i samma
 * vita formspråk: [bildstapel] Sök [filtersymbol]. Hela pillen öppnar
 * sökarket som förut; den blå filterpricken sitter kvar på symbolen.
 *
 * Bildstapeln: små fyrkanter som överlappar, den första överst och längst
 * till vänster. Tre från sm, två på mobil (pillen får inte trycka undan
 * stadsplattan på en smal skärm). Bara event MED bild, i sökarkets
 * listordning - bildlösa rader hoppas över, och en bild som inte laddar
 * (skrapade adresser dör) ersätts av nästa i tur. Bilden är SAMMA adress som listan laddar när arket öppnas,
 * så den ligger i cachen när man trycker - riktigt lågupplösta miniatyrer
 * finns inte än (bucketen har bara originalen, det kräver ett pipelinesteg).
 */
/** Fyrkanter från sm; på mobil syns de två första. */
const MAX_SHOWN = 3;

export default function SearchPeekButton({ peek, filterOn, onClick, onWidthChange }: SearchPeekButtonProps) {
    const ref = useRef<HTMLButtonElement>(null);
    // Bilder som inte gick att ladda (skrapade adresser dör) → nästa i tur.
    const [failed, setFailed] = useState<ReadonlySet<string>>(() => new Set());
    const shown = peek.filter(p => !failed.has(p.img)).slice(0, MAX_SHOWN);

    useEffect(() => {
        const el = ref.current;
        if (!el || !onWidthChange) return;
        // offsetWidth = layoutbredden utan hover-skalningen (scale-105), så
        // stadsplattan inte flyttar sig när man håller musen över pillen.
        const report = () => onWidthChange(el.offsetWidth);
        report();
        const ro = new ResizeObserver(report);
        ro.observe(el);
        return () => ro.disconnect();
    }, [onWidthChange]);

    return (
        <button
            ref={ref}
            type="button"
            onClick={onClick}
            aria-label="Sök och filtrera event"
            title="Sök och filtrera event"
            className={`pointer-events-auto relative h-11 flex items-center gap-2 pr-3 bg-white/90 backdrop-blur-md rounded-full shadow-lg border border-white/50 hover:bg-white hover:scale-105 active:scale-95 transition duration-200 ${shown.length > 0 ? 'pl-2' : 'pl-3.5'}`}
        >
            {shown.length > 0 && (
                <span aria-hidden className="flex items-center">
                    {shown.map((p, i) => (
                        <span
                            key={p.evt.id}
                            className={`relative w-7 h-7 shrink-0 overflow-hidden rounded-[7px] ring-2 ring-white bg-slate-200 animate-in fade-in duration-300 ${i > 0 ? '-ml-3' : ''} ${i >= 2 ? 'hidden sm:block' : 'block'}`}
                            style={{ zIndex: shown.length - i }}
                        >
                            <img
                                src={p.img}
                                alt=""
                                width={28}
                                height={28}
                                decoding="async"
                                fetchPriority="low"
                                className="w-full h-full object-cover"
                                onError={() => setFailed(prev => new Set(prev).add(p.img))}
                            />
                        </span>
                    ))}
                </span>
            )}
            <span className="flex items-center gap-1 text-slate-700">
                <span className="text-[15px] font-bold leading-none">Sök</span>
                <span className="relative flex">
                    <FilterIcon size={18} />
                    {filterOn && (
                        <span className="absolute -top-1 -right-1 w-2 h-2 bg-[#006AA7] rounded-full border border-white" />
                    )}
                </span>
            </span>
        </button>
    );
}
