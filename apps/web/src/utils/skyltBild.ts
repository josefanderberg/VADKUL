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

/**
 * Skala ner bilden till en fil som ryms: PNG (behåller genomskinligheten),
 * annars JPEG för ett stort foto. Aldrig WebP: appens skyltbild ritas av en
 * server som inte läser WebP (api/skyltar/bild, #333). Null om den inte går
 * att få under taket.
 */
export async function skalaSkyltBild(fil: File): Promise<{ blob: Blob; typ: SkyltBildTyp } | null> {
    const url = URL.createObjectURL(fil);
    try {
        const img = await new Promise<HTMLImageElement>((res, rej) => {
            const i = new Image();
            i.onload = () => res(i);
            i.onerror = () => rej(new Error('Bilden gick inte att läsa.'));
            i.src = url;
        });
        for (const max of SKYLT_BILD_STEG) {
            const { bredd, hojd } = skyltBildMatt(img.naturalWidth, img.naturalHeight, max);
            if (!bredd) return null;
            const cv = document.createElement('canvas');
            cv.width = bredd;
            cv.height = hojd;
            const ctx = cv.getContext('2d');
            if (!ctx) return null;
            ctx.imageSmoothingQuality = 'high';
            ctx.drawImage(img, 0, 0, bredd, hojd);
            for (const mime of ['image/png', 'image/jpeg']) {
                const blob = await tillBlob(cv, mime);
                // Typen läses ur svaret, inte ur det som efterfrågades.
                const typ = blob ? skyltBildTyp(blob.type) : null;
                if (blob && typ && blob.size <= SKYLT_BILD_MAX_BYTES) return { blob, typ };
            }
        }
        return null;
    } finally {
        URL.revokeObjectURL(url);
    }
}
