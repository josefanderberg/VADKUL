import { describe, expect, it } from 'vitest';
import { createExpression, latest, type StylePropertySpecification } from '@maplibre/maplibre-gl-style-spec';
import {
    categoryLabel, eventLabels, labelFeaturesFrom, truncateLabel, wishLabels, LABEL_MAX_CHARS,
    LABEL_BADGE_BOX, LABEL_BODY_BOX, LABEL_SAT_BOXES, LABEL_CAT_PLACEMENT, LABEL_TEXT_SIZE_STOPS, LABEL_TITLE_PLACEMENTS,
    boxesOverlap, labelSlotBox, labelTextBox, labelTimeLeft, labelTimeWithInfo, titleTextField, obstacleIconSizeExpr, selectedTitleAnchorOffsetsBySide, SELECTED_OBSTACLE_ICON_SIZE, obstacleBoxAt, obstacleIcon, titleAnchorOffsets, titleAnchorOffsetsBySide,
    badgeObstacleIconSizeExpr, plainTitleAnchorOffsets, photoPlacement, photoTitleAnchorOffsetsBySide, chipTimeImageId, CHIP_FREE_IMAGE, CHIP_NONE_IMAGE,
    labelHitSize, labelPlacementsFor, pickLabelHit, estimateLabelWidthPx, LABEL_MAX_WIDTH_EM,
    PHOTO_ANCHOR_PROP, photoLabelPlacements, stickyPhotoAnchors, type PhotoAnchorCandidate, straightTitleAnchorOffsetsBySide,
    LABEL_INFO_MAX_WIDTH_EM, labelMaxWidthExpr, labelInfoRow,
    type LabelAnchor, type LabelBox, type LabelHitCandidate,
} from './v2MapLabel';
import { BRICKA_SAT_MAX, BRICKA_SAT_R, DOM_BRICKA_BODY_PX, GL_ICON_SIZE_STOPS, PHOTO_BRICKA_SCALE, SELECTED_MARKER_SCALE, brickaSatCenter, interpolateZoomStops } from './v2MapBricka';

describe('truncateLabel', () => {
    it('lämnar korta titlar orörda', () => {
        expect(truncateLabel('Loppis i parken')).toBe('Loppis i parken');
    });

    it('lämnar exakt maxlängd orörd', () => {
        const s = 'a'.repeat(LABEL_MAX_CHARS);
        expect(truncateLabel(s)).toBe(s);
    });

    it('kapar långa titlar med …', () => {
        expect(truncateLabel('Allsång på slottsvallen med gäster')).toBe('Allsång på slottsv…');
        expect(Array.from(truncateLabel('x'.repeat(50))).length).toBe(LABEL_MAX_CHARS + 1);
    });

    it('klyver aldrig surrogatpar/emoji', () => {
        const s = '🎸'.repeat(LABEL_MAX_CHARS + 5);
        const out = truncateLabel(s);
        expect(out).toBe('🎸'.repeat(LABEL_MAX_CHARS) + '…');
    });

    it('trimmar blanksteg före ellipsen', () => {
        // Tecken 18 är ett mellanslag → "Titel …" vore fult.
        expect(truncateLabel('Sommarkväll i     Åhus hamn')).toBe('Sommarkväll i…');
    });
});

describe('categoryLabel', () => {
    it('slår upp kända kategorier', () => {
        expect(categoryLabel('music')).toBe('Musik');
    });

    it('faller tillbaka på Övrigt för okänd/saknad', () => {
        expect(categoryLabel('nonsense')).toBe('Övrigt');
        expect(categoryLabel(undefined)).toBe('Övrigt');
    });
});

describe('eventLabels', () => {
    it('kategori + kapad titel för eventet brickan visar', () => {
        expect(eventLabels('Yoga i det fria vid stranden', 'sport'))
            .toEqual({ labelCat: 'Sport', labelTitle: 'Yoga i det fria vi…', labelTime: '', labelSoon: false, labelChip: '', labelFree: false, labelRest: '', labelPrice: '' });
    });

    it('okänd kategori faller tillbaka på Övrigt', () => {
        expect(eventLabels('Kvällskonsert', undefined).labelCat).toBe('Övrigt');
    });

    it('är deterministisk: samma input två gånger ger identisk output', () => {
        expect(eventLabels('Marknad på torget i Alvesta', 'market'))
            .toEqual(eventLabels('Marknad på torget i Alvesta', 'market'));
    });
});

describe('labelTimeLeft (#270)', () => {
    const now = new Date(2026, 10, 22, 12, 0, 0).getTime();
    const om = (min: number, extra: object = {}) => labelTimeLeft({ time: new Date(now + min * 60_000), ...extra }, now);

    it('inom fem timmar: hela timmar, inte framhävt', () => {
        expect(om(299)).toEqual({ text: 'om 4 h', soon: false });
        expect(om(300)).toEqual({ text: 'om 5 h', soon: false });
        expect(om(121)).toEqual({ text: 'om 2 h', soon: false });
    });

    it('längre bort än fem timmar: ingen rad', () => {
        expect(om(301)).toBeNull();
        expect(om(24 * 60)).toBeNull();
    });

    it('inom två timmar: minuter i femsteg, framhävt', () => {
        expect(om(120)).toEqual({ text: 'om 2 h', soon: true });
        expect(om(119)).toEqual({ text: 'om 1 h 55', soon: true });
        expect(om(75)).toEqual({ text: 'om 1 h 15', soon: true });
        expect(om(60)).toEqual({ text: 'om 1 h', soon: true });
        expect(om(47)).toEqual({ text: 'om 45 min', soon: true });
        expect(om(5)).toEqual({ text: 'om 5 min', soon: true });
        expect(om(4)).toEqual({ text: 'nu', soon: true });
    });

    it('har börjat men inte "har varit" (start + 1 h): pågår', () => {
        expect(om(0)).toEqual({ text: 'pågår', soon: true });
        expect(om(-59)).toEqual({ text: 'pågår', soon: true });
        expect(om(-60)).toBeNull();
    });

    it('event utan klockslag eller utan tid får ingen rad', () => {
        expect(om(30, { hasSpecificTime: false })).toBeNull();
        expect(labelTimeLeft({ time: null }, now)).toBeNull();
        expect(labelTimeLeft({}, now)).toBeNull();
    });

    it('texten står still inom ett steg (signaturen ska inte fladdra)', () => {
        expect(om(49)).toEqual(om(45));
        expect(om(179)).toEqual(om(121));
    });

    it('eventLabels bär tidsraden', () => {
        expect(eventLabels('Kvällskonsert', 'music', om(47)))
            .toEqual({ labelCat: 'Musik', labelTitle: 'Kvällskonsert', labelTime: 'om 45 min', labelSoon: true, labelChip: '', labelFree: false, labelRest: '', labelPrice: '' });
    });

    it('titellagrens text-field: titeln och en egen rad bara när tiden finns', () => {
        const f = titleTextField();
        expect(f[0]).toBe('format');
        expect(f[1]).toEqual(['get', 'labelTitle']);
        expect(JSON.stringify(f[3])).toContain('\\n');
    });

    it('tidsradens chip och text står i linje med varandra (#414)', () => {
        const f = titleTextField();
        // Efter titeln och radbrytningen: tidschip, mellanrum, Gratis-chip och texten.
        for (const i of [6, 8, 10, 12]) {
            expect(f[i]).toMatchObject({ 'vertical-align': 'center' });
        }
        // Titeln står som förut (en rad, ingen linjering).
        expect(f[2]).toEqual({});
    });
});

describe('wishLabels', () => {
    it('markerar önskan på båda zoomnivåerna', () => {
        expect(wishLabels('Foodtruck-festival')).toEqual({ labelCat: 'Önskan', labelTitle: 'Önskas: Foodtruck-…', labelTime: '', labelSoon: false, labelChip: '', labelFree: false, labelRest: '', labelPrice: '' });
    });
});

describe('labelFeaturesFrom', () => {
    const feat = (key: string, past = false) => ({ properties: { key, past } });

    it('släpper bara igenom tända (op > 0.5), ej passerade', () => {
        const lit = new Map([['a', 1], ['b', 0.3], ['c', 1], ['d', 0.51]]);
        const out = labelFeaturesFrom([feat('a'), feat('b'), feat('c', true), feat('d'), feat('e')], lit);
        expect(out.map(f => f.properties.key)).toEqual(['a', 'd']);
    });

    it('tom lit-map ger tom spegel', () => {
        expect(labelFeaturesFrom([feat('a')], new Map())).toEqual([]);
    });
});

// ── Etikettplaceringen mot brickornas krockytor (#204) ──────────────────────
// MapLibre placerar titeln i första fria läge. Krocklagren lägger en ruta över
// varje tänd brickas kropp (och +N-pill), så ett läge som skär den EGNA
// brickans ruta skulle aldrig kunna väljas - och ett läge långt ifrån brickan
// ser inte ut att höra till den. Testerna räknar som MapLibre (labelTextBox)
// över hela zoomskalan och för korta som kapade (18 tecken) titlar.
describe('etikettlägena mot den egna brickan (#204)', () => {
    const ZOOMS = [3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 18];
    const WIDTHS = [24, 60, 130]; // "Mat" … en kapad titel i fet 13,5 px
    const at = (zoom: number) => ({
        icon: interpolateZoomStops(GL_ICON_SIZE_STOPS, zoom),
        text: interpolateZoomStops(LABEL_TEXT_SIZE_STOPS, zoom),
    });
    // Avstånd mellan två rutor (0 om de möts).
    const gap = (a: LabelBox, b: LabelBox) => Math.hypot(
        Math.max(0, a.x0 - b.x1, b.x0 - a.x1),
        Math.max(0, a.y0 - b.y1, b.y0 - a.y1),
    );
    const unpadded = (b: LabelBox): LabelBox => ({ x0: b.x0 + 2, y0: b.y0 + 2, x1: b.x1 - 2, y1: b.y1 - 2 });

    it('inget titelläge krockar med den egna brickans kropp, på någon zoom', () => {
        for (const zoom of ZOOMS) {
            const { icon, text } = at(zoom);
            const body = obstacleBoxAt(LABEL_BODY_BOX, icon);
            for (const [anchor, offset] of LABEL_TITLE_PLACEMENTS) {
                for (const w of WIDTHS) {
                    const box = labelTextBox(anchor, offset, text, w);
                    expect(boxesOverlap(box, body), `${anchor} z${zoom} w${w}`).toBe(false);
                }
            }
        }
    });

    it('inte heller med tidsraden under titeln (två rader, #270)', () => {
        for (const zoom of ZOOMS) {
            const { icon, text } = at(zoom);
            const body = obstacleBoxAt(LABEL_BODY_BOX, icon);
            for (const [anchor, offset] of LABEL_TITLE_PLACEMENTS) {
                for (const w of WIDTHS) {
                    const box = labelTextBox(anchor, offset, text, w, 2);
                    expect(boxesOverlap(box, body), `${anchor} z${zoom} w${w}`).toBe(false);
                }
            }
        }
    });

    it('kategorireserven krockar inte heller med sin egen bricka', () => {
        for (const zoom of ZOOMS) {
            const { icon, text } = at(zoom);
            const box = labelTextBox(LABEL_CAT_PLACEMENT[0], LABEL_CAT_PLACEMENT[1], text, 30);
            expect(boxesOverlap(box, obstacleBoxAt(LABEL_BODY_BOX, icon))).toBe(false);
        }
    });

    it('varje läge sitter tätt intill brickan (högst 14 px luft)', () => {
        for (const zoom of ZOOMS) {
            const { icon, text } = at(zoom);
            const body = obstacleBoxAt(LABEL_BODY_BOX, icon);
            for (const [anchor, offset] of LABEL_TITLE_PLACEMENTS) {
                const box = unpadded(labelTextBox(anchor, offset, text, 60));
                expect(gap(box, body), `${anchor} z${zoom}`).toBeLessThanOrEqual(14);
            }
        }
    });

    it('en grupps +N-pill lämnar under, båda sidorna och snett över till vänster fria', () => {
        const free: LabelAnchor[] = ['top', 'left', 'right', 'top-left', 'top-right', 'bottom-right'];
        for (const zoom of ZOOMS) {
            const { icon, text } = at(zoom);
            const badge = obstacleBoxAt(LABEL_BADGE_BOX, icon);
            for (const [anchor, offset] of LABEL_TITLE_PLACEMENTS) {
                if (!free.includes(anchor)) continue;
                for (const w of WIDTHS) {
                    expect(boxesOverlap(labelTextBox(anchor, offset, text, w), badge), `${anchor} z${zoom} w${w}`).toBe(false);
                }
            }
        }
    });

    it('rakt över en grupp täcks av pillen, så det läget hoppas över där', () => {
        const { icon, text } = at(13);
        const over = LABEL_TITLE_PLACEMENTS.find(([a]) => a === 'bottom')!;
        expect(boxesOverlap(labelTextBox('bottom', over[1], text, 60), obstacleBoxAt(LABEL_BADGE_BOX, icon))).toBe(true);
    });

    it('spärren under spetsen ligger inuti kategorins plats och fri från brickan', () => {
        const slot = labelSlotBox();
        for (const zoom of ZOOMS) {
            const { icon, text } = at(zoom);
            const cat = labelTextBox(LABEL_CAT_PLACEMENT[0], LABEL_CAT_PLACEMENT[1], text, 24);
            expect(cat.x0 <= slot.x0 && cat.x1 >= slot.x1 && cat.y0 <= slot.y0 && cat.y1 >= slot.y1, `z${zoom}`).toBe(true);
            expect(boxesOverlap(slot, obstacleBoxAt(LABEL_BODY_BOX, icon))).toBe(false);
        }
    });

    it('under brickan provas först, och varje ankare finns en gång', () => {
        expect(LABEL_TITLE_PLACEMENTS[0][0]).toBe('top');
        const anchors = LABEL_TITLE_PLACEMENTS.map(([a]) => a);
        expect(new Set(anchors).size).toBe(anchors.length);
        expect(anchors).toHaveLength(8);
    });

    it('titleAnchorOffsets ger MapLibres platta lista', () => {
        const [lit, values] = titleAnchorOffsets();
        expect(lit).toBe('literal');
        expect(values.slice(0, 4)).toEqual(['top', [0, 0.35], 'left', [2.4, -2.5]]);
        expect(values).toHaveLength(LABEL_TITLE_PLACEMENTS.length * 2);
    });

    it('titleAnchorOffsetsBySide (#262): mitten som förut, kanterna inåt först', () => {
        const uttryck = titleAnchorOffsetsBySide() as [string, unknown, number, ['literal', unknown[]], number, ['literal', unknown[]], ['literal', unknown[]]];
        expect(uttryck[0]).toBe('match');
        const [, , , vänster, , höger, mitten] = uttryck;
        expect(mitten).toEqual(titleAnchorOffsets());
        expect(vänster[1].slice(0, 2)).toEqual(['top-left', [-0.5, 0.35]]);
        expect(höger[1].slice(0, 2)).toEqual(['top-right', [0.5, 0.35]]);
        for (const gren of [vänster, höger, mitten]) expect(gren[1]).toHaveLength(LABEL_TITLE_PLACEMENTS.length * 2);
    });
});

describe('den valda brickan är dubbelt så stor (#270)', () => {
    it('titeln står bara under spetsen, i varje sidas ordning', () => {
        const [, , , vänster, , höger, mitten] = selectedTitleAnchorOffsetsBySide() as unknown[];
        const ankare = (v: unknown) => ((v as [string, unknown[]])[1]).filter(x => typeof x === 'string');
        expect(ankare(mitten)).toEqual(['top', 'top-left', 'top-right']);
        expect(ankare(vänster)).toEqual(['top-left', 'top', 'top-right']);
        expect(ankare(höger)).toEqual(['top-right', 'top', 'top-left']);
    });

    it('krockrutan täcker den förstorade kroppen men inte titeln under', () => {
        const body = obstacleBoxAt(LABEL_BODY_BOX, SELECTED_OBSTACLE_ICON_SIZE);
        expect(body.x1 - body.x0).toBeGreaterThanOrEqual(SELECTED_MARKER_SCALE * DOM_BRICKA_BODY_PX);
        for (const anchor of ['top', 'top-left', 'top-right'] as const) {
            const [, offset] = LABEL_TITLE_PLACEMENTS.find(([a]) => a === anchor)!;
            for (const text of [11, 12.5, 13.5]) {
                expect(boxesOverlap(labelTextBox(anchor, offset, text, 130, 2), body), `${anchor} ${text}`).toBe(false);
            }
        }
    });

    it('krocklagrets icon-size: zoomstegen, den valda fast och bildbrickan större (#383)', () => {
        const e = obstacleIconSizeExpr();
        expect(e.slice(0, 3)).toEqual(['interpolate', ['linear'], ['zoom']]);
        expect(e[3]).toBe(GL_ICON_SIZE_STOPS[0][0]);
        const steg = e[4] as unknown[];
        expect(steg[0]).toBe('case');
        expect(steg[2]).toBe(SELECTED_OBSTACLE_ICON_SIZE);
        expect(steg[3]).toEqual(['boolean', ['get', 'big'], false]);
        expect(steg[4]).toBeCloseTo(GL_ICON_SIZE_STOPS[0][1] * PHOTO_BRICKA_SCALE);
        expect(steg[5]).toBe(GL_ICON_SIZE_STOPS[0][1]);
    });
});

describe('bildbrickan har en egen storlek (#383)', () => {
    const ZOOMS = [9, 11, 13, 14, 16, 18];

    it('är lika stor på skärmen som den valda symbolbrickan, men mindre än den valda med bild (#404)', async () => {
        // Josef 9/12: "De kan vara lika stora som när den är vald fast det är en
        // symbol. men när den är vald så är den så stor som när det är vald och med bild."
        const top = GL_ICON_SIZE_STOPS[GL_ICON_SIZE_STOPS.length - 1][1];
        expect(PHOTO_BRICKA_SCALE).toBeGreaterThan(SELECTED_MARKER_SCALE);
        expect(PHOTO_BRICKA_SCALE * top).toBeCloseTo(SELECTED_OBSTACLE_ICON_SIZE, 6);
        expect(SELECTED_OBSTACLE_ICON_SIZE).toBeCloseTo(SELECTED_MARKER_SCALE * DOM_BRICKA_BODY_PX / 40, 6);
        const { PHOTO_GROW } = await import('./v2MapSelectedInfo');
        expect(PHOTO_BRICKA_SCALE * top).toBeLessThan(SELECTED_OBSTACLE_ICON_SIZE * PHOTO_GROW);
    });

    it('titeln har egna uppskalade lägen och krockar inte med den större kroppen', () => {
        const uttryck = plainTitleAnchorOffsets();
        expect(uttryck[0]).toBe('case');
        expect(uttryck[1]).toEqual(['boolean', ['get', 'big'], false]);
        expect(uttryck[2]).toEqual(photoTitleAnchorOffsetsBySide());
        expect(uttryck[4]).toEqual(straightTitleAnchorOffsetsBySide());
        expect(uttryck[5]).toEqual(titleAnchorOffsetsBySide());
        for (const zoom of ZOOMS) {
            const icon = interpolateZoomStops(GL_ICON_SIZE_STOPS, zoom) * PHOTO_BRICKA_SCALE;
            const text = interpolateZoomStops(LABEL_TEXT_SIZE_STOPS, zoom);
            const body = obstacleBoxAt(LABEL_BODY_BOX, icon);
            // Alla åtta lägen, flyttade ut efter den större kroppen.
            for (const [anchor, offset] of LABEL_TITLE_PLACEMENTS.map(photoPlacement)) {
                for (const w of [24, 60, 130]) {
                    expect(boxesOverlap(labelTextBox(anchor, offset, text, w, 2), body), `${anchor} z${zoom} w${w}`).toBe(false);
                }
            }
        }
    });

    it('pillens krockruta växer med bildbrickan', () => {
        const e = badgeObstacleIconSizeExpr();
        expect(e.slice(0, 3)).toEqual(['interpolate', ['linear'], ['zoom']]);
        const steg = e[4] as unknown[];
        expect(steg[1]).toEqual(['boolean', ['get', 'big'], false]);
        expect(steg[2]).toBeCloseTo(GL_ICON_SIZE_STOPS[0][1] * PHOTO_BRICKA_SCALE);
        expect(steg[3]).toBe(GL_ICON_SIZE_STOPS[0][1]);
    });
});

describe('bildcirklarnas krockrutor (#383)', () => {
    it('en ruta per cirkel som täcker den, och ingen krockar med kroppen eller pillen', () => {
        expect(LABEL_SAT_BOXES).toHaveLength(BRICKA_SAT_MAX);
        LABEL_SAT_BOXES.forEach((box, i) => {
            const c = brickaSatCenter(i);
            expect(box.x0).toBeLessThanOrEqual(c.dx - BRICKA_SAT_R);
            expect(box.x1).toBeGreaterThanOrEqual(c.dx + BRICKA_SAT_R);
            expect(box.y0).toBeLessThanOrEqual(-(c.up + BRICKA_SAT_R));
            expect(box.y1).toBeGreaterThanOrEqual(-(c.up - BRICKA_SAT_R));
            expect(boxesOverlap(box, LABEL_BODY_BOX)).toBe(false);
            expect(boxesOverlap(box, LABEL_BADGE_BOX)).toBe(false);
        });
    });

    it('titeln under spetsen går fri från cirklarna, på alla zoomar', () => {
        for (const zoom of [9, 11, 13, 14, 16, 18]) {
            const icon = interpolateZoomStops(GL_ICON_SIZE_STOPS, zoom) * PHOTO_BRICKA_SCALE;
            const text = interpolateZoomStops(LABEL_TEXT_SIZE_STOPS, zoom);
            const under = LABEL_TITLE_PLACEMENTS.map(photoPlacement).find(([a]) => a === 'top')!;
            for (const box of LABEL_SAT_BOXES) {
                for (const w of [24, 60, 130]) {
                    expect(boxesOverlap(labelTextBox(under[0], under[1], text, w, 2), obstacleBoxAt(box, icon)), `z${zoom} w${w}`).toBe(false);
                }
            }
        }
    });
});

describe('obstacleIcon', () => {
    it('bilden täcker hela rutan och har heltalsmått', () => {
        for (const box of [LABEL_BODY_BOX, LABEL_BADGE_BOX]) {
            const { width, height, offset } = obstacleIcon(box);
            expect(Number.isInteger(width) && Number.isInteger(height)).toBe(true);
            expect(offset).toEqual([box.x0, box.y0]);
            expect(offset[0] + width).toBeGreaterThanOrEqual(box.x1);
            expect(offset[1] + height).toBeGreaterThanOrEqual(box.y1);
        }
    });

    it('kroppens ruta slutar vid spetsen, ovanför koordinaten', () => {
        const b = obstacleBoxAt(LABEL_BODY_BOX, 1);
        expect(b.y1).toBeLessThan(0);
        expect(b.x0).toBe(-b.x1);
    });
});

describe('labelTimeWithInfo (#377)', () => {
    const now = new Date(2026, 11, 8, 12, 0).getTime();
    const om = (min: number, extra: object = {}) => labelTimeWithInfo({ time: new Date(now + min * 60_000), ...extra }, now);

    it('lägger arrangör och pris efter tiden när eventet börjar inom två timmar', () => {
        expect(om(45, { hostName: 'Palladium', price: '420' })).toEqual({ text: 'om 45 min · Palladium · 420 kr', soon: true, chip: 'om 45 min', free: false, rest: 'Palladium · 420 kr', price: '420 kr' });
        // Gratis blir ett eget chip och står därför inte i resten.
        expect(om(-10, { hostName: 'PRO', price: 'Fri entré' })).toEqual({ text: 'pågår · PRO · Gratis', soon: true, chip: 'pågår', free: true, rest: 'PRO', price: '' });
    });

    it('låter delar som saknas falla bort', () => {
        expect(om(45)).toEqual({ text: 'om 45 min', soon: true, chip: 'om 45 min', free: false, rest: '', price: '' });
        expect(om(45, { hostName: '  ', price: 0 })).toEqual({ text: 'om 45 min · Gratis', soon: true, chip: 'om 45 min', free: true, rest: '', price: '' });
    });

    it('rör inte raden längre bort än två timmar, och ger ingen rad utan klockslag', () => {
        expect(om(200, { hostName: 'Palladium', price: '420' })).toEqual({ text: 'om 3 h', soon: false });
        expect(om(600, { hostName: 'Palladium' })).toBeNull();
        expect(om(45, { hasSpecificTime: false, hostName: 'Palladium' })).toBeNull();
    });

    it('kapar ett långt arrangörsnamn som en titel', () => {
        const out = om(45, { hostName: 'Föreningen för mycket långa arrangörsnamn i Småland' });
        expect(out?.text.endsWith('…')).toBe(true);
    });
});

describe('labelTimeWithInfo för populära på andra dagar (#389)', () => {
    const now = new Date(2026, 11, 8, 12, 0).getTime();
    const tomorrow = new Date(2026, 11, 9, 19, 0);

    it('ger klockslaget som chip och arrangör · pris, inte varm', () => {
        expect(labelTimeWithInfo({ time: tomorrow, pop: true, hostName: 'Palladium', price: '420' }, now, true))
            .toEqual({ text: '19:00 · Palladium · 420 kr', soon: false, chip: '19:00', free: false, rest: 'Palladium · 420 kr', price: '420 kr' });
        expect(labelTimeWithInfo({ time: tomorrow, pop: true, hostName: 'PRO', price: 'Gratis' }, now, true))
            .toEqual({ text: '19:00 · PRO · Gratis', soon: false, chip: '19:00', free: true, rest: 'PRO', price: '' });
    });

    it('utan klockslag står bara arrangör · pris, och utan något ingen rad', () => {
        expect(labelTimeWithInfo({ time: tomorrow, hasSpecificTime: false, pop: true, hostName: 'PRO' }, now, true))
            .toEqual({ text: 'PRO', soon: false, chip: '', free: false, rest: 'PRO', price: '' });
        expect(labelTimeWithInfo({ time: tomorrow, hasSpecificTime: false, pop: true }, now, true)).toBeNull();
    });

    it('rör varken idag, vanliga event eller snart-raden', () => {
        expect(labelTimeWithInfo({ time: tomorrow, pop: true, hostName: 'PRO' }, now)).toBeNull();
        expect(labelTimeWithInfo({ time: tomorrow, hostName: 'PRO' }, now, true)).toBeNull();
        const soon = labelTimeWithInfo({ time: new Date(now + 45 * 60_000), pop: true, hostName: 'PRO' }, now, true);
        expect(soon).toMatchObject({ chip: 'om 45 min', soon: true });
    });
});

describe('labelTimeWithInfo för de bästa i bild på andra dagar (#393)', () => {
    const now = new Date(2026, 11, 8, 12, 0).getTime();
    const tomorrow = new Date(2026, 11, 9, 15, 30);

    it('ett valt event får samma rad som de populära', () => {
        expect(labelTimeWithInfo({ id: 'julbord', time: tomorrow, hostName: "Knock 'em Down" }, now, new Set(['julbord'])))
            .toEqual({ text: "15:30 · Knock 'em Down", soon: false, chip: '15:30', free: false, rest: "Knock 'em Down", price: '' });
    });

    it('utanför mängden ingen rad, de populära alltid', () => {
        expect(labelTimeWithInfo({ id: 'annat', time: tomorrow, hostName: 'PRO' }, now, new Set(['julbord']))).toBeNull();
        expect(labelTimeWithInfo({ id: 'p', time: tomorrow, pop: true, hostName: 'PRO' }, now, new Set()))
            .toMatchObject({ chip: '15:30', soon: false });
    });
});

describe('labelTimeWithInfo idag (#449)', () => {
    const now = new Date(2026, 11, 11, 12, 0).getTime();
    const idag = (h: number, m = 0) => new Date(2026, 11, 11, h, m);
    const open = new Set(['julbord', 'snart', 'om3']);

    it('senare idag får de valda och de populära klockslaget och priset', () => {
        expect(labelTimeWithInfo({ id: 'julbord', time: idag(19), hostName: 'Palladium', price: '420' }, now, open))
            .toEqual({ text: '19:00 · Palladium · 420 kr', soon: false, chip: '19:00', free: false, rest: 'Palladium · 420 kr', price: '420 kr' });
        expect(labelTimeWithInfo({ id: 'p', time: idag(20), pop: true, price: 'Gratis' }, now, open))
            .toMatchObject({ chip: '20:00', free: true, soon: false });
    });

    it('2-5 h bort blir klockslaget i stället för "om 3 h"', () => {
        expect(labelTimeWithInfo({ id: 'om3', time: idag(15), price: '100' }, now, open))
            .toMatchObject({ chip: '15:00', soon: false, price: '100 kr' });
        expect(labelTimeWithInfo({ id: 'annat', time: idag(15) }, now, open)).toEqual({ text: 'om 3 h', soon: false });
    });

    it('det som börjar snart har kvar sin relativa tid', () => {
        expect(labelTimeWithInfo({ id: 'snart', time: idag(12, 45), price: '100' }, now, open))
            .toMatchObject({ chip: 'om 45 min', soon: true });
    });
});

describe('bildbrickornas chips (#383)', () => {
    it('eventLabels bär chipfälten från labelTimeWithInfo', () => {
        const now = new Date(2026, 11, 8, 12, 0).getTime();
        const t = labelTimeWithInfo({ time: new Date(now + 15 * 60_000), hostName: 'PRO', price: 'Gratis' }, now);
        expect(eventLabels('Loppis', 'market', t)).toMatchObject({ labelChip: 'om 15 min', labelFree: true, labelRest: 'PRO' });
    });

    it('chipen är bilder i titellagrets text', () => {
        const f = JSON.stringify(titleTextField());
        expect(f).toContain('"image"');
        expect(f).toContain(CHIP_FREE_IMAGE);
        // Brickor utan bild får platshållaren - en bild måste alltid anges.
        expect(f).toContain(CHIP_NONE_IMAGE);
        expect(chipTimeImageId('om 15 min')).toBe('chip:t:om 15 min');
        expect(f).toContain('chip:t:');
    });

    it('bildbrickans titel: sidorna och över flyttade ut efter den större kroppen', () => {
        expect(photoPlacement(['top', [0, 0.35]])).toEqual(['top', [0, 0.35]]);
        expect(photoPlacement(['top-left', [-0.5, 0.35]])).toEqual(['top-left', [-0.5, 0.35]]);
        const [, [lx, ly]] = photoPlacement(['left', [2.4, -2.5]]);
        expect(lx).toBeCloseTo(2.4 * PHOTO_BRICKA_SCALE);
        expect(ly).toBeCloseTo(-2.5 * PHOTO_BRICKA_SCALE);
        const [, [bx, by]] = photoPlacement(['bottom', [0, -5.3]]);
        expect(bx).toBe(0);
        expect(by).toBeCloseTo(-5.3 * PHOTO_BRICKA_SCALE);
    });

    it('bildbrickans titel står bara rakt under, över eller vid sidan, med det klistriga läget först (#406)', () => {
        const expr = photoTitleAnchorOffsetsBySide() as unknown[];
        expect(expr.slice(0, 2)).toEqual(['match', ['coalesce', ['get', PHOTO_ANCHOR_PROP], '']]);
        const anchorsOf = (lit: ['literal', unknown[]]) => lit[1].filter(v => typeof v === 'string');
        const raka = ['top', 'left', 'right', 'bottom'];
        // Utan klistrigt läge: sidans ordning, bara de fyra raka.
        const utan = expr[expr.length - 1] as unknown[];
        for (const lit of [utan[3], utan[5], utan[6]] as ['literal', unknown[]][]) {
            expect([...anchorsOf(lit)].sort()).toEqual([...raka].sort());
        }
        expect(anchorsOf(utan[6] as ['literal', unknown[]])).toEqual(['top', 'left', 'right', 'bottom']);
        // Med klistrigt läge står det först på alla sidor.
        for (const a of raka) {
            const i = expr.indexOf(a);
            const perSida = expr[i + 1] as unknown[];
            for (const lit of [perSida[3], perSida[5], perSida[6]] as ['literal', unknown[]][]) {
                expect(anchorsOf(lit)[0]).toBe(a);
                expect(anchorsOf(lit)).toHaveLength(4);
            }
        }
        expect(photoLabelPlacements(0, 'bottom').map(([a]) => a)).toEqual(['bottom', 'top', 'left', 'right']);
        expect(photoLabelPlacements(1).map(([a]) => a)).toEqual(['left', 'top', 'bottom', 'right']);
    });
});

describe('tryck på texten (#401)', () => {
    const textPx = 12.5;
    const title = eventLabels('Julmarknad på torget', 'market', null);
    const withTime = eventLabels('Luciakonsert', 'music', { text: 'om 45 min', soon: true });
    const cand = (key: string, dx: number, dy: number, props = title, side = 0, big = false): LabelHitCandidate => ({
        key, dx, dy, ...labelHitSize({ ...props, big }, textPx), placements: labelPlacementsFor(side, big),
    });

    it('träffar titeln rakt under brickan, men inte långt bredvid', () => {
        expect(pickLabelHit([cand('a', 0, 12)], textPx)).toBe('a');
        expect(pickLabelHit([cand('a', 40, 10)], textPx)).toBe('a');
        expect(pickLabelHit([cand('a', 400, 10)], textPx)).toBeUndefined();
        expect(pickLabelHit([cand('a', 0, 200)], textPx)).toBeUndefined();
    });

    it('tidsraden under titeln hör till samma bricka', () => {
        const { lines } = labelHitSize(withTime, textPx);
        expect(lines).toBe(2);
        expect(pickLabelHit([cand('a', 0, 28, withTime)], textPx)).toBe('a');
        expect(pickLabelHit([cand('a', 0, 28, title)], textPx)).toBeUndefined();
    });

    it('det tidigaste läget vinner: titeln under A slår B:s läge ovanför', () => {
        // B står 40 px under A - B:s "ovanför"-läge täcker samma ruta som A:s "under".
        const tryck = { x: 0, y: 14 };
        const a = cand('a', tryck.x, tryck.y);
        const b = cand('b', tryck.x, tryck.y - 40);
        expect(pickLabelHit([b, a], textPx)).toBe('a');
    });

    it('bildbrickans lägen vid sidan flyttas ut med den större kroppen', () => {
        const right = labelPlacementsFor(1, false)[0];
        const rightBig = labelPlacementsFor(1, true)[0];
        expect(right[0]).toBe('top-left');
        // Bildbrickan står aldrig snett (#406): första raka läget på sidan.
        expect(rightBig).toEqual(photoPlacement(LABEL_TITLE_PLACEMENTS.find(([a]) => a === 'left')!));
        expect(labelPlacementsFor(1, true, 'bottom')[0][0]).toBe('bottom');
        const side = labelPlacementsFor(0, true).find(([a]) => a === 'left')!;
        expect(side[1][0]).toBeCloseTo(LABEL_TITLE_PLACEMENTS.find(([a]) => a === 'left')![1][0] * PHOTO_BRICKA_SCALE);
    });

    it('bredden följer texten och taket text-max-width', () => {
        expect(labelHitSize(title, textPx).widthPx).toBeCloseTo(estimateLabelWidthPx(title.labelTitle, textPx));
        const long = eventLabels('x'.repeat(200), 'music', null);
        expect(labelHitSize({ ...long, labelTitle: 'x'.repeat(200) }, textPx).widthPx).toBe(LABEL_MAX_WIDTH_EM * textPx);
    });
});

describe('bildtexternas klistriga lägen (#406)', () => {
    const textPx = 12.5;
    const c = (key: string, x: number, y: number, prio = 1, side = 0): PhotoAnchorCandidate => ({ key, x, y, widthPx: 100, lines: 2, side, prio });

    it('fritt: första raka läget, under brickan', () => {
        expect(stickyPhotoAnchors([c('a', 500, 500)], [], new Map(), textPx).get('a')).toBe('top');
    });

    it('står kvar på sitt förra läge så länge det är fritt', () => {
        expect(stickyPhotoAnchors([c('a', 500, 500)], [], new Map([['a', 'left']]), textPx).get('a')).toBe('left');
    });

    it('byter bara när det förra läget blivit blockerat, och aldrig till ett snett', () => {
        const under = { x0: 380, x1: 620, y0: 500, y1: 560 };
        const val = stickyPhotoAnchors([c('a', 500, 500)], [under], new Map([['a', 'top']]), textPx).get('a');
        expect(val).not.toBe('top');
        expect(['left', 'right', 'bottom']).toContain(val);
    });

    it('den högre prioriteten väljer först, nästa viker undan dess text', () => {
        const res = stickyPhotoAnchors([c('b', 500, 470, 1), c('a', 500, 400, 5)], [], new Map(), textPx);
        expect(res.get('a')).toBe('top');
        expect(res.get('b')).not.toBe('bottom');
    });

    it('ryms inget behålls det förra läget', () => {
        const allt = { x0: 0, x1: 2000, y0: 0, y1: 2000 };
        expect(stickyPhotoAnchors([c('a', 500, 500)], [allt], new Map([['a', 'right']]), textPx).get('a')).toBe('right');
        expect(stickyPhotoAnchors([c('a', 500, 500)], [allt], new Map(), textPx).get('a')).toBe('top');
    });
});

describe('texter med tid och info står aldrig snett (#415)', () => {
    it('features med labelChip får bara de fyra raka lägena, i sidans ordning', () => {
        const uttryck = plainTitleAnchorOffsets();
        expect(uttryck[3]).toEqual(['!=', ['coalesce', ['get', 'labelChip'], ''], '']);
        const raka = straightTitleAnchorOffsetsBySide() as unknown[];
        const anchorsOf = (lit: ['literal', unknown[]]) => lit[1].filter(v => typeof v === 'string');
        for (const lit of [raka[3], raka[5], raka[6]] as ['literal', unknown[]][]) {
            expect([...anchorsOf(lit)].sort()).toEqual(['bottom', 'left', 'right', 'top']);
        }
        // Vanliga lägen, inte bildbrickans uppskalade.
        const mitten = raka[6] as ['literal', unknown[]];
        expect(mitten[1][1]).toEqual(LABEL_TITLE_PLACEMENTS[0][1]);
    });

    it('trycket på texten prövar samma raka lägen', () => {
        expect(labelPlacementsFor(1, false, null, true).map(([a]) => a)).toEqual(['left', 'top', 'bottom', 'right']);
        expect(labelPlacementsFor(1, false, null, false)[0][0]).toBe('top-left');
    });
});

describe('inforaden bryts inte (#419)', () => {
    const textPx = 12.5;
    it('texter med info får 24 em, övriga 12', () => {
        expect(labelMaxWidthExpr()).toEqual(['case', ['!=', ['coalesce', ['get', 'labelChip'], ''], ''], LABEL_INFO_MAX_WIDTH_EM, LABEL_MAX_WIDTH_EM]);
        expect(LABEL_INFO_MAX_WIDTH_EM).toBe(24);
    });

    it('en typisk inforad med kapad arrangör och pris ryms på en rad', () => {
        const info = eventLabels('Luciakonsert', 'music', { text: 'om 1 h 15 · Kulturhuset Spira Jönk… · 1 250 kr', soon: true, chip: 'om 1 h 15', rest: 'Kulturhuset Spira Jönk… · 1 250 kr' });
        const rad = estimateLabelWidthPx(info.labelTime, textPx * 0.85);
        expect(rad).toBeLessThan(LABEL_INFO_MAX_WIDTH_EM * textPx);
        expect(rad).toBeGreaterThan(LABEL_MAX_WIDTH_EM * textPx);
        expect(labelHitSize({ ...info }, textPx).lines).toBe(2);
    });
});

describe('chipen på alla brickor, inte bara bildbrickorna (#425)', () => {
    const now = new Date(2026, 11, 9, 12, 0).getTime();
    const om = (min: number, extra: object = {}) => eventLabels('Loppis', 'market',
        labelTimeWithInfo({ time: new Date(now + min * 60_000), ...extra }, now));

    // Titellagrets text-field som MapLibre tolkar den: delarna i ordning,
    // med text eller bildnamn. Platshållaren (chip:none) räknas inte.
    const text = createExpression(titleTextField(), 'text-field',
        latest.layout_symbol['text-field'] as unknown as StylePropertySpecification);
    type Section = { text: string; image: { name: string } | null };
    const delar = (props: object): string[] => {
        if (text.result !== 'success') throw new Error('text-field tolkas inte');
        const f = text.value.evaluate({ zoom: 14 }, { type: 1, properties: props } as never) as { sections: Section[] };
        return f.sections
            .map(s => s.image ? `[${s.image.name}]` : s.text)
            .filter(d => d !== '' && d !== `[${CHIP_NONE_IMAGE}]`);
    };

    it('text-fältet tolkas av MapLibre', () => {
        expect(text.result).toBe('success');
    });

    it('brickor utan bild: tiden som chip, Gratis som chip och ingen arrangör', () => {
        const p = om(-10, { hostName: 'PRO', price: 'Gratis' });
        expect(delar(p)).toEqual(['Loppis', '\n', '[chip:t:pågår]', ' ', `[${CHIP_FREE_IMAGE}]`]);
        expect(labelInfoRow(p)).toEqual({ chip: 'pågår', free: true, text: '' });
    });

    it('brickor utan bild: ett pris som inte är gratis står kvar efter chipet', () => {
        const p = om(45, { hostName: 'Palladium', price: '420' });
        expect(delar(p)).toEqual(['Loppis', '\n', '[chip:t:om 45 min]', ' 420 kr']);
        expect(labelInfoRow(p)).toEqual({ chip: 'om 45 min', free: false, text: '420 kr' });
    });

    it('bildbrickor har kvar arrangör · pris efter chipen', () => {
        const p = { ...om(45, { hostName: 'Palladium', price: '420' }), big: true };
        expect(delar(p)).toEqual(['Loppis', '\n', '[chip:t:om 45 min]', ' Palladium · 420 kr']);
        const g = { ...om(-10, { hostName: 'PRO', price: 'Gratis' }), big: true };
        expect(delar(g)).toEqual(['Loppis', '\n', '[chip:t:pågår]', ' ', `[${CHIP_FREE_IMAGE}]`, ' PRO']);
    });

    it('populära på andra dagar: klockslaget som chip även utan bild', () => {
        const p = eventLabels('Julbord', 'food', labelTimeWithInfo(
            { time: new Date(2026, 11, 10, 19, 0), pop: true, hostName: 'PRO', price: '420' }, now, true));
        expect(delar(p)).toEqual(['Julbord', '\n', '[chip:t:19:00]', ' 420 kr']);
    });

    it('en bricka utan bild med bara arrangören får ingen rad, bildbrickan visar den', () => {
        const p = eventLabels('Julbord', 'food', labelTimeWithInfo(
            { time: null, pop: true, hostName: 'PRO' }, now, true));
        expect(p.labelTime).toBe('PRO');
        expect(delar(p)).toEqual(['Julbord']);
        expect(labelInfoRow(p)).toBeNull();
        expect(delar({ ...p, big: true })).toEqual(['Julbord', '\n', ' PRO']);
    });

    it('längre bort än två timmar står tiden som text som förut', () => {
        const p = eventLabels('Loppis', 'market', labelTimeLeft({ time: new Date(now + 3 * 3_600_000 + 60_000) }, now));
        expect(delar(p)).toEqual(['Loppis', '\n', 'om 3 h']);
        expect(labelInfoRow(p)).toEqual({ chip: '', free: false, text: 'om 3 h' });
    });

    it('utan tidsrad bara titeln', () => {
        expect(delar(eventLabels('Loppis', 'market'))).toEqual(['Loppis']);
    });

    it('chipraden är ljusgrå, ingen gul text längre', () => {
        if (text.result !== 'success') throw new Error('text-field tolkas inte');
        const f = text.value.evaluate({ zoom: 14 }, { type: 1, properties: om(45, { price: '420' }) } as never) as { sections: Array<{ text: string; textColor: { toString(): string } | null }> };
        const pris = f.sections.find(s => s.text === ' 420 kr');
        // LABEL_TIME_COLOR (#e2e8f0), inte den varma gula (#fde047), fast raden är snart.
        expect(om(45).labelSoon).toBe(true);
        expect(pris?.textColor?.toString()).toBe('rgba(226,232,240,1)');
    });

    it('träffytan räknar chipen och hoppar över raden som inte ritas', () => {
        const textPx = 12.5;
        const utanRad = eventLabels('Julbord', 'food', labelTimeWithInfo({ time: null, pop: true, hostName: 'PRO' }, now, true));
        expect(labelHitSize(utanRad, textPx).lines).toBe(1);
        expect(labelHitSize({ ...utanRad, big: true }, textPx).lines).toBe(2);
        const lång = om(45, { hostName: 'Kulturhuset Spira Jönköping', price: '420' });
        // Arrangören räknas bara på bildbrickan.
        expect(labelHitSize({ ...lång, labelTitle: 'x' }, textPx).widthPx)
            .toBeLessThan(labelHitSize({ ...lång, labelTitle: 'x', big: true }, textPx).widthPx);
    });
});
