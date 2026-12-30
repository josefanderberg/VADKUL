'use client';

/**
 * Det man köper, som det ser ut på kartan (#497, #500): huset, skylten eller
 * den egna bilden. Köpsidans karta och platsvalet på stora kartan (#506) visar
 * samma symbol, i kartans storlek och med foten i underkanten.
 */
import { useEffect, useRef, useState } from 'react';
import { SPELHUS, type HusFarg } from '@vadkul/kontrakt';
import { Spelhus } from '@/app/(v1)/skylt/Spelhus';
import type { SkyltTyp } from '@/utils/skyltKop';
import { utkastetsUtseende, type SkyltLogga, type SkyltUtseende } from '@/utils/skyltUtkast';
import { hamtaLoggskylt, ritaLoggskyltCanvas } from './v2MapLoggskyltar';

/** Skylten ritad med kartans egen ritning. Utan logga står namnet på tavlan. */
function Skylt({ typ, namn, logga }: { typ: SkyltTyp; namn: string; logga: SkyltLogga | null }) {
    const ref = useRef<HTMLDivElement>(null);
    const [bild, setBild] = useState<{ url: string; img: HTMLImageElement | null } | null>(null);
    const url = logga?.url;
    useEffect(() => {
        if (!url) return;
        let aktuell = true;
        const img = new Image();
        img.onload = () => { if (aktuell) setBild({ url, img }); };
        img.onerror = () => { if (aktuell) setBild({ url, img: null }); };
        img.src = url;
        return () => { aktuell = false; };
    }, [url]);
    const img = bild && bild.url === url ? bild.img : null;
    // En fri bild väntas in (#507): annars blinkar en skylt med namnet till först.
    const vantar = !!url && !!logga?.fri && bild?.url !== url;
    const { ljus = false, fyll = false, fri = false } = logga ?? {};
    useEffect(() => {
        if (vantar) return;
        const pr = Math.max(2, Math.ceil(window.devicePixelRatio || 1));
        const cv = ritaLoggskyltCanvas({
            typ, namn, ...(img && ljus ? { loggaLjus: true as const } : {}), ...(img && fyll ? { loggaFyll: true as const } : {}),
            ...(img && fri ? { loggaFri: true as const } : {}),
        }, img, pr);
        if (!cv) return;
        cv.style.width = `${cv.width / pr}px`;
        cv.style.height = `${cv.height / pr}px`;
        cv.style.display = 'block';
        ref.current?.replaceChildren(cv);
    }, [typ, namn, img, ljus, fyll, fri, vantar]);
    return <div ref={ref} role="img" aria-label={`Din skylt: ${namn}`} />;
}

export function PlatsSymbol({ farg, typ, namn, logga }: { farg: HusFarg | null; typ: SkyltTyp; namn: string; logga: SkyltLogga | null }) {
    return farg
        ? <div style={{ width: SPELHUS.bredd, height: SPELHUS.hojd }}><Spelhus farg={farg} className="h-full w-full" /></div>
        : <Skylt typ={typ} namn={namn.trim() || 'Ditt namn'} logga={logga} />;
}

/** Symbolen i platsvalet: skylten man flyttar, annars den man bygger på köpsidan. */
export default function ValdSymbol({ flyttar, namn }: { flyttar: string | null; namn: string | null }) {
    const [ser, setSer] = useState<(SkyltUtseende & { typ: SkyltTyp }) | null>(null);
    useEffect(() => {
        let aktuell = true;
        void (async () => {
            const s = flyttar ? await hamtaLoggskylt(flyttar) : null;
            if (!aktuell) return;
            setSer(s ? {
                typ: s.typ, namn: s.namn, farg: s.hyrtHus?.farg ?? null,
                logga: s.logga ? { url: s.logga, fyll: !!s.loggaFyll, ljus: !!s.loggaLjus, fri: !!s.loggaFri } : null,
            } : { typ: 'verksamhet', ...(flyttar ? { farg: null, logga: null } : utkastetsUtseende()), ...(namn ? { namn } : {}) } as SkyltUtseende & { typ: SkyltTyp });
        })();
        return () => { aktuell = false; };
    }, [flyttar, namn]);
    return ser && <PlatsSymbol {...ser} />;
}
