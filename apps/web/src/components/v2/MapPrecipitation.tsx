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
 */
import { useMemo, useSyncExternalStore, type CSSProperties } from 'react';
import { precipParticles, type PrecipIntensity, type Precipitation } from '@/utils/smhiWeather';

const TEST_KIND: Record<string, Precipitation['kind']> = { sno: 'snow', regn: 'rain', snoblandat: 'sleet' };

/** Dev-växelns värde ur adressen, som sträng (stabil snapshot). Läses EN
 *  gång per sidladdning: kartans adress-synk skriver om adressen strax efter
 *  start och tar då bort ?vader=. */
let testParam: string | null = null;
function readTestParam(): string {
    if (process.env.NODE_ENV === 'production') return '';
    if (testParam === null) {
        const q = new URLSearchParams(window.location.search);
        testParam = `${q.get('vader') ?? ''}:${q.get('styrka') ?? ''}`;
    }
    return testParam;
}
const noSubscribe = () => () => {};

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
    const precip = testPrecip(testRaw) ?? fromWeather;
    const kind = precip?.kind ?? null;
    const intensity = precip?.intensity ?? null;
    const particles = useMemo(
        () => (kind && intensity ? precipParticles({ kind, intensity }) : []),
        [kind, intensity],
    );
    if (particles.length === 0) return null;
    return (
        <div className="map-precip absolute inset-0 z-[1] overflow-hidden pointer-events-none" aria-hidden="true">
            {particles.map((p, i) => (
                <span
                    key={`${p.type}-${i}`}
                    className={p.type === 'flake' ? 'map-precip-flake' : 'map-precip-drop'}
                    style={{
                        left: `${p.left}%`,
                        width: p.type === 'flake' ? p.size : 1.5,
                        height: p.size,
                        opacity: p.opacity,
                        animationDuration: `${p.dur}s`,
                        animationDelay: `${p.delay}s`,
                        '--precip-sway': `${p.sway}px`,
                    } as CSSProperties}
                />
            ))}
        </div>
    );
}
