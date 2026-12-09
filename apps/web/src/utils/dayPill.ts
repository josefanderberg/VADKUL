// DAGPILLEN OVANFÖR DET UPPDRAGNA KORTET (#440, Josef 9/12: "när vi drar upp
// eventkortet så man inte kan se dagsväljaren där nere. kan vi göra så man
// kan byta dag eller ifrån dag och vecka där uppe"). Pillen står i raden med
// Nästa, så etiketterna måste vara korta: dagväljarens getDayLabel ger
// "Lör 20 dec" och "14 dec-20 dec", som inte ryms bredvid Nästa på en
// telefon. Ren logik (ingen React), testad i dayPill.test.ts.

const MONTHS = ['jan', 'feb', 'mars', 'apr', 'maj', 'juni', 'juli', 'aug', 'sep', 'okt', 'nov', 'dec'];
const WEEKDAYS = ['Söndag', 'Måndag', 'Tisdag', 'Onsdag', 'Torsdag', 'Fredag', 'Lördag'];

function addDays(today: Date, offset: number): Date {
    const d = new Date(today);
    d.setHours(12, 0, 0, 0);
    d.setDate(d.getDate() + offset);
    return d;
}

/** Den valda dagen: Idag, Imorgon, veckodagen inom en vecka och datumet
 *  ("20 dec") längre fram. */
export function dayPillLabel(offset: number, today: Date = new Date()): string {
    if (offset <= 0) return 'Idag';
    if (offset === 1) return 'Imorgon';
    const d = addDays(today, offset);
    if (offset <= 6) return WEEKDAYS[d.getDay()];
    return `${d.getDate()} ${MONTHS[d.getMonth()]}`;
}

/** Det valda veckofönstret: "Veckan" när det börjar idag, annars spannet
 *  ("14-20 dec", över ett månadsskifte "29 dec-4 jan"). */
export function weekPillLabel(offset: number, days = 7, today: Date = new Date()): string {
    if (offset <= 0 && days === 7) return 'Veckan';
    const start = addDays(today, Math.max(0, offset));
    const end = addDays(today, Math.max(0, offset) + Math.max(1, days) - 1);
    if (start.getMonth() === end.getMonth()) {
        return `${start.getDate()}-${end.getDate()} ${MONTHS[end.getMonth()]}`;
    }
    return `${start.getDate()} ${MONTHS[start.getMonth()]}-${end.getDate()} ${MONTHS[end.getMonth()]}`;
}
