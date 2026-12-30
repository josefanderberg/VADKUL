/**
 * KÖPET AV SPELHUSET (#490, Josef 30/12 2026: "företaget betalar, 100 kr för
 * en månad och 1000 för ett år"). En engångsbetalning som slutar av sig själv:
 * ingen prenumeration, inget att säga upp. Huset är en post i samma kollektion
 * som skyltarna (skyltPrenumerationer), på en egen nål, med `husPaket` satt
 * och utan Stripe-prenumeration.
 *
 * DELAS AV WEBBEN OCH FUNCTIONS. Appen säljer inget. Ren modul.
 */
import { lasHyrtHus, type HusFarg } from './hyrdaHus';
import {
    arEgenSkyltId, lasSkyltTeckning, SKYLT_EGEN_TYP, SKYLT_LEVANDE_STATUSAR, SKYLT_SIDA, SKYLT_STANDARD_NIVA, skyltAktiv,
    skyltMetadata, skyltTeckningFranMetadata, type SkyltPrenumerationLage, type SkyltTeckning,
} from './skyltPrenumeration';

/** Paketen. Beloppet skickas härifrån till Stripe: det finns inget pris att lägga upp där. */
export const HUS_PAKET = {
    manad: { namn: 'En månad', prisKr: 100, manader: 1 },
    ar: { namn: 'Ett år', prisKr: 1000, manader: 12 },
} as const;
export type HusPaket = keyof typeof HUS_PAKET;
export const HUS_PAKET_NYCKLAR = Object.keys(HUS_PAKET) as HusPaket[];

export function lasHusPaket(v: unknown): HusPaket | null {
    return HUS_PAKET_NYCKLAR.find(p => p === v) ?? null;
}

/** Adressens parameter för huset, på köpsidan och i kartans platsval. */
export const HUS_KOP_PARAM = 'hus';
export function husKopHref(): string {
    return `${SKYLT_SIDA}?${HUS_KOP_PARAM}=1`;
}

export interface HusKop {
    teckning: SkyltTeckning;
    farg: HusFarg;
    paket: HusPaket;
}
export type HusKopSvar = { ok: true; kop: HusKop } | { ok: false; fel: string };

function med(teckning: SkyltTeckning, farg: unknown, paket: unknown): HusKopSvar {
    if (!arEgenSkyltId(teckning.skyltId)) return { ok: false, fel: 'Välj platsen för huset på kartan.' };
    const hus = lasHyrtHus({ farg });
    if (!hus.ok) return hus;
    const p = lasHusPaket(paket);
    if (!p) return { ok: false, fel: 'Välj en månad eller ett år.' };
    return { ok: true, kop: { teckning, farg: hus.hus.farg, paket: p } };
}

/** Läs köpet ur ett anrop. Huset är alltid en egen nål på nivån Gatan. */
export function lasHusKop(raw: unknown): HusKopSvar {
    const r = (raw ?? {}) as Record<string, unknown>;
    const svar = lasSkyltTeckning({ ...r, typ: SKYLT_EGEN_TYP, niva: SKYLT_STANDARD_NIVA });
    return svar.ok ? med(svar.teckning, r.farg, r.paket) : svar;
}

/** Köpet som Stripe-metadata, och tillbaka. */
export function husKopMetadata(k: HusKop, uid: string): Record<string, string> {
    return { ...skyltMetadata(k.teckning, uid), husFarg: k.farg, husPaket: k.paket };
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
}

/**
 * Får kontot köpa eller förlänga huset på den här posten? Ja på en ledig plats
 * och på sitt eget hus. Aldrig över någon annans aktiva skylt, och aldrig över
 * en egen prenumeration som lever: Stripe skulle fortsätta dra pengar.
 */
export function husKopHinder(post: HusPostLage | null, uid: string, nuMs: number): 'annans' | 'prenumeration' | null {
    if (!post) return null;
    if (post.uid !== uid) return skyltAktiv(post, nuMs) ? 'annans' : null;
    return post.prenumeration && SKYLT_LEVANDE_STATUSAR.includes(post.status) ? 'prenumeration' : null;
}
