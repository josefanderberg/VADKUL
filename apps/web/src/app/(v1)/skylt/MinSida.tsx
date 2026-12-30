'use client';

import { useState } from 'react';
import dynamic from 'next/dynamic';
import { skyltNyckel } from '@/utils/skyltKop';
import MinaSkyltar, { type Flytt } from './MinSkylt';
import { BODY } from './skyltDelar';
import { useSok } from './useSok';

const AuthModal = dynamic(() => import('@/components/v2/AuthModal'), { ssr: false });

export default function MinSida() {
    const search = useSok();
    return (
        <div className="max-w-3xl mx-auto px-5 pt-8 pb-14">
            <h1 className="text-2xl sm:text-[2rem] font-black leading-tight tracking-tight text-slate-900 dark:text-white">Mina hus och skyltar</h1>
            <p className={`mt-2 max-w-xl ${BODY}`}>Ändra erbjudanden, text och bild, flytta på kartan eller förläng.</p>
            {search === null ? <div className="min-h-[28rem]" /> : <Innehall search={search} />}
        </div>
    );
}

/**
 * Min skylt (#466): /skylt/min, från profilen. Med ?id=&lat=&lng=
 * kommer man tillbaka från kartans platsval och får spara den nya platsen.
 */
function Innehall({ search }: { search: string }) {
    const [flytt] = useState<Flytt | null>(() => {
        const p = new URLSearchParams(search);
        const skyltId = skyltNyckel(p.get('id'));
        const lat = Number(p.get('lat'));
        const lng = Number(p.get('lng'));
        return skyltId && p.get('lat') !== null && p.get('lng') !== null && Number.isFinite(lat) && Number.isFinite(lng)
            ? { skyltId, lat, lng }
            : null;
    });
    const [authOpen, setAuthOpen] = useState(false);
    return (
        <>
            <MinaSkyltar flytt={flytt} onLoggaIn={() => setAuthOpen(true)} />
            {authOpen && <AuthModal open reason="Logga in med kontot du köpte med" onClose={() => setAuthOpen(false)} />}
        </>
    );
}
