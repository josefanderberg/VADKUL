import { describe, it, expect } from 'vitest';
import { buildEventJsonLd, eventEndDate, offerFromPrice, FALLBACK_EVENT_IMAGE } from './eventJsonLd';

const URL = 'https://vadkul.se/e/abc123';

describe('offerFromPrice', () => {
    it('Gratis ger pris 0', () => {
        expect(offerFromPrice('Gratis', URL)).toMatchObject({ '@type': 'Offer', price: 0, priceCurrency: 'SEK', url: URL });
        expect(offerFromPrice('Fri entré', URL)).toMatchObject({ price: 0 });
    });
    it('tal och intervall ger lägsta priset', () => {
        expect(offerFromPrice('160 kr', URL)).toMatchObject({ price: 160 });
        expect(offerFromPrice('20-50', URL)).toMatchObject({ price: 20 });
        expect(offerFromPrice('12,50', URL)).toMatchObject({ price: 12.5 });
    });
    it('oigenkännligt eller tomt ger inget offer', () => {
        expect(offerFromPrice('Se biljettsidan', URL)).toBeNull();
        expect(offerFromPrice(undefined, URL)).toBeNull();
    });
});

describe('eventEndDate', () => {
    it('tidsatta event antas pågå 2 h', () => {
        expect(eventEndDate('2026-12-05T18:00:00.000Z', true)).toBe('2026-12-05T20:00:00.000Z');
    });
    it('heldagsevent pågår dygnet ut', () => {
        expect(eventEndDate('2026-12-05T00:00:00.000Z', false)).toBe('2026-12-05T23:59:59.000Z');
    });
});

describe('buildEventJsonLd', () => {
    const base = {
        title: 'Rocky Horror Picture Show',
        time: '2026-12-05T18:00:00.000Z',
        hasSpecificTime: true,
        url: URL,
    };

    it('bygger minimal Event med fallbacks', () => {
        const ld = buildEventJsonLd(base);
        expect(ld).toMatchObject({
            '@type': 'Event',
            name: 'Rocky Horror Picture Show',
            startDate: base.time,
            endDate: '2026-12-05T20:00:00.000Z',
            eventStatus: 'https://schema.org/EventScheduled',
            image: FALLBACK_EVENT_IMAGE,
            url: URL,
        });
        expect(ld.location).toEqual({
            '@type': 'Place',
            name: 'Sverige',
            address: { '@type': 'PostalAddress', addressCountry: 'SE' },
        });
        expect(ld).not.toHaveProperty('organizer');
        expect(ld).not.toHaveProperty('offers');
        expect(ld).not.toHaveProperty('description');
    });

    it('platsnamnet faller tillbaka på staden och addressLocality sätts', () => {
        const ld = buildEventJsonLd({ ...base, cityName: 'Göteborg' });
        expect(ld.location.name).toBe('Göteborg');
        expect(ld.location.address).toMatchObject({ addressLocality: 'Göteborg' });
    });

    it('koordinater ger geo', () => {
        const ld = buildEventJsonLd({ ...base, lat: 57.7, lng: 11.97 });
        expect(ld.location).toMatchObject({ geo: { '@type': 'GeoCoordinates', latitude: 57.7, longitude: 11.97 } });
    });

    it('värd ger organizer med url och performer', () => {
        const ld = buildEventJsonLd({ ...base, hostName: 'Bio Roy', hostUrl: 'https://vadkul.se/arrangor/bio-roy' });
        expect(ld).toMatchObject({
            organizer: { '@type': 'Organization', name: 'Bio Roy', url: 'https://vadkul.se/arrangor/bio-roy' },
            performer: { '@type': 'PerformingGroup', name: 'Bio Roy' },
        });
    });

    it('allt på plats: locationName, bild, beskrivning, offer', () => {
        const ld = buildEventJsonLd({
            ...base,
            locationName: 'Bio Roy',
            cityName: 'Göteborg',
            coverImage: 'https://example.com/bild.jpg',
            description: 'Kultklassikern på bio.',
            price: '160 kr',
        });
        expect(ld.location.name).toBe('Bio Roy');
        expect(ld.image).toBe('https://example.com/bild.jpg');
        expect(ld).toMatchObject({
            description: 'Kultklassikern på bio.',
            offers: { price: 160, url: URL },
        });
    });
});
