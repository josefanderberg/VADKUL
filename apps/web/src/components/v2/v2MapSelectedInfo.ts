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
    const bubble = pin.querySelector('.pin-bubble');
    const old = pin.querySelector('.pin-photo') as HTMLImageElement | null;
    if (old && old.dataset.src === (info.image ?? '')) return;
    // Brickans grundskala står i data-scale (mallens shownScale); transformen
    // är satt med !important i mallen, därför samma prioritet här.
    const base = Number(pin.dataset.scale) || 1;
    const setScale = (k: number) => pin.style.setProperty('transform', `scale(${base * k})`, 'important');
    pin.querySelectorAll('.pin-photo').forEach(el => el.remove());
    pin.classList.remove('has-photo');
    setScale(PHOTO_GROW);
    if (!bubble || !info.image) return;
    const target = info.image;
    const plan = pinPhotoPlan(target, preview ?? null, loadedOriginals.has(target));
    const add = (src: string, cors: boolean): HTMLImageElement => {
        const img = document.createElement('img');
        img.className = 'pin-photo';
        img.alt = '';
        img.decoding = 'async';
        img.draggable = false;
        // Samma CORS-läge som GL-brickans laddning (brickPhoto), så webbläsaren
        // tar bilden ur minnet i stället för att hämta den igen.
        if (cors) img.crossOrigin = 'anonymous';
        img.dataset.src = target;
        img.src = src;
        return img;
    };
    const lost = (img: HTMLImageElement) => {
        if (!img.isConnected) return;
        img.remove();
        if (!pin.querySelector('.pin-photo')) pin.classList.remove('has-photo');
    };
    if (plan.instant) {
        // Klassen FÖRE bilden: första stilen är redan opacitet 1, ingen tonade.
        pin.classList.add('has-photo');
        const first = add(plan.instant, plan.instantCors);
        first.onerror = () => lost(first);
        bubble.appendChild(first);
        if (!plan.upgrade) return;
        // Originalet laddas vid sidan och läggs ovanpå när det finns - då är
        // det redan avkodat och syns i samma bildruta.
        const pre = new Image();
        pre.decoding = 'async';
        pre.onload = () => {
            loadedOriginals.add(target);
            if (!first.isConnected) return;
            const hi = add(target, false);
            hi.onload = () => { if (hi.isConnected && first.isConnected) first.remove(); };
            hi.onerror = () => lost(hi);
            bubble.appendChild(hi);
        };
        pre.src = target;
        return;
    }
    // Originalet underst; miniatyren (om den kapplöper) läggs ovanpå och syns
    // så fort den landat. Landar originalet först tas miniatyren bort.
    const orig = add(target, false);
    let thumb: HTMLImageElement | null = null;
    orig.onload = () => {
        loadedOriginals.add(target);
        if (!orig.isConnected) return;
        pin.classList.add('has-photo');
        thumb?.remove();
    };
    orig.onerror = () => lost(orig);
    bubble.appendChild(orig);
    if (plan.race) {
        const t = add(plan.race, true);
        thumb = t;
        t.onload = () => { if (t.isConnected) pin.classList.add('has-photo'); };
        t.onerror = () => { t.remove(); };
        bubble.appendChild(t);
    }
}

/** GL-brickans bild av omslaget (#402) och om den redan har laddat. */
export type PinPreview = { url: string; loaded: boolean };

// Original som laddat en gång i sessionen: nästa gång samma event väljs
// (eller markören byggs om) visas det direkt.
const loadedOriginals = new Set<string>();

/**
 * Vad den valda brickan visar först (#402). `instant` = en bild som redan
 * finns i minnet och visas direkt: originalet om det laddat förut, annars
 * GL-brickans miniatyr (laddad med CORS, `instantCors`). `upgrade` = lägg
 * originalet ovanpå när det laddat. `race` (#405) = inget i minnet: ladda
 * miniatyren parallellt med originalet och visa den som kommer först.
 * Allt null = bara originalet, symbolen står i den stora brickan tills det
 * laddat.
 */
export function pinPhotoPlan(
    image: string,
    preview: PinPreview | null,
    originalLoaded: boolean,
): { instant: string | null; instantCors: boolean; upgrade: boolean; race: string | null } {
    if (originalLoaded) return { instant: image, instantCors: false, upgrade: false, race: null };
    if (preview?.loaded) return { instant: preview.url, instantCors: true, upgrade: preview.url !== image, race: null };
    return { instant: null, instantCors: false, upgrade: false, race: preview && preview.url !== image ? preview.url : null };
}
