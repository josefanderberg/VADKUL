'use client';

/**
 * Erbjudandekortet att fylla i, som kunden ser det på kartan (#489, #494).
 * Delas av köpsidan (/skylt/hus, före köpet) och Mitt hus (/skylt/min).
 */
import { useState, type ReactNode } from 'react';
import { ChevronLeft, ChevronRight, ImageUp, Loader2, Minus, Plus, Trash2 } from 'lucide-react';
import {
    HUS_FARGER, VARA_KNAPPAR, VARA_KVAR_MAX, VARA_LANK_MAX, VARA_NAMN_MAX, VARA_TEXT_MAX, VAROR_MAX, varuKvar,
    type HusFarg, type VaraKnapp,
} from '@vadkul/kontrakt';
import { antal, nyRad, type Rad } from '@/utils/husRader';
import { QUIET_BUTTON } from './skyltDelar';

/** Kortet är vitt även i mörkt läge, som på kartan. */
const KORTFALT = 'w-full rounded-lg border border-dashed border-slate-300 bg-white px-2 py-1.5 text-center text-slate-900 placeholder:text-slate-400 focus:border-solid focus:border-[#c98a0c] focus:outline-none focus:ring-2 focus:ring-[#c98a0c]/25';
const PIL = 'flex h-9 w-11 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-700 shrink-0 hover:bg-slate-50 disabled:opacity-40';

/** Erbjudandets bild eller film (#501), beskuren som på kartan. Tryck för att välja eller byta. */
export function Bildruta({ farg, src, film, text, laddar, låst, onFil }: {
    farg: HusFarg; src: string | null; film?: string | null; text?: string | null; laddar?: boolean; låst?: boolean; onFil: (fil: File) => void;
}) {
    return (
        <label
            className={`relative mt-1.5 flex w-full cursor-pointer justify-center overflow-hidden rounded-[7px] text-white focus-within:ring-2 focus-within:ring-[#c98a0c] ${film ? 'h-[180px]' : 'h-32'} ${src || film ? 'items-end pb-2' : 'items-center'}`}
            style={{ backgroundColor: HUS_FARGER[farg].tak }}
        >
            {film && <video key={film} src={film} poster={src ?? undefined} muted loop autoPlay playsInline className="absolute inset-0 h-full w-full object-cover motion-reduce:hidden" />}
            {src && !film && <img src={src} alt="" className="absolute inset-0 h-full w-full object-cover" />}
            <span className="relative inline-flex items-center gap-1.5 rounded-full bg-slate-900/80 px-3 py-1.5 text-xs font-black">
                {laddar ? <Loader2 size={14} className="animate-spin" aria-hidden /> : <ImageUp size={14} aria-hidden />}
                {text ?? (src || film ? 'Byt bild eller film' : 'Lägg till bild eller film')}
            </span>
            <input
                type="file" accept="image/png,image/jpeg,image/webp,video/mp4,video/quicktime,video/webm" className="sr-only" disabled={låst}
                onChange={e => { const fil = e.target.files?.[0]; e.target.value = ''; if (fil) onFil(fil); }}
            />
        </label>
    );
}

export default function Erbjudanden({ namn, farg, sajt, rader, onRader, låst, bild }: {
    namn: string; farg: HusFarg; sajt: string | null; rader: readonly Rad[]; onRader: (r: Rad[]) => void; låst?: boolean;
    /** Bildrutan överst i kortet. */
    bild: (rad: Rad) => ReactNode;
}) {
    const [nu, setNu] = useState(0);
    const i = Math.min(nu, Math.max(0, rader.length - 1));
    const rad = rader[i] as Rad | undefined;
    const kvar = rad && varuKvar({ kvar: antal(rad.kvar) ?? undefined, knapp: rad.knapp });
    const ändra = (del: Partial<Rad>) => onRader(rader.map((r, n) => (n === i ? { ...r, ...del } : r)));
    const läggTill = () => {
        onRader([...rader, nyRad()]);
        setNu(rader.length);
    };
    const taBort = () => {
        onRader(rader.filter((_, n) => n !== i));
        setNu(Math.max(0, i - 1));
    };
    const byt = (steg: number) => setNu((i + steg + rader.length) % rader.length);

    return (
        <>
            <div className="mt-4 w-full max-w-[19rem] rounded-xl border-2 border-slate-900 bg-white p-1.5 text-center dark:border-zinc-500">
                <div className="rounded-[7px] px-2 py-2 text-white" style={{ backgroundColor: HUS_FARGER[farg].tak }}>
                    <div className="text-[10px] font-bold uppercase tracking-wider opacity-90">Annons</div>
                    <div className="text-sm font-black">{namn.trim() || 'Ditt namn'}</div>
                </div>
                {rad ? (
                    <div className="flex flex-col gap-1.5 px-1 pb-1">
                        {bild(rad)}
                        <input aria-label="Vad erbjuder du?" placeholder="Vad erbjuder du?" className={`${KORTFALT} text-[15px] font-black`} value={rad.namn} maxLength={VARA_NAMN_MAX} onChange={e => ändra({ namn: e.target.value })} />
                        <input aria-label="Rad under (valfri)" placeholder="Till exempel: bara den här veckan" className={`${KORTFALT} text-xs font-medium`} value={rad.text} maxLength={VARA_TEXT_MAX} onChange={e => ändra({ text: e.target.value })} />
                        <input aria-label="Pris i kronor (valfritt)" placeholder="Pris i kronor" inputMode="numeric" className={`${KORTFALT} text-lg font-black`} value={rad.pris} onChange={e => ändra({ pris: e.target.value })} />
                        <div className="flex items-center gap-1.5">
                            <button type="button" aria-label="En mindre kvar" disabled={!antal(rad.kvar)} onClick={() => ändra({ kvar: String(antal(rad.kvar)! - 1) })} className={PIL}><Minus size={15} aria-hidden /></button>
                            <input aria-label="Antal kvar (valfritt)" placeholder="Antal kvar" inputMode="numeric" className={`${KORTFALT} min-w-0 flex-1 text-xs font-black`} value={rad.kvar} onChange={e => ändra({ kvar: e.target.value })} />
                            <button type="button" aria-label="En fler kvar" disabled={(antal(rad.kvar) ?? 0) >= VARA_KVAR_MAX} onClick={() => ändra({ kvar: String((antal(rad.kvar) ?? 0) + 1) })} className={PIL}><Plus size={15} aria-hidden /></button>
                        </div>
                        {kvar && <p className={`text-xs font-black ${antal(rad.kvar) === 0 ? 'text-slate-500' : 'text-rose-700'}`}>På kortet: {kvar}</p>}
                        <div role="radiogroup" aria-label="Knappens text" className="flex gap-1.5">
                            {(Object.keys(VARA_KNAPPAR) as VaraKnapp[]).map(k => (
                                <button
                                    key={k} type="button" role="radio" aria-checked={rad.knapp === k} onClick={() => ändra({ knapp: k })}
                                    className={`flex-1 rounded-full px-3 py-2 text-[13px] font-black ${rad.knapp === k ? 'text-white' : 'border border-slate-200 bg-white text-slate-600'}`}
                                    style={rad.knapp === k ? { backgroundColor: HUS_FARGER[farg].tak } : undefined}
                                >
                                    {VARA_KNAPPAR[k]}
                                </button>
                            ))}
                        </div>
                        <input aria-label="Länk till din sida" placeholder={sajt ? 'Länk (annars din hemsida)' : 'Länk: dinbutik.se'} inputMode="url" className={`${KORTFALT} text-xs font-medium`} value={rad.lank} maxLength={VARA_LANK_MAX} onChange={e => ändra({ lank: e.target.value })} />
                        <div className="mt-1 flex items-center justify-between">
                            <button type="button" aria-label="Förra erbjudandet" onClick={() => byt(-1)} className={`${PIL} ${rader.length < 2 ? 'invisible' : ''}`}><ChevronLeft size={16} aria-hidden /></button>
                            <span className="text-xs font-bold text-slate-600">{i + 1} av {rader.length}</span>
                            <button type="button" aria-label="Nästa erbjudande" onClick={() => byt(1)} className={`${PIL} ${rader.length < 2 ? 'invisible' : ''}`}><ChevronRight size={16} aria-hidden /></button>
                        </div>
                    </div>
                ) : <p className="px-3 py-6 text-sm font-medium text-slate-600">Lägg till ditt första erbjudande: en vara, en tjänst eller något som bara gäller nu.</p>}
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-3">
                {rader.length < VAROR_MAX && (
                    <button type="button" onClick={läggTill} disabled={låst} className={QUIET_BUTTON}><Plus size={15} aria-hidden /> Nytt erbjudande</button>
                )}
                {rad && (
                    <button type="button" onClick={taBort} disabled={låst} className="inline-flex items-center gap-1 text-xs font-bold text-slate-500 dark:text-zinc-400 underline">
                        <Trash2 size={12} aria-hidden /> Ta bort det här
                    </button>
                )}
            </div>
        </>
    );
}
