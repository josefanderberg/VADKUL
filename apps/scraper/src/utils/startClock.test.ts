import { describe, it, expect } from 'vitest';
import { clockOnDay, clockFromDetailHtml } from './startClock';

describe('clockOnDay (#298: sidor med flera tillfällen)', () => {
    const text = 'Datum Tid Tisdag 1 December 15:00 - 20:00 Tisdag 8 December 16:30 - 20:00 Tisdag 15 December 15:00';
    it('tiden på raden med eventets egen dag (Järfälla)', () => {
        expect(clockOnDay(text, new Date(2026, 11, 8))).toEqual({ h: 16, m: 30 });
        expect(clockOnDay(text, new Date(2026, 11, 1))).toEqual({ h: 15, m: 0 });
    });
    it('"1" i "15 December" är inte den 1:a, och saknad dag ger null', () => {
        expect(clockOnDay('Tisdag 15 December 15:00', new Date(2026, 11, 1))).toBeNull();
        expect(clockOnDay(text, new Date(2026, 11, 22))).toBeNull();
    });
    it('ISO-dag och år mellan dag och klocka', () => {
        expect(clockOnDay('Datum: 2026-12-12, kl 18.00 - 19.00', new Date(2026, 11, 12))).toEqual({ h: 18, m: 0 });
        expect(clockOnDay('29 november 2026 klockan 14.00 – till 18.00', new Date(2026, 10, 29))).toEqual({ h: 14, m: 0 });
    });
});

describe('clockFromDetailHtml (fix-event-times, #298)', () => {
    it('kontaktcentrets telefontider i sidhuvudet räknas inte (Avesta)', () => {
        const html = '<html><head><title>x</title></head><body><header>Telefontider: Måndag–fredag klockan 08.00–16.30</header>'
            + '<main><h1>Luciakonsert</h1><p>Datum: 2026-12-12, kl 18.00 - 19.00</p></main></body></html>';
        expect(clockFromDetailHtml(html, 'Luciakonsert', new Date(2026, 11, 12))).toEqual({ h: 18, m: 0 });
    });
    it('publiceringstiden före rubriken räknas inte (Motala)', () => {
        const html = '<body><p>Publicerad: 26 november, 2026 kl 11:49</p><h1>Julsagor</h1><p>Tid: 15 december klockan 09.30-11.00</p></body>';
        expect(clockFromDetailHtml(html, 'Julsagor', new Date(2026, 11, 15))).toEqual({ h: 9, m: 30 });
    });
});
