import type { LinkEvent } from '../../types';
import { usableImageUrl } from '@/lib/deepLinkEventIndex';
import { normalizePriceLabel } from '@/utils/priceLabel';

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
 */
export function syncSelectedPinInfo(root: HTMLElement, ev: InfoEvent): void {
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
    const bubble = pin.querySelector('.pin-bubble');
    const old = pin.querySelector('.pin-photo') as HTMLImageElement | null;
    if (old && old.dataset.src === (info.image ?? '')) return;
    // Brickans grundskala står i data-scale (mallens shownScale); transformen
    // är satt med !important i mallen, därför samma prioritet här.
    const base = Number(pin.dataset.scale) || 1;
    const setScale = (k: number) => pin.style.setProperty('transform', `scale(${base * k})`, 'important');
    old?.remove();
    pin.classList.remove('has-photo');
    setScale(1);
    if (!bubble || !info.image) return;
    const img = document.createElement('img');
    img.className = 'pin-photo';
    img.alt = '';
    img.decoding = 'async';
    img.draggable = false;
    img.dataset.src = info.image;
    img.onload = () => { if (img.isConnected) { pin.classList.add('has-photo'); setScale(PHOTO_GROW); } };
    img.onerror = () => { if (!img.isConnected) return; img.remove(); pin.classList.remove('has-photo'); setScale(1); };
    img.src = info.image;
    bubble.appendChild(img);
}
