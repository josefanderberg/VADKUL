/**
 * Bilden till skylten (#466) skalas ner i webbläsaren innan den laddas upp:
 * skylten är 52 px bred på kartan, och granskningen tar högst 300 kB.
 */
import { SKYLT_BILD_MAX_BYTES, SKYLT_BILD_MAX_PX, skyltBildTyp, type SkyltBildTyp } from './skyltKop';

/** Måtten efter nedskalningen: längsta sidan högst max, aldrig uppskalad. */
export function skyltBildMatt(bredd: number, hojd: number, max: number = SKYLT_BILD_MAX_PX): { bredd: number; hojd: number } {
    if (!(bredd > 0) || !(hojd > 0)) return { bredd: 0, hojd: 0 };
    const skala = Math.min(1, max / Math.max(bredd, hojd));
    return { bredd: Math.max(1, Math.round(bredd * skala)), hojd: Math.max(1, Math.round(hojd * skala)) };
}

/** Storlekarna som provas tills filen ryms under taket. */
export const SKYLT_BILD_STEG = [SKYLT_BILD_MAX_PX, 384, 256] as const;

const tillBlob = (cv: HTMLCanvasElement, mime: string) =>
    new Promise<Blob | null>(res => cv.toBlob(res, mime, 0.9));

/** Under det här är en pixel osynlig, över är den heltäckande nog för ett foto. */
const OSYNLIG = 8;
export interface SynligRuta { x: number; y: number; bredd: number; hojd: number; genomskinlig: boolean }
/**
 * Den synliga delen av en bild (RGBA). En logga med tom luft runt om blir
 * annars liten och svävar över marken när den står fritt (#504). Null om inget syns.
 */
export function synligRuta(data: ArrayLike<number>, bredd: number, hojd: number): SynligRuta | null {
    let [x0, y0, x1, y1] = [bredd, hojd, -1, -1];
    let genomskinlig = false;
    for (let y = 0; y < hojd; y++) {
        for (let x = 0; x < bredd; x++) {
            if (data[(y * bredd + x) * 4 + 3] <= OSYNLIG) { genomskinlig = true; continue; }
            if (x < x0) x0 = x;
            if (x > x1) x1 = x;
            if (y < y0) y0 = y;
            if (y > y1) y1 = y;
        }
    }
    return x1 < 0 ? null : { x: x0, y: y0, bredd: x1 - x0 + 1, hojd: y1 - y0 + 1, genomskinlig };
}

/**
 * Skala ner bilden till en fil som ryms: PNG (behåller genomskinligheten),
 * annars JPEG för ett stort foto. Aldrig WebP: appens skyltbild ritas av en
 * server som inte läser WebP (api/skyltar/bild, #333). Null om den inte går
 * att få under taket.
 */
export async function skalaSkyltBild(fil: File): Promise<{ blob: Blob; typ: SkyltBildTyp; genomskinlig: boolean } | null> {
    const url = URL.createObjectURL(fil);
    try {
        const img = await new Promise<HTMLImageElement>((res, rej) => {
            const i = new Image();
            i.onload = () => res(i);
            i.onerror = () => rej(new Error('Bilden gick inte att läsa.'));
            i.src = url;
        });
        // Mät genomskinligheten i en liten kopia: snabbt även för ett stort foto.
        const matt = skyltBildMatt(img.naturalWidth, img.naturalHeight);
        if (!matt.bredd) return null;
        const mät = document.createElement('canvas');
        mät.width = matt.bredd;
        mät.height = matt.hojd;
        const mätCtx = mät.getContext('2d', { willReadFrequently: true });
        if (!mätCtx) return null;
        mätCtx.drawImage(img, 0, 0, matt.bredd, matt.hojd);
        const syns = synligRuta(mätCtx.getImageData(0, 0, matt.bredd, matt.hojd).data, matt.bredd, matt.hojd);
        if (!syns) throw new Error('Bilden är helt genomskinlig. Välj en annan.');
        const { genomskinlig } = syns;
        const skala = img.naturalWidth / matt.bredd;
        const [sx, sy, sb, sh] = [syns.x * skala, syns.y * skala, syns.bredd * skala, syns.hojd * skala];
        for (const max of SKYLT_BILD_STEG) {
            const { bredd, hojd } = skyltBildMatt(sb, sh, max);
            const cv = document.createElement('canvas');
            cv.width = bredd;
            cv.height = hojd;
            const ctx = cv.getContext('2d');
            if (!ctx) return null;
            ctx.imageSmoothingQuality = 'high';
            ctx.drawImage(img, sx, sy, sb, sh, 0, 0, bredd, hojd);
            // JPEG har ingen genomskinlighet: den blir svart. Prova en mindre PNG i stället.
            for (const mime of genomskinlig ? ['image/png'] : ['image/png', 'image/jpeg']) {
                const blob = await tillBlob(cv, mime);
                // Typen läses ur svaret, inte ur det som efterfrågades.
                const typ = blob ? skyltBildTyp(blob.type) : null;
                if (blob && typ && blob.size <= SKYLT_BILD_MAX_BYTES) return { blob, typ, genomskinlig };
            }
        }
        return null;
    } finally {
        URL.revokeObjectURL(url);
    }
}
