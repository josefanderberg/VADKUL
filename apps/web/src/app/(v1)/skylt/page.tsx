import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { ArrowRight } from 'lucide-react';
import { HUS_FARG_FORST, husPrisKr, provhusHref, SKYLT_KOP_NIVAER, SKYLT_NIVA_INFO, SKYLT_NIVAER } from '@vadkul/kontrakt';
import { PitchBricka, PitchLoggskylt } from '../evenemang/PitchSymbols';
import TopNav from '../evenemang/TopNav';
import { Spelhus } from './Spelhus';
import { GAMLA_ADRESSER } from './gamlaAdresser';

export const metadata: Metadata = {
    title: 'Syns på kartan: hus, skylt och boost',
    description: 'Tre sätt att synas på VADKUL-kartan: ett eget hus med dina erbjudanden, en skylt med din logga eller en boost av ditt event. Från 99 kr.',
    alternates: { canonical: '/skylt' },
    // Köpet finns bara på webben: ingen Hämta-appen-rad.
    itunes: null,
};

const kr = (n: number) => `${n.toLocaleString('sv-SE')} kr`;
const LANK = 'font-bold text-[#a8730a] dark:text-amber-400 underline underline-offset-2';

/**
 * Kartan bakom föremålen (#499): stadssidans färdiga kartbild av Växjö, en fil
 * för alla tre korten. `mitt` är punkten i bilden (1260 x 636) som föremålet
 * står på, vald så att varken skyltar eller ortsnamnet hamnar bakom.
 */
const KARTBILD = { src: '/kartbilder/vaxjo.webp', skala: 900 / 1260 };
function Kartbotten({ mitt: [x, y] }: { mitt: [number, number] }) {
    const { src, skala } = KARTBILD;
    return (
        <div
            className="absolute bg-cover"
            style={{
                backgroundImage: `url(${src})`, width: 1260 * skala, height: 636 * skala,
                left: `calc(50% - ${Math.round(x * skala)}px)`, top: `calc(50% - ${Math.round(y * skala)}px)`,
            }}
        />
    );
}

/** Ett köp: bilden som den ser ut på kartan, vad man får, priset och knappen. */
function Val({ bild, mitt, namn, passar, text, priser, not, knapp, href }: {
    bild: ReactNode; mitt: [number, number]; namn: string; passar: string; text: ReactNode; priser: [string, string][]; not: string; knapp: string; href: string;
}) {
    return (
        <section className="flex flex-col overflow-hidden rounded-3xl bg-white dark:bg-zinc-900 ring-1 ring-slate-200 dark:ring-zinc-800">
            <div className="relative flex h-40 items-center justify-center overflow-hidden bg-[#93c46c]" aria-hidden>
                <Kartbotten mitt={mitt} />
                <div className="relative">{bild}</div>
            </div>
            <div className="flex flex-1 flex-col px-5 pt-4 pb-5">
                <h2 className="text-lg font-black tracking-tight text-slate-900 dark:text-white">{namn}</h2>
                <p className="text-xs font-bold text-slate-500 dark:text-zinc-400">{passar}</p>
                <p className="mt-2 text-sm font-medium leading-relaxed text-slate-600 dark:text-zinc-300">{text}</p>
                <dl className="mt-4 flex flex-col gap-1">
                    {priser.map(([vad, pris]) => (
                        <div key={vad} className="flex items-baseline justify-between gap-3">
                            <dt className="text-sm font-bold text-slate-600 dark:text-zinc-300">{vad}</dt>
                            <dd className="text-base font-black text-slate-900 dark:text-white whitespace-nowrap">{pris}</dd>
                        </div>
                    ))}
                </dl>
                <p className="mt-2 text-xs font-medium text-slate-500 dark:text-zinc-400">{not}</p>
                <div className="flex-1" />
                <a href={href} className="mt-4 inline-flex items-center justify-center gap-2 rounded-full bg-[#c98a0c] px-5 py-3 text-sm font-black text-white hover:bg-[#b57b08] transition-colors">
                    {knapp} <ArrowRight size={15} strokeWidth={3} aria-hidden />
                </a>
            </div>
        </section>
    );
}

/**
 * Allt man kan köpa på VADKUL (#492, Josef 30/12 2026: "en bättre köp. där man
 * kan köpa allt från hus till skylt och boost"). Statisk och ritad av servern.
 * Varje köp har en egen sida under /skylt. Priserna kommer ur kontraktet;
 * boostens speglar BOOST_TIERS (services/boostService).
 */
export default function KopSida() {
    return (
        <main className="min-h-screen bg-slate-50 dark:bg-zinc-950 text-slate-800 dark:text-zinc-200">
            {/* Äldre adresser skickas vidare innan något hinner ritas. */}
            <script dangerouslySetInnerHTML={{ __html: GAMLA_ADRESSER }} />
            <TopNav ctaLabel="Till kartan" ctaHref="/" />
            <div className="max-w-5xl mx-auto px-5 pt-8 pb-14">
                <h1 className="text-2xl sm:text-[2rem] font-black leading-tight tracking-tight text-slate-900 dark:text-white">Syns på kartan</h1>
                <p className="mt-2 max-w-xl text-sm font-medium leading-relaxed text-slate-600 dark:text-zinc-300">
                    Tre sätt att nå dem som letar efter något att göra. Välj det som passar dig.
                </p>
                <div className="mt-6 grid max-w-[26rem] gap-4 md:max-w-none md:grid-cols-3">
                    <Val
                        bild={<Spelhus farg={HUS_FARG_FORST} className="h-24" />}
                        mitt={[640, 170]} namn="Hus" passar="För dig som säljer något"
                        text={<>Ett eget hus på kartan med upp till sex erbjudanden som leder till din sida. <a href={provhusHref()} className={LANK}>Se ett exempel</a></>}
                        priser={SKYLT_NIVAER.map(n => [SKYLT_NIVA_INFO[n].namn, `${kr(husPrisKr(n, 'manad'))}/mån`])}
                        not="Du betalar en månad eller ett år åt gången. Inget förnyas."
                        knapp="Köp ett hus" href="/skylt/hus"
                    />
                    <Val
                        bild={<PitchLoggskylt size={92} />}
                        mitt={[960, 330]} namn="Skylt" passar="För dig som vill synas jämt"
                        text="En skylt med din logga, där du väljer. Den går till din hemsida, och du bestämmer hur långt ut den syns."
                        priser={SKYLT_KOP_NIVAER.map(n => [SKYLT_NIVA_INFO[n].namn, `${kr(SKYLT_NIVA_INFO[n].prisKr)}/mån`])}
                        not="Säg upp när du vill."
                        knapp="Köp en skylt" href="/skylt/kop"
                    />
                    <Val
                        bild={<PitchBricka variant="guld" icon="party-popper" size={92} />}
                        mitt={[217, 400]} namn="Boost" passar="För dig som har ett event"
                        text="Eventet får en guldbricka med stjärna och syns på kartan varje dag i en vecka."
                        priser={[['En vecka', '99 kr']]}
                        not="Du betalar en gång. Inget förnyas."
                        knapp="Boosta ett event" href="/skylt/boost"
                    />
                </div>
                <p className="mt-6 text-sm font-medium text-slate-600 dark:text-zinc-300">
                    Har du redan köpt? <a href="/skylt/min" className={LANK}>Ändra ditt hus eller din skylt</a>
                </p>
                <p className="mt-2 text-sm font-medium text-slate-600 dark:text-zinc-300">
                    Att lägga upp ett event är gratis. <a href="/?skapa=1" className={LANK}>Skapa ett event</a>
                </p>
                <p className="mt-2 text-xs font-medium text-slate-500 dark:text-zinc-400">
                    Hus och skyltar märks som annons. Frågor? <a href="mailto:hej@vadkul.se" className={LANK}>hej@vadkul.se</a>
                </p>
                <p className="mt-2 text-[11px] font-medium text-slate-500 dark:text-zinc-400">
                    Karta: © <a href="https://www.openstreetmap.org/copyright" className="underline">OpenStreetMap</a> © CARTO © OpenMapTiles.org
                </p>
            </div>
        </main>
    );
}
