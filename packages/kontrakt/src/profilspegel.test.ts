import { describe, expect, it } from 'vitest';
import { friendProfileOf, publicProfileOf } from './profilspegel';

const USER = {
    uid: 'u', email: 'a@b.se', displayName: ' Anna ', photoURL: 'https://x/p', age: 41, gender: 'kvinna',
    hasChildren: true, childAges: [3], city: 'Falun', citySlug: 'falun', starsAvailable: 2, isAdmin: true,
    savedEventIds: ['s'], goingEventIds: ['a', 1, ''], interestedEventIds: ['b'],
};

describe('profilspeglarna', () => {
    it('släpper bara igenom fälten i listan', () => {
        expect(publicProfileOf(USER)).toEqual({ displayName: 'Anna', photoURL: 'https://x/p' });
        expect(friendProfileOf(USER)).toEqual({
            rsvpVisibleToFriends: true, goingEventIds: ['a'], interestedEventIds: ['b'],
        });
    });
    it('reglaget av: svaren lämnar aldrig kontots eget dokument', () => {
        expect(friendProfileOf({ ...USER, rsvpVisibleToFriends: false })).toEqual({
            rsvpVisibleToFriends: false, goingEventIds: [], interestedEventIds: [],
        });
    });
    it('en e-postadress blir aldrig ett publikt namn', () => {
        expect(publicProfileOf({ displayName: 'a@b.se' })).toEqual({});
        expect(publicProfileOf({ displayName: 'Anna @ Falun' })).toEqual({ displayName: 'Anna @ Falun' });
        expect(publicProfileOf({ displayName: '@anna' })).toEqual({ displayName: '@anna' });
    });
    it('tål tomma och trasiga dokument', () => {
        expect(publicProfileOf({ displayName: 1, photoURL: null, trophies: 'x' })).toEqual({});
        expect(friendProfileOf({ goingEventIds: 'x' }).goingEventIds).toEqual([]);
    });
});
