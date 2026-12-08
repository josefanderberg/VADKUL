import { STAR_PATH_D, STAR_STROKE_W, STAR_TIER_COLORS, STAR_TIER_TEXT, STAR_VIEW_BOX, type StarTier } from '@/utils/starTier';

/**
 * SILVER- OCH BRONSSTJÄRNAN (#365, Josef 8/12 2026: "göra så event kan få
 * silver stjärnor. om någon klickat på anmäl" och brons när de har
 * visningar, "så ser man om de har några visningar"). Sitter där
 * guldstjärnan (BoostStar) sitter - på listraderna, i väljarlistan, i sök-/
 * sparat-raderna och på kortet - men bara när eventet INTE är boostat: guldet
 * går alltid före. Samma form och färger som stjärnan på kartbrickan
 * (utils/starTier).
 *
 * Utan `pill`/`bare` = rund ljus platta med stjärnan (rader och bilder),
 * `small` för den som hänger på emoji-cirkeln. `bare` = bara stjärnan, för
 * löpande text (kortets titel). `pill` = stjärnan med förklaringen i text
 * ("Har visningar" / "Klick på anmäl").
 */
export default function TierStar({ tier, pill = false, bare = false, small = false, className = '' }: {
    tier: StarTier;
    pill?: boolean;
    bare?: boolean;
    small?: boolean;
    className?: string;
}) {
    const c = STAR_TIER_COLORS[tier];
    const text = STAR_TIER_TEXT[tier];
    const glyph = (size: number) => (
        <svg viewBox={STAR_VIEW_BOX} width={size} height={size} aria-hidden className="shrink-0 overflow-visible">
            <path d={STAR_PATH_D} fill={c.mid} stroke={c.edge} strokeWidth={STAR_STROKE_W} strokeLinejoin="round" paintOrder="stroke" />
        </svg>
    );
    if (pill) {
        return (
            <span
                title={text.title}
                style={{ backgroundColor: c.plate, color: c.text, borderColor: c.mid }}
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-black uppercase tracking-wider leading-none whitespace-nowrap ${className}`}
            >
                {glyph(12)}
                {text.label}
            </span>
        );
    }
    if (bare) {
        return (
            <span role="img" aria-label={text.title} title={text.title} className={`inline-flex items-center justify-center leading-none ${className}`}>
                {glyph(small ? 14 : 18)}
            </span>
        );
    }
    return (
        <span
            role="img"
            aria-label={text.title}
            title={text.title}
            style={{ backgroundColor: c.plate }}
            className={`inline-flex items-center justify-center rounded-full ring-2 ring-white dark:ring-zinc-900 shadow leading-none ${
                small ? 'w-4 h-4' : 'w-5 h-5'
            } ${className}`}
        >
            {glyph(small ? 11 : 14)}
        </span>
    );
}
