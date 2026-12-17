import { describe, expect, it } from 'vitest';
import {
    INVITE_CODE_LENGTH,
    buildPrivateInviteUrl,
    expandPrivateEvents,
    generateInviteCode,
    isPrivateEventId,
    isValidInviteCode,
    parseInvitedUids,
    parsePrivateEventDoc,
    parsePrivateInvite,
    parsePrivateSvar,
    privateDocId,
    privateGuestRows,
    privateSvarSummary,
    stripPrivateInvite,
    toPrivateEventId,
    uninvitedFriends,
} from './privateEvent';

const fakeRandom = (seed: number) => (arr: Uint8Array) => {
    for (let i = 0; i < arr.length; i++) arr[i] = (seed + i * 7) % 256;
    return arr;
};

describe('id:na', () => {
    it('prefixet skiljer privata event från alla andra', () => {
        expect(toPrivateEventId('abc123')).toBe('privat_abc123');
        expect(isPrivateEventId('privat_abc123')).toBe(true);
        expect(isPrivateEventId('privat_abc123__2026-12-20')).toBe(true);
        expect(isPrivateEventId('abc123')).toBe(false);
        expect(isPrivateEventId('https://ex.se/privat_x')).toBe(false);
        expect(isPrivateEventId(null)).toBe(false);
    });

    it('dokument-id:t tappar prefixet och serie-suffixet', () => {
        expect(privateDocId('privat_abc123')).toBe('abc123');
        expect(privateDocId('privat_abc123__2026-12-20')).toBe('abc123');
        expect(privateDocId('abc123')).toBe('abc123');
    });
});

describe('inbjudningskoden', () => {
    it('har rätt längd och bara bokstäver och siffror', () => {
        const code = generateInviteCode(fakeRandom(3));
        expect(code).toHaveLength(INVITE_CODE_LENGTH);
        expect(isValidInviteCode(code)).toBe(true);
    });

    it('olika slump ger olika koder', () => {
        expect(generateInviteCode(fakeRandom(1))).not.toBe(generateInviteCode(fakeRandom(2)));
    });

    it('avvisar fel längd och konstiga tecken', () => {
        expect(isValidInviteCode('kort')).toBe(false);
        expect(isValidInviteCode('a'.repeat(31) + '-')).toBe(false);
        expect(isValidInviteCode(undefined)).toBe(false);
    });
});

describe('inbjudningslänken', () => {
    const code = 'A'.repeat(INVITE_CODE_LENGTH);

    it('går fram och tillbaka', () => {
        const url = buildPrivateInviteUrl('https://vadkul.se/', 'Doc1234567890', code);
        expect(url).toBe(`https://vadkul.se/?privat=Doc1234567890&k=${code}`);
        expect(parsePrivateInvite(new URL(url).search)).toEqual({ docId: 'Doc1234567890', code });
    });

    it('ignorerar halva eller skadade länkar', () => {
        expect(parsePrivateInvite('?privat=Doc1234567890')).toBeNull();
        expect(parsePrivateInvite(`?k=${code}`)).toBeNull();
        expect(parsePrivateInvite(`?privat=../hack&k=${code}`)).toBeNull();
        expect(parsePrivateInvite('?privat=Doc1234567890&k=fel')).toBeNull();
    });

    it('stryker bara inbjudningsnycklarna ur adressen', () => {
        expect(stripPrivateInvite(`?privat=Doc1234567890&k=${code}&plats=vaxjo`)).toBe('?plats=vaxjo');
        expect(stripPrivateInvite(`?privat=Doc1234567890&k=${code}`)).toBe('');
    });
});

describe('parsePrivateEventDoc', () => {
    const base = {
        title: '  Middag hos Ida ',
        time: { toDate: () => new Date(2026, 11, 20, 18, 30) },
        lat: 56.88, lng: 14.81,
        hostUid: 'host', hostName: 'Ida',
        invitedUids: ['a', 'b', 'a', '', 7],
        category: 'food',
    };

    it('ger ett privat LinkEvent med prefixat id', () => {
        const e = parsePrivateEventDoc('doc1', base)!;
        expect(e.id).toBe('privat_doc1');
        expect(e.title).toBe('Middag hos Ida');
        expect(e.privat).toBe(true);
        expect(e.userCreated).toBe(true);
        expect(e.url).toBe('');
        expect(e.invitedUids).toEqual(['a', 'b']);
        expect(e.hasSpecificTime).toBe(true);
        expect(e.hostUid).toBe('host');
    });

    it('saknar titel, tid eller plats = inget event', () => {
        expect(parsePrivateEventDoc('d', { ...base, title: '' })).toBeNull();
        expect(parsePrivateEventDoc('d', { ...base, time: 'skräp' })).toBeNull();
        expect(parsePrivateEventDoc('d', { ...base, lat: 'x' })).toBeNull();
        expect(parsePrivateEventDoc('d', null)).toBeNull();
    });

    it('serien utvecklas med privata id:n', () => {
        const e = parsePrivateEventDoc('doc1', { ...base, repeatDays: 3 })!;
        const out = expandPrivateEvents([e], new Date(2026, 11, 1));
        expect(out).toHaveLength(3);
        expect(out.every((o) => isPrivateEventId(o.id) && privateDocId(o.id) === 'doc1')).toBe(true);
    });

    it('passerade engångsevent faller bort', () => {
        const e = parsePrivateEventDoc('doc1', base)!;
        expect(expandPrivateEvents([e], new Date(2026, 11, 21))).toEqual([]);
        expect(expandPrivateEvents([e], new Date(2026, 11, 20))).toHaveLength(1);
    });
});

describe('gästlistan', () => {
    it('värden först, sedan kommer, kanske, osvarade, kan inte', () => {
        const rows = privateGuestRows('h', ['a', 'b', 'c', 'd', 'h'], { b: 'kommer', c: 'kan-inte', d: 'kanske' });
        expect(rows.map((r) => r.uid)).toEqual(['h', 'b', 'd', 'a', 'c']);
        expect(rows[0]).toEqual({ uid: 'h', isHost: true, svar: 'kommer' });
    });

    it('sammanfattningen räknar bara gästerna', () => {
        const rows = privateGuestRows('h', ['a', 'b', 'c'], { a: 'kommer', b: 'kommer', c: 'kanske' });
        expect(privateSvarSummary(rows)).toBe('2 kommer · 1 kanske');
        expect(privateSvarSummary(privateGuestRows('h', ['a'], {}))).toBe('');
    });

    it('svaren tolkas defensivt', () => {
        expect(parsePrivateSvar('kommer')).toBe('kommer');
        expect(parsePrivateSvar('ja')).toBeNull();
        expect(parseInvitedUids('a')).toEqual([]);
    });

    it('bjud in fler visar bara vänner som inte redan är med', () => {
        const friends = [{ uid: 'a' }, { uid: 'b' }, { uid: 'h' }];
        expect(uninvitedFriends(friends, ['a'], 'h')).toEqual([{ uid: 'b' }]);
    });
});
