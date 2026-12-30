'use client';

/**
 * Skylten eller huset på den riktiga kartan, på köpsidan (#497, #500). Josef
 * 30/12: "på den bygg din egen kub eller hus, så ska det ju vara en riktig
 * kartbakgrund". Den valda platsen, annars besökarens stad (eller Växjö) som
 * exempel. Kartan går inte att dra i, storleken är den på stora kartan och
 * zoomen följer nivån man valt. Startar inte WebGL står den kvar på landfärgen.
 */
import { useEffect, useRef, useState } from 'react';
import { PROVHUS, SKYLT_NIVA_INFO, SPELHUS, type HusFarg, type SkyltNiva } from '@vadkul/kontrakt';
import { parseStartCity, START_CITY_KEY } from '@/utils/startCity';
import { ritaLoggskyltCanvas } from '@/components/v2/v2MapLoggskyltar';
import type { SkyltTyp } from '@/utils/skyltKop';
import { Spelhus } from './Spelhus';

/** Kartans markfärg nära (THEMEPARK_LAND_COLOR_NEAR): importen drar annars in maplibre direkt. */
const MARK = '#93c46c';
/** Strax efter att huset tänds på nivån (#498): så långt ut syns det. */
const zoomFor = (niva: SkyltNiva) => SKYLT_NIVA_INFO[niva].minZoom + 0.5;
/** Foten så långt under mitten, så att skylten eller huset hamnar mitt i rutan. */
const FOT_PX = 30;

function exempelPlats(): { lat: number; lng: number } {
    try {
        const stad = parseStartCity(localStorage.getItem(START_CITY_KEY), Date.now());
        if (stad) return stad;
    } catch { /* privat läge */ }
    return PROVHUS;
}

/** Den egna bilden på skylten, som data-URL. */
export interface SkyltLogga { url: string; fyll: boolean; ljus: boolean; fri: boolean }

/** Skylten ritad med kartans egen ritning. Utan logga står namnet på tavlan. */
function Skylt({ typ, namn, logga }: { typ: SkyltTyp; namn: string; logga: SkyltLogga | null }) {
    const ref = useRef<HTMLDivElement>(null);
    const [bild, setBild] = useState<{ url: string; img: HTMLImageElement } | null>(null);
    const url = logga?.url;
    useEffect(() => {
        if (!url) return;
        let aktuell = true;
        const img = new Image();
        img.onload = () => { if (aktuell) setBild({ url, img }); };
        img.src = url;
        return () => { aktuell = false; };
    }, [url]);
    const img = bild && bild.url === url ? bild.img : null;
    const { ljus = false, fyll = false, fri = false } = logga ?? {};
    useEffect(() => {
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
    }, [typ, namn, img, ljus, fyll, fri]);
    return <div ref={ref} role="img" aria-label={`Din skylt: ${namn}`} />;
}

export default function PlatsKarta({ farg, typ, namn, logga, plats, niva }: {
    /** Husets färg, eller null för en skylt. */
    farg: HusFarg | null; typ: SkyltTyp; namn: string; logga: SkyltLogga | null;
    niva: SkyltNiva; plats: { lat: number; lng: number } | null;
}) {
    const visatNamn = namn.trim() || 'Ditt namn';
    const ref = useRef<HTMLDivElement>(null);
    const kartaRef = useRef<import('maplibre-gl').Map | null>(null);
    const [klar, setKlar] = useState(false);
    const zoom = zoomFor(niva);
    const zoomRef = useRef(zoom);
    useEffect(() => {
        zoomRef.current = zoom;
        kartaRef.current?.easeTo({ zoom, duration: 900 });
    }, [zoom]);
    const lat = plats?.lat;
    const lng = plats?.lng;
    useEffect(() => {
        const el = ref.current;
        if (!el) return;
        let avbruten = false;
        let karta: import('maplibre-gl').Map | null = null;
        void (async () => {
            try {
                const [{ Map }, { fetchAndTransformThemeParkStyle }] = await Promise.all([
                    import('maplibre-gl'), import('@/components/v2/v2MapBaseStyles'),
                ]);
                const style = await fetchAndTransformThemeParkStyle();
                if (avbruten) return;
                const p = lat != null && lng != null ? { lat, lng } : exempelPlats();
                karta = new Map({ container: el, style, center: [p.lng, p.lat], zoom: zoomRef.current, interactive: false, attributionControl: false });
                kartaRef.current = karta;
                karta.setPadding({ top: FOT_PX * 2, bottom: 0, left: 0, right: 0 });
                karta.once('load', () => { if (!avbruten) setKlar(true); });
            } catch { /* ingen WebGL eller stil: landfärgen står kvar */ }
        })();
        return () => {
            avbruten = true;
            setKlar(false);
            kartaRef.current = null;
            karta?.remove();
        };
    }, [lat, lng]);
    return (
        <div className="relative h-64 overflow-hidden rounded-3xl lg:h-[26rem] ring-1 ring-slate-200 dark:ring-zinc-700" style={{ backgroundColor: MARK }}>
            <div
                ref={ref} aria-hidden
                className={`city-hero-map absolute inset-0 transition-opacity duration-500 [&_canvas]:absolute [&_canvas]:left-0 [&_canvas]:top-0 ${klar ? 'opacity-100' : 'opacity-0'}`}
            />
            {/* Foten står på punkten, som på kartan. */}
            <div className="absolute inset-x-0 flex justify-center" style={{ bottom: `calc(50% - ${FOT_PX}px)` }}>
                {farg
                    ? <div style={{ width: SPELHUS.bredd, height: SPELHUS.hojd }}><Spelhus farg={farg} className="h-full w-full" /></div>
                    : <Skylt typ={typ} namn={visatNamn} logga={logga} />}
            </div>
            {/* Namnet står under, utom när det redan står på skylten. */}
            {(farg || logga) && <div className="absolute inset-x-0 flex justify-center" style={{ top: `calc(50% + ${FOT_PX + 2}px)` }}>
                <span
                    className="max-w-[16rem] truncate text-[11px] font-bold text-[#12384f]"
                    style={{ textShadow: '0 0 2px #fff, 0 0 2px #fff, 0 0 3px #fff' }}
                >
                    {visatNamn}
                </span>
            </div>}
            {!plats && <span className="absolute left-2 top-2 rounded-full bg-white/90 px-2.5 py-1 text-[11px] font-bold text-slate-700">Exempelplats</span>}
            <span className="absolute right-2 top-2 rounded-full bg-white/90 px-2.5 py-1 text-[11px] font-bold text-slate-700">Syns härifrån och närmare</span>
            <span className="absolute bottom-1 right-1.5 rounded bg-white/70 px-1 text-[9px] text-slate-700">© OpenStreetMap © CARTO © OpenMapTiles</span>
        </div>
    );
}
