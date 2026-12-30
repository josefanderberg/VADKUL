/**
 * HYRDA HUS (#488, ombyggt #489, Josef 30/12 2026: "det ska ju vara ett hus så
 * man tänker på monopol. alltså att man ser ett erbjudande. sen kanske man kan
 * byta slide för att se mer. att man kan köpa eller göra en tjänst"): företaget
 * får ett eget litet spelhus med sadeltak på kartan, i en av åtta färger.
 * Trycker man på det visas ett erbjudande i taget (högst sex), som leder till
 * företagets egen sida för köp eller bokning. Vi tar aldrig emot köpet.
 *
 * Huset ersätter loggskyltens tavla (loggskyltar.ts): samma lager, tryck,
 * nivåer och kartval, bara en annan bild. Första versionen färgade den riktiga
 * byggnaden; den är riven.
 *
 * DELAS AV WEBBEN, FUNCTIONS OCH APPEN. Ren modul.
 */

export interface HusFargInfo {
    namn: string;
    vagg: string;
    tak: string;
    markis: string;
}
/** Åtta färger som håller ihop med kartans dova toner men syns bland de beige husen. */
export const HUS_FARGER = {
    hav: { namn: 'Havsblå', vagg: '#3f7fb5', tak: '#1d4568', markis: '#f2f8fd' },
    guld: { namn: 'Guld', vagg: '#e9b44c', tak: '#8a5a0b', markis: '#fffaf0' },
    skog: { namn: 'Skogsgrön', vagg: '#4c8c5a', tak: '#24502f', markis: '#f4f7ec' },
    plommon: { namn: 'Plommon', vagg: '#8a5a9e', tak: '#4d2c5c', markis: '#faf3fc' },
    rosa: { namn: 'Rosa', vagg: '#e58ba3', tak: '#99435d', markis: '#fff5f8' },
    kol: { namn: 'Kolsvart', vagg: '#3b4250', tak: '#1c212b', markis: '#f5c542' },
    vit: { namn: 'Vit', vagg: '#f7f4ec', tak: '#5c6470', markis: '#c8553d' },
    tegel: { namn: 'Tegelröd', vagg: '#c8553d', tak: '#7d2f22', markis: '#fff3e6' },
} as const satisfies Record<string, HusFargInfo>;
export type HusFarg = keyof typeof HUS_FARGER;
export const HUS_FARG_NYCKLAR = Object.keys(HUS_FARGER) as HusFarg[];
/** Färgen man börjar med, och exemplens. Blå sedan 30/12 (Josef: "tycker inte den brunaröd är så bra första hus"). */
export const HUS_FARG_FORST: HusFarg = 'hav';
/** Erbjudandekortets färg när platsen är en skylt (#500). */
export const HUS_FARG_SKYLT: HusFarg = 'kol';

export interface HyrtHus {
    farg: HusFarg;
}
export type HusSvar = { ok: true; hus: HyrtHus } | { ok: false; fel: string };

/** Läs ett hus ur ett anrop, posten eller listan. Okända fält faller bort. */
export function lasHyrtHus(raw: unknown): HusSvar {
    const farg = (raw as { farg?: unknown } | null | undefined)?.farg;
    if (typeof farg !== 'string' || !Object.prototype.hasOwnProperty.call(HUS_FARGER, farg)) {
        return { ok: false, fel: 'Välj en av färgerna.' };
    }
    return { ok: true, hus: { farg: farg as HusFarg } };
}

// ── Ritningen ───────────────────────────────────────────────────────────────

/** Husets bild i CSS-px. Foten står mitt på nederkanten, som skyltarnas stolpe. */
export const SPELHUS = { bredd: 72, hojd: 66 } as const;
/** Konturen, samma mörka som skyltarnas. */
const KONTUR = '#0f172a';
const FONSTER = '#ffe9a8';

export interface SpelhusYta {
    punkter: readonly (readonly [number, number])[];
    farg: string;
}

/** Färgen ljusare (över 1) eller mörkare (under 1). */
function ton(hex: string, faktor: number): string {
    const n = parseInt(hex.slice(1), 16);
    const del = (skift: number) => {
        const v = (n >> skift) & 255;
        return Math.max(0, Math.min(255, Math.round(faktor > 1 ? v + (255 - v) * (faktor - 1) : v * faktor)));
    };
    return `#${[16, 8, 0].map(k => del(k).toString(16).padStart(2, '0')).join('')}`;
}

/**
 * Spelhuset som ytor att fylla, bakifrån och fram: konturen, gaveln, sidan,
 * taket, dörren och fönstren. Kartans canvas, appens bild och
 * förhandsvisningen ritar alla samma ytor.
 */
export function spelhusYtor(farg: HusFarg): SpelhusYta[] {
    const f = HUS_FARGER[farg];
    return [
        { farg: KONTUR, punkter: [[2.6, 36.4], [19.4, 9.2], [51.8, 1.2], [69.6, 29.4], [64.8, 31.2], [64.8, 54.4], [33, 64], [6.2, 56.6], [6.2, 38.6]] },
        { farg: ton(f.vagg, 1.12), punkter: [[8, 34], [20, 14], [33, 37], [33, 62], [8, 55]] },
        { farg: ton(f.vagg, 0.84), punkter: [[33, 36], [63, 28], [63, 53], [33, 62]] },
        { farg: f.tak, punkter: [[20, 11], [51, 3], [67, 28.4], [34, 37.6]] },
        { farg: ton(f.tak, 1.3), punkter: [[5, 35.6], [20, 11], [23.4, 12], [8.6, 36.6]] },
        { farg: KONTUR, punkter: [[15, 42.6], [25, 45.4], [25, 59.8], [15, 57]] },
        { farg: f.markis, punkter: [[16.4, 44.4], [23.6, 46.4], [23.6, 58], [16.4, 56]] },
        { farg: FONSTER, punkter: [[38, 41], [46, 38.8], [46, 48.2], [38, 50.5]] },
        { farg: FONSTER, punkter: [[51, 37.5], [59, 35.3], [59, 44.6], [51, 46.8]] },
    ];
}

/**
 * Matsymbolen på taket (#508): en liten platta på en kort stolpe. Bilden blir
 * så mycket högre, och husets egna punkter flyttas ner lika långt.
 */
export const SPELHUS_SYMBOL = { hojd: 18, x: 26, y: 1, sida: 20, stolpe: { x: 34, y: 19, bredd: 4, hojd: 7 } } as const;
/** Husets hela höjd, med eller utan symbolen. */
export function spelhusHojd(medSymbol: boolean): number {
    return SPELHUS.hojd + (medSymbol ? SPELHUS_SYMBOL.hojd : 0);
}

/** Huset som fristående SVG, `skala` gånger måtten (servern bakar appens bild av den). */
export function spelhusSvg(farg: HusFarg, skala = 1): string {
    const { bredd, hojd } = SPELHUS;
    const ytor = spelhusYtor(farg)
        .map(y => `<polygon points="${y.punkter.map(p => p.join(',')).join(' ')}" fill="${y.farg}" stroke="${y.farg}" stroke-width="0.5" stroke-linejoin="round"/>`)
        .join('');
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${bredd * skala}" height="${hojd * skala}" viewBox="0 0 ${bredd} ${hojd}">`
        + `<ellipse cx="38" cy="59.5" rx="32" ry="5.5" fill="${KONTUR}" fill-opacity="0.22"/>${ytor}</svg>`;
}

// ── Erbjudandena ────────────────────────────────────────────────────────────
// Heter varor i posten sedan #488: en vara, en tjänst eller ett erbjudande.

export const VAROR_MAX = 6;
export const VARA_NAMN_MAX = 40;
/** Raden under namnet, till exempel "Bara den här veckan". */
export const VARA_TEXT_MAX = 60;
export const VARA_PRIS_MAX = 999_999;
export const VARA_LANK_MAX = 300;
export const VARA_KVAR_MAX = 9999;

/** Vad knappen säger: köpa en sak eller boka en tjänst. */
export const VARA_KNAPPAR = { kop: 'Köp', boka: 'Boka tid' } as const;
export type VaraKnapp = keyof typeof VARA_KNAPPAR;

export interface Vara {
    /** Fast nyckel: bilden hör till varan även när ordningen ändras. */
    id: string;
    namn: string;
    text?: string;
    /** Saknas = Köp. */
    knapp?: VaraKnapp;
    /** Hela kronor. Saknas = inget pris visas. */
    prisKr?: number;
    /** Hur många som finns kvar. Saknas = visas inte, 0 = slut. Ägaren ändrar själv: köpet sker inte hos oss. */
    kvar?: number;
    /** Sidan hos företaget där man köper eller bokar. */
    lank?: string;
    /** Godkänd bild på vadkul.se. Sätts av granskningen, aldrig av klienten. */
    bild?: string;
    /** Godkänd film (#501), utan ljud. `bild` är då filmens stillbild. */
    film?: string;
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
    if (!Array.isArray(raw)) return { ok: false, fel: 'Erbjudandena gick inte att läsa. Ladda om sidan och försök igen.' };
    if (raw.length > VAROR_MAX) return { ok: false, fel: `Högst ${VAROR_MAX} erbjudanden.` };
    const varor: Vara[] = [];
    const sedda = new Set<string>();
    for (const [i, post] of raw.entries()) {
        const r = (post ?? {}) as Record<string, unknown>;
        const nr = `Erbjudande ${i + 1}`;
        if (!arVaruId(r.id) || sedda.has(r.id)) return { ok: false, fel: `${nr} gick inte att läsa. Ta bort den och lägg till den igen.` };
        sedda.add(r.id);
        const namn = varutext(r.namn);
        if (!namn || namn.length > VARA_NAMN_MAX) return { ok: false, fel: `${nr}: skriv vad du erbjuder (högst ${VARA_NAMN_MAX} tecken).` };
        const vara: Vara = { id: r.id, namn };
        const rad = varutext(r.text);
        if (rad.length > VARA_TEXT_MAX) return { ok: false, fel: `${nr}: raden under är för lång (högst ${VARA_TEXT_MAX} tecken).` };
        if (rad) vara.text = rad;
        if (r.knapp === 'boka') vara.knapp = 'boka';
        if (r.prisKr != null && r.prisKr !== '') {
            const pris = typeof r.prisKr === 'number' ? r.prisKr : NaN;
            if (!Number.isInteger(pris) || pris < 0 || pris > VARA_PRIS_MAX) return { ok: false, fel: `${nr}: skriv priset i hela kronor.` };
            vara.prisKr = pris;
        }
        if (r.kvar != null && r.kvar !== '') {
            const kvar = typeof r.kvar === 'number' ? r.kvar : NaN;
            if (!Number.isInteger(kvar) || kvar < 0 || kvar > VARA_KVAR_MAX) return { ok: false, fel: `${nr}: skriv antalet kvar som en siffra (högst ${VARA_KVAR_MAX}).` };
            vara.kvar = kvar;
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

type Sokvag = (v: unknown) => string | null;
function medFiler(varor: readonly Vara[], filer: unknown, sokvag: Sokvag, falt: 'bild' | 'film'): Vara[] {
    const f = filer && typeof filer === 'object' ? filer as Record<string, unknown> : {};
    return varor.map(v => {
        const fil = Object.prototype.hasOwnProperty.call(f, v.id) ? sokvag(f[v.id]) : null;
        return fil ? { ...v, [falt]: fil } : v;
    });
}
/** Varorna med sina godkända bilder. `sokvag` släpper bara igenom vår egen mapp. */
export function medVarubilder(varor: readonly Vara[], bilder: unknown, sokvag: Sokvag): Vara[] {
    return medFiler(varor, bilder, sokvag, 'bild');
}
/** Varorna med sina godkända filmer (#501). */
export function medVarufilmer(varor: readonly Vara[], filmer: unknown, sokvag: Sokvag): Vara[] {
    return medFiler(varor, filmer, sokvag, 'film');
}

/** "1 250 kr", eller null utan pris. 0 kr = Gratis. */
export function varuPris(v: Pick<Vara, 'prisKr'>): string | null {
    if (v.prisKr == null) return null;
    if (v.prisKr === 0) return 'Gratis';
    return `${String(v.prisKr).replace(/\B(?=(\d{3})+(?!\d))/g, '\u00a0')} kr`;
}

/** "4 kvar", "3 tider kvar" eller "Slut". Null när ägaren inte räknar. */
export function varuKvar(v: Pick<Vara, 'kvar' | 'knapp'>): string | null {
    if (v.kvar == null) return null;
    if (v.kvar === 0) return v.knapp === 'boka' ? 'Fullbokat' : 'Slut';
    if (v.knapp === 'boka') return v.kvar === 1 ? '1 tid kvar' : `${v.kvar} tider kvar`;
    return `${v.kvar} kvar`;
}
