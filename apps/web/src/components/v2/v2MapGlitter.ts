import type * as maplibregl from 'maplibre-gl';
import { BRICKA_CENTER_ABOVE_COORD, GL_ICON_SIZE_STOPS, interpolateZoomStops } from './v2MapBricka';
import { HOT_GLITTER_MAX_IN_VIEW, type GlitterTarget } from '@/utils/hotToday';

/**
 * Glitter runt brickorna för dagens mest öppnade event (#318).
 *
 * Ett tunt DOM-lager direkt efter GL-canvasen (under molnen, som brickorna).
 * Gnistrandet är en CSS-animation (`.hot-glitter-star` i globals.css) som
 * webbläsaren sköter själv - kartan ritas aldrig om för glittrets skull.
 * Lagret flyttar bara sina element när kartan ändå ritar en bildruta
 * ('render'), och står helt still när kartan står still.
 *
 * Glittret följer brickan: tänd bricka (feature-state 'reveal' i brick-
 * lagret) = stjärnorna runt kroppen, släckt = små stjärnor kring nål-pricken,
 * och tonar däremellan i samma takt som brickan. Högst
 * HOT_GLITTER_MAX_IN_VIEW i bild - de mest öppnade - så det aldrig blir rörigt.
 */

export interface HotGlitter {
    /** Rangordnade mål (mest öppnade först), se utils/hotToday. */
    setTargets(targets: readonly GlitterTarget[]): void;
    destroy(): void;
}

/** Stjärnorna runt brickans kropp, i brickans px (icon-size 1) från kroppens
 *  mitt: x, y, storlek. Kroppen är ~20 px i radie, ramen räknad. */
const STARS: ReadonlyArray<readonly [number, number, number]> = [
    [22, -21, 13],
    [-26, -7, 8],
    [24, 12, 7],
];
/** Glittrets storlek kring en släckt bricka (nål-pricken) mot en tänd. */
const DOT_SCALE = 0.45;
/** Så långt utanför rutan ett mål får stå och ändå räknas som i bild. */
const VIEW_MARGIN_PX = 40;
/** Fyruddig stjärna (samma form som välkomstrutans glitter hade). */
const STAR_PATH = 'M12 0 C12.9 7.6 16.4 11.1 24 12 C16.4 12.9 12.9 16.4 12 24 C11.1 16.4 7.6 12.9 0 12 C7.6 11.1 11.1 7.6 12 0 Z';
const SVG_NS = 'http://www.w3.org/2000/svg';

/** Fast frö per nyckel: samma takt för samma bricka, men grannar i otakt. */
function seeded(key: string): () => number {
    let s = 2166136261;
    for (let i = 0; i < key.length; i++) s = Math.imul(s ^ key.charCodeAt(i), 16777619);
    return () => {
        s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
        return s / 4294967296;
    };
}

function makeGlitter(key: string): HTMLDivElement {
    const el = document.createElement('div');
    el.className = 'hot-glitter';
    const rnd = seeded(key);
    for (const [x, y, size] of STARS) {
        const star = document.createElement('span');
        star.className = 'hot-glitter-star';
        const dur = 1.8 + rnd() * 1.2;
        Object.assign(star.style, {
            left: `${x - size / 2}px`,
            top: `${y - size / 2}px`,
            width: `${size}px`,
            height: `${size}px`,
            animationDuration: `${dur.toFixed(2)}s`,
            // Negativ start: mitt i takten direkt, inte alla tända samtidigt.
            animationDelay: `${(-rnd() * dur).toFixed(2)}s`,
        });
        const svg = document.createElementNS(SVG_NS, 'svg');
        svg.setAttribute('viewBox', '0 0 24 24');
        const outer = document.createElementNS(SVG_NS, 'path');
        outer.setAttribute('d', STAR_PATH);
        outer.setAttribute('fill', '#FFC83D');
        // Tunn mörkare kant så stjärnan syns även mot ljusa kartytor.
        outer.setAttribute('stroke', '#D99A00');
        outer.setAttribute('stroke-width', '0.8');
        const inner = document.createElementNS(SVG_NS, 'path');
        inner.setAttribute('d', STAR_PATH);
        inner.setAttribute('fill', '#FFFBEA');
        inner.setAttribute('transform', 'translate(6 6) scale(0.5)');
        svg.append(outer, inner);
        star.append(svg);
        el.append(star);
    }
    return el;
}

export function attachHotGlitter(map: maplibregl.Map, brickSourceId: string): HotGlitter {
    const layer = document.createElement('div');
    layer.className = 'vadkul-hot-glitter';
    layer.setAttribute('aria-hidden', 'true');
    // Direkt efter GL-canvasen: över brickorna, under molnen och DOM-brickan.
    map.getCanvas().after(layer);

    let targets: readonly GlitterTarget[] = [];
    const els = new Map<string, HTMLDivElement>();
    const lastTransform = new Map<string, string>();
    let width = 0;
    let height = 0;
    let destroyed = false;

    const measure = () => {
        const box = map.getContainer();
        width = box.clientWidth;
        height = box.clientHeight;
    };

    // KÄLLAN KAN SAKNAS (#413): vid laddning och stilbyte finns plain-events
    // inte än. MapLibre KASTAR inte då - getFeatureState skickar en
    // error-händelse som kartans felhanterare loggar ("The source ... does not
    // exist in the map's style"), så try/catch räckte inte. Fråga om källan
    // först (getSource är tyst); saknas den står glittret i prickläget.
    const sourceReady = (): boolean => {
        try { return !!map.getSource(brickSourceId); } catch { return false; }
    };
    const revealOf = (key: string, ready: boolean): number => {
        if (!ready) return 0;
        try {
            const v = map.getFeatureState({ source: brickSourceId, id: key })?.reveal;
            return typeof v === 'number' ? Math.max(0, Math.min(1, v)) : 0;
        } catch {
            return 0; // kartan riven mitt i anropet
        }
    };

    const hide = (key: string) => {
        const el = els.get(key);
        if (el && el.style.display !== 'none') el.style.display = 'none';
    };

    const update = () => {
        if (destroyed) return;
        if (targets.length === 0) return;
        const iconSize = interpolateZoomStops(GL_ICON_SIZE_STOPS, map.getZoom());
        const ready = sourceReady();
        let shown = 0;
        for (const t of targets) {
            if (shown >= HOT_GLITTER_MAX_IN_VIEW) { hide(t.key); continue; }
            const p = map.project([t.lng, t.lat]);
            if (p.x < -VIEW_MARGIN_PX || p.x > width + VIEW_MARGIN_PX || p.y < -VIEW_MARGIN_PX || p.y > height + VIEW_MARGIN_PX) {
                hide(t.key);
                continue;
            }
            shown++;
            const r = revealOf(t.key, ready);
            const above = BRICKA_CENTER_ABOVE_COORD * iconSize * r;
            const scale = iconSize * (DOT_SCALE + (1 - DOT_SCALE) * r);
            const transform = `translate(${p.x.toFixed(1)}px, ${(p.y - above).toFixed(1)}px) scale(${scale.toFixed(3)})`;
            let el = els.get(t.key);
            if (!el) {
                el = makeGlitter(t.key);
                els.set(t.key, el);
                layer.append(el);
            }
            if (el.style.display === 'none') el.style.display = '';
            if (lastTransform.get(t.key) !== transform) {
                el.style.transform = transform;
                lastTransform.set(t.key, transform);
            }
            // Nedtonad bricka (emoji-raden) → nedtonat glitter.
            const opacity = t.dim ? '0.2' : '';
            if (el.style.opacity !== opacity) el.style.opacity = opacity;
        }
    };

    const onResize = () => { measure(); update(); };
    map.on('render', update);
    map.on('resize', onResize);
    measure();

    return {
        setTargets(next) {
            targets = next;
            const keep = new Set(next.map(t => t.key));
            for (const [key, el] of els) {
                if (keep.has(key)) continue;
                el.remove();
                els.delete(key);
                lastTransform.delete(key);
            }
            update();
        },
        destroy() {
            destroyed = true;
            try {
                map.off('render', update);
                map.off('resize', onResize);
            } catch { /* kartan är redan riven */ }
            layer.remove();
            els.clear();
        },
    };
}
