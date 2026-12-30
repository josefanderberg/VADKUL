import type { SkyltHandelse } from '@/lib/outreach/skyltStatistik';

/**
 * Räkna att någon öppnade en skylt eller ett hus på kartan, eller gick vidare
 * (#502). En gång per objekt och sidladdning, så att den som trycker fram och
 * tillbaka räknas en gång. Aldrig i dev-läget: det skriver till samma databas.
 */
const räknade = new Set<string>();
export function raknaSkylt(id: string, vad: SkyltHandelse): void {
    const nyckel = `${id}|${vad}`;
    if (process.env.NODE_ENV !== 'production' || räknade.has(nyckel)) return;
    räknade.add(nyckel);
    const body = JSON.stringify({ id, vad });
    try {
        // Beacon: klicket vidare byter ofta sida innan ett vanligt anrop hinner fram.
        if (navigator.sendBeacon?.('/api/stats/skylt', new Blob([body], { type: 'application/json' }))) return;
    } catch { /* prova fetch */ }
    fetch('/api/stats/skylt', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, keepalive: true }).catch(() => { /* bara statistik */ });
}
