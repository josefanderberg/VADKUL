/**
 * Loggskyltarna på kartan (#332, del av #232): restauranger och kaféer som
 * prenumererar på skylten (99 kr/månad, #330) syns från zoom 14 som en lite
 * större skylt med sin logga och vägmärkets matsymbol liten ovanför. Josef
 * 1/12 2026: "de kan ju bli en lite större skylt och vara en liten matsymbol
 * lite över den skylten." Reglerna (listan, lagret, vad som döljs) bor i
 * kontraktets loggskyltar.ts.
 *
 * Listan hämtas en gång när kartan laddas (api/skyltar, CDN-cachad). Varje
 * skylt får en egen bild: matsymbolen (H6 Restaurang eller H5 Servering, samma
 * ritning som de vanliga skyltarna) ovanpå en vit tavla med loggan. Utan
 * godkänd logga står ställets namn på tavlan. Bilderna ritas klara innan
 * lagret läggs till, och läggs i igen efter varje stilbyte ('style.load'
 * bygger om lagren och tömmer bilderna), liksom källan, lagret och filtret som
 * döljer den vanliga skylten på samma ställe.
 *
 * En egen nål (#462, typen verksamhet) har symbolen bara när ägaren sagt att
 * den är en restaurang eller ett kafé (#508), även på huset. Samma ritning visar skylten på köpsidan innan man betalar
 * (ritaLoggskyltCanvas), så det man ser där är det som hamnar på kartan.
 */
import type * as maplibregl from 'maplibre-gl';
import {
    doljUnderLoggskyltar, lasLoggskyltar, LOGGSKYLT_LAYER_ID, LOGGSKYLT_LAYER_IDS, LOGGSKYLT_SOURCE_ID, loggskyltBildId, loggskyltGeoJson,
    loggskyltSymbol, loggskyltIdFranBild, loggskyltLayers, LOGGSKYLTAR_PATH, type Loggskylt,
} from '@/utils/loggskyltar';
import { POI_SIGN_CLOSE_LAYER_ID, POI_SIGN_LAYER_IDS } from '@/utils/mapPoiSigns';
import { laggSkyltValPa } from './v2MapSkyltVal';
import { PROVHUS_BEGART } from '@/utils/provhusLank';
import { namnOrd } from '@/utils/loggskyltNamn';
import { friBildRuta, PROVHUS, SPELHUS, SPELHUS_SYMBOL, spelhusHojd, spelhusYtor, type SkyltSymbol, type HusFarg } from '@vadkul/kontrakt';
import { drawSignPlate, SIGN_INK, signRoundRect } from './v2MapPoiSignImages';

const PIXEL_RATIO = 2;
// Mått i CSS-px. De vanliga skyltarna är 30 px plattor (40 x 45 med luft).
const SYMBOL = 20; // matsymbolen överst
const GAP = 2; // stolpen syns mellan symbolen och tavlan
const BOARD_W = 52;
const BOARD_H = 34;
const BOARD_OUTLINE = 1.5;
const LOGO_PAD = 3.5;
const POLE_H = 9;
const POLE_W = 4;
const PAD = 5; // luft för skugga och lutning
const FOOT_PAD = 1;
const W = BOARD_W + PAD * 2;
/** Höjden med symbolen överst, eller bara tavlan (en egen nål, #462). */
const höjd = (medSymbol: boolean) => PAD + (medSymbol ? SYMBOL + GAP : 0) + BOARD_H + POLE_H + FOOT_PAD;
/** Samma lilla lutning som de vanliga skyltarna. */
const TILT_RAD = -4 * Math.PI / 180;
/** Botten för en vit logga på genomskinlig botten (skyltkortets bg-slate-800). */
const MÖRK_BOTTEN = '#1e293b';
const TEXT_FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
/** Längst vi väntar på loggorna innan skyltarna ritas med namnet i stället. */
const LOGGA_TIDSGRÄNS_MS = 4000;

const NAMN_STORLEKAR = [10, 9, 8, 7];
/** Högst tre rader på tavlan (husskyltarnas serie, Josef 21/12: texten får inte kapas). */
const NAMN_RADER = 3;

/**
 * Måtten och färgerna, för servern som ritar samma skylt som färdig bild åt
 * appen (api/skyltar/bild, #333). Ändras ritningen här ska den följa med där
 * (och kontraktets LOGGSKYLT_BILD_VERSION höjas).
 */
export const LOGGSKYLT_RITNING = {
    SYMBOL, GAP, BOARD_W, BOARD_H, BOARD_OUTLINE, LOGO_PAD, POLE_W, PAD, FOOT_PAD, W,
    TILT_GRADER: -4, MÖRK_BOTTEN, NAMN_STORLEKAR, NAMN_RADER,
} as const;
export const loggskyltBildHojd = höjd;

/** Raden kortad med en ellips tills den får plats (eller alltid, med tvinga). */
function kortaAv(ctx: CanvasRenderingContext2D, text: string, w: number, tvinga: boolean): string {
    if (!tvinga && ctx.measureText(text).width <= w) return text;
    let t = text;
    while (t.length > 1 && ctx.measureText(`${t.trimEnd()}…`).width > w) t = t.slice(0, -1);
    return `${t.trimEnd()}…`;
}

/** Namnet på tavlan: tre rader högst, mindre text tills det får plats. */
function ritaNamn(ctx: CanvasRenderingContext2D, namn: string, x: number, y: number, w: number, h: number) {
    ctx.fillStyle = SIGN_INK;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const ord = namnOrd(namn);
    for (const storlek of NAMN_STORLEKAR) {
        ctx.font = `800 ${storlek}px ${TEXT_FONT}`;
        const rader: string[] = [];
        let rad = '';
        for (const o of ord) {
            const prov = rad ? `${rad} ${o}` : o;
            if (!rad || ctx.measureText(prov).width <= w) rad = prov;
            else { rader.push(rad); rad = o; }
        }
        if (rad) rader.push(rad);
        // Raderna ska rymmas på bredden OCH höjden (tre rader bara i mindre text).
        const ryms = rader.length <= NAMN_RADER && rader.length * storlek * 1.15 <= h && rader.every(r => ctx.measureText(r).width <= w);
        const minst = storlek === NAMN_STORLEKAR[NAMN_STORLEKAR.length - 1];
        if (!ryms && !minst) continue;
        // Ryms det inte ens i minsta storleken kortas raderna av med en ellips.
        const visas = rader.slice(0, NAMN_RADER).map((r, i) => kortaAv(ctx, r, w, i === NAMN_RADER - 1 && rader.length > NAMN_RADER));
        const radH = storlek * 1.15;
        visas.forEach((r, i) => ctx.fillText(r, x + w / 2, y + h / 2 + (i - (visas.length - 1) / 2) * radH));
        return;
    }
}

/** Fälten ritningen behöver: köpsidans förhandsvisning har ingen hel skylt än. */
export type LoggskyltRitning = Pick<Loggskylt, 'typ' | 'namn' | 'loggaLjus' | 'loggaFyll' | 'loggaFri' | 'hus' | 'symbol'>;

/**
 * Skylten för ett ställe på en ny canvas (pixelRatio gånger CSS-måtten), med
 * loggan när den laddats. Köpsidans förhandsvisning (#462) ritar samma bild.
 */
export function ritaLoggskyltCanvas(s: LoggskyltRitning, logga: HTMLImageElement | null, pixelRatio = PIXEL_RATIO): HTMLCanvasElement | null {
    if (s.loggaFri && logga && logga.naturalWidth > 0) return ritaFriBildCanvas(logga, pixelRatio);
    const symbol = loggskyltSymbol(s);
    const medSymbol = !!symbol;
    const H = höjd(medSymbol);
    const cv = document.createElement('canvas');
    cv.width = W * pixelRatio;
    cv.height = H * pixelRatio;
    const ctx = cv.getContext('2d');
    if (!ctx) return null;
    ctx.scale(pixelRatio, pixelRatio);
    const cx = W / 2;
    const foot = H - FOOT_PAD;
    ctx.translate(cx, foot);
    ctx.rotate(TILT_RAD);
    ctx.translate(-cx, -foot);
    const symbolY = PAD;
    const boardY = medSymbol ? symbolY + SYMBOL + GAP : PAD;
    const boardX = PAD;
    // Stolpen bakom allt: från matsymbolen (eller tavlan) ner till platsen.
    const poleTop = medSymbol ? symbolY + SYMBOL / 2 : boardY + BOARD_H / 2;
    ctx.fillStyle = SIGN_INK;
    signRoundRect(ctx, cx - POLE_W / 2 - 1, poleTop, POLE_W + 2, foot - poleTop + 1, 2);
    ctx.fill();
    ctx.fillStyle = '#9aa4b2';
    signRoundRect(ctx, cx - POLE_W / 2, poleTop, POLE_W, foot - poleTop, 1.5);
    ctx.fill();
    // Tavlan: mörk kontur med samma mjuka skugga som plattorna, vit (eller
    // mörk för en vit logga) yta.
    ctx.save();
    ctx.shadowColor = 'rgba(15,23,42,0.4)';
    ctx.shadowBlur = 3;
    ctx.shadowOffsetY = 2;
    ctx.fillStyle = SIGN_INK;
    signRoundRect(ctx, boardX, boardY, BOARD_W, BOARD_H, 6);
    ctx.fill();
    ctx.restore();
    const ix = boardX + BOARD_OUTLINE;
    const iy = boardY + BOARD_OUTLINE;
    const iw = BOARD_W - BOARD_OUTLINE * 2;
    const ih = BOARD_H - BOARD_OUTLINE * 2;
    // Husskyltarna (#465) är vita som de andra (Josef 21/12): texten skiljer dem.
    ctx.fillStyle = logga && s.loggaLjus ? MÖRK_BOTTEN : '#ffffff';
    signRoundRect(ctx, ix, iy, iw, ih, 4.5);
    ctx.fill();
    if (logga && logga.naturalWidth > 0 && logga.naturalHeight > 0) {
        // Hela loggan, centrerad, så stor den får plats. En helbild (#465,
        // loggaFyll) täcker i stället hela tavlan och beskärs i kanterna.
        const fyll = s.loggaFyll === true;
        const bw = fyll ? iw : iw - LOGO_PAD * 2;
        const bh = fyll ? ih : ih - LOGO_PAD * 2;
        const skala = (fyll ? Math.max : Math.min)(bw / logga.naturalWidth, bh / logga.naturalHeight);
        const lw = logga.naturalWidth * skala;
        const lh = logga.naturalHeight * skala;
        ctx.save();
        signRoundRect(ctx, ix, iy, iw, ih, 4.5);
        ctx.clip();
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(logga, ix + (iw - lw) / 2, iy + (ih - lh) / 2, lw, lh);
        ctx.restore();
    } else {
        ritaNamn(ctx, s.namn, ix + LOGO_PAD, iy + 1, iw - LOGO_PAD * 2, ih - 2);
    }
    // Matsymbolen överst: samma vägmärke som de vanliga skyltarna, mindre.
    if (symbol) drawSignPlate(ctx, cx - SYMBOL / 2, symbolY, SYMBOL, symbol);
    return cv;
}

/** En egen bild i sin egen form (#504): skuggan följer bildens kant. */
function ritaFriBildCanvas(bild: HTMLImageElement, pixelRatio: number): HTMLCanvasElement | null {
    const r = friBildRuta(bild.naturalWidth, bild.naturalHeight);
    const cv = document.createElement('canvas');
    cv.width = SPELHUS.bredd * pixelRatio;
    cv.height = SPELHUS.hojd * pixelRatio;
    const ctx = cv.getContext('2d');
    if (!ctx || !r) return null;
    ctx.scale(pixelRatio, pixelRatio);
    ctx.imageSmoothingQuality = 'high';
    // Skuggan mäts i canvasens egna pixlar, inte i CSS-px.
    ctx.shadowColor = 'rgba(15,23,42,0.35)';
    ctx.shadowBlur = 2.5 * pixelRatio;
    ctx.shadowOffsetY = pixelRatio;
    ctx.drawImage(bild, r.x, r.y, r.bredd, r.hojd);
    return cv;
}

/** Spelhuset (#488) på en ny canvas: kontraktets ytor med en mjuk skugga under. */
export function ritaSpelhusCanvas(farg: HusFarg, symbol: SkyltSymbol | null, pixelRatio = PIXEL_RATIO): HTMLCanvasElement | null {
    const cv = document.createElement('canvas');
    cv.width = SPELHUS.bredd * pixelRatio;
    cv.height = spelhusHojd(!!symbol) * pixelRatio;
    const ctx = cv.getContext('2d');
    if (!ctx) return null;
    ctx.scale(pixelRatio, pixelRatio);
    if (symbol) {
        const { x, y, sida, stolpe: p, hojd } = SPELHUS_SYMBOL;
        ctx.fillStyle = SIGN_INK;
        ctx.fillRect(p.x - 1, p.y, p.bredd + 2, p.hojd);
        ctx.fillStyle = '#9aa4b2';
        ctx.fillRect(p.x, p.y, p.bredd, p.hojd);
        drawSignPlate(ctx, x, y, sida, symbol);
        ctx.translate(0, hojd);
    }
    ctx.fillStyle = 'rgba(15,23,42,0.22)';
    ctx.beginPath();
    ctx.ellipse(38, 59.5, 32, 5.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineJoin = 'round';
    ctx.lineWidth = 0.5;
    for (const y of spelhusYtor(farg)) {
        ctx.beginPath();
        y.punkter.forEach(([px, py], i) => (i ? ctx.lineTo(px, py) : ctx.moveTo(px, py)));
        ctx.closePath();
        ctx.fillStyle = y.farg;
        ctx.strokeStyle = y.farg;
        ctx.fill();
        ctx.stroke();
    }
    return cv;
}

/** Skylten (eller företagets spelhus) som kartbild. */
function ritaLoggskylt(s: Loggskylt, logga: HTMLImageElement | null): ImageData | null {
    const cv = s.hyrtHus ? ritaSpelhusCanvas(s.hyrtHus.farg, loggskyltSymbol(s)) : ritaLoggskyltCanvas(s, logga);
    const ctx = cv?.getContext('2d');
    if (!cv || !ctx) return null;
    try {
        return ctx.getImageData(0, 0, cv.width, cv.height);
    } catch {
        // En logga som ändå smutsat ner canvasen (borde inte gå: bara vår domän).
        return null;
    }
}

function laddaLogga(src: string): Promise<HTMLImageElement | null> {
    return new Promise(resolve => {
        const img = new Image();
        img.decoding = 'async';
        img.onload = () => resolve(img);
        img.onerror = () => resolve(null);
        img.src = src;
    });
}

// ── Listan och bilderna, en gång per sidladdning ────────────────────────────

let skyltar: Loggskylt[] = [];
const bilder = new Map<string, ImageData>();
let laddning: Promise<void> | null = null;

/** Loggskylten bakom ett feature-id, för skyltkortet. */
export function loggskyltFor(featureId: unknown): Loggskylt | null {
    if (featureId == null) return null;
    const id = String(featureId);
    return skyltar.find(s => s.skyltId === id) ?? null;
}

/** Som loggskyltFor, men väntar in listan (platsvalet, #506). */
export async function hamtaLoggskylt(id: string): Promise<Loggskylt | null> {
    await laddaLoggskyltar();
    return loggskyltFor(id);
}

function laddaLoggskyltar(): Promise<void> {
    laddning ??= (async () => {
        let json: unknown = null;
        try {
            const res = await fetch(LOGGSKYLTAR_PATH);
            json = res.ok ? await res.json() : null;
        } catch {
            json = null;
        }
        const lista = lasLoggskyltar(json, Date.now());
        // Provhuset (#488) syns bara via sin länk (?provhus=1).
        if (PROVHUS_BEGART) lista.push(PROVHUS);
        if (json === null) laddning = null; // provas igen vid nästa karta
        const loggor = await Promise.race([
            Promise.all(lista.map(s => (s.logga ? laddaLogga(s.logga) : Promise.resolve(null)))),
            new Promise<null>(resolve => setTimeout(() => resolve(null), LOGGA_TIDSGRÄNS_MS)),
        ]);
        lista.forEach((s, i) => {
            const bild = ritaLoggskylt(s, loggor?.[i] ?? null);
            if (bild) bilder.set(loggskyltBildId(s.skyltId), bild);
        });
        skyltar = lista.filter(s => bilder.has(loggskyltBildId(s.skyltId)));
    })();
    return laddning;
}

/** Lagret läggs direkt ovanför de vanliga skyltlagren (se loggskyltLayer). */
function lagretFöre(map: maplibregl.Map): string | undefined {
    const lager = map.getStyle()?.layers ?? [];
    let sista = -1;
    lager.forEach((l, i) => { if ((POI_SIGN_LAYER_IDS as readonly string[]).includes(l.id)) sista = i; });
    if (sista >= 0) return lager[sista + 1]?.id;
    // Stilen saknar skyltlagren: under ortsnamnen, som skyltarna.
    return lager.find(l => l.type === 'symbol' && (l as { 'source-layer'?: string })['source-layer'] === 'places')?.id;
}

function läggPå(map: maplibregl.Map) {
    if (skyltar.length === 0) return;
    try {
        for (const s of skyltar) {
            const id = loggskyltBildId(s.skyltId);
            const bild = bilder.get(id);
            if (bild && !map.hasImage(id)) map.addImage(id, bild, { pixelRatio: PIXEL_RATIO });
        }
        const data = loggskyltGeoJson(skyltar) as GeoJSON.FeatureCollection;
        const källa = map.getSource(LOGGSKYLT_SOURCE_ID) as maplibregl.GeoJSONSource | undefined;
        if (källa) källa.setData(data);
        else map.addSource(LOGGSKYLT_SOURCE_ID, { type: 'geojson', data });
        if (!map.getLayer(LOGGSKYLT_LAYER_ID)) {
            const font = map.getLayer(POI_SIGN_CLOSE_LAYER_ID)
                ? map.getLayoutProperty(POI_SIGN_CLOSE_LAYER_ID, 'text-font') as string[] | undefined
                : undefined;
            // Ett lager per nivå (#465), billigast först: varje läggs före
            // samma lager, så den dyraste hamnar överst och vinner en krock.
            const före = lagretFöre(map);
            for (const lager of loggskyltLayers(Array.isArray(font) ? { font } : {})) {
                map.addLayer(lager as maplibregl.LayerSpecification, före);
            }
            // Den vanliga skylten på samma ställe döljs (en gång per stil:
            // lagret läggs bara till här när stilen är ny).
            if (map.getLayer(POI_SIGN_CLOSE_LAYER_ID)) {
                const filter = doljUnderLoggskyltar(map.getFilter(POI_SIGN_CLOSE_LAYER_ID) ?? undefined, skyltar);
                if (filter !== undefined) map.setFilter(POI_SIGN_CLOSE_LAYER_ID, filter as maplibregl.FilterSpecification);
            }
            // Kartvalet i profilen (#459) gäller loggskyltarna också: en
            // avslagen restaurang- eller kafétyp göms även här.
            laggSkyltValPa(map, LOGGSKYLT_LAYER_IDS);
        }
    } catch {
        // Stilen laddas fortfarande: 'style.load' lägger på dem när den är klar.
        // Loggskyltarna får aldrig fälla kartan.
    }
}

/** Koppla loggskyltarna till kartan. Returnerar städningen. */
export function attachLoggskyltar(map: maplibregl.Map): () => void {
    let aktiv = true;
    const vidStil = () => läggPå(map);
    // En bild som ändå saknas (tömd utan stilbyte) läggs i igen ur minnet.
    const vidSaknadBild = (e: { id: string }) => {
        if (!loggskyltIdFranBild(e.id) || map.hasImage(e.id)) return;
        const bild = bilder.get(e.id);
        if (bild) map.addImage(e.id, bild, { pixelRatio: PIXEL_RATIO });
    };
    map.on('style.load', vidStil);
    map.on('styleimagemissing', vidSaknadBild);
    void laddaLoggskyltar().then(() => {
        if (aktiv) läggPå(map);
    });
    return () => {
        aktiv = false;
        try {
            map.off('style.load', vidStil);
            map.off('styleimagemissing', vidSaknadBild);
        } catch { /* kartan är redan riven */ }
    };
}
