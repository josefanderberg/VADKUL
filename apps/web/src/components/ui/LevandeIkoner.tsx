/**
 * POPULÄRA OCH JUL SOM LEVANDE IKONER (#387, Josef 8/12 2026: "byta alla
 * ikoner. inte ha några emojis. på populära och andra ikoner också" och om
 * 🔥 och 🎄: "action eller julklappsrim, värme och en känsla av kling. kan vi
 * göra nått för att få det att bli ännu bättre").
 *
 * Samma linjestil som brickornas ikoner (24 x 24, linje 2.2, rundade ändar,
 * utils/brickaIcons), men med liv:
 *
 *   Flamma (Populära): lågan fladdrar hela tiden, kärnan glöder i otakt och
 *   gnistor stiger ur toppen. Var femte sekund flammar den upp med ett
 *   glödsken - i takt med svärdsblinken (.chip-klinga) som sveper över
 *   Populära-chippet.
 *
 *   Gran (Jul): kulorna lyser i tur och ordning som en ljusslinga, och var
 *   tionde sekund KLINGAR granen: den svänger som en bjällra från foten,
 *   stjärnan tindrar och klangbågar slår ut på båda sidor - i takt med
 *   julchippets guldglimt (.chip-jul).
 *
 * Färgerna och rörelserna bor i globals.css (.vk-flamma, .vk-gran). `ink`:
 *   'farg'     = egna färger, ljusa på ljust och glödande i mörkt läge
 *   'pa-vitt'  = egna färger för vita plattor (kartans pillar), även i mörkt läge
 *   'pa-morkt' = egna färger för mörka ytor (sökpanelen), även i ljust läge
 *   'text'     = textens färg (valda chips) - kulorna och stjärnan förblir guld
 *
 * Ingen rörelse under prefers-reduced-motion. Ren komponent utan hooks - går
 * att rendera på servern (stadssidorna).
 */

export type LevandeInk = 'farg' | 'pa-vitt' | 'pa-morkt' | 'text';

interface LevandeIkonProps {
    ink?: LevandeInk;
    /** Ikonens sida som CSS-längd. Standard 1.15em = följer texten, som EventSymbol. */
    size?: string;
    className?: string;
}

const SVG_STYLE = { display: 'inline-block', verticalAlign: '-0.2em', flexShrink: 0, overflow: 'visible' } as const;

// Lucides flame (ISC), samma form som brickornas ikoner kommer ifrån.
const FLAMMA_KANT = 'M12 3q1 4 4 6.5t3 5.5a1 1 0 0 1-14 0 5 5 0 0 1 1-3 1 1 0 0 0 5 0c0-2-1.5-3-1.5-5q0-2 2.5-4';
// Den glödande kärnan: en droppe i lågans mitt.
const FLAMMA_KARNA = 'M12.4 12.9c1.5 1.6 2.4 2.8 2.4 4.1a2.4 2.4 0 0 1-4.8 0c0-1.3.9-2.5 2.4-4.1z';

// Lucides tree-pine (ISC) - samma gran som brickornas.
const GRAN_KANT = 'M17 14l3 3.3a1 1 0 0 1-.7 1.7H4.7a1 1 0 0 1-.7-1.7L7 14h-.3a1 1 0 0 1-.7-1.7L9 9h-.2A1 1 0 0 1 8 7.3L12 3l4 4.3a1 1 0 0 1-.8 1.7H15l3 3.3a1 1 0 0 1-.7 1.7H17ZM12 22v-3';
// Femuddig stjärna i toppen, mitt i (12, 2.9).
const GRAN_STJARNA = 'M12.00 -0.40 L12.85 1.73 L15.14 1.88 L13.38 3.35 L13.94 5.57 L12.00 4.35 L10.06 5.57 L10.62 3.35 L8.86 1.88 L11.15 1.73Z';
// Klangbågarna som slår ut när granen klingar.
const KLANG_HOGER = 'M16.4 -1.2a6 6 0 0 1 2.6 4.6';
const KLANG_VANSTER = 'M7.6 -1.2a6 6 0 0 0-2.6 4.6';

export function Flamma({ ink = 'farg', size = '1.15em', className = '' }: LevandeIkonProps) {
    return (
        <svg
            xmlns="http://www.w3.org/2000/svg"
            viewBox="0 0 24 24"
            width={size}
            height={size}
            fill="none"
            strokeWidth={2.2}
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
            className={`vk-flamma vk-ink-${ink} ${className}`}
            style={SVG_STYLE}
        >
            <g className="vk-flamma-kropp">
                <path className="vk-flamma-karna" d={FLAMMA_KARNA} stroke="none" />
                <path className="vk-flamma-kant" d={FLAMMA_KANT} />
            </g>
            <circle className="vk-gnista vk-gnista-1" cx="15.6" cy="6.4" r="1.15" stroke="none" />
            <circle className="vk-gnista vk-gnista-2" cx="9.2" cy="5.6" r="0.95" stroke="none" />
        </svg>
    );
}

export function Gran({ ink = 'farg', size = '1.15em', className = '' }: LevandeIkonProps) {
    return (
        <svg
            xmlns="http://www.w3.org/2000/svg"
            viewBox="0 0 24 24"
            width={size}
            height={size}
            fill="none"
            strokeWidth={2.2}
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
            className={`vk-gran vk-ink-${ink} ${className}`}
            style={SVG_STYLE}
        >
            <g className="vk-gran-kropp">
                <path className="vk-gran-kant" d={GRAN_KANT} />
                <circle className="vk-kula vk-kula-1" cx="10.4" cy="11.7" r="1.5" stroke="none" />
                <circle className="vk-kula vk-kula-2" cx="14.3" cy="15.9" r="1.5" stroke="none" />
                <circle className="vk-kula vk-kula-3" cx="9.1" cy="16.3" r="1.5" stroke="none" />
                <path className="vk-gran-stjarna" d={GRAN_STJARNA} strokeWidth={0.7} />
            </g>
            <path className="vk-klang vk-klang-h" d={KLANG_HOGER} strokeWidth={1.7} />
            <path className="vk-klang vk-klang-v" d={KLANG_VANSTER} strokeWidth={1.7} />
        </svg>
    );
}
