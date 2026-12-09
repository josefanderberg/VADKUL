import { coverThumbUrl } from '@vadkul/kontrakt';
import { labelTimeLeft } from './v2MapLabel';
import { usableImageUrl } from '@/lib/deepLinkEventIndex';
import { isOpenOnDay, type OpenOnDay } from './v2MapDayPicks';
import { LABEL_TITLE_MIN_ZOOM } from '../../utils/mapUtils';

/**
 * BILDBRICKOR BARA FRÅN STADSZOOM (#411, ägarbeslut 9/12, Josef: "De kanske
 * inte ska synas när man ser hela sverige. Egentligen så ser man inte så
 * mycket i dem", valt: "Från stadszoom"): bilden i brickan, bildhögarna och
 * sammanslagningen (#399) gäller först från zoom 13, där titlarna börjar stå
 * under brickorna. Utzoomat är det vanliga symbolbrickor, och inga omslag
 * laddas för dem. Den valda brickan (DOM-markören) har alltid sin bild.
 */
export const PHOTO_BRICK_MIN_ZOOM = LABEL_TITLE_MIN_ZOOM;
export function photosAtZoom(zoom: number): boolean {
    return Number.isFinite(zoom) && zoom >= PHOTO_BRICK_MIN_ZOOM;
}

/**
 * BILDEN I BRICKAN FÖR DET SOM PÅGÅR ELLER BÖRJAR SNART (#383, ägarbeslut
 * 8/12, Josef: "kan du göra så att de som pågår eller är snart att de
 * eventbrickorna redan visa med bilder. Då vet man vad man kan göra nu
 * direkt").
 *
 * Smalnar av 1/12-beslutet (#316, "Inget, behåll emoji"): alla andra brickor
 * bär fortfarande symbolen. "Snart" är samma gräns som den gula tidsraden
 * under titeln (labelTimeLeft soon, #270): börjar inom 2 h, eller har börjat
 * men inte "har varit" (start + 1 h). Event utan klockslag får ingen bild -
 * vi vet inte när på dagen de är.
 *
 * Bilden är omslagets 96 px-miniatyr (#316, ~4 kB) och aldrig originalet
 * (~110 kB): brickan visar ~40 px. Omslag utan miniatyr (användarnas egna
 * bilder, externa adresser) behåller symbolen - de kan inte heller ritas in
 * i en GL-bild utan CORS.
 *
 * OMSLAG UTAN MINIATYR HOTLINKAS (#383, Josef 8/12 kväll: "kan vi inte
 * hotlinka bilderna? så att de visas när de laddat. så har vi flera"): saknar
 * omslaget miniatyr (användarnas egna bilder, externa adresser) begärs
 * originalet i stället, och brickan byter till bilden när den laddat. Svarar
 * värden utan CORS-huvud går bilden inte att rita in i brickan - då står
 * symbolen kvar, utan ny begäran. Stycket ovan om att de behåller symbolen
 * gäller alltså bara de värdarna. Bucketens egna bilder har CORS sedan 8/12.
 */

type PhotoEvent = { id?: string; time?: Date | null; hasSpecificTime?: boolean; coverImage?: string | null; pop?: boolean };

/**
 * ÄR BRICKAN ÖPPEN? Pågår eller börjar snart (ovan), eller - när kartan visar
 * en ANNAN DAG ÄN IDAG (`popularOpen`) - 🔥-populär (#389, Josef 8/12: "när vi
 * är på andra dagar än idag. då kan vi ju visa de populäraste öppna för att
 * visa bilder och det vi programmerat"). På andra dagar är inget "snart", så
 * utan det syntes bildbrickorna aldrig där. "Populär" är pipelinens pop-flagga
 * (samma som 🔥-filtret); den kräver inget klockslag - dagen är redan vald.
 * Sidan sätter popularOpen (dayOffset > 0); idag gäller bara snart-regeln.
 *
 * DE BÄSTA I BILD (#393, Josef 8/12 kväll: "Ja, gör det"): på andra dagar
 * skickar kartan en MÄNGD i stället för true - de populära plus de högst
 * rankade inom kartans synliga yta, upp till fem (v2MapDayPicks). Annars fick
 * Växjö 0-4 bildbrickor per dag och Alvesta inga.
 */
export function isOpenBrick(ev: PhotoEvent, nowMs: number, popularOpen: OpenOnDay = false): boolean {
    if (labelTimeLeft(ev, nowMs)?.soon) return true;
    return isOpenOnDay(ev, popularOpen);
}

/** Miniatyrens adress när brickan ska visa bilden, annars null. */
export function brickPhotoUrl(ev: PhotoEvent, nowMs: number, popularOpen: OpenOnDay = false): string | null {
    if (!isOpenBrick(ev, nowMs, popularOpen)) return null;
    return brickPhotoSrc(ev);
}

/** Bilden brickan laddar för eventet (miniatyren, annars originalet), öppen eller ej. */
export function brickPhotoSrc(ev: Pick<PhotoEvent, 'coverImage'>): string | null {
    return coverThumbUrl(ev.coverImage) ?? usableImageUrl(ev.coverImage) ?? null;
}

/**
 * MULTIBRICKANS BILD (#383, Josef 8/12 kväll: "på multievent funkar det inte
 * än. jag ser att ett event är om 25min med bilden visas inte"): det första
 * eventet i högen som pågår eller börjar snart och vars bild HAR laddat. Det
 * blir brickans ansikte och brickan slutar bläddra mellan symboler så länge
 * det gäller - annars syntes bilden aldrig i en hög med flera kategorier.
 * `ready` är brickPhotoReady (startar laddningen), `skip` = bortsvepta och
 * passerade. undefined = högen beter sig som förut.
 */
export function soonPhotoEvent<T extends PhotoEvent>(
    group: readonly T[],
    nowMs: number,
    ready: (url: string) => boolean,
    skip: (ev: T) => boolean = () => false,
    popularOpen: OpenOnDay = false,
): T | undefined {
    return soonPhotoEvents(group, nowMs, ready, skip, popularOpen)[0];
}

/**
 * ALLA event i högen som pågår eller börjar snart och har en laddad bild, i
 * högens ordning. Det första är brickans ansikte; är de två eller fler visas
 * grannarna som RUNDA BILDER VID SIDAN av brickan, med en lina ner till
 * spetsen (#383, BRICKA_SAT_MAX i v2MapBricka), och högen bläddrar långsamt
 * mellan dem som en karusell (#392, photoCarouselFrames). Två event med samma
 * omslag räknas som ett - samma bild två gånger säger ingenting nytt. Med
 * `popularOpen` (en annan dag än idag, #389) räknas även de populära som
 * öppna - se isOpenBrick.
 */
export function soonPhotoEvents<T extends PhotoEvent>(
    group: readonly T[],
    nowMs: number,
    ready: (url: string) => boolean,
    skip: (ev: T) => boolean = () => false,
    popularOpen: OpenOnDay = false,
): T[] {
    const seen = new Set<string>();
    return group.filter(ev => {
        if (skip(ev)) return false;
        const url = brickPhotoUrl(ev, nowMs, popularOpen);
        if (!url || seen.has(url) || !ready(url)) return false;
        seen.add(url);
        return true;
    });
}

/**
 * BILDKARUSELLEN (#392, Josef 8/12 kväll: "varför bläddrar inte multieventet
 * automatiskt. alltså de som har bilder. så att den går sakta och byts"):
 * ramarna för en hög med `n` öppna bild-event (soonPhotoEvents-ordningen).
 * Ram k visar event k stort, nästa (k+1) i cirkel 0 och föregående (k-1) i
 * cirkel 1. Cirkel 0 står till VÄNSTER sedan #399 (Josef 9/12: "Sen ska det gå
 * i motsatt riktning så de bläddrar framåt", brickaSatCenter): vid bytet blir
 * den vänstra cirkeln stor och den stora flyttar ut till höger. Två event:
 * bara vänstra cirkeln (höger vore samma bild). Högst `maxSats` cirklar.
 * Färre än två event = ingen karusell.
 */
/**
 * BILDCIRKLARNA BORT (#410, ägarbeslut 9/12, Josef: "ta bort de bollarna. De
 * kan växla i samma bildeventmarkör istället. så tar de inte så stor plats.
 * bara en bild utan text är onödigt egentligen, för det är så lite att se"):
 * karusellen har inga cirklar vid sidan - en bild i taget i brickan, med texten
 * för den som visas under. Cirkelmåtten (BRICKA_SAT_*) och klickytan står kvar
 * men används inte så länge det här är 0.
 */
export const PHOTO_CAROUSEL_SATS = 0;

export function photoCarouselFrames(n: number, maxSats: number): { main: number; sats: number[] }[] {
    if (n < 2) return [];
    const frames: { main: number; sats: number[] }[] = [];
    for (let k = 0; k < n; k++) {
        const right = (k + 1) % n;
        const left = (k - 1 + n) % n;
        const sats: number[] = [];
        if (maxSats >= 1) sats.push(right);
        if (maxSats >= 2 && left !== right) sats.push(left);
        frames.push({ main: k, sats });
    }
    return frames;
}

/**
 * Vilken hög som byter nu (#392): av högarna vars bild stått minst `stepMs`
 * den som stått längst. Bara EN per anrop, så två högar aldrig byter i samma
 * ögonblick - pumpen frågar några gånger i sekunden. `shownAt` = när högens
 * nuvarande bild kom upp. undefined = ingen är mogen. Bildkarusellen och
 * symbolpumpen (#396, minst 2 s per symbol) delar den.
 */
export function dueCarousel<K>(shownAt: ReadonlyMap<K, number>, now: number, stepMs: number): K | undefined {
    let best: K | undefined;
    let bestAt = Infinity;
    for (const [k, at] of shownAt) {
        if (now - at >= stepMs && at < bestAt) { best = k; bestAt = at; }
    }
    return best;
}

/**
 * Bildens del av brick-id:t: omslagets sha1 (40 hex), så två event med samma
 * omslag delar bakad bild och ett nytt omslag ger ett nytt id.
 */
export function brickPhotoTag(url: string): string {
    const m = /([0-9a-f]{40})-t\d+\.jpg$/.exec(url);
    if (m) return m[1];
    // Hotlinkat original: en kort hash av adressen, så brick-id:t inte bär en
    // hel URL (kolon och snedstreck) och samma bild ändå delar bakning.
    let h = 5381;
    for (let i = 0; i < url.length; i++) h = ((h << 5) + h + url.charCodeAt(i)) >>> 0;
    return `u${h.toString(16)}`;
}

// ── Laddningen (webbläsaren) ────────────────────────────────────────────────
// En gång per adress och session. crossOrigin krävs: bilden ritas in i en
// canvas som läses tillbaka (getImageData) till MapLibre, och utan CORS-huvud
// från bucketen misslyckas laddningen - då står symbolen kvar (failed, ingen
// ny begäran).
type PhotoState = { img: HTMLImageElement | null; failed: boolean; waiters: Array<(img: HTMLImageElement) => void> };
const photos = new Map<string, PhotoState>();
// Kartan lyssnar här och räknar om brickorna när en bild landat (#383): en
// bildbricka är större, så brickan byter först när bilden finns.
const loadedListeners = new Set<() => void>();

function startLoad(url: string): PhotoState {
    let st = photos.get(url);
    if (st) return st;
    const state: PhotoState = { img: null, failed: false, waiters: [] };
    photos.set(url, state);
    st = state;
    if (typeof Image === 'undefined') { state.failed = true; return state; }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.decoding = 'async';
    img.onload = () => {
        state.img = img;
        const waiting = state.waiters;
        state.waiters = [];
        for (const fn of waiting) fn(img);
        for (const fn of loadedListeners) fn();
    };
    img.onerror = () => { state.failed = true; state.waiters = []; };
    img.src = url;
    return state;
}

/**
 * Den laddade bilden, eller null medan den laddar (onLoad anropas då när den
 * landat) eller om den inte gick att ladda.
 */
export function brickPhoto(url: string, onLoad: (img: HTMLImageElement) => void): HTMLImageElement | null {
    const st = startLoad(url);
    if (st.img) return st.img;
    if (st.failed) return null;
    st.waiters.push(onLoad);
    return null;
}

/**
 * Har bilden laddat? Startar laddningen första gången (utan väntare) - då
 * meddelas onBrickPhotoLoaded när den landat. Misslyckad bild = false för gott.
 */
export function brickPhotoReady(url: string): boolean {
    return !!startLoad(url).img;
}

/**
 * Har bilden redan laddat? Startar INGEN laddning (till skillnad från
 * brickPhotoReady). Den valda brickan (#402) visar miniatyren direkt när
 * GL-brickan redan har laddat den, i stället för att blinka till symbolen.
 */
export function brickPhotoLoaded(url: string | null | undefined): boolean {
    return !!url && !!photos.get(url)?.img;
}

/** Anropas varje gång en bild har laddat. Returnerar avregistreringen. */
export function onBrickPhotoLoaded(fn: () => void): () => void {
    loadedListeners.add(fn);
    return () => { loadedListeners.delete(fn); };
}
