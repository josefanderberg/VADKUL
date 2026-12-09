import { describe, expect, it } from 'vitest';
import {
    SHOW_ON_MAP_TTL_MS,
    expandScrollBy,
    listExpandKey,
    nextExpandedKey,
    rsvpStatusOf,
    shouldShowOnMap,
    showOnMapOffset,
    type ShowOnMapRequest,
} from './listExpand';

describe('listExpandKey', () => {
    it('boostblockets rad har en egen nyckel, dagraden eventets id', () => {
        expect(listExpandKey('a')).toBe('a');
        expect(listExpandKey('a', true)).toBe('boost:a');
        expect(listExpandKey('a', true)).not.toBe(listExpandKey('a'));
    });
});

describe('nextExpandedKey', () => {
    it('fäller ut en rad, och samma tryck fäller ihop den', () => {
        expect(nextExpandedKey(null, 'a')).toBe('a');
        expect(nextExpandedKey('a', 'a')).toBeNull();
    });

    it('en annan rad tar över - en i taget', () => {
        expect(nextExpandedKey('a', 'b')).toBe('b');
    });
});

describe('rsvpStatusOf', () => {
    it('läser sidans set, Kommer före Intresserad', () => {
        const going = new Set(['a', 'c']);
        const interested = new Set(['b', 'c']);
        expect(rsvpStatusOf('a', going, interested)).toBe('going');
        expect(rsvpStatusOf('b', going, interested)).toBe('interested');
        expect(rsvpStatusOf('c', going, interested)).toBe('going');
        expect(rsvpStatusOf('d', going, interested)).toBeNull();
    });

    it('utan set: inget svar', () => {
        expect(rsvpStatusOf('a', undefined, undefined)).toBeNull();
    });
});

describe('shouldShowOnMap', () => {
    const req: ShowOnMapRequest = { id: 'a', nonce: 2, at: 1000, leftInset: 0 };

    it('centrerar när det begärda eventet är valt', () => {
        expect(shouldShowOnMap(req, 'a', 1, 1500)).toBe(true);
    });

    it('väntar tills eventet är valt (dagbytet landar senare)', () => {
        expect(shouldShowOnMap(req, 'b', 1, 1500)).toBe(false);
        expect(shouldShowOnMap(req, null, 1, 1500)).toBe(false);
    });

    it('en hanterad begäran körs inte igen', () => {
        expect(shouldShowOnMap(req, 'a', 2, 1500)).toBe(false);
    });

    it('en för gammal begäran släpps', () => {
        expect(shouldShowOnMap(req, 'a', 1, 1000 + SHOW_ON_MAP_TTL_MS)).toBe(true);
        expect(shouldShowOnMap(req, 'a', 1, 1001 + SHOW_ON_MAP_TTL_MS)).toBe(false);
    });

    it('ingen begäran: inget', () => {
        expect(shouldShowOnMap(null, 'a', 0, 0)).toBe(false);
    });
});

describe('showOnMapOffset', () => {
    it('utan sidopanel: 40 % av kartans höjd, ovanför kortet', () => {
        const [x, y] = showOnMapOffset(800, 0);
        expect(x).toBe(0);
        expect(y).toBeCloseTo(-80);
    });

    it('med sidopanel: mitt i den fria ytan till höger', () => {
        expect(showOnMapOffset(800, 560)).toEqual([280, 0]);
    });
});

describe('expandScrollBy', () => {
    it('raden ryms: ingen scroll', () => {
        expect(expandScrollBy(300, 500, 0, 800)).toBe(0);
    });

    it('nederkanten under kanten: scrolla fram den med luft', () => {
        expect(expandScrollBy(500, 900, 0, 800, 88, 12)).toBe(112);
    });

    it('högre rad än ytan: överkanten stannar under det klistrade huvudet', () => {
        expect(expandScrollBy(300, 1400, 0, 800, 88, 12)).toBe(212);
    });

    it('raden redan uppe vid huvudet: ingen scroll', () => {
        expect(expandScrollBy(60, 1400, 0, 800, 88, 12)).toBe(0);
    });
});
