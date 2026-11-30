'use client';

/**
 * Snö och regn över kartan (#308, Josef 30/11: "kan du göra så du vet att det
 * snöar på skärmen om det ska snöa då. eller regna om det gör det. typ som i
 * startbilden på webben").
 *
 * Vädret är dagchipets (ortens SMHI-prognos för plattans dag, bara ortens
 * egen - aldrig förra ortens medan en ny hämtas). Vad symbolen betyder, hur
 * många partiklar styrkan ger och hur de rör sig bor i kontraktets
 * weatherPrecip (testat, delas med appen). Här ritas de med CSS-animationer,
 * samma grepp som välkomstrutans julsnö: inget per bildruta i JS.
 *
 * Lagret ligger direkt ovanför kartan (V2Map-roten är z-0) och under allt
 * krom; klick går igenom. Med reducerad rörelse döljs det helt (CSS).
 *
 * TESTVÄXEL (bara `npm run dev`, aldrig i produktion): `?vader=sno`,
 * `?vader=regn` eller `?vader=snoblandat` (+ `&styrka=1|2|3`) visar
 * nederbörden oavsett SMHI, så den går att se en dag utan snö.
 * TILLFÄLLIG TESTKNAPP (Josef 30/11: "det är så jobbigt att leta efter båda
 * vädrena"): också bara i dev, vänsterkanten mitt på skärmen. Varje tryck
 * stegar SMHI -> snö 1-3 -> regn 1-3 -> snöblandat 1-3 -> SMHI. Tas bort
 * innan #308 stängs.
 */
import { useMemo, useState, useSyncExternalStore, type CSSProperties } from 'react';
import { precipParticles, type PrecipIntensity, type Precipitation } from '@/utils/smhiWeather';

const TEST_KIND: Record<string, Precipitation['kind']> = { sno: 'snow', regn: 'rain', snoblandat: 'sleet' };

/** Dev-växelns värde ur adressen. Läses när modulen laddas, innan sidan
 *  hunnit starta: kartans adress-synk skriver om adressen direkt efter start
 *  och tar då bort ?vader=. */
const TEST_PARAM: string = (() => {
    if (process.env.NODE_ENV === 'production' || typeof window === 'undefined') return '';
    const q = new URLSearchParams(window.location.search);
    return `${q.get('vader') ?? ''}:${q.get('styrka') ?? ''}`;
})();
const readTestParam = () => TEST_PARAM;
const noSubscribe = () => () => {};

const IS_DEV = process.env.NODE_ENV !== 'production';
/** Testknappens lägen i tur och ordning; null = SMHI:s riktiga väder. */
const TEST_STEPS: (Precipitation | null)[] = [
    null,
    ...(['snow', 'rain', 'sleet'] as const).flatMap(kind =>
        ([1, 2, 3] as const).map(intensity => ({ kind, intensity }))),
];
const KIND_LABEL: Record<Precipitation['kind'], string> = { snow: 'Snö', rain: 'Regn', sleet: 'Snöblandat' };

function testPrecip(raw: string): Precipitation | null {
    const [v, s] = raw.split(':');
    const kind = TEST_KIND[v];
    if (!kind) return null;
    const n = Number(s);
    const intensity: PrecipIntensity = n === 1 || n === 3 ? n : 2;
    return { kind, intensity };
}

export default function MapPrecipitation({ precip: fromWeather }: { precip: Precipitation | null | undefined }) {
    // Servern och första renderingen ser ingen adress ('') - ingen hydreringsskillnad.
    const testRaw = useSyncExternalStore(noSubscribe, readTestParam, () => '');
    // Testknappens val (index i TEST_STEPS); null = inget tryck än, adressen gäller.
    const [step, setStep] = useState<number | null>(null);
    const picked = step === null ? testPrecip(testRaw) : TEST_STEPS[step];
    const precip = picked ?? fromWeather;
    const kind = precip?.kind ?? null;
    const intensity = precip?.intensity ?? null;
    const particles = useMemo(
        () => (kind && intensity ? precipParticles({ kind, intensity }) : []),
        [kind, intensity],
    );
    const testButton = IS_DEV ? (
        <button
            type="button"
            onClick={() => setStep(i => ((i ?? 0) + 1) % TEST_STEPS.length)}
            className="fixed left-3 top-1/2 -translate-y-1/2 z-[1400] rounded-full bg-black/75 px-3 py-2 text-xs font-bold text-white shadow-lg"
            title="Testknapp (bara npm run dev): växla väder över kartan"
        >
            Väder: {picked ? `${KIND_LABEL[picked.kind]} ${picked.intensity}` : 'SMHI'}
        </button>
    ) : null;
    if (particles.length === 0) return testButton;
    return (
        <>
        {testButton}
        <div className="map-precip absolute inset-0 z-[1] overflow-hidden pointer-events-none" aria-hidden="true">
            {particles.map((p, i) => (
                <span
                    key={`${p.type}-${i}`}
                    className={p.type === 'flake' ? 'map-precip-flake' : 'map-precip-drop'}
                    style={{
                        left: `${p.left}%`,
                        width: p.type === 'flake' ? p.size : 2,
                        height: p.size,
                        opacity: p.opacity,
                        animationDuration: `${p.dur}s`,
                        animationDelay: `${p.delay}s`,
                        '--precip-sway': `${p.sway}px`,
                    } as CSSProperties}
                />
            ))}
        </div>
        </>
    );
}
