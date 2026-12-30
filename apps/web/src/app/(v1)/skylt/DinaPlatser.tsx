'use client';

/**
 * Det man redan har, överst på Syns på kartan (#508, Josef 30/12: "kanske bara
 * ha syns på kartan, så får de man redan ha visas först"). Ett litet kort per
 * plats. Den som inte har någon ser bara det som går att skapa.
 */
import { useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import { Loader2, Move, Pencil } from 'lucide-react';
import { SKYLT_NIVA_INFO } from '@vadkul/kontrakt';
import { PlatsSymbol } from '@/components/v2/PlatsSymbol';
import type { MinSkylt } from '@/services/skyltService';
import { arEgenSkyltId, SKYLT_EGEN_TYP, SKYLT_KOP_SIDA, skyltHanteraHref } from '@/utils/skyltKop';
import { ACCENT_BUTTON, H2, LINK, QUIET_BUTTON, SMALL } from './skyltDelar';
import { statusText, useMinaPlatser } from './minaPlatser';

const AuthModal = dynamic(() => import('@/components/v2/AuthModal'), { ssr: false });
/** Så många platser hade man sist: då hålls ytan ledig medan de hämtas. */
const ANTAL = 'vadkul-mina-platser';
const RAM = 'rounded-3xl bg-white dark:bg-zinc-900 ring-1 ring-slate-200 dark:ring-zinc-800';

function Platskort({ s }: { s: MinSkylt }) {
    const ny = !s.aktiv && !s.husPaket;
    const andra = skyltHanteraHref(s.skyltId);
    return (
        <article className={`flex gap-4 overflow-hidden p-3 ${RAM}`}>
            <div className="flex w-28 shrink-0 items-center justify-center rounded-2xl bg-[#93c46c] py-3" aria-hidden>
                <PlatsSymbol
                    farg={s.hyrtHus?.farg ?? null} typ={s.typ ?? SKYLT_EGEN_TYP} namn={s.namn} symbol={s.symbol ?? null}
                    logga={s.logga ? { url: s.logga, fyll: s.loggaFyll, ljus: s.loggaLjus, fri: !!s.loggaFri } : null}
                />
            </div>
            <div className="min-w-0 flex-1 py-1 pr-1">
                <h3 className="truncate text-base font-black text-slate-900 dark:text-white">{s.namn}</h3>
                <p className={SMALL}>{SKYLT_NIVA_INFO[s.niva].namn}. {statusText(s)}</p>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                    {ny && <a href={SKYLT_KOP_SIDA} className={`${ACCENT_BUTTON} !px-4 !py-2`}>Skaffa en ny plats</a>}
                    {s.aktiv && <a href={andra} className={`${ACCENT_BUTTON} !px-4 !py-2`}><Pencil size={13} strokeWidth={2.5} aria-hidden /> Ändra</a>}
                    {s.aktiv && arEgenSkyltId(s.skyltId) && (
                        <a href={`${andra}&del=flytta`} className={`${QUIET_BUTTON} !px-4 !py-2`}>
                            <Move size={13} aria-hidden /> Flytta
                        </a>
                    )}
                    {s.husPaket && <a href={`${andra}&del=tid`} className={`${s.aktiv ? QUIET_BUTTON : ACCENT_BUTTON} !px-4 !py-2`}>Förläng</a>}
                </div>
            </div>
        </article>
    );
}

export default function DinaPlatser() {
    const { uid, loading, skyltar, fel } = useMinaPlatser();
    const [authOpen, setAuthOpen] = useState(false);
    const [antal, setAntal] = useState(0);
    useEffect(() => {
        try {
            // Läses efter första renderingen: sidan är statisk.
            // eslint-disable-next-line react-hooks/set-state-in-effect
            setAntal(Number(localStorage.getItem(ANTAL)) || 0);
        } catch { /* privat läge */ }
    }, []);
    useEffect(() => {
        if (!skyltar) return;
        try {
            localStorage.setItem(ANTAL, String(skyltar.length));
        } catch { /* privat läge */ }
    }, [skyltar]);
    if (!loading && !uid) {
        return (
            <p className="mt-4 text-sm font-medium text-slate-600 dark:text-zinc-300">
                Har du redan en plats? <button type="button" onClick={() => setAuthOpen(true)} className={LINK}>Logga in</button>
                {authOpen && <AuthModal open reason="Logga in med kontot du köpte med" onClose={() => setAuthOpen(false)} />}
            </p>
        );
    }
    if (skyltar ? !skyltar.length : !fel && !antal) return null;
    return (
        <section className="mt-6" id="dina">
            <h2 className={H2}>{skyltar?.length === 1 || antal === 1 ? 'Din plats' : 'Dina platser'}</h2>
            {fel && <p role="alert" className="mt-2 text-sm font-bold text-rose-700 dark:text-rose-400">Det gick inte att hämta det du har. Ladda om sidan om en stund.</p>}
            {!skyltar && !fel && (
                <p className={`mt-3 flex h-28 items-center justify-center gap-2 text-sm font-bold text-slate-600 dark:text-zinc-300 md:max-w-[26rem] ${RAM}`}>
                    <Loader2 size={16} className="animate-spin" aria-hidden /> Hämtar...
                </p>
            )}
            {skyltar && <div className="mt-3 grid gap-4 md:max-w-[52rem] md:grid-cols-2">{skyltar.map(s => <Platskort key={s.skyltId} s={s} />)}</div>}
        </section>
    );
}
