import { describe, it, expect } from 'vitest';
import type { LinkEvent } from '../../types';
import {
    isEventPast,
    latestPastAt,
    groupIsPast,
    groupStartsWithinHour,
    groupKeyOf,
    NO_TIME_PAST_HOUR,
    ONE_HOUR_MS,
    brickaBodyHex,
    USER_EVENT_HEX,
    selectedMarkerColors,
    SELECTED_RING_FALLBACK_HEX,
    GL_ICON_SIZE_STOPS,
    GL_ICON_SIZE_TOP,
    interpolateZoomStops,
    zoomStopsExpr,
    BRICKA_CENTER_ABOVE_COORD,
    BRICKA_IMG_PAD,
    BRICKA_IMG_S,
    BRICKA_SAT_MAX,
    BRICKA_SAT_R,
    BRICKA_TIER_STAR_R,
    COUNT_BADGE_CORNER_X,
    COUNT_BADGE_CORNER_Y,
    COUNT_BADGE_D,
    PHOTO_BRICKA_SCALE,
    brickaSatAt,
    brickaSatCenter,
    brickaTopAboveCoordPx,
    photoTipCover,
} from './v2MapBricka';

// "Har varit"-logiken delas av ALLA ytor (kartan, EventCard, SavedSection,
// stadssidorna) — en regression här dimmar/visar fel event överallt samtidigt.

const ev = (time: Date | null, hasSpecificTime?: boolean): LinkEvent =>
    ({ time, hasSpecificTime } as unknown as LinkEvent);

describe('isEventPast', () => {
    // Fast "nu": 2026-08-19 15:00 lokal tid (TZ låst till Europe/Stockholm).
    const now = new Date(2026, 7, 19, 15, 0).getTime();

    it('event utan tid alls är aldrig "varit"', () => {
        expect(isEventPast(ev(null), now)).toBe(false);
    });

    it('event med klockslag: "varit" först en timme efter start', () => {
        const startedNow = new Date(2026, 7, 19, 15, 0);
        const started59min = new Date(2026, 7, 19, 14, 1);
        const started60min = new Date(2026, 7, 19, 14, 0);
        expect(isEventPast(ev(startedNow), now)).toBe(false);
        expect(isEventPast(ev(started59min), now)).toBe(false);
        expect(isEventPast(ev(started60min), now)).toBe(true);
    });

    it(`event utan klockslag: "varit" först kl ${NO_TIME_PAST_HOUR} sin dag`, () => {
        const todayMidnight = new Date(2026, 7, 19, 0, 0);
        const before20 = new Date(2026, 7, 19, 19, 59, 59).getTime();
        const at20 = new Date(2026, 7, 19, 20, 0).getTime();
        expect(isEventPast(ev(todayMidnight, false), before20)).toBe(false);
        expect(isEventPast(ev(todayMidnight, false), at20)).toBe(true);
    });

    it('gårdagens tidlösa event är "varit", morgondagens inte', () => {
        expect(isEventPast(ev(new Date(2026, 7, 18, 0, 0), false), now)).toBe(true);
        expect(isEventPast(ev(new Date(2026, 7, 20, 0, 0), false), now)).toBe(false);
    });
});

describe('latestPastAt', () => {
    // Driver "allt har redan varit"-prompten på kartan: när slocknar det SISTA
    // eventet i vyn? Talet jämförs sedan mot klockan — går det fel visas
    // prompten över en karta som fortfarande har levande event (eller aldrig).
    const at = (h: number, m = 0) => new Date(2026, 7, 19, h, m);

    it('är sista eventets slutgräns (start + 1 h)', () => {
        expect(latestPastAt([ev(at(10)), ev(at(18)), ev(at(14))]))
            .toBe(at(18).getTime() + ONE_HOUR_MS);
    });

    it('event utan klockslag räknas till kl 20 sin dag', () => {
        expect(latestPastAt([ev(at(10)), ev(at(0), false)]))
            .toBe(new Date(2026, 7, 19, NO_TIME_PAST_HOUR).getTime());
    });

    it('tom lista och event helt utan tid passerar aldrig', () => {
        expect(latestPastAt([])).toBe(Infinity);
        expect(latestPastAt([ev(at(10)), ev(null)])).toBe(Infinity);
    });

    it('stämmer med isEventPast för alla i listan', () => {
        const list = [ev(at(10)), ev(at(18))];
        const last = latestPastAt(list);
        expect(list.every(e => isEventPast(e, last))).toBe(true);
        expect(list.every(e => isEventPast(e, last - 1))).toBe(false);
    });
});

describe('groupIsPast', () => {
    const now = new Date(2026, 7, 19, 15, 0).getTime();
    const past = ev(new Date(2026, 7, 19, 10, 0));
    const upcoming = ev(new Date(2026, 7, 19, 18, 0));

    it('dämpas först när ALLA event i gruppen har varit', () => {
        expect(groupIsPast([past, upcoming], now)).toBe(false);
        expect(groupIsPast([past, past], now)).toBe(true);
    });

    it('tom grupp är inte "varit"', () => {
        expect(groupIsPast([], now)).toBe(false);
    });
});

describe('groupStartsWithinHour', () => {
    const now = new Date(2026, 7, 19, 15, 0).getTime();

    it('framtida start inom en timme → true, redan startat → false', () => {
        expect(groupStartsWithinHour([ev(new Date(now + ONE_HOUR_MS))], now)).toBe(true);
        expect(groupStartsWithinHour([ev(new Date(now + ONE_HOUR_MS + 1))], now)).toBe(false);
        expect(groupStartsWithinHour([ev(new Date(now))], now)).toBe(false);
    });
});

describe('groupKeyOf', () => {
    it('4 decimaler (~11 m) — nära koordinater delar markör, längre bort inte', () => {
        expect(groupKeyOf(59.32930001, 18.06860002)).toBe(groupKeyOf(59.3293, 18.0686));
        expect(groupKeyOf(59.3293, 18.0686)).not.toBe(groupKeyOf(59.3294, 18.0686));
    });
});

describe('brickaBodyHex', () => {
    const linkEvent = (category: string): LinkEvent =>
        ({ category, url: 'https://example.com/e' } as unknown as LinkEvent);

    it('vanliga event får sin kategorifärg', () => {
        expect(brickaBodyHex(linkEvent('art'))).toBe('#f97316');
    });

    it('okänd kategori faller till "Övrigt"', () => {
        expect(brickaBodyHex(linkEvent('finns-inte'))).toBe('#94a3b8');
    });

    it('VADKUL-värdade event är smaragdgröna oavsett kategori', () => {
        const hosted = { userCreated: true, category: 'art' } as unknown as LinkEvent;
        expect(brickaBodyHex(hosted)).toBe(USER_EVENT_HEX);
    });

    it('TIPS (userCreated MED länk) räknas inte som värdat → kategorifärg', () => {
        const tip = { userCreated: true, url: 'https://example.com/e', category: 'art' } as unknown as LinkEvent;
        expect(brickaBodyHex(tip)).toBe('#f97316');
    });
});

describe('selectedMarkerColors (vald bricka, 30/9)', () => {
    it('ramen sveper från en mörkare till en ljusare nyans av färgen', () => {
        const c = selectedMarkerColors('#ff0000');
        expect(c.ringA).toBe('rgb(204,0,0)');
        expect(c.ringB).toBe('rgb(255,77,77)');
    });

    it('kroppen är brickans gradient på 50 % alfa (läggs över vitt/svart i CSS)', () => {
        expect(selectedMarkerColors('#ff0000').body).toContain('rgba(255,0,0,0.5)');
    });

    it('ingen kategorifärg → skiffer', () => {
        expect(selectedMarkerColors(null).body).toContain(
            selectedMarkerColors(SELECTED_RING_FALLBACK_HEX).body,
        );
    });
});

describe('GL_ICON_SIZE_STOPS (#204)', () => {
    it('interpolerar linjärt och är konstant utanför ändarna', () => {
        const stops = [[4, 0.78], [9, 0.9], [13, 0.98]] as const;
        expect(interpolateZoomStops(stops, 2)).toBe(0.78);
        expect(interpolateZoomStops(stops, 6.5)).toBeCloseTo(0.84);
        expect(interpolateZoomStops(stops, 11)).toBeCloseTo(0.94);
        expect(interpolateZoomStops(stops, 20)).toBe(0.98);
    });

    it('bygger samma uttryck som lagren hade förut', () => {
        expect(zoomStopsExpr(GL_ICON_SIZE_STOPS)).toEqual(['interpolate', ['linear'], ['zoom'], 4, 0.78, 9, 0.9, 13, GL_ICON_SIZE_TOP]);
    });
});

describe('bildcirklarna vid sidan (#383)', () => {
    // Allt i brickbildens px relativt koordinaten: x åt höger, up uppåt.
    const r = BRICKA_IMG_S / 2;
    const body = { x: 0, up: BRICKA_CENTER_ABOVE_COORD };
    const dist = (a: { x: number; up: number }, b: { x: number; up: number }) => Math.hypot(a.x - b.x, a.up - b.up);
    const sat = (i: number) => { const c = brickaSatCenter(i); return { x: c.dx, up: c.up }; };

    // Sedan #399 står cirkel 0 (nästa bild) till VÄNSTER: karusellen glider
    // vänster -> mitten -> höger.
    const left = () => sat(0);
    const right = () => sat(1);

    it('första cirkeln (nästa) står till vänster, den andra till höger, på samma höjd (#399)', () => {
        expect(BRICKA_SAT_MAX).toBe(2);
        expect(brickaSatCenter(0).dx).toBeLessThan(0);
        expect(brickaSatCenter(1).dx).toBe(-brickaSatCenter(0).dx);
        expect(brickaSatCenter(1).up).toBe(brickaSatCenter(0).up);
    });

    it('cirklarna går fria från kroppen, pillen, silverstjärnan och kategorimärket', () => {
        for (let i = 0; i < BRICKA_SAT_MAX; i++) {
            // Kroppen är i praktiken en cirkel med radie S/2.
            expect(dist(sat(i), body) - r - BRICKA_SAT_R).toBeGreaterThan(2);
        }
        // "+N"-pillen i övre högra hörnet (minsta mått, bakad ÷GL_ICON_SIZE_TOP).
        const d = COUNT_BADGE_D / GL_ICON_SIZE_TOP;
        const pillBottom = COUNT_BADGE_CORNER_Y - d / 2;
        expect(pillBottom - (right().up + BRICKA_SAT_R)).toBeGreaterThan(2);
        expect(COUNT_BADGE_CORNER_X + d / 2).toBeGreaterThan(right().x - BRICKA_SAT_R); // samma kolumn - höjden skiljer dem
        // Silverstjärnan vid vänstra axeln.
        const star = { x: -BRICKA_IMG_S * 0.42, up: BRICKA_CENTER_ABOVE_COORD + BRICKA_IMG_S * 0.42 };
        expect(dist(left(), star) - BRICKA_IMG_S * BRICKA_TIER_STAR_R - BRICKA_SAT_R).toBeGreaterThan(2);
        // Kategorimärket nere till vänster (radie S·0,2, 1,5 px vit kant).
        const mark = { x: -BRICKA_IMG_S * 0.36, up: BRICKA_CENTER_ABOVE_COORD - BRICKA_IMG_S * 0.36 };
        expect(dist(left(), mark) - BRICKA_IMG_S * 0.2 - 0.75 - BRICKA_SAT_R - 1.25).toBeGreaterThan(1);
    });

    it('linan till spetsen går utanför kroppens cirkel', () => {
        const tip = { x: 0, up: BRICKA_IMG_PAD };
        for (let i = 0; i < BRICKA_SAT_MAX; i++) {
            const a = sat(i);
            const len = dist(a, tip);
            // Avståndet från kroppens mitt till linjen genom cirkeln och spetsen.
            const cross = Math.abs((tip.x - a.x) * (body.up - a.up) - (tip.up - a.up) * (body.x - a.x)) / len;
            expect(cross).toBeGreaterThan(r);
        }
    });

    it('träffen räknas i brickans skala, cirkel för cirkel', () => {
        for (const zoom of [9, 13, 16]) {
            const scale = interpolateZoomStops(GL_ICON_SIZE_STOPS, zoom) * PHOTO_BRICKA_SCALE;
            for (let i = 0; i < BRICKA_SAT_MAX; i++) {
                const c = brickaSatCenter(i);
                // Skärmens y går nedåt: cirkeln står ovanför koordinaten.
                expect(brickaSatAt(c.dx * scale, -c.up * scale, scale, 2)).toBe(i);
                expect(brickaSatAt((c.dx + Math.sign(c.dx) * BRICKA_SAT_R) * scale, -c.up * scale, scale, 2)).toBe(i);
            }
            // Mitt i kroppen och under spetsen är ingen cirkel.
            expect(brickaSatAt(0, -BRICKA_CENTER_ABOVE_COORD * scale, scale, 2)).toBe(-1);
            expect(brickaSatAt(0, 10, scale, 2)).toBe(-1);
        }
    });

    it('bara så många cirklar som brickan har', () => {
        const c = brickaSatCenter(1);
        expect(brickaSatAt(c.dx, -c.up, 1, 1)).toBe(-1);
        expect(brickaSatAt(c.dx, -c.up, 1, 0)).toBe(-1);
        expect(brickaSatAt(c.dx, -c.up, 1, 5)).toBe(1);
    });
});

describe('brickans topp (#403, hoverbubblan ovanför)', () => {
    it('ligger ovanför kroppen och +N-pillen på alla zoomar', () => {
        for (const zoom of [6, 9, 11, 13, 16]) {
            const icon = interpolateZoomStops(GL_ICON_SIZE_STOPS, zoom);
            const bodyTop = (BRICKA_CENTER_ABOVE_COORD + BRICKA_IMG_S * Math.SQRT2 / 2) * icon;
            const pillTop = (COUNT_BADGE_CORNER_Y + COUNT_BADGE_D / GL_ICON_SIZE_TOP / 2) * icon;
            expect(brickaTopAboveCoordPx(zoom)).toBeGreaterThanOrEqual(bodyTop);
            expect(brickaTopAboveCoordPx(zoom)).toBeGreaterThanOrEqual(pillTop);
        }
    });

    it('bildbrickan är PHOTO_BRICKA_SCALE gånger högre, och cirklarna sticker inte upp över den', () => {
        for (const zoom of [9, 13, 16]) {
            const top = brickaTopAboveCoordPx(zoom, true);
            expect(top).toBeCloseTo(brickaTopAboveCoordPx(zoom) * PHOTO_BRICKA_SCALE, 6);
            const icon = interpolateZoomStops(GL_ICON_SIZE_STOPS, zoom) * PHOTO_BRICKA_SCALE;
            for (let i = 0; i < BRICKA_SAT_MAX; i++) {
                expect((brickaSatCenter(i).up + BRICKA_SAT_R) * icon).toBeLessThan(top);
            }
        }
    });
});

describe('bilden ner till spetsen (#407)', () => {
    const S = 40;
    it('bildrutan täcker kroppens cirkel och hela vägen ner till spetsen', () => {
        const c = photoTipCover(96, 96, S);
        expect(c.dx).toBe(-S / 2);
        expect(c.dx + c.dw).toBe(S / 2);
        expect(c.dy).toBe(-S / 2);
        // Spetsen ligger en halv diagonal under kroppens mitt.
        expect(c.dy + c.dh).toBeCloseTo(S * Math.SQRT2 / 2, 6);
    });

    it('bilden mittbeskärs till rutans proportion, aldrig utsträckt', () => {
        for (const [iw, ih] of [[96, 96], [200, 100], [100, 300]]) {
            const c = photoTipCover(iw, ih, S);
            expect(c.sw / c.sh).toBeCloseTo(c.dw / c.dh, 6);
            expect(c.sw).toBeLessThanOrEqual(iw);
            expect(c.sh).toBeLessThanOrEqual(ih);
            expect(c.sx).toBeCloseTo((iw - c.sw) / 2, 6);
            expect(c.sy).toBeCloseTo((ih - c.sh) / 2, 6);
        }
    });
});
