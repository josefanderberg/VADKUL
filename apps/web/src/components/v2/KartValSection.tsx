'use client';

/**
 * "Kartan visar" i profilpanelen (#459, Josef 16/12: "kan du göra så man har
 * alternativ för vilka skyltar som man visar, och om man vill ha väder och
 * moln. så man kan bestämma det själv i profilen."): brytare för vädret och
 * molnen, och en mapp med en brytare per skylttyp. Skyltraderna bär samma
 * vägmärke som kartan ritar (drawSignPlate), så man känner igen dem.
 *
 * Reglerna bor i kontraktets kartVal.ts; sidan håller valet (hooks/useKartVal)
 * och sparar det på enheten och kontot.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ChevronDown, Cloud, CloudSun, Signpost } from 'lucide-react';
import { POI_SIGN_KEYS, POI_SIGN_LABELS, type PoiSignKey } from '@/utils/mapPoiSigns';
import { allaSkyltar, skyltarSomSyns, vaxlaSkylt, type KartVal } from '@/utils/kartVal';
import { drawSignPlate } from './v2MapPoiSignImages';

/** Ikonkolumnens bredd: lucide-ikonerna och vägmärkena står i samma lod. */
const IKON_BOX = 20;
const PLATTA = 16;

/** Vägmärket (plattan med motivet) i listans storlek, med luft för skuggan. */
function SkyltIkon({ skylt }: { skylt: PoiSignKey }) {
    const ref = useRef<HTMLCanvasElement>(null);
    useEffect(() => {
        const cv = ref.current;
        const ctx = cv?.getContext('2d');
        if (!cv || !ctx) return;
        const dpr = Math.min(3, window.devicePixelRatio || 1);
        cv.width = Math.round(IKON_BOX * dpr);
        cv.height = Math.round(IKON_BOX * dpr);
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, IKON_BOX, IKON_BOX);
        const x = (IKON_BOX - PLATTA) / 2;
        try { drawSignPlate(ctx, x, x - 1, PLATTA, skylt); } catch { /* en ikon får aldrig fälla panelen */ }
    }, [skylt]);
    return <canvas ref={ref} aria-hidden className="shrink-0" style={{ width: IKON_BOX, height: IKON_BOX }} />;
}

function ValRad({ ikon, label, hint, on, onToggle }: {
    ikon: ReactNode; label: string; hint?: string; on: boolean; onToggle: () => void;
}) {
    return (
        <button
            type="button"
            role="switch"
            aria-checked={on}
            onClick={onToggle}
            className="w-full flex items-center gap-3 px-4 py-2.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors"
        >
            <span aria-hidden className="w-5 flex items-center justify-center shrink-0">{ikon}</span>
            <span className="flex-1 min-w-0">
                <span className="block text-sm font-bold text-slate-700 dark:text-slate-200">{label}</span>
                {hint && <span className="block text-[11px] font-medium text-slate-500 dark:text-slate-400">{hint}</span>}
            </span>
            <span
                aria-hidden
                className={`relative inline-flex h-5 w-9 shrink-0 rounded-full transition-colors ${on ? 'bg-emerald-500' : 'bg-slate-300 dark:bg-slate-600'}`}
            >
                <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-transform ${on ? 'translate-x-[18px]' : 'translate-x-0.5'}`} />
            </span>
        </button>
    );
}

/** Profilpanelen ritar sektionen bara när den är öppen, så mappen är ihopfälld
 *  varje gång panelen öppnas. */
export default function KartValSection({ val, onChange }: {
    val: KartVal;
    onChange: (next: KartVal) => void;
}) {
    const [skyltarOpen, setSkyltarOpen] = useState(false);
    const allaSyns = val.doldaSkyltar.length === 0;
    const ingaSyns = val.doldaSkyltar.length === POI_SIGN_KEYS.length;

    return (
        <div className="border-t border-slate-100 dark:border-slate-800">
            <div className="px-4 pt-3 pb-1.5">
                <span className="text-[10px] font-black uppercase tracking-widest text-slate-500">
                    Kartan visar
                </span>
            </div>
            <ValRad
                ikon={<CloudSun size={16} className="text-[#006AA7]" />}
                label="Väder"
                hint="Snö, regn och sol över kartan"
                on={val.vader}
                onToggle={() => onChange({ ...val, vader: !val.vader })}
            />
            <ValRad
                ikon={<Cloud size={16} className="text-[#006AA7]" />}
                label="Moln"
                on={val.moln}
                onToggle={() => onChange({ ...val, moln: !val.moln })}
            />
            <button
                type="button"
                onClick={() => setSkyltarOpen(o => !o)}
                aria-expanded={skyltarOpen}
                aria-controls="profil-skyltar"
                className="w-full flex items-center gap-3 px-4 py-2.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors"
            >
                <span aria-hidden className="w-5 flex items-center justify-center shrink-0">
                    <Signpost size={16} className="text-[#006AA7]" />
                </span>
                <span className="flex-1 text-sm font-bold text-slate-700 dark:text-slate-200">Skyltar</span>
                <span className="text-xs font-bold text-slate-500 dark:text-slate-400">{skyltarSomSyns(val)}</span>
                <ChevronDown
                    size={16}
                    aria-hidden
                    className={`text-slate-400 shrink-0 transition-transform duration-200 ${skyltarOpen ? 'rotate-180' : ''}`}
                />
            </button>
            {skyltarOpen && (
                <div id="profil-skyltar" className="bg-slate-50/70 dark:bg-slate-800/30 pb-1">
                    <div className="flex justify-end gap-4 px-4 pt-1.5 pb-0.5">
                        <button
                            type="button"
                            disabled={allaSyns}
                            onClick={() => onChange(allaSkyltar(val, true))}
                            className="text-xs font-bold text-[#006AA7] disabled:text-slate-400 disabled:cursor-default"
                        >
                            Visa alla
                        </button>
                        <button
                            type="button"
                            disabled={ingaSyns}
                            onClick={() => onChange(allaSkyltar(val, false))}
                            className="text-xs font-bold text-[#006AA7] disabled:text-slate-400 disabled:cursor-default"
                        >
                            Dölj alla
                        </button>
                    </div>
                    {POI_SIGN_KEYS.map(key => (
                        <ValRad
                            key={key}
                            ikon={<SkyltIkon skylt={key} />}
                            label={POI_SIGN_LABELS[key]}
                            on={!val.doldaSkyltar.includes(key)}
                            onToggle={() => onChange(vaxlaSkylt(val, key))}
                        />
                    ))}
                </div>
            )}
        </div>
    );
}
