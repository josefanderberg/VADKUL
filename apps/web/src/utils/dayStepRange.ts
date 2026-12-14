// LÄNKPERIODEN SLÄPPS VID ETT EGET DAGSTEG (#390, 14/12 2026).
//
// Stadssidans multibrickor länkar till kartan med ?dag=0&dagar=N
// (heroBrickHref, #273), så kartan landar på en period på upp till 31 dagar.
// En period visar aldrig väder i plattan (#202: en ort och EN dag). Pilarna,
// dagpillen och +N-knappen flyttade bara fönstret och behöll perioden, så
// vädret kom aldrig tillbaka hur man än klickade (Josef 8/12: "när jag klickat
// runt lite på dagarna, så försvinner tempraturen vid dagen").
//
// Dag och vecka är dagväljarens egna lägen och står kvar vid ett steg (31/8:
// "hoppa en dag åt gången", veckofönstret flyttas en dag). Alla andra längder
// kommer från en länk och blir en dag vid första egna steget.
//
// Ren logik (ingen React), testad i dayStepRange.test.ts.

/** Dagväljarens veckoläge (reglaget och "Hela veckan" sätter 7). */
export const PICKER_WEEK_DAYS = 7;

/** Periodens längd efter ett eget dagsteg (pil, dagpill, Nästa över ett
 *  dagbyte eller +N): dag och vecka står kvar, en länkperiod blir en dag. */
export function rangeAfterDayStep(rangeDays: number): number {
    return rangeDays === 1 || rangeDays === PICKER_WEEK_DAYS ? rangeDays : 1;
}
