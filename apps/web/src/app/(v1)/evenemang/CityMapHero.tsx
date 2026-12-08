import EventSymbol from '@/components/ui/EventSymbol';
import Link from 'next/link';
import { dayKey, hourOf, todayKey, type City, type CityEvent } from './cityData';
import { EVENT_CATEGORIES, type EventCategoryType } from '@/utils/categories';
import { sourceGradientCss, BRICKA_DARK_BG } from '@/components/v2/v2MapBricka';
import { truncateLabel } from '@/components/v2/v2MapLabel';
import { THEMEPARK_LAND_COLOR_NEAR } from '@/components/v2/v2MapBaseStyles';
import CityMapHeroCanvas from './CityMapHeroCanvas';
import CityMapHeroMarkers from './CityMapHeroMarkers';
import { HERO_DATA_MAX, heroDataDays, selectHeroData, type HeroLiveEvent } from './heroMarkers';
import { mapHref } from './EventList';
import { withOrganizerFilter } from '@/utils/organizerPages';
import { existsSync } from 'fs';
import path from 'path';

// Kart-heron överst på stads-/kategorisidorna: en äkta, inzoomad kartbit över
// staden med riktiga VADKUL-brickor på riktiga event-positioner. Sedan 24/8
// PASSIV men klickbar (CityMapHeroCanvas): inga kartgester. Sedan 30/8 leder
// ALLA klick till stora kartan — kartbotten öppnar den över staden och
// brick-klick öppnar den med eventet uppslaget (?event=). Popupen som förr
// visade platsens event i heron är borttagen (ägarbeslut: sidorna ska mata
// kartan). CTA-pillen längst ner är kvar som den tydliga länken till stora kartan
// (?plats=lat,lng,zoom — läses i V2Maps init). Poängen är densamma: sidorna
// ska kännas som sajten (kartan ÄR produkten), inte som ett textindex.
//
// Tre lager kartbotten, i den ordningen:
//   1. Serverrenderade kakelbilder — Cartos raster-Voyager (samma kartografi
//      som kartans vektor-Voyager, ingen API-nyckel) som vanliga <img>. Finns
//      i HTML:en, kräver noll JS — men är numera RESERVVÄG, inte förstabild.
//   2. CityMapHeroCanvas täcker kaklen med en platta i kartans landfärg redan
//      från server-HTML:en (Voyagers grå-beige såg ut som "en annan produkt"
//      den sekund den syntes) och släpper fram dem bara om GL fallerar.
//   3. Samma komponents riktiga, passiva MapLibre-karta i huvudkartans
//      "nöjesfälts"-stil tonas in ovanpå när den laddat.
// Brickorna ligger överst och är absolut positionerade <span> vars offset
// räknas ut vid BUILD med samma webbmercator som kartan.

const TILE = 256;
/** Kakel-zoom (256 px-kakel) för förhandsvisningen. 12 ≈ hela stadskärnan med
 *  igenkännbara gator/kvarter i en ~670 px bred hero. */
const HERO_ZOOM = 12;
/** Samma skala uttryckt som MapLibre-zoom. MapLibres värld är 512·2^zoom px
 *  bred medan kakelrutnätet ovan är 256·2^HERO_ZOOM — samma upplösning kräver
 *  därför ett snäpp lägre siffra. Går den isär hamnar brickorna (som räknas i
 *  kakel-zoom) dubbelt så långt ut som kartbilden under dem. */
const HERO_GL_ZOOM = HERO_ZOOM - 1;
/** Halva hero-ytan i px som brickor får placeras inom. Bredden är fluid
 *  (max ~672 px innehållsbredd) — 320/140 håller brickorna synliga även på
 *  desktop utan att mobilen känns tom (overflow klipps ändå av kartytan).
 *  140 följer den högre heron (h-72/h-80 sedan 18/8, var h-52/h-60). */
const HALF_W = 320;
const HALF_H = 140;
/** Den förrenderade kartbildens mått (CSS-px) = hero-ytan i sitt STÖRSTA läge:
 *  sidcontainern är max-w-2xl (672) minus px-5 på vardera sidan = 632, minus
 *  hero-rutans 1 px ram = 630 bred; h-80 (320) minus ramen = 318 hög. Smalare skärmar beskär bilden med
 *  object-cover, vilket är rätt: brickornas px-offset räknas från MITTEN, så
 *  de följer med beskärningen.
 *  Bilden renderas i 2× för retina men deklareras i CSS-px här. Ändras måtten
 *  måste bilderna renderas om — scripts/render-city-maps.mjs har samma siffror. */
const HERO_IMG_W = 630;
const HERO_IMG_H = 318;
/** Max antal brickor + minsta inbördes avstånd (px) — kartan ska kännas
 *  levande, inte igenkorkad. */
const MAX_BRICKS = 14;
const MIN_DIST = 44;

/** Webbmercator: världs-pixel vid given zoom (samma projektion som MapLibre). */
function worldPx(lat: number, lng: number, zoom: number) {
    const scale = TILE * 2 ** zoom;
    const x = ((lng + 180) / 360) * scale;
    const s = Math.sin((lat * Math.PI) / 180);
    const y = (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * scale;
    return { x, y };
}

/**
 * Den förrenderade kartbilden för en stad, eller null om den inte finns.
 *
 * Bilderna byggs av scripts/render-city-maps.mjs i EXAKT nöjesfälts-stilen
 * (samma MapLibre, samma transform) och läggs i public/kartbilder/. Eftersom
 * hero-kameran är låst per stad ser kartan alltid likadan ut — då finns ingen
 * anledning att rita om den i varje besökares webbläsare.
 *
 * Kollas med existsSync vid BUILD (sidorna är force-static, så det körs en
 * gång per stad och aldrig i drift). Saknas bilden returneras null och heron
 * faller tillbaka på den riktiga GL-kartan — en nytillagd stad ser alltså rätt
 * ut direkt, den är bara tyngre tills skriptet körts om.
 */
function cityMapImageSrc(slug: string): string | null {
    const rel = `kartbilder/${slug}.webp`;
    return existsSync(path.join(process.cwd(), 'public', rel)) ? `/${rel}` : null;
}

/** Länken hero:n (och stadssidornas kart-CTA:er) öppnar: kartan centrerad på
 *  staden i EXAKT heron's skala, så klicket känns som att man zoomar in i
 *  bilden man tittade på. Man ser ändå mer omland än i förhandsbilden — kartan
 *  fyller hela skärmen medan heron bara är ~630×238 px. (?plats-zoomen går
 *  rakt in i MapLibre → HERO_GL_ZOOM, inte kakel-zoomen.) */
export function cityMapHref(city: City): string {
    return `/?plats=${city.lat},${city.lng},${HERO_GL_ZOOM}`;
}

/** Brick-bakgrund ur kategorin — samma markerHex + gradient som kartans
 *  GL-brickor, så förhandsvisningen färgmatchar den riktiga kartan. */
function brickBg(category: string): string {
    const cat = EVENT_CATEGORIES[category as EventCategoryType] as { markerHex?: string } | undefined;
    return cat?.markerHex ? sourceGradientCss(cat.markerHex) : BRICKA_DARK_BG;
}

type Brick = { id: string; emoji: string; bg: string; dx: number; dy: number };

/** Hur långt utanför kartbilden (px) en bricka fortfarande kan synas. Brickan
 *  står OVANFÖR sin punkt (~40 px hög, roterad) och är 32 px bred, så en punkt
 *  strax under eller bredvid kanten kan sticka in i bilden. */
const HERO_FRAME_MARGIN = 40;

/** Bygg den levande kartans eventdata (vid BUILD). Bara fälten markörerna
 *  behöver. Plats och klockslag åkte ut med hero-popupen 30/8 (mindre
 *  HTML-payload); TITELN är tillbaka sedan 20/11 (#267, Josef: "att man ser
 *  titlarna på eventen"), kapad till stora kartans etikettlängd.
 *
 *  URVALET (#398): bara event vars punkt hamnar inom kartbilden (40 % av
 *  Stockholms data låg förr utanför och kunde aldrig synas), och sedan
 *  selectHeroData: hela veckan före allt annat. Förr kapades listan vid de
 *  350 första i tidsordning, vilket i storstäderna tog slut mitt i
 *  morgondagen - I helgen blev tom, Imorgon och I veckan identiska och Idag
 *  tom på kvällen (kvällens event låg bortom taket). */
function buildLiveEvents(city: City, events: CityEvent[], organizerSlug?: string): HeroLiveEvent[] {
    const center = worldPx(city.lat, city.lng, HERO_ZOOM);
    const maxDx = HERO_IMG_W / 2 + HERO_FRAME_MARGIN;
    const maxDy = HERO_IMG_H / 2 + HERO_FRAME_MARGIN;
    const live: HeroLiveEvent[] = [];
    for (const e of events) {
        if (!e.lat || !e.lng) continue;
        // dx/dy = px från heronas mitt i KAKELRUTNÄTETS skala, alltså
        // exakt samma projektion som den förrenderade kartbilden ritades
        // i. Räknas här en gång i stället för i varje besökares webbläsare.
        const p = worldPx(e.lat, e.lng, HERO_ZOOM);
        const dx = Math.round(p.x - center.x);
        const dy = Math.round(p.y - center.y);
        if (Math.abs(dx) > maxDx || Math.abs(dy) > maxDy) continue;
        const cat = EVENT_CATEGORIES[e.category as EventCategoryType] as { markerHex?: string } | undefined;
        live.push({
            id: e.id,
            href: withOrganizerFilter(mapHref(e.id), organizerSlug),
            dx,
            dy,
            lat: e.lat,
            lng: e.lng,
            emoji: e.emoji || '📍',
            title: truncateLabel(e.title || ''),
            hex: cat?.markerHex ?? null,
            t: Date.parse(e.time),
            hour: e.hasSpecificTime ? hourOf(e.time) : null,
            day: dayKey(e.time),
            category: e.category,
            ...(e.pop ? { pop: true } : {}),
        });
    }
    return selectHeroData(live, { horizon: heroDataDays(todayKey()), max: HERO_DATA_MAX });
}

/** Välj brickor: Rekommenderat-eventen först (mest "riktiga händelser"),
 *  sedan bildsatta, sedan resten i tidsordning — greedy med minavstånd så
 *  inga brickor staplas på varandra. En bricka per koordinat (samma dedup-
 *  tanke som kartans grupp-nyckel). */
function pickBricks(city: City, events: CityEvent[], recommended: CityEvent[]): Brick[] {
    const center = worldPx(city.lat, city.lng, HERO_ZOOM);
    const recIds = new Set(recommended.map(e => e.id));
    const ordered = [
        ...recommended,
        ...events.filter(e => !recIds.has(e.id) && e.coverImage),
        ...events.filter(e => !recIds.has(e.id) && !e.coverImage),
    ];
    const picked: Brick[] = [];
    const seenCoord = new Set<string>();
    for (const e of ordered) {
        if (picked.length >= MAX_BRICKS) break;
        if (!e.lat || !e.lng) continue;
        const coordKey = `${e.lat.toFixed(4)},${e.lng.toFixed(4)}`;
        if (seenCoord.has(coordKey)) continue;
        const p = worldPx(e.lat, e.lng, HERO_ZOOM);
        const dx = p.x - center.x;
        const dy = p.y - center.y;
        if (Math.abs(dx) > HALF_W || Math.abs(dy) > HALF_H) continue;
        if (picked.some(b => (b.dx - dx) ** 2 + (b.dy - dy) ** 2 < MIN_DIST ** 2)) continue;
        seenCoord.add(coordKey);
        picked.push({ id: e.id, emoji: e.emoji || '📍', bg: brickBg(e.category), dx, dy });
    }
    return picked;
}

export default function CityMapHero({ city, events, recommended, organizerSlug }: {
    city: City;
    events: CityEvent[];
    recommended: CityEvent[];
    /** Arrangörssidans hero: kartbilden och brickorna öppnar kartan med
     *  arrangörsfiltret på (?arrangor=), precis som sidans knapp. */
    organizerSlug?: string;
}) {
    const center = worldPx(city.lat, city.lng, HERO_ZOOM);
    const ctx = Math.floor(center.x / TILE);
    const cty = Math.floor(center.y / TILE);

    // 5×3 tiles (1280×768 px) centrerade på staden täcker hero-ytan
    // (max ~672×320) med god marginal oavsett viewportbredd.
    const tiles: { key: string; src: string; left: number; top: number }[] = [];
    for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
            const tx = ctx + dx;
            const ty = cty + dy;
            tiles.push({
                key: `${tx}/${ty}`,
                // OpenStreetMaps standardkakel — keyless med full Sverige-
                // täckning. Kaklen är bara reservväg under/utan GL. Byt inte
                // tillbaka: Carto vattenstämplar keyless raster sedan aug -26,
                // och Esris gatukarta saknar z12-täckning i norra Sverige
                // (helblå kakel — Piteå 4/9).
                src: `https://tile.openstreetmap.org/${HERO_ZOOM}/${tx}/${ty}.png`,
                left: tx * TILE - center.x,
                top: ty * TILE - center.y,
            });
        }
    }

    const bricks = pickBricks(city, events, recommended);
    const live = buildLiveEvents(city, events, organizerSlug);
    const bigMapHref = withOrganizerFilter(cityMapHref(city), organizerSlug);
    // FÖRRENDERAD KARTBILD finns → ingen kartmotor behövs (se nedan).
    // Kollas vid BUILD; saknas bilden faller staden tillbaka på GL-kartan, så
    // en ny stad fungerar direkt även innan någon kört renderingsskriptet.
    const mapImage = cityMapImageSrc(city.slug);

    return (
        <>
        <div className="group relative block mt-5 h-72 sm:h-80 rounded-2xl overflow-hidden border border-slate-200 dark:border-zinc-800 shadow-sm hover:shadow-md hover:border-[#006AA7]/40 dark:hover:border-sky-400/40 transition-all">
            {/* KAKLEN LIGGER INTE LÄNGRE I SERVER-HTML:EN (20/9). De är bara
                reservväg om WebGL fallerar, men webbläsaren brydde sig inte
                om det: 15 kakelbilder hämtades vid VARJE sidladdning, ovanpå
                MapLibre och CARTO:s vektorkakel — och ingen av dem syntes
                någonsin, eftersom landfärgs-plattan och GL-canvasen ligger
                över dem. Nu skickas de som data till CityMapHeroCanvas, som
                renderar dem först om GL faktiskt fallerat. Flytta inte
                tillbaka dem hit. */}

            {mapImage ? (
                /* NORMALFALLET: kartan är en färdig bild. Ingen MapLibre, ingen
                   stil-hämtning, inga vektorkakel — bilden ligger i HTML:en och
                   ritas direkt. Brickorna läggs ovanpå som levande DOM
                   (CityMapHeroMarkers) så de fortfarande följer filtret och
                   visar dagens utbud, inte byggdagens.
                   object-cover: heron är flytande bred (max ~672 px) men bilden
                   har fast mått — den ska fylla ytan och beskäras, aldrig
                   skalas ojämnt. Landfärgen under så inget vitt blinkar förbi. */
                <>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                        src={mapImage}
                        alt=""
                        aria-hidden
                        width={HERO_IMG_W}
                        height={HERO_IMG_H}
                        decoding="async"
                        fetchPriority="high"
                        className="absolute inset-0 w-full h-full object-cover select-none pointer-events-none"
                        style={{ backgroundColor: THEMEPARK_LAND_COLOR_NEAR }}
                    />
                    <CityMapHeroMarkers markers={live} bigMapHref={bigMapHref} />
                </>
            ) : (
            /* RESERVVÄGEN: ingen förrenderad bild för den här staden (t.ex.
               nytillagd) → rita kartan på riktigt med MapLibre, precis som
               före 20/9. Passiv men klickbar. De statiska SSR-brickorna
               skickas med som children men visas BARA om GL fallerar. */
            <CityMapHeroCanvas lat={city.lat} lng={city.lng} zoom={HERO_GL_ZOOM} markers={live} bigMapHref={bigMapHref} fallbackTiles={tiles} tileSize={TILE}>
                {bricks.map((b, i) => (
                    <span
                        key={b.id}
                        aria-hidden
                        className="absolute"
                        style={{ left: `calc(50% + ${b.dx}px)`, top: `calc(50% + ${b.dy}px)` }}
                    >
                        <span
                            className="hero-bricka block w-[32px] h-[32px] rounded-full rounded-br-none border-[1.5px] border-white/30 shadow-md"
                            style={{ background: b.bg, transform: 'translate(-50%, -92%) rotate(45deg)', animationDelay: `${120 + i * 70}ms` }}
                        >
                            <span className="flex items-center justify-center w-full h-full -rotate-45 text-[19px] leading-none text-white">
                                <EventSymbol emoji={b.emoji} ink="text" size="19px" />
                            </span>
                        </span>
                    </span>
                ))}
            </CityMapHeroCanvas>
            )}

            {/* "Öppna kartan över {stad}"-pillen är BORTTAGEN 20/9
                (ägarbeslut: "den behövs inte"). Vägen till stora kartan finns
                på två andra ställen: hela kartytan är klickbar
                (CityMapHeroCanvas lyssnar på kartklick och går till
                bigMapHref) och toppnaven har kart-ingången med landets
                eventsiffra. Läsbarhets-scrimmen följde med pillen ut — den
                fanns bara för att göra dess text läsbar mot kartan.
                Lägg inte tillbaka dem. */}
        </div>
        {/* KARTKREDITEN — flyttad UT ur kartrutan 20/9 (ägarbeslut: symbolen
            i hörnet skulle bort), men den får inte försvinna: tre licenser
            kräver var sin kredit.
              • Kartdatan är OpenStreetMap (ODbL) — vi renderar egna kakel.
              • Utseendet är CARTO:s Voyager-stil (BSD-3), som kräver att
                upphovsrättsnotisen behålls.
              • Kaklen är ett utdrag ur Protomaps öppna bygge och följer
                deras schema (sedan omrenderingen 20/11 2026, #267; före
                det OpenMapTiles - se docs/kartbilder.md).
            Samma lösning som stora kartan, där raden bor i välkomstrutan.
            Tar du bort raden måste krediten tillbaka någon annanstans. */}
        <p className="mt-1 text-right text-[10px] leading-none text-slate-400 dark:text-zinc-600">
            Kartdata ©{' '}
            <a
                href="https://www.openstreetmap.org/copyright"
                target="_blank"
                rel="noopener"
                className="underline hover:text-slate-600 dark:hover:text-zinc-400"
            >
                OpenStreetMap
            </a>
            {' '}· stil © CARTO ·{' '}
            <a
                href="https://protomaps.com/"
                target="_blank"
                rel="noopener"
                className="underline hover:text-slate-600 dark:hover:text-zinc-400"
            >
                Protomaps
            </a>
        </p>
        </>
    );
}
