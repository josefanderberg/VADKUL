'use client';

/**
 * Hus, skylt eller egen bild (#504), och husets färg (#500). Delas av köpet och Min skylt:
 * utseendet är ett val på samma plats, aldrig ett eget köp.
 */
import { useRef } from 'react';
import { HUS_FARG_FORST, HUS_FARG_NYCKLAR, HUS_FARGER, type HusFarg } from '@vadkul/kontrakt';
import { PitchLoggskylt } from '../evenemang/PitchSymbols';
import { useExempelBild } from '@/components/v2/exempelBild';
import { VALT_KORT } from './skyltDelar';
import { Spelhus } from './Spelhus';

export default function UtseendeVal({ farg, onFarg, fri = false, onFri, kanHus = true }: {
    farg: HusFarg | null; onFarg: (f: HusFarg | null) => void;
    /** Den egna bilden i sin egen form (#504). Utan onFri visas inte valet. */
    fri?: boolean; onFri?: (fri: boolean) => void;
    /** En äldre skylt utan hustillägget väljer bara mellan skylt och bild. */
    kanHus?: boolean;
}) {
    const exempel = useExempelBild();
    // Färgen man hade är kvar när man provar skylten och går tillbaka.
    const senast = useRef<HusFarg>(farg ?? HUS_FARG_FORST);
    const välj = (f: HusFarg) => { senast.current = f; onFarg(f); };
    const val = (vald: boolean) => `flex flex-1 flex-col items-center gap-2 rounded-2xl px-2 pb-3 pt-4 text-sm font-black text-slate-900 dark:text-white transition ${vald
        ? VALT_KORT
        : 'bg-white dark:bg-zinc-900 ring-1 ring-slate-200 dark:ring-zinc-800 hover:ring-slate-300 dark:hover:ring-zinc-600'}`;
    return (
        <>
            <div role="radiogroup" aria-label="Utseende" className="flex gap-2.5">
                {kanHus && <button type="button" role="radio" aria-checked={!!farg} onClick={() => välj(senast.current)} className={val(!!farg)}>
                    <span className="flex h-14 items-center"><Spelhus farg={farg ?? HUS_FARG_FORST} className="h-14" /></span> Hus
                </button>}
                <button type="button" role="radio" aria-checked={!farg && !fri} onClick={() => { onFarg(null); onFri?.(false); }} className={val(!farg && !fri)}>
                    <span className="flex h-14 items-center"><PitchLoggskylt size={56} /></span> Skylt
                </button>
                {onFri && (
                    <button type="button" role="radio" aria-checked={!farg && fri} onClick={() => { onFarg(null); onFri(true); }} className={val(!farg && fri)}>
                        <span className="flex h-14 items-center"><img src={exempel.url} alt="" referrerPolicy="no-referrer" className={`h-11 ${exempel.profil ? 'w-11 rounded-lg object-cover' : 'w-auto'}`} /></span> Egen bild
                    </button>
                )}
            </div>
            {farg && (
                <div role="radiogroup" aria-label="Husets färg" className="mt-3 grid grid-cols-8 gap-1.5">
                    {HUS_FARG_NYCKLAR.map(f => (
                        <button
                            key={f} type="button" role="radio" aria-checked={farg === f} aria-label={HUS_FARGER[f].namn} title={HUS_FARGER[f].namn}
                            onClick={() => välj(f)}
                            className={`flex aspect-square items-center justify-center rounded-xl bg-[#e4ecda] p-1 transition ${farg === f ? 'ring-2 ring-[#006AA7]' : 'hover:brightness-95'}`}
                        >
                            <Spelhus farg={f} className="h-full w-full" />
                        </button>
                    ))}
                </div>
            )}
        </>
    );
}
