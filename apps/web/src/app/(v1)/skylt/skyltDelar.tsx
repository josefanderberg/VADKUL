'use client';

/**
 * Delarna som köpet och Min skylt (#466) delar på /skylt: utseendet (en
 * accentfärg, samma kort överallt), nivåkorten och förhandsvisningen.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ImageUp } from 'lucide-react';
import { HUS_PAKET, HUS_PAKET_NYCKLAR, husPrisKr, type HusPaket } from '@vadkul/kontrakt';
import { SKYLT_KOP_NIVAER, SKYLT_NIVA_INFO, SKYLT_NIVAER, type SkyltKopNiva, type SkyltNiva, type SkyltTyp } from '@/utils/skyltKop';
import { ritaLoggskyltCanvas } from '@/components/v2/v2MapLoggskyltar';

// En accentfärg (skyltens guld) och samma kort överallt.
export const ACCENT_BUTTON = 'inline-flex items-center justify-center gap-2 rounded-full bg-[#c98a0c] px-6 py-3 text-sm font-black text-white shadow-sm hover:bg-[#b57b08] transition-colors disabled:opacity-60 disabled:cursor-wait';
export const QUIET_BUTTON = 'inline-flex items-center justify-center gap-2 rounded-full bg-slate-100 dark:bg-zinc-800 px-5 py-2.5 text-sm font-black text-slate-800 dark:text-zinc-100 hover:bg-slate-200 dark:hover:bg-zinc-700 transition-colors disabled:opacity-60 disabled:cursor-wait';
export const LINK = 'font-bold text-[#a8730a] dark:text-amber-400 underline underline-offset-2';
export const FIELD = 'mt-1 w-full rounded-xl border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-3 py-2.5 text-sm font-medium text-slate-900 dark:text-white placeholder:text-slate-400 focus:border-[#c98a0c] focus:outline-none focus:ring-2 focus:ring-[#c98a0c]/25';
export const LABEL = 'block text-xs font-bold text-slate-600 dark:text-zinc-300';
export const H2 = 'text-lg font-black tracking-tight text-slate-900 dark:text-white';
export const BODY = 'text-sm font-medium leading-relaxed text-slate-600 dark:text-zinc-300';
export const SMALL = 'text-xs font-medium leading-relaxed text-slate-500 dark:text-zinc-400';

/** Ringarna i nivåkortet: hur långt ut skylten syns. */
export function Rackvidd({ niva, vald }: { niva: SkyltNiva; vald: boolean }) {
    // Hela Sverige (#498) har en fjärde ring utanför de tre.
    const steg = SKYLT_NIVAER.indexOf(niva) + 1;
    const landet = niva === 'landet';
    return (
        <svg width="44" height="44" viewBox="0 0 44 44" aria-hidden className="shrink-0">
            {[20, 14, 8].map((r, i) => {
                const fylld = 3 - i <= steg;
                return (
                    <circle
                        key={r} cx="22" cy="22" r={r}
                        fill={fylld ? (vald ? '#c98a0c' : '#e9c46a') : 'transparent'}
                        fillOpacity={fylld ? 0.22 + i * 0.26 : 0}
                        stroke={fylld ? '#c98a0c' : '#cbd5e1'}
                        strokeOpacity={fylld ? 0.7 : 1}
                        strokeWidth="1.25"
                        strokeDasharray={fylld ? undefined : '2 2'}
                    />
                );
            })}
            {landet && <circle cx="22" cy="22" r="21" fill="none" stroke="#c98a0c" strokeWidth="2" />}
            <circle cx="22" cy="22" r="2.5" fill="#12384f" />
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
                            ? 'bg-amber-50 dark:bg-amber-500/10 ring-2 ring-[#c98a0c]'
                            : 'bg-white dark:bg-zinc-900 ring-1 ring-slate-200 dark:ring-zinc-800 hover:ring-slate-300 dark:hover:ring-zinc-600'} disabled:cursor-default`}
                    >
                        <Rackvidd niva={n} vald={vald} />
                        <span className="min-w-0">
                            <span className="flex items-baseline gap-2">
                                <span className="text-sm font-black text-slate-900 dark:text-white">{info.namn}</span>
                                <span className="text-sm font-black text-[#a8730a] dark:text-amber-400">{info.prisKr} kr<span className="text-xs font-bold text-slate-500 dark:text-zinc-400">/mån</span></span>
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
                            ? 'bg-amber-50 dark:bg-amber-500/10 ring-2 ring-[#c98a0c]'
                            : 'bg-white dark:bg-zinc-900 ring-1 ring-slate-200 dark:ring-zinc-800 hover:ring-slate-300 dark:hover:ring-zinc-600'}`}
                    >
                        <Rackvidd niva={n} vald={vald} />
                        <span className="min-w-0 flex-1">
                            <span className="flex flex-wrap items-baseline justify-between gap-x-2">
                                <span className="text-sm font-black text-slate-900 dark:text-white">{SKYLT_NIVA_INFO[n].namn}</span>
                                <span className="whitespace-nowrap text-sm font-black text-[#a8730a] dark:text-amber-400">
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
                        ? 'bg-amber-50 dark:bg-amber-500/10 ring-2 ring-[#c98a0c]'
                        : 'bg-white dark:bg-zinc-900 ring-1 ring-slate-200 dark:ring-zinc-800 hover:ring-slate-300 dark:hover:ring-zinc-600'}`}
                >
                    <span className="block text-sm font-black text-slate-900 dark:text-white">{HUS_PAKET[p].namn}</span>
                    <span className="block text-lg font-black text-[#a8730a] dark:text-amber-400">{husPrisKr(niva, p).toLocaleString('sv-SE')} kr</span>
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
    fyll: boolean;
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
export function Forhandsvisning({ typ, namn, startLogga = null, startLjus = false, startFyll = false, onVal, bildText, text }: {
    typ: SkyltTyp;
    namn: string;
    startLogga?: string | null;
    startLjus?: boolean;
    startFyll?: boolean;
    onVal?: (v: ValdBild | null) => void;
    /** Texten på bildknappen när ingen fil är vald. */
    bildText?: string;
    /** Bildtexten under skylten (annars köpets). */
    text?: string;
}) {
    const [fyll, setFyll] = useState(startFyll);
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
        }, logga, pr);
        if (!cv) return;
        cv.style.width = `${cv.width / pr * FORHAND_SKALA}px`;
        cv.style.height = `${cv.height / pr * FORHAND_SKALA}px`;
        cv.setAttribute('aria-hidden', 'true');
        el.replaceChildren(cv);
    }, [typ, visatNamn, logga, ljus, fyll]);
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
        img.onload = () => { setLogga(img); setFil(f); meddela({ fil: f, ljus, fyll }); URL.revokeObjectURL(url); };
        img.onerror = () => { setLoggaFel('Bilden gick inte att läsa.'); URL.revokeObjectURL(url); };
        img.src = url;
    };
    // Utan godkänd logga: tillbaka till namnet. Med: tillbaka till den.
    const angra = () => {
        setLogga(startBild); setFil(null); setLjus(startLjus); setFyll(startFyll);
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
                                type="checkbox" checked={fyll} className="accent-[#c98a0c]"
                                onChange={e => { setFyll(e.target.checked); meddela({ fil, ljus, fyll: e.target.checked }); }}
                            />
                            Fyll hela skylten
                        </label>
                        <label className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-600 dark:text-zinc-300">
                            <input
                                type="checkbox" checked={ljus} className="accent-[#c98a0c]"
                                onChange={e => { setLjus(e.target.checked); meddela({ fil, ljus: e.target.checked, fyll }); }}
                            />
                            Vit logga (mörk botten)
                        </label>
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
