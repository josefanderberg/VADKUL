'use client';

import EventSymbol from '@/components/ui/EventSymbol';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import type { CityHit } from './SearchResults';
import type { CityPoint } from '@/utils/cityPoints';
import { BRICKA_DARK_BG, sourceGradientCss } from './v2MapBricka';
import { THEMEPARK_LAND_COLOR_NEAR } from './v2MapBaseStyles';
import {
    CITY_CARD_IMG_H, CITY_CARD_IMG_W, cityCardBackdrop, cityCardCountText, pickCityCardBricks,
} from '@/utils/citySearchCard';

/** Halva textrutan i mitten (stadsnamnet + raderna under) som brickorna
 *  håller sig utanför. */
const TEXT_HALF_W = 104;
const TEXT_HALF_H = 46;

/**
 * STADSSKÄRMEN I SÖKET (#370, Josef 8/12: "om man söker en stad. så bara en
 * stad kommer upp. Då ska det dyka upp en liten skärm med en standardbild på
 * kartan över den staden. med lite event. Det ska stå stadsnamnet i mitten,
 * så kanske folk fattar att man sökt klart tidigare. det kan väl hoppa upp
 * som i introt").
 *
 * Ersätter stadsraden när söket ger EN stad. Bakgrunden är stadssidans
 * förrenderade kartbild i sin egen skala (ingen kartmotor), brickorna är några
 * av veckans event i staden, och namnet poppar fram med startskärmens pop
 * (welcome-plopp). Hela skärmen är en knapp: trycket flyger kartan dit, som
 * stadsraden gjorde. Orter utan stadssida har ingen bild och får kartans
 * landfärg som botten.
 *
 * Bilden ritas i sin naturliga storlek och centreras (inte object-cover):
 * brickornas px räknas från mitten i bildens skala, så en skalad bild hade
 * flyttat dem från sina gator.
 */
export default function CitySearchCard({ hit, onPick }: { hit: CityHit; onPick: (city: CityPoint) => void }) {
    const { city, weekCount, matchText, sample } = hit;
    const backdrop = useMemo(() => cityCardBackdrop(city), [city]);

    const ref = useRef<HTMLButtonElement>(null);
    const [size, setSize] = useState<{ w: number; h: number } | null>(null);
    useEffect(() => {
        const el = ref.current;
        if (!el) return;
        const read = () => setSize({ w: el.clientWidth, h: el.clientHeight });
        read();
        if (typeof ResizeObserver === 'undefined') return;
        const ro = new ResizeObserver(read);
        ro.observe(el);
        return () => ro.disconnect();
    }, []);

    const bricks = useMemo(() => {
        if (!size || !sample?.length) return [];
        return pickCityCardBricks(sample, backdrop, {
            halfW: size.w / 2,
            halfH: size.h / 2,
            textHalfW: TEXT_HALF_W,
            textHalfH: TEXT_HALF_H,
        });
    }, [size, sample, backdrop]);

    return (
        <div className="px-3 md:px-5 pt-2 pb-3 border-b border-border">
            <button
                ref={ref}
                type="button"
                onClick={() => onPick(city)}
                aria-label={`Hoppa till ${city.name} på kartan`}
                className="welcome-row group relative block w-full max-w-[630px] mx-auto h-44 rounded-2xl overflow-hidden border border-slate-200 dark:border-zinc-700 shadow-md active:scale-[0.985] transition-transform"
                style={{ backgroundColor: THEMEPARK_LAND_COLOR_NEAR }}
            >
                {backdrop.src && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                        src={backdrop.src}
                        alt=""
                        aria-hidden
                        width={CITY_CARD_IMG_W}
                        height={CITY_CARD_IMG_H}
                        decoding="async"
                        className="absolute left-1/2 top-1/2 max-w-none -translate-x-1/2 -translate-y-1/2 select-none pointer-events-none"
                        style={{ width: CITY_CARD_IMG_W, height: CITY_CARD_IMG_H }}
                    />
                )}
                {/* Mörkare bakom texten, tunnare mot kanterna - som
                    startskärmens duk, så namnet går att läsa på vilken karta
                    som helst. */}
                <span
                    aria-hidden
                    className="absolute inset-0"
                    style={{ background: 'radial-gradient(ellipse 70% 85% at 50% 50%, rgba(15,23,42,0.62) 0%, rgba(15,23,42,0.34) 55%, rgba(15,23,42,0.08) 100%)' }}
                />
                {bricks.map((b, i) => (
                    <span
                        key={b.id}
                        aria-hidden
                        className="absolute w-0 h-0"
                        style={{ left: `calc(50% + ${b.dx}px)`, top: `calc(50% + ${b.dy}px)` }}
                    >
                        {/* Samma nål-droppe som stadssidans kartbild
                            (CityMapHeroMarkers). */}
                        <span
                            className="hero-bricka block w-[32px] h-[32px] rounded-full rounded-br-none border-[1.5px] border-white/30 shadow-md"
                            style={{
                                background: b.hex ? sourceGradientCss(b.hex) : BRICKA_DARK_BG,
                                transform: 'translate(-50%, -92%) rotate(45deg)',
                                animationDelay: `${300 + i * 60}ms`,
                            }}
                        >
                            <span className="flex items-center justify-center w-full h-full -rotate-45 text-[19px] leading-none text-white">
                                <EventSymbol emoji={b.emoji} ink="text" size="19px" />
                            </span>
                        </span>
                    </span>
                ))}
                <span className="absolute inset-0 flex flex-col items-center justify-center gap-1 px-4 text-center text-white">
                    <span
                        className="welcome-row welcome-row-big max-w-full truncate text-3xl font-black leading-tight [text-shadow:0_2px_10px_rgba(15,23,42,0.75)]"
                        style={{ '--d': '140ms' } as React.CSSProperties}
                    >
                        {city.name}
                    </span>
                    <span
                        className="welcome-row max-w-full truncate text-xs font-bold text-white/95 [text-shadow:0_1px_4px_rgba(15,23,42,0.9)]"
                        style={{ '--d': '300ms' } as React.CSSProperties}
                    >
                        {cityCardCountText(weekCount, matchText)}
                    </span>
                    <span
                        className="welcome-row mt-1.5 inline-flex items-center gap-1 rounded-full bg-[#FECC02] px-3 py-1 text-[11px] font-black uppercase tracking-wider text-slate-900 shadow"
                        style={{ '--d': '440ms' } as React.CSSProperties}
                    >
                        Hoppa dit
                        <ArrowRight size={13} strokeWidth={3} className="transition-transform group-hover:translate-x-0.5" aria-hidden />
                    </span>
                </span>
            </button>
        </div>
    );
}
