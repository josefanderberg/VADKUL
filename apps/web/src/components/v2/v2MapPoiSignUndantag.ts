/**
 * Undantagen för kartans skyltar (#339): dölj en skylt, byt namn, och i
 * skyltkortet inga bilder eller ingen länk. Listan är
 * public/skylt-undantag.json, logiken i kontraktet (skyltUndantag.ts).
 *
 * Filen hämtas en gång när kartan laddas (den är liten och cachas en timme).
 * Stilen byggs utan undantagen: de läggs på skyltlagren när filen kommit och
 * igen efter varje stilbyte ('style.load' fyrar efter varje setStyle, som
 * bygger om lagren från grunden). Att lägga dem två gånger på samma stil ger
 * samma urval och namn, så ordningen mellan filen och stilen spelar ingen roll.
 */
import type * as maplibregl from 'maplibre-gl';
import {
    lasSkyltUndantag, POI_SIGN_LAYER_IDS, poiSignUndantagUttryck, SKYLT_UNDANTAG_PATH, type SkyltUndantagLista,
} from '@/utils/mapPoiSigns';

let lista: SkyltUndantagLista = {};
let laddning: Promise<SkyltUndantagLista> | null = null;

/** Listan som den är nu (tom tills filen kommit). Skyltkortet läser den vid trycket. */
export function skyltUndantagNu(): SkyltUndantagLista {
    return lista;
}

function laddaSkyltUndantag(): Promise<SkyltUndantagLista> {
    laddning ??= fetch(SKYLT_UNDANTAG_PATH)
        .then(res => (res.ok ? res.json() : null))
        .catch(() => null)
        .then(fil => {
            if (fil === null) laddning = null; // provas igen vid nästa karta
            lista = lasSkyltUndantag(fil);
            return lista;
        });
    return laddning;
}

function läggPå(map: maplibregl.Map, undantag: SkyltUndantagLista) {
    if (Object.keys(undantag).length === 0) return;
    for (const id of POI_SIGN_LAYER_IDS) {
        try {
            if (!map.getLayer(id)) continue;
            const ut = poiSignUndantagUttryck(
                { filter: map.getFilter(id) ?? undefined, textField: map.getLayoutProperty(id, 'text-field') },
                undantag,
            );
            if (ut.filter !== undefined) map.setFilter(id, ut.filter as maplibregl.FilterSpecification);
            if (ut.textField !== undefined) {
                map.setLayoutProperty(id, 'text-field', ut.textField as maplibregl.DataDrivenPropertyValueSpecification<string>);
            }
        } catch {
            // Ett undantag får aldrig fälla kartan: skylten ritas då som förut.
        }
    }
}

/** Koppla undantagen till kartan. Returnerar städningen. */
export function attachPoiSignUndantag(map: maplibregl.Map): () => void {
    let aktiv = true;
    const vidStil = () => läggPå(map, lista);
    map.on('style.load', vidStil);
    void laddaSkyltUndantag().then(undantag => {
        if (aktiv) läggPå(map, undantag);
    });
    return () => {
        aktiv = false;
        map.off('style.load', vidStil);
    };
}
