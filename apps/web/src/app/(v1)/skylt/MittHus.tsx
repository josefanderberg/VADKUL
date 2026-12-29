'use client';

/**
 * Mitt hus (#488), en del av Min skylt: företaget väljer sin byggnad på
 * kartan, en färg och upp till sex varor till skyltfönstret. Syns bara när
 * tillägget är påslaget för skylten (npm run skyltlogga -- <id> hus-pa).
 * Byggnaderna läses ur kartans kakel (utils/byggnad), förhandsvisningen
 * ritar samma hus som kartan (utils/husRitning).
 */
import { useMemo, useState } from 'react';
import { ImageUp, Loader2, Plus, Trash2 } from 'lucide-react';
import {
    HUS_FARG_NYCKLAR, HUS_FARGER, lasHyrtHus, lasVaror, nyttVaruId, VARA_LANK_MAX, VARA_NAMN_MAX, VAROR_MAX,
    type HusFarg, type HyrtHus,
} from '@vadkul/kontrakt';
import type { Byggnad } from '@/utils/byggnad';
import { ritaHus } from '@/utils/husRitning';
import { skalaSkyltBild } from '@/utils/skyltBild';
import { skickaVaruBild, skyltFeltext, sparaHus, type MinSkylt } from '@/services/skyltService';
import { ACCENT_BUTTON, BODY, FIELD, LABEL, QUIET_BUTTON, SMALL } from './skyltDelar';

const FEL = 'text-sm font-bold text-rose-700 dark:text-rose-400';
const OK = 'text-sm font-bold text-emerald-700 dark:text-emerald-400';

/** Raden som den skrivs i formuläret: priset är text tills den sparas. */
interface VaruRad { id: string; namn: string; pris: string; lank: string }

const radAv = (v: NonNullable<MinSkylt['varor']>[number]): VaruRad =>
    ({ id: v.id, namn: v.namn, pris: v.prisKr == null ? '' : String(v.prisKr), lank: v.lank ?? '' });

/** Raderna som kontraktet läser dem. Ett pris som inte är ett heltal blir ett läsbart fel. */
const tillVaror = (rader: readonly VaruRad[]) => rader.map(r => {
    const pris = r.pris.replace(/\s|kr/gi, '');
    return { id: r.id, namn: r.namn, prisKr: pris === '' ? null : Number(pris), lank: r.lank.trim() || null };
});

function HusBild({ hus }: { hus: HyrtHus }) {
    const { ytor, ruta } = useMemo(() => ritaHus(hus), [hus]);
    return (
        <svg viewBox={ruta.join(' ')} className="h-44 w-full rounded-2xl bg-[#eef1ea] p-3 ring-1 ring-slate-200 dark:ring-zinc-700" role="img" aria-label={`Förhandsvisning av huset i färgen ${HUS_FARGER[hus.farg].namn}`}>
            {ytor.map((y, i) => <polygon key={i} points={y.punkter.map(p => p.join(',')).join(' ')} fill={y.farg} stroke={y.farg} strokeWidth={0.05} />)}
        </svg>
    );
}

export default function MittHus({ skylt, uid, onSkylt }: { skylt: MinSkylt; uid: string; onSkylt: (s: MinSkylt) => void }) {
    const sparade = useMemo(() => skylt.varor ?? [], [skylt.varor]);
    const [hus, setHus] = useState<HyrtHus | null>(skylt.hyrtHus ?? null);
    const [farg, setFarg] = useState<HusFarg>(skylt.hyrtHus?.farg ?? 'tegel');
    const [val, setVal] = useState<Byggnad[] | null>(null);
    const [index, setIndex] = useState(0);
    const [rader, setRader] = useState<VaruRad[]>(() => sparade.map(radAv));
    const [upptagen, setUpptagen] = useState<string | null>(null);
    const [besked, setBesked] = useState<{ ok: boolean; text: string } | null>(null);

    const sättHus = (b: Pick<Byggnad, 'ring' | 'hojd'>, f: HusFarg) => {
        const svar = lasHyrtHus({ farg: f, hojd: b.hojd, ring: b.ring }, skylt);
        if (svar.ok) setHus(svar.hus);
        else setBesked({ ok: false, text: svar.fel });
    };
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
    const hitta = async () => {
        setUpptagen('hitta');
        setBesked(null);
        try {
            const { hamtaByggnader } = await import('@/utils/byggnad');
            const hittade = await hamtaByggnader(skylt.lat, skylt.lng);
            setVal(hittade);
            setIndex(0);
            if (hittade.length) sättHus(hittade[0], farg);
            else setBesked({ ok: false, text: 'Vi hittade inget hus intill skylten. Flytta skylten till ditt hus, eller skriv till hej@vadkul.se.' });
        } catch {
            setBesked({ ok: false, text: 'Kartan svarar inte just nu. Försök igen om en stund.' });
        } finally {
            setUpptagen(null);
        }
    };
    const nästa = () => {
        if (!val?.length) return;
        const i = (index + 1) % val.length;
        setIndex(i);
        sättHus(val[i], farg);
    };
    const väljFärg = (f: HusFarg) => {
        setFarg(f);
        if (hus) setHus({ ...hus, farg: f });
    };
    const ändraRad = (id: string, del: Partial<VaruRad>) => setRader(prev => prev.map(r => (r.id === id ? { ...r, ...del } : r)));
    const läggTill = () => setRader(prev => [...prev, {
        id: nyttVaruId(crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32), namn: '', pris: '', lank: '',
    }]);

    const ändrat = JSON.stringify(hus) !== JSON.stringify(skylt.hyrtHus ?? null)
        || JSON.stringify(rader) !== JSON.stringify(sparade.map(radAv));
    const spara = () => jobba('spara', async () => {
        // Samma kontroll som servern, så felet kommer direkt.
        const varor = lasVaror(tillVaror(rader));
        if (!varor.ok) throw new Error(varor.fel);
        const ny = await sparaHus(skylt.skyltId, hus, varor.varor);
        onSkylt(ny);
        setHus(ny.hyrtHus ?? null);
        setRader((ny.varor ?? []).map(radAv));
        return 'Sparat. Kartan visar det inom tio minuter.';
    });
    const bild = (id: string, fil: File | undefined) => {
        if (!fil) return;
        void jobba(`bild-${id}`, async () => {
            const skalad = await skalaSkyltBild(fil);
            if (!skalad) throw new Error('Bilden blev för stor. Prova en enklare bild.');
            onSkylt(await skickaVaruBild(uid, skylt.skyltId, id, skalad.blob, skalad.typ));
            return 'Tack! Vi granskar bilden innan den syns, oftast inom ett dygn.';
        });
    };

    return (
        <div className="mt-6">
            <h3 className="text-sm font-black text-slate-900 dark:text-white">Mitt hus</h3>
            <p className={`mt-1 ${BODY}`}>Ditt hus får din färg på kartan. Trycker man på det syns dina varor.</p>

            {hus && <div className="mt-3"><HusBild hus={hus} /></div>}
            <div className="mt-3 flex flex-wrap items-center gap-3">
                <button type="button" onClick={() => void hitta()} disabled={!!upptagen} className={QUIET_BUTTON}>
                    {upptagen === 'hitta' && <Loader2 size={15} className="animate-spin" aria-hidden />} {hus ? 'Välj byggnad igen' : 'Hitta mitt hus'}
                </button>
                {val && val.length > 1 && (
                    <button type="button" onClick={nästa} disabled={!!upptagen} className="text-sm font-bold text-slate-600 dark:text-zinc-300 underline">
                        Fel hus? Visa nästa ({index + 1} av {val.length})
                    </button>
                )}
                {hus && (
                    <button type="button" onClick={() => { setHus(null); setVal(null); }} disabled={!!upptagen} className="text-sm font-bold text-slate-500 dark:text-zinc-400 underline">
                        Ta bort huset
                    </button>
                )}
            </div>
            {hus && (
                <div role="radiogroup" aria-label="Husets färg" className="mt-3 flex flex-wrap gap-2">
                    {HUS_FARG_NYCKLAR.map(f => (
                        <button
                            key={f} type="button" role="radio" aria-checked={farg === f} aria-label={HUS_FARGER[f].namn} title={HUS_FARGER[f].namn}
                            onClick={() => väljFärg(f)}
                            style={{ background: `linear-gradient(${HUS_FARGER[f].tak} 0 30%, ${HUS_FARGER[f].vagg} 30%)` }}
                            className={`h-10 w-10 rounded-xl ${farg === f ? 'ring-2 ring-[#c98a0c] ring-offset-2 dark:ring-offset-zinc-900' : 'ring-1 ring-slate-300 dark:ring-zinc-700'}`}
                        />
                    ))}
                </div>
            )}

            <h4 className="mt-5 text-sm font-black text-slate-900 dark:text-white">Skyltfönstret</h4>
            <p className={`mt-1 ${SMALL}`}>Högst {VAROR_MAX} varor. Köpet sker hos dig: länka till varan i din butik.</p>
            <ul className="mt-3 flex flex-col gap-3">
                {rader.map((r, i) => {
                    const sparad = sparade.find(v => v.id === r.id);
                    const inskick = skylt.varuInskick?.[r.id];
                    return (
                        <li key={r.id} className="rounded-2xl px-4 py-3.5 ring-1 ring-slate-200 dark:ring-zinc-700">
                            <div className="grid gap-3 sm:grid-cols-[1fr_7rem]">
                                <label className={LABEL}>
                                    Vara {i + 1}
                                    <input className={FIELD} value={r.namn} maxLength={VARA_NAMN_MAX} onChange={e => ändraRad(r.id, { namn: e.target.value })} />
                                </label>
                                <label className={LABEL}>
                                    Pris i kronor
                                    <input className={FIELD} value={r.pris} inputMode="numeric" onChange={e => ändraRad(r.id, { pris: e.target.value })} placeholder="Valfritt" />
                                </label>
                            </div>
                            <label className={`mt-3 ${LABEL}`}>
                                Länk <span className="font-medium text-slate-400 dark:text-zinc-500">(valfri)</span>
                                <input className={FIELD} value={r.lank} maxLength={VARA_LANK_MAX} inputMode="url" onChange={e => ändraRad(r.id, { lank: e.target.value })} placeholder="dinbutik.se/varan" />
                            </label>
                            <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
                                {sparad?.bild && (
                                    <img src={sparad.bild} alt="" className="h-10 w-10 rounded-lg object-cover" />
                                )}
                                {sparad ? (
                                    <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-bold text-[#a8730a] dark:text-amber-400 underline underline-offset-2">
                                        {upptagen === `bild-${r.id}` ? <Loader2 size={13} className="animate-spin" aria-hidden /> : <ImageUp size={13} aria-hidden />}
                                        {sparad.bild ? 'Byt bild' : 'Lägg till bild'}
                                        <input
                                            type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" disabled={!!upptagen}
                                            onChange={e => { bild(r.id, e.target.files?.[0]); e.target.value = ''; }}
                                        />
                                    </label>
                                ) : <span className={SMALL}>Spara varan för att lägga till en bild.</span>}
                                <button type="button" onClick={() => setRader(prev => prev.filter(x => x.id !== r.id))} className="inline-flex items-center gap-1 text-xs font-bold text-slate-500 dark:text-zinc-400 underline">
                                    <Trash2 size={12} aria-hidden /> Ta bort
                                </button>
                                {inskick && (inskick.avvisad
                                    ? <span className={FEL}>Bilden godkändes inte: {inskick.avvisad}</span>
                                    : <span className={SMALL}>Bilden väntar på granskning.</span>)}
                            </div>
                        </li>
                    );
                })}
            </ul>
            <div className="mt-3 flex flex-wrap items-center gap-3">
                {rader.length < VAROR_MAX && (
                    <button type="button" onClick={läggTill} className={QUIET_BUTTON}><Plus size={15} aria-hidden /> Lägg till vara</button>
                )}
                {ändrat && (
                    <button type="button" onClick={() => void spara()} disabled={!!upptagen} className={ACCENT_BUTTON}>
                        {upptagen === 'spara' && <Loader2 size={15} className="animate-spin" aria-hidden />} Spara huset
                    </button>
                )}
            </div>
            {besked && <p role={besked.ok ? 'status' : 'alert'} className={`mt-2 ${besked.ok ? OK : FEL}`}>{besked.text}</p>}
        </div>
    );
}
