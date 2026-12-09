// ── Brick-utseende: färger, emoji och GL-bildbakning för eventmarkörerna ────
// Ren, React-fri modul. Här bor allt som avgör HUR en eventbricka ser ut:
//   • eventEmoji/groupKeyOf — gemensamma uppslag som V2Map använder överallt
//     (samma logik i GL-lagret, DOM-synken och multi-event-listan).
//   • brickaBodyHex/brickaBodyBg — kroppens kategori-/källfärg.
//   • makeBrickaImageData — bakar brickan som ImageData till GL-symbol-lagret.
//
// Tusentals event som DOM-element gör att MapLibre måste skriva om transform på
// varje element varje frame → kartan laggar. Lösning: rendera de VANLIGA eventen
// som ETT GPU symbol-lager. Varje markör är en bild (nål-bricka + emoji) bakad en
// gång per unik emoji. DOM-brickor används bara för de få "speciella" (valt/
// sparat/eget/guld/grupp/inom-timme), som behöver rik interaktion/animation.
//
// Brickan är en enkel nål-droppe: en rundad kvadrat med tre runda hörn + en spets
// (roterad 45° så spetsen pekar rakt nedåt mot koordinaten). Mörk gradient + tunn
// ljus kant, med emojin centrerad i kroppen. Ingen separat nål/streck under —
// spetsen ÄR nålen. icon-anchor:'bottom' sätter spetsen ~pad ovanför nederkanten,
// dvs. i praktiken på koordinaten.

import { isVadkulHostedEvent, LinkEvent } from '../../types';
import { EVENT_CATEGORIES, EventCategoryType, emojiForCategory } from '../../utils/categories';
import { starPoints, STAR_TIER_COLORS, type StarTier } from '../../utils/starTier';
import * as iconsMod from '../../utils/brickaIcons';
import type { BrickaIconName } from '../../utils/brickaIcons';
import type { BrickaSymbolStyle } from '../../utils/brickaSymbolStyle';

export const ONE_HOUR_MS = 60 * 60 * 1000;

// ── Bakade brickans mått ───────────────────────────────────────────────────
// Kroppen (S) och luften runt den (pad, för kant + skugga). Bilden ankras
// 'bottom' i GL-lagret → BILDENS nederkant ligger på koordinaten och spetsen
// hamnar `pad` px ovanför den. Avståndet från koordinaten upp till kroppens
// MITT är därför pad + halva diagonalen. DOM-brickan (som ritas ovanpå GL-
// brickan för den valda gruppen) måste räkna med samma tal för att hamna exakt
// över — annars sticker GL-brickan upp ovanför den. Multipliceras med lagrets
// icon-size.
export const BRICKA_IMG_S = 40;
export const BRICKA_IMG_PAD = 7;
// Emojins andel av kroppen. 0.68 (≈27 px) efter läsbarhetsfeedback (24/8:
// 72-årig testare såg inte vad brickorna var). Geometri: kroppen är en 45°-
// roterad kvadrat med tre hörnradier r=S/2 → i praktiken en cirkel med radie
// S/2; största oroterade kvadrat som ryms är S·√2/2 ≈ 28,3 px. Gå ALDRIG över
// 0.68 utan ny geometrikoll — breda VS16-glyfer (🍽️/🛍️) klipps annars.
export const BRICKA_EMOJI_SCALE = 0.68;
export const BRICKA_CENTER_ABOVE_COORD = BRICKA_IMG_PAD + (BRICKA_IMG_S * Math.SQRT2) / 2;

// En grupp "börjar inom 1 timme" om något event startar i framtiden men inom en
// timme. Samma villkor ger DOM-brickan dess orange ram och GL-pricken sin orange
// fyllning — dela helpern så de aldrig glider isär.
export function groupStartsWithinHour(group: LinkEvent[], nowMs: number): boolean {
    return group.some(e => e.time && e.time.getTime() > nowMs && e.time.getTime() - nowMs <= ONE_HOUR_MS);
}

// Event utan klockslag (hasSpecificTime false, tid 00:00) vet vi inte NÄR på
// dagen de är — de visas som "Idag" och räknas som aktuella fram till kl 20,
// sedan "har varit". Midnatt som gräns höll dem "levande" hela kvällen.
export const NO_TIME_PAST_HOUR = 20;

// Tidpunkten då eventet SLUTAR räknas som aktuellt: start + 1 h
// (standardlängden, samma som EventCard/SavedSection), eller kl 20 sin dag för
// event utan klockslag (NO_TIME_PAST_HOUR ovan). null = passerar aldrig (event
// helt utan tid). Egen funktion för att gränsen ska gå att FÖRUTSE och inte
// bara utvärderas mot ett "nu" — se latestPastAt nedan.
export function eventPastAt(e: LinkEvent): number | null {
    if (!e.time) return null;
    if (e.hasSpecificTime === false) {
        const cutoff = new Date(e.time);
        cutoff.setHours(NO_TIME_PAST_HOUR, 0, 0, 0);
        return cutoff.getTime();
    }
    return e.time.getTime() + ONE_HOUR_MS;
}

// Ett event "har varit": dess gräns (eventPastAt) har passerat.
export function isEventPast(e: LinkEvent, nowMs: number): boolean {
    const at = eventPastAt(e);
    return at !== null && at <= nowMs;
}

// Tidpunkten då HELA listan har varit — när det SISTA eventet slocknar.
// Infinity för tom lista eller om något event aldrig passerar (utan tid), så
// att `now >= latestPastAt(list)` aldrig blir sant av misstag (samma
// length > 0-vakt som groupIsPast).
//
// Skalären gör "allt har redan varit" mätbart med en klocka i stället för en
// omräkning av hela listan varje sekund: räkna om bara när LISTAN ändras,
// jämför sedan nu mot talet.
export function latestPastAt(events: LinkEvent[]): number {
    if (events.length === 0) return Infinity;
    let last = 0;
    for (const e of events) {
        const at = eventPastAt(e);
        if (at === null) return Infinity;
        if (at > last) last = at;
    }
    return last;
}

// Gruppens markör dämpas (50 % opacity) först när ALLA event i gruppen har varit.
export function groupIsPast(group: LinkEvent[], nowMs: number): boolean {
    return group.length > 0 && group.every(e => isEventPast(e, nowMs));
}

// Grupp-nyckel: event på (nästan) samma koordinat delar markör. 4 decimaler ≈ 11 m.
export function groupKeyOf(lat: number, lng: number): string {
    return `${lat.toFixed(4)},${lng.toFixed(4)}`;
}

// Eventets visnings-emoji: egen vald emoji i första hand, annars kategorins
// standard-emoji (okänd kategori → 'other'), sist generisk biljett.
export function eventEmoji(ev: LinkEvent): string {
    return ev.emoji || emojiForCategory(ev.category);
}

// ── EGNA IKONER I STÄLLET FÖR EMOJI (#367, standard sedan #371) ──────────────
// Josef 8/12 2026 efter provet i dev: "skitbra ikoner. ha dem nu istället" -
// de vita ikonerna ('linje') är brickans symbol i produktion. Stilen är ett
// modulvärde som V2Map sätter ur sin symbolStyle-prop; proppen ändras bara
// av testknappen i `npm run dev` (IconTestButton på sidan), som fortfarande
// kan växla till emoji och till plattan för jämförelse.
// Ikonerna och vilken emoji som får vilken bor i utils/brickaIcons. En emoji
// utan ikon och utan kategori får Övrigts ikon (#421) - emoji ritas bara i
// dev-provets emoji-stil.
let symbolStyle: BrickaSymbolStyle = 'linje';
export function setBrickaSymbolStyle(style: BrickaSymbolStyle): void { symbolStyle = style; }
export function getBrickaSymbolStyle(): BrickaSymbolStyle { return symbolStyle; }


/**
 * Början på en brickas bild-id: `bricka:<färg>:<emoji>`. Stilen står med när
 * den inte är emoji (`bricka@linje:...`), så en bricka bakad med ikon aldrig
 * återanvänder emojibilden ur cachen eller tvärtom.
 */
export function brickaBaseId(emoji: string, color?: string | null): string {
    const tag = symbolStyle === 'emoji' ? '' : `@${symbolStyle}`;
    return color ? `bricka${tag}:${color}:${emoji}` : `bricka${tag}:${emoji}`;
}

// Ikonen för en bricka i den valda stilen, eller null = rita emojin (bara
// dev-provets emoji-stil). VADKUL-värdade event delar grönt med Marknad, så
// deras färg pekar inte ut någon kategori - utan egen ikon för emojin får de
// Övrigts ikon (#421).
function brickaIconName(emoji: string, bodyColor?: string | null): BrickaIconName | null {
    if (symbolStyle === 'emoji') return null;
    return iconsMod.brickaIconFor(emoji, bodyColor === USER_EVENT_HEX ? null : bodyColor);
}

/** Stjärn-gåvans och boostens guldstjärna (#439) - samma metallskiftning som silvret. */
const GIFT_STAR_COLORS = { light: '#fef3c7', mid: '#fbbf24', dark: '#d97706', edge: '#92400e' };

/**
 * En ritad femuddig stjärna med metallskiftning och mörk kontur, centrerad i
 * (x, y): konturen stryks först så fyllningen täcker dess inre halva. Delas
 * av silverstjärnan (#365) och guldstjärnan som ersatte ⭐-emojin (#439).
 */
function drawMetalStar(ctx: CanvasRenderingContext2D, x: number, y: number, R: number, S: number, c: { light: string; mid: string; dark: string; edge: string }): void {
    ctx.save();
    ctx.translate(x, y);
    ctx.beginPath();
    starPoints(R).forEach(([px, py], i) => (i === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py)));
    ctx.closePath();
    ctx.lineJoin = 'round';
    ctx.shadowColor = 'rgba(0,0,0,0.35)';
    ctx.shadowBlur = 2;
    ctx.shadowOffsetY = 1;
    ctx.lineWidth = S * 0.07;
    ctx.strokeStyle = c.edge;
    ctx.stroke();
    ctx.shadowColor = 'transparent';
    const metal = ctx.createLinearGradient(-R, -R, R, R);
    metal.addColorStop(0, c.light);
    metal.addColorStop(0.5, c.mid);
    metal.addColorStop(1, c.dark);
    ctx.fillStyle = metal;
    ctx.fill();
    ctx.restore();
}

/** Fyruddig gnista kring origo (yttre radie r, midjan k·r) - önskans märke. */
function sparklePath(ctx: CanvasRenderingContext2D, ox: number, oy: number, r: number, k = 0.26): void {
    const m = r * k;
    ctx.moveTo(ox, oy - r);
    ctx.quadraticCurveTo(ox + m, oy - m, ox + r, oy);
    ctx.quadraticCurveTo(ox + m, oy + m, ox, oy + r);
    ctx.quadraticCurveTo(ox - m, oy + m, ox - r, oy);
    ctx.quadraticCurveTo(ox - m, oy - m, ox, oy - r);
    ctx.closePath();
}

/**
 * Önskans märke (#439): en stor och en liten gnista i ljust guld med varm
 * kontur, i stället för ✨-emojin. Centrerad kring den stora gnistan.
 */
function drawWishSparkle(ctx: CanvasRenderingContext2D, x: number, y: number, R: number): void {
    ctx.save();
    ctx.beginPath();
    sparklePath(ctx, x - R * 0.15, y + R * 0.1, R * 1.05);
    sparklePath(ctx, x + R * 0.8, y - R * 0.75, R * 0.48);
    ctx.lineJoin = 'round';
    ctx.shadowColor = 'rgba(88,28,135,0.4)';
    ctx.shadowBlur = 2;
    ctx.shadowOffsetY = 1;
    ctx.lineWidth = R * 0.32;
    ctx.strokeStyle = '#a16207';
    ctx.stroke();
    ctx.shadowColor = 'transparent';
    const glow = ctx.createLinearGradient(x - R, y - R, x + R, y + R);
    glow.addColorStop(0, '#fef9c3');
    glow.addColorStop(0.5, '#fde047');
    glow.addColorStop(1, '#f59e0b');
    ctx.fillStyle = glow;
    ctx.fill();
    ctx.restore();
}

const iconPathCache = new Map<BrickaIconName, Path2D>();
function drawBrickaIcon(ctx: CanvasRenderingContext2D, name: BrickaIconName, cx: number, cy: number, box: number, ink: string, shadow: boolean): void {
    let path = iconPathCache.get(name);
    if (!path) { path = new Path2D(iconsMod.BRICKA_ICON_PATHS[name]); iconPathCache.set(name, path); }
    const k = box / iconsMod.BRICKA_ICON_GRID;
    ctx.save();
    ctx.translate(cx - box / 2, cy - box / 2);
    ctx.scale(k, k);
    ctx.lineWidth = iconsMod.BRICKA_ICON_STROKE;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = ink;
    if (shadow) {
        ctx.shadowColor = 'rgba(0,0,0,0.3)';
        ctx.shadowBlur = 3;
        ctx.shadowOffsetY = 1.5;
    }
    ctx.stroke(path);
    ctx.restore();
}

/**
 * Sätt DOM-markörens symbol (.pin-emoji): emojin som text, eller i ikon-
 * stilarna en SVG i `ink`. Rör inte DOM:en när symbolen redan är rätt, så
 * den kan anropas vid varje synk. Emojin sätts med textContent (fältet kommer
 * från användare och AI-audit); SVG-strängen bär bara egna data.
 */
export function setPinSymbol(el: Element, ev: LinkEvent, ink: string): void {
    const emoji = eventEmoji(ev);
    const name = brickaIconName(emoji, brickaBodyHex(ev));
    const key = name ? `${name}|${ink}` : `emoji|${emoji}`;
    if (el.getAttribute('data-symbol') === key) return;
    el.setAttribute('data-symbol', key);
    if (name) el.innerHTML = iconsMod.brickaIconSvgHtml(name, 24, ink);
    else el.textContent = emoji;
}

// Hex → [r,g,b]. Stödjer både #rgb och #rrggbb.
function parseHex(h: string): [number, number, number] {
    const s = h.replace('#', '');
    const n = s.length === 3 ? s.split('').map(c => c + c).join('') : s;
    return [parseInt(n.slice(0, 2), 16), parseInt(n.slice(2, 4), 16), parseInt(n.slice(4, 6), 16)];
}
// Blanda två hex-färger (t = 0 → a, t = 1 → b) och returnera en rgb(a)-sträng.
function mixHex(a: string, b: string, t: number, alpha = 1): string {
    const pa = parseHex(a), pb = parseHex(b);
    const ch = (i: number) => Math.round(pa[i] + (pb[i] - pa[i]) * t);
    return alpha >= 1
        ? `rgb(${ch(0)},${ch(1)},${ch(2)})`
        : `rgba(${ch(0)},${ch(1)},${ch(2)},${alpha})`;
}
// En hex-färg med alfa som rgba()-sträng.
function withAlpha(hex: string, alpha: number): string {
    const [r, g, b] = parseHex(hex);
    return alpha >= 1 ? hex : `rgba(${r},${g},${b},${alpha})`;
}

// BRICK-KROPPENS GENOMSKINLIGHET (ägarbeslut 31/8): brickorna ska ligga lite
// "i" kartan i stället för att klistras ovanpå den.
//
// Gäller NORMALKROPPEN — kategorifärgad (sourceGradientCss) och mörk standard
// (BRICKA_DARK_BG). EMFAS-LÄGENA står kvar solida med flit: guld (boost/TM),
// sparat-vitt och valt ska INTE tunnas ut, de är brickor man ska lägga märke
// till. Önskebrickorna har sin egen, kraftigare alfa sedan tidigare.
// (DOM-brickans hårdkodade gröna gradient för VADKUL-värdade är också opak —
// skillnaden mot GL-bildens 0.9 är osynlig, och GL-vägen används knappt för
// dem: egna event är alltid DOM-brickor via isSpecialGroup.)
//
// Emojin ritas ALLTID opakt ovanpå: alfat sitter i plattans gradient, inte på
// hela bilden. Skruva ALDRIG på icon-opacity i stället — då tonas emojin med.
export const BRICKA_BODY_ALPHA = 0.9;

// En källfärgs brick-gradient (ljus → bas → mörk) som CSS-sträng för DOM-brickan.
// alpha lämnas 1 av ytor som INTE är brickor — filterkolumnens cirklar ska vara
// solida.
export function sourceGradientCss(color: string, alpha = 1): string {
    return `linear-gradient(145deg, ${mixHex(color, '#ffffff', 0.22, alpha)} 0%, ${withAlpha(color, alpha)} 55%, ${mixHex(color, '#000000', 0.32, alpha)} 100%)`;
}

// Standardbrickans mörka gradient (event utan kategorifärg / stora källor).
export const BRICKA_DARK_BG = `linear-gradient(145deg, ${withAlpha('#344256', BRICKA_BODY_ALPHA)} 0%, ${withAlpha('#1e293b', BRICKA_BODY_ALPHA)} 55%, ${withAlpha('#16202e', BRICKA_BODY_ALPHA)} 100%)`;

// Brick-kroppens kategori-/källfärg för ETT event i normaltillstånd → sin
// kategoris markerHex (okänd kategori → mörk standardbricka via null). Opt-in-
// källorna (PRO/Svenska kyrkan) följer samma regel som allt annat: när
// användaren aktiverat dem integreras de visuellt med sin vanliga kategorifärg
// (ingen egen mörk källbricka längre).
//
// (En vända 31/8 stängde AV kategorifärgerna här — alla brickor mörka, för
// läsbarhetens skull — men ägaren backade den samma kväll: "vi byter tillbaka
// till färgerna som de var innan". Föreslå den inte igen utan att bli ombedd.)
//
// Delas av GL-lagret, DOM-synken, slideshow-cyclern och vald-grupp-bläddringen
// så bakgrunden ALLTID matchar det event som faktiskt visas i en multi-event-
// bricka (förr frös färgen på gruppens FÖRSTA event). Smaragdgrön bas för
// användarskapade event (samma gröna som skapa-flödet och DOM-markörens
// gradient) — delad av GL- och DOM-brickan så eget-eventfärgen aldrig glider
// isär.
export const USER_EVENT_HEX = '#059669';
export function brickaBodyHex(ev: LinkEvent): string | null {
    // VADKUL-värdade event: alltid smaragdgröna, oavsett kategori — de lyfts
    // fram som sajtens kärna (samma emfas som deras alltid-synliga bricka).
    // TIPS (användarskapade MED länk) räknas INTE som värdade — de ska smälta
    // in bland länk-eventen, inte se ut som egna arrangemang.
    if (isVadkulHostedEvent(ev)) return USER_EVENT_HEX;
    const catKey = ev.category && EVENT_CATEGORIES[ev.category] ? ev.category : 'other';
    return (EVENT_CATEGORIES[catKey as EventCategoryType] as { markerHex?: string }).markerHex ?? null;
}
export function brickaBodyBg(ev: LinkEvent): string {
    const hex = brickaBodyHex(ev);
    return hex ? sourceGradientCss(hex, BRICKA_BODY_ALPHA) : BRICKA_DARK_BG;
}

// VALD brickas färger (ägarbeslut 30/9, Josef: "kategorifärgen som är på
// eventmarkören som borderfärg, med samma skimmer" + "50% transparent med
// bakgrundsfärgen kvar ... inte så man ser kartan"). hex = brickans färg
// (brickaBodyHex, guld för boost/TM); null (ingen kategorifärg) → skiffer.
//  - body: brickans gradient på 50 % alfa - läggs över VITT (svart i mörkt
//    läge) av .pin-bubble-selected, så kroppen är ogenomskinlig.
//  - ringA/ringB: ramens svep (ringA → ringB → ringA, map-portal-sweep som
//    zoom-bannerns text). Mörkare → ljusare nyans av färgen, så ramen syns
//    både mot den bleka kroppen (ljust läge) och den mörka (mörkt läge) -
//    en topp halvvägs mot vitt hade smält ihop med den bleka kroppen.
export const SELECTED_RING_FALLBACK_HEX = '#475569';
export function selectedMarkerColors(hex: string | null): { body: string; ringA: string; ringB: string } {
    const base = hex ?? SELECTED_RING_FALLBACK_HEX;
    return {
        body: sourceGradientCss(base, 0.5),
        ringA: mixHex(base, '#000000', 0.2),
        ringB: mixHex(base, '#ffffff', 0.3),
    };
}

// Nål-prickens färg för ÖNSKE-brickor (samma lila familj som wish-gradienten).
export const WISH_DOT_HEX = '#8b5cf6';

// WebKit ritar emoji som slutar på variation selector-16 (U+FE0F, t.ex. 🍽️/🛍️)
// ~en halv advance till HÖGER om textAlign:'center'-punkten i canvas-fillText —
// emojin satt urknuffad i GL-brickan tills klicket bytte till DOM-brickan (vars
// textmotor centrerar rätt). Vi mäter var glyfens synliga pixlar faktiskt hamnar
// och korrigerar ritpunkten. Avvikelser ≤ 2 px lämnas: det är glyfens egen
// optiska asymmetri, samma som DOM-brickan visar — att "rätta" den skulle i
// stället flytta emojin vid klick. Cachen är nyckel per emoji (fonten är
// konstant: storleken kommer ur BRICKA_IMG_S).
const inkOffsetCache = new Map<string, number>();
function emojiInkOffsetX(emoji: string, font: string): number {
    const hit = inkOffsetCache.get(emoji);
    if (hit !== undefined) return hit;
    let off = 0;
    const M = 96; // rymmer glyfen (~24 px) + även stora felplaceringar
    const c = document.createElement('canvas');
    c.width = M;
    c.height = M;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    if (ctx) {
        ctx.font = font;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(emoji, M / 2, M / 2);
        const a = ctx.getImageData(0, 0, M, M).data;
        let minX = Infinity, maxX = -Infinity;
        for (let y = 0; y < M; y++) {
            for (let x = 0; x < M; x++) {
                if (a[(y * M + x) * 4 + 3] > 10) {
                    if (x < minX) minX = x;
                    if (x > maxX) maxX = x;
                }
            }
        }
        if (maxX >= minX) {
            const d = (minX + maxX) / 2 - M / 2;
            if (Math.abs(d) > 2) off = d;
        }
    }
    inkOffsetCache.set(emoji, off);
    return off;
}

// "+N"-badgen bakas IN i brick-bilden (makeBrickaImageData nedan): vit pill
// med mörk siffra i brickans ÖVRE HÖGRA hörn (samma look som stadssidornas
// antal-bubbla i CityMapHeroCanvas och DOM-badgen .badge-count). Ett separat
// GL-lager (bakad cirkel + textlager) prövades och förkastades: MapLibre ritar
// lager i sin helhet — alla brickor, SEDAN alla siffror (och även inom ETT
// symbol-lager alla ikoner före all text) — så en skymd grannbrickas siffra
// målades ovanpå brickan framför och siffrorna hamnade i hög vid trängsel/
// utzoomat. Inbakad är bricka+siffra EN ikon som staplas atomiskt per
// symbol-sort-key.
export const COUNT_BADGE_D = 20;  // pillens höjd/min-bredd (matchar DOM-badgens 20 px)
// Badgens mittpunkt, relativt KOORDINATEN (spetsen), vid icon-size 1:
// brickkroppens övre högra hörn (kroppens mitt ligger BRICKA_CENTER_ABOVE_COORD
// ovanför, hörnet r·cos45° ut längs 45°-axeln — kroppen är i praktiken en
// cirkel med radie S/2) plus en liten knuff utåt/uppåt så pillen SITTER PÅ
// hörnet i stället för att hänga innanför det (ägarjustering 25/8).
const BADGE_NUDGE_X = 4;
const BADGE_NUDGE_Y = 5;
export const COUNT_BADGE_CORNER_X = (BRICKA_IMG_S / 2) * Math.SQRT1_2 + BADGE_NUDGE_X;
export const COUNT_BADGE_CORNER_Y = BRICKA_CENTER_ABOVE_COORD + (BRICKA_IMG_S / 2) * Math.SQRT1_2 + BADGE_NUDGE_Y;
// GL-brickornas icon-size vid stads-/gatuzoom (symbol-lagrets översta
// interpolate-steg). Bor HÄR för att badgen bakas kompenserad (÷ värdet) så
// pill och siffra blir exakt 20/13 px vid stadszoom — DOM-badgen är matchad
// 13 px just för att GL→DOM-bytet vid klick inte ska krympa siffran. Delas
// med V2Map (lagerdefinitionen + DOM-markörens offsetberäkning).
export const GL_ICON_SIZE_TOP = 0.98;
// Hela icon-size-kurvan (zoom, storlek) för GL-brickorna. Delas av brick-
// lagret, z-växlingens spegel och etiketternas krocklager (#204) - krockytan
// måste växa exakt som brickan, annars hamnar titlarna under kanten.
// DEN VALDA BRICKAN ÄR DUBBELT SÅ STOR (#270, ägarbeslut 22/11, Josef: "när
// man har en vald så ska den bli typ 2x så stor, alltså så man verkligen ser
// vilken det är som man är på när man klickar nästa") - ERSÄTTER 15 % från
// 30/9. DOM-markörens skala i V2Map; växer runt bottom center, så spetsen
// står kvar på koordinaten. Etikettlagren räknar med samma tal
// (v2MapLabel: krockrutan under den valda och dess titel bara under spetsen).
export const SELECTED_MARKER_SCALE = 2;
// DOM-brickans kropp i px (.pin-bubble) - GL-brickans är BRICKA_IMG_S.
export const DOM_BRICKA_BODY_PX = 44;
/**
 * BILDBRICKORNAS EGEN STORLEK (#383, Josef 8/12: "bilderna är för små. kan du
 * göra dem i dess egna storlek?"): brickor som pågår eller börjar inom 2 h och
 * bär eventets bild är större än en vanlig bricka. Bakas i motsvarande högre
 * upplösning (V2Map bakeSingleIcon), så bilden blir skarp; etikettlagren,
 * krockrutan, klickytan, hoverbubblan och sammanslagningens radie räknar med den.
 *
 * LIKA STOR SOM DEN VALDA SYMBOLBRICKAN (#404, ägarbeslut 9/12, Josef: "gör så
 * de är större. även de eventuella cirklar. Man ser vilken man valt för det är
 * med en vit pratbubbla under ju ... De kan vara lika stora som när den är vald
 * fast det är en symbol. men när den är vald så är den så stor som när det är
 * vald och med bild"): kroppen är på skärmen lika stor som den valda
 * DOM-brickan utan bild (SELECTED_MARKER_SCALE x DOM_BRICKA_BODY_PX) vid full
 * ikonstorlek (zoom 13 och inåt), ungefär 2,24. Cirklarna vid sidan bakas i
 * samma skala och växer med. Den valda med bild är fortfarande störst
 * (PHOTO_GROW i v2MapSelectedInfo) och har den vita infobubblan under. Var 1,6,
 * mellan vanlig och vald.
 */
export const PHOTO_BRICKA_SCALE = (SELECTED_MARKER_SCALE * DOM_BRICKA_BODY_PX) / (BRICKA_IMG_S * GL_ICON_SIZE_TOP);

export const GL_ICON_SIZE_STOPS: ReadonlyArray<readonly [number, number]> = [
    [4, 0.78], [9, 0.9], [13, GL_ICON_SIZE_TOP],
];

/**
 * BRICKANS TOPP OVANFÖR KOORDINATEN i skärm-px vid `zoom` (#403): kroppens
 * översta hörn eller "+N"-pillens överkant, det som sticker upp mest. `big` =
 * bildbrickan (PHOTO_BRICKA_SCALE). Hoverbubblan ställer sig ovanför den, så
 * den aldrig täcker bilden (Josef 9/12: "den måste vara högre upp för att inte
 * vara ivägen").
 */
export function brickaTopAboveCoordPx(zoom: number, big = false): number {
    const bodyTop = BRICKA_CENTER_ABOVE_COORD + (BRICKA_IMG_S * Math.SQRT2) / 2;
    const pillTop = COUNT_BADGE_CORNER_Y + COUNT_BADGE_D / GL_ICON_SIZE_TOP / 2;
    return Math.max(bodyTop, pillTop) * interpolateZoomStops(GL_ICON_SIZE_STOPS, zoom) * (big ? PHOTO_BRICKA_SCALE : 1);
}

// Linjär interpolation mellan zoomsteg, som MapLibres
// ['interpolate', ['linear'], ['zoom'], ...]: konstant utanför ändarna.
export function interpolateZoomStops(stops: ReadonlyArray<readonly [number, number]>, zoom: number): number {
    if (zoom <= stops[0][0]) return stops[0][1];
    for (let i = 1; i < stops.length; i++) {
        const [z1, v1] = stops[i];
        if (zoom <= z1) {
            const [z0, v0] = stops[i - 1];
            return v0 + (v1 - v0) * (zoom - z0) / (z1 - z0);
        }
    }
    return stops[stops.length - 1][1];
}

// Samma steg som MapLibre-uttryck - så lagren och testerna läser EN källa.
export function zoomStopsExpr(stops: ReadonlyArray<readonly [number, number]>): ['interpolate', ['linear'], ['zoom'], ...number[]] {
    return ['interpolate', ['linear'], ['zoom'], ...stops.flatMap(([z, v]) => [z, v])];
}
// Extra luft på canvasens SIDOR: badge-pillen sticker ut utanför brickhörnet
// (och blir bredare vid 2–3 siffror). Läggs symmetriskt på båda sidor så
// bottom-center-ankaret (spetsen) inte flyttas.
const BADGE_SIDE_PAD = 6;

// ── Bildcirklarna vid sidan (#383) ──────────────────────────────────────────
/**
 * BILDCIRKLARNA VID SIDAN (#383, Josef 8/12 kväll: "när det finns 2 som är
 * inom 2 timmar som är nästan på varandra. då blir bläddringen för snabb och
 * man ser inte alltid. kan du inte göra en av dem till en cirkel med bilden i.
 * så att den syns på någon av sidorna, men man ser att den refererar till den
 * platsen. Så kan vi se fler fulla bilder"): har en hög två eller fler event
 * som pågår eller börjar snart, med bild, står bildbrickan STILL på det första
 * och nästa visas som en rund bild vid sidan av kroppen (ett tredje på andra
 * sidan), med en tunn vit lina ner till spetsen - samma plats. Ersätter
 * bläddringen mellan bilderna. Fler än så syns bara i "+N". Sedan #399 står
 * nästa till VÄNSTER (brickaSatCenter), och högen kan samla bildbrickor från
 * flera platser som ligger på varandra (v2MapPhotoMerge).
 *
 * Cirklarna bakas in i brickans egen bild (bredare canvas, symmetriskt så
 * spetsen står kvar på koordinaten), så de tänds, tonas, staplas och göms
 * exakt som brickan. Måtten är brickbildens logiska px (icon-size 1, före
 * PHOTO_BRICKA_SCALE) relativt koordinaten: `dx` åt sidan, `up` uppåt.
 * Placeringen går fri från "+N"-pillen (övre högra), silverstjärnan (övre
 * vänstra) och kategorimärket (nere till vänster).
 */
export const BRICKA_SAT_MAX = 2;
export const BRICKA_SAT_R = 13;
export const BRICKA_SAT_DX = 39;
export const BRICKA_SAT_UP = 26;
// Extra träffyta runt cirkeln (logiska px), som brickornas generösa klickyta.
const BRICKA_SAT_HIT_SLOP = 4;
// Luften cirklarna kräver på canvasens sidor: cirkelns ytterkant + ram och
// skugga, minus den halva bredd brickan redan har.
const SAT_SIDE_PAD = Math.ceil(
    BRICKA_SAT_DX + BRICKA_SAT_R + 5.5
    - (Math.round(BRICKA_IMG_S * Math.SQRT2 + BRICKA_IMG_PAD * 2) / 2 + BADGE_SIDE_PAD),
);

/**
 * Cirkel nr `i`:s mitt (0 = VÄNSTER, 1 = höger), i brickbildens px.
 * KARUSELLEN GÅR ÅT ANDRA HÅLLET (#399, Josef 9/12: "Sen ska det gå i motsatt
 * riktning så de bläddrar framåt"): cirkel 0 är nästa bild (photoCarouselFrames)
 * och står till vänster, så bilderna glider vänster -> mitten -> höger. Var
 * höger först (#383/#392).
 */
export function brickaSatCenter(i: number): { dx: number; up: number } {
    return { dx: (i === 0 ? -1 : 1) * BRICKA_SAT_DX, up: BRICKA_SAT_UP };
}

/**
 * Vilken av brickans `count` bildcirklar ligger under pekaren? `dx`/`dy` =
 * pekaren minus koordinaten i skärm-px (y nedåt), `scale` = brickans faktiska
 * skala (lagrets icon-size gånger PHOTO_BRICKA_SCALE). -1 = ingen.
 */
export function brickaSatAt(dx: number, dy: number, scale: number, count: number): number {
    const n = Math.min(count, BRICKA_SAT_MAX);
    for (let i = 0; i < n; i++) {
        const c = brickaSatCenter(i);
        if (Math.hypot(dx - c.dx * scale, dy + c.up * scale) <= (BRICKA_SAT_R + BRICKA_SAT_HIT_SLOP) * scale) return i;
    }
    return -1;
}

/** En bildcirkel att baka in: den laddade bilden (null = bara färgen) och ramens färg. */
export type BrickaSat = { img: HTMLImageElement | null; color?: string };
/**
 * Bildbrickans bild: miniatyren som laddad bild, eller originalet nerskalat
 * till en canvas (#426, v2MapBrickPhoto bestBrickPhoto).
 */
export type BrickaPhoto = HTMLImageElement | HTMLCanvasElement;
function photoSize(p: BrickaPhoto): { w: number; h: number } {
    // En canvas har ingen naturalWidth - då gäller width/height.
    const img = p as Partial<HTMLImageElement>;
    return { w: img.naturalWidth || p.width, h: img.naturalHeight || p.height };
}

// Ritar en bild mittbeskuren i en cirkel (banan måste redan vara satt).
/**
 * BILDRUTAN I BILDBRICKAN (#407): upprätt runt kroppens mitt täcker brickan
 * x -S/2..S/2 (cirkeln) och y -S/2 (toppen) ner till spetsen, S·√2/2 under
 * mitten. Bilden mittbeskärs ("cover") till den rutans proportion - lite
 * smalare än kvadraten, så den blir större och mer inzoomad.
 */
export function photoTipCover(iw: number, ih: number, S: number): { sx: number; sy: number; sw: number; sh: number; dx: number; dy: number; dw: number; dh: number } {
    const dw = S;
    const dh = S / 2 + (S * Math.SQRT2) / 2;
    const aspect = dw / dh;
    let sw = iw;
    let sh = ih;
    if (iw / ih > aspect) sw = ih * aspect; else sh = iw / aspect;
    return { sx: (iw - sw) / 2, sy: (ih - sh) / 2, sw, sh, dx: -S / 2, dy: -S / 2, dw, dh };
}

function drawCoverInPath(ctx: CanvasRenderingContext2D, img: HTMLImageElement, x: number, y: number, size: number): void {
    const iw = img.naturalWidth || img.width;
    const ih = img.naturalHeight || img.height;
    if (!(iw > 0 && ih > 0)) return;
    const side = Math.min(iw, ih);
    ctx.save();
    ctx.clip();
    ctx.drawImage(img, (iw - side) / 2, (ih - side) / 2, side, side, x, y, size, size);
    ctx.restore();
}

// Baka en bricka som ImageData för GL-symbol-lagret. bodyColor = kategori-/käll-
// färg (utelämnad → mörk standard); selected → DOM-markörens valda look (blek
// opak kropp + ram i brickans färg, se selBase nedan); saved → vit kropp
// + ljusblå ram (matchar DOM-markörens sparad-look); wish → "drömsk" önske-look:
// halvtransparent lila kropp, streckad vit kant + liten ritad gnista vid axeln;
// starred → stjärn-gåvans GULD-kropp + varm ljus kant + liten ritad guld-
// stjärna vid axeln (#439: inga emojis kvar på brickorna) (guld vinner
// över sparad-vitt — stjärnan är den starkare statusen). Alla brickor bakas med
// SAMMA mått (S/pad/DPR) — det är kravet för map.updateImage i emoji-cykel-
// pumpen, och därför är wish/starred grenar HÄR i stället för egna bakfunktioner
// (måtten kan aldrig glida isär). count > 1 → "+N"-pillen bakas in i hörnet
// (se COUNT_BADGE-kommentaren ovan för varför den inte är ett eget lager).
// gold = GULD-kropp UTAN ⭐ (Ticketmaster, ägarbeslut 1/9: "som boost-eventen")
// — ⭐-badgen förblir boostens/stjärngåvans kvitto och följer bara starred.
// tier = SILVERSTJÄRNAN (#365, Josef 8/12: någon har klickat på Anmäl;
// bronsen för visningar revs samma dag): en liten ritad stjärna vid
// VÄNSTRA axeln - den högra är "+N"-pillens. Rör varken kropp eller ram, och
// ritas inte på guld-⭐-brickor eller önskningar (anroparen skickar den inte
// då; bakningen vaktar ändå). Argumentet står SIST, efter dpr, så äldre
// positionella anrop (vadkul-apps baka-brickor.mjs) inte flyttas.
/** Ramens tjocklek (logiska px) för brickor i en favoritkategori (#271). */
export const BRICKA_FAV_BORDER_PX = 4;

/** Silverstjärnans yttre radie som andel av brickans sida (#365) -
 *  ungefär ⭐-emojins storlek vid andra axeln. */
export const BRICKA_TIER_STAR_R = 0.19;

/** Upplösningen brickorna bakas i (px per logisk px). Webben bakar alltid
 *  så här; vadkul-apps scripts/baka-brickor.mjs bakar den valda brickan i
 *  det dubbla (#340) via `dpr`-argumentet. */
export const BRICKA_DPR = 2.5;

// photo = BILDEN I BRICKAN (#383, ägarbeslut 8/12: brickor som pågår eller
// börjar inom 2 h, urvalet i v2MapBrickPhoto): omslagets miniatyr klipps in i
// kroppen, ramen står kvar i brickans färg och symbolen flyttar till ett runt
// märke nere till vänster (samma plats som den valda DOM-brickans .pin-cat,
// #377). Bilden måste vara laddad med CORS - annars kastar getImageData och
// anroparen får baka utan. Önskningar får aldrig bild. Samma mått som utan
// bild, så map.updateImage kan byta symbol mot bild på plats.
// sats = BILDCIRKLARNA VID SIDAN (#383, se BRICKA_SAT_MAX): högens nästa
// snart-event, högst två, med linor ner till spetsen. Bredare canvas.
export function makeBrickaImageData(emoji: string, bodyColor?: string, selected = false, saved = false, wish = false, starred = false, count = 0, gold = false, pop = false, fav = false, dpr = BRICKA_DPR, tier?: StarTier, photo?: BrickaPhoto | null, sats?: ReadonlyArray<BrickaSat>): { data: ImageData; pixelRatio: number } | null {
    if (typeof document === 'undefined') return null;
    const withPhoto = !!photo && !wish;
    const DPR = dpr;
    const S = BRICKA_IMG_S;      // brickans kropp (logiska px), nära DOM:ens 44
    const pad = BRICKA_IMG_PAD;  // luft för kant + skugga
    const diag = S * Math.SQRT2;
    // Bildcirklarna (#383) breddar canvasen på båda sidor - beror bara på att
    // de skickas med, aldrig på om bilderna laddat, så symbolbakningen och
    // bildbakningen av samma id får samma mått (kravet för updateImage).
    const satList = !wish && !selected && sats ? sats.slice(0, BRICKA_SAT_MAX) : [];
    const W = Math.round(diag + pad * 2) + BADGE_SIDE_PAD * 2 + (satList.length ? SAT_SIDE_PAD * 2 : 0);
    const H = Math.round(diag + pad * 2);
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(W * DPR);
    canvas.height = Math.round(H * DPR);
    // willReadFrequently: bilden läses ALLTID tillbaka med getImageData sist —
    // hinten håller canvasen i CPU-minne så readbacken slipper GPU-synken
    // (utan den kostade en bricka ~7–17 ms; ett dagbyte bakar ~150 nya).
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;
    ctx.scale(DPR, DPR);
    const cx = W / 2;
    const cy = H - pad - diag / 2; // kroppens mitt; spetsen hamnar ~pad ovanför nederkant

    // Linorna från bildcirklarna (#383) ner till spetsen ritas FÖRST, så
    // kroppen och kategorimärket ligger ovanpå och linan möts i spetsen -
    // cirkeln hör till samma plats.
    if (satList.length) {
        ctx.save();
        ctx.lineCap = 'round';
        ctx.lineWidth = 2;
        ctx.strokeStyle = '#ffffff';
        ctx.shadowColor = 'rgba(0,0,0,0.4)';
        ctx.shadowBlur = 2;
        ctx.shadowOffsetY = 1;
        for (let i = 0; i < satList.length; i++) {
            const c = brickaSatCenter(i);
            ctx.beginPath();
            ctx.moveTo(cx + c.dx, H - c.up);
            ctx.lineTo(cx, H - pad);
            ctx.stroke();
        }
        ctx.restore();
    }

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(Math.PI / 4); // 45° medurs → det spetsiga hörnet (br) pekar nedåt
    const r = S / 2;
    const anyCtx = ctx as CanvasRenderingContext2D & {
        roundRect?: (x: number, y: number, w: number, h: number, radii: number[]) => void;
    };
    ctx.beginPath();
    if (typeof anyCtx.roundRect === 'function') {
        anyCtx.roundRect(-S / 2, -S / 2, S, S, [r, r, 0, r]); // tl, tr, br(=spets), bl
    } else {
        ctx.rect(-S / 2, -S / 2, S, S);
    }
    const grad = ctx.createLinearGradient(-S / 2, -S / 2, S / 2, S / 2);
    // Sparad (gillad) bricka = ljus/vit kropp (matchar DOM-markörens vita bakgrund);
    // önskan = halvtransparent lila "dröm" (kartan skiner igenom → skiljs direkt
    // från riktiga event); annars källans/kategorins färg eller mörk standard.
    const goldBody = starred || gold;
    // VALD bricka = DOM-markörens look (ägarbeslut 30/9, selectedMarkerColors):
    // kroppen = brickans färg på 50 % ÖVER VITT (ogenomskinlig) och ramen i
    // brickans EGEN färg - guld räknas som webbens #f59e0b, färglös kategori
    // som skiffer. Ersätter den gamla vita ramen som levde kvar här i GL-
    // bakningen efter 30/9 (webben lägger DOM-markören ovanpå, men appens
    // förbakade brickor ritas härifrån och behöll fel look). Ringens svep
    // (ringA→ringB) går inte i en stillbild - ramen står i basfärgen.
    const selBase = selected && !wish
        ? (goldBody ? '#f59e0b' : bodyColor ?? SELECTED_RING_FALLBACK_HEX)
        : null;
    const stops = selBase
        ? [mixHex(selBase, '#ffffff', 0.22, 0.5), withAlpha(selBase, 0.5), mixHex(selBase, '#000000', 0.32, 0.5)]
        : wish
        ? ['rgba(221,190,254,0.80)', 'rgba(167,139,250,0.66)', 'rgba(109,40,217,0.58)']
        : goldBody
        ? ['#ffe9a3', '#f0b429', '#a8730a']
        : saved
        ? ['#ffffff', '#f3f6fa', '#e3e9f1']
        : bodyColor
        ? [mixHex(bodyColor, '#ffffff', 0.22, BRICKA_BODY_ALPHA), withAlpha(bodyColor, BRICKA_BODY_ALPHA), mixHex(bodyColor, '#000000', 0.32, BRICKA_BODY_ALPHA)]
        : [withAlpha('#344256', BRICKA_BODY_ALPHA), withAlpha('#1e293b', BRICKA_BODY_ALPHA), withAlpha('#16202e', BRICKA_BODY_ALPHA)];
    grad.addColorStop(0, stops[0]);
    grad.addColorStop(0.55, stops[1]);
    grad.addColorStop(1, stops[2]);
    if (selBase) {
        // Vitt under gradienten = DOM:ens `background: var(--sel-body), #ffffff`
        // - halvalfats-stoppen ovan blir då en OGENOMSKINLIG blek nyans.
        ctx.fillStyle = '#ffffff';
        ctx.shadowColor = 'rgba(0,0,0,0.35)';
        ctx.shadowBlur = 4;
        ctx.shadowOffsetY = 2;
        ctx.fill();
        ctx.shadowColor = 'transparent';
        ctx.fillStyle = grad;
        ctx.fill();
    } else {
        ctx.fillStyle = grad;
        ctx.shadowColor = wish ? 'rgba(88,28,135,0.28)' : 'rgba(0,0,0,0.35)';
        ctx.shadowBlur = 4;
        ctx.shadowOffsetY = 2;
        ctx.fill();
        ctx.shadowColor = 'transparent';
    }
    // Bilden (#383) i kroppen: klipps till samma bana som fyllningen och ritas
    // upprätt. (Förr en ruta lika stor som diagonalen, som skar bort en
    // tredjedel av bilden - Josef 8/12: "bilderna är för små".) HELA VÄGEN NER
    // TILL SPETSEN (#407, Josef 9/12: "Den kan förresten bilden vara hela vägen
    // ner till spetsen på bildeventbrickan, så blir bilden ännu mer inzoomad
    // eller större"): bildrutan täcker kroppens cirkel OCH spetsen under den
    // (photoTipCover), så bilden fyller hela brickan; förr fick spetsen
    // brickans färg. Banan står kvar efter restore, så ramen nedan stryks
    // ovanpå bilden.
    if (withPhoto && photo) {
        const { w: iw, h: ih } = photoSize(photo);
        if (iw > 0 && ih > 0) {
            const c = photoTipCover(iw, ih, S);
            ctx.save();
            ctx.clip();
            ctx.rotate(-Math.PI / 4);
            // Originalet (#426) skalas ner hit: hög kvalitet, annars blir
            // nerskalningen kornig.
            ctx.imageSmoothingEnabled = true;
            ctx.imageSmoothingQuality = 'high';
            ctx.drawImage(photo, c.sx, c.sy, c.sw, c.sh, c.dx, c.dy, c.dw, c.dh);
            ctx.restore();
        }
    }
    // Ram: vald = brickans egen färg (30/9, se selBase ovan); stjärnmärkt = varm
    // ljusgul kant mot guldkroppen; sparad = ljusblå (#5BA3CC, samma som DOM);
    // önskan = STRECKAD vit (drömlinje).
    // Vanliga brickor: en LJUSARE NYANS av kroppens egen färg (ägarbeslut 30/9,
    // Josef: "gör alla som inte är valda med en border med en ljusare nyans")
    // - kroppens gradient med en vit slöja på 55 %, samma blandning som DOM-
    // brickans kategorikant (rgba(255,255,255,0.55) över kroppen). 🔥 populär
    // = samma nyans, lite tjockare (Josef 10/9 + 30/9) - syns även med
    // filtret AV. (Förr: svag vit kant 0.28 och nästan opak vit för 🔥.)
    // FAVORITKATEGORI (#271, ägarbeslut 22/11: "de som jag valt ska ha
    // tjockare border"): samma ljusare nyans, tydligt tjockare (4 px) - går
    // före 🔥:s 3 px. Vald, guld, sparad och önskan behåller sina kanter.
    if (wish) ctx.setLineDash([5, 4]);
    const lineWidth = selected ? 3.5 : goldBody || saved ? 2.5 : fav && !wish ? BRICKA_FAV_BORDER_PX : pop ? 3 : 2;
    // Med bild minst 3 px, så brickans färg syns runt bilden (#383).
    ctx.lineWidth = withPhoto ? Math.max(lineWidth, 3) : lineWidth;
    if (selBase) {
        // Ramen i brickans egen färg (30/9) - inte den gamla vita.
        ctx.strokeStyle = selBase;
        ctx.stroke();
    } else if (selected || goldBody || saved || wish) {
        ctx.strokeStyle = selected ? '#ffffff' : goldBody ? '#fff3c4' : saved ? '#5BA3CC' : 'rgba(255,255,255,0.9)';
        ctx.stroke();
    } else {
        ctx.strokeStyle = grad;
        ctx.stroke();
        ctx.strokeStyle = 'rgba(255,255,255,0.55)';
        ctx.stroke();
    }
    ctx.restore();

    // MÄRKENA FÖRE SYMBOLEN (#439): stjärnan och gnistan ritas före ikonen,
    // så brickan blir exakt kroppen (med märket) plus ikonen ovanpå. Appen
    // sätter ihop sina brickor i den ordningen (vadkul-app lib/emojiBricka,
    // guldtestet i emojiBricka.test) - ritas märket sist skiljer de pixlar
    // där stjärnan når in i ikonens hörn (Fest, Familj).
    // Önskans gnista — svävar strax UTANFÖR kroppens övre högra axel (ryms i
    // canvasens hörn-triangel: |dx|+|dy| ≈ 0,84·S > halva diagonalen ≈ 0,71·S,
    // men klart innanför kanten W/2 ≈ 0,88·S). Ritad form, inte ✨-emojin (#439).
    if (wish) drawWishSparkle(ctx, cx + S * 0.42, cy - S * 0.42, S * BRICKA_TIER_STAR_R);

    // Stjärn-gåvans guldstjärna — samma axel-position som önskans gnista (wish
    // och starred förekommer aldrig på samma bricka: önskningar är inte riktiga
    // event). Ritad som silverstjärnan nedan, i guld, inte ⭐-emojin (#439).
    if (starred) drawMetalStar(ctx, cx + S * 0.42, cy - S * 0.42, S * BRICKA_TIER_STAR_R, S, GIFT_STAR_COLORS);

    // Emoji centrerad i kroppen (oroterad), med ink-korrigering för WebKits
    // VS16-felplacering (se emojiInkOffsetX).
    const emojiFont = `${Math.round(S * BRICKA_EMOJI_SCALE)}px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",system-ui,sans-serif`;
    ctx.font = emojiFont;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    // EGEN IKON i stället för emojin (#367, standard sedan #371; iconName är
    // null i emoji-stilen och när ikon saknas). 'linje' = vit ikon direkt
    // på kroppen - mörk nyans på de ljusa kropparna (vald, sparad) och på
    // guld. 'platta' = vit rund platta med ikonen i brickans färg.
    // Önskningarna ritar också ikonen (#439, Josef 9/12: "jag vill inte ha
    // några emoji ikoner kvar någonstans") - deras emoji är kategorins.
    const iconName = brickaIconName(emoji, bodyColor);
    if (withPhoto) {
        // KATEGORIMÄRKET (#383): runt, i brickans färg med vit kant, på
        // kroppens kant nere till vänster - stjärnorna och "+N" äger de övre
        // hörnen. Ikonen (eller emojin) vit i märket.
        const mr = S * 0.2;
        const mx = cx - S * 0.36;
        const my = cy + S * 0.36;
        ctx.save();
        ctx.beginPath();
        ctx.arc(mx, my, mr, 0, Math.PI * 2);
        ctx.fillStyle = goldBody ? '#f59e0b' : bodyColor ?? '#1e293b';
        ctx.shadowColor = 'rgba(0,0,0,0.35)';
        ctx.shadowBlur = 3;
        ctx.shadowOffsetY = 1;
        ctx.fill();
        ctx.shadowColor = 'transparent';
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = '#ffffff';
        ctx.stroke();
        ctx.restore();
        if (iconName) {
            drawBrickaIcon(ctx, iconName, mx, my, mr * 1.3, '#ffffff', false);
        } else {
            const badgeFont = `${Math.round(mr * 1.2)}px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",system-ui,sans-serif`;
            ctx.font = badgeFont;
            ctx.fillText(emoji, mx - emojiInkOffsetX(emoji, badgeFont), my);
        }
    } else if (iconName) {
        const darkInk = selBase
            ? mixHex(selBase, '#000000', 0.35)
            : goldBody ? '#5b3a06' : bodyColor ?? '#1e293b';
        if (symbolStyle === 'platta') {
            ctx.save();
            ctx.beginPath();
            ctx.arc(cx, cy, S * 0.36, 0, Math.PI * 2);
            ctx.fillStyle = '#ffffff';
            ctx.shadowColor = 'rgba(0,0,0,0.25)';
            ctx.shadowBlur = 3;
            ctx.shadowOffsetY = 1;
            ctx.fill();
            ctx.restore();
            drawBrickaIcon(ctx, iconName, cx, cy, S * 0.5, darkInk, false);
        } else {
            const light = !!selBase || goldBody || saved;
            drawBrickaIcon(ctx, iconName, cx, cy, S * 0.6, light ? darkInk : '#ffffff', !light);
        }
    } else {
        ctx.fillText(emoji, cx - emojiInkOffsetX(emoji, emojiFont), cy);
    }

    // Bildcirklarna (#383): eventets bild mittbeskuren i en cirkel, ramen i
    // eventets egen färg med samma ljusare nyans som brickornas kant. Utan
    // laddad bild står färgen ensam (samma mått ändå).
    for (let i = 0; i < satList.length; i++) {
        const sat = satList[i];
        const c = brickaSatCenter(i);
        const sx = cx + c.dx;
        const sy = H - c.up;
        const R = BRICKA_SAT_R;
        const ring = sat.color ?? '#1e293b';
        ctx.save();
        ctx.beginPath();
        ctx.arc(sx, sy, R, 0, Math.PI * 2);
        ctx.fillStyle = ring;
        ctx.shadowColor = 'rgba(0,0,0,0.35)';
        ctx.shadowBlur = 4;
        ctx.shadowOffsetY = 2;
        ctx.fill();
        ctx.shadowColor = 'transparent';
        if (sat.img) drawCoverInPath(ctx, sat.img, sx - R, sy - R, R * 2);
        ctx.lineWidth = 2.5;
        ctx.strokeStyle = ring;
        ctx.stroke();
        ctx.strokeStyle = 'rgba(255,255,255,0.55)';
        ctx.stroke();
        ctx.restore();
    }

    // Silverstjärnan (#365) vid VÄNSTRA axeln, spegelvänt mot ⭐/✨.
    // Ritad form (utils/starTier) med metallskiftning och mörk kontur:
    // konturen stryks först så fyllningen täcker dess inre halva.
    if (tier && !starred && !wish) {
        drawMetalStar(ctx, cx - S * 0.42, cy - S * 0.42, S * BRICKA_TIER_STAR_R, S, STAR_TIER_COLORS[tier]);
    }

    // "+N"-pillen — vit med mörk siffra i övre högra hörnet. Ritas SIST så den
    // ligger ovanpå ⭐/✨, precis som det gamla badge-lagret gjorde. Måtten
    // kompenseras ÷GL_ICON_SIZE_TOP → exakt 20 px pill / 13 px siffra vid
    // stadszoom = pixelmatchad mot DOM-badgen (.badge-count) vid GL→DOM-bytet.
    // Pillen växer i bredd med sifferantalet (samma min-width+padding-beteende
    // som DOM:ens pill); ≥100 kapas till "99+" som DOM-badgen.
    if (count > 1) {
        const comp = 1 / GL_ICON_SIZE_TOP;
        const D = COUNT_BADGE_D * comp;
        const label = count > 99 ? '99+' : String(count);
        ctx.font = `900 ${13 * comp}px system-ui,-apple-system,"Segoe UI",sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const pillW = Math.max(D, ctx.measureText(label).width + 8 * comp);
        const bx = cx + COUNT_BADGE_CORNER_X;
        const by = H - COUNT_BADGE_CORNER_Y; // koordinaten = bildens nederkant
        ctx.beginPath();
        if (typeof anyCtx.roundRect === 'function') {
            anyCtx.roundRect(bx - pillW / 2, by - D / 2, pillW, D, [D / 2]);
        } else {
            ctx.rect(bx - pillW / 2, by - D / 2, pillW, D);
        }
        ctx.fillStyle = '#ffffff';
        ctx.shadowColor = 'rgba(0,0,0,0.35)';
        ctx.shadowBlur = 3;
        ctx.shadowOffsetY = 1;
        ctx.fill();
        ctx.shadowColor = 'transparent';
        ctx.fillStyle = '#0f172a';
        ctx.fillText(label, bx, by);
    }

    return { data: ctx.getImageData(0, 0, canvas.width, canvas.height), pixelRatio: DPR };
}
