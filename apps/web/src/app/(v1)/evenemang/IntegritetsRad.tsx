import Link from 'next/link';

/** Sidfotsraden på alla stadssidor (#481): vem som är ansvarig ska gå att hitta
 *  utan konto. Ta inte bort den, se /integritet. */
export default function IntegritetsRad() {
    return (
        <p className="mt-8 text-xs font-medium text-slate-500 dark:text-zinc-400">
            <Link href="/integritet" className="underline hover:text-[#006AA7] dark:hover:text-sky-400 transition-colors">
                Integritet och ansvarig
            </Link>
        </p>
    );
}
