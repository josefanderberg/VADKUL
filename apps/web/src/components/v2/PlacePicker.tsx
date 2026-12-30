'use client';

import type { ReactNode } from 'react';
import { Plus, Signpost } from 'lucide-react';
import EventSymbol from '@/components/ui/EventSymbol';
import { DOM_BRICKA_BODY_PX, USER_EVENT_HEX, WISH_DOT_HEX, sourceGradientCss } from './v2MapBricka';

interface PlacePickerProps {
    /** Vad som placeras: ett event (grön bricka med plus), en önskan
     *  (lila bricka med önskans symbol) eller en egen plats på kartan (#462). */
    tone: 'event' | 'wish' | 'skylt';
    /** Frågan i rutan under brickan. */
    title: string;
    /** Står på platsen i stället för brickan: ens eget hus, skylt eller bild (#506). */
    symbol?: ReactNode;
    /** Under frågan: förslaget att ta stället som redan står här (#508). */
    forslag?: ReactNode;
    onConfirm: () => void;
    onCancel: () => void;
}

/** Köpsidans blå (#504, ägarbeslut: inget guld där man skapar sin skylt). */
const SKYLT_HEX = '#006AA7';

/** Brickans spets står så här långt under kroppens mitt (kvadrat vriden 45°). */
const TIP_BELOW_CENTER = (DOM_BRICKA_BODY_PX * Math.SQRT2) / 2;

/**
 * PLATSVALET I SKAPA-FLÖDET (#375, Josef 8/12 2026: "inte den nålen som
 * dyker upp det kan bli en bricka som skapas i mitten bara. som kanske
 * snurrar" och "att det är tydligt var man väljer"). En bricka snurrar in i
 * kartans mitt och står sedan still med spetsen på platsen; kartan
 * panoreras under den. Rutan under frågar var det händer och bär Välj här
 * och Avbryt.
 *
 * ETT utseende för alla tre vägarna in: plusset, djuplänken (?skapa / ?onska)
 * och formulärets "Ändra plats på kartan". Förr hade de var sin: plusknappen
 * som föll till mitten och blev en bock, och en 📍-emoji i de två andra.
 *
 * Brickan är samma droppe som kartans egna (v2MapBricka), i färgen eventet
 * får när det skapats: grön för event, lila för en önskan.
 */
export default function PlacePicker({ tone, title, symbol, forslag, onConfirm, onCancel }: PlacePickerProps) {
    const hex = tone === 'wish' ? WISH_DOT_HEX : tone === 'skylt' ? SKYLT_HEX : USER_EVENT_HEX;
    const s = DOM_BRICKA_BODY_PX;
    return (
        <>
            {/* Brickan: omslaget är noll stort och står i skärmens mitt, så
                spetsen pekar exakt på platsen som väljs. Snurren ligger på ett
                eget element - droppens egen transform (vridningen) får inte
                röras av animationen. */}
            <div aria-hidden className="pointer-events-none fixed left-1/2 top-1/2 z-[1190] h-0 w-0">
                <span className="place-point absolute left-0 top-0 block h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full" style={{ color: hex }} />
                {symbol ? (
                    <div className="absolute left-0 top-0 -translate-x-1/2 -translate-y-full"><div className="place-bricka">{symbol}</div></div>
                ) : <span
                    className="place-bricka absolute block"
                    style={{ left: -s / 2, top: -(TIP_BELOW_CENTER * 2), width: s, height: TIP_BELOW_CENTER * 2 }}
                >
                    <span
                        className="absolute left-1/2 top-1/2 block rounded-full border-2 border-white/80 shadow-lg"
                        style={{
                            width: s,
                            height: s,
                            borderBottomRightRadius: 0,
                            background: sourceGradientCss(hex),
                            transform: 'translate(-50%, -50%) rotate(45deg)',
                        }}
                    >
                        <span className="flex h-full w-full items-center justify-center text-white" style={{ transform: 'rotate(-45deg)' }}>
                            {tone === 'wish'
                                ? <EventSymbol emoji="✨" ink="text" size="24px" />
                                : tone === 'skylt'
                                    ? <Signpost size={22} strokeWidth={2.5} />
                                    : <Plus size={24} strokeWidth={3} />}
                        </span>
                    </span>
                </span>}
            </div>
            {/* Rutan PRECIS UNDER spetsen (Josef 6/9 om förra nålen: "passar
                bättre precis under den") - i botten krockade den med
                dagväljaren. */}
            <div className="fixed inset-x-0 top-[calc(50%+18px)] z-[1190] flex justify-center px-4 pointer-events-none">
                <div className="pointer-events-auto flex flex-col items-center gap-2.5 rounded-3xl bg-white/95 backdrop-blur-md shadow-xl border border-white/50 px-5 py-3.5 max-w-sm">
                    <div className="text-center">
                        <p className="text-sm font-black text-slate-800">{title}</p>
                        <p className="mt-0.5 text-xs font-medium text-slate-500">{symbol ? 'Flytta kartan tills symbolen står rätt.' : 'Flytta kartan tills brickans spets står rätt.'}</p>
                        {forslag}
                    </div>
                    <div className="flex items-center gap-2">
                        <button
                            type="button"
                            onClick={onConfirm}
                            className={`relative px-6 py-2 rounded-full text-white text-sm font-black transition-colors ${tone === 'wish' ? 'bg-violet-600 hover:bg-violet-500' : tone === 'skylt' ? 'bg-[#006AA7] hover:bg-[#00588a]' : 'bg-green-600 hover:bg-green-500'}`}
                        >
                            <span className="absolute inset-0 rounded-full animate-recall-pulse pointer-events-none" />
                            Välj här
                        </button>
                        <button
                            type="button"
                            onClick={onCancel}
                            className="px-3 py-2 rounded-full text-slate-500 text-sm font-semibold hover:bg-slate-100 transition-colors"
                        >
                            Avbryt
                        </button>
                    </div>
                </div>
            </div>
        </>
    );
}
