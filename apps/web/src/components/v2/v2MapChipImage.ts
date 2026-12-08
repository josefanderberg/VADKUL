// CHIPEN I BILDBRICKANS ETIKETT (#383): tiden ("om 15 min") och "Gratis" som
// en rundad rektangel med texten i. Chipen är en BILD som sätts in i etikettens
// text (MapLibres format-uttryck tar bilder), så titel, chips och arrangörsrad
// är EN symbol: de placeras, krockar och flyttas tillsammans. Texten bakas in i
// bilden - en bild per text, och tidstexterna är få (5-minuterssteg upp till
// två timmar).
//
// Ritas i webbläsaren (canvas). Kartans glyfer (Open Sans Bold) finns inte för
// canvas, därför systemets feta sans.

export const CHIP_PIXEL_RATIO = 2;
const HEIGHT = 17;
const PAD_X = 6;
const FONT = '700 10.5px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
const RADIUS = 6;

/** Rita chipet. null utan canvas (SSR, test). */
export function makeChipImageData(text: string, bg: string, ink: string): ImageData | null {
    if (typeof document === 'undefined') return null;
    const c = document.createElement('canvas');
    const probe = c.getContext('2d');
    if (!probe) return null;
    probe.font = FONT;
    const w = Math.ceil(probe.measureText(text).width) + PAD_X * 2;
    c.width = w * CHIP_PIXEL_RATIO;
    c.height = HEIGHT * CHIP_PIXEL_RATIO;
    const ctx = c.getContext('2d');
    if (!ctx) return null;
    ctx.scale(CHIP_PIXEL_RATIO, CHIP_PIXEL_RATIO);
    ctx.beginPath();
    // roundRect saknas i äldre Safari (< 16): rak rektangel hellre än ett kast.
    if (typeof ctx.roundRect === 'function') ctx.roundRect(0.5, 0.5, w - 1, HEIGHT - 1, RADIUS);
    else ctx.rect(0.5, 0.5, w - 1, HEIGHT - 1);
    ctx.fillStyle = bg;
    ctx.fill();
    ctx.lineWidth = 1;
    ctx.strokeStyle = 'rgba(15,23,42,0.35)';
    ctx.stroke();
    ctx.font = FONT;
    ctx.fillStyle = ink;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, w / 2, HEIGHT / 2 + 0.5);
    return ctx.getImageData(0, 0, c.width, c.height);
}
