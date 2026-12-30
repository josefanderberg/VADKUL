/**
 * Bilderna man provar i husets kort före köpet (#495). De ligger i
 * webbläsaren tills huset är betalt: en nyckel per erbjudande, så att en bild
 * som inte får plats aldrig tar med sig texterna.
 */
import { skyltBildTyp, type SkyltBildTyp } from './skyltKop';

const NYCKEL = 'vadkul-hus-bild-';
type Lager = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

const lager = (): Lager => window.sessionStorage;

/** False när webbläsaren inte har plats: bilden syns, men följer inte med till köpet. */
export function sparaBild(id: string, dataUrl: string, l: Lager | null = null): boolean {
    const s = l ?? lager();
    try {
        s.setItem(NYCKEL + id, dataUrl);
        return true;
    } catch {
        taBortBild(id, s);
        return false;
    }
}
export function taBortBild(id: string, l: Lager | null = null): void {
    try {
        (l ?? lager()).removeItem(NYCKEL + id);
    } catch { /* privat läge */ }
}
export function lasBilder(ids: readonly string[], l: Lager | null = null): Record<string, string> {
    const ut: Record<string, string> = {};
    try {
        const s = l ?? lager();
        for (const id of ids) {
            const v = s.getItem(NYCKEL + id);
            if (v?.startsWith('data:image/')) ut[id] = v;
        }
    } catch { /* privat läge */ }
    return ut;
}

export function tillDataUrl(blob: Blob): Promise<string> {
    return new Promise((res, rej) => {
        const r = new FileReader();
        r.onload = () => res(String(r.result));
        r.onerror = () => rej(new Error('Bilden gick inte att läsa.'));
        r.readAsDataURL(blob);
    });
}
/** Tillbaka till en fil att ladda upp. Null om den inte är en bild vi tar emot. */
export function franDataUrl(dataUrl: string): { blob: Blob; typ: SkyltBildTyp } | null {
    const m = /^data:([a-z/]+);base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
    const typ = m && skyltBildTyp(m[1]);
    if (!m || !typ) return null;
    const rå = atob(m[2]);
    return { blob: new Blob([Uint8Array.from(rå, c => c.charCodeAt(0))], { type: m[1] }), typ };
}
