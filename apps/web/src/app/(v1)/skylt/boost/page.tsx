import type { Metadata } from 'next';
import TopNav from '../../evenemang/TopNav';
import BoostKop from '../BoostKop';
import { BODY } from '../skyltDelar';

export const metadata: Metadata = {
    title: 'Boosta ditt event',
    description: 'Lyft fram ditt event i guld på VADKUL-kartan i en vecka för 99 kr.',
    alternates: { canonical: '/skylt/boost' },
    // Köpet finns bara på webben: ingen Hämta-appen-rad.
    itunes: null,
};

export default function Page() {
    return (
        <main className="min-h-screen bg-slate-50 dark:bg-zinc-950 text-slate-800 dark:text-zinc-200">
            <TopNav ctaLabel="Till kartan" ctaHref="/" backHref="/skylt" backLabel="Hus, skylt och boost" />
            <div className="max-w-3xl mx-auto px-5 pt-8 pb-14">
                <h1 className="text-2xl sm:text-[2rem] font-black leading-tight tracking-tight text-slate-900 dark:text-white">Boosta ditt event</h1>
                <p className={`mt-2 max-w-xl ${BODY}`}>Eventet får en guldbricka med stjärna och syns på kartan varje dag i en vecka. Du betalar en gång.</p>
                <BoostKop />
            </div>
        </main>
    );
}
