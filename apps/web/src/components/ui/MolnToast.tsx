'use client';

/**
 * TOASTEN SOM ETT MOLN (#387, Josef 8/12 2026: "denna ska gå ner var jag än
 * klickar", "tycker inte den är snygg. gör den bättre. kanske att den
 * försvinner som ett moln" och "inte ha några emojis").
 *
 * - Utseendet är kartans pill (vit frostad platta, skugga, fet text) med en
 *   rund färgad platta till vänster som bär en LINJEIKON i brickornas stil
 *   (lucide, linje 2.2) - ingen emoji.
 * - Den poppar fram mjukt (samma welcome-plopp som startskärmens text) och
 *   AVDUNSTAR när den går: pillen löses upp i oskärpa medan ångpuffar stiger
 *   ur den (samma ånga som filterbrickorna, utils/smokePuff +
 *   .smoke-hint-blown/.smoke-puff i globals.css). Gäller både när tiden går
 *   ut och när man trycker.
 * - Ett tryck VAR SOM HELST på sidan stänger den (pointerdown i capture-fasen,
 *   så kartans egna klickhanterare inte hinner äta trycket). Undantag: en
 *   knapp eller länk INNE I toasten sköter sig själv, och en laddnings-toast
 *   står kvar tills den byts.
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import toast, { Toaster, resolveValue, useToasterStore, type Toast } from 'react-hot-toast';
import { Check, CircleAlert, Info, LoaderCircle, type LucideIcon } from 'lucide-react';
import { buildSmokePuffs, smokeDirFor, SMOKE_BLOW_MS, type SmokeDir, type SmokePuff } from '@/utils/smokePuff';
import { BRICKA_ICON_STROKE } from '@/utils/brickaIcons';

/** Plattans färg bakom ikonen. */
export type ToastTone = 'bla' | 'gron' | 'rod' | 'guld' | 'natt' | 'eld';

const TONE_BG: Record<ToastTone, string> = {
    bla: 'bg-[#006AA7] text-white',
    gron: 'bg-emerald-600 text-white',
    rod: 'bg-red-600 text-white',
    guld: 'bg-gradient-to-br from-[#fde68a] to-[#f59e0b] text-[#78350f]',
    natt: 'bg-gradient-to-br from-[#1e3a8a] to-[#312e81] text-[#fde68a]',
    eld: 'bg-gradient-to-br from-[#fb923c] to-[#E8590C] text-white',
};

/** Ikonen i toastens runda platta: `toast(text, { icon: <ToastIkon icon={Moon} tone="natt" /> })`. */
export function ToastIkon({ icon: Icon, tone = 'bla', spin = false }: { icon: LucideIcon; tone?: ToastTone; spin?: boolean }) {
    return (
        <span aria-hidden className={`shrink-0 inline-flex items-center justify-center w-8 h-8 rounded-full shadow-sm ${TONE_BG[tone]}`}>
            <Icon className={`w-[18px] h-[18px] ${spin ? 'animate-spin' : ''}`} strokeWidth={BRICKA_ICON_STROKE} />
        </span>
    );
}

function defaultIcon(t: Toast) {
    if (t.type === 'success') return <ToastIkon icon={Check} tone="gron" />;
    if (t.type === 'error') return <ToastIkon icon={CircleAlert} tone="rod" />;
    if (t.type === 'loading') return <ToastIkon icon={LoaderCircle} tone="bla" spin />;
    return <ToastIkon icon={Info} tone="bla" />;
}

// Var trycket som stängde toasten landade - ångan börjar på den sidan.
let lastPressX: number | null = null;

function MolnToast({ t }: { t: Toast }) {
    const ref = useRef<HTMLDivElement | null>(null);
    const [puffs, setPuffs] = useState<SmokePuff[] | null>(null);
    const leaving = !t.visible;

    // Pufferna räknas när toasten börjar gå, ur pillens egna mått.
    useLayoutEffect(() => {
        if (!leaving || puffs) return;
        const el = ref.current;
        if (!el) return;
        const r = el.getBoundingClientRect();
        const dir: SmokeDir = smokeDirFor(lastPressX, r.left, r.width);
        const count = Math.max(8, Math.min(16, Math.round(r.width / 26)));
        setPuffs(buildSmokePuffs(r.width, r.height, dir, count));
    }, [leaving, puffs]);

    const icon = t.icon === undefined || t.icon === null
        ? defaultIcon(t)
        : typeof t.icon === 'string'
            ? <span aria-hidden className="shrink-0 inline-flex items-center justify-center w-8 h-8 rounded-full bg-slate-100 text-base">{t.icon}</span>
            : t.icon;

    return (
        <div ref={ref} data-moln-toast="" className="relative" {...t.ariaProps}>
            <div
                style={{ '--smoke-ms': `${SMOKE_BLOW_MS}ms` } as React.CSSProperties}
                className={`flex items-center gap-2.5 max-w-[min(92vw,420px)] rounded-[22px] bg-white/95 backdrop-blur-md shadow-xl border border-white/60 pl-1.5 pr-4 py-1.5 text-sm font-bold text-slate-700 whitespace-pre-line ${
                    leaving ? 'smoke-hint-blown' : 'moln-toast-in'
                }`}
            >
                {icon}
                <div className="min-w-0 py-1 leading-snug">{resolveValue(t.message, t)}</div>
            </div>
            {puffs && puffs.map((p, i) => (
                <span
                    key={i}
                    aria-hidden
                    className="smoke-puff"
                    style={{
                        left: p.x - p.size / 2,
                        top: p.y - p.size / 2,
                        width: p.size,
                        height: p.size,
                        '--puff-dx': `${p.dx}px`,
                        '--puff-dy': `${p.dy}px`,
                        '--puff-s': p.scale,
                        '--puff-o': p.opacity,
                        '--puff-ms': `${p.duration}ms`,
                        '--puff-delay': `${p.delay}ms`,
                    } as React.CSSProperties}
                />
            ))}
        </div>
    );
}

/** Stänger synliga toaster vid ett tryck var som helst (se överst). */
function DismissOnPress() {
    const { toasts } = useToasterStore();
    const toastsRef = useRef(toasts);
    toastsRef.current = toasts;

    useEffect(() => {
        const onDown = (e: PointerEvent) => {
            const target = e.target instanceof Element ? e.target : null;
            if (target?.closest('[data-moln-toast] button, [data-moln-toast] a')) return;
            const open = toastsRef.current.filter((t) => t.visible && t.type !== 'loading');
            if (open.length === 0) return;
            lastPressX = e.clientX;
            for (const t of open) toast.dismiss(t.id);
        };
        document.addEventListener('pointerdown', onDown, true);
        return () => document.removeEventListener('pointerdown', onDown, true);
    }, []);

    return null;
}

export default function MolnToaster() {
    return (
        <>
            <DismissOnPress />
            <Toaster position="top-center" toastOptions={{ duration: 4000 }}>
                {(t) => <MolnToast t={t} />}
            </Toaster>
        </>
    );
}
