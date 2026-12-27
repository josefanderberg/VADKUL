/**
 * Adresser som aldrig är event, för hide-junk (nattkedjan). För sidor som en
 * stängd källa redan har sparat. Kräv hela adressen, så att riktiga event på
 * samma sajt inte följer med.
 */
const JUNK_URLS: { name: string; re: RegExp }[] = [
    // Älmhults temasidor och tomma mallsida (#485). De riktiga eventen ligger
    // på visaevenemang.4144.html?sv.target=…&id=… och har alltid en query.
    { name: 'almhult-temasida', re: /^https:\/\/www\.almhult\.se\/upplevgora\/evenemang\/[^/?#]+\.html$/i },
];

/** Regelns namn om adressen är en känd icke-eventsida, annars null. */
export function junkUrlRule(url: string): string | null {
    return JUNK_URLS.find((r) => r.re.test(url))?.name ?? null;
}
