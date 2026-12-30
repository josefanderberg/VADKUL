'use client';

/**
 * Det man köper, som det ser ut på kartan (#497, #500): huset, skylten eller
 * den egna bilden. Köpsidans karta och platsvalet på stora kartan (#506) visar
 * samma symbol, i kartans storlek och med foten i underkanten.
 */
import { useEffect, useRef, useState } from 'react';
import type { HusFarg, SkyltSymbol } from '@vadkul/kontrakt';
import type { SkyltTyp } from '@/utils/skyltKop';
import { EXEMPEL_BILD, utkastetsUtseende, type SkyltLogga, type SkyltUtseende } from '@/utils/skyltUtkast';
import { useExempelBild } from './exempelBild';
import { hamtaLoggskylt, ritaLoggskyltCanvas, ritaSpelhusCanvas } from './v2MapLoggskyltar';

interface SymbolVal { farg: HusFarg | null; typ: SkyltTyp; namn: string; logga: SkyltLogga | null; symbol?: SkyltSymbol | null }

/** Ritad med kartans egen ritning. Utan logga står namnet på tavlan. */
export function PlatsSymbol({ farg, typ, namn: skrivet, logga: vald, symbol = null }: SymbolVal) {
    const namn = skrivet.trim() || 'Ditt namn';
    const logga = farg ? null : vald;
    const ref = useRef<HTMLDivElement>(null);
    const [bild, setBild] = useState<{ url: string; img: HTMLImageElement | null } | null>(null);
    const url = logga?.url;
    const reserv = !!logga?.fri;
    useEffect(() => {
        if (!url) return;
        let aktuell = true;
        const img = new Image();
        img.onload = () => { if (aktuell) setBild({ url, img }); };
        img.onerror = () => {
            if (!aktuell) return;
            // En profilbild som inte går att hämta blir molnet.
            if (reserv && !img.src.endsWith(EXEMPEL_BILD)) img.src = EXEMPEL_BILD;
            else setBild({ url, img: null });
        };
        // Googles profilbilder nekas ibland med en referrer.
        img.referrerPolicy = 'no-referrer';
        img.src = url;
        return () => { aktuell = false; };
    }, [url, reserv]);
    const img = bild && bild.url === url ? bild.img : null;
    // En fri bild väntas in (#507): annars blinkar en skylt med namnet till först.
    const vantar = !!url && !!logga?.fri && bild?.url !== url;
    const { ljus = false, fyll = false, fri = false } = logga ?? {};
    useEffect(() => {
        if (vantar) return;
        const pr = Math.max(2, Math.ceil(window.devicePixelRatio || 1));
        // Ett ställe som står på kartan har symbolen av sin typ.
        const mat = typ === 'verksamhet' ? symbol : typ;
        const cv = farg ? ritaSpelhusCanvas(farg, mat, pr) : ritaLoggskyltCanvas({
            typ, namn, ...(symbol ? { symbol } : {}), ...(img && ljus ? { loggaLjus: true as const } : {}), ...(img && fyll ? { loggaFyll: true as const } : {}),
            ...(img && fri ? { loggaFri: true as const } : {}),
        }, img, pr);
        if (!cv) return;
        cv.style.width = `${cv.width / pr}px`;
        cv.style.height = `${cv.height / pr}px`;
        cv.style.display = 'block';
        ref.current?.replaceChildren(cv);
    }, [farg, typ, symbol, namn, img, ljus, fyll, fri, vantar]);
    return <div ref={ref} role="img" aria-label={`${farg ? 'Ditt hus' : 'Din skylt'}: ${namn}`} />;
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
                typ: s.typ, namn: s.namn, farg: s.hyrtHus?.farg ?? null, symbol: s.symbol ?? null,
                logga: s.logga ? { url: s.logga, fyll: !!s.loggaFyll, ljus: !!s.loggaLjus, fri: !!s.loggaFri } : null,
            } : { typ: 'verksamhet', ...(flyttar ? { farg: null, logga: null, symbol: null } : utkastetsUtseende()), ...(namn ? { namn } : {}) } as SkyltUtseende & { typ: SkyltTyp });
        })();
        return () => { aktuell = false; };
    }, [flyttar, namn]);
    const exempel = useExempelBild().url;
    return ser && <PlatsSymbol {...ser} logga={ser.logga?.url === EXEMPEL_BILD ? { ...ser.logga, url: exempel } : ser.logga} />;
}
