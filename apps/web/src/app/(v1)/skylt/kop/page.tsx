import type { Metadata } from 'next';
import TopNav from '../../evenemang/TopNav';
import SkyltSida from '../SkyltSida';

export const metadata: Metadata = {
    title: 'Din skylt på kartan',
    description: 'Föreningar, företag och ställen: en skylt med din logga på VADKUL-kartan, där du väljer. Tre nivåer från 99 kr i månaden.',
    alternates: { canonical: '/skylt/kop' },
    // Köpet finns bara på webben: ingen Hämta-appen-rad.
    itunes: null,
};

export default function Page() {
    return (
        <main className="min-h-screen bg-slate-50 dark:bg-zinc-950 text-slate-800 dark:text-zinc-200">
            <TopNav ctaLabel="Till kartan" ctaHref="/" backHref="/skylt" backLabel="Hus, skylt och boost" />
            <SkyltSida />
        </main>
    );
}
