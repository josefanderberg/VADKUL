/**
 * Min skylt (#466, Josef 21/12: "kan jag hantera min skylt på min profil sen?
 * ... redigera eller byta typ"): ägaren ändrar texten, flyttar en egen nål,
 * byter nivå, säger upp och skickar in en ny bild. Reglerna här, anropen i
 * functions (skylt.ts) och sidan på /skylt/min.
 *
 * - Texten (namn, adress, hemsida) ändras direkt, med teckningens kontroller.
 * - Bara en egen nål (#462) flyttas. En restaurangs eller ett kafés skylt
 *   står där stället står på kartan.
 * - En ny bild granskas innan den syns: den laddas upp under ägarens egen
 *   mapp i Storage (users/{uid}/skyltlogga/), och posten får ett inskick som
 *   granskningen (npm run skyltlogga) godkänner eller avvisar.
 */
import { arVaruId } from './hyrdaHus';
import {
    arEgenSkyltId, lasSkyltTeckning, SKYLT_MIN_SIDA, SKYLT_SIDA, type SkyltTeckning, type SkyltTeckningSvar,
} from './skyltPrenumeration';

/** Adressens parameter för hanteringen på köpsidan. */
export const SKYLT_HANTERA_PARAM = 'hantera';

/** Ändra en plats man har (#508), eller utan nyckel sidan där de står överst. */
export function skyltHanteraHref(skyltId?: string | null): string {
    return skyltId ? `${SKYLT_MIN_SIDA}?id=${skyltId}` : SKYLT_SIDA;
}

/**
 * Fältet på users/{uid} som säger att kontot har en skylt: profilen visar då
 * raden "Min skylt" utan en extra läsning. Bara functions skriver det.
 */
export const SKYLT_AGARE_FALT = 'skyltAgare';

/** Posten tillbaka till en teckning (samma kontroller som köpet). */
export function skyltPostTillTeckning(skyltId: string, d: Record<string, unknown> | null | undefined): SkyltTeckningSvar {
    const p = d ?? {};
    return lasSkyltTeckning({
        skyltId, typ: p.typ, namn: p.namn, lat: p.lat, lng: p.lng,
        adress: p.adress ?? undefined, sajt: p.sajt ?? undefined, niva: p.niva ?? undefined, symbol: p.symbol ?? undefined,
    });
}

export type SkyltAndringSvar =
    | { ok: true; teckning: SkyltTeckning; flyttad: boolean }
    | { ok: false; fel: string };

const FLYTT_FEL = 'Skylten står där ditt ställe står på kartan. Står den fel? Skriv till hej@vadkul.se så flyttar vi den.';

/**
 * Ägarens ändring av en skylt. Fälten som saknas i anropet behålls; en tom
 * adress eller hemsida tas bort. Nyckeln, typen och nivån ändras aldrig här
 * (nivån byts hos Stripe, skyltBytNiva i functions).
 */
export function lasSkyltAndring(nu: SkyltTeckning, raw: unknown): SkyltAndringSvar {
    const r = (raw ?? {}) as Record<string, unknown>;
    const har = (k: string) => Object.prototype.hasOwnProperty.call(r, k) && r[k] !== undefined && r[k] !== null;
    const flytt = har('lat') || har('lng');
    if (flytt && !(har('lat') && har('lng'))) return { ok: false, fel: 'Skylten saknar en plats. Välj platsen på kartan igen.' };
    const lat = flytt ? Number(r.lat) : nu.lat;
    const lng = flytt ? Number(r.lng) : nu.lng;
    const flyttad = flytt && (Math.abs(lat - nu.lat) > 1e-7 || Math.abs(lng - nu.lng) > 1e-7);
    if (flyttad && !arEgenSkyltId(nu.skyltId)) return { ok: false, fel: FLYTT_FEL };
    const svar = lasSkyltTeckning({
        skyltId: nu.skyltId,
        typ: nu.typ,
        niva: nu.niva,
        namn: har('namn') ? r.namn : nu.namn,
        adress: har('adress') ? r.adress : nu.adress,
        sajt: har('sajt') ? r.sajt : nu.sajt,
        // En tom symbol tar bort den.
        symbol: har('symbol') ? r.symbol : nu.symbol,
        lat, lng,
    });
    if (!svar.ok) return svar;
    return { ok: true, teckning: svar.teckning, flyttad };
}

/** Vad som ändrats, för loggen och för att slippa skriva i onödan. */
export function skyltAndradeFalt(fore: SkyltTeckning, efter: SkyltTeckning): string[] {
    const falt: (keyof SkyltTeckning)[] = ['namn', 'adress', 'sajt', 'lat', 'lng', 'symbol'];
    return falt.filter(k => (fore[k] ?? null) !== (efter[k] ?? null));
}

// ── Bilden ──────────────────────────────────────────────────────────────────

/** Filtyperna en inskickad bild får ha (kartan ritar dem på sin canvas). */
export const SKYLT_BILD_TYPER = ['png', 'jpg', 'webp'] as const;
export type SkyltBildTyp = typeof SKYLT_BILD_TYPER[number];

/** Bildens längsta sida när webbläsaren skalar ner den före uppladdningen. */
export const SKYLT_BILD_MAX_PX = 512;
/** Filens tak (samma som granskningens, scraperns LOGGA_MAX_BYTES). */
export const SKYLT_BILD_MAX_BYTES = 300_000;

/** Filtypen ur en MIME-typ, eller null. */
export function skyltBildTyp(mime: unknown): SkyltBildTyp | null {
    if (mime === 'image/png') return 'png';
    if (mime === 'image/jpeg') return 'jpg';
    if (mime === 'image/webp') return 'webp';
    return null;
}

/**
 * En film i ett erbjudande (#501). Den laddas upp som den är ur telefonen;
 * granskningen (npm run skyltlogga) gör om den till en liten mp4 utan ljud,
 * högst SKYLT_FILM_MAX_S sekunder lång.
 */
export const SKYLT_FILM_TYPER = ['mp4', 'mov', 'webm'] as const;
export type SkyltFilmTyp = typeof SKYLT_FILM_TYPER[number];
/** Taket vid uppladdningen, samma som i storage.rules. */
export const SKYLT_FILM_MAX_BYTES = 50 * 1024 * 1024;
export const SKYLT_FILM_MAX_S = 15;
export function skyltFilmTyp(mime: unknown): SkyltFilmTyp | null {
    if (mime === 'video/mp4') return 'mp4';
    if (mime === 'video/quicktime') return 'mov';
    if (mime === 'video/webm') return 'webm';
    return null;
}
/** Är det inskickade en film? */
export function arFilmSokvag(sokvag: unknown): boolean {
    return typeof sokvag === 'string' && SKYLT_FILM_TYPER.some(t => sokvag.endsWith(`.${t}`));
}

/** Var ägaren laddar upp bilden: under sin egen mapp, som Storage-reglerna släpper. */
export function skyltBildSokvag(uid: string, skyltId: string, typ: SkyltBildTyp): string {
    return `users/${uid}/skyltlogga/${skyltId}.${typ}`;
}

/**
 * Är sökvägen ett inskick för just den här ägaren och skylten? functions
 * godtar aldrig en annan fil (någon annans, eller utanför mappen).
 */
export function lasSkyltBildSokvag(uid: string, skyltId: string, sokvag: unknown): SkyltBildTyp | null {
    if (typeof sokvag !== 'string') return null;
    for (const typ of SKYLT_BILD_TYPER) {
        if (sokvag === skyltBildSokvag(uid, skyltId, typ)) return typ;
    }
    return null;
}

/** Var ägaren laddar upp en varas bild (#488) eller film (#501), i samma mapp som loggan. */
export function varuBildSokvag(uid: string, skyltId: string, varuId: string, typ: SkyltBildTyp | SkyltFilmTyp): string {
    return `users/${uid}/skyltlogga/${skyltId}-${varuId}.${typ}`;
}
/** Är sökvägen ett inskick för just den här ägarens vara? */
export function lasVaruBildSokvag(uid: string, skyltId: string, varuId: unknown, sokvag: unknown): SkyltBildTyp | SkyltFilmTyp | null {
    if (!arVaruId(varuId)) return null;
    return [...SKYLT_BILD_TYPER, ...SKYLT_FILM_TYPER].find(typ => sokvag === varuBildSokvag(uid, skyltId, varuId, typ)) ?? null;
}
