/**
 * Namnet på loggskyltens tavla i servern som ritar skylten åt appen
 * (api/skyltar/bild, #333). Samma regel som kartans canvas (v2MapLoggskyltar
 * ritaNamn): två rader högst, mindre text tills det får plats, och ryms det
 * inte ens i minsta storleken kortas raderna av med en ellips. Servern kan
 * inte mäta text, så bredden uppskattas per tecken för typsnittet Inter 800.
 */

/** Ungefärlig bredd i em för Inter 800. */
function teckenBredd(c: string): number {
    if (c === ' ') return 0.26;
    if ('iljIíìï.,:;\'!|'.includes(c)) return 0.3;
    if ('ftrJ()-'.includes(c)) return 0.42;
    if ('mwMWÅÄÖ@%&'.includes(c) || 'mw'.includes(c.toLowerCase())) return 0.92;
    if (c >= 'A' && c <= 'Z') return 0.7;
    return 0.6;
}

/**
 * Orden som radbrytningen får dela mellan. Ett pris ("99 kr/mån") hålls ihop,
 * så att husskylten aldrig bryter mellan beloppet och enheten. Används av
 * både kartans canvas och servern.
 */
export function namnOrd(namn: string): string[] {
    const ord = namn.split(' ').filter(Boolean);
    const ut: string[] = [];
    for (const o of ord) {
        const förra = ut[ut.length - 1];
        if (förra && /^\d+$/.test(förra) && /^kr\b/.test(o)) ut[ut.length - 1] = `${förra} ${o}`;
        else ut.push(o);
    }
    return ut;
}

export function uppskattadBredd(text: string, storlek: number): number {
    let em = 0;
    for (const c of text) em += teckenBredd(c);
    return em * storlek;
}

function kortaAv(text: string, w: number, storlek: number, tvinga: boolean): string {
    if (!tvinga && uppskattadBredd(text, storlek) <= w) return text;
    let t = text;
    while (t.length > 1 && uppskattadBredd(`${t.trimEnd()}…`, storlek) > w) t = t.slice(0, -1);
    return `${t.trimEnd()}…`;
}

export function loggskyltNamnRader(namn: string, bredd: number, storlekar: readonly number[], maxRader = 3, hojd = Infinity): { storlek: number; rader: string[] } {
    const ord = namnOrd(namn);
    for (const storlek of storlekar) {
        const rader: string[] = [];
        let rad = '';
        for (const o of ord) {
            const prov = rad ? `${rad} ${o}` : o;
            if (!rad || uppskattadBredd(prov, storlek) <= bredd) rad = prov;
            else { rader.push(rad); rad = o; }
        }
        if (rad) rader.push(rad);
        const ryms = rader.length <= maxRader && rader.length * storlek * 1.15 <= hojd && rader.every(r => uppskattadBredd(r, storlek) <= bredd);
        const minst = storlek === storlekar[storlekar.length - 1];
        if (!ryms && !minst) continue;
        return { storlek, rader: rader.slice(0, maxRader).map((r, i) => kortaAv(r, bredd, storlek, i === maxRader - 1 && rader.length > maxRader)) };
    }
    return { storlek: storlekar[storlekar.length - 1] ?? 7, rader: [] };
}
