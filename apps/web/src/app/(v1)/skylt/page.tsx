import type { Metadata } from 'next';
import TopNav from '../evenemang/TopNav';
import SkyltSida from './SkyltSida';

export const metadata: Metadata = {
    // Root-layoutens title-template lägger själv till VADKUL efter titeln
    title: 'Din skylt på kartan',
    description: 'Föreningar, företag och ställen: en skylt med din logga på VADKUL-kartan, där du väljer. Tre nivåer från 99 kr i månaden.',
    alternates: { canonical: '/skylt' },
    // Inte i Google förrän köpet är öppet (SKYLT_KOP_OPPET i utils/skyltKop).
    robots: { index: false, follow: false },
    // Köpet finns bara på webben: ingen Hämta-appen-rad.
    itunes: null,
};

/**
 * Köpsidan för skylten (#330, egna nålar #462). Statisk: allt som beror på adressen
 * (vilken skylt, Stripes retur) och på kontot sker i SkyltSida på klienten,
 * så sidan kostar inget SSR-anrop.
 */
export default function SkyltPage() {
    return (
        <main className="min-h-screen bg-slate-50 dark:bg-zinc-950 text-slate-800 dark:text-zinc-200">
            <TopNav ctaLabel="Till kartan" ctaHref="/" />
            <SkyltSida />
        </main>
    );
}
