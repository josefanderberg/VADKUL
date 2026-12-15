/**
 * Skyltbilderna till platsskyltarna (#216, utseendet #225): varje platstyp är
 * ett vägmärke för serviceanläggning - blå platta med vit kantlinje, vitt fält
 * och svart motiv - på en stolpe. Josef 13/11: "designen på skyltarna ska vara
 * exakt som sådan info vägskyltar" och sedan "det ska ju vara exakt kopior men
 * lite mer teknade alltså skylten". MOTIVEN är därför vägmärkenas egna
 * (utils/poiSignPictograms), och SKYLTEN är tecknad: mörk kontur, runda hörn,
 * glans på plattan och en liten lutning ("Lekfull som brickorna"). Inga
 * emojier och ingen gul ram (formen från #216 är ersatt - bygg inte tillbaka).
 * Ritas på en canvas i webbläsaren första gången kartan ber om bilden
 * ('styleimagemissing'), så de överlever stilbyten och ingen sprite behöver
 * hämtas. Vilka skyltar som finns och var de står bestäms i utils/mapPoiSigns.
 */
import type * as maplibregl from 'maplibre-gl';
import { poiSignImageId, poiSignKeyFromImageId, type PoiSignKey } from '@/utils/mapPoiSigns';
import { POI_SIGN_PICTOGRAMS } from '@/utils/poiSignPictograms';

const PIXEL_RATIO = 2;
// Mått i CSS-px.
const PLATE = 30;
const OUTLINE = 1.5; // mörk tecknad kontur
const EDGE = 1.5; // vägmärkets vita kantlinje innanför konturen
// Vita fältet är 62,5 % av plattan, som på vägmärket (drawSignPlate).
const POLE_H = 9;
const POLE_W = 4;
const PAD = 5; // luft för skugga och lutning
const FOOT_PAD = 1; // stolpens fot står nästan i bildens nederkant = på platsen
const W = PLATE + PAD * 2;
const H = PAD + PLATE + POLE_H + FOOT_PAD;
/** Skylten lutar lite, kring stolpens fot (som står kvar på platsen). */
const TILT_RAD = -4 * Math.PI / 180;
// Vägmärkets blå (#0c479d), ljusare upptill för glansen.
const BLUE_TOP = '#2466c4';
const BLUE = '#0c479d';
const INK = '#0b2550';
const WHITE = '#ffffff';
const BLACK = '#000000';

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
}

/** Skyltbildens mått i CSS-px (stolpens fot står mitt i nederkanten). */
export const POI_SIGN_IMAGE = { width: W, height: H } as const;

/**
 * Rita skylten på en egen canvas. Exporterad för appens bakning
 * (vadkul-app/scripts/baka-skyltar.mjs, #234): appen har ingen canvas, så
 * samma ritkod sparas där som PNG i telefonens pixeltäthet.
 */
export function drawSignCanvas(key: PoiSignKey, pixelRatio: number = PIXEL_RATIO): HTMLCanvasElement | null {
    const cv = document.createElement('canvas');
    cv.width = W * pixelRatio;
    cv.height = H * pixelRatio;
    const ctx = cv.getContext('2d');
    if (!ctx) return null;
    ctx.scale(pixelRatio, pixelRatio);
    const cx = W / 2;
    const foot = H - FOOT_PAD;
    // Luta allt kring stolpens fot.
    ctx.translate(cx, foot);
    ctx.rotate(TILT_RAD);
    ctx.translate(-cx, -foot);
    const top = PAD;
    // Stolpen: från plattans underkant ner till platsen, med mörk kontur.
    ctx.fillStyle = INK;
    roundRect(ctx, cx - POLE_W / 2 - 1, top + PLATE - 2, POLE_W + 2, POLE_H + 2, 2);
    ctx.fill();
    ctx.fillStyle = '#9aa4b2';
    roundRect(ctx, cx - POLE_W / 2, top + PLATE - 2, POLE_W, POLE_H + 1, 1.5);
    ctx.fill();
    drawSignPlate(ctx, PAD, top, PLATE, key);
    return cv;
}

/**
 * Själva plattan med motivet, med övre vänstra hörnet i (x, y) och sidan
 * `size` CSS-px. Allt skalas från den vanliga skyltens 30 px (där blir
 * ritningen exakt som förut). Loggskylten (#332) bär en mindre platta som
 * matsymbol ovanför loggan (components/v2/v2MapLoggskyltar).
 */
export function drawSignPlate(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, key: PoiSignKey): void {
    const k = size / PLATE;
    const outline = OUTLINE * k;
    const field = size * 0.625;
    // Plattan: mörk kontur med mjuk skugga, vit kantlinje, blå botten.
    ctx.save();
    ctx.shadowColor = 'rgba(15,23,42,0.4)';
    ctx.shadowBlur = 3 * k;
    ctx.shadowOffsetY = 2 * k;
    ctx.fillStyle = INK;
    roundRect(ctx, x, y, size, size, 7 * k);
    ctx.fill();
    ctx.restore();
    ctx.fillStyle = WHITE;
    roundRect(ctx, x + outline, y + outline, size - outline * 2, size - outline * 2, 5.5 * k);
    ctx.fill();
    const inset = outline + EDGE * k;
    const blue = ctx.createLinearGradient(0, y, 0, y + size);
    blue.addColorStop(0, BLUE_TOP);
    blue.addColorStop(0.6, BLUE);
    ctx.fillStyle = blue;
    roundRect(ctx, x + inset, y + inset, size - inset * 2, size - inset * 2, 4 * k);
    ctx.fill();
    // Glansen: en ljus båge över plattans övre del.
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    roundRect(ctx, x + inset + 1.5 * k, y + inset + 1 * k, size - inset * 2 - 3 * k, 2.5 * k, 1.25 * k);
    ctx.fill();
    // Vita fältet med motivet, skalat från motivets egen ruta.
    const fx = x + (size - field) / 2;
    const fy = y + (size - field) / 2;
    ctx.fillStyle = WHITE;
    roundRect(ctx, fx, fy, field, field, 2 * k);
    ctx.fill();
    const { box, shapes } = POI_SIGN_PICTOGRAMS[key];
    ctx.save();
    roundRect(ctx, fx, fy, field, field, 2 * k);
    ctx.clip();
    ctx.translate(fx, fy);
    ctx.scale(field / box[2], field / box[2]);
    ctx.translate(-box[0], -box[1]);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const shape of shapes) {
        const color = shape.white ? WHITE : BLACK;
        const path = new Path2D(shape.d);
        if (shape.stroke) {
            ctx.strokeStyle = color;
            ctx.lineWidth = shape.stroke;
            ctx.stroke(path);
        } else {
            ctx.fillStyle = color;
            ctx.fill(path);
        }
    }
    ctx.restore();
}

function drawSign(key: PoiSignKey): ImageData | null {
    const cv = drawSignCanvas(key);
    if (!cv) return null;
    return cv.getContext('2d')?.getImageData(0, 0, cv.width, cv.height) ?? null;
}

/**
 * Lägg in skyltbilderna i kartan i förväg. Behövs där lagret läggs på en karta
 * som sedan står still (stadssidornas kartbild, #267): 'styleimagemissing'
 * kommer för sent för kaklet som redan lagts ut, och en stillastående karta
 * lägger aldrig ut det igen - då saknades alla skyltar utom någon enstaka.
 */
export function preloadPoiSignImages(map: maplibregl.Map, keys: readonly PoiSignKey[]): void {
    for (const key of keys) {
        const id = poiSignImageId(key);
        if (map.hasImage(id)) continue;
        const image = drawSign(key);
        if (image) map.addImage(id, image, { pixelRatio: PIXEL_RATIO });
    }
}

/** Koppla skyltbilderna till kartan. Returnerar en städfunktion. */
export function attachPoiSignImages(map: maplibregl.Map): () => void {
    const add = (id: string) => {
        const key = poiSignKeyFromImageId(id);
        if (!key || map.hasImage(id)) return;
        const image = drawSign(key);
        if (image) map.addImage(id, image, { pixelRatio: PIXEL_RATIO });
    };
    const onMissing = (e: { id: string }) => add(e.id);
    map.on('styleimagemissing', onMissing);
    return () => {
        try { map.off('styleimagemissing', onMissing); } catch { /* kartan är redan riven */ }
    };
}

/** Konturens färg och de runda hörnen, åt loggskylten (#332). */
export { INK as SIGN_INK, roundRect as signRoundRect };
