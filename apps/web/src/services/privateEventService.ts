// src/services/privateEventService.ts
/**
 * Privata event (#460) - Firestore-rören. Datamodellen, id-prefixet och
 * tolkningen bor i utils/privateEvent (REN, testad); reglerna i
 * infra/firebase/firestore.rules (privateEvents) låser samma former på
 * serversidan.
 *
 * LÄSNINGAR: två stående lyssnare per inloggad session (mina som värd + de
 * jag är bjuden till). De träffar bara ens egna event, så kostnaden är några
 * få reads per ändring - inte en full samling (CLAUDE.md, reads-budgeten).
 */
import {
    addDoc, arrayRemove, arrayUnion, collection, deleteDoc, deleteField, doc, getDoc,
    onSnapshot, query, serverTimestamp, setDoc, Timestamp, updateDoc, where, writeBatch,
} from 'firebase/firestore';
import { db } from '../lib/firebase';
import type { LinkEvent } from '../types';
import { track } from './analyticsService';
import {
    MAX_INVITED, generateInviteCode, parsePrivateEventDoc, parsePrivateSvar,
    type PrivateSvar,
} from '../utils/privateEvent';
import { normalizeRepeatDays } from '../utils/weeklySeries';

const COLL = 'privateEvents';

function newInviteCode(): string {
    return generateInviteCode((arr) => crypto.getRandomValues(arr));
}

export interface PrivateEventInput {
    title: string; time: Date; lat: number; lng: number;
    locationName?: string; category?: string; description?: string;
    price?: string; hostName: string; coverImage?: string;
    repeatWeekly?: boolean; repeatWeeks?: number; repeatIntervalWeeks?: number; repeatDays?: number;
}

/** Eventfälten som skrivs - samma normalisering som createUserEvent. */
function eventFields(input: PrivateEventInput): Record<string, unknown> {
    const out: Record<string, unknown> = {
        title: input.title.trim(),
        time: Timestamp.fromDate(input.time),
        lat: input.lat,
        lng: input.lng,
        locationName: input.locationName?.trim() || '',
        category: input.category || 'other',
        description: input.description?.trim() || '',
        hostName: input.hostName.slice(0, 80),
    };
    if (input.coverImage) out.coverImage = input.coverImage;
    if (input.price) out.price = input.price.slice(0, 40);
    const repeatDays = normalizeRepeatDays(input.repeatDays);
    if (repeatDays !== null) {
        out.repeatDays = repeatDays;
    } else if (input.repeatWeekly) {
        out.repeatWeekly = true;
        if (input.repeatWeeks && input.repeatWeeks >= 1) out.repeatWeeks = Math.floor(input.repeatWeeks);
        if (input.repeatIntervalWeeks === 2) out.repeatIntervalWeeks = 2;
    }
    return out;
}

/** Skapa. Returnerar dokument-id:t (utan prefix) och koden för länken. */
export async function createPrivateEvent(
    input: PrivateEventInput,
    hostUid: string,
    invitedUids: string[],
): Promise<{ docId: string; inviteCode: string }> {
    const inviteCode = newInviteCode();
    const invited = [...new Set(invitedUids.filter((u) => u && u !== hostUid))].slice(0, MAX_INVITED);
    const ref = await addDoc(collection(db, COLL), {
        ...eventFields(input),
        hostUid,
        invitedUids: invited,
        inviteCode,
        createdAt: serverTimestamp(),
    });
    track('event_create', { typ: 'privat', kategori: String(input.category || 'other') });
    return { docId: ref.id, inviteCode };
}

/**
 * Redigera (bara värden). Serie-fälten skrivs om helt: ett fält som inte
 * längre gäller tas bort, så en serie kan bli ett engångsevent.
 */
export async function updatePrivateEvent(docId: string, input: PrivateEventInput): Promise<void> {
    const fields = eventFields(input);
    const patch: Record<string, unknown> = {
        ...fields,
        coverImage: input.coverImage ? input.coverImage : deleteField(),
        price: input.price ? fields.price : deleteField(),
        updatedAt: serverTimestamp(),
    };
    for (const k of ['repeatWeekly', 'repeatWeeks', 'repeatIntervalWeeks', 'repeatDays']) {
        if (!(k in fields)) patch[k] = deleteField();
    }
    await updateDoc(doc(db, COLL, docId), patch);
}

export async function deletePrivateEvent(docId: string): Promise<void> {
    await deleteDoc(doc(db, COLL, docId));
}

/** Värden bjuder in vänner (uid:n läggs till, dubbletter ignoreras av arrayUnion). */
export async function invitePrivateGuests(docId: string, uids: string[]): Promise<void> {
    if (uids.length === 0) return;
    await updateDoc(doc(db, COLL, docId), { invitedUids: arrayUnion(...uids), updatedAt: serverTimestamp() });
}

/**
 * Värden tar bort en gäst: ur listan, och beviset för länken raderas så att
 * gästen inte kan gå med igen på det gamla (reglerna kräver ett NYTT bevis).
 * Gästen kan förstås fortfarande ha länken - byt kod för att stänga den.
 */
export async function removePrivateGuest(docId: string, uid: string): Promise<void> {
    const batch = writeBatch(db);
    batch.update(doc(db, COLL, docId), { invitedUids: arrayRemove(uid), updatedAt: serverTimestamp() });
    batch.delete(doc(db, COLL, docId, 'intrade', uid));
    await batch.commit();
}

/** Gästen lämnar själv. */
export async function leavePrivateEvent(docId: string, uid: string): Promise<void> {
    await updateDoc(doc(db, COLL, docId), { invitedUids: arrayRemove(uid) });
    await deleteDoc(doc(db, COLL, docId, 'intrade', uid)).catch(() => { /* fanns inget bevis */ });
    await deleteDoc(doc(db, COLL, docId, 'svar', uid)).catch(() => { /* inget svar */ });
}

/** Ny kod: alla gamla länkar slutar fungera. Returnerar den nya koden. */
export async function rotatePrivateInviteCode(docId: string): Promise<string> {
    const inviteCode = newInviteCode();
    await updateDoc(doc(db, COLL, docId), { inviteCode, updatedAt: serverTimestamp() });
    return inviteCode;
}

export async function fetchPrivateEvent(docId: string): Promise<{ event: LinkEvent; inviteCode: string } | null> {
    const snap = await getDoc(doc(db, COLL, docId));
    if (!snap.exists()) return null;
    const event = parsePrivateEventDoc(snap.id, snap.data());
    if (!event) return null;
    const code = snap.data().inviteCode;
    return { event, inviteCode: typeof code === 'string' ? code : '' };
}

export type JoinResult = 'joined' | 'already' | 'denied' | 'missing';

/**
 * Öppnad inbjudningslänk. Kan man redan läsa eventet (värd eller redan
 * inbjuden) görs inget. Annars: beviset + sitt uid i EN batch - fel kod ger
 * permission-denied från reglerna, och då finns inget att visa.
 */
export async function joinPrivateEvent(docId: string, code: string, uid: string): Promise<JoinResult> {
    try {
        const snap = await getDoc(doc(db, COLL, docId));
        if (snap.exists()) return 'already';
        return 'missing';
    } catch {
        // permission-denied = finns, men man är inte med än (eller finns inte).
    }
    try {
        const batch = writeBatch(db);
        batch.set(doc(db, COLL, docId, 'intrade', uid), { code, at: serverTimestamp() });
        batch.update(doc(db, COLL, docId), { invitedUids: arrayUnion(uid) });
        await batch.commit();
        track('privat_inbjudan', { steg: 'gick_med' });
        return 'joined';
    } catch (e: unknown) {
        const c = (e as { code?: string })?.code ?? '';
        return c.includes('not-found') ? 'missing' : 'denied';
    }
}

/**
 * Stående lyssnare: mina privata event (värd) + de jag är bjuden till.
 * Basdokumenten skickas (serier INTE utvecklade). Fel i en av frågorna
 * tömmer bara den halvan.
 */
export function subscribeMyPrivateEvents(
    uid: string,
    callback: (events: LinkEvent[], inviteCodes: Map<string, string>) => void,
): () => void {
    let hosted: { event: LinkEvent; code: string }[] = [];
    let invited: LinkEvent[] = [];
    const emit = () => {
        const seen = new Set<string>();
        const out: LinkEvent[] = [];
        const codes = new Map<string, string>();
        for (const h of hosted) {
            seen.add(h.event.id);
            out.push(h.event);
            if (h.code) codes.set(h.event.id, h.code);
        }
        for (const e of invited) if (!seen.has(e.id)) { seen.add(e.id); out.push(e); }
        callback(out, codes);
    };
    const unsubHost = onSnapshot(
        query(collection(db, COLL), where('hostUid', '==', uid)),
        (snap) => {
            hosted = snap.docs.flatMap((d) => {
                const event = parsePrivateEventDoc(d.id, d.data());
                const code = d.data().inviteCode;
                return event ? [{ event, code: typeof code === 'string' ? code : '' }] : [];
            });
            emit();
        },
        (err) => { console.warn('[privat] mina event:', err.code); hosted = []; emit(); },
    );
    const unsubInvited = onSnapshot(
        query(collection(db, COLL), where('invitedUids', 'array-contains', uid)),
        (snap) => {
            invited = snap.docs.flatMap((d) => {
                const e = parsePrivateEventDoc(d.id, d.data());
                return e ? [e] : [];
            });
            emit();
        },
        (err) => { console.warn('[privat] inbjudningar:', err.code); invited = []; emit(); },
    );
    return () => { unsubHost(); unsubInvited(); };
}

/** Svaren på ett event (live medan kortet är öppet). */
export function subscribePrivateSvar(
    docId: string,
    callback: (svar: Record<string, PrivateSvar>) => void,
): () => void {
    return onSnapshot(
        collection(db, COLL, docId, 'svar'),
        (snap) => {
            const out: Record<string, PrivateSvar> = {};
            for (const d of snap.docs) {
                const s = parsePrivateSvar(d.data().svar);
                if (s) out[d.id] = s;
            }
            callback(out);
        },
        () => callback({}),
    );
}

export async function setPrivateSvar(docId: string, uid: string, svar: PrivateSvar | null): Promise<void> {
    const ref = doc(db, COLL, docId, 'svar', uid);
    if (svar === null) await deleteDoc(ref);
    else await setDoc(ref, { svar, at: serverTimestamp() });
}
