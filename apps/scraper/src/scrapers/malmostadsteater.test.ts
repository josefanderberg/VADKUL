import { describe, it, expect } from 'vitest';
import { SOURCES } from '../sources/registry';
import { parseMalmoStadsteaterCalendar, parseProductionMeta } from './malmostadsteater';

const card = (o: { slug: string; title: string; scene: string; time: string; price?: string; free?: boolean; status?: string }) => `
<div class="column-12"><div class="performance white">
  <div class="performance__info">
    <a class="heading performance__link" href="https://www.malmostadsteater.se/${o.slug}">	${o.title}
</a>
    <div class="performance__brief">
      <div class="performance__facility"><a href="/vara-scener-och-besoksplatser/x" hreflang="und">${o.scene} </a>
        <div><time datetime="${o.time}">x</time></div></div>
      <div class="performance__price-range">${o.price ? `<div>Pris ${o.price}</div>` : ''}</div>
    </div>
  </div>
  <div class="performance__details">
    ${o.free ? '<div class="price-category"><span class="btn__label">	Fri entré</span></div>' : ''}
    <div class="performance__availability"><span class="btn__label">${o.status ?? 'köp biljetter'}</span></div>
  </div>
</div></div>`;

const skymning = { slug: 'i-skymningslandet', title: 'I Skymningslandet', scene: 'Hippodromen', price: '150 - 300 kr' };

describe('parseMalmoStadsteaterCalendar', () => {
    it('ger bara speldagarna, ett event per tillfälle med klockslag (#483)', () => {
        const events = parseMalmoStadsteaterCalendar(
            card({ ...skymning, time: '2026-12-26T16:00:00+01:00' })
            + card({ ...skymning, time: '2026-12-29T16:00:00+01:00' }),
        );
        expect(events.map((e) => e.url)).toEqual([
            'https://www.malmostadsteater.se/i-skymningslandet#2026-12-26',
            'https://www.malmostadsteater.se/i-skymningslandet#2026-12-29',
        ]);
        expect(events[0]).toMatchObject({
            title: 'I Skymningslandet',
            hasSpecificTime: true,
            venueName: 'Hippodromen (Malmö Stadsteater)',
            address: 'Kalendegatan 12',
            city: 'Malmö',
            price: '150 - 300 kr',
        });
        expect(events[0].startDate.toISOString()).toBe('2026-12-26T15:00:00.000Z');
    });

    it('två föreställningar samma dag får var sin nyckel', () => {
        const urls = parseMalmoStadsteaterCalendar(
            card({ ...skymning, time: '2027-01-16T13:00:00+01:00' })
            + card({ ...skymning, time: '2027-01-16T16:00:00+01:00' }),
        ).map((e) => e.url.split('#')[1]);
        expect(urls).toEqual(['2027-01-16', '2027-01-16-1600']);
    });

    it('hoppar över kursstarter och inställda, behåller utsålda', () => {
        const events = parseMalmoStadsteaterCalendar(
            card({ slug: 'kurser', title: 'Dans kursstart', scene: 'Rosengård', time: '2027-01-20T15:05:00+01:00', status: 'Läs mer och ansök' })
            + card({ ...skymning, time: '2027-01-21T16:00:00+01:00', status: 'Inställd' })
            + card({ ...skymning, time: '2027-01-22T16:00:00+01:00', status: 'utsåld' }),
        );
        expect(events.map((e) => e.url.split('#')[1])).toEqual(['2027-01-22']);
    });

    it('fri entré blir Gratis', () => {
        const [e] = parseMalmoStadsteaterCalendar(
            card({ slug: 'i-skymningslandet', title: 'Teaterverkstad: I Skymningslandet', scene: 'Ateljén', time: '2027-01-16T14:00:00+01:00', free: true, status: 'Drop in, ingen anmälan' }),
        );
        expect(e.price).toBe('Gratis');
        expect(e.address).toBe('Kalendegatan 12');
    });

    it('0 kr blir Gratis', () => {
        const [e] = parseMalmoStadsteaterCalendar(
            card({ slug: 'teaterreadings', title: 'Teaterreadings', scene: 'Ateljén', time: '2027-01-21T18:00:00+01:00', price: '0 kr' }),
        );
        expect(e.price).toBe('Gratis');
    });

    it('kort utan tid ger inget event', () => {
        expect(parseMalmoStadsteaterCalendar(card({ ...skymning, time: '' }))).toEqual([]);
    });
});

describe('parseProductionMeta', () => {
    it('läser bild och text ur og-taggarna', () => {
        expect(parseProductionMeta('<meta property="og:description" content="Musikteater!"><meta property="og:image" content="https://x.se/a.jpg">'))
            .toEqual({ imageUrl: 'https://x.se/a.jpg', description: 'Musikteater!' });
    });
});

describe('källan malmo (Malmö stads kalender)', () => {
    it('hoppar över teaterns länkar men inte stadens egna', () => {
        const config = SOURCES.find((s) => s.id === 'malmo')!.config as { excludeUrlPattern: RegExp };
        expect(config.excludeUrlPattern.test('https://www.malmostadsteater.se/i-skymningslandet')).toBe(true);
        expect(config.excludeUrlPattern.test('https://malmo.se/evenemang/sommarscen')).toBe(false);
    });
});
