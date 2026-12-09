/**
 * Symbolerna i stadssidans pitch-ruta (#434): små kopior av det man faktiskt
 * får på kartan, i stället för emoji (Josef 9/12 2026: "Så den inte ser så
 * dålig ut med emojis. ha egna symboler isf").
 *
 *   - PitchBricka 'bla'  = ett skapat event: kartans nål-bricka i VADKUL-blått
 *   - PitchBricka 'guld' = boost: guldbrickan med stjärna vid axeln, samma
 *                          gradient och kant som kartan (v2MapBricka)
 *   - PitchLoggskylt     = restaurangskylten (#232): en loggplatta med
 *                          vägmärket H6 Restaurang litet ovanför (#332)
 *
 * Ikonerna i brickorna är kartans egna (utils/brickaIcons), vägmärkets motiv
 * är originalet (utils/poiSignPictograms). Ren SVG utan hooks: renderas även
 * på servern.
 */
import { BRICKA_ICON_GRID, BRICKA_ICON_PATHS, BRICKA_ICON_STROKE, type BrickaIconName } from '@/utils/brickaIcons';
import { POI_SIGN_PICTOGRAMS } from '@/utils/poiSignPictograms';

/**
 * Brickans form i en ruta med sidan 20 kring origo: tre rundade hörn med
 * radien S/2 och ett spetsigt. Roterad 45° pekar spetsen rakt ner, som nålen
 * på kartan.
 */
const DROP = 'M-10 0A10 10 0 0 1 0-10A10 10 0 0 1 10 0L10 10L0 10A10 10 0 0 1-10 0Z';

/** Stjärnan vid guldbrickans axel (fem uddar kring origo). */
function starPath(r: number, inner: number): string {
    const pts: string[] = [];
    for (let i = 0; i < 10; i++) {
        const rad = (Math.PI / 5) * i - Math.PI / 2;
        const len = i % 2 === 0 ? r : inner;
        pts.push(`${(Math.cos(rad) * len).toFixed(2)} ${(Math.sin(rad) * len).toFixed(2)}`);
    }
    return `M${pts.join('L')}Z`;
}
const STAR = starPath(5.2, 2.3);

const BRICKA_COLORS = {
    // VADKUL-blått, ljusare uppe till vänster som brickornas gradient.
    bla: { stops: ['#3b97d3', '#006AA7', '#004270'], edge: '#8fc8ee', ink: '#ffffff' },
    // Kartans guldkropp (v2MapBricka goldBody): samma tre stopp och kant.
    guld: { stops: ['#ffe9a3', '#f0b429', '#a8730a'], edge: '#fff3c4', ink: '#5b3a06' },
} as const;

interface BrickaProps {
    variant: keyof typeof BRICKA_COLORS;
    icon: BrickaIconName;
    /** Sida i px. */
    size?: number;
    className?: string;
}

export function PitchBricka({ variant, icon, size = 44, className }: BrickaProps) {
    const c = BRICKA_COLORS[variant];
    const id = `pitch-bricka-${variant}`;
    const star = variant === 'guld';
    // Ikonen: 11 enheter bred, centrerad i brickans runda kropp.
    const iconScale = 11 / BRICKA_ICON_GRID;
    return (
        <svg viewBox="0 0 40 40" width={size} height={size} aria-hidden="true" className={className} style={{ display: 'block', overflow: 'visible' }}>
            <defs>
                <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0" stopColor={c.stops[0]} />
                    <stop offset="0.55" stopColor={c.stops[1]} />
                    <stop offset="1" stopColor={c.stops[2]} />
                </linearGradient>
            </defs>
            {/* Skuggan under spetsen, som på kartan. */}
            <ellipse cx="20" cy="33.5" rx="5" ry="1.4" fill="rgba(0,0,0,0.35)" />
            <g transform="translate(20 16.5) rotate(45)">
                <path d={DROP} fill={`url(#${id})`} stroke={c.edge} strokeWidth="1.6" strokeLinejoin="round" />
            </g>
            <g transform={`translate(${20 - 5.5} ${16.5 - 5.5}) scale(${iconScale})`}>
                <path
                    d={BRICKA_ICON_PATHS[icon]}
                    fill="none"
                    stroke={c.ink}
                    strokeWidth={BRICKA_ICON_STROKE * 1.1}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                />
            </g>
            {star && (
                <g transform="translate(31 6)">
                    <path d={STAR} fill="#ffd54a" stroke="#7a4d05" strokeWidth="1.1" strokeLinejoin="round" />
                </g>
            )}
        </svg>
    );
}

/** Vägmärket H6 Restaurang: blå platta, vit kantlinje, vitt fält, svart motiv. */
function H6Sign({ x, y, s }: { x: number; y: number; s: number }) {
    const { box, shapes } = POI_SIGN_PICTOGRAMS.restaurang;
    // Fältet är lite mindre än vägmärkets 62,5 %: i den här storleken
    // försvinner annars den blå plattan mellan kantlinjen och fältet.
    const field = s * 0.56;
    const fx = x + (s - field) / 2;
    const fy = y + (s - field) / 2;
    const k = field / box[2];
    return (
        <g>
            <rect x={x} y={y} width={s} height={s} rx={s * 0.22} fill="#0b2550" />
            <rect x={x + 0.7} y={y + 0.7} width={s - 1.4} height={s - 1.4} rx={s * 0.19} fill="#ffffff" />
            <rect x={x + 1.3} y={y + 1.3} width={s - 2.6} height={s - 2.6} rx={s * 0.16} fill="#0c479d" />
            <rect x={fx} y={fy} width={field} height={field} rx={1} fill="#ffffff" />
            <g transform={`translate(${fx} ${fy}) scale(${k}) translate(${-box[0]} ${-box[1]})`}>
                {shapes.map((sh, i) => (
                    <path key={i} d={sh.d} fill={sh.white ? '#ffffff' : '#000000'} />
                ))}
            </g>
        </g>
    );
}

/**
 * Restaurangskylten (#232/#332): en större platta för ställets logga med
 * guldkant, vägmärket litet ovanför och en stolpe ner till platsen. Loggan är
 * en platshållare (butiksikonen) - det är stället som fyller den.
 */
export function PitchLoggskylt({ size = 44, className }: { size?: number; className?: string }) {
    const iconScale = 13 / BRICKA_ICON_GRID;
    return (
        <svg viewBox="0 0 40 40" width={size} height={size} aria-hidden="true" className={className} style={{ display: 'block', overflow: 'visible' }}>
            <defs>
                <linearGradient id="pitch-logg-ram" x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0" stopColor="#ffe9a3" />
                    <stop offset="0.55" stopColor="#f0b429" />
                    <stop offset="1" stopColor="#a8730a" />
                </linearGradient>
            </defs>
            <ellipse cx="20" cy="38.4" rx="4" ry="1.1" fill="rgba(0,0,0,0.35)" />
            {/* Stolpen */}
            <rect x="18.6" y="30" width="2.8" height="8.4" rx="1" fill="#9aa4b2" stroke="#0b2550" strokeWidth="0.8" />
            {/* Loggplattan: guldram, vit platta, loggan i mitten. */}
            <rect x="6.5" y="9" width="27" height="22" rx="6" fill="url(#pitch-logg-ram)" />
            <rect x="8.3" y="10.8" width="23.4" height="18.4" rx="4.4" fill="#ffffff" />
            <g transform={`translate(${20 - 6.5} ${20 - 6.5}) scale(${iconScale})`}>
                <path
                    d={BRICKA_ICON_PATHS.store}
                    fill="none"
                    stroke="#052846"
                    strokeWidth={BRICKA_ICON_STROKE}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                />
            </g>
            {/* Vägmärket litet ovanför plattan. */}
            <H6Sign x={13.5} y={-3} s={13} />
        </svg>
    );
}
