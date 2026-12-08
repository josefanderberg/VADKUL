import { describe, it, expect } from 'vitest';
import { ärJulmarknadSäsong, antalJulmarknader, julmarknadsLedning } from './julmarknader';
import { CATEGORY_PAGES, categoryTitle, seasonalCategory, categoryLead } from './cityData';

const marknader = CATEGORY_PAGES.find(c => c.slug === 'marknader')!;
const konserter = CATEGORY_PAGES.find(c => c.slug === 'konserter')!;

const ev = (category: string, title: string) => ({ category, title });
const I_SÄSONG = '2026-12-08';
const UTANFÖR = '2026-09-15';

describe('ärJulmarknadSäsong - 1 november till och med julafton', () => {
    it('börjar 1 november och slutar på julafton', () => {
        expect(ärJulmarknadSäsong('2026-10-31')).toBe(false);
        expect(ärJulmarknadSäsong('2026-11-01')).toBe(true);
        expect(ärJulmarknadSäsong('2026-12-08')).toBe(true);
        expect(ärJulmarknadSäsong('2026-12-24')).toBe(true);
        expect(ärJulmarknadSäsong('2026-12-25')).toBe(false);
    });

    it('är av resten av året, även i januari', () => {
        expect(ärJulmarknadSäsong('2027-01-05')).toBe(false);
        expect(ärJulmarknadSäsong('2026-07-15')).toBe(false);
    });
});

describe('antalJulmarknader - marknadsevent med jul i titeln', () => {
    it('räknar julmarknader och adventsmarknader', () => {
        expect(antalJulmarknader([
            ev('market', 'Julmarknad på Stortorget'),
            ev('market', 'Adventsmarknad i hamnen'),
            ev('market', 'Bakluckeloppis'),
        ])).toBe(2);
    });

    it('räknar inte jul i andra kategorier - en julkonsert är ingen marknad', () => {
        expect(antalJulmarknader([ev('music', 'Julkonsert i domkyrkan')])).toBe(0);
    });

    it('räknar inte en loppis i juli', () => {
        expect(antalJulmarknader([ev('market', 'Loppis i juli')])).toBe(0);
    });
});

describe('julmarknadsLedning - beskrivningens första mening', () => {
    it('leder med julmarknaderna och räknar resten för sig', () => {
        expect(julmarknadsLedning(3, 10, 'Göteborg'))
            .toBe('3 julmarknader och 7 andra marknader och loppisar i Göteborg med omnejd.');
    });

    it('böjer ental rätt', () => {
        expect(julmarknadsLedning(1, 2, 'Umeå'))
            .toBe('1 julmarknad och 1 annan marknad eller loppis i Umeå med omnejd.');
    });

    it('nämner inget "andra" när allt är julmarknader', () => {
        expect(julmarknadsLedning(4, 4, 'Visby')).toBe('4 julmarknader i Visby med omnejd.');
    });
});

describe('seasonalCategory - marknadssidan heter Julmarknader över jul (#364)', () => {
    const medJul = [ev('market', 'Julmarknad på Stortorget'), ev('market', 'Bakluckeloppis'), ev('music', 'Julkonsert')];

    it('byter rubrik, intro och substantiv under säsongen när listan har en julmarknad', () => {
        const cat = seasonalCategory(marknader, medJul, I_SÄSONG);
        expect(cat.h1('Göteborg')).toBe('Julmarknader, marknader & loppisar i Göteborg');
        expect(cat.intro('Göteborg')).toContain('julmarknader');
        expect(cat.noun).toBe('julmarknader, marknader och loppisar');
        const titel = categoryTitle(cat, 'Göteborg');
        expect(titel).toContain('Julmarknader, marknader & loppisar i Göteborg');
        expect(titel).toContain('idag & i helgen');
    });

    it('behåller de vanliga sökorden - "marknad stockholm idag" rankar på dem', () => {
        const h1 = seasonalCategory(marknader, medJul, I_SÄSONG).h1('Stockholm');
        expect(h1).toMatch(/(^|[ ,])marknader/);
        expect(h1).toContain('loppisar');
    });

    it('rör aldrig adressen eller chippet', () => {
        const cat = seasonalCategory(marknader, medJul, I_SÄSONG);
        expect(cat.slug).toBe(marknader.slug);
        expect(cat.dataKey).toBe(marknader.dataKey);
        expect(cat.label).toBe(marknader.label);
        expect(cat.emoji).toBe(marknader.emoji);
    });

    it('är oförändrad utanför säsongen, även med julmarknader i listan', () => {
        expect(seasonalCategory(marknader, medJul, UTANFÖR)).toBe(marknader);
        expect(seasonalCategory(marknader, medJul, '2026-12-25')).toBe(marknader);
    });

    it('är oförändrad under säsongen när listan saknar julmarknader', () => {
        expect(seasonalCategory(marknader, [ev('market', 'Bakluckeloppis'), ev('music', 'Julkonsert')], I_SÄSONG)).toBe(marknader);
    });

    it('rör inga andra kategorier', () => {
        expect(seasonalCategory(konserter, [ev('music', 'Julkonsert'), ev('market', 'Julmarknad')], I_SÄSONG)).toBe(konserter);
    });
});

describe('categoryLead - meta-beskrivningens första mening', () => {
    const blandat = [
        ev('market', 'Julmarknad på Stortorget'),
        ev('market', 'Julmarknad i Haga'),
        ev('market', 'Bakluckeloppis'),
        ev('music', 'Julkonsert'),
    ];

    it('leder med julmarknaderna under säsongen och räknar bara kategorins event', () => {
        expect(categoryLead(marknader, blandat, 'Göteborg', I_SÄSONG))
            .toBe('2 julmarknader och 1 annan marknad eller loppis i Göteborg med omnejd.');
    });

    it('är den vanliga meningen utanför säsongen', () => {
        expect(categoryLead(marknader, blandat, 'Göteborg', UTANFÖR))
            .toBe('3 kommande evenemang: marknader, loppisar, mässor och försäljningar i Göteborg med omnejd.');
    });

    it('är den vanliga meningen för andra kategorier', () => {
        expect(categoryLead(konserter, blandat, 'Göteborg', I_SÄSONG))
            .toBe('1 kommande evenemang: konserter, spelningar, festivaler och klubbkvällar i Göteborg med omnejd.');
    });
});
