/**
 * Våra egna "Vill du synas här?"-skyltar (#465). Josef 21/12 2026: "gör de i
 * de större städerna. typ vill du synas här?, eller kanske här? eller köp
 * denna för 99kr/m." En skylt per nivå i de största städerna. Trycket öppnar
 * köpet för just den platsen och nivån.
 *
 * EN SERIE, EN ÅT GÅNGEN (Josef 21/12: "som en serie. alltså inte står samma
 * på alla ... bara en av dem åt gången ... den sista är ett erbjudande
 * direkt"): Hela staden frågar, Stadsdelen följer upp och Gatan, som syns
 * sist och är billigast, bär priset. Varje husskylt syns bara tills nästa
 * nivå tänds (loggskyltLayer, hus). Appen visar inga priser: där frågar
 * Gatan bara (husskyltNamn med medPris = false).
 *
 * Skyltarna är ingen prenumeration: webbens lista (api/skyltar) lägger till
 * dem. En husskylt viker när någon tecknat en skylt på samma nivå nära den,
 * och stadsskylten när staden redan har sina tre (SKYLT_STADEN_MAX).
 *
 * PLATSERNA är ungefärliga torg och gator. Flytta en genom att ändra
 * koordinaterna här. Nycklarna (löpnummer 1..999 bland de egna nålarna)
 * ändras aldrig: skyltkortet och statistiken känner igen skylten på dem.
 *
 * Ren modul, delas av webben och appen.
 */
import type { Loggskylt } from './loggskyltar';
import {
    egenSkyltId, SKYLT_EGEN_TYP, SKYLT_NIVA_INFO, skyltAvstandKm, stadenHarPlats,
    type SkyltNiva,
} from './skyltPrenumeration';

/**
 * Texten på husskyltens tavla, nivå för nivå i serien. Utan pris (appen,
 * som inte säljer något) frågar Gatan bara.
 */
export function husskyltNamn(niva: SkyltNiva, medPris = true): string {
    if (niva === 'staden') return 'Vill du synas på kartan?';
    if (niva === 'stadsdelen') return 'Eller kanske här?';
    // Radbrytningen på tavlan håller ihop priset (webbens loggskyltNamn namnOrd).
    return medPris ? `Din skylt här ${SKYLT_NIVA_INFO.gatan.prisKr} kr/mån` : 'Din skylt här?';
}

/** Så nära en tecknad skylt på samma nivå viker husskylten. */
export const HUSSKYLT_VIK_KM = 0.4;

interface HusPlats {
    /** Löpnummer bland de egna nålarna, 1..999, unikt och fast. */
    nr: number;
    stad: string;
    niva: SkyltNiva;
    lat: number;
    lng: number;
}

/** Tre per stad: torget (Hela staden), en stadsdel och en gata. */
export const HUSSKYLT_PLATSER: readonly HusPlats[] = [
    { nr: 1, stad: 'Stockholm', niva: 'staden', lat: 59.33258, lng: 18.06490 },
    { nr: 2, stad: 'Stockholm', niva: 'stadsdelen', lat: 59.31440, lng: 18.07350 },
    { nr: 3, stad: 'Stockholm', niva: 'gatan', lat: 59.34280, lng: 18.04960 },
    { nr: 4, stad: 'Göteborg', niva: 'staden', lat: 57.70680, lng: 11.96860 },
    { nr: 5, stad: 'Göteborg', niva: 'stadsdelen', lat: 57.69250, lng: 11.95160 },
    { nr: 6, stad: 'Göteborg', niva: 'gatan', lat: 57.69710, lng: 11.97990 },
    { nr: 7, stad: 'Malmö', niva: 'staden', lat: 55.60590, lng: 13.00070 },
    { nr: 8, stad: 'Malmö', niva: 'stadsdelen', lat: 55.59130, lng: 13.01010 },
    { nr: 9, stad: 'Malmö', niva: 'gatan', lat: 55.61310, lng: 12.97630 },
    { nr: 10, stad: 'Uppsala', niva: 'staden', lat: 59.85860, lng: 17.63890 },
    { nr: 11, stad: 'Uppsala', niva: 'stadsdelen', lat: 59.87800, lng: 17.67100 },
    { nr: 12, stad: 'Uppsala', niva: 'gatan', lat: 59.86400, lng: 17.63600 },
    { nr: 13, stad: 'Linköping', niva: 'staden', lat: 58.41080, lng: 15.62140 },
    { nr: 14, stad: 'Linköping', niva: 'stadsdelen', lat: 58.39800, lng: 15.57600 },
    { nr: 15, stad: 'Linköping', niva: 'gatan', lat: 58.41120, lng: 15.62400 },
    { nr: 16, stad: 'Örebro', niva: 'staden', lat: 59.27300, lng: 15.21340 },
    { nr: 17, stad: 'Örebro', niva: 'stadsdelen', lat: 59.27250, lng: 15.19500 },
    { nr: 18, stad: 'Örebro', niva: 'gatan', lat: 59.27000, lng: 15.21100 },
    { nr: 19, stad: 'Västerås', niva: 'staden', lat: 59.61060, lng: 16.54480 },
    { nr: 20, stad: 'Västerås', niva: 'stadsdelen', lat: 59.61700, lng: 16.53000 },
    { nr: 21, stad: 'Västerås', niva: 'gatan', lat: 59.60900, lng: 16.54800 },
    { nr: 22, stad: 'Helsingborg', niva: 'staden', lat: 56.04500, lng: 12.69450 },
    { nr: 23, stad: 'Helsingborg', niva: 'stadsdelen', lat: 56.03600, lng: 12.70000 },
    { nr: 24, stad: 'Helsingborg', niva: 'gatan', lat: 56.04750, lng: 12.69350 },
    { nr: 25, stad: 'Jönköping', niva: 'staden', lat: 57.78200, lng: 14.16100 },
    { nr: 26, stad: 'Jönköping', niva: 'stadsdelen', lat: 57.78300, lng: 14.18400 },
    { nr: 27, stad: 'Jönköping', niva: 'gatan', lat: 57.78350, lng: 14.17200 },
    { nr: 28, stad: 'Växjö', niva: 'staden', lat: 56.87260, lng: 14.81562 },
    { nr: 29, stad: 'Växjö', niva: 'stadsdelen', lat: 56.87440, lng: 14.80374 },
    { nr: 30, stad: 'Växjö', niva: 'gatan', lat: 56.87700, lng: 14.80200 },
];

/** Husskyltarna som loggskyltar. */
export function husskyltar(): Loggskylt[] {
    return HUSSKYLT_PLATSER.map(p => ({
        skyltId: egenSkyltId(p.nr) as string,
        typ: SKYLT_EGEN_TYP,
        namn: husskyltNamn(p.niva),
        lat: p.lat,
        lng: p.lng,
        till: null,
        niva: p.niva,
        hus: true as const,
    }));
}

/**
 * Listan med husskyltarna tillagda. En husskylt viker för en tecknad skylt på
 * samma nivå i närheten, och stadsskylten när staden redan har sina tre.
 */
export function medHusskyltar(skyltar: readonly Loggskylt[]): Loggskylt[] {
    const tecknade = skyltar.filter(s => !s.hus);
    const stadens = tecknade.filter(s => s.niva === 'staden');
    const tagna = new Set(tecknade.map(s => s.skyltId));
    const hus = husskyltar().filter(h => {
        if (tagna.has(h.skyltId)) return false;
        if (tecknade.some(s => s.niva === h.niva && skyltAvstandKm(s, h) <= HUSSKYLT_VIK_KM)) return false;
        if (h.niva === 'staden' && !stadenHarPlats(stadens, h)) return false;
        return true;
    });
    return [...tecknade, ...hus];
}

/** Raden i husskyltens kort: nivån och priset. */
export function husskyltText(niva: SkyltNiva): string {
    const n = SKYLT_NIVA_INFO[niva];
    return `${n.namn}, ${n.prisKr} kr i månaden. ${n.syns}`;
}
