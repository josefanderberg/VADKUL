'use client';

/**
 * Skylt eller hus, och husets färg (#500). Delas av köpet och Min skylt:
 * utseendet är ett val på samma plats, aldrig ett eget köp.
 */
import { useRef } from 'react';
import { HUS_FARG_FORST, HUS_FARG_NYCKLAR, HUS_FARGER, type HusFarg } from '@vadkul/kontrakt';
import { PitchLoggskylt } from '../evenemang/PitchSymbols';
import { Spelhus } from './Spelhus';

export default function UtseendeVal({ farg, onFarg }: { farg: HusFarg | null; onFarg: (f: HusFarg | null) => void }) {
    // Färgen man hade är kvar när man provar skylten och går tillbaka.
    const senast = useRef<HusFarg>(farg ?? HUS_FARG_FORST);
    const välj = (f: HusFarg) => { senast.current = f; onFarg(f); };
    const val = (vald: boolean) => `flex flex-1 flex-col items-center gap-2 rounded-2xl px-4 pb-3 pt-4 text-sm font-black text-slate-900 dark:text-white transition ${vald
        ? 'bg-amber-50 dark:bg-amber-500/10 ring-2 ring-[#c98a0c]'
        : 'bg-white dark:bg-zinc-900 ring-1 ring-slate-200 dark:ring-zinc-800 hover:ring-slate-300 dark:hover:ring-zinc-600'}`;
    return (
        <>
            <div role="radiogroup" aria-label="Utseende" className="flex gap-2.5">
                <button type="button" role="radio" aria-checked={!!farg} onClick={() => välj(senast.current)} className={val(!!farg)}>
                    <span className="flex h-14 items-center"><Spelhus farg={farg ?? HUS_FARG_FORST} className="h-14" /></span> Hus
                </button>
                <button type="button" role="radio" aria-checked={!farg} onClick={() => onFarg(null)} className={val(!farg)}>
                    <span className="flex h-14 items-center"><PitchLoggskylt size={56} /></span> Skylt
                </button>
            </div>
            {farg && (
                <div role="radiogroup" aria-label="Husets färg" className="mt-3 grid grid-cols-8 gap-1.5">
                    {HUS_FARG_NYCKLAR.map(f => (
                        <button
                            key={f} type="button" role="radio" aria-checked={farg === f} aria-label={HUS_FARGER[f].namn} title={HUS_FARGER[f].namn}
                            onClick={() => välj(f)}
                            className={`flex aspect-square items-center justify-center rounded-xl bg-[#e4ecda] p-1 transition ${farg === f ? 'ring-2 ring-[#c98a0c]' : 'hover:brightness-95'}`}
                        >
                            <Spelhus farg={f} className="h-full w-full" />
                        </button>
                    ))}
                </div>
            )}
        </>
    );
}
