'use client';

/**
 * Min skylt (#466, Josef 21/12: "kan jag hantera min skylt på min profil
 * sen? ... man kanske vill ha bilden så den täcker hela bakgrunden med.
 * alltså redigera eller byta typ"): /skylt/min, dit profilens rad "Min
 * skylt" leder. Ägaren
 *   - ändrar namn, adress och hemsida (syns på kartan inom tio minuter)
 *   - skickar in en ny logga eller en helbild, som vi granskar innan den syns
 *   - byter nivå (Stripe tar mellanskillnaden på nästa faktura)
 *   - flyttar en egen nål via kartans platsval, som leder tillbaka hit
 *   - säger upp, eller ångrar uppsägningen
 * Allt går genom functions (callablen `skylt`), reglerna i kontraktets
 * skyltHantering.ts.
 */
import { useCallback, useEffect, useState } from 'react';
import { ExternalLink, Loader2, MapPin, Move } from 'lucide-react';
import { type HusPaket } from '@vadkul/kontrakt';
import { useAuth } from '@/context/AuthContext';
import {
    SKYLT_ADRESS_MAX, SKYLT_EGEN_TYP, SKYLT_NAMN_MAX, SKYLT_NIVA_INFO, SKYLT_SAJT_MAX, SKYLT_KOP_SIDA, SKYLT_SIDA, skyltNalFlyttHref,
    lasSkyltKopNiva, type SkyltKopNiva,
} from '@/utils/skyltKop';
import { skalaSkyltBild } from '@/utils/skyltBild';
import {
    andraSkylt, bytSkyltNiva, forlangPlats, hamtaMinaSkyltar, oppnaSkyltPortal, sagUppSkylt, skickaSkyltBild, skyltFeltext,
    type MinSkylt,
} from '@/services/skyltService';
import MittHus from './MittHus';
import {
    ACCENT_BUTTON, BODY, datum, FIELD, Forhandsvisning, H2, HusPaketVal, Kort, LABEL, LINK, NivaVal, QUIET_BUTTON, SMALL, type ValdBild,
} from './skyltDelar';

const DELRUBRIK = 'text-sm font-black text-slate-900 dark:text-white';
const FEL = 'text-sm font-bold text-rose-700 dark:text-rose-400';
const OK = 'text-sm font-bold text-emerald-700 dark:text-emerald-400';

/** En ny punkt från kartans platsval (?id=&lat=&lng=). */
export interface Flytt {
    skyltId: string;
    lat: number;
    lng: number;
}

/** Tar bort flytten ur adressen, så en omladdning inte frågar igen. */
function rensaFlytt() {
    const url = new URL(window.location.href);
    for (const k of ['id', 'lat', 'lng']) url.searchParams.delete(k);
    window.history.replaceState(null, '', url.toString());
}

export default function MinaSkyltar({ flytt, onLoggaIn }: { flytt: Flytt | null; onLoggaIn: () => void }) {
    const { user, loading } = useAuth();
    const uid = user && !user.isAnonymous ? user.uid : null;
    const [svar, setSvar] = useState<{ uid: string; skyltar: MinSkylt[] | null; fel: string | null } | null>(null);
    useEffect(() => {
        if (!uid) return;
        let aktuell = true;
        hamtaMinaSkyltar().then(
            skyltar => { if (aktuell) setSvar({ uid, skyltar, fel: null }); },
            err => { if (aktuell) setSvar({ uid, skyltar: null, fel: skyltFeltext(err) }); },
        );
        return () => { aktuell = false; };
    }, [uid]);
    // Kartans Redigera (#491) pekar ut skylten i adressen: hoppa dit när listan kommit.
    useEffect(() => {
        if (!svar?.skyltar || !/^#skylt-\d+$/.test(window.location.hash)) return;
        document.getElementById(window.location.hash.slice(1))?.scrollIntoView({ block: 'start' });
    }, [svar?.uid, !!svar?.skyltar]); // eslint-disable-line react-hooks/exhaustive-deps
    const ersatt = useCallback((s: MinSkylt) => {
        setSvar(prev => (prev?.skyltar ? { ...prev, skyltar: prev.skyltar.map(x => (x.skyltId === s.skyltId ? s : x)) } : prev));
    }, []);

    if (!loading && !uid) {
        return (
            <Kort>
                <h2 className={H2}>Logga in för att se dina hus och skyltar</h2>
                <p className={`mt-1.5 ${BODY}`}>Använd kontot du köpte med.</p>
                <button type="button" onClick={onLoggaIn} className={`mt-4 ${QUIET_BUTTON}`}>Logga in</button>
            </Kort>
        );
    }
    const aktuellt = svar && svar.uid === uid ? svar : null;
    if (!aktuellt) {
        return (
            <Kort>
                <p className="flex items-center gap-2 text-sm font-bold text-slate-600 dark:text-zinc-300">
                    <Loader2 size={16} className="animate-spin" aria-hidden /> Hämtar...
                </p>
            </Kort>
        );
    }
    if (aktuellt.fel || !aktuellt.skyltar) {
        return (
            <Kort>
                <h2 className={H2}>Sidan gick inte att hämta</h2>
                <p className={`mt-1.5 ${BODY}`}>{aktuellt.fel} Ladda om sidan om en stund.</p>
            </Kort>
        );
    }
    if (!aktuellt.skyltar.length) {
        return (
            <Kort>
                <h2 className={H2}>Du har inget hus och ingen skylt än</h2>
                <p className={`mt-1.5 ${BODY}`}>Köpte du med ett annat konto? Logga in med det, eller skriv till <a href="mailto:hej@vadkul.se" className={LINK}>hej@vadkul.se</a>.</p>
                <a href={SKYLT_SIDA} className={`mt-4 ${ACCENT_BUTTON}`}>Se vad du kan köpa</a>
            </Kort>
        );
    }
    return (
        <>
            {aktuellt.skyltar.map(s => (
                <div key={s.skyltId} id={`skylt-${s.skyltId}`} className="scroll-mt-16">
                    <SkyltHantering
                        skylt={s}
                        uid={aktuellt.uid}
                        flytt={flytt && flytt.skyltId === s.skyltId ? flytt : null}
                        onSkylt={ersatt}
                    />
                </div>
            ))}
        </>
    );
}

function statusText(s: MinSkylt): string {
    if (s.husPaket) {
        return s.aktiv
            ? `Syns till och med ${datum(s.periodSlut)}. Sedan slutar det av sig själv.`
            : 'Syns inte längre på kartan. Förläng, så är allt tillbaka som förut.';
    }
    if (!s.aktiv) return 'Skylten syns inte längre på kartan.';
    if (s.avslutas) return `Uppsagd. Skylten syns till och med ${datum(s.avslutas)}.`;
    if (s.status === 'past_due') return 'Senaste dragningen gick inte igenom. Byt kort under Kort och kvitton, annars släcks skylten.';
    return s.periodSlut ? `Aktiv. Nästa dragning ${datum(s.periodSlut)}.` : 'Aktiv.';
}

function SkyltHantering({ skylt, uid, flytt, onSkylt }: {
    skylt: MinSkylt; uid: string; flytt: Flytt | null; onSkylt: (s: MinSkylt) => void;
}) {
    const typ = skylt.typ ?? SKYLT_EGEN_TYP;
    const egenNal = typ === SKYLT_EGEN_TYP;
    // En köpt plats (#490, #500) har ingen prenumeration, och nivån ligger fast.
    const kopt = !!skylt.husPaket;
    const arHus = !!skylt.hyrtHus;
    const Den = arHus ? 'Huset' : 'Skylten';
    const kanBetala = skylt.aktiv && !kopt;
    // Vilken del som arbetar just nu, och vad som gick bra eller fel var.
    const [upptagen, setUpptagen] = useState<string | null>(null);
    const [besked, setBesked] = useState<{ del: string; ok: boolean; text: string } | null>(null);
    const kör = useCallback(async (del: string, jobb: () => Promise<MinSkylt>, okText: string) => {
        setUpptagen(del);
        setBesked(null);
        try {
            onSkylt(await jobb());
            setBesked({ del, ok: true, text: okText });
            return true;
        } catch (err) {
            setBesked({ del, ok: false, text: skyltFeltext(err) });
            return false;
        } finally {
            setUpptagen(null);
        }
    }, [onSkylt]);
    const visaBesked = (del: string) => (besked?.del === del
        ? <p role={besked.ok ? 'status' : 'alert'} className={`mt-2 ${besked.ok ? OK : FEL}`}>{besked.text}</p>
        : null);
    const snurr = (del: string) => (upptagen === del ? <Loader2 size={15} className="animate-spin" aria-hidden /> : null);

    // ── Texten ──
    const [namn, setNamn] = useState(skylt.namn);
    const [adress, setAdress] = useState(skylt.adress ?? '');
    const [sajt, setSajt] = useState(skylt.sajt ?? '');
    const textAndrad = namn.trim() !== skylt.namn || adress.trim() !== (skylt.adress ?? '') || sajt.trim() !== (skylt.sajt ?? '');
    const sparaText = () => kör('text', () => andraSkylt(skylt.skyltId, { namn, adress, sajt }), 'Sparat. Kartan visar det inom tio minuter.');

    // ── Bilden ──
    const [bild, setBild] = useState<ValdBild | null>(null);
    // Förhandsvisningen startas om efter ett inskick (nyckeln), så valet nollställs.
    const [bildNyckel, setBildNyckel] = useState(0);
    const ritningAndrad = !!bild && !bild.fil && !!skylt.logga && (bild.fyll !== skylt.loggaFyll || bild.ljus !== skylt.loggaLjus || bild.fri !== !!skylt.loggaFri);
    const skickaBild = async () => {
        if (!bild?.fil) return;
        setUpptagen('bild');
        setBesked(null);
        try {
            const skalad = await skalaSkyltBild(bild.fil);
            if (!skalad) throw new Error('Bilden blev för stor. Prova en enklare bild, eller en PNG med färre färger.');
            onSkylt(await skickaSkyltBild(uid, skylt.skyltId, skalad.blob, skalad.typ, { fyll: bild.fyll, ljus: bild.ljus, fri: bild.fri }));
            setBild(null);
            setBildNyckel(n => n + 1);
            setBesked({ del: 'bild', ok: true, text: 'Tack! Vi granskar bilden och lägger upp den, oftast inom ett dygn.' });
        } catch (err) {
            setBesked({ del: 'bild', ok: false, text: skyltFeltext(err) });
        } finally {
            setUpptagen(null);
        }
    };
    const sparaRitning = () => kör(
        'bild',
        () => andraSkylt(skylt.skyltId, { loggaFyll: bild?.fyll ?? skylt.loggaFyll, loggaLjus: bild?.ljus ?? skylt.loggaLjus, loggaFri: bild?.fri ?? !!skylt.loggaFri }),
        'Sparat. Kartan visar det inom tio minuter.',
    ).then(ok => { if (ok) setBild(null); });

    // ── Nivån ──
    const [niva, setNiva] = useState<SkyltKopNiva>(lasSkyltKopNiva(skylt.niva));
    const bytNiva = () => kör('niva', () => bytSkyltNiva(skylt.skyltId, niva), `Klart. Skylten är nu ${SKYLT_NIVA_INFO[niva].namn}.`);

    // ── Platsen ──
    const flyttHref = egenNal ? skyltNalFlyttHref({ lat: skylt.lat, lng: skylt.lng, skyltId: skylt.skyltId, hantera: true }) : null;
    const [visaFlytt, setVisaFlytt] = useState(!!flytt);
    const sparaFlytt = () => {
        if (!flytt) return;
        void kör('plats', () => andraSkylt(skylt.skyltId, { lat: flytt.lat, lng: flytt.lng }), `${Den} är flyttad. Kartan visar den nya platsen inom tio minuter.`)
            .then(ok => { if (ok) { setVisaFlytt(false); rensaFlytt(); } });
    };
    const kartHref = `/?plats=${skylt.lat.toFixed(6)},${skylt.lng.toFixed(6)},16`;

    // ── Prenumerationen ──
    const [fragaUppsagning, setFragaUppsagning] = useState(false);
    const sagUpp = (upp: boolean) => kör(
        'prenumeration',
        () => sagUppSkylt(skylt.skyltId, upp),
        upp ? 'Uppsagd. Skylten syns perioden ut och du dras inget mer.' : 'Uppsägningen är ångrad. Skylten fortsätter som förut.',
    ).then(() => setFragaUppsagning(false));
    const portal = async () => {
        setUpptagen('portal');
        setBesked(null);
        try {
            await oppnaSkyltPortal(skylt.skyltId);
        } catch (err) {
            setBesked({ del: 'prenumeration', ok: false, text: skyltFeltext(err) });
            setUpptagen(null);
        }
    };

    // ── Förlängningen av en köpt plats ──
    const [paket, setPaket] = useState<HusPaket>(skylt.husPaket ?? 'manad');
    const forlang = async () => {
        setUpptagen('forlang');
        setBesked(null);
        try {
            await forlangPlats(skylt.skyltId, paket);
        } catch (err) {
            setBesked({ del: 'forlang', ok: false, text: skyltFeltext(err) });
            setUpptagen(null);
        }
    };

    const inskick = skylt.bildInskick;
    return (
        <Kort>
            <p className="text-xs font-black uppercase tracking-[0.14em] text-[#006AA7] dark:text-sky-300">
                {arHus ? `Mitt hus · ${SKYLT_NIVA_INFO[skylt.niva].namn}` : `Min skylt · ${SKYLT_NIVA_INFO[skylt.niva].namn}`}
            </p>
            <h2 className={`mt-1 ${H2}`}>{skylt.namn}</h2>
            <p className={`mt-1 ${BODY}`}>{statusText(skylt)}</p>
            {!skylt.aktiv && !kopt && (
                <a href={SKYLT_KOP_SIDA} className={`mt-3 ${ACCENT_BUTTON}`}>Skaffa en ny plats</a>
            )}

            {visaFlytt && flytt && (
                <div className="mt-4 rounded-2xl bg-sky-50 dark:bg-sky-400/10 px-4 py-3.5">
                    <p className={DELRUBRIK}>Flytta {Den.toLowerCase()} hit?</p>
                    <p className={`mt-1 ${BODY}`}>Du valde en ny plats på kartan. Spara den, så flyttas {Den.toLowerCase()} dit.</p>
                    <div className="mt-3 flex flex-wrap items-center gap-3">
                        <button type="button" onClick={sparaFlytt} disabled={!!upptagen} className={ACCENT_BUTTON}>
                            {snurr('plats')} Spara platsen
                        </button>
                        <a href={`/?plats=${flytt.lat.toFixed(6)},${flytt.lng.toFixed(6)},16`} className={`text-sm ${LINK}`}>Se platsen</a>
                        <button type="button" onClick={() => { setVisaFlytt(false); rensaFlytt(); }} className="text-sm font-bold text-slate-500 dark:text-zinc-400 underline">
                            Avbryt
                        </button>
                    </div>
                    {visaBesked('plats')}
                </div>
            )}

            {/* Utseendet och erbjudandena först på en köpt plats */}
            {kopt && skylt.aktiv && <MittHus skylt={skylt} uid={uid} onSkylt={onSkylt} />}

            {/* Bilden */}
            {!arHus && <div className="mt-6">
                <h3 className={DELRUBRIK}>Logga eller bild</h3>
                <Forhandsvisning
                    key={bildNyckel}
                    typ={typ}
                    namn={namn}
                    startLogga={skylt.logga}
                    startLjus={skylt.loggaLjus}
                    startFyll={skylt.loggaFyll}
                    startFri={!!skylt.loggaFri}
                    onVal={setBild}
                    bildText={skylt.logga ? 'Ladda upp en ny bild' : 'Ladda upp din logga'}
                    text={bild?.fil
                        ? 'Så här blir skylten. Bilden syns på kartan när vi har granskat den.'
                        : skylt.logga
                            ? 'Så här ser skylten ut på kartan nu. Välj Fyll hela skylten för en bild som täcker hela tavlan.'
                            : 'Tills din logga är godkänd står namnet på skylten.'}
                />
                {inskick && !inskick.avvisad && !bild?.fil && (
                    <p className={`mt-2 ${SMALL}`}>
                        En ny bild väntar på granskning{inskick.inskickad ? ` (inskickad ${datum(inskick.inskickad)})` : ''}. Den nuvarande står kvar tills dess.
                    </p>
                )}
                {inskick?.avvisad && !bild?.fil && (
                    <p className={`mt-2 ${FEL}`}>Den senaste bilden godkändes inte: {inskick.avvisad}</p>
                )}
                {(bild?.fil || ritningAndrad) && (
                    <div className="mt-3">
                        <button
                            type="button"
                            onClick={() => void (bild?.fil ? skickaBild() : sparaRitning())}
                            disabled={!!upptagen}
                            className={ACCENT_BUTTON}
                        >
                            {snurr('bild')} {bild?.fil ? 'Skicka bilden för granskning' : 'Spara'}
                        </button>
                    </div>
                )}
                {visaBesked('bild')}
            </div>}

            {/* Texten */}
            <form className="mt-6 flex flex-col gap-4" onSubmit={e => { e.preventDefault(); void sparaText(); }}>
                <h3 className={DELRUBRIK}>{arHus ? 'Företaget' : 'Texten i skyltens ruta'}</h3>
                <label className={LABEL}>
                    {arHus ? 'Namn' : 'Namn på skylten'}
                    <input className={FIELD} value={namn} onChange={e => setNamn(e.target.value)} maxLength={SKYLT_NAMN_MAX} required autoComplete="organization" />
                </label>
                <label className={LABEL}>
                    Adress <span className="font-medium text-slate-400 dark:text-zinc-500">(valfri)</span>
                    <input className={FIELD} value={adress} onChange={e => setAdress(e.target.value)} maxLength={SKYLT_ADRESS_MAX} placeholder="Storgatan 1, Växjö" autoComplete="street-address" />
                </label>
                <label className={LABEL}>
                    Hemsida <span className="font-medium text-slate-400 dark:text-zinc-500">(valfri)</span>
                    <input className={FIELD} value={sajt} onChange={e => setSajt(e.target.value)} maxLength={SKYLT_SAJT_MAX} placeholder="dinsida.se" inputMode="url" autoComplete="url" />
                </label>
                <div>
                    <button type="submit" disabled={!textAndrad || !!upptagen} className={QUIET_BUTTON}>
                        {snurr('text')} Spara texten
                    </button>
                    {visaBesked('text')}
                </div>
            </form>

            {/* Platsen */}
            <div className="mt-6">
                <h3 className={DELRUBRIK}>Platsen</h3>
                {flyttHref ? (
                    <p className={`mt-1 ${SMALL}`}>
                        {Den} står på punkten du valde.{' '}
                        <a href={flyttHref} className={`inline-flex items-center gap-1 ${LINK}`}>
                            <Move size={12} aria-hidden /> Flytta {Den.toLowerCase()}
                        </a>
                        {' '}eller <a href={kartHref} className={LINK}>se platsen på kartan</a>.
                    </p>
                ) : (
                    <p className={`mt-1 ${SMALL}`}>
                        <MapPin size={12} className="inline -mt-0.5" aria-hidden /> Skylten står där ditt ställe står på kartan.{' '}
                        <a href={kartHref} className={LINK}>Se den</a>. Står den fel? Skriv till <a href="mailto:hej@vadkul.se" className={LINK}>hej@vadkul.se</a>.
                    </p>
                )}
            </div>

            {/* En äldre prenumeration med tillägget påslaget (#488) */}
            {!kopt && skylt.husTillagg && skylt.aktiv && <MittHus skylt={skylt} uid={uid} onSkylt={onSkylt} />}

            {/* Förläng en köpt plats (#490) */}
            {kopt && (
                <div className="mt-6 border-t border-slate-100 dark:border-zinc-800 pt-5">
                    <h3 className={`mb-2.5 ${DELRUBRIK}`}>Förläng</h3>
                    <HusPaketVal valt={paket} niva={skylt.niva} onVal={upptagen ? undefined : setPaket} />
                    <p className={`mt-2 ${SMALL}`}>{skylt.aktiv ? 'Tiden läggs på det du har kvar. ' : ''}Du betalar en gång hos Stripe. Vill du byta hur långt ut {Den.toLowerCase()} syns? Skriv till hej@vadkul.se.</p>
                    <div className="mt-3 flex flex-wrap items-center gap-3">
                        <button type="button" onClick={() => void forlang()} disabled={!!upptagen} className={ACCENT_BUTTON}>{snurr('forlang')} Förläng</button>
                        <button type="button" onClick={() => void portal()} disabled={!!upptagen} className={`inline-flex items-center gap-1.5 text-sm ${LINK}`}>
                            {snurr('portal')} Kvitton
                        </button>
                    </div>
                    {visaBesked('forlang')}
                    {visaBesked('prenumeration')}
                </div>
            )}

            {/* Nivån */}
            {kanBetala && (
                <div className="mt-6">
                    <h3 className={`mb-2.5 ${DELRUBRIK}`}>Nivå</h3>
                    <NivaVal valt={niva} onVal={upptagen ? undefined : setNiva} />
                    {niva !== skylt.niva && (
                        <div className="mt-3">
                            <p className={SMALL}>
                                {SKYLT_NIVA_INFO[niva].namn} kostar {SKYLT_NIVA_INFO[niva].prisKr} kr i månaden. Skillnaden för resten av
                                månaden räknas på nästa faktura, och skylten byter nivå direkt.
                            </p>
                            <div className="mt-2.5 flex flex-wrap items-center gap-3">
                                <button type="button" onClick={() => void bytNiva()} disabled={!!upptagen} className={ACCENT_BUTTON}>
                                    {snurr('niva')} Byt till {SKYLT_NIVA_INFO[niva].namn}
                                </button>
                                <button type="button" onClick={() => setNiva(lasSkyltKopNiva(skylt.niva))} className="text-sm font-bold text-slate-500 dark:text-zinc-400 underline">
                                    Behåll {SKYLT_NIVA_INFO[skylt.niva].namn}
                                </button>
                            </div>
                        </div>
                    )}
                    {visaBesked('niva')}
                </div>
            )}

            {/* Prenumerationen */}
            {kanBetala && (
                <div className="mt-6 border-t border-slate-100 dark:border-zinc-800 pt-5">
                    <h3 className={DELRUBRIK}>Prenumerationen</h3>
                    {fragaUppsagning ? (
                        <div className="mt-2">
                            <p className={BODY}>
                                Skylten syns till och med {datum(skylt.periodSlut) ?? 'periodens slut'} och du dras inget mer. Du kan ångra dig fram till dess.
                            </p>
                            <div className="mt-3 flex flex-wrap items-center gap-3">
                                <button type="button" onClick={() => void sagUpp(true)} disabled={!!upptagen} className={QUIET_BUTTON}>
                                    {snurr('prenumeration')} Ja, säg upp
                                </button>
                                <button type="button" onClick={() => setFragaUppsagning(false)} className="text-sm font-bold text-slate-500 dark:text-zinc-400 underline">
                                    Behåll skylten
                                </button>
                            </div>
                        </div>
                    ) : (
                        <div className="mt-2.5 flex flex-wrap items-center gap-3">
                            {skylt.avslutas ? (
                                <button type="button" onClick={() => void sagUpp(false)} disabled={!!upptagen} className={ACCENT_BUTTON}>
                                    {snurr('prenumeration')} Ångra uppsägningen
                                </button>
                            ) : (
                                <button type="button" onClick={() => setFragaUppsagning(true)} disabled={!!upptagen} className={QUIET_BUTTON}>
                                    Säg upp
                                </button>
                            )}
                            <button type="button" onClick={() => void portal()} disabled={!!upptagen} className={`inline-flex items-center gap-1.5 text-sm ${LINK}`}>
                                {upptagen === 'portal' ? <Loader2 size={14} className="animate-spin" aria-hidden /> : <ExternalLink size={14} aria-hidden />}
                                Kort och kvitton
                            </button>
                        </div>
                    )}
                    {visaBesked('prenumeration')}
                </div>
            )}
        </Kort>
    );
}
