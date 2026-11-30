'use client';

/**
 * "Hitta hit" - öppnar kartappen med vägbeskrivning till platsen (#306).
 * Apple Kartor på iPhone/iPad/Mac, Google Maps annars (utils/directions).
 * Renderar ingenting när positionen bara är stadens/ortens mittpunkt.
 *
 * Servern och renderingen ger Google-länken (giltig överallt), så
 * hydreringen aldrig skiljer sig. Kartappen för just den här webbläsaren
 * sätts i klicket, innan länken följs.
 */
import type { MouseEvent, ReactNode } from 'react';
import { directionsHref, directionsUrl, hasExactPosition, type DirectionsTarget } from '@/utils/directions';

export default function DirectionsLink({ target, className, children, title = 'Vägbeskrivning i kartappen' }: {
    target: DirectionsTarget | null | undefined;
    className?: string;
    children: ReactNode;
    title?: string;
}) {
    if (!target || !hasExactPosition(target)) return null;
    const onClick = (ev: MouseEvent<HTMLAnchorElement>) => {
        // Korten öppnar/stänger på klick - länken ska bara öppna kartappen.
        ev.stopPropagation();
        const href = directionsHref(target);
        if (href) ev.currentTarget.href = href;
    };
    return (
        <a
            href={directionsUrl(target, 'google')}
            target="_blank"
            rel="noopener noreferrer"
            draggable={false}
            title={title}
            aria-label={title}
            onClick={onClick}
            className={className}
        >
            {children}
        </a>
    );
}
