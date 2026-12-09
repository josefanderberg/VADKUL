'use client';

import { useState, type CSSProperties, type ReactNode } from 'react';
import Link from 'next/link';
import { ArrowRight, ChevronDown, ChevronUp, Mail } from 'lucide-react';
import { PitchBricka, PitchLoggskylt } from './PitchSymbols';
import { SKYLT_SIDA, skyltKopSynlig } from '@/utils/skyltKop';

// "Så syns du"-rutan: alla sätt för arrangörer och ställen att synas på
// VADKUL. Används TVÅ gånger på stadssidan (Josef 4/9: "i Stockholm tar det
// aslång tid att scrolla ner - man borde kunna fälla ut den där uppe med"):
//   - Överst, HOPFÄLLD till en smal rad som fälls ut på klick, så att nyttan
//     syns även i storstäder utan att trycka undan eventlistan.
//   - Längst ner, alltid utfälld: slutet av listan är en inbjudan, inte en
//     återvändsgränd.
//
// #434 (Josef 9/12 2026: "Den ser för dålig ut. Jag tänker vi kan presentera
// alla business möjligheter. Att man kan promota sin restaurang. Om man har
// event eller erbjudande. ... Kanske mer guld eller mörkare stil. Så den inte
// ser så dålig ut med emojis. ha egna symboler isf."): den blå rutan med
// trappan Syns bra/mer/mest och 📌/⭐ är ersatt av en mörk ruta med guld och
// tre erbjudanden, vart och ett med en egen symbol som är en kopia av det man
// får på kartan (PitchSymbols): skapa gratis (blå bricka), boosta event och
// erbjudanden (guldbricka med stjärna) och restaurangskylten (#232). Ingen
// emoji här. Ingen Patreon här (ägarbeslut).
//
// Restaurangskylten är märkt Snart tills köpet är öppet (#330, spärren
// SKYLT_KOP_OPPET i utils/skyltKop): knappen är då en
// intresseanmälan till hej@vadkul.se. När #330 är ute byts den mot köpsidan.
//
// SNABBÖNSKAN under den översta rutan (22/9) är BORTTAGEN 20/11 (#266, Josef:
// "ta bort den önska event på stadssidorna"). Lägg inte tillbaka den.

/** Rutans djup: mörk skugga under, guldkant och en ljus linje upptill. */
const DEPTH = 'ring-1 ring-inset ring-[#f0b429]/25 shadow-[0_18px_40px_-18px_rgba(2,8,23,0.85),inset_0_1px_0_rgba(255,233,163,0.14)]';
/** Mörk marinblå botten med ett svagt guldsken uppe till höger (inline: två
 *  bildlager i en Tailwind-klass är bräckligt). */
const SURFACE: CSSProperties = {
    backgroundImage: 'radial-gradient(120% 80% at 100% 0%, rgba(240,180,41,0.16), transparent 55%), linear-gradient(160deg, #0d2340 0%, #071629 55%, #040d1a 100%)',
};
/** Guldet: samma gradient som guldbrickan på kartan. */
const GOLD_TEXT = 'bg-gradient-to-r from-[#ffe9a3] via-[#f5c542] to-[#e0a21c] bg-clip-text text-transparent';

/** Priser: boosten speglar BOOST_TIERS i services/boostService, skylten #232. */
const BOOST_PRICE = '99 kr/vecka';
const SKYLT_PRICE = '99 kr/månad';

function skyltInterestMailto(cityName: string): string {
    const subject = `Restaurangskylt på VADKUL i ${cityName}`;
    const body = 'Hej!\n\nVi vill gärna veta mer om skylten med vår logga på kartan.\n\nStällets namn:\nAdress:\n';
    return `mailto:hej@vadkul.se?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

/** Tre symboler i rad för den hopfällda raden. */
function SymbolCluster() {
    return (
        <span aria-hidden className="shrink-0 flex items-end -space-x-2.5">
            <PitchBricka variant="bla" icon="party-popper" size={30} />
            <PitchBricka variant="guld" icon="martini" size={34} className="relative z-10" />
            <PitchLoggskylt size={30} />
        </span>
    );
}

/** Liten etikett ovanför ett erbjudandes rubrik. */
function Tag({ children, tone }: { children: ReactNode; tone: 'dim' | 'gold' }) {
    return (
        <span
            className={
                tone === 'gold'
                    ? 'inline-flex items-center rounded-full bg-gradient-to-r from-[#ffe9a3] to-[#f0b429] px-2 py-0.5 text-[10px] font-black uppercase tracking-wider text-[#3d2604]'
                    : 'inline-flex items-center rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-black uppercase tracking-wider text-sky-100/90'
            }
        >
            {children}
        </span>
    );
}

interface Props {
    cityName: string;
    /** Kartlänk med &skapa=1: platsval-först-flödet. */
    createHref: string;
    /** Kollapsad rad överst (utan den: "Slut på listan?"-varianten längst ner). */
    collapsible?: boolean;
}

export default function CityCreatePitch({ cityName, createHref, collapsible }: Props) {
    const [open, setOpen] = useState(!collapsible);
    const kopOppet = skyltKopSynlig();

    if (collapsible && !open) {
        return (
            <button
                type="button"
                onClick={() => setOpen(true)}
                style={SURFACE}
                className={`mt-3 w-full flex items-center gap-3.5 rounded-2xl px-4 py-3 text-left ${DEPTH} hover:-translate-y-0.5 hover:brightness-110 transition-all`}
            >
                <SymbolCluster />
                <span className="flex-1 min-w-0">
                    <span className="block text-sm font-black text-white">
                        Så syns du i <span className={GOLD_TEXT}>{cityName}</span>
                    </span>
                    <span className="block text-xs font-medium text-sky-100/70 truncate">
                        Event gratis, boost {BOOST_PRICE} och {kopOppet ? '' : 'snart '}din restaurang på kartan.
                    </span>
                </span>
                <span aria-hidden className="shrink-0 w-7 h-7 rounded-full bg-white/10 ring-1 ring-inset ring-[#f0b429]/30 flex items-center justify-center text-[#f5c542]">
                    <ChevronDown size={15} />
                </span>
            </button>
        );
    }

    return (
        <section style={SURFACE} className={`${collapsible ? 'mt-3' : 'mt-10'} rounded-3xl px-5 py-6 sm:px-6 text-white ${DEPTH}`}>
            <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                    <p className={`text-[11px] font-black uppercase tracking-[0.14em] ${GOLD_TEXT}`}>
                        För arrangörer, föreningar och ställen
                    </p>
                    <h2 className="mt-1 text-xl sm:text-2xl font-black tracking-tight">
                        {collapsible ? <>Så syns du i <span className={GOLD_TEXT}>{cityName}</span></> : 'Slut på listan? Skapa det som saknas.'}
                    </h2>
                </div>
                {collapsible && (
                    <button
                        type="button"
                        onClick={() => setOpen(false)}
                        aria-label="Fäll ihop"
                        className="shrink-0 w-7 h-7 rounded-full bg-white/10 ring-1 ring-inset ring-[#f0b429]/30 hover:bg-white/20 flex items-center justify-center text-[#f5c542] transition-colors"
                    >
                        <ChevronUp size={15} aria-hidden />
                    </button>
                )}
            </div>
            <p className="mt-2 text-sm leading-relaxed text-sky-100/75 font-medium">
                Har du ett event, ett erbjudande eller en restaurang i {cityName}? Så här syns du på
                kartan och på den här sidan.
            </p>

            {/* De två event-erbjudandena sida vid sida från sm, staplade på
                mobil. Boosten är den framlyfta (guldram och guldsken), skapa
                gratis är den dämpade, så att stegringen från gratis till
                betalt syns utan att texten behöver säga det. */}
            <div className="mt-5 grid gap-3 sm:grid-cols-2">
                <div className="flex gap-3.5 rounded-2xl bg-white/[0.04] ring-1 ring-inset ring-white/10 p-4">
                    <PitchBricka variant="bla" icon="party-popper" size={46} className="shrink-0 mt-0.5" />
                    <div className="min-w-0">
                        <Tag tone="dim">Gratis</Tag>
                        <h3 className="mt-1.5 text-base font-black text-white">Skapa ett event</h3>
                        {/* Exemplen ska vara riktiga event man ORDNAR för andra
                            (Josef 22/9: ingen lägger upp "plugga ihop"). */}
                        <p className="mt-1 text-[13px] font-medium leading-snug text-sky-100/70">
                            Quizkväll, loppis, prova-på-kurs eller klubbkväll. Det får en egen bricka som
                            ligger uppe på kartan hela tiden och hamnar överst här.
                        </p>
                    </div>
                </div>
                <div className="relative flex gap-3.5 rounded-2xl bg-gradient-to-br from-[#f0b429]/[0.16] via-[#f0b429]/[0.06] to-transparent ring-1 ring-inset ring-[#f0b429]/55 p-4 shadow-[0_12px_32px_-14px_rgba(240,180,41,0.55)]">
                    <PitchBricka variant="guld" icon="martini" size={46} className="shrink-0 mt-0.5" />
                    <div className="min-w-0">
                        <Tag tone="gold">Boost · {BOOST_PRICE}</Tag>
                        <h3 className={`mt-1.5 text-base font-black ${GOLD_TEXT}`}>Lyft event och erbjudanden</h3>
                        <p className="mt-1 text-[13px] font-medium leading-snug text-amber-50/80">
                            Afterwork, lunchdeal eller konsert: en guldbricka med stjärna som lyser på kartan
                            varje dag fram till eventet, och första plats här. Köps direkt på eventet.
                        </p>
                    </div>
                </div>
            </div>

            {/* Restaurangskylten (#232): bred rad under eventen. Snart, med
                intresseanmälan, tills köpet är öppet (#330); sedan en länk
                till köpsidan, där man väljer sitt ställe på kartan. */}
            <div className="mt-3 flex flex-col sm:flex-row sm:items-center gap-3.5 rounded-2xl bg-white/[0.04] ring-1 ring-inset ring-[#f0b429]/30 p-4">
                <div className="flex gap-3.5 min-w-0 flex-1">
                    <PitchLoggskylt size={46} className="shrink-0 mt-1" />
                    <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                            {kopOppet ? <Tag tone="gold">{SKYLT_PRICE}</Tag> : <>
                                <Tag tone="gold">Snart</Tag>
                                <Tag tone="dim">{SKYLT_PRICE}</Tag>
                            </>}
                        </div>
                        <h3 className="mt-1.5 text-base font-black text-white">Din restaurang eller ditt kafé på kartan</h3>
                        <p className="mt-1 text-[13px] font-medium leading-snug text-sky-100/70">
                            En större skylt med din logga som syns redan på avstånd, din egen bild när man
                            trycker och rätt adress även när kartdatan är gammal.
                        </p>
                    </div>
                </div>
                <a
                    href={kopOppet ? SKYLT_SIDA : skyltInterestMailto(cityName)}
                    className="shrink-0 self-start sm:self-center inline-flex items-center gap-2 rounded-full bg-white/10 px-4 py-2 text-xs font-black text-[#f5c542] ring-1 ring-inset ring-[#f0b429]/45 hover:bg-white/15 transition-colors"
                >
                    {kopOppet
                        ? <>Teckna skylten <ArrowRight size={14} strokeWidth={3} aria-hidden /></>
                        : <><Mail size={14} strokeWidth={2.5} aria-hidden /> Anmäl intresse</>}
                </a>
            </div>

            {/* Huvudknappen: guld med mörk text (#434, "mer guld"). Ersätter den
                mörkblå knappen från 22/9, som gjorde sig osynlig mot den mörka
                botten. Vänsterställd och bara så bred som texten, även på mobil
                (full bredd prövades och backades 22/9). */}
            <Link
                href={createHref}
                className="group mt-5 inline-flex items-center gap-2 rounded-full bg-gradient-to-br from-[#ffe9a3] via-[#f5c542] to-[#d99a12] px-6 py-3 text-sm font-black text-[#2b1a02] ring-1 ring-inset ring-[#fff3c4]/60 shadow-[0_10px_24px_-10px_rgba(240,180,41,0.8)] hover:brightness-105 transition"
            >
                Skapa ett event i {cityName}
                <ArrowRight size={17} strokeWidth={3} aria-hidden className="transition-transform group-hover:translate-x-0.5" />
            </Link>
            <p className="mt-4 text-[11px] font-medium leading-relaxed text-sky-100/55">
                Kommun, förening eller många event? Skriv till{' '}
                <a href="mailto:hej@vadkul.se" className="font-bold text-sky-100/80 underline decoration-[#f0b429]/50 underline-offset-2 hover:text-white">
                    hej@vadkul.se
                </a>
                . VADKUL fokuserar på det som händer nu: idag först, sedan veckan. Event längre fram
                fylls på när de närmar sig.
            </p>
        </section>
    );
}
