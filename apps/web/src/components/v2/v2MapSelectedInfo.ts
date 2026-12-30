import type { LinkEvent } from '../../types';
import { usableImageUrl } from '@/lib/deepLinkEventIndex';
import { normalizePriceLabel } from '@/utils/priceLabel';
import { photoTipCover } from './v2MapBricka';

/**
 * DEN VALDA BRICKANS BILD OCH INFORAD (#377, prov 8/12, Josef: "när man
 * klickat på ett event så ska det stå tid, arrangör, och om det kostar.
 * alltså under eventbrickan ... kanske en stor bild också istället för
 * ikonen ... kategorin kan ploppa upp i ena hörnet av bilden").
 *
 * Den rena delen: vad som ska stå. Raden är `19:00 · Arrangör · 420 kr`, och
 * varje del faller bort när den saknas (inget klockslag, värden har inte
 * landat med kortlagret än, okänt pris) - aldrig kategorin eller källans domän
 * som utfyllnad; kategorin bär märket i brickans hörn.
 */
export type SelectedPinInfo = {
    title: string;
    /** Tid · arrangör · pris, eller '' när inget av dem är känt. */
    line: string;
    image: string | undefined;
    /** Ändras bara när något som VISAS ändras - DOM:en skrivs om på den. */
    sig: string;
};

// Värd, pris och bild är valfria här: brickklickets objekt saknar dem tills
// kortlagret landat.
type InfoEvent = Pick<LinkEvent, 'title' | 'time' | 'hasSpecificTime'> & {
    hostName?: string | null;
    price?: number | string | null;
    coverImage?: string | null;
};

// BRICKAN VÄXER NÄR BILDEN LADDAT (Josef 8/12, efter första varvet: "få så
// bilden på eventmarkörerna syns mer"): en vald bricka med bild är 40 % större
// än en vald utan (2,8x i stället för 2x av en vanlig, ungefär 120 px), så
// fotot går att se. Växer runt spetsen som all annan skalning.
// DEN VALDA ÄR ALLTID STÖRST (#405, Josef 9/12: "de jag väljer ska ju vara
// stora med bild. alltså så man ser vem man valt"): sedan #404 är bildbrickorna
// lika stora som en vald symbolbricka, så den valda står i den här storleken
// från första bildrutan - även medan bilden laddar och för event utan bild.
export const PHOTO_GROW = 1.4;

const clean = (s: unknown): string => (typeof s === 'string' ? s.replace(/\s+/g, ' ').trim() : '');

export function selectedPinInfo(ev: InfoEvent): SelectedPinInfo {
    const title = clean(ev.title);
    const time = ev.time && ev.hasSpecificTime !== false
        ? ev.time.toLocaleTimeString('sv-SE', { hour: '2-digit', minute: '2-digit' })
        : '';
    const who = clean(ev.hostName);
    const price = normalizePriceLabel(ev.price) ?? '';
    const line = [time, who, price].filter(Boolean).join(' · ');
    const image = usableImageUrl(ev.coverImage);
    return { title, line, image, sig: `${title}\n${line}\n${image ?? ''}` };
}

/**
 * Skriv in bilden och inforaden i den valda DOM-markören. Kirurgiskt: rör
 * bara DOM:en när signaturen ändrats, så den kan anropas vid varje synk
 * (fräschare objekt när kortlagret landat, bläddring i en multibricka).
 * All text sätts med textContent och bildadressen som egenskap - fälten
 * kommer från skrapat innehåll och användare (samma skäl som emojin).
 * `preview` = GL-brickans bild av samma omslag (miniatyren, #402) och om den
 * redan har laddat: då visas den direkt, annars kapplöper den med originalet.
 */
export function syncSelectedPinInfo(root: HTMLElement, ev: InfoEvent, preview?: PinPreview | null): void {
    const pin = root.querySelector('.pin-element') as HTMLElement | null;
    const box = root.querySelector('.pin-info') as HTMLElement | null;
    if (!pin || !box) return;
    const info = selectedPinInfo(ev);
    if (box.getAttribute('data-sig') === info.sig) return;
    box.setAttribute('data-sig', info.sig);

    const titleEl = box.querySelector('.pin-info-title');
    const lineEl = box.querySelector('.pin-info-line') as HTMLElement | null;
    if (titleEl) titleEl.textContent = info.title;
    if (lineEl) {
        lineEl.textContent = info.line;
        lineEl.style.display = info.line ? '' : 'none';
    }
    box.style.display = info.title || info.line ? '' : 'none';

    // Bilden: ikonen står kvar tills bilden LADDAT (och för gott om den
    // saknas eller inte går att hämta) - brickan är aldrig tom.
    // INGET BLINK TILL SYMBOLEN (#402, Josef 9/12: "den är en bild, sen
    // klickar jag så blir den snabbt symbolen innan den blir bilden"): har
    // GL-brickan redan laddat miniatyren (`preview`), eller har originalet
    // laddat en gång förut, visas den DIREKT i full storlek, och originalet
    // läggs ovanpå när det laddat (pinPhotoPlan).
    // STOR DIREKT, BILDEN SÅ FORT DEN FINNS (#405): brickan står i den stora
    // storleken från början. Har GL-brickan inte laddat miniatyren laddas den
    // parallellt med originalet (`race`); den som kommer först visas, och
    // originalet tar över när det landat.
    // RITAD, INTE LADDAD (uppföljning på #402, Josef 30/12: "kategorisymbolen
    // syns 0,5s emellan"): en ny <img> måste avkodas även när filen redan är
    // hämtad, och tills dess syntes symbolen. Bilden ritas därför synkront i
    // en canvas ur den bild kartan redan har avkodad, och varje byte (miniatyr
    // -> original) lägger den nya färdigritade bilden på plats INNAN den gamla
    // tas bort.
    const bubble = pin.querySelector('.pin-bubble');
    const old = pin.querySelector('.pin-photo') as HTMLElement | null;
    if (old && old.dataset.src === (info.image ?? '')) return;
    // Samma bild laddar redan (bara värd eller pris har landat): låt den vara.
    if (info.image && box.getAttribute('data-image') === info.image) return;
    // Brickans grundskala står i data-scale (mallens shownScale); transformen
    // är satt med !important i mallen, därför samma prioritet här.
    const base = Number(pin.dataset.scale) || 1;
    const setScale = (k: number) => pin.style.setProperty('transform', `scale(${base * k})`, 'important');
    pin.querySelectorAll('.pin-photo').forEach(el => el.remove());
    pin.classList.remove('has-photo');
    setScale(PHOTO_GROW);
    box.setAttribute('data-image', info.image ?? '');
    if (!bubble || !info.image) return;
    const target = info.image;
    const show = (el: HTMLElement) => {
        el.classList.add('pin-photo');
        el.dataset.src = target;
        const before = bubble.querySelectorAll('.pin-photo');
        // Klassen FÖRE bilden: första stilen är redan opacitet 1, ingen tonad.
        pin.classList.add('has-photo');
        bubble.appendChild(el);
        before.forEach(b => b.remove());
    };
    // Har markören byggts om, stängts eller bläddrat till ett annat event
    // medan bilden laddade ska den inte läggas in.
    const current = () => box.isConnected && box.getAttribute('data-image') === target;

    const saved = originalFrames.get(target);
    const instant = (saved && drawFrame(saved)) || (preview?.loaded && preview.base ? drawFrame(preview.base, preview.sharp) : null);
    const plan = pinPhotoPlan(target, preview ?? null, !!saved, !!instant);
    if (instant) show(instant);

    let originalShown = false;
    if (plan.original) {
        const orig = new Image();
        orig.decoding = 'async';
        orig.onload = () => {
            const frame = drawFrame(orig);
            if (frame) rememberFrame(target, frame);
            if (!current()) return;
            originalShown = true;
            // En bild utan egna mått (svg) går inte att rita: visa den som den är.
            orig.alt = '';
            orig.draggable = false;
            show(frame ? drawFrame(frame) ?? frame : orig);
        };
        orig.src = target;
    }
    if (plan.race) {
        const thumb = new Image();
        // Samma CORS-läge som GL-brickans laddning (brickPhoto), så webbläsaren
        // återanvänder svaret i stället för att hämta bilden igen.
        thumb.crossOrigin = 'anonymous';
        thumb.onload = () => {
            if (originalShown || !current()) return;
            const frame = drawFrame(thumb);
            if (frame) show(frame);
        };
        thumb.src = plan.race;
    }
}

type Drawable = HTMLImageElement | HTMLCanvasElement;

/** Sidan på den valda brickans ritade bild (px): ~151 css-px på skärmen, x3. */
export const PIN_FRAME_PX = 448;

/**
 * Var bilden hamnar i den kvadratiska ramen: `base` är hela bilden, mittbeskuren
 * ("cover", samma utsnitt som .pin-photo visade med object-fit). `sharp` är
 * platsen för GL-brickans skarpa utsnitt (photoTipCover) ur samma bild, så de
 * två ligger exakt på varandra och inget hoppar när originalet tar över.
 */
export function pinFrameRects(iw: number, ih: number, size: number = PIN_FRAME_PX): Record<'base' | 'sharp', { x: number; y: number; w: number; h: number }> | null {
    if (!(iw > 0 && ih > 0)) return null;
    const k = size / Math.min(iw, ih);
    const centered = (w: number, h: number) => ({ x: (size - w) / 2, y: (size - h) / 2, w, h });
    const c = photoTipCover(iw, ih, 1);
    return { base: centered(iw * k, ih * k), sharp: centered(c.sw * k, c.sh * k) };
}

/** Ritar bilden synkront i en ny canvas, eller null när det inte går. */
function drawFrame(base: Drawable, sharp?: Drawable | null): HTMLCanvasElement | null {
    const r = pinFrameRects(
        base instanceof HTMLImageElement ? base.naturalWidth : base.width,
        base instanceof HTMLImageElement ? base.naturalHeight : base.height,
    );
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = PIN_FRAME_PX;
    const ctx = canvas.getContext('2d');
    if (!r || !ctx) return null;
    ctx.imageSmoothingQuality = 'high';
    try {
        ctx.drawImage(base, r.base.x, r.base.y, r.base.w, r.base.h);
        if (sharp) ctx.drawImage(sharp, r.sharp.x, r.sharp.y, r.sharp.w, r.sharp.h);
    } catch { return null; }
    return canvas;
}

/**
 * GL-brickans bild av omslaget (#402) och om den redan har laddat. `base` är
 * den avkodade bilden, `sharp` det skarpa utsnittet ur originalet (#426).
 */
export type PinPreview = { url: string; loaded: boolean; base?: Drawable | null; sharp?: Drawable | null };

// Original som visats i sessionen, färdigritade: nästa gång samma event väljs
// (eller markören byggs om) visas det direkt. Taket håller minnet nere
// (~0,8 MB styck); de äldsta ryker först.
const MAX_FRAMES = 20;
const originalFrames = new Map<string, HTMLCanvasElement>();
function rememberFrame(url: string, frame: HTMLCanvasElement): void {
    originalFrames.delete(url);
    originalFrames.set(url, frame);
    if (originalFrames.size > MAX_FRAMES) originalFrames.delete(originalFrames.keys().next().value!);
}

/**
 * Vad som behöver LADDAS för den valda brickan (#402, #405). `drawn` = en bild
 * ur minnet är redan ritad i brickan. `original` = ladda originalet och byt
 * till det när det landat; behövs inte när det redan är sparat eller när
 * GL-brickans bild ÄR originalet. `race` = inget i minnet: ladda miniatyren
 * parallellt och visa den som kommer först, symbolen står tills dess.
 */
export function pinPhotoPlan(
    image: string,
    preview: PinPreview | null,
    originalSaved: boolean,
    drawn: boolean,
): { original: boolean; race: string | null } {
    if (drawn) return { original: !originalSaved && preview?.url !== image, race: null };
    return { original: true, race: preview && preview.url !== image ? preview.url : null };
}
