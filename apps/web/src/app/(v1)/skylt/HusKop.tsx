'use client';

/**
 * Köpet av spelhuset (#490): /skylt/hus. Företaget väljer plats på kartan,
 * färg och paket (100 kr för en månad eller 1000 kr för ett år) och betalar en
 * gång hos Stripe. Erbjudandena fyller man i här redan före köpet (#494): de
 * sparas på huset när betalningen är bekräftad.
 * Reglerna och priserna bor i kontraktets husKop.ts, köpet i functions.
 */
import { useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { Loader2, MapPin, Move } from 'lucide-react';
import {
    HUS_FARG_FORST, HUS_FARG_NYCKLAR, HUS_FARGER, HUS_KOP_PARAM, lasHusKop, husPrisKr, lasHusPaket, lasHyrtHus, lasSkyltNiva, lasVaror, provhusHref, VAROR_MAX,
    type HusFarg, type HusPaket, type SkyltNiva,
} from '@vadkul/kontrakt';
import { useAuth } from '@/context/AuthContext';
import {
    arEgenSkyltId, SKYLT_ADRESS_MAX, SKYLT_NAL_PARAM, SKYLT_NAMN_MAX, SKYLT_NIVA_INFO, SKYLT_SAJT_MAX, SKYLT_SESSION_PARAM, skyltHanteraHref, skyltNalFlyttHref,
} from '@/utils/skyltKop';
import { franDataUrl, lasBilder, sparaBild, taBortBild, tillDataUrl } from '@/utils/husBilder';
import { ifyllda, lasRader, nyRad, tillVaror, type Rad } from '@/utils/husRader';
import { skalaSkyltBild } from '@/utils/skyltBild';
import { bekraftaSkylt, kopHus, loggaSkyltKop, skickaVaruBild, skyltFeltext, sparaHus, type SkyltBekraftelse } from '@/services/skyltService';
import { ACCENT_BUTTON, BODY, datum, FIELD, H2, HusNivaVal, HusPaketVal, Kort, LABEL, LINK, QUIET_BUTTON, SMALL } from './skyltDelar';
import Erbjudanden, { Bildruta } from './Erbjudanden';
import HusKarta from './HusKarta';
import { Spelhus } from './Spelhus';
import { useSok } from './useSok';

const AuthModal = dynamic(() => import('@/components/v2/AuthModal'), { ssr: false });

const PLATS_HREF = `/?${SKYLT_NAL_PARAM}=1&${HUS_KOP_PARAM}=1`;
/** Valen överlever turen till kartan och ett avbrott hos Stripe. */
const UTKAST = 'vadkul-hus-utkast';

interface Utkast {
    namn: string; adress: string; sajt: string; farg: HusFarg; paket: HusPaket; niva: SkyltNiva;
    rader: Rad[];
    /** Huset som utkastet betalades för. En förlängning av ett annat hus får aldrig dess erbjudanden. */
    betaltId: string | null;
}

function lasUtkast(namn: string | null): Utkast {
    let u: Partial<Record<keyof Utkast, unknown>> = {};
    try {
        u = JSON.parse(sessionStorage.getItem(UTKAST) ?? '{}') ?? {};
    } catch { /* privat läge eller trasigt: börja om */ }
    const text = (v: unknown) => (typeof v === 'string' ? v : '');
    const hus = lasHyrtHus({ farg: u.farg });
    return {
        namn: text(u.namn) || (namn ?? ''), adress: text(u.adress), sajt: text(u.sajt),
        farg: hus.ok ? hus.hus.farg : HUS_FARG_FORST, paket: lasHusPaket(u.paket) ?? 'manad', niva: lasSkyltNiva(u.niva),
        rader: lasRader(u.rader), betaltId: typeof u.betaltId === 'string' ? u.betaltId : null,
    };
}

/** Rubriken: densamma innan och efter att sidan läst adressen. */
function Rubrik() {
    return (
        <>
            <h1 className="text-2xl sm:text-4xl font-black leading-tight tracking-tight text-slate-900 dark:text-white">Bygg ditt hus på kartan</h1>
            <p className={`mt-2 max-w-xl ${BODY}`}>
                Skriv ditt namn och se huset direkt. Den som trycker på det ser dina erbjudanden.{' '}
                <a href={provhusHref()} className={LINK}>Se ett exempel</a>
            </p>
        </>
    );
}

export default function HusKopSida() {
    const search = useSok();
    return (
        <div className="max-w-5xl mx-auto px-5 pt-8 pb-14">
            <Rubrik />
            {search === null ? <div className="min-h-[28rem]" /> : <HusKop search={search} />}
        </div>
    );
}

function HusKop({ search }: { search: string }) {
    const { user, loading } = useAuth();
    const uid = user && !user.isAnonymous ? user.uid : null;
    // Adressen läses en gång: sessionen tas bort ur den efter bekräftelsen.
    const [params] = useState(() => new URLSearchParams(search));
    const id = params.get('id');
    const skyltId = id && arEgenSkyltId(id) ? id : null;
    const lat = Number(params.get('lat') ?? NaN);
    const lng = Number(params.get('lng') ?? NaN);
    const harPlats = !!skyltId && Number.isFinite(lat) && Number.isFinite(lng);
    const sessionId = params.get(SKYLT_SESSION_PARAM);

    const [val, setVal] = useState<Utkast>(() => {
        const u = lasUtkast(params.get('namn'));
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
    const [bilder, setBilder] = useState<Record<string, string>>(() => lasBilder(val.rader.map(r => r.id)));
    const [bildBesked, setBildBesked] = useState<string | null>(null);
    const provaBild = async (radId: string, fil: File) => {
        setBildBesked(null);
        try {
            const skalad = await skalaSkyltBild(fil);
            if (!skalad) throw new Error('Bilden blev för stor. Prova en enklare bild.');
            const url = await tillDataUrl(skalad.blob);
            setBilder(prev => ({ ...prev, [radId]: url }));
            if (!sparaBild(radId, url)) setBildBesked('Så här blir bilden, men webbläsaren kan inte spara den. Lägg till den igen efter köpet.');
        } catch (err) {
            setBildBesked(skyltFeltext(err));
        }
    };
    const ändraRader = (rader: Rad[]) => {
        for (const r of val.rader) if (!rader.some(x => x.id === r.id)) taBortBild(r.id);
        ändra({ rader });
    };

    // Erbjudandena och bilderna från före köpet läggs på huset. Utkastet står kvar tills det gått.
    const [sparat, setSparat] = useState<'sparar' | 'klart' | 'fel' | null>(null);
    const sparaErbjudanden = async (husId: string | undefined, agare: string) => {
        const varor = lasVaror(tillVaror(ifyllda(val.rader)));
        try {
            if (husId && husId === val.betaltId && varor.ok && varor.varor.length) {
                setSparat('sparar');
                await sparaHus(husId, { farg: val.farg }, varor.varor);
                // En skickad bild tas bort ur webbläsaren: Försök igen tar bara resten.
                for (const [varuId, url] of Object.entries(lasBilder(varor.varor.map(v => v.id)))) {
                    const fil = franDataUrl(url);
                    if (fil) await skickaVaruBild(agare, husId, varuId, fil.blob, fil.typ);
                    taBortBild(varuId);
                }
                setSparat('klart');
            }
            if (husId && husId === val.betaltId) sessionStorage.removeItem(UTKAST);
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
                loggaSkyltKop(sessionId, b, { item_id: 'spelhus', item_name: 'Hus på kartan' });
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
        const läst = lasHusKop({ skyltId, lat, lng, ...val });
        if (!läst.ok) {
            setFel(läst.fel);
            return;
        }
        // Ett fel i ett erbjudande ska synas före betalningen, inte efter.
        const rader = ifyllda(val.rader, bilder);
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
            await kopHus(läst.kop);
            // Webbläsaren är på väg till Stripe: knappen står kvar i laddläge.
        } catch (err) {
            setFel(skyltFeltext(err));
            setUpptagen(false);
        }
    };

    const flyttHref = harPlats ? skyltNalFlyttHref({ lat, lng, skyltId, namn: val.namn.trim() || null, hus: true }) : PLATS_HREF;
    const harBilder = Object.keys(bilder).length > 0;
    // Priset och nästa steg: under kartan på en stor skärm, längst ner på mobilen.
    const betala = (
        <>
            {fel && <p role="alert" className="mb-2 text-sm font-bold text-rose-700 dark:text-rose-400">{fel}</p>}
            <div className="flex items-center justify-between gap-4">
                <p className="min-w-0">
                    <span className="block text-xl font-black leading-tight text-slate-900 dark:text-white">{husPrisKr(val.niva, val.paket).toLocaleString('sv-SE')} kr</span>
                    <span className={`block truncate ${SMALL}`}>{SKYLT_NIVA_INFO[val.niva].namn}, {val.paket === 'ar' ? 'ett år' : 'en månad'}</span>
                </p>
                {harPlats ? (
                    <button type="button" onClick={() => void kop()} disabled={upptagen} className={`shrink-0 ${ACCENT_BUTTON}`}>
                        {upptagen && <Loader2 size={16} className="animate-spin" aria-hidden />} Till betalningen
                    </button>
                ) : (
                    <a href={PLATS_HREF} className={`shrink-0 ${ACCENT_BUTTON}`}><MapPin size={16} strokeWidth={2.5} aria-hidden /> Välj plats</a>
                )}
            </div>
            <p className={`mt-2 ${SMALL}`}>
                {harPlats && <><a href={flyttHref} className={`inline-flex items-center gap-1 ${LINK}`}><Move size={12} aria-hidden /> Flytta huset</a>{' '}</>}
                Du betalar en gång, inget förnyas.{harPlats && !uid ? ' Du loggar in först.' : ''} Huset märks som annons.
            </p>
        </>
    );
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
                            <p className={`mt-1.5 ${BODY}`}>Logga in med kontot du betalade med, så kopplar vi huset till det.</p>
                            <button type="button" onClick={() => setAuthOpen(true)} className={`mt-4 ${QUIET_BUTTON}`}>Logga in</button>
                        </>
                    )}
                    {svar && (svar.status === 'aktiv' || svar.status === 'inaktiv') && (
                        <>
                            <h2 className={H2}>Klart! Huset är ditt.</h2>
                            <p className={`mt-1.5 ${BODY}`}>
                                Det syns på kartan inom tio minuter{svar.periodSlut ? `, till och med ${datum(svar.periodSlut)}` : ''}.
                                {sparat === 'klart' ? harBilder ? ' Dina erbjudanden är sparade, och vi granskar bilderna, oftast inom ett dygn.' : ' Dina erbjudanden är sparade. Lägg till bilder, så syns de bättre.' : !sparat ? ' Fyll i dina erbjudanden nu.' : ''}
                            </p>
                            {sparat === 'sparar' && (
                                <p className="mt-3 flex items-center gap-2 text-sm font-bold text-slate-600 dark:text-zinc-300">
                                    <Loader2 size={16} className="animate-spin" aria-hidden /> Sparar dina erbjudanden...
                                </p>
                            )}
                            {sparat === 'fel' && (
                                <div className="mt-3">
                                    <p role="alert" className="text-sm font-bold text-rose-700 dark:text-rose-400">Allt gick inte att spara.</p>
                                    <button type="button" onClick={() => { if (uid) void sparaErbjudanden(svar.skyltId, uid); }} className={`mt-2 ${QUIET_BUTTON}`}>Försök igen</button>
                                </div>
                            )}
                            {(!sparat || sparat === 'klart') && (
                                <a href={skyltHanteraHref()} className={`mt-4 ${ACCENT_BUTTON}`}>{sparat ? (harBilder ? 'Se ditt hus' : 'Lägg till bilder') : 'Fyll i erbjudanden'}</a>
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
                                {fel ?? 'Stripe har inte bekräftat betalningen ännu.'} Ladda om sidan om en stund. Har pengarna dragits men huset saknas i morgon?
                                Skriv till <a href="mailto:hej@vadkul.se" className={LINK}>hej@vadkul.se</a>.
                            </p>
                        </>
                    )}
                </Kort>
            ) : (
                <div className="mt-6 lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,25rem)] lg:items-start lg:gap-10">
                    {/* Huset och priset ligger kvar i bild medan man väljer. */}
                    <div className="lg:sticky lg:top-16">
                        <HusKarta farg={val.farg} namn={val.namn} plats={harPlats ? { lat, lng } : null} niva={val.niva} />
                        <div className="mt-5 hidden lg:block">{betala}</div>
                    </div>
                    <div className="mt-6 flex flex-col gap-9 lg:mt-0">
                        <section>
                            <label className="block">
                                <span className={H2}>Vad heter du på kartan?</span>
                                <input
                                    className={`${FIELD} !mt-2 !rounded-2xl !px-4 !py-3.5 !text-lg !font-black`} value={val.namn} placeholder="Ditt företag"
                                    onChange={e => ändra({ namn: e.target.value })} maxLength={SKYLT_NAMN_MAX} autoComplete="organization"
                                />
                            </label>
                            <div role="radiogroup" aria-label="Husets färg" className="mt-3 grid grid-cols-8 gap-1.5">
                                {HUS_FARG_NYCKLAR.map(f => (
                                    <button
                                        key={f} type="button" role="radio" aria-checked={val.farg === f} aria-label={HUS_FARGER[f].namn} title={HUS_FARGER[f].namn}
                                        onClick={() => ändra({ farg: f })}
                                        className={`flex aspect-square items-center justify-center rounded-xl bg-[#e4ecda] p-1 transition ${val.farg === f ? 'ring-2 ring-[#c98a0c]' : 'hover:brightness-95'}`}
                                    >
                                        <Spelhus farg={f} className="h-full w-full" />
                                    </button>
                                ))}
                            </div>
                        </section>
                        <section>
                            <h2 className={H2}>Hur långt ut ska det synas?</h2>
                            <p className={`mb-3 mt-1 ${BODY}`}>Ju tidigare huset syns när man zoomar, desto fler ser det. Kartan visar var det tänds.</p>
                            <HusNivaVal valt={val.niva} paket={val.paket} onVal={niva => ändra({ niva })} />
                        </section>
                        <section>
                            <h2 className={H2}>Vad vill du visa?</h2>
                            <p className={`mt-1 ${BODY}`}>Fyll i kortet som kunden ser, nu eller efter köpet. Du kan alltid ändra.</p>
                            <Erbjudanden
                                namn={val.namn} farg={val.farg} sajt={val.sajt || null} rader={val.rader} onRader={ändraRader} låst={upptagen}
                                bild={rad => <Bildruta farg={val.farg} src={bilder[rad.id] ?? null} låst={upptagen} onFil={fil => void provaBild(rad.id, fil)} />}
                            />
                            {bildBesked && <p role="alert" className="mt-2 text-sm font-bold text-rose-700 dark:text-rose-400">{bildBesked}</p>}
                            <p className={`mt-3 ${SMALL}`}>Högst {VAROR_MAX} erbjudanden. Vi granskar bilderna efter köpet. Kunden köper på din egen sida, så antalet kvar ändrar du själv.</p>
                        </section>
                        <section className="flex flex-col gap-4">
                            <h2 className={H2}>Vart ska kunden?</h2>
                            <label className={LABEL}>
                                Hemsida <span className="font-medium text-slate-500 dark:text-zinc-400">(dit knapparna leder)</span>
                                <input className={FIELD} value={val.sajt} onChange={e => ändra({ sajt: e.target.value })} maxLength={SKYLT_SAJT_MAX} placeholder="dinsida.se" inputMode="url" autoComplete="url" />
                            </label>
                            <label className={LABEL}>
                                Adress <span className="font-medium text-slate-500 dark:text-zinc-400">(valfri)</span>
                                <input className={FIELD} value={val.adress} onChange={e => ändra({ adress: e.target.value })} maxLength={SKYLT_ADRESS_MAX} placeholder="Storgatan 1, Växjö" autoComplete="street-address" />
                            </label>
                        </section>
                        <section>
                            <h2 className={`mb-3 ${H2}`}>Hur länge?</h2>
                            <HusPaketVal valt={val.paket} niva={val.niva} onVal={paket => ändra({ paket })} />
                        </section>
                    </div>
                    {/* Mobilen: priset följer med längst ner. */}
                    <div className="sticky bottom-0 z-30 -mx-5 mt-8 border-t border-slate-200 bg-slate-50/95 px-5 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur-md dark:border-zinc-800 dark:bg-zinc-950/95 lg:hidden">
                        {betala}
                    </div>
                </div>
            )}
            {authOpen && (
                <AuthModal open reason={sessionId ? 'Logga in med kontot du betalade med' : 'Logga in för att köpa huset'} onClose={() => setAuthOpen(false)} />
            )}
        </>
    );
}
