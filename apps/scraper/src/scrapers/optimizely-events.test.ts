import { describe, it, expect } from 'vitest';
import { mapOptiEvent, mapEventListPageHit } from './optimizely-events';

const CFG = { baseUrl: 'https://www.vallentuna.se', currentPageId: 'c36b6e1a', defaultCity: 'Vallentuna' };

const E = {
    Name: 'KUBenStories',
    Url: '/evenemang-och-upplevelser/evenemangskalender/2026/01/kubenstories/',
    Excerpt: 'Varje onsdag på KUBen i Karby. Från årskurs 6.',
    StartDate: null,
    StopDate: null,
    Dates: [
        { StartDate: '2026-01-14T16:00:00+01:00', StopDate: '2026-01-14T17:00:00+01:00' },
        { StartDate: '2026-01-21T16:00:00+01:00', StopDate: '2026-01-21T17:00:00+01:00' },
    ],
    ImageUrl: '/globalassets/kuben.jpg',
    Location: 'KUBen i Karby',
    Categories: ['Barn och unga'],
};

describe('mapOptiEvent', () => {
    it('läser Dates[] även när toppnivåns StartDate är null', () => {
        const evs = mapOptiEvent(E, CFG);
        expect(evs).toHaveLength(2);
        expect(evs[0].startDate.toISOString()).toBe('2026-01-14T15:00:00.000Z');
    });

    it('gör URL och bild absoluta, med tillfället i fragmentet', () => {
        const e = mapOptiEvent(E, CFG)[0];
        expect(e.url).toBe('https://www.vallentuna.se/evenemang-och-upplevelser/evenemangskalender/2026/01/kubenstories/#2026-01-14');
        expect(e.imageUrl).toBe('https://www.vallentuna.se/globalassets/kuben.jpg');
    });

    it('faller tillbaka på toppnivåns StartDate när Dates saknas', () => {
        const evs = mapOptiEvent({ ...E, Dates: [], StartDate: '2026-03-01T10:00:00+01:00' }, CFG);
        expect(evs).toHaveLength(1);
        expect(evs[0].startDate.toISOString()).toBe('2026-03-01T09:00:00.000Z');
    });

    it('bär plats och kategori', () => {
        const e = mapOptiEvent(E, CFG)[0];
        expect(e.venueName).toBe('KUBen i Karby');
        expect(e.category).toBe('Barn och unga');
        expect(e.city).toBe('Vallentuna');
        expect(e.hasSpecificTime).toBe(true);
    });

    it('lämnar hasSpecificTime öppen för heldagsposter', () => {
        const evs = mapOptiEvent({ ...E, Dates: [{ StartDate: '2026-03-01T00:00:00+01:00' }] }, CFG);
        expect(evs[0].hasSpecificTime).toBeUndefined();
    });

    it('avvisar poster utan namn, url eller datum alls', () => {
        expect(mapOptiEvent({ ...E, Name: '' }, CFG)).toEqual([]);
        expect(mapOptiEvent({ ...E, Url: undefined }, CFG)).toEqual([]);
        expect(mapOptiEvent({ ...E, Dates: [], StartDate: null }, CFG)).toEqual([]);
    });
});

// Partille (28/11 2026, #300): /_api/eventlistpage/events
describe('mapEventListPageHit', () => {
    const P = { baseUrl: 'https://www.partille.se', listApi: 'eventlistpage' as const, defaultCity: 'Partille' };
    const hit = {
        Title: 'Julmarknad i Jonsered', Url: '//www.partille.se/uppleva--gora/evenemang/julmarknad-i-jonsered/',
        EventFromDate: '2026-11-30T11:00:00', EventToDate: '2026-11-30T16:00:00', Category: 'Marknad',
        PageImage: '/globalassets/evenemang/julmarknad.jpg', Location: 'Jonsereds fabriker',
        HasMultipleDates: false, IsNextOccurrenceCancelled: false,
    };

    it('protokoll-relativ adress får https, tiden är lokal, bilden mot sajtens rot', () => {
        const ev = mapEventListPageHit(hit, P)!;
        expect(ev.url).toBe('https://www.partille.se/uppleva--gora/evenemang/julmarknad-i-jonsered/');
        expect(ev.startDate).toEqual(new Date(2026, 10, 30, 11, 0));
        expect(ev.endDate).toEqual(new Date(2026, 10, 30, 16, 0));
        expect(ev.venueName).toBe('Jonsereds fabriker');
        expect(ev.imageUrl).toBe('https://www.partille.se/globalassets/evenemang/julmarknad.jpg');
        expect(ev.hasSpecificTime).toBe(true);
    });

    it('inställt nästa tillfälle och poster utan datum sparas inte; midnatt är heldag', () => {
        expect(mapEventListPageHit({ ...hit, IsNextOccurrenceCancelled: true }, P)).toBeNull();
        expect(mapEventListPageHit({ ...hit, EventFromDate: null }, P)).toBeNull();
        expect(mapEventListPageHit({ ...hit, EventFromDate: '2026-12-01T00:00:00', EventToDate: null }, P)!.hasSpecificTime).toBeUndefined();
    });
});
