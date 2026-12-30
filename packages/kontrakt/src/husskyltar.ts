/**
 * Våra egna "Vill du synas här?"-skyltar (#465). Josef 21/12 2026: "gör de i
 * de större städerna. typ vill du synas här?, eller kanske här? eller köp
 * denna för 99kr/m." En skylt per nivå i kartans 22 städer (#518; först tio,
 * Umeå och elva till kom 30/12). Trycket öppnar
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
 * PLATSERNA står där eventen är få (Josef 21/12) men så att skylten syns när
 * man har staden i bild (Josef 22/12: "man ser den typ inte när man är över
 * göteborg"). Kartans kakel är 512 px: vid zoom 11 på Göteborgs breddgrad är
 * 1 km ungefär 49 px, och en telefon visar bara ~195 px åt sidan från mitten.
 * Stadsskyltarna står därför i en park eller skog högst 130 px åt sidan och
 * 200 px uppåt eller nedåt från centrum vid zoom 11 (1,6-3,9 km), med minst
 * 50 px till närmaste event. Stadsdelen och Gatan flyttades in på samma sätt
 * 22/12 (Josef: "bara så det inte blir mitt i en klunga med event. Helst ute
 * på en enskild ö, skog eller liknande"): i en park, skog eller på en gräsyta,
 * högst 130 px åt sidan och 200 px uppåt eller nedåt vid zoomen där nivån tänds
 * (12 och 14), och inget event inom 50 px där. Aldrig på en kyrkogård eller i
 * vatten. Skyltarna döljs inte av eventen (loggskyltLayer). Flytta en genom
 * att ändra koordinaterna här. Nycklarna (löpnummer 1..999 bland de egna nålarna)
 * ändras aldrig: skyltkortet och statistiken känner igen skylten på dem.
 *
 * Ren modul, delas av webben och appen.
 */
import { HUS_PRIS_KR } from './husKop';
import type { Loggskylt } from './loggskyltar';
import {
    egenSkyltId, SKYLT_EGEN_TYP, skyltAvstandKm, stadenHarPlats,
    type SkyltKopNiva,
} from './skyltPrenumeration';

/**
 * Texten på husskyltens tavla, nivå för nivå i serien. Utan pris (appen,
 * som inte säljer något) frågar Gatan bara.
 */
export function husskyltNamn(niva: SkyltKopNiva, medPris = true): string {
    if (niva === 'staden') return 'Vill du synas på kartan?';
    if (niva === 'stadsdelen') return 'Eller kanske här?';
    // Radbrytningen på tavlan håller ihop priset (webbens loggskyltNamn namnOrd).
    return medPris ? `Din skylt här ${HUS_PRIS_KR.gatan} kr/mån` : 'Din skylt här?';
}

/** Så nära en tecknad skylt på samma nivå viker husskylten. */
export const HUSSKYLT_VIK_KM = 0.4;

interface HusPlats {
    /** Löpnummer bland de egna nålarna, 1..999, unikt och fast. */
    nr: number;
    stad: string;
    niva: SkyltKopNiva;
    lat: number;
    lng: number;
}

/** Tre per stad, en per nivå (se PLATSERNA ovan). */
export const HUSSKYLT_PLATSER: readonly HusPlats[] = [
    { nr: 1, stad: 'Stockholm', niva: 'staden', lat: 59.35852, lng: 18.06559 },
    { nr: 2, stad: 'Stockholm', niva: 'stadsdelen', lat: 59.35013, lng: 18.07135 },
    { nr: 3, stad: 'Stockholm', niva: 'gatan', lat: 59.32822, lng: 18.06763 },
    { nr: 4, stad: 'Göteborg', niva: 'staden', lat: 57.67180, lng: 11.97000 },
    { nr: 5, stad: 'Göteborg', niva: 'stadsdelen', lat: 57.69048, lng: 11.96314 },
    { nr: 6, stad: 'Göteborg', niva: 'gatan', lat: 57.70568, lng: 11.97332 },
    { nr: 7, stad: 'Malmö', niva: 'staden', lat: 55.58920, lng: 12.96633 },
    { nr: 8, stad: 'Malmö', niva: 'stadsdelen', lat: 55.61755, lng: 12.99574 },
    { nr: 9, stad: 'Malmö', niva: 'gatan', lat: 55.60234, lng: 13.00368 },
    { nr: 10, stad: 'Uppsala', niva: 'staden', lat: 59.86136, lng: 17.60247 },
    { nr: 11, stad: 'Uppsala', niva: 'stadsdelen', lat: 59.86589, lng: 17.64039 },
    { nr: 12, stad: 'Uppsala', niva: 'gatan', lat: 59.85544, lng: 17.64238 },
    { nr: 13, stad: 'Linköping', niva: 'staden', lat: 58.42664, lng: 15.64065 },
    { nr: 14, stad: 'Linköping', niva: 'stadsdelen', lat: 58.40400, lng: 15.61395 },
    { nr: 15, stad: 'Linköping', niva: 'gatan', lat: 58.40820, lng: 15.62128 },
    { nr: 16, stad: 'Örebro', niva: 'staden', lat: 59.28319, lng: 15.17903 },
    { nr: 17, stad: 'Örebro', niva: 'stadsdelen', lat: 59.28080, lng: 15.20446 },
    { nr: 18, stad: 'Örebro', niva: 'gatan', lat: 59.27378, lng: 15.21774 },
    { nr: 19, stad: 'Västerås', niva: 'staden', lat: 59.62068, lng: 16.57023 },
    { nr: 20, stad: 'Västerås', niva: 'stadsdelen', lat: 59.61755, lng: 16.53289 },
    { nr: 21, stad: 'Västerås', niva: 'gatan', lat: 59.61321, lng: 16.54331 },
    { nr: 22, stad: 'Helsingborg', niva: 'staden', lat: 56.06420, lng: 12.68075 },
    { nr: 23, stad: 'Helsingborg', niva: 'stadsdelen', lat: 56.04500, lng: 12.71237 },
    { nr: 24, stad: 'Helsingborg', niva: 'gatan', lat: 56.04265, lng: 12.69698 },
    { nr: 25, stad: 'Jönköping', niva: 'staden', lat: 57.77614, lng: 14.13694 },
    { nr: 26, stad: 'Jönköping', niva: 'stadsdelen', lat: 57.77711, lng: 14.15157 },
    { nr: 27, stad: 'Jönköping', niva: 'gatan', lat: 57.77996, lng: 14.15839 },
    { nr: 28, stad: 'Växjö', niva: 'staden', lat: 56.86861, lng: 14.78390 },
    { nr: 29, stad: 'Växjö', niva: 'stadsdelen', lat: 56.87049, lng: 14.79250 },
    { nr: 30, stad: 'Växjö', niva: 'gatan', lat: 56.87581, lng: 14.80478 },
    // Resten av kartans 22 städer (#518). Josef 30/12: fler ska se att platsen går att köpa.
    { nr: 31, stad: 'Norrköping', niva: 'staden', lat: 58.60919, lng: 16.18756 },
    { nr: 32, stad: 'Norrköping', niva: 'stadsdelen', lat: 58.58179, lng: 16.17623 },
    { nr: 33, stad: 'Norrköping', niva: 'gatan', lat: 58.59531, lng: 16.18288 },
    { nr: 34, stad: 'Umeå', niva: 'staden', lat: 63.83924, lng: 20.26609 },
    { nr: 35, stad: 'Umeå', niva: 'stadsdelen', lat: 63.83242, lng: 20.25682 },
    { nr: 36, stad: 'Umeå', niva: 'gatan', lat: 63.82337, lng: 20.26414 },
    { nr: 37, stad: 'Lund', niva: 'staden', lat: 55.73902, lng: 13.21174 },
    { nr: 38, stad: 'Lund', niva: 'stadsdelen', lat: 55.70155, lng: 13.20968 },
    { nr: 39, stad: 'Lund', niva: 'gatan', lat: 55.70060, lng: 13.19629 },
    { nr: 40, stad: 'Borås', niva: 'staden', lat: 57.73422, lng: 12.96276 },
    { nr: 41, stad: 'Borås', niva: 'stadsdelen', lat: 57.72348, lng: 12.95812 },
    { nr: 42, stad: 'Borås', niva: 'gatan', lat: 57.71848, lng: 12.93714 },
    { nr: 43, stad: 'Sundsvall', niva: 'staden', lat: 62.37790, lng: 17.29763 },
    { nr: 44, stad: 'Sundsvall', niva: 'stadsdelen', lat: 62.39773, lng: 17.31720 },
    { nr: 45, stad: 'Sundsvall', niva: 'gatan', lat: 62.39296, lng: 17.30706 },
    { nr: 46, stad: 'Gävle', niva: 'staden', lat: 60.68702, lng: 17.15979 },
    { nr: 47, stad: 'Gävle', niva: 'stadsdelen', lat: 60.66505, lng: 17.14434 },
    { nr: 48, stad: 'Gävle', niva: 'gatan', lat: 60.67634, lng: 17.14258 },
    { nr: 49, stad: 'Halmstad', niva: 'staden', lat: 56.67343, lng: 12.82816 },
    { nr: 50, stad: 'Halmstad', niva: 'stadsdelen', lat: 56.67882, lng: 12.84052 },
    { nr: 51, stad: 'Halmstad', niva: 'gatan', lat: 56.67184, lng: 12.85569 },
    { nr: 52, stad: 'Karlstad', niva: 'staden', lat: 59.36477, lng: 13.50669 },
    { nr: 53, stad: 'Karlstad', niva: 'stadsdelen', lat: 59.38551, lng: 13.48712 },
    { nr: 54, stad: 'Karlstad', niva: 'gatan', lat: 59.38072, lng: 13.49880 },
    { nr: 55, stad: 'Luleå', niva: 'staden', lat: 65.57653, lng: 22.17736 },
    { nr: 56, stad: 'Luleå', niva: 'stadsdelen', lat: 65.58676, lng: 22.16860 },
    { nr: 57, stad: 'Luleå', niva: 'gatan', lat: 65.58456, lng: 22.16044 },
    { nr: 58, stad: 'Kalmar', niva: 'staden', lat: 56.68153, lng: 16.37939 },
    { nr: 59, stad: 'Kalmar', niva: 'stadsdelen', lat: 56.67133, lng: 16.36754 },
    { nr: 60, stad: 'Kalmar', niva: 'gatan', lat: 56.66613, lng: 16.36953 },
    { nr: 61, stad: 'Östersund', niva: 'staden', lat: 63.16990, lng: 14.60789 },
    { nr: 62, stad: 'Östersund', niva: 'stadsdelen', lat: 63.18455, lng: 14.62283 },
    { nr: 63, stad: 'Östersund', niva: 'gatan', lat: 63.17920, lng: 14.63001 },
    { nr: 64, stad: 'Visby', niva: 'staden', lat: 57.64476, lng: 18.33514 },
    { nr: 65, stad: 'Visby', niva: 'stadsdelen', lat: 57.64780, lng: 18.29806 },
    { nr: 66, stad: 'Visby', niva: 'gatan', lat: 57.64018, lng: 18.30016 },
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
    const stadens = tecknade.filter(s => s.niva === 'staden' || s.niva === 'landet');
    const tagna = new Set(tecknade.map(s => s.skyltId));
    const hus = husskyltar().filter(h => {
        if (tagna.has(h.skyltId)) return false;
        if (tecknade.some(s => s.niva === h.niva && skyltAvstandKm(s, h) <= HUSSKYLT_VIK_KM)) return false;
        if (h.niva === 'staden' && !stadenHarPlats(stadens, h)) return false;
        return true;
    });
    return [...tecknade, ...hus];
}
