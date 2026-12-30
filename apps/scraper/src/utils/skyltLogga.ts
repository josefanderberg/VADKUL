/**
 * Loggan på prenumerantens skylt (#332, del av #232), admins sida: stället
 * mejlar loggan efter köpet (köpsidans "Skicka loggan"), vi godkänner den och
 * lägger in den med `npm run skyltlogga`. Den fulla granskningen med
 * uppladdning och studion är #331; det här är vägen dit.
 *
 * Loggan ligger på vår egen domän (apps/web/public/skyltloggor/), så kartan
 * får rita den på sin canvas utan CORS. Posten i skyltPrenumerationer får
 * sökvägen med en versionsparameter, så en utbytt logga inte fastnar i en
 * cache. Kontraktets loggaSokvag (packages/kontrakt/src/loggskyltar.ts) är
 * vad kartan godtar; ts-node kan inte läsa ESM-paketet, så formen hålls här
 * och skyltLogga.test.ts läser det som skrivs med kontraktets läsare.
 *
 * Ren modul: Firestore och filerna bor i scripts/skyltlogga.ts.
 */

export const SKYLT_PRENUMERATION_COLLECTION = 'skyltPrenumerationer';

/** Statusarna där skylten syns (kontraktets SKYLT_LEVANDE_STATUSAR). */
export const LEVANDE_STATUSAR = ['active', 'trialing', 'past_due'] as const;

export const LOGGA_FILTYPER = ['png', 'jpg', 'jpeg', 'webp'] as const;
/** Skylten är 52 px bred: en större fil gör bara kartan långsammare. */
export const LOGGA_MAX_BYTES = 300_000;

const OSM_ID_STEG = 2 ** 44;

/** Den egna nålens löpnummer går upp till 2^40 (kontraktets egenSkyltId, #462). */
const EGEN_MAX = 2 ** 40;

/**
 * Skyltens nyckel, som kontraktets skyltNyckel godtar: kaklens feature-id
 * (typkod 1-3, ett märke) eller en egen nål (typkod 4, #462).
 */
export function arSkyltId(v: string): boolean {
    if (!/^\d+$/.test(v)) return false;
    const n = Number(v);
    if (!Number.isSafeInteger(n) || n <= 0) return false;
    const typ = Math.floor(n / OSM_ID_STEG);
    const lop = n % OSM_ID_STEG;
    if (typ === 4) return lop > 0 && lop <= EGEN_MAX;
    return typ >= 1 && typ <= 3 && lop > 0;
}

/** Filtypen ur filnamnet, eller null om kartan inte kan rita den (svg, gif ...). */
export function loggaFiltyp(fil: string): typeof LOGGA_FILTYPER[number] | null {
    const ext = fil.toLowerCase().split('.').pop() ?? '';
    return (LOGGA_FILTYPER as readonly string[]).includes(ext) ? ext as typeof LOGGA_FILTYPER[number] : null;
}

/** Filens namn i public/skyltloggor/: skyltens nyckel och filtypen. */
export function loggaFilnamn(skyltId: string, typ: typeof LOGGA_FILTYPER[number]): string {
    if (!arSkyltId(skyltId)) throw new Error(`${skyltId} är ingen skylt-id (kaklens feature-id)`);
    return `${skyltId}.${typ}`;
}

/** En film i ett erbjudande (#501): kontraktets SKYLT_FILM_TYPER och SKYLT_FILM_MAX_S. */
export const FILM_FILTYPER = ['mp4', 'mov', 'webm'] as const;
export const FILM_MAX_S = 15;
/** Den färdiga filmens tak. Den hämtas av alla som öppnar erbjudandet. */
export const FILM_MAX_BYTES = 2_000_000;
/** Kvaliteterna som provas (ffmpegs crf) tills filmen ryms under taket. */
export const FILM_CRF = [28, 33, 38] as const;

export function filmFiltyp(fil: string): typeof FILM_FILTYPER[number] | null {
    const ext = fil.toLowerCase().split('.').pop() ?? '';
    return FILM_FILTYPER.find(t => t === ext) ?? null;
}

/** ffmpeg: högst 15 s, 480 px bred, 24 bilder i sekunden, utan ljud och metadata (platsen!). */
export function filmArgs(fran: string, till: string, crf: number): string[] {
    return [
        '-y', '-v', 'error', '-i', fran, '-t', String(FILM_MAX_S), '-an', '-sn', '-dn', '-map', '0:v:0', '-map_metadata', '-1',
        '-vf', "scale='min(480,iw)':-2:flags=lanczos,fps=24,setsar=1,format=yuv420p", '-c:v', 'libx264', '-preset', 'slow',
        '-crf', String(crf), '-movflags', '+faststart', till,
    ];
}
/** ffmpeg: filmens första bild, som visas medan den laddas. */
export function stillbildArgs(film: string, till: string): string[] {
    return ['-y', '-v', 'error', '-i', film, '-frames:v', '1', '-q:v', '4', till];
}

/** Sökvägen posten får: filen på vadkul.se med en version (tiden, base36). */
export function loggaSokvagFor(filnamn: string, nuMs: number): string {
    return `/skyltloggor/${filnamn}?v=${Math.floor(nuMs).toString(36)}`;
}

/** En varas nyckel (#488), som kontraktets arVaruId. */
export function arVaruId(v: string): boolean {
    return /^[a-z0-9]{4,16}$/.test(v);
}

/** Varubildens filnamn i public/skyltloggor/: skyltens nyckel, varan och filtypen. */
export function varubildFilnamn(skyltId: string, varuId: string, typ: typeof LOGGA_FILTYPER[number] | 'mp4'): string {
    if (!arSkyltId(skyltId)) throw new Error(`${skyltId} är ingen skylt-id (kaklens feature-id)`);
    if (!arVaruId(varuId)) throw new Error(`${varuId} är ingen vara`);
    return `${skyltId}-${varuId}.${typ}`;
}
