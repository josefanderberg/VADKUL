/**
 * Brickans symbolstil under dev-provet med egna ikoner (#367). Egen liten
 * modul så att sidan och testknappen kan läsa stilen utan att dra in
 * ikonformerna (utils/brickaIcons) - de laddas bara med kartan.
 */

/** Hur brickans symbol ritas. 'linje' = produktionens stil sedan #371. */
export type BrickaSymbolStyle = 'emoji' | 'linje' | 'platta';

/** Testknappens varv och texter. */
export const BRICKA_SYMBOL_STYLES: { style: BrickaSymbolStyle; label: string }[] = [
    { style: 'emoji', label: 'Emoji' },
    { style: 'linje', label: 'Egna ikoner (vita)' },
    { style: 'platta', label: 'Egna ikoner (vit platta)' },
];
