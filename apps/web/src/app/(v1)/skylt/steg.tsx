'use client';

/**
 * Stegen som köpet och Ändra delar (#508, Josef 30/12: "fattar inte hur den
 * ska skilja sig från den där man skapar"): ett formulär att lära sig. Köpet
 * (PlatsKop) och ändringen (AndraPlats) har samma fält i samma ordning.
 */
import { ImageUp, Store } from 'lucide-react';
import type { HusFarg, SkyltSymbol } from '@vadkul/kontrakt';
import { SKYLT_ADRESS_MAX, SKYLT_NAMN_MAX, SKYLT_SAJT_MAX } from '@/utils/skyltKop';
import type { SkyltLogga } from '@/utils/skyltUtkast';
import { FIELD, H2, LABEL, QUIET_BUTTON, SMALL, VALT_KORT } from './skyltDelar';
import UtseendeVal from './UtseendeVal';

const KRYSS = 'inline-flex items-center gap-1.5 text-xs font-bold text-slate-600 dark:text-zinc-300';

/** Fälten i första steget. */
export interface Bygge {
    namn: string; symbol: SkyltSymbol | null; farg: HusFarg | null;
    fyll: boolean; ljus: boolean; fri: boolean;
}

const SORTER = [['restaurang', 'Restaurang'], ['kafe', 'Kafé'], [null, 'Annat']] as const;

/** Vad är du? Restaurang och kafé får kartans matsymbol ovanför. */
function SortVal({ symbol, onSymbol }: { symbol: SkyltSymbol | null; onSymbol: (s: SkyltSymbol | null) => void }) {
    return (
        <div role="radiogroup" aria-label="Vad är du?" className="flex gap-2.5">
            {SORTER.map(([s, text]) => (
                <button
                    key={text} type="button" role="radio" aria-checked={symbol === s} onClick={() => onSymbol(s)}
                    className={`flex flex-1 items-center justify-center gap-2 rounded-2xl px-2 py-3 text-sm font-black text-slate-900 dark:text-white transition ${symbol === s
                        ? VALT_KORT
                        : 'bg-white dark:bg-zinc-900 ring-1 ring-slate-200 dark:ring-zinc-800 hover:ring-slate-300 dark:hover:ring-zinc-600'}`}
                >
                    {s ? <img src={`/skyltplattor/${s}.png`} alt="" className="h-7 w-7" /> : <Store size={20} className="text-slate-500 dark:text-zinc-400" aria-hidden />}
                    {text}
                </button>
            ))}
        </div>
    );
}

export function ByggSteg({ val, onVal, egenNal, kanHus = true, logga, harRam, onBild, onTaBort, besked, bildNot, not }: {
    val: Bygge; onVal: (del: Partial<Bygge>) => void;
    /** Ett ställe som redan står på kartan har sin symbol därifrån. */
    egenNal: boolean;
    kanHus?: boolean;
    /** Bilden som visas: vald nu, eller redan godkänd. */
    logga: SkyltLogga | null; harRam: boolean;
    onBild: (fil: File) => void; onTaBort: (() => void) | null;
    besked: string | null;
    /** Vad som händer med bilden (granskningen), under knappen. */
    bildNot: string; not?: string;
}) {
    return (
        <section>
            <label className="block">
                <span className={H2}>Vad heter du på kartan?</span>
                <input
                    className={`${FIELD} !mt-2 !rounded-2xl !px-4 !py-3.5 !text-lg !font-black`} value={val.namn} placeholder="Ditt företag"
                    onChange={e => onVal({ namn: e.target.value })} maxLength={SKYLT_NAMN_MAX} autoComplete="organization"
                />
            </label>
            {egenNal && (
                <>
                    <h2 className={`mb-3 mt-8 ${H2}`}>Vad är du?</h2>
                    <SortVal symbol={val.symbol} onSymbol={symbol => onVal({ symbol })} />
                    {val.symbol && !val.farg && val.fri && <p className={`mt-2 ${SMALL}`}>Matsymbolen syns på huset och skylten. En egen bild står utan den.</p>}
                </>
            )}
            <h2 className={`mb-3 mt-8 ${H2}`}>Hur ska den se ut?</h2>
            <UtseendeVal farg={val.farg} onFarg={farg => onVal({ farg })} fri={val.fri} onFri={fri => onVal({ fri })} kanHus={kanHus} />
            {!val.farg && (
                <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2">
                    <label className={`cursor-pointer focus-within:ring-2 focus-within:ring-[#006AA7] ${QUIET_BUTTON}`}>
                        <ImageUp size={15} aria-hidden /> {logga ? 'Byt bild' : val.fri ? 'Välj din bild' : 'Lägg till din logga'}
                        <input
                            type="file" accept="image/png,image/jpeg,image/webp" className="sr-only"
                            onChange={e => { const fil = e.target.files?.[0]; e.target.value = ''; if (fil) onBild(fil); }}
                        />
                    </label>
                    {logga && !val.fri && (
                        <>
                            <label className={KRYSS}>
                                <input type="checkbox" checked={val.fyll} className="accent-[#006AA7]" onChange={e => onVal({ fyll: e.target.checked })} /> Fyll hela skylten
                            </label>
                            <label className={KRYSS}>
                                <input type="checkbox" checked={val.ljus} className="accent-[#006AA7]" onChange={e => onVal({ ljus: e.target.checked })} /> Vit logga
                            </label>
                        </>
                    )}
                    {logga && onTaBort && <button type="button" onClick={onTaBort} className="text-xs font-bold text-slate-500 dark:text-zinc-400 underline">Ta bort</button>}
                    <p className={`w-full ${SMALL}`}>
                        {!val.fri
                            ? `${logga ? '' : 'Utan logga står namnet på skylten. '}${bildNot}`
                            : logga && harRam
                                ? 'Bilden har ingen genomskinlig bakgrund, så hela rektangeln syns. Välj en PNG utan bakgrund om bara motivet ska synas.'
                                : `${logga ? '' : 'Molnet är vårt exempel. '}Bilden står på kartan i sin egen form. Bäst blir en PNG utan bakgrund. ${bildNot}`}
                    </p>
                </div>
            )}
            {besked && <p role="alert" className="mt-2 text-sm font-bold text-rose-700 dark:text-rose-400">{besked}</p>}
            {not && <p className={`mt-4 ${SMALL}`}>{not}</p>}
        </section>
    );
}

/** Hemsidan och adressen, i sista steget. */
export function Uppgifter({ sajt, adress, onVal }: { sajt: string; adress: string; onVal: (del: { sajt?: string; adress?: string }) => void }) {
    return (
        <>
            <label className={LABEL}>
                Hemsida <span className="font-medium text-slate-500 dark:text-zinc-400">(dit knapparna leder)</span>
                <input className={FIELD} value={sajt} onChange={e => onVal({ sajt: e.target.value })} maxLength={SKYLT_SAJT_MAX} placeholder="dinsida.se" inputMode="url" autoComplete="url" />
            </label>
            <label className={LABEL}>
                Adress <span className="font-medium text-slate-500 dark:text-zinc-400">(valfri)</span>
                <input className={FIELD} value={adress} onChange={e => onVal({ adress: e.target.value })} maxLength={SKYLT_ADRESS_MAX} placeholder="Storgatan 1, Växjö" autoComplete="street-address" />
            </label>
        </>
    );
}

/** Stegen överst. `las` = så långt man kommit: steg efter det går inte att välja. */
export function StegRad({ steg, nu, las, onSteg }: { steg: readonly string[]; nu: number; las?: number; onSteg: (i: number) => void }) {
    return (
        <ol className="mt-5 flex gap-2" aria-label="Stegen">
            {steg.map((text, i) => (
                <li key={text} className="flex-1">
                    <button
                        type="button" disabled={las !== undefined && i > las} aria-current={i === nu ? 'step' : undefined} onClick={() => onSteg(i)}
                        className={`w-full border-t-4 pt-2 text-left text-xs font-black ${(las === undefined ? i === nu : i <= nu) ? 'border-[#006AA7] text-slate-900 dark:text-white' : 'border-slate-200 dark:border-zinc-800 text-slate-500 dark:text-zinc-400'}`}
                    >
                        {las === undefined ? text : `${i + 1}. ${text}`}
                    </button>
                </li>
            ))}
        </ol>
    );
}
