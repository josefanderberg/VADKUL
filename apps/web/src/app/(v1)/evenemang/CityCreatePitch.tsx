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
// erbjudanden (guldbricka med stjärna) och loggskylten (#232, #462). Ingen
// emoji här. Ingen Patreon här (ägarbeslut).
//
// Loggskylten är märkt Snart tills köpet är öppet (#330, spärren
// SKYLT_KOP_OPPET i utils/skyltKop): knappen är då en
// intresseanmälan till hej@vadkul.se. När #330 är ute byts den mot köpsidan.
//
// SNABBÖNSKAN under den översta rutan (22/9) är BORTTAGEN 20/11 (#266, Josef:
// "ta bort den önska event på stadssidorna"). Lägg inte tillbaka den.
//
// VARJE ERBJUDANDE ÄR EN EGEN KNAPP (#441, Josef 9/12: "göra stadssidan
// tydligare. kanske att ha allt som egna knappar"): korten är själva
// länkarna, med handlingen utskriven längst ner i varje kort - Skapa ett
// event (skapa-flödet), Boosta på kartan (boosten köps på eventet, vilket
// event som helst, 5/8) och skylten (intresseanmälan, köpsidan när #330 är
// öppen). Den fristående guldknappen "Skapa ett event i {stad}" under korten
// är därför borta: guldet sitter på skapa-kortets knapp. Den hopfällda raden
// överst bär samma tre som små knappar, så man kan gå direkt utan att fälla
// ut, och kontaktraden längst ner är en knapp i stället för en textlänk.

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
const SKYLT_PRICE = 'från 99 kr/månad';
/** Den hopfällda radens knappar är smala: priserna i kort form. */
const BOOST_PRICE_SHORT = '99 kr/v';
const SKYLT_PRICE_SHORT = 'från 99 kr';

function skyltInterestMailto(cityName: string): string {
    const subject = `Skylt på VADKUL i ${cityName}`;
    const body = 'Hej!\n\nVi vill gärna veta mer om skylten med vår logga på kartan.\n\nNamn (förening, företag eller ställe):\nVar skylten ska stå:\n';
    return `mailto:hej@vadkul.se?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

/** Knapparnas utseende: guld (skapa, sidans huvudhandling sedan #434),
 *  guldkontur (boosten) och dämpad (skylten, kontakten). */
const CTA = {
    gold: 'bg-gradient-to-br from-[#ffe9a3] via-[#f5c542] to-[#d99a12] text-[#2b1a02] ring-1 ring-inset ring-[#fff3c4]/60 shadow-[0_10px_24px_-10px_rgba(240,180,41,0.8)] group-hover:brightness-105',
    outline: 'bg-[#f0b429]/10 text-[#f5c542] ring-1 ring-inset ring-[#f0b429]/60 group-hover:bg-[#f0b429]/20',
    dim: 'bg-white/10 text-[#f5c542] ring-1 ring-inset ring-[#f0b429]/40 group-hover:bg-white/15',
} as const;

/** Knappen längst ner i ett erbjudandekort. Kortet är länken, så det här är
 *  bara utseendet (en knapp i en länk är ogiltig HTML). */
function CardCta({ tone, className = 'mt-4 self-start', children }: { tone: keyof typeof CTA; className?: string; children: ReactNode }) {
    return (
        <span className={`${className} inline-flex items-center gap-2 rounded-full px-4 py-2 text-[13px] font-black transition ${CTA[tone]}`}>
            {children}
        </span>
    );
}

/** Ett erbjudande som eget kort och egen knapp: hela kortet är tryckytan,
 *  med handlingen utskriven längst ner. Inre länkar (skapa, kartan) går via
 *  next/link, mejl och köpsidan som vanliga länkar. */
function OfferCard({ href, internal, className, children }: { href: string; internal?: boolean; className: string; children: ReactNode }) {
    const cls = `group flex flex-col rounded-2xl p-4 transition-all hover:-translate-y-0.5 active:scale-[0.99] outline-none focus-visible:ring-2 focus-visible:ring-[#f5c542] ${className}`;
    return internal
        ? <Link href={href} className={cls}>{children}</Link>
        : <a href={href} className={cls}>{children}</a>;
}

/** En av de tre små knapparna i den hopfällda raden: symbolen över namnet
 *  och priset. */
function MiniOffer({ href, internal, symbol, label, sub, gold }: {
    href: string; internal?: boolean; symbol: ReactNode; label: string; sub: string; gold?: boolean;
}) {
    const cls = `flex min-w-0 flex-col items-center gap-1 rounded-xl px-1.5 pt-2 pb-1.5 text-center transition-all hover:-translate-y-0.5 hover:brightness-110 active:scale-[0.98] outline-none focus-visible:ring-2 focus-visible:ring-[#f5c542] ${
        gold
            ? 'bg-gradient-to-br from-[#f0b429]/[0.2] to-[#f0b429]/[0.05] ring-1 ring-inset ring-[#f0b429]/55'
            : 'bg-white/[0.06] ring-1 ring-inset ring-white/15'
    }`;
    const inner = <>
        {symbol}
        <span className={`max-w-full truncate text-xs font-black leading-tight ${gold ? GOLD_TEXT : 'text-white'}`}>{label}</span>
        <span className="max-w-full truncate text-[10px] font-bold leading-tight text-sky-100/65">{sub}</span>
    </>;
    return internal
        ? <Link href={href} className={cls}>{inner}</Link>
        : <a href={href} className={cls}>{inner}</a>;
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
    /** Kartan över staden: boosten köps på eventet där (#441). */
    mapHref: string;
    /** Kollapsad rad överst (utan den: "Slut på listan?"-varianten längst ner). */
    collapsible?: boolean;
}

export default function CityCreatePitch({ cityName, createHref, mapHref, collapsible }: Props) {
    const [open, setOpen] = useState(!collapsible);
    const kopOppet = skyltKopSynlig();
    const skyltHref = kopOppet ? SKYLT_SIDA : skyltInterestMailto(cityName);

    if (collapsible && !open) {
        // Hopfälld: rubriken fäller ut, och de tre erbjudandena är egna små
        // knappar under den (#441) - man kan gå direkt utan att fälla ut.
        return (
            <div style={SURFACE} className={`mt-3 rounded-2xl px-4 pt-3 pb-3.5 ${DEPTH}`}>
                <button
                    type="button"
                    onClick={() => setOpen(true)}
                    aria-expanded={false}
                    className="group w-full flex items-center gap-3 text-left"
                >
                    <span className="flex-1 min-w-0 truncate text-sm font-black text-white">
                        Så syns du i <span className={GOLD_TEXT}>{cityName}</span>
                    </span>
                    <span className="shrink-0 flex items-center gap-1.5 text-[11px] font-bold text-sky-100/70 group-hover:text-white transition-colors">
                        Läs mer
                        <span aria-hidden className="w-7 h-7 rounded-full bg-white/10 ring-1 ring-inset ring-[#f0b429]/30 flex items-center justify-center text-[#f5c542] group-hover:bg-white/20 transition-colors">
                            <ChevronDown size={15} />
                        </span>
                    </span>
                </button>
                <div className="mt-2.5 grid grid-cols-3 gap-2">
                    <MiniOffer
                        href={createHref}
                        internal
                        symbol={<PitchBricka variant="bla" icon="party-popper" size={26} />}
                        label="Skapa event"
                        sub="Gratis"
                    />
                    <MiniOffer
                        href={mapHref}
                        internal
                        gold
                        symbol={<PitchBricka variant="guld" icon="martini" size={26} />}
                        label="Boosta"
                        sub={BOOST_PRICE_SHORT}
                    />
                    <MiniOffer
                        href={skyltHref}
                        symbol={<PitchLoggskylt size={26} />}
                        label="Din skylt"
                        sub={kopOppet ? SKYLT_PRICE_SHORT : 'Snart'}
                    />
                </div>
            </div>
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
                        aria-expanded
                        className="shrink-0 w-7 h-7 rounded-full bg-white/10 ring-1 ring-inset ring-[#f0b429]/30 hover:bg-white/20 flex items-center justify-center text-[#f5c542] transition-colors"
                    >
                        <ChevronUp size={15} aria-hidden />
                    </button>
                )}
            </div>
            <p className="mt-2 text-sm leading-relaxed text-sky-100/75 font-medium">
                Har du ett event, ett erbjudande eller en verksamhet i {cityName}? Välj hur du vill synas
                på kartan och på den här sidan.
            </p>

            {/* De två event-erbjudandena sida vid sida från sm, staplade på
                mobil. Boosten är den framlyfta (guldram och guldsken), skapa
                gratis är den dämpade, så att stegringen från gratis till
                betalt syns utan att texten behöver säga det. Varje kort är
                en egen knapp (#441); knapparna står längst ner i korten och
                linjerar därför i bredd med varandra. */}
            <div className="mt-5 grid gap-3 sm:grid-cols-2">
                <OfferCard
                    href={createHref}
                    internal
                    className="bg-white/[0.04] ring-1 ring-inset ring-white/10 hover:bg-white/[0.07]"
                >
                    <div className="flex gap-3.5">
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
                    <CardCta tone="gold">
                        Skapa ett event
                        <ArrowRight size={15} strokeWidth={3} aria-hidden className="transition-transform group-hover:translate-x-0.5" />
                    </CardCta>
                </OfferCard>
                <OfferCard
                    href={mapHref}
                    internal
                    className="relative bg-gradient-to-br from-[#f0b429]/[0.16] via-[#f0b429]/[0.06] to-transparent ring-1 ring-inset ring-[#f0b429]/55 shadow-[0_12px_32px_-14px_rgba(240,180,41,0.55)] hover:from-[#f0b429]/[0.22]"
                >
                    <div className="flex gap-3.5">
                        <PitchBricka variant="guld" icon="martini" size={46} className="shrink-0 mt-0.5" />
                        <div className="min-w-0">
                            <Tag tone="gold">Boost · {BOOST_PRICE}</Tag>
                            <h3 className={`mt-1.5 text-base font-black ${GOLD_TEXT}`}>Lyft event och erbjudanden</h3>
                            <p className="mt-1 text-[13px] font-medium leading-snug text-amber-50/80">
                                Afterwork, lunchdeal eller konsert: en guldbricka med stjärna som lyser på kartan
                                varje dag fram till eventet, och första plats här. Tryck på eventet på kartan
                                och välj Boosta.
                            </p>
                        </div>
                    </div>
                    <CardCta tone="outline">
                        Boosta på kartan
                        <ArrowRight size={15} strokeWidth={3} aria-hidden className="transition-transform group-hover:translate-x-0.5" />
                    </CardCta>
                </OfferCard>
            </div>

            {/* Loggskylten (#232, för alla verksamheter sedan #462): bred rad under eventen. Snart, med
                intresseanmälan, tills köpet är öppet (#330); sedan en länk
                till köpsidan, där man väljer sitt ställe på kartan. Hela
                raden är knappen (#441). */}
            <OfferCard
                href={skyltHref}
                className="mt-3 sm:flex-row sm:items-center sm:gap-3.5 bg-white/[0.04] ring-1 ring-inset ring-[#f0b429]/30 hover:bg-white/[0.07]"
            >
                <div className="flex gap-3.5 min-w-0 flex-1">
                    <PitchLoggskylt size={46} className="shrink-0 mt-1" />
                    <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                            {kopOppet ? <Tag tone="gold">{SKYLT_PRICE}</Tag> : <>
                                <Tag tone="gold">Snart</Tag>
                                <Tag tone="dim">{SKYLT_PRICE}</Tag>
                            </>}
                        </div>
                        <h3 className="mt-1.5 text-base font-black text-white">Din logga på kartan i {cityName}</h3>
                        <p className="mt-1 text-[13px] font-medium leading-snug text-sky-100/70">
                            För föreningar, företag och ställen: en skylt med din logga där du väljer, som syns
                            redan på avstånd, med din bild och hemsida när någon trycker.
                        </p>
                    </div>
                </div>
                <CardCta tone="dim" className="mt-4 self-start sm:mt-0 sm:self-center sm:shrink-0">
                    {kopOppet
                        ? <>Teckna skylten <ArrowRight size={14} strokeWidth={3} aria-hidden /></>
                        : <><Mail size={14} strokeWidth={2.5} aria-hidden /> Anmäl intresse</>}
                </CardCta>
            </OfferCard>

            {/* Kontakten: en egen knapp (#441), förut en textlänk i stycket. */}
            <div className="mt-5 flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5">
                <p className="text-sm font-black text-white">Kommun, förening eller många event?</p>
                <a
                    href="mailto:hej@vadkul.se"
                    className="inline-flex items-center gap-2 rounded-full bg-white/10 px-4 py-2 text-[13px] font-black text-white ring-1 ring-inset ring-white/25 hover:bg-white/15 transition-colors"
                >
                    <Mail size={14} strokeWidth={2.5} aria-hidden className="text-[#f5c542]" />
                    Skriv till oss
                </a>
            </div>
            <p className="mt-3 text-[11px] font-medium leading-relaxed text-sky-100/55">
                VADKUL fokuserar på det som händer nu: idag först, sedan veckan. Event längre fram
                fylls på när de närmar sig.
            </p>
        </section>
    );
}
