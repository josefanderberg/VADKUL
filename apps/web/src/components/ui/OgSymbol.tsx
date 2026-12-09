/**
 * SYMBOLERNA I DELNINGSBILDERNA (satori/ImageResponse) som egna ikoner i
 * stället för emoji (#439, Josef 9/12 2026: "jag vill inte ha några emoji
 * ikoner kvar någonstans, på varken webb eller app"). Samma former som
 * kartans brickor och EventSymbol (utils/brickaIcons), ritade som inline-SVG
 * eftersom satori varken har DOM eller CSS-klasser. Bara egna data i
 * attributen - eventets emoji väljer ikonen men ritas aldrig.
 *
 * Satori kräver display:flex på divar med flera barn; svg:erna är löv och
 * kan stå direkt i en flex-div.
 */
import { BRICKA_ICON_GRID, BRICKA_ICON_PATHS, BRICKA_ICON_STROKE, symbolIconFor, type BrickaIconName } from '@/utils/brickaIcons';
import { STAR_PATH_D, STAR_VIEW_BOX } from '@/utils/starTier';

/** Eventets (eller kategorins) symbol som linjeikon. `color` utelämnad = kategorins färg. */
export function OgSymbol({ emoji, category, size, color, icon, path }: {
    emoji?: string | null;
    category?: string | null;
    size: number;
    color?: string;
    /** Välj ikonen direkt i stället för via emojin. */
    icon?: BrickaIconName;
    /** Egen path i 24 x 24-rutnätet (lucide-form som brickorna saknar). */
    path?: string;
}) {
    const picked = symbolIconFor(emoji, category);
    const name = icon ?? picked.icon ?? 'sparkles';
    return (
        <svg
            width={size}
            height={size}
            viewBox={`0 0 ${BRICKA_ICON_GRID} ${BRICKA_ICON_GRID}`}
            fill="none"
            stroke={color ?? picked.hex ?? '#006AA7'}
            strokeWidth={BRICKA_ICON_STROKE}
            strokeLinecap="round"
            strokeLinejoin="round"
        >
            <path d={path ?? BRICKA_ICON_PATHS[name]} />
        </svg>
    );
}

/** Lucide-former för annonsbilderna (ISC), skrivna som en path var. */
export const OG_EXTRA_PATHS = {
    plus: 'M5 12h14M12 5v14',
    share: 'M15 5a3 3 0 1 0 6 0a3 3 0 1 0 -6 0M3 12a3 3 0 1 0 6 0a3 3 0 1 0 -6 0M15 19a3 3 0 1 0 6 0a3 3 0 1 0 -6 0M8.59 13.51l6.83 3.98M15.41 6.51l-6.82 3.98',
} as const;

/** Boostens/stjärnans guldstjärna (samma form som kartans), i stället för ⭐. */
export function OgStar({ size }: { size: number }) {
    return (
        <svg width={size} height={size} viewBox={STAR_VIEW_BOX}>
            <path d={STAR_PATH_D} fill="#fbbf24" stroke="#92400e" strokeWidth={0.18} strokeLinejoin="round" />
        </svg>
    );
}
