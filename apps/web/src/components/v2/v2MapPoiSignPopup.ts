/**
 * Tryck på en platsskylt visar vad den är (#225): "Badplats" och platsens namn
 * när kaklen har ett. Josef 13/11: "det kan väl komma upp vad det är om man
 * klickar på en skylt okså. gärna namnet på badplatsen eller naturreservatet."
 *
 * queryRenderedFeatures är opålitlig i V2Map (kan kasta eller ge skräpträffar,
 * se kommentaren vid kartans klick-lyssnare). Den används här ändå, eftersom
 * bara den vet vilka skyltar som faktiskt ritats - men ALDRIG rakt av: frågan
 * gäller bara skyltlagret, ligger i try/catch, och varje träff räknas om från
 * sin egen koordinat och måste ligga under trycket (utils/mapPoiSigns
 * pickPoiSignHit, testad). Skräpträffar faller bort där.
 */
import * as maplibregl from 'maplibre-gl';
import {
    osmFranSkyltId, POI_SIGN_HIT, POI_SIGN_LAYER_IDS, pickPoiSignHit, poiSignInfo,
    SKYLT_ANMALAN_COLLECTION, SKYLT_ANMALAN_ORSAKER, SKYLT_ANMALAN_TEXT_MAX, skyltAnmalanDoc,
    lasSkyltbildRutor, SKYLTBILD_RUTOR_PATH, skyltbildRuta, skyltbildRutaPath, skyltPostFor, skyltPostMedUndantag, skyltUndantagFor,
    type PoiSignInfo, type SkyltAnmalanOrsak, type SkyltBild, type SkyltPost,
} from '@/utils/mapPoiSigns';
import { directionsHref } from '@/utils/directions';
import { skapaEgenSkyltFraga } from '@/utils/egenSkylt';
import { raknaSkylt } from '@/utils/raknaSkylt';
import { SKYLT_KOP_SIDA, skyltHanteraHref, skyltKopHref, skyltKopSynlig } from '@/utils/skyltKop';
import { EXEMPEL_BILD } from '@/utils/skyltUtkast';
import {
    LOGGSKYLT_HIT, LOGGSKYLT_LAYER_IDS, LOGGSKYLT_SYMBOL_HOJD, LOGGSKYLT_VERKSAMHET_KIND, type Loggskylt,
} from '@/utils/loggskyltar';
import { sattStorKarta } from './v2MapStallen';
import { skyltUndantagNu } from './v2MapPoiSignUndantag';
import { loggskyltFor, ritaLoggskyltCanvas, ritaSpelhusCanvas } from './v2MapLoggskyltar';
import { HUS_FARG_FORST, HUS_FARG_SKYLT, HUS_FARGER, HUS_PRIS_KR, husKopHref, loggskyltHojd, PROVHUS, SPELHUS, spelhusHojd, VARA_KNAPPAR, varuKvar, varuPris, type HusFarg, type Vara } from '@vadkul/kontrakt';

export interface PoiSignPopup {
    /** Ett tryck på kartan som inte tog en eventbricka. true = en skylt träffades. */
    handleClick(point: { x: number; y: number }): boolean;
    close(): void;
    remove(): void;
}

/**
 * Skylten som kortet visar. key = null för en egen nål (#462): den har ingen
 * platstyp, och typraden ("Restaurang") står tom.
 */
type SkyltInfo = Omit<PoiSignInfo, 'key'> & { key: PoiSignInfo['key'] | null };

/** Kaklens skylt, eller en egen nål ur loggskyltlagret. */
function skyltInfo(kind: unknown, name: unknown): SkyltInfo | null {
    const info = poiSignInfo(kind, name);
    if (info) return info;
    if (kind !== LOGGSKYLT_VERKSAMHET_KIND) return null;
    const namn = typeof name === 'string' ? name.trim() : '';
    return { key: null, type: '', name: namn || null };
}

interface Hit {
    info: SkyltInfo;
    lngLat: [number, number];
    /** Kaklens feature-id = OSM-objektet (kontraktets osmSkyltId). */
    featureId: unknown;
    /** Prenumerantens loggskylt (#332), när trycket träffade en sådan. */
    loggskylt?: Loggskylt;
}

// ── Bilder och länk i skyltkortet (#329, #335, del av #232) ─────────────────
// Josef 1-2/12: bilden vid trycket är gratis för alla skyltar; restaurangens
// logga först och en pil till fotot; länk till platsens sida för de som har
// en. Nattkedjan bygger rutfilerna för hela Sverige (#328, #335, #350); bara
// rutan där man trycker hämtas, först vid trycket, aldrig när kartan laddas.
// Bilderna hotlänkas och krediten (fotograf och licens, eller sajten) står
// under varje bild.
const hämtaJson = (väg: string): Promise<unknown> => fetch(väg)
    .then(res => (res.ok ? res.json() : null))
    .catch(() => null);
// Rutlistan först: en ruta som saknas efterfrågas aldrig (en saknad fil går
// till SSR-funktionen och kostar ett anrop).
let rutor: Promise<Set<string> | null> | null = null;
function laddaRutor(): Promise<Set<string> | null> {
    rutor ??= hämtaJson(SKYLTBILD_RUTOR_PATH).then(json => {
        if (!json) rutor = null; // provas igen vid nästa tryck
        return json ? lasSkyltbildRutor(json) : null;
    });
    return rutor;
}
const skyltbilder = new Map<string, Promise<unknown>>();
async function laddaSkyltbilder([lng, lat]: [number, number]): Promise<unknown> {
    const ruta = skyltbildRuta(lat, lng);
    const väg = skyltbildRutaPath(lat, lng);
    if (!ruta || !väg || !(await laddaRutor())?.has(ruta)) return null;
    let laddar = skyltbilder.get(väg);
    if (!laddar) {
        laddar = hämtaJson(väg)
            .then(fil => {
                // Ett misslyckat försök provas igen vid nästa tryck.
                if (!fil) skyltbilder.delete(väg);
                return fil;
            });
        skyltbilder.set(väg, laddar);
    }
    return laddar;
}

const PIL_V = '<svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"/></svg>';
const PIL_H = '<svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"/></svg>';
const UT = '<svg aria-hidden="true" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/></svg>';

function pilknapp(riktning: 'v' | 'h', onClick: () => void): HTMLButtonElement {
    const b = document.createElement('button');
    b.type = 'button';
    b.ariaLabel = riktning === 'v' ? 'Föregående bild' : 'Nästa bild';
    b.className = `absolute top-1/2 ${riktning === 'v' ? 'left-1' : 'right-1'} flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-slate-700 shadow hover:bg-white`;
    b.innerHTML = riktning === 'v' ? PIL_V : PIL_H;
    b.addEventListener('click', e => {
        e.preventDefault();
        e.stopPropagation();
        onClick();
    });
    return b;
}

/**
 * Bildrutan: loggan först (hel, på vit botten, mörk för en vit logga), fotot fyller rutan. Med fler
 * än en bild bläddrar pilarna. En bild som inte laddar tas bort; laddar
 * ingen blir kortet som förut.
 */
function galleri(post: SkyltPost): HTMLElement | null {
    const bilder: SkyltBild[] = [...post.bilder];
    if (bilder.length === 0) return null;
    const block = document.createElement('div');
    block.className = 'mb-1.5';
    let i = 0;
    const rita = () => {
        block.replaceChildren();
        if (bilder.length === 0) {
            block.remove();
            return;
        }
        i = (i + bilder.length) % bilder.length;
        const bild = bilder[i];
        const ruta = document.createElement('a');
        ruta.href = post.sajt ?? bild.kalla ?? bild.url;
        ruta.target = '_blank';
        ruta.rel = 'noopener noreferrer';
        ruta.className = 'relative mx-auto block h-[112px] w-[196px] max-w-full overflow-hidden rounded-lg '
            // En vit logga på genomskinlig botten (bild.ljus) försvinner på vitt.
            + (bild.typ === 'foto' ? 'bg-slate-100' : bild.ljus ? 'bg-slate-800' : 'border border-slate-100 bg-white');
        const img = document.createElement('img');
        img.src = bild.url;
        img.alt = '';
        img.decoding = 'async';
        // Ingen referer: en del sajter spärrar bilder som visas hos någon annan.
        img.referrerPolicy = 'no-referrer';
        img.className = bild.typ === 'logga' ? 'h-full w-full object-contain p-3' : 'h-full w-full object-cover';
        img.onerror = () => {
            bilder.splice(bilder.indexOf(bild), 1);
            rita();
        };
        ruta.appendChild(img);
        if (bilder.length > 1) {
            ruta.appendChild(pilknapp('v', () => { i--; rita(); }));
            ruta.appendChild(pilknapp('h', () => { i++; rita(); }));
        }
        block.appendChild(ruta);
        if (bild.kredit) {
            const rad = document.createElement(bild.kalla ? 'a' : 'div') as HTMLAnchorElement;
            if (bild.kalla) {
                rad.href = bild.kalla;
                rad.target = '_blank';
                rad.rel = 'noopener noreferrer';
            }
            rad.className = 'mt-0.5 block truncate text-[9px] text-slate-400 hover:text-slate-600';
            rad.textContent = bild.kredit.includes(':') ? bild.kredit : `Bild: ${bild.kredit}`;
            block.appendChild(rad);
        }
    };
    rita();
    return block;
}

function hemsidaknapp(sajt: string): HTMLAnchorElement {
    const link = document.createElement('a');
    link.href = sajt;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.title = 'Platsens egen sida';
    link.dataset.vidare = '1';
    link.className = 'inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-black uppercase tracking-wider text-slate-700 hover:bg-slate-50';
    link.innerHTML = UT;
    link.appendChild(document.createTextNode('Hemsida'));
    return link;
}

// ── Redigera (#491) ─────────────────────────────────────────────────────────
// Josef 30/12: "hur redigerar jag mina hus?" Bara ägaren ser knappen.
const arEgenSkylt = skapaEgenSkyltFraga(
    async () => {
        const { auth } = await import('@/lib/firebase');
        await auth.authStateReady();
        return auth.currentUser;
    },
    async id => (await import('@/services/skyltService')).hamtaSkyltStatus(id),
);

function redigeraknapp(skyltId: string): HTMLAnchorElement {
    const link = document.createElement('a');
    link.href = skyltHanteraHref(skyltId);
    link.className = 'inline-flex items-center gap-1 rounded-full bg-[#c98a0c] px-2.5 py-1 text-[11px] font-black uppercase tracking-wider hover:brightness-105';
    // MapLibres egen länkfärg i rutan vinner annars över klassen.
    link.style.color = '#ffffff';
    // Lucides penna.
    link.innerHTML = '<svg aria-hidden="true" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/></svg>';
    link.appendChild(document.createTextNode('Redigera'));
    return link;
}

/** Lägger knappen först i raden när functions svarat att skylten är ens egen. */
function visaRedigera(s: Loggskylt, knappar: HTMLElement) {
    void arEgenSkylt(s.skyltId).then(egen => {
        if (egen && knappar.isConnected) knappar.prepend(redigeraknapp(s.skyltId));
    });
}

// ── Fel på skylten? (#339) ──────────────────────────────────────────────────
// Josef 3/12: "kanske att vi ska ha en knapp för att anmäla. om något ser fel
// ut?" Anmälan går till Firestore (formen låst i kontraktet och reglerna),
// Josef väljer åtgärd och den hamnar i undantagslistan. En skylt anmäls en
// gång per besök. Går skrivningen inte erbjuds mejlet i stället.
const anmälda = new Set<string>();

function stoppaKartan(el: HTMLElement) {
    // Klick och tangenter i formuläret är formulärets, inte kartans.
    for (const typ of ['click', 'dblclick', 'keydown'] as const) el.addEventListener(typ, e => e.stopPropagation());
}

async function skickaAnmälan(doc: NonNullable<ReturnType<typeof skyltAnmalanDoc>>): Promise<void> {
    const [{ addDoc, collection, serverTimestamp }, { auth, db }] = await Promise.all([
        import('firebase/firestore'),
        import('@/lib/firebase'),
    ]);
    const uid = auth.currentUser?.uid;
    await addDoc(collection(db, SKYLT_ANMALAN_COLLECTION), {
        ...doc,
        ...(uid ? { uid } : {}),
        createdAt: serverTimestamp(),
    });
}

function anmälanMejl(info: SkyltInfo, featureId: unknown, orsak: string, text: string): string {
    const ämne = `Fel på skylten: ${info.name ?? info.type}`;
    const brödtext = `${orsak}${text ? `: ${text}` : ''}\n\n(skylt ${String(featureId)})`;
    return `mailto:hej@vadkul.se?subject=${encodeURIComponent(ämne)}&body=${encodeURIComponent(brödtext)}`;
}

function felPåSkylten(hit: Hit): HTMLElement {
    const block = document.createElement('div');
    block.className = 'mt-1.5';
    stoppaKartan(block);
    const nyckel = String(hit.featureId);
    const tack = () => {
        block.replaceChildren();
        const rad = document.createElement('div');
        rad.className = 'text-[11px] font-bold text-emerald-700';
        rad.textContent = 'Tack! Vi tittar på det.';
        block.appendChild(rad);
    };
    if (anmälda.has(nyckel)) {
        tack();
        return block;
    }
    const öppna = document.createElement('button');
    öppna.type = 'button';
    öppna.className = 'text-[10px] font-bold text-slate-400 underline-offset-2 hover:text-slate-600 hover:underline';
    öppna.textContent = 'Fel på skylten?';
    öppna.addEventListener('click', () => formulär());
    block.appendChild(öppna);

    function formulär() {
        block.replaceChildren();
        let vald: SkyltAnmalanOrsak | null = null;
        const rubrik = document.createElement('div');
        rubrik.className = 'mb-1 text-[11px] font-bold text-slate-700';
        rubrik.textContent = 'Vad är fel?';
        block.appendChild(rubrik);
        const val = document.createElement('div');
        val.className = 'flex flex-wrap justify-center gap-1';
        block.appendChild(val);
        const chips: HTMLButtonElement[] = [];
        const PÅ = 'border-sky-300 bg-sky-50 text-[#006AA7]';
        const AV = 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50';
        for (const [orsak, text] of Object.entries(SKYLT_ANMALAN_ORSAKER) as [SkyltAnmalanOrsak, string][]) {
            const chip = document.createElement('button');
            chip.type = 'button';
            chip.textContent = text;
            chip.setAttribute('aria-pressed', 'false');
            chip.className = `rounded-full border px-2 py-0.5 text-[10px] font-bold ${AV}`;
            chip.addEventListener('click', () => {
                vald = orsak;
                for (const c of chips) {
                    const på = c === chip;
                    c.setAttribute('aria-pressed', String(på));
                    c.className = `rounded-full border px-2 py-0.5 text-[10px] font-bold ${på ? PÅ : AV}`;
                }
                skicka.disabled = false;
            });
            chips.push(chip);
            val.appendChild(chip);
        }
        const fält = document.createElement('textarea');
        fält.rows = 2;
        fält.maxLength = SKYLT_ANMALAN_TEXT_MAX;
        fält.placeholder = 'Berätta gärna mer (valfritt)';
        fält.setAttribute('aria-label', 'Vad är fel? Valfri text');
        fält.className = 'mt-1.5 w-full resize-none rounded-md border border-slate-200 p-1.5 text-[11px] text-slate-800 focus:border-sky-300 focus:outline-none';
        block.appendChild(fält);
        const rad = document.createElement('div');
        rad.className = 'mt-1 flex items-center justify-center gap-2';
        block.appendChild(rad);
        const avbryt = document.createElement('button');
        avbryt.type = 'button';
        avbryt.className = 'text-[10px] font-bold text-slate-400 hover:text-slate-600';
        avbryt.textContent = 'Avbryt';
        avbryt.addEventListener('click', () => {
            block.replaceChildren(öppna);
        });
        const skicka = document.createElement('button');
        skicka.type = 'button';
        skicka.disabled = true;
        skicka.className = 'rounded-full border border-sky-200 bg-sky-50 px-2.5 py-1 text-[11px] font-black uppercase tracking-wider text-[#006AA7] hover:bg-sky-100 disabled:cursor-not-allowed disabled:opacity-40';
        skicka.textContent = 'Skicka';
        rad.append(avbryt, skicka);
        const fel = document.createElement('div');
        fel.className = 'mt-1 text-[10px] text-rose-700';
        skicka.addEventListener('click', () => {
            const doc = skyltAnmalanDoc({
                featureId: hit.featureId, orsak: vald, typ: hit.info.type, namn: hit.info.name,
                lat: hit.lngLat[1], lng: hit.lngLat[0], text: fält.value,
            });
            if (!doc) return;
            skicka.disabled = true;
            skicka.textContent = 'Skickar';
            skickaAnmälan(doc).then(() => {
                anmälda.add(nyckel);
                tack();
            }, () => {
                skicka.disabled = false;
                skicka.textContent = 'Skicka';
                fel.replaceChildren();
                fel.appendChild(document.createTextNode('Det gick inte att skicka. '));
                const mejl = document.createElement('a');
                mejl.href = anmälanMejl(hit.info, hit.featureId, SKYLT_ANMALAN_ORSAKER[doc.orsak], doc.text ?? '');
                mejl.className = 'underline';
                mejl.textContent = 'Mejla oss i stället';
                fel.appendChild(mejl);
                if (!fel.isConnected) block.appendChild(fel);
            });
        });
        fält.focus({ preventScroll: true });
    }
    return block;
}

// ── Ditt ställe? (#330, del av #232) ────────────────────────────────────────
// Restauranger och kaféer kan teckna skylten med sin logga, 99 kr/månad, på
// (andra verksamheter sätter en egen nål, #462)
// köpsidan /skylt. Bara på webben (apparna kräver Apples och Googles egna
// köp) och bakom spärren SKYLT_KOP_OPPET (utils/skyltKop) tills köpet är
// öppet; i dev-läget syns knappen ändå.
function dittStälle(hit: Hit): HTMLElement | null {
    if (!skyltKopSynlig() || !hit.info.key) return null;
    const href = skyltKopHref({
        featureId: hit.featureId, typ: hit.info.key, namn: hit.info.name,
        lat: hit.lngLat[1], lng: hit.lngLat[0],
    });
    if (!href) return null;
    const rad = document.createElement('div');
    rad.className = 'mt-1.5';
    const link = document.createElement('a');
    link.href = href;
    link.title = 'Teckna skylten med din logga';
    // Pitch-rutans mörka guld (#434): det betalda har samma färg överallt.
    link.className = 'inline-flex items-center gap-1 rounded-full bg-[#071629] px-2.5 py-1 text-[11px] font-black text-[#f5c542] ring-1 ring-inset ring-[#f0b429]/50 hover:bg-[#0d2340]';
    link.textContent = 'Ditt ställe? Syns med din logga';
    rad.appendChild(link);
    return rad;
}

function findSign(
    map: maplibregl.Map,
    point: { x: number; y: number },
    skyltlager: readonly string[] = POI_SIGN_LAYER_IDS,
    yta: { halfWidth: number; above: number; below: number } = POI_SIGN_HIT,
): Hit | null {
    const layers = skyltlager.filter(id => map.getLayer(id));
    if (layers.length === 0) return null;
    let features: maplibregl.MapGeoJSONFeature[] = [];
    try {
        features = map.queryRenderedFeatures(
            [
                [point.x - yta.halfWidth, point.y - yta.below],
                [point.x + yta.halfWidth, point.y + yta.above],
            ],
            { layers },
        );
    } catch {
        return null;
    }
    const hits: Hit[] = [];
    const feet: { x: number; y: number }[] = [];
    for (const f of features) {
        if (f.geometry.type !== 'Point') continue;
        const info = skyltInfo(f.properties?.kind, f.properties?.name);
        if (!info) continue;
        const lngLat = f.geometry.coordinates as [number, number];
        const p = map.project(lngLat);
        hits.push({ info, lngLat, featureId: f.id });
        feet.push({ x: p.x, y: p.y });
    }
    const index = pickPoiSignHit(feet, point, yta);
    return index == null ? null : hits[index];
}

/**
 * Prenumerantens loggskylt under trycket (#332). Den ligger överst bland
 * skyltarna och är större, så den frågas först och med sin egen tryckyta.
 */
/** Hur högt över platsen kortet står: över huset, den fria bilden (#504) eller skylten. */
const korthöjd = loggskyltHojd;

function findLoggskylt(map: maplibregl.Map, point: { x: number; y: number }): Hit | null {
    // Huset med matsymbolen (#508) är högst: bara den får den höga tryckytan.
    const hög = findSign(map, point, [...LOGGSKYLT_LAYER_IDS], { ...LOGGSKYLT_HIT, above: spelhusHojd(true) });
    const högt = hög && loggskyltFor(hög.featureId);
    const träff = högt && korthöjd(högt) > LOGGSKYLT_HIT.above ? hög : findSign(map, point, [...LOGGSKYLT_LAYER_IDS], LOGGSKYLT_HIT);
    const loggskylt = träff ? loggskyltFor(träff.featureId) : null;
    if (!träff || !loggskylt) return null;
    // Stället håller skylten rätt (#332): dess eget namn och position.
    return {
        ...träff,
        info: { ...träff.info, name: loggskylt.namn },
        lngLat: [loggskylt.lng, loggskylt.lat],
        loggskylt,
    };
}

// ── Loggskyltens kort (#332) ────────────────────────────────────────────────
// Märkt som annons (marknadsföringslagen): stället har betalat för skylten.
// Loggan går först i bläddringen, sedan gratisnivåns foton ur skyltbildfilen;
// ställets egen hemsida och adress gäller före OpenStreetMaps.
function annonsmärke(): HTMLElement {
    const m = document.createElement('div');
    m.className = 'mb-1 flex justify-center';
    const t = document.createElement('span');
    t.className = 'rounded border border-slate-200 px-1 text-[9px] font-bold uppercase tracking-wider text-slate-400';
    t.textContent = 'Annons';
    t.title = 'Skylten med logga är betald';
    m.appendChild(t);
    return m;
}

// ── Spelhusets kort (#488, #489) ────────────────────────────────────────────
// Josef 30/12: "man ser ett erbjudande. sen kanske man kan byta slide för att
// se mer. att man kan köpa eller göra en tjänst." Ett kort som i spelet: ett
// färgat band med namnet och ETT erbjudande i taget. Knappen öppnar företagets
// egen sida; köpet eller bokningen sker alltid där.
/** Så långt fingret ska dras för att byta erbjudande. */
const SVEP_PX = 36;

/**
 * Filmen i ett erbjudande (#501): utan ljud, i slinga, med en knapp som pausar.
 * Med reducerad rörelse står den still tills man trycker. Hämtas först när
 * erbjudandet visas. Går den inte att spela visas bilden.
 */
function filmruta(src: string, still: string | undefined, vidFel: () => void): HTMLElement {
    const hölje = document.createElement('div');
    hölje.className = 'relative h-full w-full';
    const film = document.createElement('video');
    film.className = 'h-full w-full object-cover';
    film.muted = true;
    film.loop = true;
    film.playsInline = true;
    film.preload = 'metadata';
    if (still) film.poster = still;
    film.onerror = vidFel;
    film.src = src;
    const knapp = document.createElement('button');
    knapp.type = 'button';
    knapp.className = 'absolute bottom-1.5 right-1.5 flex h-8 w-8 items-center justify-center rounded-full bg-slate-900/75 text-white';
    const märk = () => {
        knapp.ariaLabel = film.paused ? 'Spela filmen' : 'Pausa filmen';
        knapp.innerHTML = `<svg aria-hidden="true" width="12" height="12" viewBox="0 0 12 12" fill="currentColor">${film.paused ? '<path d="M3 1l8 5-8 5z"/>' : '<path d="M2 1h3v10H2zM7 1h3v10H7z"/>'}</svg>`;
    };
    film.onplay = film.onpause = märk;
    // Nekar webbläsaren uppspelningen (strömsparläge) står stillbilden kvar med knappen.
    const spela = () => { film.play().catch(märk); };
    knapp.addEventListener('click', () => { if (film.paused) spela(); else film.pause(); });
    märk();
    hölje.append(film, knapp);
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) spela();
    return hölje;
}

/** Förhandsvisningen (#520) ritar om kortet medan man skriver: den står kvar på samma erbjudande. */
interface Kortlage { start: number; onByt: (i: number) => void }

function erbjudandekort(s: Loggskylt, varor: readonly Vara[], farg: HusFarg, exempel: boolean, lage?: Kortlage): HTMLElement {
    const f = HUS_FARGER[farg];
    const el = document.createElement('div');
    el.className = 'text-center leading-tight';
    stoppaKartan(el);
    const band = document.createElement('div');
    band.className = 'rounded-[7px] px-2 py-1.5 text-white';
    band.style.backgroundColor = f.tak;
    const märke = document.createElement('div');
    märke.className = 'text-[9px] font-bold uppercase tracking-wider opacity-90';
    märke.textContent = exempel ? 'Exempel' : 'Annons';
    const namn = document.createElement('div');
    namn.className = 'text-sm font-black';
    namn.textContent = s.namn;
    band.append(märke, namn);
    const slide = document.createElement('div');
    slide.className = 'touch-pan-y select-none';
    slide.setAttribute('aria-live', 'polite');
    el.append(band, slide);

    let i = Math.min(lage?.start ?? 0, varor.length - 1);
    const rita = (riktning: number) => {
        lage?.onByt(i);
        const v = varor[i];
        slide.replaceChildren();
        const yta = document.createElement('div');
        if (riktning && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
            yta.animate(
                [{ transform: `translateX(${riktning * 32}px)`, opacity: 0 }, { transform: 'none', opacity: 1 }],
                { duration: 180, easing: 'ease-out' },
            );
        }
        const ruta = document.createElement('div');
        ruta.className = 'mt-1.5 flex h-[118px] w-full items-center justify-center overflow-hidden rounded-[7px] text-5xl font-black text-white';
        const bokstav = () => {
            ruta.replaceChildren(document.createTextNode((v.namn[0] ?? '').toUpperCase()));
            ruta.style.backgroundColor = f.tak;
        };
        const visaBild = () => {
            if (!v.bild) return bokstav();
            const img = document.createElement('img');
            img.src = v.bild;
            img.alt = '';
            img.draggable = false;
            img.decoding = 'async';
            img.className = 'h-full w-full object-cover';
            img.onerror = bokstav;
            ruta.replaceChildren(img);
        };
        if (v.film) {
            ruta.classList.replace('h-[118px]', 'h-[180px]');
            ruta.appendChild(filmruta(v.film, v.bild, visaBild));
        } else {
            visaBild();
        }
        const titel = document.createElement('div');
        titel.className = 'mt-2 px-1 text-[15px] font-black leading-snug text-slate-900';
        titel.textContent = v.namn;
        yta.append(ruta, titel);
        if (v.text) {
            const t = document.createElement('div');
            t.className = 'px-1 text-[11px] font-medium text-slate-600';
            t.textContent = v.text;
            yta.appendChild(t);
        }
        const pris = varuPris(v);
        if (pris) {
            const p = document.createElement('div');
            p.className = 'mt-1 text-xl font-black text-slate-900';
            p.textContent = pris;
            yta.appendChild(p);
        }
        const kvar = varuKvar(v);
        const slut = v.kvar === 0;
        if (kvar) {
            const k = document.createElement('div');
            k.className = `mt-1 text-[12px] font-black ${slut ? 'text-slate-500' : 'text-rose-700'}`;
            k.textContent = kvar;
            yta.appendChild(k);
        }
        const text = VARA_KNAPPAR[v.knapp ?? 'kop'];
        const klass = 'mt-1.5 flex w-full items-center justify-center rounded-full px-3 py-2 text-[13px] font-black text-white hover:brightness-110';
        const mål = v.lank ?? s.sajt;
        // Slut: ingen knapp till något som inte går att köpa.
        if (slut) {
            if (v.bild || v.film) ruta.classList.add('opacity-60');
        } else if (exempel) {
            const b = document.createElement('button');
            b.type = 'button';
            b.className = klass;
            b.style.backgroundColor = f.tak;
            b.textContent = text;
            b.addEventListener('click', () => { b.textContent = 'Här öppnas företagets sida'; });
            yta.appendChild(b);
        } else if (mål) {
            const a = document.createElement('a');
            a.href = mål;
            a.dataset.vidare = '1';
            a.target = '_blank';
            // sponsored: betalda länkar ska märkas för sökmotorerna.
            a.rel = 'noopener noreferrer sponsored';
            a.className = klass;
            a.style.backgroundColor = f.tak;
            // MapLibres egen länkfärg i rutan vinner annars över klassen.
            a.style.color = '#ffffff';
            a.textContent = text;
            yta.appendChild(a);
        }
        slide.appendChild(yta);
        prickar?.replaceChildren(...varor.map((_, n) => {
            const d = document.createElement('span');
            d.className = `h-1.5 w-1.5 rounded-full ${n === i ? 'bg-slate-900' : 'bg-slate-300'}`;
            return d;
        }));
        if (prickar) prickar.setAttribute('aria-label', `Erbjudande ${i + 1} av ${varor.length}`);
    };
    let prickar: HTMLElement | null = null;
    if (varor.length > 1) {
        const byt = (steg: number) => {
            i = (i + steg + varor.length) % varor.length;
            rita(steg);
        };
        const pil = (steg: number) => {
            const b = document.createElement('button');
            b.type = 'button';
            b.ariaLabel = steg < 0 ? 'Förra erbjudandet' : 'Nästa erbjudande';
            b.className = 'flex h-8 w-10 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-700 hover:bg-slate-50';
            b.innerHTML = steg < 0 ? PIL_V : PIL_H;
            b.addEventListener('click', () => byt(steg));
            return b;
        };
        prickar = document.createElement('div');
        prickar.className = 'flex items-center gap-1.5';
        prickar.setAttribute('role', 'img');
        const rad = document.createElement('div');
        rad.className = 'mt-2 flex items-center justify-between';
        rad.append(pil(-1), prickar, pil(1));
        el.appendChild(rad);
        // Svep i sidled. Ett svep som börjar på knappen ska inte också trycka på den.
        let x0: number | null = null;
        let svept = false;
        slide.addEventListener('pointerdown', e => { x0 = e.clientX; svept = false; });
        slide.addEventListener('pointerup', e => {
            const dx = x0 === null ? 0 : e.clientX - x0;
            x0 = null;
            if (Math.abs(dx) < SVEP_PX) return;
            svept = true;
            byt(dx < 0 ? 1 : -1);
        });
        slide.addEventListener('pointercancel', () => { x0 = null; });
        slide.addEventListener('dragstart', e => e.preventDefault());
        slide.addEventListener('click', e => {
            if (!svept) return;
            svept = false;
            e.preventDefault();
            e.stopPropagation();
        }, true);
    }
    rita(0);
    if (exempel) {
        // Provhuset säljer sig självt (#490).
        const a = document.createElement('a');
        a.href = husKopHref();
        a.dataset.vidare = '1';
        a.className = 'mt-2 block text-[12px] font-black underline underline-offset-2';
        a.style.color = '#8a5a0b';
        a.textContent = 'Skaffa en egen plats från 100 kr';
        el.appendChild(a);
    }
    return el;
}

function loggskyltPost(s: Loggskylt, foton: readonly SkyltBild[]): SkyltPost {
    const bilder: SkyltBild[] = s.logga ? [{ url: s.logga, typ: 'logga', ...(s.loggaLjus ? { ljus: true } : {}) }] : [];
    bilder.push(...foton);
    return s.sajt ? { bilder, sajt: s.sajt } : { bilder };
}

function content(info: SkyltInfo, lngLat: [number, number]): { el: HTMLElement; knappar: HTMLElement } {
    const el = document.createElement('div');
    el.className = 'text-center leading-tight';
    // En egen nål (#462) har ingen typrad: bara namnet.
    if (info.type) {
        const type = document.createElement('div');
        type.className = info.name
            ? 'text-[10px] font-bold uppercase tracking-wider text-slate-500'
            : 'text-sm font-bold text-slate-900';
        type.textContent = info.type;
        el.appendChild(type);
    }
    if (info.name) {
        const name = document.createElement('div');
        name.className = 'text-sm font-bold text-slate-900';
        name.textContent = info.name;
        el.appendChild(name);
    }
    // Vägbeskrivning dit i kartappen (#306). Skyltarna står på OSM-platsens
    // egen punkt, så positionen är alltid exakt. Macen får platskortet med
    // skyltens namn på nålen (#336).
    // Knappraden: Hitta hit, och Hemsida när filen har en länk (#335).
    const knappar = document.createElement('div');
    knappar.className = 'mt-1.5 flex flex-wrap items-center justify-center gap-1.5';
    el.appendChild(knappar);
    const href = directionsHref({ lat: lngLat[1], lng: lngLat[0], name: info.name });
    if (href) {
        const link = document.createElement('a');
        link.href = href;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        link.title = 'Vägbeskrivning i kartappen';
        link.className = 'inline-flex items-center gap-1 rounded-full border border-sky-200 bg-sky-50 px-2.5 py-1 text-[11px] font-black uppercase tracking-wider text-[#006AA7] hover:bg-sky-100';
        // Lucides Navigation-pil, samma ikon som eventkortets Hitta hit.
        link.innerHTML = '<svg aria-hidden="true" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polygon points="3 11 22 2 13 21 11 13 3 11"/></svg>';
        link.appendChild(document.createTextNode('Hitta hit'));
        knappar.appendChild(link);
    }
    return { el, knappar };
}

/** Hus och skyltar visar erbjudandena likadant (#500). */
function huskortInnehall(s: Loggskylt, varor: readonly Vara[], info: SkyltInfo, lngLat: [number, number], lage?: Kortlage) {
    const el = erbjudandekort(s, varor, s.hyrtHus?.farg ?? HUS_FARG_SKYLT, s.skyltId === PROVHUS.skyltId, lage);
    const { knappar } = content(info, lngLat);
    if (s.sajt) knappar.appendChild(hemsidaknapp(s.sajt));
    el.appendChild(knappar);
    return { el, knappar };
}

/** Kortet för en skylt utan erbjudanden, med loggan överst. */
function skyltkortInnehall(s: Loggskylt, info: SkyltInfo, lngLat: [number, number]) {
    const { el, knappar } = content(info, lngLat);
    el.prepend(annonsmärke());
    if (s.adress) {
        const adress = document.createElement('div');
        adress.className = 'text-[11px] font-medium text-slate-500';
        adress.textContent = s.adress;
        // Under namnet, före knapparna.
        el.insertBefore(adress, knappar);
    }
    const bildblock = galleri(loggskyltPost(s, []));
    if (bildblock) el.insertBefore(bildblock, el.children[1] ?? null);
    if (s.sajt) knappar.appendChild(hemsidaknapp(s.sajt));
    return { el, knappar, bildblock };
}

/**
 * Kortet före köpet och före Spara (#520), Josef 30/12: "om man klickar på sitt
 * hus på kartan så kan det ju öppnas precis som det ska göra efter man
 * publicerat". Samma innehåll som kartans kort, utan statistik och ägarknappar.
 */
export function forhandskort(s: Loggskylt, lage: Kortlage): HTMLElement {
    const kind = { restaurang: 'restaurant', kafe: 'cafe', verksamhet: LOGGSKYLT_VERKSAMHET_KIND }[s.typ];
    const info = skyltInfo(kind, s.namn) ?? { key: null, type: '', name: s.namn };
    const lngLat: [number, number] = [s.lng, s.lat];
    return s.varor?.length ? huskortInnehall(s, s.varor, info, lngLat, lage).el : skyltkortInnehall(s, info, lngLat).el;
}

export function createPoiSignPopup(map: maplibregl.Map): PoiSignPopup {
    sattStorKarta(map);
    let popup: maplibregl.Popup | null = null;
    const close = () => {
        popup?.remove();
        popup = null;
    };
    const visa = (hit: Hit, el: HTMLElement, offset: number) => new maplibregl.Popup({
        closeButton: false,
        // Vi stänger själva: nästa kartklick går genom handleClick.
        closeOnClick: false,
        anchor: 'bottom',
        offset,
        maxWidth: '220px',
        className: 'vadkul-skylt-popup',
    })
        .setLngLat(hit.lngLat)
        .setDOMContent(el)
        .addTo(map);
    // Vår egen skylt "Vill du synas på kartan?" (#465). Sedan #508 säger den vad
    // man kan bygga och vad det kostar, inte att man ska ta just den platsen.
    const husskyltKort = (hit: Hit): maplibregl.Popup => {
        const el = document.createElement('div');
        el.className = 'text-center leading-tight';
        const rutor = document.createElement('div');
        rutor.className = 'flex items-end justify-around gap-1 rounded-xl bg-[#93c46c] px-2 pb-2 pt-2.5';
        rutor.setAttribute('aria-hidden', 'true');
        const visaRitad = (cv: HTMLCanvasElement | null) => {
            if (!cv) return;
            cv.style.height = `${Math.round(cv.height / 3 * 0.72)}px`;
            cv.style.width = 'auto';
            rutor.appendChild(cv);
        };
        visaRitad(ritaSpelhusCanvas(HUS_FARG_FORST, null, 3));
        visaRitad(ritaLoggskyltCanvas({ typ: 'kafe', namn: 'Ditt kafé' }, null, 3));
        const moln = document.createElement('img');
        moln.src = EXEMPEL_BILD;
        moln.alt = '';
        moln.className = 'mb-0.5 h-auto w-[50px]';
        rutor.appendChild(moln);
        // Den inloggade ser sin egen profilbild i stället (Josef 30/12).
        void import('@/lib/firebase').then(({ auth }) => {
            const foto = auth.currentUser && !auth.currentUser.isAnonymous ? auth.currentUser.photoURL : null;
            if (!foto) return;
            const bild = new Image();
            bild.alt = '';
            bild.referrerPolicy = 'no-referrer';
            bild.className = 'mb-0.5 h-[50px] w-[50px] rounded-lg object-cover';
            bild.onload = () => moln.replaceWith(bild);
            bild.src = foto;
        }).catch(() => { /* molnet står kvar */ });
        const titel = document.createElement('div');
        titel.className = 'mt-2.5 text-[15px] font-black text-slate-900';
        titel.textContent = 'Syns på kartan du också';
        const rad = document.createElement('div');
        rad.className = 'mt-1 text-xs font-medium leading-snug text-slate-600';
        rad.textContent = 'Bygg ett eget hus, en skylt eller använd din egen bild. Visa erbjudanden som leder till din sida.';
        const pris = document.createElement('div');
        pris.className = 'mt-1.5 text-xs font-black text-slate-900';
        pris.textContent = `Från ${HUS_PRIS_KR.gatan} kr i månaden. Inget förnyas.`;
        const köp = document.createElement('a');
        köp.href = SKYLT_KOP_SIDA;
        köp.dataset.vidare = '1';
        köp.className = 'mt-2.5 flex items-center justify-center rounded-full bg-[#006AA7] px-4 py-2.5 text-[13px] font-black hover:bg-[#00588a]';
        // MapLibres egen länkfärg i rutan vinner annars över klassen.
        köp.style.color = '#ffffff';
        köp.textContent = 'Bygg din plats';
        el.append(rutor, titel, rad, pris, köp);
        return visa(hit, el, LOGGSKYLT_HIT.above - LOGGSKYLT_SYMBOL_HOJD);
    };
    // Spelhusets kort är högre än de andra: MapLibre får lägga det under eller
    // bredvid huset när det inte ryms ovanför.
    const huskort = (hit: Hit, varor: readonly Vara[]): maplibregl.Popup => {
        const s = hit.loggskylt!;
        const { el, knappar } = huskortInnehall(s, varor, hit.info, hit.lngLat);
        if (s.skyltId !== PROVHUS.skyltId) visaRedigera(s, knappar);
        const höjd = korthöjd(s);
        const [över, sida, mitt] = [-höjd, SPELHUS.bredd / 2, -höjd / 2];
        return new maplibregl.Popup({
            closeButton: false,
            closeOnClick: false,
            offset: {
                center: [0, 0], bottom: [0, över], 'bottom-left': [0, över], 'bottom-right': [0, över],
                top: [0, 6], 'top-left': [0, 6], 'top-right': [0, 6], left: [sida, mitt], right: [-sida, mitt],
            },
            maxWidth: '252px',
            className: 'vadkul-skylt-popup vadkul-huskort',
        })
            .setLngLat(hit.lngLat)
            .setDOMContent(el)
            .addTo(map);
    };
    const loggskyltKort = (hit: Hit): maplibregl.Popup => {
        const s = hit.loggskylt!;
        if (s.hus) return husskyltKort(hit);
        if (s.varor?.length) return huskort(hit, s.varor);
        const { el, knappar, bildblock: första } = skyltkortInnehall(s, hit.info, hit.lngLat);
        let bildblock = första;
        // Fel på skylten? gäller kartans märken; en egen nål sköter ägaren.
        if (hit.info.key) el.appendChild(felPåSkylten(hit));
        // Utan symbolen överst (#462) står kortet lägre.
        visaRedigera(s, knappar);
        const öppen = visa(hit, el, korthöjd(s));
        // Gratisnivåns bilder och hemsida (#329) följer med. Har stället en
        // egen godkänd logga ersätter den loggan ur skyltbildfilen, och en
        // egen hemsida går före OpenStreetMaps.
        void laddaSkyltbilder([hit.lngLat[0], hit.lngLat[1]]).then(fil => {
            const post = skyltPostFor(fil, hit.featureId);
            if (!post || popup !== öppen) return;
            const foton = s.logga ? post.bilder.filter(b => b.typ === 'foto') : post.bilder;
            if (foton.length > 0) {
                const nytt = galleri(loggskyltPost(s, foton));
                if (nytt) {
                    if (bildblock) bildblock.replaceWith(nytt);
                    else el.insertBefore(nytt, el.children[1] ?? null);
                    bildblock = nytt;
                }
            }
            if (!s.sajt && post.sajt) knappar.appendChild(hemsidaknapp(post.sajt));
        });
        return öppen;
    };
    return {
        handleClick(point) {
            const logga = findLoggskylt(map, point);
            if (logga) {
                close();
                popup = loggskyltKort(logga);
                // Statistiken (#502): kortet öppnades, och knappen vidare trycktes.
                const id = logga.loggskylt!.skyltId;
                raknaSkylt(id, 'oppnad');
                popup.getElement()?.addEventListener('click', e => {
                    if ((e.target as Element | null)?.closest?.('a[data-vidare]')) raknaSkylt(id, 'vidare');
                });
                return true;
            }
            const träff = findSign(map, point);
            close();
            if (!träff) return false;
            // Undantagen (#339): ett nytt namn gäller kortet också. En dold
            // skylt ritas inte och kan därför inte träffas.
            const undantag = skyltUndantagFor(skyltUndantagNu(), träff.featureId);
            if (undantag?.dold) return false;
            const hit: Hit = undantag?.namn ? { ...träff, info: { ...träff.info, name: undantag.namn } } : träff;
            const { el, knappar } = content(hit.info, hit.lngLat);
            const ditt = dittStälle(hit);
            if (ditt) el.appendChild(ditt);
            // Fel på skylten? bara när id:t pekar ut OSM-objektet.
            if (osmFranSkyltId(hit.featureId)) el.appendChild(felPåSkylten(hit));
            const öppen = visa(hit, el, POI_SIGN_HIT.above);
            popup = öppen;
            if (hit.featureId != null) {
                void laddaSkyltbilder(hit.lngLat).then(fil => {
                    const post = skyltPostMedUndantag(skyltPostFor(fil, hit.featureId), undantag);
                    // Kortet kan ha stängts eller bytts medan filen laddade.
                    if (!post || popup !== öppen) return;
                    const bilder = galleri(post);
                    if (bilder) el.prepend(bilder);
                    if (post.sajt) knappar.appendChild(hemsidaknapp(post.sajt));
                });
            }
            return true;
        },
        close,
        remove: close,
    };
}
