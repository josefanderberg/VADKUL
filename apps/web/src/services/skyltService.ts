/**
 * skyltService.ts - platserna på kartan (#330, #500) mot callablen `skylt` i
 * functions (apps/functions/src/skylt.ts). Samma väg som boosten: functions
 * skapar Stripe Checkout, webbläsaren skickas dit, och när stället kommer
 * tillbaka (?skylt_session=cs_...) bekräftar functions köpet hos Stripe och
 * skriver posten. Klienten skickar aldrig pris eller status, bara vilken skylt
 * det gäller.
 */
import { hamtaAnalytics, functions, storage } from '../lib/firebase';
import { husKopHref, varuBildSokvag, type HusKop, type HusPaket, type HyrtHus, type SkyltFilmTyp, type SkyltSymbol, type Vara } from '@vadkul/kontrakt';
import { skyltBildSokvag, type SkyltBildTyp, type SkyltKopNiva, type SkyltNiva, type SkyltTyp } from '../utils/skyltKop';

type Handling = 'bekrafta' | 'status' | 'portal' | 'mina' | 'andra' | 'niva' | 'sagUpp' | 'bild' | 'hus' | 'varubild' | 'husKop';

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
export function loggaSkyltKop(
    sessionId: string, b: SkyltBekraftelse,
    vara: { item_id: string; item_name: string },
): void {
    hamtaAnalytics().then(async instance => {
        if (!instance) return;
        const { logEvent } = await import('firebase/analytics');
        logEvent(instance, 'purchase', {
            transaction_id: sessionId,
            currency: (b.currency ?? 'sek').toUpperCase(),
            ...(typeof b.amountTotal === 'number' ? { value: b.amountTotal / 100 } : {}),
            items: [vara],
        });
    }).catch(() => { /* analytics avstängt */ });
}

// ── Min skylt (#466) ────────────────────────────────────────────────────────

/** Ägarens skylt som hanteringen visar den (functions minSkylt). */
export interface MinSkylt {
    skyltId: string;
    typ: SkyltTyp | null;
    namn: string;
    adress: string | null;
    sajt: string | null;
    lat: number;
    lng: number;
    niva: SkyltNiva;
    /** Den godkända loggan på vadkul.se, eller null (namnet står på skylten). */
    logga: string | null;
    loggaLjus: boolean;
    loggaFyll: boolean;
    /** Fri form utan skylt (#504). Saknas i svaret från äldre functions. */
    loggaFri?: boolean;
    /** Restaurang eller kafé (#508), på en egen nål. Saknas i svaret från äldre functions. */
    symbol?: SkyltSymbol | null;
    /** En inskickad bild som väntar på granskningen. */
    bildInskick: { fyll: boolean; ljus: boolean; fri?: boolean; inskickad: string | null; avvisad: string | null } | null;
    /** Huset och varorna (#488). Saknas i svaret från äldre functions. */
    husTillagg?: boolean;
    hyrtHus?: HyrtHus | null;
    varor?: Vara[];
    /** Varubilder som väntar på granskning, eller avvisats. */
    varuInskick?: Record<string, { avvisad: string | null; film?: boolean }>;
    /** Ett köpt hus (#490): paketet. Annars en vanlig skylt. */
    husPaket?: HusPaket | null;
    aktiv: boolean;
    status: string;
    periodSlut: string | null;
    avslutas: string | null;
}

export async function hamtaMinaSkyltar(): Promise<MinSkylt[]> {
    const { skyltar } = await anropa<{ skyltar?: MinSkylt[] }>('mina', {});
    return Array.isArray(skyltar) ? skyltar : [];
}

export interface SkyltAndringIn {
    namn?: string;
    adress?: string;
    sajt?: string;
    lat?: number;
    lng?: number;
    loggaFyll?: boolean;
    loggaLjus?: boolean;
    loggaFri?: boolean;
    /** Tom text tar bort symbolen. */
    symbol?: SkyltSymbol | '';
}

export async function andraSkylt(skyltId: string, andring: SkyltAndringIn): Promise<MinSkylt> {
    return (await anropa<{ skylt: MinSkylt }>('andra', { skyltId, andring })).skylt;
}

export async function bytSkyltNiva(skyltId: string, niva: SkyltKopNiva): Promise<MinSkylt> {
    return (await anropa<{ skylt: MinSkylt }>('niva', { skyltId, niva })).skylt;
}

/** Säg upp vid periodens slut (upp), eller ångra uppsägningen. */
export async function sagUppSkylt(skyltId: string, upp: boolean): Promise<MinSkylt> {
    return (await anropa<{ skylt: MinSkylt }>('sagUpp', { skyltId, upp })).skylt;
}

/**
 * En ny bild till skylten: laddas upp under ägarens egen mapp i Storage och
 * läggs sedan i granskningen. Den syns först när vi godkänt den.
 */
export async function skickaSkyltBild(uid: string, skyltId: string, fil: Blob, typ: SkyltBildTyp, val: { fyll: boolean; ljus: boolean; fri: boolean }): Promise<MinSkylt> {
    const { ref, uploadBytes } = await import('firebase/storage');
    const sokvag = skyltBildSokvag(uid, skyltId, typ);
    await uploadBytes(ref(storage, sokvag), fil, { contentType: fil.type });
    return (await anropa<{ skylt: MinSkylt }>('bild', { skyltId, sokvag, ...val })).skylt;
}

// ── Köpa en plats (#490, #500) ───────────────────────────────────────────────────────

/** Köp en plats på kartan, skylt eller hus: skickar webbläsaren till Stripe. */
export async function kopPlats(k: HusKop): Promise<void> {
    await tillStripe({ ...k.teckning, farg: k.farg, paket: k.paket, returnUrl: window.location.href });
}

/** Förläng platsen. Bekräftelsen sker på köpsidan, avbryt leder tillbaka hit. */
export async function forlangPlats(skyltId: string, paket: HusPaket): Promise<void> {
    await tillStripe({
        skyltId, paket, forlang: true,
        returnUrl: new URL(husKopHref(), window.location.origin).toString(), avbrytUrl: window.location.href,
    });
}

async function tillStripe(data: Record<string, unknown>): Promise<void> {
    const { url } = await anropa<{ url?: string }>('husKop', data);
    if (!url) throw new Error('Kunde inte starta betalningen. Försök igen om en stund.');
    window.location.assign(url);
}

// ── Mitt hus (#488) ─────────────────────────────────────────────────────────

/** Spara huset (null = inget hus) och varorna. */
export async function sparaHus(skyltId: string, hus: HyrtHus | null, varor: readonly Vara[]): Promise<MinSkylt> {
    // Bilden hör till granskningen och skickas aldrig härifrån.
    const rena = varor.map(({ id, namn, text, knapp, prisKr, kvar, lank }) => ({
        id, namn, text: text ?? null, knapp: knapp ?? 'kop', prisKr: prisKr ?? null, kvar: kvar ?? null, lank: lank ?? null,
    }));
    return (await anropa<{ skylt: MinSkylt }>('hus', { skyltId, hus, varor: rena })).skylt;
}

/** En bild eller film (#501) till en sparad vara. Syns när vi godkänt den. */
export async function skickaVaruBild(uid: string, skyltId: string, varuId: string, fil: Blob, typ: SkyltBildTyp | SkyltFilmTyp): Promise<MinSkylt> {
    const { ref, uploadBytes } = await import('firebase/storage');
    const sokvag = varuBildSokvag(uid, skyltId, varuId, typ);
    await uploadBytes(ref(storage, sokvag), fil, { contentType: fil.type });
    return (await anropa<{ skylt: MinSkylt }>('varubild', { skyltId, varuId, sokvag })).skylt;
}
