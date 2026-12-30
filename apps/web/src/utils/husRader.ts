/**
 * Erbjudandena som de skrivs i formuläret (#489, #494): pris och antal är text
 * tills de sparas. Ren modul, delad av köpsidan och Mitt hus.
 */
import { lasVaror, nyttVaruId, type Vara, type VaraKnapp } from '@vadkul/kontrakt';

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

/** Länken som servern läser den, eller null när den inte går att använda. */
export function lasLank(lank: string): string | null {
    const svar = lasVaror([{ id: 'abcd', namn: 'x', lank: lank.trim() || null }]);
    return svar.ok ? svar.varor[0].lank ?? null : null;
}

/**
 * Raderna som kortet visar dem innan de är sparade (#520). Ett fält som inte
 * går att läsa än (halvskrivet pris) utelämnas, så att kortet alltid går att se.
 */
export function forhandsVaror(rader: readonly Rad[], filer: (id: string) => { bild?: string | null; film?: string | null }): Vara[] {
    return rader.map(r => {
        const [{ prisKr, kvar }] = tillVaror([r]);
        const vara: Vara = { id: r.id, namn: r.namn.trim() || 'Vad erbjuder du?' };
        const text = r.text.trim();
        if (text) vara.text = text;
        if (r.knapp === 'boka') vara.knapp = 'boka';
        for (const falt of [{ prisKr }, { kvar }, { lank: r.lank.trim() || null }]) {
            const svar = lasVaror([{ id: 'abcd', namn: 'x', ...falt }]);
            if (svar.ok) Object.assign(vara, { ...svar.varor[0], id: vara.id, namn: vara.namn });
        }
        const { bild, film } = filer(r.id);
        if (bild) vara.bild = bild;
        if (film) vara.film = film;
        return vara;
    });
}

/** Raderna som kortet visar: de ifyllda, eller den tomma medan man står på erbjudandesteget (#520). */
export function kortRader(rader: readonly Rad[], filer: Readonly<Record<string, unknown>>, paSteget: boolean): readonly Rad[] {
    const klara = ifyllda(rader, filer);
    return klara.length || !paSteget ? klara : rader.slice(0, 1);
}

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
