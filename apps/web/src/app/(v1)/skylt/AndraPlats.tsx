'use client';

/**
 * Ändra en plats man redan har (#466, #508): /skylt/min?id=. Samma steg som
 * när man skapar den (steg.tsx), ifyllda, och en enda Spara. Platsen
 * flyttas på kartan överst. Stora kartans platsval leder hit med ?id=&lat=&lng=.
 * Allt går genom functions (callablen `skylt`), reglerna i kontraktets
 * skyltHantering.ts. Utan id visas listan på /skylt.
 */
import { useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import { Loader2, Move } from 'lucide-react';
import { HUS_FARG_SKYLT, lasVaror, VAROR_MAX, type HusPaket, type SkyltFilmTyp } from '@vadkul/kontrakt';
import {
    arEgenSkyltId, lasSkyltKopNiva, SKYLT_EGEN_TYP, SKYLT_KOP_SIDA, SKYLT_NIVA_INFO, SKYLT_SIDA, skyltNyckel,
    type SkyltBildTyp, type SkyltKopNiva,
} from '@/utils/skyltKop';
import { tillDataUrl } from '@/utils/husBilder';
import { arFilm, lasFilmfil } from '@/utils/husFilmer';
import { forhandsVaror, ifyllda, kortRader, lasLank, nyRad, tillVaror, type Rad } from '@/utils/husRader';
import { andringAv, husAndrat, valAv, type PlatsVal } from '@/utils/platsAndring';
import { skalaSkyltBild } from '@/utils/skyltBild';
import { visadLogga, visadSymbol } from '@/utils/skyltUtkast';
import {
    andraSkylt, bytSkyltNiva, forlangPlats, oppnaSkyltPortal, sagUppSkylt, skickaSkyltBild, skickaVaruBild, skyltFeltext, sparaHus,
    type MinSkylt,
} from '@/services/skyltService';
import Erbjudanden, { Bildruta } from './Erbjudanden';
import { statusText, useMinaPlatser } from './minaPlatser';
import { useExempelBild } from '@/components/v2/exempelBild';
import PlatsKarta from './PlatsKarta';
import { ACCENT_BUTTON, BODY, datum, H2, HusPaketVal, Kort, LINK, NivaVal, QUIET_BUTTON, SMALL } from './skyltDelar';
import { ByggSteg, SortVal, StegRad, Uppgifter } from './steg';
import { useSok } from './useSok';

const AuthModal = dynamic(() => import('@/components/v2/AuthModal'), { ssr: false });
const FEL = 'text-sm font-bold text-rose-700 dark:text-rose-400';
const OK = 'text-sm font-bold text-emerald-700 dark:text-emerald-400';
const TEXTKNAPP = 'text-sm font-bold text-slate-500 dark:text-zinc-400 underline';

interface Flytt { lat: number; lng: number }

/** Adressen: vilken plats, en ny punkt från kartan och delen att öppna. #skylt- är den äldre formen. */
function lasAdress(search: string, hash: string): { id: string | null; flytt: Flytt | null; del: string | null } {
    const p = new URLSearchParams(search);
    const id = skyltNyckel(p.get('id') ?? /^#skylt-(\d+)$/.exec(hash)?.[1] ?? null);
    const [lat, lng] = [Number(p.get('lat')), Number(p.get('lng'))];
    const flytt = p.has('lat') && p.has('lng') && Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : null;
    return { id, flytt, del: p.get('del') };
}

export default function AndraPlatsSida() {
    const search = useSok();
    return (
        <div className="max-w-5xl mx-auto px-5 pt-8 pb-14">
            {search === null ? <div className="min-h-[28rem]" /> : <Hamta search={search} />}
        </div>
    );
}

function Hamta({ search }: { search: string }) {
    const [{ id, flytt, del }] = useState(() => lasAdress(search, window.location.hash));
    const { uid, loading, skyltar, fel, ersatt } = useMinaPlatser();
    const [authOpen, setAuthOpen] = useState(false);
    useEffect(() => {
        if (!id) window.location.replace(SKYLT_SIDA);
    }, [id]);
    if (!loading && !uid) {
        return (
            <Kort>
                <h1 className={H2}>Logga in för att ändra din plats</h1>
                <p className={`mt-1.5 ${BODY}`}>Använd kontot du köpte med.</p>
                <button type="button" onClick={() => setAuthOpen(true)} className={`mt-4 ${QUIET_BUTTON}`}>Logga in</button>
                {authOpen && <AuthModal open reason="Logga in med kontot du köpte med" onClose={() => setAuthOpen(false)} />}
            </Kort>
        );
    }
    const skylt = skyltar?.find(s => s.skyltId === id);
    if (skylt && uid) return <Andra key={skylt.skyltId} skylt={skylt} uid={uid} flytt={flytt} start={del} onSkylt={ersatt} />;
    return (
        <Kort>
            {fel || (skyltar && id) ? (
                <>
                    <h1 className={H2}>{fel ? 'Sidan gick inte att hämta' : 'Platsen finns inte på det här kontot'}</h1>
                    <p className={`mt-1.5 ${BODY}`}>
                        {fel ? `${fel} Ladda om sidan om en stund.` : <>Köpte du med ett annat konto? Logga in med det, eller skriv till <a href="mailto:hej@vadkul.se" className={LINK}>hej@vadkul.se</a>.</>}
                    </p>
                    <a href={SKYLT_SIDA} className={`mt-4 ${QUIET_BUTTON}`}>Till Syns på kartan</a>
                </>
            ) : (
                <p className="flex items-center gap-2 text-sm font-bold text-slate-600 dark:text-zinc-300">
                    <Loader2 size={16} className="animate-spin" aria-hidden /> Hämtar...
                </p>
            )}
        </Kort>
    );
}

/** En vald bild eller film som syns direkt. `fil` är kvar tills den är skickad. */
interface Provad { url: string; film: boolean; fil: { blob: Blob; typ: SkyltBildTyp | SkyltFilmTyp } | null }
interface NyBild { url: string; blob: Blob; typ: SkyltBildTyp; harRam: boolean }
type Del = 'bygg' | 'erbjudanden' | 'tid';
const DELNAMN: Record<Del, string> = { bygg: 'Utseende', erbjudanden: 'Erbjudanden', tid: 'Plats och tid' };

function Andra({ skylt, uid, flytt: nyPunkt, start, onSkylt }: {
    skylt: MinSkylt; uid: string; flytt: Flytt | null; start: string | null; onSkylt: (s: MinSkylt) => void;
}) {
    const typ = skylt.typ ?? SKYLT_EGEN_TYP;
    const egenNal = arEgenSkyltId(skylt.skyltId);
    // En köpt plats (#490, #500) har ingen prenumeration, och nivån ligger fast.
    const kopt = !!skylt.husPaket;
    const kanHus = kopt || !!skylt.husTillagg;
    // En plats som slocknat går bara att förlänga.
    const delar: Del[] = !skylt.aktiv ? ['tid'] : kanHus ? ['bygg', 'erbjudanden', 'tid'] : ['bygg', 'tid'];
    const [valdDel, setDel] = useState<Del>(start === 'tid' ? 'tid' : 'bygg');
    const del = delar.includes(valdDel) ? valdDel : 'tid';

    const [val, setVal] = useState<PlatsVal>(() => {
        const v = valAv(skylt);
        return v.rader.length ? v : { ...v, rader: [nyRad()] };
    });
    const ändra = (d: Partial<PlatsVal>) => { setVal(prev => ({ ...prev, ...d })); setBesked(null); };
    const [flytt, setFlytt] = useState<Flytt | null>(egenNal && skylt.aktiv ? nyPunkt : null);
    const kanFlyttas = egenNal && skylt.aktiv;
    const [flyttar, setFlyttar] = useState(kanFlyttas && start === 'flytta');
    const visaFlytt = () => {
        setFlyttar(true);
        window.scrollTo({ top: 0, behavior: 'smooth' });
    };
    const [nyBild, setNyBild] = useState<NyBild | null>(null);
    const [provade, setProvade] = useState<Record<string, Provad>>({});
    const [bildFel, setBildFel] = useState<string | null>(null);
    const [upptagen, setUpptagen] = useState<string | null>(null);
    const [besked, setBesked] = useState<{ del: string; ok: boolean; text: string } | null>(null);
    const exempel = useExempelBild();
    const Den = val.farg ? 'Huset' : 'Skylten';

    const andring = andringAv(skylt, val, !!nyBild, flytt);
    const osandaFiler = Object.entries(provade).filter(([, p]) => p.fil);
    const husNytt = kanHus && husAndrat(skylt, val, provade);
    const osparat = !!andring || husNytt || !!nyBild || osandaFiler.length > 0;
    useEffect(() => {
        if (!osparat) return;
        const varna = (e: BeforeUnloadEvent) => e.preventDefault();
        window.addEventListener('beforeunload', varna);
        return () => window.removeEventListener('beforeunload', varna);
    }, [osparat]);

    // ── En enda Spara ──
    const spara = async () => {
        const rader = ifyllda(val.rader, provade);
        // Samma kontroll som servern, innan något sparas.
        const varor = lasVaror(tillVaror(rader));
        if (kanHus && !varor.ok) {
            setDel('erbjudanden');
            setBesked({ del: 'spara', ok: false, text: varor.fel });
            return;
        }
        setFlyttar(false);
        setUpptagen('spara');
        setBesked(null);
        const granskas = !!nyBild || osandaFiler.length > 0;
        try {
            // Varje del som gått räknas som sparad: Spara igen tar bara resten.
            let ny = skylt;
            const klar = (s: MinSkylt) => { ny = s; onSkylt(s); };
            if (andring) {
                klar(await andraSkylt(skylt.skyltId, andring));
                if (flytt) {
                    setFlytt(null);
                    window.history.replaceState(null, '', `${window.location.pathname}?id=${skylt.skyltId}`);
                }
            }
            if (kanHus && varor.ok) {
                if (husNytt) klar(await sparaHus(skylt.skyltId, val.farg ? { farg: val.farg } : null, varor.varor));
                for (const [id, p] of osandaFiler) {
                    if (!p.fil || !varor.varor.some(v => v.id === id)) continue;
                    klar(await skickaVaruBild(uid, skylt.skyltId, id, p.fil.blob, p.fil.typ));
                    setProvade(prev => ({ ...prev, [id]: { ...p, fil: null } }));
                }
            }
            if (nyBild) {
                klar(await skickaSkyltBild(uid, skylt.skyltId, nyBild.blob, nyBild.typ, { fyll: val.fyll, ljus: val.ljus, fri: val.fri }));
                setNyBild(null);
            }
            const v = valAv(ny);
            setVal({ ...v, rader: v.rader.length ? v.rader : [nyRad()] });
            setBesked({
                del: 'spara', ok: true,
                text: granskas ? 'Sparat. Vi granskar bilder och filmer innan de syns, oftast inom ett dygn.' : 'Sparat. Kartan visar det inom tio minuter.',
            });
        } catch (err) {
            setBesked({ del: 'spara', ok: false, text: skyltFeltext(err) });
        } finally {
            setUpptagen(null);
        }
    };

    // ── Bilderna: syns direkt, skickas med Spara ──
    const provaBild = async (fil: File) => {
        setBildFel(null);
        setBesked(null);
        try {
            const skalad = await skalaSkyltBild(fil);
            if (!skalad) throw new Error('Bilden blev för stor. Prova en enklare bild.');
            setNyBild({ url: await tillDataUrl(skalad.blob), blob: skalad.blob, typ: skalad.typ, harRam: !skalad.genomskinlig });
        } catch (err) {
            setBildFel(skyltFeltext(err));
        }
    };
    const provaFil = async (id: string, fil: File) => {
        setBildFel(null);
        setBesked(null);
        try {
            const film = arFilm(fil);
            let klar: NonNullable<Provad['fil']>;
            if (film) {
                const läst = lasFilmfil(fil);
                if (!läst.ok) throw new Error(läst.fel);
                klar = { blob: fil, typ: läst.typ };
            } else {
                const skalad = await skalaSkyltBild(fil);
                if (!skalad) throw new Error('Bilden blev för stor. Prova en enklare bild.');
                klar = { blob: skalad.blob, typ: skalad.typ };
            }
            const url = film ? URL.createObjectURL(fil) : await tillDataUrl(klar.blob);
            setProvade(prev => ({ ...prev, [id]: { url, film, fil: klar } }));
        } catch (err) {
            setBildFel(skyltFeltext(err));
        }
    };
    const ändraRader = (rader: Rad[]) => {
        setProvade(prev => Object.fromEntries(Object.entries(prev).filter(([id]) => rader.some(r => r.id === id))));
        ändra({ rader });
    };
    /** Det provade går före det sparade. */
    const filerFor = (id: string) => {
        const sparad = skylt.varor?.find(v => v.id === id);
        const provad = provade[id];
        return provad ? { bild: provad.film ? null : provad.url, film: provad.film ? provad.url : null } : { bild: sparad?.bild ?? null, film: sparad?.film ?? null };
    };
    const bildruta = (rad: Rad) => {
        const inskick = skylt.varuInskick?.[rad.id];
        const provad = provade[rad.id];
        const { bild, film } = filerFor(rad.id);
        return (
            <>
                <Bildruta
                    farg={val.farg ?? HUS_FARG_SKYLT} src={bild} film={film}
                    text={provad?.fil ? 'Skickas när du sparar' : inskick && !inskick.avvisad ? (inskick.film ? 'Filmen granskas' : 'Bilden granskas') : null}
                    låst={!!upptagen} onFil={fil => void provaFil(rad.id, fil)}
                />
                {inskick?.avvisad && !provad?.fil && <p className="text-xs font-bold text-rose-700">{inskick.film ? 'Filmen' : 'Bilden'} godkändes inte: {inskick.avvisad}</p>}
            </>
        );
    };

    // ── Tiden: förlängningen, eller den äldre prenumerationen ──
    const kör = async (d: string, jobb: () => Promise<MinSkylt | void>, okText?: string) => {
        setUpptagen(d);
        setBesked(null);
        try {
            const s = await jobb();
            // Utan svar är webbläsaren på väg till Stripe: knappen står kvar i laddläge.
            if (!s) return;
            onSkylt(s);
            if (okText) setBesked({ del: d, ok: true, text: okText });
        } catch (err) {
            setBesked({ del: d, ok: false, text: skyltFeltext(err) });
        }
        setUpptagen(null);
    };
    const [paket, setPaket] = useState<HusPaket>(skylt.husPaket ?? 'manad');
    const [niva, setNiva] = useState<SkyltKopNiva>(lasSkyltKopNiva(skylt.niva));
    const [fragaUppsagning, setFragaUppsagning] = useState(false);
    const visaBesked = (d: string) => (besked?.del === d
        ? <p role={besked.ok ? 'status' : 'alert'} className={`mt-2 ${besked.ok ? OK : FEL}`}>{besked.text}</p>
        : null);
    const snurr = (d: string) => (upptagen === d ? <Loader2 size={15} className="animate-spin" aria-hidden /> : null);
    const kvitton = (text: string) => (
        <button type="button" onClick={() => void kör('portal', () => oppnaSkyltPortal(skylt.skyltId))} disabled={!!upptagen || osparat} className={`inline-flex items-center gap-1.5 text-sm ${LINK} disabled:opacity-60`}>
            {snurr('portal')} {text}
        </button>
    );

    const punkt = flytt ?? { lat: skylt.lat, lng: skylt.lng };
    const godkand = skylt.logga ? { url: skylt.logga, fyll: val.fyll, ljus: val.ljus, fri: val.fri } : null;
    const logga = nyBild ? { url: nyBild.url, fyll: val.fyll, ljus: val.ljus, fri: val.fri } : godkand;
    const inskick = skylt.bildInskick;
    const bildNot = inskick?.avvisad && !nyBild
        ? `Den senaste bilden godkändes inte: ${inskick.avvisad}`
        : inskick && !inskick.avvisad && !nyBild
            ? `En bild väntar på granskning${inskick.inskickad ? ` (inskickad ${datum(inskick.inskickad)})` : ''}.`
            : 'Vi granskar en ny bild innan den syns, oftast inom ett dygn.';
    const panel = (
        <div className="flex items-center justify-between gap-4">
            <div className="min-w-0" aria-live="polite">
                {besked?.del === 'spara'
                    ? <p role={besked.ok ? 'status' : 'alert'} className={besked.ok ? OK : FEL}>{besked.text}</p>
                    : <p className={SMALL}>{osparat ? 'Du har ändringar som inte är sparade.' : 'Allt är sparat.'}</p>}
            </div>
            <button type="button" onClick={() => void spara()} disabled={!osparat || !!upptagen} className={`shrink-0 ${ACCENT_BUTTON} ${!osparat ? '!cursor-default' : ''}`}>
                {snurr('spara')} Spara
            </button>
        </div>
    );
    return (
        <>
            <h1 className="text-2xl sm:text-[2rem] font-black leading-tight tracking-tight text-slate-900 dark:text-white">{skylt.namn}</h1>
            <p className={`mt-1.5 ${BODY}`}>{SKYLT_NIVA_INFO[skylt.niva].namn}. {statusText(skylt)}</p>
            {delar.length > 1 && <StegRad steg={delar.map(d => DELNAMN[d])} nu={delar.indexOf(del)} onSteg={i => setDel(delar[i])} />}
            <div className="mt-5 lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,25rem)] lg:items-start lg:gap-10">
                <div className="lg:sticky lg:top-16">
                    <PlatsKarta
                        farg={val.farg} typ={typ} namn={val.namn} symbol={visadSymbol(val)} niva={skylt.niva} plats={punkt}
                        logga={visadLogga(logga, val.farg, val.fri, exempel.url)}
                        onPlats={kanFlyttas && !upptagen ? p => { setFlytt(p); setBesked(null); } : undefined} flyttar={flyttar} onFlyttar={setFlyttar}
                        kort={{ varor: kanHus ? forhandsVaror(kortRader(val.rader, provade, del === 'erbjudanden'), filerFor) : [], adress: val.adress, sajt: lasLank(val.sajt) }}
                        visaKort={del === 'erbjudanden'}
                    />
                    {skylt.aktiv && <div className="mt-5 hidden lg:block">{panel}</div>}
                </div>
                <div className="mt-6 flex flex-col gap-9 lg:mt-0">
                    {flytt && (
                        <p className={`rounded-2xl bg-sky-50 dark:bg-sky-400/10 px-4 py-3.5 ${BODY}`}>
                            {Den} står på den nya platsen när du har sparat.{' '}
                            <button type="button" onClick={() => { setFlytt(null); setFlyttar(false); }} className={TEXTKNAPP}>Behåll den gamla</button>
                        </p>
                    )}
                    {del === 'bygg' && (
                        <ByggSteg
                            val={val} onVal={ändra} kanHus={kanHus} logga={logga} harRam={!!nyBild?.harRam}
                            onBild={fil => void provaBild(fil)} onTaBort={nyBild ? () => setNyBild(null) : null} besked={bildFel} bildNot={bildNot}
                        />
                    )}
                    {del === 'erbjudanden' && (
                        <section>
                            <h2 className={H2}>Dina erbjudanden</h2>
                            <p className={`mt-1 ${BODY}`}>Den som trycker på {Den.toLowerCase()} ser det här kortet. Det visas på kartan medan du fyller i, innan du har sparat.</p>
                            <Erbjudanden namn={val.namn} farg={val.farg ?? HUS_FARG_SKYLT} sajt={val.sajt || null} rader={val.rader} onRader={ändraRader} låst={!!upptagen} bild={bildruta} />
                            {bildFel && <p role="alert" className={`mt-2 ${FEL}`}>{bildFel}</p>}
                            <p className={`mt-3 ${SMALL}`}>Högst {VAROR_MAX} erbjudanden. En film får vara upp till 15 sekunder och spelas utan ljud. Kunden köper på din egen sida, så antalet kvar ändrar du själv.</p>
                        </section>
                    )}
                    {del === 'tid' && (
                        <>
                            {skylt.aktiv && (
                                <section className="flex flex-col gap-4">
                                    <h2 className={H2}>Var finns du?</h2>
                                    <p className={BODY}>
                                        {egenNal
                                            ? <>{Den} står på punkten du valde. <button type="button" onClick={visaFlytt} className={`inline-flex items-center gap-1 ${LINK}`}><Move size={12} aria-hidden /> Flytta den</button></>
                                            : <>{Den} står där ditt ställe står på kartan. Står den fel? Skriv till <a href="mailto:hej@vadkul.se" className={LINK}>hej@vadkul.se</a>.</>}
                                    </p>
                                    <Uppgifter sajt={val.sajt} adress={val.adress} onVal={ändra} />
                                    {egenNal && !val.farg && !val.fri && <SortVal symbol={val.symbol} onSymbol={symbol => ändra({ symbol })} />}
                                </section>
                            )}
                            {kopt && (
                                <section>
                                    <h2 className={`mb-3 ${H2}`}>Förläng</h2>
                                    <HusPaketVal valt={paket} niva={skylt.niva} onVal={upptagen ? undefined : setPaket} />
                                    <p className={`mt-2 ${SMALL}`}>
                                        {skylt.aktiv ? 'Tiden läggs på det du har kvar. ' : ''}Du betalar en gång, inget förnyas. Vill du byta hur långt ut {Den.toLowerCase()} syns? Skriv till hej@vadkul.se.
                                    </p>
                                    <div className="mt-3 flex flex-wrap items-center gap-3">
                                        <button type="button" onClick={() => void kör('forlang', () => forlangPlats(skylt.skyltId, paket))} disabled={!!upptagen || osparat} className={ACCENT_BUTTON}>
                                            {snurr('forlang')} Förläng
                                        </button>
                                        {kvitton('Kvitton')}
                                    </div>
                                    {osparat && <p className={`mt-2 ${SMALL}`}>Spara ändringarna först.</p>}
                                    {visaBesked('forlang')}
                                    {visaBesked('portal')}
                                </section>
                            )}
                            {/* Skyltarna från före #500 är prenumerationer. */}
                            {!kopt && skylt.aktiv && (
                                <>
                                    <section>
                                        <h2 className={`mb-3 ${H2}`}>Hur långt ut ska den synas?</h2>
                                        <NivaVal valt={niva} onVal={upptagen ? undefined : setNiva} />
                                        {niva !== skylt.niva && (
                                            <div className="mt-3">
                                                <p className={SMALL}>
                                                    {SKYLT_NIVA_INFO[niva].namn} kostar {SKYLT_NIVA_INFO[niva].prisKr} kr i månaden. Skillnaden för resten av månaden räknas på nästa faktura, och skylten byter nivå direkt.
                                                </p>
                                                <div className="mt-2.5 flex flex-wrap items-center gap-3">
                                                    <button type="button" onClick={() => void kör('niva', () => bytSkyltNiva(skylt.skyltId, niva), `Klart. Skylten är nu ${SKYLT_NIVA_INFO[niva].namn}.`)} disabled={!!upptagen} className={ACCENT_BUTTON}>
                                                        {snurr('niva')} Byt till {SKYLT_NIVA_INFO[niva].namn}
                                                    </button>
                                                    <button type="button" onClick={() => setNiva(lasSkyltKopNiva(skylt.niva))} className={TEXTKNAPP}>Behåll {SKYLT_NIVA_INFO[skylt.niva].namn}</button>
                                                </div>
                                            </div>
                                        )}
                                        {visaBesked('niva')}
                                    </section>
                                    <section>
                                        <h2 className={H2}>Prenumerationen</h2>
                                        {fragaUppsagning && !skylt.avslutas ? (
                                            <>
                                                <p className={`mt-1 ${BODY}`}>Skylten syns till och med {datum(skylt.periodSlut) ?? 'periodens slut'} och du dras inget mer. Du kan ångra dig fram till dess.</p>
                                                <div className="mt-3 flex flex-wrap items-center gap-3">
                                                    <button type="button" onClick={() => void kör('sagupp', () => sagUppSkylt(skylt.skyltId, true), 'Uppsagd. Skylten syns perioden ut och du dras inget mer.')} disabled={!!upptagen} className={QUIET_BUTTON}>
                                                        {snurr('sagupp')} Ja, säg upp
                                                    </button>
                                                    <button type="button" onClick={() => setFragaUppsagning(false)} className={TEXTKNAPP}>Behåll skylten</button>
                                                </div>
                                            </>
                                        ) : (
                                            <div className="mt-2.5 flex flex-wrap items-center gap-3">
                                                {skylt.avslutas ? (
                                                    <button
                                                        type="button" disabled={!!upptagen} className={ACCENT_BUTTON}
                                                        onClick={() => { setFragaUppsagning(false); void kör('sagupp', () => sagUppSkylt(skylt.skyltId, false), 'Uppsägningen är ångrad. Skylten fortsätter som förut.'); }}
                                                    >
                                                        {snurr('sagupp')} Ångra uppsägningen
                                                    </button>
                                                ) : <button type="button" onClick={() => setFragaUppsagning(true)} disabled={!!upptagen} className={QUIET_BUTTON}>Säg upp</button>}
                                                {kvitton('Kort och kvitton')}
                                            </div>
                                        )}
                                        {visaBesked('sagupp')}
                                        {visaBesked('portal')}
                                    </section>
                                </>
                            )}
                            {!kopt && !skylt.aktiv && <a href={SKYLT_KOP_SIDA} className={`self-start ${ACCENT_BUTTON}`}>Skaffa en ny plats</a>}
                        </>
                    )}
                </div>
                {skylt.aktiv && (
                    <div className="sticky bottom-0 z-30 -mx-5 mt-8 border-t border-slate-200 bg-slate-50/95 px-5 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur-md dark:border-zinc-800 dark:bg-zinc-950/95 lg:hidden">
                        {panel}
                    </div>
                )}
            </div>
        </>
    );
}
