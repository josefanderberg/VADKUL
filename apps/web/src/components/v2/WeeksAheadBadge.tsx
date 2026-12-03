import { weeksAheadLabel } from '@/utils/weeksAhead';

/**
 * Det lilla "1v+"-märket bakom dagradens etikett i dagväljaren (#311).
 * Sitter UPPHÖJT efter texten (som en exponent) och är absolut placerat, så
 * det aldrig trycker undan siffran till höger - raden är fast 168 px och
 * måste rymma långa datum ("Ons 30 dec") plus fyrsiffriga tal. Föräldern
 * (etikettens span) måste därför vara `relative`.
 *
 * `inline` (stadsplattan, #344): märket står i radens flöde i stället, upphöjt
 * med relative -top-1.5, så vädret som följer efter dagen får plats bakom det
 * utan egen mätning. Plattans rad kapar dagen, aldrig märket (shrink-0).
 *
 * key på texten → tonar in på nytt när det byter värde (1v+ → 2v+), så man
 * märker gränsen. Monokromt som resten av väljaren: mörkt på den vita valda
 * raden, ljust på den mörka plattan (guld = boost på den här kartan).
 */
export default function WeeksAheadBadge({ dayOffset, active, inline = false }: { dayOffset: number; active: boolean; inline?: boolean }) {
    const label = weeksAheadLabel(dayOffset);
    if (!label) return null;
    return (
        <span
            key={label}
            aria-hidden
            className={`${inline ? 'relative shrink-0' : 'absolute left-full'} -top-1.5 ml-1 rounded-full px-1 py-px text-[9px] font-black normal-case tracking-normal leading-none whitespace-nowrap animate-in fade-in zoom-in-50 duration-300 transition-colors ${
                active ? 'bg-slate-900 text-white' : 'bg-white/20 text-white/90'
            }`}
        >
            {label}
        </span>
    );
}
