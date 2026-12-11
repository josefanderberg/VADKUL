/**
 * UTFÄLLNINGEN I LISTAN UNDER EVENTKORTET (#430, ägarbeslut 9/12, Josef:
 * "kanske att man kan öppna den direkt där också. men att man kan klicka på
 * karta för att se den centrerad på kartan"). Ett tryck på en bildrad fäller
 * ut eventet där det står, en rad i taget, i stället för att byta hela
 * kortet. Karta-knappen i utfällningen väljer eventet och ber kartan
 * centrera det. Här bor den rena logiken; EventCard, page.tsx och V2Map
 * använder den.
 */
import { isVadkulHostedEvent, type EventRsvpStatus, type LinkEvent } from '@/types';
import { eventOutlink, hostFaviconUrl } from './eventExpand';
import { isAffiliateUrl } from './affiliateLink';
import { isTicketmasterEvent } from './ticketmasterEvent';
import { hostLabelFor } from './hostLabel';
import { organizerPageSlug } from './organizerPages';

/** Radens nyckel i utfällningen. Ett boostat event står både i "Boostat"-
 *  blocket överst och på sin dag (#131-beslutet) - bara raden man tryckte
 *  på ska fällas ut, inte tvillingen längre ner. */
export function listExpandKey(eventId: string, boostedBlock = false): string {
    return boostedBlock ? `boost:${eventId}` : eventId;
}

/** Tryck på en rad: samma rad fälls ihop, en annan rad tar över (en i taget). */
export function nextExpandedKey(current: string | null, pressed: string): string | null {
    return current === pressed ? null : pressed;
}

/** Eget svar på ett event ur sidans två set (Kommer går före Intresserad,
 *  samma uppslag som kortets myRsvp i page.tsx). */
export function rsvpStatusOf(
    eventId: string,
    going: ReadonlySet<string> | undefined,
    interested: ReadonlySet<string> | undefined,
): EventRsvpStatus | null {
    if (going?.has(eventId)) return 'going';
    if (interested?.has(eventId)) return 'interested';
    return null;
}

/** Karta-knappens begäran till kartan. `at` = när knappen trycktes,
 *  `leftInset` = sidopanelens bredd i px (0 utan panel). */
export type ShowOnMapRequest = { id: string; nonce: number; at: number; leftInset: number };

/** Så länge väntar kartan på att eventet blir valt. Ett radtryck på en annan
 *  dag går via dagbytet (stepToDay) och landar inom DAY_STEP_LANDING_MS
 *  (3 s); kommer valet aldrig (eventet filtrerades bort) ska en gammal
 *  begäran inte centrera ett senare val av samma event. */
export const SHOW_ON_MAP_TTL_MS = 4000;

/** Ska kartan centrera nu? Bara en ny begäran (nonce), för det valda
 *  eventet, och inte för gammal. */
export function shouldShowOnMap(
    req: ShowOnMapRequest | null | undefined,
    selectedId: string | null | undefined,
    handledNonce: number,
    now: number,
): boolean {
    if (!req || req.nonce === handledNonce) return false;
    if (!selectedId || selectedId !== req.id) return false;
    return now - req.at <= SHOW_ON_MAP_TTL_MS;
}

/** Var eventet hamnar: i mitten av den fria kartytan. Med sidopanel (xl)
 *  täcker kortet vänsterkanten, så mitten flyttas en halv panelbredd åt
 *  höger och står i höjdled mitt på. Utan panel sänks kortet till sin
 *  vanliga höjd och täcker nederkanten - eventet läggs då på 40 % av höjden,
 *  samma mål som kortets egen recenter (V2Map recenterOnSelected). */
export function showOnMapOffset(mapHeightPx: number, leftInset: number): [number, number] {
    if (leftInset > 0) return [leftInset / 2, 0];
    return [0, mapHeightPx * (0.40 - 0.5)];
}

/**
 * UTFÄLLD RAD UNDER DAGRUBRIKEN (#452, Josef 11/12: "Den ska ju öppnas så den
 * placeras med bilden kant i kant med där uppe där dagen står. nu hoppar den
 * olika mycket beroende på beskrivningen ... och ibland hamnar den så högt
 * upp så man inte ens ser bilden"). ERSÄTTER expandScrollBy (#430), som bara
 * scrollade så långt att radens nederkant syntes: hoppet berodde på hur lång
 * beskrivningen var, och de fasta 88 px för det klistrade huvudet stämde inte
 * när kortets svarsrad eller kategoriraden också stod klistrad - då hamnade
 * bilden under rubrikerna. Nu läggs bildens överkant ALLTID precis under
 * huvudets uppmätta underkant, uppåt eller nedåt. Hur lång utfällningen blir
 * spelar ingen roll. 0 = raden står redan där.
 */
export function expandAlignBy(rowTop: number, stickyBottom: number): number {
    const by = Math.round(rowTop - stickyBottom);
    return Math.abs(by) <= 1 ? 0 : by;
}

/** Underkanten på ett klistrat element när det sitter fast: scrollportens
 *  överkant innanför ram och padding (offsets räknas från padding-kanten, så
 *  grip-zonens pt-6 ingår - se flikraden i EventCard) plus elementets `top`
 *  och höjd. Allt i fönstrets koordinater/px. */
export function stuckBottom(portTop: number, borderTop: number, paddingTop: number, stickyTop: number, height: number): number {
    return portTop + borderTop + paddingTop + stickyTop + height;
}

// ── Den nya eventstilen (#438) ───────────────────────────────────────────────
// Josef 9/12: "vi saknar info om arrangören. Jag tänker att detta är nya
// eventlist stilen. Så att vi kan uppdatera stadssidorna och arrangörssidorna
// till samma stil på event men då måste den innehålla allt info och knappar."
// Utfällningen har därför allt kortet har: arrangören, beskrivningen och hela
// svarsraden med Bjud med och ANMÄL. Reglerna här delas av kortet och listan.

/** ANMÄL/BOKA-knappen för ett event. Guld och BOKA för Ticketmaster
 *  (ägarbeslut 1/9), affiliate = provisionslänk, som ska märkas Annons. */
export type EventCta = { href: string; label: 'ANMÄL' | 'BOKA'; gold: boolean; affiliate: boolean };

/** Utlänken för ANMÄL/BOKA, eller null när eventet inte har någon (VADKUL-
 *  värdade event anmäls på sidan). Samma vakt som kortets svarsrad. */
export function eventCta(evt: Pick<LinkEvent, 'id' | 'url'>): EventCta | null {
    if (!evt.url) return null;
    const href = eventOutlink(evt.id, evt.url);
    if (!href) return null;
    const gold = isTicketmasterEvent(evt);
    return { href, gold, label: gold ? 'BOKA' : 'ANMÄL', affiliate: isAffiliateUrl(evt.url) };
}

/** Arrangören som utfällningen visar. */
export interface EventHost {
    /** Arrangörens namn, annars källans domän. */
    label: string;
    /** Arrangörssidans slug: ett tryck filtrerar kartan till deras event.
     *  null för användarskapade event och källnamn (organizerPageSlug). */
    slug: string | null;
    /** Skapat på VADKUL: grön avatar med initialen, ingen favicon. */
    vadkul: boolean;
    /** Faviconen ur källans domän, null för VADKUL-värdade event. */
    favicon: string | null;
}

/** Arrangören för ett event, med samma regler som kortets Värd-rad. null när
 *  varken arrangör eller länk finns (kortets "Okänd" visas inte i listan). */
export function eventHost(evt: Pick<LinkEvent, 'id' | 'url' | 'hostName' | 'userCreated' | 'isTip'>): EventHost | null {
    const vadkul = isVadkulHostedEvent(evt);
    const label = hostLabelFor(evt.hostName, evt.url);
    if (label === 'Okänd') return null;
    return {
        label,
        slug: evt.userCreated ? null : organizerPageSlug(evt.hostName, evt.id),
        vadkul,
        favicon: vadkul ? null : hostFaviconUrl(evt.url),
    };
}

/** Beskrivningen visas på tre rader i utfällningen. Längre text får Läs mer,
 *  som fäller ut hela texten på plats. */
export const LIST_DESCRIPTION_PREVIEW_CHARS = 160;

/** Behöver beskrivningen Läs mer? Lång text, eller fler radbrytningar än
 *  tre rader rymmer. */
export function descriptionNeedsMore(text: string | null | undefined): boolean {
    const t = (text ?? '').trim();
    if (!t) return false;
    return t.length > LIST_DESCRIPTION_PREVIEW_CHARS || (t.match(/\n/g)?.length ?? 0) >= 3;
}
