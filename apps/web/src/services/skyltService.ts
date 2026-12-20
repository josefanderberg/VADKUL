/**
 * skyltService.ts - köpet av matskylten (#330) mot callablen `skylt` i
 * functions (apps/functions/src/skylt.ts). Samma väg som boosten: functions
 * skapar Stripe Checkout, webbläsaren skickas dit, och när stället kommer
 * tillbaka (?skylt_session=cs_...) bekräftar functions köpet hos Stripe och
 * skriver posten. Klienten skickar aldrig pris eller status, bara vilken skylt
 * det gäller.
 */
import { analytics, functions } from '../lib/firebase';
import type { SkyltNiva, SkyltTeckning } from '../utils/skyltKop';

type Handling = 'teckna' | 'bekrafta' | 'status' | 'portal';

async function anropa<T>(handling: Handling, data: Record<string, unknown>): Promise<T> {
    const { httpsCallable } = await import('firebase/functions');
    const skylt = httpsCallable<Record<string, unknown>, T>(functions, 'skylt');
    const res = await skylt({ handling, ...data });
    return res.data;
}

/** Ett läsbart felmeddelande ur ett callable-fel (servern skriver texterna). */
export function skyltFeltext(err: unknown): string {
    const text = (err as { message?: unknown })?.message;
    return typeof text === 'string' && text && text !== 'internal' && text !== 'INTERNAL'
        ? text
        : 'Något gick fel. Försök igen om en stund.';
}

/** Starta köpet: skickar webbläsaren till Stripe Checkout. */
export async function tecknaSkylt(t: SkyltTeckning): Promise<void> {
    const { url } = await anropa<{ url?: string }>('teckna', { ...t, returnUrl: window.location.href });
    if (!url) throw new Error('Kunde inte starta betalningen. Försök igen om en stund.');
    window.location.assign(url);
}

export interface SkyltBekraftelse {
    /** aktiv = klart; ej-klar = betalningen inte genomförd än; konflikt = stället har redan en skylt. */
    status: 'aktiv' | 'inaktiv' | 'ej-klar' | 'konflikt';
    skyltId?: string;
    namn?: string;
    periodSlut?: string | null;
    amountTotal?: number | null;
    currency?: string | null;
}

export function bekraftaSkylt(sessionId: string): Promise<SkyltBekraftelse> {
    return anropa<SkyltBekraftelse>('bekrafta', { sessionId });
}

export interface SkyltStatus {
    finns: boolean;
    aktiv: boolean;
    /** Skylten är den inloggades egen. Då följer namn och perioden med. */
    minEgen: boolean;
    namn?: string | null;
    periodSlut?: string | null;
    /** Satt när stället har sagt upp: när skylten slutar synas. */
    avslutas?: string | null;
    /** Skyltens nivå (#465), för ägaren. */
    niva?: SkyltNiva;
}

export function hamtaSkyltStatus(skyltId: string): Promise<SkyltStatus> {
    return anropa<SkyltStatus>('status', { skyltId });
}

/** Stripes kundportal: byt kort, se kvitton, säg upp. */
export async function oppnaSkyltPortal(skyltId: string): Promise<void> {
    const { url } = await anropa<{ url?: string }>('portal', { skyltId, returnUrl: window.location.href });
    if (!url) throw new Error('Det gick inte att öppna prenumerationen just nu.');
    window.location.assign(url);
}

/**
 * Köpet som GA4:s `purchase`, som boosten (logBoostPurchase). Beloppet kommer
 * från Stripe via functions. transaction_id = sessionen, så GA dedupar en
 * omladdning.
 */
export function loggaSkyltKop(sessionId: string, b: SkyltBekraftelse): void {
    analytics.then(async instance => {
        if (!instance) return;
        const { logEvent } = await import('firebase/analytics');
        logEvent(instance, 'purchase', {
            transaction_id: sessionId,
            currency: (b.currency ?? 'sek').toUpperCase(),
            ...(typeof b.amountTotal === 'number' ? { value: b.amountTotal / 100 } : {}),
            items: [{ item_id: 'skylt_prenumeration', item_name: 'Skylt med logga (månad)' }],
        });
    }).catch(() => { /* analytics avstängt */ });
}
