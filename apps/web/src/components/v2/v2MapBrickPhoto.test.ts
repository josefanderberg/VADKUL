import { describe, expect, it } from 'vitest';
import { bestBrickPhoto, brickPhotoHiSrc, hiPhotoCrop, HI_PHOTO_W, brickPhotoPreview, brickPhotoSrc, brickPhotoTag, brickPhotoUrl, dueCarousel, HI_PHOTO_MARGIN_PX, inViewForHi, isOpenBrick, photoCarouselFrames, PHOTO_CAROUSEL_SATS, PHOTO_BRICK_MIN_ZOOM, photosAtZoom, requestBrickPhotoHi, soonPhotoEvent, soonPhotoEvents } from './v2MapBrickPhoto';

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

describe('populära öppna på andra dagar än idag (#389)', () => {
    // Imorgon kl 19 - långt utanför snart-gränsen.
    const tomorrow = (h: number, m = 0) => new Date(2026, 11, 9, h, m);
    const pop = { id: 'p', time: tomorrow(19), coverImage: COVER, pop: true };
    const plain = { id: 'q', time: tomorrow(20), coverImage: COVER.replace(SHA, 'b'.repeat(40)) };

    it('en populär bricka är öppen bara när kartan visar en annan dag', () => {
        expect(isOpenBrick(pop, now, true)).toBe(true);
        expect(isOpenBrick(pop, now, false)).toBe(false);
        expect(isOpenBrick(pop, now)).toBe(false);
        expect(isOpenBrick(plain, now, true)).toBe(false);
    });

    it('ger miniatyren för den populära, inte för vanliga event', () => {
        expect(brickPhotoUrl(pop, now, true)).toBe(THUMB);
        expect(brickPhotoUrl(pop, now)).toBeNull();
        expect(brickPhotoUrl(plain, now, true)).toBeNull();
    });

    it('kräver inget klockslag - dagen är redan vald', () => {
        expect(brickPhotoUrl({ ...pop, hasSpecificTime: false }, now, true)).toBe(THUMB);
    });

    it('snart-regeln gäller som förut även med flaggan', () => {
        expect(brickPhotoUrl({ time: at(16, 0), coverImage: COVER }, now, true)).toBe(THUMB);
    });

    it('högen står still på den populära, och flera populära blir bildcirklar', () => {
        const pop2 = { id: 'r', time: tomorrow(21), coverImage: plain.coverImage, pop: true };
        expect(soonPhotoEvent([plain, pop], now, () => true, undefined, true)).toBe(pop);
        expect(soonPhotoEvents([plain, pop, pop2], now, () => true, undefined, true)).toEqual([pop, pop2]);
        expect(soonPhotoEvents([plain, pop, pop2], now, () => true)).toEqual([]);
    });
});

describe('de bästa i bild öppna på andra dagar (#393)', () => {
    const tomorrow = (h: number, m = 0) => new Date(2026, 11, 9, h, m);
    const pop = { id: 'p', time: tomorrow(19), coverImage: COVER, pop: true };
    const julbord = { id: 'julbord', time: tomorrow(15, 30), coverImage: COVER.replace(SHA, 'c'.repeat(40)) };
    const ovrig = { id: 'q', time: tomorrow(20), coverImage: COVER.replace(SHA, 'b'.repeat(40)) };

    it('en vald bricka i mängden är öppen, de populära också, övriga inte', () => {
        const open = new Set(['julbord']);
        expect(isOpenBrick(julbord, now, open)).toBe(true);
        expect(isOpenBrick(pop, now, open)).toBe(true);
        expect(isOpenBrick(ovrig, now, open)).toBe(false);
        expect(brickPhotoUrl(julbord, now, open)).toBe(julbord.coverImage.replace('.jpg', '-t96.jpg'));
    });

    it('tom mängd = bara de populära, som #389', () => {
        expect(isOpenBrick(pop, now, new Set())).toBe(true);
        expect(isOpenBrick(julbord, now, new Set())).toBe(false);
    });

    it('högen tar med de valda som bildcirklar, i högens ordning', () => {
        const open = new Set(['julbord']);
        expect(soonPhotoEvents([ovrig, julbord, pop], now, () => true, undefined, open)).toEqual([julbord, pop]);
    });
});

describe('photoCarouselFrames (#392, bildhögen bläddrar)', () => {
    // Cirkel 0 står till vänster sedan #399 (brickaSatCenter), cirkel 1 till höger.
    it('visar nästa i cirkel 0 (vänster) och föregående i cirkel 1 (höger)', () => {
        expect(photoCarouselFrames(3, 2)).toEqual([
            { main: 0, sats: [1, 2] },
            { main: 1, sats: [2, 0] },
            { main: 2, sats: [0, 1] },
        ]);
    });

    it('den vänstra cirkeln blir stor och den stora flyttar ut till höger (#399)', () => {
        const frames = photoCarouselFrames(5, 2);
        for (let k = 0; k < frames.length; k++) {
            const next = frames[(k + 1) % frames.length];
            expect(next.main).toBe(frames[k].sats[0]);
            expect(next.sats[1]).toBe(frames[k].main);
        }
    });

    it('två event: bara vänstra cirkeln, de byter plats', () => {
        expect(photoCarouselFrames(2, 2)).toEqual([
            { main: 0, sats: [1] },
            { main: 1, sats: [0] },
        ]);
    });

    it('följer taket för antalet cirklar och kräver minst två event', () => {
        expect(photoCarouselFrames(4, 1)).toEqual([
            { main: 0, sats: [1] },
            { main: 1, sats: [2] },
            { main: 2, sats: [3] },
            { main: 3, sats: [0] },
        ]);
        expect(photoCarouselFrames(1, 2)).toEqual([]);
        expect(photoCarouselFrames(0, 2)).toEqual([]);
    });
});

describe('dueCarousel (#392, en hög byter i taget)', () => {
    it('ger den som stått längst av dem som stått klart', () => {
        const shown = new Map([['a', 1000], ['b', 500], ['c', 4000]]);
        expect(dueCarousel(shown, 5000, 4000)).toBe('b');
    });

    // #396, Josef 8/12: "om det bara är symboler på multieventmarkör. Då
    // bläddrar den för snabbt." Pumpen frågar var halvsekund.
    it('en ensam hög byter högst var stepMs även när pumpen frågar oftare (#396)', () => {
        const shown = new Map([['a', 0]]);
        const byten: number[] = [];
        for (let t = 500; t <= 6000; t += 500) {
            if (dueCarousel(shown, t, 2000) === 'a') { byten.push(t); shown.set('a', t); }
        }
        expect(byten).toEqual([2000, 4000, 6000]);
    });

    it('två högar turas om, aldrig två byten i samma tick (#396)', () => {
        const shown = new Map([['a', 0], ['b', 0]]);
        const byten: [number, string][] = [];
        for (let t = 500; t <= 4500; t += 500) {
            const k = dueCarousel(shown, t, 2000);
            if (k) { byten.push([t, k]); shown.set(k, t); }
        }
        expect(byten).toEqual([[2000, 'a'], [2500, 'b'], [4000, 'a'], [4500, 'b']]);
    });

    it('ger ingen när ingen bild stått klart', () => {
        const shown = new Map([['a', 2000], ['b', 1500]]);
        expect(dueCarousel(shown, 5000, 4000)).toBeUndefined();
        expect(dueCarousel(new Map<string, number>(), 5000, 4000)).toBeUndefined();
    });
});

describe('bildcirklarna bort (#410)', () => {
    it('karusellen växlar i brickan: en ram per event, inga cirklar', () => {
        expect(PHOTO_CAROUSEL_SATS).toBe(0);
        const frames = photoCarouselFrames(4, PHOTO_CAROUSEL_SATS);
        expect(frames.map(f => f.main)).toEqual([0, 1, 2, 3]);
        for (const f of frames) expect(f.sats).toEqual([]);
        expect(photoCarouselFrames(1, PHOTO_CAROUSEL_SATS)).toEqual([]);
    });
});

describe('bildbrickor bara från stadszoom (#411)', () => {
    it('från zoom 13, där titlarna börjar stå under brickorna', () => {
        expect(PHOTO_BRICK_MIN_ZOOM).toBe(13);
        expect(photosAtZoom(12.99)).toBe(false);
        expect(photosAtZoom(13)).toBe(true);
        expect(photosAtZoom(16)).toBe(true);
        expect(photosAtZoom(5)).toBe(false);
        expect(photosAtZoom(NaN)).toBe(false);
    });
});

describe('skarpa bildbrickor: originalet för dem i bild (#426)', () => {
    it('miniatyren är fortfarande det brickan laddar först', () => {
        expect(brickPhotoSrc({ coverImage: COVER })).toBe(THUMB);
    });

    it('kommer ihåg originalet bakom miniatyren', () => {
        brickPhotoSrc({ coverImage: COVER });
        expect(brickPhotoHiSrc(THUMB)).toBe(COVER);
    });

    it('omslag utan miniatyr har inget att byta upp till', () => {
        const extern = 'https://example.com/bild.jpg';
        expect(brickPhotoSrc({ coverImage: extern })).toBe(extern);
        expect(brickPhotoHiSrc(extern)).toBeNull();
        expect(requestBrickPhotoHi(extern)).toBe(false);
    });

    it('i bild = skärmen plus marginalen runt om', () => {
        expect(inViewForHi(10, 10, 400, 800)).toBe(true);
        expect(inViewForHi(400 + HI_PHOTO_MARGIN_PX, 800 + HI_PHOTO_MARGIN_PX, 400, 800)).toBe(true);
        expect(inViewForHi(-HI_PHOTO_MARGIN_PX - 1, 10, 400, 800)).toBe(false);
        expect(inViewForHi(10, 800 + HI_PHOTO_MARGIN_PX + 1, 400, 800)).toBe(false);
        expect(inViewForHi(10, 10, 400, 800, 0)).toBe(true);
        expect(inViewForHi(401, 10, 400, 800, 0)).toBe(false);
    });

    it('utan webbläsare laddas inget, och förhandsbilden är miniatyren', () => {
        brickPhotoSrc({ coverImage: COVER });
        expect(requestBrickPhotoHi(THUMB)).toBe(false);
        expect(bestBrickPhoto(THUMB)).toBeNull();
        expect(brickPhotoPreview({ coverImage: COVER })).toEqual({ url: THUMB, loaded: false, base: null, sharp: null });
        expect(brickPhotoPreview({ coverImage: null })).toBeNull();
    });

    it('originalet beskärs till brickans bildruta, högst HI_PHOTO_W px bred', () => {
        // 900x600 (liggande): rutan är upprätt, så sidorna skärs bort.
        const c = hiPhotoCrop(900, 600)!;
        expect(c.sh).toBe(600);
        expect(c.sw).toBeLessThan(600);
        expect(c.sx).toBeCloseTo((900 - c.sw) / 2);
        expect(c.w).toBe(HI_PHOTO_W);
        // Samma proportion som rutan, så bakningen inte beskär en gång till.
        expect(c.w / c.h).toBeCloseTo(c.sw / c.sh, 2);
        // Ett litet original förstoras aldrig.
        const liten = hiPhotoCrop(150, 150)!;
        expect(liten.w).toBeLessThanOrEqual(150);
        expect(liten.h).toBe(150);
        expect(hiPhotoCrop(0, 100)).toBeNull();
    });

    it('bild-id:t följer fortfarande miniatyrens sha1', () => {
        expect(brickPhotoTag(THUMB)).toBe(SHA);
    });
});
