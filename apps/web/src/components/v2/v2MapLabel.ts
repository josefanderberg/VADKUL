// ── Brick-etiketter: texten under eventmarkörerna ──────────────────────────
// Ren, React-fri modul (samma kontrakt som v2MapBricka). Bakgrund: verklig
// användarfeedback — emoji + kategorifärg räcker inte för att förstå vad en
// bricka är. Etiketterna ritas av ett eget GL-textlager ('plain-events-labels')
// som visar kategorinamn vid mellanzoom och (kapad) eventtitel vid hög zoom.
//
// Lagret läser en liten SPEGELKÄLLA med bara de TÄNDA, ej passerade grupperna
// (labelFeaturesFrom) i stället för text-fält på huvudkällan. Skälet är hårt:
// MapLibres textkollision kan inte läsa feature-state, så osynliga etiketter
// (tusentals features, ~50 tända) skulle ändå skriva in sig i kollisions-
// indexet och tränga undan baskartans ortsnamn. Spegeln gör kollisionen
// korrekt OCH billig (≤ ~100 features).
//
// ALLT här måste vara deterministiskt: labelCat/labelTitle ingår i
// samePlainFeatures-jämförelsen, och en helper som ger olika svar för samma
// input skulle få varje no-op-push att se "ny" ut och döda våg-streamen.

import { bySideExpression, TITLE_PLACEMENTS, TITLE_PLACEMENTS_BY_SIDE, type TitleAnchor, type TitlePlacement } from '@vadkul/kontrakt';
import { EVENT_CATEGORIES, EventCategoryType } from '../../utils/categories';
import { isOpenOnDay, type OpenOnDay } from './v2MapDayPicks';
import {
    BRICKA_CENTER_ABOVE_COORD, BRICKA_IMG_PAD, BRICKA_IMG_S,
    COUNT_BADGE_CORNER_X, COUNT_BADGE_CORNER_Y, COUNT_BADGE_D, DOM_BRICKA_BODY_PX, GL_ICON_SIZE_STOPS, GL_ICON_SIZE_TOP,
    SELECTED_MARKER_SCALE, PHOTO_BRICKA_SCALE, BRICKA_SAT_MAX, BRICKA_SAT_R, brickaSatCenter,
} from './v2MapBricka';
import { normalizePriceLabel } from '@/utils/priceLabel';

// ── Var titeln får stå (#196, #204) ─────────────────────────────────────────
// Josef 13/11 (#196): "sen kan vi även sätta titel åt vänster, höger och över".
// Samma dag (#204): "texten blir dåligt placerad om det är en öppen eventbricka
// nedanför, för det täcker ju texten. så placera på sidor eller över ... så att
// vi ser så många texter synligt som möjligt". MapLibre provar lägena i den här
// ordningen och tar det första som är fritt - fritt från andra etiketter OCH
// (sedan #204) från de tända brickornas krockytor nedan. Offset i em av
// textstorleken; MapLibre lägger själv på baslinjeskiftet (7/24 em) för top-
// och bottom-ankarna, det räknar labelTextBox med.
// Lägena bor i @vadkul/kontrakt (mapTitles) sedan #262 - appen ställer
// titlarna på SAMMA platser. Där finns också ordningen per sida av bilden:
// i kanterna växer titeln inåt (titleAnchorOffsetsBySide nedan).
export type LabelAnchor = TitleAnchor;
export const LABEL_TITLE_PLACEMENTS: readonly TitlePlacement[] = TITLE_PLACEMENTS;
// Kategorireserven står bara under brickan (7/10-regeln, se V2Map).
export const LABEL_CAT_PLACEMENT: readonly [LabelAnchor, readonly [number, number]] = ['top', [0, 0.35]];
// MapLibres layoutvärde för text-variable-anchor-offset (den vanliga ordningen).
export function titleAnchorOffsets(): ['literal', (LabelAnchor | [number, number])[]] {
    return anchorOffsetsLiteral(LABEL_TITLE_PLACEMENTS);
}
function anchorOffsetsLiteral(placements: readonly TitlePlacement[]): ['literal', (LabelAnchor | [number, number])[]] {
    return ['literal', placements.flatMap(([a, [x, y]]) => [a, [x, y] as [number, number]])];
}
// TITLARNA VÄXER MOT MITTEN (#262, Josef 19/11: "prioritera så att titlarna
// visas mot mitten av skärmen. så att inte 50% av alla titlar är utanför
// kanten"): samma lägen, men ordningen väljs per bricka på dess `side`
// (kontraktets titleSide, satt av V2Map när spegeln synkas). Vänstra delen
// provar lägena åt höger först, högra delen åt vänster.
export function titleAnchorOffsetsBySide(): unknown[] {
    return bySideExpression(anchorOffsetsLiteral);
}

// DEN VALDA BRICKANS TITEL STÅR BARA UNDER SPETSEN (#270): den valda brickan
// är dubbelt så stor (SELECTED_MARKER_SCALE) och växer uppåt från spetsen, så
// lägena vid sidan och över - kalibrerade mot en vanlig bricka - hade hamnat
// bakom kroppen. Under, och under utdragen åt vardera hållet, ligger fria.
export function selectedTitleAnchorOffsetsBySide(): unknown[] {
    return bySideExpression(o => anchorOffsetsLiteral(o.filter(([a]) => a.startsWith('top'))));
}
// KROCKRUTAN UNDER DEN VALDA (#270): DOM-markören är lika stor på alla zoomar
// (den följer inte GL-brickans icon-size), så rutan över kroppen får en fast
// icon-size som täcker den förstorade kroppen - grannarnas titlar viker undan
// i stället för att försvinna bakom den.
export const SELECTED_OBSTACLE_ICON_SIZE = SELECTED_MARKER_SCALE * DOM_BRICKA_BODY_PX / BRICKA_IMG_S;
// Krocklagrets icon-size: zoomstegen som brickan, men den valda (sortKey ≥ 1e6,
// samma gräns som -top-lagret) får den fasta storleken. Zoom-interpolationen
// måste ligga ytterst i ett layout-uttryck, därför case per steg.
// BILDBRICKORNA (#383) är PHOTO_BRICKA_SCALE gånger större (bakade så, samma
// icon-size som de andra): deras krockruta växer lika mycket, och deras titel
// står bara under spetsen som den valdas - sidorna och över ligger bakom den
// större kroppen. Featurens `big` bär flaggan.
const STOR = ['boolean', ['get', 'big'], false];
export function obstacleIconSizeExpr(): unknown[] {
    const vald = ['>=', ['coalesce', ['get', 'sortKey'], 0], 1_000_000];
    return ['interpolate', ['linear'], ['zoom'],
        ...GL_ICON_SIZE_STOPS.flatMap(([z, v]) => [z, ['case', vald, SELECTED_OBSTACLE_ICON_SIZE, STOR, v * PHOTO_BRICKA_SCALE, v]])];
}
// "+N"-pillens krockruta: zoomstegen som brickan, gånger bildbrickornas skala
// (pillen bakas in i bilden och växer med den).
export function badgeObstacleIconSizeExpr(): unknown[] {
    return ['interpolate', ['linear'], ['zoom'],
        ...GL_ICON_SIZE_STOPS.flatMap(([z, v]) => [z, ['case', STOR, v * PHOTO_BRICKA_SCALE, v]])];
}
// BILDBRICKANS LÄGEN (#383): alla åtta som en vanlig bricka (Josef 8/12 kväll:
// "de kan ju placeras på andra sidor av eventmarkören om det inte får plats"),
// men kroppen är PHOTO_BRICKA_SCALE gånger större och växer uppåt från spetsen
// - lägena vid sidan och över flyttas ut lika mycket. Under spetsen är orört.
export function photoPlacement([anchor, [x, y]]: TitlePlacement): TitlePlacement {
    if (anchor.startsWith('top')) return [anchor, [x, y]];
    if (anchor.startsWith('bottom')) return [anchor, [x, y * PHOTO_BRICKA_SCALE]];
    return [anchor, [x * PHOTO_BRICKA_SCALE, y * PHOTO_BRICKA_SCALE]];
}
// BILDBRICKANS TEXT STÅR RAKT, ALDRIG SNETT, OCH STÅR KVAR (#406, ägarbeslut
// 9/12, Josef: "kan du göra så de texterna bara står under, över eller
// sidorna,(aldrig diagonalt) Samt att de inte ändrar position så fort de valt
// en plats"): bildbrickorna har bara de fyra raka lägena - under, höger om,
// vänster om och över - i sidans ordning (#262, inåt först). Varje bildbricka
// får dessutom ett KLISTRIGT läge (`PHOTO_ANCHOR_PROP`, valt av
// stickyPhotoAnchors) som prövas först, så texten inte hoppar när högen
// bläddrar, när kartan panoreras eller när en granne tänds.
export const PHOTO_ANCHOR_PROP = 'pa';
const STRAIGHT_ANCHORS: readonly LabelAnchor[] = ['top', 'left', 'right', 'bottom'];
const isStraight = (a: LabelAnchor) => (STRAIGHT_ANCHORS as readonly string[]).includes(a);
/** Bildbrickans lägen i MapLibres prövoordning: det klistriga först, sedan sidans raka. */
export function photoLabelPlacements(side: number, sticky?: string | null): readonly TitlePlacement[] {
    return stickyFirst(TITLE_PLACEMENTS_BY_SIDE[side] ?? TITLE_PLACEMENTS_BY_SIDE[0], sticky ?? null);
}
function stickyFirst(o: readonly TitlePlacement[], sticky: string | null): readonly TitlePlacement[] {
    const base = o.filter(([a]) => isStraight(a)).map(photoPlacement);
    const first = sticky ? base.find(([a]) => a === sticky) : undefined;
    return first ? [first, ...base.filter(p => p !== first)] : base;
}
export function photoTitleAnchorOffsetsBySide(): unknown[] {
    const bySide = (sticky: LabelAnchor | null) => bySideExpression(o => anchorOffsetsLiteral(stickyFirst(o, sticky)));
    return [
        'match', ['coalesce', ['get', PHOTO_ANCHOR_PROP], ''],
        ...STRAIGHT_ANCHORS.flatMap(a => [a, bySide(a)]),
        bySide(null),
    ];
}
// TEXTER MED TID OCH INFO STÅR ALDRIG SNETT (#415, ägarbeslut 9/12, Josef:
// "när det står med gult tid och gratis på vissa event när man är utzoomad.
// jag vill inte att de ska stå diagonalt någon gång. de ska bara vara rakt
// uppåt eller åt sidorna"): de öppna brickornas text (labelChip satt av
// labelTimeWithInfo - pågår/snart, populära och de bästa i bild) får bara de
// fyra raka lägena även när brickan inte är en bildbricka (utzoomat sedan
// #411). Vanliga lägen, inte uppskalade. Övriga titlar har kvar alla åtta.
const MED_INFO = ['!=', ['coalesce', ['get', 'labelChip'], ''], ''];
export function straightTitleAnchorOffsetsBySide(): unknown[] {
    return bySideExpression(o => anchorOffsetsLiteral(o.filter(([a]) => isStraight(a))));
}
// Titellagrets lägen: bildbrickornas uppskalade, raka och klistriga; texter
// med tid och info raka; annars de vanliga åtta.
export function plainTitleAnchorOffsets(): unknown[] {
    return ['case', STOR, photoTitleAnchorOffsetsBySide(), MED_INFO, straightTitleAnchorOffsetsBySide(), titleAnchorOffsetsBySide()];
}

// Etiketternas textstorlek per zoom (px) - samma steg som lagrens text-size.
export const LABEL_TEXT_SIZE_STOPS: ReadonlyArray<readonly [number, number]> = [[9, 11], [13, 12.5], [16, 13.5]];

// ── Krockytorna (#204) ──────────────────────────────────────────────────────
// Brickorna ritas med icon-ignore-placement (alla syns alltid, även släckta
// med opacitet 0), så textkollisionen ser dem inte - en titel kunde hamna rakt
// under en grannbricka. V2Map lägger därför ett osynligt krocklager per tänd
// bricka ur etikettspegeln (bara tända, ej passerade): en ruta över kroppen och,
// för grupper, en över "+N"-pillen. Lagren placeras före etiketterna, så titlar
// och kategorier viker undan till nästa fria läge.
// Rutorna i px relativt koordinaten vid icon-size 1 (y nedåt). Kroppen: från
// spetsen (BRICKA_IMG_PAD ovanför koordinaten) till cirkelns topp, en hel
// kroppsbredd. Rutan slutar vid spetsen och inte vid koordinaten - titeln under
// ligger bara ~1 px under koordinaten och skulle annars krocka med sin egen bricka.
export interface LabelBox { x0: number; y0: number; x1: number; y1: number }
export const LABEL_BODY_BOX: LabelBox = {
    x0: -BRICKA_IMG_S / 2,
    x1: BRICKA_IMG_S / 2,
    y0: -(BRICKA_CENTER_ABOVE_COORD + BRICKA_IMG_S / 2),
    y1: -BRICKA_IMG_PAD,
};
// Pillen bakas kompenserad (÷GL_ICON_SIZE_TOP) runt hörnpunkten; rutan har
// pillens minsta mått (1-2 siffror). "99+" sticker ut lite åt höger.
const BADGE_D_IMG = COUNT_BADGE_D / GL_ICON_SIZE_TOP;
export const LABEL_BADGE_BOX: LabelBox = {
    x0: COUNT_BADGE_CORNER_X - BADGE_D_IMG / 2,
    x1: COUNT_BADGE_CORNER_X + BADGE_D_IMG / 2,
    y0: -COUNT_BADGE_CORNER_Y - BADGE_D_IMG / 2,
    y1: -COUNT_BADGE_CORNER_Y + BADGE_D_IMG / 2,
};
// BILDCIRKLARNAS RUTOR (#383): en per cirkel (0 = vänster, 1 = höger sedan #399), i
// samma bildpx - krocklagren skalar dem med bildbrickans icon-size
// (badgeObstacleIconSizeExpr), så titlarna viker undan cirklarna också.
export const LABEL_SAT_BOXES: readonly LabelBox[] = Array.from({ length: BRICKA_SAT_MAX }, (_, i) => {
    const c = brickaSatCenter(i);
    return { x0: c.dx - BRICKA_SAT_R, x1: c.dx + BRICKA_SAT_R, y0: -(c.up + BRICKA_SAT_R), y1: -(c.up - BRICKA_SAT_R) };
});
// Krocklagrets bild + placering för en ruta: en genomskinlig bild i rutans
// storlek (heltal, avrundad uppåt) med övre vänstra hörnet i rutans hörn
// (icon-anchor 'top-left' + icon-offset, som MapLibre skalar med icon-size).
export function obstacleIcon(box: LabelBox): { width: number; height: number; offset: [number, number] } {
    return {
        width: Math.ceil(box.x1 - box.x0),
        height: Math.ceil(box.y1 - box.y0),
        offset: [box.x0, box.y0],
    };
}
// Rutan som MapLibre faktiskt krockar mot vid en viss icon-size (icon-padding 0).
export function obstacleBoxAt(box: LabelBox, iconSize: number): LabelBox {
    const { width, height, offset } = obstacleIcon(box);
    return {
        x0: offset[0] * iconSize,
        y0: offset[1] * iconSize,
        x1: (offset[0] + width) * iconSize,
        y1: (offset[1] + height) * iconSize,
    };
}

// MapLibres krockruta för en enradig etikett vid ett visst läge: rutan är en
// radhöjd (text-line-height 1,2) hög, flyttas så ankarsidan står på punkten,
// plus offseten och baslinjeskiftet, plus text-padding (2 px) runt om.
export const LABEL_TEXT_PADDING_PX = 2;
const LABEL_LINE_HEIGHT_EM = 1.2;
const LABEL_BASELINE_EM = 7 / 24;
// `lines` = 2 för en titel med tidsrad (#270): rutan växer nedåt för top-
// ankarna, uppåt för bottom-ankarna och åt båda håll för sidolägena. Tidsraden
// räknas i full radhöjd (den är 0,85 em) - rutan blir aldrig för liten.
export function labelTextBox(anchor: LabelAnchor, offsetEm: readonly [number, number], textPx: number, widthPx: number, lines = 1): LabelBox {
    const h = LABEL_LINE_HEIGHT_EM * textPx * lines;
    const ha = anchor.endsWith('left') ? 0 : anchor.endsWith('right') ? 1 : 0.5;
    const va = anchor.startsWith('top') ? 0 : anchor.startsWith('bottom') ? 1 : 0.5;
    const baseline = anchor.startsWith('top') ? -LABEL_BASELINE_EM : anchor.startsWith('bottom') ? LABEL_BASELINE_EM : 0;
    const x0 = -ha * widthPx + offsetEm[0] * textPx;
    const y0 = -va * h + (offsetEm[1] + baseline) * textPx;
    const p = LABEL_TEXT_PADDING_PX;
    return { x0: x0 - p, y0: y0 - p, x1: x0 + widthPx + p, y1: y0 + h + p };
}

// ── TRYCK PÅ TEXTEN ÖPPNAR EVENTET (#401, Josef 9/12: "om man klickar på den
// texten. alltså inte dra. då ska man ju öppna det eventet som den tillhör") ──
// Datadrivet som brickklicket (pickHoverKey i V2Map): queryRenderedFeatures är
// opålitlig i kartan och används aldrig för träffar. Vi vet inte vilket av de
// åtta lägena MapLibre valde, så varje tänd etikett prövas i SIN ordning
// (sidan, bildbrickans uppskalade lägen) och det TIDIGASTE läget som träffar
// vinner - MapLibre provar lägena i samma ordning och tar det första som får
// plats. Lika läge: närmast brickan.

// Open Sans Bold: ungefär 0,6 em per tecken i snitt (versaler bredare, mellanslag
// smalare). Rutan får dessutom LABEL_HIT_SLACK_PX luft runt om.
export const LABEL_HIT_CHAR_EM = 0.6;
export const LABEL_HIT_SLACK_PX = 4;
// Text-max-width i lagren (em): längre rader bryts.
export const LABEL_MAX_WIDTH_EM = 12;
// INFORADEN BRYTS INTE (#419, Josef 9/12: "tog du bort arrangören i den info
// som visas på de som är snart"): "om 45 min · Arrangör · 440 kr" (eller
// tidschipet + Arrangör · 440 kr) är oftast längre än 12 em, så arrangören
// eller priset hamnade på en egen rad under tiden. Texter med info (labelChip)
// får plats för en hel rad: tid, en kapad arrangör (18 tecken) och pris.
export const LABEL_INFO_MAX_WIDTH_EM = 24;
export function labelMaxWidthExpr(): unknown[] {
    return ['case', ['!=', ['coalesce', ['get', 'labelChip'], ''], ''], LABEL_INFO_MAX_WIDTH_EM, LABEL_MAX_WIDTH_EM];
}
// Tidschipens luft runt texten (v2MapChipImage) i px.
const LABEL_HIT_CHIP_PAD_PX = 10;

export function estimateLabelWidthPx(text: string, textPx: number): number {
    return Array.from(text).length * LABEL_HIT_CHAR_EM * textPx;
}

/** Etikettens ungefärliga bredd (px) och antal rader, ur spegelkällans fält. */
export function labelHitSize(
    p: Pick<EventLabelProps, 'labelTitle' | 'labelCat' | 'labelTime' | 'labelChip' | 'labelFree' | 'labelRest'> & Partial<Pick<EventLabelProps, 'labelPrice'>> & { big?: boolean },
    textPx: number,
): { widthPx: number; lines: number } {
    const first = Math.max(estimateLabelWidthPx(p.labelTitle || '', textPx), estimateLabelWidthPx(p.labelCat || '', textPx));
    const small = textPx * LABEL_TIME_FONT_SCALE;
    // Tidsraden som titellagret ritar den (#425): chip-bilder och text.
    const row = labelInfoRow({ ...p, labelPrice: p.labelPrice ?? '' });
    let second = 0;
    if (row) {
        if (row.chip) second += estimateLabelWidthPx(row.chip, small) + LABEL_HIT_CHIP_PAD_PX;
        if (row.free) second += estimateLabelWidthPx(' Gratis', small) + LABEL_HIT_CHIP_PAD_PX;
        if (row.text) second += estimateLabelWidthPx(row.chip || row.free ? ` ${row.text}` : row.text, small);
    }
    const max = (p.labelChip ? LABEL_INFO_MAX_WIDTH_EM : LABEL_MAX_WIDTH_EM) * textPx;
    const wraps = first > max ? Math.ceil(first / max) : 1;
    return { widthPx: Math.min(Math.max(first, second), max), lines: wraps + (row ? 1 : 0) };
}

/** En tänd etikett att pröva: dx/dy = trycket minus brickans koordinat (skärm-px, y nedåt). */
export type LabelHitCandidate = { key: string; dx: number; dy: number; widthPx: number; lines: number; placements: readonly TitlePlacement[] };

export function pickLabelHit(cands: readonly LabelHitCandidate[], textPx: number): string | undefined {
    let best: string | undefined;
    let bestRank = Infinity;
    let bestD = Infinity;
    const s = LABEL_HIT_SLACK_PX;
    for (const c of cands) {
        for (let i = 0; i < c.placements.length && i <= bestRank; i++) {
            const [anchor, offset] = c.placements[i];
            const b = labelTextBox(anchor, offset, textPx, c.widthPx, c.lines);
            if (c.dx < b.x0 - s || c.dx > b.x1 + s || c.dy < b.y0 - s || c.dy > b.y1 + s) continue;
            const d = Math.hypot(c.dx, c.dy);
            if (i < bestRank || d < bestD) { best = c.key; bestRank = i; bestD = d; }
            break;
        }
    }
    return best;
}

/** Etikettens lägen i den ordning MapLibre provar dem: sidans ordning; bildbrickans raka, klistriga först (#406); texter med info raka (#415). */
export function labelPlacementsFor(side: number, big: boolean, sticky?: string | null, withInfo = false): readonly TitlePlacement[] {
    if (big) return photoLabelPlacements(side, sticky);
    const order = TITLE_PLACEMENTS_BY_SIDE[side] ?? TITLE_PLACEMENTS_BY_SIDE[0];
    return withInfo ? order.filter(([a]) => isStraight(a)) : order;
}

/** En bildbricka att ge ett klistrigt läge: koordinaten i skärm-px och etikettens mått. */
export type PhotoAnchorCandidate = { key: string; x: number; y: number; widthPx: number; lines: number; side: number; prio: number };

/**
 * DE KLISTRIGA LÄGENA (#406): girigt i prioritetsordning (samma som
 * etikettlagrets symbol-sort-key, högst först) får varje bildbrickas text
 * sitt förra läge om det fortfarande är fritt, annars det första raka läget
 * som går fritt från brickorna (`obstacles`, skärm-px: kroppar, +N-piller,
 * bildcirklar) och från de bildtexter som redan fått plats. Ryms inget behålls
 * det förra (eller det första) - MapLibre provar då de andra i tur och ordning.
 * Bara ett läge som blivit BLOCKERAT byts, så texten står still.
 */
export function stickyPhotoAnchors(
    cands: readonly PhotoAnchorCandidate[],
    obstacles: readonly LabelBox[],
    prev: ReadonlyMap<string, string>,
    textPx: number,
): Map<string, LabelAnchor> {
    const out = new Map<string, LabelAnchor>();
    const placed: LabelBox[] = [];
    const order = [...cands].sort((a, b) => b.prio - a.prio || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
    const at = (c: PhotoAnchorCandidate, [anchor, offset]: TitlePlacement): LabelBox => {
        const b = labelTextBox(anchor, offset, textPx, c.widthPx, c.lines);
        return { x0: b.x0 + c.x, x1: b.x1 + c.x, y0: b.y0 + c.y, y1: b.y1 + c.y };
    };
    for (const c of order) {
        const tries = photoLabelPlacements(c.side, prev.get(c.key));
        let chosen: TitlePlacement | undefined;
        for (const p of tries) {
            const box = at(c, p);
            if (obstacles.some(o => boxesOverlap(o, box)) || placed.some(o => boxesOverlap(o, box))) continue;
            chosen = p;
            break;
        }
        const final = chosen ?? tries[0];
        out.set(c.key, final[0]);
        placed.push(at(c, final));
    }
    return out;
}

// SPÄRREN UNDER SPETSEN (#196): titellagret bär en osynlig 2x2-ikon på samma
// plats som kategorireserven skulle stå (centrum LABEL_SLOT_OFFSET_PX under
// koordinaten, icon-size 1, icon-padding 2). Står titeln vid sidan eller över
// ligger spärren kvar under brickan, så kategorin för SAMMA bricka krockar och
// visas inte. Ikonen är valfri (icon-optional): är platsen under spetsen redan
// tagen får titeln flytta utan spärren - då är kategorins enda plats ändå
// blockerad av samma sak.
export const LABEL_SLOT_SIZE_PX = 2;
export const LABEL_SLOT_OFFSET_PX = 10;
export function labelSlotBox(): LabelBox {
    const r = LABEL_SLOT_SIZE_PX / 2 + 2;
    return { x0: -r, x1: r, y0: LABEL_SLOT_OFFSET_PX - r, y1: LABEL_SLOT_OFFSET_PX + r };
}

export function boxesOverlap(a: LabelBox, b: LabelBox): boolean {
    return a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
}

// Maxlängd (i tecken, Array.from-räknade så emoji/surrogatpar inte klyvs)
// innan titeln kapas med "…". En rad under en 40 px-bricka — längre läses inte.
export const LABEL_MAX_CHARS = 18;

// Kartetikettens kategorinamn: ETT ord (ägarbeslut 25/8) — "Sport", inte
// "Sport & träning". Kategorikolumnen och övriga UI:t behåller de fulla
// EVENT_CATEGORIES-etiketterna; det här är bara kartans kortform.
// Okänd/saknad kategori → "Övrigt" (samma fallback som eventEmoji/brickaBodyHex).
const SHORT_CATEGORY_LABEL: Record<EventCategoryType, string> = {
    music: 'Musik',
    stage: 'Scen',
    art: 'Konst',
    sport: 'Sport',
    food: 'Mat',
    market: 'Marknad',
    party: 'Fest',
    social: 'Socialt',
    course: 'Kurs',
    family: 'Familj',
    other: 'Övrigt',
};
export function categoryLabel(category: string | undefined): string {
    const key: EventCategoryType = category && category in EVENT_CATEGORIES
        ? (category as EventCategoryType)
        : 'other';
    return SHORT_CATEGORY_LABEL[key] ?? 'Övrigt';
}

// Kapa en etikettext till LABEL_MAX_CHARS tecken + "…". Array.from så att
// surrogatpar (emoji i titlar) aldrig klyvs mitt itu; avslutande blanksteg
// trimmas så det inte blir "Titel …".
export function truncateLabel(text: string, max = LABEL_MAX_CHARS): string {
    const chars = Array.from(text.trim());
    if (chars.length <= max) return chars.join('');
    return chars.slice(0, max).join('').trimEnd() + '…';
}

// ── Tid kvar under titeln (#270) ───────────────────────────────────────────
// Josef 22/11: "alla event som vi visar ... visa hur lång tid om det är inom
// 5h" och "om det är inom 2 timmar så ska det även synas ... så man får veta
// essentiell info direkt". Tända brickor som börjar inom LABEL_TIME_HORIZON_MS
// får en mindre rad under titeln; inom LABEL_TIME_SOON_MS står den i minuter
// och i varm färg (labelSoon), och ett event som har börjat men inte "har
// varit" (start + 1 h, samma gräns som eventPastAt) visar "pågår".
// Event utan klockslag får ingen rad - vi vet inte när på dagen de är.
// TEXTEN GÅR I STEG (5 min / hela timmar): den ingår i etikettsignaturen, och
// en text som ändrades varje sekund hade skrivit om spegelkällan i onödan.
export const LABEL_TIME_HORIZON_MS = 5 * 60 * 60_000;
export const LABEL_TIME_SOON_MS = 2 * 60 * 60_000;
const LABEL_TIME_ONGOING_MS = 60 * 60_000;
// chip/free/rest = samma innehåll uppdelat för chipen (se CHIP_* nedan):
// tiden för sig, om eventet är gratis, och resten (arrangör · pris som inte är
// gratis). price = bara priset som inte är gratis - brickor utan bild visar
// det i stället för resten (#425). Sätts bara av labelTimeWithInfo.
export interface LabelTime { text: string; soon: boolean; chip?: string; free?: boolean; rest?: string; price?: string }
export function labelTimeLeft(
    ev: { time?: Date | null; hasSpecificTime?: boolean },
    nowMs: number,
): LabelTime | null {
    if (!ev.time || ev.hasSpecificTime === false) return null;
    const start = ev.time.getTime();
    if (!Number.isFinite(start)) return null;
    const left = start - nowMs;
    if (left <= 0) return nowMs < start + LABEL_TIME_ONGOING_MS ? { text: 'pågår', soon: true } : null;
    if (left > LABEL_TIME_HORIZON_MS) return null;
    if (left > LABEL_TIME_SOON_MS) return { text: `om ${Math.floor(left / 3_600_000)} h`, soon: false };
    // Fem minuters steg, avrundat nedåt: "om 45 min" stämmer tills 40 återstår.
    const min = Math.floor(left / 60_000 / 5) * 5;
    if (min < 5) return { text: 'nu', soon: true };
    if (min < 60) return { text: `om ${min} min`, soon: true };
    const rest = min % 60;
    return { text: rest ? `om ${Math.floor(min / 60)} h ${rest}` : `om ${Math.floor(min / 60)} h`, soon: true };
}

// ARRANGÖR OCH PRIS PÅ TIDSRADEN FÖR DET SOM PÅGÅR ELLER BÖRJAR SNART (#377,
// Josef 8/12: "jag vill ju att fler ska visas öppna. alltså inte bara den som
// är vald" - valet: de som pågår eller börjar inom två timmar, mindre än den
// valda). De brickorna bär redan bilden (#383); här får den varma raden under
// titeln samma innehåll som den valda brickans kort: `om 45 min · Arrangör ·
// 420 kr`. Bara inom LABEL_TIME_SOON_MS - längre bort står tiden ensam som
// förut. Värd och pris kommer med kortlagret och faller bort tills det landat;
// kategorin fylls aldrig i som arrangör. Värden kapas som en titel.
//
// POPULÄRA PÅ ANDRA DAGAR ÄN IDAG (#389, Josef 8/12: "när vi är på andra dagar
// än idag. då kan vi ju visa de populäraste öppna"): med `popularOpen` får en
// 🔥-populär bricka samma rad, med KLOCKSLAGET som tidschip (`19:00 · Arrangör
// · 420 kr`, samma format som den valda brickans kort) - "om 45 min" säger
// ingenting om en annan dag. Inte varm (soon false): det är inte snart. Utan
// klockslag står bara arrangör · pris; finns inget av dem ingen rad alls.
// SEDAN #449 ÄVEN IDAG (Josef 11/12: "det funkar ju inte nu när man är på
// idag"): kartan skickar sin mängd varje dag. Det som pågår eller börjar inom
// 2 h vinner och har kvar "om 45 min"; senare idag står klockslaget.
export function labelTimeWithInfo(
    ev: { id?: string; time?: Date | null; hasSpecificTime?: boolean; hostName?: string | null; price?: number | string | null; pop?: boolean },
    nowMs: number,
    popularOpen: OpenOnDay = false,
): LabelTime | null {
    const time = labelTimeLeft(ev, nowMs);
    // De bästa i bild (#393) får samma rad som de populära: en mängd från kartan.
    const popular = !time?.soon && isOpenOnDay(ev, popularOpen);
    if (!time?.soon && !popular) return time;
    const host = (ev.hostName ?? '').replace(/\s+/g, ' ').trim();
    const who = host ? truncateLabel(host) : '';
    const price = normalizePriceLabel(ev.price) ?? '';
    const free = price === 'Gratis';
    const chip = popular ? clockLabel(ev) : time!.text;
    const text = [chip, who, price].filter(Boolean).join(' · ');
    if (!text) return null;
    return {
        text, soon: !popular,
        chip, free, rest: [who, free ? '' : price].filter(Boolean).join(' · '),
        price: free ? '' : price,
    };
}

/** Klockslaget "19:00", eller '' utan klockslag (samma som selectedPinInfo). */
function clockLabel(ev: { time?: Date | null; hasSpecificTime?: boolean }): string {
    if (!ev.time || ev.hasSpecificTime === false || !Number.isFinite(ev.time.getTime())) return '';
    return ev.time.toLocaleTimeString('sv-SE', { hour: '2-digit', minute: '2-digit' });
}

// Etiketternas fält på en feature. labelTime är '' när ingen tidsrad ska stå
// (fälten finns alltid, så signaturen och samePlainFeatures har något att jämföra).
// labelChip/labelFree/labelRest/labelPrice är tidsradens uppdelning för chipen
// (#383, #425): chip = tiden, free = Gratis-chipet, rest = arrangör · pris
// (bildbrickorna), price = pris som inte är gratis (brickor utan bild). De
// följer alltid labelTime, så signaturerna behöver bara jämföra labelTime.
export interface EventLabelProps { labelCat: string; labelTitle: string; labelTime: string; labelSoon: boolean; labelChip: string; labelFree: boolean; labelRest: string; labelPrice: string }

// ── Bildbrickornas etikett (#383) ───────────────────────────────────────────
// Josef 8/12 kväll, tre varv: (1) "gör tydligare så man ser om 15 min alltså
// som en chip, och också om det står gratis ... en rektangel med border-radius
// ... som bakgrund", (2) "titeln ... får inte flyttas medan de växlar", och
// (3) efter att titlarna stod ALLTID: "det blir klart för mycket text när de
// står tätt. kanske bara ha där man är och sen på sådana som har plats. de kan
// ju placeras på andra sidor av eventmarkören om det inte får plats. det
// gäller samma priolista för vilka som ska visa titel".
// Därför: bildbrickans etikett ligger i SAMMA titellager som alla andra (en
// krockhantering, en prioordning, faller bort när den inte får plats) och får
// stå på alla åtta lägen, uppskalade efter den större kroppen. Chipen är
// BILDER i texten (v2MapChipImage), så titel, chips och arrangörsrad är en
// symbol och flyttas ihop. Den valda brickan har alltid sitt kort (#377).
export const CHIP_TIME_PREFIX = 'chip:t:';
export const CHIP_FREE_IMAGE = 'chip:gratis';
/** 1x1 genomskinlig: bildplatsen i texten när brickan inte har något chip. */
export const CHIP_NONE_IMAGE = 'chip:none';
export const CHIP_TIME_BG = '#fde047';
export const CHIP_TIME_INK = '#3f2d00';
export const CHIP_FREE_BG = '#16a34a';
export const CHIP_FREE_INK = '#ffffff';
/** Bild-id för tidschipet med den här texten. */
export function chipTimeImageId(text: string): string { return CHIP_TIME_PREFIX + text; }

// Titellagrens text-field (MapLibres format-uttryck): titeln, och när
// labelTime finns en egen mindre rad under med tiden - varm gul inom två
// timmar, annars ljusgrå. Kategorilagret visar bara labelCat.
export const LABEL_TIME_FONT_SCALE = 0.85;
export const LABEL_TIME_SOON_COLOR = '#fde047';
export const LABEL_TIME_COLOR = '#e2e8f0';
// CHIPEN PÅ ALLA BRICKOR, INTE BARA BILDBRICKORNA (#425, Josef 9/12: "så är
// det någon utan bild så ska det inte vara bara i gul text. utan den med gul
// bakgrund. och de som nu är i text ska ju inte heller ha arrangörens namn.
// och gratis ska också vara i en chip"): har tidsraden info (pågår/snart,
// populära och de bästa i bild - labelTimeWithInfo) står tiden som gul chip och
// Gratis som grön chip även på brickor utan bild. Efter chipen står arrangör ·
// pris på bildbrickorna, men bara ett pris som inte är gratis på brickor utan
// bild. Har en bricka utan bild bara arrangören står ingen rad alls. Tider
// längre bort än två timmar ("om 3 h") har ingen info och står som ljusgrå
// text som förut. labelInfoRow är samma regel i TS (träffytan, testerna).
export function labelInfoRow(
    p: Pick<EventLabelProps, 'labelTime' | 'labelChip' | 'labelFree' | 'labelRest' | 'labelPrice'> & { big?: boolean },
): { chip: string; free: boolean; text: string } | null {
    if (!p.labelTime) return null;
    const info = !!(p.labelChip || p.labelFree || p.labelRest);
    if (!info) return { chip: '', free: false, text: p.labelTime };
    const text = (p.big ? p.labelRest : p.labelPrice) || '';
    if (!p.labelChip && !p.labelFree && !text) return null;
    return { chip: p.labelChip || '', free: !!p.labelFree, text };
}

export function titleTextField(): unknown[] {
    const chip = ['coalesce', ['get', 'labelChip'], ''];
    const free = ['boolean', ['get', 'labelFree'], false];
    const rest = ['coalesce', ['get', 'labelRest'], ''];
    const price = ['coalesce', ['get', 'labelPrice'], ''];
    const hasChip = ['!=', chip, ''];
    // Raden har info (labelTimeWithInfo satte den), se labelInfoRow.
    const info = ['any', hasChip, free, ['!=', rest, '']];
    // Texten efter chipen: arrangör · pris på bildbrickan, bara priset annars.
    const after = ['case', STOR, rest, price];
    const hasRow = ['case',
        ['==', ['coalesce', ['get', 'labelTime'], ''], ''], false,
        info, ['any', hasChip, free, ['!=', after, '']],
        true];
    // I LINJE MED TIDSCHIPET (#414, Josef 9/12: "om det bara står 440 Kr den
    // texten måste upp lite för att vara aligned med tiden"): chipen är högre
    // än den mindre texten, och MapLibre bottenlinjerar varje del mot raden -
    // texten efter chipet hamnade för lågt. Chipen och texten på tidsraden
    // centreras mot radens högsta del (format-uttryckets vertical-align).
    const mitt = { 'vertical-align': 'center' };
    return [
        'format',
        ['get', 'labelTitle'], {},
        ['case', hasRow, '\n', ''], {},
        // Tiden och Gratis som chip-bilder; rader utan chip får den
        // genomskinliga platshållaren (en bild måste alltid anges).
        ['image', ['case', ['all', hasRow, hasChip], ['concat', CHIP_TIME_PREFIX, chip], CHIP_NONE_IMAGE]], mitt,
        ['case', ['all', hasRow, free], ' ', ''], mitt,
        ['image', ['case', ['all', hasRow, free], CHIP_FREE_IMAGE, CHIP_NONE_IMAGE]], mitt,
        // Texten på samma rad: med info texten efter chipen, utan info hela
        // tidsraden som förut ("om 3 h").
        ['case',
            ['!', hasRow], '',
            info, ['case', ['!=', after, ''], ['concat', ' ', after], ''],
            ['coalesce', ['get', 'labelTime'], '']],
        {
            'font-scale': LABEL_TIME_FONT_SCALE,
            'text-color': ['case', info, LABEL_TIME_COLOR, ['boolean', ['get', 'labelSoon'], false], LABEL_TIME_SOON_COLOR, LABEL_TIME_COLOR],
            ...mitt,
        },
    ];
}

// Etikettparet för DET EVENT brickan visar just nu. Regeln är enkel: texten
// följer alltid brickans synliga frame — en cyklande multibricka får sin
// etikett uppdaterad av cykel-pumpen i samma tick som emojin byter (aldrig en
// neutral "N evenemang"-text; "+N"-badgen bär redan antalet). plainData sätter
// representantens etikett som utgångsläge, spegelkällan skriver över med
// aktuell frame (se syncLabelSource i V2Map). `time` = labelTimeLeft för
// samma event (#270); utelämnad = ingen tidsrad.
export function eventLabels(title: string, category: string | undefined, time: LabelTime | null = null): EventLabelProps {
    return {
        labelCat: categoryLabel(category), labelTitle: truncateLabel(title),
        labelTime: time?.text ?? '', labelSoon: time?.soon ?? false,
        labelChip: time?.chip ?? '', labelFree: time?.free ?? false, labelRest: time?.rest ?? '',
        labelPrice: time?.price ?? '',
    };
}

// Önske-brickornas etiketter ("wish:"-nycklar): kategorinivån säger bara att
// det är en önskan, titelnivån visar vad som önskas. Önskningar har ingen tid.
export function wishLabels(title: string): EventLabelProps {
    return { labelCat: 'Önskan', labelTitle: truncateLabel(`Önskas: ${title}`), labelTime: '', labelSoon: false, labelChip: '', labelFree: false, labelRest: '', labelPrice: '' };
}

// Spegelkällans innehåll: de features vars reveal-opacity passerat 0.5 och som
// inte är passerade ("har varit"-grupper står som prickar — text över en släckt
// bricka vore en svävande etikett). Ren funktion över vanliga strukturer så den
// kan testas utan Mapbox; V2Map matar in plainFeaturesRef ∩ revealWrittenRef.
export function labelFeaturesFrom<
    F extends { properties: { key: string; past: boolean } },
>(features: F[], litOps: Map<string, number>): F[] {
    return features.filter(f => (litOps.get(f.properties.key) ?? 0) > 0.5 && !f.properties.past);
}
