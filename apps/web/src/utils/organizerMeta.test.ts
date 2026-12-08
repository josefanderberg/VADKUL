import { describe, it, expect } from 'vitest';
import { organizerTitle, organizerDescription, organizerFaqs, shortDate } from './organizerMeta';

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

describe('organizerFaqs - arrangörssidans vanliga frågor (#368)', () => {
    // Mitt på dagen UTC, så dagen är densamma i svensk tid.
    const ev = (title: string, dag: string, locationName = 'Bio Roy, Kungsportsavenyen 45, Göteborg') =>
        ({ title, time: `${dag}T12:00:00.000Z`, locationName });
    const dayKey = (iso: string) => iso.slice(0, 10);
    const HELG = ['2026-12-12', '2026-12-13'];
    const program = [
        ev('Dubbelfel', '2026-12-08'),
        ev('Ett hus i Portugal', '2026-12-09'),
        ev('Nightborn', '2026-12-10'),
        ev('Love Actually', '2026-12-12'),
        ev('Sing along: Mamma Mia', '2026-12-13', 'Bio Roy'),
    ];
    const fråga = (faqs: { q: string; a: string }[], del: string) => faqs.find(f => f.q.includes(del));

    it('ger inga frågor utan event', () => {
        expect(organizerFaqs('Bio Roy', [], HELG, dayKey, 'bioroy.se')).toEqual([]);
    });

    it('programfrågan räknar upp de tre närmaste med veckodag och datum', () => {
        const f = fråga(organizerFaqs('Bio Roy', program, HELG, dayKey, 'bioroy.se'), 'programmet');
        expect(f?.q).toBe('Vad står på programmet hos Bio Roy?');
        expect(f?.a).toBe('Närmast: Dubbelfel tisdag 8 dec, Ett hus i Portugal onsdag 9 dec och Nightborn torsdag 10 dec. Hela programmet, 5 kommande evenemang, står i listan ovan.');
    });

    it('programfrågan hänvisar inte till "hela programmet" när allt redan står i svaret', () => {
        const f = fråga(organizerFaqs('Bio Roy', program.slice(0, 2), HELG, dayKey, null), 'programmet');
        expect(f?.a).toBe('Närmast: Dubbelfel tisdag 8 dec och Ett hus i Portugal onsdag 9 dec.');
    });

    it('helgfrågan tar bara helgens event', () => {
        const f = fråga(organizerFaqs('Bio Roy', program, HELG, dayKey, null), 'i helgen');
        expect(f?.a).toBe('I helgen: Love Actually lördag 12 dec och Sing along: Mamma Mia söndag 13 dec.');
    });

    it('helgfrågan säger "och N till" när helgen har fler än tre', () => {
        const fullHelg = [
            ev('A', '2026-12-12'), ev('B', '2026-12-12'), ev('C', '2026-12-13'), ev('D', '2026-12-13'), ev('E', '2026-12-13'),
        ];
        const f = fråga(organizerFaqs('Bio Roy', fullHelg, HELG, dayKey, null), 'i helgen');
        expect(f?.a).toBe('I helgen: A lördag 12 dec, B lördag 12 dec och C söndag 13 dec, och 2 till.');
    });

    it('helgfrågan pekar på nästa event när helgen är tom', () => {
        const f = fråga(organizerFaqs('Bio Roy', program.slice(0, 3), HELG, dayKey, null), 'i helgen');
        expect(f?.a).toBe('Inget är listat i helgen just nu. Nästa evenemang är Dubbelfel tisdag 8 dec.');
    });

    it('platsfrågan nämner huset när de flesta eventen hålls där', () => {
        const f = fråga(organizerFaqs('Bio Roy', program, HELG, dayKey, null), 'håller');
        expect(f?.a).toBe('4 av 5 kommande evenemang hålls på Bio Roy, Kungsportsavenyen 45, Göteborg.');
    });

    it('platsfrågan säger "alla" när allt hålls på samma plats', () => {
        const f = fråga(organizerFaqs('Bio Roy', program.slice(0, 4), HELG, dayKey, null), 'håller');
        expect(f?.a).toBe('Alla 4 kommande evenemang hålls på Bio Roy, Kungsportsavenyen 45, Göteborg.');
    });

    it('platsfrågan uteblir för en arrangör som är på många ställen', () => {
        const spridd = [ev('A', '2026-12-08', 'Folkets hus, Lund'), ev('B', '2026-12-09', 'Stadsbiblioteket, Malmö'), ev('C', '2026-12-10', 'Kulturhuset, Eslöv')];
        expect(fråga(organizerFaqs('ABF', spridd, HELG, dayKey, null), 'håller')).toBeUndefined();
    });

    it('platsfrågan uteblir när platsen bara är arrangörens namn', () => {
        const bara = [ev('A', '2026-12-08', 'Bio Roy'), ev('B', '2026-12-09', 'bio roy')];
        expect(fråga(organizerFaqs('Bio Roy', bara, HELG, dayKey, null), 'håller')).toBeUndefined();
    });

    it('biljettfrågan finns bara när arrangören har en egen sajt', () => {
        expect(fråga(organizerFaqs('Bio Roy', program, HELG, dayKey, 'bioroy.se'), 'biljetter')?.a)
            .toBe('VADKUL säljer inga biljetter. Varje evenemang i listan länkar vidare till sin egen sida på bioroy.se, med uppgifterna om biljetter och anmälan.');
        expect(fråga(organizerFaqs('Bio Roy', program, HELG, dayKey, null), 'biljetter')).toBeUndefined();
    });

    it('klipper långa eventtitlar som beskrivningen gör', () => {
        const lång = [ev('En väldigt lång titel som aldrig tar slut och bara fortsätter', '2026-12-08')];
        const a = fråga(organizerFaqs('Bio Roy', lång, HELG, dayKey, null), 'programmet')!.a;
        expect(a).toContain('…');
        expect(a.length).toBeLessThan(90);
    });
});
