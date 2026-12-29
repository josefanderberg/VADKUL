/**
 * Hyrda hus (#488, Josef 29/12 2026: "hyra hus för företag. så blir det som
 * monopol ... där ska man också kunna sälja saker ... så istället för att ha
 * reklam på sidan externt, så gör man egen"). Ett företag med skylten (#330)
 * får sitt EGET hus på kartan i sin färg, med skyltfönster och markis, och
 * upp till sex varor i skyltkortet.
 *
 * - Bara huset skylten står i eller precis intill (HUS_MAX_AVSTAND_M). Annars
 *   kunde en konkurrent färga någon annans byggnad.
 * - Tillägget slås på per skylt av oss (postens husTillagg). Det har inget
 *   pris än, och köpet av en vara sker alltid hos företaget, aldrig genom oss.
 * - Appen ritar huset men visar inga varor eller priser: den säljer inget.
 *
 * Huset ritas UTANPÅ kaklens beige 3D-hus (cameraTilt.ts): varje del växer
 * några decimeter utåt och taket når över, så det beige huset syns aldrig
 * igenom och ytorna flimrar inte mot varandra.
 *
 * Omrisset är en platt lista [lng, lat, lng, lat, ...] utan avslutande
 * upprepning, för Firestore kan inte lagra listor i listor. Ren modul.
 */
import { BUILDING_3D_MIN_ZOOM } from './cameraTilt';
import { loggskyltKind } from './loggskyltar';
import { SKYLT_TYPER, type SkyltTyp } from './skyltPrenumeration';

// ── Färgerna ────────────────────────────────────────────────────────────────

export interface HusFargInfo {
    namn: string;
    vagg: string;
    tak: string;
    markis: string;
}
/** Åtta färger som håller ihop med kartans dova toner men syns bland de beige husen. */
export const HUS_FARGER = {
    tegel: { namn: 'Tegelröd', vagg: '#c8553d', tak: '#7d2f22', markis: '#fff3e6' },
    guld: { namn: 'Guld', vagg: '#e9b44c', tak: '#8a5a0b', markis: '#fffaf0' },
    skog: { namn: 'Skogsgrön', vagg: '#4c8c5a', tak: '#24502f', markis: '#f4f7ec' },
    hav: { namn: 'Havsblå', vagg: '#3f7fb5', tak: '#1d4568', markis: '#f2f8fd' },
    plommon: { namn: 'Plommon', vagg: '#8a5a9e', tak: '#4d2c5c', markis: '#faf3fc' },
    rosa: { namn: 'Rosa', vagg: '#e58ba3', tak: '#99435d', markis: '#fff5f8' },
    kol: { namn: 'Kolsvart', vagg: '#3b4250', tak: '#1c212b', markis: '#f5c542' },
    vit: { namn: 'Vit', vagg: '#f7f4ec', tak: '#5c6470', markis: '#c8553d' },
} as const satisfies Record<string, HusFargInfo>;
export type HusFarg = keyof typeof HUS_FARGER;
export const HUS_FARG_NYCKLAR = Object.keys(HUS_FARGER) as HusFarg[];
/** Ljuset i skyltfönstret. */
export const HUS_FONSTER_FARG = '#ffe2a0';

// ── Huset ───────────────────────────────────────────────────────────────────

export interface HyrtHus {
    farg: HusFarg;
    /** Husets höjd i meter (kaklens, eller standardhöjden). */
    hojd: number;
    /** Omrisset: [lng, lat, lng, lat, ...], utan avslutande upprepning. */
    ring: number[];
}

/** Så långt från huset får skylten stå (meter). Inne i huset = 0. */
export const HUS_MAX_AVSTAND_M = 40;
export const HUS_MAX_PUNKTER = 150;
export const HUS_MIN_YTA_M2 = 15;
export const HUS_MAX_YTA_M2 = 30_000;
export const HUS_MIN_HOJD_M = 3;
export const HUS_MAX_HOJD_M = 150;

type XY = [number, number];
const M_PER_GRAD = 111_320;

/** Omrisset i meter kring sin första punkt (plant nog för en byggnad). */
function tillMeter(ring: readonly number[]): { pts: XY[]; lng0: number; lat0: number; kx: number } {
    const lng0 = ring[0];
    const lat0 = ring[1];
    const kx = M_PER_GRAD * Math.cos(lat0 * Math.PI / 180);
    const pts: XY[] = [];
    for (let i = 0; i + 1 < ring.length; i += 2) pts.push([(ring[i] - lng0) * kx, (ring[i + 1] - lat0) * M_PER_GRAD]);
    return { pts, lng0, lat0, kx };
}

/** Ytan med tecken: positiv = moturs. */
function signeradYta(pts: readonly XY[]): number {
    let s = 0;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) s += pts[j][0] * pts[i][1] - pts[i][0] * pts[j][1];
    return s / 2;
}

/** Husets bottenyta i kvadratmeter. */
export function husYtaM2(ring: readonly number[]): number {
    return ring.length >= 6 ? Math.abs(signeradYta(tillMeter(ring).pts)) : 0;
}

/** Ligger punkten i polygonen? (Vilken plan enhet som helst: meter eller skärmpixlar.) */
export function iPolygon(pts: readonly (readonly [number, number])[], x: number, y: number): boolean {
    let inne = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
        const [ax, ay] = pts[i];
        const [bx, by] = pts[j];
        if ((ay > y) !== (by > y) && x < (bx - ax) * (y - ay) / (by - ay) + ax) inne = !inne;
    }
    return inne;
}

/** Avståndet i meter från en punkt till huset, 0 inne i det. */
export function avstandTillHusM(ring: readonly number[], lat: number, lng: number): number {
    if (ring.length < 6) return Infinity;
    const { pts, lng0, lat0, kx } = tillMeter(ring);
    const x = (lng - lng0) * kx;
    const y = (lat - lat0) * M_PER_GRAD;
    if (iPolygon(pts, x, y)) return 0;
    let min = Infinity;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
        const [ax, ay] = pts[j];
        const dx = pts[i][0] - ax;
        const dy = pts[i][1] - ay;
        const l2 = dx * dx + dy * dy;
        const t = l2 ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / l2)) : 0;
        min = Math.min(min, Math.hypot(x - ax - t * dx, y - ay - t * dy));
    }
    return min;
}

export type HusSvar = { ok: true; hus: HyrtHus } | { ok: false; fel: string };

const HUS_FEL = 'Huset gick inte att läsa. Välj byggnaden igen.';

/**
 * Läs ett hus ur ett anrop, posten eller listan, mot platsen skylten står på.
 * Samma kontroll på alla ytor, så en klient aldrig kan färga ett hus som
 * inte är skyltens.
 */
export function lasHyrtHus(raw: unknown, plats: { lat: number; lng: number }): HusSvar {
    const r = (raw ?? {}) as Record<string, unknown>;
    if (typeof r.farg !== 'string' || !Object.prototype.hasOwnProperty.call(HUS_FARGER, r.farg)) {
        return { ok: false, fel: 'Välj en av färgerna.' };
    }
    if (typeof r.hojd !== 'number' || !Number.isFinite(r.hojd)) return { ok: false, fel: HUS_FEL };
    if (!Array.isArray(r.ring) || r.ring.length % 2 !== 0 || r.ring.length > (HUS_MAX_PUNKTER + 1) * 2
        || !r.ring.every(v => typeof v === 'number' && Number.isFinite(v))) return { ok: false, fel: HUS_FEL };
    const avrundad = (r.ring as number[]).map(v => Math.round(v * 1e6) / 1e6);
    // Upprepade punkter (även den som sluter ringen) faller bort.
    const ring: number[] = [];
    for (let i = 0; i < avrundad.length; i += 2) {
        const n = ring.length;
        if (n && ring[n - 2] === avrundad[i] && ring[n - 1] === avrundad[i + 1]) continue;
        ring.push(avrundad[i], avrundad[i + 1]);
    }
    if (ring.length >= 4 && ring[0] === ring[ring.length - 2] && ring[1] === ring[ring.length - 1]) ring.length -= 2;
    if (ring.length < 6 || ring.length > HUS_MAX_PUNKTER * 2) return { ok: false, fel: HUS_FEL };
    if (avstandTillHusM(ring, plats.lat, plats.lng) > HUS_MAX_AVSTAND_M) {
        return { ok: false, fel: 'Skylten står för långt från huset. Flytta skylten till ditt hus först.' };
    }
    const yta = husYtaM2(ring);
    if (yta < HUS_MIN_YTA_M2) return { ok: false, fel: 'Byggnaden är för liten för att synas på kartan.' };
    if (yta > HUS_MAX_YTA_M2) return { ok: false, fel: 'Byggnaden är för stor. Skriv till hej@vadkul.se så hjälper vi dig.' };
    const hojd = Math.round(Math.min(HUS_MAX_HOJD_M, Math.max(HUS_MIN_HOJD_M, r.hojd)) * 10) / 10;
    return { ok: true, hus: { farg: r.farg as HusFarg, hojd, ring } };
}

/**
 * Omrisset utvidgat `meter` utåt längs väggarnas normaler. Vassa hörn kapas
 * (högst dubbla avståndet), så en spetsig byggnad inte får taggar.
 */
export function vaxHusring(ring: readonly number[], meter: number): number[] {
    const { pts, lng0, lat0, kx } = tillMeter(ring);
    // Moturs: normalen (dy, -dx) pekar utåt.
    const tecken = signeradYta(pts) >= 0 ? 1 : -1;
    const n = pts.length;
    const normal = (a: XY, b: XY): XY => {
        const dx = b[0] - a[0];
        const dy = b[1] - a[1];
        const l = Math.hypot(dx, dy) || 1;
        return [dy / l * tecken, -dx / l * tecken];
    };
    const ut: number[] = [];
    for (let i = 0; i < n; i++) {
        const fore = normal(pts[(i + n - 1) % n], pts[i]);
        const efter = normal(pts[i], pts[(i + 1) % n]);
        let mx = fore[0] + efter[0];
        let my = fore[1] + efter[1];
        const l = Math.hypot(mx, my);
        if (l < 1e-6) { mx = efter[0]; my = efter[1]; } else { mx /= l; my /= l; }
        const cos = Math.max(0.5, mx * efter[0] + my * efter[1]);
        const x = pts[i][0] + mx * meter / cos;
        const y = pts[i][1] + my * meter / cos;
        ut.push(lng0 + x / kx, lat0 + y / M_PER_GRAD);
    }
    return ut;
}

export interface HusDel {
    del: 'fonster' | 'markis' | 'vagg' | 'tak';
    /** Meter över marken. */
    bas: number;
    topp: number;
    farg: string;
    /** Meter utanför byggnadens omriss. */
    ut: number;
}

/**
 * Husets fyra delar nerifrån och upp: ett upplyst skyltfönster i gatuplan, en
 * markis runt om, väggen i företagets färg och ett tak som sticker ut.
 */
export function husDelar(farg: HusFarg, hojd: number): HusDel[] {
    const f = HUS_FARGER[farg];
    const fonster = Math.round(Math.min(3.2, hojd * 0.5) * 10) / 10;
    const vagg = hojd + 0.3;
    return [
        { del: 'fonster', bas: 0, topp: fonster, farg: HUS_FONSTER_FARG, ut: 0.3 },
        { del: 'markis', bas: fonster, topp: fonster + 0.5, farg: f.markis, ut: 1.5 },
        { del: 'vagg', bas: fonster + 0.5, topp: vagg, farg: f.vagg, ut: 0.4 },
        { del: 'tak', bas: vagg, topp: vagg + 1, farg: f.tak, ut: 0.9 },
    ];
}

// ── Kartan ──────────────────────────────────────────────────────────────────

export const HYRDA_HUS_SOURCE_ID = 'vadkul-hyrda-hus';
export const HYRDA_HUS_LAYER_ID = 'vadkul-hyrda-hus';

/** Husen som GeoJSON: en polygon per husdel. */
export function hyrdaHusGeoJson(skyltar: readonly { skyltId: string; typ: SkyltTyp; hyrtHus?: HyrtHus }[]) {
    return {
        type: 'FeatureCollection' as const,
        features: skyltar.flatMap(s => {
            const hus = s.hyrtHus;
            if (!hus) return [];
            return husDelar(hus.farg, hus.hojd).map(d => {
                const platt = vaxHusring(hus.ring, d.ut);
                const koordinater: XY[] = [];
                for (let i = 0; i < platt.length; i += 2) koordinater.push([platt[i], platt[i + 1]]);
                koordinater.push(koordinater[0]);
                return {
                    type: 'Feature' as const,
                    geometry: { type: 'Polygon' as const, coordinates: [koordinater] },
                    properties: { skyltId: s.skyltId, kind: loggskyltKind(s.typ), del: d.del, bas: d.bas, topp: d.topp, farg: d.farg },
                };
            });
        }),
    };
}

/**
 * Lagret: reser sig ihop med de beige husen (samma zoom, cameraTilt.ts) och
 * ligger direkt ovanpå dem, under alla skyltar, brickor och namn.
 */
export function hyrdaHusLager() {
    const vaxer = (falt: string) => ['interpolate', ['linear'], ['zoom'], BUILDING_3D_MIN_ZOOM, 0, BUILDING_3D_MIN_ZOOM + 1, ['get', falt]];
    return {
        id: HYRDA_HUS_LAYER_ID,
        type: 'fill-extrusion' as const,
        source: HYRDA_HUS_SOURCE_ID,
        minzoom: BUILDING_3D_MIN_ZOOM,
        // Samma typurval som skyltarna: slås restaurangerna av i
        // profilen (#459) göms deras hus också.
        filter: ['match', ['get', 'kind'], SKYLT_TYPER.map(loggskyltKind), true, false],
        paint: {
            'fill-extrusion-color': ['get', 'farg'],
            'fill-extrusion-height': vaxer('topp'),
            'fill-extrusion-base': vaxer('bas'),
            'fill-extrusion-opacity': 1,
            'fill-extrusion-vertical-gradient': true,
        },
    };
}

/**
 * Hur många skärmpixlar rakt upp husets tak står från marken. En höjd syns
 * bara när kartan lutar (sinus för lutningen); zoomen i 512 px-kakel.
 */
export function husHojdPx(hojdM: number, lat: number, zoom: number, lutningGrader: number): number {
    const meterPerPx = 78271.517 * Math.cos(lat * Math.PI / 180) / 2 ** zoom;
    const reser = Math.max(0, Math.min(1, zoom - BUILDING_3D_MIN_ZOOM));
    return hojdM * reser / meterPerPx * Math.sin(lutningGrader * Math.PI / 180);
}

/**
 * Träffar trycket huset? `botten` = omrisset på skärmen (px), `uppPx` =
 * husHojdPx. Allt bottenytan sveper över på väg upp till taket räknas, alltså
 * väggarna och taket, precis som huset ser ut på den lutande kartan.
 */
export function husTraff(botten: readonly (readonly [number, number])[], uppPx: number, punkt: { x: number; y: number }): boolean {
    const steg = Math.max(1, Math.ceil(uppPx / 4));
    for (let i = 0; i <= steg; i++) {
        if (iPolygon(botten, punkt.x, punkt.y + uppPx * i / steg)) return true;
    }
    return false;
}

// ── Varorna ─────────────────────────────────────────────────────────────────

export const VAROR_MAX = 6;
export const VARA_NAMN_MAX = 40;
export const VARA_PRIS_MAX = 999_999;
export const VARA_LANK_MAX = 300;

export interface Vara {
    /** Fast nyckel: bilden hör till varan även när ordningen ändras. */
    id: string;
    namn: string;
    /** Hela kronor. Saknas = inget pris visas. */
    prisKr?: number;
    /** Varans sida hos företaget. Köpet sker där. */
    lank?: string;
    /** Godkänd bild på vadkul.se. Sätts av granskningen, aldrig av klienten. */
    bild?: string;
}
export type VarorSvar = { ok: true; varor: Vara[] } | { ok: false; fel: string };

const VARA_ID_RE = /^[a-z0-9]{4,16}$/;
export function arVaruId(v: unknown): v is string {
    return typeof v === 'string' && VARA_ID_RE.test(v);
}
/** En ny nyckel. `slump` i [0, 1), som Math.random. */
export function nyttVaruId(slump: number): string {
    return `v${Math.floor(Math.max(0, Math.min(slump, 0.999999999)) * 36 ** 7).toString(36).padStart(7, '0')}`;
}

function varutext(v: unknown): string {
    // eslint-disable-next-line no-control-regex
    return typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim() : '';
}

/** Varans länk: https, med eller utan https:// i det ägaren skrev. */
function varulank(v: unknown): string | null {
    const t = varutext(v);
    if (!t || t.length > VARA_LANK_MAX) return null;
    try {
        const url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(t) ? t : `https://${t}`);
        if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
        const ut = url.toString();
        return url.hostname.includes('.') && !url.username && !url.password && ut.length <= VARA_LANK_MAX ? ut : null;
    } catch {
        return null;
    }
}

/** Läs varorna ur ett anrop, posten eller listan. Bilden läses aldrig här (se medVarubilder). */
export function lasVaror(raw: unknown): VarorSvar {
    if (!Array.isArray(raw)) return { ok: false, fel: 'Varorna gick inte att läsa. Ladda om sidan och försök igen.' };
    if (raw.length > VAROR_MAX) return { ok: false, fel: `Skyltfönstret rymmer högst ${VAROR_MAX} varor.` };
    const varor: Vara[] = [];
    const sedda = new Set<string>();
    for (const [i, rad] of raw.entries()) {
        const r = (rad ?? {}) as Record<string, unknown>;
        const nr = `Vara ${i + 1}`;
        if (!arVaruId(r.id) || sedda.has(r.id)) return { ok: false, fel: `${nr} gick inte att läsa. Ta bort den och lägg till den igen.` };
        sedda.add(r.id);
        const namn = varutext(r.namn);
        if (!namn || namn.length > VARA_NAMN_MAX) return { ok: false, fel: `${nr}: skriv ett namn (högst ${VARA_NAMN_MAX} tecken).` };
        const vara: Vara = { id: r.id, namn };
        if (r.prisKr != null && r.prisKr !== '') {
            const pris = typeof r.prisKr === 'number' ? r.prisKr : NaN;
            if (!Number.isInteger(pris) || pris < 0 || pris > VARA_PRIS_MAX) return { ok: false, fel: `${nr}: skriv priset i hela kronor.` };
            vara.prisKr = pris;
        }
        if (r.lank != null && r.lank !== '') {
            const lank = varulank(r.lank);
            if (!lank) return { ok: false, fel: `${nr}: länken ser inte ut som en webbadress.` };
            vara.lank = lank;
        }
        varor.push(vara);
    }
    return { ok: true, varor };
}

/** Varorna med sina godkända bilder. `sokvag` släpper bara igenom vår egen mapp. */
export function medVarubilder(varor: readonly Vara[], bilder: unknown, sokvag: (v: unknown) => string | null): Vara[] {
    const b = bilder && typeof bilder === 'object' ? bilder as Record<string, unknown> : {};
    return varor.map(v => {
        const bild = Object.prototype.hasOwnProperty.call(b, v.id) ? sokvag(b[v.id]) : null;
        return bild ? { ...v, bild } : v;
    });
}

/** "1 250 kr", eller null utan pris. 0 kr = Gratis. */
export function varuPris(v: Pick<Vara, 'prisKr'>): string | null {
    if (v.prisKr == null) return null;
    if (v.prisKr === 0) return 'Gratis';
    return `${String(v.prisKr).replace(/\B(?=(\d{3})+(?!\d))/g, '\u00a0')} kr`;
}
