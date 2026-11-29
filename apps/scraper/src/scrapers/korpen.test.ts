import { describe, it, expect } from 'vitest';
import { parseAssociations, parsePosition, parseZoeziTime, mapWorkout, isLeagueMatch } from './korpen';

const CATALOG_SNIPPET = `
<a href="/sok/" rel="" target="_self">Sök</a>
<a class="" href="/orter/" rel="" target="_self">Orter</a>
<li><a href="/korpenfalun" rel="" target="_self"><span class="double">Falun<span class="secondary chevron chevron--tight">Korpförening Falun</span></span></a></li>
<li><a href="/korpenlund" rel="" target="_self"><span class="double">Lund<span class="secondary">Korpen Bjärred-Lund</span></span></a></li>
<li><a href="/kalmar-pickleballklubb" rel="" target="_self"><span class="double">Kalmar<span class="secondary">Kalmar Pickleballklubb</span></span></a></li>
`;

describe('parseAssociations', () => {
    it('extraherar slugs + namn, hoppar nav-länkar (trailing slash)', () => {
        const assocs = parseAssociations(CATALOG_SNIPPET);
        expect(assocs.map((a) => a.slug)).toEqual(['korpenfalun', 'korpenlund', 'kalmar-pickleballklubb']);
    });

    it('korpen*-slugs får brand-namn "Korpen <Ort>", fristående klubbar sitt eget', () => {
        const bynamn = Object.fromEntries(parseAssociations(CATALOG_SNIPPET).map((a) => [a.slug, a.name]));
        expect(bynamn['korpenfalun']).toBe('Korpen Falun');
        expect(bynamn['kalmar-pickleballklubb']).toBe('Kalmar Pickleballklubb');
    });

    it('orten följer med för stads-fallback', () => {
        const falun = parseAssociations(CATALOG_SNIPPET).find((a) => a.slug === 'korpenfalun');
        expect(falun?.ort).toBe('Falun');
    });
});

describe('parsePosition', () => {
    it('parsas som "lat,lng" — LATITUD FÖRST', () => {
        expect(parsePosition('55.6963695,13.201382200000012')).toEqual([55.6963695, 13.201382200000012]);
    });

    it('0,0 och skräp → null', () => {
        expect(parsePosition('0,0')).toBeNull();
        expect(parsePosition('abc')).toBeNull();
        expect(parsePosition(undefined)).toBeNull();
    });
});

describe('parseZoeziTime', () => {
    it('lokal väggtid utan offset → Date i processens tidszon', () => {
        const d = parseZoeziTime('2026-06-15 17:30:00');
        expect(d?.getHours()).toBe(17);
        expect(d?.getMinutes()).toBe(30);
    });
});

describe('mapWorkout', () => {
    const assoc = { slug: 'korpenlund', name: 'Korpen Bjärred-Lund', ort: 'Bjärred-Lund' };
    const workout = {
        id: 22452,
        workoutType: { name: 'Fotboll' },
        startTime: '2026-06-15 17:30:00',
        endTime: '2026-06-15 18:30:00',
        status: 'Ok',
        extra_title: 'Fotboll för alla',
        space: 22,
        resources: [{
            lastname: 'Korpvallen 1', resourceType: 'location',
            position: '55.6963695,13.2013822', address: 'Västanväg', city: 'Lund',
        }],
    };

    it('mappar komplett pass', () => {
        const e = mapWorkout(workout as any, assoc);
        expect(e?.title).toBe('Fotboll för alla');
        expect(e?.venueName).toBe('Korpvallen 1');
        expect(e?.coords?.[0]).toBeCloseTo(55.696, 2);
        expect(e?.city).toBe('Lund');
        expect(e?.hostName).toBe('Korpen Bjärred-Lund');
        expect(e?.hasSpecificTime).toBe(true);
        expect(e?.url).toBe('https://korpenlund.zoezi.se/schema#pass-22452');
        expect(e?.category).toBe('sport');
    });

    it('Cancelled filtreras', () => {
        expect(mapWorkout({ ...workout, status: 'Cancelled' } as any, assoc)).toBeNull();
    });

    it('utan extra_title används passnamnet', () => {
        const e = mapWorkout({ ...workout, extra_title: null } as any, assoc);
        expect(e?.title).toBe('Fotboll');
    });

    it('VERSAL-stad snyggas till', () => {
        const w = { ...workout, resources: [{ ...workout.resources[0], city: 'GÄVLE' }] };
        expect(mapWorkout(w as any, assoc)?.city).toBe('Gävle');
    });

    it('pass utan plats-resurs faller tillbaka på föreningens ort (första delen)', () => {
        const e = mapWorkout({ ...workout, resources: [] } as any, assoc);
        expect(e?.city).toBe('Bjärred');
        expect(e?.coords).toBeUndefined();
    });

    // Korpen Gävle 12/10: pass utan klockslag = UTC-midnatt utskriven som
    // lokal väggtid (02:00 sommartid, 01:00 vintertid) — datum, inte tid.
    it('Zoezis "utan klockslag" (UTC-midnatt) blir bara datum, båda tidszonerna', () => {
        const summer = mapWorkout({ ...workout, startTime: '2026-10-19 02:00:00', endTime: '2026-10-19 02:00:00' } as any, assoc);
        expect(summer?.hasSpecificTime).toBe(false);
        expect(summer?.startDate.toISOString()).toBe('2026-10-19T00:00:00.000Z');
        const winter = mapWorkout({ ...workout, startTime: '2026-10-26 01:00:00', endTime: '2026-10-26 13:58:00' } as any, assoc);
        expect(winter?.hasSpecificTime).toBe(false);
        expect(winter?.startDate.toISOString()).toBe('2026-10-26T00:00:00.000Z');
    });

    it('riktiga klockslag kring platshållaren behålls som tid', () => {
        expect(mapWorkout({ ...workout, startTime: '2026-10-17 10:00:00' } as any, assoc)?.hasSpecificTime).toBe(true);
        // 02:00 lokal VINTERTID är 01:00Z — inte platshållaren
        expect(mapWorkout({ ...workout, startTime: '2026-11-02 02:00:00' } as any, assoc)?.hasSpecificTime).toBe(true);
    });
});

describe('isLeagueMatch (#298: bara de öppna passen)', () => {
    it('lag mot lag utan platsantal och kurs är en seriematch', () => {
        expect(isLeagueMatch({ extra_title: 'HAJDUKSON - SWECO RONA', space: null, courses: [], workoutType: { name: 'Innefotboll', subcategory: 'Bollsport' } })).toBe(true);
        expect(isLeagueMatch({ extra_title: 'K Alliansen  - Noppas PC', space: null, courses: [], workoutType: { name: 'Bordtennis' } })).toBe(true);
    });
    it('öppna pass står kvar, också med bindestreck i namnet', () => {
        expect(isLeagueMatch({ extra_title: 'Vattenträning måndag 9:00 Norremark Start V 36 - 49', space: 20, courses: [] })).toBe(false);
        expect(isLeagueMatch({ extra_title: 'Senior - Sportarenan (måndag & torsdag)', space: null, courses: [{ id: 1 }] })).toBe(false);
        expect(isLeagueMatch({ extra_title: null, space: null, courses: [] })).toBe(false);
        expect(isLeagueMatch({ extra_title: 'Dam', space: null, courses: [], workoutType: { name: 'Ishockey' } })).toBe(false);
        // Öppen gympa i Kisa och ett företagspass: ingen lagsport.
        expect(isLeagueMatch({ extra_title: 'Gympa - Kisa', space: null, courses: [], workoutType: { name: 'Gympa' } })).toBe(false);
        expect(isLeagueMatch({ extra_title: 'MediYoga - Falck', space: null, courses: [], workoutType: { name: 'Korpen Linköping' } })).toBe(false);
    });
    it('mapWorkout släpper inte in matchen', () => {
        const assoc = { slug: 'korpenstockholm', name: 'Korpen Stockholm', ort: 'Stockholm' };
        expect(mapWorkout({ id: 1, startTime: '2026-12-13 18:30:00', extra_title: 'Vega Boys - TRYZUB FC', workoutType: { name: 'Innefotboll', subcategory: 'Bollsport' }, space: null, courses: [] }, assoc)).toBeNull();
        expect(mapWorkout({ id: 2, startTime: '2026-12-13 18:30:00', extra_title: null, workoutType: { name: 'Zumba' }, space: 25 }, assoc)?.title).toBe('Zumba');
    });
});
