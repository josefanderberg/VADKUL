'use client';

/**
 * Mitt hus (#488, #489), en del av Min skylt: företaget får ett spelhus på
 * kartan i sin färg och fyller i samma kort som kunden ser, ett erbjudande i
 * taget (högst sex). Syns bara när tillägget är påslaget för skylten
 * (npm run skyltlogga -- <id> hus-pa).
 */
import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, ImageUp, Loader2, Plus, Trash2 } from 'lucide-react';
import {
    HUS_FARG_NYCKLAR, HUS_FARGER, lasVaror, nyttVaruId, SPELHUS, spelhusYtor, VARA_KNAPPAR, VARA_LANK_MAX, VARA_NAMN_MAX,
    VARA_TEXT_MAX, VAROR_MAX, type HusFarg, type Vara, type VaraKnapp,
} from '@vadkul/kontrakt';
import { skalaSkyltBild } from '@/utils/skyltBild';
import { skickaVaruBild, skyltFeltext, sparaHus, type MinSkylt } from '@/services/skyltService';
import { ACCENT_BUTTON, BODY, QUIET_BUTTON, SMALL } from './skyltDelar';

const FEL = 'text-sm font-bold text-rose-700 dark:text-rose-400';
const OK = 'text-sm font-bold text-emerald-700 dark:text-emerald-400';
/** Kortet är vitt även i mörkt läge, som på kartan. */
const KORTFALT = 'w-full rounded-lg border border-dashed border-slate-300 bg-white px-2 py-1.5 text-center text-slate-900 placeholder:text-slate-400 focus:border-solid focus:border-[#c98a0c] focus:outline-none focus:ring-2 focus:ring-[#c98a0c]/25';
const PIL = 'flex h-9 w-11 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-700 hover:bg-slate-50';

/** Erbjudandet som det skrivs i kortet: priset är text tills det sparas. */
interface Rad { id: string; namn: string; text: string; pris: string; lank: string; knapp: VaraKnapp }

const radAv = (v: Vara): Rad => ({
    id: v.id, namn: v.namn, text: v.text ?? '', pris: v.prisKr == null ? '' : String(v.prisKr), lank: v.lank ?? '', knapp: v.knapp ?? 'kop',
});
/** Raderna som kontraktet läser dem. Ett pris som inte är ett heltal blir ett läsbart fel. */
const tillVaror = (rader: readonly Rad[]) => rader.map(r => {
    const pris = r.pris.replace(/\s|kr/gi, '');
    return { id: r.id, namn: r.namn, text: r.text, knapp: r.knapp, prisKr: pris === '' ? null : Number(pris), lank: r.lank.trim() || null };
});

export function Spelhus({ farg, className }: { farg: HusFarg; className?: string }) {
    return (
        <svg viewBox={`0 0 ${SPELHUS.bredd} ${SPELHUS.hojd}`} className={className} role="img" aria-label={`Hus i färgen ${HUS_FARGER[farg].namn}`}>
            {spelhusYtor(farg).map((y, i) => (
                <polygon key={i} points={y.punkter.map(p => p.join(',')).join(' ')} fill={y.farg} stroke={y.farg} strokeWidth={0.5} strokeLinejoin="round" />
            ))}
        </svg>
    );
}

export default function MittHus({ skylt, uid, onSkylt }: { skylt: MinSkylt; uid: string; onSkylt: (s: MinSkylt) => void }) {
    const sparade = useMemo(() => skylt.varor ?? [], [skylt.varor]);
    const [farg, setFarg] = useState<HusFarg | null>(skylt.hyrtHus?.farg ?? null);
    const [rader, setRader] = useState<Rad[]>(() => sparade.map(radAv));
    const [nu, setNu] = useState(0);
    const [upptagen, setUpptagen] = useState<string | null>(null);
    const [besked, setBesked] = useState<{ ok: boolean; text: string } | null>(null);

    const jobba = async (vad: string, jobb: () => Promise<string>) => {
        setUpptagen(vad);
        setBesked(null);
        try {
            setBesked({ ok: true, text: await jobb() });
        } catch (err) {
            setBesked({ ok: false, text: skyltFeltext(err) });
        } finally {
            setUpptagen(null);
        }
    };
    const i = Math.min(nu, Math.max(0, rader.length - 1));
    const rad = rader[i] as Rad | undefined;
    const ändra = (del: Partial<Rad>) => setRader(prev => prev.map((r, n) => (n === i ? { ...r, ...del } : r)));
    const läggTill = () => {
        const id = nyttVaruId(crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32);
        setRader(prev => [...prev, { id, namn: '', text: '', pris: '', lank: '', knapp: 'kop' }]);
        setNu(rader.length);
    };
    const taBort = () => {
        setRader(prev => prev.filter((_, n) => n !== i));
        setNu(Math.max(0, i - 1));
    };
    const byt = (steg: number) => setNu((i + steg + rader.length) % rader.length);

    const ändrat = farg !== (skylt.hyrtHus?.farg ?? null) || JSON.stringify(rader) !== JSON.stringify(sparade.map(radAv));
    const spara = () => jobba('spara', async () => {
        // Samma kontroll som servern, så felet kommer direkt.
        const varor = lasVaror(tillVaror(rader));
        if (!varor.ok) throw new Error(varor.fel);
        const ny = await sparaHus(skylt.skyltId, farg ? { farg } : null, varor.varor);
        onSkylt(ny);
        setFarg(ny.hyrtHus?.farg ?? null);
        setRader((ny.varor ?? []).map(radAv));
        return 'Sparat. Kartan visar det inom tio minuter.';
    });
    const bild = (id: string, fil: File | undefined) => {
        if (!fil) return;
        void jobba('bild', async () => {
            const skalad = await skalaSkyltBild(fil);
            if (!skalad) throw new Error('Bilden blev för stor. Prova en enklare bild.');
            onSkylt(await skickaVaruBild(uid, skylt.skyltId, id, skalad.blob, skalad.typ));
            return 'Tack! Vi granskar bilden innan den syns, oftast inom ett dygn.';
        });
    };

    const sparad = rad && sparade.find(v => v.id === rad.id);
    const inskick = rad && skylt.varuInskick?.[rad.id];
    return (
        <div className="mt-6">
            <h3 className="text-sm font-black text-slate-900 dark:text-white">Mitt hus</h3>
            <p className={`mt-1 ${BODY}`}>{skylt.husPaket ? '' : 'Ett eget hus på kartan i stället för skylten. '}Den som trycker på huset ser dina erbjudanden, ett i taget.</p>

            <div role="radiogroup" aria-label="Husets färg" className="mt-3 flex flex-wrap gap-1.5">
                {HUS_FARG_NYCKLAR.map(f => (
                    <button
                        key={f} type="button" role="radio" aria-checked={farg === f} aria-label={HUS_FARGER[f].namn} title={HUS_FARGER[f].namn}
                        onClick={() => setFarg(f)}
                        className={`rounded-xl bg-[#e4ecda] p-1.5 ${farg === f ? 'ring-2 ring-[#c98a0c]' : 'ring-1 ring-slate-200 dark:ring-zinc-700'}`}
                    >
                        <Spelhus farg={f} className="h-11 w-12" />
                    </button>
                ))}
            </div>

            {farg && (
                <div className="mt-4 w-full max-w-[19rem] rounded-xl border-2 border-slate-900 bg-white p-1.5 text-center dark:border-zinc-500">
                    <div className="rounded-[7px] px-2 py-2 text-white" style={{ backgroundColor: HUS_FARGER[farg].tak }}>
                        <div className="text-[10px] font-bold uppercase tracking-wider opacity-90">Annons</div>
                        <div className="text-sm font-black">{skylt.namn}</div>
                    </div>
                    {rad ? (
                        <div className="flex flex-col gap-1.5 px-1 pb-1">
                            <label
                                className={`relative mt-1.5 flex h-32 w-full items-center justify-center overflow-hidden rounded-[7px] text-sm font-black text-white ${sparad ? 'cursor-pointer' : ''}`}
                                style={{ backgroundColor: HUS_FARGER[farg].tak }}
                            >
                                {sparad?.bild && (
                                    <img src={sparad.bild} alt="" className="absolute inset-0 h-full w-full object-cover" />
                                )}
                                {sparad ? (
                                    <span className="relative inline-flex items-center gap-1.5 rounded-full bg-slate-900/80 px-3 py-1.5">
                                        {upptagen === 'bild' ? <Loader2 size={14} className="animate-spin" aria-hidden /> : <ImageUp size={14} aria-hidden />}
                                        {inskick && !inskick.avvisad ? 'Bilden granskas' : sparad.bild ? 'Byt bild' : 'Lägg till bild'}
                                    </span>
                                ) : <span className="px-6 text-xs">Spara först, sedan kan du lägga till en bild</span>}
                                {sparad && (
                                    <input
                                        type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" disabled={!!upptagen}
                                        onChange={e => { bild(rad.id, e.target.files?.[0]); e.target.value = ''; }}
                                    />
                                )}
                            </label>
                            {inskick?.avvisad && <p className="text-xs font-bold text-rose-700">Bilden godkändes inte: {inskick.avvisad}</p>}
                            <input aria-label="Vad erbjuder du?" placeholder="Vad erbjuder du?" className={`${KORTFALT} text-[15px] font-black`} value={rad.namn} maxLength={VARA_NAMN_MAX} onChange={e => ändra({ namn: e.target.value })} />
                            <input aria-label="Rad under (valfri)" placeholder="Till exempel: bara den här veckan" className={`${KORTFALT} text-xs font-medium`} value={rad.text} maxLength={VARA_TEXT_MAX} onChange={e => ändra({ text: e.target.value })} />
                            <input aria-label="Pris i kronor (valfritt)" placeholder="Pris i kronor" inputMode="numeric" className={`${KORTFALT} text-lg font-black`} value={rad.pris} onChange={e => ändra({ pris: e.target.value })} />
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
                            <input aria-label="Länk till din sida" placeholder={skylt.sajt ? 'Länk (annars din hemsida)' : 'Länk: dinbutik.se'} inputMode="url" className={`${KORTFALT} text-xs font-medium`} value={rad.lank} maxLength={VARA_LANK_MAX} onChange={e => ändra({ lank: e.target.value })} />
                            <div className="mt-1 flex items-center justify-between">
                                <button type="button" aria-label="Förra erbjudandet" onClick={() => byt(-1)} className={`${PIL} ${rader.length < 2 ? 'invisible' : ''}`}><ChevronLeft size={16} aria-hidden /></button>
                                <span className="text-xs font-bold text-slate-600">{i + 1} av {rader.length}</span>
                                <button type="button" aria-label="Nästa erbjudande" onClick={() => byt(1)} className={`${PIL} ${rader.length < 2 ? 'invisible' : ''}`}><ChevronRight size={16} aria-hidden /></button>
                            </div>
                        </div>
                    ) : <p className="px-3 py-6 text-sm font-medium text-slate-600">Lägg till ditt första erbjudande: en vara, en tjänst eller något som bara gäller nu.</p>}
                </div>
            )}

            {farg && (
                <div className="mt-3 flex flex-wrap items-center gap-3">
                    {rader.length < VAROR_MAX && (
                        <button type="button" onClick={läggTill} disabled={!!upptagen} className={QUIET_BUTTON}><Plus size={15} aria-hidden /> Nytt erbjudande</button>
                    )}
                    {rad && (
                        <button type="button" onClick={taBort} disabled={!!upptagen} className="inline-flex items-center gap-1 text-xs font-bold text-slate-500 dark:text-zinc-400 underline">
                            <Trash2 size={12} aria-hidden /> Ta bort det här
                        </button>
                    )}
                    {/* Ett köpt hus (#490) har ingen skylt att byta tillbaka till. */}
                    {!skylt.husPaket && (
                        <button type="button" onClick={() => setFarg(null)} disabled={!!upptagen} className="text-xs font-bold text-slate-500 dark:text-zinc-400 underline">Byt tillbaka till skylten</button>
                    )}
                </div>
            )}
            <p className={`mt-3 ${SMALL}`}>Högst {VAROR_MAX} erbjudanden. Köpet eller bokningen sker på din egen sida.</p>
            {ändrat && (
                <button type="button" onClick={() => void spara()} disabled={!!upptagen} className={`mt-3 ${ACCENT_BUTTON}`}>
                    {upptagen === 'spara' && <Loader2 size={15} className="animate-spin" aria-hidden />} Spara huset
                </button>
            )}
            {besked && <p role={besked.ok ? 'status' : 'alert'} className={`mt-2 ${besked.ok ? OK : FEL}`}>{besked.text}</p>}
        </div>
    );
}
