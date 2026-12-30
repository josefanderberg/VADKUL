'use client';

/** "Är du Krogen?" i platsvalet (#508): ta skylten som redan står på kartan i stället för en till. */
import { useEffect, useState } from 'react';
import type { Map } from 'maplibre-gl';
import type { SkyltSymbol } from '@vadkul/kontrakt';
import { KOP_BEHALL_PARAM, skyltKopHref } from '@/utils/skyltKop';
import { utkastetsUtseende } from '@/utils/skyltUtkast';
import { valjStalle, type Stalle } from '@/utils/stalleNara';
import { foljStallen } from './v2MapStallen';

/** Utan karta: den stora, och det man byggt läses ur utkastet. */
export default function StalleForslag({ karta, namn, symbol }: { karta?: Map; namn?: string; symbol?: SkyltSymbol | null }) {
    const [stalle, setStalle] = useState<Stalle | null>(null);
    useEffect(() => {
        const jag = namn === undefined ? utkastetsUtseende() : { namn, symbol: symbol ?? null };
        return foljStallen((stallen, punkt) => setStalle(valjStalle(stallen, punkt, jag)), karta);
    }, [karta, namn, symbol]);
    const href = stalle && skyltKopHref(stalle);
    if (!href) return null;
    return (
        <a href={`${href}&${KOP_BEHALL_PARAM}=1`} className="mt-1.5 inline-block rounded-xl bg-sky-50 px-3 py-2 text-xs font-bold text-[#006AA7] hover:bg-sky-100">
            Är du {stalle.namn}? Ta skylten som redan står här
        </a>
    );
}
