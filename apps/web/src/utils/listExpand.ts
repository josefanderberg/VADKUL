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

/** Listans klistrade huvud ovanför raderna: flikraden (h-11) och en
 *  dagrubrik. En utfälld rad scrollas aldrig upp under dem. */
export const LIST_STICKY_TOP_PX = 88;

/** Hur långt listan ska scrollas så att en nyss utfälld rad syns: inget om
 *  raden redan ryms, annars så att nederkanten kommer fram (med lite luft)
 *  - men aldrig så långt att radens överkant hamnar under det klistrade
 *  huvudet. 0 = scrolla inte. */
export function expandScrollBy(
    rowTop: number,
    rowBottom: number,
    viewTop: number,
    viewBottom: number,
    stickyTop = LIST_STICKY_TOP_PX,
    margin = 12,
): number {
    if (rowBottom + margin <= viewBottom) return 0;
    const toShowBottom = rowBottom + margin - viewBottom;
    const toTopLimit = rowTop - (viewTop + stickyTop);
    return Math.max(0, Math.min(toShowBottom, toTopLimit));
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
