'use client';

import EventSymbol from '@/components/ui/EventSymbol';
import WeatherIcon from '@/components/ui/WeatherIcon';
import { useCallback, useEffect, useMemo, useRef, useState, useTransition, type CSSProperties } from 'react';
import { EventWish, LinkEvent, isVadkulHostedEvent, type EventRsvpStatus } from '@/types';
import { linkEventService, isBoostShownEveryDay } from '@/services/linkEventService';
import { wishService, WISH_LIFETIME_DAYS, WISH_POLL_MS } from '@/services/wishService';
import { startEventBoostCheckout, confirmEventBoost, logBoostPurchase, applyBoostCreditDays, type BoostChoice } from '@/services/boostService';
import FloatingNavbar, { getDayLabel } from '@/components/v2/FloatingNavbar';
import PlacePicker from '@/components/v2/PlacePicker';
// Måste laddas med sidan, före kartan: läser adressen innan den skrivs om (#506).
import '@/utils/provhusLank';
import { arEgenSkyltId, lasSkyltNiva, SKYLT_NAL_PARAM, skyltHanteraHref, skyltNalKopHref, type SkyltNiva } from '@/utils/skyltKop';
import CreateEventButton from '@/components/v2/CreateEventButton';
import WeeksAheadBadge from '@/components/v2/WeeksAheadBadge';
import { weeksAheadLabel } from '@/utils/weeksAhead';
import CategoryChipRow, { SOURCE_EMOJI } from '@/components/v2/CategoryChipRow';
import { categoryLabel } from '@/components/v2/v2MapLabel';
import AuthModal from '@/components/v2/AuthModal';
import EventCard, { type ActiveFilter, type CardDayPicker } from '@/components/v2/EventCard';
import { dayPillLabel, weekPillLabel } from '@/utils/dayPill';
import { rangeAfterDayStep } from '@/utils/dayStepRange';
import ProfilePanel from '@/components/v2/ProfilePanel';
import WelcomeOverlay from '@/components/v2/WelcomeOverlay';
import StartCityPicker from '@/components/v2/StartCityPicker';
import { userService } from '@/services/userService';
import { starService } from '@/services/starService';
import { acceptFriendInvite, fetchUserLite, recordInviteLanding } from '@/services/friendService';
import { storageService } from '@/services/storageService';
import { recordEventView, recordEventLike, recordEventRsvpCount } from '@/services/eventStatsService';
import { createPrivateEvent, deletePrivateEvent, fetchPrivateEvent, joinPrivateEvent, subscribeMyPrivateEvents, updatePrivateEvent } from '@/services/privateEventService';
import { expandPrivateEvents, isPrivateEventId, parsePrivateInvite, privateDocId, stripPrivateInvite, toPrivateEventId } from '@/utils/privateEvent';
import PrivateInvitePicker from '@/components/v2/PrivateInvitePicker';
import type { ShowOnMapRequest } from '@/utils/listExpand';
import { setRsvpStatus } from '@/services/rsvpService';
import { RSVP_LOGIN_PROMPT_KEY, rsvpLoginPromptText, shouldPromptRsvpLogin } from '@/utils/rsvpLoginPrompt';
import { inviteUrl, nextRsvp, parseRsvpLocal, rsvpCountDeltas, rsvpShareId, RSVP_EVENTS_KEY, hostedAttendeeAction } from '@/utils/rsvpTransition';
import { X, ImagePlus, ChevronLeft, ChevronRight, CalendarDays, MapPin, Plus, Search, LocateFixed, Moon, MapPinOff, Lightbulb, PartyPopper, Rocket, Bell, Check, Star, Handshake, Hourglass, ZoomIn } from 'lucide-react';
import { ToastIkon } from '@/components/ui/MolnToast';
import { Flamma, Gran } from '@/components/ui/LevandeIkoner';
import SearchPill from '@/components/v2/SearchPill';
import { EVENT_CATEGORIES, EventCategoryType, SPECIAL_CATEGORY_KEYS } from '@/utils/categories';
import { classifySource, SOURCE_DEFS } from '@/utils/sources';
import { mapEventsFor, optInSourcesOnMapAt, withInzoomSources } from '@/utils/optInZoom';
import { passesPopularFilter } from '@/utils/popularFilter';
import { passesModeFilter } from '@/utils/julFilter';
import { ärJulevent } from '@/utils/julevent';
import { ärJulchipSäsong } from '@/utils/julsasong';
import { inListWindow, isPopularListed } from '@/utils/popularList';
import { LIST_ZOOM_OUT_FLOOR, nearestOutsideBounds } from '@/utils/listZoomRings';
import { shouldOfferPopularWeek } from '@/utils/popularWeekPrompt';
import { emptyPromptAllowedAt } from '@/utils/emptyPrompt';
import { zoomInCenter } from '@/utils/zoomInCenter';
import { hasOrganizerPage, isFromOrganizer, organizerHref, organizerNameFromSlug, organizerPageSlug } from '@/utils/organizerPages';
import { markWelcomeSeen, readShouldAutoShowWelcome } from '@/utils/welcomeGate';
import { startVisiblePoll } from '@/utils/visiblePoll';
import { familyIsOptIn } from '@/utils/familyFilter';
import { defaultSpecialCategories, specialDefaultsKey } from '@/utils/categoryDefaults';
import { toggleCategory, keepOptInCategories } from '@/utils/categoryToggle';
import { readMapFilter, writeMapFilter } from '@/utils/mapFilter';
import { readFavoriteCategories, writeFavoriteCategories } from '@/utils/favoriteCategories';
import { normalizePriceLabel } from '@/utils/priceLabel';
import { searchCities, nearestCityPoint, type CityPoint } from '@/utils/cityPoints';
import { normalizeSearchQuery, filterSearchMatches, rankSearchResults, splitCityFromQuery, CITY_SEARCH_RADIUS_KM, parseCategoryQuery, nearestOrigin } from '@/utils/eventSearch';
import { LABEL_TITLE_MIN_ZOOM, WEEK_VIEW_MIN_ZOOM } from '@/utils/mapUtils';
import { isInVisibleMapArea, dayOffsetOf, nextPeriodWithEvents, TOUR_CARD_COVER_FRACTION } from '@/utils/viewportTour';
import { showBackToMe, backToMeZoom } from '@/utils/backToMe';
import { readStartCity, writeStartCity, parsePlatsParam } from '@/utils/startCity';
import { markStartPickerDone, parseAccountStartChoice, readChosenCity, readStartPickerDone, writeChosenCity } from '@/utils/startChoice';
import { circleBounds, unionBounds } from '@/utils/eventTiles';
import { sumDayCounts } from '@/utils/dayCounts';
import { cityPageHref, nearestCityPage } from '@/utils/cityPages';
import { cityCardSample } from '@/utils/citySearchCard';
import { takeEventSeed, fetchDeepLinkEvent, mergeDeepLinkEvent } from '@/utils/eventSeed';
import { loadCreateDraft, saveCreateDraft, clearCreateDraft, draftTimeStillValid } from '@/utils/createDraft';
import { isEventPast, latestPastAt } from '@/components/v2/v2MapBricka';
import { soleUpcomingEvent } from '@/components/v2/sameSpotPager';
import { shouldAutoBumpDay } from '@/utils/autoDayBump';
import { normalizeTipUrl } from '@/utils/tipUrl';
import { isNewSince, readAndStampVisit, NEW_SINCE_MIN_COUNT } from '@/utils/newSinceLastVisit';
import PostCreateNudge from '@/components/v2/PostCreateNudge';
import FriendInviteCard from '@/components/v2/FriendInviteCard';
import { FRIEND_INVITE_KEY, FRIEND_INVITE_PARAM, INVITE_LANDING_KEY, parseParkedInvite, pickFriendInvite, registerLanding, serializeInvite } from '@/utils/friendInvite';
import { useAuth } from '@/context/AuthContext';
import { useSaveUserCity } from '@/hooks/useSaveUserCity';
import { useSidePanelMode } from '@/hooks/useSidePanelMode';
import { useCityWeather } from '@/hooks/useCityWeather';
import MapPrecipitation from '@/components/v2/MapPrecipitation';
import IconTestButton from '@/components/v2/IconTestButton';
import type { BrickaSymbolStyle } from '@/utils/brickaSymbolStyle';
import { useWeatherSweep } from '@/hooks/useWeatherSweep';
import { useKartVal } from '@/hooks/useKartVal';
import { useSnowCover } from '@/hooks/useSnowCover';
import { cloudThicknessForSymbol } from '@/utils/smhiWeather';
import { findPlaceMismatch, formatPinDistance, parsePhotonHits, photonSearchUrl, PLACE_CHECK_DEBOUNCE_MS, placeCheckQuery, type PlaceHit, type PlaceMismatch } from '@/utils/placeCheck';
import { SIDE_PANEL_W } from '@/utils/sidePanel';
import { doc, getDoc, setDoc, serverTimestamp } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { getNotisStatus, enableEventReminders } from '@/utils/fcm';
import { NOTIS_BANNER_KEY, NOTIS_BANNER_DELAY_MS, parseNotisBannerMemory, recordNotisBannerDismissal, shouldOfferNotisBanner, notisBannerCity } from '@/utils/notisBanner';
import { getCity, nearestCity } from '@/lib/cityUtils';
import toast from 'react-hot-toast';

// V2Map är klient-only (maplibre-gl kräver window), därför dynamisk import med ssr:false.
import dynamic from 'next/dynamic';
import {
    occurrencesLeftFrom, seriesEndDate, weeksForOccurrences, seriesFieldsFor, lastOccurrenceFor,
    expandSeries, isSeriesEvent, normalizeRepeatDays, dailySeriesStart, MAX_REPEAT_DAYS, type RepeatRhythm,
} from '@/utils/weeklySeries';

// Ens eget hus, skylt eller bild i platsvalet (#506): bara den som väljer plats hämtar koden.
const ValdSymbol = dynamic(() => import('@/components/v2/PlatsSymbol'), { ssr: false });

const StalleForslag = dynamic(() => import('@/components/v2/StalleForslag'), { ssr: false });

const V2MapDynamic = dynamic(() => import('@/components/v2/V2Map'), {
    ssr: false,
    loading: () => <div className="absolute inset-0 bg-slate-100 flex items-center justify-center">Laddar karta...</div>
});

// Städer som visas i stads-bildspelet vid start (samma lista som cityData,
// men bara klient-säkra värden — inga fs/promises). Zoomen är anpassad för
// att ge en bra cityvy: zoom 11 ≈ en innerstad på desktop.
// Ordningen här spelar ingen roll — TOUR_CITIES nedan lägger om dem till en
// resrutta där varje hopp går till den närmaste ostädade staden.
const TOUR_CITY_POINTS: { name: string; lat: number; lng: number }[] = [
    { name: 'Stockholm', lat: 59.33, lng: 18.06 },
    { name: 'Göteborg', lat: 57.71, lng: 11.97 },
    { name: 'Malmö', lat: 55.60, lng: 13.00 },
    { name: 'Uppsala', lat: 59.86, lng: 17.64 },
    { name: 'Linköping', lat: 58.41, lng: 15.62 },
    { name: 'Örebro', lat: 59.27, lng: 15.21 },
    { name: 'Västerås', lat: 59.61, lng: 16.55 },
    { name: 'Helsingborg', lat: 56.05, lng: 12.69 },
    { name: 'Norrköping', lat: 58.59, lng: 16.19 },
    { name: 'Jönköping', lat: 57.78, lng: 14.16 },
    { name: 'Umeå', lat: 63.83, lng: 20.26 },
    { name: 'Lund', lat: 55.70, lng: 13.19 },
    { name: 'Borås', lat: 57.72, lng: 12.94 },
    { name: 'Sundsvall', lat: 62.39, lng: 17.31 },
    { name: 'Gävle', lat: 60.67, lng: 17.14 },
    { name: 'Halmstad', lat: 56.67, lng: 12.86 },
    { name: 'Växjö', lat: 56.88, lng: 14.81 },
    { name: 'Karlstad', lat: 59.40, lng: 13.51 },
    { name: 'Luleå', lat: 65.58, lng: 22.15 },
    { name: 'Kalmar', lat: 56.66, lng: 16.36 },
    { name: 'Östersund', lat: 63.18, lng: 14.64 },
    { name: 'Visby', lat: 57.64, lng: 18.30 },
];
/**
 * Lägger städerna i en RUNDRESA i stället för listordning, så bildspelet rör
 * sig granne för granne genom landet i stället för att kasta sig
 * Stockholm → Göteborg → Malmö → Uppsala. Två vinster: man tappar inte
 * orienteringen, och korta hopp betyder att kart-tiles och event runt nästa
 * stad i stort sett redan är hämtade — den tonar in snabbare.
 *
 * Girig närmaste-granne + 2-opt (byter ut två korsande sträckor mot de raka).
 * Bara greedy lämnar en efterbliven stad kvar på slutet med ett tokhopp över
 * halva landet; 2-opt får bort det. 22 städer → körs en gång vid modulladdning,
 * försumbart. Sista staden vänder tillbaka till den första — rutten är en loop.
 */
const orderCitiesByProximity = (cities: { name: string; lat: number; lng: number }[]) => {
    // Platt approximation — bra nog på Sverige-skala och vi ska bara jämföra.
    const dist = (a: typeof cities[0], b: typeof cities[0]) => {
        const dy = a.lat - b.lat;
        const dx = (a.lng - b.lng) * Math.cos((((a.lat + b.lat) / 2) * Math.PI) / 180);
        return Math.hypot(dy, dx);
    };
    const remaining = cities.slice(1);
    const route = [cities[0]];
    while (remaining.length) {
        const from = route[route.length - 1];
        let best = 0;
        let bestDist = Infinity;
        remaining.forEach((c, i) => {
            const d = dist(from, c);
            if (d < bestDist) { bestDist = d; best = i; }
        });
        route.push(remaining.splice(best, 1)[0]);
    }
    const n = route.length;
    for (let pass = 0, improved = true; improved && pass < 20; pass++) {
        improved = false;
        for (let i = 1; i < n - 1; i++) {
            for (let j = i + 1; j < n; j++) {
                const a = route[i - 1], b = route[i], x = route[j], y = route[(j + 1) % n];
                if (dist(a, b) + dist(x, y) > dist(a, x) + dist(b, y) + 1e-9) {
                    route.splice(i, j - i + 1, ...route.slice(i, j + 1).reverse());
                    improved = true;
                }
            }
        }
    }
    // Loopen kan köras åt båda hållen. Välj hållet där de första hoppen är
    // kortast — då börjar rundan i den täta delen av landet (där det också
    // finns mest event) och sparar de långa norrlandssträckorna till senare.
    const headLength = (r: typeof route) =>
        r.slice(0, Math.ceil(n / 3)).reduce((sum, c, i) => (i ? sum + dist(r[i - 1], c) : 0), 0);
    const reversed = [route[0], ...route.slice(1).reverse()];
    return headLength(reversed) < headLength(route) ? reversed : route;
};
const TOUR_CITIES = orderCitiesByProximity(TOUR_CITY_POINTS);

/**
 * Vilken stad i rutten ligger närmast en punkt? Används när bildspelet startas
 * om från användarens egen position: vi visar trakten man faktiskt är i, och
 * låter sedan rundan fortsätta från grannstaden i stället för att kasta sig
 * tillbaka till den stad rutten råkade stå på när man stoppade.
 */
const nearestTourCityIndex = (lat: number, lng: number) => {
    let best = 0;
    let bestDist = Infinity;
    TOUR_CITIES.forEach((c, i) => {
        const dy = c.lat - lat;
        const dx = (c.lng - lng) * Math.cos((((c.lat + lat) / 2) * Math.PI) / 180);
        const d = Math.hypot(dy, dx);
        if (d < bestDist) { bestDist = d; best = i; }
    });
    return best;
};

// Närmsta ORT ur den stora söklistan (CITY_POINTS, ~290 orter — samma lista
// som stadssökets navigationer) — nearestCityPoint bor i utils/cityPoints
// sedan multi-event-listan behövde samma uppslag. Stadsrutan högst upp visar
// den här ortens namn och FÖLJER KARTAN när man drar (Josef 10/8) — bor man i
// Hudiksvall ska rutan säga Hudiksvall, inte närmsta storstad ur bildspels-
// rundan. Samma uppslag används när skylt-knappen fäster kameran vid närmsta
// stad.

// Under den här zoomnivån är "en stad" fel abstraktion — vyn täcker halva
// landskap och mer. Stadsrutan skriver då "Sverige" i stället för att låtsas
// att man tittar på orten som råkar ligga närmast mitten.
const CITY_NAME_MIN_ZOOM = 8;
// ...och ligger närmsta ort längre bort än så här från kartmitten (inzoomad i
// ödemark) är ortsnamnet också en lögn — "Sverige" där med.
const CITY_NAME_MAX_KM = 60;

// Zoomnivå bildspelet landar på. Lagom utzoomat: hela staden PLUS en bit
// omland, så man ser att det finns något runtomkring också. Måste ligga över
// WEEK_VIEW_MIN_ZOOM (9) — annars slår zoom-vakten av veckoläget direkt och
// blinket blir en no-op.
const TOUR_ZOOM = 10;
// Landningspulsen (se STEG 1–3 i komponenten): andhämtningen efter att allt
// är armerat (dagsvyn ska hinna ses färdig innan veckan visas), och hålltiden
// veckan står synlig. Hålltiden räknas från MÅLAT-KVITTOT (onPaintRoundDone:
// veckans markörer står faktiskt på skärmen) — inte från växlingen: bakningen
// + utritningen av en hel ny period åt annars upp hälften av visningstiden
// (Josef 30/8: "annars hinner de ändå inte visas"; höjd 2,2 s → 3,2 s samma
// vända).
const TOUR_PULSE_DELAY_MS = 1400;
const TOUR_PULSE_HOLD_MS = 3200;
// Säkerhetsnät om målat-kvittot uteblir — t.ex. när veckan är identisk med
// dagen (inget nytt att visa: pushen kortsluts av samePlainFeatures och ingen
// runda startas). Veckoläget får ändå bara stå en begränsad stund.
const TOUR_PULSE_PAINT_FALLBACK_MS = 4500;
// Under den här zoomnivån döljs vägskyltarna. Utzoomat ligger grannstäderna
// redan i vyn — skyltarna skulle bara peka på det man ser, och en 150 px platta
// täcker då ett halvt landskap.
// Hur länge vi väntar in platstjänsten innan bildspelet startar. Får svar
// komma → rundan börjar i staden man är NÄRMAST; inget svar (nekad/långsam) →
// vi faller tillbaka på rundans första stad så sidan inte står och hänger.
const TOUR_GPS_WAIT_MS = 2500;
// (TOUR_CLICK_GRACE_MS är borttagen 9/8 — ett klick ur bildspelet räknar inte
// längre om dag/vecka-valet, vyn fryser på den fas som visas.)

// Haversine-avstånd i km mellan två punkter
const haversineKm = (lat1: number, lng1: number, lat2: number, lng2: number) => {
    const R = 6371;
    const toRad = (d: number) => (d * Math.PI) / 180;
    const dLat = toRad(lat2 - lat1);
    const dLng = toRad(lng2 - lng1);
    const a = Math.sin(dLat / 2) ** 2 +
        Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(a));
};

const hasValidCoords = (evt: LinkEvent) =>
    typeof evt.lat === 'number' && typeof evt.lng === 'number' &&
    !(evt.lat === 0 && evt.lng === 0);

// Lokal dag → "YYYY-MM-DD" för date-fältet (toISOString hade gett UTC-dygnet,
// fel efter midnatt svensk tid).
/** Arrangörslägets period (29/9): alla deras event, eller veckan/dagen. */
type OrganizerRange = 'all' | 'week' | 'day';

const toInputDate = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/**
 * Vid dagbyte: välj eventet som ligger närmast en geo-PUNKT (kartans mitt — det
 * man tittar på just nu) i stället för det tidigare eventet. Då slipper man flyga
 * iväg till en annan stad bara för att den nya dagen råkar ha sitt närmaste event
 * (relativt det gamla) någon annanstans. Faller tillbaka till första event om
 * punkten saknas eller inget event för dagen har koords.
 */
/**
 * Fel vid event-skapande → begriplig svenska.
 *
 * Två krav drar åt olika håll. Tipsaren måste förstå VAD som gick fel — den
 * gamla enda texten ("Kunde inte skapa eventet") gjorde att folk gav upp och
 * aldrig hörde av sig, så vi upptäckte inte att tips utan konto var trasigt.
 * Samtidigt får varken toasten eller konsollen avslöja hur backend är riggad.
 * Därför: fasta texter härifrån, aldrig serverns egna meddelanden.
 */
const createEventErrorText = (code: string): string => {
    // Anonym session nekad → tips utan konto är avstängt i Auth. Bara en
    // tipsare UTAN konto kan träffa den här; inloggade går aldrig den vägen.
    if (code.includes('admin-restricted-operation') || code.includes('operation-not-allowed'))
        return 'Just nu går det inte att tipsa utan konto. Logga in — eller mejla tipset till hej@vadkul.se så lägger vi in det åt dig.';
    if (code.includes('network-request-failed') || code.includes('unavailable') || code.includes('deadline-exceeded'))
        return 'Ingen kontakt med servern — kolla uppkopplingen och försök igen.';
    if (code.includes('permission-denied') || code.includes('unauthenticated'))
        return 'Eventet nekades. Kolla att titel, tid och plats är ifyllda — hjälper det inte, mejla hej@vadkul.se.';
    if (code.includes('resource-exhausted') || code.includes('too-many-requests'))
        return 'För många försök just nu — vänta en minut och försök igen.';
    return 'Kunde inte skapa eventet. Försök igen.';
};

/**
 * Plocka ut felkoden — och BARA koden. Ett Firebase-fel bär med sig
 * serverns meddelande, ibland hela payloaden och stacken; åker det rakt ut i
 * webbläsarkonsollen blir supportspåret en läcka. Koden tvättas mot en
 * teckenmask så att ett oväntat fel inte kan skriva fritext till konsollen.
 */
const createEventErrorCode = (err: unknown): string => {
    const raw = typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code: unknown }).code)
        : '';
    return /^[a-z][a-z0-9/_-]{2,48}$/i.test(raw) ? raw : 'okänt';
};

const pickNearestToPoint =(point: { lat: number; lng: number } | null, dayEvents: LinkEvent[]): LinkEvent | null => {
    if (dayEvents.length === 0) return null;
    if (!point) return dayEvents[0];

    let nearest: LinkEvent | null = null;
    let nearestDist = Infinity;
    for (const evt of dayEvents) {
        if (!hasValidCoords(evt)) continue;
        const d = haversineKm(point.lat, point.lng, evt.lat, evt.lng);
        if (d < nearestDist) {
            nearestDist = d;
            nearest = evt;
        }
    }
    return nearest ?? dayEvents[0];
};

// ── Veckovyn (zoom-gatad period) ─────────────────────────────────────────────
// Principen: "ju närmare du zoomar i rummet, desto längre får du zooma ut i
// tiden". Veckoalternativet i dagväljaren låses upp först på stadsnivå, och i
// veckoläge geo-avgränsas eventlistan kring kartans mitt — annars vore en
// vecka × hela Sverige tusentals brickor (kartan kör medvetet ingen
// klustring). Tröskeln (WEEK_VIEW_MIN_ZOOM) bor i utils/mapUtils — V2Map
// behöver samma värde för stadsrutans auto-inzoomning till veckan (31/8).
/**
 * "Varje torsdag kl 19:00" (eller "Varannan …" vid rytm 2) — veckodagen och
 * tiden en serie skulle ärva från det valda datumet. Tar datetime-local-
 * strängen rakt av (den är redan lokal tid); ogiltig sträng ger tom text så
 * etiketten aldrig visar "Invalid Date".
 */
/** Idag kl 00:00 lokal tid: samma gräns som pollen vecklar ut serier från
 *  (fetchUserCreatedEvents), så de optimistiska tillfällena får samma id:n. */
const todayMidnight = (): Date => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };
const weeklyLabelFor = (datetimeLocal: string, rhythm: RepeatRhythm = 1): string => {
    const d = new Date(datetimeLocal);
    if (isNaN(d.getTime())) return '';
    const weekday = d.toLocaleDateString('sv-SE', { weekday: 'long' });
    const time = d.toLocaleTimeString('sv-SE', { hour: '2-digit', minute: '2-digit' });
    if (rhythm === 'daily') return `Varje dag kl ${time}`;
    return `${rhythm === 2 ? 'Varannan' : 'Varje'} ${weekday} kl ${time}`;
};
/**
 * Hur många GÅNGER en serie kan pågå (inkl. första tillfället). 2–12 styck
 * finns med en och en — en kurs på 3 eller 5 gånger är lika vanlig som en på
 * 4, och den som inte hittar sitt tal väljer "tills vidare" och får städa
 * serien själv. Därefter glesare terminslängder. Med varannan vecka filtreras
 * de högsta bort: reglernas tak är 52 VECKOR, alltså 26 gånger.
 */
const REPEAT_TIMES_CHOICES = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 16, 20, 26, 52];
/** Dagsseriens val: 2 till MAX_REPEAT_DAYS dagar, alla tal (en festival på 4
 *  dagar är lika vanlig som en på 3). */
const REPEAT_DAYS_CHOICES = Array.from({ length: MAX_REPEAT_DAYS - 1 }, (_, i) => i + 2);
// (CITY_SEARCH_RADIUS_KM bor i utils/eventSearch sedan 11/10 - kortsökets
// matchning i EventCard delar samma cirkel. Tom-läget hade tidigare samma
// 2,5 mil som tyst-golv - borttaget 24/8, se nearbyIsEmpty.)

/** Eventets kategorinyckel — okänd/utebliven kategori räknas som Övrigt. */
const categoryKeyOf = (evt: LinkEvent): EventCategoryType =>
    (evt.category && evt.category in EVENT_CATEGORIES ? evt.category : 'other') as EventCategoryType;
// Intervall från så här många dagar räknas som "veckoläge" (helgen = 3 dagar
// ska INTE geo-avgränsas eller zoom-gatas — den har alltid funkat nationellt).
const WEEK_RANGE_MIN_DAYS = 5;
// Radie kring kartans mitt i veckoläge. 60 km täcker viewporten vid zoom 9
// med marginal ("staden + omnejd").
// Minsta radie veckovyn ritar kring kartans mitt. Vyn styr annars (se
// weekAreaKey) — golvet finns bara så en hårt inzoomad vy inte tömmer kartan
// på allt som ligger några kvarter bort.
const WEEK_AREA_MIN_RADIUS_KM = 60;

export default function HomePage() {
    const [events, setEvents] = useState<LinkEvent[]>([]);
    // True så fort första Firestore-svaret kommit in. Molnet (som visar
    // "X unika event idag") väntar på detta så det inte hinner poppa fram med 0
    // event innan databasen svarat.
    const [eventsLoaded, setEventsLoaded] = useState(false);
    // Skiljt från eventsLoaded: sant först vid det DEFINITIVA aggregat-beskedet.
    // Styr "Inga event den här dagen" så den inte blinkar förbi i introt medan
    // event fortfarande strömmar in (loadern är redan borta då).
    const [eventsSettled, setEventsSettled] = useState(false);
    // Sant när AGGREGATEN (de scrapade eventen) landat — användar-eventen kommer
    // via en egen snabbare poll FÖRE aggregaten, och utan denna spärr visade
    // dagväljar-badgen "1 event" (bara sajtens egna) i flera sekunder innan den
    // hoppade till dagens riktiga antal. Badgen visar "…" tills detta är sant.
    const [dayCountReady, setDayCountReady] = useState(false);
    // filteredEvents är en useMemo längre ner (synkron med events).
    const [selectedEvent, setSelectedEvent] = useState<LinkEvent | null>(null);
    // Spegel: effekter som inte ska köras om vid varje eventbyte (t.ex. dag/
    // vecka-växlingen) behöver bara veta OM ett kort är uppe.
    const selectedEventRef = useRef<LinkEvent | null>(null);
    selectedEventRef.current = selectedEvent;
    // ── Djuplänks-snabbstart (?event=) ───────────────────────────────────────
    // Bästa kända djuplänksdata UTANFÖR aggregaten: stadssidans sessionStorage-
    // seed och/eller /api/event-svaret (se utils/eventSeed). Ligger kvar som
    // backfill i selectedEvent-synken tills lagren bär fälten själva —
    // destinations saknar värd/bild/beskrivning tills cards/descriptions mergat.
    const deepLinkDataRef = useRef<LinkEvent | null>(null);
    // Event-id vars kort öppnats av snabbstarten (seed/API) — djuplänks-
    // effekterna längre ner ska då INTE applicera om (nonce-bump + omflygning).
    const deepLinkAppliedRef = useRef<string | null>(null);
    // Kameran har landat vid eventet. Falsk när seeden saknade koordinater
    // (delningssidans överlämning) — då flyger catchup-effekten när API:t/
    // aggregaten gett kortet en plats.
    const deepLinkFlewRef = useRef(false);
    const [savedEventIds, setSavedEventIds] = useState<Set<string>>(new Set());
    // KOMMER/INTRESSERAD (6/10, spår 3): eget svar per event-id, ömsesidigt
    // uteslutande - ett id ligger i högst ett av seten (utils/rsvpTransition).
    // Kräver INGET konto: anonyma sessioner räknas med (som tips). Publika
    // svaret (avatarer) bor i eventRsvps, räknarna i eventStats.
    const [goingEventIds, setGoingEventIds] = useState<Set<string>>(new Set());
    const [interestedEventIds, setInterestedEventIds] = useState<Set<string>>(new Set());
    // Inbjudningsbannern (?event=...&inb=1&fran=<uid>): visas i kortets footer
    // tills den stängs eller ett ANNAT event väljs.
    const [cardInvite, setCardInvite] = useState<{ eventId: string; fran: string | null } | null>(null);
    const [discardedEventIds, setDiscardedEventIds] = useState<Set<string>>(new Set());
    const [dayOffset, setDayOffset] = useState(0);
    // Spridningsmodalen efter skapat event (dela → boost) — sätts vid lyckat
    // skapande, null = stängd. Bär id + titel (titeln till native share).
    const [postCreateNudge, setPostCreateNudge] = useState<{ id: string; title: string } | null>(null);
    // Antal dagar i det visade intervallet: 1 = en dag (default), 3 = fre–sön osv.
    const [dayRangeDays, setDayRangeDays] = useState(1);
    // Spegel för bildspelets blink-effekt — den ska läsa nuvarande fas utan att
    // starta om intervallet varje gång fasen växlar (den skriver ju själv fasen).
    const dayRangeDaysRef = useRef(dayRangeDays);
    dayRangeDaysRef.current = dayRangeDays;
    // Tidsfönstret: slutet på laddad tidslinje (null = allt). Läses per
    // render — varje förändring (fönster → full) följs av en emit →
    // re-render, så värdet är färskt både här och i settled-vakten nedan.
    const timelineHorizonMs = linkEventService.timelineHorizonMs();
    // Bläddras/väljs en dag nära eller bortom horisonten hämtas hela
    // tidslinjen — marginalen (3 dygn, i ensureTimelineCovers) gör att
    // dag-för-dag-bläddring förhämtar innan kanten någonsin syns. Kalender-
    // hopp längre bort täcks av settled-vakten nedan ("Laddar fler event…").
    // Horisont-värdet i deps: effekten körs om ifall fönstret ersatt en
    // större snapshot, så vyn själv begär fullt lager igen.
    useEffect(() => {
        const end = new Date();
        end.setHours(0, 0, 0, 0);
        end.setDate(end.getDate() + dayOffset + dayRangeDays);
        linkEventService.ensureTimelineCovers(end);
    }, [dayOffset, dayRangeDays, timelineHorizonMs]);
    const [cardExpanded, setCardExpanded] = useState(false);
    // Söktermen som filtrerar KARTAN (alla dagar, hela landet). Matades från
    // FloatingNavbars sökfält t.o.m. 7/10; sedan 11/10 speglas den från
    // KORTSÖKET (EventCards fält i sökarket/knappraden, onSearchChange) -
    // Josef: "det blir som den sök vi hade innan ... annars förlorar vi hela
    // sökfunktionerna". Så ser man träffarna tändas på kartan medan man
    // skriver, precis som i gamla sökpanelen.
    const [searchQuery, setSearchQuery] = useState('');
    // Sökfältet utfällt — speglas från FloatingNavbar så sökpanelen kan visa
    // kategoriraden även innan man skrivit något (16/9).
    const [searchOpen, setSearchOpen] = useState(false);
    // KATEGORIFILTRET (Josef 16/9, åter efter användarfeedback; FLERVAL +
    // SPARAT 6/10: "Fixa en tydligare filter. som sparas med localStorage
    // eller på sitt inlogg"): kategorier väljs i sökpanelen (CategoryChipRow),
    // flera samtidigt, tom mängd = visa alla. Eget state, skilt från
    // selectedCategories (opt-in-källorna). Persistens: localStorage
    // (utils/mapFilter) för alla, users.mapFilter för inloggade (kontot
    // vinner över enheten, en delad ?kat=-länk vinner över båda — se
    // hydreringseffekterna nedan). 16/9-läget sparades ALDRIG eftersom ett
    // sparat val 15/9 blev ett osynligt filter utan väg ut — det som gör
    // persistensen okej nu är att valet ALLTID syns som brickor med ✕ under
    // dagplattan. Ta aldrig bort brickorna utan att ta bort persistensen.
    const [mapCategories, setMapCategories] = useState<ReadonlySet<EventCategoryType>>(() => new Set());
    // FAVORITKATEGORIERNA (#271, ägarbeslut 22/11, Josef: "om man väljer
    // några kategorier på 3 steget av introt, då ska inte bara de visas.
    // utan alla ska fortfarande visas ... de som jag valt ska ha tjockare
    // border och prioriteras när jag scrollar ner till listan eller klickar
    // på nästa"): introts kategorival är en PREFERENS, inte ett filter -
    // ERSÄTTER att det sattes som mapCategories. Inget göms; favoriterna
    // får tjockare ram (V2Map) och går först i listan och Nästa (EventCard).
    // Sparas på enheten (utils/favoriteCategories), läses i URL-effekten.
    const [favoriteCategories, setFavoriteCategories] = useState<ReadonlySet<EventCategoryType>>(() => new Set());
    // FLER-KÄLLAN (16/9): "visa bara" Svenska kyrkan / PRO / Korpen — Fler-
    // chippet längst till höger i kategoriraden, som på stadssidorna.
    // Utesluter kategorin (en sak åt gången) och 🔥 (källorna är aldrig
    // populära). Korpen saknade väg in på kartan sedan 8/8 — nu via Fler.
    const [mapSource, setMapSource] = useState<string | null>(null);
    // ARRANGÖRSFILTRET (29/9, Josef: "så man ser visit-linköping längst uppe
    // på kartan"): bara EN arrangörs kommande event, ALLA dagar - en dag i
    // taget vore oftast tom. Nås via ?arrangor=<slug> (arrangörssidans "Se på
    // kartan") och värdnamnet i eventkortet. Syns som bricka under dagplattan
    // precis som kategorin; ✕ släpper. `name` är null tills kortlagret (där
    // värdnamnen bor) har landat.
    const [mapOrganizer, setMapOrganizer] = useState<{ slug: string; name: string | null } | null>(null);
    const [organizerCardsReady, setOrganizerCardsReady] = useState(() => linkEventService.cardsSettledNow());
    // Arrangörsläget visar ALLA deras event som standard (Josef 29/9). Alla
    // är en egen knapp ovanför dagväljaren; väljaren själv ser ut och
    // fungerar som vanligt (Idag / Hela veckan) och ett tryck på den, en pil
    // eller ett kalenderdatum lämnar Alla för dag/vecka. Tre rader i
    // väljaren och tre lägen som roterade på två platser är PRÖVADE och
    // RIVNA samma kväll ("det blev inte bra").
    const [organizerAll, setOrganizerAll] = useState(true);
    // Bumpas när sökrutan ska fällas ihop utifrån (man valde en stad ur
    // träfflistan) — se closeSearchNonce i FloatingNavbar.
    const [closeSearchNonce, setCloseSearchNonce] = useState(0);
    // Profilpanelen (profilknappen, inloggad) — allt konto-relaterat på kartan.
    const [profilePanelOpen, setProfilePanelOpen] = useState(false);
    // Kategorifilter (flerval). Tomt NORMAL-val = visa alla kategorier; opt-in-
    // källorna (Svenska kyrkan/PRO) räknas separat och göms om de inte står i
    // seten. Startläget är BESÖKARENS (utloggad ⇒ inga källor på, Josef 31/8 —
    // utils/categoryDefaults) — hydreringen nedan skriver över det med
    // profilens standardläge så fort ett konto landat.
    const [selectedCategories, setSelectedCategories] = useState<Set<string>>(
        () => new Set(defaultSpecialCategories({ loggedIn: false })),
    );
    // Profilens ålder, sparad vid hydreringen: behövs för att kunna räkna fram
    // standardläget igen (Rensa-knappen) utan att läsa om user-dokumentet.
    const profileAgeRef = useRef<unknown>(undefined);
    // Sparade kartfilter (inloggade): users/{uid}.mapCategories. catPrefsUid =
    // uid vars sparade filter hydrerats (läses EN gång per konto);
    // lastSavedCatsRef = senast sparade/laddade värdet (sorterad nyckel) så vi
    // bara skriver vid faktiska ändringar; urlHadCategoriesRef = en delad
    // ?kategori=-länk vinner över det sparade.
    const [catPrefsUid, setCatPrefsUid] = useState<string | null>(null);
    const lastSavedCatsRef = useRef<string | null>(null);
    const urlHadCategoriesRef = useRef(false);
    // Samma trio för det sparade KARTFILTRET (6/10): en delad ?kat=/?pop=-länk
    // vinner över kontots sparade filter; lastSavedFilterRef håller baslinjen
    // så spar-effekten bara skriver vid faktiska ändringar; mapFilterKeyRef
    // speglar statens nyckel (sätts i localStorage-effekten) så hydreringen
    // kan ta enhetens läge som baslinje utan att läsa statet asynkront.
    const urlHadKatRef = useRef(false);
    const lastSavedFilterRef = useRef<string | null>(null);
    const mapFilterKeyRef = useRef<string>('|0');
    const mapFilterWriteArmedRef = useRef(false);
    // Familj & barn ligger ALLTID bland opt-in-raderna (Josef 1/9) — inte bara
    // för inloggade vuxna utan barn som t.o.m. 31/8. Konstant, inte state:
    // profilen styr numera bara om cirkeln är FÖRVALD (utils/categoryDefaults),
    // inte var den ligger. Namnet är kvar för att propen/filterlogiken läser
    // det som "beter sig som en opt-in-källa", vilket den nu alltid gör.
    const familyOptIn = true;
    // 🔥 Populära-filtret (Josef 10/9): smalnar HELA kartan (brickor, siffror,
    // Nästa-poolen) till pipeline-klassade stora event via regeln i
    // matchesFilter (utils/popularFilter — aktiv boost räknas alltid, TM bär
    // sig via biljettpoängen). Eget state, INTE en kategori: hålls utanför
    // selectedCategories och Firestore-mapCategories (valideringen där avvisar
    // okända nycklar). Ingen persist i v1 — bara ?pop=1 i adressen.
    const [popularOnly, setPopularOnly] = useState(false);
    // 🎄 JUL-LÄGET (#272, ägarbeslut 22/11): tillfällig säsongskategori,
    // byggd som 🔥 - eget läge, ingen kategori, ?jul=1 i adressen. Gäller
    // bara inom chippets fönster (utils/julsasong ärJulchipSäsong, 20/11 -
    // 26/12): utanför det är läget AV även om länken säger ?jul=1, och
    // chippet syns inte. Fönstret läses en gång vid start (som jultemat i
    // WelcomeOverlay); chippet ritas först när kortet och eventen finns, så
    // serverns och besökarens datum hinner aldrig ge olika markup. Sparas
    // MEDVETET inte (varken localStorage eller users.mapFilter): ett
    // tillfälligt läge ska inte ligga kvar som ett sparat filter när
    // säsongen är slut.
    const [julOnlyRaw, setJulOnly] = useState(false);
    const [julSeason] = useState(() => ärJulchipSäsong(new Date()));
    const julOnly = julOnlyRaw && julSeason;
    // Profilens hasChildren, sparad vid hydreringen — behövs (som age) för att
    // räkna fram standardläget igen utan att läsa om user-dokumentet.
    const profileHasChildrenRef = useRef<unknown>(undefined);
    // Kontots sparade stad (users.citySlug), läst i samma hydrering - notis-
    // bannern lovar helgtips för DEN staden, det är den helgtipset skickas för.
    const [profileCitySlug, setProfileCitySlug] = useState<string | null>(null);
    // Dagnyckel för att skilja dag-/intervallbyten från eventuppdateringar
    // (formatet ägs av dagbytes-effekten; null = inte satt än, första varvet
    // är ingen byte).
    const prevDayKey = useRef<string | null>(null);
    // Dagbytet som ett EGET val gör (djuplänk, sökträff, sparat-listan):
    // måldagen märks här så dagbytes-heuristiken låter det valda eventet stå.
    // Formatoberoende med flit — förr förhandsskrevs prevDayKey (`${offset}:1`),
    // och när nyckeln fick arrangörsläget som tredje del (af902967, 29/9)
    // slutade de matcha: djuplänkens kort byttes direkt mot "närmast mitten",
    // vid kall start ingenting alls (kortet blinkade och stängdes), och en
    // sökträff på en annan dag öppnade fel event.
    const ownDaySwitchRef = useRef<number | null>(null);
    // Bumpas vid dagbyte → V2Map låter bli att flytta kameran till det nyvalda eventet.
    const [daySwitchNonce, setDaySwitchNonce] = useState(0);
    // Bumpas vid intern kort-navigering (Nästa/Föregående/svep) → kameran står kvar
    // på kartan, vi flyger inte till eventet man bläddrar fram till.
    const [navSelectNonce, setNavSelectNonce] = useState(0);
    // Create-event-flöde: 'idle' = inget pågår, 'placing' = platsvalet (brickan i kartans
    // mitt, PlacePicker), 'editing' = modal öppen med formulär.
    const [creationMode, setCreationMode] = useState<'idle' | 'placing' | 'editing'>('idle');
    const [mapCenter, setMapCenter] = useState<{ lat: number; lng: number } | null>(null);
    const mapCenterRef = useRef(mapCenter);
    mapCenterRef.current = mapCenter;
    // Kartans zoomnivå (null tills kartan rapporterat). Driver veckovyns
    // upplåsning: "ju närmare du zoomar i rummet, desto längre får du zooma
    // ut i tiden" — veckan över hela Sverige vore tusentals brickor (kartan
    // kör medvetet ingen klustring).
    const [mapZoom, setMapZoom] = useState<number | null>(null);
    // Kartans SYNLIGA ruta (null tills kartan rapporterat). Tom-läget frågar mot
    // den i stället för en fast radie: "inget här" ska betyda "jag ser inget",
    // och vad man ser beror på hur långt man zoomat.
    const [mapBounds, setMapBounds] = useState<{ west: number; south: number; east: number; north: number } | null>(null);
    // True när kartan faktiskt MÅLAT ut prickarna (speglar V2Map:s symbolsPainted).
    // Tom-läget håller tyst tills dess — annars hann prompten påstå "inget här"
    // medan ladda-pillen fortfarande sa "Ritar ut eventen…".
    const [mapPainted, setMapPainted] = useState(false);
    // Rutläget: är rutorna under kartans ruta hämtade? Läses per render (som
    // tidshorisonten) — varje landning följs av en emit → re-render. En vy
    // vars rutor inte landat är "laddar", aldrig "tomt": alla vakter nedan
    // som annars bara frågar eventsSettled frågar eventsSettledHere.
    const areaLoaded = linkEventService.isAreaLoaded(mapBounds);
    const eventsSettledHere = eventsSettled && areaLoaded;
    // Landslagret inne (sökningens/arrangörens siffror räknar hela landet).
    const nationwideNow = linkEventService.isNationwide();
    const [pickedLocation, setPickedLocation] = useState<{ lat: number; lng: number } | null>(null);
    const [newEventTitle, setNewEventTitle] = useState('');
    const [newEventTime, setNewEventTime] = useState('');           // datetime-local-sträng
    const [newEventCategory, setNewEventCategory] = useState<EventCategoryType>('other');
    const [newEventPlace, setNewEventPlace] = useState('');         // platsnamn, valfritt
    // Entré/pris som fritext: "120", "Gratis", "50-100", "Medlemmar halva
    // priset". Normaliseras genom normalizePriceLabel vid Skapa — samma
    // etikett som de skrapade eventen bär, så "120" blir "120 kr". Tomt fält
    // = inget pris sparas och kortet visar inget pris-chip alls (VET INTE är
    // inte samma sak som gratis).
    const [newEventPrice, setNewEventPrice] = useState('');
    const [newEventDescription, setNewEventDescription] = useState(''); // valfri
    const [newEventImage, setNewEventImage] = useState<File | null>(null);
    const [newEventImagePreview, setNewEventImagePreview] = useState('');
    const [creatingEvent, setCreatingEvent] = useState(false);
    // 💡 Tips-läget i skapa-flödet: man lägger in ett event man KÄNNER TILL men
    // inte arrangerar (folk hör ofta av sig och vill få event inlagda). Eventet
    // sparas med länk till källan och presenteras som ett vanligt länk-event —
    // tipsaren står ALDRIG som arrangör/värd. 'host' = eget event som förut.
    // FÖRVALT är 'tip': de allra flesta som öppnar rutan tipsar om något de
    // sett, och tips kräver inget konto — att landa i "Jag arrangerar" mötte
    // dem med en inloggningsspärr för ett läge de inte var ute efter.
    const [newEventRole, setNewEventRole] = useState<'host' | 'tip'>('tip');
    const [newEventRepeats, setNewEventRepeats] = useState(false); // serie: flera dagar eller veckovis
    // Rytm: 1 = varje vecka (default, skrivs aldrig), 2 = varannan vecka,
    // 'daily' = flera dagar i rad (22/9, lagras som repeatDays).
    const [newEventRepeatInterval, setNewEventRepeatInterval] = useState<RepeatRhythm>(1);
    // Hur många GÅNGER serien ska hända (inkl. första gången). null = tills
    // vidare. Dokumentet lagrar fortfarande VECKOR (repeatWeeks) — omräkningen
    // sker vid spar (weeksForOccurrences). Frågan ställdes i veckor t.o.m.
    // 16/9, men med varannan vecka-rytmen gick den inte ihop: "4 veckor" var
    // 2 gånger och en tom slutvecka.
    const [newEventRepeatTimes, setNewEventRepeatTimes] = useState<number | null>(null);
    // "Fler detaljer" i tips-läget är utfällt (se showDetailFields).
    const [showMoreDetails, setShowMoreDetails] = useState(false);
    const [newEventUrl, setNewEventUrl] = useState('');   // tips: länk till källan (valfri)
    const [newEventHost, setNewEventHost] = useState('');  // tips: arrangörens namn (valfritt)
    // PRIVAT EVENT (#460): bara i "Jag arrangerar". Syns enbart för värden och
    // de inbjudna (vänners uid här; fler går med via den hemliga länken).
    // Går inte att slå av/på vid redigering - eventen bor i olika samlingar.
    const [newEventPrivate, setNewEventPrivate] = useState(false);
    const [newEventInvited, setNewEventInvited] = useState<Set<string>>(() => new Set());
    // ── Önska-funktionen ✨ ──────────────────────────────────────────────────
    // Modalen har två lägen: skapa ett riktigt event ELLER önska ett ("någon
    // borde ordna X här"). En önskan har bara titel/kategori/beskrivning —
    // ingen tid, ingen bild — och lever i 14 dagar eller tills någon skapar
    // eventet av den. Bara inloggade får önska (spärren ligger vid Spara,
    // precis som för skapa event).
    const [createKind, setCreateKind] = useState<'event' | 'wish'>('event');
    // Önskan som ett "Skapa det här eventet"-klick utgick ifrån: modalen är då
    // förifylld från den, och när eventet skapas kvitteras önskan (fulfilled).
    const [fulfillingWish, setFulfillingWish] = useState<EventWish | null>(null);
    // "Ändra plats"-varvet: modalen göms, en center-pin + bekräfta-pill visas
    // och kartan kan panoreras. Bekräfta → pickedLocation = kartans mitt.
    const [repicking, setRepicking] = useState(false);
    // PLATSKOLLEN (#326): platstexten och nålen sätts var för sig, och nålen
    // står där kartan stod när plusset trycktes. En arrangör skrev
    // "Torggatan 1 Smålandsstenar" men nålen blev kvar i Huddinge (#325).
    // Texten slås därför upp (Photon, nålen som bias) en stund efter sista
    // tangenttrycket, och nämner den en ort långt från nålen visas en varning
    // under platsfältet. Svaret bär sin nyckel (text + nål): en gammal varning
    // visas aldrig för en ny text eller nål. Varningen blockerar inte Skapa.
    const placeQuery = creationMode === 'editing' && createKind === 'event' && pickedLocation
        ? placeCheckQuery(newEventPlace) : null;
    const placeCheckKey = placeQuery && pickedLocation
        ? `${placeQuery.toLowerCase()}|${pickedLocation.lat.toFixed(4)},${pickedLocation.lng.toFixed(4)}` : null;
    const [placeCheck, setPlaceCheck] = useState<{ key: string; mismatch: PlaceMismatch | null } | null>(null);
    // "Nålen står rätt" gäller just den texten och nålen.
    const [keptPlaceKey, setKeptPlaceKey] = useState<string | null>(null);
    const placeHitsCacheRef = useRef(new Map<string, PlaceHit[]>());
    useEffect(() => {
        if (!placeCheckKey || !placeQuery || !pickedLocation) return;
        const pin = pickedLocation;
        const ctrl = new AbortController();
        const timer = setTimeout(async () => {
            const cache = placeHitsCacheRef.current;
            let hits = cache.get(placeCheckKey);
            if (!hits) {
                // Tyst vid fel och efter 5 s: kollen är en hjälp, inget hinder.
                const giveUp = setTimeout(() => ctrl.abort(), 5000);
                try {
                    const res = await fetch(photonSearchUrl(placeQuery, pin.lat, pin.lng), { signal: ctrl.signal });
                    if (!res.ok) return;
                    hits = parsePhotonHits(await res.json());
                    cache.set(placeCheckKey, hits);
                } catch {
                    return;
                } finally {
                    clearTimeout(giveUp);
                }
            }
            setPlaceCheck({ key: placeCheckKey, mismatch: findPlaceMismatch(placeQuery, pin, hits) });
        }, PLACE_CHECK_DEBOUNCE_MS);
        return () => { clearTimeout(timer); ctrl.abort(); };
    }, [placeCheckKey, placeQuery, pickedLocation]);
    const placeWarning = placeCheck && placeCheck.key === placeCheckKey && keptPlaceKey !== placeCheckKey
        ? placeCheck.mismatch : null;
    // REDIGERING (Josef 6/9: "om man skapar ett event kan man inte redigera
    // det efteråt"): dokument-id:t på eventet som formuläret ändrar, null =
    // vanligt skapande. Samma modal och fält — Spara går till updateUserEvent
    // i stället för create. editingOriginalRef bär originalet (hostName,
    // coverImage, attendees …) så oförändrade fält inte tappas.
    const [editingEventId, setEditingEventId] = useState<string | null>(null);
    const editingOriginalRef = useRef<LinkEvent | null>(null);
    // Aktiva önskningar (egen 30 s-poll — blandas ALDRIG in i events-listan,
    // aggregaten eller "Nästa"-poolen). selectedWish = öppet önske-kort.
    const [wishes, setWishes] = useState<EventWish[]>([]);
    const [selectedWish, setSelectedWish] = useState<EventWish | null>(null);
    // Sessionens egna nyskapade önskningar (syns direkt, innan pollen hunnit
    // hämta dem — samma idé som myCreatedRef för event) respektive lokalt
    // uppfyllda/raderade (göms direkt, även om en redan startad poll hinner
    // svara med dem).
    const myWishesRef = useRef<EventWish[]>([]);
    const goneWishIdsRef = useRef<Set<string>>(new Set());

    // Gemensam nollställning av HELA skapa/önska-flödet — delas av Avbryt,
    // Escape och lyckad skapning så inget läge (t.ex. fulfillingWish) lever kvar.
    const resetCreateFlow = useCallback(() => {
        setCreationMode('idle');
        setPickedLocation(null);
        setNewEventTitle('');
        setNewEventTime('');
        setNewEventCategory('other');
        setNewEventPlace('');
        setNewEventPrice('');
        setNewEventDescription('');
        setNewEventImage(null);
        setNewEventImagePreview('');
        setNewEventRole('tip');
        setNewEventRepeats(false);
        setNewEventRepeatInterval(1);
        setNewEventRepeatTimes(null);
        setShowMoreDetails(false);
        setNewEventUrl('');
        setNewEventHost('');
        setNewEventPrivate(false);
        setNewEventInvited(new Set());
        setCreateKind('event');
        setFulfillingWish(null);
        setRepicking(false);
        setEditingEventId(null);
        editingOriginalRef.current = null;
    }, []);

    // UTKASTET (Josef 8/10, se utils/createDraft): att STÄNGA rutan utan att
    // skapa sparar det man skrivit — alla flikar delar samma fält, så texten
    // står kvar oavsett flik — och nästa öppning lägger tillbaka det. Bilden
    // (en File) kan inte ligga i sessionStorage och hålls här i minnet.
    const draftImageRef = useRef<{ file: File; preview: string } | null>(null);
    const closeCreateFlow = useCallback(() => {
        // Redigering och önske-förifyllning är inget eget utkast — de får
        // varken skriva över eller rensa ett sparat.
        if (creationMode === 'editing' && !editingEventId && !fulfillingWish) {
            saveCreateDraft({
                v: 1,
                kind: createKind,
                role: newEventRole,
                title: newEventTitle,
                time: newEventTime,
                category: newEventCategory,
                place: newEventPlace,
                price: newEventPrice,
                description: newEventDescription,
                url: newEventUrl,
                host: newEventHost,
                repeats: newEventRepeats,
                repeatInterval: newEventRepeatInterval,
                repeatTimes: newEventRepeatTimes,
                showMoreDetails,
            });
            draftImageRef.current = newEventImage ? { file: newEventImage, preview: newEventImagePreview } : null;
        }
        resetCreateFlow();
    }, [creationMode, editingEventId, fulfillingWish, createKind, newEventRole, newEventTitle, newEventTime, newEventCategory, newEventPlace, newEventPrice, newEventDescription, newEventUrl, newEventHost, newEventRepeats, newEventRepeatInterval, newEventRepeatTimes, showMoreDetails, newEventImage, newEventImagePreview, resetCreateFlow]);
    /** Efter lyckad skapning: utkastet har gjort sitt. */
    const discardCreateDraft = useCallback(() => {
        clearCreateDraft();
        draftImageRef.current = null;
    }, []);
    /** Lägg tillbaka ett sparat utkast i fälten (anropas när rutan öppnas).
     *  role tvingar fliken när öppningsknappen själv valt den. */
    const restoreCreateDraft = useCallback((role?: 'host' | 'tip') => {
        const d = loadCreateDraft();
        if (d) {
            setCreateKind(role ? 'event' : d.kind);
            setNewEventRole(role ?? d.role);
            setNewEventTitle(d.title);
            if (draftTimeStillValid(d.time, Date.now())) setNewEventTime(d.time);
            setNewEventCategory(d.category in EVENT_CATEGORIES ? d.category : 'other');
            setNewEventPlace(d.place);
            setNewEventPrice(d.price);
            setNewEventDescription(d.description);
            setNewEventUrl(d.url);
            setNewEventHost(d.host);
            setNewEventRepeats(d.repeats);
            setNewEventRepeatInterval(d.repeatInterval);
            setNewEventRepeatTimes(d.repeatTimes);
            setShowMoreDetails(d.showMoreDetails);
        }
        const img = draftImageRef.current;
        if (img) { setNewEventImage(img.file); setNewEventImagePreview(img.preview); }
    }, []);

    /**
     * Öppna skapa-/tipsa-formuläret på KARTANS MITT, med tiden förifylld till
     * nästa hela timme. Hit kommer man via bekräfta-knappen i slutet av
     * placeringsvarvet (plusset). Platsen går att flytta efteråt via
     * "Ändra plats" i formuläret.
     */
    const openCreateFormHere = useCallback(() => {
        const here = mapCenterRef.current;
        if (!here) return;
        setPickedLocation(here);
        // Förifyll nästa hela timme idag — lokal tid i datetime-local-format.
        const t = new Date(); t.setMinutes(0, 0, 0); t.setHours(t.getHours() + 1);
        const pad = (n: number) => String(n).padStart(2, '0');
        setNewEventTime(`${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(t.getDate())}T${pad(t.getHours())}:${pad(t.getMinutes())}`);
        // Ett sparat utkast tar över — utom när en djuplänk redan lagt in en
        // titel (?skapa=…), då gäller länkens.
        if (!newEventTitle) restoreCreateDraft();
        setCreationMode('editing');
    }, [newEventTitle, restoreCreateDraft]);

    /**
     * Öppna formuläret FÖRIFYLLT från ett befintligt eget event (kortets
     * Redigera-knapp). Ett tillfälle i en veckoserie redigerar SERIEN
     * (seriesId/basdokumentet); tiden förifylls från tillfället man tittar
     * på — sparas den flyttar seriens veckodag/klockslag med, precis som
     * skapa-formulärets text lovar.
     */
    const handleEditOwnEvent = useCallback((evt: LinkEvent) => {
        const docId = (evt.seriesId ?? evt.id).split('__')[0];
        editingOriginalRef.current = evt;
        setEditingEventId(docId);
        setCreateKind('event');
        setFulfillingWish(null);
        setRepicking(false);
        setNewEventRole(evt.isTip || !!evt.url ? 'tip' : 'host');
        setNewEventPrivate(!!evt.privat);
        setNewEventInvited(new Set(evt.invitedUids ?? []));
        setNewEventTitle(evt.title);
        // Dagsserie: formuläret visar HELA serien från första dagen, även om
        // man redigerar från dag 2. Annars krympte "3 dagar" till de dagar
        // som var kvar och första dagen föll bort vid Spara.
        const repeatDays = normalizeRepeatDays(evt.repeatDays);
        const t = (repeatDays !== null ? dailySeriesStart(evt) : null) ?? evt.time;
        const pad = (n: number) => String(n).padStart(2, '0');
        setNewEventTime(`${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(t.getDate())}T${pad(t.getHours())}:${pad(t.getMinutes())}`);
        setNewEventCategory((evt.category && evt.category in EVENT_CATEGORIES ? evt.category : 'other') as EventCategoryType);
        setNewEventPlace(evt.locationName || '');
        setNewEventPrice(evt.price ? String(evt.price) : '');
        setNewEventDescription(evt.description || '');
        setNewEventUrl(evt.url || '');
        setNewEventHost(evt.isTip || evt.url ? evt.hostName || '' : '');
        setNewEventRepeats(isSeriesEvent(evt));
        setNewEventRepeatInterval(repeatDays !== null ? 'daily' : evt.repeatIntervalWeeks === 2 ? 2 : 1);
        // Veckoserie: antalet gånger räknas från DET TILLFÄLLE man redigerar
        // (dess tid blir seriens nya start) fram till seriens slut, annars
        // förlängdes en begränsad serie varje gång den redigerades från ett
        // senare tillfälle. Dagsserie: hela antalet, tiden är ju första dagen.
        const serieSlut = seriesEndDate(evt);
        setNewEventRepeatTimes(repeatDays !== null
            ? repeatDays
            : serieSlut
            ? occurrencesLeftFrom(evt.time, serieSlut, evt.repeatIntervalWeeks)
            : null);
        // Befintlig bild visas som förhandsvisning ("behåll"). Krysset tömmer
        // den → bilden tas bort vid Spara; ny fil ersätter den.
        setNewEventImage(null);
        setNewEventImagePreview(evt.coverImage || '');
        setPickedLocation({ lat: evt.lat, lng: evt.lng });
        setCreationMode('editing');
    }, []);

    // Escape stänger skapa event-modalen (samma städning som Avbryt-knappen) —
    // standardbeteende för dialoger, viktigt för tangentbordsanvändare. Mitt i
    // ett "Ändra plats"-varv backar Escape bara till formuläret.
    useEffect(() => {
        if (creationMode === 'idle') return;
        const onKey = (e: KeyboardEvent) => {
            if (e.key !== 'Escape') return;
            if (repicking) { setRepicking(false); return; }
            // Platsvalet före formuläret: inget är skrivet än som inte redan
            // låg i fälten, closeCreateFlow sparar bara utkast i editing.
            closeCreateFlow();
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [creationMode, repicking, closeCreateFlow]);

    // Inloggning i modal — man lämnar aldrig kartan. reason visas i modalen.
    const { user, loading: authLoading, ensureTipIdentity } = useAuth();
    const [authModal, setAuthModal] = useState<{ open: boolean; reason?: string }>({ open: false });
    const openLogin = useCallback((reason?: string) => setAuthModal({ open: true, reason }), []);

    // True när funktions-väskan (uppe till vänster i V2Map) är utfälld.
    // Bara SETTERN används numera: värdet läste skylt-gaten, som är borta.
    // Rapporten från V2Map behålls så en återupplivad skylt-gate har den kvar.
    const [, setFuncBagOpen] = useState(false);
    // True när multi-event-listan är öppen (klick på en bricka med flera event).
    // Vägskyltarna göms då — de svävar fritt över kartan och skulle annars
    // hamna ovanpå listan.
    // VÄLJARLÄGET för multibrickor (Josef 31/8 — ersätter multi-event-listan
    // som svävade över kartan): kartan skickar upp gruppen vid klick på en
    // bricka med flera event, och EVENTKORTETS innehåll byts ut mot en
    // väljarlista tills man valt. Nollas vid valet (handlePickFromGroup) och
    // av effekten nedan så fort valet lämnar gruppen (kort stängt, Nästa,
    // svep, sökhopp …).
    const [groupChoice, setGroupChoice] = useState<LinkEvent[] | null>(null);
    // GRUPPEN MAN KOM IFRÅN (Josef 1/9): efter ett val i väljarlistan minns vi
    // gruppen så kortet kan erbjuda ETT STEG TILLBAKA till listan. Skiljd från
    // groupChoice — det är väljarLÄGET (listan visas), det här är bara
    // historiken bakom det öppna eventet. Nollas så fort man lämnar gruppen
    // (Nästa/svep/sök/dagbyte/stängt kort), se effekten nedan.
    const [groupReturn, setGroupReturn] = useState<LinkEvent[] | null>(null);
    // Live-speglar så handlers med tomma deps läser FÄRSKA värden. (setState
    // inuti en updater vore en sidoeffekt — StrictMode dubbelkör updaters.)
    const groupChoiceRef = useRef<LinkEvent[] | null>(null);
    groupChoiceRef.current = groupChoice;
    const groupReturnRef = useRef<LinkEvent[] | null>(null);
    groupReturnRef.current = groupReturn;
    // Väljarlista man LÄMNADE UTAN VAL (Josef 1/9): trycker man Nästa medan
    // listan visas (inget val gjort) och sedan backar till representanten ska
    // LISTAN visas igen — inte representantens kort, som om valet redan vore
    // gjort. Stashas i medlemskaps-effekten nedan när valet lämnar gruppen,
    // återställs när valet landar på rep:en igen. Refs — ingen render behövs
    // förrän själva återställningen.
    const groupRepRef = useRef<string | null>(null);
    const unpickedGroupRef = useRef<{ repId: string; group: LinkEvent[] } | null>(null);
    // (Emoji-raden under stadsrutan (CategoryMix) är BORTTAGEN 10/8 — dess jobb
    // görs nu av kategorikolumnen till höger, som står öppen och visar antal
    // per kategori i vyn. mixPick/highlightEmoji-kopplingen försvann med den.)
    // "Tryck för att växla"-skylten över dagväljaren: PER BESÖK, inte per enhet
    // (Josef 1/9, ersätter localStorage-varianten från samma dag — "den ska ju
    // ALLTID synas ovanför när man kommer till den kartan"). Varje sidladdning
    // börjar alltså med skylten uppe; första klicket på någon av väljarens
    // knappar släcker den för resten av besöket. Med localStorage försvann den
    // för gott efter ett enda klick, vilket i praktiken gjorde att den aldrig
    // syntes igen för någon som testat kartan en gång.
    // Ingen localStorage → inget null-läge och ingen hydreringsblink.
    const [toggleHintDone, setToggleHintDone] = useState(false);
    const markToggleHintDone = useCallback(() => setToggleHintDone(true), []);
    // ("Gå till stadssidan"-tipset under stadsplattan, #268, är RIVET sedan
    // 1/12 (#317) - se plattan.)

    // Onboarding-rutan. Startar STÄNGD i servern/HTML:n.
    const [welcomeOpen, setWelcomeOpen] = useState(false);
    // Utloggade möts av den EN gång per webbläsare (24/12), inloggade aldrig. Vi väntar in
    // auth-svaret innan vi öppnar — annars blinkar rutan förbi för inloggade
    // medan sessionen återställs. Om VADKUL i
    // profilen och inloggningsrutan öppnar den igen.
    //
    // welcomeDone = grinden framför LANDNINGSPULSEN (dag→vecka-blinken): den
    // får inte gå av bakom modalen, för då missar man den. Öppnas när rutan
    // KLICKATS NER — eller direkt för inloggade, som aldrig får rutan.
    // Gata inte pulsen på welcomeOpen direkt: i commiten där authLoading
    // flippar körs den här effekten och puls-effekten i SAMMA pass, och pulsen
    // läser då fortfarande welcomeOpen=false.
    // (T.o.m. 31/8 höll den här grinden även tillbaka KAMERANS landning, så
    // intro-resan hann visa hela landet. Intro-kameran är borttagen — kameran
    // landar numera i din stad så tidigt som möjligt, även bakom rutan.)
    const [welcomeDone, setWelcomeDone] = useState(false);
    // STARTSTADSVÄLJAREN (ägarbeslut 8/10, förebild happymap.se): steg efter
    // välkomstrutan - välj stad (+ ev. kategorier) eller hoppa över och
    // hamna där man är. Visas EN gång per enhet/konto (utils/startChoice);
    // ändras sedan via profilpanelen / inloggningsrutan. withCategories =
    // onboardingen (två steg); från profilen byter man bara stad.
    // fromWelcome = väljaren tar över direkt efter välkomstskärmen: duken
    // står redan framme och tonar inte in en gång till (#268).
    const [startPicker, setStartPicker] = useState<{ withCategories: boolean; fromWelcome?: boolean } | null>(null);
    // Det aktiva valet, för väljarens markering och profilraden. Kameran
    // läser lagringen direkt (readChosenCity/readStartCity) så den aldrig
    // väntar på en omrendering.
    const [chosenStart, setChosenStart] = useState<CityPoint | null>(null);
    // Har väljaren besvarats på enheten? Då visar välkomstrutan i stället en
    // "Kartan startar i … · Byt"-rad (ingen automatisk fråga efter rutan).
    const [startPickerDone, setStartPickerDone] = useState(false);
    useEffect(() => { setChosenStart(readChosenCity()); setStartPickerDone(readStartPickerDone()); }, []);
    // Sant när besöket kom via en djuplänk (?plats=/?event=/?arrangor=) -
    // då har man redan valt vart man ska, och väljaren får inte dyka upp.
    const deepLinkVisitRef = useRef(false);
    // (STEG 2 i onboardingen — actionrutan med tipsa/önska/skapa — är borttagen
    // 26/8: för många popups. Plusset uppe till vänster är enda vägen in.)
    // Kromet (navbar, kategorikolumn, stadsruta …) ligger nere BARA under
    // välkomstrutan.
    const chromeHidden = welcomeOpen;
    // Sidans eget krom (profil, filterknapp, stadsplatta, dagväljare) ligger
    // nere även under stadsväljaren (#268): den har ingen ruta längre, så
    // kromet lyste igenom bakom karusellen och knapparna. Kartan får
    // fortfarande bara chromeHidden - dess sakta inzoomning hör till
    // välkomstskärmen, inte till ett stadsbyte från profilen.
    const uiHidden = chromeHidden || !!startPicker;
    // SIDOPANELEN (18/10, utils/sidePanel): på bred skärm dockar eventkortet
    // kant i kant längs vänsterkanten i full höjd. Kartkromet som annars
    // hamnat under panelen - profilen, stadsplattan, dagväljaren - flyttar
    // in i den fria kartytan till höger (Josef: "flytta profilikonen till
    // höger om eventfönstret"). Samma villkor som EventCards sideNav -
    // chromeLeft räknas under sökarkets state längre ner.
    const sidePanelMode = useSidePanelMode();
    const welcomeAutoShownRef = useRef(false);
    useEffect(() => {
        if (authLoading || welcomeAutoShownRef.current) return;
        welcomeAutoShownRef.current = true;
        if (user) { setWelcomeDone(true); return; }
        // DJUPLÄNK (?event=) HOPPAR ÖVER RUTAN (Josef 1/9). River 29/8-beslutet
        // att kortet skulle läggas i HELSKÄRM ÖVER välkomstrutan: klickar man
        // ett event på en stadssida har man redan valt vad man vill se, och en
        // presentation av sajten står bara i vägen.
        // URL:en läses DIREKT här — deepLinkedRef sätts först när eventlistan
        // laddats, alltså långt efter att det här beslutet måste fattas.
        // welcomeDone (inte bara "visa inte") så landningspulsens grind öppnas;
        // annars väntar dag/vecka-blinken för evigt på en ruta som aldrig kom.
        try {
            // ?arrangor= likaså (29/9): man kommer från arrangörssidans
            // "Se på kartan" - valet är gjort, rutan skulle skymma filtret.
            const q = new URLSearchParams(window.location.search);
            if (q.has('event') || q.has('arrangor')) {
                setWelcomeDone(true);
                return;
            }
        } catch { /* ingen läsbar URL — visa rutan som vanligt */ }
        // EN GÅNG per webbläsare (ägarbeslut 24/12, utils/welcomeGate).
        if (!readShouldAutoShowWelcome()) {
            setWelcomeDone(true);
            return;
        }
        markWelcomeSeen();
        setWelcomeOpen(true);
    }, [authLoading, user]);

    // Zoom-knappen i Nästa-pillen bumpar denna → V2Map zoomar in på det valda
    // eventet (klicket gör samtidigt "Nästa" i EventCard, så man landar inzoomad
    // på nästa event).
    const [zoomToEventTrigger, setZoomToEventTrigger] = useState(0);
    // Karta i listans utfällning (#430): kartan centrerar eventet när det
    // blivit valt (V2Map showOnMap), även efter ett dagbyte.
    const [showOnMapReq, setShowOnMapReq] = useState<ShowOnMapRequest | null>(null);
    // Zooma ut-knappen i Nästa-pillen — bumpar denna trigger.
    const [zoomOutTrigger, setZoomOutTrigger] = useState(0);

    // ── Stads-bildspelet ──────────────────────────────────────────────────────
    // Kör automatiskt vid sidladdning tills användaren interagerar med kartan.
    // tourCityIndexRef = vilken stad vi står på (index i TOUR_CITIES).
    // cityTourTarget = skickas ner till V2Map som hopp-instruktion; ny nyckel per stad.
    // tourPlaying = false när användaren stoppat bildspelet genom att röra kartan.
    // Inaktivt om djuplänken ?plats= används — användaren har redan valt stad.
    //
    // BLINKET: så fort vi landat i en stad växlar vyn fram och tillbaka mellan
    // VALD DAG (dayRangeDays 1) och HELA VECKAN (7). Veckans event blinkar
    // alltså till med jämna mellanrum — man ser direkt att staden har mer på
    // gång än bara idag, utan att dagens brickor drunknar i en vecka på en gång.
    // Klick på en bricka avgör vilken vy man landar i (se handleSelectEventFromMap).
    // Startar alltid false så serverns HTML och första klient-renderingen är
    // identiska (annars hydration-mismatch på navbarens play-knapp).
    // Auto-starten nedan läser ?plats= och slår på bildspelet direkt vid mount.
    const [tourPlaying, setTourPlaying] = useState(false);
    // Vilken stad vi står på just nu. Ren ref — inget i JSX:en läser den, så
    // den behöver inte trigga omrendering (och kartan skulle rita om i onödan).
    const tourCityIndexRef = useRef(0);
    const [cityTourTarget, setCityTourTarget] = useState<{ lat: number; lng: number; zoom: number; key: number; cityName: string } | null>(null);
    const tourKeyRef = useRef(0); // unik nyckel per hopp-anrop
    // Landningskvittot från V2Map (onCityLandingDone): nyckeln för det stads-
    // hopp vars övergångsöverlägg tonat bort HELT. Jämförs mot
    // cityTourTarget.key — landningspulsen ska vänta in just DEN stadens
    // landning, inte nöja sig med ett gammalt hopps kvitto.
    const [landedTourKey, setLandedTourKey] = useState<number | null>(null);
    const handleCityLandingDone = useCallback((key: number) => setLandedTourKey(key), []);
    // Läses av effekter som inte ska störa (eller störas av) bildspelet.
    const tourPlayingRef = useRef(tourPlaying);
    tourPlayingRef.current = tourPlaying;
    // (signsOn-staten låg här: skyltarna var avstängda tills man tryckte på
    // skylt-knappen. Knappen är borttagen 14/8 och skyltarna därmed släckta —
    // se signpostsHidden längre ner.)
    // (Tidsstämpeln för "när bildspelet stoppades" är borta 9/8: den fanns bara
    // för att låta ett klick precis efter stoppet räkna om dag/vecka-valet, och
    // nu fryser vyn i stället på den fas som visas.)
    // (GPS-spegeln som låg här är borttagen 10/8: play startar numera i staden
    // närmast KARTMITTEN, inte närmast telefonen. GPS-positionen används bara
    // av auto-starten, som läser userPos-state:en direkt.)

    /** Flyg till en punkt och sätt om reveal-ankaret (nyckeln måste ändras —
     *  utan nytt hopp tänds inga brickor, bara nål-prickar). Zoomen är
     *  stadsnivån om inget annat sägs — Sverige-översikten (16/9) skickar
     *  sin egen, räknad ur viewporten. */
    const flyToPoint = useCallback((lat: number, lng: number, label: string, zoom: number = TOUR_ZOOM) => {
        tourKeyRef.current += 1;
        setCityTourTarget({ lat, lng, zoom, key: tourKeyRef.current, cityName: label });
    }, []);

    const flyToCity = useCallback((index: number) => {
        const city = TOUR_CITIES[index];
        flyToPoint(city.lat, city.lng, city.name);
    }, [flyToPoint]);

    // Auto-start: slå på bildspelet vid mount. VAR rundan börjar avgörs av
    // effekten längre ner (den behöver userPos, som deklareras senare i filen):
    // vi börjar DÄR ANVÄNDAREN ÄR (Josef 9/8) i stället för alltid Stockholm.
    // Inaktivt om djuplänken ?plats= används — användaren har redan valt stad.
    // tourAutoStartedRef = rundan har fått sin startpunkt (en gång per besök).
    const tourAutoStartedRef = useRef(false);
    // Sant när rundan startade UTAN att vi visste var användaren var (platsrutan
    // stod fortfarande uppe när väntetiden gick ut). Då är startstaden en
    // gissning — kommer positionen in senare flyttar vi dit på riktigt.
    const tourStartedBlindRef = useRef(false);
    // Sant när man valt "där jag är" innan positionen var känd. Till skillnad
    // från blindflaggan gäller den även om man hunnit röra kartan: det är ett
    // eget val, så vi flyger hem när positionen landar (efterhämtningen).
    const pendingHereRef = useRef(false);
    // Sant när vi väntat klart på platstjänsten — då startar vi ändå.
    const [tourGpsWaitOver, setTourGpsWaitOver] = useState(false);
    useEffect(() => {
        // Gäller även ?event= (stadssidornas eventklick + delade länkar):
        // användaren har redan valt vart hen ska, och auto-landningen ryckte
        // annars bort vyn till hemstaden när välkomstrutan stängdes — eventet
        // man just öppnat "försvann". Djuplänks-effekten landar i stället
        // kameran vid eventet när det hittats.
        const params = new URLSearchParams(window.location.search);
        if (params.has('plats') || params.has('event') || params.has('arrangor')) {
            tourAutoStartedRef.current = true;
            deepLinkVisitRef.current = true;
            return;
        }
        setTourPlaying(true);
        const t = setTimeout(() => setTourGpsWaitOver(true), TOUR_GPS_WAIT_MS);
        return () => clearTimeout(t);
    }, []);

    // LANDNINGSPULSEN. KAMERAN FLYTTAR SIG INTE AV SIG SJÄLV: vi stannar i
    // staden vi landat i. Vidare går man via vägskyltarna på kartan — annars
    // rycktes man iväg mitt i att man tittade.
    //
    // När vi landat visas HELA VECKAN en gång, sedan tillbaka till dagen man
    // stod på. Sen står vyn still (Josef 9/8). Det gamla blinket pulsade var
    // annan sekund i all evighet, och priset var högt: det skrev dayRangeDays
    // på en timer, så varenda annan funktion fick försvara sig mot ett värde
    // som byttes under fötterna på den (dagchipen, kategorichipsen, ?dagar=,
    // zoom-vakten, "vilken fas stannade jag i"). Budskapet — "det finns mer i
    // veckan än idag" — är EN mening, och stadsrutan säger det redan
    // stillastående med båda talen samtidigt. Pulsen är bara knuffen som får
    // en att titta på den.
    //
    // tourCycleNonce startar om pulsen när man klickat sig vidare via en skylt
    // eller tryckt play.
    const [tourCycleNonce, setTourCycleNonce] = useState(0);
    // Sant när användaren själv valt period i stadsrutan. Då ska pulsen hålla
    // sig borta — annars hade den kastat tillbaka valet ett par sekunder senare.
    // Nollas vid varje ny stad (se startCityPulse).
    const [pulseSuppressed, setPulseSuppressed] = useState(false);
    // Är veckoläget upplåst (zoom-gate)? Speglas i en ref eftersom
    // handleToggleTourRange nedan behöver den, medan själva värdet räknas ut
    // långt senare i filen (det beror på mapZoom).
    const weekUnlockedRef = useRef(false);
    // STEG 1 — BEREDSKAPSVAKTEN (Josef 30/8, andra varvet: "det är först när
    // markörerna är helt klara den ska växla — inte tidigare"). Pulsen armeras
    // för stadens nonce först när HELA kedjan är avklarad samtidigt:
    //   1. välkomstrutan nedklickad (welcomeDone),
    //   2. stadshoppet framme och övergångsöverlägget borttonat (landedTourKey
    //      === cityTourTarget.key — kvittot från V2Map:s onCityLandingDone),
    //   3. dagens markörer FÄRDIGMÅLADE (eventsSettled && mapPainted — exakt
    //      samma "kartan är färdig"-mått som tom-prompten använder).
    // Armeringen är en EGEN effekt med egen state i stället för villkor i
    // puls-stegen nedan, och det är ingen stilfråga: villkoren kan röra sig
    // efter armeringen (mapPainted kan återöppnas av hang-guard-vägen,
    // cityTourTarget byts av nästa hopp) — som deps i timer-effekterna hade
    // varje sådan rörelse rivit en pågående timer mitt i pulsen och kunnat
    // lämna kartan fast i veckovyn. Armerad nonce sätts till samma värde vid
    // varje senare omkörning (no-op) och backas aldrig — per stad armeras
    // exakt en gång.
    const [pulseArmedNonce, setPulseArmedNonce] = useState(-1);
    useEffect(() => {
        if (!tourPlaying || pulseSuppressed) return;
        if (!welcomeDone || startPicker || !eventsSettledHere || !mapPainted) return;
        if (!cityTourTarget || landedTourKey !== cityTourTarget.key) return;
        setPulseArmedNonce(n => (n === tourCycleNonce ? n : tourCycleNonce));
    }, [tourPlaying, pulseSuppressed, welcomeDone, startPicker, eventsSettledHere, mapPainted, cityTourTarget, landedTourKey, tourCycleNonce]);

    // Målat-kvittot från V2Map (onPaintRoundDone): bumpas varje gång en
    // push-runda faktiskt målats klart på skärmen. Ref-spegeln låter timers
    // läsa av "nuläget" utan att bli deps.
    const [paintRoundNonce, setPaintRoundNonce] = useState(0);
    const paintRoundNonceRef = useRef(0);
    paintRoundNonceRef.current = paintRoundNonce;
    const handlePaintRoundDone = useCallback(() => setPaintRoundNonce(n => n + 1), []);

    // STEG 2 — VISNINGEN. Kör bara när steg 1 armerat den nuvarande stadens
    // nonce; ett nytt stadshopp bumpar noncen och pulsen väntar då tyst på
    // nästa armering. Andhämtningen: dagsvyn får stå färdig en stund innan
    // veckan visas — växlar den i samma ögonblick som sista markören målats
    // läses den som ett fel, inte som en hint. Själva växlingen bokför
    // paintRoundNonce-nuläget: nästa kvitto EFTER den tillhör veckopushen.
    const pulseBackRef = useRef(1);
    const [weekShown, setWeekShown] = useState<{ nonce: number; paintBase: number } | null>(null);
    useEffect(() => {
        if (!tourPlaying || pulseSuppressed) return;
        if (pulseArmedNonce !== tourCycleNonce) return;
        // Står man redan på veckan finns inget att visa — och vi ska definitivt
        // inte kasta ner en till dagsvyn (man behåller den fas man valt).
        const back = dayRangeDaysRef.current;
        if (back >= WEEK_RANGE_MIN_DAYS) return;
        const show = setTimeout(() => {
            pulseBackRef.current = back;
            setWeekShown({ nonce: tourCycleNonce, paintBase: paintRoundNonceRef.current });
            setDayRangeDays(7);
        }, TOUR_PULSE_DELAY_MS);
        // Avbryter man (rör kartan, eller väljer period själv) rivs timern →
        // man blir kvar i exakt den fas som visades i det ögonblicket.
        return () => clearTimeout(show);
    }, [tourPlaying, tourCycleNonce, pulseSuppressed, pulseArmedNonce]);

    // STEG 3 — HÅLL OCH GÅ TILLBAKA. Veckan är pushad; kartan bakar + målar
    // den i bakgrunden medan dagens markörer står kvar. Först när målat-
    // kvittot kommit (veckans markörer PÅ skärmen) börjar hålltiden räknas —
    // fram till dess löper bara säkerhetsnätet. weekPulsePainted är en boolean
    // med flit: den flippar false→true EN gång, så senare kvitton (poll,
    // cards-merge) inte startar om hålltimern och förlänger veckovisningen.
    const weekPulsePainted = weekShown != null && paintRoundNonce > weekShown.paintBase;

    // STEG 4 — VISNINGSRUNDAN (Josef 10/9): 1 s efter att veckan visats
    // "hovras" skapa-knappen (lite större + etiketten) i 4 s — så man ser vad
    // den gör utan att leta. (🔥-steget som gick först revs 24/9 med 🔥-
    // knappen; filtret bor numera i sökpanelens kategorirad.) EN gång
    // per sidladdning, och bara efter en veckoblink som fick gå klart (rör man
    // kartan mitt i pulsen rivs den och rundan uteblir).
    // Tredje steget ('toggle', Josef 10/9): 1 s efter skapa-knappen blir
    // "Tryck för att växla" lite större och det EJ valda segmentet ("Hela
    // veckan") står i sitt hover-läge, också 4 s.
    // Fjärde och sista ('city'): 1 s senare står stadsknappen överst i sitt
    // hover-läge i 4 s. (Pillen "Gå till stadssidan" under, 15/9, är RIVEN
    // 1/12, #317 - steget är en ren effekt igen.)
    const [tourHint, setTourHint] = useState<'create' | 'toggle' | 'city' | null>(null);
    const tourHintPlayedRef = useRef(false);
    const tourHintTimersRef = useRef<ReturnType<typeof setTimeout>[]>([]);
    const playTourHints = useCallback(() => {
        if (tourHintPlayedRef.current) return;
        tourHintPlayedRef.current = true;
        tourHintTimersRef.current = [
            // 4 s per text (Josef 10/9: 2 s var för kort), 1 s paus emellan.
            setTimeout(() => setTourHint('create'), 1000),
            setTimeout(() => setTourHint(null), 5000),
            setTimeout(() => setTourHint('toggle'), 6000),
            setTimeout(() => setTourHint(null), 10000),
            setTimeout(() => setTourHint('city'), 11000),
            setTimeout(() => setTourHint(null), 15000),
        ];
    }, []);
    useEffect(() => () => tourHintTimersRef.current.forEach(clearTimeout), []);

    useEffect(() => {
        if (!tourPlaying || pulseSuppressed) return;
        if (!weekShown || weekShown.nonce !== tourCycleNonce) return;
        const hide = setTimeout(() => {
            setWeekShown(null);
            setDayRangeDays(pulseBackRef.current);
            playTourHints();
        }, weekPulsePainted ? TOUR_PULSE_HOLD_MS : TOUR_PULSE_PAINT_FALLBACK_MS);
        return () => clearTimeout(hide);
    }, [tourPlaying, tourCycleNonce, pulseSuppressed, weekShown, weekPulsePainted, playTourHints]);

    /** Ny stad → kör pulsen igen, och glöm ett tidigare eget periodval. */
    const startCityPulse = useCallback(() => {
        setPulseSuppressed(false);
        setTourCycleNonce(n => n + 1);
    }, []);

    /**
     * Klick på stadsrutan under bildspelet: växla mellan vald dag och hela
     * veckan (Josef 10/8) — man ska kunna byta period utan att lämna bildspelet.
     *
     * Stoppar därför INTE bildspelet, till skillnad från dagväljaren och det
     * bara kartklicket: rutan renderas bara medan bildspelet rullar, så ett
     * stopp hade fått knappen att försvinna i samma sekund som man tryckte på
     * den. Däremot tystas landningspulsen — ett eget val ska inte kastas om
     * ett par sekunder senare.
     *
     * Veckoläget är zoom-gatat (utzoomad vecka = tusentals brickor): är det
     * låst zoomar klicket i stället IN kartan till veckotröskeln åt en (Josef
     * 31/8 — t.o.m. 30/8 var klicket dött) och växlingen till veckan fullföljs
     * först när upplåsningen kvitterats via weekUnlocked (effekten där nere).
     * Att slå om direkt hade studsat: zoom-vakten normaliserar veckan tillbaka
     * till dag så länge zoomen ligger under tröskeln.
     */
    // Bump → V2Map easeTo:ar in till veckotröskeln kring samma center;
    // ref-flaggan säger att veckoväxlingen ska fullföljas när zoomen är framme.
    // Kort livstid (timeouten nedan) så en avbruten inzoomning — egen gest
    // mitt i — inte växlar period långt senare när man råkar zooma in själv.
    const [weekZoomInTrigger, setWeekZoomInTrigger] = useState(0);
    const pendingWeekZoomRef = useRef(false);
    const handleToggleTourRange = useCallback(() => {
        const toWeek = dayRangeDaysRef.current < WEEK_RANGE_MIN_DAYS;
        setPulseSuppressed(true);
        if (toWeek && !weekUnlockedRef.current) {
            pendingWeekZoomRef.current = true;
            setWeekZoomInTrigger(n => n + 1);
            window.setTimeout(() => { pendingWeekZoomRef.current = false; }, 2500);
            return;
        }
        startTransition(() => setDayRangeDays(toWeek ? 7 : 1));
    }, []);

    /**
     * Pilarna vid stadsnamnet: stega en dag fram/tillbaka UTAN att lämna
     * bildspelet (Josef 10/8) — man ska kunna planera framåt i staden man står
     * i, inte tvingas stoppa rundan och leta upp dagväljaren. Dagväljaren i
     * navbaren göms ju medan bildspelet kör.
     *
     * Perioden behålls, och steget är EN DAG i båda lägena: står man på hela
     * veckan flyttas veckofönstret en dag, det hoppar inte till nästa måndag.
     * (Måndagshoppet byggdes och revs 31/8 — ägaren: "vi skippar det med att
     * när man är nere på vecka att man hoppar till nästa måndag. Gör bara att
     * man hoppar en dag åt gången." Med det gick utils/weekStep.ts.)
     * Bakåt bottnar på idag — vi visar inte passerade dygn.
     * Som stadsrutans egen växel tystar den landningspulsen (ett eget val ska
     * inte kastas om ett par sekunder senare) och stoppar INTE bildspelet.
     */
    // (Vecko-hinten vid dagsteg — ⇄-snurr + halv guld på båda periodraderna —
    // byggdes och REVS SAMMA DAG 30/8, Josef: "såg bara skumt ut". Dagsteget
    // ska inte blinka något alls.)
    // Vilket event dagbytet ska landa PÅ: kortets Bakåt/Nästa över ett dagbyte
    // (Josef 2/9) skickar med id:t; konsumeras av dagbytes-effekten (efter
    // inTourView). null = närmast kartans mitt bland eventen i bild.
    const daySwitchSelectIdRef = useRef<string | null>(null);
    const handleTourDayStep = useCallback((delta: number, selectEventId?: string) => {
        daySwitchSelectIdRef.current = selectEventId ?? null;
        setPulseSuppressed(true);
        // Dag och vecka står kvar, men stadssidans länkperiod (?dagar=31)
        // blir en dag vid första egna steget - en period visar aldrig väder
        // i plattan (#390, utils/dayStepRange).
        startTransition(() => {
            setDayOffset(o => Math.max(0, o + delta));
            setDayRangeDays(rangeAfterDayStep);
        });
    }, []);

    // Kalenderknappen på stadsrutan (Josef 10/8; alltid-synlig 18/8): sitter
    // ALLTID uppe vid stadsnamnets rad — den byter inte längre plats med
    // bakåtpilen — och öppnar MÅNADSKALENDERN direkt. De gamla snabbvalen
    // (Idag/Imorgon/veckodagarna i navbarens dagväljare) är borta;
    // specifika datum väljer man här.
    // Precis som dagpilarna stoppar valet inte skyltläget, det tystar bara
    // landningspulsen.
    // TRYCKYTAN ÄR SJÄLVA DATE-FÄLTET (Josef 21/8): det ligger osynligt
    // OVANPÅ ikonen i stället för under en knapp. iOS öppnar bara
    // månadskalendern från en äkta tapp på fältet — showPicker() saknas/failar
    // tyst där, och programmatiska focus()/click() öppnar aldrig pickern, så
    // knapp-varianten gav en död kalenderknapp på iPhone. På desktop räcker
    // inte klicket på fältet (det bara fokuserar), därför showPicker() i
    // fältets egen onClick.
    const calendarInputRef = useRef<HTMLInputElement>(null);
    // TOGGLE (Josef 21/8): ett tryck på kalenderknappen när pickern är UPPE
    // ska STÄNGA den, inte öppna om den. Native-pickern har inget "är
    // öppen?"-API och inget stängningsevent — vi bokför själva med
    // calendarPickerOpen: sätts av klicket som öppnar, nollas av fältets
    // blur (iOS-popovern blurrar fältet när den avvisas; på desktop blurrar
    // utanförklicket som stänger popupen). MEDAN pickern är öppen stängs
    // date-fältets pointer-events av och ikonen tar över tryckytan som
    // STÄNG-knapp (blur fäller popovern) — annars träffar avvisnings-tappen
    // själva fältet och iOS öppnar pickern på nytt i samma tryck.
    const [calendarPickerOpen, setCalendarPickerOpen] = useState(false);
    const openMonthCalendar = useCallback(() => {
        const el = calendarInputRef.current;
        // focus FÖRST: showPicker() fokuserar INTE fältet (desktop), och utan
        // fokus är blur() i pick-/stängvägarna en no-op → guldet fastnade PÅ
        // efter ett datumval och nästa klick bara släckte det (Josef 21/8).
        // Med fokus släcker även ett klick utanför via blur-eventet.
        el?.focus({ preventScroll: true });
        // Ofarligt no-op där showPicker saknas eller kalendern redan öppnas
        // nativt av tappen (iOS).
        try { el?.showPicker(); } catch { /* nativt beteende räcker */ }
        setCalendarPickerOpen(true);
        // Kalenderklicket hoppar samtidigt HEM TILL IDAG (Josef 21/8) —
        // snabbaste vägen tillbaka, och pickern som öppnas står då på dagens
        // datum. Vill man till ett annat datum väljer man det direkt i den.
        setPulseSuppressed(true);
        startTransition(() => {
            setDayOffset(0);
            setDayRangeDays(1);
        });
    }, []);
    const closeMonthCalendar = useCallback(() => {
        // blur stänger iOS-popovern; på desktop är popupen redan stängd av
        // utanförklicket och blur är ofarligt. Nolla ALLTID bokföringen här —
        // blur-EVENTET uteblir om fältet inte längre är fokuserat (t.ex.
        // Esc-stängd popup), och då satt knappen annars fast i "öppen"
        // (fältet pointer-events-none) och blev död för alltid.
        calendarInputRef.current?.blur();
        setCalendarPickerOpen(false);
    }, []);
    // (Drag-flytten av stadsrutan (26/8) är RIVEN 31/8 — dag/vecka-väljaren
    // bor nu FAST i botten av skärmen och stadsnamnet står kvar överst, så
    // det finns inget kvar att dra. localStorage-nyckeln vadkul_stadsruta_dy
    // ligger kvar oanvänd hos gamla besökare — ofarligt.)
    // Fältets värde FÖLJER vald dag (controlled). Med gamla defaultValue stod
    // kalendern kvar på "idag" fast man pilat fram — och ett tapp på dagens
    // datum gav då ingen change-händelse alls (samma värde), så det gick inte
    // att hoppa hem till idag utan att studsa via en annan dag först.
    const calendarValue = useMemo(() => {
        const d = new Date();
        d.setDate(d.getDate() + dayOffset);
        return toInputDate(d);
    }, [dayOffset]);
    // Kalenderfältet finns bara på idag-läget (dayOffset 0) sedan knappen blev
    // nollställare vid dagbyte (31/8). Byts dagen medan pickern är öppen
    // AVMONTERAS fältet — dess blur-event uteblir då, så öppet-bokföringen
    // nollas här i stället (annars lyser knappen "öppen" när man är tillbaka).
    useEffect(() => {
        if (dayOffset > 0) setCalendarPickerOpen(false);
    }, [dayOffset]);
    const handleCalendarPick = useCallback((value: string) => {
        if (!value) return;
        const picked = new Date(`${value}T00:00:00`);
        if (Number.isNaN(picked.getTime())) return;
        const startOfToday = new Date();
        startOfToday.setHours(0, 0, 0, 0);
        const offset = Math.round((picked.getTime() - startOfToday.getTime()) / 86_400_000);
        if (offset < 0) return; // passerade dygn visas inte — pickern står kvar så man kan välja om
        // Valt datum = klart: fäll pickern (iOS-popovern blir annars stående
        // över kartan man just hoppat i) och släck guldet DIREKT — blur-
        // eventet uteblir om fältet inte var fokuserat, och då lyste knappen
        // kvar som "öppen" fast pickern stängts (Josef 21/8).
        calendarInputRef.current?.blur();
        setCalendarPickerOpen(false);
        setPulseSuppressed(true);
        startTransition(() => {
            setDayOffset(offset);
            setDayRangeDays(1);
            // Ett valt datum i arrangörsläget = den dagen, inte Alla.
            setOrganizerAll(false);
        });
    }, []);

    // Stopp-callback från V2Map: användaren drog/klickade → pausa bildspelet.
    // Blinket slutar där det står — dayRangeDays rörs INTE här, så den fas man
    // ser i stoppögonblicket är den man blir kvar i.
    // (Sverige-tipset, som räknade "har man tagit i kartan", är RIVET 30/9.)
    const handleMapUserInteraction = useCallback(() => {
        // Har man tagit i kartan är vyn ens egen — en sen platsuppgift får inte
        // rycka iväg kameran efteråt.
        tourStartedBlindRef.current = false;
        if (!tourPlayingRef.current) return;
        setTourPlaying(false);
    }, []);

    // (handleToggleSigns låg här — skylt-knappens av/på plus hoppet till
    // närmsta ort. Knappen är borttagen 14/8, se signpostsHidden.)

    // Vägskyltarna på kartan (CitySignposts) — ersätter den gamla "Nästa
    // stad"-knappen (Josef 9/8). I stället för att bli slängd till nästa stad i
    // en rutt man inte ser väljer man själv väderstreck, som vid en vägkorsning.
    // Hoppet fungerar likadant som bildspelets egna stadsbyte: ny dag-vy, ny
    // stad i rundan, och klockan nollställd så staden får sin fulla tid.
    // Bildspelet startar/fortsätter alltid efter ett skylt-hopp — skylten ÄR
    // "vidare"-knappen nu.
    const handlePickSignpostCity = useCallback((city: { lat: number; lng: number; name: string }, index: number) => {
        tourAutoStartedRef.current = true;   // auto-starten ska inte flyga om
        tourStartedBlindRef.current = false; // eget val — ingen efterhämtning
        // Vyn följer med till nästa stad: står man på hela veckan när man
        // klickar skylten ska veckan gälla där också (Josef 9/8).
        tourCityIndexRef.current = index;
        flyToPoint(city.lat, city.lng, city.name);
        startCityPulse();
        setTourPlaying(true);
    }, [flyToPoint, startCityPulse]);

    /**
     * Vald stad ur SÖKRUTAN (10/8, efter användarkommentar: "Jag saknar en
     * sökruta för stad" — vägen till sin egen ort gick via att skrolla
     * Sverigekartan och zooma in för hand).
     *
     * Landar precis som ett skylt-hopp: samma kamerahopp, stadsrutan med
     * namn + antal idag/i veckan, landningspulsen som visar vad veckan har,
     * och vägskyltar mot grannstäderna. Skillnaden är bara hur man kom dit.
     * Söktexten nollas så inget osynligt sökfilter blir kvar (16/9-regeln).
     *
     * SEDAN 11/10 bor söket i KORTSÖKET/SÖKARKET (Josef: "kan vi inte söka
     * efter städer som vi gjorde innan ... annars förlorar vi hela
     * sökfunktionerna"): stadsraderna ligger överst i kortets träfflista.
     * Ett öppet kort släpps (man har valt att åka någon annanstans) och
     * arket står kvar på sin lilla höjd med chipsen, så man ser landningen
     * och kan filtrera vidare. (Kortsöket tömmer sitt eget fält innan det
     * ropar hit - se handlePickCity i EventCard.)
     *
     * Orten behöver inte ligga i bildspelets rutt — rundan fortsätter från
     * den TOUR_CITIES-stad som ligger närmast, så play/skyltar pekar rätt.
     */
    const handlePickSearchCity = useCallback((city: CityPoint) => {
        tourAutoStartedRef.current = true;
        tourStartedBlindRef.current = false;
        tourCityIndexRef.current = nearestTourCityIndex(city.lat, city.lng);
        setSearchQuery('');
        setCloseSearchNonce(n => n + 1);
        startTransition(() => {
            setGroupChoice(null);
            setSelectedEvent(null);
            setSearchSheetOpen(true);
        });
        flyToPoint(city.lat, city.lng, city.name);
        startCityPulse();
        setTourPlaying(true);
    }, [flyToPoint, startCityPulse]);



    // Shop-flaggor från V2Map. När användaren avaktiverar "Sol" eller "Fokus" i
    // funktioner-shoppen försvinner respektive knapp ur EventCard (vi skickar
    // helt enkelt inte ner callbacken — kortet renderar inte knappen utan den).
    // createEvent styr om +-knappen i navbaren renderas; multiplayer används som
    // gate för delade event m.m. (bara visning av status tills vidare).
    const [shopFlags, setShopFlags] = useState<{ createEvent: boolean; multiplayer: boolean }>({
        createEvent: true, multiplayer: false
    });
    const handleFeatureFlagsChange = useCallback((flags: { createEvent: boolean; multiplayer: boolean }) => {
        setShopFlags(prev =>
            prev.createEvent === flags.createEvent && prev.multiplayer === flags.multiplayer
                ? prev : flags
        );
    }, []);
    // Multiplayer aktiveras via en kontoregistrering — i modalen, på kartan
    // (gamla /login-sidan är skrotad). Efteråt togglar man badgen i väskan.
    const handleActivateMultiplayer = useCallback(() => {
        openLogin('Skapa ett konto för att aktivera multiplayer');
    }, [openLogin]);

    // Användarskapade event ska ALLTID vara kvar på kartan. Pollen är progressiv:
    // stegen destinationer → kort → beskrivningar saknar användarevent (bara sista
    // steget har dem), så utan skydd blinkar egna event bort ~var 30:e sekund.
    // myCreatedRef = den här sessionens optimistiskt skapade event (syns direkt,
    // innan pollen hunnit hämta dem). lastUserEventsRef = senast kända DB-set av
    // användarevent. Båda slås in i varje callback (id-dedup → `fetched` vinner).
    const myCreatedRef = useRef<LinkEvent[]>([]);
    const lastUserEventsRef = useRef<LinkEvent[]>([]);
    // PRIVATA EVENT (#460): utvecklade tillfällen från den egna lyssnaren
    // (mina som värd + de jag är bjuden till). Slås in i varje callback precis
    // som myCreatedRef, så den publika pollen aldrig rensar bort dem.
    const privateEventsRef = useRef<LinkEvent[]>([]);
    // Real-time Firestore listener — uppdaterar kartan direkt när scraper hittar events
    useEffect(() => {
        const unsubscribe = linkEventService.subscribeToAll(true, (fetched) => {
            const fetchedUser = fetched.filter(e => e.userCreated);
            if (fetchedUser.length) lastUserEventsRef.current = fetchedUser;
            const seen = new Set(fetched.map(e => e.id));
            const extras: LinkEvent[] = [];
            for (const e of [...myCreatedRef.current, ...lastUserEventsRef.current, ...privateEventsRef.current]) {
                if (!seen.has(e.id)) { seen.add(e.id); extras.push(e); }
            }
            const sorted = [...fetched, ...extras].sort((a, b) => a.time.getTime() - b.time.getTime());
            setEvents(sorted);
            // Så fort FÖRSTA batchen med event finns → sluta visa "Laddar event…".
            // Datan är på kartan (nålarna syns), och det är allt introt behöver — vi
            // väntar inte på det avslutande aggregat-beskedet nedan (det dröjer och
            // påverkar inte det man redan ser). Blink-skyddet mot "Inga event" är
            // kvar: vi tänder bara tidigt när det FAKTISKT finns event (sorted > 0);
            // en äkta tom dag väntar fortf. på det definitiva beskedet.
            if (sorted.length > 0) setEventsLoaded(true);
            // Aggregaten med i batchen (något icke-användarskapat event) → dagens
            // riktiga antal är här; badgen får byta "…" mot siffran.
            if (fetched.some(e => !e.userCreated)) setDayCountReady(true);
        }, () => {
            // DEFINITIVT "laddat"-besked: första aggregat-laddningen är klar (datan
            // finns, eller så är det en äkta tom dag). Först nu får popupar visas —
            // aldrig medan datan fortfarande hämtas (då blinkade "Inga event den här
            // dagen" förbi med 0/halvladdad data).
            setEventsLoaded(true);
            setEventsSettled(true);
            // Definitivt besked = även en äkta tom dag (0 aggregat-event) räknas
            // som "siffran är klar" — annars stod badgen på "…" för evigt.
            setDayCountReady(true);
        }, { area: true });
        // Säkerhetsnät om nätverket HÄNGER (fetch som aldrig resolvar → ingen signal):
        // efter 15 s räknas det ändå som laddat så spinnern inte snurrar för evigt.
        const hangGuard = setTimeout(() => { setEventsLoaded(true); setEventsSettled(true); setDayCountReady(true); }, 15000);
        return () => { unsubscribe(); clearTimeout(hangGuard); };
    }, []);
    // PRIVATA EVENT (#460): stående lyssnare så länge man är inloggad med ett
    // riktigt konto (`user` är null för anonyma sessioner). Utloggning tömmer.
    // Koderna (bara för mina egna, värden) går till kortets inbjudningslänk.
    const [privateInviteCodes, setPrivateInviteCodes] = useState<Map<string, string>>(() => new Map());
    const myUid = user?.uid ?? null;
    useEffect(() => {
        const apply = (bases: LinkEvent[]) => {
            const expanded = expandPrivateEvents(bases, todayMidnight());
            privateEventsRef.current = expanded;
            const ids = new Set(expanded.map(e => e.id));
            setEvents(prev => [...prev.filter(e => !isPrivateEventId(e.id)), ...expanded]
                .sort((a, b) => a.time.getTime() - b.time.getTime()));
            // Borttagen ur gästlistan (eller eventet raderat) medan kortet var öppet.
            setSelectedEvent(prev => (prev && isPrivateEventId(prev.id) && !ids.has(prev.id) ? null : prev));
        };
        if (!myUid) {
            if (privateEventsRef.current.length) apply([]);
            setPrivateInviteCodes(new Map());
            return;
        }
        return subscribeMyPrivateEvents(myUid, (bases, codes) => {
            apply(bases);
            setPrivateInviteCodes(codes);
        });
    }, [myUid]);

    // RUTLÄGET (utils/eventTiles, docs/egress-optimering.md): servicen hämtar
    // bara de fasta rutorna runt kartan, inte hela Sverige. Oftast vet vi
    // redan vid mount var kartan öppnar — ?plats= eller den sparade staden,
    // samma källor som V2Map:s startvy — så rutorna hämtas parallellt med
    // kartans uppstart i stället för efter den. (Djuplänkar flyger till
    // eventet och arrangörsfiltret behöver hela landet — de tar sina egna
    // vägar.)
    useEffect(() => {
        try {
            const q = new URLSearchParams(window.location.search);
            // Arrangörsfiltret behöver hela landet, hela tidslinjen och
            // kortlagret ändå — begär allt direkt, så varken kartans rutor
            // eller landets 14-dagarsfönster hämtas i onödan först.
            if (q.has('arrangor')) {
                linkEventService.requestFullTimeline();
                void linkEventService.requestCards();
                void linkEventService.requestNationwide();
                return;
            }
            if (q.has('event')) return;
            const plats = q.get('plats');
            const start = plats ? parsePlatsParam(plats) : readStartCity();
            if (start) linkEventService.setDataArea(circleBounds(start.lat, start.lng, WEEK_AREA_MIN_RADIUS_KM));
            else if (!plats) {
                // FÖRSTA BESÖKET: ingen sparad stad och ingen ?plats=. Kameran
                // blindstartar i TOUR_CITIES[0] om platstjänsten inte hinner
                // svara (vanligast på mobil) - förhämta DEN stadens rutor, så
                // att tyst-fallbacken i rutläget (6 s utan område -> hela
                // landets 14-dagarsfönster, ~1 MB) aldrig går av bara för att
                // kartan laddar långsamt. Svarar platstjänsten med en annan
                // stad läggs dess rutor till vid landningen som vanligt;
                // förhämtningen är en liten begränsad merkostnad, inte ett fel.
                const c = TOUR_CITIES[0];
                linkEventService.seedArea(circleBounds(c.lat, c.lng, WEEK_AREA_MIN_RADIUS_KM));
            }
        } catch { /* ingen URL/lagring — kartans ruta tar det */ }
    }, []);

    // (KVÄLLSLANDNINGEN 13/9 låg här - ersatt 24/9 av auto-hoppet till
    // Imorgon längre ner, som mäter KARTANS RUTA i stället för hela landet.)

    // Önskningarna: EGEN poll (de bor bara i Firestore). Servicen filtrerar
    // redan bort uppfyllda + utgångna; här slås sessionens egna nyskapade in
    // (syns direkt) och lokalt uppfyllda/raderade hålls borta även om en poll
    // som startade före skrivningen hinner svara med dem. Pollen står still i
    // dold flik (utils/visiblePoll) - den gick var 30:e s dygnet runt t.o.m. 14/10.
    useEffect(() => {
        let active = true;
        const load = async () => {
            const fetched = await wishService.fetchActiveWishes();
            if (!active) return;
            const nowMs = Date.now();
            const seen = new Set(fetched.map(w => w.id));
            const extras = myWishesRef.current.filter(w => !seen.has(w.id) && w.expiresAt.getTime() > nowMs);
            setWishes([...fetched, ...extras].filter(w => !goneWishIdsRef.current.has(w.id)));
        };
        const stop = startVisiblePoll(load, WISH_POLL_MS);
        return () => { active = false; stop(); };
    }, []);

    // Håll det ÖPPNA kortet i synk med den progressiva laddningen: cards-/
    // descriptions-lagren mergar in NYA, rikare objekt (bild/värd/pris/
    // beskrivning) i events-listan — men selectedEvent pekade kvar på det
    // GAMLA magra objektet från urvalsögonblicket. Ett kort som öppnats före
    // mergen (djuplänk, tidigt kartklick) stod då för alltid utan bild och med
    // "Ingen beskrivning tillgänglig". Peka om till färska objektet per id.
    useEffect(() => {
        setSelectedEvent(prev => {
            if (!prev) return prev;
            const fresh = events.find(e => e.id === prev.id);
            if (!fresh || fresh === prev) return prev;
            // Djuplänks-seedat kort: seeden/API-svaret kan vara RIKARE än
            // aggregatobjektet (destinations bär varken värd, bild eller
            // beskrivning förrän cards/descriptions mergats) — backfilla de
            // fälten så kortet aldrig NEDGRADERAS av att lagren landar.
            const dl = deepLinkDataRef.current;
            return dl && dl.id === fresh.id ? mergeDeepLinkEvent(fresh, dl) : fresh;
        });
    }, [events]);

    // Klick på en önske-bricka på kartan (null = tom karta-klick → stäng kortet).
    // Önske-kortet ersätter eventkortet — de ska aldrig ligga öppna samtidigt.
    // Mitt i skapa-flödet ("Ändra plats"-varvet håller kartan klickbar) ignoreras
    // önske-klick så kortet inte krockar med modalen/bekräfta-pillen.
    const handleSelectWish = useCallback((wish: EventWish | null) => {
        if (wish && creationMode === 'editing') return;
        setSelectedWish(wish);
        if (wish) setSelectedEvent(null);
    }, [creationMode]);

    // Väljs ett event någon annan väg (kortbläddring, sök, sparat-listan) ska
    // önske-kortet också stängas — samma "en i taget"-regel som ovan.
    useEffect(() => {
        if (selectedEvent) setSelectedWish(null);
    }, [selectedEvent]);

    // Ta bort sin EGEN önskan (kryss i önske-kortet; reglerna verifierar ägarskap).
    const handleDeleteWish = useCallback(async (wishId: string) => {
        try {
            await wishService.deleteWish(wishId);
            goneWishIdsRef.current.add(wishId);
            myWishesRef.current = myWishesRef.current.filter(w => w.id !== wishId);
            setWishes(prev => prev.filter(w => w.id !== wishId));
            setSelectedWish(prev => (prev?.id === wishId ? null : prev));
            toast.success('Önskan är borttagen.');
        } catch (err) {
            console.error(err);
            toast.error('Kunde inte ta bort önskan.');
        }
    }, []);

    // "Skapa det här eventet" på ett önske-kort → öppna vanliga skapa-modalen
    // med titel/kategori/beskrivning/plats FÖRIFYLLDA från önskan (allt
    // justerbart — platsen via "Ändra plats"-varvet). Tiden förifylls som i
    // +-flödet (nästa hela timme) eftersom önskningar saknar tid.
    const startFulfillWish = useCallback((wish: EventWish) => {
        setSelectedWish(null);
        setFulfillingWish(wish);
        setCreateKind('event');
        // Enda stället där "Jag arrangerar" är rätt förval: man svarar på en
        // önskan genom att själv ordna eventet. Sätts uttryckligen eftersom
        // skapa-rutan annars öppnar i tips-läget.
        setNewEventRole('host');
        setPickedLocation({ lat: wish.lat, lng: wish.lng });
        setNewEventTitle(wish.title);
        setNewEventCategory(wish.category in EVENT_CATEGORIES ? wish.category : 'other');
        setNewEventDescription(wish.description || '');
        setNewEventPlace('');
        setNewEventPrice('');
        const t = new Date(); t.setMinutes(0, 0, 0); t.setHours(t.getHours() + 1);
        const pad = (n: number) => String(n).padStart(2, '0');
        setNewEventTime(`${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(t.getDate())}T${pad(t.getHours())}:${pad(t.getMinutes())}`);
        setCreationMode('editing');
    }, []);

    // Filtrera events för vald dag ELLER valt intervall (t.ex. helgen = fre–sön).
    // useMemo (inte state-i-effekt) → listan är ALLTID i synk med events inom
    // samma render. Annars fanns ett mellanläge där eventsLoaded blivit true men
    // dagens lista ännu var tom → "Inga event" hann blinka förbi innan datan
    // filtrerats klart.
    //
    // VECKOVYN är geo-avgränsad: från WEEK_RANGE_MIN_DAYS dagar filtreras
    // eventen dessutom till en radie kring kartans mitt. Utan avgränsningen
    // vore en vecka × hela Sverige tusentals brickor (ingen klustring).
    //
    // RADIEN FÖLJER VYN (Josef 9/8): den täcker vyns halva diagonal, avrundad
    // uppåt till jämna 5 km. Förut var den fast 60 km — mindre än en bred
    // laptopvy — så kartan kunde rita FÄRRE event än talet påstod. Nu är den
    // ett rent tak för hur mycket som ritas, aldrig en egen "räknearea":
    // allt man kan se ryms alltid innanför den.
    // Både mitten och radien rundas (weekAreaKey) så listan inte räknas om —
    // och markörerna inte omsyncas — för varje liten panorering.
    //
    // MITTEN TAS UR STADSHOPPET, inte ur kartan, medan bildspelet rullar
    // (Josef 10/8): mapCenter kommer först med kartans 'moveend', och det
    // ligger ~300–500 ms efter klicket (V2Map hoppar bakom stadsöverlägget och
    // moveend är dessutom throttlad). Klickade man en vägskylt i VECKOLÄGE låg
    // 60 km-fönstret alltså kvar runt FÖRRA staden när kameran landade — den
    // nya staden hade inga event i listan, och eftersom avslöjningen seedas i
    // samma ögonblick som hoppet tändes inga brickor alls. Man fick klicka
    // tillbaka till "Idag" (som saknar geo-fönster) för att se något. I
    // dagsläget märktes ingenting, för då finns ingen radie att ligga fel.
    // Under bildspelet ÄR stadens centrum det man tittar på, så vi använder det
    // direkt — då är eventen på plats redan innan kameran hoppar.
    const weekAreaCenter = (tourPlaying && cityTourTarget)
        ? { lat: cityTourTarget.lat, lng: cityTourTarget.lng }
        : mapCenter;
    // Radien mäts ur RUTANS EGEN halva diagonal (mitt→hörn på samma bounds),
    // inte från weekAreaCenter till rutans hörn. Under ett stadshopp beskriver
    // rutan fortfarande förra staden, och avståndet dit kunde vara hundratals
    // km — det hade dragit in halva landet i veckovyn i stället för stadens
    // omnejd. Spannet är detsamma i båda städerna på samma zoom.
    const viewRadiusKm = mapBounds
        ? haversineKm(
            (mapBounds.south + mapBounds.north) / 2, (mapBounds.west + mapBounds.east) / 2,
            mapBounds.north, mapBounds.east)
        : 0;
    // EFFEKTIV period för DATAT, härledd synkront ur zoomen (Josef 11/8):
    // zoom-vakten nedan (useEffect) flippar dayRangeDays→1 först EN RENDER
    // EFTER att mapZoom/mapBounds landat. I den mellanrendern var veckoläget
    // kvar med vyns nya jätteradie → tusentals obakade veckoikoner började
    // bakas (sekunder) bara för att slängas när vakten slog till. Symtomen:
    // zooma ut mycket → bara det gamla lilla området hade prickar, resten av
    // landet kom "efter lång tid". Genom att derivera perioden här går datat
    // rakt till dagläget (som saknar geo-fönster → alla prickar nationellt)
    // i samma render som zoomen passerar gränsen; vakten normaliserar sedan
    // bara STATEN (chips/URL) utan att datat rör sig igen.
    const weekZoomLocked = mapZoom !== null && mapZoom < WEEK_VIEW_MIN_ZOOM - 0.5;
    // (INTRO-LÄGET som låg här är borta 31/8 — kartan öppnar i din stad i
    //  stället för att resa dit bakom välkomstrutan. Kromet göms fortfarande
    //  medan rutan är uppe, men det är `chromeHidden` ovan som styr det.)
    const effectiveRangeDays = dayRangeDays >= WEEK_RANGE_MIN_DAYS && weekZoomLocked ? 1 : dayRangeDays;
    // DAGBLINKEN (Josef 2/9, avgränsad 4/9): plattans dag blinkar BARA när
    // eventkortet självt byter dag — Nästa när eventen i bild är genomgångna,
    // och Bakåt/Nästa över ett sådant byte. INTE vid dagväljarens pilar,
    // vecko-växeln eller ↺ (Josef 4/9: "det blinkar hela tiden då om man
    // byter många dagar fort"). Kortets steg armar flaggan; effekten på
    // plattans nyckel bumpar noncen bara om den är armad och nollar den
    // alltid, så ett manuellt byte aldrig ärver en gammal armering.
    // Plattans text och ring får key={nonce} så engångsanimationen
    // (globals.css day-flash-*) spelas om. Aldrig vid första renderingen.
    const dayFlashKey = `${dayOffset}:${effectiveRangeDays}`;
    const [dayFlashNonce, setDayFlashNonce] = useState(0);
    const prevDayFlashKeyRef = useRef(dayFlashKey);
    const dayFlashArmedRef = useRef(false);
    useEffect(() => {
        if (prevDayFlashKeyRef.current === dayFlashKey) return;
        prevDayFlashKeyRef.current = dayFlashKey;
        const armed = dayFlashArmedRef.current;
        dayFlashArmedRef.current = false;
        if (armed) setDayFlashNonce(n => n + 1);
    }, [dayFlashKey]);
    // Eventkortets dagsteg (onDayStep): samma steg som dagväljarens pilar,
    // men det enda som får plattan att blinka.
    const handleCardDayStep = useCallback((delta: number, selectEventId?: string) => {
        if (delta !== 0) dayFlashArmedRef.current = true;
        handleTourDayStep(delta, selectEventId);
    }, [handleTourDayStep]);
    // LISTAN ZOOMAR UT (8/10): målet kartan ska zooma ut kring samma mitt
    // tills det syns (V2Map zoomRevealTarget, utils/viewportTour). Matas av
    // handleListZoomOut (listans botten). Nästa-knappens zoomsteg (7/10) som
    // också matade den är RIVET 10/10 - Nästa stegar dag direkt igen.
    const [zoomRevealTarget, setZoomRevealTarget] = useState<{ lat: number; lng: number; nonce: number; minSteps?: number } | null>(null);
    const weekAreaKey = effectiveRangeDays >= WEEK_RANGE_MIN_DAYS && weekAreaCenter
        ? `${Math.round(weekAreaCenter.lat * 20) / 20}:${Math.round(weekAreaCenter.lng * 20) / 20}:${
            Math.max(WEEK_AREA_MIN_RADIUS_KM, Math.ceil(viewRadiusKm / 5) * 5)
        }`
        : null;
    // Rutläget: kartans DATAOMRÅDE = vyn + veckovyns cirkel kring mitten
    // (minst WEEK_AREA_MIN_RADIUS_KM, samma radie som veckoläget ritar) —
    // dag→vecka-pulsen vid landningen ska aldrig vänta på en ny hämtning.
    // Rutorna läggs bara till; en vy som är för bred för rutor (utzoomat
    // över landet) ger landslagret efter en kort paus.
    useEffect(() => {
        if (!mapBounds || !mapCenter) return;
        const radius = Math.max(WEEK_AREA_MIN_RADIUS_KM, viewRadiusKm);
        linkEventService.setDataArea(unionBounds(mapBounds, circleBounds(mapCenter.lat, mapCenter.lng, radius)));
    }, [mapBounds, mapCenter, viewRadiusKm]);
    // Stadshopp (GPS-landning, skylt, stadssök, djuplänk): målet är känt i
    // cityTourTarget långt före moveend — hämta dess rutor medan kameran flyger.
    useEffect(() => {
        if (!cityTourTarget) return;
        linkEventService.setDataArea(circleBounds(cityTourTarget.lat, cityTourTarget.lng, WEEK_AREA_MIN_RADIUS_KM));
    }, [cityTourTarget]);
    // Perioden som URVAL, med startdag som argument: används av filteredEvents
    // (aktuell period) OCH av förbakningen (nästa/föregående period — se
    // prebakeEvents nedan). Samma regler oavsett vilken period som skivas.
    const periodSlice = useCallback((startOffset: number) => {
        const targetDate = new Date();
        targetDate.setDate(targetDate.getDate() + startOffset);

        const startOfDay = new Date(targetDate);
        startOfDay.setHours(0, 0, 0, 0);

        const endOfDay = new Date(targetDate);
        endOfDay.setDate(endOfDay.getDate() + (effectiveRangeDays - 1));
        endOfDay.setHours(23, 59, 59, 999);

        // Boostade event kringgår dagklippet: 99 kr/vecka köper synlighet
        // ALLA dagar t.o.m. featuredUntil, inte bara eventets egen dag (som
        // annars är regeln för varenda event på kartan). Villkoren — aktiv
        // boost + eventet inte passerat — bor i isBoostShownEveryDay.
        const inRange = events.filter(evt =>
            (evt.time >= startOfDay && evt.time <= endOfDay) || isBoostShownEveryDay(evt));
        if (!weekAreaKey) return inRange;

        // Veckoläge: behåll bara event inom radien kring kartans (rundade)
        // mitt. Event utan koordinater släpps igenom — de kan ändå inte ritas
        // som brickor och ska inte försvinna ur sök/listor.
        const [cLat, cLng, radiusKm] = weekAreaKey.split(':').map(Number);
        return inRange.filter(evt =>
            !hasValidCoords(evt) || haversineKm(cLat, cLng, evt.lat, evt.lng) <= radiusKm
        );
    }, [events, effectiveRangeDays, weekAreaKey]);
    const filteredEvents = useMemo(() => periodSlice(dayOffset), [periodSlice, dayOffset]);

    // Zoomar man ut ur områdesvyn medan veckoläget är på → tillbaka till en
    // dag (offset behålls). 0.5 zoomstegs hysteres mot upplåsningsgränsen så
    // det inte flappar precis på tröskeln. Datat har redan bytt via
    // effectiveRangeDays ovan — det här normaliserar bara staten (chips/URL).
    useEffect(() => {
        // Arrangörsläget har ingen områdesvy (veckan gäller arrangörens event
        // var de än ligger) - där får veckan stå kvar även utzoomad.
        if (mapOrganizer) return;
        if (dayRangeDays >= WEEK_RANGE_MIN_DAYS && mapZoom !== null && mapZoom < WEEK_VIEW_MIN_ZOOM - 0.5) {
            setDayRangeDays(1);
        }
    }, [mapZoom, dayRangeDays, mapOrganizer]);

    // (Dagbytets nyval-effekt bor längre ner, efter inTourView — den väljer
    //  bland eventen I BILD sedan 2/9 och behöver kartrutan.)

    // Stäng av scroll på body så kartan tar över helt
    useEffect(() => {
        document.body.style.overflow = 'hidden';
        return () => {
            document.body.style.overflow = 'auto';
        };
    }, []);

    // Sparade/avfärdade event överlever omladdning (localStorage).
    useEffect(() => {
        try {
            const saved = JSON.parse(localStorage.getItem('vadkul_saved_events') ?? '[]');
            const discarded = JSON.parse(localStorage.getItem('vadkul_discarded_events') ?? '[]');
            if (Array.isArray(saved) && saved.length) setSavedEventIds(new Set(saved));
            if (Array.isArray(discarded) && discarded.length) setDiscardedEventIds(new Set(discarded));
        } catch { /* korrupt localStorage — börja om tomt */ }
    }, []);
    useEffect(() => {
        localStorage.setItem('vadkul_saved_events', JSON.stringify([...savedEventIds]));
    }, [savedEventIds]);
    useEffect(() => {
        localStorage.setItem('vadkul_discarded_events', JSON.stringify([...discardedEventIds]));
    }, [discardedEventIds]);

    // Inloggad: sparade event synkas till users/{uid} så de följer med mellan
    // enheter. Vid inloggning slås Firestore-listan ihop med den lokala (union)
    // — därefter speglas varje ändring dit, debouncad. Utloggad: bara localStorage.
    const savedSyncReady = useRef(false);
    const savedRef = useRef(savedEventIds);
    savedRef.current = savedEventIds;
    useEffect(() => {
        savedSyncReady.current = false;
        if (!user) return;
        let cancelled = false;
        (async () => {
            const remote = await userService.getSavedEventIds(user.uid);
            if (cancelled) return;
            const merged = new Set([...savedRef.current, ...remote]);
            savedSyncReady.current = true;
            // Alltid nytt Set → skriv-effekten nedan speglar unionen till Firestore.
            setSavedEventIds(merged);
        })();
        return () => { cancelled = true; };
    }, [user]);

    useEffect(() => {
        if (!user || !savedSyncReady.current) return;
        const t = setTimeout(() => {
            userService.setSavedEventIds(user.uid, [...savedEventIds]).catch(err =>
                console.warn('Kunde inte synka sparade event:', err));
        }, 800);
        return () => clearTimeout(t);
    }, [savedEventIds, user]);

    // Kommer/Intresserad överlever omladdning — samma mönster som sparade.
    // Nyckeln är DELAD med stadssidornas svar (hooks/useEventRsvp).
    useEffect(() => {
        try {
            const local = parseRsvpLocal(localStorage.getItem(RSVP_EVENTS_KEY));
            if (local.going.length) setGoingEventIds(new Set(local.going));
            if (local.interested.length) setInterestedEventIds(new Set(local.interested));
        } catch { /* korrupt localStorage — börja om tomt */ }
    }, []);
    useEffect(() => {
        localStorage.setItem(RSVP_EVENTS_KEY, JSON.stringify({
            going: [...goingEventIds], interested: [...interestedEventIds],
        }));
    }, [goingEventIds, interestedEventIds]);

    // Inloggad: Kommer/Intresserad synkas till users/{uid} (union vid
    // inloggning, debouncad spegel) — precis som sparade event ovan.
    const rsvpSyncReady = useRef(false);
    const goingRef = useRef(goingEventIds);
    goingRef.current = goingEventIds;
    const interestedRef = useRef(interestedEventIds);
    interestedRef.current = interestedEventIds;
    useEffect(() => {
        rsvpSyncReady.current = false;
        if (!user) return;
        let cancelled = false;
        (async () => {
            const remote = await userService.getRsvpEventIds(user.uid);
            if (cancelled) return;
            const going = new Set([...goingRef.current, ...remote.going]);
            // Ömsesidigt uteslutande även efter union: Kommer vinner vid krock.
            const interested = new Set([...interestedRef.current, ...remote.interested].filter(id => !going.has(id)));
            rsvpSyncReady.current = true;
            setGoingEventIds(going);
            setInterestedEventIds(interested);
        })();
        return () => { cancelled = true; };
    }, [user]);
    useEffect(() => {
        if (!user || !rsvpSyncReady.current) return;
        const t = setTimeout(() => {
            userService.setRsvpEventIds(user.uid, [...goingEventIds], [...interestedEventIds]).catch(err =>
                console.warn('Kunde inte synka kommer/intresserad:', err));
        }, 800);
        return () => clearTimeout(t);
    }, [goingEventIds, interestedEventIds, user]);

    // Skapa event på riktigt: skrivs till Firestore (reglerna begränsar formen)
    // och dyker upp direkt på kartan via optimistisk insättning (pollen plockar
    // sedan upp samma event från Firestore inom 30 s).
    //
    // KONTO krävs för att ARRANGERA (man visas upp som värd). Att TIPSA går
    // utan — då hämtas ett uid från en anonym session i stället. Det var den
    // enskilt största spärren: nästan alla tips som kommer in i FB-grupperna
    // skrivs av folk som aldrig hade skapat ett konto för att lämna dem.
    const handleCreateEvent = useCallback(async () => {
        if (!pickedLocation || !newEventTitle.trim() || !newEventTime) return;
        // Tips FÅR ha en länk till källan men måste inte — de flesta tips
        // (återkommande pubquiz, bygdegårdsfester) har ingen sida att peka på.
        // Är fältet ifyllt men obegripligt säger vi till i stället för att tyst
        // slänga det.
        const isTip = newEventRole === 'tip';
        const tipUrl = isTip ? normalizeTipUrl(newEventUrl) : null;
        if (isTip && newEventUrl.trim() && !tipUrl) {
            toast.error('Länken går inte att tolka — ta bort den eller skriv hela adressen.');
            return;
        }
        if (!isTip && !user) { openLogin('Logga in för att skapa event'); return; }

        setCreatingEvent(true);
        try {
            // Tips utan konto → anonymt uid. Reglerna kräver fortfarande
            // hostUid == request.auth.uid, så formkraven är oförändrade.
            const authorUid = isTip ? await ensureTipIdentity() : user!.uid;
            // Utan inloggat konto blir tips-identiteten en anonym session.
            // Märk tipset därefter — det är märkningen som gör att vem som
            // helst får plocka bort det igen (spam har ingen ägare som städar).
            // Läses ur `user` och inte ur isAnonymousSession: den senare hinner
            // inte uppdateras när ensureTipIdentity precis skapat sessionen.
            const isAnonTip = isTip && !user;
            const time = new Date(newEventTime);
            // Tips: värden är arrangören man tipsar om (angivet namn, annars
            // länkens domän, annars okänd) — ALDRIG tipsarens eget namn.
            // Eget event: som förut.
            const hostName = isTip
                ? (newEventHost.trim()
                    || (tipUrl ? new URL(tipUrl).hostname.replace(/^www\./, '') : 'Okänd arrangör'))
                : (user!.displayName || 'VADKUL-användare');
            // Ladda upp ev. eventbild först så URL:en kan sparas på eventet.
            let coverImage = '';
            if (newEventImage) {
                try {
                    coverImage = await storageService.uploadFile(`event-images/${authorUid}/`, newEventImage);
                } catch (e) {
                    console.warn('Kunde inte ladda upp eventbilden — skapar utan bild:', e);
                }
            }
            // "120" → "120 kr", "fri entré" → "Gratis", tomt → undefined
            // (inget fält skrivs alls). Samma normalisering som korten kör på
            // skrapade priser, gjord EN gång vid skapandet.
            const price = normalizePriceLabel(newEventPrice) ?? undefined;
            // Upprepningen (dagar i rad / varje / varannan vecka) → fälten.
            const seriesFields = seriesFieldsFor(newEventRepeats, newEventRepeatInterval, newEventRepeatTimes);

            // ── REDIGERING: samma formulär, men Spara uppdaterar dokumentet ──
            if (editingEventId) {
                const orig = editingOriginalRef.current;
                // Bild: ny fil vinner; annars behålls originalet så länge för-
                // handsvisningen står kvar; tömd förhandsvisning = ta bort bilden.
                let editImage = newEventImagePreview ? (orig?.coverImage ?? '') : '';
                if (coverImage) editImage = coverImage;
                // Värden: tips ändrar via fältet (som vid skapande); eget event
                // behåller originalets värd — den ska inte räknas om.
                const editHostName = isTip ? hostName : (orig?.hostName || hostName);
                const editingPrivate = isPrivateEventId(editingEventId);
                if (editingPrivate) {
                    await updatePrivateEvent(privateDocId(editingEventId), {
                        title: newEventTitle, time,
                        lat: pickedLocation.lat, lng: pickedLocation.lng,
                        locationName: newEventPlace, description: newEventDescription,
                        price, category: newEventCategory, hostName: editHostName,
                        coverImage: editImage,
                        ...seriesFields,
                    });
                } else await linkEventService.updateUserEvent(editingEventId, {
                    title: newEventTitle,
                    time,
                    lat: pickedLocation.lat,
                    lng: pickedLocation.lng,
                    locationName: newEventPlace,
                    description: newEventDescription,
                    price,
                    category: newEventCategory,
                    hostName: editHostName,
                    coverImage: editImage,
                    url: tipUrl ?? '',
                    isTip,
                    ...seriesFields,
                });
                const updated: LinkEvent = {
                    ...(orig ?? ({} as LinkEvent)),
                    id: editingEventId, seriesId: undefined,
                    url: tipUrl ?? '', title: newEventTitle.trim(), time,
                    locationName: newEventPlace.trim(), lat: pickedLocation.lat, lng: pickedLocation.lng,
                    hostName: editHostName, category: newEventCategory,
                    coverImage: editImage, description: newEventDescription.trim(), price,
                    userCreated: true, isTip,
                    repeatWeekly: undefined, repeatIntervalWeeks: undefined, repeatWeeks: undefined, repeatDays: undefined,
                    seriesEndsAt: undefined,
                    ...seriesFields,
                } as LinkEvent;
                // Optimistiskt: byt ut ALLA tillfällen som hör till dokumentet
                // (en serie ligger utvecklad i listan) mot de nya. Samma id:n
                // som pollen ger, så ingenting dubbleras när den kommer.
                const occurrences = isSeriesEvent(updated) ? expandSeries(updated, todayMidnight()) : [updated];
                const belongsTo = (id: string) => id === editingEventId || id.startsWith(`${editingEventId}__`);
                // Privata event kommer från sin egen lyssnare (se
                // privateEventsRef) - de ska aldrig in i de publika listorna.
                if (!editingPrivate) {
                    myCreatedRef.current = [...myCreatedRef.current.filter(e => !belongsTo(e.id)), ...occurrences];
                    lastUserEventsRef.current = [...lastUserEventsRef.current.filter(e => !belongsTo(e.id)), ...occurrences];
                }
                setEvents(prev => [...prev.filter(e => !belongsTo(e.id)), ...occurrences]
                    .sort((a, b) => a.time.getTime() - b.time.getTime()));
                // Följ eventet till dess (kanske nya) dag — annars redigerar man
                // bort det ur den visade dagen och tror att det försvann.
                const startToday0 = new Date(); startToday0.setHours(0, 0, 0, 0);
                // Första KOMMANDE tillfället, inte formulärets tid: en dagsserie
                // som redigeras på dag 2 har sin första dag igår.
                const startEvt0 = new Date((occurrences[0] ?? updated).time); startEvt0.setHours(0, 0, 0, 0);
                setDayOffset(Math.round((startEvt0.getTime() - startToday0.getTime()) / 86_400_000));
                setDayRangeDays(1);
                setSelectedEvent(occurrences[0] ?? updated);
                toast.success('Eventet är uppdaterat!');
                resetCreateFlow();
                return;
            }

            // PRIVAT (#460): egen samling, egen lyssnare. Aldrig från en önskan
            // (den är publik) och aldrig som tips.
            const makePrivate = !isTip && newEventPrivate && !fulfillingWish;
            const invitedList = [...newEventInvited];
            const docId = makePrivate
                ? toPrivateEventId((await createPrivateEvent({
                    title: newEventTitle, time,
                    lat: pickedLocation.lat, lng: pickedLocation.lng,
                    locationName: newEventPlace, description: newEventDescription,
                    price, category: newEventCategory, hostName, coverImage,
                    ...seriesFields,
                }, authorUid, invitedList)).docId)
                : await linkEventService.createUserEvent({
                title: newEventTitle,
                time,
                lat: pickedLocation.lat,
                lng: pickedLocation.lng,
                locationName: newEventPlace,
                description: newEventDescription,
                price,
                category: newEventCategory,
                hostName,
                hostUid: authorUid,
                coverImage,
                url: tipUrl ?? '',
                isTip,
                anonTip: isAnonTip,
                ...seriesFields,
            });
            const created: LinkEvent = {
                id: docId, url: tipUrl ?? '', title: newEventTitle.trim(), time, createdAt: new Date(),
                locationName: newEventPlace.trim(), lat: pickedLocation.lat, lng: pickedLocation.lng,
                hostName,
                category: newEventCategory, coverImage, description: newEventDescription.trim(), price, attendees: 0,
                isLocationVerified: true, userCreated: true, isTip, anonTip: isAnonTip,
                ...seriesFields,
                hostUid: authorUid,
                ...(makePrivate ? { privat: true, invitedUids: invitedList } : {}),
            } as LinkEvent;
            // En serie läggs in UTVECKLAD (en bricka per dag/vecka) med samma
            // id:n som pollen ger. Förr lades bara basdokumentet in, så en ny
            // serie fick en dubbelbricka på första dagen när pollen kom.
            const createdOccurrences = isSeriesEvent(created) ? expandSeries(created, todayMidnight()) : [created];
            // Behåll i sessions-listan så pollen inte rensar bort det (se myCreatedRef).
            // Privata går via sin egen lyssnare (privateEventsRef) i stället.
            if (makePrivate) privateEventsRef.current = [...privateEventsRef.current.filter(e => !createdOccurrences.some(o => o.id === e.id)), ...createdOccurrences];
            else myCreatedRef.current = [...myCreatedRef.current, ...createdOccurrences];
            // Dedup per id: det privata eventets lyssnare kan redan ha lagt in
            // det (Firestore ger lokala skrivningar direkt i snapshoten).
            const createdIds = new Set(createdOccurrences.map(o => o.id));
            setEvents(prev => [...prev.filter(e => !createdIds.has(e.id)), ...createdOccurrences].sort((a, b) => a.time.getTime() - b.time.getTime()));
            // Hoppa till eventets dag så det garanterat ligger inom dag-filtret —
            // annars syns det inte om det skapades för en annan dag än den visade.
            const startToday = new Date(); startToday.setHours(0, 0, 0, 0);
            const startEvt = new Date(time); startEvt.setHours(0, 0, 0, 0);
            const dayOffsetForEvent = Math.round((startEvt.getTime() - startToday.getTime()) / 86_400_000);
            setDayOffset(dayOffsetForEvent);
            setDayRangeDays(1);
            setSelectedEvent(createdOccurrences[0] ?? created);
            // Skapades eventet AV EN ÖNSKAN → kvittera den (fulfilled=true) så
            // önske-brickan försvinner från kartan för alla. Optimistiskt lokalt
            // först; själva skrivningen är best-effort (eventet är redan skapat
            // — en misslyckad kvittens ska inte fälla flödet, önskan dör ändå
            // av sig själv via expiresAt).
            if (fulfillingWish) {
                const wishId = fulfillingWish.id;
                goneWishIdsRef.current.add(wishId);
                myWishesRef.current = myWishesRef.current.filter(w => w.id !== wishId);
                setWishes(prev => prev.filter(w => w.id !== wishId));
                setSelectedWish(prev => (prev?.id === wishId ? null : prev));
                wishService.markFulfilled(wishId).catch(err =>
                    console.warn('Kunde inte kvittera önskan som uppfylld:', err));
            }
            toast.success(makePrivate
                ? (invitedList.length
                    ? `Det privata eventet är skapat - ${invitedList.length === 1 ? 'en vän är bjuden' : `${invitedList.length} vänner är bjudna`}. Bara ni ser det.`
                    : 'Det privata eventet är skapat. Dela inbjudningslänken i kortet - bara de du bjuder in ser det.')
                : fulfillingWish
                ? 'Önskan uppfylld - eventet är skapat och syns på kartan!'
                : isTip
                ? 'Tack för tipset - eventet syns nu på kartan!'
                : 'Eventet är skapat och syns på kartan!', {
                icon: <ToastIkon icon={isTip && !fulfillingWish ? Lightbulb : PartyPopper} tone="gron" />,
            });
            // SPRIDNINGS-NUDGEN (14/9: toasten var för trång — "något mer
            // ordentligt … i mitten av skärmen"): tvåstegsmodalen
            // PostCreateNudge (dela → boost) öppnas direkt efter kvittot.
            // Bara riktiga konton: tips-flödet är anonymt och backend
            // avvisar anonyma köp ändå.
            if (!isTip && user && !makePrivate) {
                setPostCreateNudge({ id: docId, title: newEventTitle.trim() });
            }
            if (!fulfillingWish) discardCreateDraft();
            resetCreateFlow();
        } catch (err) {
            // Bara koden till konsollen — inte hela felobjektet (se helpern).
            const code = createEventErrorCode(err);
            console.warn('[event] skapandet stoppades:', code);
            toast.error(createEventErrorText(code));
        } finally {
            setCreatingEvent(false);
        }
    }, [pickedLocation, newEventTitle, newEventTime, newEventCategory, newEventPlace, newEventPrice, newEventDescription, newEventImage, newEventImagePreview, newEventRole, newEventUrl, newEventHost, newEventRepeats, newEventRepeatInterval, newEventRepeatTimes, newEventPrivate, newEventInvited, user, ensureTipIdentity, openLogin, fulfillingWish, resetCreateFlow, discardCreateDraft, editingEventId]);

    // Önska ett event: kräver konto (samma spärr som skapa), skrivs till den
    // EGNA collectionen eventWishes (aldrig linkEvents) och dyker upp direkt
    // på kartan via optimistisk insättning (pollen tar sedan över).
    const handleCreateWish = useCallback(async () => {
        if (!pickedLocation || !newEventTitle.trim()) return;
        if (!user) { openLogin('Logga in för att önska ett event'); return; }
        setCreatingEvent(true);
        try {
            const created = await wishService.createWish({
                title: newEventTitle,
                category: newEventCategory,
                description: newEventDescription,
                lat: pickedLocation.lat,
                lng: pickedLocation.lng,
                uid: user.uid,
                hostName: user.displayName || 'VADKUL-användare',
            });
            myWishesRef.current = [...myWishesRef.current, created];
            setWishes(prev => [...prev, created]);
            toast.success(`Önskan är ute på kartan! Den syns i ${WISH_LIFETIME_DAYS} dagar — eller tills någon skapar eventet.`);
            discardCreateDraft();
            resetCreateFlow();
        } catch (err) {
            console.error(err);
            toast.error('Kunde inte spara önskan. Försök igen.');
        } finally {
            setCreatingEvent(false);
        }
    }, [pickedLocation, newEventTitle, newEventCategory, newEventDescription, user, openLogin, resetCreateFlow, discardCreateDraft]);

    // Ta bort ett användarskapat event: Firestore-delete (reglerna avgör vem
    // som får) + optimistisk borttagning ur kartan/kortleken. Sitt eget alltid
    // — och ANONYMA TIPS får vem som helst plocka bort, eftersom de saknar
    // ägare som kan städa upp efter sig om någon spammar.
    const handleDeleteOwnEvent = useCallback(async (eventIdOrIds: string | string[]) => {
        try {
            // Reglerna kräver ett uid även för den öppna raderingen, och en
            // besökare som aldrig tipsat har ingen session alls. Hämta en först
            // — är man redan inloggad återanvänds det uid:t oförändrat.
            await ensureTipIdentity();
            // Ett tillfälle i en veckoserie har id "<docId>__2026-08-13" och
            // motsvarar inget eget dokument — dokumentet är seriens bas. Skala
            // av datumsuffixet före raderingen, annars försöker vi ta bort ett
            // dokument som inte finns och hela serien blir kvar på kartan.
            // Profilens rader kan dessutom stå för FLERA dokument (samma event
            // inlagt på flera datum, Stobirk-fallet) — då kommer en lista hit.
            const docIds = [...new Set((Array.isArray(eventIdOrIds) ? eventIdOrIds : [eventIdOrIds])
                .map(id => id.split('__')[0]))];
            for (const docId of docIds) {
                if (isPrivateEventId(docId)) await deletePrivateEvent(privateDocId(docId));
                else await linkEventService.deleteUserEvent(docId);
            }
            // ...och städa bort ALLA tillfällen som hör till dokumenten, inte
            // bara det man råkade ha framme.
            const belongsToDeleted = (id: string) => docIds.some(d => id === d || id.startsWith(`${d}__`));
            myCreatedRef.current = myCreatedRef.current.filter(e => !belongsToDeleted(e.id));
            lastUserEventsRef.current = lastUserEventsRef.current.filter(e => !belongsToDeleted(e.id));
            privateEventsRef.current = privateEventsRef.current.filter(e => !belongsToDeleted(e.id));
            setEvents(prev => prev.filter(e => !belongsToDeleted(e.id)));
            setSelectedEvent(prev => (prev && belongsToDeleted(prev.id) ? null : prev));
            setSavedEventIds(prev => {
                const stale = [...prev].filter(belongsToDeleted);
                if (stale.length === 0) return prev;
                const next = new Set(prev);
                stale.forEach(id => next.delete(id));
                return next;
            });
            toast.success(docIds.length > 1 ? `${docIds.length} event är borttagna.` : 'Eventet är borttaget.');
        } catch (err) {
            const code = createEventErrorCode(err);
            console.warn('[event] raderingen stoppades:', code);
            toast.error(code.includes('permission-denied')
                ? 'Du får inte ta bort det här eventet.'
                : 'Kunde inte ta bort eventet. Försök igen.');
        }
    }, [ensureTipIdentity]);

    // Boosta ett event: startar Stripe Checkout (redirect). featuredUntil sätts
    // först av backend efter genomförd betalning — aldrig härifrån.
    // Nivån (1 dag/vecka/månad) väljs i kortets BoostTierPicker — hit kommer
    // bara det färdiga valet; priset ägs av Stripe/backend (tier → belopp).
    const handleBoostOwnEvent = useCallback(async (eventId: string, choice: BoostChoice) => {
        // Utloggad (eller anonym tips-session — `user` är null då) → inloggnings-
        // modalen, inte ett rött fel. Köpet måste knytas till ett konto man kan
        // komma tillbaka till, men den som just tryckt "Boosta" är den mest
        // köpbenägna personen på sajten — hen ska inte mötas av en återvändsgränd.
        if (!user) { openLogin('Logga in för att boosta eventet'); return; }
        // KREDITDAGAR (4/11): ingen Stripe - backend lägger alla kontots
        // kreditdagar på eventet och svarar direkt. Användareventen + boost-
        // overlayn hämtas om så guldet syns utan att vänta på nästa poll.
        if (choice === 'credit') {
            const t = toast.loading('Lägger på kreditdagarna…');
            try {
                const res = await applyBoostCreditDays(eventId);
                toast.dismiss(t);
                if (res.applied) {
                    toast.success(`Boostat med ${res.days} kreditdag${res.days === 1 ? '' : 'ar'}! Eventet lyfts fram på kartan.`, { icon: <ToastIkon icon={Rocket} tone="guld" /> });
                    linkEventService.refreshUserEvents();
                } else {
                    toast.error('Inga kreditdagar att lägga på.');
                }
            } catch (err) {
                toast.dismiss(t);
                console.error(err);
                toast.error(err instanceof Error ? err.message : 'Kunde inte lägga på kreditdagarna.');
            }
            return;
        }
        const tier = choice;
        try {
            const t = toast.loading('Öppnar betalning…');
            await startEventBoostCheckout(eventId, tier); // redirectar vid succé
            toast.dismiss(t);
        } catch (err) {
            console.error(err);
            toast.error(err instanceof Error ? err.message : 'Kunde inte starta boost.');
        }
    }, [user, openLogin]);

    // Notis-nudge vid första gillningen (en gång per enhet): påminnelserna når
    // bara konton med en sparad FCM-token, och tillstånds-frågan måste komma
    // från en riktig tap — gilla-tappen är den. Bara när frågan går att ställa
    // ('default') och användaren är inloggad (token sparas per konto); annars
    // finns vägen kvar via profilpanelens notis-rad.
    const notisNudgeShownRef = useRef(false);
    const maybeNudgeNotiser = useCallback(() => {
        if (notisNudgeShownRef.current || !user) return;
        if (localStorage.getItem('vadkul_notis_nudge_done')) return;
        if (getNotisStatus() !== 'default') return;
        notisNudgeShownRef.current = true;
        localStorage.setItem('vadkul_notis_nudge_done', '1');
        const uid = user.uid;
        toast((t) => (
            <div className="flex flex-col gap-2">
                <span className="text-sm font-bold">
                    Vill du få en påminnelse 1 h innan dina gillade event börjar?
                </span>
                <div className="flex gap-2">
                    <button
                        type="button"
                        onClick={async () => {
                            toast.dismiss(t.id);
                            const res = await enableEventReminders(uid);
                            if (res === 'on') toast.success('Notiser på!');
                            else if (res === 'denied') toast.error('Notiser är blockerade — tillåt dem för vadkul.se i webbläsarens inställningar.');
                            else toast.error('Kunde inte aktivera notiser. Försök igen.');
                        }}
                        className="px-3.5 py-1.5 rounded-full bg-[#006AA7] hover:bg-[#005590] text-white text-xs font-black transition-colors"
                    >
                        Ja, aktivera notiser
                    </button>
                    <button
                        type="button"
                        onClick={() => toast.dismiss(t.id)}
                        className="px-3.5 py-1.5 rounded-full text-slate-600 hover:bg-slate-100 text-xs font-bold transition-colors"
                    >
                        Nej tack
                    </button>
                </div>
            </div>
        ), { duration: 12000, icon: <ToastIkon icon={Bell} tone="bla" /> });
    }, [user]);

    const handleSaveEvent = (eventId: string) => {
        // Privata event (#460) sparas inte: users-dokumentet är publikt läsbart.
        if (isPrivateEventId(eventId)) return;
        // Gilla kräver konto (Josef 22/8). Navbar-hjärtat är borttaget, så en
        // utloggad gillning hade landat i en localStorage-låda utan väg
        // tillbaka — Sparat-panelen nås numera bara från profilpanelen.
        // Gäller ALLA vägar in hit: hjärtat på kortet OCH svep höger (SPARA).
        if (!user) { openLogin('Logga in för att gilla event'); return; }
        // Gilla-räknaren vid hjärtat (eventStats.likes) - bara när gillningen
        // faktiskt är ny, annars dubbelräknas t.ex. spara-vägar som redan är på.
        if (!savedRef.current.has(eventId)) recordEventLike(eventId, 1);
        setSavedEventIds(prev => {
            const next = new Set(prev);
            next.add(eventId);
            return next;
        });
        // Remove from discarded if it was there
        setDiscardedEventIds(prev => {
            const next = new Set(prev);
            next.delete(eventId);
            return next;
        });
        maybeNudgeNotiser();
    };

    // Sökfiltrering — söker över ALLA dagar (inte bara den valda): man ska kunna
    // hitta "Håkan Hellström" även om konserten är om tre veckor. Matchar titel,
    // plats, arrangör (hostName) samt eventets URL/källa, så att en sökning på
    // t.ex. "tickster" får fram alla event från den plattformen (domänen ligger
    // i url). Utan sökterm gäller dag-/intervallfiltret som vanligt.
    // Matchning + rankning bor i utils/eventSearch (FB-klagomålet 11/9).
    const searchQ = normalizeSearchQuery(searchQuery);
    // "jazz göteborg" (Josef 16/9, användarfeedback): ett ortnamn i början
    // eller slutet tolkas som PLATS och resten som eventsök — träffarna
    // begränsas till CITY_SEARCH_RADIUS_KM runt orten. Ren ortsökning
    // ("göteborg") tolkas inte (city = null) och beter sig som förut.
    const searchParsed = useMemo(() => splitCityFromQuery(searchQ), [searchQ]);
    const searchText = searchParsed.text;
    const searchCity = searchParsed.city;
    // KATEGORIORD ERSÄTTER FILTRET (Josef 20/10, appen först: "söker jag
    // konst växjö ... då ska jag ju få upp allt med konst i växjö" - med 🔥
    // på gav det 0 träffar): består texten bara av kategoriord ("konst",
    // "musik och teater") filtrerar söket på DE kategorierna i stället för
    // kartfiltrets kategorier/🔥/källa, och textmatchningen hoppas över.
    const searchCategories = useMemo(() => parseCategoryQuery(searchText), [searchText]);
    const categorySearch = searchCategories.size > 0;
    // Sökningen matchar arrangör (hostName) och kortets url — fält som bor i
    // det lazy-laddade kortlagret. Första söktermen hämtar in det (idempotent),
    // så en sökning på "Håkan Hellström"/arrangör inte missar oladdade fält.
    useEffect(() => {
        if (searchQ) {
            linkEventService.requestCards();
            // Sökningen går över ALLA dagar ("Håkan Hellström om tre veckor")
            // — fönsterdatat räcker inte, hämta hela tidslinjen. Och över
            // hela landet: rutorna runt kartan räcker inte heller.
            linkEventService.requestFullTimeline();
            void linkEventService.requestNationwide();
        }
    }, [searchQ]);
    // Arrangörsfiltret behöver också värdnamnen (kortlagret) och hela
    // tidslinjen - deras event ligger ofta veckor fram.
    const organizerSlug = mapOrganizer?.slug ?? null;
    useEffect(() => {
        if (!organizerSlug) return;
        linkEventService.requestFullTimeline();
        let alive = true;
        // Arrangörens event finns var som helst i landet — rutorna runt
        // kartan räcker inte. Redo när BÅDE kortlagret och landslagret landat.
        Promise.all([linkEventService.requestCards(), linkEventService.requestNationwide()])
            .then(() => { if (alive) setOrganizerCardsReady(true); });
        return () => { alive = false; };
    }, [organizerSlug]);
    // Ny arrangör = börja om på Alla.
    useEffect(() => { setOrganizerAll(true); }, [organizerSlug]);
    // Vecka/Dag följer dagväljarens vanliga dayRangeDays.
    const organizerRange: OrganizerRange = organizerAll ? 'all' : dayRangeDays >= WEEK_RANGE_MIN_DAYS ? 'week' : 'day';
    const organizerDays = organizerRange === 'week' ? 7 : 1;
    // Arrangörens KOMMANDE event, alla dagar (samma urval som arrangörssidan
    // - utils/organizerPages). null utan arrangörsfilter.
    const organizerEvents = useMemo(() => {
        if (!organizerSlug) return null;
        const nowMs = Date.now();
        return events.filter(evt => isFromOrganizer(evt.hostName, evt.id, organizerSlug) && !isEventPast(evt, nowMs));
    }, [events, organizerSlug]);
    // "Fler från samma arrangör"-raden i kortet (6/10): det VALDA eventets
    // arrangör, över ALLA laddade dagar (kortets events-prop är dagfiltrerad).
    // Max 12 i tidsordning. Har arrangören en arrangörssida används SIDANS
    // urval (isFromOrganizer) + direktlänken dit; annars (biljettplattformar,
    // opt-in-källor, användarskapade) matchas på VÄRDNAMNET rakt av och
    // länken utelämnas — raden ska synas även utan sida (Josef 6/10: "ser
    // inte den arrangörslistan"). hostName landar när kortlagret mergats
    // (kortet begär det vid mount).
    const cardOrganizerRow = useMemo(() => {
        if (!selectedEvent) return null;
        const name = (selectedEvent.hostName ?? '').replace(/\s+/g, ' ').trim();
        const slug = selectedEvent.userCreated ? null : organizerPageSlug(selectedEvent.hostName, selectedEvent.id);
        if (!slug && name.length < 3) return null;
        const nameNorm = name.toLowerCase();
        const sameHost = (evt: LinkEvent) => slug
            ? isFromOrganizer(evt.hostName, evt.id, slug)
            : (evt.hostName ?? '').replace(/\s+/g, ' ').trim().toLowerCase() === nameNorm;
        const nowMs = Date.now();
        const rows = events
            .filter(evt => evt.id !== selectedEvent.id && sameHost(evt) && !isEventPast(evt, nowMs))
            .sort((a, b) => (a.time?.getTime() ?? 0) - (b.time?.getTime() ?? 0))
            .slice(0, 12);
        // Med arrangörssida visas sektionen ÄVEN utan fler laddade event
        // (7/10 kväll: "jag måste ju kunna gå till alla som är på
        // arrangörssidan ifrån eventkortet"). Men bara när sidan FINNS: har
        // allt varit eller saknar plats svarar den 404 (#514).
        const pageSlug = slug && hasOrganizerPage([selectedEvent, ...rows]) ? slug : null;
        if (rows.length === 0 && !pageSlug) return null;
        return { slug: pageSlug, name: name || organizerNameFromSlug(slug ?? '') || 'arrangören', rows };
    }, [selectedEvent, events]);
    // Ligger eventet i perioden som börjar `offset` dagar fram och är `days`
    // dagar lång? Samma dygnsgränser som periodSlice (lokal midnatt).
    const inPeriod = useCallback((evt: LinkEvent, offset: number, days: number) => {
        const start = new Date();
        start.setHours(0, 0, 0, 0);
        start.setDate(start.getDate() + offset);
        const end = new Date(start);
        end.setDate(end.getDate() + days);
        return !!evt.time && evt.time >= start && evt.time < end;
    }, []);
    const searchFilteredEvents = useMemo(() => {
        if (!searchQ && !organizerEvents) return filteredEvents;
        // Arrangören först: alla deras event, eller perioden i Vecka/Dag.
        const base = organizerEvents
            ? (organizerRange === 'all' ? organizerEvents : organizerEvents.filter(evt => inPeriod(evt, dayOffset, organizerDays)))
            : events;
        if (!searchQ) return base;
        const inCity = searchCity
            ? base.filter(evt => hasValidCoords(evt)
                && haversineKm(searchCity.lat, searchCity.lng, evt.lat, evt.lng) <= CITY_SEARCH_RADIUS_KM)
            : base;
        // Samma träffmängd som kortets rankade lista (21/10): rena länk-
        // träffar bara när inget annat träffar, så kartan inte tänder UUID-
        // brus som listan inte visar.
        return searchText && !categorySearch ? filterSearchMatches(inCity, searchText) : inCity;
    }, [events, filteredEvents, searchQ, searchText, searchCity, categorySearch, organizerEvents, organizerRange, inPeriod, dayOffset, organizerDays]);
    // Brickans namn: det riktiga värdnamnet så fort ett event matchat (länken
    // bär bara sluggen), annars en läsbar reserv ur sluggen.
    // Ur ALLA arrangörens event, inte bara periodens - en tom dag ska inte
    // byta namnet mot reserven.
    const organizerName = useMemo(() => {
        if (!mapOrganizer) return null;
        if (mapOrganizer.name) return mapOrganizer.name;
        const hit = organizerEvents?.find(e => e.hostName);
        return hit?.hostName?.replace(/\s+/g, ' ').trim() ?? organizerNameFromSlug(mapOrganizer.slug);
    }, [mapOrganizer, organizerEvents]);

    // Opt-in-källor (Svenska kyrkan/PRO) har väldigt många event och är
    // avstängda som default: deras event GÖMS tills användaren själv kryssar i
    // källan (profilpanelens "Visa även"). 🧸 Familj & barn beter sig likadant
    // (familyOptIn). KATEGORIFILTRET (mapCategories, sökpanelen sedan 16/9,
    // flerval 6/10) smalnar allt annat till de valda kategorierna — även
    // ikryssade opt-in-källor. matchesFilterFor tar kategorimängden som
    // argument, så kategoriradens siffror räknar "vad visas om jag trycker
    // här" med exakt samma regler (en enelements-mängd per chip). `popular`
    // = 🔥-läget; sökets kategoriord (20/10) skickar false - de ersätter 🔥.
    // `sources` = källorna som räknas som ikryssade; kartans inzoomade lager
    // (#240, matchesInzoomFilter nedan) skickar in kyrkan, PRO och Korpen.
    // `jul` = 🎄-läget (#272), samma plats i reglerna som 🔥.
    const matchesFilterFor = useCallback((evt: LinkEvent, cats: ReadonlySet<string> | null, source: string | null = null, popular: boolean = popularOnly, sources: ReadonlySet<string> = selectedCategories, jul: boolean = julOnly) => {
        // Användarskapade event är sajtens kärna → de syns ALLTID och kringgår
        // hela filtret, även ett aktivt kategorival.
        if (evt.userCreated) return true;
        const cat = categoryKeyOf(evt);
        const hasCats = !!cats && cats.size > 0;
        // 🔥 Populära: ENSAMT smalnar det allt som förut - regeln före
        // källgrinden så även en ikryssad opt-in-källa filtreras (deras event
        // är aldrig pop, pipelinen vetar dem). IHOP MED KATEGORIER är 🔥 en
        // UNION (ägarbeslut 11/10, Josef: "om jag väljer populära och scen,
        // så ska det vara både scen och populära, inte bara de populära inom
        // scen"): populära event visas UTÖVER de valda kategorierna.
        // Bypass-mängden bor i utils/popularFilter.
        // 🎄 JUL (#272) är ett läge av samma slag: ensamt smalnar det till
        // julevent, ihop med 🔥 och/eller kategorier är allt en union
        // (utils/julFilter passesModeFilter).
        const passesPop = passesModeFilter(evt, popular, jul);
        const unionPop = (popular || jul) && hasCats && passesPop;
        if (!passesPop && !(hasCats && cats.has(cat))) return false;
        const src = classifySource(evt.url || evt.id);
        // Fler-källan (16/9): BARA den källans event — och de visas även om
        // källan inte är ikryssad i profilen; valet är ju just att se den.
        if (source) return src === source;
        if (hasCats && !cats.has(cat) && !unionPop) return false;
        // Special-källa: syns bara om den är ikryssad (ingår inte i "visa alla").
        // Inzoomat på kartan räknas kyrkan, PRO och Korpen som ikryssade (#240).
        if (src) return sources.has(src);
        // Familj & barn: bara exakt kategori 'family' berörs — breda event som
        // passar både barn och vuxna klassas som music/party av pipelinen och
        // göms aldrig här. Väljer man Familj-chippet vill man se dem.
        if (familyOptIn && cat === 'family') return selectedCategories.has('family') || (hasCats && cats.has('family'));
        return true;
    }, [selectedCategories, familyOptIn, popularOnly, julOnly]);
    // Under en kategorisökning ("konst växjö") gäller SÖKETS kategorier i
    // stället för kartfiltrets - kartan, listan och stadsraden följer söket,
    // och det valda eventet räknas inte som bortfiltrerat. Opt-in-källorna
    // och familjegrinden gäller som förut.
    const matchesFilter = useCallback(
        (evt: LinkEvent) => (categorySearch
            ? matchesFilterFor(evt, searchCategories, null, false, selectedCategories, false)
            : matchesFilterFor(evt, mapCategories, mapSource)),
        [matchesFilterFor, mapCategories, mapSource, categorySearch, searchCategories, selectedCategories],
    );
    // KYRKAN, PRO OCH KORPEN INZOOMAT (#240, ägarbeslut 15/11, utils/
    // optInZoom): samma regler som matchesFilter, men med de tre källorna som
    // om de vore ikryssade - kategori och 🔥 gäller dem som för en ikryssad
    // källa. Används bara för kartans markörer (mapEvents nedan) och för om
    // det öppna kortet räknas som bortfiltrerat. Listan man scrollar,
    // siffrorna, populärt och stadsrutan går genom matchesFilter som förut.
    const inzoomSources = useMemo(() => withInzoomSources(selectedCategories), [selectedCategories]);
    const matchesInzoomFilter = useCallback(
        (evt: LinkEvent) => (categorySearch
            ? matchesFilterFor(evt, searchCategories, null, false, inzoomSources, false)
            : matchesFilterFor(evt, mapCategories, mapSource, popularOnly, inzoomSources, julOnly)),
        [matchesFilterFor, mapCategories, mapSource, popularOnly, julOnly, categorySearch, searchCategories, inzoomSources],
    );

    // Kategorifiltret appliceras sist i kedjan: dag → sök → kategori.
    const visibleEvents = useMemo(
        () => searchFilteredEvents.filter(matchesFilter),
        [searchFilteredEvents, matchesFilter],
    );
    // Kartans markörer: utzoomat exakt visibleEvents (samma referens), från
    // OPT_IN_MAP_MIN_ZOOM (13 sedan #386) även kyrkan, PRO och Korpen. Beror
    // bara på om gränsen är passerad, inte på varje zoomsteg, så kartan bygger
    // om sina lager en gång när gränsen passeras.
    const optInOnMap = optInSourcesOnMapAt(mapZoom);
    const mapEvents = useMemo(
        () => mapEventsFor(optInOnMap, visibleEvents, searchFilteredEvents, matchesInzoomFilter),
        [optInOnMap, visibleEvents, searchFilteredEvents, matchesInzoomFilter],
    );
    // Bannern: arrangörens TOTALA antal kommande event (alla dagar, hela
    // landet, samma filter som kartan) - Josef 30/9: "där uppe ska det
    // totala stå". Väljarens siffror räknar i stället kartvyn
    // (organizerCounts, efter inMapView nedan).
    const organizerTotal = useMemo(
        () => (organizerEvents ? organizerEvents.filter(matchesFilter).length : 0),
        [organizerEvents, matchesFilter],
    );
    // Siffrorna i arrangörsläget är klara först när BÅDE värdnamnen (kort-
    // lagret) och hela tidslinjen landat - annars klättrar de (27 -> 47)
    // medan resten av veckorna laddas. Till dess visas "…".
    const organizerCountsReady = organizerCardsReady && timelineHorizonMs === null && nationwideNow;
    // Väljaren i arrangörsläget: från Alla -> den dag/vecka väljaren står
    // på; därefter växlar den dag <-> vecka som vanligt (utan zoomlåset -
    // arrangörens vecka är ingen områdesvy).
    const handleOrganizerPickerTap = useCallback(() => {
        setPulseSuppressed(true);
        startTransition(() => {
            if (organizerAll) setOrganizerAll(false);
            else setDayRangeDays(d => (d >= WEEK_RANGE_MIN_DAYS ? 1 : 7));
        });
    }, [organizerAll]);
    const handleSelectOrganizerAll = useCallback(() => {
        setPulseSuppressed(true);
        startTransition(() => setOrganizerAll(true));
    }, []);

    // Träfflistans ordning: titelns början → ord i titeln → mitt i titeln →
    // plats → arrangör → bara URL, tid inom varje nivå. Egen lista — kartan
    // och eventkortet får visibleEvents i tidsordning som förut.
    const searchResults = useMemo(
        () => (searchQ ? rankSearchResults(visibleEvents, searchText) : []),
        [visibleEvents, searchQ, searchText],
    );

    // Antal synliga event för dagen (efter kategori-/källfilter). Speglar kartan.
    const dayEventCount = visibleEvents.length;

    /**
     * STADSTRÄFFAR i sökrutan. Söker man "Hudiksvall" vill man till Hudiksvall
     * — inte bläddra i en lista med enskilda event (användarkommentar 10/8).
     * Ligger därför överst i träfflistan, före eventen.
     *
     * Antalet gäller den närmaste veckan inom CITY_SEARCH_RADIUS_KM från
     * centrum: man ska kunna se om det är värt att åka dit INNAN man klickar,
     * och en tunn ort ska säga det rakt ut i stället för att låta en flyga till
     * en tom karta. Räknebasen speglar ALLTID kartfiltret (matchesFilter,
     * Josef 31/8 — förr räknades dolda opt-in-källor/Korpen med utan eget val,
     * och siffran ljög då mot kartan, se areaCounts). Tills aggregaten landat
     * är antalet null ("Räknar…"), annars hade en halvfylld lista påstått att
     * orten var tom.
     */
    const cityHits = useMemo(() => {
        // "jazz göteborg": den tolkade orten är ENDA stadsraden, och siffran
        // räknar bara träffarna för resten av texten där (16/9).
        const matches = searchCity ? [searchCity] : searchCities(searchQuery);
        if (matches.length === 0) return [];
        const start = new Date(); start.setHours(0, 0, 0, 0);
        const end = new Date(start); end.setDate(end.getDate() + 7);
        const matchText = searchCity && searchText ? searchText : undefined;
        // Hela landet krävs (sökningen begär det) — med bara rutorna runt
        // kartan hade en annan ort räknats som tom.
        const week = eventsSettled && nationwideNow
            ? events.filter(evt =>
                matchesFilter(evt) && hasValidCoords(evt) && evt.time >= start && evt.time < end)
            : null;
        // Kategoriord räknas av matchesFilter (sökets kategorier); fritt
        // sökord med samma träffregel som listan.
        const pool = week && matchText && !categorySearch ? filterSearchMatches(week, matchText) : week;
        return matches.map(city => {
            const inCity = pool
                ? pool.filter(evt => haversineKm(city.lat, city.lng, evt.lat, evt.lng) <= CITY_SEARCH_RADIUS_KM)
                : null;
            return {
                city,
                matchText,
                weekCount: inCity ? inCity.length : null,
                // EN stad = stadsskärmen i söket (#370): veckans event blir
                // brickorna på stadens kartbild.
                ...(matches.length === 1 && inCity ? { sample: cityCardSample(inCity) } : {}),
            };
        });
    }, [searchQuery, searchCity, searchText, categorySearch, events, eventsSettled, nationwideNow, matchesFilter]);

    // Tidsfönstret: visas en dag bortom den laddade horisonten är datat inte
    // "settled" för den vyn — kartan visar sin vanliga "Laddar fler event…"-
    // chip (och "Inga event"-popupen hålls tillbaka) tills fulla tidslinjen
    // landat. ensureTimelineCovers-effekten uppe vid dagvalet har redan
    // begärt den (timelineHorizonMs deklareras där).
    const eventsSettledForView = useMemo(() => {
        if (!eventsSettledHere) return false;
        if (timelineHorizonMs == null) return true;
        const end = new Date();
        end.setHours(0, 0, 0, 0);
        end.setDate(end.getDate() + dayOffset + dayRangeDays);
        return end.getTime() <= timelineHorizonMs;
    }, [eventsSettledHere, timelineHorizonMs, dayOffset, dayRangeDays]);

    // FÖRBAKNINGS-underlag till kartan (Josef 13/9 "gör det också"): nästa och
    // föregående periods event genom SAMMA kedja som kartans events-prop
    // (periodSlice → matchesFilter; söket hoppas över — det bara smalnar, och
    // ett överskott av förbakade bilder är ofarligt). V2Map bakar bildernas i
    // idle-tid (prebakeEvents-effekten) så ett dagsteg möter en varm bildcache.
    // Väntar tills vyns data satt sig — förbaka inte halvlandade listor.
    const prebakeEvents = useMemo(() => {
        if (!eventsSettledForView) return null;
        // EN lista PER PERIOD — slås de ihop grupperar kartan tvärs över
        // perioderna och bakar fel count-badgar/cykler (se prop-kommentaren).
        // Inzoomat bakas kyrkan, PRO och Korpen med, som på kartan (#240).
        const passes = optInOnMap ? matchesInzoomFilter : matchesFilter;
        const slices = [periodSlice(dayOffset + effectiveRangeDays).filter(passes)];
        if (dayOffset > 0) {
            slices.push(periodSlice(Math.max(0, dayOffset - effectiveRangeDays)).filter(passes));
        }
        return slices;
    }, [eventsSettledForView, periodSlice, dayOffset, effectiveRangeDays, matchesFilter, optInOnMap, matchesInzoomFilter]);

    // Veckoalternativet (dagväljaren, veckogenvägen i navbaren och erbjudandet
    // i tom-läget) låses upp först när man zoomat in till stadsnivå — se
    // konstantblocket ovanför HomePage.
    const weekUnlocked = mapZoom !== null && mapZoom >= WEEK_VIEW_MIN_ZOOM;
    // Spegel för handleToggleTourRange (stadsrutans klick) — den är deklarerad
    // långt ovanför, uppe i bildspels-blocket.
    weekUnlockedRef.current = weekUnlocked;

    // Fullfölj stadsrutans "visa veckan"-klick från utzoomat läge (31/8): när
    // auto-inzoomningen (weekZoomInTrigger) fört zoomen över tröskeln slår vi
    // om till veckan. Flaggan har kort livstid (timeouten i handlern) så en
    // avbruten inzoomning inte växlar period vid en senare egen zoom.
    useEffect(() => {
        if (!weekUnlocked || !pendingWeekZoomRef.current) return;
        pendingWeekZoomRef.current = false;
        startTransition(() => setDayRangeDays(7));
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [weekUnlocked]);

    /**
     * Är stadsrutans växel låst just nu? Sant bara på väg TILL veckan medan man
     * är utzoomad — tillbaka till dagen går alltid. Styr hjälpraden i rutan:
     * sedan 31/8 betyder "låst" inte dött klick utan att klicket zoomar in
     * till veckan åt en (handleToggleTourRange) — raden ska säga det.
     */
    const tourRangeToggleLocked = dayRangeDays < WEEK_RANGE_MIN_DAYS && !weekUnlocked;

    /** Perioden prompten pratar om — "idag"/"imorgon"/veckodagen, eller
     *  "i veckan" när veckoläget är det som är tomt. */
    const promptDayLabel = useMemo(() => {
        if (dayRangeDays >= WEEK_RANGE_MIN_DAYS) return 'i veckan';
        if (dayOffset === 0) return 'idag';
        if (dayOffset === 1) return 'imorgon';
        const d = new Date();
        d.setDate(d.getDate() + dayOffset);
        return `på ${d.toLocaleDateString('sv-SE', { weekday: 'long' })}`;
    }, [dayOffset, dayRangeDays]);

    /**
     * Öppna skapa-modalen direkt på den plats man tittar på, i tips- eller
     * arrangörsläge. Går via 'editing' (inte 'placing') — platsen är redan
     * känd, och ett extra placerings-varv mellan besvikelse och formulär
     * tappar folk. Tiden blir nästa hela timme på idag, annars kl 18 vald dag.
     */
    const startCreateHere = useCallback((role: 'host' | 'tip') => {
        if (!mapCenterRef.current) return;
        setFulfillingWish(null);
        setCreateKind('event');
        setNewEventRole(role);
        setPickedLocation(mapCenterRef.current);
        setNewEventTitle('');
        setNewEventPlace('');
        setNewEventPrice('');
        setNewEventDescription('');
        setNewEventUrl('');
        setNewEventHost('');
        setNewEventCategory('other');
        const t = new Date();
        t.setDate(t.getDate() + dayOffset);
        t.setMinutes(0, 0, 0);
        if (dayOffset !== 0) t.setHours(18);
        else t.setHours(t.getHours() + 1);
        const pad = (n: number) => String(n).padStart(2, '0');
        setNewEventTime(`${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(t.getDate())}T${pad(t.getHours())}:${pad(t.getMinutes())}`);
        restoreCreateDraft(role);
        setCreationMode('editing');
    }, [dayOffset, restoreCreateDraft]);
    /** Tom-promptens knapp: tipsa om något man VET händer (inget konto krävs). */
    const startTipHere = useCallback(() => startCreateHere('tip'), [startCreateHere]);

    // Välkomstmodalens siffror gäller HELA SVERIGE ("N event den närmaste
    // veckan i hela Sverige"), men kartan laddar bara området runt sig
    // (rutläget). Landets antal per dag kommer därför från servern (~1 kB)
    // när rutan öppnas; användarskapade event (som kartan alltid har för
    // hela landet) läggs på. Tills svaret landat — eller om landslagret
    // ändå är inne — räknas kartans egna event som förut.
    const [nationalDayCounts, setNationalDayCounts] = useState<Record<string, number> | null>(null);
    useEffect(() => {
        if (!welcomeOpen || nationalDayCounts) return;
        let alive = true;
        linkEventService.fetchNationalDayCounts().then((c) => { if (alive && c) setNationalDayCounts(c); });
        return () => { alive = false; };
    }, [welcomeOpen, nationalDayCounts]);
    const countFromToday = useCallback((days: number) => {
        const start = new Date();
        start.setHours(0, 0, 0, 0);
        const end = new Date(start);
        end.setDate(end.getDate() + days);
        const inRange = (evt: LinkEvent) => evt.time >= start && evt.time < end;
        if (!nationalDayCounts || nationwideNow) return events.filter(inRange).length;
        return sumDayCounts(nationalDayCounts, start, days)
            + events.filter(evt => evt.userCreated && inRange(evt)).length;
    }, [events, nationalDayCounts, nationwideNow]);
    // Antal event totalt för idag (oavsett filter) för välkomstmodalen
    const todayEventCount = useMemo(() => countFromToday(1), [countFromToday]);

    // Antal event den närmaste veckan (oavsett filter) — välkomstmodalens
    // huvudsiffra (Josef 11/8): dagssiffran sålde inte databasens storlek,
    // veckovolymen gör det.
    const weekEventCount = useMemo(() => countFromToday(7), [countFromToday]);

    // ("Börjar inom en timme"-räknaren i välkomstmodalen är borttagen —
    // ägarbeslut 26/8: rutan ska inte visa den infon.)

    /**
     * ENDA GEO-REGELN I HELA GRÄNSSNITTET (Josef 9/8): varje tal räknar det som
     * ligger i KARTANS RUTA. Utzoomad över Sverige ÄR vyn Sverige och talet blir
     * landets; över Växjö blir det Växjös. Inget läge att hålla reda på, och
     * arean går att kontrollera med ögonen — den ÄR skärmen.
     *
     * Förut betydde samma siffra tre olika saker: hela Sverige i dagsläget,
     * 60 km-radie i veckoläget och vyn under bildspelet — "8 idag" blev "908
     * idag" så fort man stängde av bildspelet, utan att något flyttat sig.
     *
     * Event utan koordinater räknas inte: de kan inte ligga i en vy.
     */
    const inMapView = useCallback((evt: LinkEvent) => (
        !!mapBounds && hasValidCoords(evt)
        && evt.lat! >= mapBounds.south && evt.lat! <= mapBounds.north
        && evt.lng! >= mapBounds.west && evt.lng! <= mapBounds.east
    ), [mapBounds]);

    // Dagväljarens siffror i arrangörsläget (Alla / Idag / Hela veckan):
    // arrangörens event I KARTVYN, precis som väljarens vanliga siffror
    // räknar kartrutan (Josef 30/9: "nere ... ska det bara vara de vi ser i
    // vår viewport"). Totalen står i bannern (organizerTotal).
    const organizerCounts = useMemo(() => {
        if (!organizerEvents) return null;
        const shown = organizerEvents.filter(evt => matchesFilter(evt) && inMapView(evt));
        return {
            all: shown.length,
            week: shown.filter(evt => inPeriod(evt, dayOffset, 7)).length,
            day: shown.filter(evt => inPeriod(evt, dayOffset, 1)).length,
        };
    }, [organizerEvents, matchesFilter, inMapView, inPeriod, dayOffset]);

    // ── Nästa-bläddringen håller sig till det man SER ───────────────────────
    /**
     * Vad kortet ser (Josef 2/9: "bara gå till dem som visas i bild — kartan
     * ska aldrig hoppa iväg"): inom kartrutan OCH ovanför kortets peek-höjd
     * (utils/viewportTour — brickor bakom kortet syns inte). Strängare än
     * inMapView ovan, som är stadsrutans/kategorikolumnens mått och räknar
     * hela rutan.
     */
    const inTourView = useCallback((evt: LinkEvent) => (
        hasValidCoords(evt) && isInVisibleMapArea(evt.lat, evt.lng, mapBounds, TOUR_CARD_COVER_FRACTION)
    ), [mapBounds]);

    // När dagen/intervallet byts: har man ett kort uppe följer det med till
    // den nya dagen — närmast KARTANS MITT bland eventen I BILD (Josef 2/9;
    // förut bland hela dagens event, vilket kunde landa på något utanför
    // vyn). Finns inget i bild: hela dagens lista som förut. Kameran står
    // still (daySwitchNonce → V2Maps "stå still"-fönster). Bara vid byte,
    // inte vid varje Firestore-uppdatering. Det här är också landningen för
    // Nästa-knappens automatiska dagbyte (EventCard advanceToNextDay).
    useEffect(() => {
        const dayKey = `${dayOffset}:${dayRangeDays}:${organizerRange}`;
        if (prevDayKey.current === null) {
            prevDayKey.current = dayKey;   // första varvet: ingen byte
        } else if (prevDayKey.current !== dayKey) {
            prevDayKey.current = dayKey;
            // Ett begärt landningsevent (kortets Bakåt/Nästa över ett dagbyte)
            // gäller bara DETTA byte — läs och nolla oavsett vad som händer nedan.
            const wantedId = daySwitchSelectIdRef.current;
            daySwitchSelectIdRef.current = null;
            // Ett eget val (djuplänk/sökträff) har redan valt eventet på den här
            // dagen: rör varken valet eller kameran — precis som när prevDayKey
            // förr förhandsskrevs och bytet aldrig syntes här. Förbrukas vid
            // nästa byte oavsett vems det var (samma dag = inget byte; då
            // ligger märkningen kvar ofarligt tills dagen byts).
            const ownSwitch = ownDaySwitchRef.current;
            ownDaySwitchRef.current = null;
            if (ownSwitch === dayOffset) return;
            // Bildspelets blink växlar dag↔vecka en gång i halvsekunden. Det ska bara
            // ändra vad kartan VISAR — inte öppna ett eventkort per blink.
            if (tourPlayingRef.current) return;
            // Har man INGET kort uppe ska ett dag/vecka-byte inte trolla fram
            // ett (Josef 9/8) — kartan ska bara byta vad den visar. Kort öppnas
            // när man själv klickar på en bricka.
            if (selectedEventRef.current) {
                // I arrangörsläget är det arrangörens event som gäller, inte
                // dagens alla event (annars kunde bytet landa på någon annans).
                const pool = organizerSlug ? visibleEvents : filteredEvents;
                const wanted = wantedId ? pool.find(e => e.id === wantedId) ?? null : null;
                if (wanted) {
                    // Bakåt/Nästa över ett dagbyte: landa på just det event man
                    // stod på där (Josef 2/9). Finns det inte längre i dagens
                    // lista → närmast mitten i bild som vid ett vanligt byte.
                    setSelectedEvent(wanted);
                } else {
                    const nowMs = Date.now();
                    const inView = visibleEvents.filter(e =>
                        inTourView(e) && !discardedEventIds.has(e.id) && !isEventPast(e, nowMs));
                    setSelectedEvent(pickNearestToPoint(mapCenterRef.current, inView.length > 0 ? inView : pool));
                }
            }
            setDaySwitchNonce(n => n + 1);
        }
    }, [filteredEvents, visibleEvents, inTourView, discardedEventIds, dayOffset, dayRangeDays, organizerRange, organizerSlug]);

    /**
     * NÄSTA DAG FÖR BLÄDDRINGEN (Josef 2/9): har man klickat sig igenom alla
     * event i bild går Nästa vidare till nästa dag som HAR något i bild —
     * tomma dagar hoppas över, i hela perioder (sju i veckovyn). null = inget
     * mer inom datahorisonten → Nästa-knappen släcks. Samma villkor som
     * kortets pool (i bild, kategorifiltret, inte bortsvept, inte passerat)
     * så dagen vi landar på garanterat har något att välja. Under en sökning
     * är dagbegreppet redan satt ur spel (träffar från alla dagar) → null.
     */
    const nextTourDayOffset = useMemo(() => {
        if (!mapBounds || searchQuery.trim()) return null;
        // Arrangörsläget: Alla har inga dagar att stega i; Vecka/Dag stegar
        // bara till perioder där ARRANGÖREN har något i bild.
        if (organizerEvents && organizerRange === 'all') return null;
        const nowMs = Date.now();
        const nowDate = new Date(nowMs);
        const offsets: number[] = [];
        for (const evt of organizerEvents ?? events) {
            if (!inTourView(evt) || discardedEventIds.has(evt.id) || !matchesFilter(evt) || isEventPast(evt, nowMs)) continue;
            offsets.push(dayOffsetOf(evt.time, nowDate));
        }
        return nextPeriodWithEvents(offsets, dayOffset, organizerEvents ? organizerDays : effectiveRangeDays);
    }, [mapBounds, searchQuery, events, inTourView, discardedEventIds, matchesFilter, dayOffset, effectiveRangeDays, organizerEvents, organizerRange, organizerDays]);

    // Vilken stad kartrutan senast MÄTTES under — stadsrutans vakt mot att visa
    // förra stadens siffror under den nya stadens namn (se areaCounts).
    // Samma värde ⇒ React bailar ur utan omrendering, så en zoom eller
    // panorering kostar ingenting extra.
    const [boundsCityKey, setBoundsCityKey] = useState<number | null>(null);
    const cityTourKeyRef = useRef<number | null>(null);
    cityTourKeyRef.current = cityTourTarget?.key ?? null;
    useEffect(() => { setBoundsCityKey(cityTourKeyRef.current); }, [mapBounds]);
    // TYST LANDNING (sameCityView i V2Map): står kameran redan i stadens vy
    // flyttas den inte → ingen moveend → rutan mättes aldrig om under det nya
    // hoppets nyckel, och areaCounts stod kvar på null — stadsrutan "…" och
    // ingen "Inget här idag"-banner förrän man drog i kartan (Josef 10/9).
    // Landningskvittot betyder att vyn ÄR stadens, så rutan gäller för
    // nyckeln. Bara för PÅGÅENDE hopp — ett sent kvitto från ett tidigare hopp
    // får inte skriva över ett nyare.
    useEffect(() => {
        if (landedTourKey != null && landedTourKey === cityTourKeyRef.current) setBoundsCityKey(landedTourKey);
    }, [landedTourKey]);

    // ── Stadsrutan + kategorikolumnen ────────────────────────────────────────
    /**
     * Stadsrutans BÅDA siffror (vald dag och hela veckan). Räknas ALLTID —
     * rutan står numera uppe hela tiden (Josef 10/8), oavsett om skyltarna är
     * på — och oberoende av pulsen; bara markeringen flyttar sig mellan dem.
     *
     * Geo-avgränsningen är KARTANS RUTA — samma `inMapView` som allt annat,
     * så siffran alltid betyder "det du ser". Utzoomad över Sverige ÄR vyn
     * Sverige och talen blir landets.
     *
     * Räknas ur RÅA `events`, inte ur dagens/veckans redan filtrerade listor:
     * veckolistan bär kartans render-tak kring kartans mitt, och den mitten är
     * under flygningen fortfarande förra staden — det fick siffran att blinka
     * "0 event" varje gång kameran lyfte.
     */
    const areaCounts = useMemo(() => {
        if (!mapBounds) return null;
        // Kartrutan hinner efter kameran vid ett stadsbyte (hoppet ligger
        // ~300 ms bakom stadsöverlägget och moveend är debouncat) — då beskriver
        // den fortfarande FÖRRA staden. Visa "…" tills rutan mätts under den
        // stad som står i rubriken. Zoom och panorering rör inte nyckeln, så
        // siffrorna får uppdatera sig fritt medan man utforskar.
        if (cityTourTarget && boundsCityKey !== cityTourTarget.key) return null;
        // Rutläget: vyns rutor inte hämtade än → "…", inte 0 (allt som
        // läser null — tom-/allt-har-varit-prompterna, veckoerbjudandet,
        // auto-hoppet till imorgon — väntar då in datat).
        if (!areaLoaded) return null;
        const start = new Date();
        start.setDate(start.getDate() + dayOffset);
        start.setHours(0, 0, 0, 0);
        const until = (days: number) => {
            const end = new Date(start);
            end.setDate(end.getDate() + (days - 1));
            end.setHours(23, 59, 59, 999);
            // Siffran speglar ALLTID kartfiltret (Josef 31/8). Den gamla
            // regeln "utan kategori-val räknas allt med" räknade även dolda
            // opt-in-källor OCH knapplösa Korpen — Växjö sa "39 idag" medan
            // kartan visade 9 (och att kryssa I källorna SÄNKTE siffran,
            // eftersom ett val slog på filtret som tog bort Korpen). Rutan
            // får aldrig lova event man inte kan se på kartan.
            return events.filter(evt =>
                evt.time >= start && evt.time <= end
                && matchesFilter(evt)
                && inMapView(evt),
            );
        };
        const day = until(1);
        const week = until(7);
        // allPastAt = klockslaget då periodens SISTA event slocknar (latestPastAt,
        // samma "har varit"-gräns som kartans dämpning). Infinity = något i
        // perioden passerar aldrig. Talet driver allt-har-varit-prompten nedan
        // utan att någon lista behöver räknas om per sekund.
        return {
            day: day.length,
            week: week.length,
            dayAllPastAt: latestPastAt(day),
            weekAllPastAt: latestPastAt(week),
        };
    }, [cityTourTarget, mapBounds, boundsCityKey, areaLoaded, inMapView, dayOffset, events, matchesFilter]);

    /**
     * Får en botten-prompt synas just nu? Delad grind för BÅDA prompterna
     * ("inget här" och "allt har varit") — de sitter på samma plats och ska
     * lyda samma tystnad.
     *
     * Laddningsgrinden är två signaler, inte en: eventsSettled (det DEFINITIVA
     * "aggregaten är hämtade"-beskedet — dayCountReady duger inte, den tänds
     * redan vid första delbatchen) OCH mapPainted (prickarna är utritade).
     * Utan den andra hann prompten påstå "inget här" medan ladda-pillen
     * fortfarande sa "Ritar ut eventen…".
     *
     * Under bildspelet skulle prompten blinka in och ut i takt med dag↔vecka-
     * växlingen (en småstad är ofta tom just idag men inte i veckan) — håll
     * tyst, besökaren har inte valt den här platsen. Utöver det: tyst så fort
     * något annat pågår — skapa-flödet, ett öppet kort eller en aktiv sökning.
     */
    const promptContextQuiet = useMemo(() => (
        eventsSettledHere && mapPainted && !tourPlaying
        && creationMode === 'idle' && !selectedEvent && !selectedWish
        && !searchQuery.trim()
    ), [eventsSettledHere, mapPainted, tourPlaying, creationMode, selectedEvent, selectedWish, searchQuery]);

    /**
     * "Här händer ingenting"-läget: stadsrutans siffra för valt läge är NOLL.
     * Det är i den sekunden en uppmaning att vidga (vecka/zooma ut) eller
     * tipsa faktiskt biter — besvikelsen är precis nyss uppstådd och gäller en
     * konkret plats och dag. En permanent banner blir folk blinda för på tre
     * besök; det här syns bara när det är sant.
     *
     * MÅTTET ÄR areaCounts — EXAKT samma tal som stadsrutan visar (enda
     * geo-regeln: kartans ruta). Tidigare låg här ett eget test med 2,5 mils
     * tyst-golv kring mitten: då kunde rutan säga "0 idag" medan prompten teg
     * för att ett event låg 2 mil bort utanför vyn (Josef 24/8, "då ska det ju
     * komma upp att det finns inga här idag"). Säger rutan 0 ska prompten upp
     * — två olika mått på samma skärm är alltid fel. areaCounts === null
     * (rutan omätt efter stadshopp, "…") räknas som INTE tomt.
     *
     * Laddnings- och tystnadsgrinden delas med allt-har-varit-prompten, se
     * promptContextQuiet ovan.
     */
    const nearbyIsEmpty = useMemo(() => {
        if (!promptContextQuiet) return false;
        if (!areaCounts) return false;
        return (dayRangeDays >= WEEK_RANGE_MIN_DAYS ? areaCounts.week : areaCounts.day) === 0;
    }, [promptContextQuiet, areaCounts, dayRangeDays]);

    /**
     * "ALLT HAR REDAN VARIT"-läget: dagen HAR event (stadsrutans siffra är inte
     * noll) men varenda ett har passerat. Kartan är då full av 50 %-dämpade
     * brickor och ser bara död ut — och tom-prompten ovan tiger, eftersom
     * siffran inte är noll (Josef 31/8: "om det står 4 event i Växjö idag, men
     * alla har redan varit, då ser det bara tomt ut"). Budskapet är alltså inte
     * "här finns inget" utan "här finns inget KVAR".
     *
     * Gränsen är kartans egen: areaCounts.*AllPastAt = latestPastAt över samma
     * lista som siffran räknar (isEventPast/NO_TIME_PAST_HOUR — uppfinn aldrig
     * ett eget "har varit" på en ny yta).
     *
     * KLOCKAN: läget uppstår av att tiden går, inte av att något ändras i
     * appen — sista eventet slocknar en timme efter start medan användaren
     * tittar. Därför en halvminutspuls som jämför nu mot gränsen och sätter en
     * BOOLESK state: samma värde ⇒ React bailar ur, så pulsen kostar inget
     * mellan flankerna (ingen omrendering av kartan var 30:e sekund). Pulsen
     * går bara medan gränsen ligger i framtiden — före dess flippar inget av
     * sig självt, efter den går tiden ändå bara åt ett håll.
     */
    const periodCount = areaCounts
        ? (dayRangeDays >= WEEK_RANGE_MIN_DAYS ? areaCounts.week : areaCounts.day)
        : 0;
    const periodAllPastAt = areaCounts
        ? (dayRangeDays >= WEEK_RANGE_MIN_DAYS ? areaCounts.weekAllPastAt : areaCounts.dayAllPastAt)
        : Infinity;
    const [periodAllPast, setPeriodAllPast] = useState(false);
    useEffect(() => {
        const evaluate = () => setPeriodAllPast(periodCount > 0 && Date.now() >= periodAllPastAt);
        evaluate();
        if (!Number.isFinite(periodAllPastAt) || Date.now() >= periodAllPastAt) return;
        const iv = setInterval(evaluate, 30_000);
        return () => clearInterval(iv);
    }, [periodCount, periodAllPastAt]);
    const nearbyAllPast = promptContextQuiet && periodAllPast;

    /**
     * "NYTT SEDAN SIST"-läget: återkommande besökare hälsas med hur många NYA
     * event som dykt upp i vyn sedan förra besöket. Baslinjen läses och
     * stämplas EN gång per sidladdning (utils/newSinceLastVisit — modulnätet
     * gör StrictMode-dubbelkörningen ofarlig); första besöket ger null och
     * bannern uteblir. Räkningen går genom SAMMA mått som stadsrutan
     * (matchesFilter + inMapView — aldrig ett eget närhetsmått) och räknar
     * över ALLA kommande dagar i vyn, inte bara vald period: nyheten är att
     * utbudet växt, inte vad som händer just idag. isEventPast håller redan
     * passerade event ute (delade "har varit"-gränsen).
     */
    const [visitBaseline, setVisitBaseline] = useState<string | null>(null);
    useEffect(() => { setVisitBaseline(readAndStampVisit()); }, []);
    const newSinceCount = useMemo(() => {
        if (!visitBaseline) return 0;
        const nowMs = Date.now();
        let n = 0;
        for (const evt of events) {
            if (!isNewSince(evt.firstSeen, visitBaseline)) continue;
            if (isEventPast(evt, nowMs)) continue;
            if (!matchesFilter(evt)) continue;
            if (!inMapView(evt)) continue;
            n++;
        }
        return n;
    }, [visitBaseline, events, matchesFilter, inMapView]);
    /** Lägst prioritet i botten-slotten: tom-/allt-har-varit-prompterna är
     *  åtgärdsprompter och vinner platsen. Samma stadshopps-vakt som
     *  areaCounts — mitt i ett hopp beskriver kartrutan förra staden. */
    const [newSinceDismissed, setNewSinceDismissed] = useState(false);
    const showNewSince = promptContextQuiet && !nearbyIsEmpty && !nearbyAllPast
        && !newSinceDismissed && newSinceCount >= NEW_SINCE_MIN_COUNT
        && !(cityTourTarget && boundsCityKey !== cityTourTarget.key);
    const showNewSinceRef = useRef(false);

    /** Går det att erbjuda veckan? Bara inzoomad (samma grind som dagväljaren),
     *  bara från dagsläget, och bara om veckan faktiskt har något — mätt med
     *  SAMMA tal som stadsrutans veckorad, så siffran vi lovar är den man ser
     *  när man växlar. */
    const canOfferWeek = weekUnlocked && dayRangeDays < WEEK_RANGE_MIN_DAYS && (areaCounts?.week ?? 0) > 0;
    // Tomlägets filterfall: 🔥 och/eller kategorin har smalnat bort allt —
    // svaret är då "släpp filtret", inte "zooma ut".
    const filterActive = popularOnly || julOnly || mapCategories.size > 0 || mapSource !== null || mapOrganizer !== null;
    const sourceLabel = mapSource ? (SOURCE_DEFS.find(s => s.key === mapSource)?.label ?? mapSource) : null;
    // "Sport", "Sport eller Musik", "Sport, Musik eller Quiz" — tomlägets fras
    // vid flerval (6/10).
    const katPhrase = useMemo(() => {
        const labels = [...mapCategories].map(k => categoryLabel(k));
        if (labels.length <= 1) return labels[0] ?? '';
        return `${labels.slice(0, -1).join(', ')} eller ${labels[labels.length - 1]}`;
    }, [mapCategories]);
    const filterPhrase = mapOrganizer
        ? `Inga kommande event från ${organizerName ?? 'arrangören'}`
        : popularOnly
        ? `Inga populära event${julOnly ? ' eller julevent' : ''}${katPhrase ? ` inom ${katPhrase}` : ''}`
        : julOnly
        ? `Inga julevent${katPhrase ? ` inom ${katPhrase}` : ''}`
        : sourceLabel
            ? `Inget från ${sourceLabel}`
            : `Inget inom ${katPhrase}`;

    /**
     * Stadsnamnet i rutan FÖLJER KARTAN (Josef 10/8): närmsta ort ur den stora
     * söklistan (CITY_POINTS, ~290 orter), uppdaterat vid varje moveend — drar
     * man kartan till Söderhamn ska det stå Söderhamn. Utzoomad förbi stadsnivå
     * (eller inzoomad i ödemark) finns ingen ärlig stad — då står det
     * "Sverige". Mitt i ett stadshopp är MÅLET sanningen: kartmitten beskriver
     * då fortfarande förra staden.
     */
    const liveCityName = useMemo(() => {
        if (cityTourTarget && boundsCityKey !== cityTourTarget.key) return cityTourTarget.cityName;
        if (!mapCenter || mapZoom === null) return null;
        if (mapZoom < CITY_NAME_MIN_ZOOM) return 'Sverige';
        const city = nearestCityPoint(mapCenter.lat, mapCenter.lng);
        if (haversineKm(mapCenter.lat, mapCenter.lng, city.lat, city.lng) > CITY_NAME_MAX_KM) return 'Sverige';
        return city.name;
    }, [cityTourTarget, boundsCityKey, mapCenter, mapZoom]);

    // SVERIGE-TIPSET ("Visa hela Sverige" + Tillbaka-pillen, 16/9) är RIVET
    // 30/9 (Josef: "den behövs inte"). Hjälpfilen utils/swedenOverview gick
    // med det.
    // Mitt i ett stadshopp beskriver kartrutan förra vyn (samma vakt som
    // areaCounts/nytt-sedan-sist).
    const inCityJump = !!cityTourTarget && boundsCityKey !== cityTourTarget.key;

    /**
     * NOTIS-BANNERN (Josef 21/9): "Vill du få helgtipsen för Växjö?" - bara i
     * appen på hemskärmen och bara när webbläsaren aldrig fått frågan (grinden
     * i utils/notisBanner). Utvärderas EN gång, NOTIS_BANNER_DELAY_MS efter
     * välkomstrutan, så den aldrig syns i första sekunden av besöket.
     * Samma slot och tystnadsregler som de andra botten-prompterna:
     * åtgärdsprompterna går före, populära-/zoom-bannern och
     * nytt-sedan-sist får vika.
     *
     * Utloggad: knappen öppnar inloggningen, och efter den visas samma banner
     * med "Slå på" - tillståndsfrågan måste komma från en EGEN tapp (en fråga
     * direkt efter inloggningens asynkrona flöde avvisas på iOS).
     */
    const [notisBannerEligible, setNotisBannerEligible] = useState(false);
    const [notisBannerHidden, setNotisBannerHidden] = useState(false);
    const [notisBannerBusy, setNotisBannerBusy] = useState(false);
    useEffect(() => {
        if (!welcomeDone) return;
        const t = setTimeout(() => {
            let memoryRaw: string | null = null;
            try { memoryRaw = localStorage.getItem(NOTIS_BANNER_KEY); } catch { /* privat läge */ }
            const standalone = window.matchMedia?.('(display-mode: standalone)').matches
                || (navigator as unknown as { standalone?: boolean }).standalone === true;
            setNotisBannerEligible(shouldOfferNotisBanner({
                standalone,
                status: getNotisStatus(),
                memory: parseNotisBannerMemory(memoryRaw),
            }, Date.now()));
        }, NOTIS_BANNER_DELAY_MS);
        return () => clearTimeout(t);
    }, [welcomeDone]);
    const notisCity = useMemo(() => notisBannerCity(
        user ? profileCitySlug : null,
        getCity,
        mapCenter ? nearestCity(mapCenter.lat, mapCenter.lng) : null,
    ), [user, profileCitySlug, mapCenter]);
    // Statusen kollas om SIST (billig, och bara när allt annat säger ja): slår
    // man på notiserna via profilen eller gilla-nudgen mitt i besöket ska
    // bannern försvinna direkt.
    const showNotisBanner = notisBannerEligible && !notisBannerHidden && !authModal.open
        && promptContextQuiet && !nearbyIsEmpty && !nearbyAllPast && !inCityJump
        && getNotisStatus() === 'default';

    /**
     * "VISA ALLA POPULÄRA EVENT I VECKAN" (Josef 30/9: "jag tror folk kanske
     * säljs in mer på det än att det kommer syjuntor och annat"). När veckan
     * har mer än 5 🔥 Populära i KARTVYN erbjuds ett tryck som byter till
     * veckovy med Populära påslaget. Regeln i utils/popularWeekPrompt
     * (testad). Räkningen = det man faktiskt får se efter trycket: veckan
     * från vald dag, kartans ruta, samma populärregel som 🔥 (boost räknas),
     * och ev. vald kategori. Samma slot och tystnadsregler som de andra
     * botten-prompterna; åtgärdsprompterna och notisbannern går före -
     * nytt-sedan-sist viker. Stängs med ✕, ett kartklick eller när den
     * används, och kommer tillbaka först i nästa STAD (stadssök/skylt,
     * se cityDismissKey).
     */
    const [popularWeekDismissed, setPopularWeekDismissed] = useState(false);
    // Zoom-bannern (Josef 30/9): efter "Visa alla populära" - zooma in centralt
    // över staden så långt att eventens titlar står under markörerna, lite till.
    const [zoomInDismissed, setZoomInDismissed] = useState(false);
    // Bannrarna gäller per STAD (Josef 30/9: "söker man på en stad och flyttas
    // till en ny stad så ska den också komma upp"): ett nytt stadsnamn i
    // kameramålet (stadssök, vägskylt, landningen) nollar stängt-läget.
    // Zoom-hoppet landar i samma stad och nollar därför inget.
    const cityDismissKey = cityTourTarget?.cityName ?? null;
    useEffect(() => {
        setPopularWeekDismissed(false);
        setZoomInDismissed(false);
    }, [cityDismissKey]);
    // Bannrarnas tystnad: som promptContextQuiet men UTAN landningsläget
    // (tourPlaying) - populära-bannern ska upp DIREKT när kartan landat och
    // målats (Josef 30/9: "den kan visas direkt, och inte efter hela den
    // dag-vecka-dag har gått"), även medan landningspulsen kör. Räkningen går
    // på veckofönstret från vald dag och påverkas inte av pulsens växling.
    // (Grinden som väntade ut pulsen, landingPulseAllowsPrompt, är riven.)
    // Tyst bakom startskärmen och stadsväljaren (#268): de har ingen ruta
    // längre, så en banner på kartan lyser rakt igenom texten och knapparna.
    // Den kommer i stället i samma stund som startskärmen stängs.
    const popularWeekQuiet = eventsSettledHere && mapPainted && !welcomeOpen && !startPicker
        && creationMode === 'idle' && !selectedEvent && !selectedWish && !searchQuery.trim();
    // Två tal: `qualifying` = riktiga KOMMANDE populära (grinden "mer än 5"),
    // `shown` = exakt det dagväljarens veckorad visar efter trycket (samma
    // fönster och filter som areaCounts.week med 🔥 på - inkl. användar-
    // skapade, som alltid syns, och veckans redan passerade). Bannern lovar
    // `shown`, så siffran stämmer med det man får se.
    const popularWeek = useMemo(() => {
        const none = { qualifying: 0, shown: 0 };
        if (!popularWeekQuiet || popularOnly || popularWeekDismissed) return none;
        const nowMs = Date.now();
        const start = new Date();
        start.setDate(start.getDate() + dayOffset);
        start.setHours(0, 0, 0, 0);
        const end = new Date(start);
        end.setDate(end.getDate() + 6);
        end.setHours(23, 59, 59, 999);
        let qualifying = 0;
        let shown = 0;
        for (const evt of events) {
            if (!(evt.time >= start && evt.time <= end) || !inMapView(evt)) continue;
            if (!matchesFilterFor(evt, mapCategories, mapSource)) continue;
            const popular = !evt.userCreated && passesPopularFilter(evt, true);
            if (!popular && !evt.userCreated) continue;
            shown++;
            if (popular && !isEventPast(evt, nowMs)) qualifying++;
        }
        return { qualifying, shown };
    }, [popularWeekQuiet, popularOnly, popularWeekDismissed, events, inMapView, dayOffset, matchesFilterFor, mapCategories, mapSource]);
    const showPopularWeek = popularWeekQuiet && !nearbyIsEmpty && !nearbyAllPast
        && !showNotisBanner && !inCityJump
        && shouldOfferPopularWeek({
            popularInWeek: popularWeek.qualifying,
            popularOnly,
            weekUnlocked,
            otherFilter: !!mapOrganizer || !!mapSource,
            dismissed: popularWeekDismissed,
        });
    // ZOOM-BANNERN: 🔥 på (man har just valt att se alla populära), kartan
    // under titel-zoomen och inget arrangörsfilter. Samma tystnad, slot och
    // turordning som populära-bannern - de två kan aldrig synas samtidigt
    // (den ena kräver 🔥 av, den andra på). Staden = närmsta ort till
    // kartans mitt (samma uppslag som topplattan).
    const zoomCity = useMemo(() => (mapCenter ? nearestCityPoint(mapCenter.lat, mapCenter.lng) : null), [mapCenter]);
    const showZoomIn = popularWeekQuiet && !nearbyIsEmpty && !nearbyAllPast && !showNotisBanner && !inCityJump
        && popularOnly && !mapOrganizer && !zoomInDismissed && !!zoomCity
        && mapZoom !== null && mapZoom < LABEL_TITLE_MIN_ZOOM;
    // Målzoomen är titelgränsen + en och en halv (Josef: "så att man ser
    // eventens titlar under eventmarkörerna och lite till"; 30/9 kväll ett
    // steg till: "ännu mer inzoomad. ta en enhet mer inzoomat" - var + 0,5).
    // Zoomnivå med flit: det är lagrets egen zoomgräns som avgör om titlarna
    // syns, inte ett metermått.
    // Målpunkten är MARKÖRERNAS mitt i orten, inte ortens mittpunkt (Josef
    // 1/10: "centrera oss mer i den genomsnittliga mitt av de markörer som
    // finns") - mitten av den tätaste klungan, se utils/zoomInCenter. Det
    // som syns på kartan just nu (visibleEvents, 🔥 är på), kommande i
    // första hand; har allt redan varit räknas de passerade.
    const handleZoomIn = useCallback(() => {
        if (!zoomCity) return;
        setZoomInDismissed(true);
        // Ett eget val: en sen platsuppgift får inte flyga "hem" på stadsnivå
        // och ta tillbaka zoomen (samma som när man tar i kartan).
        tourStartedBlindRef.current = false;
        const nowMs = Date.now();
        const placed = visibleEvents.filter(hasValidCoords);
        const upcoming = placed.filter(evt => !isEventPast(evt, nowMs));
        const target = zoomInCenter(
            (upcoming.length > 0 ? upcoming : placed).map(evt => ({ lat: evt.lat!, lng: evt.lng! })),
            zoomCity,
        );
        flyToPoint(target.lat, target.lng, zoomCity.name, LABEL_TITLE_MIN_ZOOM + 1.5);
    }, [zoomCity, flyToPoint, visibleEvents]);

    // Kartklicket stänger bara ett meddelande som faktiskt SYNS - annars
    // stängde klicket som avbryter landningen bannern innan den kommit upp.
    const showPopularWeekRef = useRef(false);
    showPopularWeekRef.current = showPopularWeek;
    const showZoomInRef = useRef(false);
    showZoomInRef.current = showZoomIn;
    // Samma villkor som renderingen av nytt-sedan-sist längre ned.
    showNewSinceRef.current = showNewSince && !showNotisBanner && !showPopularWeek && !showZoomIn;
    const handleShowPopularWeek = useCallback(() => {
        setPulseSuppressed(true);
        setPopularWeekDismissed(true);
        startTransition(() => {
            setDayRangeDays(7);
            setPopularOnly(true);
        });
    }, []);
    const dismissNotisBanner = useCallback(() => {
        setNotisBannerHidden(true);
        try {
            const mem = parseNotisBannerMemory(localStorage.getItem(NOTIS_BANNER_KEY));
            localStorage.setItem(NOTIS_BANNER_KEY, JSON.stringify(recordNotisBannerDismissal(mem, Date.now())));
        } catch { /* privat läge - bannern kan komma tillbaka nästa besök */ }
    }, []);
    const acceptNotisBanner = useCallback(async () => {
        if (!user) { openLogin('Logga in för att få helgtips och påminnelser'); return; }
        setNotisBannerBusy(true);
        const res = await enableEventReminders(user.uid);
        setNotisBannerBusy(false);
        // Oavsett utfall: bannern är klar för det här besöket. Efter 'on' och
        // 'denied' är frågan besvarad och grinden släpper den aldrig igen.
        setNotisBannerHidden(true);
        if (res === 'on') {
            // Helgtipset går bara till konton med stad - saknas den, spara
            // kartans stad. Aldrig över en befintlig (manuell eller GPS):
            // dokumentet läses om först, eftersom profilhydreringen kan vara
            // ogjord om man tryckt direkt efter inloggningen.
            let cityName = notisCity?.city.name ?? null;
            if (notisCity && !notisCity.saved) {
                try {
                    const ref = doc(db, 'users', user.uid);
                    const existing = (await getDoc(ref)).data()?.citySlug;
                    if (typeof existing === 'string' && existing) {
                        setProfileCitySlug(existing);
                        cityName = getCity(existing)?.name ?? null;
                    } else {
                        await setDoc(ref, {
                            city: notisCity.city.name,
                            citySlug: notisCity.city.slug,
                            citySource: 'map',
                            cityUpdatedAt: serverTimestamp(),
                        }, { merge: true });
                        setProfileCitySlug(notisCity.city.slug);
                    }
                } catch (e) {
                    console.warn('Kunde inte spara stad för helgtipset:', e);
                }
            }
            toast.success(cityName ? `Notiser på! Helgtipsen för ${cityName} kommer på torsdagar.` : 'Notiser på!');
        } else if (res === 'denied') {
            toast.error('Notiser är blockerade - tillåt dem för vadkul.se i telefonens inställningar.');
        } else {
            toast.error('Kunde inte aktivera notiser. Försök igen via profilen.');
        }
    }, [user, openLogin, notisCity]);

    // Eventen i KARTANS RUTA, smalnade med 🔥-läget men FÖRE kategorifiltret:
    // kategoriradens siffror (🔥 + kategorierna) räknar härifrån. (Hette
    // categoryPanelEvents t.o.m. 15/9, sedan popularButtonEvents.)
    // SAMMA TIDSFÖNSTER SOM LISTANS FLIKAR sedan 7/10 (Josef: "22 populära
    // … sen står det något annat samtidigt. hur kan de skilja sig åt alla"):
    // raden räknade den visade dagen, flikarna månaden och bannern veckan,
    // så 🔥 3 stod mot POPULÄRT · 32. Nu = från den visade dagen inom
    // LIST_HORIZON_DAYS, passerade bort (utils/popularList inListWindow), och
    // utan det öppna eventet - fliken visar det inte heller. Sök/arrangör
    // smalnar som förut (searchFilteredEvents); utan dem räknas alla laddade
    // dagar, inte bara periodens slice. Veckobannern säger själv "i veckan".
    // `viewBaseEvents` = samma fönster UTAN lägessmalningen (🔥/🎄) - det
    // är vad 🎄-chippets siffra räknar i (#272), så den inte krymper av att
    // 🔥 är på.
    const viewBaseEvents = useMemo(
        () => {
            const now = new Date();
            const nowMs = now.getTime();
            const base = searchQ || organizerEvents ? searchFilteredEvents : events;
            return base.filter(e => e.id !== selectedEvent?.id
                && inMapView(e)
                && inListWindow(e, dayOffset, now, evt => isEventPast(evt, nowMs)));
        },
        [searchQ, organizerEvents, searchFilteredEvents, events, selectedEvent, inMapView, dayOffset],
    );
    const viewEvents = useMemo(
        // Sökets kategoriord ersätter 🔥 och 🎄 (20/10) - då smalnar de inte heller här.
        () => (categorySearch || (!popularOnly && !julOnly)
            ? viewBaseEvents
            : viewBaseEvents.filter(e => passesModeFilter(e, popularOnly, julOnly))),
        [viewBaseEvents, popularOnly, julOnly, categorySearch],
    );
    // Eventkortets listflikar Alla · 🔥 Populärt (Josef 23/9, 24/9): eventen
    // i KARTANS RUTA som passerar kartans filter, ALLA dagar — inte bara den
    // visade — så listan kan fortsätta framåt i dagarna när man scrollar.
    // Kortet delar i dagar och väljer ut de populära (utils/popularList).
    //
    // LISTAN läser en LUGNAD bounds-kopia (Josef 28/9: "eventen hoppar upp
    // och nedåt"): när ett kort öppnas recentrerar kartan och kortväxten
    // flyttar centret — varje moveend gav nya bounds och byggde om listan
    // med delvis andra event, mitt framför ögonen på den som redan scrollat
    // ner. Kopian uppdateras först när kameran stått still en stund, så
    // hela glidet blir EN ombyggnad. Badges/chips (viewEvents ovan) läser
    // fortfarande live-bounds — det är listans RADER som inte ska kastas om.
    const [settledMapBounds, setSettledMapBounds] = useState<typeof mapBounds>(null);
    useEffect(() => {
        if (!mapBounds) return;
        const t = setTimeout(() => setSettledMapBounds(mapBounds), 600);
        return () => clearTimeout(t);
    }, [mapBounds]);
    // Pillens bredd (SearchPill mäter sig själv) - stadsplattans
    // högerkolumn hålls minst så bred, se gridet vid 1b1a.
    const [searchPillW, setSearchPillW] = useState(44);
    const listViewEvents = useMemo(
        () => {
            const b = settledMapBounds;
            if (!b) return [];
            // SÖKNING GÅR ÖVER HELA LANDET (11/10, som gamla sökpanelen):
            // med en sökterm släpper listan kartrutan - "Håkan Hellström om
            // tre veckor" i en annan stad ska synas i listan också, inte bara
            // som markör. Själva textmatchningen gör kortet (fria söket
            // rankas med utils/eventSearch searchEvents, filterlistan tar
            // ortcirkeln via matchesCardSearch). Sedan #447 (11/12) visar
            // fria söket bara området (närområdet + rutan) när det har
            // träffar - underlaget är ändå hela landet, för reservfallet.
            return events.filter(e =>
                hasValidCoords(e)
                && (!!searchQ
                    || (e.lat! >= b.south && e.lat! <= b.north
                        && e.lng! >= b.west && e.lng! <= b.east))
                && matchesFilter(e));
        },
        [events, settledMapBounds, matchesFilter, searchQ],
    );
    // LISTAN ZOOMAR UT (ägarbeslut 8/10, Josef: "när man scrollat ner i
    // listan för man redan sett allt denna månaden på eventkorten. Då ska ju
    // kartan zooma ut så att listan kan börja om på nästa zoomsteg"): kortets
    // lista har nått botten - zooma ut kring SAMMA mitt (ingen panorering,
    // 2/9) minst ett steg och så långt att närmaste event utanför listans
    // ruta syns (samma filter + tidsfönster som listan, Populärt smalnar).
    // Kortet fryser det den redan visat och lägger de nya under en avdelare
    // (utils/listZoomRings). Ingen dagblink - dagen byts inte.
    const listCanZoomOut = mapZoom != null && mapZoom > LIST_ZOOM_OUT_FLOOR;
    const handleListZoomOut = useCallback((popularTab: boolean) => {
        const b = settledMapBounds ?? mapBounds;
        if (!b) return;
        const c = mapCenter ?? { lat: (b.south + b.north) / 2, lng: (b.west + b.east) / 2 };
        const now = new Date();
        const nowMs = now.getTime();
        const target = nearestOutsideBounds(events, b, c, e =>
            matchesFilter(e)
            && inListWindow(e, dayOffset, now, x => isEventPast(x, nowMs))
            && (!popularTab || isPopularListed(e, nowMs)));
        const at = target ? { lat: target.lat!, lng: target.lng! } : c;
        setZoomRevealTarget(prev => ({ ...at, minSteps: 1, nonce: (prev?.nonce ?? 0) + 1 }));
    }, [settledMapBounds, mapBounds, mapCenter, events, matchesFilter, dayOffset]);
    // Kategoriradens siffror: per kategori, med ALLA filter utom själva
    // kategorivalet (opt-in-källor, familjegrinden) — alltså vad kategorin
    // bidrar med om dess chip är valt (enelements-mängd per kategori;
    // flervalet 6/10 ändrar inte siffrorna, de räknar fortfarande kategorin
    // för sig).
    const categoryChipCounts = useMemo(() => {
        const counts = new Map<string, number>();
        const single = new Map<string, Set<string>>();
        for (const evt of viewEvents) {
            const cat = categoryKeyOf(evt);
            let catSet = single.get(cat);
            if (!catSet) { catSet = new Set([cat]); single.set(cat, catSet); }
            if (!matchesFilterFor(evt, catSet)) continue;
            counts.set(cat, (counts.get(cat) ?? 0) + 1);
        }
        return counts;
    }, [viewEvents, matchesFilterFor]);
    // Fler-källornas siffror: källans event i vyn, UTAN 🔥-smalningen — ett
    // källval släcker 🔥, och källorna är aldrig populära.
    const sourceChipCounts = useMemo(() => {
        const counts = new Map<string, number>();
        for (const evt of searchFilteredEvents) {
            if (!inMapView(evt)) continue;
            const src = classifySource(evt.url || evt.id);
            if (src) counts.set(src, (counts.get(src) ?? 0) + 1);
        }
        return counts;
    }, [searchFilteredEvents, inMapView]);

    // Finns 🔥-klassade event alls i lagret? Gamla cachade aggregat (deploy-
    // snapshoten, 5-min-API-cachen) saknar fältet helt — då döljs cirkeln i
    // stället för att erbjuda ett filter som tömmer kartan.
    const popularAvailable = useMemo(() => events.some(e => e.pop), [events]);
    // 🔥-chippets siffra = Populärt-flikens (Josef 7/10: "den filterknappen där
    // det står populära = hur många som står åt höger om månaden"): samma
    // populärregel som fliken (pop-flaggan ELLER aktiv boost) och samma
    // kartfilter, så en vald kategori smalnar båda.
    const popularChipCount = useMemo(() => {
        const nowMs = Date.now();
        return viewEvents.reduce((n, e) => n + (isPopularListed(e, nowMs) && matchesFilter(e) ? 1 : 0), 0);
    }, [viewEvents, matchesFilter]);
    // 🎄 JUL-CHIPPET (#272): visas bara inom säsongsfönstret och när lagret
    // har något julevent alls (eller läget är på, så det går att släppa).
    // Siffran = juleventen i listans fönster med kartfiltret (kategorier,
    // källa, opt-in- och familjegrindarna) men UTAN lägena - alltså vad
    // jul-läget bidrar med, oavsett om 🔥 råkar vara på.
    const julAvailable = useMemo(() => julSeason && events.some(e => ärJulevent(e.title)), [julSeason, events]);
    const julChipCount = useMemo(
        () => (julSeason
            ? viewBaseEvents.reduce((n, e) => n + (ärJulevent(e.title)
                && (categorySearch
                    ? matchesFilterFor(e, searchCategories, null, false, selectedCategories, false)
                    : matchesFilterFor(e, mapCategories, mapSource, false, selectedCategories, false)) ? 1 : 0), 0)
            : 0),
        [julSeason, viewBaseEvents, matchesFilterFor, categorySearch, searchCategories, mapCategories, mapSource, selectedCategories],
    );

    // Dag-/kategori-/eventval renderar om stora träd (kortet, listorna) och
    // triggar kartans GL-uppdateringar — som transitions är omrenderingen
    // avbrytbar och blockerar inte tappen (INP på kartsidan låg >500 ms mobil).
    const [, startTransition] = useTransition();

    // "Visa även"-kryssen i profilpanelen (kyrkan/PRO/🧸). Toggle-regeln bor i
    // utils/categoryToggle (ren + testad). Vanliga kategorier går inte längre
    // att välja på kartan — kategorikolumnen är riven 15/9.
    const handleToggleCategory = useCallback((id: string) => {
        startTransition(() => setSelectedCategories(prev => toggleCategory(prev, id, { familyOptIn })));
    }, [familyOptIn]);

    const handleTogglePopular = useCallback(() => {
        // Ett 🔥-klick är ett AKTIVT val (Josef 10/9): träffar det landnings-
        // pulsens veckofönster ska vyn STANNA på veckan i stället för att
        // kastas tillbaka till dagen — samma tystnadsregel som stadsrutans
        // eget periodval (pulseSuppressed river puls-timrarna, fasen fryser).
        setPulseSuppressed(true);
        const turningOn = !popularOnly;
        startTransition(() => {
            setPopularOnly(turningOn);
            // Fler-källorna är aldrig populära — 🔥 på släpper källvalet.
            if (turningOn) setMapSource(null);
        });
    }, [popularOnly]);
    // 🎄 Jul (#272): samma regler som 🔥-klicket - ett aktivt val som fryser
    // landningspulsen, och på släpper Fler-källan.
    const handleToggleJul = useCallback(() => {
        setPulseSuppressed(true);
        const turningOn = !julOnly;
        startTransition(() => {
            setJulOnly(turningOn);
            if (turningOn) setMapSource(null);
        });
    }, [julOnly]);

    // Kategoriradens val (16/9, FLERVAL 6/10) — ett AKTIVT val precis som
    // 🔥-klicket, så landningspulsen fryser i stället för att kasta tillbaka
    // vyn. Ett chip togglar sin kategori i mängden; null = släpp alla
    // (brickans ✕ och tomlägets Visa alla).
    const handleToggleMapCategory = useCallback((category: EventCategoryType | null) => {
        setPulseSuppressed(true);
        startTransition(() => {
            if (category === null) {
                setMapCategories(new Set());
                return;
            }
            setMapCategories(prev => {
                const next = new Set(prev);
                if (next.has(category)) next.delete(category);
                else next.add(category);
                return next;
            });
            // Kategorier och Fler-källan utesluter varandra som förut.
            setMapSource(null);
        });
    }, []);
    // Fler-källan (16/9): utesluter kategorierna och 🔥, som på stadssidorna.
    const handleSelectMapSource = useCallback((source: string | null) => {
        setPulseSuppressed(true);
        startTransition(() => {
            setMapSource(source);
            if (source) {
                setMapCategories(new Set());
                setPopularOnly(false);
                setJulOnly(false);
            }
        });
    }, []);
    // De påslagna filtren som brickor i kortlistans flikrad (7/10 sent, Josef:
    // "jämte månadens / populära. då ska det ju synas de kategorier man har
    // iklickade"): en per vald kategori + Fler-källan. 🔥 har redan sin flik
    // (Populärt) och visas inte dubbelt.
    const cardActiveFilters = useMemo<ActiveFilter[]>(() => {
        const out: ActiveFilter[] = [];
        for (const key of mapCategories) {
            if (!(key in EVENT_CATEGORIES)) continue;
            const cat = key as EventCategoryType;
            out.push({ key: `cat:${cat}`, emoji: EVENT_CATEGORIES[cat].emoji, label: categoryLabel(cat) });
        }
        if (mapSource) {
            out.push({
                key: `src:${mapSource}`,
                emoji: SOURCE_EMOJI[mapSource] ?? '•',
                label: SOURCE_DEFS.find(d => d.key === mapSource)?.label ?? mapSource,
            });
        }
        // 🎄 Jul har ingen egen flik (som 🔥 har Populärt) - bricka här (#272).
        if (julOnly) out.push({ key: 'jul', emoji: '🎄', label: 'Jul' });
        return out;
    }, [mapCategories, mapSource, julOnly]);
    const handleRemoveCardFilter = useCallback((key: string) => {
        if (key.startsWith('cat:')) handleToggleMapCategory(key.slice(4) as EventCategoryType);
        else if (key.startsWith('src:')) handleSelectMapSource(null);
        else if (key === 'jul') handleToggleJul();
    }, [handleToggleMapCategory, handleSelectMapSource, handleToggleJul]);
    // Tomlägets "Visa alla": släpper kategorierna, Fler-källan och 🔥.
    const handleClearFilters = useCallback(() => {
        startTransition(() => {
            setMapCategories(new Set());
            setMapSource(null);
            setPopularOnly(false);
            setJulOnly(false);
            setMapOrganizer(null);
        });
    }, []);
    // Värdnamnet i eventkortet (29/9): filtrera kartan PÅ PLATS till
    // arrangörens event i stället för att lämna kartan för arrangörssidan.
    // Kameran står still (som vid sökning); det valda eventet är ju deras.
    const handleSelectOrganizer = useCallback((slug: string, name: string) => {
        setPulseSuppressed(true);
        startTransition(() => setMapOrganizer({ slug, name }));
    }, []);

    // LOGGA IN EFTER ETT SVAR UTAN KONTO (#214, Josef 13/11: "en popup som
    // säger att man ska logga in för att spara sitt val och få notiser").
    // Svaret är redan satt när uppmaningen kommer - den blockerar inget.
    // Loggar man in länkas den anonyma sessionen till kontot (AuthContext),
    // så svaret följer med. Reglerna (en gång per besök, tyst en vecka efter
    // "Inte nu") är testade i utils/rsvpLoginPrompt.
    const rsvpLoginPromptShownRef = useRef(false);
    const maybePromptRsvpLogin = useCallback((next: EventRsvpStatus | null) => {
        let dismissedAt: string | null = null;
        try { dismissedAt = localStorage.getItem(RSVP_LOGIN_PROMPT_KEY); } catch { /* privat läge */ }
        // Medan inloggningen ännu läses in är `user` null även för den som har konto.
        if (authLoading) return;
        if (!next || !shouldPromptRsvpLogin({
            hasAccount: !!user, next, shownThisVisit: rsvpLoginPromptShownRef.current, dismissedAt, now: Date.now(),
        })) return;
        rsvpLoginPromptShownRef.current = true;
        toast((t) => (
            <div className="flex flex-col gap-2">
                <span className="text-sm font-bold">{rsvpLoginPromptText(next)}</span>
                <div className="flex gap-2">
                    <button
                        type="button"
                        onClick={() => {
                            toast.dismiss(t.id);
                            openLogin('Logga in för att spara ditt svar');
                        }}
                        className="px-3.5 py-1.5 rounded-full bg-[#006AA7] hover:bg-[#005590] text-white text-xs font-black transition-colors"
                    >
                        Logga in
                    </button>
                    <button
                        type="button"
                        onClick={() => {
                            toast.dismiss(t.id);
                            try { localStorage.setItem(RSVP_LOGIN_PROMPT_KEY, String(Date.now())); } catch { /* privat läge */ }
                        }}
                        className="px-3.5 py-1.5 rounded-full text-slate-600 hover:bg-slate-100 text-xs font-bold transition-colors"
                    >
                        Inte nu
                    </button>
                </div>
            </div>
        ), { duration: 12000, icon: <ToastIkon icon={Check} tone="gron" /> });
    }, [user, authLoading, openLogin]);

    // KOMMER/INTRESSERAD (6/10, spår 3): optimistiskt — seten styr UI:t
    // direkt, svarsdokumentet (eventRsvps) och räknardeltan (eventStats)
    // skrivs i bakgrunden. INGET konto krävs: anonyma sessioner räknas med
    // ("okända från typ facebook ska räknas med"), utan namn/bild.
    const handleSetRsvp = useCallback(async (evt: LinkEvent, pressed: EventRsvpStatus) => {
        // Privata event (#460) svarar i sin egen gästlista, aldrig i de
        // publika eventRsvps/eventStats.
        if (evt.privat || isPrivateEventId(evt.id)) return;
        const prev: EventRsvpStatus | null = goingEventIds.has(evt.id) ? 'going'
            : interestedEventIds.has(evt.id) ? 'interested' : null;
        const next = nextRsvp(prev, pressed);
        maybePromptRsvpLogin(next);
        setGoingEventIds(ids => {
            const n = new Set(ids);
            if (next === 'going') n.add(evt.id); else n.delete(evt.id);
            return n;
        });
        setInterestedEventIds(ids => {
            const n = new Set(ids);
            if (next === 'interested') n.add(evt.id); else n.delete(evt.id);
            return n;
        });
        // Räknaren på SERIENS dokument för veckoserietillfällen — samma id
        // som svarsdokumentet och delningslänken (rsvpShareId).
        recordEventRsvpCount(rsvpShareId(evt.id, evt.userCreated), rsvpCountDeltas(prev, next));
        // KOMMER = ANMÄL DIG PÅ VÄRDADE EVENT (ägarbeslut 4/11, Josef: "de ska
        // ha samma verkan"): Kommer på → anmälan (namn i listan), Kommer av →
        // avanmälan. Kräver konto som anmälan alltid gjort; utloggad/anonym
        // får bara svaret. Idempotent mot attendees-lagret.
        if (user && isVadkulHostedEvent(evt)) {
            const action = hostedAttendeeAction(prev, next);
            if (action === 'register') {
                linkEventService.rsvp(evt.id, {
                    uid: user.uid,
                    name: user.displayName || 'VADKUL-användare',
                    photoURL: user.photoURL,
                }).catch(err => console.warn('Kunde inte anmäla:', err));
            } else if (action === 'cancel') {
                linkEventService.cancelRsvp(evt.id, user.uid).catch(err => console.warn('Kunde inte avanmäla:', err));
            }
        }
        try {
            const uid = await ensureTipIdentity();
            await setRsvpStatus(evt.id, evt.userCreated, uid, next, {
                name: user?.displayName || null,
                photoURL: user?.photoURL || null,
            });
        } catch (err) {
            // Svarsdokumentet nådde inte fram (offline/regler) — det egna
            // läget står kvar lokalt och synkas via users-spegeln senare.
            console.warn('Kunde inte spara svaret:', err);
        }
    }, [goingEventIds, interestedEventIds, ensureTipIdentity, user, maybePromptRsvpLogin]);

    // BJUD MED (6/10): den som bjuder markeras själv som Kommer ("man visar
    // att man kommer när man delar den") och delningsarket öppnas med
    // inbjudningslänken /e/<slug>?inb=1&fran=<uid> — mottagaren får bannern i
    // kortets footer och svarar utan konto. /e/-sidan för frågeparametrarna
    // vidare till kartan (MapRedirect).
    const handleInviteFriend = useCallback(async (evt: LinkEvent) => {
        if (evt.privat || isPrivateEventId(evt.id)) return;
        if (!goingEventIds.has(evt.id)) void handleSetRsvp(evt, 'going');
        // Starta den PRIVATA tråden för ens inbjudna (spår 3) i bakgrunden —
        // mottagaren av länken ska kunna gå med även innan man själv öppnat
        // chatten igen. Best-effort: delningen är huvudsaken, och innan
        // rules-deployen loggar den bara en varning.
        if (user) {
            void import('@/services/privateChatService').then(m =>
                m.ensurePrivateThread(evt.id, evt.userCreated, { uid: user.uid, name: user.displayName || null }));
        }
        const url = inviteUrl(window.location.origin, evt.id, evt.userCreated, user?.uid ?? null);
        const text = `Följer du med på ${evt.title}?`;
        try {
            if (navigator.share) {
                await navigator.share({ title: evt.title, text, url });
                return;
            }
            await navigator.clipboard.writeText(`${text} ${url}`);
            toast.success('Inbjudningslänk kopierad!');
        } catch { /* avbruten delning är inget fel */ }
    }, [goingEventIds, handleSetRsvp, user]);

    // Bannern gäller det inbjudna eventet — väljer man ett ANNAT släcks den.
    useEffect(() => {
        if (!cardInvite || !selectedEvent) return;
        if (selectedEvent.id !== cardInvite.eventId) setCardInvite(null);
    }, [selectedEvent, cardInvite]);

    // Byt visad dag/intervall — från dagväljaren eller återställningsknappen.
    // Ett medvetet dagval är att ta över rodret: stoppa bildspelet, annars
    // skulle nästa blink skriva över valet efter någon sekund.
    const handleDayRangeChange = useCallback((offset: number, days: number) => {
        if (tourPlayingRef.current) setTourPlaying(false);
        startTransition(() => {
            setDayOffset(offset);
            setDayRangeDays(days);
        });
    }, []);

    // Eventval (kartklick, Nästa/Föregående, sök/sparat) — samma transition-
    // skäl. Nonce-bumpar och panelstängningar förblir urgenta (billiga) så
    // suppress-refarna hinner armeras innan valet landar.
    const selectEventSmooth = useCallback((evt: LinkEvent | null) => {
        startTransition(() => setSelectedEvent(evt));
    }, []);

    // SÖKARKET (7/10 kväll): filterknappen uppe till höger (där "+ Lägg till"
    // stod) öppnar eventkortet UTAN event — bara kortsöket + kategorichipsen;
    // träffarna dyker upp när man söker. Stängs av kortet (drag ner/✕) eller
    // automatiskt när ett event väljs (kortet visar då eventet i stället).
    const [searchSheetOpen, setSearchSheetOpen] = useState(false);
    // DEN VALDA STÅR KVAR VID KARTKLICK (#431, Josef 9/12: "om jag klickar på
    // kartan så kan väl fortfarande den man valt vara en stor bildeventmarkör.
    // Ifall man bara vill se den"): eventet vars kort stängdes med ett tryck
    // på tom karta. Kartan ritar det som den valda markören (V2Maps keptEvent).
    // Ett nytt val, sökarket, eller att eventet faller ur kartans event (dag-
    // byte, filter) tar bort det. Bara kartklicket håller kvar - stängs kortet
    // med ✕ eller ett svep försvinner markören som förut.
    const [keptEvent, setKeptEvent] = useState<LinkEvent | null>(null);
    const openSearchSheet = useCallback(() => {
        startTransition(() => {
            setGroupChoice(null);
            setSelectedEvent(null);
            setKeptEvent(null);
            setSearchSheetOpen(true);
        });
    }, []);
    // SÖKPILLEN (#519, Josef 30/12: "när man klickar sök så ska det ju redan
    // vara i den textfield"): bara pillens klick ber om fokus i fältet, inte
    // ← ☰ eller ett stadsval. En räknare, så ett klick med arket redan öppet
    // också landar i fältet.
    const [searchFocusNonce, setSearchFocusNonce] = useState(0);
    const handleSearchPillClick = useCallback(() => {
        openSearchSheet();
        startTransition(() => setSearchFocusNonce(n => n + 1));
    }, [openSearchSheet]);
    useEffect(() => {
        if (selectedEvent) setSearchSheetOpen(false);
    }, [selectedEvent]);
    useEffect(() => {
        if (selectedEvent) setKeptEvent(null);
    }, [selectedEvent]);
    useEffect(() => {
        if (keptEvent && !mapEvents.some(e => e.id === keptEvent.id)) setKeptEvent(null);
    }, [keptEvent, mapEvents]);
    // Sidopanelens bredd när kromet ska flytta åt höger (se sidePanelMode
    // ovan): ett valt event ELLER sökarket dockar till vänster sedan 14/11
    // (#235, Josef: "när jag söker då ska det bli inte ett sådant
    // vänsterfönster? som när vi visar eventkortet").
    const chromeLeft = sidePanelMode && (selectedEvent || searchSheetOpen) ? SIDE_PANEL_W : 0;
    // SÖKNINGEN SOM BRICKA (#349, Josef 6/12: "Det får ju bli som när man
    // har valt en kategori ... så att den fortsätter att vara något man sökt
    // även fast sökrutan är nere"): termen lever kvar när arket stängs och
    // står då under stadsplattan med sökikon + ✕, så man kan klicka runt
    // bland träffarna på kartan. Medan arket är uppe är fältet kvittot.
    const searchChipTerm = searchSheetOpen ? '' : searchQuery.trim();
    const handleClearSearch = useCallback(() => setSearchQuery(''), []);
    // EN TRÄFF UR EN KATEGORISÖKNING (20/10, appens kartHopp.kategorier):
    // kartan får EXAKT sökets kategorier - 🔥 och källan släpps - så att
    // kortet inte står bortfiltrerat (selectedFilteredOut → listvyn) när
    // sökningen sedan rensas. Bara när ett NYTT event väljs (lista, karta,
    // Nästa): att skriva "konst" med ett kort öppet ändrar inte kartfiltret.
    const selectedEventId = selectedEvent?.id ?? null;
    const lastSelectedIdRef = useRef<string | null>(null);
    useEffect(() => {
        if (selectedEventId === lastSelectedIdRef.current) return;
        lastSelectedIdRef.current = selectedEventId;
        if (!selectedEventId || searchCategories.size === 0) return;
        startTransition(() => {
            setMapCategories(new Set(searchCategories));
            setPopularOnly(false);
            setJulOnly(false);
            setMapSource(null);
        });
    }, [selectedEventId, searchCategories]);
    // (Stadsträffarnas klick-handler, handlePickSearchCity, bor uppe vid
    // skylt-hoppen - den landar som ett skylt-hopp med stadspuls, precis som
    // när sökrutan satt i navbaren.)

    /**
     * Kartklick UNDER (eller precis efter) bildspelet. Klicket stoppar blinket
     * och vyn FRYSER PÅ DEN FAS SOM VISAS (Josef 9/8) — står det "Idag" blir det
     * idag, står det "Hela veckan" blir det veckan. Vi räknar alltså inte längre
     * om vyn efter det klickade eventets datum: brickan man petar på hör per
     * definition till den fas som just då ritas, så omräkningen kunde bara
     * flytta en till en vy man inte bett om.
     */
    const handleSelectEventFromMap = useCallback((evt: LinkEvent | null) => {
        // Tom karta-tap stänger också SÖKARKET (8/10, Josef: "det stängs
        // inte ner automatiskt när man klickar på kartan") - arket har inget
        // valt event, så null-valet nedan ändrade ingenting för det.
        if (!evt) setSearchSheetOpen(false);
        // DEN VALDA STÅR KVAR (#431): stänger tom karta-trycket ett öppet
        // kort hålls eventet kvar som stor markör; nästa tryck på tom karta
        // (inget kort öppet) tar bort den. I SAMMA transition som valet, så
        // markören aldrig blinkar bort mellan två renderingar.
        const open = selectedEventRef.current;
        startTransition(() => {
            setKeptEvent(!evt && open && hasValidCoords(open) ? open : null);
            setSelectedEvent(evt);
        });
    }, []);

    // Nästa-knappen på den valda multibrickan (#431): med kortet öppet väljs
    // nästa event i kortet (listan ligger kvar - eventet är medlem i högen -
    // och kameran står still, som kortets egen pager). Med kortet stängt byter
    // bara den kvarhållna markören event.
    const handleStepGroup = useCallback((next: LinkEvent) => {
        if (selectedEventRef.current) {
            setNavSelectNonce(n => n + 1);
            selectEventSmooth(next);
        } else {
            setKeptEvent(next);
        }
    }, [selectEventSmooth]);

    // Multibrick-klick från kartan: gruppen OCH rep-valet sätts i SAMMA
    // transition — annars committar gruppen (urgent) före rep-valet
    // (selectEventSmooth är en transition) och medlemskaps-effekten nedan
    // hinner se gruppen med det GAMLA valet och riva väljarläget direkt.
    // (Kartan kallar också onSelectEvent(rep) separat — samma värde, ofarligt.)
    // BARA ETT KVAR (#505, Josef 30/12): är rep det enda i högen som inte har
    // varit öppnas dess kort direkt, utan väljarlistan. Gruppen läggs som
    // groupReturn, så pilen i navraden når listan med det som varit. showList
    // = man backar till en lista man stod i: då ska listan upp ändå.
    const handleSelectGroup = useCallback((group: LinkEvent[], rep: LinkEvent, showList = false) => {
        if (!showList && soleUpcomingEvent(group, Date.now())?.id === rep.id) {
            // En gammal o-vald lista för samma event får inte öppna sig igen.
            if (unpickedGroupRef.current?.repId === rep.id) unpickedGroupRef.current = null;
            startTransition(() => {
                setGroupReturn(group);
                // En öppen lista för en ANNAN hög rivs av medlemskaps-effekten
                // nedan, som också minns den åt Bakåt.
                setGroupChoice(cur => (cur?.some(ev => ev.id === rep.id) ? null : cur));
                setSelectedEvent(rep);
            });
            return;
        }
        startTransition(() => {
            setGroupChoice(group);
            setSelectedEvent(rep);
        });
    }, []);
    // Radklicket i kortets väljarlista: välj eventet OCH lämna väljarläget —
    // kortet visar därefter det valda eventet som vanligt.
    // VÄLJARLISTAN FÅR FÄRSKA OBJEKT (#227): groupChoice fångas vid brick-
    // klicket, ofta innan kortlagret (värd, pris, bild) landat - och raderna
    // visar nu arrangör och pris. Slå upp samma id i dagens eventlista så
    // raderna fylls i när lagret mergats; event som filtrerats bort ur
    // listan behåller sitt gamla objekt.
    const groupChoiceFresh = useMemo(() => {
        if (!groupChoice) return null;
        const ids = new Set(groupChoice.map(ev => ev.id));
        const fresh = new Map<string, LinkEvent>();
        for (const ev of visibleEvents) if (ids.has(ev.id)) fresh.set(ev.id, ev);
        return groupChoice.map(ev => fresh.get(ev.id) ?? ev);
    }, [groupChoice, visibleEvents]);
    const handlePickFromGroup = useCallback((evt: LinkEvent) => {
        // Läs gruppen INNAN väljarläget rivs — annars finns ingen väg tillbaka
        // till listan man just stod i.
        const cameFrom = groupChoiceRef.current;
        startTransition(() => {
            setGroupReturn(cameFrom);
            setGroupChoice(null);
            setSelectedEvent(evt);
        });
    }, []);
    // Tillbaka-pilen i kortets header: sätt tillbaka väljarläget till den
    // grupp man kom ifrån. Valet står kvar (det är medlem i gruppen), så
    // medlemskaps-effekten nedan river inte listan direkt.
    const handleBackToGroup = useCallback(() => {
        const back = groupReturnRef.current;
        if (back) startTransition(() => setGroupChoice(back));
    }, []);
    // Väljarläget överlever bara så länge valet står kvar i gruppen: stängs
    // kortet (kartklick), eller byter man event via Nästa/svep/sök/dagbyte,
    // ska listan inte ligga kvar. (Ett nytt multibrick-klick sätter grupp +
    // rep atomiskt i handleSelectGroup — rep är medlem, så det rensas inte.)
    useEffect(() => {
        if (!groupChoice) return;
        if (selectedEvent && groupChoice.some(ev => ev.id === selectedEvent.id)) {
            // Medlemmen som är vald MEDAN listan visas (= rep:en) — det är
            // hit "visa listan igen"-återställningen nedan siktar.
            groupRepRef.current = selectedEvent.id;
            return;
        }
        // Valet lämnade gruppen MEDAN listan fortfarande visades = man gick
        // vidare (Nästa/svep/sök) utan att välja något ur den. Minns listan;
        // backar man till rep:en ska den upp igen. Stängt kort (selectedEvent
        // null) är slutet på resan — inget att komma tillbaka till.
        if (selectedEvent && groupRepRef.current) {
            unpickedGroupRef.current = { repId: groupRepRef.current, group: groupChoice };
        }
        setGroupChoice(null);
    }, [selectedEvent, groupChoice]);
    // Återställningen: landar valet på rep:en igen (Bakåt-knappen, eller en
    // Nästa-slinga som kommer runt) medan en o-vald lista ligger stashad →
    // öppna väljarlistan i stället för representantens kort. Engångs — ett
    // val ur den återöppnade listan går sedan den vanliga vägen (groupReturn).
    useEffect(() => {
        const un = unpickedGroupRef.current;
        if (!un || !selectedEvent || selectedEvent.id !== un.repId) return;
        unpickedGroupRef.current = null;
        setGroupChoice(un.group);
    }, [selectedEvent]);
    // Tillbaka-historiken lever LÄNGRE än väljarläget (Josef 1/9): bläddrar man
    // vidare med Nästa och sedan tillbaka ska pilen stå där igen, så vägen till
    // multievent-listan aldrig går förlorad mitt i en bläddring. Gruppen ligger
    // därför kvar; det är PILENS SYNLIGHET som villkoras på att det valda
    // eventet är medlem (se onBackToGroup nedan). Rensas bara när kortet
    // faktiskt stängs — då är resan slut.
    useEffect(() => {
        if (selectedEvent) return;
        if (groupReturn) setGroupReturn(null);
        unpickedGroupRef.current = null; // stängt kort = resan slut
        groupRepRef.current = null;
    }, [selectedEvent, groupReturn]);

    // Sök- och profilpanelen delar plats under navbaren - en i taget.
    useEffect(() => {
        if (searchQuery.trim()) setProfilePanelOpen(false);
    }, [searchQuery]);
    const handleToggleProfile = useCallback(() => {
        setProfilePanelOpen(o => !o);
        // (setSearchQuery('') låg här när termen bodde i navbarens sökfält -
        // sedan 11/10 ägs den av kortsöket, och en ensidig nollning hade bara
        // osynkat kartan mot fältet. Effekten ovan stänger fortfarande
        // panelen när man börjar söka.)
    }, []);

    // Formulärets "sista gången"-rad: vilket datum serien tar slut med valt
    // antal gånger och vald rytm. Utan den måste man räkna veckor i huvudet.
    const seriesEndPreview = useMemo(() => {
        if (!newEventRepeats || !newEventRepeatTimes || !newEventTime) return null;
        const start = new Date(newEventTime);
        if (isNaN(start.getTime())) return null;
        return lastOccurrenceFor(start, newEventRepeatTimes, newEventRepeatInterval)
            .toLocaleDateString('sv-SE', { weekday: 'short', day: 'numeric', month: 'short' });
    }, [newEventRepeats, newEventRepeatTimes, newEventRepeatInterval, newEventTime]);

    // "Fler detaljer": bara TIPS fäller ihop länk, arrangör och beskrivning.
    // Arrangera, önska och redigera visar allt, och ifyllda fält fälls
    // aldrig ihop (byter man från arrangera till tips ligger texten kvar synlig).
    const showDetailFields = createKind === 'wish' || newEventRole === 'host' || !!editingEventId || showMoreDetails
        || !!(newEventUrl.trim() || newEventHost.trim() || newEventDescription.trim());

    // Användarens egna skapade event — visas i profilpanelen.
    const myEvents = useMemo(
        () => (user ? events.filter(e => e.userCreated && e.hostUid === user.uid) : []),
        [events, user]
    );

    // Rutläget: ett sparat event i en annan del av landet (eller bortom
    // tidsfönstret) finns inte i rutorna - hämta det styckvis, annars
    // försvann det tyst ur profilens Sparade-mapp. De senast sparade räcker
    // (äldre sparningar har oftast passerat och finns inte i datat alls;
    // varje id kostar ett litet uppslag).
    useEffect(() => {
        if (!eventsSettled || !savedEventIds.size) return;
        void linkEventService.ensureEvents([...savedEventIds].slice(-30));
    }, [eventsSettled, savedEventIds]);

    // Användarens GPS-position — rapporteras upp från kartan (den blå plats-
    // pricken). EventCard visar avståndet från den till det valda eventet.
    // null tills positionen är känd.
    const [userPos, setUserPos] = useState<{ lat: number; lng: number } | null>(null);

    // VARIFRÅN SÖKET RÄKNAR "NÄRA" (20-21/10): filterlistan har det
    // närmaste först inom varje dag och det fria söket närområdet först
    // (kortet avgör läget, utils/eventSearch). Sökets ort, annars ens
    // position i kartans ruta, annars rutans mitt - den LUGNADE rutan, så
    // raderna inte kastas om medan kameran glider.
    const listOrigin = useMemo(
        () => nearestOrigin(searchCity, userPos, settledMapBounds),
        [searchCity, userPos, settledMapBounds],
    );
    // Kategoriordet går före ett kartfilter som säger något annat (🔥,
    // en källa, andra kategorier) - chipsen lyser ju fortfarande, så säg
    // varför listan inte följer dem. Samma som kartans val = ingen rad.
    const searchFilterNote = useMemo(() => {
        if (!categorySearch) return null;
        const sameAsMap = !popularOnly && !julOnly && !mapSource && mapCategories.size === searchCategories.size
            && [...searchCategories].every(c => mapCategories.has(c));
        if (sameAsMap || (!popularOnly && !julOnly && !mapSource && mapCategories.size === 0)) return null;
        const labels = [...searchCategories].map(c => categoryLabel(c)).join(' och ');
        return `Visar allt inom ${labels} - sökordet går före filtret.`;
    }, [categorySearch, searchCategories, popularOnly, julOnly, mapSource, mapCategories]);

    // PLATSFRÅGAN (Josef 10/10): kartan frågar ALDRIG vid sidladdning - bara
    // tyst om platsen redan är tillåten. Frågan kommer när onboardingen slutar
    // i "där jag är": "Där jag är" i stadsväljaren (explicit, frågar alltid),
    // och Hoppa över / krysset / klick bredvid välkomstrutan när ingen stad är
    // vald (högst en gång per sidladdning). Vald stad = ingen fråga alls, och
    // djuplänkar frågar aldrig.
    const [locationAskNonce, setLocationAskNonce] = useState(0);
    const locationAskedRef = useRef(false);
    const askLocation = useCallback((explicit = false) => {
        if (!explicit && locationAskedRef.current) return;
        locationAskedRef.current = true;
        setLocationAskNonce(n => n + 1);
    }, []);

    // Spegla närmaste stad till users/{uid} (max 1 gång/dygn) — underlag för
    // stadssegmenterade medlemsutskick. Manuellt vald stad i profilen vinner.
    useSaveUserCity(userPos);

    // STADSNAMNS-LÄNKENS MÅL (Josef 2/9): "hoppa över sidan där man ser alla
    // städer och kom direkt till den där man befinner sig" — plattan länkar
    // till STADSSIDAN för den stad man är i, inte till /evenemang-indexet.
    // Punkten är kartmitten när plattan visar en stad (namnet och länken ska
    // peka på SAMMA ort; mitt i ett stadshopp är MÅLET sanningen, som för
    // liveCityName), annars — utzoomad "Sverige"-vy — GPS-positionen. Finns
    // ingen stadssida inom CITY_PAGE_MAX_KM (Kiruna) blir det indexet som
    // förut. Server-HTML:n bär alltid /evenemang: det är Googles crawlbara
    // väg in i hierarkin, och hydreringen matchar eftersom mapCenter/userPos
    // är null i första klientrendern också.
    const cityLink = useMemo(() => {
        const jumping = cityTourTarget && boundsCityKey !== cityTourTarget.key;
        const pos = jumping ? cityTourTarget
            : liveCityName && liveCityName !== 'Sverige' && mapCenter ? mapCenter
            : userPos;
        const city = pos ? nearestCityPage(pos.lat, pos.lng) : null;
        return city
            ? { href: cityPageHref(city), label: `Alla evenemang i ${city.name}`, aria: `Alla evenemang i ${city.name} — stadssidan med dag-för-dag-lista` }
            : { href: '/evenemang', label: 'Evenemang stad för stad', aria: `Evenemang stad för stad — se allt i ${liveCityName ?? 'Sverige'} och andra städer` };
    }, [cityTourTarget, boundsCityKey, liveCityName, mapCenter, userPos]);

    // Dagplattans etikett (delas av plattan och dess aria). Fillets-mätningen
    // som stod här är RIVEN 7/10 kväll (tredje varvet, Josef: "den ser jätte
    // konstig ut") — plattan är nu EN kapsel med dagchipet INUTI, se JSX:en.
    const plattaDayLabel = mapOrganizer && organizerRange === 'all'
        ? 'Alla'
        : getDayLabel(dayOffset, mapOrganizer ? organizerDays : effectiveRangeDays);
    // "1v+" vid dagen i plattan också (#311, Josef 1/12: "så ser man det även
    // när eventkortet täcker datumväljaren där nere"). Bara när plattan visar
    // EN dag, inte veckan, "Alla" eller arrangörens intervall.
    const plattaWeeksAhead = !(mapOrganizer && organizerRange === 'all')
        && (mapOrganizer ? organizerDays : effectiveRangeDays) === 1
        && weeksAheadLabel(dayOffset) !== null;

    // KARTVALET I PROFILEN (#459, Josef 16/12: "kan du göra så man har
    // alternativ för vilka skyltar som man visar, och om man vill ha väder och
    // moln. så man kan bestämma det själv i profilen."): skylttyperna, vädret
    // över kartan och molnen. Enheten minns valet, kontot vinner (läses i
    // kategorihydreringen nedan, users.kartval).
    const { val: kartVal, change: setKartVal, applyAccount: applyAccountKartVal } = useKartVal(user?.uid ?? null);
    // VÄDRET I PLATTAN (#202, Josef 13/11: "hämta in vädret på den givna
    // platsen och tempratur. som vi kan visa uppe stadssida knappen"): SMHI:s
    // punktprognos för ORTEN i plattan (samma ort som namnet - aldrig
    // besökarens position), i dagchipet: "IDAG · ⛅ 3°". Bara när plattan
    // visar en ort och en enskild dag - inte "Sverige", veckan eller
    // arrangörsläget. Hämtas direkt från SMHI (hooks/useCityWeather).
    const plattaWeatherPoint = useMemo(() => {
        if (!liveCityName || liveCityName === 'Sverige') return null;
        if (cityTourTarget && boundsCityKey !== cityTourTarget.key) return { lat: cityTourTarget.lat, lng: cityTourTarget.lng };
        if (!mapCenter) return null;
        const city = nearestCityPoint(mapCenter.lat, mapCenter.lng);
        return { lat: city.lat, lng: city.lng };
    }, [liveCityName, cityTourTarget, boundsCityKey, mapCenter]);
    const plattaWeather = useCityWeather(
        plattaWeatherPoint,
        dayOffset,
        !mapOrganizer && effectiveRangeDays === 1 && dayOffset >= 0,
    );
    // VÄDRET ÖVER KARTAN (#308): dygnssvepet vid dagbyte (molnen, nederbörden
    // och solen följer timme för timme; klockan RIVEN #317) och sedan dagchipets
    // eget väder. Plattans väder sveper inte med (#344) - det hoppar direkt. (Testknappen som stegade symbolerna
    // i dev är RIVEN 3/12 när vädret kom ut i apparna - bygg inte tillbaka.)
    // SNÖ PÅ BACKEN (#381, Josef 8/12: "snö på backen när det har snöat, alltså
    // tills det blir plusgrader igen"): har det snöat på plattans ort och inte
    // varit plusgrader sedan dess blir kartans mark vit (hooks/useSnowCover,
    // regeln i kontraktets snowCover). Samma ort, dag och villkor som vädret.
    // Vädret avslaget i profilen (#459): ingen snö på marken, och inget hämtas.
    const snowOnGround = useSnowCover(
        plattaWeatherPoint,
        dayOffset,
        kartVal.vader && !mapOrganizer && effectiveRangeDays === 1 && dayOffset >= 0,
    );
    // Bara i npm run dev: ?sno=1 lägger snön oavsett väder, så täcket går att
    // granska en dag utan snö. Läses en gång vid start (URL-synken skriver om
    // adressfältet). Finns inte i produktion.
    const [devSnow] = useState(() => process.env.NODE_ENV !== 'production'
        && typeof window !== 'undefined'
        && new URLSearchParams(window.location.search).has('sno'));
    const sweptWeather = useWeatherSweep(plattaWeather, dayOffset);
    const mapWeatherSymbol = sweptWeather.symbol;
    const mapWeatherTime = sweptWeather.timeMs;
    // EGNA IKONER PÅ BRICKORNA (#367, standard sedan #371): de vita ikonerna
    // gäller i produktion. Testknappen (bara npm run dev) växlar stilen för
    // jämförelse, och kartan bakar om brickorna när proppen ändras.
    const [symbolStyle, setSymbolStyle] = useState<BrickaSymbolStyle>('linje');

    // ── Var kartan LANDAR ────────────────────────────────────────────────────
    // I staden du är i, inte Stockholm (Josef 9/8). Ligger här nere för att
    // effekten behöver userPos; själva bildspelet bor långt ovanför.
    // Startar när kartan är igång (mapCenter satt) OCH vi antingen vet var
    // användaren är eller väntat klart på platstjänsten.
    //
    // INGEN GRIND MOT VÄLKOMSTRUTAN (31/8): landningen väntade förut på att
    // rutan klickats ner, så att intro-resan hann visa hela landet. Intro-
    // kameran är borttagen — nu ska kartan ligga över din stad så tidigt som
    // möjligt, även bakom rutan. (LandningsPULSEN väntar fortfarande på
    // welcomeDone: dag→vecka-blinken får inte gå av bakom modalen.)
    useEffect(() => {
        if (tourAutoStartedRef.current) return;
        if (!tourPlaying) return;                       // stoppad innan vi hann starta
        if (!mapCenter) return;                         // kartan inte klar än
        // VALD STARTSTAD (8/10) vinner över GPS:en - ingen väntan på
        // platstjänsten, och den GPS-landade staden skrivs inte över.
        const chosen = readChosenCity();
        if (!userPos && !tourGpsWaitOver && !chosen) return; // ge platstjänsten en chans
        tourAutoStartedRef.current = true;
        if (chosen) {
            tourCityIndexRef.current = nearestTourCityIndex(chosen.lat, chosen.lng);
            flyToPoint(chosen.lat, chosen.lng, chosen.name);
        } else if (userPos) {
            // ORTEN man är närmast (stora CITY_POINTS-listan) — inte den råa
            // GPS-punkten och inte närmsta storstad ur rundan. Samma regel som
            // skylt-knappen, så första besöket och en omstart landar likadant:
            // bor man i Hudiksvall ska rutan säga Hudiksvall.
            const city = nearestCityPoint(userPos.lat, userPos.lng);
            tourCityIndexRef.current = nearestTourCityIndex(city.lat, city.lng);
            flyToPoint(city.lat, city.lng, city.name);
            pendingHereRef.current = false;  // "där jag är" är nu uppfyllt
            // Kom ihåg staden: NÄSTA besök öppnar kartan här direkt, utan att
            // vänta in platstjänsten (V2Map läser den vid map-init).
            writeStartCity({ lat: city.lat, lng: city.lng, zoom: TOUR_ZOOM, name: city.name });
        } else {
            // Blindstart: vi hann inte få svar från platstjänsten (rutan står
            // ofta kvar och väntar på ett tryck). Effekten nedan flyttar oss
            // hem så fort svaret kommer.
            tourStartedBlindRef.current = true;
            // Har vi en sparad stad från förra besöket ÄR vi redan där (V2Map
            // öppnade kartan i den) — landa i den i stället för att kastas till
            // rundans första storstad. Hoppet blir tyst: sameCityView i V2Map
            // ser att vi står i vyn och kvitterar utan frostruta, men ankaret
            // och landningskvittot sätts som vid vilket hopp som helst.
            const saved = readStartCity();
            if (saved) {
                tourCityIndexRef.current = nearestTourCityIndex(saved.lat, saved.lng);
                flyToPoint(saved.lat, saved.lng, saved.name);
            } else {
                flyToCity(0);
            }
        }
    }, [tourPlaying, mapCenter, userPos, tourGpsWaitOver, flyToCity, flyToPoint]);

    // Efterhämtning: trycker man "Tillåt" i platsrutan EFTER att rundan redan
    // startat blint ska man flyttas hem direkt (Josef 9/8 — man blev kvar i
    // gissningsstaden). Bara om bildspelet fortfarande rullar orört: har man
    // själv rört kartan, valt en vägskylt eller tryckt play är staden ett eget
    // val och ska inte ryckas undan (de nollar flaggan). Undantag: har man
    // själv valt "där jag är" (pendingHereRef) flyger vi hem ändå.
    useEffect(() => {
        if (!userPos) return;
        const wantedHere = pendingHereRef.current;
        if (!tourStartedBlindRef.current && !wantedHere) return;
        pendingHereRef.current = false;
        if (!tourPlaying && !wantedHere) { tourStartedBlindRef.current = false; return; }
        tourStartedBlindRef.current = false;
        tourAutoStartedRef.current = true;
        // Samma orts-uppslag som auto-starten: hem = närmsta ORT, inte storstad.
        const city = nearestCityPoint(userPos.lat, userPos.lng);
        tourCityIndexRef.current = nearestTourCityIndex(city.lat, city.lng);
        flyToPoint(city.lat, city.lng, city.name);
        writeStartCity({ lat: city.lat, lng: city.lng, zoom: TOUR_ZOOM, name: city.name });
        startCityPulse();                // staden får sin fulla tid från nu
    }, [userPos, tourPlaying, flyToPoint, startCityPulse]);

    // ── Startstaden (8/10) ───────────────────────────────────────────────────
    // Flyg till ett nytt startval: vald ort, eller (null) "där jag är" = orten
    // närmast GPS:en. Utan GPS-svar än väntar vi in det via efterhämtningen
    // ovan (pendingHereRef) - positionen efterfrågas först i och med valet.
    const flyToStartChoice = useCallback((city: CityPoint | null) => {
        const target = city ?? (userPos ? nearestCityPoint(userPos.lat, userPos.lng) : null);
        if (!target) {
            pendingHereRef.current = true;
            return;
        }
        tourAutoStartedRef.current = true;
        tourStartedBlindRef.current = false;
        pendingHereRef.current = false;
        tourCityIndexRef.current = nearestTourCityIndex(target.lat, target.lng);
        flyToPoint(target.lat, target.lng, target.name);
        if (!city) writeStartCity({ lat: target.lat, lng: target.lng, zoom: TOUR_ZOOM, name: target.name });
        startCityPulse();
    }, [userPos, flyToPoint, startCityPulse]);

    // ── Tillbaka till där du är (#380) ──────────────────────────────────────
    // Josef 8/12: "om webbläsaren eller appen vet var jag är ... då ska det
    // ju komma upp en sådan tillbakaknapp uppe vid ortsnamnet, så att man kan
    // ta sig tillbaka till där man är om man vandrar bort på kartan."
    // Knappen bredvid stadsplattan syns när positionen är känd och pricken är
    // utanför den synliga kartan, eller när kartan är utzoomad till "Sverige"
    // (utils/backToMe, testad). Den frågar aldrig efter platsen själv.
    // Ett öppet kort på mobilen täcker kartans nedre del - pricken där bakom
    // räknas som utanför bild, samma mått som Nästa använder.
    const backToMeVisible = showBackToMe({
        pos: userPos,
        bounds: mapBounds,
        settledBounds: settledMapBounds,
        zoom: mapZoom,
        awayBelowZoom: CITY_NAME_MIN_ZOOM,
        jumping: inCityJump,
        coveredFraction: !sidePanelMode && (selectedEvent || groupChoice || searchSheetOpen) ? TOUR_CARD_COVER_FRACTION : 0,
    });
    // Trycket = ett vanligt stadshopp till pricken, som sökets stadsträff
    // (handlePickSearchCity): ankaret flyttas så brickorna tänds,
    // landningspulsen spelas och ett öppet kort släpps - man har valt att åka
    // därifrån. Namnet i frostrutan följer plattans regel (liveCityName).
    const handleBackToMe = useCallback(() => {
        if (!userPos) return;
        const city = nearestCityPoint(userPos.lat, userPos.lng);
        const label = haversineKm(userPos.lat, userPos.lng, city.lat, city.lng) > CITY_NAME_MAX_KM ? 'Sverige' : city.name;
        tourAutoStartedRef.current = true;
        tourStartedBlindRef.current = false;
        pendingHereRef.current = false;
        tourCityIndexRef.current = nearestTourCityIndex(userPos.lat, userPos.lng);
        startTransition(() => {
            setGroupChoice(null);
            setSelectedEvent(null);
        });
        flyToPoint(userPos.lat, userPos.lng, label, backToMeZoom(mapZoom, TOUR_ZOOM));
        startCityPulse();
        setTourPlaying(true);
    }, [userPos, mapZoom, flyToPoint, startCityPulse]);

    const saveAccountStartChoice = useCallback((city: CityPoint | null) => {
        if (!user) return;
        setDoc(doc(db, 'users', user.uid), { startstad: city ? city.name : null }, { merge: true })
            .catch(e => console.warn('Kunde inte spara startstaden:', e));
    }, [user]);

    const handleStartPickerDone = useCallback(({ city, filter }: { city: CityPoint | null; filter?: { kats: EventCategoryType[]; pop: boolean } }) => {
        const changed = (readChosenCity()?.name ?? null) !== (city?.name ?? null);
        writeChosenCity(city);
        setStartPickerDone(true);
        setChosenStart(city);
        saveAccountStartChoice(city);
        // Kategorierna är en PREFERENS, inte ett filter (#271, ägarbeslut
        // 22/11): de sparas som favoriter (tjockare ram, först i listan och
        // Nästa) och kartfiltret mapCategories rörs INTE - allt visas.
        // 🔥 är fortfarande kartans sparade filter (mapFilter.pop, bricka
        // med ✕). Fler-källorna finns inte i introt (#283) - de nås via
        // sökpanelen.
        if (filter) {
            setFavoriteCategories(new Set(filter.kats));
            writeFavoriteCategories(filter.kats);
            setPopularOnly(filter.pop);
        }
        setStartPicker(null);
        setWelcomeDone(true);
        // "Där jag är" vid första frågan = där vi redan står: inget hopp. Utan
        // känd position (frågan ställdes först nu, 10/10) väntar vi in den.
        if (changed || city || !userPos) flyToStartChoice(city);
    }, [saveAccountStartChoice, flyToStartChoice, userPos]);

    const handleStartPickerSkip = useCallback(() => {
        // Hoppa över i onboardingen = dagens beteende, och frågan kommer inte
        // igen (inte heller på kontots andra enheter). Avbryt från profilen
        // ändrar ingenting.
        if (startPicker?.withCategories && !readStartPickerDone()) {
            markStartPickerDone();
            setStartPickerDone(true);
            saveAccountStartChoice(readChosenCity());
        }
        setStartPicker(null);
        setWelcomeDone(true);
        // Hoppa över = "där man är" → nu (först nu) frågar vi om platsen.
        if (startPicker?.withCategories && !readChosenCity()) askLocation();
    }, [startPicker, saveAccountStartChoice, askLocation]);

    // Kontots startstad (users.startstad), läst i kategorihydreringen nedan.
    // Kontot vinner över enheten; saknas fältet tar kontot enhetens svar, och
    // har ingen av dem svarat får inloggade frågan här (de ser aldrig
    // välkomstrutan). Ref - hydreringen ligger längre ner i filen.
    const startPickerAskedRef = useRef(false);
    const applyAccountStartRef = useRef<(value: unknown) => void>(() => {});
    applyAccountStartRef.current = (value: unknown) => {
        const parsed = parseAccountStartChoice(value);
        if (parsed.kind === 'unset') {
            if (readStartPickerDone()) saveAccountStartChoice(readChosenCity());
            else if (!deepLinkVisitRef.current && !startPickerAskedRef.current) {
                startPickerAskedRef.current = true;
                setStartPicker({ withCategories: true });
            }
            return;
        }
        const city = parsed.kind === 'city' ? parsed.city : null;
        const before = readChosenCity()?.name ?? null;
        writeChosenCity(city);
        setStartPickerDone(true);
        setChosenStart(city);
        // Valet gjordes på en annan enhet: flytta bara om kartan fortfarande
        // står orörd i startvyn - aldrig mitt i att man tittar.
        if (before !== (city?.name ?? null) && tourPlayingRef.current && !deepLinkVisitRef.current) {
            flyToStartChoice(city);
        }
    };

    // Hoppa till ett specifikt event (från sökträff eller sparat-listan): byt
    // till eventets dag, välj det (kameran flyger dit) och stäng panelen.
    // Dagbytet märks som eget (ownDaySwitchRef) så dagbytes-heuristiken inte
    // byter bort vårt val mot närmaste-event-logiken.
    const jumpToEvent = useCallback((evt: LinkEvent) => {
        const startOfToday = new Date();
        startOfToday.setHours(0, 0, 0, 0);
        const offset = Math.floor((evt.time.getTime() - startOfToday.getTime()) / 86_400_000);
        ownDaySwitchRef.current = offset;
        // Panelerna stängs urgent (direkt visuell respons); dag+val är den
        // tunga omrenderingen och körs som transition.
        setSearchQuery('');
        setProfilePanelOpen(false);
        startTransition(() => {
            setDayOffset(offset);
            setDayRangeDays(1);
            setSelectedEvent(evt);
        });
    }, []);

    // Ta bort från sparade (hjärtat på kortet eller krysset i sparat-listan).
    const handleUnsaveEvent = useCallback((eventId: string) => {
        // Gilla-räknaren backar bara när det fanns en gillning att ta bort.
        if (savedRef.current.has(eventId)) recordEventLike(eventId, -1);
        setSavedEventIds(prev => {
            const next = new Set(prev);
            next.delete(eventId);
            return next;
        });
    }, []);

    // ── Stjärn-gåvan ⭐: /?stjarna=<KOD> ─────────────────────────────────────
    // Tack-kampanj till de första användarna: en gåvolänk ger EN stjärna som
    // sätts på valfritt event — eventet lyser då (guldbricka + alltid synlig,
    // som userCreated) för ALLA tills det passerat. Spärren är per (konto,
    // kod) sedan 22/8: olika länkar ger fler stjärnor till samma konto.
    // All skrivning sker i Cloud Functions (redeemStarGift/placeStar);
    // klienten läser bara eventStars + sina egna stjärn-fält.
    //
    // Vilka event som har en stjärna — litet live-set som överlagras på kartan
    // och kortet (stjärnan bor ALDRIG i aggregaten: de byggs 1 gång/dygn +
    // CDN-cachas och skulle släpa upp till ett dygn).
    const [starredEventIds, setStarredEventIds] = useState<Set<string>>(new Set());
    useEffect(() => starService.subscribeStarredEventIds(setStarredEventIds), []);

    // Egna oplacerade stjärnor. Sedan 22/8 är gåvan per (konto, kod): olika
    // kampanjlänkar ger fler stjärnor till samma konto och de staplas, så det
    // här är ett ANTAL, inte en flagga. Gamla dokument saknar räknaren →
    // härled ur legacy-flaggan (samma fallback som i functions).
    // Läses från users/{uid} vid inloggning, uppdateras optimistiskt efteråt.
    const [starsAvailable, setStarsAvailable] = useState(0);
    useEffect(() => {
        if (!user) { setStarsAvailable(0); return; }
        let cancelled = false;
        userService.getUserProfile(user.uid).then(profile => {
            if (cancelled || !profile) return;
            setStarsAvailable(typeof profile.starsAvailable === 'number'
                ? Math.max(0, profile.starsAvailable)
                : profile.starGift === 'unused' ? 1 : 0);
        }).catch(err => console.warn('Kunde inte läsa stjärn-status:', err));
        return () => { cancelled = true; };
    }, [user]);

    // ── Återkomst från Stripe: /?boost_session=cs_… ─────────────────────────
    // Stripe skickar tillbaka webbläsaren hit efter betalningen. confirmBoost
    // hämtar sessionen från Stripe, kräver payment_status === 'paid' och sätter
    // featuredUntil — betalningen verifieras alltså i backend, aldrig här.
    // Parametern städas ur URL:en direkt (kvittot i backend gör en omladdning
    // ofarlig, men en ren adress är bättre att dela vidare).
    const pendingBoostSessionRef = useRef<string | null>(null);
    useEffect(() => {
        const params = new URLSearchParams(window.location.search);
        const sessionId = params.get('boost_session');
        if (!sessionId) return;
        pendingBoostSessionRef.current = sessionId;
        params.delete('boost_session');
        const qs = params.toString();
        window.history.replaceState(null, '', qs ? `?${qs}` : window.location.pathname);
    }, []);
    useEffect(() => {
        const sessionId = pendingBoostSessionRef.current;
        if (!sessionId) return;
        // Vänta tills Firebase återställt sessionen — anropet kräver inloggning,
        // och `user` är null under restoren.
        if (authLoading || !user) return;
        pendingBoostSessionRef.current = null;
        const t = toast.loading('Aktiverar boosten…');
        confirmEventBoost(sessionId)
            .then(res => {
                toast.dismiss(t);
                if (res.applied) {
                    // Nivåns längd (1/7/30 dagar) ägs av backend och är okänd
                    // här efter redirecten — håll bekräftelsen generell.
                    toast.success('Boostat! Eventet lyfts fram på kartan.', { icon: <ToastIkon icon={Rocket} tone="guld" /> });
                    logBoostPurchase(sessionId, res);
                } else if (res.alreadyApplied) {
                    toast.success('Boosten är redan aktiverad.', { icon: <ToastIkon icon={Rocket} tone="guld" /> });
                } else {
                    toast('Betalningen är inte klar än — boosten aktiveras så fort den går igenom.');
                }
            })
            .catch(err => {
                toast.dismiss(t);
                console.error(err);
                toast.error(err instanceof Error ? err.message : 'Kunde inte aktivera boosten.');
            });
    }, [user, authLoading]);

    // Gåvolänken läses EN gång vid mount (samma anda som ?event=-hanteringen
    // nedan, men oberoende av eventsLoaded — inlösen behöver ingen eventdata).
    // Koden parkeras i en ref och parametern städas ur URL:en direkt så en
    // omladdning inte försöker igen. Utloggad → login-modalen med förklaring;
    // inlösen-effekten nedan fyrar sedan så fort user landat.
    const pendingStarCodeRef = useRef<string | null>(null);
    useEffect(() => {
        const params = new URLSearchParams(window.location.search);
        // ?s= är kortformen (kortlänken /s/<kod> landar här med den);
        // ?stjarna= är originalet och måste fortsätta funka — de gamla
        // länkarna ligger i utskickade mejl och FB-inlägg. Kortformerna är
        // alias för samma kampanj, functions normaliserar dem.
        const code = params.get('stjarna') ?? params.get('s');
        if (!code) return;
        pendingStarCodeRef.current = code;
        params.delete('stjarna');
        params.delete('s');
        const qs = params.toString();
        window.history.replaceState(null, '', qs ? `?${qs}` : window.location.pathname);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // ?skapa=1 — stadssidornas "arrangera själv"-CTA. Platsen VÄLJS FÖRST
    // (Josef 4/9: "man måste ju välja var eventet ska vara"): kartan står
    // redan över staden (?plats=), och när welcome-rutan stängts går vi in i
    // placing-läget: brickan i kartans mitt och rutan med Välj här
    // (PlacePicker, samma som plussets platsval sedan #375). deepPlacing
    // byter bara frågan i rutan.
    const pendingDeepCreateRef = useRef(false);
    // ?onska=1 (14/9): stadssidornas önske-CTA — SAMMA platsval-först-flöde
    // som ?skapa=1 men med önska-läget förvalt i arket, så flödet aldrig
    // tappas ("klickar man önska ska man direkt välja var man vill önska").
    const pendingDeepWishRef = useRef(false);
    // ?titel= (22/9): stadssidans snabbönska (med ?onska=1). Det man skrev
    // där står ifyllt när formuläret öppnas. Med ?skapa=1 blir det ett tips.
    const pendingDeepTitleRef = useRef<string | null>(null);
    const [deepPlacing, setDeepPlacing] = useState(false);
    useEffect(() => {
        const params = new URLSearchParams(window.location.search);
        const wish = params.has('onska');
        if (!params.has('skapa') && !wish) return;
        const titel = params.get('titel')?.trim().slice(0, 120);
        params.delete('skapa');
        params.delete('onska');
        params.delete('titel');
        pendingDeepTitleRef.current = titel || null;
        const qs = params.toString();
        window.history.replaceState(null, '', qs ? `?${qs}` : window.location.pathname);
        pendingDeepCreateRef.current = true;
        pendingDeepWishRef.current = wish;
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);
    useEffect(() => {
        if (!pendingDeepCreateRef.current || welcomeOpen) return;
        pendingDeepCreateRef.current = false;
        const deepWish = pendingDeepWishRef.current;
        if (deepWish) {
            pendingDeepWishRef.current = false;
            setCreateKind('wish');
        }
        if (pendingDeepTitleRef.current) {
            setNewEventTitle(pendingDeepTitleRef.current);
            if (!deepWish) setNewEventRole('tip');
            pendingDeepTitleRef.current = null;
        }
        setCreationMode('placing');
        setDeepPlacing(true);
    }, [welcomeOpen]);
    // ?skyltnal (#462): köpsidans "Sätt din skylt på kartan". Samma platsval
    // som skapa-flödet (PlacePicker) med ens egen symbol (#506), men Välj här leder till
    // köpsidan med punkten. Värdet är den egna nålens nyckel när man flyttar
    // en redan vald nål (då följer nyckeln och namnet med tillbaka), annars 1.
    // Kartan står redan över punkten via ?plats=. Väntar på welcome-rutan
    // som ?skapa.
    const [skyltNal, setSkyltNal] = useState<{ skyltId: string | null; namn: string | null; niva: SkyltNiva; hantera: boolean; hus: boolean } | null>(null);
    const pendingSkyltNalRef = useRef<{ skyltId: string | null; namn: string | null; niva: SkyltNiva; hantera: boolean; hus: boolean } | null>(null);
    useEffect(() => {
        const params = new URLSearchParams(window.location.search);
        if (!params.has(SKYLT_NAL_PARAM)) return;
        const id = params.get(SKYLT_NAL_PARAM);
        pendingSkyltNalRef.current = {
            skyltId: id && arEgenSkyltId(id) ? id : null,
            namn: params.get('namn')?.trim().slice(0, 80) || null,
            // Nivån man valt på köpsidan (#465) följer med tillbaka.
            niva: lasSkyltNiva(params.get('niva')),
            // En skylt man redan har (#466): Välj här leder tillbaka till Min skylt.
            hantera: params.get('hantera') === '1',
            // Spelhuset (#490): Välj här leder till husets köpsida.
            hus: params.get('hus') === '1',
        };
        params.delete(SKYLT_NAL_PARAM);
        params.delete('namn');
        params.delete('niva');
        params.delete('hantera');
        params.delete('hus');
        const qs = params.toString();
        window.history.replaceState(null, '', qs ? `?${qs}` : window.location.pathname);
    }, []);
    useEffect(() => {
        if (!pendingSkyltNalRef.current || welcomeOpen) return;
        setSkyltNal(pendingSkyltNalRef.current);
        pendingSkyltNalRef.current = null;
    }, [welcomeOpen]);
    const valjSkyltNal = useCallback(() => {
        const c = mapCenterRef.current;
        if (!c || !skyltNal) return;
        const slump = crypto.getRandomValues(new Uint32Array(2));
        const href = skyltNalKopHref({
            lat: c.lat, lng: c.lng, skyltId: skyltNal.skyltId, namn: skyltNal.namn, niva: skyltNal.niva, hantera: skyltNal.hantera, hus: skyltNal.hus,
            slump: (slump[0] * 2 ** 21 + (slump[1] >>> 11)) / 2 ** 53,
        });
        if (href) window.location.href = href;
    }, [skyltNal]);
    // Lämnas placing-läget någon annan väg (Välj här, Avbryt, skapat
    // klart) ska djuplänks-UI:t inte ligga kvar och spöka.
    useEffect(() => {
        if (creationMode !== 'placing' && deepPlacing) setDeepPlacing(false);
    }, [creationMode, deepPlacing]);
    useEffect(() => {
        if (!pendingStarCodeRef.current) return;
        // Vänta tills Firebase återställt sessionen — annars öppnas login-
        // modalen i onödan för redan inloggade (user är null under restoren).
        if (authLoading) return;
        if (!user) {
            // Visa login-modalen (en gång räcker — koden ligger kvar i refen
            // och effekten körs om när user loggat in).
            openLogin('Logga in för att hämta din stjärna');
            return;
        }
        const code = pendingStarCodeRef.current;
        pendingStarCodeRef.current = null;
        (async () => {
            const res = await starService.redeemStarGift(code);
            // Räknaren från servern gäller ALLTID när den finns med — även vid
            // success=false (koden var redan inlöst, men kontot kan ha kvar
            // stjärnor från andra länkar).
            if (typeof res.starsAvailable === 'number') setStarsAvailable(res.starsAvailable);
            if (res.success) {
                toast.success(
                    (res.starsAvailable ?? 1) > 1
                        ? `Du har ${res.starsAvailable} stjärnor! Öppna ett event och tryck på stjärnan bredvid hjärtat.`
                        : 'Du har en stjärna! Öppna ett event och tryck på stjärnan bredvid hjärtat.',
                    { duration: 8000, icon: <ToastIkon icon={Star} tone="guld" /> },
                );
            } else {
                // Redan inlöst kod eller ogiltig länk — visa bara beskedet.
                toast(res.message, { icon: <ToastIkon icon={Star} tone="guld" />, duration: 6000 });
            }
        })();
    }, [user, authLoading, openLogin]);

    // ── Vän-inbjudan från profilen: /?van=<uid> ──────────────────────────────
    // (Josef 13/10: "lägga till en vän direkt i profilen så man delar en länk
    // och bjuder in någon ... 1 var".) Kortet "{Namn} bjuder in dig" med Bli
    // vänner; acceptFriendInvite (functions) gör er till vänner direkt och
    // ger nya konton en stjärna var (inbjudaren högst 5 gånger). Inbjudan
    // parkeras i localStorage så den överlever inloggningen och ett nytt
    // konto (utils/friendInvite). Utloggad: Bli vänner öppnar inloggningen
    // och anropet görs när rutan stängts - då har ett nytt konto hunnit
    // spara sitt namn, som hamnar i inbjudarens vänlista.
    const [vanInbjudan, setVanInbjudan] = useState<{ fran: string; name: string | null; photoURL: string | null } | null>(null);
    const [vanBusy, setVanBusy] = useState(false);
    // Bli vänner trycktes medan man var utloggad - körs efter inloggningen.
    const vanAcceptPendingRef = useRef(false);
    useEffect(() => {
        const params = new URLSearchParams(window.location.search);
        const param = params.get(FRIEND_INVITE_PARAM);
        if (param !== null) {
            params.delete(FRIEND_INVITE_PARAM);
            const qs = params.toString();
            window.history.replaceState(null, '', qs ? `?${qs}` : window.location.pathname);
        }
        let raw: string | null = null;
        try { raw = localStorage.getItem(FRIEND_INVITE_KEY); } catch { /* privat läge */ }
        const nowMs = Date.now();
        const fran = pickFriendInvite(param, parseParkedInvite(raw, nowMs), null);
        if (!fran) {
            if (raw) try { localStorage.removeItem(FRIEND_INVITE_KEY); } catch { /* privat läge */ }
            return;
        }
        if (fran === param) {
            try { localStorage.setItem(FRIEND_INVITE_KEY, serializeInvite(fran, nowMs)); } catch { /* privat läge */ }
            // Landningsräknaren (18/10): bara vid ankomst VIA LÄNKEN (inte den
            // parkerade kopian), en gång per inbjudare och webbläsare.
            let landRaw: string | null = null;
            try { landRaw = localStorage.getItem(INVITE_LANDING_KEY); } catch { /* privat läge */ }
            const landning = registerLanding(landRaw, fran, nowMs);
            try { localStorage.setItem(INVITE_LANDING_KEY, landning.next); } catch { /* privat läge */ }
            if (landning.count) recordInviteLanding(fran);
        }
        let cancelled = false;
        fetchUserLite(fran).then(p => {
            if (!cancelled) setVanInbjudan({ fran, name: p.name, photoURL: p.photoURL });
        });
        return () => { cancelled = true; };
    }, []);
    const clearVanInbjudan = useCallback(() => {
        vanAcceptPendingRef.current = false;
        setVanInbjudan(null);
        try { localStorage.removeItem(FRIEND_INVITE_KEY); } catch { /* privat läge */ }
    }, []);
    const runVanAccept = useCallback(async (fran: string) => {
        setVanBusy(true);
        const res = await acceptFriendInvite(fran);
        setVanBusy(false);
        if (typeof res.starsAvailable === 'number') setStarsAvailable(Math.max(0, res.starsAvailable));
        if (res.success) {
            toast.success(res.message, { icon: res.vanStjarna ? <ToastIkon icon={Star} tone="guld" /> : <ToastIkon icon={Handshake} tone="bla" />, duration: 8000 });
        } else {
            toast(res.message, { duration: 6000 });
        }
        clearVanInbjudan();
    }, [clearVanInbjudan]);
    const handleVanAccept = useCallback(() => {
        if (!vanInbjudan) return;
        if (!user) {
            vanAcceptPendingRef.current = true;
            openLogin('Logga in eller skapa ett konto, så blir ni vänner och får en stjärna var');
            return;
        }
        void runVanAccept(vanInbjudan.fran);
    }, [vanInbjudan, user, openLogin, runVanAccept]);
    useEffect(() => {
        if (!vanInbjudan || authLoading || !user) return;
        // Ens egen länk (man testar att öppna den själv) - ingen inbjudan.
        if (user.uid === vanInbjudan.fran) { clearVanInbjudan(); return; }
        if (!vanAcceptPendingRef.current || authModal.open || vanBusy) return;
        vanAcceptPendingRef.current = false;
        void runVanAccept(vanInbjudan.fran);
    }, [vanInbjudan, user, authLoading, authModal.open, vanBusy, clearVanInbjudan, runVanAccept]);

    // Sätt stjärnan (bekräftelsedialogen bor i LinkEventCard). Optimistisk
    // uppdatering av båda staten — eventStars-lyssnaren bekräftar strax efter.
    const handlePlaceStar = useCallback(async (eventId: string) => {
        if (!user) { openLogin('Logga in för att sätta din stjärna'); return; }
        const res = await starService.placeStar(eventId);
        if (typeof res.starsLeft === 'number') setStarsAvailable(res.starsLeft);
        if (res.success) {
            setStarredEventIds(prev => {
                const next = new Set(prev);
                next.add(eventId);
                return next;
            });
            toast.success(
                (res.starsLeft ?? 0) > 0
                    ? `Din stjärna sitter! Eventet lyser nu för alla - du har ${res.starsLeft} kvar att sätta.`
                    : 'Din stjärna sitter! Eventet lyser nu för alla.',
                { duration: 6000, icon: <ToastIkon icon={Star} tone="guld" /> },
            );
        } else {
            toast.error(res.message);
        }
    }, [user, openLogin]);

    // ── Delbara länkar: ?event=<id>&dag=<n>&kategori=<a,b> ──────────────────
    // Läses EN gång när eventlistan först landat; därefter speglas valt event/
    // dag/kategorier till URL:en med replaceState (ingen history-spam, ingen
    // Next-navigation). Att dela länken återskapar exakt vy.
    const urlApplied = useRef(false);
    // ?plats= (stadssidornas kartbild, arrangörssidans och mejlens kartknapp)
    // fångas när sidan monteras och skickas till V2Map. URL-synken nedan skriver
    // om adressfältet utan plats= så fort eventen landat, och den dynamiskt
    // importerade kartan monteras ofta EFTER det (mätt 1/10: adressen omskriven
    // efter 1,4 s, kartan monterad efter 2,8 s). Då öppnade kartan i den sparade
    // staden: Växjö-besökaren som klickade Linköpings kartknapp hamnade i Växjö,
    // med arrangörsfiltret på 0 event i bild.
    // I en EFFEKT, inte vid första renderingen: kommer man hit via en intern
    // Link (arrangörssidans "Se alla på kartan") visar adressfältet förra sidan
    // ända tills Next bytt historiken i commit-fasen. Monteras kartan före den
    // här effekten (chunken redan laddad) läser den adressfältet själv.
    const [startPlats, setStartPlats] = useState<string | null>(null);
    useEffect(() => {
        setStartPlats(new URLSearchParams(window.location.search).get('plats'));
    }, []);
    // Sant när en delad länk styrde dag eller event — då ska auto-hoppet till
    // Imorgon (nedan) aldrig lägga sig i.
    const deepLinkedRef = useRef(false);
    // Djuplänkat event-id som ännu inte HITTATS i listan. Laddningen är
    // progressiv (dagens slice → fulla lagret → cards/desc + user-events i egen
    // poll) — vid kall last landar eventsLoaded ofta med BARA dagens event, och
    // ett stadsside-klick på en annan dags event fanns då inte ännu. Förr
    // gjordes uppslaget en enda gång ⇒ kortet öppnades bara ibland (varm cache).
    // Nu ligger id:t kvar här och prövas om vid varje events-uppdatering tills
    // det hittas eller datat är definitivt klart (eventsSettled).
    const pendingEventIdRef = useRef<string | null>(null);
    // Djuplänks-id vars styckuppslag (ensureEvents) är klart — först då får
    // "hittades inte"-toasten gå (eventets ruta kan annars bara vara ohämtad).
    const [deepLinkLookupDone, setDeepLinkLookupDone] = useState<string | null>(null);

    // Djuplänksöppningen sker i HELSKÄRM (Josef 29/8): den som klickat ett
    // event på en stadssida ska se hela eventet direkt — kortet täcker skärmen
    // och lägger sig ÖVER välkomstrutan (som har lägre z-index när ett kort är
    // öppet och står kvar framför först när kortet stängts). Engångsräknare —
    // EventCard förbrukar den per bump, vanliga kartklick öppnar som vanligt.
    const [fullOpenNonce, setFullOpenNonce] = useState(0);

    // Öppna det djuplänkade eventet: härled eventets dag så dagfiltret inte
    // gömmer det — och markera dagbytet som "redan hanterat" så day-switch-
    // effekten inte byter bort vårt val mot närmaste-event-heuristiken.
    const applyDeepLinkedEvent = useCallback((target: LinkEvent) => {
        const startOfToday = new Date(); startOfToday.setHours(0, 0, 0, 0);
        const offset = Math.floor((target.time.getTime() - startOfToday.getTime()) / 86_400_000);
        // PERIODEN FÖLJER MED (#273): stadssidans multibrickor länkar med
        // ?dag=0&dagar=N (heroBrickHref) - då visas idag och N dagar framåt i
        // stället för bara eventets egen dag, så brickan på kartan räknar
        // samma event som brickan man tryckte på. Läses ur URL:en här, så
        // alla vägar in (seed, aggregat, sen batch) gör likadant.
        let rangeDays = 0;
        try {
            const p = new URLSearchParams(window.location.search);
            const n = parseInt(p.get('dagar') ?? '', 10);
            if (p.get('event') === target.id && p.get('dag') === '0' && n > 1 && offset >= 0 && offset < n) rangeDays = Math.min(n, 31);
        } catch { /* ingen läsbar URL */ }
        const shownOffset = rangeDays ? 0 : offset;
        ownDaySwitchRef.current = shownOffset;
        setDayOffset(shownOffset);
        if (rangeDays) setDayRangeDays(rangeDays);
        setSelectedEvent(target);
        setFullOpenNonce(n => n + 1);
        // Landa där eventet ÄR — som ett skylt-hopp (samma kamerahopp OCH
        // reveal-ankare, annars står staden med bara nål-prickar). Rundan är
        // avstängd (?event= i auto-start-effekten), men pekas mot eventets
        // stad så play/skyltarna fortsätter rätt om man trycker.
        if (hasValidCoords(target)) {
            const city = nearestCityPoint(target.lat!, target.lng!);
            tourCityIndexRef.current = nearestTourCityIndex(city.lat, city.lng);
            flyToPoint(target.lat!, target.lng!, city.name);
        }
    }, [flyToPoint]);

    // ── PRIVAT INBJUDAN (#460) ──────────────────────────────────────────────
    // ?privat=<id>&k=<kod>. Fångas EN gång vid mount (URL-synken skriver om
    // adressfältet) och stryks ur adressen direkt, så koden varken blir kvar
    // i historiken eller följer med när man delar vyn. Utloggad: inloggningen
    // öppnas, och inbjudan väntar tills kontot finns.
    const privateInviteRef = useRef<{ docId: string; code: string } | null>(null);
    const [privateInvitePending, setPrivateInvitePending] = useState(false);
    useEffect(() => {
        const inv = parsePrivateInvite(window.location.search);
        if (!inv) return;
        privateInviteRef.current = inv;
        setPrivateInvitePending(true);
        deepLinkedRef.current = true;
        const rest = stripPrivateInvite(window.location.search);
        window.history.replaceState(window.history.state, '', `${window.location.pathname}${rest}${window.location.hash}`);
    }, []);
    useEffect(() => {
        if (!privateInvitePending || authLoading) return;
        const inv = privateInviteRef.current;
        if (!inv) return;
        if (!user) { openLogin('Logga in för att se eventet du är bjuden till'); return; }
        privateInviteRef.current = null;
        setPrivateInvitePending(false);
        const uid = user.uid;
        void (async () => {
            const res = await joinPrivateEvent(inv.docId, inv.code, uid);
            const found = res === 'joined' || res === 'already'
                ? await fetchPrivateEvent(inv.docId).catch(() => null)
                : null;
            if (!found) {
                toast.error('Inbjudan gäller inte längre. Be värden om en ny länk.');
                return;
            }
            const first = expandPrivateEvents([found.event], todayMidnight())[0];
            if (!first) {
                toast(`${found.event.title} har redan varit.`);
                return;
            }
            if (res === 'joined') {
                toast.success(`Du är med på gästlistan till ${found.event.title}!`, {
                    icon: <ToastIkon icon={PartyPopper} tone="gron" />,
                });
            }
            applyDeepLinkedEvent(first);
        })();
    }, [privateInvitePending, user, authLoading, openLogin, applyDeepLinkedEvent]);

    // ── DJUPLÄNKS-SNABBSTART ────────────────────────────────────────────────
    // ?event= ska inte vänta på Sverige-lagren (16+ MB JSON): stadssidorna
    // lämnar över det klickade eventets kortfält i sessionStorage, och
    // /api/event?id= svarar med fulla fält (inkl. HELA beskrivningen, ~1 kB)
    // ur aggregaten. Kortet öppnas komplett DIREKT vid boot; aggregaten tar
    // sedan över per id via selectedEvent-synken (som backfillar från
    // deepLinkDataRef tills lagren bär fälten själva).
    const deepLinkBootRef = useRef(false);
    useEffect(() => {
        if (deepLinkBootRef.current) return; // StrictMode kör effekter dubbelt
        deepLinkBootRef.current = true;
        let id: string | null = null;
        try { id = new URLSearchParams(window.location.search).get('event'); } catch { /* ingen läsbar URL */ }
        if (!id) return;
        const eventId = id;
        // Djuplänk = användaren har redan valt. Sätts här (före eventsLoaded)
        // så auto-hoppet till Imorgon aldrig hinner flytta dagen under seedens
        // öppna kort.
        deepLinkedRef.current = true;
        const seed = takeEventSeed(eventId);
        if (seed) {
            deepLinkDataRef.current = seed;
            deepLinkAppliedRef.current = eventId;
            deepLinkFlewRef.current = hasValidCoords(seed);
            applyDeepLinkedEvent(seed);
        }
        // API-svaret hämtas ÄVEN när seeden öppnat kortet: stadssidans
        // beskrivning är kapad vid ~300 tecken och delningssidans seed saknar
        // koordinater — svaret fyller luckorna. (Ingen cleanup-avbrytning:
        // StrictModes mount-unmount-mount skulle annars kasta bort svaret.)
        fetchDeepLinkEvent(eventId).then((full) => {
            if (!full) return;
            // Ett djuplänkat event bortom tidsfönstret: kortet lever på API-
            // svaret, men dagens räknare/grannlista behöver riktiga lagret.
            if (full.time) linkEventService.ensureTimelineCovers(full.time);
            deepLinkDataRef.current = mergeDeepLinkEvent(full, deepLinkDataRef.current);
            const current = selectedEventRef.current;
            if (deepLinkAppliedRef.current === eventId || current?.id === eventId) {
                // Kortet står redan öppet (seed eller aggregat) → fyll bara
                // luckorna, ingen ny apply (den skulle bumpa fullOpenNonce
                // och flyga om kameran).
                setSelectedEvent(prev => prev && prev.id === eventId
                    ? mergeDeepLinkEvent(prev, deepLinkDataRef.current)
                    : prev);
            } else if (!current) {
                // Inget kort öppet och aggregaten har inte hittat eventet än →
                // öppna från API-svaret. (Har användaren hunnit öppna ett
                // ANNAT kort kapar vi det inte.)
                deepLinkAppliedRef.current = eventId;
                deepLinkFlewRef.current = hasValidCoords(deepLinkDataRef.current!);
                pendingEventIdRef.current = null; // retry-effekten ska varken applicera om eller toasta
                applyDeepLinkedEvent(deepLinkDataRef.current!);
            }
        });
    }, [applyDeepLinkedEvent]);

    // Seed utan koordinater (delningssidans överlämning har inga): flyg när
    // API-/aggregatdatan gett kortet en plats. Via flyToPoint så reveal-
    // ankaret flyttar med kamerahoppet (kartregeln).
    useEffect(() => {
        if (!deepLinkAppliedRef.current || deepLinkFlewRef.current) return;
        if (!selectedEvent || selectedEvent.id !== deepLinkAppliedRef.current || !hasValidCoords(selectedEvent)) return;
        deepLinkFlewRef.current = true;
        const city = nearestCityPoint(selectedEvent.lat, selectedEvent.lng);
        tourCityIndexRef.current = nearestTourCityIndex(city.lat, city.lng);
        flyToPoint(selectedEvent.lat, selectedEvent.lng, city.name);
    }, [selectedEvent, flyToPoint]);

    useEffect(() => {
        if (!eventsLoaded || urlApplied.current) return;
        urlApplied.current = true;

        const params = new URLSearchParams(window.location.search);
        const kategori = params.get('kategori');
        const katParts = kategori ? kategori.split(',') : [];
        // ?kategori= bär opt-in-nycklarna (kyrkan/PRO/🧸) → selectedCategories.
        const valid = keepOptInCategories(katParts);
        if (valid.length) {
            setSelectedCategories(new Set(valid));
            urlHadCategoriesRef.current = true;
        }
        // Favoritkategorierna (#271): enhetens preferens från introt.
        const favs = readFavoriteCategories();
        if (favs.length) setFavoriteCategories(new Set(favs));
        // SPARAT KARTFILTER (6/10): enhetens localStorage-läge appliceras
        // FÖRST, så att en delad ?kat=/?pop=-länk nedan kan skriva över det.
        // Kontots sparade filter (inloggade) appliceras i user-hydreringen
        // och vinner i sin tur över enheten — men aldrig över länken
        // (urlHadKatRef). Brickorna under dagplattan visar läget direkt.
        let hydratedKats: readonly string[] = [];
        let hydratedPop = false;
        const stored = readMapFilter();
        if (stored) {
            if (stored.kats.length) {
                setMapCategories(new Set(stored.kats));
                hydratedKats = stored.kats;
            }
            if (stored.pop) {
                setPopularOnly(true);
                hydratedPop = true;
            }
        }
        // Kategorifiltret (16/9, flerval 6/10) står i ?kat= — kommaseparerat
        // vid flerval, en källnyckel när Fler-källan är vald. Äldre länkar med
        // en vanlig kategori i ?kategori= tolkas likadant. Syns alltid som
        // brickor.
        const kat = params.get('kat') ?? katParts.find(k => k in EVENT_CATEGORIES && !valid.includes(k)) ?? null;
        if (kat) {
            const katList = kat.split(',').filter(Boolean);
            const katCats = katList.filter((k): k is EventCategoryType => k in EVENT_CATEGORIES);
            if (katCats.length) {
                setMapCategories(new Set(katCats));
                hydratedKats = katCats;
                urlHadKatRef.current = true;
            } else if (katList.length === 1 && SOURCE_DEFS.some(s => s.key === katList[0])) {
                setMapSource(katList[0]);
                urlHadKatRef.current = true;
            }
        }
        // 🔥-läget i en delad länk — samma mönster som ?kategori=.
        if (params.get('pop') === '1') {
            setPopularOnly(true);
            hydratedPop = true;
            urlHadKatRef.current = true;
        }
        // 🎄-läget i en delad länk (#272). Bara inom chippets fönster: en
        // gammal ?jul=1-länk i februari gör ingenting (julOnly är dessutom
        // grindat på julSeason).
        if (params.get('jul') === '1' && ärJulchipSäsong(new Date())) {
            setJulOnly(true);
            urlHadKatRef.current = true;
        }
        // Armera filter-persistensen med hydreringens nyckel: spar-effekten
        // skriver bara när läget AVVIKER härifrån (eget val), aldrig för
        // hydreringens eget eko eller en delad länks filter.
        mapFilterKeyRef.current = `${[...hydratedKats].sort().join(',')}|${hydratedPop ? '1' : '0'}`;
        mapFilterWriteArmedRef.current = true;
        // Arrangörsfiltret (arrangörssidans "Se på kartan", 29/9).
        const arrangor = params.get('arrangor');
        if (arrangor && /^[a-z0-9-]{2,80}$/.test(arrangor)) setMapOrganizer({ slug: arrangor, name: null });
        const dag = parseInt(params.get('dag') ?? '', 10);
        // Inbjudan (6/10): ?inb=1 på en eventlänk visar bannern i kortets
        // footer; ?fran=<uid> ger inbjudarens namn (users är publikt läsbar).
        const inviteEventId = params.get('event');
        if (inviteEventId && params.get('inb') === '1') {
            const fran = params.get('fran');
            setCardInvite({
                eventId: inviteEventId,
                fran: fran && /^[A-Za-z0-9]{10,64}$/.test(fran) ? fran : null,
            });
        }
        const dagar = parseInt(params.get('dagar') ?? '', 10);
        const eventId = params.get('event');
        // Redan ett event-ID i länken (hittat eller ej) räknas som djuplänk —
        // auto-hoppet till Imorgon får inte flytta dagen medan vi väntar på
        // att eventet ska dyka upp i en senare batch.
        if (eventId || !Number.isNaN(dag) || !Number.isNaN(dagar)) deepLinkedRef.current = true;
        const target = eventId ? events.find(e => e.id === eventId) : undefined;
        if (eventId && deepLinkAppliedRef.current === eventId) {
            // Snabbstarten (seed/API) har redan öppnat kortet — selectedEvent-
            // synken pekar om till aggregatobjektet per id. En apply här skulle
            // bara bumpa fullOpenNonce och flyga om kameran till samma plats.
        } else if (target) {
            applyDeepLinkedEvent(target);
        } else if (eventId) {
            pendingEventIdRef.current = eventId;
            // Rutläget: eventet kan ligga i en ruta som inte hämtats (kameran
            // har inte flugit dit än — eller kan inte, utan koordinater). Slå
            // upp det styckvis; "hittades inte" först när uppslaget är klart.
            void linkEventService.ensureEvents([eventId]).then(() => setDeepLinkLookupDone(eventId));
        }
        if (!target && !Number.isNaN(dag)) {
            setDayOffset(dag);
            if (!Number.isNaN(dagar) && dagar > 1) setDayRangeDays(Math.min(dagar, 31));
        }
    }, [eventsLoaded, events, applyDeepLinkedEvent]);

    // Andra chansen (och tredje…): pröva det väntande djuplänks-id:t mot varje
    // ny events-batch. Först när datat är DEFINITIVT klart (eventsSettled =
    // fulla aggregatlagret hämtat; user-events-queryn är i praktiken alltid
    // före) och eventet ändå saknas ger vi upp — med besked i stället för den
    // gamla tysta tomma kartan.
    useEffect(() => {
        const id = pendingEventIdRef.current;
        if (!id) return;
        // Snabbstarten hann öppna kortet medan id:t låg och väntade → klart.
        // Varken ny apply eller "hittades inte"-toast för ett kort som redan
        // står öppet (aggregaten kan sakna eventet fast API-snapshoten har det).
        if (deepLinkAppliedRef.current === id) { pendingEventIdRef.current = null; return; }
        const target = events.find(e => e.id === id);
        if (target) {
            pendingEventIdRef.current = null;
            applyDeepLinkedEvent(target);
        } else if (eventsSettled && deepLinkLookupDone === id) {
            pendingEventIdRef.current = null;
            toast('Eventet i länken kunde inte hittas — det kan ha passerat eller tagits bort.', { icon: <ToastIkon icon={MapPinOff} tone="bla" /> });
        }
    }, [events, eventsSettled, deepLinkLookupDone, applyDeepLinkedEvent]);

    useEffect(() => {
        if (!urlApplied.current) return;   // skriv inte förrän ev. inkommande länk applicerats
        // Bildspelets blink är ingen användarhandling — skriv inte ?dagar=7 till
        // adressfältet vid varje blink. tourPlaying i deps gör att URL:en
        // skrivs ikapp i samma sekund bildspelet stoppas.
        if (tourPlayingRef.current) return;
        const params = new URLSearchParams();
        // Skriv INTE valt event till URL:en — då återöppnades det senast valda
        // eventet vid varje omladdning (oönskat). Delning av ett specifikt event
        // sker i stället explicit via Dela-knappen (bygger /?event=<id>), och den
        // inkommande ?event=-läsningen ovan öppnar det hos mottagaren.
        if (dayOffset !== 0) params.set('dag', String(dayOffset));
        if (dayRangeDays > 1) params.set('dagar', String(dayRangeDays));
        // Skriv INTE standardläget till adressen — delade länkar ska inte bära
        // med sig ett filter ingen valt (det låser dessutom mottagarens
        // hydrering: urlHadCategoriesRef vinner över profilen). Jämförelsen
        // gäller DEN HÄR användarens standardläge: besökarens är tomt sedan
        // 31/8, men en inloggad 65+ har kyrkan+PRO som default och ska inte få
        // ?kategori=pro,svenskakyrkan i adressen bara för att stå i det.
        const catsKey = [...selectedCategories].sort().join(',');
        if (selectedCategories.size > 0
            && catsKey !== specialDefaultsKey({
                loggedIn: !!user, age: profileAgeRef.current, hasChildren: profileHasChildrenRef.current,
            })) {
            params.set('kategori', [...selectedCategories].join(','));
        }
        if (popularOnly) params.set('pop', '1');
        if (julOnly) params.set('jul', '1');
        const kat = mapSource ?? ([...mapCategories].join(',') || null);
        if (kat) params.set('kat', kat);
        if (mapOrganizer) params.set('arrangor', mapOrganizer.slug);
        const qs = params.toString();
        window.history.replaceState(null, '', qs ? `?${qs}` : window.location.pathname);
    }, [dayOffset, dayRangeDays, selectedCategories, tourPlaying, user, popularOnly, julOnly, mapCategories, mapSource, mapOrganizer]);

    // SPARAT KARTFILTER, enhetsdelen (6/10): kategorivalet + 🔥 skrivs till
    // localStorage vid varje ändring så det överlever nästa besök (30 dagars
    // TTL i utils/mapFilter — ett urgammalt filter ska inte smalna kartan i
    // evighet). URL-effekten armar och lägger hydreringens nyckel i
    // mapFilterKeyRef — skrivningen sker alltså bara vid en FAKTISK avvikelse
    // från det hydrerade läget, aldrig av mount-tomrummet eller hydreringens
    // eget eko (en skrivning där hade raderat nyckeln som just lästs). En
    // ?kat=-länks filter skrivs därmed inte heller: länkens filter gäller
    // besöket, det sparade är ens eget val. Tömt filter tar bort nyckeln.
    useEffect(() => {
        if (!mapFilterWriteArmedRef.current) return;
        const kats = [...mapCategories];
        const key = `${[...kats].sort().join(',')}|${popularOnly ? '1' : '0'}`;
        if (key === mapFilterKeyRef.current) return;
        mapFilterKeyRef.current = key;
        writeMapFilter({ kats, pop: popularOnly });
    }, [mapCategories, popularOnly]);

    // ── Sparade kategorifilter (inloggade) ──────────────────────────────────
    // Aktiverar man t.ex. Svenska kyrkan eller PRO ska valet överleva nästa
    // besök — annars "försvinner" de eventen varje gång (Sundsvall-tråden 6/8).
    // Hydrering: läs users/{uid}.mapCategories EN gång per konto, efter att en
    // ev. inkommande ?kategori=-länk applicerats (länken vinner och blir då
    // baslinje — den skriver INTE över det sparade förrän man själv ändrar).
    //
    // PROFILSTYRT STANDARDLÄGE (bara när mapCategories aldrig sparats):
    // 65+ (age) ⇒ PRO på (annars opt-in). Manual vinner alltid — samma
    // princip som citySource: att mapCategories FINNS (även som tom array =
    // aktivt "visa alla") betyder att användaren rört filtret, och då rör
    // automatiken det aldrig igen. Defaulterna blir därför BASLINJE utan att
    // sparas: först när användaren själv togglar något skiljer sig valet från
    // baslinjen och spar-effekten nedan skriver det som ett manuellt val.
    // Profiländringar (man fyller 65) slår alltså igenom vid nästa besök —
    // tills man rört filtret själv.
    //
    // FAMILJ & BARN styrs INTE via kategorivalet utan via opt-in-LÄGET
    // (familyOptIn ovan): vuxen utan barn ⇒ kategorin göms tills 🧸 kryssas i;
    // förälder/ung/utloggad ⇒ kategorin syns som vanligt utan att vara "vald".
    // (Gamla modellen förvalde 'family' för föräldrar — det gömde alla ANDRA
    // kategorier, eftersom ett icke-tomt normal-val betyder "visa bara dessa".)
    useEffect(() => {
        if (!user || !eventsLoaded || catPrefsUid === user.uid) return;
        let cancelled = false;
        (async () => {
            let baseline = [...selectedCategories].sort().join(',');
            // Kartfiltrets baslinje: enhetens läge tills kontot säger annat —
            // speglas av localStorage-effekten, så ingen asynkron state-läsning.
            let filterBaseline = mapFilterKeyRef.current;
            try {
                const snap = await getDoc(doc(db, 'users', user.uid));
                const data = snap.exists()
                    ? snap.data() as { mapCategories?: unknown; mapFilter?: unknown; hasChildren?: unknown; age?: unknown; citySlug?: unknown; startstad?: unknown; kartval?: unknown }
                    : null;
                if (!cancelled) applyAccountStartRef.current(data?.startstad);
                // Kartvalet (#459): kontots val vinner över enhetens.
                if (!cancelled) applyAccountKartVal(data?.kartval);
                // Opt-in-läget följer alltid profilen — även när en inkommande
                // ?kategori=-länk vinner över det sparade kategorivalet.
                profileAgeRef.current = data?.age;
                profileHasChildrenRef.current = data?.hasChildren;
                if (!cancelled) setProfileCitySlug(typeof data?.citySlug === 'string' && data.citySlug ? data.citySlug : null);
                if (!urlHadCategoriesRef.current) {
                    if (Array.isArray(data?.mapCategories)) {
                        const saved = data.mapCategories.filter((k): k is string =>
                            typeof k === 'string' && (k in EVENT_CATEGORIES || SPECIAL_CATEGORY_KEYS.has(k)));
                        // 15/9: bara opt-in-nycklarna överlever — kategorikolumnen
                        // är riven, ett sparat "bara Musik" hade annars filtrerat
                        // kartan osynligt. Baseline tas på den SPARADE listan så
                        // spar-effekten skriver tillbaka den rensade en gång.
                        const valid = keepOptInCategories(saved);
                        // baseline = listan SOM DEN LIGGER I FIRESTORE, alltså
                        // FÖRE migreringen nedan. Skiljer den sig från valet vi
                        // faktiskt sätter skriver spar-effekten tillbaka en
                        // gång — det är så migreringen blir permanent, utan
                        // extra flagga i dokumentet.
                        baseline = [...saved].sort().join(',');
                        // MIGRERING (Josef 1/9): 'family' blev en OPT-IN-nyckel
                        // samma dag. Listor sparade FÖRE det kan omöjligt bära
                        // nyckeln — den var inte valbar då — och matchesFilter
                        // gömmer numera familjeevent när den saknas. Utan den
                        // här raden tappar alltså VARJE inloggad som någon gång
                        // rört filtret sina familjeevent tyst, värst för
                        // FÖRÄLDRAR som är just de som vill ha dem.
                        // Läggs bara till för dem som ska ha den förvald:
                        // 19/8-regeln pekar ut inloggade vuxna utan barn, och
                        // de ska fortsatt ha 🧸 urkryssad.
                        if (!familyIsOptIn(data) && !valid.includes('family')) valid.push('family');
                        // Sätts ÄVEN när listan är tom: staten startar i
                        // BESÖKARLÄGET, och ett sparat aktivt val måste alltid
                        // vinna över det — oavsett vad besökardefaulten råkar
                        // vara den dagen.
                        if (!cancelled) setSelectedCategories(new Set(valid));
                    } else {
                        // Aldrig rört filtret → profilens standardläge:
                        // 65+ ⇒ Svenska kyrkan + PRO på, annars opt-in; 🧸
                        // förvald för alla utom vuxna utan barn (19/8-regeln,
                        // utils/categoryDefaults). Sätts ovillkorligt av samma
                        // skäl som ovan — profilens läge ska aldrig ärva
                        // besökarläget av en slump.
                        const defaults = defaultSpecialCategories({
                            loggedIn: true, age: data?.age, hasChildren: data?.hasChildren,
                        });
                        baseline = [...defaults].sort().join(',');
                        if (!cancelled) setSelectedCategories(new Set(defaults));
                    }
                }
                // KARTFILTRET (6/10): kontots sparade mapFilter vinner över
                // enhetens localStorage-läge (som redan applicerats i URL-
                // effekten) — men aldrig över en inkommande ?kat=/?pop=-länk.
                // Saknas fältet behålls enhetens läge, och baslinjen blir det
                // (mapFilterKeyRef) så spar-effekten inte skriver förrän man
                // själv ändrar något.
                if (!urlHadKatRef.current) {
                    const mf = data?.mapFilter && typeof data.mapFilter === 'object'
                        ? data.mapFilter as { kats?: unknown; pop?: unknown }
                        : null;
                    if (mf) {
                        const kats = Array.isArray(mf.kats)
                            ? mf.kats.filter((k): k is EventCategoryType => typeof k === 'string' && k in EVENT_CATEGORIES)
                            : [];
                        const pop = mf.pop === true;
                        if (!cancelled) {
                            setMapCategories(new Set(kats));
                            setPopularOnly(pop);
                        }
                        filterBaseline = `${kats.slice().sort().join(',')}|${pop ? '1' : '0'}`;
                    }
                }
            } catch { /* best-effort — kartan störs aldrig av prefs */ }
            if (!cancelled) {
                lastSavedCatsRef.current = baseline;
                lastSavedFilterRef.current = filterBaseline;
                setCatPrefsUid(user.uid);
            }
        })();
        return () => { cancelled = true; };
    }, [user, eventsLoaded, catPrefsUid, selectedCategories, applyAccountKartVal]);

    // Utloggning ⇒ tillbaka till BESÖKARLÄGET: familj-opt-in nollas (besökare
    // ska alltid se familjeeventen) och kategorivalet nollställs (besökare har
    // sedan 31/8 inga förvalda källor). Körs även vid mount medan Firebase
    // återställer sessionen — då är läget redan besökarens, så det är en
    // no-op. catPrefsUid nollas så att en ny inloggning hydrerar om profilens
    // standardläge i stället för att ärva besökarens.
    useEffect(() => {
        if (user) return;
        setSelectedCategories(new Set(defaultSpecialCategories({ loggedIn: false })));
        setCatPrefsUid(null);
        lastSavedCatsRef.current = null;
        // Kartfiltret står KVAR vid utloggning — det är enhetens läge
        // (localStorage) och syns som brickor; bara konto-baslinjen nollas.
        lastSavedFilterRef.current = null;
        profileAgeRef.current = undefined;
        profileHasChildrenRef.current = undefined;
    }, [user]);

    // Spara (debounce): först efter hydrering, och bara när valet faktiskt
    // skiljer sig från senast sparade — även tömning sparas (aktivt avval).
    useEffect(() => {
        if (!user || catPrefsUid !== user.uid) return;
        const key = [...selectedCategories].sort().join(',');
        if (key === lastSavedCatsRef.current) return;
        const t = setTimeout(() => {
            setDoc(doc(db, 'users', user.uid), { mapCategories: [...selectedCategories] }, { merge: true })
                .then(() => { lastSavedCatsRef.current = key; })
                .catch(() => { /* best-effort */ });
        }, 1200);
        return () => clearTimeout(t);
    }, [selectedCategories, user, catPrefsUid]);

    // SPARAT KARTFILTER, kontodelen (6/10): samma mönster som mapCategories
    // ovan — först efter hydrering (catPrefsUid), debouncat, bara vid faktisk
    // ändring. Även tömning sparas (aktivt "visa alla" ska följa med mellan
    // enheter). localStorage-effekten ovan skriver enhetens kopia parallellt.
    useEffect(() => {
        if (!user || catPrefsUid !== user.uid) return;
        const key = `${[...mapCategories].sort().join(',')}|${popularOnly ? '1' : '0'}`;
        if (key === lastSavedFilterRef.current) return;
        const t = setTimeout(() => {
            setDoc(doc(db, 'users', user.uid), { mapFilter: { kats: [...mapCategories], pop: popularOnly } }, { merge: true })
                .then(() => { lastSavedFilterRef.current = key; })
                .catch(() => { /* best-effort */ });
        }, 1200);
        return () => clearTimeout(t);
    }, [mapCategories, popularOnly, user, catPrefsUid]);

    // ── Auto-hopp till Imorgon när dagen är slut I KARTANS RUTA ─────────────
    // Kommer man till en stad sent när allt redan varit ska kartan själv stå
    // på Imorgon - ingen ska behöva klicka till nästa dag som det första man
    // gör (Josef 24/9, efter flera varv). Tidigare togs beslutet EN gång vid
    // laddning över HELA landets event: någon storstad har nästan alltid något
    // på kvällen, så Växjö stod kvar på en död "Idag" och man fick dra i
    // kartan tills allt-har-varit-bannern kom. Nu mäts samma ruta som
    // stadsrutan (matchesFilter + inMapView), och frågan ställs om vid VARJE
    // stadslandning (cityTourTarget.key) - först när rutan mätts under den
    // staden (areaCounts !== null) och aggregaten landat helt (eventsSettled).
    //
    // Aldrig över användaren: bara från orörd Idag (eller vårt eget Imorgon,
    // som backas om nästa stad har något kvar ikväll). Byter man dag själv är
    // autoläget släppt. Delade länkar (?event=/?dag=), öppet kort, veckovyn och
    // bildspelet rörs inte. Regeln bor i utils/autoDayBump (testad).
    // Samma fråga används av ↺: har man bläddrat fram några dagar och
    // nollställer tar ↺ en till HEMMADAGEN - Imorgon om idag är slut här, annars
    // Idag (Josef 24/9). Svaret beror på klockan, så en minutpuls håller det
    // färskt; samma värde ⇒ React bailar ur.
    const computeBumpHere = useCallback(() => {
        const nowMs = Date.now();
        const dayStart = (offset: number) => {
            const d = new Date(nowMs);
            d.setDate(d.getDate() + offset);
            d.setHours(0, 0, 0, 0);
            return d;
        };
        const inDay = (offset: number) => {
            const from = dayStart(offset);
            const to = dayStart(offset + 1);
            return events.filter(e => e.time >= from && e.time < to && matchesFilter(e) && inMapView(e));
        };
        return shouldAutoBumpDay(inDay(0), inDay(1), nowMs);
    }, [events, matchesFilter, inMapView]);
    const [todaySpentHere, setTodaySpentHere] = useState(false);
    useEffect(() => {
        const evaluate = () => setTodaySpentHere(computeBumpHere());
        evaluate();
        const iv = setInterval(evaluate, 60_000);
        return () => clearInterval(iv);
    }, [computeBumpHere]);
    const homeDayOffset = dayRangeDays === 1 && todaySpentHere ? 1 : 0;

    const autoDayKeyRef = useRef<number | 'start' | null>(null);
    const autoDayBumpedRef = useRef(false);
    useEffect(() => {
        if (autoDayBumpedRef.current && dayOffset !== 1) autoDayBumpedRef.current = false;
    }, [dayOffset]);
    useEffect(() => {
        if (!eventsSettled || !areaCounts) return;
        // Landningspulsens vecko-fas (tourPlaying + vecka) är tillfällig - vänta
        // ut den i stället för att bränna stadens enda chans på den. tourPlaying
        // i sig är INGEN grind: auto-starten slår på den vid varje besök och den
        // står kvar efter pulsen (det var 24/9-felet: Växjö blev kvar på Idag).
        if (tourPlaying && dayRangeDays !== 1) return;
        const key = cityTourTarget?.key ?? 'start';
        if (autoDayKeyRef.current === key) return;
        autoDayKeyRef.current = key;
        if (deepLinkedRef.current || selectedEvent || dayRangeDays !== 1) return;
        // Pågående platsval (?skapa=1/?onska=1): ett dagbyte mitt i "välj
        // plats" är bara störande.
        if (creationMode !== 'idle') return;
        const ours = autoDayBumpedRef.current && dayOffset === 1;
        if (dayOffset !== 0 && !ours) return;
        const bump = computeBumpHere();
        if (bump && dayOffset === 0) {
            autoDayBumpedRef.current = true;
            setDayOffset(1);
            toast('Inget kvar här ikväll - kartan visar imorgon.', { icon: <ToastIkon icon={Moon} tone="natt" />, duration: 5000 });
        } else if (!bump && ours) {
            autoDayBumpedRef.current = false;
            setDayOffset(0);
        }
    }, [eventsSettled, areaCounts, tourPlaying, cityTourTarget, selectedEvent, dayRangeDays, dayOffset, creationMode, computeBumpHere]);

    // ── Visningsräknare ──────────────────────────────────────────────────────
    // Ett "visat event" = kortet öppnas, oavsett väg hit: kartklick, sök,
    // sparat-listan, Nästa-bläddring eller delad länk (/?event= och /e/[slug]
    // studsar båda in här med kortet öppet). Fire-and-forget till
    // eventStats/{slug} i Firestore; dedupe per event & session så samma kort
    // inte räknas om under ett besök.
    const viewedEventIdsRef = useRef<Set<string>>(new Set());
    useEffect(() => {
        const id = selectedEvent?.id;
        if (!id || viewedEventIdsRef.current.has(id)) return;
        viewedEventIdsRef.current.add(id);
        recordEventView(id);
    }, [selectedEvent]);
    // UTFÄLLNINGEN I LISTAN UNDER KORTET (#430): en utfälld rad räknas som
    // en visning, med samma dedupe som ett öppnat kort - annars tappade
    // glittret och dagens mest öppnade (#318) sitt underlag när man läser
    // i listan i stället för att byta kort.
    const handleListExpand = useCallback((id: string) => {
        if (viewedEventIdsRef.current.has(id)) return;
        viewedEventIdsRef.current.add(id);
        recordEventView(id);
    }, []);
    const handleListShowOnMap = useCallback((id: string) => {
        setShowOnMapReq(r => ({ id, nonce: (r?.nonce ?? 0) + 1, at: Date.now(), leftInset: chromeLeft }));
    }, [chromeLeft]);

    // Index för valt event i sökresultaten (null = inget valt eller inte i listan)
    const currentEventIndex = selectedEvent
        ? visibleEvents.findIndex(e => e.id === selectedEvent.id)
        : -1;

    // Stabil referens så V2Map:s useEffect inte loopar.
    const handleMapCenterChange = useCallback((
        lat: number,
        lng: number,
        zoom?: number,
        bounds?: { west: number; south: number; east: number; north: number },
    ) => {
        setMapCenter({ lat, lng });
        if (typeof zoom === 'number') setMapZoom(zoom);
        if (bounds) setMapBounds(bounds);
    }, []);

    const handleDiscardEvent = (eventId: string) => {
        setDiscardedEventIds(prev => {
            const next = new Set(prev);
            next.add(eventId);
            return next;
        });
        // Remove from saved if it was there
        if (savedRef.current.has(eventId)) recordEventLike(eventId, -1);
        setSavedEventIds(prev => {
            const next = new Set(prev);
            next.delete(eventId);
            return next;
        });
    };

    // DAGPILLEN UPPE (#440, Josef 9/12: "så att den möjligheten inte
    // försvinner"): dagväljarens funktioner till raden ovanför det uppdragna
    // kortet, där väljaren i botten (1b1b) ligger bakom kortet. Samma
    // handlers som väljaren: pilarna = handleTourDayStep - inte kortets
    // handleCardDayStep, väljarens pilar blinkar aldrig plattan (4/9) -
    // och reglaget = handleToggleTourRange, så zoomspärren för veckan följer
    // med. Arrangörsläget släpper Alla som väljaren gör. Varje tryck
    // kvitterar "Tryck för att växla" som väljarens onClickCapture. Har man
    // ett kort uppe följer det med till ett event i bild på den nya dagen
    // (dagbytes-effekten), precis som när man byter dag i botten.
    const cardDayPicker = useMemo<CardDayPicker>(() => {
        const week = mapOrganizer && organizerAll ? null : dayRangeDays >= WEEK_RANGE_MIN_DAYS;
        return {
            dayLabel: dayPillLabel(dayOffset),
            weekLabel: weekPillLabel(dayOffset),
            week,
            canStepBack: dayOffset > 0,
            onStep: (delta) => {
                markToggleHintDone();
                if (mapOrganizer && organizerAll) setOrganizerAll(false);
                handleTourDayStep(delta);
            },
            onPickRange: (toWeek) => {
                markToggleHintDone();
                if (mapOrganizer) {
                    if (week === toWeek) return;
                    setPulseSuppressed(true);
                    startTransition(() => {
                        setOrganizerAll(false);
                        setDayRangeDays(toWeek ? 7 : 1);
                    });
                    return;
                }
                if (week !== toWeek) handleToggleTourRange();
            },
        };
    }, [mapOrganizer, organizerAll, dayRangeDays, dayOffset, markToggleHintDone, handleTourDayStep, handleToggleTourRange]);

    return (
        <main className="relative w-screen h-screen overflow-hidden bg-slate-100">
            {/* 0. SEO/crawl (server-HTML — client-komponenter SSR:as, bara kartan
                är ssr:false): sr-only-H1 ger sidan en rubrik även utan JS, och
                stadsnamns-länken överst (1b1 nedan) är Googles (enda) crawlbara
                väg från sajtens starkaste sida in i /evenemang-hierarkin
                (stad → kategori). Utan den nås stadssidorna bara via sitemapen
                = noll intern länkkraft — därför renderas den med "Sverige" som
                fallback-namn redan i server-HTML:n, innan kartan rapporterat.
                (Hörn-pillen som bar länken t.o.m. 31/8 är borttagen — den
                täckte också kartans attributions-ⓘ i högra hörnet, som nu
                syns igen. Det är MapLibres egen compact-attribution.) */}
            <h1 className="sr-only">Hitta evenemang och saker att göra nära dig — hela Sverige på en karta</h1>
            {/* ── KARTKROMET LIGGER NERE MEDAN VÄLKOMSTRUTAN ÄR UPPE ──────────
                Josef 13/8: "vi behöver inte ha några knappar eller något över
                kartan förrän welcome-modalen försvinner". Bakom rutan ska det
                bara vara karta och prickar — resan genom Sverige är budskapet,
                och varje knapp drar bort blicken från den. Allt monteras när
                rutan stängs (och deras egna fade-in-animationer spelar då upp,
                så kromet tonar in i stället för att smälla fram). */}

            {/* 1. Svävande transparent Navbar överst — BARA profilen sedan
                7/10 (ägarbeslut: "vi kan ju ta bort sök och filter på kartan",
                kortets sök/filter-ikon tog över jobbet; + bor i högra hörnet). */}
            {!uiHidden && (
            <FloatingNavbar
                onLoginClick={() => openLogin()}
                onOpenProfile={handleToggleProfile}
                leftInset={chromeLeft}
            />
            )}

            {/* 1b. SÖKPILLEN i ÖVRE HÖGRA hörnet (#310, ägarbeslut 1/12:
                "så man fattar att det är både sök och filter ... kanske bara
                stå sök vänster om den symbolen som är nu. minimalistisk"):
                "Sök" + filtersymbolen i en vit pill, se SearchPill. Ersätter
                den runda 44px-filterknappen (7/10 kväll: "ha en vanlig
                filtersymbol där. om man klickar på den öppnar eventkortet,
                men bara med sök och att vi visa filterna"), som i sin tur
                ersatte "+ Lägg till"-pillen (nu en rund + vid dagväljaren,
                se 1b1b). Bildstapeln som stod till vänster om "Sök" några
                timmar 1/12 är RIVEN ("vi behöver inte ha några 3 bilder som
                ändras där"). Öppnar sökarket som förut; blå prick när kartans
                filter är på (6/10-receptet — arrangörsfiltret räknas inte,
                det har sin banner). Ligger under eventkortet (z-1090). */}
            {!uiHidden && (
            <div className="fixed inset-x-0 top-6 px-4 z-[1090] pointer-events-none">
                <div className="max-w-[1400px] mx-auto flex justify-end">
                    <SearchPill
                        filterOn={popularOnly || julOnly || mapCategories.size > 0 || mapSource !== null}
                        onClick={handleSearchPillClick}
                        onWidthChange={setSearchPillW}
                    />
                </div>
            </div>
            )}

            {/* 1b1a. STADEN ÖVERST, dagen under (Josef 7/10 kväll — se
                className-kommentaren). Plattan är kvar i mitten överst (Josef 31/8)
                och är en LÄNK till STADSSIDAN för staden man är i (Josef 2/9,
                cityLink ovan; /evenemang-indexet bara som fallback) i stället för
                dag/vecka-växeln, som flyttat ner till botten (1b1b). Hörn-
                pillen som bar länken är borttagen — stadsnamnet ÄR länken, och
                därmed också Googles crawlbara väg in i /evenemang-hierarkin
                (se SEO-kommentaren vid H1): därför renderas plattan även innan
                kartan rapporterat, med "Sverige" som namn, så <a>-taggen finns
                i server-HTML:n.
                NAMNET FÖLJER KARTAN som förut: närmsta ort ur stora söklistan
                (liveCityName; "Sverige" utzoomat/i ödemark), byts vid varje
                moveend. key på HOPP-nyckeln → plattan tonar in på nytt vid
                stadshopp men inte vid egen panorering.
                Mörk platta som förut: kartan är ljus och vit skugg-text blir
                gröt över ljusa kvarter. Gridet runt plattan håller den fri
                från hörnknapparna (se kommentaren vid gridet). */}
{!uiHidden && (
    <div className="fixed right-0 top-6 z-[1090] flex flex-col items-center gap-1.5 pointer-events-none transition-[left] duration-300" style={{ left: chromeLeft }}>
        {/* Plattans rad: samma kolumn som hörnknapparna (px-4 + max-w-[1400px])
            i ett tredelat grid. PLATTAN STÅR ALLTID MITT PÅ SKÄRMEN (#344,
            Josef 3/12: "nu när det står sök jämte den filter ikonen. Då är
            inte stadsknappen där uppe i mitten av kartan centrerad i mitten
            längre"): båda sidokolumnerna har SAMMA golv, den bredaste av
            profilen 44 + 8 och SÖKPILLENS uppmätta bredd + 8 (`searchPillW`,
            #310). Förut hade varje sida sitt eget golv, och den breda pillen
            knuffade plattan åt vänster. Räcker luften inte kapas stadsnamnet
            (och i sista hand dagen) med … i stället. */}
        <div className="w-full px-4">
        <div
            className="max-w-[1400px] mx-auto grid grid-cols-[minmax(var(--platta-sida,52px),1fr)_minmax(0,auto)_minmax(var(--platta-sida,52px),1fr)]"
            // Tillbakaknappen (#380) står i vänsterkolumnen: profilen 44 +
            // luft 8 + knappen 40 + mr-1.5 6 = 98 px. Båda sidorna får samma
            // golv, så plattan står kvar i mitten när knappen dyker upp.
            style={{ '--platta-sida': `${Math.max(52, searchPillW + 8, backToMeVisible ? 98 : 0)}px` } as CSSProperties}
        >
        <div className="col-start-2 min-w-0 relative flex flex-col items-center">
        {/* TILLBAKA TILL DÄR DU ÄR (#380, Josef 8/12): bredvid ortsnamnet när
            positionen är känd och man vandrat bort från den (backToMeVisible).
            Står UTANFÖR plattan (right-full) så plattan aldrig lämnar mitten
            (#344); sidokolumnerna reserverar platsen (--platta-sida). Vit som
            profilen och sökpillen, blå symbol som platspricken. top-[3px]
            centrerar 40 px mot stadsraden (plattans 1 px kant + h-11). */}
        {backToMeVisible && (
            <button
                type="button"
                onClick={handleBackToMe}
                aria-label="Tillbaka till där du är"
                title="Tillbaka till där du är"
                className="absolute right-full top-[3px] mr-1.5 h-10 w-10 pointer-events-auto flex items-center justify-center rounded-full bg-white/90 backdrop-blur-md shadow-lg border border-white/50 text-[#1d9bf0] hover:bg-white hover:scale-105 active:scale-95 transition animate-in fade-in zoom-in-75 duration-300"
                style={{ transitionDuration: '200ms' }}
            >
                <LocateFixed size={20} strokeWidth={2.5} aria-hidden />
            </button>
        )}
        <a
            key={cityTourTarget?.key ?? 0}
            href={cityLink.href}
            title={cityLink.label}
            aria-label={plattaWeather?.state === 'fresh'
                ? `${cityLink.aria}. Väder ${plattaDayLabel.toLowerCase()}: ${plattaWeather.text}, ${plattaWeather.temp} (SMHI)`
                : cityLink.aria}
            // hover:scale-105 som skapa-knappen (Josef 10/9: "så fattar man att
            // de går att klicka på"). transitionDuration inline: duration-500
            // styr inflygningens animation OCH övergångarna — hovern ska vara
            // lika kvick som knapparna (200 ms).
            // tourHint 'city' = visningsrundans sista steg: samma hover-läge i 4 s.
            // STADEN STORT + DAGCHIPET (7/10 kväll, tre varv: "större text ...
            // dagen ... egen background med borderradius på alla hörn utan de
            // som är upp mot staden" → fliken under pillen och fillets-bygget
            // PRÖVADE OCH RIVNA samma kväll — "går inte alls ihop" / "ser
            // jätte konstig ut" → nu EN kapsel med dagchipet inuti, se
            // kommentaren vid blocket nedan). Hela blocket är länken till
            // stadssidan; stadsraden är h-11 (44 px som profilknappen).
            className={`relative pointer-events-auto animate-in fade-in slide-in-from-top-2 duration-500 flex flex-col items-center min-w-0 max-w-full transition-transform active:scale-[0.99] outline-none group/platta ${
                tourHint === 'city' ? 'scale-105' : 'hover:scale-105'
            }`}
            style={{ transitionDuration: '200ms' }}
        >
            {/* Stadspillen. truncate + leading-tight: klipper utan att tappa
                nederstaplarna i "Göteborg"/"Helsingborg" (leading-none åt
                dem). Mörk platta som förut: vit skugg-text blir gröt över
                ljusa kvarter. w-full: pillen spänner alltid över HELA
                kolumnen (= bredaste av stad/dagflik), så fliken aldrig
                sticker utanför pillen - förutsättningen för de inåtvända
                hörnen nedan. */}
            {/* EN KAPSEL MED DAGCHIPET INUTI (7/10 kväll, tredje varvet -
                Josef: "den ser jätte konstig ut"; ersätter både fliken
                under pillen och fillets-bygget): hela plattan är ETT mörkt
                rundat block - staden stort överst, och DAGEN i ett eget
                ljusare chip (bg-white/10, "egen background") längst ner i
                blocket, med rundade hörn BARA nedtill (rounded-b-2xl = 16 =
                blockets 22 minus insatsen 6, koncentriskt) - hörnen mot
                staden är raka. Chipet är w-full av blockets innervidd, så
                stadens och dagens längder aldrig kan gå isär - allt "går
                ihop" per konstruktion, utan mätning.
                Dagen ska fortfarande synas här (Josef 2/9): Nästa-
                bläddringen byter dag av sig själv och dagväljaren ligger
                bakom kortet just då; samma etikett som väljaren
                (plattaDayLabel/getDayLabel) så texterna aldrig går isär.
                Ringen + texten får key=dayFlashNonce → remount → engångs-
                blinken spelas om vid varje dagbyte. */}
            <span className={`flex flex-col items-center min-w-0 max-w-full rounded-[22px] backdrop-blur-md px-1.5 pb-1.5 shadow-2xl border border-white/10 transition-colors duration-200 group-focus-visible/platta:ring-2 group-focus-visible/platta:ring-[#FECC02]/70 ${
                tourHint === 'city' ? 'bg-slate-900/90' : 'bg-slate-900/80 group-hover/platta:bg-slate-900/90'
            }`}>
                <span className="flex items-center justify-center min-w-0 max-w-full h-11 px-3 sm:px-4">
                    <span className="block max-w-full truncate text-xl sm:text-2xl font-black tracking-tight text-white leading-tight sm:leading-tight">
                        {liveCityName ?? 'Sverige'}
                    </span>
                </span>
                {/* DAGEN OCH VÄDRET PÅ EN RAD (#344, Josef 3/12: "dag och
                    tempratur är på samma rad igen. så tempratur behöver inte
                    vara så stor") - ersätter #317:s två rader med vädret i
                    text-lg. Raden: dagen, "1v+" upphöjt efter dagen (#311) och
                    vädret. Blir raden för lång kapas dagen, aldrig märket
                    eller vädret (leading-tight så Å/Ä/Ö-prickarna inte
                    klipps av truncate). */}
                <span className="relative w-full flex items-center justify-center rounded-b-2xl bg-white/10 px-3 py-1">
                    {dayFlashNonce > 0 && (
                        <span key={`ring-${dayFlashNonce}`} aria-hidden className="day-flash-ring absolute inset-0 rounded-b-2xl pointer-events-none" />
                    )}
                    <span
                        key={`day-${dayFlashNonce}`}
                        className={`relative min-w-0 truncate text-[11px] font-black uppercase tracking-wider text-white/90 leading-tight${dayFlashNonce > 0 ? ' day-flash-text' : ''}`}
                    >
                        {plattaDayLabel}
                    </span>
                    {plattaWeeksAhead && <WeeksAheadBadge dayOffset={dayOffset} active={false} inline />}
                    {/* Vädret är chipets EGET för dagen, även vid dagbyte (#344,
                        Josef 3/12: "tempen och den väderikonen kan ju bara
                        direkt hoppa till dagen efter, så rör det sig inte så
                        mycket där uppe") - dygnssvepet (#308) spelas bara över
                        kartan. Vädret behåller sin plats medan en ny ort laddas
                        (#221): förra ortens värde nedtonat, eller en osynlig
                        utfyllnad före första svaret - annars hoppar dagen i
                        sidled. */}
                    {plattaWeather && (
                        <span
                            title={plattaWeather.state === 'fresh' ? `${plattaWeather.text}, ${plattaWeather.temp} - väder från SMHI` : undefined}
                            aria-hidden={plattaWeather.state === 'fresh' ? undefined : true}
                            className={`ml-1.5 shrink-0 flex items-center gap-1 whitespace-nowrap text-xs font-black text-white leading-none transition-opacity duration-300 ${plattaWeather.state === 'pending' ? 'opacity-0' : plattaWeather.state === 'stale' ? 'opacity-50' : ''}`}
                        >
                            <WeatherIcon emoji={plattaWeather.emoji} size={14} />
                            <span className="tabular-nums">{plattaWeather.temp}</span>
                        </span>
                    )}
                </span>
            </span>
            <span className="sr-only">{cityLink.label}</span>
        </a>
        {/* TIPSET "GÅ TILL STADSSIDAN" under plattan (15/9, rökmolnet #268)
            och dess hover-etikett är RIVNA (#317, Josef 1/12: "kan vi ta
            bort den gå till stadssidor") - bygg inte tillbaka dem. Plattan
            är fortfarande länken dit (title + aria-label ovan). */}
        </div>
        </div>
        </div>
        {/* Bannern och filterbrickorna under: centrerade på skärmen, px-16. */}
        <div className="w-full px-16 flex flex-col items-center gap-1.5">
        {/* FILTRET PÅ (16/9) — kategori, Fler-källa eller 🔥 (24/9): alltid synligt
            under plattan, ett filter får aldrig vara osynligt när sökpanelen
            är stängd. Tryck = släpp filtret. */}
        {/* ARRANGÖRSBANNERN (Josef 29/9: "en banner som tydligt berättar
            det. Det var knappt att jag fattade det"): ersätter den lilla
            vita brickan. Blå, två rader - VAD som visas och hur många - och
            en tydlig "Visa alla" som släpper filtret. Ligger direkt under
            stadsplattan, där man trycker för att få bort den. Siffran =
            arrangörens TOTALA antal kommande event (organizerTotal, 30/9);
            dagväljaren nedanför räknar kartvyn. "…" tills kortlagret och
            hela tidslinjen landat (organizerCountsReady). */}
        {mapOrganizer && (
            // Tryck på bannern = släpp filtret, UTOM på namnet: det är en
            // länk till arrangörssidan (Josef 30/9, understruket). Länken
            // bara när arrangören har kommande event - sidan finns då alltid
            // (samma urval, utils/organizerPages), aldrig en tom sida.
            // w-max (Josef 8/10): bannern får bli bredare än px-16-raden
            // (den centreras ändå) så "Visar bara event från" ryms på en
            // rad; taket är skärmen minus 16 px per sida, långa namn kortas.
            <div
                onClick={() => startTransition(() => setMapOrganizer(null))}
                className="pointer-events-auto flex cursor-pointer items-center gap-3 w-max max-w-[calc(100vw-2rem)] rounded-2xl bg-[#006AA7] pl-4 pr-2 py-2 text-left text-white shadow-xl border border-white/20 hover:bg-[#005d93] transition animate-in fade-in slide-in-from-top-2 duration-300"
            >
                <span className="min-w-0 flex flex-col">
                    <span className="text-[10px] font-black uppercase tracking-[0.14em] leading-none text-white/70">
                        Visar bara event från
                    </span>
                    <span className="mt-1 flex items-baseline gap-1.5 min-w-0">
                        {organizerEvents && hasOrganizerPage(organizerEvents) ? (
                            <a
                                href={organizerHref(mapOrganizer.slug)}
                                onClick={e => e.stopPropagation()}
                                title={`Arrangörssidan för ${organizerName}`}
                                className="truncate text-sm font-black leading-tight underline decoration-white/50 underline-offset-2 hover:decoration-white"
                            >
                                {organizerName}
                            </a>
                        ) : (
                            <span className="truncate text-sm font-black leading-tight">{organizerName}</span>
                        )}
                        <span className="shrink-0 text-xs font-bold tabular-nums text-white/70">
                            {organizerCountsReady ? `${organizerTotal} event` : '…'}
                        </span>
                    </span>
                </span>
                <button
                    type="button"
                    onClick={e => { e.stopPropagation(); startTransition(() => setMapOrganizer(null)); }}
                    aria-label={`Visa alla event igen, inte bara från ${organizerName}`}
                    className="shrink-0 inline-flex items-center gap-1 rounded-full bg-white/15 hover:bg-white/25 px-2.5 py-1.5 text-[11px] font-black uppercase tracking-wider"
                >
                    <X size={13} strokeWidth={3} aria-hidden />
                    Visa alla
                </button>
            </div>
        )}
        {(mapCategories.size > 0 || mapSource || popularOnly || julOnly || !!searchChipTerm) && (
        <div className="flex flex-wrap items-center justify-center gap-1.5">
        {/* SÖKNINGEN (#349): först i raden, samma vita bricka som
            kategorierna men med sökikonen före ordet. Tryck = släpp
            sökningen (kortets fält töms med, se searchQuery-propen). */}
        {searchChipTerm && (
            <button
                type="button"
                onClick={handleClearSearch}
                aria-label={`Visar bara sökningen ${searchChipTerm} - tryck för att släppa sökningen`}
                className="pointer-events-auto inline-flex max-w-full items-center gap-1.5 rounded-full bg-white/95 backdrop-blur-md px-3 py-1.5 text-xs font-bold text-slate-800 shadow-lg border border-white/50 hover:bg-white active:scale-95 transition animate-in fade-in duration-200"
            >
                <Search size={13} strokeWidth={3} className="shrink-0 text-[#006AA7]" aria-hidden />
                <span className="min-w-0 truncate">{searchChipTerm}</span>
                <X size={13} strokeWidth={3} className="shrink-0 text-slate-400" aria-hidden />
            </button>
        )}
        {popularOnly && (
            <button
                type="button"
                onClick={handleTogglePopular}
                aria-label="Visar bara populära - tryck för att visa alla"
                className="pointer-events-auto inline-flex items-center gap-1.5 rounded-full bg-white/95 backdrop-blur-md px-3 py-1.5 text-xs font-bold text-[#c2410c] shadow-lg border border-white/50 hover:bg-white active:scale-95 transition animate-in fade-in duration-200"
            >
                <Flamma ink="pa-vitt" />
                Populära
                <X size={13} strokeWidth={3} className="text-slate-400" aria-hidden />
            </button>
        )}
        {julOnly && (
            <button
                type="button"
                onClick={handleToggleJul}
                aria-label="Visar bara julevent - tryck för att visa alla"
                className="pointer-events-auto inline-flex items-center gap-1.5 rounded-full bg-white/95 backdrop-blur-md px-3 py-1.5 text-xs font-bold text-[#b91c1c] shadow-lg border border-white/50 hover:bg-white active:scale-95 transition animate-in fade-in duration-200"
            >
                <Gran ink="pa-vitt" />
                Jul
                <X size={13} strokeWidth={3} className="text-slate-400" aria-hidden />
            </button>
        )}
        {/* En bricka PER vald kategori (flervalet 6/10) — varje ✕ släpper sin
            kategori, inte hela filtret. Brickorna är persistensens synliga
            kvitto (15/9-läxan): filtret laddas från lagringen och måste
            alltid gå att se och släppa härifrån. */}
        {[...mapCategories].map(cat => (
            <button
                key={cat}
                type="button"
                onClick={() => handleToggleMapCategory(cat)}
                aria-label={`Visar bara ${categoryLabel(cat)} — tryck för att släppa kategorin`}
                className="pointer-events-auto inline-flex items-center gap-1.5 rounded-full bg-white/95 backdrop-blur-md px-3 py-1.5 text-xs font-bold text-slate-800 shadow-lg border border-white/50 hover:bg-white active:scale-95 transition animate-in fade-in duration-200"
            >
                <span aria-hidden><EventSymbol emoji={EVENT_CATEGORIES[cat].emoji} category={cat} /></span>
                {categoryLabel(cat)}
                <X size={13} strokeWidth={3} className="text-slate-400" aria-hidden />
            </button>
        ))}
        {mapSource && (
            <button
                type="button"
                onClick={() => handleSelectMapSource(null)}
                aria-label={`Visar bara ${sourceLabel} — tryck för att visa allt`}
                className="pointer-events-auto inline-flex items-center gap-1.5 rounded-full bg-white/95 backdrop-blur-md px-3 py-1.5 text-xs font-bold text-slate-800 shadow-lg border border-white/50 hover:bg-white active:scale-95 transition animate-in fade-in duration-200"
            >
                <span aria-hidden><EventSymbol emoji={SOURCE_EMOJI[mapSource] ?? '•'} ink="text" /></span>
                {sourceLabel}
                <X size={13} strokeWidth={3} className="text-slate-400" aria-hidden />
            </button>
        )}
        </div>
        )}
        </div>
    </div>
)}

            {/* 1b1b. DAG/VECKA-VÄLJAREN — flyttad till BOTTEN av skärmen
                (Josef 31/8; ersätter både toppläget och 26/8-dragflytten —
                den är inte längre flyttbar, den BOR här). Ligger strax
                ovanför botten-dockan (bottom-[92px] sedan 16/9; klarar radens
                38px + marginal) och GÖMS BAKOM kortet när det är uppfällt
                (z 1090 < kortets 1250) — då är det kortet man läser.
                TVÅ RADER (Josef 9/8): "Idag" och "Hela veckan" står alltid
                kvar med var sitt antal ur kartans ruta — bara markeringen
                flyttar sig. HELA PLATTAN ÄR EN KNAPP (Josef 10/8): ett klick
                växlar period. DAGPILARNA är HELA SIDOKOLUMNER (Josef 21/8:
                32px-cirklarna var för svåra att träffa på mobil). Bakåtpilen
                bara när det finns en dag bakåt (idag är botten).
                KALENDERKNAPPEN äger HELA vänsterkolumnen på idag; har man
                bytt dag tar bakåtpilen över kolumnen och kalendern byter roll
                till en NOLLSTÄLLARE (↺) rakt OVANFÖR pilen — se 2b.
                Knapparna ligger absolut placerade OVANPÅ plattknappen i
                stället för inuti den: en <button> i en <button> är ogiltig
                HTML. px-9 ger dem plats utan att plattan (168 px innehåll +
                padding) växer förbi den smalaste mobilvyn.
                key på HOPP-nyckeln → tonar in på nytt vid stadshopp, precis
                som stadsnamnet. */}
{!uiHidden && liveCityName && (
    <div className="fixed right-0 bottom-[92px] z-[1090] flex justify-center px-2 pointer-events-none transition-[left] duration-300" style={{ left: chromeLeft }}>
        <div
            key={cityTourTarget?.key ?? 0}
            className="flex flex-col items-center gap-1.5 animate-in fade-in slide-in-from-bottom-2 duration-500 pointer-events-none"
        >
            {/* HJÄLPRADEN LIGGER UTANFÖR REGLAGET (Josef 31/8): inuti plattan
                sköt den ner de två raderna och gjorde kontrollen dubbelt så
                hög som sitt eget innehåll. Egen liten platta behövs — texten
                svävar nu över kartan, och vit text på ljusa kvarter är gröt.
                pointer-events-none: den är ren skylt, klick går till kartan
                (yttre kolumnen är också none — knapparna nedanför bär sina
                egna auto). */}
            {/* ALLA-KNAPPEN i arrangörsläget (Josef 29/9): samma form som en
                rad i väljaren, placerad där hjälpraden annars står - så
                väljaren nedanför ser ut precis som vanligt. Vit = Alla valt
                (standard). Ersätter hjälpraden i arrangörsläget. */}
            {mapOrganizer ? (
                <button
                    type="button"
                    onClick={handleSelectOrganizerAll}
                    aria-pressed={organizerAll}
                    aria-label={`Visa alla event från ${organizerName}`}
                    title={`Alla kommande event från ${organizerName}`}
                    className={`pointer-events-auto flex w-[168px] items-center justify-between gap-2 rounded-full border px-3 py-1.5 shadow-lg backdrop-blur-md transition-colors duration-300 active:scale-[0.98] ${
                        organizerAll ? 'bg-white border-white' : 'bg-slate-900/80 border-white/10 hover:bg-slate-900/90'
                    }`}
                >
                    <span className={`whitespace-nowrap text-[11px] font-black uppercase tracking-[0.12em] leading-none ${organizerAll ? 'text-slate-900' : 'text-white/70'}`}>
                        Alla
                    </span>
                    <span className={`shrink-0 tabular-nums text-base font-extrabold leading-none ${organizerAll ? 'text-slate-900' : 'text-white/70'}`}>
                        {organizerCountsReady && typeof organizerCounts?.all === 'number' ? organizerCounts.all : '…'}
                    </span>
                </button>
            ) : !toggleHintDone && (
                <span
                    aria-hidden
                    // Visningsrundans tredje steg: lite större i 4 s (Josef 10/9).
                    className={`pointer-events-none rounded-full border border-white/10 bg-slate-900/70 px-2.5 py-1 text-[9.5px] font-black uppercase leading-none tracking-[0.14em] text-white/70 shadow-lg backdrop-blur-md animate-in fade-in duration-300 transition-transform ${tourHint === 'toggle' ? 'scale-[1.15]' : ''}`}
                >
                    Tryck för att växla
                </span>
            )}
            {/* onClickCapture här fångar ALLA väljarens knappar på en gång —
                plattan, båda pilarna, kalenderfältet och ↺ — utan att varje
                handler behöver kvittera skylten själv ("någon av dem"). */}
            <div className="relative" onClickCapture={markToggleHintDone}>
                {/* Bara spans inuti knappen — <p>/<div> är ogiltigt innehåll i en
                    <button> och bryter både validering och en del skärmläsare. */}
                <button
                    type="button"
                    // Arrangörsläget: från Alla till dag/vecka, sedan som vanligt.
                    onClick={mapOrganizer ? handleOrganizerPickerTap : handleToggleTourRange}
                    aria-label={mapOrganizer
                        ? (organizerRange === 'all' || organizerRange === 'week'
                            ? `Visa bara ${getDayLabel(dayOffset, 1).toLowerCase()} från ${organizerName}`
                            : `Visa ${getDayLabel(dayOffset, 7).toLowerCase()} från ${organizerName}`)
                        : dayRangeDays >= WEEK_RANGE_MIN_DAYS
                        ? `Visa bara ${getDayLabel(dayOffset, 1).toLowerCase()} i ${liveCityName}`
                        : tourRangeToggleLocked
                            ? `Zooma in och visa hela veckan i ${liveCityName}`
                            : `Visa hela veckan i ${liveCityName}`}
                    title={mapOrganizer
                        ? 'Växla mellan dagen och hela veckan'
                        : tourRangeToggleLocked
                        ? 'Zoomar in kartan och visar hela veckan'
                        : 'Växla mellan dagen och hela veckan'}
                    className="pointer-events-auto flex flex-col items-center rounded-full bg-slate-900/80 hover:bg-slate-900/90 backdrop-blur-md px-[66px] py-1 shadow-2xl border border-white/10 transition-colors active:scale-[0.99] outline-none focus-visible:ring-2 focus-visible:ring-white/70"
                >
                    {/* En rad per period: ord till vänster, antal till höger.
                           Fast bredd så siffran alltid står i samma högerkant —
                           annars vandrar den i sidled när "9" blir "128".
                           RADERNA ÄR RITADE SOM EN VÄXELREGLAGE-KONTROLL (Josef
                           13/8: "det ska vara tydligt att man klickar på rutan för
                           att växla"): två segment där det valda är en fylld VIT
                           platta med mörk text. Bara färgad text räckte inte —
                           det lästes som en informationsruta, inte som något man
                           kan trycka på. GULDET ÄR BORTA 31/8 (Josef: "kanske
                           inte gult, den ser inte bra ut") — guld betyder boost
                           på den här kartan och drog blicken hit i onödan. Den
                           INFÄLLDA spårplattan är också borttagen samma dag:
                           plattan ÄR spåret nu, så reglaget blir exakt lika högt
                           som sina två rader (py-1 = segmentens egen insats).
                           Hjälpraden ligger UTANFÖR plattan, se ovan. */}
                    <span className="flex w-[168px] flex-col gap-0.5">
                        {([
                            { label: getDayLabel(dayOffset, 1), days: 1, count: mapOrganizer ? organizerCounts?.day : areaCounts?.day },
                            // Veckoraden säger VILKEN vecka: "Hela veckan" när
                            // fönstret börjar idag, annars datumspannet ("7–13
                            // sep") — sedan pilarna hoppar veckovis (31/8) kan
                            // fönstret ligga på framtida veckor och en statisk
                            // etikett hade ljugit.
                            { label: getDayLabel(dayOffset, 7), days: 7, count: mapOrganizer ? organizerCounts?.week : areaCounts?.week },
                        ] as const).map(row => {
                            // Arrangörsläget på Alla: ingen rad vald (Alla-
                            // knappen ovanför är det). Siffrorna räknar då
                            // arrangörens event, inte kartvyn.
                            const active = mapOrganizer && organizerAll
                                ? false
                                : row.days >= WEEK_RANGE_MIN_DAYS
                                    ? dayRangeDays >= WEEK_RANGE_MIN_DAYS
                                    : dayRangeDays < WEEK_RANGE_MIN_DAYS;
                            const countReady = mapOrganizer ? organizerCountsReady : eventsLoaded && dayCountReady;
                            return (
                                // HOVER på det EJ valda segmentet (Josef 10/9):
                                // en svag vit platta — "lite så som det ser ut
                                // när det är valt" — så man ser att det går att
                                // växla dit.
                                <span
                                    key={row.days}
                                    className={`group/seg flex items-center justify-between gap-2 rounded-full px-3 py-1.5 transition-colors duration-300 ${
                                        active ? 'bg-white shadow-sm' : tourHint === 'toggle' ? 'bg-white/20' : 'hover:bg-white/20'
                                    }`}
                                >
                                    <span
                                        className={`relative whitespace-nowrap text-[11px] font-black uppercase tracking-[0.12em] leading-none transition-colors duration-300 ${active ? 'text-slate-900' : tourHint === 'toggle' ? 'text-white/90' : 'text-white/45 group-hover/seg:text-white/90'}`}
                                    >
                                        {row.label}
                                        {/* "1v+" upphöjt efter dagen från 7 dagar fram (#311). */}
                                        {row.days === 1 && <WeeksAheadBadge dayOffset={dayOffset} active={active} />}
                                    </span>
                                    <span
                                        className={`shrink-0 tabular-nums text-base font-extrabold leading-none transition-colors duration-300 ${active ? 'text-slate-900' : tourHint === 'toggle' ? 'text-white/90' : 'text-white/55 group-hover/seg:text-white/90'}`}
                                    >
                                        {countReady && typeof row.count === 'number' ? row.count : '…'}
                                    </span>
                                </span>
                            );
                        })}
                    </span>
                </button>

                {/* 2c. DAGPILARNA — ÄKTA CIRKLAR, 48×48 (Josef 1/9: "lika hög
                       som bred, och inte så små"). Piller-formen som stod här
                       en stund är alltså riven — höjd får ALDRIG härledas ur
                       plattans radhöjd igen, då blir de avlånga.
                       PLATTANS px = PLATTANS HÖJD (66px). Det är inte en
                       slump utan hela knepet bakom "jämn marginal runt om"
                       (Josef 1/9): är kolumnen lika bred som plattan är hög
                       blir cirkelns luft utåt automatiskt densamma som luften
                       uppåt/nedåt — OAVSETT cirkelns storlek. Rör du py-1
                       måste px följa med, annars blir marginalen ojämn igen.
                       Cirkeln är 56px → 5px luft runt om.
                       Plattan blir 168 + 132 = 300px. Därför är containern
                       px-2 och inte px-4: med px-4 fanns bara 288px på en
                       320px-skärm och plattan sprack. Ska cirklarna växa mer
                       måste w-[168px] krympa — men det måste rymma FEM siffror
                       (utzoomat över hela landet), så gör det inte oprövat.
                       RECEPTET (behåll det): <button> är en OSYNLIG 56px-kolumn
                       över hela plattans höjd, och bakgrunden sitter på ett
                       inre <span> som är cirkeln. Utseende och träffyta är
                       frikopplade — flytta aldrig tillbaka bg/hover till
                       <button>. Hover/active/fokus-ring sitter därför på
                       spannet via `group-*` (knappen har outline-none).
                       Alla tre (pilar, kalender 2b, ↺) har cirkel-centrum 28px
                       från kanten → de står i lod. Ikonstorlekarna växte med
                       cirkeln; 18px såg förlorat ut i 48px.
                       Syskon till plattknappen (inte barn) — nästlade knappar är
                       ogiltig HTML. Bakåtpilen bara när det finns en dag kvar
                       bakåt (idag är botten). */}
                {dayOffset > 0 && (
                    <button
                        type="button"
                        onClick={() => { if (mapOrganizer && organizerAll) setOrganizerAll(false); handleTourDayStep(-1); }}
                        aria-label={`Visa ${getDayLabel(dayOffset - 1, 1).toLowerCase()}`}
                        title={getDayLabel(dayOffset - 1, 1)}
                        className="group pointer-events-auto absolute left-0 inset-y-0 flex w-[66px] items-center justify-center outline-none"
                    >
                        <span className="flex h-14 w-14 items-center justify-center rounded-full bg-white/10 text-white/80 transition-colors group-hover:bg-white/20 group-hover:text-white group-active:scale-95 group-focus-visible:ring-2 group-focus-visible:ring-white/70">
                            <ChevronLeft size={24} strokeWidth={2.5} />
                        </span>
                    </button>
                )}
                <button
                    type="button"
                    onClick={() => { if (mapOrganizer && organizerAll) setOrganizerAll(false); handleTourDayStep(1); }}
                    aria-label={`Visa ${getDayLabel(dayOffset + 1, 1).toLowerCase()}`}
                    title={getDayLabel(dayOffset + 1, 1)}
                    className="group pointer-events-auto absolute right-0 inset-y-0 flex w-[66px] items-center justify-center outline-none"
                >
                    <span className="flex h-14 w-14 items-center justify-center rounded-full bg-white/10 text-white/80 transition-colors group-hover:bg-white/20 group-hover:text-white group-active:scale-95 group-focus-visible:ring-2 group-focus-visible:ring-white/70">
                        <ChevronRight size={24} strokeWidth={2.5} />
                    </span>
                </button>

                {/* 2b. KALENDER-/NOLLSTÄLLNINGSKNAPPEN. PÅ IDAG (dayOffset 0):
                       kalenderknappen står i vänsterkolumnen — exakt de mått
                       bakåtpilen har när den finns (rund 32px-cirkel sedan
                       31/8, se 2c). Öppnar månadskalendern.
                       HAR MAN BYTT DAG (dayOffset > 0) BYTER KNAPPEN ROLL (Josef
                       31/8): en NOLLSTÄLLARE (+N sedan #388, förut ↺) som tar en tillbaka till idag
                       (perioden behålls — veckoläget hoppar till veckan från
                       idag). Den sitter RAKT OVANFÖR BAKÅTPILEN (Josef 31/8;
                       ersätter -left-9 vid sidan av plattan, som stack ut i
                       sidled och trängdes med skärmkanten på smala mobiler):
                       samma cirkel-centrum (18px från kanten) som pilarna så
                       de står i lod. Den bär SAMMA tryckyte-recept som 2c: en
                       osynlig 36×44-knapp med den 32px runda plattan på ett
                       inre <span>. Cirkelns egna 6px luft i den 44px höga
                       knappen ersätter det gamla `mb-1.5` — visuellt avstånd
                       till plattan är oförändrat. Egen mörk platta — white/15
                       försvinner mot ljusa kartan när knappen lämnar plattan.
                       Vill man till ett SPECIFIKT datum nollställer man först
                       — kalendern finns på idag-läget.
                       VIT CIRKEL = pickern är ÖPPEN (samma vita fyllning som
                       växelreglagets valda rad — guldet röt 31/8).
                       Syskon till plattknappen (inte barn) — nästlade knappar är
                       ogiltig HTML.
                       DATE-FÄLTET ÄR TRYCKYTAN (Josef 21/8): osynligt OVANPÅ
                       ikonen, för iOS öppnar kalendern bara vid en äkta tapp på
                       själva fältet (se openMonthCalendar). Fältet är också det
                       fokuserbara elementet — ikonen under är ren dekor och får
                       hover/fokus-ringen via peer. Fältet är därför HELA
                       kolumnen (left-0 w-9, full höjd) medan ikonen är 32px
                       rund — samma frikoppling av yta och utseende som 2c, fast
                       här faller den ut gratis eftersom fältet redan var
                       tryckytan. Ikonen MÅSTE förbli ett direkt SYSKON till
                       fältet: `peer-*` matchar bara syskon, en wrapper runt
                       ikonen dödar hover- och fokusringen tyst.
                       TOGGLE: medan pickern är öppen (calendarPickerOpen) byter
                       fältet och ikonen roller — fältet släpper pointer-events och
                       ikonen blir stäng-knapp (se kommentaren vid
                       calendarPickerOpen). */}
                {dayOffset === 0 ? (
                    <>
                        <input
                            ref={calendarInputRef}
                            type="date"
                            aria-label="Välj datum i kalendern"
                            title="Välj datum"
                            min={toInputDate(new Date())}
                            value={calendarValue}
                            onClick={openMonthCalendar}
                            onBlur={() => setCalendarPickerOpen(false)}
                            onChange={e => handleCalendarPick(e.target.value)}
                            className={`peer absolute left-0 inset-y-0 w-[66px] cursor-pointer opacity-0 ${calendarPickerOpen ? 'pointer-events-none' : 'pointer-events-auto'}`}
                        />
                        <span
                            aria-hidden="true"
                            onClick={closeMonthCalendar}
                            className={`absolute left-[5px] inset-y-0 my-auto flex h-14 w-14 items-center justify-center rounded-full shadow-sm transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-white/70 ${calendarPickerOpen
                                ? 'pointer-events-auto cursor-pointer bg-white text-slate-900 active:scale-95'
                                : 'pointer-events-none bg-white/15 text-white/90 peer-hover:bg-white/25 peer-hover:text-white peer-active:scale-95'}`}
                        >
                            <CalendarDays size={22} strokeWidth={2.5} />
                        </span>
                    </>
                ) : dayOffset !== homeDayOffset && (
                    // Nollställaren tar en till HEMMADAGEN (Josef 24/9): Imorgon
                    // när idag är slut i kartans ruta, annars Idag. Står man
                    // redan där finns inget att nollställa - då göms knappen.
                    // Den visar +N, antalet dagar fram från idag, i stället för
                    // ↺ (#388, Josef 8/12: "en + och en siffra ... då är det
                    // ännu enklare att följa"). Tresiffrigt (kalendern når
                    // långt fram) får mindre text så det ryms i cirkeln.
                    <button
                        type="button"
                        onClick={() => {
                            setPulseSuppressed(true);
                            // En länkperiod släpps till en dag (#390), så
                            // plattan visar vädret för hemmadagen.
                            const range = rangeAfterDayStep(dayRangeDays);
                            const home = computeBumpHere() && range === 1 ? 1 : 0;
                            startTransition(() => {
                                setDayRangeDays(range);
                                setDayOffset(home);
                            });
                        }}
                        aria-label={`Tillbaka till idag, nu ${dayOffset} ${dayOffset === 1 ? 'dag' : 'dagar'} fram`}
                        title="Tillbaka till idag"
                        className="group pointer-events-auto absolute bottom-full left-0 flex h-[66px] w-[66px] items-center justify-center outline-none"
                    >
                        <span className="flex h-14 w-14 items-center justify-center rounded-full bg-slate-900/80 text-white/90 ring-1 ring-white/10 backdrop-blur-md shadow-sm transition-colors group-hover:bg-slate-900/95 group-hover:text-white group-active:scale-95 group-focus-visible:ring-2 group-focus-visible:ring-white/70">
                            <span aria-hidden="true" className={`font-extrabold leading-none tabular-nums tracking-tight ${dayOffset >= 100 ? 'text-[15px]' : 'text-[19px]'}`}>
                                +{dayOffset}
                            </span>
                        </span>
                    </button>
                )}

                {/* 2d. SKAPA-KNAPPEN (+) — RAKT OVANFÖR FRAMÅTPILEN, spegel-
                    bilden av ↺ (ägarbeslut 7/10 kväll: "lägg till symbolen
                    som ett plus på motsvarande sida som den reset knappen.
                    alltså ovanför åt höger om dagsväljaren"). Samma tryckyte-
                    recept som 2b/2c. Startar platsvalet (PlacePicker, #375) och
                    göms medan det eller formuläret är öppet. Bor INUTI väljarens
                    container så onClickCapture ovan kvitterar skylten — samma
                    regel som ↺. */}
                <CreateEventButton
                    creationMode={creationMode}
                    enabled={shopFlags.createEvent}
                    onStartCreate={() => setCreationMode('placing')}
                    hint={tourHint === 'create'}
                />

                {/* (Emoji-raden som låg här under rutan är BORTTAGEN 10/8 — dess
                    jobb görs av kategorikolumnen till höger, som visar antal per
                    kategori i vyn och dessutom filtrerar på riktigt.) */}
            </div>
        </div>
    </div>
)}

            {/* 1b2. Senaste kommentaren på sajten — bubbla under navbaren.
                Klick hoppar till kommentarens event (samma väg som sök/sparat).
                Ligger nere medan välkomstrutan är uppe, som allt annat krom. */}

            {/* (1c. SÖKPANELEN/SearchResults är BORTTAGEN 7/10 med sök-
                knappen — kortets sök/filter-ikon äger sök + chips numera.
                SEDAN 11/10 går kortsöket/sökarket genom samma maskineri
                (searchQuery/cityHits, onSearchChange + onPickCity på
                EventCard): kartan filtreras medan man skriver och stads-
                träffarna är tillbaka, överst i kortets träfflista.) */}

            {/* (1d. Sparat-panelen är BORTTAGEN 7/10 - Sparade event fälls ut
                som en mapp i profilpanelen i stället för att öppna ett eget
                fönster, Josef: "vi kan ju bara ändra de befintliga".) */}

            {/* 1e. Profilen — allt konto-relaterat utan att lämna kartan */}
            <ProfilePanel
                open={profilePanelOpen}
                onClose={() => setProfilePanelOpen(false)}
                myEvents={myEvents}
                allEvents={events}
                onPickEvent={jumpToEvent}
                onDeleteEvent={handleDeleteOwnEvent}
                saved={{ ids: savedEventIds, onRemove: handleUnsaveEvent }}
                optInCategories={{ selected: selectedCategories, onToggle: handleToggleCategory }}
                onOpenAbout={() => { setProfilePanelOpen(false); setWelcomeOpen(true); }}
                startCity={{ name: chosenStart?.name ?? null, onChange: () => { setProfilePanelOpen(false); setStartPicker({ withCategories: false }); } }}
                kartVal={{ val: kartVal, onChange: setKartVal }}
                leftInset={chromeLeft}
            />

            {/* 2. Fullskärmskarta underst */}
            <V2MapDynamic
                // Inzoomat även kyrkan, PRO och Korpen (#240, mapEvents ovan).
                events={mapEvents}
                selectedEvent={selectedEvent}
                keptEvent={selectedEvent ? null : keptEvent}
                onStepGroup={handleStepGroup}
                onSelectEvent={handleSelectEventFromMap}
                savedEventIds={savedEventIds}
                discardedEventIds={discardedEventIds}
                favoriteCategories={favoriteCategories}
                symbolStyle={symbolStyle}
                cardExpanded={cardExpanded}
                onCenterChange={handleMapCenterChange}
                eventsLoaded={eventsLoaded}
                eventsSettled={eventsSettledForView}
                // Första prick-rundan målad → släpp cards/descriptions-hämtningen
                // (de ska inte konkurrera med tiles + prickar om bandbredden).
                // KORTLAGRET BEGÄRS NU OCKSÅ (#383, ägarbeslut 8/12): det bär
                // omslagen, och brickor som pågår eller börjar inom 2 h (andra
                // dagar: de populära, #389) visar eventets bild - även för den
                // som bara tittar på kartan. Förut
                // hämtades lagret först när ett kort öppnades. Kostar rutornas
                // kortlager (~0,1 MB brotli runt en stad, CDN-cachat).
                onFirstPaint={() => { linkEventService.releaseHeavyLayers(); void linkEventService.requestCards(); }}
                // Prickarna utritade → tom-läget får äntligen uttala sig.
                onPaintedChange={setMapPainted}
                // Målat-kvitto per push-runda → landningspulsens hålltid
                // startar när veckans markörer faktiskt står på skärmen.
                onPaintRoundDone={handlePaintRoundDone}
                zoomToEventTrigger={zoomToEventTrigger}
                showOnMap={showOnMapReq}
                zoomOutTrigger={zoomOutTrigger}
                zoomRevealTarget={zoomRevealTarget}
                // Stadsrutans "Hela veckan" i utzoomat läge: zooma in till
                // veckotröskeln åt användaren (31/8) — växlingen fullföljs av
                // weekUnlocked-effekten när zoomen är framme.
                weekZoomInTrigger={weekZoomInTrigger}
                daySwitchNonce={daySwitchNonce}
                // Grannperiodernas event → kartan förbakar deras brick-bilder
                // i idle-tid så dagstegen går på varm cache (13/9).
                prebakeEvents={prebakeEvents}
                navSelectNonce={navSelectNonce}
                onFeatureFlagsChange={handleFeatureFlagsChange}
                onActivateMultiplayer={handleActivateMultiplayer}
                onFuncBagOpenChange={setFuncBagOpen}
                // Multibrickor: gruppen skickas upp och visas som väljarlista i
                // EVENTKORTET (31/8 — den svävande listan över kartan är riven).
                onSelectGroup={handleSelectGroup}
                // Vägskyltarna mot närmaste städer — så byter man stad numera
                // (Josef 9/8). De renderas inuti kartan för att kunna sitta
                // fast i marken; sidan skickar bara ner städerna och hoppet.
                signpostCities={TOUR_CITIES}
                onPickSignpost={handlePickSignpostCity}
                // SKYLTARNA ÄR SLÄCKTA (Josef 14/8). Skylt-knappen i navbaren är
                // borttagen — skapa-knappen tog dess plats — och utan den finns
                // ingen väg att tända dem. Kopplingen (städerna + hoppet) ligger
                // kvar så en ny knapp bara behöver sätta det här till sitt gamla
                // villkor: !signsOn || !tourPlaying || chromeHidden || okänd/för
                // låg zoom (< SIGNPOST_MIN_ZOOM) || creationMode !== 'idle' ||
                // cardExpanded ||
                // profilePanelOpen || funcBagOpen || pågående sökning.
                signpostsHidden
                // Klick på kartan (inte dragning — MapLibre fyrar ingen 'click'
                // efter en pan). SÖKNINGEN LIGGER KVAR sedan #349 (Josef 6/12:
                // "om jag tar ner sökrutan för att klicka runt på de olika
                // eventen med lucia, då försvinner ju sökningen"): klicket
                // tömde förr termen (31/8, gamla sökpanelen) - även på en
                // markör, så man kunde aldrig klicka sig mellan träffarna.
                // Nu är sökningen ett filter som kategorierna, synligt som
                // bricka under stadsplattan, och släpps där eller med fältets
                // ✕. Dag/vecka-VÄXLINGEN som bodde på dubbelklicket (18/8)
                // är borttagen samma dag — dubbelklick/dubbeltapp zoomar nu in
                // som på vanliga kartor (doubleClickZoom är på igen i
                // map-init), och växeln bor enbart i dagväljaren i botten.
                onMapClick={() => {
                    // Nytt sedan sist-hälsningen försvinner vid första
                    // kartklicket (Josef 29/9) - den är en hälsning, inget
                    // man ska behöva sikta på ett litet ✕ för att bli av med.
                    // Bara det som syns: ett klick INNAN meddelandet kommit upp
                    // (t.ex. det som avbryter landningen) ska inte stänga det.
                    if (showNewSinceRef.current) setNewSinceDismissed(true);
                    if (showPopularWeekRef.current) setPopularWeekDismissed(true);
                    if (showZoomInRef.current) setZoomInDismissed(true);
                }}
                onUserPosChange={setUserPos}
                locationAskNonce={locationAskNonce}
                starredEventIds={starredEventIds}
                wishes={wishes}
                onSelectWish={handleSelectWish}
                wishCardOpen={!!selectedWish}
                cityTourTarget={cityTourTarget}
                // Stadshoppets överlägg helt borttonat → landningspulsens
                // beredskapsvakt får sitt kvitto (steg 1 av pulsen).
                onCityLandingDone={handleCityLandingDone}
                // Bakom välkomstrutan ligger kartkromet nere (knappar, ladd-
                // pill). Kameran rör sig INTE bakom rutan längre — den ligger
                // redan över din stad (31/8: intro-kameran är borttagen).
                chromeHidden={chromeHidden}
                onUserInteraction={handleMapUserInteraction}
                startPlats={startPlats}
                // Vädret avslaget i profilen (#459): molnen har vanlig tjocklek.
                cloudThickness={kartVal.vader ? cloudThicknessForSymbol(mapWeatherSymbol) : 1}
                snowCover={kartVal.vader && (snowOnGround || devSnow)}
                doldaSkyltar={kartVal.doldaSkyltar}
                moln={kartVal.moln}
                // Molnigheten per trakt (#314): samma dag som dagchipets väder.
                // Den är väder - avslaget i profilen (#459) hämtas den inte.
                cloudCoverDay={kartVal.vader && !mapOrganizer && effectiveRangeDays === 1 && dayOffset >= 0 ? dayOffset : null}
            />

            {/* Snö/regn över kartan när dagchipets väder säger det (#308).
                Direkt ovanför kartan (z-0), under kromet; klick går igenom. */}
            {/* Vädret går att slå av i profilen (#459). */}
            {kartVal.vader && <MapPrecipitation symbol={mapWeatherSymbol} timeMs={mapWeatherTime} />}
            {/* Testknapp för egna ikoner på brickorna (#367) - bara npm run dev. */}
            <IconTestButton style={symbolStyle} onChange={setSymbolStyle} />



            {/* Modal för att skapa ELLER önska event — skriver till Firestore
                (kräver konto). Göms under "Ändra plats"-varvet (repicking) så
                kartan går att panorera; formulär-staten lever kvar. */}
            {creationMode === 'editing' && pickedLocation && !repicking && (
                <div
                    // z-[1300] = modal-lagret (AuthModal) — måste ligga över
                    // eventkortet som numera är z-[1250]. (Grupplistan hör inte
                    // hit längre: den är en väljare på z-1149 sedan 31/8.)
                    // Mobil: ARK nerifrån (items-end, ingen kant runt om). Dator:
                    // centrerad ruta som förut.
                    className="fixed inset-0 z-[1300] flex items-end sm:items-center justify-center sm:p-4 bg-black/40 backdrop-blur-sm overscroll-none"
                    // Klick på bakgrunden stänger modalen (samma städning som
                    // Avbryt/Escape). Bara träffar PÅ överlägget självt räknas —
                    // klick inuti dialogen bubblar hit men filtreras bort här.
                    onMouseDown={(e) => { if (e.target === e.currentTarget) closeCreateFlow(); }}
                >
                    <div
                        role="dialog"
                        aria-modal="true"
                        aria-labelledby="create-event-title"
                        // Tre delar (22/9): rubrik, fälten (det enda som rullar) och
                        // knapparna, som alltid syns längst ner. Förr låg Skapa i
                        // botten av en rullande ruta och fick letas fram. Bredare på
                        // dator (max-w-2xl) så korta fält kan stå två och två.
                        className="bg-card dark:border dark:border-white/10 rounded-t-2xl sm:rounded-2xl shadow-2xl w-full sm:max-w-2xl flex flex-col max-h-[94dvh] sm:max-h-[90vh] overflow-hidden motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-8 sm:motion-safe:slide-in-from-bottom-2 motion-safe:duration-300"
                    >
                        <h2 id="create-event-title" className="shrink-0 px-5 pt-5 pb-3 sm:px-6 sm:pt-6 text-xl font-bold text-slate-800 dark:text-white">
                            {editingEventId ? 'Ändra event' : fulfillingWish ? 'Skapa eventet av önskan' : createKind === 'wish' ? 'Önska event' : 'Skapa event'}
                        </h2>
                        <div
                            // Rullningen stannar I fältdelen: overscroll-contain hindrar
                            // att iOS gummibandar vidare på visuella viewporten när man
                            // nått toppen/botten (det såg ut som att KARTAN scrollade
                            // bakom), och touch-action:pan-y låser gesten till lodrätt.
                            className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-contain [touch-action:pan-y] px-5 pb-5 sm:px-6 flex flex-col gap-4"
                        >
                        {/* EN flikrad med tre flikar, som i appen (#375, Josef 8/12:
                            "jätte konstigt med 2 lager med 2 val" - förr låg ett
                            pill-reglage Skapa/Önska ovanför flikarna Arrangerar/
                            Tipsar). Arrangerar du själv, TIPSAR du om ett event
                            som redan finns (tipsaren står aldrig som arrangör),
                            eller önskar du att något hände här? Markören glider
                            mellan flikarna och byter färg: grön = arrangera,
                            gul = tips, lila = önskan (samma som brickorna).
                            Önske-fliken finns inte när formuläret öppnats från
                            en önskan (då skapar man) eller vid redigering (ett
                            event kan inte bli en önskan). */}
                        {(() => {
                            const tabs: { id: 'host' | 'tip' | 'wish'; label: string; bar: string }[] = [
                                { id: 'host', label: 'Jag arrangerar', bar: 'bg-green-600 dark:bg-green-500' },
                                { id: 'tip', label: 'Jag tipsar bara', bar: 'bg-amber-500' },
                            ];
                            if (!fulfillingWish && !editingEventId) tabs.push({ id: 'wish', label: 'Jag önskar', bar: 'bg-violet-600 dark:bg-violet-500' });
                            const active = createKind === 'wish' ? 'wish' : newEventRole;
                            const activeIndex = Math.max(0, tabs.findIndex(t => t.id === active));
                            return (
                                <div className="flex flex-col gap-3">
                                    <div className="relative flex border-b border-slate-200 dark:border-slate-700" role="tablist" aria-label="Arrangerar, tipsar eller önskar du?">
                                        {tabs.map(t => (
                                            <button
                                                key={t.id}
                                                type="button"
                                                role="tab"
                                                aria-selected={active === t.id}
                                                onClick={() => {
                                                    if (t.id === 'wish') { setCreateKind('wish'); return; }
                                                    setCreateKind('event');
                                                    setNewEventRole(t.id);
                                                }}
                                                className={`flex-1 min-w-0 flex items-center justify-center px-1 sm:px-3 pt-1 pb-2.5 text-[13px] sm:text-sm font-bold whitespace-nowrap rounded-t-lg transition-colors focus-visible:outline-none focus-visible:bg-slate-100 dark:focus-visible:bg-slate-800 ${active === t.id ? 'text-slate-800 dark:text-white' : 'text-slate-400 hover:text-slate-600 dark:text-slate-500 dark:hover:text-slate-300'}`}
                                            >
                                                {t.label}
                                            </button>
                                        ))}
                                        <span
                                            aria-hidden
                                            className={`pointer-events-none absolute -bottom-px left-0 h-[3px] rounded-full transition-[transform,background-color] duration-300 ease-out ${tabs[activeIndex].bar}`}
                                            style={{ width: `${100 / tabs.length}%`, transform: `translateX(${activeIndex * 100}%)` }}
                                        />
                                    </div>
                                    <p className="text-xs text-slate-500 dark:text-slate-400">
                                        {active === 'host'
                                            ? 'Ditt event får en egen bricka på kartan och syns direkt för alla som tittar här — gratis synlighet för det du ordnar, med dig som arrangör.'
                                            : active === 'tip'
                                            ? 'Tipsa om ett event som redan finns — du står inte som arrangör. Kräver inget konto, och länk behövs bara om det finns en sida att peka på.'
                                            : `Önska något du vill skulle hända här — kanske skapar någon det! Önskan syns på kartan i ${WISH_LIFETIME_DAYS} dagar eller tills eventet blir av.`}
                                    </p>
                                </div>
                            );
                        })()}
                        {/* PRIVAT EVENT (#460): bara när man arrangerar själv
                            (ett tips eller en önskan är publika till sin natur).
                            Vid redigering går valet inte att ändra - privata och
                            publika event bor i olika samlingar. */}
                        {createKind === 'event' && newEventRole === 'host' && !fulfillingWish && (!editingEventId || newEventPrivate) && (
                            <div className={`flex flex-col gap-3 rounded-xl border px-4 py-3 ${newEventPrivate ? 'border-green-500/60 bg-green-50/60 dark:bg-green-500/10' : 'border-slate-200 dark:border-slate-700'}`}>
                                <button
                                    type="button"
                                    role="switch"
                                    aria-checked={newEventPrivate}
                                    disabled={!!editingEventId}
                                    onClick={() => setNewEventPrivate(v => !v)}
                                    className="flex items-center gap-3 text-left disabled:cursor-default"
                                >
                                    <span className="min-w-0 flex-1">
                                        <span className="block text-sm font-bold text-slate-800 dark:text-white">Privat event</span>
                                        <span className="block text-xs text-slate-500 dark:text-slate-400">
                                            {editingEventId
                                                ? 'Syns bara för dig och de inbjudna. Gästlistan sköter du i eventkortet.'
                                                : 'Syns bara för dig och dem du bjuder in - inte på kartan för alla andra.'}
                                        </span>
                                    </span>
                                    {!editingEventId && (
                                        <span aria-hidden className={`relative w-10 h-6 shrink-0 rounded-full transition-colors ${newEventPrivate ? 'bg-green-600' : 'bg-slate-300 dark:bg-slate-600'}`}>
                                            <span className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${newEventPrivate ? 'translate-x-4' : ''}`} />
                                        </span>
                                    )}
                                </button>
                                {newEventPrivate && !editingEventId && (
                                    user ? (
                                        <div className="flex flex-col gap-2">
                                            <span className="text-xs font-bold text-slate-500 dark:text-slate-400">
                                                Bjud in vänner{newEventInvited.size > 0 ? ` (${newEventInvited.size})` : ''}
                                            </span>
                                            <PrivateInvitePicker uid={user.uid} selected={newEventInvited} onChange={setNewEventInvited} />
                                            <span className="text-[11px] text-slate-400 dark:text-slate-500">
                                                Fler bjuder du in med en länk från eventkortet efteråt.
                                            </span>
                                        </div>
                                    ) : (
                                        <p className="text-xs text-slate-500 dark:text-slate-400">Logga in för att bjuda in dina vänner.</p>
                                    )
                                )}
                            </div>
                        )}
                        {fulfillingWish && (
                            <p className="text-xs font-semibold text-violet-700 dark:text-violet-300 bg-violet-50 dark:bg-violet-500/15 rounded-lg px-3 py-2">
                                <EventSymbol emoji="✨" ink="text" />{' '}Förifyllt från {fulfillingWish.hostName}s önskan — justera fritt, även platsen.
                            </p>
                        )}
                        {/* Platsen är redan vald (kartans mitt/önskans plats) — koordinaterna
                            visas inte; vill man flytta gör man ett nytt placerings-varv. */}
                        <button
                            type="button"
                            onClick={() => setRepicking(true)}
                            className="self-start inline-flex items-center gap-1 text-xs font-bold text-[#006AA7] dark:text-sky-400 hover:underline"
                        >
                            <MapPin size={13} aria-hidden />
                            Ändra plats på kartan
                        </button>
                        <input
                            type="text"
                            value={newEventTitle}
                            onChange={e => setNewEventTitle(e.target.value)}
                            placeholder={createKind === 'wish' ? 'Vad önskar du hände här?' : 'Namn på event'}
                            aria-label={createKind === 'wish' ? 'Vad önskar du hände här?' : 'Namn på event'}
                            // Autofokus BARA med mus/styrplatta (Josef 10/9): på
                            // mobilen öppnade den tangentbordet direkt och man
                            // hamnade mitt i formuläret — där väntar vi tills
                            // man själv trycker i ett fält.
                            autoFocus={typeof window !== 'undefined' && window.matchMedia('(pointer: fine)').matches}
                            maxLength={120}
                            className="w-full px-4 py-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-green-500 focus:outline-none"
                        />
                        {/* När + Kategori två och två på dator. En önskan har ingen
                            tid: då tar kategorin hela bredden. */}
                        <div className="grid gap-4 sm:grid-cols-2">
                        {createKind === 'event' && (
                            <label className="flex flex-col gap-1 min-w-0 text-xs font-bold text-slate-500 dark:text-slate-400">
                                När?
                                {/* iOS ger datetime-local en egen inbyggd bredd som
                                    inte krymper med width:100% — den sköt ut ur
                                    modalen och gjorde HELA formuläret sidledes
                                    rullbart. appearance-none + min-w-0 gör fältet
                                    till en vanlig ruta som lyder w-full. */}
                                <input
                                    type="datetime-local"
                                    value={newEventTime}
                                    onChange={e => setNewEventTime(e.target.value)}
                                    className="block w-full min-w-0 max-w-full appearance-none px-4 py-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-white dark:[&>option]:bg-slate-800 dark:[&>option]:text-white font-normal text-base focus:border-green-500 focus:outline-none"
                                />
                            </label>
                        )}
                        <label className={`flex flex-col gap-1 min-w-0 text-xs font-bold text-slate-500 dark:text-slate-400 ${createKind === 'wish' ? 'sm:col-span-2' : ''}`}>
                            Kategori
                            <select
                                value={newEventCategory}
                                onChange={e => setNewEventCategory(e.target.value as EventCategoryType)}
                                className="w-full px-4 py-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-white dark:[&>option]:bg-slate-800 dark:[&>option]:text-white font-normal text-base focus:border-green-500 focus:outline-none"
                            >
                                {Object.values(EVENT_CATEGORIES).map(cat => (
                                    <option key={cat.id} value={cat.id}>{cat.label}</option>
                                ))}
                            </select>
                        </label>
                        </div>
                        {/* Serie: flera dagar i rad (22/9, Växjö Konstrunda lör+sön
                            lades som två event) eller varje/varannan vecka. Klockslag
                            och veckodag ärvs från "När?", så rutan visas först när en
                            tid är vald. */}
                        {createKind === 'event' && newEventTime && (
                            <label className="flex items-start gap-2.5 cursor-pointer rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-4 py-3">
                                <input
                                    type="checkbox"
                                    checked={newEventRepeats}
                                    onChange={e => setNewEventRepeats(e.target.checked)}
                                    className="mt-0.5 h-4 w-4 accent-green-600 shrink-0"
                                />
                                <span className="min-w-0 flex-1">
                                    <span className="block text-sm font-bold text-slate-800 dark:text-white">
                                        Flera dagar eller återkommande
                                    </span>
                                    <span className="block text-xs font-normal text-slate-500 dark:text-slate-400">
                                        {!newEventRepeats
                                            ? 'T.ex. en konstrunda över helgen eller en pubquiz varje vecka.'
                                            : newEventRepeatInterval === 'daily'
                                            ? `${weeklyLabelFor(newEventTime, 'daily')}. Det blir ett event som syns på kartan alla dagarna.`
                                            : `${weeklyLabelFor(newEventTime, newEventRepeatInterval)}. Ändrar du tiden senare gäller det alla kommande gånger.`}
                                    </span>
                                    {/* Rytmen. Varje vecka är default och skrivs aldrig till
                                        dokumentet; varannan vecka kom 15/9 (Stobirk), varje
                                        dag 22/9. */}
                                    {newEventRepeats && (
                                        <span className="mt-2 flex items-center gap-2 text-xs font-normal text-slate-600 dark:text-slate-300" onClick={e => e.preventDefault()}>
                                            Hur ofta?
                                            <select
                                                value={String(newEventRepeatInterval)}
                                                onChange={e => {
                                                    const v = e.target.value;
                                                    const next: RepeatRhythm = v === 'daily' ? 'daily' : Number(v) === 2 ? 2 : 1;
                                                    const prevRhythm = newEventRepeatInterval;
                                                    setNewEventRepeatInterval(next);
                                                    setNewEventRepeatTimes(prev => {
                                                        // Dagar har alltid ett antal (ingen "tills
                                                        // vidare") och ett lågt tak.
                                                        if (next === 'daily') return prev && prev >= 2 && prev <= MAX_REPEAT_DAYS ? prev : 2;
                                                        // Från dagar till veckor: börja om på tills
                                                        // vidare, "3 dagar" betyder inget i veckor.
                                                        if (prevRhythm === 'daily') return null;
                                                        // 52 gånger ryms varje vecka men inte varannan
                                                        // (reglernas tak är 52 veckor): klipp valet i
                                                        // stället för att skriva ett repeatWeeks som
                                                        // reglerna kastar tillbaka.
                                                        return prev && weeksForOccurrences(prev, next) > 52 ? 26 : prev;
                                                    });
                                                }}
                                                className="rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900 px-2 py-1 text-xs text-slate-800 dark:text-white dark:[&>option]:bg-slate-800 dark:[&>option]:text-white focus:border-green-500 focus:outline-none"
                                            >
                                                <option value="daily">Varje dag</option>
                                                <option value="1">Varje vecka</option>
                                                <option value="2">Varannan vecka</option>
                                            </select>
                                        </span>
                                    )}
                                    {/* Hur många DAGAR eller GÅNGER. Veckor frågas i gånger
                                        sedan 16/9 (varannan vecka gjorde veckotal obegripliga),
                                        med tills vidare som förval. Dagar har inget tills
                                        vidare och stannar vid MAX_REPEAT_DAYS (Josef 22/9:
                                        "oftast inte så många dagar efter varandra"). En
                                        begränsad serie försvinner från kartan av sig själv
                                        efter sista tillfället. */}
                                    {newEventRepeats && (
                                        <span className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-normal text-slate-600 dark:text-slate-300" onClick={e => e.preventDefault()}>
                                            {newEventRepeatInterval === 'daily' ? 'Hur många dagar?' : 'Hur många gånger?'}
                                            <select
                                                value={newEventRepeatTimes ?? ''}
                                                onChange={e => setNewEventRepeatTimes(e.target.value ? Number(e.target.value) : null)}
                                                className="rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900 px-2 py-1 text-xs text-slate-800 dark:text-white dark:[&>option]:bg-slate-800 dark:[&>option]:text-white focus:border-green-500 focus:outline-none"
                                            >
                                                {newEventRepeatInterval === 'daily'
                                                    ? REPEAT_DAYS_CHOICES.map(n => (
                                                        <option key={n} value={n}>{n} dagar</option>
                                                    ))
                                                    : (
                                                        <>
                                                            <option value="">Tills vidare</option>
                                                            {REPEAT_TIMES_CHOICES
                                                                .filter(n => weeksForOccurrences(n, newEventRepeatInterval) <= 52)
                                                                .map(n => (
                                                                    <option key={n} value={n}>{n} gånger</option>
                                                                ))}
                                                        </>
                                                    )}
                                            </select>
                                            {seriesEndPreview && (
                                                <span className="text-slate-500 dark:text-slate-400">
                                                    {newEventRepeatInterval === 'daily' ? 'sista dagen' : 'sista gången'} {seriesEndPreview}
                                                </span>
                                            )}
                                        </span>
                                    )}
                                </span>
                            </label>
                        )}
                        {/* Plats (hela bredden), sedan Pris + Bild två och två. */}
                        {createKind === 'event' && (
                        <div className="grid gap-4 sm:grid-cols-2">
                            <input
                                type="text"
                                value={newEventPlace}
                                onChange={e => setNewEventPlace(e.target.value)}
                                placeholder="Plats, t.ex. Vasaparken (valfritt)"
                                aria-label="Plats (valfritt)"
                                maxLength={120}
                                className="sm:col-span-2 w-full min-w-0 px-4 py-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-green-500 focus:outline-none"
                            />
                            {/* Platskollen (#326): texten nämner en ort långt från nålen. */}
                            {placeWarning && placeCheckKey && (
                                <div role="status" className="sm:col-span-2 -mt-2 flex flex-col gap-2 rounded-xl bg-amber-50 dark:bg-amber-500/15 px-3 py-2.5 text-xs text-amber-900 dark:text-amber-100">
                                    <p className="flex items-start gap-1.5 font-semibold">
                                        <MapPin size={14} aria-hidden className="mt-px shrink-0" />
                                        <span>
                                            Nålen på kartan står {formatPinDistance(placeWarning.distanceKm)} från {placeWarning.town}.
                                            Eventet visas där nålen står.
                                        </span>
                                    </p>
                                    <div className="flex flex-wrap gap-2">
                                        <button
                                            type="button"
                                            onClick={() => {
                                                setPickedLocation({ lat: placeWarning.lat, lng: placeWarning.lng });
                                                toast.success(`Nålen står nu i ${placeWarning.town}`);
                                            }}
                                            className="px-3 py-1.5 rounded-full bg-amber-500 text-white font-bold hover:bg-amber-400 transition-colors"
                                        >
                                            Flytta nålen till {placeWarning.town}
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => setKeptPlaceKey(placeCheckKey)}
                                            className="px-3 py-1.5 rounded-full font-semibold text-amber-900/70 dark:text-amber-100/70 hover:bg-amber-100 dark:hover:bg-amber-500/20 transition-colors"
                                        >
                                            Nålen står rätt
                                        </button>
                                    </div>
                                </div>
                            )}
                        {/* Entré/pris (valfritt). Fritext med flit: källorna
                            levererar allt från "Gratis" till "20-50" och
                            "Medlemmar halva priset", och normalizePriceLabel
                            städar båda vägarna. Lämnas rutan tom sparas inget
                            pris — kortet visar då inget pris-chip. */}
                            <input
                                type="text"
                                value={newEventPrice}
                                onChange={e => setNewEventPrice(e.target.value)}
                                placeholder="Pris, t.ex. 120 kr (valfritt)"
                                aria-label="Pris (valfritt)"
                                maxLength={40}
                                className="w-full min-w-0 px-4 py-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-green-500 focus:outline-none"
                            />
                            {/* Bild (valfritt), laddas upp till Storage vid Skapa. Ett
                                fält i SAMMA storlek som Pris bredvid (Josef 22/9: stora
                                bildrutan tog för mycket plats, en länk vid "Ändra plats"
                                blev för gömd, en egen hög rad blev för stor). Vald bild
                                = liten miniatyr + Byt bild + kryss. */}
                            <div className="flex items-center gap-2 w-full min-w-0 px-4 py-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 focus-within:border-green-500 hover:border-green-500 transition-colors">
                                <input
                                    id="new-event-image"
                                    type="file"
                                    accept="image/*"
                                    className="sr-only"
                                    onChange={(e) => {
                                        const file = e.target.files?.[0];
                                        e.target.value = '';
                                        if (!file) return;
                                        if (!file.type.startsWith('image/')) { toast.error('Välj en bildfil.'); return; }
                                        setNewEventImage(file);
                                        setNewEventImagePreview(URL.createObjectURL(file));
                                    }}
                                />
                                <label htmlFor="new-event-image" className="flex flex-1 min-w-0 items-center gap-2 cursor-pointer text-base">
                                    {newEventImagePreview ? (
                                        <img src={newEventImagePreview} alt="Vald bild" className="h-6 w-8 shrink-0 object-cover rounded" />
                                    ) : (
                                        <ImagePlus size={18} className="shrink-0 text-slate-400 dark:text-slate-500" aria-hidden />
                                    )}
                                    <span className={`truncate ${newEventImagePreview ? 'text-slate-800 dark:text-white' : 'text-slate-400 dark:text-slate-500'}`}>
                                        {newEventImagePreview ? 'Byt bild' : 'Lägg till bild (valfritt)'}
                                    </span>
                                </label>
                                {newEventImagePreview && (
                                    <button
                                        type="button"
                                        onClick={() => { setNewEventImage(null); setNewEventImagePreview(''); }}
                                        aria-label="Ta bort bild"
                                        title="Ta bort bild"
                                        className="shrink-0 -my-1 -mr-1 w-7 h-7 rounded-full flex items-center justify-center text-slate-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-500/10 transition-colors"
                                    >
                                        <X size={16} />
                                    </button>
                                )}
                            </div>
                        </div>
                        )}
                        {/* FLER DETALJER (22/9): när man TIPSAR fälls länk, arrangör
                            och beskrivning ihop bakom en knapp som säger vad som finns
                            där, så ett snabbt tips är några få fält. Arrangera, önska
                            och redigera visar allt direkt, och har man redan fyllt i
                            något fälls det aldrig ihop över innehållet. (Bildfältet ligger
                            bredvid Pris och syns alltid.) */}
                        {showDetailFields ? (
                        <>
                        {/* Tips: länken till källan (VALFRI: de flesta tips som kommer
                            in har ingen sida att peka på) + arrangörens namn (valfritt;
                            annars visas länkens domän, eller "Okänd arrangör"). */}
                        {createKind === 'event' && newEventRole === 'tip' && (
                            <div className="grid gap-4 sm:grid-cols-2">
                                <input
                                    type="url"
                                    value={newEventUrl}
                                    onChange={e => setNewEventUrl(e.target.value)}
                                    placeholder="Länk till eventet (valfritt)"
                                    aria-label="Länk till eventet (valfritt)"
                                    inputMode="url"
                                    autoCapitalize="none"
                                    autoCorrect="off"
                                    spellCheck={false}
                                    maxLength={500}
                                    className={`w-full min-w-0 px-4 py-3 rounded-xl border bg-white dark:bg-slate-800 text-slate-800 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none ${
                                        newEventUrl.trim() && !normalizeTipUrl(newEventUrl)
                                            ? 'border-amber-400 focus:border-amber-500'
                                            : 'border-slate-200 dark:border-slate-700 focus:border-green-500'
                                    }`}
                                />
                                <input
                                    type="text"
                                    value={newEventHost}
                                    onChange={e => setNewEventHost(e.target.value)}
                                    placeholder="Arrangör, t.ex. Borås Stad (valfritt)"
                                    aria-label="Arrangör (valfritt)"
                                    maxLength={80}
                                    className="w-full min-w-0 px-4 py-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-green-500 focus:outline-none"
                                />
                            </div>
                        )}
                        <textarea
                            value={newEventDescription}
                            onChange={e => setNewEventDescription(e.target.value)}
                            placeholder={createKind === 'wish' ? 'Beskriv önskan — vad borde hända? (valfritt)' : 'Beskrivning — vad händer? (valfritt)'}
                            aria-label="Beskrivning (valfritt)"
                            maxLength={1000}
                            rows={5}
                            // Höjden: shrink-0 + min-h hindrar att flex-kolumnen
                            // (modalen är max-h-[90vh] överflödesrullad) klämmer
                            // ihop rutan på mobil. field-sizing:content låter den
                            // växa med texten i webbläsare som stödjer det —
                            // taket är max-h, och resize-y funkar som reserv.
                            className="w-full min-w-0 px-4 py-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 leading-relaxed focus:border-green-500 focus:outline-none resize-y shrink-0 min-h-[9.5rem] sm:min-h-[7rem] max-h-[50vh] [field-sizing:content]"
                        />
                        </>
                        ) : (
                            <button
                                type="button"
                                onClick={() => setShowMoreDetails(true)}
                                className="group flex items-center gap-3 w-full px-4 py-3 rounded-xl border border-dashed border-slate-300 dark:border-slate-600 text-left hover:border-green-500 transition-colors"
                            >
                                <Plus size={18} className="shrink-0 text-slate-400 group-hover:text-green-600 transition-colors" aria-hidden />
                                <span className="min-w-0">
                                    <span className="block text-sm font-bold text-slate-700 dark:text-slate-200">Fler detaljer</span>
                                    <span className="block text-xs text-slate-500 dark:text-slate-400">Länk, arrangör och beskrivning</span>
                                </span>
                            </button>
                        )}
                        {/* Tips går utan konto: en lugnande rad, för Tipsa-knappen
                            säger inget om inloggning. Den gula "du behöver logga in"-
                            rutan för skapa/önska är BORTTAGEN (Josef 22/9): knappen
                            säger redan "Logga in & skapa" / "Logga in & önska". */}
                        {!user && createKind === 'event' && newEventRole === 'tip' && (
                            <p className="text-xs font-semibold text-slate-500 dark:text-slate-300 bg-slate-50 dark:bg-slate-800/60 rounded-lg px-3 py-2">
                                Du behöver inget konto för att tipsa.
                            </p>
                        )}
                        </div>
                        <div className="shrink-0 flex justify-end gap-2 border-t border-slate-100 dark:border-white/10 px-5 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-6 sm:pb-5">
                            <button
                                type="button"
                                onClick={closeCreateFlow}
                                className="px-4 py-2 rounded-full text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors font-semibold"
                            >
                                Avbryt
                            </button>
                            <button
                                type="button"
                                disabled={!newEventTitle.trim()
                                    || (createKind === 'event' && !newEventTime)
                                    // Länken är valfri för tips — men är fältet ifyllt
                                    // med något otolkbart ska man rätta det först.
                                    || (createKind === 'event' && newEventRole === 'tip'
                                        && !!newEventUrl.trim() && !normalizeTipUrl(newEventUrl))
                                    || creatingEvent}
                                onClick={createKind === 'wish' ? handleCreateWish : handleCreateEvent}
                                // Mobil: stor knapp för tummen; dator: som förut.
                                className={`flex-1 sm:flex-none px-5 py-2.5 sm:py-2 rounded-full text-white font-bold disabled:opacity-40 transition-colors ${createKind === 'wish' ? 'bg-violet-600 hover:bg-violet-500' : 'bg-green-600 hover:bg-green-500'}`}
                            >
                                {/* Tips kräver inget konto → aldrig "Logga in &"-varianten
                                    där. Önska och arrangera gör det fortfarande. */}
                                {creatingEvent
                                    ? (editingEventId ? 'Sparar…' : createKind === 'wish' ? 'Önskar…' : 'Skapar…')
                                    : editingEventId
                                    ? 'Spara ändringar'
                                    : createKind === 'event' && newEventRole === 'tip'
                                    ? 'Tipsa'
                                    : user
                                    ? (createKind === 'wish' ? 'Önska' : newEventPrivate && newEventRole === 'host' && !fulfillingWish ? 'Skapa privat event' : 'Skapa')
                                    : (createKind === 'wish' ? 'Logga in & önska' : 'Logga in & skapa')}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Tomt här: dagväljarens siffra för valt läge är noll — samma mått
                som väljaren (se nearbyIsEmpty). Sitter strax OVANFÖR dag/vecka-
                väljaren i botten (bottom-[228px] klarar väljarens ~130px från
                bottom-[92px]) så de inte täcker varandra — rutan pekar ju på
                växeln man i så fall ska trycka på.
                EN RAD SOM ALLT HAR VARIT-PROMPTEN, OCH TYST PÅ KVARTERSNIVÅ
                (#252, Josef 15/11: "den täcker för mycket av skärmen. och är
                ivägen när man kanske letar efter restaurangen"): förklarings-
                raden under rubriken är borta, knapparna sitter i samma rad, och
                från zoomen där kvarterets platsskyltar tänds visas den inte alls
                (utils/emptyPrompt). Valen är desamma som förut: 🔥/kategori/källa
                → Visa alla (och veckan om den har något), tom dag → Visa veckan,
                tom vecka → Tipsa. */}
            {nearbyIsEmpty && emptyPromptAllowedAt(mapZoom) && (
                <div className="fixed inset-x-0 bottom-[228px] z-[1150] flex justify-center px-4 pointer-events-none">
                    <div className="pointer-events-auto flex max-w-full items-center gap-2 rounded-full bg-white/95 backdrop-blur-md shadow-xl border border-white/50 pl-3 pr-1.5 py-1.5 text-sm animate-in fade-in duration-300">
                        <span aria-hidden className="inline-flex">{popularOnly ? <Flamma ink="pa-vitt" /> : julOnly ? <Gran ink="pa-vitt" /> : mapCategories.size > 0 ? <EventSymbol emoji={EVENT_CATEGORIES[[...mapCategories][0]].emoji} category={[...mapCategories][0]} /> : canOfferWeek ? <CalendarDays size={16} strokeWidth={2.2} className="text-[#006AA7]" /> : <MapPinOff size={16} strokeWidth={2.2} className="text-slate-400" />}</span>
                        {/* 🔥-läget först: siffran är noll för att FILTRET smalnat
                            bort allt — svaret är då "släpp filtret", inte "zooma
                            ut" (samma ribba överallt är ägarbeslut 10/9). Har
                            veckan något med filtret kvar erbjuds den först
                            (Josef 10/9). */}
                        <span className="min-w-0 truncate font-bold text-slate-700">
                            {filterActive ? filterPhrase : 'Inget'} här {promptDayLabel}
                            {canOfferWeek && <span className="font-semibold text-slate-500"> · {areaCounts?.week} i veckan</span>}
                        </span>
                        {canOfferWeek && (
                            <button
                                type="button"
                                onClick={() => handleDayRangeChange(0, 7)}
                                className="shrink-0 px-3 py-1.5 rounded-full bg-[#006AA7] text-white text-xs font-bold hover:bg-[#00589a] transition-colors"
                            >
                                Visa veckan
                            </button>
                        )}
                        {filterActive ? (
                            <button
                                type="button"
                                onClick={handleClearFilters}
                                className={canOfferWeek
                                    ? 'shrink-0 px-3 py-1.5 rounded-full bg-white border border-slate-300 text-slate-700 text-xs font-bold hover:border-[#006AA7]/40 hover:text-[#006AA7] transition-colors'
                                    : 'shrink-0 px-3 py-1.5 rounded-full bg-[#006AA7] text-white text-xs font-bold hover:bg-[#00589a] transition-colors'}
                            >
                                Visa alla
                            </button>
                        ) : !canOfferWeek && (
                            <button
                                type="button"
                                onClick={startTipHere}
                                className="shrink-0 px-3 py-1.5 rounded-full bg-green-600 text-white text-xs font-bold hover:bg-green-500 transition-colors"
                            >
                                <Lightbulb size={14} strokeWidth={2.4} aria-hidden className="inline -mt-0.5 mr-1" />Tipsa
                            </button>
                        )}
                    </div>
                </div>
            )}

            {/* Allt har redan varit: perioden HAR event men varenda ett har
                passerat (se nearbyAllPast). Kartan står då full av dämpade
                brickor och ser lika död ut som en tom karta. Samma plats och
                mått som tom-prompten ovan; de kan aldrig visas samtidigt (den
                ena kräver noll, den andra fler än noll).
                EN RAD, EN KNAPP (Josef 30/9: "skriv inte på mycket info ...
                det räcker med bara visa imorgon"): förklaringstexten och
                "Hitta på något ⚡" är borttagna - hela raden tar en till
                nästa dag. */}
            {nearbyAllPast && (
                <div className="fixed inset-x-0 bottom-[228px] z-[1150] flex justify-center px-4 pointer-events-none">
                    <button
                        type="button"
                        onClick={() => handleTourDayStep(1)}
                        className="pointer-events-auto flex items-center gap-2 rounded-full bg-white/95 backdrop-blur-md shadow-xl border border-white/50 pl-3 pr-4 py-2 text-sm hover:bg-white active:scale-[0.98] transition animate-in fade-in duration-300"
                    >
                        <Hourglass size={16} strokeWidth={2.2} aria-hidden className="shrink-0 text-[#006AA7]" />
                        <span className="font-bold text-slate-700">Allt {promptDayLabel} har varit</span>
                        <span className="text-slate-300" aria-hidden>·</span>
                        <span className="font-black text-[#006AA7]">
                            Visa {getDayLabel(dayOffset + 1, dayRangeDays).toLowerCase()} →
                        </span>
                    </button>
                </div>
            )}

            {/* Nytt sedan sist: hälsar återkommande besökare med hur många nya
                event som dykt upp i vyn sedan förra besöket (se showNewSince —
                lägst prioritet i samma botten-slot som prompterna ovan, de kan
                aldrig visas samtidigt). Ren hälsning, ingen åtgärdsprompt: ett
                tryck VAR SOM HELST på den - eller på kartan (onMapClick) -
                tystar den för resten av besöket (Josef 29/9; förut bara ✕). */}
            {/* Veckans populära (Josef 30/9, se showPopularWeek): en rad -
                "🔥 Visa alla N populära event i veckan →" - som byter till
                veckovy med 🔥 på. ✕ eller ett kartklick stänger. */}
            {showPopularWeek && (
                <div className="fixed inset-x-0 bottom-[228px] z-[1150] flex justify-center px-4 pointer-events-none">
                    <div className="pointer-events-auto flex items-center gap-1 rounded-full bg-white/95 backdrop-blur-md shadow-xl border border-white/50 pl-1 pr-1 py-1 animate-in fade-in slide-in-from-bottom-2 duration-300">
                        <button
                            type="button"
                            onClick={handleShowPopularWeek}
                            className="flex items-center gap-2 rounded-full pl-3 pr-3 py-1.5 text-sm hover:bg-orange-50 active:scale-[0.98] transition"
                        >
                            <Flamma ink="pa-vitt" size="1.25em" />
                            {/* Samma vandrande text som "Se alla N event på
                                kartan" i stadssidornas navbar, i eldens färger
                                (.fire-sweep, som 🔥-chippet) - Josef 30/9. */}
                            <span className="font-black fire-sweep fire-sweep-on-light">
                                Visa alla {popularWeek.shown} populära event i veckan
                            </span>
                            <span aria-hidden className="font-black text-[#E8590C]">→</span>
                        </button>
                        <button
                            type="button"
                            onClick={() => setPopularWeekDismissed(true)}
                            aria-label="Stäng"
                            className="shrink-0 p-2 rounded-full text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors"
                        >
                            <X className="w-4 h-4" />
                        </button>
                    </div>
                </div>
            )}

            {/* Zoom-bannern (Josef 30/9, se showZoomIn): efter "Visa alla
                populära" - en rad som zoomar in centralt över staden så
                titlarna syns under markörerna. Samma form som populära-
                bannern och samma vandrande text, i kartans blå (.map-portal
                som navbarens länk - Josef 30/9: "den kan vara blå, fast med
                samma effekt"). */}
            {showZoomIn && zoomCity && (
                <div className="fixed inset-x-0 bottom-[228px] z-[1150] flex justify-center px-4 pointer-events-none">
                    <div className="pointer-events-auto flex items-center gap-1 rounded-full bg-white/95 backdrop-blur-md shadow-xl border border-white/50 pl-1 pr-1 py-1 animate-in fade-in slide-in-from-bottom-2 duration-300">
                        <button
                            type="button"
                            onClick={handleZoomIn}
                            className="flex items-center gap-2 rounded-full pl-3 pr-3 py-1.5 text-sm hover:bg-sky-50 active:scale-[0.98] transition"
                        >
                            <ZoomIn size={18} strokeWidth={2.2} aria-hidden className="shrink-0 text-[#006AA7]" />
                            <span className="font-black map-portal map-portal-on-light">
                                Zooma in över {zoomCity.name}
                            </span>
                            <span aria-hidden className="font-black text-[#006AA7]">→</span>
                        </button>
                        <button
                            type="button"
                            onClick={() => setZoomInDismissed(true)}
                            aria-label="Stäng"
                            className="shrink-0 p-2 rounded-full text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors"
                        >
                            <X className="w-4 h-4" />
                        </button>
                    </div>
                </div>
            )}

            {showNewSince && !showNotisBanner && !showPopularWeek && !showZoomIn && (
                <div className="fixed inset-x-0 bottom-[228px] z-[1150] flex justify-center px-4 pointer-events-none">
                    <button
                        type="button"
                        onClick={() => setNewSinceDismissed(true)}
                        aria-label={`${newSinceCount} nya event här sedan ditt senaste besök - tryck för att stänga`}
                        className="pointer-events-auto flex items-center gap-3 rounded-2xl bg-white/95 backdrop-blur-md shadow-xl border border-white/50 px-4 py-3 max-w-md text-left hover:bg-white active:scale-[0.99] transition"
                    >
                        <span aria-hidden className="shrink-0 inline-flex items-center justify-center w-10 h-10 rounded-full bg-[#006AA7] text-[#FECC02]"><PartyPopper size={22} strokeWidth={2.2} /></span>
                        <span className="min-w-0 block">
                            <span className="block text-sm font-bold text-slate-800">
                                {newSinceCount} nya event här sedan ditt senaste besök.
                            </span>
                            <span className="block text-xs text-slate-500">
                                Tillagda efter att du var här sist — bläddra bland
                                dagarna så hittar du dem.
                            </span>
                        </span>
                        <span aria-hidden className="shrink-0 p-2 -m-1 rounded-full text-slate-400">
                            <X className="w-4 h-4" />
                        </span>
                    </button>
                </div>
            )}

            {/* PLATSVALET (#375): en bricka snurrar in i kartans mitt och
                rutan under den bär Välj här och Avbryt - samma för plusset,
                djuplänken (?skapa / ?onska från stadssidorna, där platsen
                väljs FÖRST) och formulärets "Ändra plats"-varv. Förr hade de
                var sitt utseende: plusknappen som föll till mitten och blev
                en bock (Gårdsby Hantverkshus 15/9: "Lyckas inte lägga till
                evenemang!?") och en nål i de två andra. Kartan är fri att
                panorera under tiden; under "Ändra plats" väntar formuläret
                orört. */}
            {creationMode === 'placing' && (
                <PlacePicker
                    tone={createKind === 'wish' ? 'wish' : 'event'}
                    title={createKind === 'wish'
                        ? 'Var önskar du att det hände något?'
                        : deepPlacing ? 'Var vill du att din aktivitet ska äga rum?' : 'Var händer det?'}
                    onConfirm={() => { setDeepPlacing(false); openCreateFormHere(); }}
                    onCancel={() => { setDeepPlacing(false); resetCreateFlow(); }}
                />
            )}
            {skyltNal && creationMode === 'idle' && (
                <PlacePicker
                    tone="skylt"
                    symbol={<ValdSymbol flyttar={skyltNal.hantera ? skyltNal.skyltId : null} namn={skyltNal.namn} />}
                    forslag={skyltNal.hantera ? null : <StalleForslag />}
                    title={skyltNal.hus ? 'Var ska ditt hus stå?' : skyltNal.hantera ? 'Var ska skylten stå nu?' : 'Var ska din skylt stå?'}
                    onConfirm={valjSkyltNal}
                    onCancel={() => {
                        // Avbryter man flytten av en skylt man har (#466) går man tillbaka till Min skylt.
                        if (skyltNal.hantera) window.location.href = skyltHanteraHref(skyltNal.skyltId);
                        else setSkyltNal(null);
                    }}
                />
            )}
            {creationMode === 'editing' && repicking && (
                <PlacePicker
                    tone={createKind === 'wish' ? 'wish' : 'event'}
                    title="Var ska det ligga?"
                    onConfirm={() => { if (mapCenterRef.current) setPickedLocation(mapCenterRef.current); setRepicking(false); }}
                    onCancel={() => setRepicking(false)}
                />
            )}

            {/* Önske-kortet: klick på en önske-bricka på kartan. Litet kort med
                titel/kategori/önskare + "Skapa det här eventet" (förifyller
                skapa-modalen och kvitterar önskan när eventet skapats). */}
            {selectedWish && (
                <div className="fixed inset-x-0 bottom-24 z-[1150] flex justify-center px-4 pointer-events-none">
                    <div className="pointer-events-auto w-full max-w-sm rounded-2xl bg-white/95 backdrop-blur-md shadow-2xl border border-violet-200 p-4 flex flex-col gap-2">
                        <div className="flex items-start justify-between gap-2">
                            <span className="inline-flex items-center gap-1 rounded-full bg-violet-100 text-violet-700 text-[11px] font-black px-2 py-0.5"><EventSymbol emoji="✨" ink="text" /> Önskemål</span>
                            <button
                                type="button"
                                onClick={() => setSelectedWish(null)}
                                aria-label="Stäng"
                                className="w-7 h-7 -mt-1 -mr-1 rounded-full text-slate-400 hover:bg-slate-100 hover:text-slate-600 flex items-center justify-center transition-colors"
                            >
                                <X size={15} />
                            </button>
                        </div>
                        <h3 className="text-lg font-bold text-slate-800 leading-snug">{selectedWish.title}</h3>
                        <p className="text-xs text-slate-500">
                            <EventSymbol emoji={(EVENT_CATEGORIES[selectedWish.category] ?? EVENT_CATEGORIES.other).emoji} category={selectedWish.category} />{' '}
                            {(EVENT_CATEGORIES[selectedWish.category] ?? EVENT_CATEGORIES.other).label}
                            {' · '}Önskat av {selectedWish.hostName}
                        </p>
                        {selectedWish.description && (
                            <p className="text-sm text-slate-600 whitespace-pre-line">{selectedWish.description}</p>
                        )}
                        <button
                            type="button"
                            onClick={() => startFulfillWish(selectedWish)}
                            className="mt-1 w-full px-4 py-2.5 rounded-full bg-violet-600 text-white font-bold hover:bg-violet-500 transition-colors"
                        >
                            Skapa det här eventet
                        </button>
                        {user?.uid === selectedWish.uid && (
                            <button
                                type="button"
                                onClick={() => handleDeleteWish(selectedWish.id)}
                                className="self-center text-xs font-semibold text-slate-400 hover:text-red-500 transition-colors"
                            >
                                Ta bort min önskan
                            </button>
                        )}
                    </div>
                </div>
            )}

            {/* Vän-inbjudan (?van=) - efter välkomstrutan, och undan medan
                inloggningen är öppen (den hör till samma flöde). */}
            {vanInbjudan && !welcomeOpen && !authModal.open && (
                <FriendInviteCard
                    name={vanInbjudan.name}
                    photoURL={vanInbjudan.photoURL}
                    busy={vanBusy}
                    onAccept={handleVanAccept}
                    onDismiss={clearVanInbjudan}
                />
            )}

            {/* Inloggning/registrering — utan att lämna kartan */}
            <AuthModal
                open={authModal.open}
                reason={authModal.reason}
                onClose={() => setAuthModal({ open: false })}
                onOpenAbout={() => { setAuthModal({ open: false }); setWelcomeOpen(true); }}
                startCity={{ name: chosenStart?.name ?? null, onChange: () => { setAuthModal({ open: false }); setStartPicker({ withCategories: false }); } }}
            />

            {/* Spridningsmodalen efter skapat event: dela → boost, två steg
                mitt på skärmen (ersätter 13/9-toasten som var för trång). */}
            <PostCreateNudge
                event={postCreateNudge}
                onClose={() => setPostCreateNudge(null)}
            />

            {/* Onboarding — auto-öppnas vid sidladdning för UTLOGGADE (gaten
                ligger vid welcomeAutoShownRef ovan); inloggade slipper den.
                Om VADKUL-raden i profilpanelen (inloggad) och länken i
                inloggningsrutan (utloggad) öppnar den igen — den flytande
                info-knappen är riven 15/9. */}
            {welcomeOpen && (
                <WelcomeOverlay
                    onCreateAccount={() => {
                        // Kontoskaparen först - väljaren kommer efter
                        // registreringen (kontohydreringen frågar).
                        setStartPicker(null);
                        startPickerAskedRef.current = false;
                        setWelcomeDone(true);
                        openLogin('Skapa ett gratis konto — spara event och skapa egna');
                    }}
                    todayEventCount={todayEventCount}
                    weekEventCount={weekEventCount}
                    onClose={(toMap) => {
                        setWelcomeOpen(false);
                        // Steg 2: startstaden, en gång per enhet. Inloggade
                        // frågas via kontohydreringen i stället. Klick bredvid
                        // rutan (toMap) = rakt till kartan där man är, ingen
                        // fråga (Josef 8/10 kväll) - den kommer nästa besök.
                        if (!toMap && !user && !readStartPickerDone() && !startPickerAskedRef.current) {
                            startPickerAskedRef.current = true;
                            setStartPicker({ withCategories: true, fromWelcome: true });
                        } else {
                            setWelcomeDone(true);
                            // Rakt till kartan "där man är" (ingen vald stad):
                            // nu, inte vid sidladdningen, kommer platsfrågan.
                            if (!readChosenCity()) askLocation();
                        }
                    }}
                    underCard={!!selectedEvent}
                    startCity={startPickerDone ? { name: chosenStart?.name ?? null, onChange: () => setStartPicker({ withCategories: false, fromWelcome: true }) } : undefined}
                    // Samma villkor som onClose ovan: då följer väljaren på
                    // "Utforska kartan" och duken ska stå kvar emellan.
                    pickerFollows={!user && !startPickerDone && !startPickerAskedRef.current}
                />
            )}

            {startPicker && (
                <StartCityPicker
                    current={chosenStart}
                    answered={startPickerDone}
                    fromWelcome={startPicker.fromWelcome}
                    withCategories={startPicker.withCategories}
                    initialCategories={favoriteCategories}
                    initialPopular={popularOnly}
                    onDone={handleStartPickerDone}
                    onSkip={handleStartPickerSkip}
                    onPickHere={() => askLocation(true)}
                    onDismiss={() => {
                        setStartPicker(null);
                        setWelcomeDone(true);
                        // Krysset i onboardingen = till kartan där man är.
                        if (startPicker.withCategories && !readChosenCity()) askLocation();
                    }}
                />
            )}

            {/* (Den flytande info-knappen nere till höger, 31/8–15/9, är RIVEN:
                🔥 i botten-dockan äger hörnet. Om VADKUL nås via profilpanelen
                och inloggningsrutan.) */}

            {/* 3. Dra-och-släpp (Tinder-style) kort längst ner */}
            <EventCard
                events={visibleEvents}
                onSelectOrganizer={handleSelectOrganizer}
                // Arrangörsläget säger redan antalet (bannern + väljaren) och
                // Alla-knappen står där tom-rutan hamnade (Josef 30/9).
                hideEmptyHint={!!mapOrganizer}
                dayCount={dayEventCount}
                eventsLoaded={eventsLoaded}
                eventsSettled={eventsSettledForView}
                selectedEvent={selectedEvent}
                onSelectEvent={selectEventSmooth}
                groupChoice={groupChoiceFresh}
                onPickFromGroup={handlePickFromGroup}
                // Pilen visas när det ÖPPNA eventet hör till gruppen man kom
                // ifrån — inte när man bläddrat bort (då pekar den ingenstans),
                // och inte medan listan redan visas.
                onBackToGroup={!groupChoice && groupReturn && groupReturn.length > 1
                    && !!selectedEvent && groupReturn.some(ev => ev.id === selectedEvent.id)
                    ? handleBackToGroup
                    : undefined}
                backToGroupCount={groupReturn?.length ?? 0}
                // Nästa/svepet som landar på en multiplats öppnar väljarlistan
                // — samma atomiska grupp+rep-väg som kartans multibrick-klick.
                onSelectGroup={handleSelectGroup}
                onSaveEvent={handleSaveEvent}
                onDiscardEvent={handleDiscardEvent}
                discardedEventIds={discardedEventIds}
                savedEventIds={savedEventIds}
                userPos={userPos}
                onUnsaveEvent={handleUnsaveEvent}
                onCardExpandedChange={setCardExpanded}
                onNavigate={() => setNavSelectNonce(n => n + 1)}
                onZoomToSelected={() => setZoomToEventTrigger(t => t + 1)}
                onZoomOut={() => setZoomOutTrigger(t => t + 1)}
                dayOffset={dayOffset}
                // Det kartan FAKTISKT visar (veckan faller till en dag utzoomad)
                // — samma tal som toppplattans etikett och Nästa-knappens
                // "nästa dag"-text, så de aldrig går isär.
                dayRangeDays={mapOrganizer ? organizerDays : effectiveRangeDays}
                onDayRangeChange={handleDayRangeChange}
                // Nästa-bläddringen håller sig till det man ser (Josef 2/9):
                // i bild-vakten, nästa dag med event i bild, och dagsteget
                // (dagväljarens pilhandler → landningspulsen tystas lika).
                inView={inTourView}
                favoriteCategories={favoriteCategories}
                nextDayOffset={nextTourDayOffset}
                onDayStep={handleCardDayStep}
                // Dagpillen ovanför det uppdragna kortet (#440).
                dayPicker={cardDayPicker}
                onRequireLogin={() => openLogin('Logga in för att chatta')}
                currentUserUid={user?.uid}
                onDeleteOwnEvent={handleDeleteOwnEvent}
                privateInviteCodes={privateInviteCodes}
                onEditOwnEvent={handleEditOwnEvent}
                onBoostOwnEvent={handleBoostOwnEvent}
                starredEventIds={starredEventIds}
                canPlaceStar={starsAvailable > 0}
                onPlaceStar={handlePlaceStar}
                fullOpenNonce={fullOpenNonce}
                viewEvents={listViewEvents}
                // Kommer/Intresserad-footern (6/10, spår 3) + Bjud med +
                // inbjudningsbannern (?inb=1).
                myRsvp={selectedEvent
                    ? (goingEventIds.has(selectedEvent.id) ? 'going'
                        : interestedEventIds.has(selectedEvent.id) ? 'interested' : null)
                    : null}
                onSetRsvp={handleSetRsvp}
                // Utfällningen i listan under kortet (#430): svaren delar
                // sidans set med kortets svarsrad, utfällningen räknas som
                // visning och Karta centrerar eventet.
                rsvpGoingIds={goingEventIds}
                rsvpInterestedIds={interestedEventIds}
                onListExpand={handleListExpand}
                onListShowOnMap={handleListShowOnMap}
                onInviteFriend={handleInviteFriend}
                cardInvite={cardInvite}
                onDismissInvite={() => setCardInvite(null)}
                // Fler från samma arrangör + stadssidelänken (kortsökets term
                // följer med som ?q=) — ägarbeslut 6/10.
                organizerRow={cardOrganizerRow}
                cityLink={{ href: cityLink.href, label: cityLink.label }}
                // Sök/filter-ikonen i knappraden lyser när kartfiltret är på
                // (7/10) — arrangörsfiltret räknas inte (egen banner).
                cardFilterOn={popularOnly || julOnly || mapCategories.size > 0 || mapSource !== null}
                // Kategorival som valt bort det ÖPPNA eventet → kortet växlar
                // till listvyn (11/10, Josef: "då ska vi ju komma till listan
                // ... som faktiskt har det man söker på").
                // Kyrkan, PRO och Korpen räknas inte som bortfiltrerade bara
                // för att de inte är ikryssade (#240): en markör man öppnat
                // inzoomat ska visa sitt kort, även om man sedan zoomar ut.
                selectedFilteredOut={!!selectedEvent && !matchesInzoomFilter(selectedEvent)}
                // Sökarket (7/10 kväll): filterknappen uppe till höger öppnar
                // kortet med bara sök + chips; stängs när ett event väljs.
                searchSheet={searchSheetOpen}
                searchFocusNonce={searchFocusNonce}
                onCloseSearchSheet={() => setSearchSheetOpen(false)}
                // GAMLA SÖKET I KORTSÖKET (11/10): termen speglas hit så
                // kartan filtreras medan man skriver (searchFilteredEvents,
                // alla dagar + hela landet), och stadsträffarna visas överst
                // i listan - klick flyger dit som i gamla sökpanelen.
                onSearchChange={setSearchQuery}
                // ...och tillbaka (#349): sökningen lever kvar när arket
                // stängs och släpps av brickan under plattan - då töms
                // kortets fält också, så fältet och kartan aldrig går isär.
                searchQuery={searchQuery}
                cityHits={cityHits}
                onPickCity={handlePickSearchCity}
                // 🔥-chippet kopplar listan till Populärt-fliken (7/10 kväll) -
                // inte under en kategorisökning, som ersätter 🔥 (20/10).
                popularFilterOn={popularOnly && !categorySearch}
                // Söket räknar "nära" härifrån (20-21/10) och håller sig
                // till närområdet plus kartans ruta (#447).
                listOrigin={listOrigin}
                listBounds={settledMapBounds}
                searchFilterNote={searchFilterNote}
                activeFilters={cardActiveFilters}
                onRemoveFilter={handleRemoveCardFilter}
                // Listans botten zoomar ut kartan (8/10) - inte under
                // golvet där "runtomkring" blir halva landet.
                onListZoomOut={listCanZoomOut ? handleListZoomOut : undefined}
                // ← ☰ på en träff ur sökarket öppnar arket igen (8/10).
                onOpenSearchSheet={openSearchSheet}
                // Kategorichipsen i kortet (6/10, ersätter Lista-ikonen):
                // SAMMA filter och siffror som sökpanelen — ett val smalnar
                // listan i kortet och kartan bakom, och persisteras som
                // vanligt (utils/mapFilter + users.mapFilter).
                filterChips={
                    <CategoryChipRow
                        tone="light"
                        wheel={false}
                        counts={categoryChipCounts}
                        selected={mapCategories}
                        onToggle={handleToggleMapCategory}
                        sourceCounts={sourceChipCounts}
                        selectedSource={mapSource}
                        onSelectSource={handleSelectMapSource}
                        popular={popularAvailable || popularOnly ? { on: popularOnly, count: popularChipCount, onToggle: handleTogglePopular } : undefined}
                        // 🎄 Jul direkt till höger om 🔥 (#272) - bara i säsong.
                        jul={julAvailable || julOnly ? { on: julOnly, count: julChipCount, onToggle: handleToggleJul } : undefined}
                        // Det öppna eventets kategori står först efter de
                        // valda, markerad men inte vald (7/10 sent).
                        highlight={selectedEvent ? (selectedEvent.category && selectedEvent.category in EVENT_CATEGORIES ? selectedEvent.category : 'other') : null}
                    />
                }
            />

        </main>
    );
}
