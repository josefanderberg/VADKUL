/**
 * Förhandsvisningen av ett hyrt hus (#488): samma delar som kartan ritar
 * (kontraktets husDelar och vaxHusring), sedda från söder med ungefär kartans
 * lutning. Ren modul: ger ytor att rita som SVG, bakifrån och fram.
 */
import { husDelar, vaxHusring, type HyrtHus } from '@vadkul/kontrakt';

export interface HusYta {
    punkter: [number, number][];
    farg: string;
}
export interface HusRitning {
    ytor: HusYta[];
    /** SVG:ns viewBox: x, y, bredd, höjd. */
    ruta: [number, number, number, number];
}

const LUTNING = 50 * Math.PI / 180;
const MARK = Math.cos(LUTNING);
const HOJD = Math.sin(LUTNING);

/** Färgen mörkare (faktor under 1), för väggarna i skugga. */
export function skugga(hex: string, faktor: number): string {
    const n = parseInt(hex.slice(1), 16);
    const del = (skift: number) => Math.max(0, Math.min(255, Math.round(((n >> skift) & 255) * faktor)));
    return `#${[16, 8, 0].map(s => del(s).toString(16).padStart(2, '0')).join('')}`;
}

export function ritaHus(hus: HyrtHus, marginal = 0.08): HusRitning {
    const [lng0, lat0] = hus.ring;
    const kx = 111_320 * Math.cos(lat0 * Math.PI / 180);
    const ytor: HusYta[] = [];
    for (const d of husDelar(hus.farg, hus.hojd)) {
        const platt = vaxHusring(hus.ring, d.ut);
        const pts: [number, number][] = [];
        for (let i = 0; i < platt.length; i += 2) pts.push([(platt[i] - lng0) * kx, (platt[i + 1] - lat0) * 111_320]);
        // Skärmen: x åt höger, y nedåt; norr och höjden pekar uppåt.
        const vy = ([x, y]: [number, number], z: number): [number, number] => [x, -y * MARK - z * HOJD];
        const vaggar = pts.map((a, i) => ({ a, b: pts[(i + 1) % pts.length] }))
            .sort((p, q) => (q.a[1] + q.b[1]) - (p.a[1] + p.b[1]));
        for (const { a, b } of vaggar) {
            const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
            // Väggar som vetter mot betraktaren är ljusast, gavlarna mörkare.
            const ljus = 0.68 + 0.24 * Math.abs(b[0] - a[0]) / l;
            ytor.push({ punkter: [vy(a, d.bas), vy(b, d.bas), vy(b, d.topp), vy(a, d.topp)], farg: skugga(d.farg, ljus) });
        }
        ytor.push({ punkter: pts.map(p => vy(p, d.topp)), farg: d.farg });
    }
    const alla = ytor.flatMap(y => y.punkter);
    const xs = alla.map(p => p[0]);
    const ys = alla.map(p => p[1]);
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const m = Math.max(x1 - x0, y1 - y0) * marginal;
    return { ytor, ruta: [x0 - m, y0 - m, x1 - x0 + 2 * m, y1 - y0 + 2 * m] };
}
