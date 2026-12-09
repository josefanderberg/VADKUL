import EventSymbol from '@/components/ui/EventSymbol';
import Link from 'next/link';
import { Cloud } from 'lucide-react';
import type { Metadata } from 'next';
import { getShareEvent, shareTimeLabel, type ShareEvent } from './shareData';
import MapRedirect from './MapRedirect';
import { safeJsonLd } from '@/utils/jsonLd';
import { SITE, buildEventJsonLd } from '@/utils/eventJsonLd';
import { organizerHref } from '@/utils/organizerPages';

// Delnings-landningssida: /e/<slug> är URL:en dela-knappen sprider. Skrapare
// (FB/Messenger/iMessage) läser eventets EGEN titel/beskrivning/OG-bild här;
// människor studsas direkt vidare till kartan med eventet öppet (MapRedirect).
// Renderas på begäran (21k möjliga slugs) — noindex så de inte konkurrerar
// med stads-/kategorisidorna i Google.
export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
    const { slug } = await params;
    const event = await getShareEvent(slug);
    if (!event) {
        return { title: 'Event – VADKUL', robots: { index: false } };
    }
    const description = `${shareTimeLabel(event)}${event.locationName ? ` · ${event.locationName}` : ''} — se eventet och allt annat som händer nära dig på VADKUL-kartan.`;
    return {
        title: event.title,
        description,
        robots: { index: false },
        alternates: { canonical: `/e/${slug}` },
        openGraph: {
            title: event.title,
            description,
            url: `/e/${slug}`,
            type: 'website',
        },
        twitter: { card: 'summary_large_image', title: event.title, description },
    };
}

// Full Event-markup på detaljsidan (#319): list-sidornas ItemList pekar hit,
// och Googles mönster för event-rich results är översiktssida + detaljsida
// med komplett Event-objekt. Sidan är (än så länge) noindex, men markupen
// gör den läsbar som eventsida för skrapare och Rich Results Test.
function buildShareEventLd(event: ShareEvent, slug: string) {
    return {
        '@context': 'https://schema.org',
        ...buildEventJsonLd({
            title: event.title,
            time: event.time,
            hasSpecificTime: event.hasSpecificTime,
            url: `${SITE}/e/${slug}`,
            locationName: event.locationName || undefined,
            lat: event.lat,
            lng: event.lng,
            coverImage: event.coverImage,
            hostName: event.hostName,
            hostUrl: event.hostSlug ? `${SITE}${organizerHref(event.hostSlug)}` : undefined,
            price: event.price,
        }),
    };
}

export default async function EventSharePage({ params }: { params: Promise<{ slug: string }> }) {
    const { slug } = await params;
    const event = await getShareEvent(slug);

    // Okänd/utgången slug (t.ex. gammalt event som skrapats bort): visa en
    // vänlig sida i stället för 404 — länken kan vara veckor gammal.
    if (!event) {
        return (
            <main className="min-h-screen bg-slate-50 text-slate-800 flex items-center justify-center px-5">
                <div className="text-center max-w-sm">
                    <Cloud aria-hidden size={56} strokeWidth={1.8} className="mx-auto text-[#006AA7]/70" />
                    <h1 className="mt-4 text-xl font-black text-[#006AA7]">Eventet har flugit vidare</h1>
                    <p className="mt-2 text-sm text-slate-600 font-medium">
                        Länken pekar på ett event som inte längre finns kvar — men kartan är full av annat kul.
                    </p>
                    <Link
                        href="/"
                        className="mt-5 inline-flex items-center justify-center px-6 py-3 rounded-2xl bg-[#006AA7] hover:bg-[#005590] text-white font-black text-sm shadow-lg transition-colors"
                    >
                        Se vad som händer nära dig
                    </Link>
                </div>
            </main>
        );
    }

    return (
        <main className="min-h-screen bg-slate-50 text-slate-800 flex items-center justify-center px-5">
            <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: safeJsonLd(buildShareEventLd(event, slug)) }} />
            <MapRedirect event={event} />
            <div className="text-center max-w-sm">
                <div className="text-5xl" aria-hidden><EventSymbol emoji={event.emoji} category={event.category} /></div>
                <h1 className="mt-4 text-xl font-black text-slate-900">{event.title}</h1>
                <p className="mt-2 text-sm text-slate-600 font-medium">{shareTimeLabel(event)}</p>
                {event.locationName && <p className="text-sm text-slate-500 font-medium">{event.locationName}</p>}
                <Link
                    href={`/?event=${encodeURIComponent(event.id)}`}
                    className="mt-5 inline-flex items-center justify-center px-6 py-3 rounded-2xl bg-[#006AA7] hover:bg-[#005590] text-white font-black text-sm shadow-lg transition-colors"
                >
                    Öppna på kartan
                </Link>
            </div>
        </main>
    );
}
