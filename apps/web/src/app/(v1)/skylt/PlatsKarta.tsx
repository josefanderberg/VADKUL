'use client';

/**
 * Skylten eller huset på den riktiga kartan, på köpsidan (#497, #500). Josef
 * 30/12: "på den bygg din egen kub eller hus, så ska det ju vara en riktig
 * kartbakgrund". Den valda platsen, annars besökarens stad (eller Växjö) som
 * exempel. Storleken är den på stora kartan och zoomen följer nivån man valt.
 * Startar inte WebGL står den kvar på landfärgen.
 *
 * Platsen flyttas direkt här (#508, Josef 30/12: "man ska väl kunna flytta var
 * man vill vara på kartan direkt på kartan längst upp"): skylten står still och
 * kartan dras under den. Ett tryck, eller ett drag med musen, börjar flytten.
 * Fram till dess rullar ett finger sidan, inte kartan.
 *
 * Ett klick på huset öppnar kortet som på stora kartan (#520), med det som är
 * ifyllt men inte sparat. Rutan växer så att hela kortet ryms ovanför huset.
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Eye, Minus, Move, Plus } from 'lucide-react';
import { PROVHUS, SKYLT_NIVA_INFO, type HusFarg, type SkyltNiva, type SkyltSymbol, type Vara } from '@vadkul/kontrakt';
import type { Loggskylt } from '@/utils/loggskyltar';
import { parseStartCity, START_CITY_KEY } from '@/utils/startCity';
import { PlatsSymbol } from '@/components/v2/PlatsSymbol';
import StalleForslag from '@/components/v2/StalleForslag';
import type { SkyltTyp } from '@/utils/skyltKop';
import type { SkyltLogga } from '@/utils/skyltUtkast';

/** Kartans markfärg nära (THEMEPARK_LAND_COLOR_NEAR): importen drar annars in maplibre direkt. */
const MARK = '#93c46c';
/** Strax efter att huset tänds på nivån (#498): så långt ut syns det. */
const zoomFor = (niva: SkyltNiva) => SKYLT_NIVA_INFO[niva].minZoom + 0.5;
/** Foten så långt under mitten, så att skylten eller huset hamnar mitt i rutan. */
const FOT_PX = 30;
/** Flytten börjar på gatunivå, där ställena syns, och en punkt från längre ut är för grov. */
const FLYTT_ZOOM = 17;
const FLYTT_MIN_ZOOM = 15;
/** Med kortet öppet: foten så långt från rutans underkant, och luften ovanför kortet. */
const KORT_FOT_PX = 64;
const KORT_LUFT_PX = 16;
const PILL = 'pointer-events-auto inline-flex items-center gap-1.5 rounded-full bg-white px-4 py-2 text-sm font-black text-[#006AA7] shadow-md hover:bg-slate-50';
const RUND = 'flex h-10 w-10 items-center justify-center rounded-full bg-white text-slate-800 shadow-md hover:bg-slate-50';

const PROVHUS_PUNKT = { lat: PROVHUS.lat, lng: PROVHUS.lng };

function exempelPlats(): { lat: number; lng: number } {
    try {
        const stad = parseStartCity(localStorage.getItem(START_CITY_KEY), Date.now());
        if (stad) return stad;
    } catch { /* privat läge */ }
    return PROVHUS;
}

export default function PlatsKarta({ farg, typ, namn, logga, symbol = null, plats, niva, onPlats, flyttar = false, onFlyttar, forslag = false, kort, visaKort }: {
    /** Husets färg, eller null för en skylt. */
    farg: HusFarg | null; typ: SkyltTyp; namn: string; logga: SkyltLogga | null;
    symbol?: SkyltSymbol | null;
    niva: SkyltNiva; plats: { lat: number; lng: number } | null;
    /** Ny punkt medan man flyttar. Utan den går platsen inte att flytta. */
    onPlats?: (p: { lat: number; lng: number }) => void;
    flyttar?: boolean; onFlyttar?: (flyttar: boolean) => void;
    /** Föreslå matställen som redan står på kartan. */
    forslag?: boolean;
    /** Det ifyllda som kortet visar, utöver namnet och utseendet. */
    kort: { varor: Vara[]; adress: string; sajt: string | null };
    /** Steget med erbjudandena: kortet öppnas direkt, och igen efter ett val om man stängt det. */
    visaKort: boolean;
}) {
    const visatNamn = namn.trim() || 'Ditt namn';
    const ref = useRef<HTMLDivElement>(null);
    const [klar, setKlar] = useState(false);
    const [karta, setKarta] = useState<import('maplibre-gl').Map | null>(null);
    const [grov, setGrov] = useState(false);
    const zoom = zoomFor(niva);
    // Kartan skapas en gång och läser det senaste härifrån.
    const nu = useRef({ zoom, plats, flyttar, onPlats, onFlyttar });
    useEffect(() => { nu.current = { zoom, plats, flyttar, onPlats, onFlyttar }; });
    // Josef 30/12: "erbjudandet kan ju direkt visas när man kommer till steg 2
    // eller när man valt något". Text räknas inte: den som stängt kortet får skriva i fred.
    const valt = visaKort ? JSON.stringify(kort.varor.map(v => [v.id, v.bild, v.film, v.knapp])) : null;
    const [oppet, setOppet] = useState(visaKort);
    const [settVal, setSettVal] = useState(valt);
    if (valt !== settVal) {
        setSettVal(valt);
        setOppet(visaKort);
    }
    const kortOppet = oppet && !flyttar;
    const oppetNu = useRef(false);
    useEffect(() => { oppetNu.current = kortOppet; }, [kortOppet]);
    const symbolRef = useRef<HTMLDivElement>(null);
    const stapelRef = useRef<HTMLDivElement>(null);
    /** Rutans minsta höjd medan kortet är öppet. */
    const [kortHojd, setKortHojd] = useState(0);
    /** Har man själv rört kartan sedan flytten började? Vår egen inzoomning är inget val. */
    const rord = useRef(false);
    useEffect(() => {
        const el = ref.current;
        if (!el) return;
        let avbruten = false;
        let k: import('maplibre-gl').Map | null = null;
        void (async () => {
            try {
                const [{ Map }, { fetchAndTransformThemeParkStyle }, { attachPoiSignImages }] = await Promise.all([
                    import('maplibre-gl'), import('@/components/v2/v2MapBaseStyles'), import('@/components/v2/v2MapPoiSignImages'),
                ]);
                const style = await fetchAndTransformThemeParkStyle();
                if (avbruten) return;
                const p = nu.current.plats ?? exempelPlats();
                const ny = new Map({
                    container: el, style, center: [p.lng, p.lat], zoom: nu.current.zoom, attributionControl: false,
                    dragRotate: false, touchPitch: false, pitchWithRotate: false, boxZoom: false, keyboard: false, doubleClickZoom: false,
                    scrollZoom: false, touchZoomRotate: false, dragPan: false,
                });
                k = ny;
                attachPoiSignImages(ny);
                ny.setPadding({ top: FOT_PX * 2, bottom: 0, left: 0, right: 0 });
                ny.once('load', () => { if (!avbruten) setKlar(true); });
                const paSymbolen = (e: MouseEvent) => {
                    const r = symbolRef.current?.getBoundingClientRect();
                    return !!r && !nu.current.flyttar && e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
                };
                ny.on('mousemove', e => { ny.getCanvas().style.cursor = paSymbolen(e.originalEvent) ? 'pointer' : ''; });
                // Som på stora kartan: huset öppnar kortet, och ett tryck bredvid stänger det.
                ny.on('click', e => {
                    if (paSymbolen(e.originalEvent)) return setOppet(o => !o);
                    if (oppetNu.current) return setOppet(false);
                    if (nu.current.onPlats && !nu.current.flyttar) nu.current.onFlyttar?.(true);
                });
                ny.on('movestart', e => { if (e.originalEvent) rord.current = true; });
                ny.on('dragend', () => { if (!nu.current.flyttar) nu.current.onFlyttar?.(true); });
                ny.on('moveend', () => {
                    setGrov(ny.getZoom() < FLYTT_MIN_ZOOM);
                    if (!nu.current.flyttar || !rord.current || ny.getZoom() < FLYTT_MIN_ZOOM) return;
                    const c = ny.getCenter();
                    nu.current.onPlats?.({ lat: c.lat, lng: c.lng });
                });
                setKarta(ny);
            } catch { /* ingen WebGL eller stil: landfärgen står kvar */ }
        })();
        return () => {
            avbruten = true;
            setKlar(false);
            setKarta(null);
            k?.remove();
        };
    }, []);
    const kanFlyttas = !!onPlats;
    useEffect(() => {
        if (!karta) return;
        const mus = window.matchMedia('(pointer: fine)').matches;
        if (kanFlyttas && (flyttar || mus)) karta.dragPan.enable();
        else karta.dragPan.disable();
        if (flyttar) {
            // Kring mitten: punkten ligger kvar medan man zoomar.
            karta.scrollZoom.enable({ around: 'center' });
            karta.touchZoomRotate.enable({ around: 'center' });
            karta.touchZoomRotate.disableRotation();
        } else {
            karta.scrollZoom.disable();
            karta.touchZoomRotate.disable();
            rord.current = false;
        }
    }, [karta, flyttar, kanFlyttas]);
    useEffect(() => {
        const el = stapelRef.current;
        if (!kortOppet || !el) return;
        const mat = () => setKortHojd(el.offsetHeight + KORT_FOT_PX + KORT_LUFT_PX);
        mat();
        const ro = new ResizeObserver(mat);
        ro.observe(el);
        return () => ro.disconnect();
    }, [kortOppet]);
    // Punkten på kartan följer husets fot när rutan växer. Före zoomen nedan, som annars avbryts.
    useLayoutEffect(() => {
        const el = ref.current;
        if (!karta || !el) return;
        karta.resize();
        const top = kortOppet ? Math.max(0, el.clientHeight - 2 * KORT_FOT_PX) : FOT_PX * 2;
        karta.jumpTo({ padding: { top, bottom: 0, left: 0, right: 0 }, ...(flyttar ? {} : { zoom: nu.current.zoom }) });
    }, [karta, kortOppet, kortHojd, flyttar]);
    useEffect(() => {
        karta?.easeTo({ zoom: flyttar ? FLYTT_ZOOM : zoom, duration: 900 });
    }, [karta, zoom, flyttar]);
    const lat = plats?.lat;
    const lng = plats?.lng;
    useEffect(() => {
        if (!karta || lat == null || lng == null) return;
        const c = karta.getCenter();
        // Den egna flytten är redan där.
        if (Math.abs(c.lat - lat) < 2e-6 && Math.abs(c.lng - lng) < 2e-6) return;
        rord.current = false;
        karta.jumpTo({ center: [lng, lat] });
    }, [karta, lat, lng]);
    const slutaFlytta = () => {
        if (!karta) return;
        const c = karta.getCenter();
        // Klar utan att ha rört kartan är ett val bara när ingen plats finns.
        if (!plats || rord.current) onPlats?.({ lat: c.lat, lng: c.lng });
        setOppet(false);
        onFlyttar?.(false);
    };
    const skylt: Loggskylt = {
        skyltId: 'forhand', typ, namn: visatNamn, ...(plats ?? PROVHUS_PUNKT), till: null, niva,
        ...(kort.adress.trim() ? { adress: kort.adress.trim() } : {}), ...(kort.sajt ? { sajt: kort.sajt } : {}),
        ...(symbol ? { symbol } : {}), ...(kort.varor.length ? { varor: kort.varor } : {}),
        ...(farg ? { hyrtHus: { farg } } : logga ? { logga: logga.url, ...(logga.ljus ? { loggaLjus: true as const } : {}) } : {}),
    };
    return (
        <div className={`relative overflow-hidden rounded-3xl lg:h-[26rem] ${flyttar ? 'h-[24rem] ring-2 ring-[#006AA7]' : 'h-64 ring-1 ring-slate-200 dark:ring-zinc-700'}`} style={{ backgroundColor: MARK, ...(kortOppet ? { minHeight: kortHojd } : {}) }}>
            <div
                ref={ref} aria-hidden
                className={`plats-karta ${flyttar ? 'flyttar' : ''} absolute inset-0 transition-opacity duration-500 [&_canvas]:absolute [&_canvas]:left-0 [&_canvas]:top-0 ${klar ? 'opacity-100' : 'opacity-0'}`}
            />
            {/* Foten står på punkten, som på kartan. */}
            <div ref={stapelRef} className="pointer-events-none absolute inset-x-0 z-10 flex flex-col items-center" style={{ bottom: kortOppet ? KORT_FOT_PX : `calc(50% - ${FOT_PX}px)` }}>
                {kortOppet && <Forhandskort skylt={skylt} />}
                <div ref={symbolRef}><PlatsSymbol farg={farg} typ={typ} namn={namn} logga={logga} symbol={symbol} /></div>
            </div>
            {/* Namnet står under, utom när det redan står på skylten. */}
            {(farg || logga) && <div className="pointer-events-none absolute inset-x-0 flex justify-center" style={{ top: kortOppet ? `calc(100% - ${KORT_FOT_PX - 2}px)` : `calc(50% + ${FOT_PX + 2}px)` }}>
                <span
                    className="max-w-[16rem] truncate text-[11px] font-bold text-[#12384f]"
                    style={{ textShadow: '0 0 2px #fff, 0 0 2px #fff, 0 0 3px #fff' }}
                >
                    {visatNamn}
                </span>
            </div>}
            {!plats && !flyttar && !kortOppet && <span className="pointer-events-none absolute left-2 top-2 rounded-full bg-white/90 px-2.5 py-1 text-[11px] font-bold text-slate-700">Exempelplats</span>}
            {!flyttar && !kortOppet && <span className="pointer-events-none absolute right-2 top-2 rounded-full bg-white/90 px-2.5 py-1 text-[11px] font-bold text-slate-700">Syns härifrån och närmare</span>}
            <span className="pointer-events-none absolute bottom-1 right-1.5 rounded bg-white/70 px-1 text-[9px] text-slate-700">© OpenStreetMap © CARTO © OpenMapTiles</span>
            {flyttar ? klar && karta && kanFlyttas && (
                <>
                    <div className="absolute inset-x-3 top-3 flex flex-col items-center text-center">
                        <p className="pointer-events-none rounded-full bg-white/95 px-3 py-1.5 text-xs font-bold text-slate-800 shadow-sm">Dra kartan tills den står rätt</p>
                        {forslag && !grov && <StalleForslag karta={karta} namn={namn} symbol={symbol} />}
                    </div>
                    <div className="absolute bottom-6 right-3 flex flex-col gap-2">
                        <button type="button" aria-label="Zooma in" onClick={() => karta.zoomIn()} className={RUND}><Plus size={18} aria-hidden /></button>
                        <button type="button" aria-label="Zooma ut" onClick={() => karta.zoomOut()} className={RUND}><Minus size={18} aria-hidden /></button>
                    </div>
                    <div className="pointer-events-none absolute inset-x-0 bottom-6 flex justify-center">
                        <button type="button" onClick={slutaFlytta} disabled={grov} className="pointer-events-auto rounded-full bg-[#006AA7] px-6 py-2.5 text-sm font-black text-white shadow-md hover:bg-[#00588a] disabled:bg-slate-500">
                            {grov ? 'Zooma in lite till' : 'Klar'}
                        </button>
                    </div>
                </>
            ) : (
                <div className={`pointer-events-none absolute inset-x-0 flex justify-center gap-2 ${kortOppet ? 'bottom-1.5' : 'bottom-5'}`}>
                    <button type="button" aria-expanded={kortOppet} onClick={() => setOppet(!kortOppet)} className={PILL}>
                        <Eye size={14} strokeWidth={2.5} aria-hidden /> {kortOppet ? 'Stäng annonsen' : 'Visa annonsen'}
                    </button>
                    {klar && karta && kanFlyttas && !kortOppet && (
                        <button type="button" onClick={() => onFlyttar?.(true)} className={PILL}>
                            <Move size={14} strokeWidth={2.5} aria-hidden /> {plats ? 'Flytta' : 'Välj din plats'}
                        </button>
                    )}
                </div>
            )}
        </div>
    );
}

/** Kartans riktiga kort (v2MapPoiSignPopup), ritat om när något i formuläret ändras. */
function Forhandskort({ skylt }: { skylt: Loggskylt }) {
    const ref = useRef<HTMLDivElement>(null);
    /** Erbjudandet man bläddrat till står kvar medan man skriver. */
    const visat = useRef(0);
    const nyckel = JSON.stringify(skylt);
    useEffect(() => {
        let aktuell = true;
        void import('@/components/v2/v2MapPoiSignPopup').then(({ forhandskort }) => {
            if (!aktuell) return;
            ref.current?.replaceChildren(forhandskort(JSON.parse(nyckel) as Loggskylt, { start: visat.current, onByt: i => { visat.current = i; } }));
        }, () => { /* nätet föll bort: rutan står tom */ });
        return () => { aktuell = false; };
    }, [nyckel]);
    return (
        <div className={`vadkul-skylt-popup pointer-events-auto flex flex-col items-center ${skylt.varor ? 'vadkul-huskort' : 'max-w-[220px]'}`}>
            <div ref={ref} className="maplibregl-popup-content bg-white" />
            <div aria-hidden className="border-x-[10px] border-t-[10px] border-x-transparent border-t-white" />
        </div>
    );
}
