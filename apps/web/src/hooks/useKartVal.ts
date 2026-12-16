'use client';

/**
 * Kartvalet i profilen (#459): vilka skyltar som syns och om vädret och molnen
 * ritas. Reglerna bor i kontraktets kartVal.ts.
 *
 * Valet är ett litet lager på sidan som enheten (localStorage) läses in i
 * första gången någon frågar. Servern och hydreringen ser standarden, sedan
 * enhetens val (useSyncExternalStore) - kartan och vädret hinner inte rita
 * något före det. Ett val i en annan flik följer med ('storage'). För
 * inloggade vinner kontots users.kartval när sidans kontohydrering läst
 * dokumentet (applyAccount), som startstaden. Ett val man gjort under besöket
 * vinner över ett konto som läses in efteråt.
 */
import { useCallback, useRef, useSyncExternalStore } from 'react';
import { doc, setDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import {
    KARTVAL_FALT, KARTVAL_LAGRING, KARTVAL_STANDARD, lasEnhetensKartVal, lasKartVal, sammaKartVal,
    sparaEnhetensKartVal, type KartVal,
} from '@/utils/kartVal';

let nu: KartVal | null = null;
const lyssnare = new Set<() => void>();

function kartValNu(): KartVal {
    nu ??= lasEnhetensKartVal() ?? KARTVAL_STANDARD;
    return nu;
}

function serverns(): KartVal {
    return KARTVAL_STANDARD;
}

function sätt(next: KartVal): void {
    sparaEnhetensKartVal(next);
    if (nu && sammaKartVal(nu, next)) return;
    nu = next;
    lyssnare.forEach(l => l());
}

function prenumerera(lyssna: () => void): () => void {
    lyssnare.add(lyssna);
    const vidLagring = (e: StorageEvent) => {
        if (e.key !== KARTVAL_LAGRING) return;
        const annan = lasKartVal(e.newValue) ?? KARTVAL_STANDARD;
        if (nu && sammaKartVal(nu, annan)) return;
        nu = annan;
        lyssnare.forEach(l => l());
    };
    window.addEventListener('storage', vidLagring);
    return () => {
        lyssnare.delete(lyssna);
        window.removeEventListener('storage', vidLagring);
    };
}

export function useKartVal(uid: string | null) {
    const val = useSyncExternalStore(prenumerera, kartValNu, serverns);
    const ändratRef = useRef(false);

    /** Kontots sparade fält (users.kartval), när kontohydreringen läst det. */
    const applyAccount = useCallback((raw: unknown) => {
        const kontots = lasKartVal(raw);
        if (!kontots || ändratRef.current) return;
        sätt(kontots);
    }, []);

    const change = useCallback((next: KartVal) => {
        ändratRef.current = true;
        sätt(next);
        if (uid) {
            setDoc(doc(db, 'users', uid), { [KARTVAL_FALT]: next }, { merge: true })
                .catch(e => console.warn('Kunde inte spara kartvalet:', e));
        }
    }, [uid]);

    return { val, change, applyAccount };
}
