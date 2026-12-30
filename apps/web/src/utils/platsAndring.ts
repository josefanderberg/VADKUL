/**
 * Vad som ändrats på en plats man redan har (#508): Ändra har en enda Spara,
 * och servern får bara det som skiljer sig. Ren modul.
 */
import type { HusFarg, SkyltSymbol } from '@vadkul/kontrakt';
import type { MinSkylt, SkyltAndringIn } from '@/services/skyltService';
import { ifyllda, radAv, type Rad } from './husRader';
import { visadSymbol } from './skyltUtkast';

export interface PlatsVal {
    namn: string; adress: string; sajt: string; symbol: SkyltSymbol | null;
    farg: HusFarg | null; fyll: boolean; ljus: boolean; fri: boolean;
    rader: Rad[];
}

/** Platsen som den är sparad, i formulärets fält. */
export function valAv(s: MinSkylt): PlatsVal {
    // Den första bilden väntar kanske på granskning: visa hur den skickades in.
    const vantar = !s.logga && s.bildInskick && !s.bildInskick.avvisad ? s.bildInskick : null;
    return {
        namn: s.namn, adress: s.adress ?? '', sajt: s.sajt ?? '', symbol: s.symbol ?? null,
        farg: s.hyrtHus?.farg ?? null,
        fyll: vantar ? vantar.fyll : s.loggaFyll, ljus: vantar ? vantar.ljus : s.loggaLjus, fri: vantar ? !!vantar.fri : !!s.loggaFri,
        rader: (s.varor ?? []).map(radAv),
    };
}

/** Fälten till `andra`, eller null när inget av dem är ändrat. */
export function andringAv(s: MinSkylt, v: PlatsVal, nyBild: boolean, flytt: { lat: number; lng: number } | null): SkyltAndringIn | null {
    const ut: SkyltAndringIn = {};
    if (v.namn.trim() !== s.namn) ut.namn = v.namn;
    if (v.adress.trim() !== (s.adress ?? '')) ut.adress = v.adress;
    if (v.sajt.trim() !== (s.sajt ?? '')) ut.sajt = v.sajt;
    // En tom symbol tar bort den.
    const symbol = visadSymbol(v);
    if (symbol !== (s.symbol ?? null)) ut.symbol = symbol ?? '';
    // En ny bild bär sina egna val till granskningen: den gamla ritas som förut så länge.
    if (s.logga && !nyBild && !v.farg) {
        if (v.fyll !== s.loggaFyll) ut.loggaFyll = v.fyll;
        if (v.ljus !== s.loggaLjus) ut.loggaLjus = v.ljus;
        if (v.fri !== !!s.loggaFri) ut.loggaFri = v.fri;
    }
    if (flytt) Object.assign(ut, { lat: flytt.lat, lng: flytt.lng });
    return Object.keys(ut).length ? ut : null;
}

/** Är huset eller erbjudandena ändrade? Tomma rader räknas inte. */
export function husAndrat(s: MinSkylt, v: PlatsVal, filer: Readonly<Record<string, unknown>> = {}): boolean {
    return v.farg !== (s.hyrtHus?.farg ?? null)
        || JSON.stringify(ifyllda(v.rader, filer)) !== JSON.stringify((s.varor ?? []).map(radAv));
}
