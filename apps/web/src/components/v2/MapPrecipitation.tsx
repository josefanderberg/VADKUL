'use client';

/**
 * Vädret över kartan (#308): snö och regn (Josef 30/11: "kan du göra så du
 * vet att det snöar på skärmen om det ska snöa då. eller regna om det gör
 * det. typ som i startbilden på webben") och solglöd (1/12: "om det blir
 * riktigt solit så kan vi väl göra en sån skön solkänsla på kartan").
 *
 * Vädret är dagchipets (ortens SMHI-prognos för plattans dag), eller
 * dygnssvepets timme medan det spelar (hooks/useWeatherSweep). Vad symbolen
 * betyder, hur många partiklar styrkan ger och hur stark solen är bor i
 * kontraktets weatherPrecip (testat, delas med appen). Här ritas det med
 * CSS: partiklarna faller med animationer, solglöden tonar mjukt in och ut.
 *
 * Lagret ligger direkt ovanför kartan (V2Map-roten är z-0) och under allt
 * krom; klick går igenom. Med reducerad rörelse döljs nederbörden (CSS).
 */
import { useMemo, type CSSProperties } from 'react';
import { precipitationForSymbol, precipParticles, sunGlowForSymbol } from '@/utils/smhiWeather';

export default function MapPrecipitation({ symbol, timeMs }: { symbol: number | null; timeMs: number | null }) {
    const precip = symbol == null ? null : precipitationForSymbol(symbol);
    const kind = precip?.kind ?? null;
    const intensity = precip?.intensity ?? null;
    const particles = useMemo(
        () => (kind && intensity ? precipParticles({ kind, intensity }) : []),
        [kind, intensity],
    );
    const glow = timeMs == null ? 0 : sunGlowForSymbol(symbol, timeMs);
    return (
        <>
            {/* Solglöden står alltid i DOM:en och tonar via opacity - så
                övergången mellan timmar och dagar blir mjuk. */}
            <div
                className="map-sun absolute inset-0 z-[1] pointer-events-none"
                aria-hidden="true"
                style={{ opacity: glow }}
            />
            {particles.length > 0 && (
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
            )}
        </>
    );
}
