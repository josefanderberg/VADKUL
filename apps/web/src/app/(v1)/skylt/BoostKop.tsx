'use client';

/**
 * Boosta ett event, /skylt/boost (#492): välj ett av sina egna event och betala.
 * Samma köp som eventkortets Boosta (services/boostService). Andras event
 * boostas på kartan. Stripe skickar tillbaka hit med ?boost_session=.
 */
import { useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { Loader2 } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { BOOST_TIERS, confirmEventBoost, hamtaMinaBoostbaraEvent, logBoostPurchase, startEventBoostCheckout } from '@/services/boostService';
import { skyltFeltext } from '@/services/skyltService';
import type { BoostbartEvent } from '@/utils/boostbaraEvent';
import { ACCENT_BUTTON, BODY, datum, H2, Kort, LINK, QUIET_BUTTON, SMALL } from './skyltDelar';
import { useSok } from './useSok';

const AuthModal = dynamic(() => import('@/components/v2/AuthModal'), { ssr: false });
const PRIS = BOOST_TIERS[0].priceLabel;

export default function BoostKop() {
    const search = useSok();
    return search === null ? <div className="min-h-[20rem]" /> : <Innehall search={search} />;
}

function Innehall({ search }: { search: string }) {
    const { user, loading } = useAuth();
    const uid = user && !user.isAnonymous ? user.uid : null;
    const [authOpen, setAuthOpen] = useState(false);
    const [svar, setSvar] = useState<{ uid: string; event: BoostbartEvent[] | null } | null>(null);
    const [upptagen, setUpptagen] = useState<string | null>(null);
    const [fel, setFel] = useState<string | null>(null);

    // Returen från Stripe. Adressen läses en gång: sessionen tas bort ur den.
    const [sessionId] = useState(() => new URLSearchParams(search).get('boost_session'));
    const [kvitto, setKvitto] = useState<'klar' | 'vantar' | 'fel' | null>(null);
    const bekraftad = useRef(false);
    useEffect(() => {
        if (!sessionId || !uid || bekraftad.current) return;
        bekraftad.current = true;
        confirmEventBoost(sessionId).then(b => {
            if (b.applied) logBoostPurchase(sessionId, b);
            const klar = b.applied || b.alreadyApplied;
            setKvitto(klar ? 'klar' : 'vantar');
            if (klar) window.history.replaceState(null, '', window.location.pathname);
        }, err => {
            bekraftad.current = false;
            setFel(skyltFeltext(err));
            setKvitto('fel');
        });
    }, [sessionId, uid]);

    useEffect(() => {
        if (!uid || (sessionId && !kvitto)) return;
        let aktuell = true;
        hamtaMinaBoostbaraEvent(uid).then(
            event => { if (aktuell) setSvar({ uid, event }); },
            () => { if (aktuell) setSvar({ uid, event: null }); },
        );
        return () => { aktuell = false; };
    }, [uid, sessionId, kvitto]);

    const boosta = async (id: string) => {
        setFel(null);
        setUpptagen(id);
        try {
            await startEventBoostCheckout(id, 'week');
            // Webbläsaren är på väg till Stripe: knappen står kvar i laddläge.
        } catch (err) {
            setFel(skyltFeltext(err));
            setUpptagen(null);
        }
    };

    const mina = svar && svar.uid === uid ? svar : null;
    const snurra = (text: string) => (
        <p className="flex items-center gap-2 text-sm font-bold text-slate-600 dark:text-zinc-300">
            <Loader2 size={16} className="animate-spin" aria-hidden /> {text}
        </p>
    );
    return (
        <>
            {sessionId && uid && (
                <Kort>
                    {!kvitto && snurra('Bekräftar betalningen...')}
                    {kvitto === 'klar' && <><h2 className={H2}>Klart! Eventet är boostat.</h2><p className={`mt-1.5 ${BODY}`}>Det lyser i guld på kartan. <a href="/" className={LINK}>Till kartan</a></p></>}
                    {(kvitto === 'vantar' || kvitto === 'fel') && (
                        <>
                            <h2 className={H2}>Betalningen är inte klar än</h2>
                            <p className={`mt-1.5 ${BODY}`}>Ladda om sidan om en stund. Har pengarna dragits? Skriv till <a href="mailto:hej@vadkul.se" className={LINK}>hej@vadkul.se</a>.</p>
                        </>
                    )}
                </Kort>
            )}
            <Kort>
                <h2 className={H2}>Dina event</h2>
                {loading ? <div className="mt-3">{snurra('Hämtar...')}</div> : !uid ? (
                    <>
                        <p className={`mt-1.5 ${BODY}`}>{sessionId ? 'Logga in med kontot du betalade med, så aktiverar vi boosten.' : 'Logga in, så visas eventen du har lagt upp.'}</p>
                        <button type="button" onClick={() => setAuthOpen(true)} className={`mt-4 ${QUIET_BUTTON}`}>Logga in</button>
                    </>
                ) : !mina ? <div className="mt-3">{snurra('Hämtar...')}</div>
                    : !mina.event ? <p className={`mt-1.5 ${BODY}`}>Eventen gick inte att hämta. Ladda om sidan om en stund.</p>
                    : !mina.event.length ? (
                        <>
                            <p className={`mt-1.5 ${BODY}`}>Du har inget kommande event. Att lägga upp ett är gratis.</p>
                            <a href="/?skapa=1" className={`mt-4 ${ACCENT_BUTTON}`}>Skapa ett event</a>
                        </>
                    ) : (
                        <ul className="mt-2 divide-y divide-slate-100 dark:divide-zinc-800">
                            {mina.event.map(e => (
                                <li key={e.id} className="flex items-center gap-3 py-3">
                                    <span className="min-w-0 flex-1">
                                        <span className="block truncate text-sm font-black text-slate-900 dark:text-white">{e.title}</span>
                                        <span className={`block ${SMALL}`}>
                                            {e.serie ? 'Återkommande' : datum(e.time.toISOString())}
                                            {e.boostadTill ? `. Boostat till ${datum(e.boostadTill.toISOString())}` : ''}
                                        </span>
                                    </span>
                                    <button type="button" onClick={() => void boosta(e.id)} disabled={!!upptagen} className={`shrink-0 whitespace-nowrap ${ACCENT_BUTTON} !px-4 !py-2`}>
                                        {upptagen === e.id && <Loader2 size={14} className="animate-spin" aria-hidden />}
                                        {e.boostadTill ? 'Förläng' : 'Boosta'} {PRIS}
                                    </button>
                                </li>
                            ))}
                        </ul>
                    )}
                {fel && <p role="alert" className="mt-3 text-sm font-bold text-rose-700 dark:text-rose-400">{fel}</p>}
                <p className={`mt-4 ${SMALL}`}>
                    Finns eventet redan på kartan? <a href="/" className={LINK}>Hitta det där</a>, tryck på det och välj Boosta.
                </p>
            </Kort>
            {authOpen && <AuthModal open reason={sessionId ? 'Logga in med kontot du betalade med' : 'Logga in för att boosta ett event'} onClose={() => setAuthOpen(false)} />}
        </>
    );
}
