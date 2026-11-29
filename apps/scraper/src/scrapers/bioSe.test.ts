import { describe, it, expect } from 'vitest';
import { cinemaSlugsFromSitemap, mapBioSession } from './bioSe';

const cinema = {
    id: 11740, title: 'Växjö Palladium', latitude: '56.8787836', longitude: '14.807030199999986',
    street_address: 'Storgatan 12 Växjö', zipcode: '352 31', city: 'Växjö',
};
const film = {
    movie: { title: 'Arne Goes to Space', synopsis: 'Bröderna Arne och Stefan …', poster_url: 'https://x/poster.jpg', genre: 'Drama,Komedi', rating: 'Från 7 år', run_time: '102' },
    sessions: [],
};

describe('bio.se', () => {
    it('slugs ur sitemapen, bara /biografer/<slug>', () => {
        const xml = '<urlset><url><loc>https://bio.se/biografer</loc></url><url><loc>https://bio.se/biografer/folkets-bio-vaxjo-2</loc></url>'
            + '<url><loc>https://bio.se/region/biografernapadal</loc></url><url><loc>https://bio.se/biografer/bagarmossen-folkets-hus</loc></url></urlset>';
        expect(cinemaSlugsFromSitemap(xml)).toEqual(['folkets-bio-vaxjo-2', 'bagarmossen-folkets-hus']);
    });

    it('en visning: svensk tid utan zon, bokningsadressen som nyckel, biografens punkt och adress', () => {
        const ev = mapBioSession(cinema, film, { id: '0000000239-2617', show_date_time: '2026-11-29T15:00:00', payment_link: '/bokning/cinemaId/11740/sessionId/2617' })!;
        expect(ev.url).toBe('https://bio.se/bokning/cinemaId/11740/sessionId/2617');
        expect(ev.startDate).toEqual(new Date(2026, 10, 29, 15, 0));
        expect(ev.endDate).toEqual(new Date(2026, 10, 29, 16, 42));
        expect(ev.hasSpecificTime).toBe(true);
        expect(ev.coords).toEqual([56.8787836, 14.807030199999986]);
        expect(ev.venueName).toBe('Växjö Palladium');
        expect(ev.address).toBe('Storgatan 12, 352 31 Växjö');
        expect(ev.category).toBe('stage');
        expect(ev.imageUrl).toBe('https://x/poster.jpg');
    });

    it('utan bokningslänk, titel eller tid: null; koordinat utanför Sverige kastas', () => {
        expect(mapBioSession(cinema, film, { show_date_time: '2026-11-29T15:00:00' })).toBeNull();
        expect(mapBioSession(cinema, film, { payment_link: '/bokning/cinemaId/1/sessionId/2' })).toBeNull();
        const abroad = mapBioSession({ ...cinema, latitude: '0', longitude: '0' }, film,
            { show_date_time: '2026-11-29T15:00:00', payment_link: '/bokning/cinemaId/1/sessionId/2' })!;
        expect(abroad.coords).toBeUndefined();
    });
});
