'use client';

/**
 * Delarna som köpet och Min skylt (#466) delar på /skylt: utseendet (en
 * accentfärg, samma kort överallt), nivåkorten och förhandsvisningen.
 */
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { ImageUp } from 'lucide-react';
import { HUS_PAKET, HUS_PAKET_NYCKLAR, husPrisKr, type HusPaket } from '@vadkul/kontrakt';
import { SKYLT_KOP_NIVAER, SKYLT_NIVA_INFO, SKYLT_NIVAER, type SkyltKopNiva, type SkyltNiva, type SkyltTyp } from '@/utils/skyltKop';
import { ritaLoggskyltCanvas } from '@/components/v2/v2MapLoggskyltar';

// En accentfärg och samma kort överallt. Blått, aldrig guld (#504, ägarbeslut).
export const ACCENT_BUTTON = 'inline-flex items-center justify-center gap-2 rounded-full bg-[#006AA7] px-6 py-3 text-sm font-black text-white shadow-sm hover:bg-[#00588a] transition-colors disabled:opacity-60 disabled:cursor-wait';
export const QUIET_BUTTON = 'inline-flex items-center justify-center gap-2 rounded-full bg-slate-100 dark:bg-zinc-800 px-5 py-2.5 text-sm font-black text-slate-800 dark:text-zinc-100 hover:bg-slate-200 dark:hover:bg-zinc-700 transition-colors disabled:opacity-60 disabled:cursor-wait';
export const LINK = 'font-bold text-[#006AA7] dark:text-sky-300 underline underline-offset-2';
export const FIELD = 'mt-1 w-full rounded-xl border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-3 py-2.5 text-sm font-medium text-slate-900 dark:text-white placeholder:text-slate-400 focus:border-[#006AA7] focus:outline-none focus:ring-2 focus:ring-[#006AA7]/25';
export const LABEL = 'block text-xs font-bold text-slate-600 dark:text-zinc-300';
export const H2 = 'text-lg font-black tracking-tight text-slate-900 dark:text-white';
export const BODY = 'text-sm font-medium leading-relaxed text-slate-600 dark:text-zinc-300';
export const SMALL = 'text-xs font-medium leading-relaxed text-slate-500 dark:text-zinc-400';

/** Ett valt kort: silverblått, som ringarna i nivåvalet (#503, #504). */
export const VALT_KORT = 'bg-sky-50/70 dark:bg-sky-400/10 ring-2 ring-[#5f8fb0]';

/** Fyruddig stjärna, samma form som kartans glitter (v2MapGlitter). */
const STJARNA = 'M12 0 C12.9 7.6 16.4 11.1 24 12 C16.4 12.9 12.9 16.4 12 24 C11.1 16.4 7.6 12.9 0 12 C7.6 11.1 11.1 7.6 12 0 Z';
/** Glittret på den yttersta ringen: vinkel i grader, storlek och fördröjning. */
const GLITTER = [[-52, 11, 0], [150, 7, 0.9], [38, 6, 1.7]] as const;

/**
 * Ringarna i nivåkortet: hur långt ut skylten syns. Silver och blått som
 * tonar till vitt i mitten (#503, ägarbeslut: inget gult, vit mitt). Den valda nivån har ringar som
 * flyter in mot mitten och glitter på kanten (.rackvidd i globals.css).
 */
export function Rackvidd({ niva, vald }: { niva: SkyltNiva; vald: boolean }) {
    const id = useId();
    // Hela Sverige (#498) har en fjärde ring utanför de tre.
    const ringar = niva === 'landet' ? [27, 20.5, 14, 7.5] : [20.5, 14, 7.5];
    const fyllda = SKYLT_NIVAER.indexOf(niva) + 1;
    const yttersta = ringar[ringar.length - fyllda];
    return (
        <svg width="60" height="60" viewBox="-30 -30 60 60" aria-hidden className="shrink-0 overflow-visible">
            <defs>
                <radialGradient id={`${id}yta`} gradientUnits="userSpaceOnUse" cx="0" cy="0" r={yttersta}>
                    <stop offset="0.2" stopColor="#ffffff" />
                    <stop offset="0.65" stopColor={vald ? '#a9d0e6' : '#dde5ec'} stopOpacity="0.85" />
                    <stop offset="1" stopColor={vald ? '#3f8dba' : '#a9bac8'} stopOpacity="0.8" />
                </radialGradient>
                <linearGradient id={`${id}silver`} x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0" stopColor="#f4f8fb" />
                    <stop offset="0.3" stopColor="#8ea2b3" />
                    <stop offset="0.52" stopColor="#dbe5ec" />
                    <stop offset="0.78" stopColor="#7f95a8" />
                    <stop offset="1" stopColor="#e9f0f5" />
                </linearGradient>
            </defs>
            <circle r={yttersta} fill={`url(#${id}yta)`} />
            {ringar.map((r, i) => (ringar.length - i <= fyllda
                ? <circle key={r} r={r} fill="none" stroke={`url(#${id}silver)`} strokeWidth={r === yttersta ? 2 : 1.25} />
                : <circle key={r} r={r} fill="none" stroke="#cbd5e1" strokeWidth="1.25" strokeDasharray="2 2.5" />))}
            {vald && [0, 1.5].map(vänta => (
                <circle key={vänta} r={yttersta} fill="none" stroke="#ffffff" strokeWidth="1.5" className="rackvidd-flode" style={{ animationDelay: `${vänta}s` }} />
            ))}
            <circle r="3" fill="#ffffff" stroke={vald ? '#1f6f9f' : '#8ea2b3'} strokeWidth="1.5" />
            {vald && GLITTER.slice(0, fyllda === 1 ? 1 : 3).map(([grader, storlek, vänta]) => {
                const v = grader * Math.PI / 180;
                return (
                    <g key={grader} transform={`translate(${(Math.cos(v) * yttersta).toFixed(2)} ${(Math.sin(v) * yttersta).toFixed(2)}) scale(${storlek / 24}) translate(-12 -12)`}>
                        <path d={STJARNA} fill="#ffffff" stroke="#5f8fb0" strokeWidth="1.6" className="rackvidd-glitter" style={{ animationDelay: `${vänta}s` }} />
                    </g>
                );
            })}
        </svg>
    );
}

/** De tre nivåerna som valbara kort (#465). */
export function NivaVal({ valt, onVal }: { valt: SkyltKopNiva | null; onVal?: (n: SkyltKopNiva) => void }) {
    return (
        <div role="radiogroup" aria-label="Välj nivå" className="grid gap-2.5 sm:grid-cols-3">
            {SKYLT_KOP_NIVAER.map(n => {
                const info = SKYLT_NIVA_INFO[n];
                const vald = valt === n;
                return (
                    <button
                        key={n}
                        type="button"
                        role="radio"
                        aria-checked={vald}
                        disabled={!onVal}
                        onClick={() => onVal?.(n)}
                        className={`flex sm:flex-col items-center sm:items-start gap-3 rounded-2xl px-4 py-3.5 text-left transition ${vald
                            ? VALT_KORT
                            : 'bg-white dark:bg-zinc-900 ring-1 ring-slate-200 dark:ring-zinc-800 hover:ring-slate-300 dark:hover:ring-zinc-600'} disabled:cursor-default`}
                    >
                        <Rackvidd niva={n} vald={vald} />
                        <span className="min-w-0">
                            <span className="flex items-baseline gap-2">
                                <span className="text-sm font-black text-slate-900 dark:text-white">{info.namn}</span>
                                <span className="text-sm font-black text-[#006AA7] dark:text-sky-300">{info.prisKr} kr<span className="text-xs font-bold text-slate-500 dark:text-zinc-400">/mån</span></span>
                            </span>
                            <span className="mt-0.5 block text-xs font-medium leading-snug text-slate-500 dark:text-zinc-400">{info.syns}</span>
                        </span>
                    </button>
                );
            })}
        </div>
    );
}

/** Hur tidigt huset syns (#498). Priset gäller paketet man valt. */
export function HusNivaVal({ valt, paket, onVal }: { valt: SkyltNiva; paket: HusPaket; onVal?: (n: SkyltNiva) => void }) {
    return (
        <div role="radiogroup" aria-label="Välj hur långt ut huset syns" className="grid gap-2.5 sm:grid-cols-2">
            {SKYLT_NIVAER.map(n => {
                const vald = valt === n;
                return (
                    <button
                        key={n} type="button" role="radio" aria-checked={vald} disabled={!onVal} onClick={() => onVal?.(n)}
                        className={`flex items-center gap-3 rounded-2xl px-4 py-3 text-left transition ${vald
                            ? VALT_KORT
                            : 'bg-white dark:bg-zinc-900 ring-1 ring-slate-200 dark:ring-zinc-800 hover:ring-slate-300 dark:hover:ring-zinc-600'}`}
                    >
                        <Rackvidd niva={n} vald={vald} />
                        <span className="min-w-0 flex-1">
                            <span className="flex flex-wrap items-baseline justify-between gap-x-2">
                                <span className="text-sm font-black text-slate-900 dark:text-white">{SKYLT_NIVA_INFO[n].namn}</span>
                                <span className="whitespace-nowrap text-sm font-black text-[#006AA7] dark:text-sky-300">
                                    {husPrisKr(n, paket).toLocaleString('sv-SE')} kr<span className="text-xs font-bold text-slate-500 dark:text-zinc-400">{paket === 'ar' ? '/år' : '/mån'}</span>
                                </span>
                            </span>
                            <span className="mt-0.5 block text-xs font-medium leading-snug text-slate-500 dark:text-zinc-400">{SKYLT_NIVA_INFO[n].syns}</span>
                        </span>
                    </button>
                );
            })}
        </div>
    );
}

/** Husets två paket som valbara kort (#490). */
export function HusPaketVal({ valt, niva, onVal }: { valt: HusPaket; niva: SkyltNiva; onVal?: (p: HusPaket) => void }) {
    return (
        <div role="radiogroup" aria-label="Välj hur länge" className="grid grid-cols-2 gap-2.5">
            {HUS_PAKET_NYCKLAR.map(p => (
                <button
                    key={p} type="button" role="radio" aria-checked={valt === p} disabled={!onVal} onClick={() => onVal?.(p)}
                    className={`rounded-2xl px-4 py-3.5 text-left transition ${valt === p
                        ? VALT_KORT
                        : 'bg-white dark:bg-zinc-900 ring-1 ring-slate-200 dark:ring-zinc-800 hover:ring-slate-300 dark:hover:ring-zinc-600'}`}
                >
                    <span className="block text-sm font-black text-slate-900 dark:text-white">{HUS_PAKET[p].namn}</span>
                    <span className="block text-lg font-black text-[#006AA7] dark:text-sky-300">{husPrisKr(niva, p).toLocaleString('sv-SE')} kr</span>
                </button>
            ))}
        </div>
    );
}

export const datum = (isoText?: string | null) => (isoText
    ? new Date(isoText).toLocaleDateString('sv-SE', { day: 'numeric', month: 'long', year: 'numeric' })
    : null);

export function Kort({ children }: { children: ReactNode }) {
    return <section className="mt-6 rounded-3xl bg-white dark:bg-zinc-900 ring-1 ring-slate-200 dark:ring-zinc-800 px-5 py-6 sm:px-6">{children}</section>;
}


/** Förstoringen i förhandsvisningen: kartans skylt är liten på en stor skärm. */
const FORHAND_SKALA = 2.25;

/** Bilden man valt i förhandsvisningen, och hur den ritas. */
export interface ValdBild {
    /** Filen från datorn, eller null när bilden är den godkända loggan. */
    fil: File | null;
    ljus: boolean;
    fyll: boolean; fri: boolean;
}

/**
 * Förhandsvisningen (#462): skylten ritad med kartans egen ritning
 * (ritaLoggskyltCanvas), på en ljus kartbotten. Namnet uppdateras medan man
 * skriver. Utan logga står namnet på tavlan, precis som på kartan tills
 * loggan är godkänd. En egen bildfil ritas direkt i webbläsaren.
 *
 * Vid köpet skickas filen ingenstans (den riktiga loggan kommer efter köpet).
 * I Min skylt (#466) startar den med den godkända loggan (startLogga) och
 * berättar om valet (onVal), så att sidan kan skicka bilden till granskningen.
 */
export function Forhandsvisning({ typ, namn, startLogga = null, startLjus = false, startFyll = false, startFri = false, onVal, bildText, text }: {
    typ: SkyltTyp;
    namn: string;
    startLogga?: string | null;
    startLjus?: boolean;
    startFyll?: boolean;
    startFri?: boolean;
    onVal?: (v: ValdBild | null) => void;
    /** Texten på bildknappen när ingen fil är vald. */
    bildText?: string;
    /** Bildtexten under skylten (annars köpets). */
    text?: string;
}) {
    const [fyll, setFyll] = useState(startFyll);
    const [fri, setFri] = useState(startFri);
    const ruta = useRef<HTMLDivElement>(null);
    const visatNamn = namn.trim() || 'Ditt namn';
    const [logga, setLogga] = useState<HTMLImageElement | null>(null);
    const [fil, setFil] = useState<File | null>(null);
    const [ljus, setLjus] = useState(startLjus);
    const [loggaFel, setLoggaFel] = useState<string | null>(null);
    // Den godkända loggan (samma domän, så canvasen får rita den).
    const [startBild, setStartBild] = useState<HTMLImageElement | null>(null);
    useEffect(() => {
        if (!startLogga) return;
        let aktuell = true;
        const img = new Image();
        img.onload = () => {
            if (!aktuell) return;
            setStartBild(img);
            setLogga(prev => prev ?? img);
        };
        img.src = startLogga;
        return () => { aktuell = false; };
    }, [startLogga]);
    useEffect(() => {
        const el = ruta.current;
        if (!el) return;
        const pr = Math.max(2, Math.ceil(window.devicePixelRatio || 1)) * FORHAND_SKALA;
        const cv = ritaLoggskyltCanvas({
            typ, namn: visatNamn,
            ...(logga && ljus ? { loggaLjus: true as const } : {}),
            ...(logga && fyll ? { loggaFyll: true as const } : {}),
            ...(logga && fri ? { loggaFri: true as const } : {}),
        }, logga, pr);
        if (!cv) return;
        cv.style.width = `${cv.width / pr * FORHAND_SKALA}px`;
        cv.style.height = `${cv.height / pr * FORHAND_SKALA}px`;
        cv.setAttribute('aria-hidden', 'true');
        el.replaceChildren(cv);
    }, [typ, visatNamn, logga, ljus, fyll, fri]);
    const meddela = (v: ValdBild | null) => onVal?.(v);
    const valjLogga = (f: File | undefined) => {
        setLoggaFel(null);
        if (!f) return;
        if (!/^image\/(png|jpeg|webp)$/.test(f.type)) {
            setLoggaFel('Välj en PNG, JPG eller WebP.');
            return;
        }
        const url = URL.createObjectURL(f);
        const img = new Image();
        img.onload = () => { setLogga(img); setFil(f); meddela({ fil: f, ljus, fyll, fri }); URL.revokeObjectURL(url); };
        img.onerror = () => { setLoggaFel('Bilden gick inte att läsa.'); URL.revokeObjectURL(url); };
        img.src = url;
    };
    // Utan godkänd logga: tillbaka till namnet. Med: tillbaka till den.
    const angra = () => {
        setLogga(startBild); setFil(null); setLjus(startLjus); setFyll(startFyll); setFri(startFri);
        meddela(null);
    };
    return (
        <figure className="mt-4">
            <div
                className="relative flex h-44 items-end justify-center overflow-hidden rounded-2xl ring-1 ring-slate-200 dark:ring-zinc-700 pb-6"
                style={{
                    backgroundColor: '#eef1ea',
                    backgroundImage: 'linear-gradient(90deg, transparent 47%, #ffffff 47%, #ffffff 53%, transparent 53%), linear-gradient(0deg, transparent 62%, #ffffff 62%, #ffffff 67%, transparent 67%), radial-gradient(60% 50% at 15% 20%, #d7e8cf 0 60%, transparent 61%)',
                }}
            >
                <div ref={ruta} role="img" aria-label={`Förhandsvisning av skylten: ${visatNamn}`} />
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1.5">
                <label className={`inline-flex cursor-pointer items-center gap-1.5 text-xs ${LINK}`}>
                    <ImageUp size={13} aria-hidden /> {fil ? 'Välj en annan bild' : (bildText ?? (logga ? 'Byt logga' : 'Prova med din logga'))}
                    <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        className="sr-only"
                        onChange={e => { valjLogga(e.target.files?.[0]); e.target.value = ''; }}
                    />
                </label>
                {logga && (
                    <>
                        <label className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-600 dark:text-zinc-300">
                            <input
                                type="checkbox" checked={fri} className="accent-[#006AA7]"
                                onChange={e => { setFri(e.target.checked); meddela({ fil, ljus, fyll, fri: e.target.checked }); }}
                            />
                            Bara bilden, utan skylt
                        </label>
                        {!fri && <><label className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-600 dark:text-zinc-300">
                            <input
                                type="checkbox" checked={fyll} className="accent-[#006AA7]"
                                onChange={e => { setFyll(e.target.checked); meddela({ fil, ljus, fri, fyll: e.target.checked }); }}
                            />
                            Fyll hela skylten
                        </label>
                        <label className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-600 dark:text-zinc-300">
                            <input
                                type="checkbox" checked={ljus} className="accent-[#006AA7]"
                                onChange={e => { setLjus(e.target.checked); meddela({ fil, ljus: e.target.checked, fyll, fri }); }}
                            />
                            Vit logga (mörk botten)
                        </label></>}
                        {(fil || !startLogga) && (
                            <button type="button" onClick={angra} className="text-xs font-bold text-slate-500 dark:text-zinc-400 underline">
                                {startLogga ? 'Ångra' : 'Visa namnet i stället'}
                            </button>
                        )}
                    </>
                )}
            </div>
            {loggaFel && <p role="alert" className="mt-1 text-xs font-bold text-rose-700 dark:text-rose-400">{loggaFel}</p>}
            <figcaption className="mt-1.5 text-xs font-medium text-slate-500 dark:text-zinc-400">
                {text ?? (logga
                    ? 'Så här blir skylten. Bilden stannar i din webbläsare tills du har tecknat. Sedan laddar du upp den, och vi lägger upp den när vi granskat den.'
                    : 'Så här ser skylten ut på kartan. Tills din logga är uppe står namnet på skylten.')}
            </figcaption>
        </figure>
    );
}
