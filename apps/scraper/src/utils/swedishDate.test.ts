import { describe, it, expect } from 'vitest';
import { findFirstDateInText, normalizeDateOnlyTime, parseSwedishDate, rangeToStartText, anchorYearlessRange, rangeEndDate } from './swedishDate';

describe('normalizeDateOnlyTime', () => {
    it('sommar: lokal midnatt (22:00Z föreg. dag) → 12:00Z rätt kalenderdag', () => {
        // 2026-06-24T22:00Z = 2026-06-25 00:00 CEST → avsedd dag är 25 juni.
        expect(normalizeDateOnlyTime(new Date('2026-06-24T22:00:00.000Z')).toISOString())
            .toBe('2026-06-25T12:00:00.000Z');
    });

    it('vinter: lokal midnatt (23:00Z föreg. dag) → 12:00Z rätt kalenderdag', () => {
        // 2026-12-10T23:00Z = 2026-12-11 00:00 CET → avsedd dag är 11 dec.
        expect(normalizeDateOnlyTime(new Date('2026-12-10T23:00:00.000Z')).toISOString())
            .toBe('2026-12-11T12:00:00.000Z');
    });

    it('ISO UTC-midnatt behåller samma kalenderdag', () => {
        expect(normalizeDateOnlyTime(new Date('2026-06-06T00:00:00.000Z')).toISOString())
            .toBe('2026-06-06T12:00:00.000Z');
    });

    it('är idempotent (12:00Z → 12:00Z)', () => {
        const once = normalizeDateOnlyTime(new Date('2026-06-24T22:00:00.000Z'));
        expect(normalizeDateOnlyTime(once).toISOString()).toBe(once.toISOString());
    });

    it('renderar som dagtid i Stockholm (≈13–14:00), aldrig midnatt', () => {
        const out = normalizeDateOnlyTime(new Date('2026-06-24T22:00:00.000Z'));
        const hhmm = out.toLocaleTimeString('sv-SE', { timeZone: 'Europe/Stockholm', hour: '2-digit', minute: '2-digit' });
        expect(hhmm).toBe('14:00');
    });
});

describe('findFirstDateInText — år med komma + spök-datum', () => {
    const NOW = new Date('2026-08-31T12:00:00');

    it('"8 juni, 2026" läses som 2026 (inte som årlöst datum)', () => {
        const d = findFirstDateInText('calendar_today 8 juni, 2026 Slagthuset, Malmö', NOW)!;
        expect(d.getFullYear()).toBe(2026);
        expect(d.getMonth()).toBe(5);
        expect(d.getDate()).toBe(8);
    });

    it('brödtext som upprepar ett passerat datum utan år ger inget spöke nästa år', () => {
        // Kulturbolaget: faktarutan har "8 juni, 2026", ingressen "Den 8 juni".
        // Utan dedupen vann 2027-06-08 som "första framtida datum" och eventet
        // som redan spelats dök upp igen ett år fram.
        const d = findFirstDateInText(
            '8 juni, 2026 Slagthuset, Malmö Datum har passerat. Den 8 juni intar han scenen.',
            NOW,
        )!;
        expect(d.getFullYear()).toBe(2026);
    });

    it('årlöst datum som saknar utskriven motsvarighet gissas fortfarande framåt', () => {
        const d = findFirstDateInText('Publicerad 22 augusti 2025. Konsert 2 oktober kl 19:00', NOW)!;
        expect(d.getFullYear()).toBe(2026);
        expect(d.getMonth()).toBe(9);
        expect(d.getDate()).toBe(2);
        expect(d.getHours()).toBe(19);
    });

    it('parseSwedishDate klarar komma före året', () => {
        const d = parseSwedishDate('8 juni, 2026', NOW)!;
        expect(d.getFullYear()).toBe(2026);
        expect(d.getMonth()).toBe(5);
    });
});

// Artipelag 12/10: rubrikens period "27 mar 2026 – 31 okt 2026" gav SLUTdagen
// (första framtida datum) — 20 av 20 utställningar på 2026-10-31.
describe('rangeToStartText — intervall → startdagen', () => {
    it('båda sidor med månad och år', () => {
        expect(rangeToStartText('27 mar 2026 – 31 okt 2026')).toBe('27 mar 2026');
        expect(rangeToStartText('10 okt 2026 – 11 apr 2027')).toBe('10 okt 2026');
    });

    it('startdag utan månad lånar månad och år från slutet', () => {
        expect(rangeToStartText('26–27 oktober')).toBe('26 oktober');
        expect(rangeToStartText('15-16 augusti 2026')).toBe('15 augusti 2026');
        expect(rangeToStartText('lördag 26 – söndag 27 september 2026')).toBe('lördag 26 september 2026');
    });

    it('startmånad efter slutmånad ⇒ året innan slutåret', () => {
        expect(rangeToStartText('26 dec – 2 jan 2027')).toBe('26 dec 2026');
    });

    it('utan år förblir startdagen årlös (gissas framåt som vanligt)', () => {
        expect(rangeToStartText('23 sep - 9 okt')).toBe('23 sep');
    });

    it('klockslagsintervall och text runt omkring lämnas orörda', () => {
        expect(rangeToStartText('Datum: 26–27 oktober Tider: 9.00–16.00')).toBe('Datum: 26 oktober Tider: 9.00–16.00');
        expect(rangeToStartText('fre 25 september kl 14:00–16:00')).toBe('fre 25 september kl 14:00–16:00');
        expect(rangeToStartText('Permanent')).toBe('Permanent');
    });

    it('pågående utställning: startdagen (passerad) i stället för slutdagen', () => {
        const NOW = new Date(2026, 9, 12, 10, 0);   // mån 12 okt 2026
        expect(findFirstDateInText('27 mar 2026 – 31 okt 2026', NOW)!.getMonth()).toBe(9);   // utan: slutdagen
        const d = findFirstDateInText(rangeToStartText('27 mar 2026 – 31 okt 2026'), NOW)!;
        expect([d.getFullYear(), d.getMonth(), d.getDate()]).toEqual([2026, 2, 27]);
    });
});

describe('anchorYearlessRange — intervall utan årtal får år (#300)', () => {
    const NOW = new Date(2026, 10, 28);
    it('slutdagen bestämmer året, starten sätts relativt den', () => {
        expect(anchorYearlessRange('25 augusti - 15 december', NOW)).toBe('25 augusti 2026 - 15 december 2026');
        expect(anchorYearlessRange('3 okt–17 jan', NOW)).toBe('3 okt 2026–17 jan 2027');
        expect(anchorYearlessRange('13 - 15 dec', NOW)).toBe('13 dec 2026 - 15 dec 2026');
        expect(anchorYearlessRange('3 mars - 5 mars', NOW)).toBe('3 mars 2027 - 5 mars 2027');
    });
    it('rör inte intervall som redan har år, klockslag eller ensamma datum', () => {
        expect(anchorYearlessRange('04 december - 12 december 2026', NOW)).toBe('04 december - 12 december 2026');
        expect(anchorYearlessRange('kl 11.00–12.30', NOW)).toBe('kl 11.00–12.30');
        expect(anchorYearlessRange('15 december kl 18', NOW)).toBe('15 december kl 18');
    });
    it('rangeEndDate tar slutdagen ur ett intervall med år', () => {
        expect(rangeEndDate('25 augusti 2026 - 15 december 2026')).toEqual(new Date(2026, 11, 15, 23, 59));
        expect(rangeEndDate('15 december 2026')).toBeNull();
    });
});

// Destination Uppsala 28/11 2026: sidornas månadsväljare "november 2026 | december 2026"
// lästes som "26 december 2026", och 161 event hamnade på 26/12.
describe('findFirstDateInText — dagen får inte vara slutet av ett årtal', () => {
    const now = new Date(2026, 10, 28, 12, 0);
    it('månadsväljaren ger inget datum', () => {
        expect(findFirstDateInText('Välj månad november 2026 december 2026 januari 2027 februari 2027', now)).toBeNull();
    });
    it('ett riktigt datum efter väljaren vinner', () => {
        const d = findFirstDateInText('Välj månad november 2026 december 2026 · Datum: 5 december 2026 kl 19:00', now)!;
        expect(d.getMonth()).toBe(11);
        expect(d.getDate()).toBe(5);
        expect(d.getHours()).toBe(19);
    });
    it('vanliga datum med och utan år tolkas som förut', () => {
        expect(findFirstDateInText('lördag 12 december', now)!.getDate()).toBe(12);
        expect(findFirstDateInText('12 december 2026', now)!.getDate()).toBe(12);
    });
});
