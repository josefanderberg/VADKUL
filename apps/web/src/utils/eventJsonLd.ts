import { normalizePriceLabel } from './priceLabel';

// Delad schema.org-Event-byggare (#319): samma Event-objekt ska ligga i
// listsidornas ItemList (EventList.buildEventsJsonLd) OCH på delningssidan
// /e/<slug> - Googles mönster för event-rich results är översiktssida +
// detaljsida med full markup, och fälten får inte driva isär. Ren modul
// (ingen react/firebase) - testas i eventJsonLd.test.ts.

export const SITE = 'https://vadkul.se';

// Generisk fallback (sajtens OG-kort) för event utan egen bild - Google
// flaggar Event-poster som helt saknar image.
export const FALLBACK_EVENT_IMAGE = `${SITE}/opengraph-image`;

/** Prisetikett ("Gratis", "160 kr", "20–50 kr") → schema.org-Offer.
 *  Intervall ger lägsta priset; oigenkännligt format ger inget offer alls
 *  (hellre inget än fel siffra). */
export function offerFromPrice(price: string | undefined, url: string) {
    const label = normalizePriceLabel(price);
    if (!label) return null;
    const free = label === 'Gratis';
    const m = label.match(/\d+(?:[.,]\d+)?/);
    if (!free && !m) return null;
    return {
        '@type': 'Offer',
        price: free ? 0 : Number(m![0].replace(',', '.')),
        priceCurrency: 'SEK',
        url,
        availability: 'https://schema.org/InStock',
    };
}

/** endDate finns inte i källdatat: tidsatta event antas pågå 2 h,
 *  heldagsevent (utan klockslag) dygnet ut. */
export function eventEndDate(time: string, hasSpecificTime: boolean): string {
    const startMs = Date.parse(time);
    return new Date(startMs + (hasSpecificTime ? 2 * 3_600_000 : 24 * 3_600_000 - 1000)).toISOString();
}

export type JsonLdEventInput = {
    title: string;
    /** ISO-starttid (UTC). */
    time: string;
    hasSpecificTime: boolean;
    /** Eventets kanoniska sida, absolut URL (/e/<slug>). */
    url: string;
    locationName?: string;
    /** Stad för addressLocality; utelämnad på /e/-sidan (okänd där). */
    cityName?: string;
    lat?: number;
    lng?: number;
    coverImage?: string;
    description?: string;
    hostName?: string;
    hostUrl?: string;
    price?: string;
};

/** schema.org-Event utan @context (ItemList-poster ärver sitt; /e/-sidan
 *  lägger på ett eget). Fälten utöver minimum (endDate/description/image/
 *  offers/organizer.url/performer/geo) fylls i så långt datat räcker -
 *  Search Console flaggar annars varje post som "kan förbättras". performer
 *  sätts till värden (PerformingGroup) - närmare än så kommer vi inte utan
 *  artistdata. */
export function buildEventJsonLd(e: JsonLdEventInput) {
    const offer = offerFromPrice(e.price, e.url);
    return {
        '@type': 'Event',
        name: e.title,
        startDate: e.time,
        endDate: eventEndDate(e.time, e.hasSpecificTime),
        eventStatus: 'https://schema.org/EventScheduled',
        eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
        location: {
            '@type': 'Place',
            name: e.locationName || e.cityName || 'Sverige',
            address: {
                '@type': 'PostalAddress',
                ...(e.cityName ? { addressLocality: e.cityName } : {}),
                addressCountry: 'SE',
            },
            ...(typeof e.lat === 'number' && typeof e.lng === 'number'
                ? { geo: { '@type': 'GeoCoordinates', latitude: e.lat, longitude: e.lng } }
                : {}),
        },
        image: e.coverImage || FALLBACK_EVENT_IMAGE,
        ...(e.description ? { description: e.description } : {}),
        ...(e.hostName
            ? {
                organizer: { '@type': 'Organization', name: e.hostName, ...(e.hostUrl ? { url: e.hostUrl } : {}) },
                performer: { '@type': 'PerformingGroup', name: e.hostName },
            }
            : {}),
        ...(offer ? { offers: offer } : {}),
        url: e.url,
    };
}
