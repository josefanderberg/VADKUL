/** Spelhuset (#489) ur kontraktets ritning. Utan hooks: servern ritar det också. */
import { HUS_FARGER, SPELHUS, spelhusYtor, type HusFarg } from '@vadkul/kontrakt';

export function Spelhus({ farg, className }: { farg: HusFarg; className?: string }) {
    return (
        <svg viewBox={`0 0 ${SPELHUS.bredd} ${SPELHUS.hojd}`} className={className} role="img" aria-label={`Hus i färgen ${HUS_FARGER[farg].namn}`}>
            {spelhusYtor(farg).map((y, i) => (
                <polygon key={i} points={y.punkter.map(p => p.join(',')).join(' ')} fill={y.farg} stroke={y.farg} strokeWidth={0.5} strokeLinejoin="round" />
            ))}
        </svg>
    );
}
