'use client';

/**
 * Köpet av en plats på kartan (#490, #500): /skylt/kop, och samma sida på
 * /skylt/hus för äldre länkar. Skylt och hus är samma köp med samma priser, och
 * man väljer bara utseendet. Josef 30/12: "att man bygger den och se hur den
 * ser ut. Sen väljer att fylla i sina erbjudanden". Därför tre steg med kartan
 * kvar i bild: bygg den, erbjudanden (går att hoppa över), plats och betalning.
 * Bilderna och erbjudandena sparas när betalningen är bekräftad.
 * Reglerna och priserna bor i kontraktets husKop.ts, köpet i functions.
 */
import { useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { ArrowLeft, ArrowRight, ImageUp, Loader2, MapPin, Move } from 'lucide-react';
import {
    HUS_FARG_FORST, HUS_FARG_SKYLT, HUS_KOP_PARAM, lasHusKop, husPrisKr, lasHusPaket, lasHyrtHus, lasSkyltNiva, lasVaror, provhusHref, VAROR_MAX,
    type HusFarg, type HusPaket, type SkyltNiva,
} from '@vadkul/kontrakt';
import { useAuth } from '@/context/AuthContext';
import {
    arEgenSkyltId, SKYLT_ADRESS_MAX, SKYLT_EGEN_TYP, SKYLT_NAL_PARAM, SKYLT_NAMN_MAX, SKYLT_NIVA_INFO, SKYLT_SAJT_MAX, SKYLT_SESSION_PARAM, SKYLT_TYPER, skyltHanteraHref, skyltNalFlyttHref, skyltNyckel,
} from '@/utils/skyltKop';
import { franDataUrl, lasBilder, sparaBild, taBortBild, tillDataUrl } from '@/utils/husBilder';
import { arFilm, lasFilmer, lasFilmfil, sparaFilm, taBortFilm } from '@/utils/husFilmer';
import { ifyllda, lasRader, nyRad, tillVaror, type Rad } from '@/utils/husRader';
import { skalaSkyltBild } from '@/utils/skyltBild';
import {
    bekraftaSkylt, hamtaSkyltStatus, kopPlats, loggaSkyltKop, skickaSkyltBild, skickaVaruBild, skyltFeltext, sparaHus,
    type SkyltBekraftelse, type SkyltStatus,
} from '@/services/skyltService';
import { ACCENT_BUTTON, BODY, datum, FIELD, H2, HusNivaVal, HusPaketVal, Kort, LABEL, LINK, QUIET_BUTTON, SMALL } from './skyltDelar';
import Erbjudanden, { Bildruta } from './Erbjudanden';
import { SKYLT_UTKAST, SKYLT_UTKAST_LOGGA, visadLogga } from '@/utils/skyltUtkast';
import PlatsKarta from './PlatsKarta';
import UtseendeVal from './UtseendeVal';
import { useSok } from './useSok';

const AuthModal = dynamic(() => import('@/components/v2/AuthModal'), { ssr: false });

const PLATS_HREF = `/?${SKYLT_NAL_PARAM}=1&${HUS_KOP_PARAM}=1`;
/** Valen överlever turen till kartan och ett avbrott hos Stripe. */
const UTKAST = SKYLT_UTKAST;
/** Loggans plats bland de provade bilderna (husBilder). Ett erbjudandes nyckel börjar alltid på v. */
const LOGGA = SKYLT_UTKAST_LOGGA;
const STEG = ['Bygg den', 'Erbjudanden', 'Plats och betalning'] as const;

interface Utkast {
    namn: string; adress: string; sajt: string; farg: HusFarg | null; paket: HusPaket; niva: SkyltNiva;
    rader: Rad[];
    fyll: boolean; ljus: boolean;
    /** Bilden står fritt i sin egen form, utan skylt (#504). */
    fri: boolean;
    steg: 0 | 1 | 2;
    /** Stället på kartan (en restaurangs märke) som utkastet gäller. Null = en egen nål. */
    stalle: string | null;
    /** Platsen som utkastet betalades för. En förlängning av en annan får aldrig dess erbjudanden. */
    betaltId: string | null;
}

function lasUtkast(params: URLSearchParams, stalle: string | null): Utkast {
    let u: Partial<Record<keyof Utkast, unknown>> = {};
    try {
        u = JSON.parse(sessionStorage.getItem(UTKAST) ?? '{}') ?? {};
    } catch { /* privat läge eller trasigt: börja om */ }
    // Ett annat ställe än sist: börja om, så att en restaurang aldrig får en annans namn.
    // Returen från Stripe och ett platsval har alltid rätt utkast.
    if ((u.stalle ?? null) !== stalle && !params.has(SKYLT_SESSION_PARAM)) {
        u = {};
        taBortBild(LOGGA);
    }
    const text = (v: unknown) => (typeof v === 'string' ? v : '');
    const hus = lasHyrtHus({ farg: u.farg });
    return {
        namn: text(u.namn) || (params.get('namn') ?? ''), adress: text(u.adress), sajt: text(u.sajt),
        farg: hus.ok ? hus.hus.farg : u.farg === null || stalle ? null : HUS_FARG_FORST,
        paket: lasHusPaket(u.paket) ?? 'manad', niva: lasSkyltNiva(u.niva ?? params.get('niva')),
        fyll: u.fyll === true, ljus: u.ljus === true, fri: u.fri === true, steg: u.steg === 1 || u.steg === 2 ? u.steg : 0, stalle,
        rader: lasRader(u.rader), betaltId: typeof u.betaltId === 'string' ? u.betaltId : null,
    };
}

const KRYSS = 'inline-flex items-center gap-1.5 text-xs font-bold text-slate-600 dark:text-zinc-300';

/** Rubriken: densamma innan och efter att sidan läst adressen. */
function Rubrik() {
    return (
        <>
            <h1 className="text-2xl sm:text-4xl font-black leading-tight tracking-tight text-slate-900 dark:text-white">Bygg din plats på kartan</h1>
            <p className={`mt-2 max-w-xl ${BODY}`}>
                En skylt, ett eget hus eller din egen bild, och du ser direkt hur det blir. Från 100 kr i månaden.{' '}
                <a href={provhusHref()} className={LINK}>Se ett exempel</a>
            </p>
        </>
    );
}

export default function PlatsKopSida() {
    const search = useSok();
    return (
        <div className="max-w-5xl mx-auto px-5 pt-8 pb-14">
            <Rubrik />
            {search === null ? <div className="min-h-[28rem]" /> : <PlatsKop search={search} />}
        </div>
    );
}

function PlatsKop({ search }: { search: string }) {
    const { user, loading } = useAuth();
    const uid = user && !user.isAnonymous ? user.uid : null;
    // Adressen läses en gång: sessionen tas bort ur den efter bekräftelsen.
    const [params] = useState(() => new URLSearchParams(search));
    const id = params.get('id');
    const skyltId = skyltNyckel(id);
    const egenNal = !skyltId || arEgenSkyltId(skyltId);
    const typ = egenNal ? SKYLT_EGEN_TYP : SKYLT_TYPER.find(t => t === params.get('typ')) ?? SKYLT_EGEN_TYP;
    const lat = Number(params.get('lat') ?? NaN);
    const lng = Number(params.get('lng') ?? NaN);
    const harPlats = !!skyltId && Number.isFinite(lat) && Number.isFinite(lng);
    const sessionId = params.get(SKYLT_SESSION_PARAM);

    const [val, setVal] = useState<Utkast>(() => {
        const u = lasUtkast(params, egenNal ? null : skyltId);
        return u.rader.length || sessionId ? u : { ...u, rader: [nyRad()] };
    });
    const ändra = (del: Partial<Utkast>) => setVal(prev => ({ ...prev, ...del }));
    useEffect(() => {
        try {
            if (!sessionId) sessionStorage.setItem(UTKAST, JSON.stringify(val));
        } catch { /* privat läge */ }
    }, [val, sessionId]);
    const [upptagen, setUpptagen] = useState(false);
    const [fel, setFel] = useState<string | null>(null);
    const [authOpen, setAuthOpen] = useState(false);

    // Bilderna man provar syns direkt i kortet och väntar i webbläsaren på köpet (#495).
    const [bilder, setBilder] = useState<Record<string, string>>(() => lasBilder([LOGGA, ...val.rader.map(r => r.id)]));
    const [bildBesked, setBildBesked] = useState<string | null>(null);
    /** Den valda bilden saknar genomskinlig bakgrund: fri blir den en rektangel. */
    const [harRam, setHarRam] = useState(false);
    const provaBild = async (radId: string, fil: File) => {
        setBildBesked(null);
        try {
            const skalad = await skalaSkyltBild(fil);
            if (!skalad) throw new Error('Bilden blev för stor. Prova en enklare bild.');
            const url = await tillDataUrl(skalad.blob);
            setBilder(prev => ({ ...prev, [radId]: url }));
            if (radId === LOGGA) setHarRam(!skalad.genomskinlig);
            if (!sparaBild(radId, url)) setBildBesked('Så här blir bilden, men webbläsaren kan inte spara den. Lägg till den igen efter köpet.');
        } catch (err) {
            setBildBesked(skyltFeltext(err));
        }
    };
    // En film (#501) är för stor för samma lager: den ligger i IndexedDB och hämtas när sidan öppnas.
    const [filmer, setFilmer] = useState<Record<string, string>>({});
    const radIds = useRef(val.rader.map(r => r.id));
    useEffect(() => {
        if (sessionId) return;
        let aktuell = true;
        void lasFilmer(radIds.current).then(f => {
            if (aktuell) setFilmer(prev => ({ ...Object.fromEntries(Object.entries(f).map(([k, b]) => [k, URL.createObjectURL(b)])), ...prev }));
        });
        return () => { aktuell = false; };
    }, [sessionId]);
    const utan = (prev: Record<string, string>, radId: string) => Object.fromEntries(Object.entries(prev).filter(([k]) => k !== radId));
    // Ett erbjudande har en bild eller en film: den senast valda gäller.
    const provaFil = async (radId: string, fil: File) => {
        if (!arFilm(fil)) {
            await provaBild(radId, fil);
            setFilmer(prev => utan(prev, radId));
            await taBortFilm(radId);
            return;
        }
        const läst = lasFilmfil(fil);
        setBildBesked(läst.ok ? null : läst.fel);
        if (!läst.ok) return;
        setFilmer(prev => ({ ...prev, [radId]: URL.createObjectURL(fil) }));
        setBilder(prev => utan(prev, radId));
        taBortBild(radId);
        if (!(await sparaFilm(radId, fil))) setBildBesked('Så här blir filmen, men webbläsaren kan inte spara den. Lägg till den igen efter köpet.');
    };
    const ändraRader = (rader: Rad[]) => {
        for (const r of val.rader) {
            if (rader.some(x => x.id === r.id)) continue;
            taBortBild(r.id);
            void taBortFilm(r.id);
        }
        ändra({ rader });
    };

    const taBortLogga = () => {
        taBortBild(LOGGA);
        setBilder(prev => Object.fromEntries(Object.entries(prev).filter(([k]) => k !== LOGGA)));
    };
    const logga = bilder[LOGGA] ? { url: bilder[LOGGA], fyll: val.fyll, ljus: val.ljus, fri: val.fri } : null;

    // Ett ställe som redan finns på kartan kan redan ha en skylt.
    const [status, setStatus] = useState<SkyltStatus | null>(null);
    useEffect(() => {
        if (sessionId || egenNal || !skyltId || loading) return;
        let aktuell = true;
        // Går det inte att få svar visas sidan ändå: köpet kontrollerar samma sak.
        hamtaSkyltStatus(skyltId).then(s => { if (aktuell) setStatus(s); }, () => {});
        return () => { aktuell = false; };
    }, [sessionId, egenNal, skyltId, loading, uid]);

    // Erbjudandena och bilderna från före köpet läggs på platsen. Utkastet står kvar tills det gått.
    const [sparat, setSparat] = useState<'sparar' | 'klart' | 'fel' | null>(null);
    const [skickadFilm, setSkickadFilm] = useState(false);
    const sparaErbjudanden = async (husId: string | undefined, agare: string) => {
        const varor = lasVaror(tillVaror(ifyllda(val.rader)));
        try {
            const skyltbild = val.farg ? null : franDataUrl(lasBilder([LOGGA])[LOGGA] ?? '');
            const harVaror = varor.ok && varor.varor.length > 0;
            if (husId && husId === val.betaltId && skyltbild) {
                setSparat('sparar');
                await skickaSkyltBild(agare, husId, skyltbild.blob, skyltbild.typ, { fyll: val.fyll, ljus: val.ljus, fri: val.fri });
                taBortBild(LOGGA);
                if (!harVaror) setSparat('klart');
            }
            if (husId && husId === val.betaltId && harVaror) {
                setSparat('sparar');
                await sparaHus(husId, val.farg ? { farg: val.farg } : null, varor.varor);
                // En skickad bild tas bort ur webbläsaren: Försök igen tar bara resten.
                for (const [varuId, url] of Object.entries(lasBilder(varor.varor.map(v => v.id)))) {
                    const fil = franDataUrl(url);
                    if (fil) await skickaVaruBild(agare, husId, varuId, fil.blob, fil.typ);
                    taBortBild(varuId);
                }
                for (const [varuId, film] of Object.entries(await lasFilmer(varor.varor.map(v => v.id)))) {
                    const läst = lasFilmfil(film);
                    if (läst.ok) await skickaVaruBild(agare, husId, varuId, film, läst.typ);
                    setSkickadFilm(true);
                    await taBortFilm(varuId);
                }
                setSparat('klart');
            }
            if (husId && husId === val.betaltId) {
                taBortBild(LOGGA);
                sessionStorage.removeItem(UTKAST);
            }
        } catch {
            setSparat(prev => (prev === 'sparar' ? 'fel' : prev));
        }
    };

    // Tillbaka från Stripe: functions bekräftar köpet med kontot som betalade.
    const [svar, setSvar] = useState<SkyltBekraftelse | null>(null);
    const bekraftad = useRef(false);
    useEffect(() => {
        if (!sessionId || !uid || bekraftad.current) return;
        bekraftad.current = true;
        bekraftaSkylt(sessionId).then(b => {
            setSvar(b);
            if (b.status === 'ej-klar') return;
            if (b.status === 'aktiv') {
                loggaSkyltKop(sessionId, b, { item_id: 'plats', item_name: 'Plats på kartan' });
                void sparaErbjudanden(b.skyltId, uid);
            }
            const url = new URL(window.location.href);
            url.searchParams.delete(SKYLT_SESSION_PARAM);
            window.history.replaceState(null, '', url.toString());
        }, err => {
            bekraftad.current = false;
            setFel(skyltFeltext(err));
        });
    }, [sessionId, uid]); // eslint-disable-line react-hooks/exhaustive-deps

    const kop = async () => {
        setFel(null);
        const läst = lasHusKop({ skyltId, typ, lat, lng, ...val });
        if (!läst.ok) {
            setFel(läst.fel);
            return;
        }
        // Ett fel i ett erbjudande ska synas före betalningen, inte efter.
        const rader = ifyllda(val.rader, { ...bilder, ...filmer });
        const varor = lasVaror(tillVaror(rader));
        if (!varor.ok) {
            setFel(varor.fel);
            return;
        }
        if (!uid) {
            setAuthOpen(true);
            return;
        }
        setUpptagen(true);
        try {
            const utkast = { ...val, rader, betaltId: skyltId };
            try {
                sessionStorage.setItem(UTKAST, JSON.stringify(utkast));
            } catch { /* privat läge: erbjudandena fylls i efteråt */ }
            await kopPlats(läst.kop);
            // Webbläsaren är på väg till Stripe: knappen står kvar i laddläge.
        } catch (err) {
            setFel(skyltFeltext(err));
            setUpptagen(false);
        }
    };

    const flyttHref = harPlats && egenNal ? skyltNalFlyttHref({ lat, lng, skyltId, namn: val.namn.trim() || null, hus: true }) : null;
    const Den = val.farg ? 'Huset' : 'Skylten';
    const harBilder = skickadFilm || Object.keys(bilder).length > 0;
    const gåTill = (steg: Utkast['steg']) => {
        setFel(null);
        ändra({ steg });
        window.scrollTo({ top: 0, behavior: 'smooth' });
    };
    const nästa = () => {
        if (val.steg === 0 && !val.namn.trim()) {
            setFel(`Skriv namnet som ska stå på ${Den.toLowerCase()}.`);
            return;
        }
        // Ett fel i ett erbjudande ska synas här, inte vid betalningen.
        const varor = lasVaror(tillVaror(ifyllda(val.rader, { ...bilder, ...filmer })));
        if (val.steg === 1 && !varor.ok) {
            setFel(varor.fel);
            return;
        }
        gåTill(val.steg === 0 ? 1 : 2);
    };
    const tomt = !ifyllda(val.rader, { ...bilder, ...filmer }).length;
    // Priset och nästa steg: under kartan på en stor skärm, längst ner på mobilen.
    const panel = (
        <>
            {fel && <p role="alert" className="mb-2 text-sm font-bold text-rose-700 dark:text-rose-400">{fel}</p>}
            <div className="flex items-center justify-between gap-4">
                <p className="min-w-0">
                    <span className="block text-xl font-black leading-tight text-slate-900 dark:text-white">{husPrisKr(val.niva, val.paket).toLocaleString('sv-SE')} kr</span>
                    <span className={`block truncate ${SMALL}`}>{SKYLT_NIVA_INFO[val.niva].namn}, {val.paket === 'ar' ? 'ett år' : 'en månad'}</span>
                </p>
                {val.steg < 2 ? (
                    <button type="button" onClick={nästa} className={`shrink-0 ${ACCENT_BUTTON}`}>
                        {val.steg === 1 && tomt ? 'Hoppa över' : 'Nästa'} <ArrowRight size={16} strokeWidth={2.5} aria-hidden />
                    </button>
                ) : harPlats ? (
                    <button type="button" onClick={() => void kop()} disabled={upptagen} className={`shrink-0 ${ACCENT_BUTTON}`}>
                        {upptagen && <Loader2 size={16} className="animate-spin" aria-hidden />} Till betalningen
                    </button>
                ) : (
                    <a href={PLATS_HREF} className={`shrink-0 ${ACCENT_BUTTON}`}><MapPin size={16} strokeWidth={2.5} aria-hidden /> Välj plats</a>
                )}
            </div>
            {val.steg === 2 && (
                <p className={`mt-2 ${SMALL}`}>
                    Du betalar en gång, inget förnyas.{harPlats && !uid ? ' Du loggar in först.' : ''} {Den} märks som annons.
                </p>
            )}
        </>
    );
    if (status?.aktiv) {
        return (
            <Kort>
                <h2 className={H2}>{status.minEgen ? 'Den här skylten är redan din' : 'Det finns redan en skylt här'}</h2>
                <p className={`mt-1.5 ${BODY}`}>
                    {status.minEgen
                        ? 'Du ändrar den under Mina hus och skyltar.'
                        : <>Är det ditt ställe, eller köpte du den med ett annat konto? Skriv till <a href="mailto:hej@vadkul.se" className={LINK}>hej@vadkul.se</a> så reder vi ut det.</>}
                </p>
                {status.minEgen && <a href={skyltHanteraHref()} className={`mt-4 ${ACCENT_BUTTON}`}>Till min skylt</a>}
            </Kort>
        );
    }
    return (
        <>
            {sessionId ? (
                <Kort>
                    {!svar && !fel && (loading || uid) && (
                        <p className="flex items-center gap-2 text-sm font-bold text-slate-600 dark:text-zinc-300">
                            <Loader2 size={16} className="animate-spin" aria-hidden /> Bekräftar betalningen...
                        </p>
                    )}
                    {!svar && !fel && !loading && !uid && (
                        <>
                            <h2 className={H2}>Logga in för att slutföra</h2>
                            <p className={`mt-1.5 ${BODY}`}>Logga in med kontot du betalade med, så kopplar vi platsen till det.</p>
                            <button type="button" onClick={() => setAuthOpen(true)} className={`mt-4 ${QUIET_BUTTON}`}>Logga in</button>
                        </>
                    )}
                    {svar && (svar.status === 'aktiv' || svar.status === 'inaktiv') && (
                        <>
                            <h2 className={H2}>Klart! Platsen är din.</h2>
                            <p className={`mt-1.5 ${BODY}`}>
                                Den syns på kartan inom tio minuter{svar.periodSlut ? `, till och med ${datum(svar.periodSlut)}` : ''}.
                                {sparat === 'klart' ? harBilder ? ' Allt är sparat, och vi granskar bilder och filmer, oftast inom ett dygn.' : ' Dina erbjudanden är sparade. Lägg till bilder, så syns de bättre.' : !sparat ? ' Lägg till erbjudanden, eller vänta med det.' : ''}
                            </p>
                            {sparat === 'sparar' && (
                                <p className="mt-3 flex items-center gap-2 text-sm font-bold text-slate-600 dark:text-zinc-300">
                                    <Loader2 size={16} className="animate-spin" aria-hidden /> Sparar dina bilder och erbjudanden...
                                </p>
                            )}
                            {sparat === 'fel' && (
                                <div className="mt-3">
                                    <p role="alert" className="text-sm font-bold text-rose-700 dark:text-rose-400">Allt gick inte att spara.</p>
                                    <button type="button" onClick={() => { if (uid) void sparaErbjudanden(svar.skyltId, uid); }} className={`mt-2 ${QUIET_BUTTON}`}>Försök igen</button>
                                </div>
                            )}
                            {(!sparat || sparat === 'klart') && (
                                <a href={skyltHanteraHref()} className={`mt-4 ${ACCENT_BUTTON}`}>{sparat ? (harBilder ? 'Se den' : 'Lägg till bilder') : 'Fyll i erbjudanden'}</a>
                            )}
                            <p className={`mt-3 ${SMALL}`}>Du hittar tillbaka från din profil, under Mina hus och skyltar.</p>
                        </>
                    )}
                    {svar?.status === 'konflikt' && (
                        <>
                            <h2 className={H2}>Platsen hann bli upptagen</h2>
                            <p className={`mt-1.5 ${BODY}`}>Vi har sett det och hör av oss om återbetalningen. Du kan också skriva till <a href="mailto:hej@vadkul.se" className={LINK}>hej@vadkul.se</a>.</p>
                        </>
                    )}
                    {(fel || svar?.status === 'ej-klar') && (
                        <>
                            <h2 className={H2}>Betalningen är inte klar än</h2>
                            <p className={`mt-1.5 ${BODY}`}>
                                {fel ?? 'Stripe har inte bekräftat betalningen ännu.'} Ladda om sidan om en stund. Har pengarna dragits men platsen saknas på kartan i morgon?
                                Skriv till <a href="mailto:hej@vadkul.se" className={LINK}>hej@vadkul.se</a>.
                            </p>
                        </>
                    )}
                </Kort>
            ) : (
                <>
                <ol className="mt-5 flex gap-2" aria-label="Stegen">
                    {STEG.map((text, i) => (
                        <li key={text} className="flex-1">
                            {/* Man kan alltid gå tillbaka. Framåt går man med Nästa, som kontrollerar steget. */}
                            <button
                                type="button" disabled={i > val.steg} aria-current={i === val.steg ? 'step' : undefined} onClick={() => gåTill(i as Utkast['steg'])}
                                className={`w-full border-t-4 pt-2 text-left text-xs font-black ${i <= val.steg ? 'border-[#006AA7] text-slate-900 dark:text-white' : 'border-slate-200 dark:border-zinc-800 text-slate-500 dark:text-zinc-400'}`}
                            >
                                {i + 1}. {text}
                            </button>
                        </li>
                    ))}
                </ol>
                <div className="mt-5 lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,25rem)] lg:items-start lg:gap-10">
                    {/* Huset och priset ligger kvar i bild medan man väljer. */}
                    <div className="lg:sticky lg:top-16">
                        <PlatsKarta farg={val.farg} typ={typ} namn={val.namn} logga={visadLogga(logga, val.farg, val.fri)} plats={harPlats ? { lat, lng } : null} niva={val.niva} />
                        <div className="mt-5 hidden lg:block">{panel}</div>
                    </div>
                    <div className="mt-6 flex flex-col gap-9 lg:mt-0">
                        {val.steg === 0 && (
                            <section>
                                <label className="block">
                                    <span className={H2}>Vad heter du på kartan?</span>
                                    <input
                                        className={`${FIELD} !mt-2 !rounded-2xl !px-4 !py-3.5 !text-lg !font-black`} value={val.namn} placeholder="Ditt företag"
                                        onChange={e => ändra({ namn: e.target.value })} maxLength={SKYLT_NAMN_MAX} autoComplete="organization"
                                    />
                                </label>
                                <h2 className={`mb-3 mt-8 ${H2}`}>Hur ska den se ut?</h2>
                                <UtseendeVal farg={val.farg} onFarg={farg => ändra({ farg })} fri={val.fri} onFri={fri => ändra({ fri })} />
                                {!val.farg && (
                                    <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2">
                                        <label className={`cursor-pointer focus-within:ring-2 focus-within:ring-[#006AA7] ${QUIET_BUTTON}`}>
                                            <ImageUp size={15} aria-hidden /> {logga ? 'Byt bild' : val.fri ? 'Välj din bild' : 'Lägg till din logga'}
                                            <input
                                                type="file" accept="image/png,image/jpeg,image/webp" className="sr-only"
                                                onChange={e => { const fil = e.target.files?.[0]; e.target.value = ''; if (fil) void provaBild(LOGGA, fil); }}
                                            />
                                        </label>
                                        {logga && val.fri && <button type="button" onClick={taBortLogga} className="text-xs font-bold text-slate-500 dark:text-zinc-400 underline">Ta bort</button>}
                                        {logga && !val.fri && (
                                            <>
                                                <label className={KRYSS}>
                                                    <input type="checkbox" checked={val.fyll} className="accent-[#006AA7]" onChange={e => ändra({ fyll: e.target.checked })} /> Fyll hela skylten
                                                </label>
                                                <label className={KRYSS}>
                                                    <input type="checkbox" checked={val.ljus} className="accent-[#006AA7]" onChange={e => ändra({ ljus: e.target.checked })} /> Vit logga
                                                </label>
                                                <button type="button" onClick={taBortLogga} className="text-xs font-bold text-slate-500 dark:text-zinc-400 underline">Ta bort</button>
                                            </>
                                        )}
                                        <p className={`w-full ${SMALL}`}>
                                            {val.fri
                                                ? logga && harRam
                                                    ? 'Bilden har ingen genomskinlig bakgrund, så hela rektangeln syns. Välj en PNG utan bakgrund om bara motivet ska synas.'
                                                    : `${logga ? '' : 'Molnet är vårt exempel. '}Bilden står på kartan i sin egen form. Bäst blir en PNG utan bakgrund. Tills vi har granskat den, oftast inom ett dygn efter köpet, står namnet på en skylt.`
                                                : 'Utan logga står namnet på skylten. Vi granskar bilden efter köpet, oftast inom ett dygn.'}
                                        </p>
                                    </div>
                                )}
                                {bildBesked && <p role="alert" className="mt-2 text-sm font-bold text-rose-700 dark:text-rose-400">{bildBesked}</p>}
                                <p className={`mt-4 ${SMALL}`}>Du kan byta utseende när du vill, utan att betala igen.</p>
                            </section>
                        )}
                        {val.steg === 1 && (
                            <section>
                                <h2 className={H2}>Vill du visa erbjudanden?</h2>
                                <p className={`mt-1 ${BODY}`}>Den som trycker på {Den.toLowerCase()} ser det här kortet. Fyll i nu, eller hoppa över och gör det efter köpet.</p>
                                <Erbjudanden
                                    namn={val.namn} farg={val.farg ?? HUS_FARG_SKYLT} sajt={val.sajt || null} rader={val.rader} onRader={ändraRader} låst={upptagen}
                                    bild={rad => <Bildruta farg={val.farg ?? HUS_FARG_SKYLT} src={bilder[rad.id] ?? null} film={filmer[rad.id] ?? null} låst={upptagen} onFil={fil => void provaFil(rad.id, fil)} />}
                                />
                                {bildBesked && <p role="alert" className="mt-2 text-sm font-bold text-rose-700 dark:text-rose-400">{bildBesked}</p>}
                                <p className={`mt-3 ${SMALL}`}>Högst {VAROR_MAX} erbjudanden. En film får vara upp till 15 sekunder och spelas utan ljud. Vi granskar bilder och filmer efter köpet. Kunden köper på din egen sida, så antalet kvar ändrar du själv.</p>
                            </section>
                        )}
                        {val.steg === 2 && (
                            <>
                                <section>
                                    <h2 className={H2}>Hur långt ut ska den synas?</h2>
                                    <p className={`mb-3 mt-1 ${BODY}`}>Ju tidigare den syns när man zoomar, desto fler ser den. Kartan visar var den tänds.</p>
                                    <HusNivaVal valt={val.niva} paket={val.paket} onVal={niva => ändra({ niva })} />
                                </section>
                                <section>
                                    <h2 className={`mb-3 ${H2}`}>Hur länge?</h2>
                                    <HusPaketVal valt={val.paket} niva={val.niva} onVal={paket => ändra({ paket })} />
                                </section>
                                <section className="flex flex-col gap-4">
                                    <h2 className={H2}>Var finns du?</h2>
                                    {harPlats && (
                                        <p className={BODY}>
                                            {flyttHref
                                                ? <>{Den} står på punkten du valde. <a href={flyttHref} className={`inline-flex items-center gap-1 ${LINK}`}><Move size={12} aria-hidden /> Flytta den</a></>
                                                : `${Den} står där ditt ställe står på kartan.`}
                                        </p>
                                    )}
                                    <label className={LABEL}>
                                        Hemsida <span className="font-medium text-slate-500 dark:text-zinc-400">(dit knapparna leder)</span>
                                        <input className={FIELD} value={val.sajt} onChange={e => ändra({ sajt: e.target.value })} maxLength={SKYLT_SAJT_MAX} placeholder="dinsida.se" inputMode="url" autoComplete="url" />
                                    </label>
                                    <label className={LABEL}>
                                        Adress <span className="font-medium text-slate-500 dark:text-zinc-400">(valfri)</span>
                                        <input className={FIELD} value={val.adress} onChange={e => ändra({ adress: e.target.value })} maxLength={SKYLT_ADRESS_MAX} placeholder="Storgatan 1, Växjö" autoComplete="street-address" />
                                    </label>
                                </section>
                            </>
                        )}
                        {val.steg > 0 && (
                            <button type="button" onClick={() => gåTill(val.steg === 2 ? 1 : 0)} className="inline-flex items-center gap-1.5 self-start text-sm font-bold text-slate-600 dark:text-zinc-300 underline underline-offset-2">
                                <ArrowLeft size={14} aria-hidden /> Tillbaka
                            </button>
                        )}
                    </div>
                    {/* Mobilen: priset följer med längst ner. */}
                    <div className="sticky bottom-0 z-30 -mx-5 mt-8 border-t border-slate-200 bg-slate-50/95 px-5 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur-md dark:border-zinc-800 dark:bg-zinc-950/95 lg:hidden">
                        {panel}
                    </div>
                </div>
                </>
            )}
            {authOpen && (
                <AuthModal open reason={sessionId ? 'Logga in med kontot du betalade med' : 'Logga in för att köpa platsen'} onClose={() => setAuthOpen(false)} />
            )}
        </>
    );
}
