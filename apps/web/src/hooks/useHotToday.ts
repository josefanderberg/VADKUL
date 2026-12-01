'use client';

/**
 * Dagens mest öppnade event (#318), rangordnade - listan bakom glittret på
 * kartan. Hämtas från /api/events/hett (CDN-cachad, några kB) när kartan
 * monteras och sedan var tionde minut medan fliken syns. En dold flik hämtar
 * ingenting; den hämtar direkt när den syns igen om listan hunnit bli gammal.
 * Botar hämtar aldrig (samma regel som eventlagren). Fel = ingen lista, inget
 * glitter - aldrig något som stör kartan.
 */
import { useEffect, useState } from 'react';
import { isApiBot } from '@/utils/apiBot';
import { HOT_TODAY_POLL_MS } from '@/utils/hotToday';

export function useHotToday(): readonly string[] | null {
    const [ids, setIds] = useState<readonly string[] | null>(null);

    useEffect(() => {
        if (typeof navigator !== 'undefined' && isApiBot(navigator.userAgent)) return;
        let alive = true;
        let lastAt = 0;
        const load = () => {
            lastAt = Date.now();
            fetch('/api/events/hett')
                .then(r => (r.ok ? r.json() : null))
                .then((body: { ids?: unknown } | null) => {
                    if (!alive || !body || !Array.isArray(body.ids)) return;
                    const next = body.ids.filter((x): x is string => typeof x === 'string');
                    // Samma lista → samma referens, så kartan inte räknar om i onödan.
                    setIds(prev => (prev && prev.length === next.length && prev.every((v, i) => v === next[i]) ? prev : next));
                })
                .catch(() => { /* offline - försök vid nästa tick */ });
        };
        // Lite marginal: intervallet kan slå några ms före tio minuter, och
        // skulle då hoppa över ett helt varv.
        const tick = () => {
            if (document.visibilityState === 'visible' && Date.now() - lastAt >= HOT_TODAY_POLL_MS - 10_000) load();
        };
        load();
        const timer = setInterval(tick, HOT_TODAY_POLL_MS);
        document.addEventListener('visibilitychange', tick);
        return () => {
            alive = false;
            clearInterval(timer);
            document.removeEventListener('visibilitychange', tick);
        };
    }, []);

    return ids;
}
