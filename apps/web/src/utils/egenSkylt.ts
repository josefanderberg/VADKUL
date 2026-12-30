/**
 * Är skylten eller huset man tryckt på ens eget (#491)? Kartans lista bär
 * aldrig vem som äger vad, så functions får frågan när någon med ett riktigt
 * konto trycker på en betald skylt. Svaret gäller resten av besöket. Ren
 * modul: kontot och frågan kommer utifrån.
 */
export interface Konto { uid: string; isAnonymous: boolean }

export function skapaEgenSkyltFraga(
    konto: () => Promise<Konto | null>,
    fraga: (skyltId: string) => Promise<{ minEgen: boolean }>,
): (skyltId: string) => Promise<boolean> {
    const svar = new Map<string, Promise<boolean>>();
    return async skyltId => {
        try {
            const k = await konto();
            if (!k || k.isAnonymous) return false;
            const nyckel = `${k.uid}|${skyltId}`;
            let s = svar.get(nyckel);
            if (!s) {
                s = fraga(skyltId).then(x => x.minEgen === true);
                svar.set(nyckel, s);
                // Ett fel (nätet) minns vi inte: nästa tryck frågar igen.
                s.catch(() => svar.delete(nyckel));
            }
            return await s;
        } catch {
            return false;
        }
    };
}
