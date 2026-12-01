import { NextResponse } from 'next/server';
import { FieldPath, type Firestore } from 'firebase-admin/firestore';
import { getAdminDb } from '@/lib/firestore-admin';
import { isApiBot, BOT_REFUSAL_HEADER } from '@/utils/apiBot';
import {
    HOT_TODAY_MAX, VIEWS_BY_DAY_FIELD, previousDay, rankHotEvents, stockholmDay, type HotRow,
} from '@/utils/hotToday';

/**
 * Dagens mest öppnade event (#318) - listan bakom glittret på kartan.
 *
 * Kostnaden växer INTE med antalet besökare: svaret CDN-cachas i tio minuter
 * och instansen minns det lika länge, så Firestore frågas några gånger i
 * timmen totalt. Varje fråga läser högst HOT_TODAY_MAX dokument per dag (idag
 * + igår för påfyllningen), bara fälten eventId och dagens hink. Svaret är en
 * rangordnad lista med event-id:n, några kB.
 *
 * Frågan går på dagshinken `viewsByDay.<dag>` (automatiskt enfältsindex, inga
 * egna index behövs). Dokument utan hinken ingår inte i indexet och kostar
 * ingenting.
 */
export const dynamic = 'force-dynamic';

const CACHE_SECONDS = 600;
const CACHE_HEADERS = {
    'Cache-Control': `public, max-age=300, s-maxage=${CACHE_SECONDS}, stale-while-revalidate=${CACHE_SECONDS}`,
    Vary: 'Accept-Encoding',
} as const;

let memo: { day: string; at: number; ids: string[] } | null = null;

async function topForDay(db: Firestore, day: string): Promise<HotRow[]> {
    const field = new FieldPath(VIEWS_BY_DAY_FIELD, day);
    const snap = await db.collection('eventStats')
        .where(field, '>=', 1)
        .orderBy(field, 'desc')
        .limit(HOT_TODAY_MAX)
        .select('eventId', field)
        .get();
    return snap.docs.map(d => ({ eventId: d.get('eventId'), views: d.get(field) }));
}

export async function GET(request: Request) {
    // Botar (utils/apiBot) får inga listor - no-store så CDN:en aldrig cachar 403:an.
    if (isApiBot(request.headers.get('user-agent'))) {
        return new NextResponse(null, { status: 403, headers: { 'Cache-Control': 'no-store', [BOT_REFUSAL_HEADER]: '1' } });
    }
    const day = stockholmDay(new Date());
    const now = Date.now();
    if (memo && memo.day === day && now - memo.at < CACHE_SECONDS * 1000) {
        return NextResponse.json({ day, ids: memo.ids }, { headers: CACHE_HEADERS });
    }
    const db = getAdminDb();
    if (!db) {
        return NextResponse.json({ error: 'Firestore ej tillgänglig' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
    }
    try {
        const today = await topForDay(db, day);
        // Gårdagens bara när dagens inte räcker till listan - tidigt på dagen.
        const yesterday = today.length < HOT_TODAY_MAX ? await topForDay(db, previousDay(day)) : [];
        const ids = rankHotEvents(today, yesterday, HOT_TODAY_MAX);
        memo = { day, at: now, ids };
        return NextResponse.json({ day, ids }, { headers: CACHE_HEADERS });
    } catch (e) {
        console.error('[api/events/hett]', e);
        // Inget glitter är bättre än ett fel - men cacha inte felet.
        return NextResponse.json({ day, ids: [] }, { headers: { 'Cache-Control': 'no-store' } });
    }
}
