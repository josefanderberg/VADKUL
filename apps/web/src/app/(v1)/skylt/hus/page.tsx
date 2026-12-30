import type { Metadata } from 'next';
import TopNav from '../../evenemang/TopNav';
import HusKopSida from '../HusKop';

export const metadata: Metadata = {
    title: 'Ditt eget hus på kartan',
    description: 'Ett eget hus på VADKUL-kartan med dina erbjudanden. 100 kr för en månad eller 1 000 kr för ett år.',
    alternates: { canonical: '/skylt/hus' },
    // Köpet finns bara på webben: ingen Hämta-appen-rad.
    itunes: null,
};

export default function Page() {
    return (
        <main className="min-h-screen bg-slate-50 dark:bg-zinc-950 text-slate-800 dark:text-zinc-200">
            <TopNav ctaLabel="Till kartan" ctaHref="/" backHref="/skylt" backLabel="Hus, skylt och boost" />
            <HusKopSida />
        </main>
    );
}
