/**
 * Dagväljarens veckomärke (#311, Josef 1/12: "när man klickar förbi 1 vecka
 * framåt på dagen ... då vill jag att det står en lite 1v+ ... enklare att ha
 * koll på var man är"). Dagradens etikett byter tyst format från veckodag
 * ("Måndag") till datum ("Tis 8 dec") vid 7 dagar fram; märket säger hur
 * många HELA veckor fram man står, så man märker när man passerat gränsen.
 *
 * null = inget märke (idag och de sex närmaste dagarna).
 */
export function weeksAheadLabel(dayOffset: number): string | null {
    if (!Number.isFinite(dayOffset) || dayOffset < 7) return null;
    return `${Math.floor(dayOffset / 7)}v+`;
}
