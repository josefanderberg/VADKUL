'use client';

import EventSymbol from '../ui/EventSymbol';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { Tags, Globe, Plus, Video, Target, Crosshair, Lock, Users, Flag, Map as MapIcon } from 'lucide-react';
import { EventWish, isVadkulHostedEvent, LinkEvent } from '../../types';
import { EVENT_CATEGORIES } from '../../utils/categories';
import { isValidLatLng, WEEK_VIEW_MIN_ZOOM, zoomForSpan, sameCityView, LABEL_TITLE_MIN_ZOOM } from '../../utils/mapUtils';
import { shouldShowOnMap, showOnMapOffset, type ShowOnMapRequest } from '../../utils/listExpand';
import { parsePlatsParam, readStartCity } from '../../utils/startCity';
import { isTicketmasterEvent } from '../../utils/ticketmasterEvent';
import { compareRevealRank, isFavoriteEvent } from '../../utils/favoriteCategories';
import { GOLD_BADGE_STAR_SVG, groupStarTier, starSvgHtml, STAR_TIER_TEXT, type StarTier } from '../../utils/starTier';
import { nextFront, overlapClusters, type OverlapPoint } from '../../utils/overlapCycle';
import { zoomOutStepsToReveal } from '../../utils/viewportTour';
import { isEventFeatured } from '../../services/linkEventService';
import toast from 'react-hot-toast';
// Nöjesfälts-kartan (enda basstilen) + klot-hjälparen. Voyager-URL:en är
// kvar som reservväg om nöjesfälts-transformen inte går att hämta.
import {
    BOOTSTRAP_STYLE, STREETS_STYLE_URL,
    THEMEPARK_LAND_COLOR, fetchAndTransformThemeParkStyle,
    applyProjection,
} from './v2MapBaseStyles';
// Kartan lutar sig nära inpå (#286): kurvan lutning-per-zoom bor i kontraktet.
import { pitchForZoom } from '../../utils/cameraTilt';
// Brick-utseendet: emoji-/färguppslag + canvas-bakningen av GL-brickbilderna.
import {
    BRICKA_CENTER_ABOVE_COORD, BRICKA_DARK_BG, GL_ICON_SIZE_STOPS, GL_ICON_SIZE_TOP, WISH_DOT_HEX,
    BRICKA_BODY_ALPHA, brickaBaseId, brickaBodyHex, eventEmoji, groupIsPast, groupKeyOf, groupStartsWithinHour, isEventPast,
    makeBrickaImageData, selectedMarkerColors, setBrickaSymbolStyle, setPinSymbol, sourceGradientCss, zoomStopsExpr, SELECTED_MARKER_SCALE,
    BRICKA_DPR, BRICKA_IMG_S, PHOTO_BRICKA_SCALE, brickaSatAt, brickaTopAboveCoordPx, interpolateZoomStops, type BrickaPhoto,
} from './v2MapBricka';
import type { BrickaSymbolStyle } from '../../utils/brickaSymbolStyle';
import {
    LABEL_BADGE_BOX, LABEL_BODY_BOX, LABEL_SAT_BOXES, LABEL_CAT_PLACEMENT, LABEL_SLOT_OFFSET_PX, LABEL_SLOT_SIZE_PX,
    LABEL_TEXT_SIZE_STOPS, eventLabels, labelFeaturesFrom, labelTimeWithInfo, titleTextField,
    obstacleIconSizeExpr, selectedTitleAnchorOffsetsBySide, obstacleIcon, titleAnchorOffsets,
    wishLabels, badgeObstacleIconSizeExpr, plainTitleAnchorOffsets,
    CHIP_FREE_IMAGE, CHIP_NONE_IMAGE, CHIP_TIME_BG, CHIP_TIME_INK, CHIP_FREE_BG, CHIP_FREE_INK, chipTimeImageId,
    labelHitSize, labelPlacementsFor, pickLabelHit, type LabelHitCandidate,
    obstacleBoxAt, SELECTED_OBSTACLE_ICON_SIZE, PHOTO_ANCHOR_PROP, stickyPhotoAnchors, type LabelBox, type PhotoAnchorCandidate,
    labelMaxWidthExpr,
} from './v2MapLabel';
import { syncSelectedPinInfo } from './v2MapSelectedInfo';
import { BRICK_HIT_RADIUS_PX, pickBrickHit, type BrickHitCandidate } from './v2MapBrickHit';
import { keepsPeek } from './v2MapHoverPeek';
import { sameSpotPagerOrder, sameSpotPagerStep, soleUpcomingEvent } from './sameSpotPager';
import { SELECTED_FIT_SIDE_PX, SELECTED_FIT_TOP_PX, selectedPinNudge } from './v2MapSelectedFit';
import { CHIP_PIXEL_RATIO, makeChipImageData } from './v2MapChipImage';
import { PHOTO_CAROUSEL_SATS, photosAtZoom, bestBrickPhoto, brickPhoto, brickPhotoHiVersion, brickPhotoPreview, brickPhotoReady, brickPhotoTag, brickPhotoUrl, dueCarousel, inViewForHi, onBrickPhotoHiLoaded, onBrickPhotoLoaded, photoCarouselFrames, requestBrickPhotoHi, soonPhotoEvent, soonPhotoEvents } from './v2MapBrickPhoto';
import { DAY_PICKS_MAX, pickDayOpenIds, type OpenOnDay } from './v2MapDayPicks';
import { PHOTO_CAROUSEL_MAX, applyPhotoMerge, parsePhotoMergeKey, photoMergeClusters, photoMergeKeyOf, photoMergeRank, type PhotoMergeCandidate } from './v2MapPhotoMerge';
import { titleSide, TITLE_SIDE_PROP } from '@vadkul/kontrakt';
import { attachEventClouds, type EventClouds } from './v2MapClouds';
import { useCloudCover } from '../../hooks/useCloudCover';
import { SNOW_LAYER_ID, snowOpacity } from '../../utils/mapSnow';
import { attachHotGlitter, type HotGlitter } from './v2MapGlitter';
import { useHotToday } from '../../hooks/useHotToday';
import { hotGlitterTargets } from '../../utils/hotToday';
import { attachPoiSignImages } from './v2MapPoiSignImages';
import { createPoiSignPopup, type PoiSignPopup } from './v2MapPoiSignPopup';
import { attachPoiSignUndantag } from './v2MapPoiSignUndantag';
import { attachLoggskyltar } from './v2MapLoggskyltar';
import { prickRadie, prickRing } from '@vadkul/kontrakt';
import { attachSkyltVal, type SkyltVal } from './v2MapSkyltVal';
import type { PoiSignKey } from '@/utils/mapPoiSigns';
import {
    createSourceHealer, createTileRetrier, isFeatureIndexError, isRetryableTileFetch, type TileXYZ,
} from './v2MapEngineHeal';
import {
    pickSpreadRevealKeys, REVEAL_EDGE_INSET, REVEAL_SPREAD_CELL_PX,
} from '../../utils/revealSpread';
import { insideScreenFrame } from '../../utils/revealScreenFrame';
import {
    CLOUD_REVEAL_MAX, CLOUD_REVEAL_RADIUS_PX, pickCloudRevealKeys,
} from '../../utils/eventClouds';
import { CLOUD_HOLE_STEP_MS, planHoleSwap, sameHoleKeys } from '../../utils/cloudHoleSwap';
// Multi-event-listan (panelen som öppnas vid brickor med flera event).
import CitySignposts, { type SignpostCity } from './CitySignposts';

// Hover-bubblan över en bricka med flera event: hur högt ovanför geopunkten den
// hänger (brickans kropp sitter en bit ovanför punkten) och hur många olika
// emojis som får plats innan resten blir "+N".
// Luften mellan brickans topp och bubblan (#403): bubblan står ovanför
// brickans faktiska topp (brickaTopAboveCoordPx), även bildbrickans.
const HOVER_PEEK_GAP_PX = 6;
// Hur länge bubblan står kvar när pekaren lämnat brickan - tiden det tar att
// föra musen upp till den och klicka på en symbol (#403).
// 500 ms (var 350, #429 andra varvet): ett snett tag utanför korridoren på
// vägen upp ska inte hinna stänga bubblan.
const HOVER_PEEK_HIDE_MS = 500;
const HOVER_PEEK_MAX_EMOJI = 8;
// Pilen i Nästa-knappen på den valda multibrickan (#431) - lucides chevron.
const PIN_NEXT_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg>';

// Etiketternas minzoom: under den är etiketter brus (Sverige-vyn). SEDAN
// 7/10 kväll visas TITELN på alla etikett-zoomar när den får plats, med
// kategorin som reserv (tvålagers-tricket vid LABEL_LAYER_IDS) — z13-steget
// som lät titeln "ta över" är ersatt. LABEL_TITLE_MIN_ZOOM (13) används
// fortfarande av zoom-bannern och reveal-ransonen som "titlarna syns brett".
const LABEL_CAT_MIN_ZOOM = 9;
// TITLAR LÅNGT UTZOOMAT + FYRA PLATSER (#196, Josef 13/11: "Det ska alltid
// synas under några när man är långt bort ... sen kan vi även sätta titel åt
// vänster, höger och över"): titellagren har INGEN minzoom längre - de tända
// brickorna (molnhålet, sticky) får titel även i Sverige-vyn när den får
// plats. Titeln provar under brickan först, sedan höger, vänster och över
// och (#204) snett under/över - åtta lägen, LABEL_TITLE_PLACEMENTS i
// v2MapLabel (testad mot brickans mått). Kategorin är kvar som reserv från
// LABEL_CAT_MIN_ZOOM och står bara under brickan.
// SPÄRREN UNDER SPETSEN: titellagret bär en osynlig 2x2-ikon på samma plats
// som kategorireserven skulle stå. Står titeln till höger, vänster eller över
// ligger spärren ändå kvar under brickan, så kategorin för SAMMA bricka krockar
// och visas inte - samma regel som 7/10 ("kategori bara när titeln inte får
// plats"), nu när titeln kan flytta. Spärren tar en prick, inte en etikett.
// Geometrin (LABEL_SLOT_OFFSET_PX) bor i v2MapLabel.
const LABEL_SLOT_IMAGE = 'vadkul-label-slot';
// KROCKLAGREN (#204, Josef 13/11: "texten blir dåligt placerad om det är en
// öppen eventbricka nedanför, för det täcker ju texten. så placera på sidor
// eller över"): brickorna ritas med icon-ignore-placement och syns därför inte
// för textkollisionen. Två osynliga lager ur etikettspegeln (bara TÄNDA, ej
// passerade grupper) skriver in en ruta över varje tänd brickas kropp och, för
// grupper, över "+N"-pillen. De ligger ovanför titel- och kategorilagren i
// ritordningen och placeras därför FÖRE dem (MapLibre placerar uppifrån och
// ner) - titlarna viker undan till nästa fria läge. Den valda gruppens -top-
// lager ligger överst och placeras före krockytorna, så dess titel vinner
// fortfarande alltid (och ritas ovanpå allt). Rutornas mått: LABEL_BODY_BOX /
// LABEL_BADGE_BOX i v2MapLabel.
const LABEL_OBSTACLE_LAYER_ID = 'plain-events-label-obstacles';
const LABEL_OBSTACLE_BADGE_LAYER_ID = 'plain-events-label-obstacles-badge';
const LABEL_OBSTACLE_IMAGE = 'vadkul-label-obstacle';
const LABEL_OBSTACLE_BADGE_IMAGE = 'vadkul-label-obstacle-badge';
// Bildcirklarnas rutor (#383, LABEL_SAT_BOXES): ett lager per cirkel, filtrerat
// på featurens `sat` (antal cirklar).
const LABEL_OBSTACLE_SAT_LAYER_IDS = ['plain-events-label-obstacles-sat0', 'plain-events-label-obstacles-sat1'] as const;
const LABEL_OBSTACLE_SAT_IMAGES = ['vadkul-label-obstacle-sat0', 'vadkul-label-obstacle-sat1'] as const;

// ════════════════════════════════════════════════════════════════════════════
// V2Map — kartan är appens hjärta. Grov karta över filen:
//
//   1. Modul-konstanter: reveal-tuning + startvy.
//   2. Data-pipeline (memos): events → groups (per koordinat) → visibleGroups
//      (de få "speciella" DOM-brickorna) + plainData (allt annat som ETT
//      GPU-symbol-lager, "plain-events").
//   3. Reveal-systemet: GL-brickorna börjar dolda; vid start tänds de N närmast
//      användarens plats (om känd — annars bara nål-prickarna), sen "resa +
//      insug" (startRevealTravel) till de N närmast tappet.
//   4. Kart-init (effekt, körs en gång): MapLibre-instans, zoom-lägen
//      (brickor ↔ prickar), klick-hantering, bounds-rapportering.
//   5. Stil-/läges-effekter: basstilen, klot, kamera (recenter/zoom).
//   6. DOM-markör-synken: de speciella grupperna som riktiga DOM-element.
//   7. Render: kartcontainer + inline markör-CSS + overlays (multi-event-lista,
//      WebGL-fallback, funktions-väskan).
//
// Rena hjälpare bor i ./v2MapBaseStyles (kartstilar) och ./v2MapBricka
// (markörernas utseende) — den här filen äger allt som rör kart-INSTANSEN.
// ════════════════════════════════════════════════════════════════════════════

// En GL-markör-feature: punkt + vilken bakad bild + grupp-nyckel (för klick).
type PlainFeature = {
    type: 'Feature';
    geometry: { type: 'Point'; coordinates: [number, number] };
    // count = antal event i gruppen (>1 → "+N"-bricka i hörnet); 1 för enskilda.
    // color = kategorifärg (hex) för nål-pricken; mörk standard för stora källor.
    // sortKey = count + stor boost för den VALDA gruppen → den valda brickan
    // ritas ALLTID överst i GL-lagret (gäller både multi-event och enskilda).
    // past = ALLA event i gruppen har redan varit → brickan släcks helt och
    // gruppen visas som sin nål-prick (dämpad till 50 %).
    // dim = gruppen matchar INTE den emoji man klickat fram i emoji-raden under
    // stadsrutan → tonas ned och hamnar under de matchande i staplingen.
    // labelCat/labelTitle = etikettlagrens text (titeln när den får plats,
    // kategorin som reserv) — läses av spegelkällan 'plain-events-labels'.
    // big = bildbrickan (#383), PHOTO_BRICKA_SCALE gånger större: etikettlagren
    // och klickytan räknar med den. Följer icon (`:ph:` i id:t), så
    // samePlainFeatures behöver inte jämföra den separat.
    // sat = antal bildcirklar vid sidan av bildbrickan (#383, högst
    // BRICKA_SAT_MAX): krockrutorna och klickytan läser den. Följer också icon
    // (`:sat:` i id:t).
    properties: { icon: string; key: string; count: number; color: string; sortKey: number; past: boolean; dim: boolean; labelCat: string; labelTitle: string; labelTime: string; labelSoon: boolean; labelChip: string; labelFree: boolean; labelRest: string; labelPrice: string; big?: boolean; sat?: number };
};

// En cyklande multibrickas rotation: den EGNA cykel-bildens id + frames i tur-
// ordning. eventId = eventet bakom framen — klicket ska öppna det som VISAS.
// count = gruppens "+N"-siffra: den bakas in i varje frame-bild (konstant
// genom hela rotationen) så pumpens updateImage aldrig tappar badgen.
// photo = BILDKARUSELLEN (#392): högens öppna bild-event, en ram per event med
// bilden stort (frame.photo) och grannarna som cirklar (frame.sats, höger
// först). Den har en egen, långsam pump - symbolpumpen hoppar över den.
type CycleRotation = {
    icon: string;
    count: number;
    photo?: boolean;
    frames: { emoji: string; color?: string; saved?: boolean; gold?: boolean; pop?: boolean; fav?: boolean; tier?: StarTier; eventId: string; photo?: string; sats?: { eventId: string; photo: string; color?: string }[] }[];
};

// Den frame en cyklande multibricka visar JUST NU. frameIdx (pumpens
// skrivcache) är per BILD-id: ett nytt bild-id saknar post → index 0 = frame 0,
// exakt vad den nybakade bilden visar.
function shownCycleFrame(rot: CycleRotation | undefined, frameIdx: Map<string, number>): CycleRotation['frames'][number] | undefined {
    if (!rot || rot.frames.length === 0) return undefined;
    return rot.frames[(frameIdx.get(rot.icon) ?? 0) % rot.frames.length];
}

// Det event vars frame en cyklande multibricka visar JUST NU. Delas av
// GL-klicket och DOM-markör-synken så de aldrig pekar ut olika event än det
// som faktiskt syns.
function shownCycleEvent(rot: CycleRotation | undefined, frameIdx: Map<string, number>, group: LinkEvent[]): LinkEvent | undefined {
    const fr = shownCycleFrame(rot, frameIdx);
    return fr ? group.find(ev => ev.id === fr.eventId) : undefined;
}

// Info-posten en brick-bild bakas ur (argumenten till makeBrickaImageData).
// photo = miniatyrens adress när brickan visar eventets bild (#383).
// sats = bildcirklarna vid sidan (#383): högens nästa snart-event, bildadress +
// ramfärg, i ordningen vänster, höger (#399).
type BrickIconInfo = { emoji: string; color?: string; selected?: boolean; saved?: boolean; starred?: boolean; wish?: boolean; gold?: boolean; pop?: boolean; fav?: boolean; tier?: StarTier; count?: number; photo?: string; sats?: { photo: string; color?: string }[] };

// Baka en brickas bild ur dess info. BILDBRICKANS STORLEK (#383): bakas i
// PHOTO_BRICKA_SCALE gånger högre upplösning men läggs in med den vanliga
// pixeltätheten - då ritar MapLibre den så mycket större, skarp, med samma
// icon-size som de andra. Symbolen som står tills bilden laddat bakas
// likadant, så updateImage får samma mått. `photo` = det skarpaste som laddat
// (miniatyren, eller originalet för en bildbricka i bild, #426).
function bakeBrickIcon(info: BrickIconInfo, photo?: BrickaPhoto | null): { data: ImageData; pixelRatio: number } | null {
    const photoScaled = !!info.photo;
    // Bildcirklarna (#383) har redan laddat (urvalet kräver det); en bild
    // som ändå saknas lämnar bara cirkelns färg - måtten är desamma.
    const sats = info.sats?.map(sat => ({ img: brickPhoto(sat.photo, () => {}), color: sat.color }));
    const b = makeBrickaImageData(info.emoji, info.color, info.selected, info.saved, info.wish, info.starred, info.count ?? 0, info.gold, info.pop, info.fav, photoScaled ? BRICKA_DPR * PHOTO_BRICKA_SCALE : undefined, info.tier, photo, sats);
    return b && photoScaled ? { data: b.data, pixelRatio: BRICKA_DPR } : b;
}

// ── EN grupps brick-utseende ──────────────────────────────────────────────────
// Härleder representant, flaggor (sav/star/guld/pop), bild-id:n och ev. cykel-
// rotation för EN koordinatgrupp, och registrerar bilderna i `icons` (+
// rotationen i `rotations` när den skickas med). ENDA stället för den här
// logiken: plainData-memot bygger features/etiketter på svaret, och
// förbakningen av intilliggande dagar (prebakeEvents-effekten) använder bara
// icons-registreringen. Ändrar du representant-/flagg-/id-reglerna är det HÄR —
// glider memot och förbakningen isär bakas fel bilder i förväg (ofarligt men
// poänglöst: bytet får baka om som förr).
// Returnerar null när representanten saknar giltiga koordinater (gruppen ritas
// inte alls).
function deriveGroupBrick(
    group: LinkEvent[],
    key: string,
    nowMs: number,
    isSel: boolean,
    savedEventIds: ReadonlySet<string>,
    starredEventIds: ReadonlySet<string>,
    discardedEventIds: ReadonlySet<string>,
    highlightEmoji: string | null,
    icons: Map<string, BrickIconInfo>,
    rotations: Map<string, CycleRotation> | null,
    favoriteCategories: ReadonlySet<string> | null = null,
    // En annan dag än idag (#389): de 🔥-populära räknas som öppna (bild,
    // bildcirklar), se isOpenBrick i v2MapBrickPhoto. Sedan #393 en mängd: de
    // populära plus de bästa i kartans bild (v2MapDayPicks).
    popularOpen: OpenOnDay = false,
    // Bildbrickor bara från stadszoom (#411, photosAtZoom): false = inga
    // bilder i brickorna och inga omslag laddas - högen beter sig som före #383.
    photos = true,
): { rep: LinkEvent; emoji: string; color?: string; drawStar: boolean; badgeCount: number; finalIcon: string; photo: boolean; sats: string[] } | null {
    // Stjärn-gåvan ⭐: ett (ännu inte passerat) stjärnmärkt event blir
    // gruppens REPRESENTANT — dess emoji/färg visas på brickan, även i
    // multi-event-grupper. Passerad stjärna = förbrukad → vanlig rep.
    // Annars: första ÄNNU INTE passerade eventet — en grupp där några
    // (men inte alla) varit ska visa ett kommande event, inte ett gammalt.
    // Alla passerade → group[0] (brickan är ändå släckt via groupIsPast).
    const starredRep = group.find(e => starredEventIds.has(e.id) && !isEventPast(e, nowMs));
    // Boostat (featured) event får SAMMA guld-bricka med ⭐ som stjärn-
    // gåvan — betald framlyftning ska synas direkt på kartan, inte
    // först vid klick (DOM-markören med guldet ritas bara för det
    // VALDA eventet). Passerad boost = förbrukad, precis som stjärnan.
    const boostedRep = group.find(e => isEventFeatured(e) && !isEventPast(e, nowMs));
    // FRAMKLICKAD SORT VINNER REPRESENTANTEN (Josef 10/8). Har man
    // klickat 🎪 i emoji-raden ska varje bricka som HAR en 🎪 visa den —
    // annars "dök vissa inte upp": en multibricka cyklar mellan sina
    // emojis, så en ensam 🎪 bland fyra 🎸 syntes bara en femtedel av
    // tiden och gruppen såg ut att sakna sorten helt. Vinner även över
    // stjärnan: valet är tillfälligt (klicka igen så är den tillbaka),
    // och gruppen läses fortfarande som stjärnmärkt — guldet och ⭐-
    // badgen sitter på gruppen (drawStar), inte på representanten.
    const pickedRep = highlightEmoji == null ? undefined : group.find(
        e => !isEventPast(e, nowMs) && eventEmoji(e) === highlightEmoji && isValidLatLng(e.lat, e.lng),
    );
    // MULTIBRICKANS BILD (#383, Josef 8/12 kväll: "på multievent funkar det
    // inte än"): har högen ett event som pågår eller börjar snart, med laddad
    // bild, blir DET brickans ansikte och symbolbläddringen stängs av (nedan;
    // har högen fler bild-event bläddrar den i stället långsamt mellan
    // bilderna, #392) - annars visade en hög med flera kategorier aldrig
    // bilden. Stjärna, boost och framklickad sort går före. Inte för den
    // valda (DOM-markören).
    const soonAll = photos && group.length > 1 && !isSel
        ? soonPhotoEvents(group, nowMs, brickPhotoReady, e => discardedEventIds.has(e.id) || isEventPast(e, nowMs), popularOpen).slice(0, PHOTO_CAROUSEL_MAX)
        : [];
    const soonRep = soonAll[0];
    const rep = pickedRep ?? starredRep ?? boostedRep ?? soonRep ?? group.find(e => !isEventPast(e, nowMs)) ?? group[0];
    if (!isValidLatLng(rep.lat, rep.lng)) return null;
    const emoji = eventEmoji(rep);
    // Stor källa (PRO/Svenska kyrkan) → ingen färg (mörk standard);
    // övriga → sin kategori-färg. Samma helper som DOM-brickan, så GL- och
    // DOM-färgen aldrig glider isär.
    const color = brickaBodyHex(rep) ?? undefined;
    // Vald bricka (isSel) → vit ram. ALLA gillade (framtida) event → vit kropp,
    // oavsett om de är valda — så de FÖRBLIR vita när man bläddrar vidare. Övriga
    // (reveal-brickorna) = normal look.
    const drawSel = isSel;
    // "Ännu inte passerat" = samma isEventPast som dämpningen (start + 1 h,
    // kl 20 för event utan klockslag) — inte en rå 1 h-cutoff som släppte
    // heldagsevent redan kl 01.
    const drawSav = group.some(e => savedEventIds.has(e.id) && !isEventPast(e, nowMs));
    // Stjärnmärkt ELLER boostad (ej passerad) → guld-bricka med ⭐-badge.
    // (Guldet gäller gruppen: cyklingen stängs av nedan så brickan står
    // still på det stjärnmärkta/boostade eventet, samma beslut som för
    // stjärnan.)
    const drawStar = starredRep != null || boostedRep != null;
    // Ticketmaster-grupp (minst ett ej passerat TM-event) → samma GULD-
    // kropp som boost/stjärna (ägarbeslut 1/9: "ska se ut som boost-
    // eventen") men UTAN ⭐-badge — stjärnan förblir boostens kvitto.
    // Ingen sortKey-/staplingslyftning: TM-event trängs inte före
    // andra i en multi-grupp och blir inte representant. STICKY-
    // lyftningen är däremot PÅ sedan 31/8 (se sticky-effekten) — utan
    // den syntes guldkroppen bara när reveal-systemet råkade tända
    // just den brickan.
    const drawGold = drawStar || group.some(e => isTicketmasterEvent(e) && !isEventPast(e, nowMs));
    // 🔥 Populär (pipeline-flaggan) → något tjockare vit kant (Josef
    // 10/9) så de sticker ut även med filtret AV. Guld/vald/sparad
    // vinner ram-striden i bakningen — pop ändrar bara default-kanten.
    const drawPop = group.some(e => e.pop && !isEventPast(e, nowMs));
    // FAVORITKATEGORI (#271, ägarbeslut 22/11): gruppen har minst ett ej
    // passerat event i en kategori man valde i introt → tydligt tjockare
    // ram i samma ljusare nyans. Följer GRUPPEN (som pop) så ramen inte
    // byter tjocklek när emoji-cykeln byter frame. Flaggan bärs i ikon-
    // registret även för guld/sparad (som behåller sina kanter) - reveal-
    // urvalet läser den därifrån.
    const drawFav = !!favoriteCategories && favoriteCategories.size > 0
        && group.some(e => isFavoriteEvent(e, favoriteCategories) && !isEventPast(e, nowMs));
    // SILVERSTJÄRNAN (#365, ägarbeslut 8/12, Josef: "göra så event kan få
    // silver stjärnor. om någon klickat på anmäl"; bronsen för visningar
    // revs samma dag): silver om något av gruppens event som inte har varit
    // har det, som en liten ritad stjärna vid brickans vänstra axel. Följer GRUPPEN
    // (som pop/fav) så den inte blinkar när emoji-cykeln byter frame.
    // Guldstjärnan (boost/stjärngåva) går före - då ritas ingen nivå. Bara
    // ett kvitto: ingen sortKey-, staplings- eller reveal-lyftning.
    const drawTier = drawStar ? undefined : groupStarTier(group, e => !isEventPast(e, nowMs));
    const tierTag = drawTier ? ':sil' : '';
    // brickaBaseId bär ikonstilen i id:t (#367): `bricka@linje:<färg>:<emoji>`
    // med de egna ikonerna, `bricka:<färg>:<emoji>` i emoji-stilen.
    const baseIcon = brickaBaseId(emoji, color);
    // count i bild-id:t: "+N"-siffran bakas IN i bilden (se v2MapBricka),
    // så två grupper med samma emoji men olika antal får OLIKA bilder —
    // och ett ändrat antal ger ett nytt id (gamla bilden återanvänds
    // aldrig med fel siffra).
    const badgeCount = group.length > 1 ? group.length : 0;
    const iconId = `${baseIcon}${drawSel ? ':sel' : ''}${drawSav ? ':sav' : ''}${drawStar ? ':star' : drawGold ? ':tm' : ''}${drawPop ? ':pop' : ''}${drawFav ? ':fav' : ''}${tierTag}${badgeCount ? `:c${badgeCount}` : ''}`;
    if (!icons.has(iconId)) icons.set(iconId, { emoji, color, selected: drawSel, saved: drawSav, starred: drawStar, gold: drawGold, pop: drawPop, fav: drawFav, tier: drawTier, count: badgeCount });
    // Bygg gruppens rotation (ej för den valda — den sköts av DOM-synken).
    // Blir den ≥2 frames pekar brickan på gruppens EGEN cykel-bild i
    // stället för rep-ikonen.
    let finalIcon = iconId;
    // Stjärnmärkta grupper cyklar INTE — det stjärnmärkta eventet ÄR
    // det som visas (beslutet för multi-event-brickor), så emoji-
    // växlingen stängs av så länge stjärnan lyser. Samma sak när en sort
    // är framklickad (pickedRep): brickan ska STÅ STILL på den sorten,
    // annars hade den cyklat bort från det man just bad om att få se.
    if (group.length > 1 && !drawSel && !drawStar && !pickedRep && rep !== soonRep) {
        // EN frame per KATEGORI (Josef 26/8): fem musikevent i högen ska
        // inte ge fem varv i bildspelet — de räknas som en. Nyckeln är
        // kategori + brickfärg (färgen skiljer opt-in-källorna, som
        // saknar färg, från vanliga kategorier med samma LLM-kategori).
        // Custom-emojis inom samma kategori kollapsar till första
        // eventets utseende — det är kategorin som är bildspelets steg.
        const seenCat = new Set<string>();
        const frames: CycleRotation['frames'] = [];
        const frameIds: string[] = [];
        for (const ev of group) {
            if (discardedEventIds.has(ev.id)) continue;
            // Passerade event deltar INTE i emoji-växlingen: har 2 av 3
            // i gruppen redan varit ska brickan stå still på det som
            // återstår (frames < 2 → ingen rotation alls). minuteTick i
            // deps håller filtret i takt med klockan under sessionen.
            if (isEventPast(ev, nowMs)) continue;
            const em = eventEmoji(ev);
            const col = brickaBodyHex(ev) ?? undefined;
            const catKey = `${ev.category && ev.category in EVENT_CATEGORIES ? ev.category : 'other'}|${col ?? ''}`;
            if (seenCat.has(catKey)) continue;
            seenCat.add(catKey);
            // drawGold följer med varje frame: en TM-grupp cyklar vidare
            // (till skillnad från stjärnmärkta) men får inte blinka
            // mellan guld och kategori-färg när pumpen byter pixlar.
            // drawPop följer gruppen (som guldet): kanten ska inte
            // blinka av/på när cykeln byter frame.
            // drawTier följer också gruppen: silverstjärnan står kvar
            // genom hela bildspelet.
            frames.push({ emoji: em, color: col, saved: drawSav, gold: drawGold, pop: drawPop, fav: drawFav, tier: drawTier, eventId: ev.id });
            frameIds.push(`${brickaBaseId(em, col)}${drawSav ? ':sav' : ''}${drawGold ? ':tm' : ''}${drawPop ? ':pop' : ''}${drawFav ? ':fav' : ''}${tierTag}`);
        }
        if (frames.length > 1) {
            // Gruppnyckeln i bild-id:t → aldrig delat mellan grupper.
            // (Identiska rotationer delade förr EN bild och bytte i
            // perfekt synk — nu ska EN bricka i taget byta, staggrat.)
            // Antalet ingår också: ändras gruppens count (nytt/borttaget
            // event) ska ett NYTT bild-id bakas — den inbakade siffran
            // kan inte uppdateras i en befintlig bild.
            const cycleId = `cycle:${key}:c${badgeCount}:${frameIds.join('|')}`;
            // Registrera cykel-bilden med frame 0 som utgångsutseende så
            // syncPlainLayer bakar + addImage:ar den som alla andra.
            if (!icons.has(cycleId)) icons.set(cycleId, { emoji: frames[0].emoji, color: frames[0].color, saved: frames[0].saved, gold: frames[0].gold, pop: frames[0].pop, fav: frames[0].fav, tier: frames[0].tier, count: badgeCount });
            if (rotations) rotations.set(key, { icon: cycleId, count: badgeCount, frames });
            finalIcon = cycleId;
        }
    }
    // BILDEN I BRICKAN (#383, ägarbeslut 8/12): pågår eller börjar inom 2 h
    // → omslagets miniatyr i stället för symbolen (urvalet i v2MapBrickPhoto).
    // Inte för den valda (DOM-markören ovanpå har egen bild, #377) och inte
    // för cyklande multibrickor (pumpen byter pixlarna frame för frame). Eget
    // id med omslagets sha1: bakeSingleIcon ritar symbolen tills bilden
    // laddat och byter sedan på plats. minuteTick räknar om plainData, så
    // brickan får symbolen tillbaka när eventet har varit.
    // Bildbrickan är också STÖRRE (PHOTO_BRICKA_SCALE, Josef 8/12: "bilderna
    // är för små"), så brickan byter först när bilden HAR laddat: tills dess
    // (och för gott om den inte går att ladda - värd utan CORS, 404) står den
    // vanliga brickan kvar. brickPhotoReady startar laddningen, och V2Map
    // räknar om plainData när en bild landat (onBrickPhotoLoaded).
    let photoShown = false;
    if (photos && finalIcon === iconId && !drawSel) {
        const photo = brickPhotoUrl(rep, nowMs, popularOpen);
        if (photo && brickPhotoReady(photo)) {
            const photoId = `${iconId}:ph:${brickPhotoTag(photo)}`;
            if (!icons.has(photoId)) icons.set(photoId, { ...icons.get(iconId)!, photo });
            finalIcon = photoId;
            photoShown = true;
        }
    }
    // BILDCIRKLARNA VID SIDAN (#383, Josef 8/12 kväll: "då blir bläddringen
    // för snabb och man ser inte alltid. kan du inte göra en av dem till en
    // cirkel med bilden i. så att den syns på någon av sidorna"): har högen
    // fler snart-event med laddad bild bakas grannarna (högst BRICKA_SAT_MAX)
    // in som runda bilder vid sidan, med en lina ner till spetsen.
    // OCH HÖGEN BLÄDDRAR LÅNGSAMT (#392, Josef samma kväll: "varför bläddrar
    // inte multieventet automatiskt. alltså de som har bilder. så att den går
    // sakta och byts"): en karusell med en ram per event. CIRKLARNA ÄR BORTA
    // sedan #410 (PHOTO_CAROUSEL_SATS = 0): en bild i taget i brickan, texten
    // för den som visas under. Tidigare: stort i mitten,
    // nästa till vänster, föregående till höger sedan #399 (photoCarouselFrames,
    // brickaSatCenter). Sedan #399 kan högen också samla bildbrickor från
    // flera platser som ligger på varandra (mergedGroups i komponenten). Egen
    // långsam pump (PHOTO_CYCLE_STEP_MS), inte symbolpumpens halvsekund som
    // fällde bläddringen i cc8adac5. Bild-id:t är gruppens eget (key ingår)
    // och bär flaggorna (iconId) plus varje rams omslag, färg och symbol, så
    // ändrade ramar alltid ger en nybakad bild.
    let satIds: string[] = [];
    if (photoShown && rep === soonRep && soonAll.length > 1) {
        const frames: CycleRotation['frames'] = photoCarouselFrames(soonAll.length, PHOTO_CAROUSEL_SATS).map(({ main, sats }) => {
            const ev = soonAll[main];
            return {
                emoji: eventEmoji(ev), color: brickaBodyHex(ev) ?? undefined,
                saved: drawSav, gold: drawGold, pop: drawPop, fav: drawFav, tier: drawTier,
                eventId: ev.id, photo: brickPhotoUrl(ev, nowMs, popularOpen)!,
                sats: sats.map(i => ({ eventId: soonAll[i].id, photo: brickPhotoUrl(soonAll[i], nowMs, popularOpen)!, color: brickaBodyHex(soonAll[i]) ?? undefined })),
            };
        });
        const cycleId = `cycle:${key}:${iconId}:ph:${frames.map(f => `${brickPhotoTag(f.photo!)}${f.color ?? ''}${f.emoji}`).join('|')}`;
        if (!icons.has(cycleId)) icons.set(cycleId, { ...icons.get(iconId)!, photo: frames[0].photo, sats: frames[0].sats!.map(s => ({ photo: s.photo, color: s.color })) });
        if (rotations) rotations.set(key, { icon: cycleId, count: badgeCount, photo: true, frames });
        finalIcon = cycleId;
        satIds = frames[0].sats!.map(s => s.eventId);
    }
    return { rep, emoji, color, drawStar, badgeCount, finalIcon, photo: photoShown, sats: satIds };
}

// Opacity-faktor för "har varit"-grupper: 0.5 när properties.past är satt,
// annars 1. Används i zoom-lägets prick-uttryck (alla prickar synliga, passerade
// dämpade).
const PAST_DIM_EXPR: maplibregl.ExpressionSpecification =
    ['case', ['boolean', ['get', 'past'], false], 0.5, 1];
// "Har varit"-grupper visas inte längre som (dämpade) brickor — brickan (och
// "+N"-badgen) släcks HELT och gruppen står kvar som sin nål-prick, dämpad till
// 50 %. Uttrycken delas av lager-skapandet (syncPlainLayer) och återställningen
// efter zoom (hideNeedleDotsWhenRendered) så vilo-looken aldrig glider isär.
// GL-brickornas icon-size vid stads-/gatuzoom (GL_ICON_SIZE_TOP) bor i
// v2MapBricka — badge-bakningen kompenserar mot värdet. Delas här av lager-
// definitionen och DOM-markörens offsetberäkning: klick zoomar alltid in (se
// zoomInOnFirstEventClick), så det är vid detta värde GL och DOM sammanfaller.
// Etikettlagren (texten under brickorna): bottenlagret ritas UNDER brick-lagret
// (en etikett får aldrig skymma en bricka), topplagret bär bara den VALDA
// gruppens etikett (sortKey ≥ 1e6) ovanpå. Alla synlighetsväxlar går över båda.
// TITEL FÖRE KATEGORI NÄR DEN FÅR PLATS (ägarbeslut 7/10 kväll, Josef: "vi
// skippar kategori om titel får plats ... titel går före allt då. om det inte
// konkurrerar med en annan titel och blir kategori pga av det" — ersätter
// zoom-steget labelCat→labelTitle vid z13): TRE etikettlager ur samma källa.
// Titellagret ligger ÖVER kategorilagret, och MapLibre placerar symboler
// UPPIFRÅN OCH NER (PauseablePlacement börjar på order.length-1) — titlarna
// tar plats först, och kategorietiketten för SAMMA markör krockar med sin
// egen titel (samma ankare/offset) och visas därför BARA när titeln inte
// fick plats; får ingen av dem plats visas inget. -top är den valda gruppens
// lager (alltid överst, placeras först av alla → titeln vinner alltid där).
const LABEL_LAYER_IDS = ['plain-events-labels', 'plain-events-labels-titles', 'plain-events-labels-top'] as const;
// Allt som slås av/på med etiketterna: utan synliga etiketter (zoom-gesten,
// etikett-toggeln) ska krockytorna inte heller tränga undan baskartans ortsnamn.
// Lägg chipbilden i kartan om den saknas (#383). Bilderna försvinner vid
// stilbyte, därför frågas kartan varje gång. Tidschipen läggs in av
// etikettsynken INNAN texten som pekar på dem skrivs till källan.
function ensureChipImage(map: maplibregl.Map, id: string, text: string, bg: string, ink: string): void {
    if (map.hasImage(id)) return;
    const data = makeChipImageData(text, bg, ink);
    if (!data) return;
    try { map.addImage(id, data, { pixelRatio: CHIP_PIXEL_RATIO }); } catch { /* finns redan */ }
}
const LABEL_TOGGLE_LAYER_IDS = [...LABEL_LAYER_IDS, LABEL_OBSTACLE_LAYER_ID, LABEL_OBSTACLE_BADGE_LAYER_ID, ...LABEL_OBSTACLE_SAT_LAYER_IDS] as const;
// ── Z-växlingen för överlappande brickor ──────────────────────────────────────
// Grannbrickor (egna grupper >11 m isär) som täcker varandra på skärmen turas
// om att ligga överst. Mekaniken är en SPEGELKÄLLA: brickan som "har ordet"
// ritas EN gång till i ett lager ovanpå brick-lagret - huvudlagrets
// symbol-sort-key rörs aldrig (en layout-ändring där = om-layout av hela
// lagret varje tick). Spegeln pekar på samma bakade ikonbilder, så emoji-
// cykling och "+N"-badge följer med gratis. Geometrin/turordningen bor i
// utils/overlapCycle (testad).
const FRONT_SOURCE_ID = 'plain-events-front';
const FRONT_LAYER_ID = 'plain-events-front';
// Ankarpunkter närmare än så här (px) räknas som "på varandra" - ungefär en
// brickbredd (~38 px kropp) med lite marginal inåt.
const OVERLAP_RADIUS_PX = 30;
// Ett byte per tick (staggrat som emojicyklingen, aldrig två samtidigt) -
// lugnare takt än emojins 500 ms: ett z-byte är ett större visuellt hopp.
const Z_CYCLE_STEP_MS = 1600;
// Den framroterade brickan tonas in/ut via feature-state 'zop'.
const Z_FADE_MS = 220;
// Brickor strax utanför bild får vara med i högarna (halvt synliga i kanten).
const Z_VIEW_MARGIN_PX = 40;
const IS_PAST_EXPR: maplibregl.ExpressionSpecification =
    ['boolean', ['get', 'past'], false];
const REVEAL_STATE_EXPR: maplibregl.ExpressionSpecification =
    ['coalesce', ['feature-state', 'reveal'], 0];
// Hur mycket en bricka som INTE hör till den framklickade emojin tonas ned.
// Inte 0: man ska fortfarande se ATT det ligger annat i staden — de ska bara
// backa undan så den valda sorten kan läsas av på en gång.
const DIMMED_BRICKA_OPACITY = 0.16;
const DIM_FACTOR_EXPR: maplibregl.ExpressionSpecification =
    ['case', ['boolean', ['get', 'dim'], false], DIMMED_BRICKA_OPACITY, 1];
// Bricka + "+N"-badge: följer reveal-state, men ALDRIG för passerade grupper.
// Nedtoningen multipliceras ovanpå — en släckt bricka förblir släckt, en tänd
// men bortvald hamnar på DIMMED_BRICKA_OPACITY.
const BRICKA_OPACITY_EXPR: maplibregl.ExpressionSpecification =
    ['case', IS_PAST_EXPR, 0, ['*', REVEAL_STATE_EXPR, DIM_FACTOR_EXPR]];
// Nål-pricken i vila: passerade grupper ALLTID prick (50 %), övriga bara när
// brickan är släckt (1 − reveal).
const DOT_REST_OPACITY_EXPR: maplibregl.ExpressionSpecification =
    ['case', IS_PAST_EXPR, 0.5, ['-', 1, REVEAL_STATE_EXPR]];
const DOT_REST_STROKE_OPACITY_EXPR: maplibregl.ExpressionSpecification =
    ['case', IS_PAST_EXPR, 0.45, ['*', 0.9, ['-', 1, REVEAL_STATE_EXPR]]];

// Är två feature-listor IDENTISKA till innehållet? plainData byggs om vid varje
// events-uppdatering (nya arrayer), men cards-/descriptions-mergarna och pollen
// ändrar inget som GL-lagret ritar (position/emoji/färg/count kommer allihop
// från destinations-fälten) → deras pushar är rena no-ops till innehållet.
// Utan denna koll dödade de den pågående våg-streamen och tvingade fram en
// monolitisk full setData — DET var väntan under "Ritar ut eventen…" innan
// första pricken syntes. Billig: ~längd × 7 jämförelser.
function samePlainFeatures(a: PlainFeature[], b: PlainFeature[]): boolean {
    if (a === b) return true;
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) {
        const pa = a[i].properties, pb = b[i].properties;
        if (pa.key !== pb.key || pa.icon !== pb.icon || pa.count !== pb.count ||
            pa.color !== pb.color || pa.sortKey !== pb.sortKey || pa.past !== pb.past ||
            pa.dim !== pb.dim ||
            // Etiketterna ingår i jämförelsen: en ändring som BARA byter etikett
            // (t.ex. ny representant vid stjärnmärkning) får inte skippas som
            // "identisk push" — då blir spegelkällans text stale.
            pa.labelCat !== pb.labelCat || pa.labelTitle !== pb.labelTitle ||
            pa.labelTime !== pb.labelTime || pa.labelSoon !== pb.labelSoon) return false;
        const ca = a[i].geometry.coordinates, cb = b[i].geometry.coordinates;
        if (ca[0] !== cb[0] || ca[1] !== cb[1]) return false;
    }
    return true;
}

// ── "Skrapa fram"-markörer: tunbara konstanter ────────────────────────────────
// Vid laddning tänds SEEDET DIREKT: de REVEAL_SEED_COUNT brickorna närmast
// SKÄRMENS MITT (Josef 26/8 — de 50 ska stå öppna utan klick). Panorerar man
// själv följer urvalet med till nya mitten ("man flyttar sig för att flytta
// den" — se mitt-följningen i init-effekten). Ett TRYCK tänder de
// urvalet kring trycket (pickRevealKeys) och sätter ett ankare som
// vinner över mitt-följningen tills nästa användar-gest; ett drag INOM de
// tända brickornas ram flyttar ankaret direkt med fingret. Vid ett nytt tryck
// BYTS urvalet ut med en kugghjuls-effekt (se nedan). Ingen
// queryRenderedFeatures (den var det tunga som laggade): vi räknar avståndet
// själva (O(antal), kvadrerat + cos-lat-skalad longitud) och sätter
// feature-state direkt via nyckeln (promoteId 'key'). Aldrig fler än
// ~N synliga samtidigt = ingen lagg.
const REVEAL_SEED_COUNT = 50;         // KANDIDAT-taket: de N närmaste punkten (seed OCH tap)
// ── ZOOM-RANSONEN + POPULÄRA FÖRST (ägarbeslut 7/10 kväll, Josef: "inte
// öppnar alla brickor över där man är. utan vi tar de som är mest populära.
// så får man zooma in för att fler av dem ska visas. tills man zoomat in mera
// så att fler kan visa titel eller kategori. så öppnas eventkorten") ───────
// Hur många av kandidaterna som faktiskt TÄNDS beror på zoomen: vid stads-
// landningen (TOUR_ZOOM 10) bara REVEAL_MIN_COUNT, linjärt upp till alla 50
// vid LABEL_TITLE_MIN_ZOOM (13, där titlarna börjar under markörerna) — där
// "öppnas eventkorten" helt. URVALET rankas populära först (pop-flaggan/guld,
// närmast först inom varje skikt) — pickRevealKeys. Sticky-brickorna (TM/
// egna/gillade/stjärnor/boostar) lyser alltid, som förr.
// (Detta ERSÄTTER 31/8-regeln "alla de 50 närmast mittpunkten ska visas".)
// SPRIDNINGEN UTZOOMAT (#200, Josef 13/11: "närmast mitten när det blir i ett
// visst utzoom. så att det inte blir en klunga i göteborg bättre med
// spridning ... eller någon skön uppdelning"): under REVEAL_SPREAD_MAX_ZOOM
// väljs de tända utspritt över vyn (utils/revealSpread: en ruta i taget,
// närmast mitten först, populärast inom rutan) i stället för populära först
// bland de 50 närmaste - som klumpade ihop allt i den tätaste trakten. 31/8:s
// spridningstak revs med "det gör inget om de är i en hög", men det var före
// ransonen; inzoomat (≥ 12) gäller det fortfarande.
const REVEAL_MIN_COUNT = 12;          // tända vid stadszoom (populärast först)
const REVEAL_RAMP_START_ZOOM = 10.5;  // under/vid denna: bara REVEAL_MIN_COUNT
const REVEAL_SPREAD_MAX_ZOOM = 12;    // under denna: urvalet sprids över vyn (#200)
const revealAllowance = (zoom: number): number => {
    if (zoom >= LABEL_TITLE_MIN_ZOOM) return REVEAL_SEED_COUNT;
    if (zoom <= REVEAL_RAMP_START_ZOOM) return REVEAL_MIN_COUNT;
    const t = (zoom - REVEAL_RAMP_START_ZOOM) / (LABEL_TITLE_MIN_ZOOM - REVEAL_RAMP_START_ZOOM);
    return Math.round(REVEAL_MIN_COUNT + (REVEAL_SEED_COUNT - REVEAL_MIN_COUNT) * t);
};
// Övergång mellan två klickpunkter = en PARALLELL MIGRATION: de N brickorna "flyttar"
// sig mot klicket var och en i sin egen takt (olika hastigheter). Några skjuter fram
// och syns vid destinationen nästan direkt, andra släpar — jämn spridning längs vägen,
// alla landar till slut på de N närmast klicket. (Tidigare modeller: rigid marsch /
// bro som tänjdes ut + kollapsade — bägge kändes som "grova hopp"/"två varv".)
// RESA + INSUG: vid ett klick åker FÖRST en enda bricka mot punkten (RESA), sedan dras
// destinationens event in mot punkten en-och-en (INSUG). RESANS tid skalar LINJÄRT med
// hur långt man klickar på skärmen — kort hopp tar den MINDRE av de två tiderna, hopp
// över hela skärmen den STÖRRE (ordningen spelar ingen roll, koden tar min/max).
// OBS: vid 50/50 är resan nästan momentan — höj värdena för att se brickan "åka".
const REVEAL_STREAM_MS = 50;        // restid (ms) för KORT hopp (samma trakt) — lägre = snabbare
const REVEAL_STREAM_MS_MAX = 50;    // restid (ms) för LÅNGT hopp (hela skärmen) — högre = långsammare
// Antal samtidigt TÄNDA reveal-markörer ska normalt ligga ≤ seed (50) / ≤ N-kring-tap
// (50). Fler än så = något läcker (strandade brickor o.dyl.) → console.warn så man
// ser direkt att det behöver korrigeras. (Logg + ev. varning via reportRevealCount.)
// Molnhålet (#195) lägger bara till de CLOUD_REVEAL_MAX (10 sedan #309) närmaste ovanpå seedet.
const REVEAL_VISIBLE_WARN = 80;
// Molnhålet flyttas där man klickar eller HÅLLER (#309): så länge (ms) ska
// fingret eller musknappen ligga still innan hålet flyttas dit, och så långt
// (px) får den glida utan att det räknas som en dragning av kartan.
const CLOUD_HOLE_HOLD_MS = 350;
const CLOUD_HOLE_HOLD_SLOP_PX = 8;
// På datorn flyttas hålet också när musen STANNAR över kartan så här länge
// (ms) - men aldrig medan den rör sig (#309).
const CLOUD_HOLE_DWELL_MS = 250;

// ── Streamad utritning av eventmarkörerna ────────────────────────────────────
// Den INITIALA påfyllnaden (källan tom → tusentals features) portioneras i
// VÅGOR så prickarna dyker upp pö om pö direkt när datan landat, i stället för
// i en enda smäll flera sekunder senare (ikonbakning + tiling + symbollayout
// för allt på en gång). Ingen extra nätverkstrafik — datan är redan hämtad;
// bara UTRITNINGEN portioneras. Två saker gör vågorna FAKTISKT synliga (första
// försöket — fast timer + full setData per steg — var det inte: workern hann
// inte tila varje generation på steg-tiden, MapLibre slog ihop köade setData
// och mellanstegen renderades aldrig → fortfarande "allt på en gång"):
//   1. Event-driven takt: nästa våg skickas först när källan BEKRÄFTAT att
//      förra vågen är inne (sourcedata/isSourceLoaded) + en kort paus.
//   2. updateData({add})-diffar: bara de NYA featurena överförs per våg — inte
//      hela den ackumulerade mängden igen som setData gör.
// Första vågen är liten (något ska synas DIREKT — få ikoner att baka, lite att
// tila); sedan dubblas vågstorleken upp till taket så helheten ändå går snabbt.
// Små ändringar (dagbyte, cards-merge, poll) pushas som en enda setData som förr.
const STREAM_MIN_GROWTH = 300;      // färre NYA features än så → ingen stream, en setData
const STREAM_PREV_MAX = 25;         // fler än så i källan redan → ingen stream (bara initialen)
const STREAM_CHUNK_START = 50;      // första vågen (liten → första prickarna syns direkt)
const STREAM_CHUNK_MAX = 400;       // vågtak (dubblas dit: 50, 100, 200, 400, 400…)
const STREAM_STEP_MS = 80;          // paus efter att förra vågen bekräftats inne
const STREAM_WAVE_TIMEOUT_MS = 800; // säkerhetsnät: skicka nästa våg ändå om signalen uteblir

// ── WebGL-livräddare ──────────────────────────────────────────────────────────
// Efter en WebGL-kontextförlust (eller mitt i teardown) är map.style borta och
// BÅDE getLayer() och isStyleLoaded() KASTAR — rAF-loopar och effekter som
// pollar kartan ska då svara "inte redo", inte krascha React-trädet (sågs live:
// "Cannot read properties of null (reading 'getLayer')" efter 5h öppen flik).
const styleReady = (map: maplibregl.Map): boolean => {
    try { return !!map.isStyleLoaded(); } catch { return false; }
};
const layerExists = (map: maplibregl.Map, id: string): boolean => {
    try { return !!map.getLayer(id); } catch { return false; }
};

// Startvy: södra Sverige. Sedan 31/8 är det bara RESERVEN för det allra första
// besöket — vet vi var besökaren är (sparad stad från förra besöket, se
// utils/startCity, eller GPS-svaret som landar strax efter mount) öppnar kartan
// direkt över den staden i stället.
// Tunbart: sänk lat = mer söderut, höj lat = längre upp, höj lng = åt
// höger/öster. Flyttad norrut 24/8 och 30/8 (Josef: "den börjar för långt ner
// i sverige").
const START_CENTER: [number, number] = [15.26, 58.6]; // [lng, lat] — sänk lat = söderut
// Höjden reservvyn ligger på. Zoom-NIVÅN kan inte hårdkodas — samma zoom täcker
// helt olika många kilometer på mobil och desktop — så vi räknar fram den ur
// containerns mått (startZoomFor nedan). Breddmåttet styr normalt på desktop;
// höjdtaket hindrar att en smal mobilskärm hamnar ute i rymden för att den ska
// få plats med hela bredden.
// Måtten drogs ner ett snäpp 14/8 (600→460 km brett): kust till kust rymdes,
// men prickarna blev små och landet läste sig som en karta i stället för som
// ett fält av event. Nu ligger vi närmare — på desktop ~460 km brett och
// ~290 km högt.
const START_SPAN_W_M = 460_000;   // meter tvärs över skärmens BREDD
const START_SPAN_H_M = 850_000;   // meter över skärmens HÖJD (tak, annars ser mobilen hela landet)
const START_ZOOM_MIN = 4.2;       // kartans minZoom är 4 — gå inte under den
const START_ZOOM_MAX = 7.4;
// INTRO-KAMERAN ÄR BORTTAGEN (ägarbeslut 31/8 kväll, Josef: "vi ska direkt
// blicka över staden man är i — alltså inget intro, utan att det laddar över
// den staden där man är direkt istället"). Kartan öppnar i din stad och står
// still. Det som låg här — resan söder→norr (11–31/8), nedstigningen över egen
// plats (31/8), nål-tvånget, intro-glöden och de fetare intro-prickarna —
// finns i git-historiken. Bygg inte tillbaka något av det.
// Nål-prickens storlek:
// (#487, kontraktets prickar.ts: mindre på avstånd, samma i appen)
const DOT_RADIUS_EXPR = prickRadie() as maplibregl.ExpressionSpecification;
const DOT_RING_EXPR = prickRing() as maplibregl.ExpressionSpecification;
// Hur brett fältet ska vara efter första event-klicket: 10 mil tvärs över
// skärmen. Anges i meter i stället för som zoom-nivå eftersom samma zoom täcker
// helt olika många kilometer beroende på skärmbredd (zoom 11 ≈ 25 km på desktop
// men ≈ 8 km på mobil) — se zoomForSpan i utils/mapUtils.
const FIRST_CLICK_SPAN_M = 100_000;
// Ambient-zoomen bakom välkomstrutan: +AMBIENT_ZOOM_IN på AMBIENT_SLOW_MS, och
// när eventen ritats ut (minst AMBIENT_SLOW_MIN_MS in) rampar farten upp till
// AMBIENT_FAST_MS-takt. 10/9 (Josef): "det laggar lite i början, men man märker
// det inte på 120 000" — utritningen får den långsamma takten, resten den snabba.
const AMBIENT_ZOOM_IN = 0.7;
const AMBIENT_SLOW_MS = 120_000;
const AMBIENT_FAST_MS = 60_000;
const AMBIENT_SLOW_MIN_MS = 4_000;
const AMBIENT_RAMP_S = 2;

/**
 * Zoomen som ger startvyns "lagom avstånd" på just den här skärmen: kust till
 * kust på bredden, men aldrig så utzoomat att höjdtaket spricker. Max av de två
 * kraven = det som binder hårdast vinner (högre zoom = närmare).
 */
const startZoomFor = (widthPx: number, heightPx: number) => {
    const lat = START_CENTER[1];
    const z = Math.max(
        zoomForSpan(widthPx || 1280, lat, START_SPAN_W_M),
        zoomForSpan(heightPx || 800, lat, START_SPAN_H_M),
    );
    return Math.min(START_ZOOM_MAX, Math.max(START_ZOOM_MIN, z));
};

interface V2MapProps {
    events: LinkEvent[];
    selectedEvent: LinkEvent | null;
    /** DEN VALDA STÅR KVAR VID KARTKLICK (#431): eventet vars kort stängdes
     *  med ett klick på tom karta. Ritas som den valda markören (stor, med
     *  bild) men kameran rör sig inte för det. Bara när selectedEvent är null. */
    keptEvent?: LinkEvent | null;
    /** Nästa-knappen på den valda multibrickan (#431): nästa event i högen,
     *  i listans ordning. Sidan väljer det i kortet, eller byter bara den
     *  kvarhållna markören när kortet är stängt. */
    onStepGroup?: (next: LinkEvent) => void;
    onSelectEvent: (evt: LinkEvent | null) => void;
    /** KARTA I LISTANS UTFÄLLNING (#430): centrera eventet i den fria
     *  kartytan när det blivit valt - även inom dagbytets "stå still"-
     *  fönster. Ny nonce = ny begäran (utils/listExpand). */
    showOnMap?: ShowOnMapRequest | null;
    savedEventIds?: Set<string>;
    discardedEventIds?: Set<string>;
    /** FAVORITKATEGORIERNA (#271, introts kategorival): brickor med event i
     *  dem får tjockare ram och går före övriga i reveal-urvalet. Inget
     *  göms. Tom/utelämnad = dagens utseende. Håll referensen stabil. */
    favoriteCategories?: ReadonlySet<string>;
    /** EGNA IKONER (#367, standard sedan #371): brickans symbolstil. Kartan
     *  för den vidare till brickmodulen och bakar om brickorna när den
     *  ändras (testknappen i dev). Utelämnad = 'linje', de vita ikonerna. */
    symbolStyle?: BrickaSymbolStyle;
    cardExpanded?: boolean;
    /** Rapporterar kartans mitt + zoomnivå + synliga bounds efter varje rörelse
     *  (throttlat). Zoomen driver bl.a. upplåsningen av veckovyn i dagväljaren;
     *  bounds låter sidan svara på "syns det något i vyn just nu?" utan att
     *  gissa en radie ur zoomnivån. */
    onCenterChange?: (
        lat: number,
        lng: number,
        zoom?: number,
        bounds?: { west: number; south: number; east: number; north: number },
    ) => void;
    onMapDrag?: () => void;
    /** True så fort första event-svaret från databasen kommit. Default true
     *  (bakåtkompat). */
    eventsLoaded?: boolean;
    /** True först när ALLA aggregat-lager (destinations+cards+descriptions)
     *  landat. Mellan eventsLoaded och eventsSettled visar kartan en diskret
     *  "Laddar fler event…"-pill; därefter ligger pillen kvar ("Ritar ut
     *  eventen…") tills GL-symbolerna faktiskt målats på kartan. Default true
     *  (bakåtkompat). */
    eventsSettled?: boolean;
    /** Bumpas av zoom-knappen i Nästa-pillen → zooma IN på det valda eventet
     *  (vanliga val står still/zoomar inte; detta är den explicita inzoomningen). */
    zoomToEventTrigger?: number;
    /** Bumpas av zooma-ut-knappen i Nästa-pillen → zooma UT (samma center). */
    zoomOutTrigger?: number;
    /** NÄSTA ZOOMAR UT (7/10 sent): ny nonce → zooma ut kring SAMMA mitt
     *  precis så mycket att punkten hamnar i bild ovanför kortet.
     *  minSteps (listans utzoomning 8/10): zooma ut MINST så många nivåer
     *  även om punkten redan syns - "nästa zoomsteg". */
    zoomRevealTarget?: { lat: number; lng: number; nonce: number; minSteps?: number } | null;
    /** Bumpas av stadsrutans "Hela veckan"-klick i utzoomat läge (31/8) →
     *  zooma IN till veckotröskeln kring samma center; page.tsx växlar sedan
     *  till veckan när weekUnlocked kvitterat att zoomen är framme. */
    weekZoomInTrigger?: number;
    /** Bumpas vid dagbyte. Då väljer sidan eventet närmast kartans mitt OCH vi
     *  låter bli att flytta kameran till det — vyn ska stå still vid dagbyte. */
    daySwitchNonce?: number;
    /** Intilliggande perioders event (nästa/föregående dag eller vecka),
     *  framräknade av sidan med samma period-/kategorifilter som `events`.
     *  EN LISTA PER PERIOD — perioderna får ALDRIG slås ihop till en platt
     *  lista: grupperingen är per koordinat, och en scen med 5 event imorgon
     *  + 5 idag hade blivit en c10-grupp → fel count-badge/cykel-id:n bakade
     *  (hänt: c40-bilder som aldrig efterfrågas). Kartan bakar varje periods
     *  brick-bilder i förväg i idle-tid så ett dagsteg möter en varm
     *  bildcache och setData kan gå direkt (~0,2 s i stället för att första
     *  besöket bakar ~150 bilder efter klicket — Josef 13/9).
     *  null/tom = ingen förbakning. */
    prebakeEvents?: LinkEvent[][] | null;
    /** Bumpas vid intern kort-navigering (Nästa/Föregående/svep). Då står kameran
     *  kvar — vi panorerar/flyger INTE till eventet man bläddrar fram till. */
    navSelectNonce?: number;
    /** Skickar shop-flaggor uppåt så page.tsx kan gömma/visa knappar som inte
     *  bor i V2Map (t.ex. sol-knappen + fokus-knappen i EventCard, eller
     *  +-knappen i navbaren för att skapa event). Fyrar varje gång användaren
     *  togglar något relevant i shoppen. */
    onFeatureFlagsChange?: (flags: { createEvent: boolean; multiplayer: boolean }) => void;
    /** Triggas när användaren klickar på Multiplayer-badgen i shoppen och inte är
     *  inloggad — föräldern hanterar då navigation till /login så användaren kan
     *  registrera sig / skapa konto. */
    onActivateMultiplayer?: () => void;
    /** Fyrar när funktions-"väskan" (uppe till vänster) öppnas/stängs. Sidan
     *  använder det för att tillfälligt gömma poäng-brickan som annars ligger i
     *  samma vänsterkolumn och skulle krocka med utfällningen. */
    onFuncBagOpenChange?: (open: boolean) => void;
    /** Fyrar vid klick på en bricka med FLERA event: gruppen + det
     *  representativa eventet (brickans visade frame). Sidan visar gruppen som
     *  en väljarlista I EVENTKORTET (Josef 31/8 — ersätter multi-event-listan
     *  som svävade över kartan, V2MapGroupList) och väljer rep samtidigt —
     *  atomiskt, se handleSelectGroup i page.tsx. onSelectEvent(rep) kallas
     *  också som vanligt (samma värde). Är rep det enda i högen som inte har
     *  varit öppnar sidan dess kort direkt, utan listan (#505). */
    onSelectGroup?: (events: LinkEvent[], rep: LinkEvent) => void;
    /** Fyrar vid varje KLICK/tapp på själva kartan (bricka eller ej — men
     *  aldrig efter en dragning: MapLibre skickar ingen 'click' efter en
     *  pan). Sidan fäller ihop kategorikolumnen med den (Josef 31/8).
     *  (Dubbelklickets dag/vecka-växel är borttagen samma dag — dubbelklick
     *  zoomar nu in som på vanliga kartor, se doubleClickZoom i map-init.) */
    onMapClick?: () => void;
    /** Städerna vägskyltarna kan peka mot (bildspelets rutt). Skyltarna bor
     *  inuti kartan för att kunna ankras i marken — se CitySignposts. */
    signpostCities?: SignpostCity[];
    onPickSignpost?: (city: SignpostCity, index: number) => void;
    /** Göm vägskyltarna (bildspelet står still, utzoomat, öppna paneler). */
    signpostsHidden?: boolean;
    /** Emoji som klickats fram i emoji-raden under stadsrutan. Grupper som
     *  INTE innehåller ett (ej passerat) event med den emojin tonas ned och
     *  hamnar under de matchande i staplingen — så man ser direkt VAR i staden
     *  den sorten ligger. null = ingen framhävning, allt ritas normalt. */
    highlightEmoji?: string | null;
    /** Fyrar när användarens GPS-position blir känd/uppdateras (samma position
     *  som den blå plats-pricken). Sidan skickar den vidare till EventCard som
     *  visar avstånd till valt event. */
    onUserPosChange?: (pos: { lat: number; lng: number } | null) => void;
    /** Varje ökning = be webbläsaren om positionen (kan visa platsfrågan).
     *  Kartan frågar ALDRIG själv vid start (Josef 10/10) - sidan bumpar den
     *  när onboardingen slutar i "där jag är". 0 = aldrig bett. */
    locationAskNonce?: number;
    /** Aktiva event-ÖNSKNINGAR (eventWishes) — renderas som egna drömska,
     *  ALLTID synliga brickor (sticky force-reveal, samma mönster som
     *  userCreated-event). Blandas ALDRIG in i events/"Nästa"-poolen. */
    wishes?: EventWish[];
    /** Klick på en önske-bricka → önskan; klick på tom karta → null (stäng
     *  önske-kortet). Sidan renderar det lilla önske-kortet. */
    onSelectWish?: (wish: EventWish | null) => void;
    /** Är önske-kortet öppet just nu? Kartan behöver veta det av samma skäl som
     *  den får selectedEvent: ett klick som STÄNGER ett kort ska bara stänga,
     *  inte också flytta avslöjningen. */
    wishCardOpen?: boolean;
    /** Stjärn-gåvan ⭐: eventId:n som fått en stjärna (läses live ur eventStars).
     *  Stjärnmärkta event får guld-bricka, force-reveal (alltid tända, som
     *  userCreated) och blir representant i sin multi-event-grupp — tills
     *  eventet passerat (då gäller vanliga past-släckningen). */
    starredEventIds?: Set<string>;
    /** Fyrar EN gång när första prick-rundan är färdigmålad (symbolsPainted-
     *  latchen). Sidan släpper då linkEventService.releaseHeavyLayers() så
     *  cards/descriptions börjar hämtas — de ska inte konkurrera med tiles +
     *  prickar om bandbredden på smala nät. */
    onFirstPaint?: () => void;
    /** Speglar symbolsPainted-latchen (till skillnad från onFirstPaint, som
     *  fyrar en enda gång): true = prickarna är faktiskt utritade, false =
     *  en målningsrunda är på väg mot skärmen. Sidan använder den för att
     *  hålla tyst med "inget här"-prompten så länge kartan fortfarande ritar.
     *  OBS: latchen sätts EN gång — den kvitterar inte senare pushar; för det
     *  finns onPaintRoundDone nedan. */
    onPaintedChange?: (painted: boolean) => void;
    /** Fyrar varje gång en push-runda faktiskt MÅLATS klart (källans
     *  isSourceLoaded + en render-frame, idle som säkerhetsnät) — även efter
     *  att symbolsPainted-latchen satts, där pill-bokföringen inte längre
     *  följer rundorna. Landningspulsen använder kvittot för att starta sin
     *  hålltid först när VECKANS markörer verkligen står på skärmen (bak-
     *  ningen + utritningen av en hel ny period tar annars upp hälften av
     *  visningstiden). En avbruten runda (ny push mitt i) kvitterar aldrig —
     *  det gör i stället rundan som ersätter den. */
    onPaintRoundDone?: () => void;
    /** Styr stads-bildspelet: sätts till ett nytt objekt (ny nyckel) för varje
     *  stad → kartan flyger dit smidigt. null = inget flyg pågår. */
    cityTourTarget?: { lat: number; lng: number; zoom: number; key: number; cityName: string } | null;
    /** Fyrar när användaren aktivt interagerar med kartan (drag, zoom, klick) —
     *  sidan stoppar bildspelet vid det. */
    onUserInteraction?: () => void;
    /** Fyrar när ett stadshopps övergångsöverlägg tonat bort HELT — staden är
     *  synlig och brickorna kring centrum tända. Nyckeln = cityTourTarget.key
     *  för hoppet som landade, så sidan kan skilja "framme i den här staden"
     *  från ett tidigare hopp. Landningspulsen (dag→vecka-blinken) väntar in
     *  den — den får inte gå av bakom överlägget. */
    onCityLandingDone?: (key: number) => void;
    /** Välkomstrutan står uppe → INGET kartkrom alls (Josef 13/8: "vi behöver
     *  inte ha några knappar eller något över kartan förrän welcome-modalen
     *  försvinner") — lager-knappen, väskan och ladd-/bytessnurrorna göms.
     *  (Bar villkoret hette introGlide t.o.m. 31/8, då intro-kameran fanns.) */
    chromeHidden?: boolean;
    /** ?plats= som sidan fångade när den monterades (null = ingen eller inte
     *  fångad än). Läses BARA vid map-init - se där varför. */
    startPlats?: string | null;
    /** Molnens tjocklek efter dagchipets väder (#308, weatherPrecip.
     *  cloudThicknessForSymbol): 1 = som vanligt. */
    cloudThickness?: number;
    /** Plattans dag (0 = idag) för molnigheten per trakt (#314, hooks/
     *  useCloudCover); null = ingen enskild dag, då gäller cloudThickness. */
    cloudCoverDay?: number | null;
    /** Snö på backen (#381): det har snöat på plattans ort och inte varit
     *  plusgrader sedan dess (hooks/useSnowCover). Marken blir vit inzoomat. */
    snowCover?: boolean;
    /** Kartvalet i profilen (#459): skylttyperna man slagit av. */
    doldaSkyltar?: readonly PoiSignKey[];
    /** Kartvalet i profilen (#459): false = inget molnlager. */
    moln?: boolean;
}

/** Stabil tom lista när doldaSkyltar utelämnas. */
const INGA_DOLDA_SKYLTAR: readonly PoiSignKey[] = [];

export default function V2Map({
    events,
    selectedEvent: selectedEventProp,
    keptEvent = null,
    onStepGroup,
    onSelectEvent,
    savedEventIds = new Set(),
    discardedEventIds = new Set(),
    favoriteCategories,
    symbolStyle = 'linje',
    cardExpanded = false,
    onCenterChange,
    onMapDrag,
    eventsLoaded = true,
    eventsSettled = true,
    zoomToEventTrigger = 0,
    showOnMap = null,
    zoomOutTrigger = 0,
    zoomRevealTarget = null,
    weekZoomInTrigger = 0,
    daySwitchNonce = 0,
    prebakeEvents = null,
    navSelectNonce = 0,
    onFeatureFlagsChange,
    onActivateMultiplayer,
    onFuncBagOpenChange,
    onSelectGroup,
    onMapClick,
    signpostCities = [],
    onPickSignpost,
    signpostsHidden = false,
    highlightEmoji = null,
    onUserPosChange,
    locationAskNonce = 0,
    wishes = [],
    onSelectWish,
    wishCardOpen = false,
    starredEventIds = new Set(),
    onFirstPaint,
    onPaintedChange,
    onPaintRoundDone,
    cityTourTarget = null,
    onUserInteraction,
    onCityLandingDone,
    chromeHidden = false,
    startPlats,
    cloudThickness = 1,
    cloudCoverDay = null,
    snowCover = false,
    doldaSkyltar = INGA_DOLDA_SKYLTAR,
    moln = true,
}: V2MapProps) {
    // DEN VALDA STÅR KVAR VID KARTKLICK (#431, Josef 9/12: "om jag klickar på
    // kartan så kan väl fortfarande den man valt vara en stor bildeventmarkör.
    // Ifall man bara vill se den"): markörerna ritar kortets event, eller det
    // kvarhållna när kortet stängts med ett kartklick. Kameran följer bara
    // kortets val (selectedEventProp), så kartan står still när kortet stängs.
    const selectedEvent = selectedEventProp ?? keptEvent;
    // Egna ikoner (#367, #371): brickmodulen ritar i den stil proppen säger.
    // Sätts här, före memona som bakar brickorna, så de läser rätt värde; i
    // produktion är det alltid 'linje' (en ren tilldelning).
    setBrickaSymbolStyle(symbolStyle);
    const mapContainerRef = useRef<HTMLDivElement>(null);
    const mapRef = useRef<maplibregl.Map | null>(null);
    // Samma karta som mapRef, men som state — overlays som behöver projicera
    // geo-punkter (vägskyltarna) måste renderas om när kartan finns.
    const [mapInstance, setMapInstance] = useState<maplibregl.Map | null>(null);

    // ── Ambient-zoom BAKOM välkomstrutan (ägarbeslut 1/9: "gör så att kartan
    // i bakgrunden zoomar in jättejättesakta — rörelsen är utanför modalen").
    // Detta är ett MEDVETET, AVGRÄNSAT undantag från 31/8-regeln "ingen
    // ambient startrörelse": ingen resa, ingen panorering — bara en knappt
    // märkbar linjär inzoomning på platsen medan rutan ligger överst.
    //  - Bara när rutan faktiskt syns överst (chromeHidden = welcomeOpen)
    //    och INTE under ett djuplänkat eventkort (selectedEvent).
    //  - Aldrig vid prefers-reduced-motion: MapLibre hoppar då DIREKT till
    //    easeTo-målet — en teleport i stället för stillhet.
    //  - Stängs rutan FRYSER kartan där den är (map.stop, inget hopp till
    //    målet). Andra kamerarörelser (stadshopp, GPS-hem) avbryter den
    //    automatiskt och den återstartas inte — engångs per öppning.
    //  - Växlar upp till dubbla farten när eventen ritats ut (effekten efter
    //    symbolsPainted-latchen längre ner, 10/9).
    const ambientZoomActiveRef = useRef(false);
    const ambientStartRef = useRef({ at: 0, target: 0 });
    useEffect(() => {
        const map = mapRef.current;
        if (!map) return;
        const active = chromeHidden && !selectedEvent;
        if (!active) {
            if (ambientZoomActiveRef.current) {
                ambientZoomActiveRef.current = false;
                map.stop();
            }
            return;
        }
        if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
        ambientZoomActiveRef.current = true;
        // +0.7 zoom över 2 minuter, linjärt — rörelse man anar, inte ser.
        const target = map.getZoom() + AMBIENT_ZOOM_IN;
        ambientStartRef.current = { at: performance.now(), target };
        map.easeTo({ zoom: target, duration: AMBIENT_SLOW_MS, easing: t => t });
    }, [chromeHidden, selectedEvent, mapInstance]);

    // ── Molnlagret (#191) ────────────────────────────────────────────────
    // Vita moln över kartan i utzoomat läge, tätare där eventen finns; de
    // löses upp när man zoomar in och brickorna tar över. Lagret är en egen
    // canvas mellan GL-kartan och DOM-brickorna (v2MapClouds) och rör varken
    // källor, lager eller reveal-systemet.
    // Platsskyltarnas bilder (#216) ritas när stilen ber om dem.
    // Ett tryck på en skylt visar vad den är och platsens namn (#225);
    // kartans klick-lyssnare anropar rutan via refen.
    // Undantagen (#339): dolda och omdöpta skyltar ur public/skylt-undantag.json.
    // Loggskyltarna (#332): prenumeranternas större skyltar ur api/skyltar.
    // Kartvalet (#459): skylttyperna man slagit av i profilen göms.
    const poiSignPopupRef = useRef<PoiSignPopup | null>(null);
    const skyltValRef = useRef<SkyltVal | null>(null);
    useEffect(() => {
        if (!mapInstance) return;
        const detach = attachPoiSignImages(mapInstance);
        const detachUndantag = attachPoiSignUndantag(mapInstance);
        const detachLoggskyltar = attachLoggskyltar(mapInstance);
        const skyltVal = attachSkyltVal(mapInstance);
        skyltValRef.current = skyltVal;
        const popup = createPoiSignPopup(mapInstance);
        poiSignPopupRef.current = popup;
        return () => {
            detach();
            detachUndantag();
            detachLoggskyltar();
            skyltVal.destroy();
            skyltValRef.current = null;
            popup.remove();
            poiSignPopupRef.current = null;
        };
    }, [mapInstance]);
    const doldaSkyltarKey = doldaSkyltar.join(',');
    useEffect(() => {
        skyltValRef.current?.set(doldaSkyltar);
        // Nyckeln, inte listan: en ny lista med samma innehåll ändrar inget.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [mapInstance, doldaSkyltarKey]);
    // Molnen går att slå av i profilen (#459): då kopplas lagret aldrig in.
    // Molnhålet som tänder de närmaste eventen (#309) är brickornas och
    // gäller ändå; klicket som pyser bort ett moln träffar då inget.
    const cloudsRef = useRef<EventClouds | null>(null);
    useEffect(() => {
        if (!mapInstance || !moln) return;
        const clouds = attachEventClouds(mapInstance);
        cloudsRef.current = clouds;
        return () => {
            clouds.destroy();
            cloudsRef.current = null;
        };
    }, [mapInstance, moln]);
    useEffect(() => {
        cloudsRef.current?.setPoints(events);
    }, [mapInstance, moln, events]);
    // Vädret tätar eller tunnar molnen (#308) - lagret tonar själv dit.
    useEffect(() => {
        cloudsRef.current?.setThickness(cloudThickness);
    }, [mapInstance, moln, cloudThickness]);
    // ...och utzoomat molnigheten där varje moln står (#314): SMHI:s rutnät
    // för plattans dag, hämtat först när kartan varit utzoomad. Utan moln
    // hämtas inget.
    const cloudCover = useCloudCover(mapInstance, moln ? cloudCoverDay : null);
    useEffect(() => {
        cloudsRef.current?.setCover(cloudCover);
    }, [mapInstance, moln, cloudCover]);
    // Snö på backen (#381): snölagret ligger alltid i nöjesfältsstilen
    // (utils/mapSnow) och tonas in och ut här. Stilbytet från bootstrap-stilen
    // nollar lagret, så värdet sätts om vid varje 'style.load'. Reservstilen
    // (ren Voyager) saknar lagret - då händer inget.
    useEffect(() => {
        const map = mapInstance;
        if (!map) return;
        const apply = () => {
            try {
                if (map.getLayer(SNOW_LAYER_ID)) map.setPaintProperty(SNOW_LAYER_ID, 'background-opacity', snowOpacity(snowCover));
            } catch { /* stilen är på väg ut - nästa style.load sätter värdet */ }
        };
        apply();
        map.on('style.load', apply);
        return () => {
            try { map.off('style.load', apply); } catch { /* kartan är redan riven */ }
        };
    }, [mapInstance, snowCover]);
    const selectedLat = selectedEvent?.lat;
    const selectedLng = selectedEvent?.lng;
    useEffect(() => {
        cloudsRef.current?.setFocus(
            selectedLat && selectedLng ? { lat: selectedLat, lng: selectedLng } : null,
        );
    }, [mapInstance, moln, selectedLat, selectedLng]);
    // ── Glitter över dagens mest öppnade event (#318) ──────────────────────
    // Eget DOM-lager direkt efter GL-canvasen (v2MapGlitter) - skapas efter
    // molnen, så det hamnar under dem som brickorna. Rör varken källor, lager
    // eller reveal-systemet; läser bara brickornas reveal-state. Målen sätts
    // efter plainData nedan.
    const hotIds = useHotToday();
    const hotGlitterRef = useRef<HotGlitter | null>(null);
    useEffect(() => {
        if (!mapInstance) return;
        const glitter = attachHotGlitter(mapInstance, 'plain-events');
        hotGlitterRef.current = glitter;
        return () => {
            glitter.destroy();
            hotGlitterRef.current = null;
        };
    }, [mapInstance]);
    const markersRef = useRef<Map<string, { marker: maplibregl.Marker; element: HTMLElement; lastStateKey: string }>>(new Map());
    // Grupp-nycklar som någon gång visats som bricka via att vara markerade.
    // En gång avslöjad → brickan visas alltid direkt (ingen staggered kö), så
    // ett event man navigerat förbi inte faller tillbaka till nål.
    const revealedKeysRef = useRef<Set<string>>(new Set());
    // Nyckel → tidpunkt då markörens pop-in är klar. Panorerar man bort och
    // tillbaka ska brickor som redan ploppat visas DIREKT — inte ställa sig i
    // den utspridda pop-in-kön igen. (Markör-DOM:en rivs när den lämnar bild,
    // så minnet måste bo här och inte i markerData.)
    const poppedKeysRef = useRef<Map<string, number>>(new Map());
    // Minut-tick: "börjar inom 1 timme"-statusen (orange) räknas från Date.now()
    // i markör-synken — utan tick uppdateras den bara när man råkar flytta
    // kartan. Ticken låter statusen följa klockan.
    const [minuteTick, setMinuteTick] = useState(0);
    useEffect(() => {
        const id = setInterval(() => setMinuteTick(t => t + 1), 60_000);
        return () => clearInterval(id);
    }, []);
    // BILDBRICKORNA (#383): en bricka blir bildbricka (större) först när
    // bilden laddat - räkna om plainData då. Samlat: bilderna landar ofta i
    // klump, en omräkning per kvartssekund räcker.
    const [photoTick, setPhotoTick] = useState(0);
    // BILDHÖGARNA ÖVER FLERA PLATSER (#399): zoomen högarna räknas vid, i
    // halva steg. Sätts när kartan stannat (applyBounds), så högarna slås
    // ihop och delas upp efter en zoom, aldrig mitt i gesten. null = ingen
    // sammanslagning än (före första målningen).
    const [mergeZoom, setMergeZoom] = useState<number | null>(null);
    // Bildbrickor bara från stadszoom (#411): sätts tillsammans med mergeZoom
    // när kartan stannat, så brickorna byter först efter en zoom.
    const [photosOn, setPhotosOn] = useState(false);
    // Förbakningen av grannperioderna (effekt utan zoomen i deps) läser den här.
    const photosOnRef = useRef(photosOn);
    photosOnRef.current = photosOn;
    // Läses av etikettspegeln och brickklicket (#389), som inte räknas om med
    // plainData. Bär dagens öppna mängd (dayOpen, #393) - sätts där den räknas.
    const popularOpenRef = useRef<OpenOnDay>(false);
    useEffect(() => {
        let timer: ReturnType<typeof setTimeout> | null = null;
        const off = onBrickPhotoLoaded(() => {
            if (timer) return;
            timer = setTimeout(() => { timer = null; setPhotoTick(t => t + 1); }, 250);
        });
        return () => { off(); if (timer) clearTimeout(timer); };
    }, []);

    // Stads-bildspel övergång:
    const [transitionCityName, setTransitionCityName] = useState<string | null>(null);
    const [overlayVisible, setOverlayVisible] = useState(false);
    const [isTransitioning, setIsTransitioning] = useState(false);

    const [mapBounds, setMapBounds] = useState<maplibregl.LngLatBounds | null>(null);
    // (Multi-event-listan som svävade ÖVER KARTAN (V2MapGroupList) är BORTTAGEN
    // 31/8 kväll — klick på en multi-bricka rapporteras nu till sidan via
    // onSelectGroup, och LISTAN VISAS I EVENTKORTET i stället (EventCards
    // groupChoice-läge): kortets innehåll är listan tills man valt ett event.
    // Man kan fortfarande ALTERNATIVT bläddra via pagern "3/7" på kortets
    // platsrad.)
    // Hover-bubblan: alla emojis i brickan man håller musen över, utan att
    // öppna den. x/y = brickans geopunkt projicerad när man förde dit musen.
    // `category` = första eventets med den emojin: EventSymbol ritar då
    // kategorins ikon för en emoji utan egen, som brickan gör (#394).
    const [hoverPeek, setHoverPeek] = useState<{
        key: string;
        items: { emoji: string; category: string | null; count: number }[];
        total: number;
        x: number;
        y: number;
        // Brickans topp + luft (#403): bildbrickan är större.
        lift: number;
    } | null>(null);
    // Bubblans symboler går att klicka (#403): öppnar högen med den symbolens
    // event valt. Sätts i init-effekten (behöver kartans klickväg).
    const openPeekSymbolRef = useRef<((key: string, emoji: string) => void) | null>(null);
    const peekHideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    // Bron till bubblan (#429): bubblans platta och senaste punkten där
    // pekaren var på dess bricka (triangelns spets i isHeadingToPeek).
    const peekBoxRef = useRef<HTMLDivElement>(null);
    const peekApexRef = useRef<{ key: string; x: number; y: number } | null>(null);
    // Korridoren (#429 andra varvet): bubblans bricka på skärmen, kroppens
    // mitt och halva bredd (inPeekCorridor).
    const peekBodyRef = useRef<{ key: string; x: number; mid: number; halfW: number } | null>(null);
    // True medan användaren aktivt zoomar (zoomstart→zoomend). Under gesten ritas
    // multi-event-grupper som lätta GL-prickar; i vila som fulla DOM-brickor. De två
    // är ÖMSESIDIGT UTESLUTANDE — aldrig bägge synliga. Ref:en speglar staten så att
    // syncPlainLayer kan sätta rätt initial-synlighet på prick-lagren om stilen
    // laddas om mitt under en zoom.
    const [isZooming, setIsZooming] = useState<boolean>(false);
    const isZoomingRef = useRef<boolean>(false);
    // Kartan har EN basstil: nöjesfältet (ägarbeslut 4/9 — satellit, orientering,
    // mörkt läge och vanliga Voyager är borttagna, "onödiga att ha"). Ingen
    // stilväxel finns kvar; lägg inte tillbaka en.
    // Cache för den hämtade + mildrade nöjesfälts-stilen (Voyager-transform).
    const themeParkStyleRef = useRef<maplibregl.StyleSpecification | null>(null);
    // True om WebGL inte gick att initiera (t.ex. blockerad efter en tidigare
    // kontextförlust). Då visar vi en fallback-ruta i stället för att krascha.
    const [mapError, setMapError] = useState(false);

    // Klot-läget - deklarerat tidigt så shop-flaggornas isFeatureActive() kan
    // läsa det under render (annars TDZ-error). Mer detaljer i kommentaren
    // längre ned där applyProjection används. (3D-terrängen är RIVEN, #260.)
    const [isGlobe, setIsGlobe] = useState(false);
    const isGlobeRef = useRef(isGlobe);
    isGlobeRef.current = isGlobe;

    // Funktions-"väskan" uppe till vänster: fäller ut en inline-lista med
    // kart-funktioner (kartstilar, skapa event m.m.). OBS: knappen som öppnar
    // den är just nu bortkopplad i renderingen (layout-test, se "HIDDEN per
    // Josef"-blocken längst ner) — logiken behålls tills testet är avgjort.
    const [funcBagOpen, setFuncBagOpen] = useState(false);

    // "Min plats": geolocation-knapp under lutnings-knappen. Position visas som
    // en pulserande blå punkt (egen maplibre-markör — överlever stilbyten).
    const [userPos, setUserPos] = useState<{ lat: number; lng: number } | null>(null);
    // Live-ref så reveal-seedet (callback med deps []) kan utgå från ANVÄNDARENS plats
    // i stället för kartmitten (annars hamnar default-eventen mitt i Sverige/Östersund).
    const userPosRef = useRef(userPos);
    userPosRef.current = userPos;
    // Rapportera positionen uppåt (ref så effekten inte behöver callbacken som dep).
    const onUserPosChangeRef = useRef(onUserPosChange);
    onUserPosChangeRef.current = onUserPosChange;
    useEffect(() => { onUserPosChangeRef.current?.(userPos); }, [userPos]);
    // Hämta positionen till userPos (ingen kamerarörelse - kameran styrs av
    // sidan). Visar webbläsarens platsfråga om tillståndet inte redan är givet.
    // TIMEOUT 30 s, inte 8: klockan börjar ticka medan "tillåt plats?"-rutan
    // fortfarande står uppe, och hinner man inte trycka ja i tid får vi
    // TIMEOUT trots att man sagt ja (Josef 9/8). Nekad/timeout → ingen prick.
    const askPosition = useCallback(() => {
        if (typeof navigator === 'undefined' || !navigator.geolocation) return;
        navigator.geolocation.getCurrentPosition(
            (pos) => setUserPos({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
            () => { /* nekad/timeout → ingen plats-prick, behåll vyn */ },
            { enableHighAccuracy: true, timeout: 30_000, maximumAge: 60_000 },
        );
    }, []);
    useEffect(() => {
        if (locationAskNonce > 0) askPosition();
    }, [locationAskNonce, askPosition]);
    const [locating, setLocating] = useState(false);
    const userPosMarkerRef = useRef<maplibregl.Marker | null>(null);
    const handleLocateMe = () => {
        if (locating) return;
        if (!('geolocation' in navigator)) {
            toast.error('Din webbläsare saknar platstjänster.');
            return;
        }

        const map = mapRef.current;
        if (!map) return;

        setLocating(true);
        navigator.geolocation.getCurrentPosition(
            (pos) => {
                const next = { lat: pos.coords.latitude, lng: pos.coords.longitude };
                setUserPos(next);
                setLocating(false);
                map.flyTo({ center: [next.lng, next.lat], zoom: Math.max(map.getZoom(), 12), duration: 1200 });
            },
            (err) => {
                setLocating(false);
                toast.error(err.code === err.PERMISSION_DENIED
                    ? 'Platsåtkomst nekad — tillåt plats i webbläsaren för att hitta dig.'
                    : 'Kunde inte hämta din plats just nu.');
            },
            { enableHighAccuracy: true, timeout: 10_000, maximumAge: 60_000 }
        );
    };

    // Fokus-knappen (under funktions-knappen): centrera kartan på det valda
    // eventet om något är valt, annars passa in alla dagens event i vyn.
    // I gissningsläge flyger vi INTE till det valda (dolda) mål-eventet — det
    // skulle avslöja svaret — utan passar in alla event.
    const handleFocusClick = () => {
        const map = mapRef.current;
        if (!map) return;
        if (selectedEvent && isValidLatLng(selectedEvent.lat, selectedEvent.lng)) {
            map.flyTo({ center: [selectedEvent.lng!, selectedEvent.lat!], zoom: Math.max(map.getZoom(), 13), duration: 900 });
            return;
        }
        const pts = events.filter(e => isValidLatLng(e.lat, e.lng));
        if (pts.length === 0) return;
        const b = new maplibregl.LngLatBounds([pts[0].lng!, pts[0].lat!], [pts[0].lng!, pts[0].lat!]);
        pts.forEach(e => b.extend([e.lng!, e.lat!]));
        map.fitBounds(b, { padding: 80, maxZoom: 13, duration: 900 });
    };
    useEffect(() => {
        const map = mapRef.current;
        if (!map || !userPos) return;
        if (!userPosMarkerRef.current) {
            const el = document.createElement('div');
            el.className = 'user-pos-dot';
            el.setAttribute('aria-label', 'Din plats');
            userPosMarkerRef.current = new maplibregl.Marker({ element: el })
                .setLngLat([userPos.lng, userPos.lat])
                .addTo(map);
        } else {
            userPosMarkerRef.current.setLngLat([userPos.lng, userPos.lat]);
        }
    }, [userPos]);
    // Refs till knappen + den utfällda panelen så ett klick utanför båda
    // stänger väskan (panelen renderas via portal, därav två separata refs).
    const funcBagBtnRef = useRef<HTMLButtonElement>(null);
    const funcBagPanelRef = useRef<HTMLDivElement>(null);
    useEffect(() => {
        if (!funcBagOpen) return;
        function handleClickOutside(e: MouseEvent) {
            const target = e.target as Node;
            if (funcBagBtnRef.current?.contains(target)) return;
            if (funcBagPanelRef.current?.contains(target)) return;
            setFuncBagOpen(false);
        }
        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, [funcBagOpen]);
    // Rapportera öppet/stängt uppåt så sidan kan gömma spel-knapparna (poäng +
    // Hitta event) medan väskan är utfälld — de delar vänsterkolumn.
    const onFuncBagOpenChangeRef = useRef(onFuncBagOpenChange);
    onFuncBagOpenChangeRef.current = onFuncBagOpenChange;
    useEffect(() => {
        onFuncBagOpenChangeRef.current?.(funcBagOpen);
    }, [funcBagOpen]);

    // Kartklick-callbacken läses ur en ref: den installeras en gång i kartans
    // init-effekt och ska inte kräva att lyssnaren sätts om vid varje render.
    const onMapClickRef = useRef(onMapClick);
    onMapClickRef.current = onMapClick;

    // Samma sak för grupp-klicket: klickhandlarna registreras en gång och
    // läser callbacken härifrån.
    const onSelectGroupRef = useRef(onSelectGroup);
    onSelectGroupRef.current = onSelectGroup;

    // Shop-flaggor: vilka funktioner som är "påslagna". Funktioner med egen
    // state i V2Map (globe) hanteras separat i setFeatureActive
    // så väskan har en enda gemensam UI-modell; resten (createEvent/multiplayer/
    // record) lever här. createEvent/multiplayer skickas upp till page.tsx som
    // styr knappars synlighet utanför V2Map via onFeatureFlagsChange.
    type ShopFlags = {
        createEvent: boolean;
        multiplayer: boolean;
        record: boolean;
    };
    const [shopFlags, setShopFlags] = useState<ShopFlags>({
        // Kartstilarna är borta ur väskan (4/9) — nöjesfältet är enda basstilen.
        createEvent: true,    // PÅ som default — att skapa event är en kärnfunktion
                              // (onboardingen lovar det). Kan stängas av i väskan.
        multiplayer: false,   // kräver konto-registrering
        record: false         // låst tills "köpt"
    });

    const onFeatureFlagsChangeRef = useRef(onFeatureFlagsChange);
    onFeatureFlagsChangeRef.current = onFeatureFlagsChange;
    useEffect(() => {
        onFeatureFlagsChangeRef.current?.({
            createEvent: shopFlags.createEvent,
            multiplayer: shopFlags.multiplayer
        });
    }, [shopFlags.createEvent, shopFlags.multiplayer]);

    const onActivateMultiplayerRef = useRef(onActivateMultiplayer);
    onActivateMultiplayerRef.current = onActivateMultiplayer;

    // Inkluderar globe i samma "is this feature active?"-modell som
    // övriga shop-flaggor, så väskans rader kan hanteras likadant.
    const isFeatureActive = (key: string): boolean => {
        if (key === 'globe') return isGlobe;
        return (shopFlags as Record<string, boolean>)[key] ?? false;
    };

    const setFeatureActive = (key: string, value: boolean) => {
        // 'record' är inte längre låst — den togglas som vilken annan flagga (faller
        // igenom till setShopFlags nedan). Multiplayer behåller sin egen logik.
        if (key === 'multiplayer') {
            if (value && !shopFlags.multiplayer) {
                onActivateMultiplayerRef.current?.();
                return;
            }
            setShopFlags(prev => ({ ...prev, multiplayer: value }));
            return;
        }
        if (key === 'globe') { setIsGlobe(value); return; }
        setShopFlags(prev => ({ ...prev, [key]: value }));
    };
    const toggleFeature = (key: string) => setFeatureActive(key, !isFeatureActive(key));

    // Klot-läget (isGlobe) projicerar kartan på ett klot (mercator ↔ globe), ~0 minne.
    // Ref så att stil-omladdningen (setStyle nollställer projektionen) kan
    // återställa rätt läge utan att bindas om.
    // (state + ref är deklarerade högre upp så shop-flaggorna kan läsa dem.)

    // Spara undan callbacks i refs så map-event-handlers inte ständigt behöver bindas om
    const onSelectEventRef = useRef(onSelectEvent);
    onSelectEventRef.current = onSelectEvent;
    const onStepGroupRef = useRef(onStepGroup);
    onStepGroupRef.current = onStepGroup;

    // Önskningar: ref-speglar så klick-handlern (registreras en gång) kan slå
    // upp önskan bakom en wish:-nyckel och rapportera valet uppåt.
    const wishesRef = useRef(wishes);
    wishesRef.current = wishes;
    const onSelectWishRef = useRef(onSelectWish);
    onSelectWishRef.current = onSelectWish;
    const wishCardOpenRef = useRef(wishCardOpen);
    wishCardOpenRef.current = wishCardOpen;

    const onCenterChangeRef = useRef(onCenterChange);
    onCenterChangeRef.current = onCenterChange;

    const onMapDragRef = useRef(onMapDrag);
    onMapDragRef.current = onMapDrag;

    const onUserInteractionRef = useRef(onUserInteraction);
    onUserInteractionRef.current = onUserInteraction;

    const handleMapUserInteraction = useCallback(() => {
        setIsTransitioning(false);
        setOverlayVisible(false);
        onUserInteractionRef.current?.();
    }, []);
    const handleMapUserInteractionRef = useRef(handleMapUserInteraction);
    handleMapUserInteractionRef.current = handleMapUserInteraction;

    // (Emoji-/färgväxlingen för grupper med flera event på samma plats sköts av
    //  GL-cykelpumpen längre ner — se effekten efter visibleGroups.)

    // Gruppera events som ligger på (nästan) samma koord. ~11m precision (4 decimaler).
    const groups = useMemo(() => {
        const map = new Map<string, LinkEvent[]>();
        for (const evt of events) {
            if (!evt.lat || !evt.lng) continue;
            const key = groupKeyOf(evt.lat, evt.lng);
            const bucket = map.get(key);
            if (bucket) bucket.push(evt); else map.set(key, [evt]);
        }
        return map;
    }, [events]);

    // Stabil ref till grupperna så GL-lagrets klick-handler (registreras en gång)
    // kan slå upp grupp utifrån feature-nyckeln. Pekar på de SAMMANSLAGNA
    // grupperna (mergedGroups, #399) - samma nycklar som GL-lagrets features;
    // sätts där de räknas. rawGroupsRef = en grupp per plats, för klicket på
    // en sammanslagen hög (eventets egen plats avgör väljarlistan).
    const groupsRef = useRef(groups);
    const rawGroupsRef = useRef(groups);
    rawGroupsRef.current = groups;


    // En grupp är "speciell" om den behöver den rika DOM-brickan (animationer,
    // sifferbricka, vattning, highlight). Övriga renderas billigt i GL-lagret.
    // Samma predikat används både för att VÄLJA DOM-grupper (visibleGroups) och
    // för att UTESLUTA dem ur GL-lagret — så ingen markör dubbelritas.
    const isSpecialGroup = useCallback((group: LinkEvent[], _key: string, nowMs: number): boolean => {
        // Det VALDA (öppnade) eventet är speciellt → DOM-markör med vit ram. Övriga
        // vanliga/multi/imminent/skapade/slängda hanteras via avslöjningen (GL-brickor).
        if (selectedEvent && group.some(e => e.id === selectedEvent.id)) return true;
        // OBS: gillade (sparade) event är INTE special. De ritas som vanliga GL-brickor
        // men med VIT kropp + force-tända (alltid reveal=1 via revealStickyRef) → de
        // förblir synliga vita överallt, oavsett avslöjning/viewport/vad som är valt.
        return false;
    }, [selectedEvent]);

    // DOM-markörer: BARA speciella grupper (få) inom skärmen (+20% marginal).
    // Valt/gissat/guld visas alltid, även utanför skärmen. Resten ritas i GL.
    const visibleGroups = useMemo(() => {
        if (!mapBounds) return [];
        const nowMs = Date.now();

        const lngSpan = mapBounds.getEast() - mapBounds.getWest();
        const latSpan = mapBounds.getNorth() - mapBounds.getSouth();
        const paddedBounds = new maplibregl.LngLatBounds(
            [mapBounds.getWest() - lngSpan * 0.2, mapBounds.getSouth() - latSpan * 0.2],
            [mapBounds.getEast() + lngSpan * 0.2, mapBounds.getNorth() + latSpan * 0.2]
        );
        const mustShow = (group: LinkEvent[]) =>
            !!selectedEvent && group.some(e => e.id === selectedEvent.id);

        const out: [string, LinkEvent[]][] = [];
        for (const entry of groups.entries()) {
            const [key, group] = entry;
            if (!isSpecialGroup(group, key, nowMs)) continue;
            if (mustShow(group)) { out.push(entry); continue; }
            // Multi-event-grupp ELLER "inom 1 timme" (orange) visas som GL-prickar under zoom
            // men vi håller dem kvar i DOM:en (med klassen 'hide-during-zoom') så att de döljs
            // via CSS under zoom i stället för att unmountas och remountas i React (vilket laggar).
            const rep = group[0];
            // Range-validering (inte bara falsy): en projicerad koordinat som
            // lat=6129956 får annars LngLatBounds.contains att kasta och
            // kraschar hela kartan.
            if (!isValidLatLng(rep.lat, rep.lng)) continue;
            if (paddedBounds.contains([rep.lng, rep.lat])) out.push(entry);
        }
        return out;
    }, [groups, mapBounds, selectedEvent, isSpecialGroup]);

    // DE BÄSTA I BILD (#393, ägarbeslut 8/12 kväll): utöver de 🔥-populära
    // (#389) öppnas de högst rankade eventen inom kartans synliga yta, upp
    // till DAY_PICKS_MAX (de populära inräknade) - annars fick Växjö 0-4
    // bildbrickor per dag och Alvesta inga. ÄVEN IDAG sedan #449 (Josef 11/12:
    // "det funkar ju inte nu när man är på idag. bara om man är på imorgon och
    // framt"): det som pågår eller börjar inom 2 h har kvar sin "om 45 min",
    // de populära och de bästa i bild får klockslaget. Passerade räknas inte -
    // minuteTick räknar om urvalet så att ett event som just passerat lämnar
    // plats åt nästa. Urvalet följer mapBounds (strypt till ~5 ggr per
    // sekund), men plainData räknas bara om när id:na faktiskt ändras:
    // nyckeln är en sträng, och mängden byggs om först när den byter.
    const dayPickKey = useMemo(() => {
        const box = mapBounds
            ? { west: mapBounds.getWest(), south: mapBounds.getSouth(), east: mapBounds.getEast(), north: mapBounds.getNorth() }
            : null;
        const nowMs = Date.now();
        const all: LinkEvent[] = [];
        for (const group of groups.values()) all.push(...group);
        return pickDayOpenIds(all, box, DAY_PICKS_MAX, ev => discardedEventIds.has(ev.id) || isEventPast(ev as LinkEvent, nowMs)).join('\n');
        // eslint-disable-next-line react-hooks/exhaustive-deps -- minuteTick: klockan, inte data
    }, [groups, mapBounds, discardedEventIds, minuteTick]);
    const dayOpen = useMemo<OpenOnDay>(
        () => new Set(dayPickKey ? dayPickKey.split('\n') : []),
        [dayPickKey],
    );
    popularOpenRef.current = dayOpen;

    // ── BILDBRICKOR SOM LIGGER PÅ VARANDRA SLÅS IHOP (#399, ägarbeslut 9/12,
    // Josef: "Jag vill att bollarna ska vara för de som ändå är på varandra.
    // alltså kombinera om det är fler som visar bild på kartan och vi är så
    // utzoomade så att de [krockar]" ... "Eller zooma in för att de ska delas
    // upp i fler") ── Öppna bildbrickor från OLIKA platser som täcker varandra
    // vid kartans zoom blir EN hög: ledaren (flest öppna bilder, sedan
    // populär, sedan rang) står kvar på sin plats och tar grannarnas event,
    // och deriveGroupBrick gör den till samma bildkarusell med cirklar som en
    // hög på en och samma plats (#383/#392) - en text under, den i mitten.
    // Kandidater = grupper som just nu visar bild (deriveGroupBrick: photo),
    // inte den valda (DOM-markören), inte stjärn-/boostade (deras bricka står
    // still på stjärnan) och inget alls medan en sort är framklickad (brickan
    // står då still på sorten). Klustringen i v2MapPhotoMerge (testad) räknas
    // i världspixlar, så högarna ändras bara när man zoomar. Strängnyckeln gör
    // att grupperna bara byggs om när högarna faktiskt ändras.
    const photoMergeKey = useMemo(() => {
        if (mergeZoom == null || highlightEmoji != null || !photosOn) return '';
        const nowMs = Date.now();
        const selId = selectedEvent?.id;
        const skip = (e: LinkEvent) => discardedEventIds.has(e.id) || isEventPast(e, nowMs);
        const cands: PhotoMergeCandidate[] = [];
        for (const [key, group] of groups) {
            if (selId != null && group.some(e => e.id === selId)) continue;
            // Billig förgallring: minst ett öppet event med laddad bild.
            if (!group.some(e => { const url = skip(e) ? null : brickPhotoUrl(e, nowMs, dayOpen); return !!url && brickPhotoReady(url); })) continue;
            // Samma härledning som plainData (med en slit-och-släng-registrering).
            const brick = deriveGroupBrick(group, key, nowMs, false, savedEventIds, starredEventIds, discardedEventIds, null, new Map(), null, favoriteCategories, dayOpen);
            if (!brick?.photo || brick.drawStar) continue;
            const open = soonPhotoEvents(group, nowMs, brickPhotoReady, skip, dayOpen);
            const rep = brick.rep;
            cands.push({ key, lat: rep.lat!, lng: rep.lng!, rank: photoMergeRank(Math.max(open.length, 1), group.some(e => e.pop && !skip(e)), rep.rankScore) });
        }
        if (cands.length < 2) return '';
        return photoMergeKeyOf(photoMergeClusters(cands, mergeZoom));
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [groups, mergeZoom, photosOn, highlightEmoji, selectedEvent, savedEventIds, starredEventIds, discardedEventIds, favoriteCategories, dayOpen, photoTick, minuteTick]);
    const photoMerge = useMemo(() => parsePhotoMergeKey(photoMergeKey), [photoMergeKey]);
    const mergedGroups = useMemo(() => applyPhotoMerge(groups, photoMerge), [groups, photoMerge]);
    groupsRef.current = mergedGroups;
    // Ledarna för de sammanslagna högarna: klicket (eventets egen plats) och
    // reveal-rangen (högen tänds bland de populära) läser dem.
    const photoMergeRef = useRef(photoMerge);
    photoMergeRef.current = photoMerge;

    // GL-lagret: alla ICKE-speciella grupper (huvuddelen). Byggs som GeoJSON +
    // den uppsättning brick-bilder (emoji × ev. källfärg) som behöver bakas. Hela
    // världen ligger i källan — MapLibre kullar och avkrockar själv på GPU:n
    // (icon-allow-overlap false), så vi behöver ingen egen viewport-gallring här.
    // Event från en "stor" källa (PRO/Svenska kyrkan) får standard mörk bricka;
    // alla övriga event färgas efter sin kategori.
    const plainData = useMemo(() => {
        const nowMs = Date.now();
        const features: PlainFeature[] = [];
        const icons = new Map<string, BrickIconInfo>();
        // Rotation för multi-grupper med ≥2 OLIKA emojis: gruppens bricka pekar på
        // en EGEN cykel-bild (`cycle:<gruppnyckel>:<frame-ids>`) vars PIXLAR
        // cykelpumpen byter på plats via map.updateImage — ingen setData, ingen
        // feature-state, bara en liten texturuppdatering per byte. Bild-id:t är
        // unikt PER GRUPP (nyckeln ingår) så pumpen kan växla EN grupp i taget
        // (staggrat) utan att grannar med identisk rotation byter samtidigt.
        // Dedupliceras per emoji — finns flera event med samma emoji deltar bara
        // det första i växlingen. Nyckel = GRUPPNYCKELN; värdet bär cykel-bildens
        // id + frames med eventId (klicket öppnar det event vars frame visas).
        const rotations = new Map<string, CycleRotation>();
        // Bildcirklarna vid sidan (#383): gruppnyckel → cirklarnas event-id i
        // ordningen vänster, höger (#399) - klicket på en cirkel öppnar det eventet.
        // Ram 0 i karusellen (#392); när högen bläddrat läser klicket ramen
        // som visas (pickSatEventId).
        const satellites = new Map<string, string[]>();
        // Det VALDA eventet behålls i GL-lagret (utöver sin DOM-markör) så att brickan
        // man är "på" ALLTID syns. Eftersom det valda ALLTID är "special" ritas just
        // dess GL-bricka med sin riktiga look INBAKAD (vit ram = vald, vit kropp =
        // sparad) — annars täckte den kantlösa standard-GL-brickan DOM-markörens look
        // (anchor-glapp) → "ingen vit ram / ingen vit bakgrund".
        const selId = selectedEvent?.id;
        // mergedGroups (#399): bildbrickor som ligger på varandra är redan
        // en hög här - grannarnas egna features (och texter) finns inte.
        for (const [key, group] of mergedGroups) {
            const isSel = selId != null && group.some(e => e.id === selId);
            const special = isSpecialGroup(group, key, nowMs);
            if (!isSel && special) continue;
            // Representant, flaggor, bild-id:n + cykelrotation — hela härled-
            // ningen bor i deriveGroupBrick (modulnivå) så förbakningen av
            // intilliggande dagar använder EXAKT samma logik. Kommentarerna om
            // stjärn-representant, guld, cykling m.m. bor där numera.
            const brick = deriveGroupBrick(group, key, nowMs, isSel, savedEventIds, starredEventIds, discardedEventIds, highlightEmoji, icons, rotations, favoriteCategories, dayOpen, photosOn);
            if (!brick) continue;
            const { rep, color, drawStar, finalIcon, photo, sats } = brick;
            if (sats.length) satellites.set(key, sats);
            // Emoji-raden under stadsrutan: matchar gruppen den framklickade
            // sorten? Vi frågar hela gruppen, inte bara brickans visade emoji —
            // en multibricka cyklar mellan sina emojis, och den ska räknas som
            // träff så länge sorten finns någonstans i den. Passerade event
            // räknas inte (de ligger ändå bara som prickar) — samma urval som
            // emoji-raden själv räknar på.
            const hit = highlightEmoji == null ||
                group.some(e => !isEventPast(e, nowMs) && eventEmoji(e) === highlightEmoji);
            // Etikettlagrets text = representantens (det brickan visar). För
            // cyklande grupper är detta frame 0-läget; cykel-pumpen skriver
            // över spegelkällans text i samma tick som emojin byter, så
            // etiketten ALLTID beskriver den synliga framen.
            // Tidsraden (#270): tiden kvar för samma event, i steg (minuteTick
            // räknar om plainData varje minut, texten byts var femte).
            const labels = eventLabels(rep.title, rep.category, labelTimeWithInfo(rep, nowMs, dayOpen));
            features.push({
                type: 'Feature',
                geometry: { type: 'Point', coordinates: [rep.lng!, rep.lat!] },
                // Vald grupp → jättestor sortKey så brickan (och dess "+N"-siffra)
                // alltid ritas ÖVERST bland GL-brickorna, oavsett grannars count.
                // Användarskapade OCH boostade (featured — även skrapade, via
                // eventBoosts-overlayn) event lyfts också (under valt) — de är
                // alltid tända (sticky) och ska vinna staplingen mot grannarna.
                // Lyftet ger dem dessutom pushPlainEvents boosted-prefix
                // (sortKey >= 100_000) = våg 1 i streamen. Träff i emoji-raden
                // lyfts på samma sätt (över stjärna, under valt): annars kunde
                // en nedtonad granne ligga kvar ovanpå den sort man just bett
                // om att få se.
                properties: {
                    icon: finalIcon, key, count: group.length, color: color ?? '#1e293b',
                    sortKey: group.length
                        + (group.some(e => e.userCreated || (isEventFeatured(e) && !isEventPast(e, nowMs))) ? 100_000 : 0)
                        + (drawStar ? 200_000 : 0)
                        + (highlightEmoji != null && hit ? 400_000 : 0)
                        // BILDBRICKAN RITAS ÖVER VANLIGA GRANNAR (#408): den är
                        // mer än dubbelt så stor (#404) och täcktes annars av
                        // en granne med fler event - trycket på bilden öppnade
                        // grannen. Under 100 000 = inte våg 1 i streamen, och
                        // summan når aldrig 1 000 000 (= vald överallt).
                        + (photo ? 50_000 : 0)
                        + (isSel ? 1_000_000 : 0),
                    past: groupIsPast(group, nowMs),
                    dim: !hit,
                    ...labels,
                    big: photo,
                    sat: sats.length,
                },
            });
        }
        // ÖNSKNINGARNA (eventWishes) — egna features i SAMMA källa, nyckel
        // "wish:<id>" (kolliderar aldrig med groupKeyOf-nycklar). De blir aldrig
        // past (ingen tid), cyklar aldrig och grupperas inte. sortKey 100_000 av
        // TVÅ skäl: (1) de staplas ovanför vanliga event (under stjärna/valt),
        // (2) pushPlainEvents boosted-prefix (>= 100_000) lägger dem i våg 1 —
        // annars blinkade en redan synlig önske-bricka bort när aggregat-
        // streamens setData i våg 1 ersatte önske-pollens tidiga push.
        for (const w of wishes) {
            if (!isValidLatLng(w.lat, w.lng)) continue;
            const emoji = EVENT_CATEGORIES[w.category]?.emoji ?? '🎫';
            const iconId = `wish:${emoji}`;
            if (!icons.has(iconId)) icons.set(iconId, { emoji, wish: true });
            features.push({
                type: 'Feature',
                geometry: { type: 'Point', coordinates: [w.lng, w.lat] },
                // Önskningar är ingen "sort" i emoji-raden (de räknas inte där)
                // och tonas därför aldrig ned — de är alltid tända och ska
                // fortsätta vara det även när man tittar närmare på en kategori.
                properties: { icon: iconId, key: `wish:${w.id}`, count: 1, color: WISH_DOT_HEX, sortKey: 100_000, past: false, dim: false, ...wishLabels(w.title) },
            });
        }
        // Nål-prick-lagret (cirklar) saknar sort-key och ritar i källordning —
        // flytta den valda featuren sist så dess prick också hamnar överst.
        const selIdx = features.findIndex(f => f.properties.sortKey >= 1_000_000);
        if (selIdx >= 0 && selIdx < features.length - 1) features.push(...features.splice(selIdx, 1));
        return { features, icons, rotations, satellites };
        // minuteTick håller past-dämpningen (50 %) i takt med klockan — utan den
        // uppdateras "har varit"-statusen bara när datan råkar byggas om. Oförändrade
        // minuter kortsluts av samePlainFeatures-vakten → ingen onödig setData.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [mergedGroups, isSpecialGroup, selectedEvent, savedEventIds, discardedEventIds, starredEventIds, wishes, minuteTick, photoTick, highlightEmoji, favoriteCategories, symbolStyle, dayOpen, photosOn]);
    // Glittrets mål (#318): brickorna i lagret vars grupp har ett av dagens
    // mest öppnade event som inte varit, mest öppnade först. Den valda gruppen
    // glittrar inte (den är den stora DOM-brickan). minuteTick räknar om
    // plainData varje minut, så passerade event faller bort av sig själva.
    const selectedEventId = selectedEvent?.id ?? null;
    useEffect(() => {
        const nowMs = Date.now();
        hotGlitterRef.current?.setTargets(
            hotGlitterTargets(plainData.features, mergedGroups, hotIds, selectedEventId, e => !isEventPast(e, nowMs)),
        );
    }, [mapInstance, plainData, mergedGroups, hotIds, selectedEventId]);
    const plainFeaturesRef = useRef<PlainFeature[]>([]);
    // Nyckel → feature-uppslag för klick-/hover-träffar (pickHoverKey): byggs en
    // gång per databygge så träffbedömningen kan gå via de ~50 tända nycklarna
    // i stället för att loopa alla tiotusentals features per klick/mousemove.
    const plainFeatureByKeyRef = useRef<Map<string, PlainFeature>>(new Map());
    const usedIconsRef = useRef<Map<string, BrickIconInfo>>(new Map());
    // "Ritar ut eventen"-fasen: efter att aggregat-datan hämtats dröjer det innan
    // symbolerna faktiskt SYNS (baka ikoner, tila GeoJSON i workern, rendera) —
    // utan spårning släcktes ladda-pillen vid hämtat-klart och kartan såg tom ut.
    // pendingPaintRef = 1 medan en push-runda (enkel setData ELLER hel stream) är
    // på väg mot skärmen; hasPaintedOnceRef = minst en runda har målats klart;
    // symbolsPainted är latchen som (tillsammans med eventsSettled) släcker
    // pillen för gott. Klart-signalen är KÄLLANS egen sourcedata/isSourceLoaded
    // (+ en render-frame) — inte map 'idle', som på kallstart väntar på ALLA
    // baskarte-tiles och därför kunde dröja långt efter att prickarna redan syntes.
    const pendingPaintRef = useRef(0);
    const hasPaintedOnceRef = useRef(false);
    const paintLatchRef = useRef(false);
    const [paintDoneNonce, setPaintDoneNonce] = useState(0);
    const [symbolsPainted, setSymbolsPainted] = useState(false);
    // (SNURRAN VID DAG-/VECKOBYTE är BORTTAGEN 31/8 — ägarbeslut: ingen
    // laddikon mitt på kartan. Med den gick även dess kvittoräkning
    // (pushSeq/switchWaitSeq) och 6 s-failsafen. Lägg inte tillbaka.)
    // onFirstPaint via ref (som onMapDragRef) — latch-effekten ska inte få
    // proppen som dep. firstPaintFiredRef = fyra EN gång per sidladdning.
    const onFirstPaintRef = useRef(onFirstPaint);
    onFirstPaintRef.current = onFirstPaint;
    const onPaintRoundDoneRef = useRef(onPaintRoundDone);
    onPaintRoundDoneRef.current = onPaintRoundDone;
    // Samma ref-spegling för landningskvittot: stadshopp-effekten körs per
    // cityTourTarget och ska inte behöva callbacken som dep.
    const onCityLandingDoneRef = useRef(onCityLandingDone);
    onCityLandingDoneRef.current = onCityLandingDone;
    const firstPaintFiredRef = useRef(false);
    // Reveal-avstämningen (reconcileRevealWithData, deklarerad långt nedan)
    // via ref + uppskovsflagga: pågår en push när plainData byts väntar
    // avstämningen på målat-kvittot i beginPaintRound — körs den direkt
    // släcks gamla brickor ~1 s innan den nya datan ens nått källan (det
    // döda fönstret vid dag/vecka-byten, 31/8).
    const reconcileRevealRef = useRef<() => void>(() => {});
    const reconcileAfterPaintRef = useRef(false);
    // Stil-OBJEKTET är färdigladdat (addSource/addLayer/setData går bra). Sätts
    // av 'style.load' (fyrar för init-stilen OCH efter varje setStyle), nollas
    // när stilbytes-effekten kallar setStyle. Detta är GRINDEN för push/synk —
    // INTE map.isStyleLoaded(): den är false även varje gång någon KÄLLA tilar
    // (t.ex. förra dagbytets setData eller baskartans tiles), och då fyrar
    // 'style.load' aldrig → en plainData-commit i ett sånt fönster tappade sin
    // push helt. Källan stod kvar på gamla dagen (rester + kategorietiketter
    // utan brickor) tills 30 s-pollen råkade knuffa. (Josefs dagbytesbugg 13/9.)
    const styleLoadedRef = useRef(false);
    // Antal features som FAKTISKT pushats till källan (nollställs när källan
    // återskapas, t.ex. vid stilbyte) — skiljer "initial stor påfyllnad" (streamas
    // pö om pö) från små uppdateringar (en enda setData).
    const pushedCountRef = useRef(0);
    // Senast ACCEPTERADE target (innehållet vi pushar/streamar mot källan just
    // nu). Nästa push med identiskt innehåll hoppas över helt — se
    // samePlainFeatures för varför det är avgörande för den initiala streamen.
    const lastPushedTargetRef = useRef<PlainFeature[]>([]);
    // Städfunktion för pågående våg-stream (lyssnare + timers) — kallas när en
    // ny push tar över eller vid unmount.
    const streamCleanupRef = useRef<(() => void) | null>(null);
    // Aktiv målnings-runda. Bara EN åt gången — en ny push avbryter den gamla
    // (dess klart-signal ska inte längre räknas).
    const paintRoundRef = useRef<{ canceled: boolean; detach?: () => void } | null>(null);
    // Nyckel = hela ikon-id:t (bricka:[färg:]emoji) så färgvarianter cachas separat.
    const bakedIconsRef = useRef<Map<string, { data: ImageData; pixelRatio: number }>>(new Map());
    // Multi-gruppernas frame-rotationer per GRUPPNYCKEL (byggda i plainData).
    const cycleRotationsRef = useRef<Map<string, CycleRotation>>(new Map());
    // Bildcirklarnas event per gruppnyckel (#383, plainData.satellites).
    const brickSatsRef = useRef<Map<string, string[]>>(new Map());
    // Aktuellt frame-index per cykel-BILD-id = vad bilden visar JUST NU (pumpen
    // skriver). Nytt bild-id ⇒ nybakad bild på frame 0 ⇒ saknat index läses som
    // 0. GL-klicket och DOM-synken slår upp här (via shownCycleEvent) för att
    // öppna/visa exakt det event vars frame syns.
    const cycleFrameIndexRef = useRef<Map<string, number>>(new Map());

    // ── Z-växlingens bokföring (se konstanterna vid FRONT_SOURCE_ID) ──────────
    // klusterid → nyckeln som ligger överst i den högen just nu.
    const zFrontRef = useRef<Map<string, string>>(new Map());
    // Round-robin-pekare: klustret som bytte front förra ticken.
    const zLastClusterRef = useRef<string | null>(null);
    // Spegelkällans innehåll: nyckel → seq (stigande - nyast främjad ritas
    // överst inom spegeln, så intoningen alltid sker OVANPÅ förra fronten).
    const zMirrorRef = useRef<Map<string, number>>(new Map());
    const zSeqRef = useRef(1);
    // Pågående in-/uttoning (max en åt gången - takten är glesare än tonen).
    const zFadeRef = useRef<{ cancel: () => void; finish: () => void } | null>(null);
    // Nollställaren, kallad från pushPlainEvents när källdatan FAKTISKT byts
    // (dagbyte o.dyl.) - en spegelkopia från gamla datan ovanpå nya vore en
    // klassisk "rest". Sätts av z-växlingseffekten nedan.
    const clearZCycleRef = useRef<() => void>(() => {});

    // Lätta GL-prickar för multi-event-grupper UNDER zoom-gesten. I vila är listan
    // tom → DOM-brickorna ritar dem i stället (se visibleGroups). Egenskapen `count`
    // = antal event → ritas som GL-siffra ovanpå pricken. Inte viewport-gallrad —
    // billiga cirklar, hela landet ryms på GPU:n. Valt/gissat/guld hålls kvar som
    // DOM (mustShow) så deras rika kort/highlight funkar.
    const multiEventDotData = useMemo(() => {
        if (!isZooming) return [] as GeoJSON.Feature[];
        const nowMs = Date.now();
        const mustShow = (group: LinkEvent[]) =>
            !!selectedEvent && group.some(e => e.id === selectedEvent.id);
        const features: GeoJSON.Feature[] = [];
        for (const [key, group] of groups) {
            // Bara grupper som FAKTISKT är speciella (saved/userCreated/imminent…
            // = de som ritas som DOM-brickor i vila) ersätts av prickar under zoom.
            // Vanliga multi-event-grupper ligger numera i plain-events-lagret (dolda
            // → skrapas fram med penseln, precis som enskilda event) och ska INTE
            // poppa upp under zoom-gesten.
            if (!isSpecialGroup(group, key, nowMs)) continue;
            const imminent = groupStartsWithinHour(group, nowMs);
            // Multi-event-grupper OCH "inom 1 timme"-event (orange) blir prickar.
            if (group.length <= 1 && !imminent) continue;
            if (mustShow(group)) continue;            // valt/gissat/guld → alltid DOM
            const rep = group[0];
            if (!isValidLatLng(rep.lat, rep.lng)) continue;
            features.push({
                type: 'Feature',
                geometry: { type: 'Point', coordinates: [rep.lng!, rep.lat!] },
                // imminent → orange prick; count > 1 → siffra ovanpå.
                properties: { key, count: group.length, imminent },
            });
        }
        return features;
    }, [groups, isZooming, selectedEvent, isSpecialGroup]);
    const multiEventDotFeaturesRef = useRef<GeoJSON.Feature[]>([]);

    // ── "Skrapa fram"-markörer (de N närmaste pekaren) ────────────────────────
    // GL-brickorna börjar dolda (icon-opacity 0 via feature-state 'reveal'). Bara
    // ~REVEAL_SEED_COUNT syns från start (närmast mitten); i övrigt visas de
    // grupper ur urvalet NÄRMAST pekaren och följer hovern. Vi
    // räknar avstånden själva (billigt) och sätter feature-state direkt via nyckeln
    // — ingen queryRenderedFeatures (det var det som laggade).
    const revealSeedRef = useRef<Set<string>>(new Set());                 // vilo-uppsättningen (vid start: ~10 nära mitten; efter tap: N närmast trycket)
    // Tap-utgångspunkt (mobil-vänligt): trycker man på tom karta sätts denna geo-
    // punkt och vilo-uppsättningen blir de N närmaste BRICKORNA kring trycket — de
    // ligger kvar tills man trycker på nytt (panorering flyttar dem INTE). null =
    // inget tap ännu → vilo-uppsättningen följer kartmitten som förr.
    const revealAnchorPtRef = useRef<{ lng: number; lat: number } | null>(null);
    // Brickor man KLICKAT på stannar avslöjade (de "klistras fast") — annars föll en
    // bricka tillbaka till dold GL när man avmarkerade/bläddrade vidare och såg ut att
    // försvinna. Den valda visas som vit-kantad DOM-markör; när den lämnar valt läge
    // håller denna uppsättning kvar den i GL-lagret. GL-motsvarighet till revealedKeysRef.
    const revealStickyRef = useRef<Set<string>>(new Set());
    // MOLNHÅLET (#195, Josef 13/11: "där man hovrar ... ska också visas de 50
    // event som är över där ... bara där molnen skingrar sig"): brickorna i
    // hålet där molnen viker undan. Gäller på ALLA zoomar (Josef 13/11: "även
    // om det inte finns några moln", "även mobil"). Tänds av pumpReveal som
    // seedet. SEDAN 1/12 (#309) följer hålet INTE muspekaren - det flyttas bara
    // där man klickar eller håller, på datorn och mobilen, och bytet går en och
    // en (utils/cloudHoleSwap). Mängden är i tändordning, närmast först.
    const revealHoverRef = useRef<Set<string>>(new Set());
    // Hålets punkt och zoomen när den sattes: radien räknas på DEN zoomen, så
    // urvalet står still när man sedan zoomar eller panorerar.
    const cloudHolePtRef = useRef<{ lng: number; lat: number; zoom: number } | null>(null);
    // Det senast uträknade hålet (närmast först) och timern för bytet mot det.
    const cloudHoleTargetRef = useRef<string[]>([]);
    const cloudHoleSwapTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const revealCoordsRef = useRef<{ key: string; lng: number; lat: number; pop: boolean; fav: boolean }[]>([]); // platt lista för avstånd + populärrank
    const revealWrittenRef = useRef<Map<string, number>>(new Map());      // senast skrivet opacitetsvärde (skippa redundanta skrivningar)
    const revealRafRef = useRef<number | null>(null);
    const revealCleanupRef = useRef<null | (() => void)>(null);
    // Ref-wrappers så funktionerna (definierade nedan) kan kallas från syncPlainLayer
    // / map-load utan att hamna i temporal-dead-zone.
    const ensureRevealPumpRef = useRef<() => void>(() => {});
    const reapplyAllRevealRef = useRef<() => void>(() => {});
    const recomputeRevealSeedRef = useRef<() => void>(() => {});
    // Startar "vandringen": avslöjningen glider event-för-event från förra trycket
    // till den nya platsen (toLng/toLat). Sätts nedan.
    const startRevealTravelRef = useRef<(toLng: number, toLat: number) => void>(() => {});
    const revealTweenRef = useRef<number | null>(null); // rAF-id för marschen
    // Klustrets FAKTISKA position just nu (geo). Uppdateras varje marsch-cykel. Vid
    // ett nytt klick startar marschen härifrån (inte från destinationen) så avbrutna
    // marscher fortsätter smidigt från där brickorna faktiskt står.
    const revealMarchPtRef = useRef<{ lng: number; lat: number } | null>(null);
    // Tidsfönster (performance.now-ms) då auto-recenter av kameran ska hoppas över.
    // Sätts av dagbyte + kort-navigering (Nästa/Föregående/svep) — INTE av kart-
    // klicket (där ska den valda brickan tvärtom få bli synlig via recenter).
    const suppressAutoRecenterUntilRef = useRef(0);
    // FÖRSTA event-klicket per sidladdning zoomar in på eventet — man landar
    // lokalt där nyfikenheten är, i stället för att bli kvar i Sverige-vyn.
    // Bara en gång: senare klick står still som vanligt (recenter-logiken).
    // Zoomar aldrig UT (Math.max) och önske-klick räknas inte som event-klick.
    // Landar på FIRST_CLICK_SPAN_M tvärs över skärmen — brett nog att trakten och
    // grannevenemangen syns, i stället för den kvartersnivå zoom 13 gav.
    const firstClickZoomDoneRef = useRef(false);
    const zoomInOnFirstEventClick = (ev: { lat?: number | null; lng?: number | null }) => {
        if (firstClickZoomDoneRef.current) return;
        firstClickZoomDoneRef.current = true;
        const map = mapRef.current;
        if (!map || !isValidLatLng(ev.lat, ev.lng)) return;
        // Val-effektens recenter (körs efter klick-rendern) får inte avbryta
        // flygningen — ge den ett suppress-fönster som täcker animationen.
        suppressAutoRecenterUntilRef.current = performance.now() + 1200;
        // Lägg eventet på 40%-höjd (samma yta recenter siktar på) så brickan
        // hamnar ovanför kortet som öppnas av valet.
        const container = map.getContainer();
        const yOffset = container.clientHeight * (0.40 - 0.5);
        const targetZoom = zoomForSpan(container.clientWidth, ev.lat!, FIRST_CLICK_SPAN_M);
        map.flyTo({
            center: [ev.lng!, ev.lat!],
            zoom: Math.max(map.getZoom(), targetZoom),
            offset: [0, yOffset],
            duration: 900,
        });
    };

    // Baka (eller återanvänd) EN brick-bild. `icons` = ikon-kartan bilden slås
    // upp i — pushar skickar sin SNAPSHOT (se pushPlainEvents), annars den
    // levande refen. Utan snapshotten läste en pågående uppdelad bakning
    // usedIconsRef.current mitt i: landade en NY dags plainData under bakningen
    // missade resterande chunkar sina uppslag (info === undefined) och setData:n
    // landade med brickor vars bilder aldrig lagts till — osynlig bricka med
    // synlig etikett + "Image could not be loaded"-varningar (13/9).
    const bakeSingleIcon = useCallback((map: maplibregl.Map, id: string | undefined, icons?: typeof usedIconsRef.current) => {
        if (!id || map.hasImage(id)) return;
        const info = (icons ?? usedIconsRef.current).get(id);
        if (!info) return;
        // Storleken och upplösningen: se bakeBrickIcon.
        const bake = (photo?: BrickaPhoto | null) => bakeBrickIcon(info, photo);
        let baked = bakedIconsRef.current.get(id);
        if (!baked) {
            // BILDBRICKAN (#383): laddad bild → bakas in direkt. Annars bakas
            // symbolen nu (brickan får aldrig stå utan bild i lagret) och byts
            // på plats när miniatyren landat - samma mått, så updateImage
            // räcker. Laddar den inte (bucketen utan CORS, 404) står symbolen
            // kvar. Kastar bakningen ändå (smittad canvas) blir det symbolen.
            // Det skarpaste som laddat (#426): originalet om bildbrickan redan
            // bytts upp, annars miniatyren.
            let img: BrickaPhoto | null = null;
            if (info.photo) {
                const photoUrl = info.photo;
                img = bestBrickPhoto(photoUrl) ?? brickPhoto(photoUrl, (loaded) => {
                    let withPhoto: ReturnType<typeof bake> = null;
                    try { withPhoto = bake(bestBrickPhoto(photoUrl) ?? loaded); } catch { return; }
                    if (!withPhoto) return;
                    bakedIconsRef.current.set(id, withPhoto);
                    if (map.hasImage(id)) {
                        try { map.updateImage(id, withPhoto.data); } catch { /* stilbyte i skarven */ }
                    }
                });
            }
            let b: ReturnType<typeof bake> = null;
            try { b = bake(img); } catch { b = bake(null); }
            if (b) { bakedIconsRef.current.set(id, b); baked = b; }
        }
        if (baked) map.addImage(id, baked.data, { pixelRatio: baked.pixelRatio });
    }, []);
    // Ref-spegel så init-effektens styleimagemissing-nät (nedan) når den utan
    // att få callbacken som dep.
    const bakeSingleIconRef = useRef(bakeSingleIcon);
    bakeSingleIconRef.current = bakeSingleIcon;
    // SKARPA BILDBRICKOR (#426): när originalet till en bildbricka i bild har
    // landat bakas dess bild om på plats (samma mått, updateImage). Karusellerna
    // ("cycle:") visar en annan ram än ram 0 - deras pump bakar sina ramar om
    // ur originalet vid nästa byte (brickPhotoHiVersion).
    useEffect(() => onBrickPhotoHiLoaded((thumb) => {
        const map = mapRef.current;
        if (!map) return;
        const img = bestBrickPhoto(thumb);
        if (!img) return;
        for (const [id, info] of usedIconsRef.current) {
            if (info.photo !== thumb || id.startsWith('cycle:')) continue;
            let b: ReturnType<typeof bakeBrickIcon> = null;
            try { b = bakeBrickIcon(info, img); } catch { continue; }
            if (!b) continue;
            bakedIconsRef.current.set(id, b);
            if (map.hasImage(id)) {
                try { map.updateImage(id, b.data); } catch { /* stilbyte i skarven */ }
            }
        }
    }), []);
    // Baka bilderna som en uppsättning features faktiskt pekar på
    // (properties.icon). Under den streamade påfyllnaden kallas den per
    // delmängd, så bakningen sprids ut i stället för att blockera huvudtråden i
    // en enda lång svit innan första pricken ens kan synas.
    const bakeIconsFor = useCallback((map: maplibregl.Map, feats: PlainFeature[], icons?: typeof usedIconsRef.current) => {
        for (const f of feats) bakeSingleIcon(map, f.properties.icon as string | undefined, icons);
    }, [bakeSingleIcon]);

    // Starta en målnings-runda (pillen "Ritar ut eventen…" lever tills den är klar).
    // Returnerar arm(): koppla klart-lyssnarna — direkt för en enkel push, efter
    // SISTA delmängden för en stream (annars avslutar första delmängden rundan).
    // Klar = källans egen isSourceLoaded + en render-frame, med 'idle' som
    // säkerhetsnät om signalen uteblir.
    const beginPaintRound = useCallback((map: maplibregl.Map): (() => void) => {
        const prev = paintRoundRef.current;
        if (prev) { prev.canceled = true; prev.detach?.(); }
        // Efter latchen (pillen släckt för gott) drivs rundan BARA för målat-
        // kvittot onPaintRoundDone — pill-bokföringen (pendingPaintRef/
        // hasPaintedOnceRef/paintDoneNonce) rörs inte, så latch-effekten och
        // pillen beter sig exakt som innan kvittot fanns. (Tidigare kort-
        // slöts hela rundan här; då fanns ingen signal alls för när ett
        // dag→vecka-byte faktiskt målats.)
        const latched = paintLatchRef.current;
        const round: { canceled: boolean; detach?: () => void } = { canceled: false };
        paintRoundRef.current = round;
        if (!latched) pendingPaintRef.current = 1;
        return () => {
            if (round.canceled) return;
            const finish = () => {
                if (round.canceled) return;
                round.canceled = true;
                round.detach?.();
                if (!latched) {
                    pendingPaintRef.current = 0;
                    hasPaintedOnceRef.current = true;
                    setPaintDoneNonce(n => n + 1);
                }
                // Uppskjuten reveal-avstämning (se sync-effekten): nu är den
                // nya datan i källan — FÖRE kvittot, så landningspulsens
                // hålltid börjar med brickorna redan tända.
                if (reconcileAfterPaintRef.current) {
                    reconcileAfterPaintRef.current = false;
                    reconcileRevealRef.current();
                }
                onPaintRoundDoneRef.current?.();
            };
            const onData = (e: maplibregl.MapSourceDataEvent) => {
                if (e.sourceId === 'plain-events' && e.isSourceLoaded) map.once('render', finish);
            };
            const onIdle = () => finish();
            round.detach = () => { map.off('sourcedata', onData); map.off('idle', onIdle); };
            map.on('sourcedata', onData);
            map.once('idle', onIdle);
        };
    }, []);

    // Pusha plainFeaturesRef till källan. Den INITIALA påfyllnaden (källan tom →
    // tusentals nya) streamas i vågor så prickarna dyker upp pö om pö i stället
    // för i en enda smäll flera sekunder senare — utan extra nätverkshämtningar
    // (datan är redan här; det är bara utritningen som portioneras). Vågorna är
    // event-drivna (nästa skickas när förra bekräftats inne — se STREAM_-
    // kommentaren) och skickas som updateData({add})-diffar. Små ändringar
    // (dagbyte, cards-merge, poll) pushas som förr i en enda setData. instant =
    // hoppa över streamen (stilbyte: användaren har redan sett markörerna —
    // återställ allt direkt).
    const pushPlainEvents = useCallback((map: maplibregl.Map, opts?: { instant?: boolean }) => {
        const src = map.getSource('plain-events') as maplibregl.GeoJSONSource | undefined;
        if (!src) return;
        const target = plainFeaturesRef.current;
        // Ikon-SNAPSHOT för hela den här pushen: bakningen är uppdelad över
        // flera task-varv, och usedIconsRef kan hinna bytas av en nyare
        // plainData innan sista chunken bakat — se bakeSingleIcon.
        const iconsAtPush = usedIconsRef.current;
        // IDENTISKT innehåll → rör ingenting. Cards-/descriptions-mergarna (och
        // pollen var 30 s) bygger nya arrayer med samma GL-innehåll; utan denna
        // koll avbröt de den initiala våg-streamen (källan hade > STREAM_PREV_MAX
        // → direkt-spåret) och ersatte den med en monolitisk full setData — allt
        // "på en gång" igen, efter lång väntan. Nu fortsätter streamen ostörd
        // (och redan färdigmålad karta slipper meningslösa omtilingar). Kravet
        // på streamActive/full källa gör att en ÅTERSKAPAD källa (stilbyte:
        // pushedCount nollställd) aldrig skippas.
        const streamActive = streamCleanupRef.current != null;
        if (!opts?.instant &&
            samePlainFeatures(target, lastPushedTargetRef.current) &&
            (streamActive || pushedCountRef.current === target.length)) {
            // Källan visar redan exakt det här innehållet.
            return;
        }
        lastPushedTargetRef.current = target;
        // Innehållet byts på riktigt (identiska pushar returnerade ovan) - släck
        // z-växlingens spegel direkt så ingen kopia ur GAMLA datan ligger kvar
        // ritad ovanpå den nya (dagbytes-rester). Rotationen börjar om från de
        // naturliga topparna vid nästa tick.
        clearZCycleRef.current();
        if (streamCleanupRef.current) { streamCleanupRef.current(); streamCleanupRef.current = null; }
        const prevCount = pushedCountRef.current;
        // Latch-återöppning: hang-guarden kan ha satt eventsSettled (och släckt
        // pillen) INNAN någon data ens hunnit fram — landar den första riktiga
        // datamängden efter det ska "Ritar ut eventen…" tillbaka tills den målats.
        if (paintLatchRef.current && !opts?.instant && prevCount === 0 && target.length > 0) {
            paintLatchRef.current = false;
            hasPaintedOnceRef.current = false;
            setSymbolsPainted(false);
        }
        const setData = (feats: PlainFeature[]) => {
            src.setData({ type: 'FeatureCollection', features: feats as unknown as GeoJSON.Feature[] });
            pushedCountRef.current = feats.length;
        };
        if (target.length === 0) {
            // Inget att måla: avbryt ev. runda och knuffa latch-effekten (tom dag
            // släcker pillen via nothingToPaint-villkoret).
            const round = paintRoundRef.current;
            if (round) { round.canceled = true; round.detach?.(); paintRoundRef.current = null; }
            pendingPaintRef.current = 0;
            setData(target);
            setPaintDoneNonce(n => n + 1);
            // Tom push = "klar" direkt — även kvittot och en ev. uppskjuten
            // avstämning ska köras (en väntande lyssnare får aldrig hänga på
            // en runda som inte kommer).
            if (reconcileAfterPaintRef.current) {
                reconcileAfterPaintRef.current = false;
                reconcileRevealRef.current();
            }
            onPaintRoundDoneRef.current?.();
            return;
        }
        const arm = beginPaintRound(map);
        // Streama BARA den initiala påfyllnaden: källan (nästan) tom — högst några
        // användar-event som landade via sin snabbare poll — och en stor mängd nytt.
        // Allt annat — även en avbruten stream som får ny data (cards-merge mitt i,
        // prevCount = det som hunnit skickas) — går som en enda setData: kartan har
        // redan innehåll, tomma-kartan-problemet finns inte.
        if (opts?.instant || prevCount > STREAM_PREV_MAX || target.length - prevCount < STREAM_MIN_GROWTH) {
            if (opts?.instant) {
                // Stilbyte: användaren har redan sett markörerna — återställ direkt.
                bakeIconsFor(map, target, iconsAtPush);
                setData(target);
                arm();
                return;
            }
            // Dagbyte/poll/merge: brick-bakningen för en hel NY dags ikoner är
            // sidans tyngsta huvudtrådsjobb (sekunder i en enda task = INP >500 ms
            // på mobil — tappen som utlöste dagbytet satt fast bakom den). Baka i
            // tidsbudgeterade bitar med yields emellan.
            // NÄRA FÖRST + TIDIG setData (Josef 13/9, "borde gå supersnabbt när
            // datan redan är laddad"): setData:n väntade förut på att HELA landets
            // nya ikoner bakats klart (~150 nya bilder ≈ 2,6 s per dagbyte — mätt).
            // Nu bakas featuresen i och strax utanför VYN först och setData:n
            // skickas så snart de är klara — dagbytet syns där man tittar på
            // ~0,2–0,5 s. Resten bakar vidare i bakgrunden; en symbol utanför
            // vyn har inga tiles än, och panorerar man dit innan bakgrunds-
            // bakningen hunnit ikapp fångas den av styleimagemissing-nätet
            // (init-effekten) som bakar den på begäran.
            // Avbryts via streamCleanupRef precis som våg-streamen (ny push/stilbyte).
            const BAKE_BUDGET_MS = 10;
            // Budgeten prövas mellan slicarna — 25 ikoner/slice gav 170–350 ms-
            // tasks (en obakad bricka kostar ~7–17 ms: canvas + getImageData).
            // Små slices håller varje task nära budgeten; MessageChannel-yielden
            // är gratis, så totaltiden påverkas inte.
            const BAKE_SLICE = 3;
            // Vyns features först: bounds + 50 % marginal (täcker tile-bufferten
            // runt vyn). Utanför-vyn-ordningen spelar ingen roll.
            let ordered = target;
            let nearCount = target.length;
            try {
                const b = map.getBounds();
                const cx = (b.getWest() + b.getEast()) / 2;
                const cy = (b.getSouth() + b.getNorth()) / 2;
                const halfLng = (b.getEast() - b.getWest()) * 0.75;
                const halfLat = (b.getNorth() - b.getSouth()) * 0.75;
                const near: PlainFeature[] = [];
                const far: PlainFeature[] = [];
                for (const f of target) {
                    const [lng, lat] = f.geometry.coordinates;
                    (Math.abs(lng - cx) <= halfLng && Math.abs(lat - cy) <= halfLat ? near : far).push(f);
                }
                ordered = near.length === target.length ? target : [...near, ...far];
                nearCount = near.length; // 0 = inget i bild → setData direkt
            } catch { /* getBounds mitt i teardown — baka i target-ordning */ }
            let i = 0;
            let sent = false;
            let canceled = false;
            // Yield via MessageChannel — setTimeout stryps i dolda flikar (≥1 s
            // per hopp) och nästlade timeouts klampas till 4 ms; en message-post
            // gör varken eller, så bakningen blir klar snabbt även i bakgrunden.
            const yieldThen = (fn: () => void) => {
                const ch = new MessageChannel();
                ch.port1.onmessage = () => fn();
                ch.port2.postMessage(null);
            };
            // HELA target skickas (inte bara nära-delen) — källinnehållet är
            // alltid komplett, så reconcile-/skip-/pushedCount-logiken ser
            // exakt samma värld som före uppdelningen.
            const send = (): boolean => {
                // Källan kan ha återskapats under bakningen (stilbyte avbryter via
                // cleanup, men hängslen ändå) — hämta den levande källan.
                const liveSrc = map.getSource('plain-events') as maplibregl.GeoJSONSource | undefined;
                if (!liveSrc) return false;
                liveSrc.setData({ type: 'FeatureCollection', features: target as unknown as GeoJSON.Feature[] });
                pushedCountRef.current = target.length;
                arm();
                return true;
            };
            const bakeStep = () => {
                streamCleanupRef.current = null;
                if (canceled || mapRef.current !== map) return;
                const deadline = performance.now() + BAKE_BUDGET_MS;
                while (i < ordered.length && performance.now() < deadline) {
                    bakeIconsFor(map, ordered.slice(i, i + BAKE_SLICE), iconsAtPush);
                    i += BAKE_SLICE;
                }
                if (!sent && i >= nearCount) {
                    if (!send()) return; // källan borta (stilbyte) — afterLoad tar över
                    sent = true;
                }
                if (i < ordered.length) {
                    streamCleanupRef.current = () => { canceled = true; };
                    yieldThen(bakeStep);
                }
            };
            bakeStep();
            return;
        }
        // Strömordning: boostade features (användarskapade — alltid tända, sajtens
        // kärna) FÖRST så de hamnar i våg 1 och aldrig blinkar bort när setData:n
        // där ersätter den lilla förra pushen. Resten i target-ordning. Kanoniska
        // ordningen (vald-sist för prick-lagret) återställs vid nästa push med
        // FAKTISKT ändrat innehåll (dagbyte/val) — identiska pushar skippas ju.
        const boosted: PlainFeature[] = [];
        const rest: PlainFeature[] = [];
        for (const f of target) (f.properties.sortKey >= 100_000 ? boosted : rest).push(f);
        const ordered = boosted.length ? [...boosted, ...rest] : target;
        // Våg-streamen. sent = hur många av ordered som skickats; vågorna är
        // PREFIX-diffar (ordered[sent..next]) så källan alltid är ordered[0..sent].
        let sent = 0;
        let waveSize = STREAM_CHUNK_START;
        const sendWave = () => {
            streamCleanupRef.current = null;
            if (mapRef.current !== map) return;
            const liveSrc = map.getSource('plain-events') as maplibregl.GeoJSONSource | undefined;
            if (!liveSrc) return; // stilbyte mitt i — afterLoad gör en instant-push
            const next = Math.min(sent + waveSize, ordered.length);
            const slice = ordered.slice(sent, next);
            bakeIconsFor(map, slice, iconsAtPush);
            if (sent === 0) {
                // Våg 1 ERSÄTTER (setData) — den lilla förra pushen (user-event)
                // ligger redan först i ordered, så inget synligt försvinner.
                liveSrc.setData({ type: 'FeatureCollection', features: slice as unknown as GeoJSON.Feature[] });
            } else {
                liveSrc.updateData({ add: slice as unknown as GeoJSON.Feature[] });
            }
            pushedCountRef.current = next;
            sent = next;
            waveSize = Math.min(waveSize * 2, STREAM_CHUNK_MAX);
            if (sent >= ordered.length) {
                // NORMALISERING (5/8): tiles byggda av updateData-diffarna har
                // visat sig lämna trasiga interna index — queryRenderedFeatures
                // kastade "Out of bounds"/"feature index out of bounds" vid
                // mousemove/hover och setFeatureState vid tile-laddning, vilket
                // kunde upplevas som att kartan hakade/låste sig. En avslutande
                // FULL setData med exakt samma innehåll bygger om källans
                // buckets från rent läge; visuellt en no-op (gamla tiles ligger
                // kvar tills de nya är klara).
                liveSrc.setData({ type: 'FeatureCollection', features: ordered as unknown as GeoJSON.Feature[] });
                arm();
                return;
            }
            // Vänta tills vågen är INNE (källan laddad) + kort paus → nästa våg.
            // Timeout-fallback så en utebliven signal aldrig strandar streamen.
            let fired = false;
            let pauseTimer: ReturnType<typeof setTimeout> | null = null;
            const onData = (e: maplibregl.MapSourceDataEvent) => {
                if (e.sourceId === 'plain-events' && e.isSourceLoaded) proceed();
            };
            const fallbackTimer = setTimeout(() => proceed(), STREAM_WAVE_TIMEOUT_MS);
            const proceed = () => {
                if (fired) return;
                fired = true;
                map.off('sourcedata', onData);
                clearTimeout(fallbackTimer);
                pauseTimer = setTimeout(sendWave, STREAM_STEP_MS);
            };
            streamCleanupRef.current = () => {
                fired = true;
                map.off('sourcedata', onData);
                clearTimeout(fallbackTimer);
                if (pauseTimer) clearTimeout(pauseTimer);
            };
            map.on('sourcedata', onData);
        };
        sendWave();
    }, [bakeIconsFor, beginPaintRound]);

    // Installerar/uppdaterar GL-markörlagret: källa + bakade emoji-bilder + lager,
    // och pushar senaste datan. Idempotent — säker att kalla efter varje stilbyte
    // (setStyle rensar källor/bilder/lager, så de måste återinstalleras).
    // instant skickas vidare till pushen (stilbyte = återställ allt direkt,
    // ingen ny stream).
    // ── Etikett-spegelkällan ──────────────────────────────────────────────────
    // 'plain-events-labels' innehåller BARA tända, ej passerade grupper (se
    // v2MapLabel för varför textkollisionen kräver en egen källa). Byggs alltid
    // om i sin helhet ur plainFeaturesRef ∩ revealWrittenRef — aldrig
    // inkrementellt, annars strandar etiketter för utbytta/släckta grupper.
    // Debouncad: migrations-animationen skriver reveal-ramper varje frame och
    // etiketterna ska landa när brickorna satt sig, inte fladdra under resan.
    const LABEL_SYNC_DEBOUNCE_MS = 200;
    const labelSyncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    // Senast skrivna spegelinnehållet (signatur). setData på en symbol-källa
    // byter ut dess tiles, och varje byte är ett fönster där motorbuggen i
    // safeQuery-kommentaren kan slå till — skriv därför BARA när innehållet
    // faktiskt ändrats. Nollas när källan (åter)skapas i syncPlainLayer.
    const labelSigRef = useRef<string | null>(null);
    // Spegelkällans senaste innehåll (texten för den ram som VISAS, sidan per
    // bricka): tryck på texten (#401) prövas mot det som faktiskt står där.
    const labelFeatsRef = useRef<PlainFeature[]>([]);
    // Bildtexternas klistriga lägen per nyckel (#406): det förra läget prövas
    // först vid nästa synk, så texten står kvar där den hamnat.
    const photoAnchorRef = useRef<Map<string, string>>(new Map());
    const syncLabelSource = useCallback(() => {
        labelSyncTimerRef.current = null;
        const map = mapRef.current;
        // styleLoadedRef, inte styleReady/isStyleLoaded: den senare är false så
        // fort någon källa tilar, och då TAPPADES den schemalagda syncen
        // (timern är redan nollad) — spegeln stod stale tills nästa skrivning.
        if (!map || !styleLoadedRef.current) return;
        try {
            const src = map.getSource('plain-events-labels') as maplibregl.GeoJSONSource | undefined;
            if (!src) return;
            // Cyklande grupper: skriv över rep-etiketten med DEN VISADE framens
            // event (samma uppslag som klicket använder) — texten följer emojin.
            // TITLARNA VÄXER MOT MITTEN (#262): varje bricka får sin sida av
            // bilden (kontraktets titleSide) - titellagren provar lägena inåt
            // först i kanterna. Räknas om vid varje synk; moveend schemalägger
            // en, så sidan följer med när kartan panorerats.
            const canvasW = map.getCanvas().clientWidth;
            const nowMs = Date.now();
            const shown = labelFeaturesFrom(plainFeaturesRef.current, revealWrittenRef.current).map(f => {
                const [lng, lat] = f.geometry.coordinates;
                const pt = map.project([lng, lat]);
                const side = titleSide(pt.x - canvasW / 2, canvasW);
                const rot = cycleRotationsRef.current.get(f.properties.key);
                const ev = rot && rot.icon === f.properties.icon
                    ? shownCycleEvent(rot, cycleFrameIndexRef.current, groupsRef.current.get(f.properties.key) ?? [])
                    : null;
                return { f: { ...f, properties: { ...f.properties, ...(ev ? eventLabels(ev.title, ev.category, labelTimeWithInfo(ev, nowMs, popularOpenRef.current)) : {}), [TITLE_SIDE_PROP]: side } }, pt, side };
            });
            // BILDTEXTERNA STÅR RAKT OCH STÅR KVAR (#406): varje bildbrickas
            // text får ett klistrigt läge (stickyPhotoAnchors, testad) - det
            // förra om det fortfarande är fritt från brickorna (samma krockrutor
            // som krocklagren) och från bildtexter med högre prioritet, annars
            // första fria raka läget. Lagret provar det först (PHOTO_ANCHOR_PROP).
            const zoomNow = map.getZoom();
            const textPx = interpolateZoomStops(LABEL_TEXT_SIZE_STOPS, zoomNow);
            const glIcon = interpolateZoomStops(GL_ICON_SIZE_STOPS, zoomNow);
            const obstacles: LabelBox[] = [];
            const photoCands: PhotoAnchorCandidate[] = [];
            const canvasH = map.getCanvas().clientHeight;
            for (const { f, pt, side } of shown) {
                const p = f.properties;
                // SKARPA BILDBRICKOR (#426): bildbrickor i bild begär originalet
                // (karusellerna för varje ram). Laddas en gång per bild; när det
                // landat bakas brickan om (onBrickPhotoHiLoaded).
                if (p.big && inViewForHi(pt.x, pt.y, canvasW, canvasH)) {
                    const rot = cycleRotationsRef.current.get(p.key);
                    if (rot?.photo && rot.icon === p.icon) {
                        for (const fr of rot.frames) if (fr.photo) requestBrickPhotoHi(fr.photo);
                    } else {
                        const photo = usedIconsRef.current.get(p.icon)?.photo;
                        if (photo) requestBrickPhotoHi(photo);
                    }
                }
                const sel = p.sortKey >= 1_000_000;
                const icon = p.big ? glIcon * PHOTO_BRICKA_SCALE : glIcon;
                const put = (b: LabelBox) => obstacles.push({ x0: b.x0 + pt.x, x1: b.x1 + pt.x, y0: b.y0 + pt.y, y1: b.y1 + pt.y });
                put(obstacleBoxAt(LABEL_BODY_BOX, sel ? SELECTED_OBSTACLE_ICON_SIZE : icon));
                if (p.count > 1) put(obstacleBoxAt(LABEL_BADGE_BOX, icon));
                for (let i = 0; i < Math.min(p.sat ?? 0, LABEL_SAT_BOXES.length); i++) put(obstacleBoxAt(LABEL_SAT_BOXES[i], icon));
                if (p.big && !sel) photoCands.push({ key: p.key, x: pt.x, y: pt.y, ...labelHitSize(p, textPx), side, prio: p.sortKey });
            }
            const sticky = stickyPhotoAnchors(photoCands, obstacles, photoAnchorRef.current, textPx);
            for (const [k, a] of sticky) photoAnchorRef.current.set(k, a);
            const feats = shown.map(({ f }) => {
                const a = sticky.get(f.properties.key);
                return a ? { ...f, properties: { ...f.properties, [PHOTO_ANCHOR_PROP]: a } } : f;
            });
            labelFeatsRef.current = feats;
            // Titlarna visas på ALLA etikett-zoomar sedan 7/10 kväll (titel
            // före kategori när den får plats) — signaturen bär alltid båda
            // fälten, och sedan #262 brickans sida. (Zoom-tiern C/T vid z13
            // gick med steg-uttrycket.)
            // Tidschipen (#383) måste finnas som bilder innan texten som pekar
            // på dem når källan. Före signaturkollen: ett stilbyte kan ha
            // rensat bilderna utan att texten ändrats.
            if (!map.hasImage(CHIP_NONE_IMAGE)) {
                try { map.addImage(CHIP_NONE_IMAGE, { width: 1, height: 1, data: new Uint8Array(4) }); } catch { /* finns redan */ }
            }
            ensureChipImage(map, CHIP_FREE_IMAGE, 'Gratis', CHIP_FREE_BG, CHIP_FREE_INK);
            for (const f of feats) {
                // Alla brickor med tidschip, inte bara bildbrickorna (#425).
                if (f.properties.labelChip) ensureChipImage(map, chipTimeImageId(f.properties.labelChip), f.properties.labelChip, CHIP_TIME_BG, CHIP_TIME_INK);
            }
            const sig = feats.map(f => `${f.properties.key}${f.properties.labelCat}${f.properties.labelTitle}${f.properties.labelTime}${f.properties.labelSoon ? 1 : 0}${f.properties[TITLE_SIDE_PROP]}${f.properties.sat ?? 0}${(f.properties as Record<string, unknown>)[PHOTO_ANCHOR_PROP] ?? ''}`).join('');
            if (sig === labelSigRef.current) return;
            labelSigRef.current = sig;
            src.setData({ type: 'FeatureCollection', features: feats as unknown as GeoJSON.Feature[] });
        } catch { /* kartan/källan riven — nästa syncPlainLayer bygger om */ }
    }, []);
    const scheduleLabelSync = useCallback(() => {
        if (labelSyncTimerRef.current != null) return;
        labelSyncTimerRef.current = setTimeout(syncLabelSource, LABEL_SYNC_DEBOUNCE_MS);
    }, [syncLabelSource]);
    const scheduleLabelSyncRef = useRef(scheduleLabelSync);
    scheduleLabelSyncRef.current = scheduleLabelSync;

    // ── Etikett-toggeln ───────────────────────────────────────────────────────
    // Ett klick som skulle tända EXAKT samma brickor som redan är tända (samma
    // 50 närmast) ändrar inget på kartan — då togglas etiketterna av/på i
    // stället (ägarbeslut 25/8). Togglet är fördröjt förbi dubbeltapp-fönstret
    // så det aldrig krockar med periodväxeln; ett nytt mål (riktig resa)
    // skrotar väntande toggle och återställer etiketterna synliga.
    const labelsHiddenRef = useRef(false);
    const labelToggleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const applyLabelVisibility = useCallback(() => {
        const map = mapRef.current;
        if (!map || isZoomingRef.current) return;
        for (const id of LABEL_TOGGLE_LAYER_IDS) {
            if (layerExists(map, id)) map.setLayoutProperty(id, 'visibility', labelsHiddenRef.current ? 'none' : 'visible');
        }
    }, []);

    const syncPlainLayer = useCallback((opts?: { instant?: boolean }) => {
        const map = mapRef.current;
        // styleLoadedRef (stil-objektet laddat), inte styleReady/isStyleLoaded
        // (false även under tile-laddning) — annars svaldes hela pushar, se
        // ref-deklarationen.
        if (!map || !styleLoadedRef.current) return;
        try {
            if (!map.getSource('plain-events')) {
                // promoteId: 'key' → feature-state kan adresseras via gruppnyckeln
                // (reveal-systemet sätter icon-opacity per markör).
                map.addSource('plain-events', { type: 'geojson', data: { type: 'FeatureCollection', features: [] }, promoteId: 'key' });
                // Färsk (tom) källa → nollställ push-räknaren så nästa push vet
                // att den fyller från noll (stilbyte återskapar källan).
                pushedCountRef.current = 0;
            }
            // Ikonbakningen sker i pushPlainEvents (per delmängd under streamen).
            // Brickorna: ALLA event syns på ALLA zoomnivåer (allow-overlap +
            // ignore-placement = ingen avkrockning) så man alltid ser var man kan
            // klicka — även i hela-Sverige-vyn. Det är ett GPU-lager, så även
            // tusentals brickor är billiga att rita.
            if (!layerExists(map, 'plain-events')) {
                map.addLayer({
                    id: 'plain-events',
                    type: 'symbol',
                    source: 'plain-events',
                    layout: {
                        'icon-image': ['get', 'icon'],
                        // Spetsen (nederkanten av bilden) på koordinaten.
                        'icon-anchor': 'bottom',
                        'icon-allow-overlap': true,
                        'icon-ignore-placement': true,
                        // Storlek matchad mot DOM-brickorna (~38px kropp) så enskilda
                        // GL-event och fler-event-grupper (DOM) ser lika stora ut.
                        'icon-size': zoomStopsExpr(GL_ICON_SIZE_STOPS),
                        // Fler-event-brickor (count>1) ritas ÖVERST och hamnar först i
                        // queryRenderedFeatures — sort-key = antal event → ju fler, desto
                        // högre upp i staplingen (och lättast att träffa). Den VALDA
                        // gruppens sortKey är count + 1e6 → alltid allra överst.
                        'symbol-sort-key': ['coalesce', ['get', 'sortKey'], ['get', 'count']],
                        'symbol-z-order': 'auto',
                    },
                    paint: {
                        // Dold tills reveal-systemet tonar in den (feature-state 'reveal').
                        // "Har varit"-grupper visar ALDRIG bricka — de står som sin prick.
                        'icon-opacity': BRICKA_OPACITY_EXPR,
                        'icon-opacity-transition': { duration: 0, delay: 0 },
                    },
                });
                // Lagret (om)skapades → feature-state är tomt (setStyle rensar det).
                // Glöm vad som skrivits och skriv om seed + ev. levande penseldrag.
                revealWrittenRef.current.clear();
                // Bilderna nybakas efter stilbytet (frame 0) — nollställ frame-
                // indexen så klick-uppslaget matchar det som faktiskt visas.
                cycleFrameIndexRef.current.clear();
                reapplyAllRevealRef.current();
                ensureRevealPumpRef.current();
            }
            // Z-växlingens spegelkälla/-lager: brickan som roterats fram ritas en
            // gång till OVANPÅ brick-lagret (skapas direkt efter → hamnar över det
            // i ritordningen; etikett-topplagret läggs sist och stannar överst).
            // promoteId 'key' → in-/uttoningen skrivs som feature-state 'zop'.
            if (!map.getSource(FRONT_SOURCE_ID)) {
                map.addSource(FRONT_SOURCE_ID, { type: 'geojson', data: { type: 'FeatureCollection', features: [] }, promoteId: 'key' });
                // Färsk (tom) källa (stilbyte rensar även feature-state) → glöm
                // fronter/spegelinnehåll så bokföringen matchar det som ritas.
                clearZCycleRef.current();
            }
            if (!layerExists(map, FRONT_LAYER_ID)) {
                map.addLayer({
                    id: FRONT_LAYER_ID,
                    type: 'symbol',
                    source: FRONT_SOURCE_ID,
                    layout: {
                        // Samma bakade bild och mått som huvudlagret - kopian ska
                        // lägga sig exakt över sin bricka.
                        'icon-image': ['get', 'icon'],
                        'icon-anchor': 'bottom',
                        'icon-allow-overlap': true,
                        'icon-ignore-placement': true,
                        'icon-size': zoomStopsExpr(GL_ICON_SIZE_STOPS),
                        // Nyast främjad överst inom spegeln (intoningen sker ovanpå
                        // förra fronten, som ligger kvar tills tonen är klar).
                        'symbol-sort-key': ['coalesce', ['get', 'seq'], 0],
                        'symbol-z-order': 'auto',
                        'visibility': isZoomingRef.current ? 'none' : 'visible',
                    },
                    paint: {
                        // Dold tills z-pumpen tonar in den (default 0 = ingen blink
                        // mellan setData och första state-skrivningen). Tonövergången
                        // sköts av pumpens rAF-ramp, inte av en paint-transition.
                        'icon-opacity': ['coalesce', ['feature-state', 'zop'], 0],
                        'icon-opacity-transition': { duration: 0, delay: 0 },
                    },
                });
            }
            // "+N"-badgen (vit pill + mörk siffra i övre högra hörnet) är BAKAD
            // i brick-bilden (se v2MapBricka) — inget eget lager. Ett separat
            // lager ritas i sin helhet OVANPÅ alla brickor, så skymda grannars
            // siffror målades ovanpå brickan framför (siffror i hög vid trängsel
            // och utzoomat läge). Inbakad följer siffran brickans stapling,
            // reveal-opacity och synlighetsväxlar av sig själv.
            // Etikettlagret: text under brickspetsen — kategorinamn vid mellan-
            // zoom, kapad titel från z13 (samma stopp som icon-size-toppen =
            // stads-/gatuzoom). Läser SPEGELKÄLLAN (bara tända grupper, se
            // syncLabelSource) så textkollisionen aldrig ser släckta etiketter —
            // de skulle annars tränga undan baskartans ortsnamn. Brickan ligger
            // orörd i sitt eget lager (allow-overlap); etiketten viker själv vid
            // trängsel. Ingen klickyta — klickvägen (pickHoverKey) läser bara
            // brick-features, aldrig etiketterna.
            if (!map.getSource('plain-events-labels')) {
                map.addSource('plain-events-labels', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
                // Färsk (tom) källa → glöm signaturen så nästa sync skriver.
                labelSigRef.current = null;
            }
            // Två lager ur samma spegel: botten (alla utom valda) läggs FÖRE
            // brick-lagret i ritordningen — texten hamnar under brickorna;
            // toppen (bara den valda gruppens etikett) läggs sist, ovanpå.
            // Spärren under spetsen (#196) - en genomskinlig bild som titellagret
            // bär. Stilbyten rensar bilderna, därför här och inte en gång.
            if (!map.hasImage(LABEL_SLOT_IMAGE)) {
                try {
                    map.addImage(LABEL_SLOT_IMAGE, {
                        width: LABEL_SLOT_SIZE_PX, height: LABEL_SLOT_SIZE_PX,
                        data: new Uint8Array(LABEL_SLOT_SIZE_PX * LABEL_SLOT_SIZE_PX * 4),
                    });
                } catch { /* finns redan */ }
            }
            // Chipen i bildbrickornas etikett (#383): platshållaren och Gratis
            // finns alltid, tidschipen läggs in av etikettsynken.
            if (!map.hasImage(CHIP_NONE_IMAGE)) {
                try { map.addImage(CHIP_NONE_IMAGE, { width: 1, height: 1, data: new Uint8Array(4) }); } catch { /* finns redan */ }
            }
            ensureChipImage(map, CHIP_FREE_IMAGE, 'Gratis', CHIP_FREE_BG, CHIP_FREE_INK);
            for (const layerId of LABEL_LAYER_IDS) {
                if (map.getLayer(layerId)) continue;
                const isTop = layerId === 'plain-events-labels-top';
                // Titellagret (och den valda gruppens -top) visar TITELN på
                // alla zoomar; bas-lagret visar KATEGORIN och vinner bara när
                // titeln inte fick plats (se LABEL_LAYER_IDS-kommentaren —
                // zoom-steget vid z13 är ersatt 7/10 kväll).
                const isTitle = layerId === 'plain-events-labels-titles' || isTop;
                const placement: maplibregl.SymbolLayerSpecification['layout'] = isTitle
                    ? {
                        // Under, höger, vänster, över, sedan snett under/över -
                        // första plats som är fri (#196, #204). I bildens
                        // kanter inåt först (#262, brickans `side`).
                        // Den valda (-top) bara under spetsen: brickan är
                        // dubbelt så stor och täcker sidorna och över (#270).
                        // Bildbrickorna (#383, `big`): alla lägen, uppskalade
                        // efter den större kroppen (plainTitleAnchorOffsets).
                        'text-variable-anchor-offset': (isTop ? selectedTitleAnchorOffsetsBySide() : plainTitleAnchorOffsets()) as unknown as ReturnType<typeof titleAnchorOffsets>,
                        'text-justify': 'auto',
                        // Spärren mot kategorin för samma bricka (se LABEL_SLOT_IMAGE).
                        // Valfri (#204): är platsen under spetsen tagen av en
                        // grannbricka ska titeln ändå kunna stå vid sidan.
                        ...(isTop ? {} : {
                            'icon-image': LABEL_SLOT_IMAGE,
                            'icon-anchor': 'center' as const,
                            'icon-offset': [0, LABEL_SLOT_OFFSET_PX],
                            'icon-optional': true,
                        }),
                    }
                    : {
                        // Spetsen (icon-anchor bottom) står på koordinaten → texten
                        // börjar strax under den; krockar aldrig med "+N"-badgen
                        // som sitter uppe till höger.
                        'text-anchor': LABEL_CAT_PLACEMENT[0],
                        'text-offset': [LABEL_CAT_PLACEMENT[1][0], LABEL_CAT_PLACEMENT[1][1]],
                    };
                map.addLayer({
                    id: layerId,
                    type: 'symbol',
                    source: 'plain-events-labels',
                    // Kategorierna är brus i Sverige-vyn; titlarna får stå på alla
                    // zoomar (#196) - kollisionen väljer de som får plats.
                    ...(isTitle ? {} : { minzoom: LABEL_CAT_MIN_ZOOM }),
                    // Vald grupp = sortKey ≥ 1e6 (samma gräns som brick-staplingen).
                    filter: isTop
                        ? ['>=', ['coalesce', ['get', 'sortKey'], 0], 1_000_000]
                        : ['<', ['coalesce', ['get', 'sortKey'], 0], 1_000_000],
                    layout: {
                        // Titeln + tidsraden under den när eventet börjar inom 5 h (#270).
                        'text-field': (isTitle ? titleTextField() : ['get', 'labelCat']) as maplibregl.ExpressionSpecification,
                        'text-font': ['Open Sans Bold'],
                        'text-size': zoomStopsExpr(LABEL_TEXT_SIZE_STOPS),
                        ...placement,
                        // Texter med tidsrad får en hel rad för tid · arrangör · pris (#419).
                        'text-max-width': labelMaxWidthExpr() as maplibregl.DataDrivenPropertyValueSpecification<number>,
                        // Placeringen sker i STIGANDE sort-key-ordning (lägst
                        // placeras först och vinner kollisionen) — negationen ger
                        // boostat/stora grupper etikettprioritet, spegelvänt
                        // mot brick-lagrets högst-överst-ritordning.
                        // Bildbrickornas text placeras före de vanliga (#406):
                        // deras klistriga läge räknas bara mot brickorna och
                        // andra bildtexter, så de ska inte förlora platsen till
                        // en vanlig titel som råkade placeras först.
                        'symbol-sort-key': ['*', -1, ['+', ['coalesce', ['get', 'sortKey'], ['get', 'count']], ['case', ['boolean', ['get', 'big'], false], 500_000, 0]]],
                        'visibility': (isZoomingRef.current || labelsHiddenRef.current) ? 'none' : 'visible',
                    },
                    paint: {
                        'text-color': '#ffffff',
                        // Mjuk mörkgrå halo (inte blå, inte svart): texten ska läsas
                        // som en neutral skylt utan att kanten dominerar.
                        'text-halo-color': 'rgba(51,65,85,0.8)',
                        'text-halo-width': 2,
                        // past/reveal är redan bortfiltrerade ur spegelkällan —
                        // kvar är bara emoji-radens nedtoning.
                        // Den valdas titel står i DOM-kortet under brickan
                        // (#377) - lagret placeras fortfarande, så grannarnas
                        // titlar viker undan platsen, men ritar ingenting.
                        'text-opacity': isTop ? 0 : DIM_FACTOR_EXPR,
                    },
                }, isTop ? undefined : 'plain-events');
            }
            // KROCKLAGREN (#204, se LABEL_OBSTACLE_LAYER_ID): osynliga rutor över
            // de tända brickornas kropp och "+N"-pill, direkt under brick-lagret
            // = ovanför titel- och kategorilagren, så de placeras före texten och
            // texten viker undan. allow-overlap: rutorna står alltid kvar;
            // ignore-placement false: de skrivs in i krockindexet.
            // Bildcirklarna (#383) får var sin ruta, filtrerad på antalet
            // cirklar; de finns bara på bildbrickor och växer som pillen.
            const obstacles: { id: string; image: string; icon: ReturnType<typeof obstacleIcon>; badgeOnly: boolean; filter?: maplibregl.FilterSpecification }[] = [
                { id: LABEL_OBSTACLE_LAYER_ID, image: LABEL_OBSTACLE_IMAGE, icon: obstacleIcon(LABEL_BODY_BOX), badgeOnly: false },
                { id: LABEL_OBSTACLE_BADGE_LAYER_ID, image: LABEL_OBSTACLE_BADGE_IMAGE, icon: obstacleIcon(LABEL_BADGE_BOX), badgeOnly: true },
                ...LABEL_SAT_BOXES.map((box, i) => ({
                    id: LABEL_OBSTACLE_SAT_LAYER_IDS[i], image: LABEL_OBSTACLE_SAT_IMAGES[i], icon: obstacleIcon(box), badgeOnly: true,
                    filter: ['>', ['coalesce', ['get', 'sat'], 0], i] as maplibregl.FilterSpecification,
                })),
            ];
            for (const o of obstacles) {
                if (!map.hasImage(o.image)) {
                    try {
                        map.addImage(o.image, { width: o.icon.width, height: o.icon.height, data: new Uint8Array(o.icon.width * o.icon.height * 4) });
                    } catch { /* finns redan */ }
                }
                if (map.getLayer(o.id)) continue;
                map.addLayer({
                    id: o.id,
                    type: 'symbol',
                    source: 'plain-events-labels',
                    // Pillen bakas bara på grupper (count > 1, deriveGroupBrick).
                    ...(o.filter ? { filter: o.filter } : o.badgeOnly ? { filter: ['>', ['coalesce', ['get', 'count'], 1], 1] as maplibregl.FilterSpecification } : {}),
                    layout: {
                        'icon-image': o.image,
                        'icon-anchor': 'top-left',
                        // Skalas med icon-size, precis som brickan.
                        'icon-offset': o.icon.offset,
                        // Den valda brickans kropp är dubbelt så stor (#270):
                        // rutan över den växer med, pillens ruta gör det inte.
                        // Bildbrickorna (#383) är större: båda rutorna växer med.
                        'icon-size': (o.badgeOnly ? badgeObstacleIconSizeExpr() : obstacleIconSizeExpr()) as maplibregl.ExpressionSpecification,
                        'icon-padding': 0,
                        'icon-allow-overlap': true,
                        'icon-ignore-placement': false,
                        'visibility': (isZoomingRef.current || labelsHiddenRef.current) ? 'none' : 'visible',
                    },
                    paint: { 'icon-opacity': 0 },
                }, 'plain-events');
            }
            // Prick-lagret = "nål"-läget UNDER zoom-gesten (visas av showNeedles,
            // göms av showBricks). Vilar dolt — i vila syns brickorna. Cirklar
            // kräver inga glyph-/krock-beräkningar, så zoom-animationen blir billig.
            // (INTRO-GLÖDEN — en bred suddig halo under varje prick, tänd bara
            //  under intron — är borttagen 31/8 med intro-kameran.)
            if (!map.getLayer('plain-events-dots')) {
                map.addLayer({
                    id: 'plain-events-dots',
                    type: 'circle',
                    source: 'plain-events',
                    layout: { 'visibility': 'visible' },
                    paint: {
                        'circle-radius': DOT_RADIUS_EXPR,
                        // Nål-pricken får eventets KATEGORIFÄRG (mörk standard för stora källor).
                        'circle-color': ['coalesce', ['get', 'color'], '#1e293b'],
                        'circle-stroke-color': '#ffffff',
                        'circle-stroke-width': DOT_RING_EXPR,
                        // ALLA prickar synliga (oberoende av reveal-state) under zoom,
                        // men i vila (när vi inte zoomar) döljs de som är avslöjade (har
                        // bricka). Passerade grupper är ALLTID prick (dämpad till 50 %).
                        'circle-opacity': isZoomingRef.current ? PAST_DIM_EXPR : DOT_REST_OPACITY_EXPR,
                        'circle-stroke-opacity': isZoomingRef.current ? ['*', 0.9, PAST_DIM_EXPR] : DOT_REST_STROKE_OPACITY_EXPR,
                        'circle-opacity-transition': { duration: 0, delay: 0 },
                        'circle-stroke-opacity-transition': { duration: 0, delay: 0 },
                    },
                });
            }
            // Prickarna under ALLA etikettlager (#204, Josef 13/11: "vi måste göra
            // så att texten är över sådana eventprickar") - och därmed under
            // brickorna som förut. Förr låg de direkt under brick-lagret, alltså
            // ovanpå titlarna, och en släckt grannprick kunde täcka texten.
            if (map.getLayer('plain-events-dots')) {
                const under = map.getLayer(LABEL_LAYER_IDS[0]) ? LABEL_LAYER_IDS[0]
                    : map.getLayer('plain-events') ? 'plain-events' : undefined;
                if (under) map.moveLayer('plain-events-dots', under);
            }
            // Pusha datan — stor initial påfyllnad streamas i delmängder (pö om
            // pö), små ändringar går som en enda setData. Ladda-pillen i JSX:en
            // följer rundan via pendingPaintRef/paintDoneNonce.
            pushPlainEvents(map, opts);
            // Spegelkällan byggs om när datan bytts ut (stilbyte återskapar den
            // tom — debounce-fönstret hinner både denna push och reveal-skrivarna).
            scheduleLabelSyncRef.current();

            // Multi-event- & "inom 1 timme"-prickar. Egen lätt cirkel-källa/lager —
            // INGEN clustering. Svart fyllning (orange för "inom 1 timme"), liten
            // radie, vit kant. Siffran ritas av symbol-lagret nedan (egen GL-text).
            if (!map.getSource('multi-event-dots')) {
                map.addSource('multi-event-dots', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
            }
            if (!map.getLayer('multi-event-dots')) {
                map.addLayer({
                    id: 'multi-event-dots',
                    type: 'circle',
                    source: 'multi-event-dots',
                    // Synlig BARA under zoom-gesten (i vila ritar DOM-brickorna dem).
                    layout: { 'visibility': isZoomingRef.current ? 'visible' : 'none' },
                    paint: {
                        'circle-radius': 6,
                        // "Inom 1 timme" → orange (matchar DOM-brickans ram), annars svart.
                        'circle-color': ['case', ['get', 'imminent'], '#f97316', '#000000'],
                        'circle-stroke-color': '#ffffff',
                        'circle-stroke-width': 1.5,
                    },
                });
            }
            // Siffer-badge uppe till höger om pricken (antal event i gruppen). Kräver
            // glyfer (satellitstilen har fått ett glyf-endpoint). Blockeras fonten
            // visas pricken ändå, bara utan siffra.
            if (!map.getLayer('multi-event-dots-count')) {
                map.addLayer({
                    id: 'multi-event-dots-count',
                    type: 'symbol',
                    source: 'multi-event-dots',
                    layout: {
                        'visibility': isZoomingRef.current ? 'visible' : 'none',
                        // Siffra bara för fler-event-grupper; enstaka "inom 1 timme"
                        // (count = 1) får ingen "1"-text, bara den orange pricken.
                        'text-field': ['case', ['>', ['get', 'count'], 1], ['to-string', ['get', 'count']], ''],
                        'text-font': ['Open Sans Bold'],
                        'text-size': 11,
                        'text-anchor': 'bottom-left',
                        'text-offset': [0.5, -0.5],
                        'text-allow-overlap': true,
                        'text-ignore-placement': true,
                    },
                    paint: {
                        'text-color': '#ffffff',
                        'text-halo-color': '#000000',
                        'text-halo-width': 1.5,
                    },
                });
            }
            const multiSrc = map.getSource('multi-event-dots') as maplibregl.GeoJSONSource | undefined;
            multiSrc?.setData({ type: 'FeatureCollection', features: multiEventDotFeaturesRef.current });
            // Återuppta reveal-loopen så ev. köade/permanenta avslöjningar skrivs.
            ensureRevealPumpRef.current();
        } catch (err) {
            console.warn('Kunde inte synka GL-markörlagret', err);
        }
    }, [pushPlainEvents]);
    const syncPlainLayerRef = useRef(syncPlainLayer);
    syncPlainLayerRef.current = syncPlainLayer;

    // Räkna hur många reveal-markörer som FAKTISKT är tända just nu (write-cachen,
    // op > 0.5) och logga. Fler än REVEAL_VISIBLE_WARN = något läcker (t.ex. strandade
    // brickor) → console.warn så det syns direkt i konsolen. Anropas vid settle-punkter
    // (marsch klar, vilo-reconcile, seed-omräkning).
    const reportRevealCount = useCallback((ctx: string) => {
        let lit = 0;
        revealWrittenRef.current.forEach(op => { if (op > 0.5) lit++; });
        if (lit > REVEAL_VISIBLE_WARN) {
            console.warn(`⚠️ [reveal] ${lit} eventmarkörer synliga (${ctx}) — över ${REVEAL_VISIBLE_WARN}, något behöver korrigeras`);
        } else {
            console.log(`[reveal] ${lit} eventmarkörer synliga (${ctx})`);
        }
    }, []);

    // ── Reveal/pensel-loopen ──────────────────────────────────────────────────
    // Skriv ETT reveal-opacitetsvärde till GL-lagret — men bara när värdet
    // faktiskt ändrats (write-cachen revealWrittenRef skippar redundanta
    // setFeatureState-anrop). Delas av vilo-loopen (pumpReveal) och migrationen
    // (startRevealTravel). OBS: reapplyAllReveal skriver medvetet med en egen,
    // hårdare regel (force-tänd) och ska INTE gå via den här helpern.
    const writeReveal = useCallback((key: string, op: number) => {
        const map = mapRef.current;
        if (!map) return;
        const written = revealWrittenRef.current;
        const prev = written.get(key);
        if (prev === undefined ? op > 0.0001 : Math.abs(op - prev) > 0.004) {
            try { map.setFeatureState({ source: 'plain-events', id: key }, { reveal: op }); } catch { /* källan ej redo */ }
            written.set(key, op);
            // Etikettspegeln följer tänd-uppsättningen (debouncad — migrationens
            // per-frame-ramper kollapsar till några få ombyggen).
            scheduleLabelSync();
        }
    }, [scheduleLabelSync]);

    // Skriv seed-markörerna (de ~10 alltid synliga) direkt — efter ett stilbyte
    // rensar setStyle feature-state, så de måste sättas på nytt.
    const reapplyAllReveal = useCallback(() => {
        const map = mapRef.current;
        if (!map || !layerExists(map, 'plain-events')) return;
        const light = (key: string) => {
            try { map.setFeatureState({ source: 'plain-events', id: key }, { reveal: 1 }); } catch { /* källan ej redo */ }
            revealWrittenRef.current.set(key, 1);
        };
        revealSeedRef.current.forEach(light);
        revealStickyRef.current.forEach(light); // klickade brickor stannar tända
        revealHoverRef.current.forEach(light); // molnhålet (#195)
        // Direktskrivningarna ovan går INTE via writeReveal — synka spegeln själv.
        scheduleLabelSync();
    }, [scheduleLabelSync]);
    reapplyAllRevealRef.current = reapplyAllReveal;

    // Avslöjning sker BARA via vilo-uppsättningen (seed): de REVEAL_SEED_COUNT
    // närmast SKÄRMENS MITT (default, följer panorering), eller de
    // urvalet kring ANKARET (senaste tap/områdes-drag).
    // INGEN hover-följning. Engångsskrivning per recompute/tap (ingen rAF-loop
    // i vila).
    const pumpReveal = useCallback(() => {
        const map = mapRef.current;
        // layerExists räcker (try/catch:ad mot kontextförlust) — styleReady-
        // kravet fick pumpen att hoppa över släckningsvarv under tile-laddning.
        if (!map || !layerExists(map, 'plain-events')) { revealRafRef.current = null; return; }
        const seed = revealSeedRef.current;
        const sticky = revealStickyRef.current;
        const hover = revealHoverRef.current;
        // Tänd vilo-uppsättningen + klickade (sticky) brickor + molnhålet,
        // släck allt annat.
        seed.forEach(k => writeReveal(k, 1));
        sticky.forEach(k => writeReveal(k, 1));
        hover.forEach(k => writeReveal(k, 1));
        revealWrittenRef.current.forEach((op, k) => {
            if (op > 0 && !seed.has(k) && !sticky.has(k) && !hover.has(k)) writeReveal(k, 0);
        });
        revealRafRef.current = null;
        reportRevealCount('vila');
    }, [reportRevealCount, writeReveal]);
    const ensureRevealPump = useCallback(() => {
        if (revealRafRef.current == null) revealRafRef.current = requestAnimationFrame(pumpReveal);
    }, [pumpReveal]);
    ensureRevealPumpRef.current = ensureRevealPump;

    // De n närmaste brickorna (nycklar) till en geo-punkt. Billigt partiellt urval
    // (kvadrerat avstånd, longitud cos-lat-skalad) — ingen full sortering, ingen
    // queryRenderedFeatures. Används av vandringen nedan.
    const nearestKeysTo = useCallback((lng: number, lat: number, n: number): Set<string> => {
        const coords = revealCoordsRef.current;
        const kx = Math.cos(lat * Math.PI / 180);
        const bestKey: string[] = [];
        const bestD2: number[] = [];
        let worst = -Infinity, worstIdx = -1;
        for (let i = 0; i < coords.length; i++) {
            const c = coords[i];
            const dx = kx * (c.lng - lng), dy = c.lat - lat;
            const d2 = dx * dx + dy * dy;
            if (bestKey.length < n) {
                bestKey.push(c.key); bestD2.push(d2);
                if (d2 > worst) { worst = d2; worstIdx = bestKey.length - 1; }
            } else if (d2 < worst) {
                bestKey[worstIdx] = c.key; bestD2[worstIdx] = d2;
                worst = -Infinity;
                for (let j = 0; j < n; j++) if (bestD2[j] > worst) { worst = bestD2[j]; worstIdx = j; }
            }
        }
        return new Set(bestKey);
    }, []);

    // KANDIDATERNA kring en punkt: de REVEAL_SEED_COUNT närmaste, med avstånd
    // och populärflagga — samma billiga partiella urval som nearestKeysTo.
    const nearestRevealCands = useCallback((
        lng: number, lat: number, accept?: (c: { lng: number; lat: number }) => boolean,
    ): { key: string; d2: number; pop: boolean; fav: boolean }[] => {
        const coords = revealCoordsRef.current;
        const kx = Math.cos(lat * Math.PI / 180);
        const cap = REVEAL_SEED_COUNT;
        const best: { key: string; d2: number; pop: boolean; fav: boolean }[] = [];
        let worst = -Infinity, worstIdx = -1;
        for (let i = 0; i < coords.length; i++) {
            const c = coords[i];
            if (accept && !accept(c)) continue;
            const dx = kx * (c.lng - lng), dy = c.lat - lat;
            const d2 = dx * dx + dy * dy;
            if (best.length < cap) {
                best.push({ key: c.key, d2, pop: c.pop, fav: c.fav });
                if (d2 > worst) { worst = d2; worstIdx = best.length - 1; }
            } else if (d2 < worst) {
                best[worstIdx] = { key: c.key, d2, pop: c.pop, fav: c.fav };
                worst = -Infinity;
                for (let j = 0; j < cap; j++) if (best[j].d2 > worst) { worst = best[j].d2; worstIdx = j; }
            }
        }
        return best;
    }, []);

    // URVALET som faktiskt tänds kring en punkt (ägarbeslut 7/10 kväll, se
    // konstantblocket): populära/guld först (närmast först inom varje skikt),
    // antal efter zoom-ransonen (revealAllowance). Returen är AVSTÅNDS-
    // sorterad — insugs-animationen drar närmast-först. Delas av seedet
    // (recomputeRevealSeed), tap-migrationen och isSameRevealTarget så alla
    // tre alltid pekar på samma uppsättning.
    const pickRevealKeys = useCallback((lng: number, lat: number): string[] => {
        const map = mapRef.current;
        const zoom = map?.getZoom() ?? START_ZOOM_MAX;
        // Utzoomat: utspritt över vyn, inte en klunga i tätaste trakten (#200).
        // KANTRAMEN (#262, Josef 19/11: "många precis på kanterna lyser upp,
        // så att mestadels av titlarna hamnar utanför"): inga brickor tänds
        // så nära bildens kant att kroppen eller titeln hamnar utanför -
        // varken i utspridningen eller i urvalet kring mitten.
        if (map && zoom < REVEAL_SPREAD_MAX_ZOOM) {
            const cv = map.getCanvas();
            return pickSpreadRevealKeys(
                revealCoordsRef.current, { lng, lat }, zoom,
                { width: cv.clientWidth, height: cv.clientHeight }, revealAllowance(zoom),
                REVEAL_SPREAD_CELL_PX, REVEAL_EDGE_INSET,
            );
        }
        let accept: ((c: { lng: number; lat: number }) => boolean) | undefined;
        if (map) {
            const cv = map.getCanvas();
            const view = { width: cv.clientWidth, height: cv.clientHeight };
            if (view.width > 0 && view.height > 0) {
                // KANTRAMEN PÅ DEN LUTANDE KARTAN (#412, Josef 9/12: "de kan ju
                // säkert vara 10-20% högre upp innan de ska minimeras"): från
                // zoom 12 lutar kartan, och den platta modellen (insideRevealView)
                // trodde att skärmen tog slut långt under överkanten - brickor
                // högt upp blev prickar, och brickor under nederkanten tog
                // platser. Spetsens riktiga skärmpunkt prövas mot samma ram
                // (insideScreenFrame, testad). Kartans synliga yta (getBounds,
                // räknar med lutningen) sållar först, så project körs bara för
                // brickor i bild.
                const box = map.getBounds();
                accept = c => box.contains([c.lng, c.lat]) && insideScreenFrame(map.project([c.lng, c.lat]), view, REVEAL_EDGE_INSET);
            }
        }
        const cand = nearestRevealCands(lng, lat, accept);
        // Populära/guld, sedan favoritkategorier (#271), närmast först i varje skikt.
        cand.sort(compareRevealRank);
        const picked = cand.slice(0, revealAllowance(zoom));
        picked.sort((a, b) => a.d2 - b.d2);
        return picked.map(c => c.key);
    }, [nearestRevealCands]);
    const pickRevealKeysRef = useRef(pickRevealKeys);
    pickRevealKeysRef.current = pickRevealKeys;

    // PARALLELL MIGRATION: vid ett tryck "flyttar" de N brickorna sig mot klickpunkten
    // var och en i SIN EGEN takt (parallella körfält på olika nivåer): några skjuter i
    // väg och dyker upp längst fram nästan direkt, andra kryper — så att de vid varje
    // ögonblick ligger jämnt utspridda längs hela vägen, och ALLA till slut hamnar på
    // destinationen (de N närmast klicket). Illusionen skapas genom att tända event
    // längs en KORRIDOR från→till: varje körfält har en plats-index som glider framåt
    // med olika hastighet, och tänder eventet vid sitt index.
    // Skulle ett klick här tända EXAKT samma uppsättning som redan står tänd?
    // (Samma uppslag som resans destination — nearestKeysTo mot settlade
    // seed-mängden.) Under pågående migration är svaret alltid nej: då ska
    // klicket få styra om resan som vanligt.
    const isSameRevealTarget = useCallback((lng: number, lat: number): boolean => {
        if (revealTweenRef.current != null) return false;
        const cur = revealSeedRef.current;
        if (cur.size === 0) return false;
        const target = new Set(pickRevealKeys(lng, lat));
        if (target.size !== cur.size) return false;
        for (const k of target) if (!cur.has(k)) return false;
        return true;
    }, [pickRevealKeys]);
    const isSameRevealTargetRef = useRef(isSameRevealTarget);
    isSameRevealTargetRef.current = isSameRevealTarget;

    const startRevealTravel = useCallback((toLng: number, toLat: number) => {
        const map = mapRef.current;
        if (!map || !layerExists(map, 'plain-events')) return;
        // Starta där klustret FAKTISKT står (smidigt vid avbrott), annars förra
        // destinationen / min-position / kartmitt.
        const from = revealMarchPtRef.current ?? revealAnchorPtRef.current ?? userPosRef.current ?? map.getCenter();
        const fromLng = from.lng, fromLat = from.lat;
        // Destinations-ankaret sätts DIREKT (moveend-skydd + recompute-origin).
        revealAnchorPtRef.current = { lng: toLng, lat: toLat };
        // Avbryt ev. pågående migration.
        if (revealTweenRef.current != null) { cancelAnimationFrame(revealTweenRef.current); revealTweenRef.current = null; }
        const written = revealWrittenRef.current;
        const sticky = revealStickyRef.current;
        const writeOp = writeReveal;
        // Skriver fram exakt `keep`-mängden. Strömmen anropar den med `forceAll` varje frame:
        // tänd de N nuvarande positionerna, släck övriga DIREKT. Det blir ändå lugnt eftersom
        // varje bricka antingen står still vid origin, redan landat på destinationen (stannar),
        // eller bara passerar några få kvantiserade mellanstopp. (minLifeMs/litAt är kvar som
        // generell möjlighet men används inte av ström-modellen.)
        const litAt = new Map<string, number>();
        const reconcileLit = (keep: Set<string>, now: number, minLifeMs: number, forceAll = false) => {
            keep.forEach(k => { writeOp(k, 1); litAt.set(k, now); }); // i körfält → håll tänd + fräsch
            written.forEach((op, k) => {
                if (op <= 0.5 || keep.has(k) || sticky.has(k)) return;   // redan släckt / aktiv / valt event
                if (forceAll || now - (litAt.get(k) ?? 0) >= minLifeMs) { writeOp(k, 0); litAt.delete(k); }
            });
        };

        // Slutläget = urvalet kring klicket (populära först + zoom-ransonen,
        // 7/10 kväll — pickRevealKeys är redan avståndssorterad för insuget).
        const destArr = pickRevealKeys(toLng, toLat);
        const destSet = new Set(destArr);
        const N = destArr.length;

        const p0 = map.project([fromLng, fromLat]);
        const p1 = map.project([toLng, toLat]);
        const pxDist = Math.hypot(p1.x - p0.x, p1.y - p0.y);

        const finish = (now: number) => {
            revealTweenRef.current = null;
            reconcileLit(destSet, now, 0, true);   // hård settle: bara destinationen kvar
            revealSeedRef.current = destSet;
            revealMarchPtRef.current = { lng: toLng, lat: toLat };
            reportRevealCount('migration klar');
        };

        // TVÅ FASER, ingen korridor av mellanliggande event:
        //   1) RESA — EN bricka glider från origin mot klicket, accelererande (easeIn, som
        //      ett magnetiskt sug). Bara den brickan är tänd; fältet är annars släckt.
        //   2) INSUG — vid framme dras destinationens event in mot punkten, närmast först,
        //      i en snabb accelererande kaskad (en, sen flera) tills alla N står på plats.
        // Reslängden (TRAVEL_MS) skalar med klick-avståndet på skärmen: kort hopp → den
        // MINDRE tiden, hela skärmen → den STÖRRE (ordningen på konstanterna spelar ingen roll).
        const cv = map.getCanvas();
        const screenPx = Math.hypot(cv.clientWidth, cv.clientHeight) || 1;
        const distFrac = Math.min(1, pxDist / screenPx);   // 0 = samma punkt, 1 = hela skärmen

        // Samma plats / knappt något avstånd → inget att resa, settla destinationen direkt.
        if (pxDist < 40) { finish(performance.now()); return; }

        const lo = Math.min(REVEAL_STREAM_MS, REVEAL_STREAM_MS_MAX);
        const hi = Math.max(REVEAL_STREAM_MS, REVEAL_STREAM_MS_MAX);
        const TRAVEL_MS = lo + (hi - lo) * distFrac;   // restid (kort hopp → lo, långt → hi)
        const SETTLE_MS = 650;                         // magnetisk insugning av destinationen
        const start = performance.now();
        const tick = () => {
            const m = mapRef.current;
            if (!m || !layerExists(m, 'plain-events')) { revealTweenRef.current = null; return; }
            const now = performance.now();
            const elapsed = now - start;
            if (elapsed < TRAVEL_MS) {
                // FAS 1 — en bricka åker mot målet, accelererande (easeIn = magnetiskt sug).
                const p = elapsed / TRAVEL_MS;
                const e2 = p * p;
                const lng = fromLng + (toLng - fromLng) * e2;
                const lat = fromLat + (toLat - fromLat) * e2;
                reconcileLit(new Set(nearestKeysTo(lng, lat, 1)), now, 0, true);
                revealMarchPtRef.current = { lng, lat };
                revealTweenRef.current = requestAnimationFrame(tick);
                return;
            }
            // FAS 2 — destinationen dras in närmast-klicket-först, accelererande (easeOut).
            const sp = Math.min(1, (elapsed - TRAVEL_MS) / SETTLE_MS);
            const eased = 1 - (1 - sp) * (1 - sp);
            const k = Math.max(1, Math.round(N * eased));
            reconcileLit(new Set(destArr.slice(0, k)), now, 0, true);
            revealMarchPtRef.current = { lng: toLng, lat: toLat };
            if (sp >= 1) { finish(now); }
            else { revealTweenRef.current = requestAnimationFrame(tick); }
        };
        revealTweenRef.current = requestAnimationFrame(tick);
    }, [nearestKeysTo, pickRevealKeys, reportRevealCount, writeReveal]);
    startRevealTravelRef.current = startRevealTravel;

    // MOLNHÅLET (#195): de CLOUD_REVEAL_MAX (10 sedan #309) brickorna närmast
    // senaste klicket eller hållet, inom hålets radie, närmast först.
    // Ligger hålet i havet blir listan tom - de närmaste långt bort tänds
    // aldrig. Hålet finns på alla zoomar, med eller utan moln (Josef 13/11:
    // "även om det inte finns några moln" - och "även mobil").
    const cloudHoleKeys = useCallback((): string[] => {
        const hole = cloudHolePtRef.current;
        if (!hole) return [];
        return pickCloudRevealKeys(revealCoordsRef.current, hole, hole.zoom, CLOUD_REVEAL_RADIUS_PX, CLOUD_REVEAL_MAX);
    }, []);
    // Ställ hålet efter sin punkt. `animate` (ett nytt klick/håll, #309): förra
    // hålets brickor släcks en och en och det nyas tänds en och en, närmast
    // först. Utan (ny data, seed-omräkning) byts det direkt. Ändrades inte
    // urvalet får ett pågående byte gå klart i lugn och ro.
    const applyCloudHole = useCallback((animate: boolean) => {
        const next = cloudHoleKeys();
        if (sameHoleKeys(next, cloudHoleTargetRef.current)) return;
        cloudHoleTargetRef.current = next;
        if (cloudHoleSwapTimerRef.current != null) {
            clearTimeout(cloudHoleSwapTimerRef.current);
            cloudHoleSwapTimerRef.current = null;
        }
        const reduced = typeof window !== 'undefined'
            && typeof window.matchMedia === 'function'
            && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        if (!animate || reduced) {
            revealHoverRef.current = new Set(next);
            ensureRevealPumpRef.current();
            return;
        }
        const hole = revealHoverRef.current;
        const plan = planHoleSwap(
            [...hole], next,
            k => revealSeedRef.current.has(k) || revealStickyRef.current.has(k),
        );
        plan.immediateRemove.forEach(k => hole.delete(k));
        plan.immediateAdd.forEach(k => hole.add(k));
        let i = 0;
        const step = () => {
            cloudHoleSwapTimerRef.current = null;
            // Mängden kan ha bytts ut (direktbyte) - då är det här bytet dött.
            if (revealHoverRef.current !== hole) return;
            const s = plan.steps[i++];
            if (s) {
                if (s.remove) hole.delete(s.remove);
                if (s.add) hole.add(s.add);
            }
            ensureRevealPumpRef.current();
            if (i < plan.steps.length) cloudHoleSwapTimerRef.current = setTimeout(step, CLOUD_HOLE_STEP_MS);
        };
        step(); // första brickan direkt
    }, [cloudHoleKeys]);
    useEffect(() => () => {
        if (cloudHoleSwapTimerRef.current != null) clearTimeout(cloudHoleSwapTimerRef.current);
    }, []);

    // Välj seed = de REVEAL_SEED_COUNT markörerna närmast utgångspunkten. Körs
    // vid dataändring, på 'load', när GPS-positionen dyker upp och (throttlat)
    // när kartan rör sig — se mitt-följningen i init-effekten.
    // Avståndet skalar longitud med cos(latitud) så det blir rätt på svenska breddgrader.
    const recomputeRevealSeed = useCallback(() => {
        const map = mapRef.current;
        // Utgångspunkt: alltid SKÄRMENS MITT. GPS-positionen är bara sista
        // fallback innan kartan finns.
        // BARA icke-passerade grupper (revealCoordsRef är förfiltrerad på past) —
        // "har varit"-grupper ritas aldrig som brickor (bara prickar) och får inte
        // äta upp seed-platser. Urvalet (populära först + zoom-ransonen, 7/10
        // kväll) delas med tap-migrationen via pickRevealKeys, så seed-
        // omräkningen aldrig byter uppsättning mot en annan sorts urval.
        const origin = (map ? map.getCenter() : null) ?? userPosRef.current;
        // Mitt-urvalet står kvar även under molnen (Josef 13/11: "det ska
        // fortfarande visas de 50 närmaste mitten eller där man är") - molnhålet
        // (#195) läggs OVANPÅ, det ersätter inget.
        const seedKeys: string[] = origin ? pickRevealKeysRef.current(origin.lng, origin.lat) : [];
        const newSeed = new Set(seedKeys);
        // Hålet står still vid panorering och zoom (#309) - bara ny data kan
        // ändra det, och då direkt. Ett pågående en-och-en-byte får gå klart.
        applyCloudHole(false);
        const newHover = revealHoverRef.current;
        // Göm gamla seed-nycklar som inte längre är seed (men aldrig klickade/sticky
        // eller i molnhålet).
        if (map && layerExists(map, 'plain-events')) {
            revealSeedRef.current.forEach(k => {
                if (!newSeed.has(k) && !revealStickyRef.current.has(k) && !newHover.has(k)) {
                    try { map.setFeatureState({ source: 'plain-events', id: k }, { reveal: 0 }); } catch { /* */ }
                    revealWrittenRef.current.delete(k);
                }
            });
        }
        revealSeedRef.current = newSeed;
        reapplyAllRevealRef.current();
        ensureRevealPumpRef.current();
    }, [applyCloudHole]);
    recomputeRevealSeedRef.current = recomputeRevealSeed;

    // Klick och HÅLL flyttar molnhålet (#309, ägarbeslut 1/12, Josef: "så att
    // det inte vandrar så där att de ändrar 5 på vägen hela vägen när man drar.
    // utan gör istället där man klickar eller håller"). Hållet räknas när
    // fingret/musknappen ligger still CLOUD_HOLE_HOLD_MS; drar man kartan i
    // stället händer inget. PÅ DATORN räcker det att musen STANNAR över ett
    // ställe (Josef samma kväll, efter första versionen som bara tog klick:
    // "de flyttas inte till den nya när jag hovrar bara. nu måste jag klickar
    // för något ska ändras"): ligger pekaren still CLOUD_HOLE_DWELL_MS flyttas
    // hålet dit, men medan musen rör sig byts ingenting - det var vandringen.
    // Molnen viker fortfarande undan för pekaren (v2MapClouds) och skingras
    // också kring hålets punkt (setTouchPoint), så det som tänts inte ligger
    // kvar under ett moln när pekaren gått vidare. Hålet ligger kvar tills
    // nästa klick, håll eller stopp.
    useEffect(() => {
        const map = mapInstance;
        if (!map) return;
        const moveHole = (lng: number, lat: number) => {
            cloudHolePtRef.current = { lng, lat, zoom: map.getZoom() };
            cloudsRef.current?.setTouchPoint({ lng, lat });
            applyCloudHole(true);
        };
        const onClick = (e: maplibregl.MapMouseEvent) => moveHole(e.lngLat.lng, e.lngLat.lat);
        const canvas = map.getCanvas();
        const down = new Set<number>();
        let hold: { id: number; x: number; y: number; timer: ReturnType<typeof setTimeout> } | null = null;
        const cancelHold = () => {
            if (hold) { clearTimeout(hold.timer); hold = null; }
        };
        // Musen som STANNAR över kartan (datorn). `fired` = hålet har redan
        // flyttats hit, så stoppet inte avfyras igen förrän musen rört sig.
        let dwell: { x: number; y: number; timer: ReturnType<typeof setTimeout> | null } | null = null;
        const cancelDwell = () => {
            if (dwell?.timer != null) clearTimeout(dwell.timer);
            dwell = null;
        };
        const fireDwell = () => {
            const d = dwell;
            if (!d) return;
            d.timer = null;
            // Kartan glider fortfarande (efterglid, flyTo) under en stilla
            // pekare - vänta tills den står still, annars vandrar hålet ändå.
            if (map.isMoving()) { d.timer = setTimeout(fireDwell, CLOUD_HOLE_DWELL_MS); return; }
            const ll = map.unproject([d.x, d.y]);
            moveHole(ll.lng, ll.lat);
        };
        const onCanvasPointerMove = (e: PointerEvent) => {
            if (e.pointerType !== 'mouse' || e.buttons !== 0) return;
            const rect = canvas.getBoundingClientRect();
            const x = e.clientX - rect.left, y = e.clientY - rect.top;
            if (dwell && Math.hypot(x - dwell.x, y - dwell.y) <= CLOUD_HOLE_HOLD_SLOP_PX) return;
            cancelDwell();
            dwell = { x, y, timer: setTimeout(fireDwell, CLOUD_HOLE_DWELL_MS) };
        };
        const onPointerDown = (e: PointerEvent) => {
            down.add(e.pointerId);
            cancelHold();
            cancelDwell();
            // Två fingrar = nyp, inget håll. Bara vänster musknapp.
            if (down.size > 1) return;
            if (e.pointerType === 'mouse' && e.button !== 0) return;
            const rect = canvas.getBoundingClientRect();
            const ll = map.unproject([e.clientX - rect.left, e.clientY - rect.top]);
            const timer = setTimeout(() => {
                hold = null;
                moveHole(ll.lng, ll.lat);
            }, CLOUD_HOLE_HOLD_MS);
            hold = { id: e.pointerId, x: e.clientX, y: e.clientY, timer };
        };
        const onPointerMove = (e: PointerEvent) => {
            if (!hold || e.pointerId !== hold.id) return;
            if (Math.hypot(e.clientX - hold.x, e.clientY - hold.y) > CLOUD_HOLE_HOLD_SLOP_PX) cancelHold();
        };
        const onPointerEnd = (e: PointerEvent) => {
            down.delete(e.pointerId);
            if (hold && hold.id === e.pointerId) cancelHold();
        };
        map.on('click', onClick);
        canvas.addEventListener('pointerdown', onPointerDown);
        canvas.addEventListener('pointermove', onCanvasPointerMove);
        // Pekaren lämnade kartan (eller gick upp på en DOM-bricka) - inget stopp.
        canvas.addEventListener('pointerleave', cancelDwell);
        // Uppsläpp och rörelser kan hamna utanför kanvasen - lyssna på fönstret.
        window.addEventListener('pointermove', onPointerMove);
        window.addEventListener('pointerup', onPointerEnd);
        window.addEventListener('pointercancel', onPointerEnd);
        return () => {
            cancelHold();
            cancelDwell();
            canvas.removeEventListener('pointerdown', onPointerDown);
            canvas.removeEventListener('pointermove', onCanvasPointerMove);
            canvas.removeEventListener('pointerleave', cancelDwell);
            window.removeEventListener('pointermove', onPointerMove);
            window.removeEventListener('pointerup', onPointerEnd);
            window.removeEventListener('pointercancel', onPointerEnd);
            try { map.off('click', onClick); } catch { /* kartan är redan riven */ }
        };
    }, [mapInstance, applyCloudHole]);

    // GPS-platsen kommer asynkront efter laddning. När den dyker upp (och man inte
    // redan tryckt på kartan) → räkna om seedet; stadshoppet som följer flyttar
    // sedan ankaret till staden.
    useEffect(() => {
        if (userPos) recomputeRevealSeedRef.current();
    }, [userPos]);

    // Pusha ny GL-data när de icke-speciella grupperna ELLER multi-event-prickarna
    // ändras. Väntar på att stilen är redo (annars finns ingen källa att skriva till).
    useEffect(() => {
        plainFeaturesRef.current = plainData.features;
        const byKey = new Map<string, PlainFeature>();
        for (const f of plainData.features) byKey.set(f.properties.key, f);
        plainFeatureByKeyRef.current = byKey;
        usedIconsRef.current = plainData.icons;
        cycleRotationsRef.current = plainData.rotations;
        brickSatsRef.current = plainData.satellites;
        // cycleFrameIndexRef rensas MEDVETET inte här: en vald grupps rotation
        // försvinner tillfälligt (valda cyklar inte) men GL-bilden ligger kvar i
        // kartan på sin senaste frame — kommer samma bild-id tillbaka vid
        // avmarkering måste indexet ha överlevt, annars öppnar klicket frame 0
        // medan bilden visar frame N. Ett NYTT bild-id (ändrade frames) saknar
        // post → 0 = frame 0, vilket den nybakade bilden också visar. Stilbyte
        // (allt nybakas om på frame 0) nollställer i syncPlainLayer. Posterna
        // är småbytes — samma tillväxt som bakedIconsRef.
        multiEventDotFeaturesRef.current = multiEventDotData;
        // Platt koord-lista för "de N närmaste pekaren" (slipper bygga om varje frame).
        // Passerade grupper hoppas över — deras brickor tänds aldrig (de står som
        // prickar), så de ska inte äta upp reveal-platser kring ett tap/seedet.
        // Önskningarna likaså: de är REDAN alltid tända (sticky) och ska inte
        // äta upp seed-/tap-platser eller dras med i reveal-vandringen.
        revealCoordsRef.current = plainData.features.filter(f => !f.properties.past && !f.properties.key.startsWith('wish:')).map(f => {
            // Populärranken (7/10 kväll): pop-flaggan/guldet bor i den bakade
            // brick-infon (ikon-registret), inte i featuren — slå upp per ikon.
            const info = plainData.icons.get(f.properties.icon);
            // De bästa i bild på andra dagar (#393) tänds i samma skikt som de
            // populära: en öppen bildbricka som inte tänds syns bara som prick.
            const open = popularOpenRef.current;
            const dayPick = typeof open === 'object' && !!groupsRef.current.get(f.properties.key)?.some(ev => open.has(ev.id));
            // En sammanslagen bildhög (#399) tänds i samma skikt: grannarna
            // kan ha varit tända, och utan lyftet blev högen bara en prick.
            const merged = photoMergeRef.current.has(f.properties.key);
            return {
                key: f.properties.key, lng: f.geometry.coordinates[0], lat: f.geometry.coordinates[1],
                pop: !!(info?.pop || info?.gold) || dayPick || merged,
                // Favoritkategori (#271): efter populära/guld, före övriga.
                fav: !!info?.fav,
            };
        });
        const map = mapRef.current;
        if (!map) return;
        // GRINDEN FÅR INTE VARA isStyleLoaded() (Josefs dagbytesbugg 13/9):
        // den är false varje gång någon källa tilar — t.ex. medan FÖRRA dag-
        // bytets setData byggde tiles — och 'style.load'-fallbacken fyrar
        // aldrig igen efter initial laddning. En commit i ett sånt fönster
        // tappade alltså sin push: källan stod kvar på gamla dagen (rester,
        // kategorietiketter utan brickor) tills 30 s-pollen knuffade nästa.
        // styleLoadedRef är false BARA medan en stil faktiskt laddar — och då
        // kommer 'style.load' garanterat.
        if (styleLoadedRef.current) {
            syncPlainLayerRef.current();
        } else {
            const h = () => syncPlainLayerRef.current();
            map.once('style.load', h);
            return () => { map.off('style.load', h); };
        }
    }, [plainData, multiEventDotData]);

    // ── FÖRBAKNING av intilliggande perioder (Josef 13/9: "gör det också") ────
    // Bakar nästa/föregående periods brick-bilder i FÖRVÄG, i idle-tid, så ett
    // dagsteg möter en varm bildcache: push-vägen hittar 0 obakade bilder och
    // setData går direkt (~0,2 s — samma som ett återbesök). Ikonerna härleds
    // med deriveGroupBrick — EXAKT samma logik som plainData — utan valt event
    // (valet överlever ändå inte ett dagbyte) och utan framklickad sort
    // (missar bakas som förr vid själva bytet; ofarligt).
    // Hänsyn: startar aldrig medan den egna vyns push/bakning pågår, kör i
    // requestIdleCallback-bitar (setTimeout-fallback) och avbryts när
    // prebakeEvents byts (nytt byte = nya grannar).
    useEffect(() => {
        const slices = prebakeEvents;
        if (!slices || slices.every(s => s.length === 0)) return;
        let cancelled = false;
        let timer: ReturnType<typeof setTimeout> | null = null;
        let idleId: number | null = null;
        // rIC-timeouten måste vara KORT: kartan målar (nästan) varje frame så
        // äkta idle-tid är sällsynt — med 2000 ms väntade varje varv upp till
        // 2 s och en dags ~380 bilder tog över en halv minut (mätt 13/9).
        // 150 ms + 8 ms-budgeten nedan ger ~20 % duty ≈ en dag på ~4–5 s,
        // fortfarande utan att knuffa interaktioner.
        const schedule = (wait: number) => {
            timer = setTimeout(() => {
                timer = null;
                if (typeof window.requestIdleCallback === 'function') {
                    idleId = window.requestIdleCallback(step, { timeout: 60 });
                } else {
                    step();
                }
            }, wait);
        };
        let ids: string[] | null = null;
        let icons: Map<string, BrickIconInfo> | null = null;
        let i = 0;
        const step = (deadline?: IdleDeadline) => {
            idleId = null;
            if (cancelled) return;
            const map = mapRef.current;
            if (!map || !styleLoadedRef.current) { schedule(1000); return; }
            // Den egna vyns push/bakning har alltid företräde om huvudtråden.
            if (streamCleanupRef.current != null || pushedCountRef.current !== plainFeaturesRef.current.length) { schedule(500); return; }
            if (!ids) {
                // Första biten: gruppera + härled bild-id:na (samma gruppering
                // som groups-memot, ~11 m-precision) — VARJE period för sig,
                // annars blir counts/cykler summor över perioderna (se propen).
                const nowMs = Date.now();
                icons = new Map<string, BrickIconInfo>();
                for (const slice of slices) {
                    const gmap = new Map<string, LinkEvent[]>();
                    for (const evt of slice) {
                        if (!evt.lat || !evt.lng) continue;
                        const key = groupKeyOf(evt.lat, evt.lng);
                        const bucket = gmap.get(key);
                        if (bucket) bucket.push(evt); else gmap.set(key, [evt]);
                    }
                    for (const [key, group] of gmap) {
                        // Utan popularOpen (#389): de populäras bilder laddas
                        // först när dagen visas - att förladda grannarnas
                        // omslag vid varje vy hade kostat bucket-trafik för
                        // dagar man kanske aldrig stegar till.
                        deriveGroupBrick(group, key, nowMs, false, savedEventIds, starredEventIds, discardedEventIds, null, icons, null, favoriteCategories, false, photosOnRef.current);
                    }
                }
                ids = [...icons.keys()];
                i = 0;
            }
            // OBS: kartan målar (nästan) varje frame, så webbläsaren ger sällan
            // äkta idle-tid — requestIdleCallback fyrar då via sin timeout med
            // didTimeout=true och timeRemaining()=0. Utan den grenen bakade
            // loopen NOLL ikoner per varv och omschemalade i all evighet
            // (verifierat live 13/9). Vid timeout tar vi en liten fast budget
            // i stället — förbakningen är ändå bara ~3–4 ms per bild.
            const hasBudget = (deadline && !deadline.didTimeout)
                ? () => deadline.timeRemaining() > 2
                : (() => { const end = performance.now() + 8; return () => performance.now() < end; })();
            while (i < ids.length && hasBudget()) {
                bakeSingleIcon(map, ids[i], icons!);
                i++;
            }
            if (i < ids.length) schedule(16);
        };
        // Låt bytet/målningen som utlöste den nya grannlistan landa först.
        schedule(800);
        return () => {
            cancelled = true;
            if (timer) clearTimeout(timer);
            if (idleId != null && typeof window.cancelIdleCallback === 'function') window.cancelIdleCallback(idleId);
        };
    }, [prebakeEvents, savedEventIds, starredEventIds, discardedEventIds, bakeSingleIcon, favoriteCategories, symbolStyle]);

    // Släck ladda-pillen för gott (latch) först när ALLT landat OCH kartan
    // faktiskt målat symbolerna: inga omgångar i kön + minst en genomförd
    // målning (eller noll event att måla — t.ex. tom dag). Kravet på en
    // genomförd målning täcker kallstarten där aggregaten landar innan
    // kartstilen ens laddat klart — pending är då 0 utan att något synts.
    // Effekten ligger EFTER data-push-effekten ovan så en settled-batch hinner
    // ställa sig i kön (pendingPaintRef++) innan latch-villkoret prövas.
    useEffect(() => {
        if (symbolsPainted || !eventsSettled) return;
        const nothingToPaint = plainFeaturesRef.current.length === 0;
        if (pendingPaintRef.current === 0 && (hasPaintedOnceRef.current || nothingToPaint)) {
            paintLatchRef.current = true;
            setSymbolsPainted(true);
            // Första FAKTISKA målningen (inte hang-guardens tomma latch — den
            // har 0 features och återöppnas av datan) → släpp de tunga lagren
            // (cards/descriptions) via onFirstPaint. En gång per sidladdning.
            if (hasPaintedOnceRef.current && !firstPaintFiredRef.current) {
                firstPaintFiredRef.current = true;
                onFirstPaintRef.current?.();
            }
        }
        // Annars: målnings-rundans klart-signal (sourcedata/isSourceLoaded + en
        // render-frame, idle som säkerhetsnät) bumpar paintDoneNonce → hit igen.
        // Obs: hang-guarden kan latcha här med 0 features INNAN datan ens kommit —
        // pushPlainEvents ÅTERÖPPNAR då latchen när första riktiga datan landar.
    }, [eventsSettled, paintDoneNonce, symbolsPainted]);

    // Spegla latchen uppåt (se onPaintedChange). Egen effekt så den fångar
    // ÅTERÖPPNINGEN också, inte bara första målningen som onFirstPaint.
    useEffect(() => { onPaintedChange?.(symbolsPainted); }, [symbolsPainted, onPaintedChange]);

    // Ambient-zoomens UPPVÄXLING (se ambient-effekten överst): den kryper i
    // 120 s-takt tills eventen ritats ut OCH minst 4 s gått — det är där det
    // laggar — och rampar sedan på AMBIENT_RAMP_S upp till dubbla farten mot
    // samma mål. Bara om rörelsen fortfarande pågår: ett stadshopp som avbrutit
    // den startar inte om den, och ett valt event (flyTo) rörs inte.
    useEffect(() => {
        const map = mapRef.current;
        if (!map || !symbolsPainted || !chromeHidden) return;
        const wait = AMBIENT_SLOW_MIN_MS - (performance.now() - ambientStartRef.current.at);
        const timer = setTimeout(() => {
            // v6: isEasing() vidarebefordras inte längre av Map — isZooming()
            // täcker ambient-fallet (rörelsen ÄR en zoom-ease, och en
            // användargest har redan släckt ambientZoomActiveRef).
            if (!ambientZoomActiveRef.current || !map.isZooming()) return;
            const dz = ambientStartRef.current.target - map.getZoom();
            const r1 = AMBIENT_ZOOM_IN / (AMBIENT_SLOW_MS / 1000);   // zoom/s nu
            const r2 = AMBIENT_ZOOM_IN / (AMBIENT_FAST_MS / 1000);   // zoom/s efter rampen
            const R = AMBIENT_RAMP_S;
            const rampDz = ((r1 + r2) / 2) * R;
            if (dz <= rampDz) return;
            // Farten går linjärt r1 → r2 under R s, sedan r2 till målet.
            const S = R + (dz - rampDz) / r2;
            const f = (s: number) => s <= R
                ? r1 * s + ((r2 - r1) * s * s) / (2 * R)
                : rampDz + r2 * (s - R);
            map.easeTo({
                zoom: ambientStartRef.current.target,
                duration: S * 1000,
                easing: t => f(t * S) / dz,
            });
        }, Math.max(0, wait));
        return () => clearTimeout(timer);
    }, [symbolsPainted, chromeHidden]);

    // Håll reveal-systemet i synk med datan: rensa bort nycklar som inte längre
    // finns (inkl. MapLibres interna feature-state, så en återanvänd nyckel börjar
    // dold) och välj om seed via recomputeRevealSeed.
    const reconcileRevealWithData = useCallback(() => {
        const present = new Set(plainFeaturesRef.current.map(f => f.properties.key));
        const map = mapRef.current;
        const hasLayer = !!(map && layerExists(map, 'plain-events'));
        const drop = (k: string) => { if (hasLayer) { try { map!.removeFeatureState({ source: 'plain-events', id: k }); } catch { /* */ } } };
        for (const k of [...revealSeedRef.current]) if (!present.has(k)) { revealSeedRef.current.delete(k); drop(k); }
        // Sticky-nycklar vars event helt försvunnit ur datan rensas; en VALD bricka
        // saknas tillfälligt i plainData (den är DOM medan den är vald) men finns kvar
        // i groups → behåll den så den tänds igen i GL när den avmarkeras.
        // wish:-nycklar finns aldrig i groups — de städas av sticky-effekten
        // nedan (dep wishes) + present-prunen ovan, inte här.
        for (const k of [...revealStickyRef.current]) if (!k.startsWith('wish:') && !groupsRef.current.has(k)) revealStickyRef.current.delete(k);
        for (const k of [...revealWrittenRef.current.keys()]) if (!present.has(k)) { revealWrittenRef.current.delete(k); drop(k); }
        recomputeRevealSeedRef.current();
    }, []);
    reconcileRevealRef.current = reconcileRevealWithData;
    // TAJMINGEN ÄR HELA POÄNGEN (31/8, "rester vid dag/vecka-byte"): körs
    // avstämningen direkt när plainData byts släcker den gamla seedens brickor
    // och tänder NYA nycklar — men källan får sin nya data först när bak-
    // ningen är klar (~1 s för en hel ny period). Resultatet var ett dött
    // fönster där ALLT stod som nakna prickar, och etikettspegeln visade
    // kategorinamn utan brickor. Pågår en push (bakning/stream i flykt, eller
    // räknaren ur fas med målet) väntar avstämningen därför på målat-kvittot
    // i beginPaintRound — nycklar som finns i BÅDA perioderna behåller då sin
    // feature-state genom hela setData:n och deras brickor blinkar aldrig.
    useEffect(() => {
        const inFlight = streamCleanupRef.current != null
            || pushedCountRef.current !== plainFeaturesRef.current.length;
        if (inFlight) {
            reconcileAfterPaintRef.current = true;
            // FÖRTÄNDNING (31/8, Josef: "det laggar så man knappt fattar att
            // dagen bytt"): skriv reveal-state för de inkommande 50 närmsta
            // REDAN NU, medan bakningen pågår — feature-state per nyckel
            // överlever setData, så de nya brickorna lyser i SAMMA bildruta
            // som datan landar (ingen prickar-först-mellanfas). TYST: ingen
            // etikettsync (en etikett vars bricka inte finns i källan än är
            // exakt "bara kategorierna syns"-buggen). Nycklarna läggs som
            // UNION i seedet — annars släcker nästa pump-varv antingen för-
            // tändningen (inte i gamla seedet) eller de gamla brickorna
            // (inte i nya). Unionen är ~50–100 tända en knapp sekund, så
            // reportRevealCounts >80-varning kan blinka förbi i konsolen —
            // avstämningen i paint-finish krymper till de riktiga 50.
            // SAMMA URVAL SOM SEEDET (#458, Josef 15/12: "längst ut i kanterna
            // blinkar flera till och öppnas med bilder för att sedan stängas"):
            // förtändningen tog de 50 närmaste mitten rakt av, utan kantramen
            // (#262/#412), zoom-ransonen och utspridningen. Avstämningen efter
            // målningen räknar seedet med pickRevealKeys och släckte då de som
            // låg i kantramen eller utanför bild - de tittade fram och stängdes.
            // Sedan #449 byts plainData efter nästan varje flytt (de bästa i
            // bild räknas om även på Idag), så det blinkade varje gång. Nu
            // tänds exakt det som avstämningen sedan behåller.
            const map = mapRef.current;
            if (map && layerExists(map, 'plain-events')) {
                const c = map.getCenter();
                for (const k of pickRevealKeys(c.lng, c.lat)) {
                    try { map.setFeatureState({ source: 'plain-events', id: k }, { reveal: 1 }); } catch { /* källan ej redo */ }
                    revealWrittenRef.current.set(k, 1);
                    revealSeedRef.current.add(k);
                }
                // Molnhålet (#195) förtänds på samma sätt.
                for (const k of cloudHoleKeys()) {
                    try { map.setFeatureState({ source: 'plain-events', id: k }, { reveal: 1 }); } catch { /* källan ej redo */ }
                    revealWrittenRef.current.set(k, 1);
                    revealHoverRef.current.add(k);
                }
            }
            return;
        }
        reconcileRevealWithData();
    }, [plainData, reconcileRevealWithData, pickRevealKeys, cloudHoleKeys]);

    // Tvinga fram det VALDA eventets GL-bricka oavsett var den ligger (även när
    // den inte är bland de N närmaste senaste tappet, t.ex. efter Nästa till ett
    // event långt bort). revealStickyRef tänds i reapplyAllReveal/pumpReveal och
    // släcks aldrig av seed-omräkningen → brickan man är "på" syns alltid. DOM-
    // markören med vit ram ligger ovanpå; faller den bort syns ändå GL-brickan.
    useEffect(() => {
        const sticky = revealStickyRef.current;
        sticky.clear();
        if (selectedEvent) {
            for (const [key, group] of groupsRef.current) {
                if (group.some(e => e.id === selectedEvent.id)) { sticky.add(key); break; }
            }
        }
        // Gillade (framtida) event hålls ALLTID tända (force-reveal) så deras vita GL-
        // bricka syns överallt — oavsett avslöjning, viewport eller vad som är valt.
        // Samma sak för event SKAPADE PÅ VADKUL (userCreated): sajtens kärna ska
        // aldrig behöva skrapas fram utan syns alltid, för alla besökare.
        {
            // Samma isEventPast-gräns som dämpningen/SavedSection (start + 1 h,
            // kl 20 för event utan klockslag).
            const stickyNowMs = Date.now();
            for (const [key, group] of groupsRef.current) {
                if (group.some(e =>
                    e.userCreated ||
                    (savedEventIds.has(e.id) && !isEventPast(e, stickyNowMs)) ||
                    // Stjärn-gåvan ⭐: stjärnmärkta event lyser för ALLA —
                    // samma force-reveal som userCreated, tills eventet passerat
                    // (därefter är stjärnan förbrukad och vanliga past-
                    // släckningen gäller, ingen specialbehandling).
                    (starredEventIds.has(e.id) && !isEventPast(e, stickyNowMs)) ||
                    // Boostade (featured) event lyser också för alla — betald
                    // synlighet ska inte behöva skrapas fram. Gäller även
                    // SKRAPADE event: deras featuredUntil läggs på via
                    // eventBoosts-overlayn i linkEventService. Släcks när
                    // eventet passerat, precis som stjärnan.
                    (isEventFeatured(e) && !isEventPast(e, stickyNowMs)) ||
                    // Ticketmaster-event lyser ALLTID (Josef 31/8: "då ökar
                    // chanserna att folk klickar på dem" — de bär vår
                    // affiliatelänk, se Impact-wrappen i aggregeringen).
                    // REVIDERAR 1/9-beslutet "ingen sticky-lyftning,
                    // guldkroppen är hela framlyftet": guldet syntes bara när
                    // reveal-systemet råkade tända just den brickan.
                    // sortKey-/staplingslyftningen är fortfarande INTE
                    // påslagen — TM-event trängs inte före andra i en
                    // multi-grupp. Volymen är ofarlig: ~1–15 TM-event/dag i
                    // hela landet (~50 i veckovyn), mot userCreated + boost
                    // som redan force-tänds.
                    (isTicketmasterEvent(e) && !isEventPast(e, stickyNowMs))
                )) sticky.add(key);
            }
        }
        // Användarskapade event (sajtens kärna) hålls ALLTID tända — samma force-
        // reveal som gillade event. Så deras (smaragdgröna) bricka syns överallt,
        // oavsett avslöjning/närhet, viewport-panorering, zoomnivå eller kategori-
        // val. De ligger aldrig i opt-in-källorna, så opt-in-kategorierna
        // (Svenska kyrkan/PRO) behåller sitt opt-in-beteende oförändrat.
        for (const [key, group] of groupsRef.current) {
            if (group.some(e => e.userCreated)) sticky.add(key);
        }
        // Önskningarna hålls OCKSÅ alltid tända — de ska aldrig behöva skrapas
        // fram (drömska brickor som syns för alla, tills de gått ut/uppfyllts).
        for (const w of wishes) sticky.add(`wish:${w.id}`);
        reapplyAllRevealRef.current();
    }, [selectedEvent, savedEventIds, starredEventIds, mergedGroups, wishes]);

    // ── Emoji-/färgväxling för multi-event-BRICKOR (GL) ───────────────────────
    // Multi-grupperna är GL-brickor numera (DOM-markör finns bara för den VALDA
    // gruppen). Grupper med ≥2 OLIKA emojis pekar på sin EGEN cykel-bild
    // (`cycle:<gruppnyckel>:<frames>`, se plainData) och växlingen är ett RAKT
    // byte av den bildens pixlar via map.updateImage — minsta möjliga data: en
    // liten texturuppload per byte, ingen setData/omtiling, ingen fade, ingen
    // feature-state. STAGGRAT: bland de TÄNDA (reveal > 0.5) cyklande brickorna
    // byter högst EN bricka per tick - den som stått längst - aldrig två
    // samtidigt, och varje bricka står minst CYCLE_HOLD_MS på sin symbol.
    // Är ingen tänd står allt still (noll kostnad i vila).
    // Count-badgen är inbakad i varje frame-bild (konstant siffra) — den
    // "ligger stilla" genom bytet av sig själv. Bildhögarna (#392) bläddrar i
    // en egen, långsam pump i samma effekt (BILDKARUSELLEN nedan).
    const selectedEventValRef = useRef(selectedEvent);
    selectedEventValRef.current = selectedEvent;
    // Framklickad sort i emoji-raden — som ref, för klick/hover-handlarna som
    // registreras EN gång och därför inte ser propp-värdet när det ändras.
    const highlightEmojiRef = useRef(highlightEmoji);
    highlightEmojiRef.current = highlightEmoji;
    useEffect(() => {
        const CYCLE_STEP_MS = 500; // högst ett byte per halvsekund i hela kartan (Josef 26/8; 650 → 500)
        // VARJE HÖG STÅR MINST SÅ HÄR LÄNGE PÅ SIN SYMBOL (#396, Josef 8/12:
        // "om det bara är symboler på multieventmarkör. Då bläddrar den för
        // snabbt"). Halvsekunden var takten för HELA kartan, så en ensam hög i
        // bild bytte var 0,5 s. Med fler högar turas de om som förut och var
        // och en står ännu längre. Bildhögarna har sin egen takt (4 s, #392).
        const CYCLE_HOLD_MS = 2000;
        const FADE_MS = 200;       // nuvarande frame tonas BORT så nästa syns bakom
        // Pågående cross-fade per cykel-bild: rAF-id, så ett nytt byte på samma
        // bild avbryter det gamla i stället för att två skriva om varandra.
        const fades = new Map<string, number>();
        // Temp-canvas PER FADE (inte delade): skulle två fades någonsin
        // överlappa (throttlad bakgrundsflik o.dyl.) får de inte rita ur
        // varandras källor. Bilderna är små och takten låg — allokeringen
        // är försumbar.
        const blendCanvases = (w: number, h: number) => {
            const mk = () => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
            return { cur: mk(), next: mk(), out: mk() };
        };
        // CROSS-FADE (Josef 26/8): den gamla framen ritas OVANPÅ den nya med
        // sjunkande alpha — nästa emoji + färg "syns bakom" medan den gamla
        // tonas bort. Varje mellanläge lastas upp via updateImage precis som
        // det momentana bytet gjorde (samma lilla textur, bara fler steg).
        // fadeMs/uploadEveryMs: bildkarusellen (#392) tonar längre och laddar
        // upp sina stora bilder glesare, se PHOTO_FADE_MS nedan.
        const startFade = (
            iconId: string,
            from: { data: ImageData } | undefined,
            to: { data: ImageData },
            onDone: () => void,
            fadeMs = FADE_MS,
            uploadEveryMs = 0,
            // MITT I ÖVERTONINGEN (#408): då är den nya bilden den som syns mest,
            // och då räknas den som visad (cycleFrameIndexRef) - trycket,
            // cirkelklicket och den valda markören läser indexet. Förr sattes
            // det när tonen började, så ett tryck på den gamla bilden under
            // karusellens 0,8 s öppnade nästa event ("byts bort med en annan").
            onHalf: () => void = () => {},
        ) => {
            let halfDone = false;
            const half = () => { if (!halfDone) { halfDone = true; onHalf(); } };
            const prev = fades.get(iconId);
            if (prev != null) cancelAnimationFrame(prev);
            const mapNow = mapRef.current;
            // Ingen käll-frame att tona från (cache-miss) → momentant byte.
            if (!from || !mapNow) {
                try { mapNow?.updateImage(iconId, to.data); } catch { /* stilbyte i skarven */ }
                fades.delete(iconId);
                half();
                onDone();
                return;
            }
            const w = to.data.width, h = to.data.height;
            const b = blendCanvases(w, h);
            const curCtx = b.cur.getContext('2d'), nextCtx = b.next.getContext('2d');
            const outCtx = b.out.getContext('2d', { willReadFrequently: true });
            if (!curCtx || !nextCtx || !outCtx) {
                try { mapNow.updateImage(iconId, to.data); } catch { /* stilbyte i skarven */ }
                fades.delete(iconId);
                half();
                onDone();
                return;
            }
            curCtx.putImageData(from.data, 0, 0);
            nextCtx.putImageData(to.data, 0, 0);
            const t0 = performance.now();
            let lastUpload = -Infinity;
            const tick = () => {
                const m = mapRef.current;
                if (!m || !m.hasImage(iconId)) { fades.delete(iconId); return; }
                const tNow = performance.now();
                const p = Math.min(1, (tNow - t0) / fadeMs);
                if (p >= 0.5) half();
                // Glesare uppladdning (bara bildkarusellen): hoppa över
                // bildrutor tills det gått uploadEveryMs - sista steget alltid.
                if (p < 1 && tNow - lastUpload < uploadEveryMs) {
                    fades.set(iconId, requestAnimationFrame(tick));
                    return;
                }
                lastUpload = tNow;
                outCtx.clearRect(0, 0, w, h);
                outCtx.globalAlpha = 1;
                outCtx.drawImage(b.next, 0, 0);
                outCtx.globalAlpha = 1 - p;
                outCtx.drawImage(b.cur, 0, 0);
                try { m.updateImage(iconId, outCtx.getImageData(0, 0, w, h)); } catch { /* stilbyte i skarven */ }
                if (p < 1) {
                    fades.set(iconId, requestAnimationFrame(tick));
                } else {
                    fades.delete(iconId);
                    onDone();
                }
            };
            fades.set(iconId, requestAnimationFrame(tick));
        };
        // När högens nuvarande symbol kom upp, per bild-id. Bara tända högar.
        const cycleShownAt = new Map<string, number>();
        const interval = setInterval(() => {
            const map = mapRef.current;
            if (!map || !styleReady(map) || !layerExists(map, 'plain-events')) return;
            const rotations = cycleRotationsRef.current;
            if (rotations.size === 0) { cycleShownAt.clear(); return; }
            const written = revealWrittenRef.current;
            const now = performance.now();
            // Tända cyklande brickor just nu, per bild-id.
            // rot.icon måste matcha featurens icon — annars är rotationen från en
            // nyare databygge än det som ligger i källan (skarven vid en push).
            const live = new Map<string, CycleRotation>();
            for (const f of plainFeaturesRef.current) {
                const rot = rotations.get(f.properties.key);
                // Bildkarusellerna (#392) har sin egen, långsamma pump nedan.
                if (!rot || rot.photo || rot.icon !== f.properties.icon) continue;
                if ((written.get(f.properties.key) ?? 0) <= 0.5) continue;
                live.set(rot.icon, rot);
                // Klockan startar när högen tänds: en nytänd hög visar sin
                // första symbol en hel CYCLE_HOLD_MS.
                if (!cycleShownAt.has(rot.icon)) cycleShownAt.set(rot.icon, now);
            }
            // Släckta eller ombakade högar glöms.
            for (const icon of [...cycleShownAt.keys()]) if (!live.has(icon)) cycleShownAt.delete(icon);
            // Den som stått längst av dem som stått klart - en i taget, så
            // turordningen blir densamma som den gamla round-robinen.
            const dueIcon = dueCarousel(cycleShownAt, now, CYCLE_HOLD_MS);
            const rot = dueIcon ? live.get(dueIcon) : undefined;
            if (!rot) return;
            cycleShownAt.set(rot.icon, now);
            const frames = rot.frames;
            const curIdx = (cycleFrameIndexRef.current.get(rot.icon) ?? 0) % frames.length;
            const nextIdx = (curIdx + 1) % frames.length;
            // Indexet byts mitt i övertoningen (#408), se startFade.
            const showNext = () => cycleFrameIndexRef.current.set(rot.icon, nextIdx);
            // :cN i cache-nyckeln — frame-bilden bär gruppens inbakade "+N"-
            // siffra och får ALDRIG delas med en bild utan (eller med annan)
            // badge, annars byter pumpen bort siffran vid nästa tick.
            const bakedFrame = (fr: CycleRotation['frames'][number]) => {
                const frameId = `${brickaBaseId(fr.emoji, fr.color)}${fr.saved ? ':sav' : ''}${fr.gold ? ':tm' : ''}${fr.fav ? ':fav' : ''}${fr.tier ? ':sil' : ''}:c${rot.count}`;
                let baked = bakedIconsRef.current.get(frameId);
                if (!baked) {
                    const b = makeBrickaImageData(fr.emoji, fr.color, false, fr.saved, false, false, rot.count, fr.gold, fr.pop, fr.fav, undefined, fr.tier);
                    if (b) { bakedIconsRef.current.set(frameId, b); baked = b; }
                }
                return baked;
            };
            const to = bakedFrame(frames[nextIdx]);
            const from = bakedFrame(frames[curIdx]);
            // Alla brickbilder bakas med samma mått (S/DPR-konstanterna i
            // makeBrickaImageData) — kravet för updateImage.
            if (to && map.hasImage(rot.icon)) {
                // Etiketten byter i SAMMA takt som emojin (Josef 26/8): när
                // fadens nya frame står klar skrivs spegelkällans text om
                // (odebouncat — spegeln är ≤ ~100 features, två setData/sekund
                // är billigt).
                startFade(rot.icon, from, to, syncLabelSource, FADE_MS, 0, showNext);
            } else {
                showNext();
            }
        }, CYCLE_STEP_MS);

        // ── BILDKARUSELLEN (#392, Josef 8/12 kväll: "så att den går sakta och
        // byts") ── Bildhögarna (rot.photo, se deriveGroupBrick) bläddrar i egen
        // takt: en bild står PHOTO_CYCLE_STEP_MS och tonas över på
        // PHOTO_FADE_MS. Symbolpumpens halvsekund var det som fällde den första
        // bläddringen mellan bilderna (cc8adac5: "för snabb"). Klockan startar
        // när högen tänds, så en nytänd hög visar sin första bild en hel takt.
        // Högst en hög byter per tick (dueCarousel), aldrig två samtidigt.
        // Klicket, cirkelklicket och titeln läser cycleFrameIndexRef som förut.
        const PHOTO_CYCLE_STEP_MS = 4000;
        const PHOTO_FADE_MS = 800;
        // Bildbrickan med cirklar har ~4 gånger symbolbrickans pixlar: tonen
        // laddas upp högst var 40:e ms (~25 steg/s), inte varje bildruta.
        const PHOTO_FADE_UPLOAD_MS = 40;
        const PHOTO_TICK_MS = 250;
        // När högens nuvarande bild kom upp, per bild-id. Bara tända högar.
        const photoShownAt = new Map<string, number>();
        // Bakade ramar per bild-id och ram-index. Bara nuvarande och nästa
        // sparas (bilderna är stora); resten bakas när de behövs.
        // v = brickPhotoHiVersion när ramen bakades: har ett original landat
        // sedan dess (#426) bakas ramen om, så karusellen också blir skarp.
        const photoFrames = new Map<string, Map<number, { data: ImageData; v: number }>>();
        const bakePhotoFrame = (rot: CycleRotation, idx: number) => {
            let perIcon = photoFrames.get(rot.icon);
            const hit = perIcon?.get(idx);
            const v = brickPhotoHiVersion();
            if (hit && hit.v === v) return hit;
            const fr = rot.frames[idx];
            // Bilderna har redan laddat (urvalet kräver det). Går de ändå inte
            // att rita hoppas bytet över den här gången. Originalet om det
            // landat (#426), annars miniatyren.
            const img = fr?.photo ? (bestBrickPhoto(fr.photo) ?? brickPhoto(fr.photo, () => {})) : null;
            if (!fr || !img) return undefined;
            const sats = (fr.sats ?? []).map(sat => ({ img: brickPhoto(sat.photo, () => {}), color: sat.color }));
            let b: ReturnType<typeof makeBrickaImageData> = null;
            try {
                // Samma bakning som bakeSingleIcon gör för ram 0 (bildbrickans
                // upplösning, cirklarna med) - samma mått, kravet för updateImage.
                b = makeBrickaImageData(fr.emoji, fr.color, false, fr.saved, false, false, rot.count, fr.gold, fr.pop, fr.fav, BRICKA_DPR * PHOTO_BRICKA_SCALE, fr.tier, img, sats);
            } catch { return undefined; }
            if (!b) return undefined;
            if (!perIcon) { perIcon = new Map(); photoFrames.set(rot.icon, perIcon); }
            const frame = { data: b.data, v };
            perIcon.set(idx, frame);
            return frame;
        };
        const photoInterval = setInterval(() => {
            const map = mapRef.current;
            if (!map || !styleReady(map) || !layerExists(map, 'plain-events')) return;
            const rotations = cycleRotationsRef.current;
            const written = revealWrittenRef.current;
            const now = performance.now();
            // Tända bildhögar just nu (samma villkor som symbolpumpen).
            const live = new Map<string, CycleRotation>();
            for (const f of plainFeaturesRef.current) {
                const rot = rotations.get(f.properties.key);
                if (!rot?.photo || rot.icon !== f.properties.icon) continue;
                if ((written.get(f.properties.key) ?? 0) <= 0.5) continue;
                live.set(rot.icon, rot);
                if (!photoShownAt.has(rot.icon)) photoShownAt.set(rot.icon, now);
            }
            // Släckta eller ombakade högar glöms: tänds de igen står bilden en
            // hel takt innan nästa byte.
            for (const icon of [...photoShownAt.keys()]) if (!live.has(icon)) photoShownAt.delete(icon);
            for (const icon of [...photoFrames.keys()]) if (!live.has(icon)) photoFrames.delete(icon);
            const dueIcon = dueCarousel(photoShownAt, now, PHOTO_CYCLE_STEP_MS);
            const rot = dueIcon ? live.get(dueIcon) : undefined;
            if (!rot || !map.hasImage(rot.icon)) return;
            photoShownAt.set(rot.icon, now);
            const n = rot.frames.length;
            const curIdx = (cycleFrameIndexRef.current.get(rot.icon) ?? 0) % n;
            const nextIdx = (curIdx + 1) % n;
            const from = bakePhotoFrame(rot, curIdx);
            const to = bakePhotoFrame(rot, nextIdx);
            if (!to) return;
            const perIcon = photoFrames.get(rot.icon);
            if (perIcon) for (const i of [...perIcon.keys()]) if (i !== curIdx && i !== nextIdx) perIcon.delete(i);
            // Titeln byter när tonen är klar, som i symbolpumpen. Indexet
            // (det trycket öppnar) byts mitt i tonen (#408).
            startFade(rot.icon, from, to, syncLabelSource, PHOTO_FADE_MS, PHOTO_FADE_UPLOAD_MS, () => cycleFrameIndexRef.current.set(rot.icon, nextIdx));
        }, PHOTO_TICK_MS);

        return () => {
            clearInterval(interval);
            clearInterval(photoInterval);
            fades.forEach(id => cancelAnimationFrame(id));
            fades.clear();
        };
    }, []);

    // ── Z-växlingen: överlappande grannbrickor turas om att ligga överst ──────
    // (Josef 27/9: "växla vilken som är överst ifall de är jättenära varandra".)
    // Kandidater = tända brickor (reveal > 0.5) i bild, minus passerade,
    // nedtonade, valda och önskningar. De projiceras till skärmen VARJE tick -
    // inga move-lyssnare behövs, en flyttad vy ger automatiskt nya högar, och
    // punktmängden är liten (reveal-systemet håller tänt antal till tiotal).
    // STAGGRAT som emojicyklingen: ETT kluster byter front per tick, round-
    // robin, och bytet tonas in via feature-state 'zop' i spegellagret. OBS:
    // huvudlagrets sortKey-stapling (fler event överst) rörs inte - rotationen
    // låter medvetet även ensamma brickor titta fram över en multibricka, för
    // syftet är exponering; klickvägen (pickHoverKey) är data-driven och
    // påverkas inte alls av vad som råkar ritas överst.
    useEffect(() => {
        const setZop = (map: maplibregl.Map, key: string, v: number) => {
            try { map.setFeatureState({ source: FRONT_SOURCE_ID, id: key }, { zop: v }); } catch { /* källan ej redo */ }
        };
        const dropZop = (map: maplibregl.Map, key: string) => {
            try { map.removeFeatureState({ source: FRONT_SOURCE_ID, id: key }); } catch { /* källan ej redo */ }
        };
        // Skriv spegelns bokförda innehåll (zMirrorRef) till källan. Geometri +
        // ikon slås upp i live-datan så kopian alltid pekar på samma bakade bild
        // som brickan under (emojicykling/badge följer med); en nyckel som
        // hunnit försvinna ur datan hoppas över.
        const writeMirror = (map: maplibregl.Map) => {
            const src = map.getSource(FRONT_SOURCE_ID) as maplibregl.GeoJSONSource | undefined;
            if (!src) return;
            const byKey = plainFeatureByKeyRef.current;
            const feats: GeoJSON.Feature[] = [];
            for (const [key, seq] of zMirrorRef.current) {
                const f = byKey.get(key);
                if (!f) continue;
                feats.push({ type: 'Feature', geometry: f.geometry, properties: { key, icon: f.properties.icon, seq } });
            }
            try { src.setData({ type: 'FeatureCollection', features: feats }); } catch { /* källan riven */ }
        };
        // rAF-ramp av 'zop' för EN nyckel (samma teknik som reveal-ramperna).
        // En ny ton avslutar en ev. pågående momentant - i en gömd flik fryser
        // rAF, så nästa tick måste kunna knuffa den i mål.
        const startZFade = (map: maplibregl.Map, key: string, from: number, to: number, onDone: () => void) => {
            zFadeRef.current?.finish();
            const t0 = performance.now();
            let raf = 0;
            const done = () => {
                zFadeRef.current = null;
                setZop(map, key, to);
                onDone();
            };
            const tick = () => {
                if (mapRef.current !== map) { zFadeRef.current = null; return; }
                const p = Math.min(1, (performance.now() - t0) / Z_FADE_MS);
                setZop(map, key, from + (to - from) * p);
                if (p < 1) raf = requestAnimationFrame(tick); else done();
            };
            zFadeRef.current = {
                cancel: () => { cancelAnimationFrame(raf); zFadeRef.current = null; },
                finish: () => { cancelAnimationFrame(raf); done(); },
            };
            raf = requestAnimationFrame(tick);
        };
        // Nollställaren - kallas av pushPlainEvents vid accepterad datapush och
        // av syncPlainLayer när källan återskapats (stilbyte).
        clearZCycleRef.current = () => {
            zFadeRef.current?.cancel();
            const map = mapRef.current;
            if (map) {
                zMirrorRef.current.forEach((_seq, key) => dropZop(map, key));
                const src = map.getSource(FRONT_SOURCE_ID) as maplibregl.GeoJSONSource | undefined;
                try { src?.setData({ type: 'FeatureCollection', features: [] }); } catch { /* källan riven */ }
            }
            zMirrorRef.current.clear();
            zFrontRef.current.clear();
            zLastClusterRef.current = null;
        };
        const interval = setInterval(() => {
            const map = mapRef.current;
            if (!map || !styleReady(map) || !layerExists(map, FRONT_LAYER_ID)) return;
            // Under zoom-gesten är brickorna nålar - rotationen vilar.
            if (isZoomingRef.current) return;
            const byKey = plainFeatureByKeyRef.current;
            const el = map.getContainer();
            const w = el.clientWidth, h = el.clientHeight;
            const pts: OverlapPoint[] = [];
            revealWrittenRef.current.forEach((op, key) => {
                if (op <= 0.5) return;
                if (key.startsWith('wish:')) return;
                const f = byKey.get(key);
                if (!f || f.properties.past || f.properties.dim) return;
                // Vald grupp deltar inte: dess look ägs av DOM-markören och
                // ingen granne ska rotera fram över den öppna brickan.
                if (f.properties.sortKey >= 1_000_000) return;
                const p = map.project([f.geometry.coordinates[0], f.geometry.coordinates[1]]);
                if (p.x < -Z_VIEW_MARGIN_PX || p.y < -Z_VIEW_MARGIN_PX || p.x > w + Z_VIEW_MARGIN_PX || p.y > h + Z_VIEW_MARGIN_PX) return;
                // Bildbrickan (#383/#404) räknas på varandra i sin egen storlek
                // och står STILL överst (#408): ingen granne roteras fram över
                // bilden, och trycket (pickHoverKey) går till den som syns.
                const big = !!f.properties.big;
                pts.push({ key, x: p.x, y: p.y, sortKey: f.properties.sortKey, scale: big ? PHOTO_BRICKA_SCALE : 1, fixed: big });
            });
            // Högar med en bildbricka roteras inte (#408) - de räknas som
            // försvunna här, så en gammal framkopia tonas bort som förut.
            const clusters = overlapClusters(pts, OVERLAP_RADIUS_PX).filter(c => !c.fixed);
            const fronts = zFrontRef.current;
            const mirror = zMirrorRef.current;
            // Städa: högar som försvunnit (panorering/utsläckta brickor) släpper
            // sin front, och en ev. spegelkopia ryker med den.
            const liveIds = new Set(clusters.map(c => c.id));
            let dirty = false;
            for (const [id, key] of [...fronts]) {
                if (liveIds.has(id)) continue;
                fronts.delete(id);
                if (mirror.delete(key)) { dropZop(map, key); dirty = true; }
            }
            if (clusters.length === 0) {
                zLastClusterRef.current = null;
                if (dirty) writeMirror(map);
                return;
            }
            // Round-robin: nästa hög efter den som bytte förra ticken.
            const ids = clusters.map(c => c.id);
            const pickId = ids[(ids.indexOf(zLastClusterRef.current ?? '') + 1) % ids.length];
            zLastClusterRef.current = pickId;
            const cluster = clusters.find(c => c.id === pickId)!;
            const prev = fronts.get(pickId) ?? null;
            const next = nextFront(cluster, prev);
            fronts.set(pickId, next);
            if (next === cluster.topKey) {
                // Varvet är runt: tona BORT kopian så den naturliga toppen tar
                // över igen - spegelns viloläge för högen är "ingen kopia alls".
                if (dirty) writeMirror(map);
                if (prev != null && mirror.has(prev)) {
                    startZFade(map, prev, 1, 0, () => {
                        if (mirror.delete(prev)) { dropZop(map, prev); writeMirror(map); }
                    });
                }
                return;
            }
            // Ny front: in i spegeln överst (högst seq) och tona IN. Förra
            // frontens kopia ligger kvar UNDER tills tonen är klar, så högen
            // aldrig visar ett hål mitt i bytet.
            mirror.set(next, (zSeqRef.current += 1));
            setZop(map, next, 0);
            writeMirror(map);
            startZFade(map, next, 0, 1, () => {
                if (prev != null && mirror.delete(prev)) { dropZop(map, prev); writeMirror(map); }
            });
        }, Z_CYCLE_STEP_MS);
        return () => {
            clearInterval(interval);
            zFadeRef.current?.cancel();
            clearZCycleRef.current = () => {};
        };
    }, []);

    // Spårar ORDNINGEN man bläddrat genom den valda gruppen, så grupp-markörens
    // siffra speglar din position (Nästa → mindre, Bakåt → större). Nollställs
    // när man byter grupp. (Ett event som man går tillbaka till finns redan i
    // listan → ordningen ändras inte, men index/siffran följer det valda.)
    const visitedOrderRef = useRef<string[]>([]);
    const visitedGroupKeyRef = useRef<string | null>(null);
    useEffect(() => {
        if (!selectedEvent || selectedEvent.lat == null || selectedEvent.lng == null) {
            visitedOrderRef.current = [];
            visitedGroupKeyRef.current = null;
            return;
        }
        const gk = groupKeyOf(selectedEvent.lat, selectedEvent.lng);
        if (gk !== visitedGroupKeyRef.current) {
            visitedGroupKeyRef.current = gk;
            visitedOrderRef.current = [selectedEvent.id];
        } else if (!visitedOrderRef.current.includes(selectedEvent.id)) {
            visitedOrderRef.current.push(selectedEvent.id);
        }
        // (Auto-öppningen av den svävande multi-event-listan som låg här är
        // borta med listan själv 31/8 — gruppvalet bor i eventkortet nu.)
    }, [selectedEvent]);

    // 1. Initiera MapLibre kartan en gång
    useEffect(() => {
        if (!mapContainerRef.current) return;

        // Djuplänk från stadssidornas kart-hero: ?plats=<lat>,<lng>[,zoom]
        // öppnar kartan inzoomad på staden i stället för Sverige-vyn. Punkten
        // sätts också som avslöjnings-ANKARE (samma ref som tap-avslöjningen)
        // så brickorna kring staden tänds direkt vid load — och en senare
        // GPS-fix reseedar inte iväg vyn till där besökaren råkar stå.
        let startCenter = START_CENTER;
        let startZoom = startZoomFor(
            mapContainerRef.current.clientWidth,
            mapContainerRef.current.clientHeight,
        );
        {
            // Sidan fångar ?plats= när den monteras och skickar ner den
            // (startPlats): när den här dynamiskt importerade kartan monteras
            // har sidans URL-synk ofta redan skrivit om adressfältet utan
            // plats= (mätt 1/10: adressen omskriven efter 1,4 s, kartan
            // monterad efter 2,8 s) - då öppnade kartan i den sparade staden.
            // Inget fångat än (kartan monterades före sidans effekt) = läs
            // adressfältet, som då inte hunnit skrivas om.
            const plats = startPlats ?? new URLSearchParams(window.location.search).get('plats');
            const djup = parsePlatsParam(plats);
            if (djup) {
                startCenter = [djup.lng, djup.lat];
                startZoom = djup.zoom;
                revealAnchorPtRef.current = { lng: djup.lng, lat: djup.lat };
            } else if (!plats) {
                // INGEN djuplänk: öppna i DIN STAD direkt (Josef 31/8 — "vi ska
                // direkt blicka över staden man är i, inget intro"). Staden är
                // den vi landade i förra besöket (writeStartCity i page.tsx);
                // första besöket har ingen sparad och får Sverige-vyn ovan tills
                // platstjänsten svarar — då tar stadshoppet över.
                // Ankaret sätts med: utan flyttat reveal-ankare tänds inga
                // brickor i staden, bara nål-prickar (kart-ui-regel).
                const saved = readStartCity();
                if (saved) {
                    startCenter = [saved.lng, saved.lat];
                    startZoom = saved.zoom;
                    revealAnchorPtRef.current = { lng: saved.lng, lat: saved.lat };
                }
            }
        }

        let map: maplibregl.Map;
        try {
        map = new maplibregl.Map({
            container: mapContainerRef.current,
            // Bootstrap-stil: en synkron enfärgad bakgrund i nöjesfältets land-färg
            // så kartan renderar direkt. Stil-effekten byter sedan till nöjesfältet
            // (async fetch + transform) efter mount. Bakgrundsfärgen matchar
            // themeparken → bytet syns inte som ett hopp (jfr. tidigare
            // satellit-bootstrap som blixtrade förbi en satellitvy).
            style: BOOTSTRAP_STYLE,
            // Startvy: DIN STAD om vi har en sparad (blocket ovan) — annars
            // södra Sverige på kust-till-kust-avstånd (START_CENTER +
            // startZoomFor) tills platstjänsten svarar och stadshoppet landar.
            // (?plats=-djuplänken vinner över bägge.)
            center: startCenter,
            zoom: startZoom,
            // KARTAN LUTAR SIG NÄRA INPÅ (#286, Josef 24/11: "som i gta 6 ...
            // kartan vinklas och bli 3d i slutet när man är nära", och efter
            // första varvet: "ändrar vinkel samtidigt som man zoomar in så
            // det blir mer smooth och lite tidigare längre upp"): lutningen
            // ÄR kurvans värde för zoomen (pitchForZoom i kontraktet), i varje
            // bildruta. transformCameraUpdate är MapLibres egen krok för det:
            // den körs på varje kamerauppdatering - nypet, hjulet, dubbel-
            // tappen, inertin, flyTo/easeTo/jumpTo och starten - INNAN
            // move-händelserna fyras, så DOM-brickor och etiketter alltid ser
            // den färdiga vyn. (setPitch mitt i en gest dödar gesten: jumpTo
            // -> stop() nollar handlers. En utjämning på moveend prövades
            // först, 24/11, och lutade bara när man släppt - "inte smooth".)
            // Kartan äger därmed lutningen: tvåfingerdraget och högerknapps-
            // vridningen får inte luta den (de hade ändå skrivits över i
            // nästa bildruta). Vridningen (bearing) är kvar som förut.
            transformCameraUpdate: ({ zoom }) => ({ pitch: pitchForZoom(zoom) }),
            touchPitch: false,
            pitchWithRotate: false,
            // Hur långt man får zooma UT. Utan gräns kan man zooma ut till hela
            // världen (zoom 0) vilket kraschar appen — massor av tiles gör att
            // WebGL tappar renderingskontexten. 4 ≈ hela Sverige i bild: gott om
            // kontext men utan den minnestunga kontinent-/världsvyn som dödar GPU:n.
            minZoom: 4,
            // ── Minnestak för tile-cachen ──────────────────────────────────
            // Satellitvyn använder TVÅ raster-källor (bilder + etiketter). Varje
            // 256px-tile blir en GPU-textur (~256 KB). Utan tak växer cachen
            // obegränsat ju mer man pannar/zoomar ("ju mer av kartan man läser
            // in") → minnet drar iväg mot ~600 MB. Vi sätter ett hårt tak per
            // källa och behåller färre zoom-nivåer (default 5) så cachen trimmas
            // löpande i stället för att ackumulera.
            maxTileCacheSize: 80,
            maxTileCacheZoomLevels: 3,
            // Ladda inte om utgångna tiles i bakgrunden — sparar både nät och
            // minne (gamla texturer hålls inte kvar i väntan på refresh).
            refreshExpiredTiles: false,
            // Ingen symbol-crossfade: multibrickornas emoji byts momentant
            // (updateImage), och etikettspegelns text måste byta i SAMMA
            // ögonblick — defaultens 300 ms fade fick texten att släpa nästan
            // en halv cykeltakt efter emojin. Kartans egna lager kör redan
            // opacity-transitioner på 0 överallt, så detta matchar designen;
            // bieffekten är att baskartans ortsnamn poppar in i stället för
            // att tona vid tile-laddning.
            fadeDuration: 0,
            // Ingen attribution PÅ kartan (ägarbeslut 15/9 — 🔥 i botten-dockan
            // täckte ⓘ-hörnet). Källorna (© OpenStreetMap · © CARTO) står i
            // välkomstrutan i stället, vilket OSMF:s attributionsriktlinje
            // tillåter för en startruta som går att öppna igen via "Om" — se
            // WelcomeOverlay. Ta inte bort raden där utan att lägga tillbaka
            // en AttributionControl här.
            attributionControl: false,
            // Dubbelklick/dubbeltapp ZOOMAR IN som på vanliga kartor (Josef
            // 31/8 — periodväxeln som ägde gesten 18–31/8 är borttagen;
            // dag/vecka växlas numera bara i dagväljaren i botten).
            // doubleClickZoom är MapLibres default och lämnas därför på.
        });
        } catch (err) {
            // WebGL kunde inte initieras (ofta "blocked" efter en tidigare
            // kontextförlust). Krascha inte hela appen — visa fallback i stället.
            console.error('Kartan kunde inte initieras (WebGL)', err);
            setMapError(true);
            return;
        }

        mapRef.current = map;
        // Grind-trackern: stil-objektet laddat = pushar/synkar får köra. Fyrar
        // för bootstrap-stilen och efter varje setStyle (stilbytes-effekten
        // stänger grinden när den kallar setStyle). Se styleLoadedRef.
        map.on('style.load', () => { styleLoadedRef.current = true; });
        // Skyddsnät: pekar en feature i källan på en bild som aldrig bakats
        // (t.ex. en push vars bakning avbröts i skarven) bakar vi den på
        // begäran i stället för att brickan blir osynlig med etiketten kvar.
        // v6: 'styleimagemissing'-EVENTET är numera notify-only och fyrar
        // först när det redan är för sent — resolvern är den enda vägen att
        // leverera bilden till den pågående requesten.
        map.setMissingStyleImageResolver((id) => {
            const m = mapRef.current;
            if (m) bakeSingleIconRef.current(m, id);
        });
        // Dev-handtag för felsökning i konsolen (aldrig i produktion).
        if (process.env.NODE_ENV === 'development') {
            (window as unknown as { __vadkulMap?: maplibregl.Map }).__vadkulMap = map;
        }
        // Speglas som state åt de overlays som behöver kartan själv (vägskyltarna
        // projicerar sina geo-ankare vid varje 'move').
        setMapInstance(map);



        let glCanvas: HTMLCanvasElement | null = null;
        let onCtxLost: ((e: Event) => void) | null = null;
        let onCtxRestored: (() => void) | null = null;
        try {
            glCanvas = map.getCanvas();
            if (!glCanvas) {
                console.error('Kartan kunde inte hämta WebGL-canvas.');
                setMapError(true);
                return;
            }
            onCtxLost = (e: Event) => {
                e.preventDefault();
                console.error('WebGL-kontext förlorad, visar felsida.');
                setMapError(true);
            };
            onCtxRestored = () => { try { map.triggerRepaint(); } catch { /* noop */ } };
            glCanvas.addEventListener('webglcontextlost', onCtxLost as EventListener, false);
            glCanvas.addEventListener('webglcontextrestored', onCtxRestored as EventListener, false);
        } catch (postErr) {
            console.error('Krasch under kartinitiering (WebGL canvas):', postErr);
            setMapError(true);
            return;
        }

        // Zoom-klasshantering: under zoom-gesten fälls allt till nålar/prickar
        // (billigt), i vila visas brickorna. DOM-brickorna växlar via CSS-klassen;
        // GL-lagret växlar mellan symbol-lagret (brickor) och cirkel-lagret
        // (prickar). I vila syns ALLA brickor på alla zoomnivåer.
        const container = mapContainerRef.current;
        const setGlLayer = (id: string, visible: boolean) => {
            if (layerExists(map, id)) map.setLayoutProperty(id, 'visibility', visible ? 'visible' : 'none');
        };
        const showNeedles = () => {
            container.classList.remove('map-state-full');
            container.classList.add('map-state-needle');
            setGlLayer('plain-events', false);
            setGlLayer(FRONT_LAYER_ID, false); // spegelkopian följer brickorna
            LABEL_TOGGLE_LAYER_IDS.forEach(id => setGlLayer(id, false)); // text över nål-prickar = svävande etiketter
            // During zoom, show all dots including revealed ones ("har varit" stays at 50%)
            if (layerExists(map, 'plain-events-dots')) {
                map.setPaintProperty('plain-events-dots', 'circle-opacity', PAST_DIM_EXPR);
                map.setPaintProperty('plain-events-dots', 'circle-stroke-opacity', ['*', 0.9, PAST_DIM_EXPR]);
            }
            setGlLayer('plain-events-dots', true);
        };
        const showBricks = () => {
            container.classList.remove('map-state-needle');
            container.classList.add('map-state-full');
            setGlLayer('plain-events', true);
            setGlLayer(FRONT_LAYER_ID, true);
            LABEL_TOGGLE_LAYER_IDS.forEach(id => setGlLayer(id, !labelsHiddenRef.current)); // respektera etikett-toggeln
            // Prickarna göms INTE här — då blir det ett tomt glapp medan symbol-lagret
            // (brickorna) placerar sina ikoner. De ligger kvar tills exitZooming, dvs
            // när zoomen tystnat OCH brickorna hunnit ritas. Så syns alltid något.
        };

        map.on('zoomstart', showNeedles);
        map.on('zoomend', showBricks);

        // ── Multi-event: prick UNDER zoom-gesten, DOM-bricka i vila ───────────────
        // VILO-läget är ALLTID DOM (isZooming=false). Vi förlitar oss INTE på att
        // 'zoomend' fyras (den kan missas vid avbrutna animationer → tidigare bugg där
        // brickorna försvann i vila). I stället: varje zoom-aktivitet markerar "zoomar"
        // + (om)startar en kort vilo-timer. När zoomen tystnat 180 ms → tillbaka till
        // DOM. Prick-lagrens synlighet växlas SYNKRONT (instant, ingen worker-runda)
        // så prick och DOM aldrig överlappar. Ren pan (idle-drift) fyrar inga zoom-
        // events → triggar aldrig prickläget.
        let zoomIdleTimer: ReturnType<typeof setTimeout> | null = null;
        // Göm nål-prickarna FÖRST när brickorna FAKTISKT ritats. 'idle' fyras när
        // kartan ritat klart allt som efterfrågats (ikoner bakade + symboler placerade)
        // — så prickarna kan aldrig försvinna INNAN brickorna syns. Fallback-timeout om
        // idle dröjer (långsamma tiles); hoppar om en ny zoom hunnit börja.
        const hideNeedleDotsWhenRendered = () => {
            const m = mapRef.current;
            if (!m) return;
            const finish = () => {
                if (!isZoomingRef.current && layerExists(m, 'plain-events-dots')) {
                    // Restore conditional opacity in rest state: hide dots under the
                    // revealed bricks (passerade grupper förblir prickar på 50 %)
                    m.setPaintProperty('plain-events-dots', 'circle-opacity', DOT_REST_OPACITY_EXPR);
                    m.setPaintProperty('plain-events-dots', 'circle-stroke-opacity', DOT_REST_STROKE_OPACITY_EXPR);
                }
            };
            m.once('idle', finish);
            setTimeout(finish, 1500);
        };
        const exitZooming = () => {
            zoomIdleTimer = null;
            isZoomingRef.current = false;
            setGlLayer('plain-events', true);            // brickorna ska vara tända i vila
            setGlLayer(FRONT_LAYER_ID, true);
            LABEL_TOGGLE_LAYER_IDS.forEach(id => setGlLayer(id, !labelsHiddenRef.current)); // respektera etikett-toggeln
            // Zoomen kan ha korsat z13 (kategori ↔ titel) — låt spegeln skriva
            // om sig med rätt nivå (signaturvakten gör den till no-op annars).
            scheduleLabelSyncRef.current();
            setGlLayer('multi-event-dots', false);
            setGlLayer('multi-event-dots-count', false);
            setIsZooming(false);
            hideNeedleDotsWhenRendered();                // prickarna kvar tills brickorna ritats
        };
        const markZooming = () => {
            if (zoomIdleTimer) { clearTimeout(zoomIdleTimer); zoomIdleTimer = null; }
            if (!isZoomingRef.current) {
                isZoomingRef.current = true;
                setGlLayer('multi-event-dots', true);
                setGlLayer('multi-event-dots-count', true);
                setIsZooming(true);
            }
            // Auto-exit en kort stund efter SISTA zoom-aktiviteten (robust även om
            // 'zoomend' aldrig kommer) → vilo-läget faller alltid tillbaka till DOM.
            zoomIdleTimer = setTimeout(exitZooming, 180);
        };
        map.on('zoomstart', markZooming);
        map.on('zoom', markZooming);
        map.on('zoomend', markZooming);
        // Extra säkerhetsnät: när ALL rörelse (pan/zoom) lagt sig fyras 'moveend' →
        // tvinga tillbaka vilo-läget (DOM-brickor). Garanterar att isZooming aldrig
        // fastnar i true om en zoom-animation byts ut innan 180 ms-timern hann gå.
        // I vila är detta en no-op (redan false), så ingen flimmer/extra omritning.
        map.on('moveend', exitZooming);

        // MOTORBUGGEN "feature index out of bounds" (#206, se v2MapEngineHeal):
        // ett kakel i en geojson-källa med feature-state kan fällas vid
        // laddning och ritas då inte alls. Läks med en full setData av källans
        // eget innehåll (avstudsad och bromsad) i stället för att bli ett hål i
        // kartan och en Console Error. Mitt i streamen kan en våg som skickas
        // medan getData väntar skrivas över; streamens avslutande normalisering
        // (full setData) lägger tillbaka den. Alla andra fel loggas precis som
        // MapLibre gör när kartan saknar error-lyssnare.
        const requestHeal = createSourceHealer((sourceId) => {
            const src = map.getSource(sourceId) as maplibregl.GeoJSONSource | undefined;
            if (!src || src.type !== 'geojson') return;
            src.getData()
                .then(data => { if (map.getSource(sourceId) === src) src.setData(data); })
                .catch(() => { /* källan riven under tiden - nästa syncPlainLayer bygger om */ });
        });
        // KAKEL SOM INTE GICK ATT HÄMTA (#207, se v2MapEngineHeal): nätfel och
        // tillfälligt överlastad server ger ett nytt försök för just det
        // kaklet i stället för en ruta som saknas och en Console Error.
        const retryTile = createTileRetrier((sourceId, tile) => {
            try {
                if (map.getSource(sourceId)) map.refreshTiles(sourceId, [tile]);
            } catch { /* källan riven under tiden */ }
        });
        map.on('error', (e) => {
            const sourceId = (e as { sourceId?: string }).sourceId;
            if (sourceId && isFeatureIndexError(e.error)) {
                requestHeal(sourceId);
                return;
            }
            const tile = (e as { tile?: { tileID?: { canonical?: TileXYZ } } }).tile?.tileID?.canonical;
            if (sourceId && tile && isRetryableTileFetch(e.error)) {
                const xyz = { x: tile.x, y: tile.y, z: tile.z };
                if (retryTile(sourceId, xyz) === 'gave-up') {
                    console.warn(`Kartkaklet ${xyz.z}/${xyz.x}/${xyz.y} i ${sourceId} gick inte att hämta`, e.error);
                }
                return;
            }
            console.error(e.error ?? e);
        });

        // OBS: klickvägen använder INTE queryRenderedFeatures. Motorbuggen
        // (samma klass som stream-normaliseringens "Out of bounds") gör att
        // symbol-queryn dels kan KASTA, dels — värre — returnera SKRÄP:
        // verifierat 25/8 gav en punkt-query 86 träffar med event från hela
        // landet under en enda pixel (kollisionsindexets bucket-mappning
        // pekar fel när etikettspegeln byter tiles). All träffbedömning går
        // därför via pickHoverKey, som räknar manuellt på plainFeaturesRef +
        // reveal-write-cachen och är immun mot query-indexet.

        map.on('click', (e) => {
            // Varje kartklick (bricka eller ej — men aldrig efter en pan,
            // MapLibre skickar ingen 'click' då) rapporteras till sidan, som
            // fäller ihop kategorikolumnen med det (Josef 31/8).
            onMapClickRef.current?.();
            // Klick på en SYNLIG GL-markör = öppna. pickHoverKey tillämpar
            // samma regler som hovern: bara avslöjade brickor är valbara
            // (dolda ska skrapas fram av det allmänna klicket, inte öppnas),
            // nedtonade räknas inte när en sort är framklickad.
            // TRYCK PÅ TEXTEN (#401, Josef 9/12: "om man klickar på den
            // texten. alltså inte dra. då ska man ju öppna det eventet som den
            // tillhör"): ingen bricka under trycket -> pröva de tända
            // etiketterna (pickLabelKey). Brickan går före texten.
            const hitKey = pickHoverKey(map, e as unknown as maplibregl.MapLayerMouseEvent)
                ?? pickLabelKey(map, e as unknown as maplibregl.MapLayerMouseEvent);
            if (hitKey) {
                // En väntande etikett-toggle från ett tidigare samma-plats-
                // klick ska inte fyra av mitt i kort-öppningen.
                if (labelToggleTimerRef.current != null) {
                    clearTimeout(labelToggleTimerRef.current);
                    labelToggleTimerRef.current = null;
                }
                // Kort-öppningen körs HÄRIFRÅN i stället för via MapLibres
                // delegerade lager-lyssnare — delegatens interna query är
                // både oskyddad och opålitlig (se ovan).
                poiSignPopupRef.current?.close();
                onGlMarkerClick(e as unknown as maplibregl.MapLayerMouseEvent, hitKey);
                return;
            }
            // Ett moln under klicket pyser bort (#313, Josef 1/12: "om man
            // klickar på ett moln så ska det försvinna"). Bara här, efter
            // brickan: ett klick på en synlig bricka öppnar den och rör inte
            // molnen. Klicket flyttar molnhålet som vanligt (#309).
            cloudsRef.current?.poofAt(e.point.x, e.point.y);
            // Platsskylt under trycket (#225): visa vad den är. Resten av
            // tomt-klickets beteende (stäng kortet) gäller som vanligt.
            poiSignPopupRef.current?.handleClick(e.point);
            // Tom karta-tap (eller bara dolda brickor under fingret) = stäng öppet eventkort.
            onSelectEventRef.current(null); // stäng eventkortet (klick utanför markör)
            onSelectWishRef.current?.(null); // stäng ev. öppet önske-kort
        });

        // GL-markör/prick klickad → välj eventet (eller gissa i spelläget). Handlern
        // registreras en gång; den matchar lagret så fort det (åter)installerats.
        /**
         * Vilken brickas nyckel ligger under pekaren? Samma urval som klicket
         * (se onGlMarkerClick nedan): bara avslöjade brickor är valbara, och
         * bland dem vinner den vars mitt ligger närmast pekaren — ikonens
         * träffyta är större än den synliga romben, så hit-boxarna överlappar i
         * ett kluster. Delas av klicket och hover-bubblan.
         */
        const pickHoverKey = (m: maplibregl.Map, e: maplibregl.MapLayerMouseEvent): string | undefined => {
            // Kandidaterna kommer ur DATAN (tända nycklar i write-cachen +
            // feature-uppslaget), INTE ur e.features/queryRenderedFeatures:
            // dels är query-indexet opålitligt (motorbuggen — se klick-
            // handlern), dels saknar det allmänna klicket helt e.features.
            // Bara avslöjade brickor är valbara; passerade grupper är prickar
            // och ska inte öppnas härifrån.
            const ANCHOR_LIFT_PX = 28;
            const byKey = plainFeatureByKeyRef.current;
            // Z-växlingens framroterade kopior ligger över hela brick-lagret.
            const mirror = zMirrorRef.current;
            // Bildbrickornas faktiska skala vid den här zoomen - bildcirklarna
            // (#383) sitter långt från mitten och prövas mot sina egna rutor.
            const photoScale = interpolateZoomStops(GL_ICON_SIZE_STOPS, m.getZoom()) * PHOTO_BRICKA_SCALE;
            const cands: BrickHitCandidate[] = [];
            revealWrittenRef.current.forEach((op, key) => {
                if (op <= 0.5) return;
                const f = byKey.get(key);
                if (!f || f.properties.past) return;
                // EN FRAMKLICKAD SORT GÖR RESTEN OKLICKBARA (Josef 10/8): är en
                // emoji vald i raden ska bara brickor som HAR sorten gå att
                // öppna — nedtonade grannar snodde annars klicket i kluster.
                // Önskningar saknar `dim` → alltid klickbara.
                if (highlightEmojiRef.current != null && f.properties.dim) return;
                const pp = m.project([f.geometry.coordinates[0], f.geometry.coordinates[1]]);
                // Bildbrickan (#383) är större: mitten sitter högre och
                // träffytan är bredare, i samma skala.
                // Avståndet räknas i brickans egen skala, så en bildbricka
                // inte förlorar klicket mot en mindre granne mitt i sin kropp.
                const k = f.properties.big ? PHOTO_BRICKA_SCALE : 1;
                // Pekaren på en bildcirkel (#383) = träff mitt i brickan.
                const onSat = (f.properties.sat ?? 0) > 0
                    && brickaSatAt(e.point.x - pp.x, e.point.y - pp.y, photoScale, f.properties.sat ?? 0) >= 0;
                const d = onSat ? 0 : Math.hypot(pp.x - e.point.x, pp.y - (e.point.y + ANCHOR_LIFT_PX * k)) / k;
                if (d > BRICK_HIT_RADIUS_PX) return;
                const seq = mirror.get(key);
                cands.push({ key, d, rank: seq != null ? 2_000_000 + seq : f.properties.sortKey, count: f.properties.count });
            });
            // Pekaren PÅ en kropp: den som är ritad överst vinner (#408, en
            // bildbricka över en granne). Annars närmast, lika: flest event.
            return pickBrickHit(cands);
        };
        // Vilken TEXT ligger under pekaren (#401)? De tända etiketterna i
        // spegelkällan (labelFeatsRef: texten för den ram som visas), prövade
        // i sina lägen i MapLibres ordning (pickLabelHit, testad). Datadrivet
        // som pickHoverKey - aldrig queryRenderedFeatures. Inte när
        // etiketterna är dolda (zoomgesten, etikett-toggeln), inte den valdas
        // (kortet under brickan står där) och inte nedtonade.
        const pickLabelKey = (m: maplibregl.Map, e: maplibregl.MapLayerMouseEvent): string | undefined => {
            if (labelsHiddenRef.current || isZoomingRef.current) return undefined;
            const textPx = interpolateZoomStops(LABEL_TEXT_SIZE_STOPS, m.getZoom());
            const written = revealWrittenRef.current;
            const cands: LabelHitCandidate[] = [];
            for (const f of labelFeatsRef.current) {
                const p = f.properties;
                if ((written.get(p.key) ?? 0) <= 0.5 || p.past || p.sortKey >= 1_000_000) continue;
                if (highlightEmojiRef.current != null && p.dim) continue;
                const pp = m.project([f.geometry.coordinates[0], f.geometry.coordinates[1]]);
                const dx = e.point.x - pp.x;
                const dy = e.point.y - pp.y;
                if (Math.abs(dx) > 320 || Math.abs(dy) > 220) continue;
                const side = Number((p as unknown as Record<string, unknown>)[TITLE_SIDE_PROP]) || 0;
                const sticky = (p as unknown as Record<string, unknown>)[PHOTO_ANCHOR_PROP];
                cands.push({ key: p.key, dx, dy, ...labelHitSize(p, textPx), placements: labelPlacementsFor(side, !!p.big, typeof sticky === 'string' ? sticky : null, !!p.labelChip) });
            }
            return pickLabelHit(cands, textPx);
        };
        // Bildcirkelns event (#383) under pekaren för brickan `key`, annars
        // undefined. Samma skala och rutor som pickHoverKey.
        const pickSatEventId = (m: maplibregl.Map, e: maplibregl.MapLayerMouseEvent, key: string): string | undefined => {
            const f = plainFeatureByKeyRef.current.get(key);
            const n = f?.properties.sat ?? 0;
            if (!f || n <= 0) return undefined;
            const pp = m.project([f.geometry.coordinates[0], f.geometry.coordinates[1]]);
            const photoScale = interpolateZoomStops(GL_ICON_SIZE_STOPS, m.getZoom()) * PHOTO_BRICKA_SCALE;
            const i = brickaSatAt(e.point.x - pp.x, e.point.y - pp.y, photoScale, n);
            if (i < 0) return undefined;
            // Bläddrar högen (#392): cirklarna i den ram som VISAS just nu.
            // Annars (skarven vid en push) ram 0, som den nybakade bilden visar.
            const rot = cycleRotationsRef.current.get(key);
            const fr = rot?.photo && rot.icon === f.properties.icon ? shownCycleFrame(rot, cycleFrameIndexRef.current) : undefined;
            return fr?.sats ? fr.sats[i]?.eventId : brickSatsRef.current.get(key)?.[i];
        };

        const onGlMarkerClick = (e: maplibregl.MapLayerMouseEvent, pickedKey?: string) => {
            // Plocka rätt bricka bland ALLA träffar under fingret — inte bara
            // features[0] (då snodde en dold/enskild granne klicket: den "döda
            // klick"-buggen). Två regler, i ordning:
            //   1) bara AVSLÖJADE brickor är valbara (dolda ska skrapas fram av det
            //      allmänna klicket, inte öppnas direkt) — multi-event-dots o.d. är
            //      alltid valbara.
            //   2) bland de valbara vinner den med FLEST event (count) — samma
            //      prioritet som z-staplingen, så en fler-event-bricka aldrig
            //      förlorar klicket till en enskild bricka som råkar ligga under.
            // Urvalet (avslöjade brickor, närmast pekaren vinner) ligger i
            // pickHoverKey ovan — hover-bubblan måste peka ut exakt samma bricka
            // som klicket öppnar. Inga kandidater = bara dolda brickor under
            // fingret → låt det allmänna klicket avslöja dem i stället.
            const key = pickedKey ?? pickHoverKey(map, e);
            // ÖNSKE-bricka (nyckel "wish:<id>") → öppna det lilla önske-kortet
            // (renderas av sidan) i stället för ett eventkort. Önskningar finns
            // aldrig i groups, så de måste fångas FÖRE grupp-uppslaget.
            if (key?.startsWith('wish:')) {
                const wish = wishesRef.current.find(w => `wish:${w.id}` === key);
                if (wish) onSelectWishRef.current?.(wish);
                return;
            }
            const group = key ? groupsRef.current.get(key) : undefined;
            if (!group || group.length === 0) return;
            // FLERA event på samma plats → skicka upp gruppen (onSelectGroup):
            // sidan visar väljarlistan I EVENTKORTET (31/8 — ersätter den
            // svävande listan). Ett enda event → öppna direkt.
            if (group.length > 1) {
                // FRAMKLICKAD SORT FÖRST (Josef 10/8): har man valt 🎪 i emoji-
                // raden och öppnar en multibricka ska listan slå upp på 🎪:an —
                // det var ju den man letade efter. Utan det landade man på
                // gruppens visade frame, alltså vilken sort som helst av de
                // andra i högen. Brickan står redan stilla på sorten (pickedRep
                // i plainData), så listan säger samma sak som kartan.
                const picked = highlightEmojiRef.current == null ? undefined : group.find(
                    ev => !isEventPast(ev, Date.now()) && eventEmoji(ev) === highlightEmojiRef.current,
                );
                // Annars: det event vars frame VISAS just nu (pumpens frame-index
                // via shownCycleEvent) — inte gruppens första. Saknas rotation
                // (t.ex. alla frames samma emoji) → redan valt event i gruppen,
                // sen första KOMMANDE (passerade ska inte öppnas av brick-klicket
                // när kommande finns), sist group[0].
                // Tryck på en bildcirkel vid sidan (#383) öppnar DET eventet.
                const satId = key ? pickSatEventId(map, e, key) : undefined;
                const rep = (satId ? group.find(ev => ev.id === satId) : undefined)
                    || picked
                    || shownCycleEvent(key ? cycleRotationsRef.current.get(key) : undefined, cycleFrameIndexRef.current, group)
                    || group.find(ev => ev.id === selectedEventValRef.current?.id)
                    // Högen står still på ett snart-event med bild (#383):
                    // öppna DET, inte högens första - annars blev den valda
                    // brickan ett annat event utan bild (Josef 8/12 kväll).
                    || soonPhotoEvent(group, Date.now(), brickPhotoReady, ev => isEventPast(ev, Date.now()), popularOpenRef.current)
                    || group.find(ev => !isEventPast(ev, Date.now()))
                    || group[0];
                // SAMMANSLAGEN BILDHÖG (#399): högen bär event från flera
                // platser. Trycket öppnar eventet man tryckte på (cirkeln
                // eller den stora i mitten) - väljarlistan bara när DESS
                // plats har flera event, precis som en vanlig hög där.
                if (key && photoMergeRef.current.has(key) && isValidLatLng(rep.lat, rep.lng)) {
                    const own = rawGroupsRef.current.get(groupKeyOf(rep.lat!, rep.lng!));
                    const target = (own && soleUpcomingEvent(own, Date.now())) || rep;
                    if (own && own.length > 1) onSelectGroupRef.current?.(own, target);
                    onSelectEventRef.current(target);
                    zoomInOnFirstEventClick(target);
                    return;
                }
                // rep väljs (kortet öppnas/kameran justeras som vanligt) och
                // gruppen skickas upp — kortet visar väljarlistan tills valet.
                // Är bara ett event kvar i högen går det före rep:en, och sidan
                // öppnar kortet direkt utan listan (#505).
                const target = soleUpcomingEvent(group, Date.now()) ?? rep;
                onSelectGroupRef.current?.(group, target);
                onSelectEventRef.current(target);
                zoomInOnFirstEventClick(target);
                return;
            }
            onSelectEventRef.current(group[0]);
            zoomInOnFirstEventClick(group[0]);
        };
        const setPointer = () => { const c = map.getCanvas(); if (c) c.style.cursor = 'pointer'; };
        const clearPointer = () => { const c = map.getCanvas(); if (c) c.style.cursor = ''; };

        // Håll musen över en bricka med flera event → en liten avlång bubbla med
        // ALLA emojis brickan innehåller (Josef 9/8). Då ser man vad som ligger
        // under utan att behöva öppna listan. Samma emoji flera gånger visas en
        // gång med "×N". Följer musen mellan brickor; försvinner när man lämnar.
        // BUBBLAN STÅR KVAR EN STUND (#403): symbolerna i den går att klicka,
        // så den får inte försvinna när musen går från brickan upp till den.
        // Pekaren över bubblan avbryter timern (onMouseEnter på bubblan).
        const cancelPeekHide = () => {
            if (peekHideTimerRef.current != null) { clearTimeout(peekHideTimerRef.current); peekHideTimerRef.current = null; }
        };
        const hidePeekSoon = () => {
            if (peekHideTimerRef.current != null) return;
            peekHideTimerRef.current = setTimeout(() => { peekHideTimerRef.current = null; setHoverPeek(null); }, HOVER_PEEK_HIDE_MS);
        };
        const hoverPeek = (e: maplibregl.MapLayerMouseEvent) => {
            const key = pickHoverKey(map, e);
            // Handen ska bara visas över det som FAKTISKT går att öppna:
            // mouseenter tänder den för hela lagret, men med en framklickad sort
            // är de nedtonade brickorna inte längre klickbara. Utan det här
            // lovade pekaren ett klick som inte hände. Texten under en tänd
            // bricka går också att öppna (#401).
            const cur = map.getCanvas();
            if (cur) cur.style.cursor = key || pickLabelKey(map, e) ? 'pointer' : '';
            // PÅ VÄG TILL BUBBLAN (#429, Josef 9/12: "den försvinner samtidigt
            // som jag flyttar musen dit, så jag hinner aldrig kunna klicka"):
            // på vägen upp passerar pekaren ofta en grannbricka, och hovern
            // bytte då direkt till den (en bricka med ett event stängde
            // bubblan). I triangeln mellan där pekaren senast var på brickan
            // och bubblans nederkant står bubblan kvar, vad som än ligger
            // under (isHeadingToPeek, testad). Sidledes eller nedåt hamnar
            // man utanför, och hovern följer musen mellan brickor som förut.
            // KORRIDOREN (#429 andra varvet, Josef: "när jag hovrar så
            // försvinner den fortfarande"): triangeln blev platt för vanliga
            // brickor (pekaren lämnar träffytan ~6 px under bubblan), och
            // grannarnas träffytor överlappar brickans övre halva. Bubblan
            // står därför också kvar i rektangeln som rymmer den och brickans
            // kropp ner till mitten (keepsPeek, testad).
            const peekBox = peekBoxRef.current;
            const apex = peekApexRef.current;
            if (peekBox && apex && key !== apex.key) {
                const c = map.getCanvas().getBoundingClientRect();
                const r = peekBox.getBoundingClientRect();
                const box = { left: r.left - c.left, right: r.right - c.left, top: r.top - c.top, bottom: r.bottom - c.top };
                const body = peekBodyRef.current?.key === apex.key ? peekBodyRef.current : null;
                if (keepsPeek(e.point, apex, box, body)) { cancelPeekHide(); return; }
            }
            if (!key) { hidePeekSoon(); return; }
            const group = groupsRef.current.get(key);
            // En bricka med ett event stänger efter samma frist, inte direkt
            // (#429 andra varvet): ett snett tag över en granne och tillbaka
            // ska inte släcka bubblan.
            if (!group || group.length < 2) { hidePeekSoon(); return; }
            cancelPeekHide();
            // Triangelns spets följer pekaren så länge den är på brickan.
            peekApexRef.current = { key, x: e.point.x, y: e.point.y };
            // Räkna ihop emojis i gruppens ordning (först påträffad först).
            const tally: { emoji: string; category: string | null; count: number }[] = [];
            for (const ev of group) {
                const emoji = eventEmoji(ev);
                const hit = tally.find(t => t.emoji === emoji);
                if (hit) hit.count += 1; else tally.push({ emoji, category: ev.category ?? null, count: 1 });
            }
            // Bubblan står över BRICKAN: featurens punkt (en sammanslagen
            // bildhög, #399, står på ledarens plats) och dess faktiska topp -
            // bildbrickan är större (#403, Josef 9/12: "den måste vara högre
            // upp för att inte vara ivägen").
            const f = plainFeatureByKeyRef.current.get(key);
            const anchor = group.find(ev => isValidLatLng(ev.lat, ev.lng));
            const lngLat: [number, number] | null = f
                ? [f.geometry.coordinates[0], f.geometry.coordinates[1]]
                : anchor ? [anchor.lng!, anchor.lat!] : null;
            if (!lngLat) { setHoverPeek(null); return; }
            // Skärmläget räcker att räkna en gång: bubblan tas bort så fort
            // kartan börjar röra sig (movestart nedan).
            const p = map.project(lngLat);
            const lift = brickaTopAboveCoordPx(map.getZoom(), !!f?.properties.big) + HOVER_PEEK_GAP_PX;
            // Brickans kropp på skärmen, för korridoren (#429): mitten sitter
            // BRICKA_CENTER_ABOVE_COORD över koordinaten och kroppen är S·√2
            // bred, i lagrets icon-size (gånger bildbrickans skala).
            const bodyScale = interpolateZoomStops(GL_ICON_SIZE_STOPS, map.getZoom()) * (f?.properties.big ? PHOTO_BRICKA_SCALE : 1);
            peekBodyRef.current = { key, x: p.x, mid: p.y - BRICKA_CENTER_ABOVE_COORD * bodyScale, halfW: (BRICKA_IMG_S * Math.SQRT2 / 2) * bodyScale };
            setHoverPeek(prev => (prev && prev.key === key && prev.x === p.x && prev.y === p.y && prev.lift === lift && prev.total === group.length)
                ? prev
                : { key, items: tally, total: group.length, x: p.x, y: p.y, lift });
        };
        const clearHoverPeek = () => { cancelPeekHide(); peekApexRef.current = null; peekBodyRef.current = null; setHoverPeek(null); };
        // SYMBOLEN I BUBBLAN ÖPPNAR HÖGEN MED DEN VALD (#403, Josef 9/12: "den
        // symbolen jag klickar på ska ju bara den som blir vald när man visar
        // eventet i listan"): första kommande eventet med symbolen (tidigast),
        // väljarlistan för dess plats - samma väg som brickklicket.
        openPeekSymbolRef.current = (key: string, emoji: string) => {
            clearHoverPeek();
            const group = groupsRef.current.get(key);
            if (!group) return;
            const now = Date.now();
            const withEmoji = group.filter(ev => eventEmoji(ev) === emoji)
                .sort((a, b) => (a.time?.getTime() ?? Infinity) - (b.time?.getTime() ?? Infinity));
            const ev = withEmoji.find(x => !isEventPast(x, now)) ?? withEmoji[0];
            if (!ev) return;
            const own = photoMergeRef.current.has(key) && isValidLatLng(ev.lat, ev.lng)
                ? rawGroupsRef.current.get(groupKeyOf(ev.lat!, ev.lng!))
                : group;
            if (own && own.length > 1) onSelectGroupRef.current?.(own, ev);
            onSelectEventRef.current(ev);
            zoomInOnFirstEventClick(ev);
        };

        // INGA delegerade lager-lyssnare (varken click eller hover): delegaten
        // kör MapLibres queryRenderedFeatures internt på varje event, och den
        // är både oskyddad och opålitlig (motorbuggen — se klick-handlern).
        // Klicket körs från det allmänna klick-handlern ovan via pickHoverKey;
        // hovern likaså: hoverPeek sätter både pekare och bubbla själv.
        map.on('mousemove', hoverPeek);
        // Till bubblan lämnar man kartans canvas - den får stå kvar en stund (#403).
        map.getCanvas().addEventListener('mouseleave', () => { clearPointer(); hidePeekSoon(); });
        // Panorering/zoom får inte lämna kvar en bubbla vid fel bricka.
        map.on('movestart', clearHoverPeek);

        /** Tvåfingersgest = nyp/zoom. Räknas inte som "användaren tog över
         *  kartan", så bildspelet får rulla vidare medan man zoomar. */
        const isPinch = (ev?: MouseEvent | TouchEvent | WheelEvent) =>
            !!ev && 'touches' in ev && ev.touches.length >= 2;

        map.on('drag', (e) => {
            if (onMapDragRef.current) {
                onMapDragRef.current();
            }
            if (isPinch(e.originalEvent)) return;
            handleMapUserInteractionRef.current();
        });

        // ZOOM STOPPAR INTE BILDSPELET (Josef 9/8): siffrorna räknar det som
        // syns i vyn, så att zooma ut och in ÄR att utforska — man ser talen
        // och brickorna växa och krympa. Därför ingen 'wheel'-avstängning,
        // och en tvåfingersnyp (pinch) räknas som zoom. (Dubbelklickzoomen är
        // PÅ igen sedan 31/8 — periodväxeln som ägde gesten 18–31/8 är
        // borttagen, se map-init. Klicken i ett dubbelklick stoppar dock
        // bildspelet via click-handlern nedan, som varje annat klick.)
        // Ett enfingerstouch är däremot början på en panorering eller en tapp
        // och stoppar som förut.
        map.on('touchstart', (e) => {
            if (isPinch(e.originalEvent)) return;
            handleMapUserInteractionRef.current();
        });
        // Varje klick (aldrig efter en pan — maplibre skickar ingen 'click'
        // då) räknas som att användaren tog över kartan. (Dubbeltapp-
        // detekteringen som bodde här 18–31/8 är borta med periodväxeln.)
        map.on('click', () => {
            handleMapUserInteractionRef.current();
        });

        // (Projektions-uppdateraren som höll den svävande multi-event-listan
        // fastnitad vid sin bricka är borta med listan 31/8.)

        // Uppdatera synliga bounds + center-callback. THROTTLAD: idle-driftens
        // panBy fyrar 'moveend' ~60fps och setMapBounds triggar marker-omsync —
        // kör därför som mest ~var 200ms (≈5x/sek) i stället för varje frame.
        let moveEndTimer: ReturnType<typeof setTimeout> | null = null;
        let moveEndLastAt = 0;
        const applyBounds = () => {
            moveEndLastAt = performance.now();
            const b = map.getBounds();
            setMapBounds(b);
            setMergeZoom(Math.round(map.getZoom() * 2) / 2);
            setPhotosOn(photosAtZoom(map.getZoom()));
            if (onCenterChangeRef.current) {
                const center = map.getCenter();
                onCenterChangeRef.current(center.lat, center.lng, map.getZoom(), {
                    west: b.getWest(), south: b.getSouth(), east: b.getEast(), north: b.getNorth(),
                });
            }
        };
        const handleMoveEnd = () => {
            const since = performance.now() - moveEndLastAt;
            if (since >= 200) {
                if (moveEndTimer) { clearTimeout(moveEndTimer); moveEndTimer = null; }
                applyBounds();
            } else if (!moveEndTimer) {
                moveEndTimer = setTimeout(() => { moveEndTimer = null; applyBounds(); }, 200 - since);
            }
        };

        map.on('moveend', handleMoveEnd);

        // ── Reveal följer SKÄRMMITTEN (Josef 26/8) ────────────────────────────
        // Ersätter "INGEN reseed på moveend"-beslutet (12/8): de ~50 tända
        // brickorna ska stå öppna kring skärmens MITT utan att man klickar, och
        // "man flyttar sig för att flytta den" — panorering räknar om urvalet
        // kring den nya mitten. Två regler gör att den gamla moveend-buggen
        // (moln-driften reseedade bort tap-urvalet) inte kommer tillbaka:
        //   1. Ett satt ANKARE (tap eller områdes-draget nedan) vinner alltid
        //      över mitt-följningen — programmatiska rörelser (drift, bildspel,
        //      flyTo till valt event) rör inte urvalet.
        //   2. Bara en ANVÄNDAR-gest (e.originalEvent finns: drag/nyp/hjul)
        //      släpper ankaret och lämnar tillbaka rodret till mitten.
        // Throttlad under rörelse; moveend nollar throtteln så slutläget alltid
        // räknas om (recomputen är billig — egen avståndsräkning, ingen
        // queryRenderedFeatures).
        let revealFollowLastAt = 0;
        const revealFollowCenter = (e: { originalEvent?: unknown }) => {
            if (revealTweenRef.current != null) { cancelAnimationFrame(revealTweenRef.current); revealTweenRef.current = null; }
            const now = performance.now();
            if (now - revealFollowLastAt < 250) return;
            revealFollowLastAt = now;
            recomputeRevealSeedRef.current();
        };
        const revealFollowEnd = (e: { originalEvent?: unknown }) => {
            revealFollowLastAt = 0;
            revealFollowCenter(e);
            // Brickornas sida av bilden (#262) räknas i spegelsynken - även
            // när samma brickor står kvar efter panoreringen.
            scheduleLabelSyncRef.current();
        };
        map.on('move', revealFollowCenter);
        map.on('moveend', revealFollowEnd);

        // ── Drag INOM brickområdet flyttar urvalet (Inaktiverad) ──────────────
        // Drag-and-drop för eventbrickor har inaktiverats enligt Josef 26/8.

        // Rapportera initialt läge
        map.once('load', () => {
            const b0 = map.getBounds();
            setMapBounds(b0);
            setMergeZoom(Math.round(map.getZoom() * 2) / 2);
            setPhotosOn(photosAtZoom(map.getZoom()));
            // Installera GL-markörlagret + pusha första datan.
            syncPlainLayerRef.current();
            if (onCenterChangeRef.current) {
                const center = map.getCenter();
                onCenterChangeRef.current(center.lat, center.lng, map.getZoom(), {
                    west: b0.getWest(), south: b0.getSouth(), east: b0.getEast(), north: b0.getNorth(),
                });
            }
            // Startvy: INGEN platsfråga vid sidladdning (Josef 10/10 - "den
            // begär tillträde till gps" var första intrycket i en FB-grupp,
            // innan man ens läst vad VADKUL är). Har man redan tillåtit platsen
            // hämtas den tyst (ingen ruta); annars frågar sidan först när
            // onboardingen slutar i "där jag är" (locationAskNonce).
            // ZOOMA INTE in dit - kameran styrs av sidan. Vi sätter bara
            // userPos; pricken visar var man är och stadshoppet hoppar dit.
            //
            // Livrem: svarar man JA långt efter att frågan dök upp (eller
            // släpper på plats i webbläsarens inställningar) hämtar vi igen så
            // positionen ändå landar. Permissions-API:t saknas i äldre Safari;
            // där blir det ingen tyst hämtning, bara sidans fråga.
            navigator.permissions?.query({ name: 'geolocation' as PermissionName })
                .then(status => {
                    // mapRef nollas i effektens städning - då är kartan
                    // avmonterad och det finns ingen att flytta.
                    if (status.state === 'granted' && mapRef.current) askPosition();
                    status.onchange = () => {
                        if (status.state === 'granted' && mapRef.current) askPosition();
                    };
                })
                .catch(() => { /* API:t finns inte - strunt samma */ });
            // Initialt seed: de N närmast SKÄRMENS MITT (Josef 26/8 — mitt-
            // följningen ovan tar sedan över: panorering räknar om kring nya
            // mitten, tap/områdes-drag sätter ankare som vinner tills nästa
            // användar-gest). Den gamla regeln "inget tänds utan känd plats"
            // är ersatt av ägarbeslutet att de 50 kring mitten alltid står öppna.
            recomputeRevealSeedRef.current();
        });

        return () => {
            if (moveEndTimer) clearTimeout(moveEndTimer);
            if (zoomIdleTimer) clearTimeout(zoomIdleTimer);
            if (glCanvas && onCtxLost) glCanvas.removeEventListener('webglcontextlost', onCtxLost as EventListener);
            if (glCanvas && onCtxRestored) glCanvas.removeEventListener('webglcontextrestored', onCtxRestored as EventListener);
            // Reveal: lyssnare + rAF (vilo-skrivning + vandring).
            if (revealCleanupRef.current) { revealCleanupRef.current(); revealCleanupRef.current = null; }
            if (revealRafRef.current != null) { cancelAnimationFrame(revealRafRef.current); revealRafRef.current = null; }
            if (revealTweenRef.current != null) { cancelAnimationFrame(revealTweenRef.current); revealTweenRef.current = null; }
            // Områdes-dragets fönsterlyssnare (Inaktiverad)
            // Pågående marker-stream + målnings-runda (map.remove() tar lyssnarna,
            // timers måste vi städa själva).
            if (streamCleanupRef.current) { streamCleanupRef.current(); streamCleanupRef.current = null; }
            if (paintRoundRef.current) { paintRoundRef.current.canceled = true; paintRoundRef.current = null; }
            map.remove();
            mapRef.current = null;
            setMapInstance(null);
        };
    }, []);

    // Kör fn så snart kartans stil är redo (annars går setProjection fel).
    // styleLoadedRef, inte isStyleLoaded(): den senare är false under all
    // tile-laddning och då fyrar style.load aldrig → anropet tappades tyst.
    const runWhenStyleReady = (fn: (map: maplibregl.Map) => void) => {
        const map = mapRef.current;
        if (!map) return;
        if (styleLoadedRef.current) fn(map);
        else map.once('style.load', () => fn(map));
    };

    // Byt från bootstrap-stilen till nöjesfältet så snart kartan finns. Körs en
    // gång — det finns bara en basstil. Markörerna ligger som DOM-element i
    // container och påverkas inte av setStyle.
    useEffect(() => {
        const map = mapRef.current;
        if (!map) return;
        let cancelled = false;
        // setStyle ersätter HELA stilen → projektionen nollställs. Återställ
        // globe när nya stilen laddat klart.
        const afterLoad = () => {
            applyProjection(map, isGlobeRef.current);
            // setStyle rensade GL-markörlagret (källa/bilder/lager) — återinstallera.
            // instant: användaren har redan sett markörerna — återställ allt direkt,
            // ingen ny pö-om-pö-stream (och ingen latch-återöppning av ladda-pillen).
            syncPlainLayerRef.current({ instant: true });
        };
        const applyStyle = (style: string | maplibregl.StyleSpecification) => {
            // Ny stil på väg in → grinden stängs tills dess 'style.load' fyrar
            // (init-effektens lyssnare öppnar den igen, före afterLoad).
            styleLoadedRef.current = false;
            map.setStyle(style);
            map.once('style.load', afterLoad);
        };
        // Nöjesfälts-kartan: Voyager i en mildare, naturlig palett. Hämta +
        // transformera en gång, cacha sedan i themeParkStyleRef.
        if (themeParkStyleRef.current) {
            applyStyle(themeParkStyleRef.current);
        } else {
            fetchAndTransformThemeParkStyle()
                .then(style => {
                    themeParkStyleRef.current = style;
                    if (!cancelled) applyStyle(style);
                })
                .catch(() => {
                    // Faller tillbaka till vanliga Voyager om hämtningen strular.
                    if (!cancelled) applyStyle(STREETS_STYLE_URL);
                });
        }
        return () => { cancelled = true; };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // Globe-läge: skifta projektion mercator ↔ globe. Helt fristående toggle.
    useEffect(() => {
        runWhenStyleReady(map => applyProjection(map, isGlobe));
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [isGlobe]);


    // Vid val av event: stå kvar där användaren är. Klickar man på en markör som
    // redan syns i vyn flyttar vi INTE kameran alls (och zoomar definitivt inte in).
    // Bara om det valda eventet ligger UTANFÖR vyn (t.ex. valt via sök/sparat/delad
    // länk) panorerar vi dit så kortet inte pekar på något man inte ser — och då på
    // SAMMA zoomnivå (vi zoomar aldrig in). Recenter-/Fokus-knappen är separat.
    const recenterOnSelected = () => {
        const map = mapRef.current;
        if (!map) return;
        if (!selectedEvent || !selectedEvent.lat || !selectedEvent.lng) return;

        // Vi vill ALLTID se den valda eventbrickan (så man vet vilket event man är
        // på) — men utan att zooma in. Är brickan redan synlig i den ANVÄNDBARA ytan
        // (ovanför kortet i nederkant, under navbaren upptill) → stå still. Bara om
        // den är dold (bakom kortet eller helt utanför vyn) panorerar vi dit — och då
        // på SAMMA zoomnivå (aldrig inzoomning).
        const cont = map.getContainer();
        const h = cont.clientHeight, w = cont.clientWidth;
        const p = map.project([selectedEvent.lng, selectedEvent.lat]);
        // Hur stor del av nederkanten kortet ungefär täcker (utfällt täcker mer).
        const cardBottom = h * (cardExpanded ? 0.58 : 0.42);
        // Panorera bara UPP när brickan är dold BAKOM kortet (nederkanten) eller helt
        // utanför vyn — INTE nedåt bara för att den är nära toppen. Förut räknades
        // översta 12% som "dold" → en bricka nära navbaren hoppade nedåt vid klick
        // (det användaren märkte). topMargin=0 ⇒ inga down-hopp för synliga brickor.
        const visibleAboveCard =
            p.x >= 0 && p.x <= w && p.y >= 0 && p.y <= (h - cardBottom);
        if (visibleAboveCard) {
            // HELA DEN STORA VALDA BRICKAN SKA SYNAS (#409, ägarbeslut 9/12,
            // Josef: "Ja, flytta kartan"): spetsen syns, men den valda brickan
            // (2 x 1,4) och kortet under spetsen kan stå utanför överkanten,
            // sidan eller bakom eventkortet. Kartan flyttas då BARA så mycket
            // som behövs, på samma zoom (selectedPinNudge, testad). Ersätter
            // "inga down-hopp för synliga brickor" ovan. Står allt i ytan rör
            // sig kartan inte.
            const { dx, dy } = selectedPinNudge(p, {
                left: SELECTED_FIT_SIDE_PX,
                top: SELECTED_FIT_TOP_PX,
                right: w - SELECTED_FIT_SIDE_PX,
                bottom: h - cardBottom,
            });
            if (dx || dy) map.panBy([-dx, -dy], { duration: 450 });
            return;
        }

        // Dold → panorera så brickan hamnar i den synliga ytan ovanför kortet
        // (behåll nuvarande zoom, ingen inzoomning).
        const targetYRatio = cardExpanded ? 0.30 : 0.40;
        const yOffset = h * (targetYRatio - 0.5);
        map.easeTo({
            center: [selectedEvent.lng, selectedEvent.lat],
            zoom: map.getZoom(),
            offset: [0, yOffset],
            duration: 500
        });
    };

    // Dagbyte: stå still. När daySwitchNonce bumpas öppnar vi ett kort fönster där
    // val-effekten nedan INTE flyttar kameran (täcker både select-bytet och att
    // kortet öppnas direkt efteråt). Måste deklareras FÖRE val-effekten så den
    // hinner sätta fönstret innan val-effekten körs samma commit. Recenter-KNAPPEN
    // går via recenterOnSelected direkt och påverkas inte. (suppressAutoRecenterUntilRef
    // deklareras längre upp, vid reveal-refsen.)
    const prevDaySwitchNonceRef = useRef(daySwitchNonce);
    useEffect(() => {
        if (daySwitchNonce !== prevDaySwitchNonceRef.current) {
            prevDaySwitchNonceRef.current = daySwitchNonce;
            suppressAutoRecenterUntilRef.current = performance.now() + 1500;
        }
    }, [daySwitchNonce]);

    // Intern kort-navigering (Nästa/Föregående/svep): KAMERAN STÅR STILL (Josef
    // 2/9: "kartan ska aldrig hoppa iväg"). Nästa väljer numera bara bland
    // brickor som redan syns i bild (EventCard:s inView-vakt), så recentern
    // behövs inte för att visa vart man kom — och den fick inte flytta vyn.
    // Samma "stå still"-fönster som dagbytet ovan; måste liksom det deklareras
    // FÖRE val-effekten nedan. (5/8–1/9 kördes recenterOnSelected även här för
    // att panorera fram brickan — det är rivet.) De avslöjade brickorna ligger
    // KVAR där man klickade — navigering rör inte avslöjnings-urvalet.
    const prevNavSelectNonceRef = useRef(navSelectNonce);
    useEffect(() => {
        if (navSelectNonce !== prevNavSelectNonceRef.current) {
            prevNavSelectNonceRef.current = navSelectNonce;
            suppressAutoRecenterUntilRef.current = performance.now() + 1500;
        }
    }, [navSelectNonce]);


    // 2. Hantera kamera-panorering och zoomning vid val av event.
    useEffect(() => {
        // Dagbyte just nu → rör inte kameran (vyn ska stå still).
        if (performance.now() < suppressAutoRecenterUntilRef.current) return;
        // Kortet stängt med ett kartklick (#431): den valda står kvar som
        // markör, och kartan står still - inget kort att hålla den ovanför.
        // Öppnas kortet igen (selectedEventProp sätts) körs recentern som vanligt.
        if (!selectedEventProp) return;
        recenterOnSelected();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [selectedEvent, selectedEventProp, cardExpanded]);

    // 2b0. KARTA I LISTANS UTFÄLLNING (#430, ägarbeslut 9/12, Josef: "men att
    //      man kan klicka på karta för att se den centrerad på kartan"): när
    //      kortets Karta-knapp bett om det och eventet blivit valt läggs det
    //      mitt i den fria kartytan (ovanför det sänkta kortet, eller till
    //      höger om sidopanelen), på samma zoom. Går FÖRBI "stå still"-
    //      fönstret: en rad på en annan dag väljs via dagbytet
    //      (daySwitchNonce), och då flyttade val-effekten aldrig kameran.
    //      Ligger efter val-effekten (2) så den här vinner, och håller
    //      auto-recentern borta under glidningen - kortet sänks samtidigt,
    //      och cardExpanded-bytet hade annars knuffat kartan mitt i.
    const handledShowOnMapRef = useRef(showOnMap?.nonce ?? 0);
    useEffect(() => {
        if (!shouldShowOnMap(showOnMap, selectedEvent?.id, handledShowOnMapRef.current, Date.now())) return;
        const map = mapRef.current;
        if (!map || !showOnMap || !selectedEvent || !isValidLatLng(selectedEvent.lat, selectedEvent.lng)) return;
        handledShowOnMapRef.current = showOnMap.nonce;
        const [ox, oy] = showOnMapOffset(map.getContainer().clientHeight, showOnMap.leftInset);
        suppressAutoRecenterUntilRef.current = Math.max(suppressAutoRecenterUntilRef.current, performance.now() + 900);
        map.easeTo({
            center: [selectedEvent.lng, selectedEvent.lat],
            zoom: map.getZoom(),
            offset: [ox, oy],
            duration: 600,
        });
    }, [showOnMap, selectedEvent]);

    // 2a. BORTTAGEN (5/8): "håll valda brickan synlig löpande" — en 5-sekunders
    //     interval som panorerade tillbaka till valt event så fort kartan stod
    //     still. Lät rimlig, men i praktiken RYCKTE den kartan ur händerna på
    //     användare som panorerat iväg för att utforska: varje paus i dragningen
    //     → hopp tillbaka till det (ofta auto-valda) eventet, upplevt som att
    //     kartan "hoppar tillbaka till bas-vyn" (buggrapport från Piteå-testare,
    //     Firefox/desktop). Att panorera bort från sitt valda event är ett
    //     medvetet val. Engångs-panoreringen vid VALET (effekt 2 ovan) och
    //     Fokus-knappen täcker behovet att hitta tillbaka.

    // 2b. Zoom-knappen i Nästa-pillen: flyg till det valda eventet och zooma IN
    //     (vanliga val står still — detta är den explicita inzoomningen). Klicket i
    //     kortet byter samtidigt till nästa event, så vi landar inzoomade på det.
    //     Körs bara när triggern bumpas (inte vid varje val). Ligger EFTER val-
    //     effekten så dess flyTo vinner över ev. panorering där.
    const prevZoomToEventRef = useRef(zoomToEventTrigger);
    useEffect(() => {
        if (zoomToEventTrigger === prevZoomToEventRef.current) return;
        prevZoomToEventRef.current = zoomToEventTrigger;
        const map = mapRef.current;
        if (!map) return;
        if (!selectedEvent || !isValidLatLng(selectedEvent.lat, selectedEvent.lng)) return;
        const h = map.getContainer().clientHeight;
        const targetYRatio = cardExpanded ? 0.30 : 0.40;
        const yOffset = h * (targetYRatio - 0.5);
        // Zooma in LITE åt gången (+2 nivåer per klick) i stället för att hoppa
        // hela vägen in — klicka flera gånger för att komma närmare. Klampas vid
        // kartans maxzoom.
        map.flyTo({
            center: [selectedEvent.lng!, selectedEvent.lat!],
            zoom: Math.min(map.getMaxZoom(), map.getZoom() + 2),
            offset: [0, yOffset],
            duration: 600,
        });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [zoomToEventTrigger, selectedEvent, cardExpanded]);

    // 2c. Zooma-ut-knappen i Nästa-pillen: krymp kartvyn kring samma center
    //     (−2 nivåer per klick, klampad vid kartans minzoom). Spegelbild av
    //     inzoomningen ovan men utan att flyga till eventet.
    const prevZoomOutRef = useRef(zoomOutTrigger);
    useEffect(() => {
        if (zoomOutTrigger === prevZoomOutRef.current) return;
        prevZoomOutRef.current = zoomOutTrigger;
        const map = mapRef.current;
        if (!map) return;
        map.easeTo({
            zoom: Math.max(map.getMinZoom(), map.getZoom() - 2),
            duration: 600,
        });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [zoomOutTrigger]);

    // 2c1. NÄSTA ZOOMAR UT (ägarbeslut 7/10 sent, Josef: "när vi har gått
    //      genom alla de som vi inom det området där vi är. då ska ju kartan
    //      automatiskt zooma ut"): eventkortet har gått igenom eventen i bild
    //      och valt nästa obesökta utanför. Zooma ut kring SAMMA mitt - ingen
    //      panorering, kartan "hoppar" fortfarande aldrig (2/9) - precis så
    //      mycket att målet syns ovanför kortet (utils/viewportTour, samma
    //      täckmått som sidans inTourView), plus en liten marginal.
    const prevRevealZoomRef = useRef(zoomRevealTarget?.nonce ?? 0);
    useEffect(() => {
        if (!zoomRevealTarget || zoomRevealTarget.nonce === prevRevealZoomRef.current) return;
        prevRevealZoomRef.current = zoomRevealTarget.nonce;
        const map = mapRef.current;
        if (!map || !isValidLatLng(zoomRevealTarget.lat, zoomRevealTarget.lng)) return;
        const center = map.project(map.getCenter());
        const target = map.project([zoomRevealTarget.lng, zoomRevealTarget.lat]);
        const el = map.getContainer();
        const steps = zoomOutStepsToReveal(target.x - center.x, target.y - center.y, el.clientWidth, el.clientHeight);
        const out = Math.max(zoomRevealTarget.minSteps ?? 0, steps > 0 ? steps + 0.15 : 0);
        if (out <= 0) return;
        map.easeTo({
            zoom: Math.max(map.getMinZoom(), map.getZoom() - out),
            duration: 900,
        });
    }, [zoomRevealTarget]);

    // 2c2. Auto-inzoomning till veckovyn (31/8): stadsrutans "Hela veckan"-
    //      klick i utzoomat läge bumpar triggern → zooma in till veckotröskeln
    //      kring samma center. REN zoom genom kartans vanliga maskineri —
    //      reveal-ankaret rörs aldrig vid ren zoom (samma regel som zoom-
    //      knapparna). +0.2 över tröskeln så flyttalsavrundning i easeTo-slutet
    //      aldrig lämnar page.tsx:s weekUnlocked-kvitto (>= tröskeln) ohört.
    const prevWeekZoomInRef = useRef(weekZoomInTrigger);
    useEffect(() => {
        if (weekZoomInTrigger === prevWeekZoomInRef.current) return;
        prevWeekZoomInRef.current = weekZoomInTrigger;
        const map = mapRef.current;
        if (!map || map.getZoom() >= WEEK_VIEW_MIN_ZOOM) return;
        map.easeTo({ zoom: WEEK_VIEW_MIN_ZOOM + 0.2, duration: 700 });
    }, [weekZoomInTrigger]);

    // (2e. Zoomknapparna vid stad-för-stad-pillen med etikettsteg-banner låg
    //  här — borttagna 26/8 på ägarbeslut samma dag: kolumnen mitt på höger-
    //  kanten räcker. LABEL_*_MIN_ZOOM-konstanterna lever kvar som etikett-
    //  lagrets gemensamma trösklar.)

    // 2d. Stads-bildspelet med mjuk övergång:
    //     När en ny stad sätts tonar vi ut kartan bakom ett frostat glas (300ms fade-in),
    //     hoppar direkt dit (jumpTo), väntar på att MapLibre ska ladda färdigt alla
    //     tiles (map.once('idle')), och tonar sedan in kartan igen.
    // (Intro-kameran låg här: nål-tvånget bakom välkomstrutan + resan/
    //  nedstigningen. BORTTAGET 31/8 — kartan öppnar i din stad och står
    //  still, se INTRO-KAMERAN ÄR BORTTAGEN längst upp i filen.)
    const prevCityTourKeyRef = useRef<number | null>(null);
    useEffect(() => {
        if (!cityTourTarget) return;
        if (cityTourTarget.key === prevCityTourKeyRef.current) return;
        prevCityTourKeyRef.current = cityTourTarget.key;

        const map = mapRef.current;
        if (!map) return;

        // TYST LANDNING (31/8): kartan öppnar redan i din sparade stad, och
        // GPS-svaret strax efteråt siktar på samma ortspunkt. Att då köra hela
        // frost-in → hoppa → frost-ut för NOLL meters förflyttning läser bara
        // som en blink vid start. Står vi redan i vyn: sätt ankaret, kvittera
        // landningen (landningspulsen väntar på kvittot) och gå vidare.
        const here = map.getCenter();
        if (sameCityView({ lat: here.lat, lng: here.lng, zoom: map.getZoom() }, cityTourTarget)) {
            revealAnchorPtRef.current = { lng: cityTourTarget.lng, lat: cityTourTarget.lat };
            revealMarchPtRef.current = { lng: cityTourTarget.lng, lat: cityTourTarget.lat };
            recomputeRevealSeedRef.current();
            const key = cityTourTarget.key;
            const receipt = setTimeout(() => onCityLandingDoneRef.current?.(key), 0);
            return () => clearTimeout(receipt);
        }

        setTransitionCityName(cityTourTarget.cityName);
        setIsTransitioning(true);
        setOverlayVisible(true);

        // Vänta tills överläggsfadern täckt skärmen innan vi hoppar
        const jumpTimer = setTimeout(() => {
            map.jumpTo({
                center: [cityTourTarget.lng, cityTourTarget.lat],
                zoom: cityTourTarget.zoom,
            });

            // En PÅGÅENDE tap-migration (startRevealTravel) marscherar mot en
            // punkt i staden vi just lämnat, och dess sista bildruta skriver om
            // både tändningen och revealSeedRef till den GAMLA destinationen.
            // Landar den efter hoppet står nya staden kvar med bara nål-prickar
            // tills något annat råkar räkna om seedet (t.ex. ett klick i
            // stadsrutan) — därför avbryts den här: stadshoppet äger
            // avslöjningen. Migrationen tar ~700 ms och hoppet ligger 300 ms
            // bakom klicket, så ett kartklick strax före ett skylt-/play-hopp
            // hann annars precis kollidera med det.
            if (revealTweenRef.current != null) {
                cancelAnimationFrame(revealTweenRef.current);
                revealTweenRef.current = null;
            }
            // Avslöjningen är annars förankrad vid ANVÄNDARENS plats — flyger
            // bildspelet till Göteborg medan besökaren sitter i Stockholm står
            // staden kvar med bara nål-prickar. Flytta ankaret till staden och
            // räkna om seedet direkt (inget vandrings-tween: kartan hoppade,
            // och överlägget täcker ändå omställningen) → brickorna kring
            // stadens centrum är tända när överlägget tonar bort. Samma
            // omräkning körs sedan automatiskt vid varje datauppdatering, så
            // vecko-blinket tänder sina extra brickor på samma ställe.
            revealAnchorPtRef.current = { lng: cityTourTarget.lng, lat: cityTourTarget.lat };
            revealMarchPtRef.current = { lng: cityTourTarget.lng, lat: cityTourTarget.lat };
            recomputeRevealSeedRef.current();

            let done = false;
            const onIdle = () => {
                if (done) return;
                done = true;
                clearTimeout(safetyTimer);
                // Nu är kartan laddad! Tona ut överlägget.
                setOverlayVisible(false);
                setTimeout(() => {
                    setIsTransitioning(false);
                    // Först NU är staden faktiskt synlig — kvittera landningen
                    // uppåt (landningspulsen på sidan väntar på det här).
                    onCityLandingDoneRef.current?.(cityTourTarget.key);
                }, 400); // matchar CSS transition duration (300-400ms)
            };

            // Sätt upp en lyssnare för när kartan är helt redo/idle
            map.once('idle', onIdle);

            // Säkerhetstimer om idle-eventet tar för lång tid (t.ex. vid nätverksproblem)
            const safetyTimer = setTimeout(() => {
                map.off('idle', onIdle);
                onIdle();
            }, 3000);
        }, 300);

        return () => {
            clearTimeout(jumpTimer);
        };
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [cityTourTarget]);


    // 3. Uppdatera markörer i DOM:en när data eller synliga gränser förändras
    useEffect(() => {
        const map = mapRef.current;
        if (!map) return;

        const currentGroupKeys = new Set<string>();

        // Synka nya och befintliga markör-grupper som faktiskt syns på skärmen
        visibleGroups.forEach(([key, group], index) => {
            currentGroupKeys.add(key);

            const count = group.length;
            const inGroupSelected = group.find(e => e.id === selectedEvent?.id);
            const nonDiscarded = group.filter(e => !discardedEventIds.has(e.id));
            // Representant: det valda eventet i första hand. Cyklar gruppen i
            // GL-lagret just nu → spegla frame:n som VISAS (samma shownCycleEvent
            // som GL-klicket) så DOM-brickan aldrig visar ett annat event än
            // bilden gjorde. (OVALDA multi-gruppers växling sker i cykelpumpen;
            // DOM-markören här finns i praktiken bara för valda/speciella.)
            const rep = inGroupSelected
                || (count > 1 ? shownCycleEvent(cycleRotationsRef.current.get(key), cycleFrameIndexRef.current, group) : undefined)
                // Föredra ett KOMMANDE event som ansikte utåt — samma regel som
                // GL-lagrets rep, så DOM-brickan inte visar ett passerat event
                // när kommande finns i gruppen.
                || nonDiscarded.find(e => !isEventPast(e, Date.now()))
                || nonDiscarded[0]
                || group[0];

            const isSelected = !!inGroupSelected;
            const isSaved = group.some(e => savedEventIds.has(e.id));
            const isDiscarded = group.every(e => discardedEventIds.has(e.id));

            // Något event i gruppen börjar inom 1 timme → pin-ramen blir orange,
            // så man enkelt ser vilka som är på gång nu. Samma helper som GL-
            // prickarna använder, så DOM och GL aldrig bedömer olika.
            const startsWithinHour = groupStartsWithinHour(group, Date.now());

            // Markera gruppen som "avslöjad" så fort den varit vald. Avslöjade
            // grupper visar brickan direkt även när de inte längre är valda.
            // (Guldmarkören + gissnings-brickan avslöjas också direkt — utan kö.)
            if (isSelected) revealedKeysRef.current.add(key);
            const isRevealed = revealedKeysRef.current.has(key);

            // Event VÄRDADE på VADKUL lyfts fram med en egen smaragdgrön
            // bricka (samma gröna som skapa-flödet) — de är sajtens kärna.
            // Tips (användarskapade MED länk) räknas INTE hit: de ska se ut
            // som vanliga länk-event. Gäller bara enskilda markörer; grupper
            // cyklar genom flera event och behåller därför standardutseendet.
            const isUserCreated = count === 1 && isVadkulHostedEvent(rep);

            // Boostat ("featured") event: betald framlyftning. Sedan 18/8 kan
            // även SKRAPADE event vara featured (eventBoosts-overlayn) — de
            // hålls tända via sticky-setet och lyfts i staplingen via sortKey,
            // precis som userCreated. GRUPPNIVÅ med samma villkor som GL-
            // lagrets boostedRep: förr krävdes count === 1, så guldet + ⭐:n
            // försvann vid KLICK på en boostad bricka i en multi-grupp (t.ex.
            // en boostad serie med flera tillfällen på samma plats) — GL-
            // brickan bär gruppens guld men byts mot DOM-markören vid val.
            // Passerad boost = förbrukad, samma isEventPast som GL.
            const isFeatured = group.some(e => isEventFeatured(e) && !isEventPast(e, Date.now()));

            // Stjärn-gåvan lyser med SAMMA guld + ⭐ som boosten i GL-lagret
            // (drawStar) — speglas här, annars tappar en stjärnmärkt bricka
            // guldet vid klick precis som boost-buggen ovan.
            const isStarredGold = group.some(e => starredEventIds.has(e.id) && !isEventPast(e, Date.now()));

            // Guld-kropp MED ⭐-badge (boost/stjärna). TM-guldet nedan är utan ⭐.
            const isGoldStar = isFeatured || isStarredGold;

            // Ticketmaster: guldbricka som boosten (ägarbeslut 1/9). Guldet
            // gäller kropp/kant/gloria; ⭐-badgen förblir boostens/stjärnans
            // kvitto. GRUPPNIVÅ som GL-lagrets drawGold (group.some), samma
            // klick-skäl som ovan. Passerat TM-event = vanlig bricka (samma
            // isEventPast som all dämpning).
            const isTicketmasterGold = !isGoldStar && group.some(e => isTicketmasterEvent(e) && !isEventPast(e, Date.now()));

            // Silverstjärnan (#365) - samma gruppregel som GL-lagrets
            // drawTier, annars tappar brickan stjärnan när den väljs och
            // byts mot DOM-markören. Guldstjärnan går före.
            const starTier = isGoldStar ? undefined : groupStarTier(group, e => !isEventPast(e, Date.now()));

            // Skapa en stateKey för att undvika att bygga om DOM i onödan.
            // För multi-event-grupper använder vi ett stabilt 'multi'-värde så
            // att stateKey inte ändras varje slideshow-tick (annars rivs brickan
            // ner och byggs upp igen + pop-in-animationen återstartas). Själva
            // emoji-bytet sker kirurgiskt längre ner.
            const stateKeyCategory = count > 1 ? 'multi' : (rep.category ?? 'other');
            const stateKey = `${isSelected}:${isRevealed}:${isSaved}:${isDiscarded}:${count}:${stateKeyCategory}:${startsWithinHour}:${isUserCreated}:${isFeatured}:${isStarredGold}:${isTicketmasterGold}:${starTier ?? ''}:${symbolStyle}`;

            let markerData = markersRef.current.get(key);

            if (!markerData) {
                const el = document.createElement('div');
                el.className = 'v2-custom-marker';
                // Tillgänglighet: markören är klickbar → gör den nåbar med
                // tangentbord (Tab + Enter/Mellanslag) och begriplig för
                // skärmläsare. aria-label sätts/uppdateras i stateKey-blocket.
                el.setAttribute('role', 'button');
                el.tabIndex = 0;
                el.addEventListener('keydown', (ev) => {
                    if (ev.key === 'Enter' || ev.key === ' ') {
                        ev.preventDefault();
                        el.click();
                    }
                });

                // Dragging ska alltid panorera kartan — aldrig flytta markören.
                // MapLibre-Marker fångar mousedown/touchstart på elementet och
                // hindrar kart-panningen. Vi vidarebefordrar händelsen direkt
                // till map-canvas:en så att panningshandlern alltid startar,
                // oavsett om draget börjar på en markör.
                const canvas = map.getCanvas();
                const forwardToCanvas = (ev: MouseEvent | TouchEvent) => {
                    // Släpp inte click-händelsen — den ska stanna på markören
                    // och trigga selectEvent. Bara drag-starten (mousedown/
                    // touchstart) behöver nå canvas:en.
                    canvas.dispatchEvent(new (ev.constructor as typeof MouseEvent | typeof TouchEvent)(ev.type, ev as EventInit));
                };
                el.addEventListener('mousedown', forwardToCanvas);
                el.addEventListener('touchstart', forwardToCanvas, { passive: true });

                // 'bottom'-anchor: nålspetsen pekar på koordinaten.
                const marker = new maplibregl.Marker({
                    element: el,
                    anchor: 'bottom',
                })
                .setLngLat([rep.lng!, rep.lat!])
                .addTo(map);

                markerData = { marker, element: el, lastStateKey: '' };
                markersRef.current.set(key, markerData);
            }

            // Uppdatera ENDAST om tillståndet faktiskt har förändrats
            if (markerData.lastStateKey !== stateKey) {
                markerData.lastStateKey = stateKey;

                // Den VALDA göms aldrig (#408): första trycket zoomar in, och
                // under zoomen blev den valda bildbrickan en prick i nästan en
                // sekund ("de jag väljer blir inte stora").
                const shouldHideDuringZoom = !isSelected && (count > 1 || startsWithinHour);
                markerData.element.className = `v2-custom-marker${shouldHideDuringZoom ? ' hide-during-zoom' : ''}`;

                // Uppdatera z-index på elementet. Viktiga tillstånd ligger överst.
                // Multi-event-grupper (count > 1) prioriteras högt (900) så att deras
                // siffer-badge inte hamnar under eller blandas ihop med andra enskilda markörer.
                const zIndex = isSelected ? 1000
                    : count > 1 ? 900
                    : isFeatured ? 800
                    : isSaved ? 500
                    : isUserCreated ? 300
                    : isDiscarded ? -100 : 0;
                markerData.element.style.zIndex = String(zIndex);

                // Skärmläsar-etikett: vad är det här för markör?
                markerData.element.setAttribute('aria-label', count > 1
                    ? `${count} event vid ${rep.locationName || 'samma plats'}`
                    : rep.title);

                // Klick: multi-grupp → skicka upp gruppen (väljarlistan visas i
                // eventkortet, 31/8); annars välj eventet direkt.
                markerData.element.onclick = (e) => {
                    e.stopPropagation();
                    // Bara ett event kvar i högen: det öppnas direkt (#505).
                    const target = soleUpcomingEvent(group, Date.now()) ?? rep;
                    if (count > 1) onSelectGroupRef.current?.(group, target);
                    // Ingen sticky (hopade en bricka per klick) — vald visas via DOM-markör.
                    onSelectEventRef.current(target);
                    zoomInOnFirstEventClick(target);
                };

                // "Stor" källa (PRO/Svenska kyrkan) exkluderas från
                // kategorifärgningen → standardmörk bricka; övriga får sin kategori-
                // färg. Speciella tillstånd (vald/featured/sparad) går alltid före nedan.
                const catColorHex = brickaBodyHex(rep);
                // VALD bricka (30/9): kroppen = brickans färg till 50 % över vitt
                // (svart i mörkt läge, via .pin-bubble-selected) och färgen i
                // ramen, med svepet (.pin-ring). Guld (boost/TM) är brickans
                // färg för de eventen.
                const sel = selectedMarkerColors(isGoldStar || isTicketmasterGold ? '#f59e0b' : catColorHex);

                // Nål-brickans utseende per tillstånd. Mörkgrå standardbricka med
                // mjuk gradient för djup; VADKUL-skapade event får en smaragdgrön
                // bricka (samma gröna som skapa-flödet); guld = rätt svar i spelet.
                // Prioritet: vald (blå) > guld > inom 1 timme (orange) > VADKUL-
                // skapad (grön) > sparad (ljusblå) > kategori-färg > standard (mörk).
                const pinBg = isGoldStar || isTicketmasterGold
                    ? 'linear-gradient(145deg, #fde68a 0%, #f59e0b 52%, #b45309 100%)'
                    : isUserCreated
                    ? 'linear-gradient(145deg, #34d399 0%, #059669 55%, #047857 100%)'
                    : isSaved
                    ? 'linear-gradient(145deg, #ffffff 0%, #eef2f7 100%)'
                    : catColorHex
                    ? sourceGradientCss(catColorHex, BRICKA_BODY_ALPHA)
                    : BRICKA_DARK_BG;
                const pinBorder = isSelected
                    ? `3px solid ${sel.ringA}`
                    : isGoldStar || isTicketmasterGold
                    ? '3px solid #fbbf24'
                    : isSaved
                    ? '2px solid #5BA3CC'
                    : startsWithinHour
                    ? '2px solid #f97316'
                    : isUserCreated
                    ? '2px solid rgba(255,255,255,0.45)'
                    : catColorHex
                    ? '2px solid rgba(255,255,255,0.55)'
                    : '2px solid rgba(255,255,255,0.25)';

                // Högpresterande CSS box-shadow. "Inom 1 timme" får en varm orange
                // gloria och VADKUL-skapade en mjuk grön — båda ska synas på avstånd.
                const pinShadow = isSelected
                    ? '0 6px 20px rgba(0,0,0,0.35), 0 2px 6px rgba(0,0,0,0.2)'
                    : isGoldStar || isTicketmasterGold
                    ? '0 0 0 4px rgba(245,158,11,0.30), 0 6px 20px rgba(180,83,9,0.50)'
                    : startsWithinHour
                    ? '0 0 0 3px rgba(249,115,22,0.28), 0 6px 18px rgba(249,115,22,0.40)'
                    : isUserCreated
                    ? '0 0 0 3px rgba(16,185,129,0.25), 0 6px 18px rgba(5,150,105,0.45)'
                    : isSaved
                    ? '0 4px 10px rgba(0,0,0,0.2)'
                    : '0 4px 12px rgba(0,0,0,0.18), 0 1px 3px rgba(0,0,0,0.08)';

                // Vald/guld-bricka växer på plats (transform-origin: bottom center →
                // spetsen stannar på koordinaten, ingen translateY som lyfter av den).
                // Multi-event-brickan krymps till single-event-storlek: DOM-brickans
                // kropp är 44px, GL-single-brickans 40px → 40/44 ≈ 0.91. Enda kvar-
                // varande skillnaden mot en single blir då siffer-badgen.
                // Vald bricka är DUBBELT SÅ STOR sedan #270 (Josef 22/11: "typ 2x så
                // stor, alltså så man verkligen ser vilken det är"). Förr 15 %:
                // Vald bricka är LITE STÖRRE (Josef 30/9: "gör eventmarkören lite
                // större istället, så man ser tydligare vilken man är på") -
                // ersätter "bara vit kant, normal storlek". Växer runt bottom
                // center, så spetsen står kvar på koordinaten (scale 1.2 med
                // förflyttning prövades förr och avvisades). Offseten nedan
                // räknas på baseScale, INTE med valfaktorn, så det är spetsen
                // och inte kroppens mitt som ligger kvar.
                const SELECTED_SCALE = SELECTED_MARKER_SCALE;
                const baseScale = count > 1 ? 0.91 : 1;
                const shownScale = isSelected ? baseScale * SELECTED_SCALE : baseScale;
                const scaleStyle = `scale(${shownScale})`;

                // Den valda gruppen ritas i BÅDA lagren (GL-brickan ligger kvar
                // under DOM-markören, se plainData) — då måste de ligga exakt på
                // varandra, annars sticker GL-brickan upp ovanför den DOM-bricka
                // som poppar fram vid klick. Räkna fram mellanskillnaden:
                //   GL:  kroppens mitt = BRICKA_CENTER_ABOVE_COORD × icon-size
                //        ovanför koordinaten (bildens nederkant på koordinaten).
                //   DOM: 'bottom'-anchor + transform-origin bottom center →
                //        kroppens mitt = 30 × scale ovanför elementets nederkant
                //        (.pin-element är 52 px hög, 44 px-kroppen sitter i top:0).
                // Utan offseten låg DOM-brickan ~7 px för lågt.
                const DOM_BODY_CENTER_ABOVE_BOTTOM = 30;
                markerData.marker.setOffset([0, -(BRICKA_CENTER_ABOVE_COORD * GL_ICON_SIZE_TOP - DOM_BODY_CENTER_ABOVE_BOTTOM * baseScale)]);
                const opacityStyle = isDiscarded ? 'opacity: 0.25; filter: grayscale(1);' : '';

                // Sifferbricka i hörnet för grupper; en liten prick för sparade enskilda.
                const countBadge = count > 1
                    ? `<div class="badge-count">${count > 99 ? '99+' : count}</div>`
                    : (isSaved ? '<div class="badge-saved"></div>' : '');

                // Boostat/stjärnmärkt event: liten stjärn-badge i övre vänstra
                // hörnet (undviker sparad-pricken uppe till höger). Markerar
                // betald framlyftning/stjärn-gåvan — samma stjärna som GL bakar för
                // starred, ritad vit i guldcirkeln i stället för ⭐-emojin (#439).
                // TM-guld får INGEN stjärna (stjärnan är boostens kvitto).
                const boostBadge = isGoldStar
                    ? '<div style="position:absolute;top:-5px;left:-5px;width:18px;height:18px;border-radius:50%;background:linear-gradient(145deg,#fde68a,#f59e0b);box-shadow:0 1px 4px rgba(180,83,9,0.6);display:flex;align-items:center;justify-content:center;line-height:1;z-index:2;">' + GOLD_BADGE_STAR_SVG + '</div>'
                    : '';

                // Silverstjärnan (#365) i samma hörn som boost-badgen
                // (de förekommer aldrig ihop): bara den ritade stjärnan, som
                // GL-brickans vid vänstra axeln. Strängen bär inga användardata.
                const tierBadge = starTier
                    ? `<div title="${STAR_TIER_TEXT[starTier].title}" style="position:absolute;top:-6px;left:-6px;width:18px;height:18px;z-index:2;">${starSvgHtml(starTier, 18)}</div>`
                    : '';

                // Fördela uppdykandet så att alla markörer poppar in under totalt 4 sekunder (4000ms), men visa det valda direkt (0ms delay)
                const N = visibleGroups.length;
                const animDelay = isSelected ? 0 : (N > 1 ? (index / (N - 1)) * 4000 : 0);
                // Brickor som redan hunnit poppa (nyckelns pop-tid har passerat)
                // visas direkt när de kommer tillbaka i bild efter panorering —
                // de ställer sig inte i pop-in-kön igen.
                const popAt = poppedKeysRef.current.get(key);
                const alreadyPopped = popAt !== undefined && popAt <= Date.now();
                if (popAt === undefined) {
                    poppedKeysRef.current.set(key, Date.now() + Math.round(animDelay) + 450);
                }
                // Valt OCH redan avslöjat/poppat event visar brickan direkt utan kö-delay.
                const showImmediately = isSelected || isRevealed || alreadyPopped;
                const wrapperStyle = showImmediately ? 'opacity: 1 !important;' : '';
                // --pop-scale styr animationens slutvärde (se @keyframes marker-pop-in)
                // så multi-event-brickan landar på rätt storlek även efter pop-in.
                const pinAnimationStyle = showImmediately
                    ? `--pop-scale: ${shownScale}; animation: none !important; opacity: 1 !important; transform: ${scaleStyle} !important;`
                    : `--pop-scale: ${shownScale}; transform: ${scaleStyle}; animation-delay: ${Math.round(animDelay)}ms;`;

                // OBS: emojin sätts med textContent NEDANFÖR — aldrig i mallen.
                // Fältet kommer från användare (tips) och AI-audit av skrapat
                // innehåll; interpolerad i innerHTML var det en lagrad XSS
                // (OWASP-svepet 12/9). Övriga interpolationer är interna
                // (tal/stilsträngar). Samma textContent-mönster som gruppens
                // bläddring redan använder längre ner.
                markerData.element.innerHTML = `
                    <div class="custom-marker-wrapper" style="${opacityStyle}; ${wrapperStyle}">
                        <div class="pin-element" data-scale="${shownScale}" style="${pinAnimationStyle}${isSelected ? ' transition: transform 0.22s ease;' : ''}">
                            <div class="pin-bubble${isSelected ? ' pin-bubble-selected' : ''}" style="${isSelected ? `--sel-body:${sel.body}; ` : `background:${pinBg}; `}border:${pinBorder}; box-shadow: ${pinShadow};">
                                <div class="pin-emoji"></div>
                            </div>
                            ${isSelected ? `<div class="pin-ring" aria-hidden="true" style="--ring-a:${sel.ringA}; --ring-b:${sel.ringB};"></div>` : ''}
                            ${isSelected ? `<div class="pin-cat" aria-hidden="true" style="background:${sel.ringA};"></div>` : ''}
                            ${isSelected && count > 1 ? `<button type="button" class="pin-next" aria-label="Nästa event på samma plats">${PIN_NEXT_SVG}</button>` : ''}
                            ${countBadge}
                            ${boostBadge}
                            ${tierBadge}
                        </div>
                        ${isSelected ? '<div class="pin-info" style="display:none"><div class="pin-info-title"></div><div class="pin-info-line"></div></div>' : ''}
                    </div>
                `;
                // Symbolen: emojin som text, eller en egen ikon under dev-
                // provet (#367). Ikonen är vit på färgad kropp och i brickans
                // egen färg på de ljusa kropparna (vald, sparad).
                const emojiTarget = markerData.element.querySelector('.pin-emoji');
                if (emojiTarget) {
                    const pinInk = isGoldStar || isTicketmasterGold
                        ? '#5b3a06'
                        : isSelected || isSaved ? catColorHex ?? '#334155' : '#ffffff';
                    setPinSymbol(emojiTarget, rep, pinInk);
                }
            }

            // VALD bricka: bilden i brickan, kategorimärket i hörnet och
            // kortet under spetsen med titel + tid · arrangör · pris (#377,
            // prov 8/12). Läser sidans FÄRSKA objekt (selectedEvent pekas om
            // när kortlagret landat med värd och pris - gruppens eget objekt
            // är brickklickets värdlösa), och körs vid varje synk: funktionen
            // rör bara DOM:en när det som visas har ändrats.
            if (inGroupSelected) {
                const fresh = selectedEvent && selectedEvent.id === inGroupSelected.id ? selectedEvent : inGroupSelected;
                // Saknar sidans objekt bilden (kortlagret inte landat) tas den
                // från kartans eget, som bildbrickan ritades med.
                const shown = fresh.coverImage ? fresh : { ...fresh, coverImage: inGroupSelected.coverImage };
                // GL-brickans redan laddade bild visas direkt (#402), annars
                // kapplöper miniatyren med originalet (#405).
                // Har GL-brickan bytt upp till originalet (#426) visas det.
                syncSelectedPinInfo(markerData.element, shown, brickPhotoPreview(shown));
                const catEl = markerData.element.querySelector('.pin-cat') as HTMLElement | null;
                if (catEl) {
                    setPinSymbol(catEl, inGroupSelected, '#ffffff');
                    if (!isGoldStar && !isTicketmasterGold) {
                        catEl.style.background = selectedMarkerColors(brickaBodyHex(inGroupSelected)).ringA;
                    }
                }
            }

            // Vald grupp med flera event: byt symbol till det event man tittar på,
            // och räkna ner siffran (kvar att bläddra till) medan man trycker
            // Nästa — kirurgiskt, utan att riva ner symbolen.
            if (inGroupSelected && count > 1) {
                // NÄSTA PÅ MARKÖREN (#431, Josef 9/12: "en nästa knapp längst
                // nere åt höger på bildeventmarkören, så kan man gå genom
                // listan därifrån"): nästa event i högen i listans ordning,
                // samma steg som kortets pager (sameSpotPager, #379). Klicket
                // stannar på knappen - brickans eget klick öppnar listan.
                const nextBtn = markerData.element.querySelector('.pin-next') as HTMLButtonElement | null;
                if (nextBtn) {
                    nextBtn.onclick = (ev) => {
                        ev.stopPropagation();
                        const { next } = sameSpotPagerStep(sameSpotPagerOrder(group, Date.now()), inGroupSelected.id);
                        if (next) onStepGroupRef.current?.(next);
                    };
                }
                const emojiEl = markerData.element.querySelector('.pin-emoji');
                // setPinSymbol rör bara DOM:en när symbolen faktiskt byts.
                if (emojiEl) {
                    setPinSymbol(emojiEl, inGroupSelected, isGoldStar || isTicketmasterGold
                        ? '#5b3a06'
                        : brickaBodyHex(inGroupSelected) ?? '#334155');
                }
                // Den valda brickans kropp och ram följer det bläddrade eventets
                // färg (samma skäl som i cyclern). Guldet sitter på GRUPPEN (som
                // GL:s drawGold) och ska inte blinka bort när man bläddrar till
                // ett oboostat event i högen.
                if (!isGoldStar && !isTicketmasterGold) {
                    const c = selectedMarkerColors(brickaBodyHex(inGroupSelected));
                    const bubble = markerData.element.querySelector('.pin-bubble') as HTMLElement | null;
                    if (bubble) {
                        bubble.style.setProperty('--sel-body', c.body);
                        bubble.style.borderColor = c.ringA;
                    }
                    const ring = markerData.element.querySelector('.pin-ring') as HTMLElement | null;
                    if (ring) {
                        ring.style.setProperty('--ring-a', c.ringA);
                        ring.style.setProperty('--ring-b', c.ringB);
                    }
                }

                // Siffran = count − position i bläddrings-ordningen. Nästa → index
                // ökar → siffran minskar; Bakåt → index minskar → siffran ökar.
                const idx = visitedOrderRef.current.indexOf(inGroupSelected.id);
                const remaining = Math.min(count, Math.max(1, count - (idx >= 0 ? idx : 0)));
                const remStr = remaining > 99 ? '99+' : String(remaining);
                markerData.element.querySelectorAll('.badge-count').forEach((el) => {
                    if (el.textContent !== remStr) el.textContent = remStr;
                });
            }
        });

        // Ta bort gamla markörer som lämnat skärmen
        Array.from(markersRef.current.keys()).forEach(key => {
            if (!currentGroupKeys.has(key)) {
                const markerData = markersRef.current.get(key);
                if (markerData) {
                    markerData.marker.remove();
                    markersRef.current.delete(key);
                }
            }
        });
    // minuteTick håller "börjar inom 1 timme"-orangen i takt med klockan även
    // när kartan står helt stilla (stateKey ser till att DOM bara byggs om när
    // statusen faktiskt ändrats). starredEventIds: guld-brickan speglar GL:s
    // drawStar och måste byggas om när en stjärna tänds/släcks.
    }, [visibleGroups, selectedEvent, savedEventIds, discardedEventIds, starredEventIds, minuteTick, symbolStyle]);

    // Bakgrunden bakom kartan syns vid snabb panorering (innan tiles laddat)
    // och som "rymd" bakom klotet — nöjesfältets landfärg, så det aldrig
    // blixtrar ljusgrått innan kaklen är på plats.
    const containerBg = THEMEPARK_LAND_COLOR;

    return (
        <div className="absolute inset-0 z-0" style={{ width: '100vw', height: '100vh', position: 'absolute', top: 0, left: 0, background: containerBg }}>
            {/* Vägskyltarna mot närmaste städer. Bor INUTI kartan för att kunna
                ankras i marken (de projiceras om vid varje 'move' i stället för
                att räknas om — annars hoppar de vid varje kartrörelse). */}
            {signpostCities.length > 0 && onPickSignpost && (
                <CitySignposts
                    map={mapInstance}
                    cities={signpostCities}
                    onPick={onPickSignpost}
                    hidden={signpostsHidden}
                    // Bildspelets stadshopp är den enda kamerarörelse som får
                    // sätta ut skyltarna på nytt — egen panorering ska aldrig
                    // flytta dem (se CitySignposts).
                    placeKey={cityTourTarget?.key ?? 0}
                />
            )}
            {/* Hover-bubblan: vad ligger i den här brickan? En avlång platta med
                gruppens emojis (dubletter som "emoji ×N") ovanför brickan, så
                man kan svepa över kartan och se innehållet utan att klicka.
                pointer-events-none — den ska aldrig stjäla klicket på brickan. */}
            {hoverPeek && (
                <div
                    className="absolute z-[880] pointer-events-none"
                    style={{ left: hoverPeek.x, top: hoverPeek.y - hoverPeek.lift, transform: 'translate(-50%, -100%)' }}
                >
                    {/* flex-wrap + max-w: många olika emojis rann annars rakt ut
                        ur plattan. Nu bryter de rad och bubblan växer på höjden
                        i stället (rundad ruta i stället för pill när det blir
                        mer än en rad). */}
                    {/* Plattan tar emot pekaren (#403): symbolerna är knappar,
                        och musen på plattan håller bubblan kvar. */}
                    <div
                        className="pointer-events-auto flex max-w-[236px] flex-wrap items-center justify-center gap-x-0.5 gap-y-0.5 rounded-2xl bg-slate-900/85 backdrop-blur-md px-1.5 py-1 shadow-2xl border border-white/15 animate-in fade-in duration-150"
                        ref={peekBoxRef}
                        onMouseEnter={() => { if (peekHideTimerRef.current != null) { clearTimeout(peekHideTimerRef.current); peekHideTimerRef.current = null; } }}
                        // Ut ur plattan: samma korta frist som från brickan
                        // (#429), så ett tag förbi kanten inte stänger den.
                        // Pekaren tillbaka på kartan avgör sedan (hoverPeek).
                        onMouseLeave={() => {
                            if (peekHideTimerRef.current != null) return;
                            peekHideTimerRef.current = setTimeout(() => { peekHideTimerRef.current = null; setHoverPeek(null); }, HOVER_PEEK_HIDE_MS);
                        }}
                    >
                        {hoverPeek.items.slice(0, HOVER_PEEK_MAX_EMOJI).map(({ emoji, category, count }) => (
                            <button
                                key={emoji}
                                type="button"
                                onClick={() => openPeekSymbolRef.current?.(hoverPeek.key, emoji)}
                                className="flex shrink-0 cursor-pointer items-center gap-0.5 whitespace-nowrap rounded-lg px-1.5 py-0.5 leading-none transition-colors hover:bg-white/20"
                            >
                                <span className="text-base text-white"><EventSymbol emoji={emoji} category={category} ink="text" /></span>
                                {count > 1 && (
                                    <span className="text-[10px] font-black tabular-nums text-white/70">×{count}</span>
                                )}
                            </button>
                        ))}
                        {hoverPeek.items.length > HOVER_PEEK_MAX_EMOJI && (
                            <span className="shrink-0 text-[10px] font-black tabular-nums text-white/70">
                                +{hoverPeek.items.length - HOVER_PEEK_MAX_EMOJI}
                            </span>
                        )}
                    </div>
                </div>
            )}
            {/* (Multi-event-listan som portalades hit (V2MapGroupList) är
                BORTTAGEN 31/8 kväll — gruppvalet visas i EVENTKORTET i stället,
                se onSelectGroup + EventCards groupChoice-läge.) */}
            {/* Diskret "laddar fortfarande"-pill i TVÅ faser: (1) aggregat-lagren
                strömmar ännu ("Laddar fler event…"), (2) allt är hämtat men GL-
                symbolerna har inte målats klart än ("Ritar ut eventen…") — utan
                fas 2 släcktes pillen vid hämtat-klart och kartan stod tom tills
                tiling/rendering hunnit ikapp. symbolsPainted är latchen som
                släcker för gott. pointer-events-none så den aldrig blockerar
                kartan.
                MITT PÅ SKÄRMEN (Josef 10/8): på top-[120px] hamnade den under
                bildspelets stadsruta och dess emoji-rad och lästes som halv.
                Mitten är den enda ytan som är fri i alla lägen — toppen har
                navbar/stadsruta, botten har eventkortet. Den är dessutom det
                man tittar på medan kartan fylls. */}
            {/* Medan välkomstrutan står uppe visas INGET kartkrom alls — inte
                ens laddpillen (Josef 13/8). Bakom rutan ska det bara ligga
                kartan över din stad. */}
            {!chromeHidden && eventsLoaded && (!eventsSettled || !symbolsPainted) && (
                <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-[900] pointer-events-none">
                    <div role="status" className="bg-white/90 dark:bg-slate-900/90 backdrop-blur-md rounded-full shadow-lg border border-white/50 dark:border-slate-700 px-4 py-2 flex items-center gap-2 animate-in fade-in duration-300">
                        <span className="w-3.5 h-3.5 rounded-full border-2 border-[#006AA7] border-t-transparent animate-spin shrink-0" aria-hidden />
                        <p className="text-xs font-bold text-slate-700 dark:text-slate-200 whitespace-nowrap">{eventsSettled ? 'Ritar ut eventen…' : 'Laddar fler event…'}</p>
                    </div>
                </div>
            )}
            {/* (Dag-/veckobytets rena snurra mitt på kartan är BORTTAGEN 31/8 —
                ägarbeslut. Ladd-pillen ovan står kvar för den FÖRSTA
                inläsningen; periodbyten sker utan laddikon.) */}
            {/* CSS och Keyframes för en mjuk, progressiv animation */}
            <style>{`
                .v2-custom-marker {
                    background: none !important;
                    border: none !important;
                    cursor: pointer;
                    width: 44px;
                    height: 52px;
                }
                /* Tangentbordsfokus ska synas tydligt (markören saknar kant/
                   bakgrund så webbläsarens default-ring försvinner lätt). */
                .v2-custom-marker:focus-visible {
                    outline: 3px solid #006AA7;
                    outline-offset: 2px;
                    border-radius: 10px;
                }
                
                @keyframes marker-pop-in {
                    0% {
                        opacity: 0;
                        transform: scale(0.2) translateY(15px);
                    }
                    40% {
                        opacity: 1;
                    }
                    100% {
                        opacity: 1;
                        /* --pop-scale (default 1) sätts per markör så multi-event-
                           brickan kan landa på samma storlek som single-event (annars
                           skulle animationens slutvärde tvinga tillbaka scale(1)). */
                        transform: scale(var(--pop-scale, 1)) translateY(0);
                    }
                }

                .custom-marker-wrapper {
                    position: relative;
                    width: 44px;
                    height: 52px;
                }
                .pin-element {
                    position: absolute;
                    transform-origin: bottom center;
                    top: 0;
                    left: 0;
                    width: 44px;
                    height: 52px;
                }
                .pin-bubble {
                    width: 44px;
                    height: 44px;
                    border-radius: 50% 50% 0 50%;
                    transform: rotate(45deg);
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    overflow: hidden;
                    position: relative;
                    transition: transform 0.18s ease, filter 0.18s ease;
                }
                /* VALD bricka (ägarbeslut 30/9, Josef: "tydligare vilken markör
                   vi har valt" - den vita ramen såg ut som 🔥-brickornas):
                   - DUBBELT SÅ STOR sedan #270 (SELECTED_MARKER_SCALE, spetsen
                     kvar på platsen; 15 % 30/9-22/11),
                   - KROPPEN = brickans färg till 50 % över VITT, i mörkt läge
                     över SVART (--sel-body från selectedMarkerColors; ingen
                     inline-bakgrund för vald). Ogenomskinlig - kartan syns
                     inte igenom (Josef: "inte så man ser kartan").
                   - RAMEN i brickans egen färg (kategori/grön/guld) med samma
                     vandrande nyansskifte som zoom-bannerns text
                     (map-portal-sweep i globals.css, 7 s).
                   .pin-ring ligger OVANPÅ bubblan och täcker exakt dess 3 px-
                   kant (masken släpper bara igenom kanten; bubblan har
                   overflow:hidden och ::before är upptagen). Bubblans egen kant
                   har ringens basfärg, så inget annat skymtar i kantens
                   kantutjämning. --ring-a/--ring-b sätts per markör.
                   PRÖVAT OCH RIVET samma dag: eldfärgat skimmer ("inte
                   gulding"), vit-grått skimmer på vanlig kropp, helvit/svart
                   kropp, och en ram som
                   pulserade i tjocklek - inåt, utåt (skakade: border-width
                   avrundas till hela pixlar) och som skalad ring bakom bubblan
                   ("skippa den pulserande storleken"). */
                .pin-bubble.pin-bubble-selected {
                    background: var(--sel-body), #ffffff;
                }
                .dark .pin-bubble.pin-bubble-selected {
                    background: var(--sel-body), #000000;
                }
                .pin-ring {
                    position: absolute;
                    top: 0;
                    left: 0;
                    width: 44px;
                    height: 44px;
                    box-sizing: border-box;
                    padding: 3px;
                    border-radius: 50% 50% 0 50%;
                    transform: rotate(45deg);
                    background-image: linear-gradient(90deg, var(--ring-a, #ffffff) 0%, var(--ring-b, #94a3b8) 50%, var(--ring-a, #ffffff) 100%);
                    background-size: 200% auto;
                    -webkit-mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0);
                    -webkit-mask-composite: xor;
                    mask-composite: exclude;
                    animation: map-portal-sweep 7s linear infinite;
                    pointer-events: none;
                    transition: transform 0.18s ease;
                }
                @media (prefers-reduced-motion: reduce) {
                    .pin-ring { animation: none; }
                }
                /* Glansig topp-highlight ger brickan en kupad känsla — ligger
                   under emojin (.pin-emoji har z-index 1) och följer bubblans
                   rundning via border-radius: inherit. */
                .pin-bubble::before {
                    content: '';
                    position: absolute;
                    inset: 0;
                    border-radius: inherit;
                    background: radial-gradient(circle at 30% 28%, rgba(255,255,255,0.30) 0%, rgba(255,255,255,0) 48%);
                    pointer-events: none;
                }
                .pin-emoji {
                    transform: rotate(-45deg);
                    /* Följer GL-brickans BRICKA_EMOJI_SCALE (0.68 ≈ 27 px på 40)
                       skalat till bubblans 44 px-kropp — annars KRYMPER emojin
                       synbart när klicket byter GL-bricka mot DOM-markör. */
                    font-size: 25px;
                    line-height: 1;
                    position: relative;
                    z-index: 1;
                    /* text-shadow i stället för drop-shadow-filter: samma djup men
                       en vanlig paint i stället för ett eget kompositlager per
                       markör — märkbart billigare med hundratals markörer. */
                    text-shadow: 0 1px 1.5px rgba(0,0,0,0.25);
                }
                /* Hover-lyft på enheter med riktig pekare (inte touch, annars
                   fastnar hover-läget efter tryck). Vattnings-pulsen är en
                   animation och vinner över hover-transformen — ingen krock. */
                @media (hover: hover) and (pointer: fine) {
                    .v2-custom-marker:hover .pin-bubble {
                        transform: rotate(45deg) scale(1.07);
                        filter: brightness(1.05);
                    }
                    .v2-custom-marker:hover .pin-ring {
                        transform: rotate(45deg) scale(1.07);
                    }
                }
                .badge-count {
                    position: absolute;
                    top: -6px;
                    right: -6px;
                    min-width: 20px;
                    height: 20px;
                    padding: 0 4px;
                    /* Vit pill med mörk siffra — samma look som stadssidornas
                       antal-bubbla (CityMapHeroCanvas) och GL-badgens bakade
                       count-badge-bild, så DOM-bytet vid klick inte byter stil. */
                    background: #fff;
                    color: #0f172a;
                    /* 13px = GL-badgens text-size vid stadszoom (klicket zoomar
                       alltid dit) — annars KRYMPER siffran vid GL→DOM-bytet. */
                    font-size: 13px;
                    font-weight: 900;
                    font-variant-numeric: tabular-nums;
                    border-radius: 999px;
                    box-shadow: 0 1px 3px rgba(0,0,0,0.35);
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    line-height: 1;
                    z-index: 10;
                }
                /* VALD BRICKA: BILDEN, KATEGORIMÄRKET OCH KORTET UNDER (#377,
                   prov 8/12, Josef: "tid, arrangör, och om det kostar. alltså
                   under eventbrickan ... en stor bild också istället för
                   ikonen ... kategorin kan ploppa upp i ena hörnet av bilden").
                   Bilden ligger i den vridna bubblan och vrids tillbaka; 142 %
                   täcker rutans diagonal. Ikonen står kvar under tills bilden
                   laddat (.has-photo sätts i onload) och för gott utan bild. */
                .pin-photo {
                    position: absolute;
                    top: -21%;
                    left: -21%;
                    width: 142%;
                    height: 142%;
                    max-width: none;
                    transform: rotate(-45deg);
                    object-fit: cover;
                    z-index: 2;
                    opacity: 0;
                    transition: opacity 0.2s ease;
                    pointer-events: none;
                }
                .pin-element.has-photo .pin-photo { opacity: 1; }
                /* Kategorimärket nere till vänster (stjärnan och antalet äger
                   de övre hörnen). Bara med bild - utan bild står symbolen
                   redan i brickan. */
                .pin-cat {
                    position: absolute;
                    left: -3px;
                    top: 27px;
                    width: 17px;
                    height: 17px;
                    border-radius: 50%;
                    border: 1.5px solid #fff;
                    box-shadow: 0 1px 3px rgba(0,0,0,0.3);
                    display: none;
                    align-items: center;
                    justify-content: center;
                    font-size: 9px;
                    line-height: 1;
                    color: #fff;
                    z-index: 10;
                }
                .pin-cat svg { width: 10px; height: 10px; }
                /* NÄSTA PÅ DEN VALDA MULTIBRICKAN (#431): nere till höger.
                   Skalas med brickan (2x) som märket, så den blir ~32 px att
                   trycka på. UTANFÖR BILDEN OCH DÄMPAD (Josef 9/12: "den ska
                   vara lite mindre synlig och kanske lite åt höger så den inte
                   täcker bilden"): droppens kant ligger vid x ≈ 39,5 i den
                   höjden (cirkeln r 22 och spetsens 45°-linjer), så pilen
                   börjar vid 41 i stället för att täcka ~10 px av bilden, och
                   den är mindre och halvgenomskinlig tills man hovrar. */
                .pin-next {
                    position: absolute;
                    right: -13px;
                    top: 28px;
                    width: 16px;
                    height: 16px;
                    padding: 0;
                    border-radius: 50%;
                    border: 1px solid rgba(255,255,255,0.8);
                    background: rgba(0,106,167,0.7);
                    color: #fff;
                    box-shadow: 0 1px 2px rgba(0,0,0,0.2);
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    cursor: pointer;
                    z-index: 11;
                    animation: pin-cat-pop 0.28s cubic-bezier(0.34, 1.56, 0.64, 1) both;
                }
                .pin-next svg { width: 10px; height: 10px; }
                @media (hover: hover) and (pointer: fine) {
                    .pin-next:hover { background: #006AA7; }
                }
                .pin-element.has-photo .pin-cat {
                    display: flex;
                    animation: pin-cat-pop 0.28s cubic-bezier(0.34, 1.56, 0.64, 1) both;
                }
                @keyframes pin-cat-pop {
                    from { transform: scale(0); }
                    to { transform: scale(1); }
                }
                /* Kortet under spetsen. Utanför .pin-element, så det skalas
                   inte med brickan. Släpper igenom tryck till kartan. */
                .pin-info {
                    position: absolute;
                    top: calc(100% + 5px);
                    left: 50%;
                    transform: translateX(-50%);
                    width: max-content;
                    max-width: 190px;
                    padding: 4px 9px 5px;
                    border-radius: 11px;
                    background: rgba(255,255,255,0.96);
                    box-shadow: 0 2px 10px rgba(0,0,0,0.22);
                    text-align: center;
                    pointer-events: none;
                }
                .dark .pin-info { background: rgba(24,24,27,0.94); }
                .pin-info-title {
                    font-size: 12.5px;
                    font-weight: 800;
                    line-height: 1.2;
                    color: #0f172a;
                    display: -webkit-box;
                    -webkit-line-clamp: 2;
                    -webkit-box-orient: vertical;
                    overflow: hidden;
                }
                .dark .pin-info-title { color: #fafafa; }
                .pin-info-line {
                    margin-top: 1px;
                    font-size: 11px;
                    font-weight: 700;
                    line-height: 1.25;
                    color: #475569;
                    font-variant-numeric: tabular-nums;
                    white-space: nowrap;
                    overflow: hidden;
                    text-overflow: ellipsis;
                }
                .dark .pin-info-line { color: #a1a1aa; }
                @media (prefers-reduced-motion: reduce) {
                    .pin-element.has-photo .pin-cat { animation: none; }
                    .pin-next { animation: none; }
                    .pin-photo { transition: none; }
                }
                .badge-saved {
                    position: absolute;
                    top: -4px;
                    right: -4px;
                    width: 12px;
                    height: 12px;
                    background: #5BA3CC;
                    border-radius: 50%;
                    border: 2px solid #fff;
                    box-shadow: 0 1px 3px rgba(0,0,0,0.15);
                    z-index: 10;
                }
                /* ──────────────────────────────────────────────────────────
                   TILLSTÅNDS-KLASSER (Styrs av containerklassen)
                ────────────────────────────────────────────────────────── */

                /* 1. Zoom-läge: GL-massan fälls till billiga prickar. DOM-brickorna
                   är få (bara speciella event) och saknar separat nål, så de står
                   kvar som brickor även under zoom — utan att poppa in på nytt. */
                .map-state-needle .v2-custom-marker .pin-element {
                    display: block;
                }
                .map-state-needle .v2-custom-marker.hide-during-zoom {
                    display: none !important;
                }

                /* 2. Brick-läge (kartan står still): brickan poppar in. */
                .map-state-full .v2-custom-marker .pin-element {
                    display: block;
                    animation: marker-pop-in 0.4s cubic-bezier(0.34, 1.56, 0.64, 1) both;
                }

            `}</style>
            <div ref={mapContainerRef} className="absolute inset-0 map-state-full" style={{ width: '100%', height: '100%' }} />

            {isTransitioning && (
                <div
                    onClick={handleMapUserInteraction}
                    className={`absolute inset-0 z-[1500] flex flex-col items-center justify-center backdrop-blur-md bg-slate-900/60 dark:bg-slate-950/70 transition-opacity duration-300 pointer-events-auto cursor-pointer ${
                        overlayVisible ? 'opacity-100' : 'opacity-0'
                    }`}
                >
                    {/* Bakom startskärmen (chromeHidden) står bara frosten kvar:
                        startskärmen har ingen ruta sedan #268, så texten och
                        snurran här lyste rakt igenom dess egen text. */}
                    {!chromeHidden && (
                    <div className="flex flex-col items-center gap-4 text-center px-6">
                        <span className="w-8 h-8 rounded-full border-4 border-white/20 border-t-[#FECC02] animate-spin" />
                        <div className="flex flex-col gap-1">
                            <p className="text-lg font-black text-white tracking-wide">
                                Blickar över {transitionCityName}
                            </p>
                            <p className="text-[11px] text-white/60 font-bold uppercase tracking-wider animate-pulse">
                                Klicka på kartan för att stanna
                            </p>
                        </div>
                    </div>
                    )}
                </div>
            )}

            {/* Fallback om WebGL inte gick att initiera (t.ex. blockerad efter en
                tidigare kontextförlust) — sidan kraschar inte, man kan ladda om. */}
            {mapError && (
                <div className="absolute inset-0 z-[2000] flex items-center justify-center bg-slate-100 p-6 text-center">
                    <div className="max-w-sm">
                        <p className="text-base font-semibold text-slate-800">Kartan kunde inte laddas</p>
                        <p className="mt-1 text-sm text-slate-600">
                            Webbläsarens grafik (WebGL) är otillgänglig just nu. Ladda om sidan för att försöka igen.
                        </p>
                        <button
                            type="button"
                            onClick={() => window.location.reload()}
                            className="mt-4 rounded-full bg-[#006AA7] px-5 py-2.5 text-sm font-semibold text-white shadow-lg hover:bg-[#005590] transition-colors"
                        >
                            Ladda om
                        </button>
                    </div>
                </div>
            )}
            {/* Funktions-"väskan" (under profilen, uppe till vänster): lager-ikonen
                fäller NER en bricka (crate) med funktioner man kan testa & köpa —
                som Worms-vapen fast funktioner. Spelet "Hitta event" ligger med här
                (inte i root) så allt är ett "filsystem" för användaren. Brickan
                renderas via portal till <body> så den garanterat ligger ÖVER allt
                annat (V2Map-roten är z-0). */}
            {(() => {
                type CrateItem = { key: string; label: string; desc: string; color: string; icon: React.ReactNode; locked?: boolean };
                const crateItems: CrateItem[] = [
                    // Popup-meny: symbol + namn + kort info. Varje funktion har en egen
                    // passande accent-färg på symbolen; aktiv rad tonas i samma färg.
                    // Kartstilarna (Satellit, Nöjesfält, Orientering, Mörkt läge) är
                    // borttagna 4/9 — kartan har en enda stil och inget att välja på.
                    { key: 'createEvent', label: 'Skapa event', desc: 'Skapa egna event på kartan', color: '#22c55e', icon: <Plus size={20} strokeWidth={2.5} /> },
                    // (3D-terrängen är RIVEN, #260 - bygg inte tillbaka höjdkakel.)
                    // ── Låsta funktioner ────────────────────────────────────────
                    { key: 'globe', label: 'Klot', desc: 'Visa kartan som en jordglob', color: '#0891b2', icon: <Globe size={20} />, locked: true },
                    { key: 'countries', label: 'Länder', desc: 'Visa länder på kartan', color: '#0284c7', icon: <MapIcon size={20} />, locked: true },
                    { key: 'golf', label: 'Golf', desc: 'Kommer snart', color: '#65a30d', icon: <Flag size={20} />, locked: true },
                    { key: 'multiplayer', label: 'Multiplayer', desc: 'Spela med andra (kräver konto)', color: '#6366f1', icon: <Users size={20} />, locked: true },
                    { key: 'record', label: 'Spela in', desc: 'Spela in din skärm', color: '#ef4444', icon: <Video size={20} />, locked: true }
                ];
                const isCrateActive = (it: CrateItem) => isFeatureActive(it.key);
                const activeBagCount = crateItems.reduce((n, it) => n + (isCrateActive(it) ? 1 : 0), 0);

                const handleCrate = (it: CrateItem) => toggleFeature(it.key);

                // Inget kartkrom bakom välkomstrutan — lager-knappen och väskan
                // med (Josef 13/8: "vi behöver inte ha några knappar eller något
                // över kartan förrän welcome-modalen försvinner").
                if (chromeHidden) return null;
                return typeof document === 'undefined' ? null : createPortal(
                    <>
                        {/* Funktions-popup: liten meny-panel under lager-knappen. Varje rad =
                            symbol (i sin egen färg) + namn + kort info. Klick slår på/av;
                            aktiv rad tonas i funktionens färg + "PÅ"-bricka. Scrollbar om lång. */}
                        {funcBagOpen && (
                            <div
                                ref={funcBagPanelRef}
                                onClick={(e) => e.stopPropagation()}
                                className="fixed top-[118px] left-3 z-[1150] w-[270px] max-h-[68vh] overflow-y-auto no-scrollbar rounded-2xl bg-white/95 backdrop-blur-md shadow-2xl border border-white/60 p-1.5 pointer-events-auto animate-in fade-in zoom-in-95 slide-in-from-top-2 duration-200"
                            >
                                <div className="px-2.5 pt-1 pb-1.5 text-[10px] font-black uppercase tracking-widest text-slate-400">
                                    Funktioner
                                </div>
                                {crateItems.map((it) => {
                                    const active = isCrateActive(it);
                                    // Låst funktion (Golf) → går inte att aktivera (visas med hänglås).
                                    const locked = !!it.locked;
                                    const disabled = locked;
                                    return (
                                        <button
                                            key={it.key}
                                            type="button"
                                            onClick={disabled ? undefined : () => handleCrate(it)}
                                            disabled={disabled}
                                            className={`w-full flex items-center gap-3 px-2 py-1.5 rounded-xl text-left transition-colors ${disabled ? 'opacity-40 cursor-not-allowed' : active ? '' : 'hover:bg-slate-100 active:bg-slate-200'}`}
                                            style={active ? { background: `${it.color}14` } : undefined}
                                        >
                                            {/* Symbol-bricka — neutral/blek bakgrund, symbolen i sin egen
                                                passande färg. Aktiv: bakgrund + ring i samma färg. */}
                                            <span
                                                className="shrink-0 h-9 w-9 rounded-full flex items-center justify-center"
                                                style={{
                                                    background: active ? `${it.color}24` : '#f8fafc',
                                                    border: `1px solid ${active ? it.color : '#e2e8f0'}`,
                                                    boxShadow: active ? `0 0 0 3px ${it.color}1f` : 'none',
                                                    color: it.color
                                                }}
                                            >
                                                {it.icon}
                                            </span>
                                            {/* Namn + kort info-text */}
                                            <span className="flex-1 min-w-0">
                                                {/* Grå text = ej öppnad/aktiverad än; svart = aktiverad (upplåst men inte testad).
                                                    Låsta rader behåller mörk text (hela raden tonas via opacity-40). */}
                                                <span className={`block text-sm font-bold leading-tight ${!locked && !active ? 'text-slate-400' : 'text-slate-800'}`}>{it.label}</span>
                                                <span className="block text-[11px] text-slate-500 leading-tight truncate">{it.desc}</span>
                                            </span>
                                            {/* Indikator: LÅST (hänglås) för låsta funktioner,
                                                annars PÅ i funktionens egen färg när aktiv. */}
                                            {locked ? (
                                                <span className="shrink-0 inline-flex items-center gap-1 text-[9px] font-black px-1.5 py-0.5 rounded-full tracking-wide bg-slate-200 text-slate-500">
                                                    <Lock size={9} strokeWidth={3} /> LÅST
                                                </span>
                                            ) : active && (
                                                <span className="shrink-0 text-[9px] font-black px-1.5 py-0.5 rounded-full tracking-wide" style={{ background: `${it.color}24`, color: it.color }}>PÅ</span>
                                            )}
                                        </button>
                                    );
                                })}
                            </div>
                        )}

                        {/* (Zoomknapparna +/− som stod mitt på högerkanten 26/8–15/9
                            är BORTTAGNA på ägarbeslut 15/9 — nyp, dubbeltapp, scroll
                            och dubbelklick räcker. Lägg inte tillbaka dem.) */}

                        {/* Lager-knappen (Funktioner) — vänsterkolumnen under profilen
                            (top-[72px] left-4). Klick öppnar/stänger funktions-popupen. */}
                        {/* HIDDEN per Josef 2026-06-23 - test layout without these. Functions still wired. */}
                        {false && (
                        <div className="fixed top-[72px] left-4 z-[1151] pointer-events-auto">
                            <button
                                ref={funcBagBtnRef}
                                type="button"
                                onClick={() => setFuncBagOpen(o => !o)}
                                aria-label="Funktioner"
                                title="Funktioner"
                                aria-expanded={funcBagOpen}
                                className={`relative h-10 w-10 rounded-full shadow-lg border backdrop-blur-md flex items-center justify-center transition-colors ${
                                    funcBagOpen ? 'bg-[#006AA7] text-white border-white/30' : 'bg-white/90 text-slate-700 border-white/50 hover:bg-white'
                                }`}
                            >
                                <Tags size={20} />
                                {activeBagCount > 0 && !funcBagOpen && (
                                    <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-[#006AA7] text-white text-[10px] font-black flex items-center justify-center border border-white">
                                        {activeBagCount}
                                    </span>
                                )}
                            </button>
                        </div>
                        )}

                        {/* Fokus — direkt UNDER funktions-knappen (vänsterkolumnen,
                            top-[72px] + 40px + 8px = top-[120px]). Centrerar kartan på
                            det valda eventet, annars passas alla dagens event in i vyn.
                            Göms när väskan är öppen (panelen täcker annars knappen). */}
                        {/* HIDDEN per Josef 2026-06-23 - test layout without these. Functions still wired. */}
                        {false && !funcBagOpen && (
                            <div className="fixed top-[120px] left-4 z-[1151] pointer-events-auto">
                                <button
                                    type="button"
                                    onClick={handleFocusClick}
                                    aria-label="Fokus"
                                    title="Centrera kartan"
                                    className="h-10 w-10 rounded-full shadow-lg border backdrop-blur-md flex items-center justify-center transition-colors bg-white/90 text-slate-700 border-white/50 hover:bg-white"
                                >
                                    <Target size={20} />
                                </button>
                            </div>
                        )}

                        {/* Min plats — under Fokus i vänsterkolumnen (120 + 40 + 8 = 168).
                            Flyger till användarens position och visar en pulserande blå punkt. */}
                        {/* HIDDEN per Josef 2026-06-23 - test layout without these. Functions still wired. */}
                        {false && !funcBagOpen && (
                            <div className="fixed top-[168px] left-4 z-[1151] pointer-events-auto">
                                <button
                                    type="button"
                                    onClick={handleLocateMe}
                                    aria-label="Min plats"
                                    title="Visa min plats på kartan"
                                    disabled={locating}
                                    className={`h-10 w-10 rounded-full shadow-lg border backdrop-blur-md flex items-center justify-center transition-colors ${
                                        userPos ? 'bg-[#006AA7] text-white border-white/30' : 'bg-white/90 text-slate-700 border-white/50 hover:bg-white'
                                    } ${locating ? 'opacity-60' : ''}`}
                                >
                                    <Crosshair size={20} className={locating ? 'animate-spin' : ''} />
                                </button>
                            </div>
                        )}
                        {/* (Den ANDRA zoomknapp-uppsättningen +/− med etikett-
                            steg-banner låg här, ovanför stad-för-stad-pillen.
                            BORTTAGEN 26/8 på ägarbeslut samma dag: kolumnen
                            mitt på högerkanten ovanför räcker — lägg inte
                            tillbaka dubbletten.) */}
                    </>,
                    document.body
                );
            })()}
        </div>
    );
}
