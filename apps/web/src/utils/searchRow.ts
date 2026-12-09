/**
 * Sökradens inforad (#400, Josef 9/12: "ta bort den taggen typ kurs. Det
 * räcker att bara 06:00 står man fattar om det är tid. sen arrangör och sen
 * hur långt det är dit"). Raden i sökarket och kortets sök läser
 * "06:00 · arrangör · 2,3 km": ingen klockikon, inget "kl", ingen
 * kategoritagg (symbolen i kolumnen säger redan det).
 *
 * Appens sökrad (vadkul-app src/lib/listRad sökTid/sökArrangör) är en kopia
 * - ändras reglerna här ska den följa.
 */
import { NO_TIME_PAST_HOUR } from '@/components/v2/v2MapBricka';
import { hostLabelFor } from './hostLabel';

const MONTH_DAY: Intl.DateTimeFormatOptions = { weekday: 'short', day: 'numeric', month: 'short' };

/**
 * Tiden först i sökraden.
 *
 * - Under en dagrubrik (`dated` = false) står bara klockslaget, "06:00" -
 *   rubriken säger redan vilken dag.
 * - I den fria sökets rubriklösa lista (`dated` = true) behövs dagen när den
 *   inte är idag: "imorgon 06:00", "ons 10 dec 06:00".
 * - Event utan klockslag: dagen i rubriklösa listan, annars inget. Idag efter
 *   kl 20 "Idag", eftersom statusbrickan då säger "Har varit" (samma regel
 *   som kortlistans formatTimeHint).
 */
export function searchRowTime(time: Date, now: number, hasSpecificTime = true, dated = false): string {
    const sameDay = time.toDateString() === new Date(now).toDateString();
    if (!hasSpecificTime) {
        if (sameDay) {
            const cutoff = new Date(time);
            cutoff.setHours(NO_TIME_PAST_HOUR, 0, 0, 0);
            return now >= cutoff.getTime() ? 'Idag' : '';
        }
        return dated ? time.toLocaleDateString('sv-SE', MONTH_DAY) : '';
    }
    const hhmm = time.toLocaleTimeString('sv-SE', { hour: '2-digit', minute: '2-digit' });
    if (sameDay || !dated) return hhmm;
    const tomorrow = new Date(now);
    tomorrow.setDate(tomorrow.getDate() + 1);
    if (time.toDateString() === tomorrow.toDateString()) return `imorgon ${hhmm}`;
    return `${time.toLocaleDateString('sv-SE', MONTH_DAY)} ${hhmm}`;
}

/**
 * Arrangören i sökraden: värdnamnet, annars källans domän (samma etikett som
 * eventkortet, hostLabelFor). null när inget finns - raden visar då ingen
 * "Okänd".
 */
export function searchRowHost(hostName: string | null | undefined, url: string | null | undefined): string | null {
    const label = hostLabelFor(hostName, url);
    return label === 'Okänd' ? null : label;
}

/**
 * Dagen i bildraderna under eventkortet (#423), där klockslaget står i en
 * egen kolumn längst till vänster (searchRowTime utan datum). Dagen hamnar
 * då först i inforaden, och bara där raden saknar dagrubrik (`dated`):
 * "imorgon" eller "ons 10 dec". Tom sträng för idag och under en dagrubrik.
 */
export function listRowDay(time: Date, now: number, dated = false): string {
    if (!dated) return '';
    if (time.toDateString() === new Date(now).toDateString()) return '';
    const tomorrow = new Date(now);
    tomorrow.setDate(tomorrow.getDate() + 1);
    if (time.toDateString() === tomorrow.toDateString()) return 'imorgon';
    return time.toLocaleDateString('sv-SE', MONTH_DAY);
}
