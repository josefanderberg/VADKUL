'use client';

import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '@/context/AuthContext';
import { hamtaMinaSkyltar, skyltFeltext, type MinSkylt } from '@/services/skyltService';
import { datum } from './skyltDelar';

/** Kontots platser. `skyltar` är null tills svaret kommit. */
export function useMinaPlatser() {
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
    const ersatt = useCallback((s: MinSkylt) => {
        setSvar(prev => (prev?.skyltar ? { ...prev, skyltar: prev.skyltar.map(x => (x.skyltId === s.skyltId ? s : x)) } : prev));
    }, []);
    const nu = svar && svar.uid === uid ? svar : null;
    return { uid, loading, skyltar: nu?.skyltar ?? null, fel: nu?.fel ?? null, ersatt };
}

export function statusText(s: MinSkylt): string {
    if (s.husPaket) return s.aktiv ? `Syns till och med ${datum(s.periodSlut)}.` : 'Syns inte längre. Förläng, så är allt tillbaka som förut.';
    if (!s.aktiv) return 'Syns inte längre på kartan.';
    if (s.avslutas) return `Uppsagd. Syns till och med ${datum(s.avslutas)}.`;
    if (s.status === 'past_due') return 'Senaste dragningen gick inte igenom. Byt kort under Ändra, annars släcks skylten.';
    return s.periodSlut ? `Nästa dragning ${datum(s.periodSlut)}.` : 'Syns på kartan.';
}
