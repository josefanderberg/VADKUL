/**
 * KÖPET AV EN PLATS PÅ KARTAN (#490, #500). Josef 30/12 2026: "företaget
 * betalar, 100 kr för en månad och 1000 för ett år", och "skylt/hus/kub kanske
 * ska vara samma ändå. alltså som erbjudande". Man köper platsen, och väljer om
 * den ser ut som en skylt eller ett hus. En engångsbetalning som slutar av sig
 * själv: ingen prenumeration, inget att säga upp. Posten ligger i samma
 * kollektion som skyltarna (skyltPrenumerationer), med `husPaket` satt och utan
 * Stripe-prenumeration. Skyltarna som tecknades före #500 är prenumerationer
 * och fortsätter så tills de sägs upp.
 *
 * DELAS AV WEBBEN OCH FUNCTIONS. Appen säljer inget. Ren modul.
 */
import { lasHyrtHus, type HusFarg } from './hyrdaHus';
import {
    lasSkyltTeckning, SKYLT_EGEN_TYP, HUS_KOP_SIDA, lasSkyltNiva, SKYLT_LEVANDE_STATUSAR, skyltAktiv,
    skyltMetadata, skyltTeckningFranMetadata, type SkyltNiva, type SkyltPrenumerationLage, type SkyltTeckning,
} from './skyltPrenumeration';

/** Paketen. Beloppet skickas härifrån till Stripe: det finns inget pris att lägga upp där. */
export const HUS_PAKET = {
    manad: { namn: 'En månad', manader: 1 },
    ar: { namn: 'Ett år', manader: 12 },
} as const;
export type HusPaket = keyof typeof HUS_PAKET;
export const HUS_PAKET_NYCKLAR = Object.keys(HUS_PAKET) as HusPaket[];

/**
 * Priset efter hur tidigt huset syns när man zoomar (#498, Josef 30/12: "olika
 * prisnivåer beroende på hur tidigt utzoomat man ser den. man ska ju kunna
 * betala mycket för att synas direkt för alla"). Året kostar tio månader.
 */
export const HUS_PRIS_KR: Record<SkyltNiva, number> = { gatan: 100, stadsdelen: 250, staden: 500, landet: 2000 };
export function husPrisKr(niva: SkyltNiva, paket: HusPaket): number {
    return HUS_PRIS_KR[niva] * (paket === 'ar' ? 10 : 1);
}

export function lasHusPaket(v: unknown): HusPaket | null {
    return HUS_PAKET_NYCKLAR.find(p => p === v) ?? null;
}

/** Kartans platsval är för ett hus. */
export const HUS_KOP_PARAM = 'hus';
export function husKopHref(): string {
    return HUS_KOP_SIDA;
}

export interface HusKop {
    teckning: SkyltTeckning;
    /** Husets färg, eller null när platsen är en skylt. */
    farg: HusFarg | null;
    paket: HusPaket;
}
export type HusKopSvar = { ok: true; kop: HusKop } | { ok: false; fel: string };

function med(teckning: SkyltTeckning, farg: unknown, paket: unknown): HusKopSvar {
    // null (i metadatan en tom text) är skylten. Saknas färgen helt är anropet fel.
    const hus = farg === null || farg === '' ? null : lasHyrtHus({ farg });
    if (hus && !hus.ok) return hus;
    const p = lasHusPaket(paket);
    if (!p) return { ok: false, fel: 'Välj en månad eller ett år.' };
    return { ok: true, kop: { teckning, farg: hus ? hus.hus.farg : null, paket: p } };
}

/** Läs köpet ur ett anrop. Utan typ = en egen nål, utan nivå = Gatan. */
export function lasHusKop(raw: unknown): HusKopSvar {
    const r = (raw ?? {}) as Record<string, unknown>;
    const svar = lasSkyltTeckning({ ...r, typ: r.typ ?? SKYLT_EGEN_TYP });
    return svar.ok ? med(svar.teckning, r.farg, r.paket) : svar;
}

/** Köpet som Stripe-metadata, och tillbaka. */
export function husKopMetadata(k: HusKop, uid: string): Record<string, string> {
    return { ...skyltMetadata(k.teckning, uid), husFarg: k.farg ?? '', husPaket: k.paket };
}
export function husKopFranMetadata(md: Record<string, string> | null | undefined): HusKopSvar {
    const svar = skyltTeckningFranMetadata(md);
    return svar.ok ? med(svar.teckning, md?.husFarg, md?.husPaket) : svar;
}

/** Samma dag så många månader senare (31 januari + 1 = sista februari). */
function laggTillManader(ms: number, manader: number): number {
    const d = new Date(ms);
    const dag = d.getUTCDate();
    d.setUTCDate(1);
    d.setUTCMonth(d.getUTCMonth() + manader);
    d.setUTCDate(Math.min(dag, new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate()));
    return d.getTime();
}

/**
 * När huset slutar synas efter köpet. En förlängning läggs på det som är kvar.
 * `betaldMs` är när köpet skapades hos Stripe, aldrig "nu": en gammal
 * betalning som bekräftas en gång till ger då aldrig nya dagar.
 */
export function husSlutEfterKop(betaldMs: number, nuvarandeSlutMs: number | null, paket: HusPaket): number {
    return laggTillManader(Math.max(betaldMs, nuvarandeSlutMs ?? 0), HUS_PAKET[paket].manader);
}

/** Posten som köpet möter på platsen. */
export interface HusPostLage extends SkyltPrenumerationLage {
    uid?: unknown;
    husPaket?: unknown;
    prenumeration?: unknown;
    niva?: unknown;
}

/**
 * Får kontot köpa eller förlänga huset på den här posten? Ja på en ledig plats
 * och på sitt eget hus. Aldrig över någon annans aktiva skylt, och aldrig över
 * en egen prenumeration som lever: Stripe skulle fortsätta dra pengar. Ett hus
 * som syns behåller sin nivå: annars kunde en billig månad förlänga ett dyrt
 * läge, eller en dyr lyfta all tid som redan är betald billigt.
 */
export function husKopHinder(post: HusPostLage | null, uid: string, nuMs: number, niva: SkyltNiva): 'annans' | 'prenumeration' | 'niva' | null {
    if (!post) return null;
    if (post.uid !== uid) return skyltAktiv(post, nuMs) ? 'annans' : null;
    if (post.prenumeration && SKYLT_LEVANDE_STATUSAR.includes(post.status)) return 'prenumeration';
    return post.husPaket && skyltAktiv(post, nuMs) && lasSkyltNiva(post.niva) !== niva ? 'niva' : null;
}
