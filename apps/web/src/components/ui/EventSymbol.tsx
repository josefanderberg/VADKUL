/**
 * EVENTETS ELLER KATEGORINS SYMBOL som egen ikon i stället för emoji (#371,
 * Josef 8/12 2026 efter provet i #367: "skitbra ikoner. ha dem nu istället"
 * och "byt dem i alla kategorier och framför titeln på eventen på alla
 * sidor"). Samma ikon som kartans bricka visar: emojins egen, annars
 * kategorins (utils/brickaIcons). Finns ingen ikon skrivs emojin som förut.
 *
 * Ikonen följer textstorleken (1.15em) och ritas som linje. `ink`:
 *   'kategori' (standard) = kategorins färg, för neutrala bakgrunder
 *   'text'                = textens färg (currentColor), för färgade ytor
 *                           som valda chips och brickor
 *
 * Ren komponent utan hooks - går att rendera på servern (stadssidorna).
 */
import { BRICKA_ICON_GRID, BRICKA_ICON_PATHS, BRICKA_ICON_STROKE, symbolIconFor } from '@/utils/brickaIcons';

interface EventSymbolProps {
    /** Eventets (eller kategorins) emoji - väljer ikonen, och är reserven. */
    emoji?: string | null;
    /** Kategorin: reservikonen och färgen. */
    category?: string | null;
    ink?: 'kategori' | 'text';
    /** Ikonens sida som CSS-längd. Standard 1.15em = följer textstorleken. */
    size?: string;
    className?: string;
}

export default function EventSymbol({ emoji, category, ink = 'kategori', size = '1.15em', className }: EventSymbolProps) {
    const { icon, hex } = symbolIconFor(emoji, category);
    if (!icon) return <>{emoji ?? ''}</>;
    return (
        <svg
            xmlns="http://www.w3.org/2000/svg"
            viewBox={`0 0 ${BRICKA_ICON_GRID} ${BRICKA_ICON_GRID}`}
            width={size}
            height={size}
            fill="none"
            stroke={ink === 'kategori' && hex ? hex : 'currentColor'}
            strokeWidth={BRICKA_ICON_STROKE}
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
            className={className}
            style={{ display: 'inline-block', verticalAlign: '-0.2em', flexShrink: 0 }}
        >
            <path d={BRICKA_ICON_PATHS[icon]} />
        </svg>
    );
}
