/**
 * Privata event (#460) - REN logik: id-prefixet, inbjudningslänken,
 * inbjudningskoden och tolkningen av dokumenten. Inget firebase här, så allt
 * går att testa (privateEvent.test.ts).
 *
 * DATAMODELLEN: privateEvents/{docId} med samma eventfält som ett eget event
 * i linkEvents, plus `invitedUids` (de inbjudna, värden ingår inte) och
 * `inviteCode` (den hemliga delen av inbjudningslänken). Svaren bor i
 * privateEvents/{docId}/svar/{uid}. Varför en EGEN samling: linkEvents är
 * läsbar för alla och speglas av pipelinen ut i publika filer - ett "privat"
 * fält där hade bara varit en gardin.
 *
 * Klientens event-id är `privat_<docId>` så att varje yta (statistiken,
 * delningen, raderingen) känner igen ett privat event utan uppslag.
 */
import type { EventCategoryType, LinkEvent } from '../types';
import { expandSeries, isSeriesEvent, normalizeRepeatDays } from './weeklySeries';

export const PRIVATE_ID_PREFIX = 'privat_';

/** Tak för antalet inbjudna. Speglas i firestore.rules (invitedUids.size()). */
export const MAX_INVITED = 100;

/** Inbjudningskodens längd: 32 tecken ur 62 ≈ 190 bitar - går inte att gissa. */
export const INVITE_CODE_LENGTH = 32;

const CODE_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';

export function toPrivateEventId(docId: string): string {
    return `${PRIVATE_ID_PREFIX}${docId}`;
}

/** Ett privat event, eller ett tillfälle i en privat serie (`privat_x__2026-12-20`). */
export function isPrivateEventId(id: string | null | undefined): boolean {
    return typeof id === 'string' && id.startsWith(PRIVATE_ID_PREFIX);
}

/** Dokument-id:t bakom ett klient-id: prefixet och ett ev. serie-suffix av. */
export function privateDocId(id: string): string {
    const bare = id.startsWith(PRIVATE_ID_PREFIX) ? id.slice(PRIVATE_ID_PREFIX.length) : id;
    return bare.split('__')[0];
}

/**
 * Ny inbjudningskod. `randomValues` fyller en Uint8Array (crypto.getRandomValues
 * i webbläsaren); injicerbar för testerna. Modulo-snedheten (256 % 62) är
 * försumbar mot kodens längd.
 */
export function generateInviteCode(randomValues: (arr: Uint8Array) => Uint8Array): string {
    const bytes = randomValues(new Uint8Array(INVITE_CODE_LENGTH));
    let out = '';
    for (let i = 0; i < INVITE_CODE_LENGTH; i++) out += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
    return out;
}

export function isValidInviteCode(code: unknown): code is string {
    return typeof code === 'string' && code.length === INVITE_CODE_LENGTH && /^[A-Za-z0-9]+$/.test(code);
}

const DOC_ID_RE = /^[A-Za-z0-9]{10,40}$/;

/** Länken man delar: kartan med eventet och koden. Bara de två nycklarna. */
export function buildPrivateInviteUrl(origin: string, docId: string, code: string): string {
    const base = origin.replace(/\/+$/, '');
    return `${base}/?privat=${encodeURIComponent(docId)}&k=${encodeURIComponent(code)}`;
}

/** Läs en inbjudningslänk ur adressfältets query. null = ingen (giltig) inbjudan. */
export function parsePrivateInvite(search: string): { docId: string; code: string } | null {
    const q = new URLSearchParams(search);
    const docId = q.get('privat');
    const code = q.get('k');
    if (!docId || !DOC_ID_RE.test(docId) || !isValidInviteCode(code)) return null;
    return { docId, code };
}

/** Adressfältets query utan inbjudningsnycklarna (koden ska inte bli kvar i historiken). */
export function stripPrivateInvite(search: string): string {
    const q = new URLSearchParams(search);
    q.delete('privat');
    q.delete('k');
    const s = q.toString();
    return s ? `?${s}` : '';
}

/** Uid-listan i dokumentet, defensivt: bara icke-tomma strängar, inga dubbletter. */
export function parseInvitedUids(v: unknown): string[] {
    if (!Array.isArray(v)) return [];
    const out: string[] = [];
    for (const x of v) {
        if (typeof x === 'string' && x.length > 0 && !out.includes(x)) out.push(x);
    }
    return out;
}

function toDate(v: unknown): Date | null {
    if (v instanceof Date) return Number.isNaN(v.getTime()) ? null : v;
    if (v && typeof v === 'object' && typeof (v as { toDate?: unknown }).toDate === 'function') {
        const d = (v as { toDate: () => Date }).toDate();
        return d instanceof Date && !Number.isNaN(d.getTime()) ? d : null;
    }
    if (typeof v === 'string' || typeof v === 'number') {
        const d = new Date(v);
        return Number.isNaN(d.getTime()) ? null : d;
    }
    return null;
}

/**
 * Ett privateEvents-dokument → LinkEvent (bas-dokumentet, serien inte
 * utvecklad). null när dokumentet saknar titel, tid eller plats.
 * Fältmappningen följer fetchUserCreatedEvents i linkEventService - ett fält
 * som skrivs men inte mappas in här finns inte för kartan.
 */
export function parsePrivateEventDoc(docId: string, data: unknown): LinkEvent | null {
    if (!docId || !data || typeof data !== 'object') return null;
    const v = data as Record<string, unknown>;
    const title = typeof v.title === 'string' ? v.title.trim() : '';
    const time = toDate(v.time);
    const lat = Number(v.lat);
    const lng = Number(v.lng);
    if (!title || !time || !Number.isFinite(lat) || !Number.isFinite(lng)) return null;
    const str = (x: unknown) => (typeof x === 'string' ? x : '');
    return {
        id: toPrivateEventId(docId),
        url: '',
        title,
        time,
        createdAt: toDate(v.createdAt) ?? new Date(),
        locationName: str(v.locationName),
        lat,
        lng,
        hostName: str(v.hostName) || 'VADKUL-användare',
        category: (str(v.category) || 'other') as EventCategoryType,
        coverImage: str(v.coverImage),
        description: str(v.description),
        price: typeof v.price === 'string' && v.price ? v.price : undefined,
        attendees: 0,
        isLocationVerified: true,
        hasSpecificTime: time.getHours() !== 0 || time.getMinutes() !== 0,
        userCreated: true,
        privat: true,
        hostUid: str(v.hostUid) || undefined,
        invitedUids: parseInvitedUids(v.invitedUids),
        repeatWeekly: v.repeatWeekly === true,
        repeatWeeks: typeof v.repeatWeeks === 'number' && v.repeatWeeks >= 1 ? Math.floor(v.repeatWeeks) : undefined,
        repeatIntervalWeeks: typeof v.repeatIntervalWeeks === 'number' && v.repeatIntervalWeeks >= 2
            ? Math.floor(v.repeatIntervalWeeks) : undefined,
        repeatDays: normalizeRepeatDays(typeof v.repeatDays === 'number' ? v.repeatDays : null) ?? undefined,
    } as LinkEvent;
}

/**
 * Basdokumenten → det kartan visar: serier utvecklade från `cutoff`,
 * engångsevent före cutoff bort (som de publika egna eventen).
 */
export function expandPrivateEvents(bases: LinkEvent[], cutoff: Date): LinkEvent[] {
    return bases
        .filter((e) => isSeriesEvent(e) || e.time >= cutoff)
        .flatMap((e) => (isSeriesEvent(e) ? expandSeries(e, cutoff) : [e]));
}

/** Svar på ett privat event. */
export type PrivateSvar = 'kommer' | 'kanske' | 'kan-inte';

export const PRIVATE_SVAR: readonly PrivateSvar[] = ['kommer', 'kanske', 'kan-inte'];

export function parsePrivateSvar(v: unknown): PrivateSvar | null {
    return typeof v === 'string' && (PRIVATE_SVAR as readonly string[]).includes(v) ? (v as PrivateSvar) : null;
}

export interface PrivateGuestRow {
    uid: string;
    isHost: boolean;
    svar: PrivateSvar | null;
}

/**
 * Gästlistan i kortet: värden först, sedan de som kommer, kanske, inte
 * svarat, kan inte. Inom varje grupp i inbjudningsordning (stabilt).
 */
export function privateGuestRows(
    hostUid: string | undefined,
    invitedUids: string[],
    svar: Record<string, PrivateSvar>,
): PrivateGuestRow[] {
    const rank = (s: PrivateSvar | null) => (s === 'kommer' ? 0 : s === 'kanske' ? 1 : s === null ? 2 : 3);
    const guests = invitedUids
        .filter((uid) => uid !== hostUid)
        .map((uid, i) => ({ uid, isHost: false, svar: svar[uid] ?? null, i }))
        .sort((a, b) => rank(a.svar) - rank(b.svar) || a.i - b.i)
        .map(({ uid, isHost, svar: s }) => ({ uid, isHost, svar: s }));
    return hostUid ? [{ uid: hostUid, isHost: true, svar: svar[hostUid] ?? 'kommer' }, ...guests] : guests;
}

/** "3 kommer · 1 kanske" - räknar gästerna (inte värden). Tom sträng = inga svar. */
export function privateSvarSummary(rows: PrivateGuestRow[]): string {
    const guests = rows.filter((r) => !r.isHost);
    const n = (s: PrivateSvar) => guests.filter((r) => r.svar === s).length;
    const parts: string[] = [];
    if (n('kommer')) parts.push(`${n('kommer')} kommer`);
    if (n('kanske')) parts.push(`${n('kanske')} kanske`);
    if (n('kan-inte')) parts.push(`${n('kan-inte')} kan inte`);
    return parts.join(' · ');
}

/** Vänner som ännu inte är inbjudna (för "Bjud in fler"). */
export function uninvitedFriends<T extends { uid: string }>(friends: T[], invitedUids: string[], hostUid?: string): T[] {
    const taken = new Set(invitedUids);
    if (hostUid) taken.add(hostUid);
    return friends.filter((f) => !taken.has(f.uid));
}
