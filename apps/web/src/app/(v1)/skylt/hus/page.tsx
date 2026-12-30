import type { Metadata } from 'next';
import TopNav from '../../evenemang/TopNav';
import PlatsKopSida from '../PlatsKop';

// Samma köp som /skylt/kop sedan #500. Adressen är kvar för äldre länkar.
export const metadata: Metadata = {
    title: 'Bygg din plats på kartan',
    description: 'En skylt eller ett eget hus på VADKUL-kartan, med dina erbjudanden. Från 100 kr i månaden, efter hur långt ut den syns.',
    alternates: { canonical: '/skylt/kop' },
    // Köpet finns bara på webben: ingen Hämta-appen-rad.
    itunes: null,
};

export default function Page() {
    return (
        <main className="min-h-screen bg-slate-50 dark:bg-zinc-950 text-slate-800 dark:text-zinc-200">
            <TopNav ctaLabel="Till kartan" ctaHref="/" backHref="/skylt" backLabel="Syns på kartan" />
            <PlatsKopSida />
        </main>
    );
}
