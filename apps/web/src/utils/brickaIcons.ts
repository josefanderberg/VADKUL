/**
 * EGNA IKONER I STÄLLET FÖR EMOJI (#367, Josef 8/12 2026: "kan vi skapa
 * tydligare ikoner själva för eventen. så att vi inte behöver använda
 * emoji"). Började som ett prov i dev-läget och är STANDARD sedan #371
 * (Josef samma dag: "skitbra ikoner. ha dem nu istället. byt på både app och
 * web" och "byt dem i alla kategorier och framför titeln på eventen på alla
 * sidor"): kartans brickor, kategoriraderna och eventraderna ritar ikonen.
 *
 * Emojin är fortfarande det eventen bär (pipelinen väljer en per event, 279
 * olika 8/12). Här översätts den till en enfärgad, ritad ikon: de vanligaste
 * emojierna har en egen ikon (EMOJI_ICON, täcker cirka 95 % av eventen),
 * resten får kategorins ikon via brickans färg, och finns ingen alls får de
 * Övrigts ikon (FALLBACK_ICON) - ALDRIG EMOJI (#421, Josef 9/12: "då såg jag
 * en emoji av ett fågelhuvud på en av eventmarkörerna. Vi måste göra den till
 * vår egen symbol, och inte använda emoji"). Utanför kartan ritar components/ui/EventSymbol ikonen
 * (symbolIconFor nedan). Appen bakar sina ikoner ur SAMMA former och
 * tabeller (vadkul-app/scripts/baka-brickor.mjs) - ändras något här ska
 * appen bakas om. Testknappen i `npm run dev` (IconTestButton) kan
 * fortfarande växla brickorna till emoji för jämförelse.
 *
 * BYTA EN IKON: lägg en path i BRICKA_ICON_PATHS (24 x 24-rutnät, ritas som
 * LINJE med rundade ändar, ingen fyllning) och peka emojin dit i EMOJI_ICON.
 * Formerna under "ur lucide" är kopierade ur lucide-react (ISC-licens) och
 * omskrivna till rena path-strängar; de under "egna" är ritade här för det
 * paketet saknar (hockey, fotboll, ljus, yoga, löpning, dans med flera).
 *
 * Ren logik och data: inget DOM, ingen karta - ritningen bor i v2MapBricka.
 */
import { EVENT_CATEGORIES } from './categories';

/** Ikonernas rutnät (lucides 24 x 24) och linjens bredd i samma mått. */
export const BRICKA_ICON_GRID = 24;
export const BRICKA_ICON_STROKE = 2.2;

export const BRICKA_ICON_PATHS = {
    // ── ur lucide (ISC) ──
    'baby': 'M10 16c.5.3 1.2.5 2 .5s1.5-.2 2-.5M15 12h.01M19.38 6.813A9 9 0 0 1 20.8 10.2a2 2 0 0 1 0 3.6 9 9 0 0 1-17.6 0 2 2 0 0 1 0-3.6A9 9 0 0 1 12 3c2 0 3.5 1.1 3.5 2.5s-.9 2.5-2 2.5c-.8 0-1.5-.4-1.5-1M9 12h.01',
    'backpack': 'M4 10a4 4 0 0 1 4-4h8a4 4 0 0 1 4 4v10a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2zM8 10h8M8 18h8M8 22v-6a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v6M9 6V4a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2',
    'beer': 'M17 11h1a3 3 0 0 1 0 6h-1M9 12v6M13 12v6M14 7.5c-1 0-1.44.5-3 .5s-2-.5-3-.5-1.72.5-2.5.5a2.5 2.5 0 0 1 0-5c.78 0 1.57.5 2.5.5S9.44 2 11 2s2 1.5 3 1.5 1.72-.5 2.5-.5a2.5 2.5 0 0 1 0 5c-.78 0-1.5-.5-2.5-.5ZM5 8v12a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2V8',
    'bike': 'M15 17.5a3.5 3.5 0 1 0 7 0a3.5 3.5 0 1 0 -7 0M2 17.5a3.5 3.5 0 1 0 7 0a3.5 3.5 0 1 0 -7 0M14 5a1 1 0 1 0 2 0a1 1 0 1 0 -2 0M12 17.5V14l-3-3 4-3 2 3h2',
    // Fåglarna (#421): lucides bird, näbben omskriven till absoluta koordinater.
    'bird': 'M16 7h.01M3.4 18H12a8 8 0 0 0 8-8V7a4 4 0 0 0-7.28-2.3L2 20M20 7l2 .5-2 .5M10 18v3M14 17.75V21M7 18a6 6 0 0 0 3.84-10.61',
    'blocks': 'M10 22V7a1 1 0 0 0-1-1H4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-5a1 1 0 0 0-1-1H2M15 2h6a1 1 0 0 1 1 1v6a1 1 0 0 1 -1 1h-6a1 1 0 0 1 -1 -1v-6a1 1 0 0 1 1 -1z',
    'book-marked': 'M10 2v8l3-3 3 3V2M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H19a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H6.5a1 1 0 0 1 0-5H20',
    'book-open': 'M12 7v14M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z',
    'brain': 'M12 18V5M15 13a4.17 4.17 0 0 1-3-4 4.17 4.17 0 0 1-3 4M17.598 6.5A3 3 0 1 0 12 5a3 3 0 1 0-5.598 1.5M17.997 5.125a4 4 0 0 1 2.526 5.77M18 18a4 4 0 0 0 2-7.464M19.967 17.483A4 4 0 1 1 12 18a4 4 0 1 1-7.967-.517M6 18a4 4 0 0 1-2-7.464M6.003 5.125a4 4 0 0 0-2.526 5.77',
    'chess-pawn': 'M5 20a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v1a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1zM14.5 10l1.5 8M7 10h10M8 18l1.5-8M8 6a4 4 0 1 0 8 0a4 4 0 1 0 -8 0',
    'church': 'M10 9h4M12 7v5M14 21v-3a2 2 0 0 0-4 0v3M18 9l3.52 2.147a1 1 0 0 1 .48.854V19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-6.999a1 1 0 0 1 .48-.854L6 9M6 21V7a1 1 0 0 1 .376-.782l5-3.999a1 1 0 0 1 1.249.001l5 4A1 1 0 0 1 18 7v14',
    'clapperboard': 'M20.2 6 3 11l-.9-2.4c-.3-1.1.3-2.2 1.3-2.5l13.5-4c1.1-.3 2.2.3 2.5 1.3ZM6.2 5.3l3.1 3.9M12.4 3.4l3.1 4M3 11h18v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z',
    'coffee': 'M10 2v2M14 2v2M16 8a1 1 0 0 1 1 1v8a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V9a1 1 0 0 1 1-1h14a4 4 0 1 1 0 8h-1M6 2v2',
    'dices': 'M4 10h8a2 2 0 0 1 2 2v8a2 2 0 0 1 -2 2h-8a2 2 0 0 1 -2 -2v-8a2 2 0 0 1 2 -2zM17.92 14l3.5-3.5a2.24 2.24 0 0 0 0-3l-5-4.92a2.24 2.24 0 0 0-3 0L10 6M6 18h.01M10 14h.01M15 6h.01M18 9h.01',
    'disc': 'M2 12a10 10 0 1 0 20 0a10 10 0 1 0 -20 0M10 12a2 2 0 1 0 4 0a2 2 0 1 0 -4 0',
    'disc-3': 'M2 12a10 10 0 1 0 20 0a10 10 0 1 0 -20 0M6 12c0-1.7.7-3.2 1.8-4.2M10 12a2 2 0 1 0 4 0a2 2 0 1 0 -4 0M18 12c0 1.7-.7 3.2-1.8 4.2',
    'drama': 'M10 11h.01M14 6h.01M18 6h.01M6.5 13.1h.01M22 5c0 9-4 12-6 12s-6-3-6-12c0-2 2-3 6-3s6 1 6 3M17.4 9.9c-.8.8-2 .8-2.8 0M10.1 7.1C9 7.2 7.7 7.7 6 8.6c-3.5 2-4.7 3.9-3.7 5.6 4.5 7.8 9.5 8.4 11.2 7.4.9-.5 1.9-2.1 1.9-4.7M9.1 16.5c.3-1.1 1.4-1.7 2.4-1.4',
    'dumbbell': 'M17.596 12.768a2 2 0 1 0 2.829-2.829l-1.768-1.767a2 2 0 0 0 2.828-2.829l-2.828-2.828a2 2 0 0 0-2.829 2.828l-1.767-1.768a2 2 0 1 0-2.829 2.829zM2.5 21.5l1.4-1.4M20.1 3.9l1.4-1.4M5.343 21.485a2 2 0 1 0 2.829-2.828l1.767 1.768a2 2 0 1 0 2.829-2.829l-6.364-6.364a2 2 0 1 0-2.829 2.829l1.768 1.767a2 2 0 0 0-2.828 2.829zM9.6 14.4l4.8-4.8',
    'fish': 'M6.5 12c.94-3.46 4.94-6 8.5-6 3.56 0 6.06 2.54 7 6-.94 3.47-3.44 6-7 6s-7.56-2.53-8.5-6ZM18 12v.5M16 17.93a9.77 9.77 0 0 1 0-11.86M7 10.67C7 8 5.58 5.97 2.73 5.5c-1 1.5-1 5 .23 6.5-1.24 1.5-1.24 5-.23 6.5C5.58 18.03 7 16 7 13.33M10.46 7.26C10.2 5.88 9.17 4.24 8 3h5.8a2 2 0 0 1 1.98 1.67l.23 1.4M16.01 17.93l-.23 1.4A2 2 0 0 1 13.8 21H9.5a5.96 5.96 0 0 0 1.49-3.98',
    'footprints': 'M4 16v-2.38C4 11.5 2.97 10.5 3 8c.03-2.72 1.49-6 4.5-6C9.37 2 10 3.8 10 5.5c0 3.11-2 5.66-2 8.68V16a2 2 0 1 1-4 0ZM20 20v-2.38c0-2.12 1.03-3.12 1-5.62-.03-2.72-1.49-6-4.5-6C14.63 6 14 7.8 14 9.5c0 3.11 2 5.66 2 8.68V20a2 2 0 1 0 4 0ZM16 17h4M4 13h4',
    'gift': 'M4 8h16a1 1 0 0 1 1 1v2a1 1 0 0 1 -1 1h-16a1 1 0 0 1 -1 -1v-2a1 1 0 0 1 1 -1zM12 8v13M19 12v7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-7M7.5 8a2.5 2.5 0 0 1 0-5A4.8 8 0 0 1 12 8a4.8 8 0 0 1 4.5-5 2.5 2.5 0 0 1 0 5',
    'goal': 'M12 13V2l8 4-8 4M20.561 10.222a9 9 0 1 1-12.55-5.29M8.002 9.997a5 5 0 1 0 8.9 2.02',
    'graduation-cap': 'M21.42 10.922a1 1 0 0 0-.019-1.838L12.83 5.18a2 2 0 0 0-1.66 0L2.6 9.08a1 1 0 0 0 0 1.832l8.57 3.908a2 2 0 0 0 1.66 0zM22 10v6M6 12.5V16a6 3 0 0 0 12 0v-3.5',
    'guitar': 'M11.9 12.1l4.514-4.514M20.1 2.3a1 1 0 0 0-1.4 0l-1.114 1.114A2 2 0 0 0 17 4.828v1.344a2 2 0 0 1-.586 1.414A2 2 0 0 1 17.828 7h1.344a2 2 0 0 0 1.414-.586L21.7 5.3a1 1 0 0 0 0-1.4zM6 16l2 2M8.23 9.85A3 3 0 0 1 11 8a5 5 0 0 1 5 5 3 3 0 0 1-1.85 2.77l-.92.38A2 2 0 0 0 12 18a4 4 0 0 1-4 4 6 6 0 0 1-6-6 4 4 0 0 1 4-4 2 2 0 0 0 1.85-1.23z',
    'handshake': 'M11 17l2 2a1 1 0 1 0 3-3M14 14l2.5 2.5a1 1 0 1 0 3-3l-3.88-3.88a3 3 0 0 0-4.24 0l-.88.88a1 1 0 1 1-3-3l2.81-2.81a5.79 5.79 0 0 1 7.06-.87l.47.28a2 2 0 0 0 1.42.25L21 4M21 3l1 11h-2M3 3 2 14l6.5 6.5a1 1 0 1 0 3-3M3 4h8',
    'headphones': 'M3 14h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-7a9 9 0 0 1 18 0v7a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3',
    'landmark': 'M10 18v-7M11.12 2.198a2 2 0 0 1 1.76.006l7.866 3.847c.476.233.31.949-.22.949H3.474c-.53 0-.695-.716-.22-.949zM14 18v-7M18 18v-7M3 22h18M6 18v-7',
    'laptop': 'M18 5a2 2 0 0 1 2 2v8.526a2 2 0 0 0 .212.897l1.068 2.127a1 1 0 0 1-.9 1.45H3.62a1 1 0 0 1-.9-1.45l1.068-2.127A2 2 0 0 0 4 15.526V7a2 2 0 0 1 2-2zM20.054 15.987H3.946',
    'library': 'M16 6l4 14M12 6v14M8 8v12M4 4v16',
    'map': 'M14.106 5.553a2 2 0 0 0 1.788 0l3.659-1.83A1 1 0 0 1 21 4.619v12.764a1 1 0 0 1-.553.894l-4.553 2.277a2 2 0 0 1-1.788 0l-4.212-2.106a2 2 0 0 0-1.788 0l-3.659 1.83A1 1 0 0 1 3 19.381V6.618a1 1 0 0 1 .553-.894l4.553-2.277a2 2 0 0 1 1.788 0zM15 5.764v15M9 3.236v15',
    'martini': 'M8 22h8M12 11v11M19 3l-7 8-7-8Z',
    'mic-vocal': 'M11 7.601l-5.994 8.19a1 1 0 0 0 .1 1.298l.817.818a1 1 0 0 0 1.314.087L15.09 12M16.5 21.174C15.5 20.5 14.372 20 13 20c-2.058 0-3.928 2.356-6 2-2.072-.356-2.775-3.369-1.5-4.5M11 7a5 5 0 1 0 10 0a5 5 0 1 0 -10 0',
    'mountain': 'M8 3l4 8 5-5 5 15H2L8 3z',
    'mountain-snow': 'M8 3l4 8 5-5 5 15H2L8 3zM4.14 15.08c2.62-1.57 5.24-1.43 7.86.42 2.74 1.94 5.49 2 8.23.19',
    'music': 'M9 18V5l12-2v13M3 18a3 3 0 1 0 6 0a3 3 0 1 0 -6 0M15 16a3 3 0 1 0 6 0a3 3 0 1 0 -6 0',
    'music-2': 'M4 18a4 4 0 1 0 8 0a4 4 0 1 0 -8 0M12 18V2l7 4',
    'palette': 'M12 22a1 1 0 0 1 0-20 10 9 0 0 1 10 9 5 5 0 0 1-5 5h-2.25a1.75 1.75 0 0 0-1.4 2.8l.3.4a1.75 1.75 0 0 1-1.4 2.8zM13 6.5a0.5 0.5 0 1 0 1 0a0.5 0.5 0 1 0 -1 0M17 10.5a0.5 0.5 0 1 0 1 0a0.5 0.5 0 1 0 -1 0M6 12.5a0.5 0.5 0 1 0 1 0a0.5 0.5 0 1 0 -1 0M8 7.5a0.5 0.5 0 1 0 1 0a0.5 0.5 0 1 0 -1 0',
    'party-popper': 'M5.8 11.3 2 22l10.7-3.79M4 3h.01M22 8h.01M15 2h.01M22 20h.01M22 2l-2.24.75a2.9 2.9 0 0 0-1.96 3.12c.1.86-.57 1.63-1.45 1.63h-.38c-.86 0-1.6.6-1.76 1.44L14 10M22 13l-.82-.33c-.86-.34-1.82.2-1.98 1.11c-.11.7-.72 1.22-1.43 1.22H17M11 2l.33.82c.34.86-.2 1.82-1.11 1.98C9.52 4.9 9 5.52 9 6.23V7M11 13c1.93 1.93 2.83 4.17 2 5-.83.83-3.07-.07-5-2-1.93-1.93-2.83-4.17-2-5 .83-.83 3.07.07 5 2Z',
    'piano': 'M18.5 8c-1.4 0-2.6-.8-3.2-2A6.87 6.87 0 0 0 2 9v11a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-8.5C22 9.6 20.4 8 18.5 8M2 14h20M6 14v4M10 14v4M14 14v4M18 14v4',
    'presentation': 'M2 3h20M21 3v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V3M7 21l5-5 5 5',
    'scissors': 'M3 6a3 3 0 1 0 6 0a3 3 0 1 0 -6 0M8.12 8.12 12 12M20 4 8.12 15.88M3 18a3 3 0 1 0 6 0a3 3 0 1 0 -6 0M14.8 14.8 20 20',
    'search': 'M21 21l-4.34-4.34M3 11a8 8 0 1 0 16 0a8 8 0 1 0 -16 0',
    'shopping-bag': 'M16 10a4 4 0 0 1-8 0M3.103 6.034h17.794M3.4 5.467a2 2 0 0 0-.4 1.2V20a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6.667a2 2 0 0 0-.4-1.2l-2-2.667A2 2 0 0 0 17 2H7a2 2 0 0 0-1.6.8z',
    'snowflake': 'M10 20l-1.25-2.5L6 18M10 4 8.75 6.5 6 6M14 20l1.25-2.5L18 18M14 4l1.25 2.5L18 6M17 21l-3-6h-4M17 3l-3 6 1.5 3M2 12h6.5L10 9M20 10l-1.5 2 1.5 2M22 12h-6.5L14 15M4 10l1.5 2L4 14M7 21l3-6-1.5-3M7 3l3 6h4',
    'soup': 'M12 21a9 9 0 0 0 9-9H3a9 9 0 0 0 9 9ZM7 21h10M19.5 12 22 6M16.25 3c.27.1.8.53.75 1.36-.06.83-.93 1.2-1 2.02-.05.78.34 1.24.73 1.62M11.25 3c.27.1.8.53.74 1.36-.05.83-.93 1.2-.98 2.02-.06.78.33 1.24.72 1.62M6.25 3c.27.1.8.53.75 1.36-.06.83-.93 1.2-1 2.02-.05.78.34 1.24.74 1.62',
    'sparkles': 'M11.017 2.814a1 1 0 0 1 1.966 0l1.051 5.558a2 2 0 0 0 1.594 1.594l5.558 1.051a1 1 0 0 1 0 1.966l-5.558 1.051a2 2 0 0 0-1.594 1.594l-1.051 5.558a1 1 0 0 1-1.966 0l-1.051-5.558a2 2 0 0 0-1.594-1.594l-5.558-1.051a1 1 0 0 1 0-1.966l5.558-1.051a2 2 0 0 0 1.594-1.594zM20 2v4M22 4h-4M2 20a2 2 0 1 0 4 0a2 2 0 1 0 -4 0',
    'speech': 'M8.8 20v-4.1l1.9.2a2.3 2.3 0 0 0 2.164-2.1V8.3A5.37 5.37 0 0 0 2 8.25c0 2.8.656 3.054 1 4.55a5.77 5.77 0 0 1 .029 2.758L2 20M19.8 17.8a7.5 7.5 0 0 0 .003-10.603M17 15a3.5 3.5 0 0 0-.025-4.975',
    'spool': 'M17 13.44 4.442 17.082A2 2 0 0 0 4.982 21H19a2 2 0 0 0 .558-3.921l-1.115-.32A2 2 0 0 1 17 14.837V7.66M7 10.56l12.558-3.642A2 2 0 0 0 19.018 3H5a2 2 0 0 0-.558 3.921l1.115.32A2 2 0 0 1 7 9.163v7.178',
    'store': 'M15 21v-5a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v5M17.774 10.31a1.12 1.12 0 0 0-1.549 0 2.5 2.5 0 0 1-3.451 0 1.12 1.12 0 0 0-1.548 0 2.5 2.5 0 0 1-3.452 0 1.12 1.12 0 0 0-1.549 0 2.5 2.5 0 0 1-3.77-3.248l2.889-4.184A2 2 0 0 1 7 2h10a2 2 0 0 1 1.653.873l2.895 4.192a2.5 2.5 0 0 1-3.774 3.244M4 10.95V19a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8.05',
    'ticket': 'M2 9a3 3 0 0 1 0 6v2a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-2a3 3 0 0 1 0-6V7a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2ZM13 5v2M13 17v2M13 11v2',
    'tree-pine': 'M17 14l3 3.3a1 1 0 0 1-.7 1.7H4.7a1 1 0 0 1-.7-1.7L7 14h-.3a1 1 0 0 1-.7-1.7L9 9h-.2A1 1 0 0 1 8 7.3L12 3l4 4.3a1 1 0 0 1-.8 1.7H15l3 3.3a1 1 0 0 1-.7 1.7H17ZM12 22v-3',
    'trees': 'M10 10v.2A3 3 0 0 1 8.9 16H5a3 3 0 0 1-1-5.8V10a3 3 0 0 1 6 0ZM7 16v6M13 19v3M12 19h8.3a1 1 0 0 0 .7-1.7L18 14h.3a1 1 0 0 0 .7-1.7L16 9h.2a1 1 0 0 0 .8-1.7L13 3l-1.4 1.5',
    'trophy': 'M10 14.66v1.626a2 2 0 0 1-.976 1.696A5 5 0 0 0 7 21.978M14 14.66v1.626a2 2 0 0 0 .976 1.696A5 5 0 0 1 17 21.978M18 9h1.5a1 1 0 0 0 0-5H18M4 22h16M6 9a6 6 0 0 0 12 0V3a1 1 0 0 0-1-1H7a1 1 0 0 0-1 1zM6 9H4.5a1 1 0 0 1 0-5H6',
    'users': 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M16 3.128a4 4 0 0 1 0 7.744M22 21v-2a4 4 0 0 0-3-3.87M5 7a4 4 0 1 0 8 0a4 4 0 1 0 -8 0',
    'utensils': 'M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2M7 2v20M21 15V2a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3Zm0 0v7',
    'waves': 'M2 6c.6.5 1.2 1 2.5 1C7 7 7 5 9.5 5c2.6 0 2.4 2 5 2 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1M2 12c.6.5 1.2 1 2.5 1 2.5 0 2.5-2 5-2 2.6 0 2.4 2 5 2 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1M2 18c.6.5 1.2 1 2.5 1 2.5 0 2.5-2 5-2 2.6 0 2.4 2 5 2 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1',
    'wine': 'M8 22h8M7 10h10M12 15v7M12 15a5 5 0 0 0 5-5c0-2-.5-4-2-8H9c-1.5 4-2 6-2 8a5 5 0 0 0 5 5Z',
    'wrench': 'M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.106-3.105c.32-.322.863-.22.983.218a6 6 0 0 1-8.259 7.057l-7.91 7.91a1 1 0 0 1-2.999-3l7.91-7.91a6 6 0 0 1 7.057-8.259c.438.12.54.662.219.984z',
    // ── egna ──
    'hockey': 'M17 3L9.6 17.2a2.5 2.5 0 0 1-2.2 1.3H4M13 19a3.5 1.6 0 1 0 7 0a3.5 1.6 0 1 0-7 0',
    'soccer': 'M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0M12 8.2l3.6 2.6-1.4 4.2H9.8l-1.4-4.2zM12 8.2V3M15.6 10.8l4.9-1.6M14.2 15l3 4.2M9.8 15l-3 4.2M8.4 10.8L3.5 9.2',
    'candle': 'M12 2.5c1.6 1.9 2.4 3.2 2.4 4.3a2.4 2.4 0 0 1-4.8 0c0-1.1.8-2.4 2.4-4.3zM12 9.2V11M9 11h6v10H9zM6.5 21h11',
    'yoga': 'M10 4.5a2 2 0 1 0 4 0a2 2 0 1 0-4 0M12 8.5v4.5M12 9.5c-2.6.6-4.2 2.2-5 5M12 9.5c2.6.6 4.2 2.2 5 5M4.5 19c2.2-2.7 4.7-4 7.5-4s5.3 1.3 7.5 4M7 20.8h10',
    'runner': 'M13.7 4.5a1.8 1.8 0 1 0 3.6 0a1.8 1.8 0 1 0-3.6 0M13.5 8.5l-2 5M11.5 13.5l3 2.5-1 4.5M11.5 13.5l-2.5 3-3.5.5M13.2 9.3l-3.7 1.2-1 2.5M13.2 9.3l3.3 2.4 2.5-.9',
    'basketball': 'M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0M12 3v18M3 12h18M5.7 5.6c3 3.3 3 9.5 0 12.8M18.3 5.6c-3 3.3-3 9.5 0 12.8',
    'tennis': 'M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0M5.5 5.8c3.5 3 3.5 9.4 0 12.4M18.5 5.8c-3.5 3-3.5 9.4 0 12.4',
    'pingpong': 'M4 9a6 7 0 1 0 12 0a6 7 0 1 0-12 0M5.3 13.3h9.4M8.5 15.7v3.8a1.5 1.5 0 0 0 3 0v-3.8M17.6 5.5a1.6 1.6 0 1 0 3.2 0a1.6 1.6 0 1 0-3.2 0',
    'skate': 'M7 4h5v6h2a3 3 0 0 1 3 3v1H7zM5 19h13a2 2 0 0 0 2-2M9 14v5M15 14v5',
    'bowling': 'M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0M9.5 8h.01M13.5 8.5h.01M11.5 11.5h.01',
    // Dansaren (#394, Josef 8/12: "vi har ingen ikon för dans"): ena armen
    // upp, den andra ut och kjolen som svänger åt sidan, som 💃. 💃 var den
    // vanligaste emojin utan egen ikon (cirka 500 event 8/12).
    'dancer': 'M9.2 3.5a1.8 1.8 0 1 0 3.6 0a1.8 1.8 0 1 0-3.6 0M11 7l1 4.8M10.9 8l-3-1.2-1.2-3.4M11.2 8.4l3.4 1.2 2.9-1M12 11.8c-1.2 2.2-2.6 4.4-4.2 6.4 4 1.3 8.4.6 12.2-2.2-3-.9-5.7-2.3-8-4.2zM11.6 18.9l-.8 2.7M15.4 18.4l2.2 2.4',
} as const;

export type BrickaIconName = keyof typeof BRICKA_ICON_PATHS;

/**
 * Emoji till ikon. Nycklarna står UTAN variantväljare (U+FE0F) och utan
 * hudton - normEmoji tar bort dem före uppslaget, så "🍽️" och "🍽" träffar
 * samma rad.
 */
export const EMOJI_ICON: Record<string, BrickaIconName> = {
    '🧸': 'blocks', '🍼': 'baby', '👶': 'baby',
    '🎵': 'music', '🎶': 'music-2', '🎻': 'music-2', '🎼': 'music-2', '🎸': 'guitar', '🎹': 'piano',
    '🎤': 'mic-vocal', '🎙': 'mic-vocal', '🎧': 'headphones', '🪩': 'disc-3', '💿': 'disc-3',
    '☕': 'coffee', '🍽': 'utensils', '🍴': 'utensils', '🍲': 'soup', '🍹': 'martini', '🍸': 'martini',
    '🍺': 'beer', '🍻': 'beer', '🍷': 'wine',
    '🎬': 'clapperboard', '🎥': 'clapperboard', '🎭': 'drama', '🎨': 'palette',
    '🎄': 'tree-pine', '🌲': 'trees', '🌳': 'trees', '🎅': 'gift', '🎁': 'gift', '🕯': 'candle',
    '⛪': 'church', '🙏': 'church',
    '📖': 'book-open', '📚': 'library', '📘': 'book-marked', '🎓': 'graduation-cap',
    '🧑‍🏫': 'presentation', '🧠': 'brain', '🧑‍💻': 'laptop', '💻': 'laptop', '🗣': 'speech', '💬': 'speech',
    '✂': 'scissors', '🧶': 'spool', '🧵': 'spool', '🛠': 'wrench', '🔧': 'wrench',
    '🏒': 'hockey', '🏑': 'hockey', '⚽': 'soccer', '🥅': 'goal', '🏀': 'basketball', '🎾': 'tennis',
    '🏓': 'pingpong', '🎳': 'bowling', '🥏': 'disc', '🏃': 'runner', '🧘': 'yoga', '🏋': 'dumbbell',
    '💪': 'dumbbell', '🏊': 'waves', '🚴': 'bike', '🚲': 'bike', '⛸': 'skate', '🏆': 'trophy',
    '💃': 'dancer', '🕺': 'dancer', '👯': 'dancer', '👯‍♀': 'dancer', '👯‍♂': 'dancer', '🩰': 'dancer',
    '⛷': 'mountain-snow', '🎿': 'mountain-snow', '🏂': 'mountain-snow', '🛷': 'snowflake', '❄': 'snowflake',
    '🥾': 'footprints', '🚶': 'footprints', '🧗': 'mountain', '⛰': 'mountain', '🏔': 'mountain',
    '🎒': 'backpack', '🗺': 'map', '🎣': 'fish', '🐟': 'fish',
    '🎉': 'party-popper', '🥳': 'party-popper', '🎲': 'dices', '♟': 'chess-pawn',
    '🫂': 'users', '🧑‍🤝‍🧑': 'users', '👥': 'users', '🧓': 'users', '🤝': 'handshake',
    '🛍': 'shopping-bag', '🏛': 'landmark', '🕵': 'search', '🔍': 'search',
    '✨': 'sparkles', '🎫': 'ticket', '🎟': 'ticket',
    // Fåglarna (#421): skådning, fågelmatare, fredsduvor.
    '🐦': 'bird', '🐦‍⬛': 'bird', '🕊': 'bird', '🦅': 'bird', '🦆': 'bird', '🦉': 'bird', '🦢': 'bird',
    '🪿': 'bird', '🦜': 'bird', '🦩': 'bird', '🦚': 'bird', '🐧': 'bird', '🐔': 'bird', '🐓': 'bird',
    '🐤': 'bird', '🐥': 'bird', '🐣': 'bird', '🦃': 'bird',
};

/** Sista reserven (#421): Övrigts ikon när varken emojin eller kategorin ger någon - aldrig emojin. */
export const FALLBACK_ICON: BrickaIconName = 'sparkles';

/** Kategorins ikon - reserven när eventets emoji saknar egen ikon. */
export const CATEGORY_ICON: Record<keyof typeof EVENT_CATEGORIES, BrickaIconName> = {
    music: 'music',
    stage: 'drama',
    art: 'palette',
    sport: 'trophy',
    food: 'utensils',
    market: 'store',
    party: 'party-popper',
    social: 'users',
    course: 'graduation-cap',
    family: 'blocks',
    other: 'sparkles',
};

/** Emojin utan variantväljare och hudton - så uppslaget inte beror på hur källan skrev den. */
export function normEmoji(emoji: string): string {
    return emoji.replace(/[️︎]/g, '').replace(/\uD83C[\uDFFB-\uDFFF]/g, '');
}

// Brickans färg är kategorins (brickaBodyHex) - så kategorin går att läsa ur
// färgen utan att bakningen behöver känna eventet. En färg som delas av två
// kategorier pekar inte ut någon (då ritas emojin i stället för fel ikon).
const CATEGORY_BY_HEX: Map<string, keyof typeof EVENT_CATEGORIES | null> = (() => {
    const map = new Map<string, keyof typeof EVENT_CATEGORIES | null>();
    for (const [id, cat] of Object.entries(EVENT_CATEGORIES)) {
        const hex = (cat as { markerHex?: string }).markerHex?.toLowerCase();
        if (!hex) continue;
        map.set(hex, map.has(hex) ? null : (id as keyof typeof EVENT_CATEGORIES));
    }
    return map;
})();

/**
 * Ikonen för en bricka: emojins egen, annars kategorins (läst ur brickans
 * färg), annars Övrigts (#421) - aldrig emojin. VADKUL-gröna och färglösa
 * brickor (de stora källorna) pekar inte ut någon kategori.
 */
export function brickaIconFor(emoji: string, bodyColor?: string | null): BrickaIconName {
    const own = EMOJI_ICON[normEmoji(emoji)];
    if (own) return own;
    const cat = bodyColor ? CATEGORY_BY_HEX.get(bodyColor.toLowerCase()) : undefined;
    return cat ? CATEGORY_ICON[cat] : FALLBACK_ICON;
}

/** Ikonen som SVG-sträng (linje i `ink`) - för markörer som byggs med innerHTML. Bara egna data i strängen. */
export function brickaIconSvgHtml(name: BrickaIconName, sizePx: number, ink: string): string {
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${BRICKA_ICON_GRID} ${BRICKA_ICON_GRID}" width="${sizePx}" height="${sizePx}" fill="none" stroke="${ink}" stroke-width="${BRICKA_ICON_STROKE}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="display:block;"><path d="${BRICKA_ICON_PATHS[name]}"/></svg>`;
}

/**
 * Symbolen UTANFÖR kartan (#371): listrader, kort, kategorirader och
 * stadssidor ritar samma ikon som brickan. Här finns kategorin att gå på
 * direkt (inte brickans färg): emojins egen ikon, annars kategorins, annars
 * Övrigts (#421) - aldrig emojin.
 * `hex` är kategorins färg, för ytor som ritar ikonen i den.
 */
export function symbolIconFor(emoji?: string | null, category?: string | null): { icon: BrickaIconName | null; hex: string | null } {
    const cat = category && category in EVENT_CATEGORIES ? (category as keyof typeof EVENT_CATEGORIES) : null;
    const hex = cat ? EVENT_CATEGORIES[cat].markerHex : null;
    const own = emoji ? EMOJI_ICON[normEmoji(emoji)] : undefined;
    return { icon: own ?? (cat ? CATEGORY_ICON[cat] : FALLBACK_ICON), hex };
}
