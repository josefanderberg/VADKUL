import type { Metadata } from 'next';
import TopNav from '../../evenemang/TopNav';
import AndraPlatsSida from '../AndraPlats';

export const metadata: Metadata = {
    title: 'Ändra din plats',
    description: 'Ändra ditt hus eller din skylt på VADKUL-kartan.',
    alternates: { canonical: '/skylt' },
    robots: { index: false },
    // Köpet finns bara på webben: ingen Hämta-appen-rad.
    itunes: null,
};

export default function Page() {
    return (
        <main className="min-h-screen bg-slate-50 dark:bg-zinc-950 text-slate-800 dark:text-zinc-200">
            <TopNav ctaLabel="Till kartan" ctaHref="/" backHref="/skylt" backLabel="Syns på kartan" />
            <AndraPlatsSida />
        </main>
    );
}
