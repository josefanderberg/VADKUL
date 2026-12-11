import { describe, expect, it } from 'vitest';
import {
    LIST_DESCRIPTION_PREVIEW_CHARS,
    SHOW_ON_MAP_TTL_MS,
    descriptionNeedsMore,
    eventCta,
    eventHost,
    expandAlignBy,
    stuckBottom,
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

describe('expandAlignBy (#452)', () => {
    it('raden längre ner: scrolla tills bilden står under huvudet', () => {
        expect(expandAlignBy(500, 180)).toBe(320);
    });

    it('raden delvis under huvudet: scrolla uppåt', () => {
        expect(expandAlignBy(120, 180)).toBe(-60);
    });

    it('står redan där (inom en pixel): ingen scroll', () => {
        expect(expandAlignBy(180.6, 180)).toBe(0);
        expect(expandAlignBy(179, 180)).toBe(0);
    });

});

describe('stuckBottom (#452)', () => {
    it('portens överkant + ram + padding + top + höjd', () => {
        // Kortet 300 px ner, pt-6, svarsraden 56 px klistrad, flikraden 44
        // och dagrubriken 41 px hög: dagrubriken har top 100.
        expect(stuckBottom(300, 0, 24, 100, 41)).toBe(465);
    });

    it('utan svarsrad och kategorirad: flikraden ensam ovanför', () => {
        expect(stuckBottom(300, 0, 24, 44, 41)).toBe(409);
    });
});

describe('eventCta (#438)', () => {
    it('ANMÄL med utlänken för ett vanligt event', () => {
        expect(eventCta({ id: 'https://exempel.se/e/1', url: 'https://exempel.se/e/1' }))
            .toEqual({ href: 'https://exempel.se/e/1', label: 'ANMÄL', gold: false, affiliate: false });
    });

    it('BOKA i guld för Ticketmaster, Annons för provisionslänken', () => {
        const cta = eventCta({ id: 'https://www.ticketmaster.se/event/123', url: 'https://ticketmaster.evyy.net/c/1/2/3?u=x' });
        expect(cta).toMatchObject({ label: 'BOKA', gold: true, affiliate: true });
    });

    it('ingen knapp utan länk (VADKUL-värdade event anmäls på sidan)', () => {
        expect(eventCta({ id: 'abc123', url: '' })).toBeNull();
        expect(eventCta({ id: 'abc123', url: 'inte en länk' })).toBeNull();
    });
});

describe('eventHost (#438)', () => {
    it('skrapat event: arrangörens namn, sida och favicon', () => {
        const host = eventHost({ id: 'https://kulturhuset.se/e/1', url: 'https://kulturhuset.se/e/1', hostName: 'Kulturhuset' });
        expect(host).toMatchObject({ label: 'Kulturhuset', slug: 'kulturhuset', vadkul: false });
        expect(host?.favicon).toContain('kulturhuset.se');
    });

    it('utan arrangörsnamn: källans domän, ingen arrangörssida', () => {
        const host = eventHost({ id: 'https://www.exempel.se/e/1', url: 'https://www.exempel.se/e/1', hostName: '' });
        expect(host).toMatchObject({ label: 'exempel.se', slug: null });
    });

    it('skapat på VADKUL: grön avatar, ingen favicon och ingen arrangörssida', () => {
        expect(eventHost({ id: 'abc', url: '', hostName: 'Anna', userCreated: true }))
            .toEqual({ label: 'Anna', slug: null, vadkul: true, favicon: null });
    });

    it('varken namn eller länk: ingen rad', () => {
        expect(eventHost({ id: 'abc', url: '', hostName: '', userCreated: true })).toBeNull();
    });
});

describe('descriptionNeedsMore (#438)', () => {
    it('kort text ryms, lång text och många rader får Läs mer', () => {
        expect(descriptionNeedsMore('Quiz på puben.')).toBe(false);
        expect(descriptionNeedsMore('x'.repeat(LIST_DESCRIPTION_PREVIEW_CHARS + 1))).toBe(true);
        expect(descriptionNeedsMore('a\nb\nc\nd')).toBe(true);
        expect(descriptionNeedsMore('')).toBe(false);
        expect(descriptionNeedsMore(undefined)).toBe(false);
    });
});
