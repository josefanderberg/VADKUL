/**
 * Filmerna man provar i ett erbjudande före köpet (#501). En film ur telefonen
 * är för stor för sessionStorage, så den ligger i IndexedDB tills platsen är
 * betald: en post per erbjudande, som bilderna i husBilder.ts.
 */
import { SKYLT_FILM_MAX_BYTES, skyltFilmTyp, type SkyltFilmTyp } from '@vadkul/kontrakt';

/** Filen att ladda upp, eller ett fel som går att läsa. */
export function lasFilmfil(fil: Pick<File, 'type' | 'size'>): { ok: true; typ: SkyltFilmTyp } | { ok: false; fel: string } {
    const typ = skyltFilmTyp(fil.type);
    if (!typ) return { ok: false, fel: 'Välj en film i MP4, MOV eller WebM.' };
    if (fil.size > SKYLT_FILM_MAX_BYTES) return { ok: false, fel: `Filmen är för stor (högst ${SKYLT_FILM_MAX_BYTES / 1024 / 1024} MB). Klipp den kortare och försök igen.` };
    return { ok: true, typ };
}

/** Är filen en film? Avgör vilken väg den går. */
export const arFilm = (fil: Pick<File, 'type'>) => fil.type.startsWith('video/');

const LAGER = 'filmer';
function oppna(): Promise<IDBDatabase> {
    return new Promise((res, rej) => {
        const r = indexedDB.open('vadkul-hus', 1);
        r.onupgradeneeded = () => { r.result.createObjectStore(LAGER); };
        r.onsuccess = () => res(r.result);
        r.onerror = () => rej(r.error);
    });
}
async function kör<T>(läge: IDBTransactionMode, jobb: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
    const db = await oppna();
    try {
        return await new Promise<T>((res, rej) => {
            const t = db.transaction(LAGER, läge);
            const r = jobb(t.objectStore(LAGER));
            t.oncomplete = () => res(r.result);
            t.onerror = t.onabort = () => rej(t.error);
        });
    } finally {
        db.close();
    }
}

/** False när webbläsaren inte kan spara den: filmen syns, men följer inte med till köpet. */
export async function sparaFilm(id: string, fil: Blob): Promise<boolean> {
    try {
        await kör('readwrite', s => s.put(fil, id));
        return true;
    } catch {
        await taBortFilm(id);
        return false;
    }
}
export async function taBortFilm(id: string): Promise<void> {
    try {
        await kör('readwrite', s => s.delete(id));
    } catch { /* privat läge */ }
}
export async function lasFilmer(ids: readonly string[]): Promise<Record<string, Blob>> {
    const ut: Record<string, Blob> = {};
    try {
        for (const id of ids) {
            const fil: unknown = await kör('readonly', s => s.get(id));
            if (fil instanceof Blob) ut[id] = fil;
        }
    } catch { /* privat läge */ }
    return ut;
}
