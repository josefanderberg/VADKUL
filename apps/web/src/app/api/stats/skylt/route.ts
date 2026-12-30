// /api/stats/skylt - räknar öppningar och klick på kartans skyltar och hus
// (#502). Ingen auth och ingen personuppgift: bara vilket objekt och vad.
// Okända id räknas aldrig, så ett påhittat anrop kan inte skapa dokument.
// Svarar alltid 204, som /api/stats/visit.

import { NextResponse } from 'next/server';
import { FieldValue, type Firestore } from 'firebase-admin/firestore';
import { SKYLT_PRENUMERATION_COLLECTION } from '@vadkul/kontrakt';
import { getAdminDb } from '@/lib/firestore-admin';
import { lasSkyltHandelse, SKYLT_STATISTIK_COLLECTION, vartEgetNamn } from '@/lib/outreach/skyltStatistik';
import { stockholmDayKey } from '@/lib/outreach/visits';

export const dynamic = 'force-dynamic';

const BOT_RE = /bot|crawler|spider|preview|headless|lighthouse/i;
const NO_CONTENT = () => new NextResponse(null, { status: 204, headers: { 'Cache-Control': 'no-store' } });

/** Kundernas skyltar slås upp en gång per instans. Okända minns vi inte: köpet kan komma strax. */
const kunder = new Map<string, string>();
async function namnFor(db: Firestore, skyltId: string): Promise<string | null> {
    const känt = vartEgetNamn(skyltId) ?? kunder.get(skyltId);
    if (känt) return känt;
    const namn = (await db.collection(SKYLT_PRENUMERATION_COLLECTION).doc(skyltId).get()).get('namn');
    if (typeof namn !== 'string' || !namn) return null;
    kunder.set(skyltId, namn);
    return namn;
}

export async function POST(request: Request) {
    if (BOT_RE.test(request.headers.get('user-agent') ?? '')) return NO_CONTENT();
    const h = lasSkyltHandelse(await request.json().catch(() => null));
    const db = h && getAdminDb();
    if (!h || !db) return NO_CONTENT();
    try {
        const namn = await namnFor(db, h.skyltId);
        if (!namn) return NO_CONTENT();
        await db.collection(SKYLT_STATISTIK_COLLECTION).doc(h.skyltId).set({
            namn,
            [h.vad]: FieldValue.increment(1),
            dagar: { [stockholmDayKey(Date.now())]: { [h.vad]: FieldValue.increment(1) } },
            uppdaterad: Date.now(),
        }, { merge: true });
    } catch (e) {
        console.error('[stats/skylt]', e);
    }
    return NO_CONTENT();
}
