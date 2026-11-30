'use client';

/**
 * TILLFÄLLIG TESTKNAPP för vädret över kartan (#308, Josef 30/11: "det är så
 * jobbigt att leta efter båda vädrena när jag ska testa"). Bara i
 * `npm run dev` - renderar ingenting i produktion. Varje tryck stegar till
 * nästa SMHI-symbol, så moln, sol och nederbörd följer med samtidigt:
 * SMHI (riktiga vädret) -> Klart -> Växlande -> Mulet -> snö 1-3 -> regn 1-3
 * -> snöblandat 1-3 -> SMHI. Tas bort innan #308 stängs.
 */
import { weatherText } from '@/utils/smhiWeather';

const IS_DEV = process.env.NODE_ENV !== 'production';

/** null = SMHI:s riktiga väder. */
export const WEATHER_TEST_SYMBOLS: (number | null)[] = [null, 1, 3, 6, 25, 26, 27, 18, 19, 20, 22, 23, 24];

export default function WeatherTestButton({ symbol, onChange }: { symbol: number | null; onChange: (s: number | null) => void }) {
    if (!IS_DEV) return null;
    const i = WEATHER_TEST_SYMBOLS.indexOf(symbol);
    return (
        <button
            type="button"
            onClick={() => onChange(WEATHER_TEST_SYMBOLS[(i + 1) % WEATHER_TEST_SYMBOLS.length])}
            className="fixed left-3 top-1/2 -translate-y-1/2 z-[1400] rounded-full bg-black/75 px-3 py-2 text-xs font-bold text-white shadow-lg"
            title="Testknapp (bara npm run dev): växla väder över kartan"
        >
            Väder: {symbol == null ? 'SMHI' : weatherText(symbol)}
        </button>
    );
}
