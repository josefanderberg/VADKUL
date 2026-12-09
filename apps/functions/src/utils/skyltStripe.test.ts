import { describe, expect, it } from 'vitest';
import { skyltAktiv } from '@vadkul/kontrakt';
import { skyltLageFranStripe } from './skyltStripe';

const S = 1_765_000_000; // sekunder, som Stripe

describe('skyltLageFranStripe', () => {
    it('läser perioden från prenumerationsraden', () => {
        expect(skyltLageFranStripe({ status: 'active', items: { data: [{ current_period_end: S }] } }))
            .toEqual({ status: 'active', periodSlutMs: S * 1000, avslutasMs: null });
    });

    it('tar den senaste perioden när det finns flera rader', () => {
        const lage = skyltLageFranStripe({ status: 'active', items: { data: [{ current_period_end: S }, { current_period_end: S + 60 }] } });
        expect(lage.periodSlutMs).toBe((S + 60) * 1000);
    });

    it('utan rader eller med trasiga värden blir perioden okänd', () => {
        expect(skyltLageFranStripe({ status: 'active' }).periodSlutMs).toBeNull();
        expect(skyltLageFranStripe({ status: 'active', items: { data: [] } }).periodSlutMs).toBeNull();
        expect(skyltLageFranStripe({ status: 'active', items: { data: [{ current_period_end: null }, {}] } }).periodSlutMs).toBeNull();
    });

    it('uppsagd vid periodens slut: avslutas = periodslut', () => {
        const lage = skyltLageFranStripe({ status: 'active', cancel_at_period_end: true, items: { data: [{ current_period_end: S }] } });
        expect(lage.avslutasMs).toBe(S * 1000);
        expect(skyltAktiv(lage, S * 1000 - 1)).toBe(true);
        expect(skyltAktiv(lage, S * 1000)).toBe(false);
    });

    it('cancel_at (nyare kundportaler) går före', () => {
        const lage = skyltLageFranStripe({ status: 'active', cancel_at: S + 3600, cancel_at_period_end: false, items: { data: [{ current_period_end: S + 86400 }] } });
        expect(lage.avslutasMs).toBe((S + 3600) * 1000);
    });

    it('statusen följer med oförändrad', () => {
        expect(skyltLageFranStripe({ status: 'canceled', items: { data: [{ current_period_end: S }] } }).status).toBe('canceled');
        expect(skyltLageFranStripe({ status: 'past_due' }).status).toBe('past_due');
    });
});
