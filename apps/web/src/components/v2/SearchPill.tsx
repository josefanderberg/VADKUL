'use client';

import { useEffect, useRef } from 'react';
import { ListFilter as FilterIcon } from 'lucide-react';

interface SearchPillProps {
    /** Kartans filter är på → blå prick på filtersymbolen (6/10-receptet). */
    filterOn: boolean;
    onClick: () => void;
    /** Pillens bredd i px - sidan håller stadsplattan fri från den. */
    onWidthChange?: (px: number) => void;
}

/**
 * SÖKPILLEN UPPE TILL HÖGER (#310, ägarbeslut 1/12, Josef: "så man fattar
 * att det är både sök och filter ... kanske bara stå sök vänster om den
 * symbolen som är nu. minimalistisk"). Ersätter den runda 44px-filterknappen
 * (7/10 kväll) med EN vit pill i samma formspråk: "Sök" + filtersymbolen.
 * Hela pillen öppnar sökarket som förut; den blå filterpricken sitter kvar
 * på symbolen.
 *
 * BILDSTAPELN ÄR RIVEN (samma kväll, Josef: "ta bort de 3 bilderna som står
 * jämte sök. vi behöver inte ha några 3 bilder som ändras där"): små
 * fyrkanter med listans översta eventbilder stod till vänster om "Sök" några
 * timmar 1/12. Lägg inte tillbaka dem.
 */
export default function SearchPill({ filterOn, onClick, onWidthChange }: SearchPillProps) {
    const ref = useRef<HTMLButtonElement>(null);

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
            className="pointer-events-auto relative h-11 flex items-center gap-1 pl-3.5 pr-3 text-slate-700 bg-white/90 backdrop-blur-md rounded-full shadow-lg border border-white/50 hover:bg-white hover:scale-105 active:scale-95 transition duration-200"
        >
            <span className="text-[15px] font-bold leading-none">Sök</span>
            <span className="relative flex">
                <FilterIcon size={18} />
                {filterOn && (
                    <span className="absolute -top-1 -right-1 w-2 h-2 bg-[#006AA7] rounded-full border border-white" />
                )}
            </span>
        </button>
    );
}
