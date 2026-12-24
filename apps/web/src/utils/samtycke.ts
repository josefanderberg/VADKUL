/**
 * Samtycket till statistik (#474). Hotjar och Google Analytics sätter kakor
 * och får därför laddas FÖRST när besökaren sagt ja. Inget svar = nej.
 *
 * Svaret ligger i localStorage (nödvändig lagring: utan den måste frågan
 * ställas vid varje besök) och gäller i ett år, sedan frågar vi igen. Höj
 * SAMTYCKE_VERSION om ett nytt verktyg tillkommer - ett gammalt ja gäller
 * bara de verktyg som fanns när det gavs.
 */
export type SamtyckeSvar = 'ja' | 'nej';

export const SAMTYCKE_KEY = 'vadkul-samtycke';
export const SAMTYCKE_VERSION = 1;
export const SAMTYCKE_GILTIGT_MS = 365 * 24 * 60 * 60 * 1000;

/** Svaret ur lagrad text, null = inte svarat (eller för gammalt/trasigt). */
export function tolkaSamtycke(raw: string | null, now: number): SamtyckeSvar | null {
    if (!raw) return null;
    try {
        const d = JSON.parse(raw);
        if (d?.version !== SAMTYCKE_VERSION) return null;
        if (d.svar !== 'ja' && d.svar !== 'nej') return null;
        if (typeof d.tid !== 'number' || now - d.tid > SAMTYCKE_GILTIGT_MS) return null;
        return d.svar;
    } catch {
        return null;
    }
}

export function samtyckeText(svar: SamtyckeSvar, now: number): string {
    return JSON.stringify({ version: SAMTYCKE_VERSION, svar, tid: now });
}

/** Är kakan satt av analysverktygen? (GA: _ga, _ga_<id>, _gid. Hotjar: _hj…) */
export function arStatistikKaka(namn: string): boolean {
    return /^(_ga($|_)|_gid$|_gat|_hj)/.test(namn);
}

/** Domänerna en kaka kan ligga på: värden själv och varje förälder. */
export function kakDomaner(host: string): string[] {
    const delar = host.split('.');
    const ut: string[] = [];
    for (let i = 0; i < delar.length - 1; i++) ut.push(delar.slice(i).join('.'));
    return ut;
}

// ── Webbläsarens sida ──────────────────────────────────────────────────────

const lyssnare = new Set<() => void>();
/** Reserv när localStorage är spärrad: svaret gäller då sidvisningen ut. */
let iMinnet: SamtyckeSvar | null = null;

export function lasSamtycke(): SamtyckeSvar | null {
    if (typeof window === 'undefined') return null;
    try {
        return tolkaSamtycke(localStorage.getItem(SAMTYCKE_KEY), Date.now()) ?? iMinnet;
    } catch {
        return iMinnet;
    }
}

export function subscribeSamtycke(cb: () => void): () => void {
    lyssnare.add(cb);
    // Svaret kan ges eller ändras i en annan flik.
    window.addEventListener('storage', cb);
    return () => {
        lyssnare.delete(cb);
        window.removeEventListener('storage', cb);
    };
}

/**
 * Spara svaret. Tas ett ja tillbaka raderas statistikkakorna och sidan laddas
 * om: skripten är redan igång och går inte att stänga av på plats.
 */
export function sattSamtycke(svar: SamtyckeSvar): void {
    const forut = lasSamtycke();
    iMinnet = svar;
    try { localStorage.setItem(SAMTYCKE_KEY, samtyckeText(svar, Date.now())); } catch { /* iMinnet gäller */ }
    if (svar === 'nej') {
        for (const del of document.cookie.split(';')) {
            const namn = del.split('=')[0].trim();
            if (!arStatistikKaka(namn)) continue;
            document.cookie = `${namn}=; Max-Age=0; path=/`;
            for (const d of kakDomaner(window.location.hostname)) {
                document.cookie = `${namn}=; Max-Age=0; path=/; domain=.${d}`;
            }
        }
        if (forut === 'ja') { window.location.reload(); return; }
    }
    lyssnare.forEach(cb => cb());
}
