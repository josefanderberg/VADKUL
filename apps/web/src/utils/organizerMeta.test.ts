import { describe, it, expect } from 'vitest';
import { organizerTitle, organizerDescription, shortDate } from './organizerMeta';

describe('shortDate', () => {
    it('ger svensk kortform utan punkt, i svensk tidszon', () => {
        // 23:30 UTC är 00:30 dagen efter i Stockholm (vintertid).
        expect(shortDate('2026-12-04T23:30:00.000Z')).toBe('5 dec');
        expect(shortDate('2026-12-05T17:00:00.000Z')).toBe('5 dec');
    });
});

describe('organizerTitle', () => {
    it('tar med staden när den finns', () => {
        expect(organizerTitle('Bio Roy', 'Göteborg')).toBe('Bio Roy i Göteborg: program och evenemang');
    });
    it('faller tillbaka till gamla formen utan stad', () => {
        expect(organizerTitle('Bio Roy')).toBe('Bio Roy: evenemang och program');
        expect(organizerTitle('Bio Roy', null)).toBe('Bio Roy: evenemang och program');
    });
});

describe('organizerDescription', () => {
    const ev = (title: string, time: string) => ({ title, time });

    it('leder med de två närmaste eventen med datum', () => {
        const d = organizerDescription('Bio Roy', [
            ev('Rocky Horror Picture Show', '2026-12-05T18:00:00.000Z'),
            ev('Juljazz', '2026-12-12T19:00:00.000Z'),
            ev('Nyårsbio', '2026-12-31T22:00:00.000Z'),
        ], 'Göteborg');
        expect(d).toBe(
            'Härnäst: Rocky Horror Picture Show 5 dec, Juljazz 12 dec. '
            + 'Alla 3 kommande evenemang från Bio Roy i Göteborg med tider och platser - gratis på VADKUL-kartan.',
        );
    });

    it('klipper långa eventtitlar', () => {
        const long = 'Ett alldeles för långt eventnamn som aldrig tar slut och fortsätter';
        const d = organizerDescription('X', [ev(long, '2026-12-05T18:00:00.000Z')], '');
        expect(d).toContain('…');
        expect(d).not.toContain('fortsätter');
    });

    it('tar bara ett event när två inte ryms', () => {
        const a = 'Föreställning med ett ganska långt namn A';
        const b = 'Föreställning med ett ganska långt namn B';
        const d = organizerDescription('Kulturhuset Mejeriet i Lund', [
            ev(a, '2026-12-05T18:00:00.000Z'),
            ev(b, '2026-12-12T19:00:00.000Z'),
        ], 'Lund, Malmö och Eslöv');
        expect(d).toContain('Härnäst:');
        expect(d).not.toContain('namn B');
    });

    it('utan event: gamla generiska formen', () => {
        expect(organizerDescription('X', [], 'Lund')).toBe(
            '0 kommande evenemang från X i Lund. Se datum, tider och platser - gratis på VADKUL-kartan.',
        );
    });

    it('utan städer: ingen i-fras', () => {
        const d = organizerDescription('X', [ev('Konsert', '2026-12-05T18:00:00.000Z')], '');
        expect(d).toBe(
            'Härnäst: Konsert 5 dec. '
            + 'Alla 1 kommande evenemang från X med tider och platser - gratis på VADKUL-kartan.',
        );
    });
});
