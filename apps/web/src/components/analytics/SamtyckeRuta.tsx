'use client';

import { usePathname } from 'next/navigation';
import { sattSamtycke } from '@/utils/samtycke';
import { useSamtycke } from './useSamtycke';

const KNAPP = 'flex-1 rounded-xl border-2 border-[#006AA7] dark:border-sky-400 px-4 py-2.5 text-sm font-black text-[#006AA7] dark:text-sky-300 hover:bg-[#006AA7]/10 active:scale-[0.98] transition-[background-color,transform]';

function Knappar() {
    // Lika tunga knappar med flit: ett nej ska vara lika lätt som ett ja.
    return (
        <span className="mt-3 flex gap-2">
            <button type="button" className={KNAPP} onClick={() => sattSamtycke('nej')}>Nej tack</button>
            <button type="button" className={KNAPP} onClick={() => sattSamtycke('ja')}>Ja, det är okej</button>
        </span>
    );
}

/**
 * Frågan om statistikkakor (#474). Väntar bakom startskärmen och tystar
 * app-bannern medan den syns (data-attributen, globals.css). /integritet har
 * samma val inne i texten (SamtyckeVal), så rutan visas inte där, och inte på
 * /villkor som appen öppnar.
 */
export default function SamtyckeRuta() {
    const svar = useSamtycke();
    const pathname = usePathname();
    if (svar !== null || /^\/(integritet|villkor)(\/|$)/.test(pathname ?? '')) return null;
    return (
        <section
            data-samtycke
            aria-label="Kakor för statistik"
            className="fixed bottom-4 left-4 right-4 sm:left-auto sm:w-96 z-[1195] rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl p-4"
        >
            <p className="text-sm font-semibold leading-snug text-slate-700 dark:text-slate-200">
                Får vi använda kakor för att se hur sajten används? Allt fungerar även om du säger nej.{' '}
                <a href="/integritet#kakor" className="font-black text-[#006AA7] dark:text-sky-400 underline">Läs mer</a>
            </p>
            <Knappar />
        </section>
    );
}

/** Valet på /integritet: visar läget och går alltid att ändra. */
export function SamtyckeVal() {
    const svar = useSamtycke();
    return (
        <span className="mt-3 block rounded-xl border border-slate-200 bg-white p-4">
            <span className="block font-bold text-slate-800" role="status">
                {svar === 'ja' ? 'Du har sagt ja till statistik.'
                    : svar === 'nej' ? 'Du har sagt nej till statistik.'
                        : 'Du har inte svarat, så ingen statistik samlas in med kakor.'}
            </span>
            <Knappar />
        </span>
    );
}
