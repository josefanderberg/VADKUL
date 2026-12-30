'use client';

/**
 * Mitt hus (#488, #489), en del av Min skylt: företaget får ett spelhus på
 * kartan i sin färg och fyller i samma kort som kunden ser, ett erbjudande i
 * taget (högst sex). Syns bara när tillägget är påslaget för skylten
 * (npm run skyltlogga -- <id> hus-pa).
 */
import { useMemo, useState } from 'react';
import { Loader2 } from 'lucide-react';
import {
    HUS_FARG_FORST, HUS_FARG_NYCKLAR, HUS_FARGER, lasVaror, VAROR_MAX, type HusFarg,
} from '@vadkul/kontrakt';
import { radAv, tillVaror, type Rad } from '@/utils/husRader';
import { tillDataUrl } from '@/utils/husBilder';
import { skalaSkyltBild } from '@/utils/skyltBild';
import type { SkyltBildTyp } from '@/utils/skyltKop';
import { skickaVaruBild, skyltFeltext, sparaHus, type MinSkylt } from '@/services/skyltService';
import Erbjudanden, { Bildruta } from './Erbjudanden';
import { Spelhus } from './Spelhus';
import { ACCENT_BUTTON, BODY, SMALL } from './skyltDelar';

const FEL = 'text-sm font-bold text-rose-700 dark:text-rose-400';
const OK = 'text-sm font-bold text-emerald-700 dark:text-emerald-400';

/** En vald bild som syns i kortet direkt. `fil` är kvar tills den är skickad. */
interface Provad { url: string; fil: { blob: Blob; typ: SkyltBildTyp } | null }

export default function MittHus({ skylt, uid, onSkylt }: { skylt: MinSkylt; uid: string; onSkylt: (s: MinSkylt) => void }) {
    const sparade = useMemo(() => skylt.varor ?? [], [skylt.varor]);
    const [farg, setFarg] = useState<HusFarg | null>(skylt.hyrtHus?.farg ?? null);
    const [rader, setRader] = useState<Rad[]>(() => sparade.map(radAv));
    const [provade, setProvade] = useState<Record<string, Provad>>({});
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
    const ändrat = farg !== (skylt.hyrtHus?.farg ?? null) || JSON.stringify(rader) !== JSON.stringify(sparade.map(radAv));
    const spara = () => jobba('spara', async () => {
        // Samma kontroll som servern, så felet kommer direkt.
        const varor = lasVaror(tillVaror(rader));
        if (!varor.ok) throw new Error(varor.fel);
        const ny = await sparaHus(skylt.skyltId, farg ? { farg } : null, varor.varor);
        onSkylt(ny);
        setFarg(ny.hyrtHus?.farg ?? null);
        setRader((ny.varor ?? []).map(radAv));
        const väntar = (ny.varor ?? []).filter(v => provade[v.id]?.fil);
        for (const v of väntar) {
            const { url, fil } = provade[v.id];
            if (!fil) continue;
            try {
                onSkylt(await skickaVaruBild(uid, skylt.skyltId, v.id, fil.blob, fil.typ));
                setProvade(prev => ({ ...prev, [v.id]: { url, fil: null } }));
            } catch {
                setProvade(prev => Object.fromEntries(Object.entries(prev).filter(([id]) => id !== v.id)));
                throw new Error(`Huset är sparat, men bilden till ${v.namn} gick inte att skicka. Välj den igen.`);
            }
        }
        return väntar.length
            ? 'Sparat. Vi granskar bilden innan den syns, oftast inom ett dygn.'
            : 'Sparat. Kartan visar det inom tio minuter.';
    });
    const bild = (id: string, fil: File) => jobba('bild', async () => {
        const skalad = await skalaSkyltBild(fil);
        if (!skalad) throw new Error('Bilden blev för stor. Prova en enklare bild.');
        const url = await tillDataUrl(skalad.blob);
        // Ett osparat erbjudande finns inte på servern än: bilden väntar på Spara.
        if (!sparade.some(v => v.id === id)) {
            setProvade(prev => ({ ...prev, [id]: { url, fil: skalad } }));
            return 'Så här blir bilden. Spara huset, så skickas den till granskning.';
        }
        onSkylt(await skickaVaruBild(uid, skylt.skyltId, id, skalad.blob, skalad.typ));
        setProvade(prev => ({ ...prev, [id]: { url, fil: null } }));
        return 'Tack! Vi granskar bilden innan den syns, oftast inom ett dygn.';
    });

    const bildruta = (rad: Rad) => {
        const sparad = sparade.find(v => v.id === rad.id);
        const inskick = skylt.varuInskick?.[rad.id];
        return (
            <>
                <Bildruta
                    farg={farg ?? HUS_FARG_FORST} src={provade[rad.id]?.url ?? sparad?.bild ?? null}
                    text={provade[rad.id]?.fil ? 'Skickas när du sparar' : inskick && !inskick.avvisad ? 'Bilden granskas' : null}
                    laddar={upptagen === 'bild'} låst={!!upptagen} onFil={fil => bild(rad.id, fil)}
                />
                {inskick?.avvisad && <p className="text-xs font-bold text-rose-700">Bilden godkändes inte: {inskick.avvisad}</p>}
            </>
        );
    };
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
                <Erbjudanden namn={skylt.namn} farg={farg} sajt={skylt.sajt} rader={rader} onRader={setRader} låst={!!upptagen} bild={bildruta}>
                    {/* Ett köpt hus (#490) har ingen skylt att byta tillbaka till. */}
                    {!skylt.husPaket && (
                        <button type="button" onClick={() => setFarg(null)} disabled={!!upptagen} className="text-xs font-bold text-slate-500 dark:text-zinc-400 underline">Byt tillbaka till skylten</button>
                    )}
                </Erbjudanden>
            )}
            <p className={`mt-3 ${SMALL}`}>Högst {VAROR_MAX} erbjudanden. Köpet eller bokningen sker på din egen sida, så antalet kvar ändrar du själv här.</p>
            {ändrat && (
                <button type="button" onClick={() => void spara()} disabled={!!upptagen} className={`mt-3 ${ACCENT_BUTTON}`}>
                    {upptagen === 'spara' && <Loader2 size={15} className="animate-spin" aria-hidden />} Spara huset
                </button>
            )}
            {besked && <p role={besked.ok ? 'status' : 'alert'} className={`mt-2 ${besked.ok ? OK : FEL}`}>{besked.text}</p>}
        </div>
    );
}
