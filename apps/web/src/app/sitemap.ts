import type { MetadataRoute } from 'next';
import { readFile } from 'fs/promises';
import path from 'path';
import { CITIES, MIN_INDEXABLE_EVENTS, WEEKEND_PAGE_INDEX_MIN, getCategoryCombos, getCityEvents, getOrganizerPageCounts, weekendEventsOf } from './(v1)/evenemang/cityData';
import { ORGANIZER_PAGE_INDEX_MIN, organizerHref } from '@/utils/organizerPages';

// Genereras vid build och ersätter den gamla handskrivna public/sitemap.xml.
// Bara riktiga, indexerbara sidor hör hemma här — kartans ?event=-djuplänkar
// renderar samma sida och skulle bara ge duplicerat innehåll.
export const dynamic = 'force-static';

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
    // Event-datat stämplas om vid varje skrapning — bra proxy för när kartan
    // senast fick nytt innehåll.
    let eventsUpdatedAt = new Date();
    try {
        const raw = await readFile(
            path.join(process.cwd(), 'public', 'events-cards.json'),
            'utf8',
        );
        const parsed = JSON.parse(raw) as { updatedAt?: string };
        if (parsed.updatedAt) eventsUpdatedAt = new Date(parsed.updatedAt);
    } catch {
        // Saknas filen vid build använder vi byggtiden.
    }

    return [
        {
            url: 'https://vadkul.se',
            lastModified: eventsUpdatedAt,
            changeFrequency: 'hourly',
            priority: 1,
        },
        {
            url: 'https://vadkul.se/evenemang',
            lastModified: eventsUpdatedAt,
            changeFrequency: 'daily',
            priority: 0.8,
        },
        // Småorter under noindex-tröskeln hålls även ur sitemapen — samma
        // vakt som robots-noindexen i [stad]/page.tsx (säsongstunna sidor
        // ska inte bjudas ut till Google).
        ...(await Promise.all(CITIES.map(async city => {
            if (city.small) {
                const { events } = await getCityEvents(city);
                if (events.length < MIN_INDEXABLE_EVENTS) return null;
            }
            return {
                url: `https://vadkul.se/evenemang/${city.slug}`,
                lastModified: eventsUpdatedAt,
                changeFrequency: 'daily' as const,
                priority: city.small ? 0.6 : 0.7,
            };
        }))).filter(e => e !== null),
        // Helgsidorna (#463) - samma tröskel som noindex-vakten i
        // [stad]/i-helgen/page.tsx. Räknas om vid varje build.
        ...(await Promise.all(CITIES.map(async city => {
            const { events } = await getCityEvents(city);
            if (weekendEventsOf(events).length < WEEKEND_PAGE_INDEX_MIN) return null;
            return {
                url: `https://vadkul.se/evenemang/${city.slug}/i-helgen`,
                lastModified: eventsUpdatedAt,
                changeFrequency: 'daily' as const,
                priority: city.small ? 0.5 : 0.6,
            };
        }))).filter(e => e !== null),
        // Kategorisidorna över index-gränsen (#467) - samma gräns som
        // noindex-vakten i [stad]/[kategori]/page.tsx.
        ...(await getCategoryCombos()).filter(c => c.indexable).map(({ city, cat }) => ({
            url: `https://vadkul.se/evenemang/${city.slug}/${cat.slug}`,
            lastModified: eventsUpdatedAt,
            changeFrequency: 'daily' as const,
            priority: 0.6,
        })),
        // Arrangörssidorna (29/9) över index-tröskeln - samma gräns som
        // noindex-vakten i arrangor/[slug]/page.tsx.
        ...[...(await getOrganizerPageCounts()).entries()]
            .filter(([, n]) => n >= ORGANIZER_PAGE_INDEX_MIN)
            .map(([slug]) => ({
                url: `https://vadkul.se${organizerHref(slug)}`,
                lastModified: eventsUpdatedAt,
                changeFrequency: 'daily' as const,
                priority: 0.5,
            })),
        ...['/kop', '/hus', '/boost'].map(sida => ({
            url: `https://vadkul.se/skylt${sida}`,
            lastModified: new Date('2026-12-30'),
            changeFrequency: 'monthly' as const,
            priority: 0.4,
        })),
        {
            url: 'https://vadkul.se/skylt',
            lastModified: new Date('2026-12-30'),
            changeFrequency: 'monthly',
            priority: 0.5,
        },
        {
            url: 'https://vadkul.se/integritet',
            lastModified: new Date('2026-10-17'),
            changeFrequency: 'monthly',
            priority: 0.3,
        },
        {
            url: 'https://vadkul.se/villkor',
            lastModified: new Date('2026-10-17'),
            changeFrequency: 'monthly',
            priority: 0.3,
        },
    ];
}
