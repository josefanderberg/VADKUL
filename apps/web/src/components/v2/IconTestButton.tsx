'use client';

/**
 * TESTKNAPP för egna ikoner på brickorna (#367, Josef 8/12: "kan vi skapa
 * tydligare ikoner själva för eventen. så att vi inte behöver använda emoji"
 * och "att vi kan testa byta mot andra ikoner på eventen"). Bara i
 * `npm run dev` - renderar ingenting i produktion, där stilen sedan #371 alltid är
 * 'linje' (de vita ikonerna); före #371 var den
 * emoji. Samma mönster som väderknappen i #308. Varje tryck stegar till nästa
 * stil: Emoji -> Egna ikoner (vita) -> Egna ikoner (vit platta) -> Emoji.
 *
 * Ikonerna och vilken emoji som får vilken bor i utils/brickaIcons.
 */
import { BRICKA_SYMBOL_STYLES, type BrickaSymbolStyle } from '@/utils/brickaSymbolStyle';

const IS_DEV = process.env.NODE_ENV !== 'production';

export default function IconTestButton({ style, onChange }: { style: BrickaSymbolStyle; onChange: (s: BrickaSymbolStyle) => void }) {
    if (!IS_DEV) return null;
    const i = Math.max(0, BRICKA_SYMBOL_STYLES.findIndex(s => s.style === style));
    return (
        <button
            type="button"
            onClick={() => onChange(BRICKA_SYMBOL_STYLES[(i + 1) % BRICKA_SYMBOL_STYLES.length].style)}
            className="fixed left-3 top-1/2 -translate-y-1/2 z-[1400] rounded-full bg-black/75 px-3 py-2 text-xs font-bold text-white shadow-lg"
            title="Testknapp (bara npm run dev): växla brickornas symbol"
        >
            Symbol: {BRICKA_SYMBOL_STYLES[i].label}
        </button>
    );
}
