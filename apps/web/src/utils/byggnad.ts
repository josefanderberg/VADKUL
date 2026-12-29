/**
 * Hitta husets omriss ur kartans kakel (#488): företaget pekar ut sin byggnad
 * i Min skylt, och samma omriss ritas sedan i dess färg på kartan
 * (kontraktets hyrdaHus.ts).
 *
 * Kaklen är de som kartan redan visar (stilens källa, zoom 15, där alla
 * byggnader finns). De hämtas i webbläsaren när ägaren väljer byggnad, bara
 * kaklen kring skylten. En byggnad som ligger över en kakelkant är kapad i
 * båda kaklen; den visas inte som val, hellre det än ett halvt hus.
 */
import { VectorTile } from '@mapbox/vector-tile';
import { PbfReader } from 'pbf';
import { avstandTillHusM, BUILDING_3D_FALLBACK_M, HUS_MAX_AVSTAND_M, HUS_MAX_PUNKTER, husYtaM2, HUS_MAX_YTA_M2, HUS_MIN_YTA_M2 } from '@vadkul/kontrakt';

export const BYGGNAD_ZOOM = 15;
/** Högst så många byggnader att välja mellan, närmast först. */
export const BYGGNAD_VAL_MAX = 8;
const STIL_URL = 'https://basemaps.cartocdn.com/gl/voyager-gl-style/style.json';

export interface Byggnad {
    /** Omrisset som hyrdaHus vill ha det: [lng, lat, ...]. */
    ring: number[];
    hojd: number;
    /** Meter från skylten, 0 = skylten står i huset. */
    avstand: number;
}

function kakelXY(lat: number, lng: number, z = BYGGNAD_ZOOM): { x: number; y: number } {
    const n = 2 ** z;
    const r = lat * Math.PI / 180;
    return { x: (lng + 180) / 360 * n, y: (1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * n };
}

/** Kaklen som kan bära en byggnad inom avståndet: oftast ett, vid en kant fler. */
export function kaklenKring(lat: number, lng: number): { x: number; y: number }[] {
    const dLat = HUS_MAX_AVSTAND_M / 111_320;
    const dLng = dLat / Math.cos(lat * Math.PI / 180);
    const a = kakelXY(lat + dLat, lng - dLng);
    const b = kakelXY(lat - dLat, lng + dLng);
    const ut: { x: number; y: number }[] = [];
    for (let x = Math.floor(a.x); x <= Math.floor(b.x); x++) {
        for (let y = Math.floor(a.y); y <= Math.floor(b.y); y++) ut.push({ x, y });
    }
    return ut;
}

/** Hela byggnader i ett kakel. Kapade, för små och för detaljerade faller bort. */
export function byggnaderUrKakel(buf: Uint8Array, x: number, y: number, z = BYGGNAD_ZOOM): Omit<Byggnad, 'avstand'>[] {
    const lager = new VectorTile(new PbfReader(buf)).layers.buildings;
    if (!lager) return [];
    // Kaklet bär en remsa utanför sin egen yta; det som når remsans kant är kapat.
    let min = 0;
    let max = lager.extent;
    const råa: { ringar: { x: number; y: number }[][]; hojd: number }[] = [];
    for (let i = 0; i < lager.length; i++) {
        const f = lager.feature(i);
        if (f.type !== 3 || f.properties.kind !== 'building') continue;
        const ringar = f.loadGeometry();
        for (const p of ringar.flat()) { min = Math.min(min, p.x, p.y); max = Math.max(max, p.x, p.y); }
        const hojd = Number(f.properties.height);
        råa.push({ ringar, hojd: Number.isFinite(hojd) && hojd > 0 ? hojd : BUILDING_3D_FALLBACK_M });
    }
    const n = 2 ** z;
    const lngLat = (p: { x: number; y: number }): [number, number] => {
        const m = Math.PI * (1 - 2 * (y + p.y / lager.extent) / n);
        return [(x + p.x / lager.extent) / n * 360 - 180, Math.atan(Math.sinh(m)) * 180 / Math.PI];
    };
    const ut: Omit<Byggnad, 'avstand'>[] = [];
    for (const { ringar, hojd } of råa) {
        // Den största ringen är ytterväggen; innergårdar ritas inte.
        const kandidater = ringar
            .filter(r => !r.some(p => p.x <= min || p.y <= min || p.x >= max || p.y >= max))
            .map(r => (r.length > 1 && r[0].x === r[r.length - 1].x && r[0].y === r[r.length - 1].y ? r.slice(0, -1) : r).flatMap(lngLat));
        if (kandidater.length !== ringar.length || !kandidater.length) continue;
        const ring = kandidater.sort((a, b) => husYtaM2(b) - husYtaM2(a))[0];
        const yta = husYtaM2(ring);
        if (ring.length > HUS_MAX_PUNKTER * 2 || yta < HUS_MIN_YTA_M2 || yta > HUS_MAX_YTA_M2) continue;
        ut.push({ ring, hojd });
    }
    return ut;
}

/** Byggnaderna närmast skylten, samma hus ur två kakel bara en gång. */
export function narmasteByggnader(alla: readonly Omit<Byggnad, 'avstand'>[], lat: number, lng: number): Byggnad[] {
    const ut: Byggnad[] = [];
    const med = alla
        .map(b => ({ ...b, avstand: avstandTillHusM(b.ring, lat, lng) }))
        .filter(b => b.avstand <= HUS_MAX_AVSTAND_M)
        .sort((a, b) => a.avstand - b.avstand || husYtaM2(a.ring) - husYtaM2(b.ring));
    for (const b of med) {
        const dubblett = ut.some(u => avstandTillHusM([...u.ring], b.ring[1], b.ring[0]) < 0.5
            && Math.abs(husYtaM2(u.ring) - husYtaM2(b.ring)) < husYtaM2(u.ring) * 0.03);
        if (!dubblett) ut.push(b);
        if (ut.length >= BYGGNAD_VAL_MAX) break;
    }
    return ut;
}

/** Kakelmallen ur stilen: CARTO daterar adressen, så den hårdkodas aldrig. */
async function kakelmall(): Promise<string> {
    const stil = await (await fetch(STIL_URL)).json() as { sources?: Record<string, { type?: string; tiles?: string[] }> };
    const mall = Object.values(stil.sources ?? {}).find(s => s.type === 'vector' && s.tiles?.length)?.tiles?.[0];
    if (!mall) throw new Error('Stilen saknar vektorkakel');
    return mall;
}

/** Byggnaderna att välja mellan kring skylten. Kastar när kartan inte svarar. */
export async function hamtaByggnader(lat: number, lng: number): Promise<Byggnad[]> {
    const mall = await kakelmall();
    const delar = await Promise.all(kaklenKring(lat, lng).map(async ({ x, y }) => {
        const res = await fetch(mall.replace('{z}', String(BYGGNAD_ZOOM)).replace('{x}', String(x)).replace('{y}', String(y)));
        if (!res.ok) throw new Error(`Kartan svarade ${res.status}`);
        return byggnaderUrKakel(new Uint8Array(await res.arrayBuffer()), x, y);
    }));
    return narmasteByggnader(delar.flat(), lat, lng);
}
