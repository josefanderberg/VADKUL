import type { CSSProperties, ReactNode } from 'react';
import Link from 'next/link';
import { ArrowRight, Mail } from 'lucide-react';
import { HUS_FARG_FORST, HUS_KOP_SIDA, husPrisKr, SKYLT_KOP_SIDA, SKYLT_PRIS_KR_MANAD, SKYLT_SIDA } from '@vadkul/kontrakt';
import { Spelhus } from '../skylt/Spelhus';
import { PitchBricka, PitchLoggskylt } from './PitchSymbols';

// "Så syns du"-rutan: portalen från stadssidan till allt man kan köpa (#492,
// Josef 30/12: "Då kan vi ju göra så man kommer in på den marknadssidan ...
// göra det till en bättre portal"). Används TVÅ gånger på stadssidan:
//   - Överst (collapsible): rubriken leder till köpsidan (/skylt), och under
//     den fyra knappar direkt till skapa, hus, skylt och boost.
//   - Längst ner, i full storlek: slutet av listan är en inbjudan.
// Den översta fälldes förut ut på plats; nu är köpsidan den utfällda.
//
// #434 (Josef 9/12 2026): mörk ruta med guld, egna symboler som är kopior av
// det man får på kartan. Ingen emoji här. Ingen Patreon här (ägarbeslut).
// #441: varje erbjudande är en egen knapp.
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

/** Ett erbjudande som eget kort och egen knapp: hela kortet är tryckytan,
 *  med handlingen utskriven längst ner. Inre länkar (skapa, kartan) går via
 *  next/link, mejl och köpsidan som vanliga länkar. */
function OfferCard({ href, internal, className, children }: { href: string; internal?: boolean; className: string; children: ReactNode }) {
    const cls = `group flex flex-col rounded-2xl p-4 transition-all hover:-translate-y-0.5 active:scale-[0.99] outline-none focus-visible:ring-2 focus-visible:ring-[#f5c542] ${className}`;
    return internal
        ? <Link href={href} className={cls}>{children}</Link>
        : <a href={href} className={cls}>{children}</a>;
}

/** En av de fyra små knapparna i den hopfällda raden: symbolen över namnet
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

/** Boosten speglar BOOST_TIERS i services/boostService, resten kommer ur kontraktet. */
const HUS_PRIS = `från ${husPrisKr('gatan', 'manad')} kr`;
const SKYLT_PRIS = `från ${SKYLT_PRIS_KR_MANAD} kr`;
const BOOST_SIDA = `${SKYLT_SIDA}/boost`;

interface Props {
    cityName: string;
    /** Kartlänk med &skapa=1: platsval-först-flödet. */
    createHref: string;
    /** Smal rad överst (utan den: "Slut på listan?"-varianten längst ner). */
    collapsible?: boolean;
}

export default function CityCreatePitch({ cityName, createHref, collapsible }: Props) {
    if (collapsible) {
        return (
            <div style={SURFACE} className={`mt-3 rounded-2xl px-4 pt-3 pb-3.5 ${DEPTH}`}>
                <Link href={SKYLT_SIDA} className="group flex w-full items-center gap-3 rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-[#f5c542]">
                    <span className="flex-1 min-w-0 truncate text-sm font-black text-white">
                        Så syns du i <span className={GOLD_TEXT}>{cityName}</span>
                    </span>
                    <span className="shrink-0 inline-flex items-center gap-1 text-[11px] font-bold text-[#f5c542] group-hover:text-[#ffe9a3] transition-colors">
                        Se allt <ArrowRight size={13} strokeWidth={3} aria-hidden className="transition-transform group-hover:translate-x-0.5" />
                    </span>
                </Link>
                <div className="mt-2.5 grid grid-cols-4 gap-1.5 sm:gap-2">
                    <MiniOffer href={createHref} internal symbol={<PitchBricka variant="bla" icon="party-popper" size={28} />} label="Event" sub="Gratis" />
                    <MiniOffer href={HUS_KOP_SIDA} internal gold symbol={<Spelhus farg={HUS_FARG_FORST} className="h-7" />} label="Hus" sub={HUS_PRIS} />
                    <MiniOffer href={SKYLT_KOP_SIDA} internal symbol={<PitchLoggskylt size={28} />} label="Skylt" sub={SKYLT_PRIS} />
                    <MiniOffer href={BOOST_SIDA} internal symbol={<PitchBricka variant="guld" icon="martini" size={28} />} label="Boost" sub="99 kr" />
                </div>
            </div>
        );
    }

    return (
        <section style={SURFACE} className={`mt-10 rounded-3xl px-5 py-6 sm:px-6 text-white ${DEPTH}`}>
            <h2 className="text-xl sm:text-2xl font-black tracking-tight">Syns i <span className={GOLD_TEXT}>{cityName}</span></h2>
            <p className="mt-2 text-sm leading-relaxed text-sky-100/75 font-medium">
                Har du ett event, något att sälja eller en verksamhet? Välj hur du vill synas på kartan.
            </p>
            <div className="mt-5 grid gap-3 sm:grid-cols-2">
                <Erbjudande
                    href={createHref} symbol={<PitchBricka variant="bla" icon="party-popper" size={46} />}
                    namn="Skapa ett event" pris="Gratis"
                    text="Quizkväll, loppis eller prova-på-kurs. Det får en egen bricka på kartan och hamnar överst här."
                />
                <Erbjudande
                    href={HUS_KOP_SIDA} guld symbol={<Spelhus farg={HUS_FARG_FORST} className="h-11 w-12" />}
                    namn="Eget hus" pris={HUS_PRIS}
                    text="Ett hus på kartan med dina erbjudanden, ett i taget, som leder till din sida."
                />
                <Erbjudande
                    href={SKYLT_KOP_SIDA} symbol={<PitchLoggskylt size={46} />}
                    namn="Din skylt" pris={`${SKYLT_PRIS}/mån`}
                    text="Din logga på kartan, där du väljer. Den syns redan på avstånd."
                />
                <Erbjudande
                    href={BOOST_SIDA} symbol={<PitchBricka variant="guld" icon="martini" size={46} />}
                    namn="Boosta ett event" pris="99 kr/vecka"
                    text="En guldbricka med stjärna som syns varje dag, och första plats här."
                />
            </div>
            <div className="mt-5 flex flex-wrap items-center gap-3">
                <Link href={SKYLT_SIDA} className="group inline-flex items-center gap-2 rounded-full bg-gradient-to-br from-[#ffe9a3] via-[#f5c542] to-[#d99a12] px-5 py-2.5 text-[13px] font-black text-[#2b1a02] hover:brightness-105">
                    Jämför allt <ArrowRight size={15} strokeWidth={3} aria-hidden className="transition-transform group-hover:translate-x-0.5" />
                </Link>
                <a href="mailto:hej@vadkul.se" className="inline-flex items-center gap-2 rounded-full bg-white/10 px-4 py-2.5 text-[13px] font-black text-white ring-1 ring-inset ring-white/25 hover:bg-white/15 transition-colors">
                    <Mail size={14} strokeWidth={2.5} aria-hidden className="text-[#f5c542]" /> Skriv till oss
                </a>
            </div>
        </section>
    );
}

/** Ett erbjudande i den stora rutan. */
function Erbjudande({ href, symbol, namn, pris, text, guld }: {
    href: string; symbol: ReactNode; namn: string; pris: string; text: string; guld?: boolean;
}) {
    return (
        <OfferCard
            href={href} internal
            className={guld
                ? 'bg-gradient-to-br from-[#f0b429]/[0.16] via-[#f0b429]/[0.06] to-transparent ring-1 ring-inset ring-[#f0b429]/55 hover:from-[#f0b429]/[0.22]'
                : 'bg-white/[0.04] ring-1 ring-inset ring-white/10 hover:bg-white/[0.07]'}
        >
            <span className="flex gap-3.5">
                <span className="shrink-0 mt-0.5 w-12 flex justify-center">{symbol}</span>
                <span className="min-w-0">
                    <span className="flex flex-wrap items-baseline justify-between gap-x-3">
                        <span className="text-base font-black text-white">{namn}</span>
                        <span className="text-[13px] font-black text-[#f5c542]">{pris}</span>
                    </span>
                    <span className="mt-1 block text-[13px] font-medium leading-snug text-sky-100/70">{text}</span>
                </span>
            </span>
        </OfferCard>
    );
}
