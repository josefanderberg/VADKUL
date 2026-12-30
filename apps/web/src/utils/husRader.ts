/**
 * Erbjudandena som de skrivs i formuläret (#489, #494): pris och antal är text
 * tills de sparas. Ren modul, delad av köpsidan och Mitt hus.
 */
import { nyttVaruId, type Vara, type VaraKnapp } from '@vadkul/kontrakt';

export interface Rad { id: string; namn: string; text: string; pris: string; kvar: string; lank: string; knapp: VaraKnapp }

export function nyRad(): Rad {
    const id = nyttVaruId(crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32);
    return { id, namn: '', text: '', pris: '', kvar: '', lank: '', knapp: 'kop' };
}
export const radAv = (v: Vara): Rad => ({
    id: v.id, namn: v.namn, text: v.text ?? '', pris: v.prisKr == null ? '' : String(v.prisKr),
    kvar: v.kvar == null ? '' : String(v.kvar), lank: v.lank ?? '', knapp: v.knapp ?? 'kop',
});

/** Antalet som siffra, eller null när fältet är tomt eller inte ett heltal. */
export function antal(s: string): number | null {
    const t = s.replace(/\s/g, '');
    return /^\d+$/.test(t) ? Number(t) : null;
}
const tal = (s: string) => (s === '' ? null : Number(s));

/** Raderna som kontraktet läser dem. Något som inte är ett heltal blir ett läsbart fel där. */
export const tillVaror = (rader: readonly Rad[]) => rader.map(r => ({
    id: r.id, namn: r.namn, text: r.text, knapp: r.knapp, lank: r.lank.trim() || null,
    prisKr: tal(r.pris.replace(/\s|kr/gi, '')), kvar: tal(r.kvar.replace(/\s/g, '')),
}));

/** Utan de rader där inget är skrivet eller bifogat: köpsidan börjar med en tom. */
export const ifyllda = (rader: readonly Rad[], bilder: Readonly<Record<string, unknown>> = {}) => rader.filter(r => r.id in bilder || [r.namn, r.text, r.pris, r.kvar, r.lank].some(v => v.trim()));

/** Raderna ur ett sparat utkast. Trasiga faller bort. */
export function lasRader(raw: unknown): Rad[] {
    if (!Array.isArray(raw)) return [];
    const ut: Rad[] = [];
    for (const r of raw as (Record<string, unknown> | null)[]) {
        if (!r || typeof r.id !== 'string') continue;
        const t = (k: string) => (typeof r[k] === 'string' ? r[k] as string : '');
        ut.push({ id: r.id, namn: t('namn'), text: t('text'), pris: t('pris'), kvar: t('kvar'), lank: t('lank'), knapp: r.knapp === 'boka' ? 'boka' : 'kop' });
    }
    return ut;
}
