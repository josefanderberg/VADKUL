'use client';

/**
 * Utseendet och erbjudandena (#488, #489, #500), en del av Min skylt: ägaren
 * väljer skylt eller hus, och fyller i samma kort som kunden ser, ett
 * erbjudande i taget (högst sex). Ingår i alla köpta platser. För en äldre
 * prenumeration syns det bara när tillägget är påslaget
 * (npm run skyltlogga -- <id> hus-pa).
 */
import { useMemo, useState } from 'react';
import { Loader2 } from 'lucide-react';
import {
    HUS_FARG_SKYLT, lasVaror, VAROR_MAX, type HusFarg, type SkyltFilmTyp,
} from '@vadkul/kontrakt';
import { radAv, tillVaror, type Rad } from '@/utils/husRader';
import { arFilm, lasFilmfil } from '@/utils/husFilmer';
import { tillDataUrl } from '@/utils/husBilder';
import { skalaSkyltBild } from '@/utils/skyltBild';
import type { SkyltBildTyp } from '@/utils/skyltKop';
import { skickaVaruBild, skyltFeltext, sparaHus, type MinSkylt } from '@/services/skyltService';
import Erbjudanden, { Bildruta } from './Erbjudanden';
import UtseendeVal from './UtseendeVal';
import { ACCENT_BUTTON, BODY, SMALL } from './skyltDelar';

const FEL = 'text-sm font-bold text-rose-700 dark:text-rose-400';
const OK = 'text-sm font-bold text-emerald-700 dark:text-emerald-400';

/** En vald bild eller film som syns i kortet direkt. `fil` är kvar tills den är skickad. */
interface Provad { url: string; film: boolean; fil: { blob: Blob; typ: SkyltBildTyp | SkyltFilmTyp } | null }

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
            const { url, film, fil } = provade[v.id];
            if (!fil) continue;
            try {
                onSkylt(await skickaVaruBild(uid, skylt.skyltId, v.id, fil.blob, fil.typ));
                setProvade(prev => ({ ...prev, [v.id]: { url, film, fil: null } }));
            } catch {
                setProvade(prev => Object.fromEntries(Object.entries(prev).filter(([id]) => id !== v.id)));
                throw new Error(`Det är sparat, men filen till ${v.namn} gick inte att skicka. Välj den igen.`);
            }
        }
        return väntar.length
            ? 'Sparat. Vi granskar den innan den syns, oftast inom ett dygn.'
            : 'Sparat. Kartan visar det inom tio minuter.';
    });
    const bild = (id: string, fil: File) => jobba('bild', async () => {
        const film = arFilm(fil);
        let klar: Provad['fil'];
        if (film) {
            const läst = lasFilmfil(fil);
            if (!läst.ok) throw new Error(läst.fel);
            klar = { blob: fil, typ: läst.typ };
        } else {
            klar = await skalaSkyltBild(fil);
        }
        if (!klar) throw new Error('Bilden blev för stor. Prova en enklare bild.');
        const url = film ? URL.createObjectURL(fil) : await tillDataUrl(klar.blob);
        const vad = film ? 'filmen' : 'bilden';
        // Ett osparat erbjudande finns inte på servern än: bilden väntar på Spara.
        if (!sparade.some(v => v.id === id)) {
            setProvade(prev => ({ ...prev, [id]: { url, film, fil: klar } }));
            return `Så här blir ${vad}. Spara, så skickas den till granskning.`;
        }
        onSkylt(await skickaVaruBild(uid, skylt.skyltId, id, klar.blob, klar.typ));
        setProvade(prev => ({ ...prev, [id]: { url, film, fil: null } }));
        return `Tack! Vi granskar ${vad} innan den syns, oftast inom ett dygn.`;
    });

    const bildruta = (rad: Rad) => {
        const sparad = sparade.find(v => v.id === rad.id);
        const inskick = skylt.varuInskick?.[rad.id];
        const provad = provade[rad.id];
        return (
            <>
                <Bildruta
                    farg={farg ?? HUS_FARG_SKYLT} src={provad ? (provad.film ? null : provad.url) : sparad?.bild ?? null}
                    film={provad ? (provad.film ? provad.url : null) : sparad?.film ?? null}
                    text={provad?.fil ? 'Skickas när du sparar' : inskick && !inskick.avvisad ? (inskick.film ? 'Filmen granskas' : 'Bilden granskas') : null}
                    laddar={upptagen === 'bild'} låst={!!upptagen} onFil={fil => bild(rad.id, fil)}
                />
                {inskick?.avvisad && <p className="text-xs font-bold text-rose-700">{inskick.film ? 'Filmen' : 'Bilden'} godkändes inte: {inskick.avvisad}</p>}
            </>
        );
    };
    return (
        <div className="mt-6">
            <h3 className="mb-3 text-sm font-black text-slate-900 dark:text-white">Utseende</h3>
            <UtseendeVal farg={farg} onFarg={setFarg} />
            <h3 className="mt-6 text-sm font-black text-slate-900 dark:text-white">Erbjudanden</h3>
            <p className={`mt-1 ${BODY}`}>Den som trycker på {farg ? 'huset' : 'skylten'} ser dina erbjudanden, ett i taget.</p>
            <Erbjudanden namn={skylt.namn} farg={farg ?? HUS_FARG_SKYLT} sajt={skylt.sajt} rader={rader} onRader={setRader} låst={!!upptagen} bild={bildruta} />
            <p className={`mt-3 ${SMALL}`}>Högst {VAROR_MAX} erbjudanden. En film får vara upp till 15 sekunder och spelas utan ljud. Köpet eller bokningen sker på din egen sida, så antalet kvar ändrar du själv här.</p>
            {ändrat && (
                <button type="button" onClick={() => void spara()} disabled={!!upptagen} className={`mt-3 ${ACCENT_BUTTON}`}>
                    {upptagen === 'spara' && <Loader2 size={15} className="animate-spin" aria-hidden />} Spara
                </button>
            )}
            {besked && <p role={besked.ok ? 'status' : 'alert'} className={`mt-2 ${besked.ok ? OK : FEL}`}>{besked.text}</p>}
        </div>
    );
}
