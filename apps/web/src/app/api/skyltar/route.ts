import { NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firestore-admin';
import { isApiBot, BOT_REFUSAL_HEADER } from '@/utils/apiBot';
import {
    LOGGSKYLT_POST_FALT, loggskyltarFranPoster, SKYLT_LEVANDE_STATUSAR, SKYLT_PRENUMERATION_COLLECTION, type Loggskylt,
} from '@/utils/loggskyltar';
import { skyltKopSynlig } from '@/utils/skyltKop';

/**
 * Loggskyltarna på kartan (#332, del av #232): de restauranger och kaféer som
 * prenumererar på skylten just nu, med eget namn, egen position och godkänd
 * logga. Kartan hämtar listan en gång när den laddas (v2MapLoggskyltar).
 *
 * Kostnaden växer INTE med antalet besökare: svaret CDN-cachas i tio minuter
 * och instansen minns det lika länge, så Firestore frågas några gånger i
 * timmen totalt (samma mönster som dagens mest öppnade, api/events/hett).
 * Frågan läser bara de levande prenumerationerna, några få dokument, och bara
 * fälten listan behöver. En ny skylt syns alltså inom tio minuter efter köpet,
 * och varje skylt bär när den slocknar (`till`), så kartan släcker en uppsagd
 * skylt i rätt stund även ur ett cachat svar.
 */
export const dynamic = 'force-dynamic';

const CACHE_SECONDS = 600;
const CACHE_HEADERS = {
    'Cache-Control': `public, max-age=300, s-maxage=${CACHE_SECONDS}, stale-while-revalidate=${CACHE_SECONDS}`,
    Vary: 'Accept-Encoding',
} as const;

let memo: { at: number; skyltar: Loggskylt[] } | null = null;

export async function GET(request: Request) {
    // Botar (utils/apiBot) ritar ingen karta - no-store så CDN:en aldrig cachar 403:an.
    if (isApiBot(request.headers.get('user-agent'))) {
        return new NextResponse(null, { status: 403, headers: { 'Cache-Control': 'no-store', [BOT_REFUSAL_HEADER]: '1' } });
    }
    const nu = Date.now();
    if (memo && nu - memo.at < CACHE_SECONDS * 1000) {
        return NextResponse.json({ skyltar: memo.skyltar }, { headers: CACHE_HEADERS });
    }
    const db = getAdminDb();
    if (!db) {
        return NextResponse.json({ skyltar: [] }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
    }
    try {
        const snap = await db.collection(SKYLT_PRENUMERATION_COLLECTION)
            .where('status', 'in', [...SKYLT_LEVANDE_STATUSAR])
            .select(...LOGGSKYLT_POST_FALT)
            .get();
        // Doc-id:t är skyltens nyckel, om fältet skulle saknas i en post.
        // Husskyltarna ("Vill du synas här?", #465) leder till köpet och följer
        // därför köpspärren (SKYLT_KOP_OPPET).
        const skyltar = loggskyltarFranPoster(snap.docs.map(d => ({ skyltId: d.id, ...d.data() })), nu, skyltKopSynlig());
        memo = { at: nu, skyltar };
        return NextResponse.json({ skyltar }, { headers: CACHE_HEADERS });
    } catch (e) {
        console.error('[api/skyltar]', e);
        // Inga loggskyltar är bättre än ett fel (de vanliga skyltarna står
        // kvar) - men cacha inte felet.
        return NextResponse.json({ skyltar: [] }, { headers: { 'Cache-Control': 'no-store' } });
    }
}
