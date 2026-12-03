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
    POI_SIGN_HIT, POI_SIGN_LAYER_IDS, pickPoiSignHit, poiSignInfo,
    SKYLTBILD_DATA_PATH, skyltPostFor, type PoiSignInfo, type SkyltBild, type SkyltPost,
} from '@/utils/mapPoiSigns';
import { directionsHref } from '@/utils/directions';

export interface PoiSignPopup {
    /** Ett tryck på kartan som inte tog en eventbricka. true = en skylt träffades. */
    handleClick(point: { x: number; y: number }): boolean;
    close(): void;
    remove(): void;
}

interface Hit {
    info: PoiSignInfo;
    lngLat: [number, number];
    /** Kaklens feature-id = OSM-objektet (kontraktets osmSkyltId). */
    featureId: unknown;
}

// ── Bilder och länk i skyltkortet (#329, #335, del av #232) ─────────────────
// Josef 1-2/12: bilden vid trycket är gratis för alla skyltar; restaurangens
// logga först och en pil till fotot; länk till platsens sida för de som har
// en. Nattkedjan bygger filen (#328, #335); den hämtas först vid första
// trycket på en skylt, aldrig när kartan laddas. Bilderna hotlänkas och
// krediten (fotograf och licens, eller sajten) står under varje bild.
let skyltbilder: Promise<unknown> | null = null;
function laddaSkyltbilder(): Promise<unknown> {
    skyltbilder ??= fetch(SKYLTBILD_DATA_PATH)
        .then(res => (res.ok ? res.json() : null))
        .catch(() => null)
        .then(fil => {
            // Ett misslyckat försök provas igen vid nästa tryck.
            if (!fil) skyltbilder = null;
            return fil;
        });
    return skyltbilder;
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
    link.className = 'inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-black uppercase tracking-wider text-slate-700 hover:bg-slate-50';
    link.innerHTML = UT;
    link.appendChild(document.createTextNode('Hemsida'));
    return link;
}

function findSign(map: maplibregl.Map, point: { x: number; y: number }): Hit | null {
    const layers = POI_SIGN_LAYER_IDS.filter(id => map.getLayer(id));
    if (layers.length === 0) return null;
    let features: maplibregl.MapGeoJSONFeature[] = [];
    try {
        features = map.queryRenderedFeatures(
            [
                [point.x - POI_SIGN_HIT.halfWidth, point.y - POI_SIGN_HIT.below],
                [point.x + POI_SIGN_HIT.halfWidth, point.y + POI_SIGN_HIT.above],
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
        const info = poiSignInfo(f.properties?.kind, f.properties?.name);
        if (!info) continue;
        const lngLat = f.geometry.coordinates as [number, number];
        const p = map.project(lngLat);
        hits.push({ info, lngLat, featureId: f.id });
        feet.push({ x: p.x, y: p.y });
    }
    const index = pickPoiSignHit(feet, point);
    return index == null ? null : hits[index];
}

function content(info: PoiSignInfo, lngLat: [number, number]): { el: HTMLElement; knappar: HTMLElement } {
    const el = document.createElement('div');
    el.className = 'text-center leading-tight';
    const type = document.createElement('div');
    type.className = info.name
        ? 'text-[10px] font-bold uppercase tracking-wider text-slate-500'
        : 'text-sm font-bold text-slate-900';
    type.textContent = info.type;
    el.appendChild(type);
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

export function createPoiSignPopup(map: maplibregl.Map): PoiSignPopup {
    let popup: maplibregl.Popup | null = null;
    const close = () => {
        popup?.remove();
        popup = null;
    };
    return {
        handleClick(point) {
            const hit = findSign(map, point);
            close();
            if (!hit) return false;
            const { el, knappar } = content(hit.info, hit.lngLat);
            const öppen = new maplibregl.Popup({
                closeButton: false,
                // Vi stänger själva: nästa kartklick går genom handleClick.
                closeOnClick: false,
                anchor: 'bottom',
                offset: POI_SIGN_HIT.above,
                maxWidth: '220px',
                className: 'vadkul-skylt-popup',
            })
                .setLngLat(hit.lngLat)
                .setDOMContent(el)
                .addTo(map);
            popup = öppen;
            if (hit.featureId != null) {
                void laddaSkyltbilder().then(fil => {
                    const post = skyltPostFor(fil, hit.featureId);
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
