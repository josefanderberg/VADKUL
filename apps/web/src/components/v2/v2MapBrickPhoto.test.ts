import { describe, expect, it } from 'vitest';
import { brickPhotoTag, brickPhotoUrl, soonPhotoEvent, soonPhotoEvents } from './v2MapBrickPhoto';

// Fast "nu": 8/12 2026 kl 15 (TZ låst till Europe/Stockholm i vitest-configen).
const now = new Date(2026, 11, 8, 15, 0).getTime();
const SHA = 'fa91c192ae19291de22b9f575480acf3ffa8776e';
const COVER = `https://storage.googleapis.com/vadkul-f2cb2.firebasestorage.app/scraped-events/shared/${SHA}.jpg`;
const THUMB = `https://storage.googleapis.com/vadkul-f2cb2.firebasestorage.app/scraped-events/shared/${SHA}-t96.jpg`;
const at = (h: number, m = 0) => new Date(2026, 11, 8, h, m);

describe('brickPhotoUrl (#383)', () => {
    it('ger miniatyren för ett event som börjar inom 2 h', () => {
        expect(brickPhotoUrl({ time: at(16, 30), coverImage: COVER }, now)).toBe(THUMB);
        expect(brickPhotoUrl({ time: at(15, 0), coverImage: COVER }, now)).toBe(THUMB);
    });

    it('ger miniatyren för ett event som pågår men inte har varit', () => {
        expect(brickPhotoUrl({ time: at(14, 15), coverImage: COVER }, now)).toBe(THUMB);
    });

    it('ger ingen bild längre fram, efter "har varit" eller utan klockslag', () => {
        expect(brickPhotoUrl({ time: at(17, 30), coverImage: COVER }, now)).toBeNull();
        expect(brickPhotoUrl({ time: at(13, 30), coverImage: COVER }, now)).toBeNull();
        expect(brickPhotoUrl({ time: at(16, 0), hasSpecificTime: false, coverImage: COVER }, now)).toBeNull();
        expect(brickPhotoUrl({ time: null, coverImage: COVER }, now)).toBeNull();
    });

    it('ger ingen bild utan omslag eller med en adress som inte går att ladda', () => {
        expect(brickPhotoUrl({ time: at(16, 0), coverImage: '' }, now)).toBeNull();
        expect(brickPhotoUrl({ time: at(16, 0) }, now)).toBeNull();
        expect(brickPhotoUrl({ time: at(16, 0), coverImage: '/images/bild.jpg' }, now)).toBeNull();
    });

    it('hotlinkar originalet när omslaget saknar miniatyr', () => {
        expect(brickPhotoUrl({ time: at(16, 0), coverImage: 'https://example.com/bild.jpg' }, now)).toBe('https://example.com/bild.jpg');
        // Fortfarande bara det som pågår eller börjar snart.
        expect(brickPhotoUrl({ time: at(17, 30), coverImage: 'https://example.com/bild.jpg' }, now)).toBeNull();
    });
});

describe('brickPhotoTag (#383)', () => {
    it('är omslagets sha1', () => {
        expect(brickPhotoTag(THUMB)).toBe(SHA);
    });

    it('är en kort hash för ett hotlinkat original, samma för samma adress', () => {
        const a = brickPhotoTag('https://example.com/bild.jpg');
        expect(a).toMatch(/^u[0-9a-f]+$/);
        expect(brickPhotoTag('https://example.com/bild.jpg')).toBe(a);
        expect(brickPhotoTag('https://example.com/annan.jpg')).not.toBe(a);
    });
});

describe('soonPhotoEvent (#383, multibrickan)', () => {
    const later = { id: 'a', time: at(19, 0), coverImage: COVER };
    const soon = { id: 'b', time: at(15, 25), coverImage: COVER };
    const soonNoCover = { id: 'c', time: at(15, 10) };

    it('väljer eventet i högen som börjar snart och har en laddad bild', () => {
        expect(soonPhotoEvent([later, soonNoCover, soon], now, () => true)).toBe(soon);
    });

    it('ger inget medan bilden laddar, eller när inget i högen är snart', () => {
        expect(soonPhotoEvent([later, soon], now, () => false)).toBeUndefined();
        expect(soonPhotoEvent([later, soonNoCover], now, () => true)).toBeUndefined();
    });

    it('hoppar över bortsvepta event', () => {
        expect(soonPhotoEvent([soon], now, () => true, ev => ev.id === 'b')).toBeUndefined();
    });
});

describe('soonPhotoEvents (#383, brickan + bildcirklarna)', () => {
    const OTHER = COVER.replace(SHA, 'a'.repeat(40));
    const a = { id: 'a', time: at(15, 25), coverImage: COVER };
    const b = { id: 'b', time: at(16, 10), coverImage: OTHER };
    const sameCover = { id: 'c', time: at(16, 30), coverImage: COVER };
    const later = { id: 'd', time: at(19, 0), coverImage: OTHER };

    it('ger alla snart-event med laddad bild, i högens ordning', () => {
        expect(soonPhotoEvents([later, a, b], now, () => true)).toEqual([a, b]);
    });

    it('räknar samma omslag en gång och hoppar över bilder som inte laddat', () => {
        expect(soonPhotoEvents([a, sameCover, b], now, () => true)).toEqual([a, b]);
        expect(soonPhotoEvents([a, b], now, url => url.includes(SHA))).toEqual([a]);
    });
});
