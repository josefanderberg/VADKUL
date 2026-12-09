/**
 * Prenumerationens läge ur Stripes prenumerationsobjekt (#330). Ren funktion
 * utan Stripe-import: tar bara de fält som behövs, så att den går att testa
 * med vanliga objekt.
 *
 * Sedan API-versionen 2025-03-31 (basil) ligger perioden på
 * prenumerationsraderna (items.data[].current_period_end), inte på själva
 * prenumerationen. Vi kör 2026-07-29.dahlia, se boost.ts. En prenumeration
 * med en rad har en period; med flera tar vi den senaste.
 *
 * Uppsägning: kundportalen sätter antingen cancel_at_period_end eller
 * cancel_at (nyare portaler). Båda betyder att prenumerationen gäller perioden
 * ut och sedan upphör, och kontraktets skyltAktiv slocknar då exakt.
 */
import type { SkyltPrenumerationLage } from '@vadkul/kontrakt';

export interface StripePrenumerationDel {
    status: string;
    cancel_at?: number | null;
    cancel_at_period_end?: boolean | null;
    items?: { data?: ReadonlyArray<{ current_period_end?: number | null }> | null } | null;
}

export function skyltLageFranStripe(sub: StripePrenumerationDel): SkyltPrenumerationLage {
    const slut = (sub.items?.data ?? [])
        .map(item => item?.current_period_end)
        .filter((s): s is number => typeof s === 'number' && Number.isFinite(s) && s > 0);
    const periodSlutMs = slut.length ? Math.max(...slut) * 1000 : null;
    const avslutasMs = typeof sub.cancel_at === 'number' && sub.cancel_at > 0
        ? sub.cancel_at * 1000
        : sub.cancel_at_period_end ? periodSlutMs : null;
    return { status: sub.status, periodSlutMs, avslutasMs };
}
