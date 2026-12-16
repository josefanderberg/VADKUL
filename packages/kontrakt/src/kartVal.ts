/**
 * KARTVALET I PROFILEN (#459, Josef 16/12 2026: "kan du göra så man har
 * alternativ för vilka skyltar som man visar, och om man vill ha väder och
 * moln. så man kan bestämma det själv i profilen."): var och en väljer vad
 * kartan visar.
 *
 * - Skyltarna: en brytare per skylttyp (POI_SIGNS, alla 14). Prenumeranternas
 *   loggskyltar (#332) följer restaurang- och kafévalet - de är samma sorts
 *   ställe, och en avslagen typ ska vara borta helt.
 * - Vädret: snö, regn och sol över kartan, snö på marken och molnens tjocklek
 *   efter vädret. Plattans temperatur och väderikon står kvar: den är
 *   information, inte en effekt över kartan.
 * - Molnen: molnlagret över kartan. Molnhålet som tänder de närmaste eventen
 *   där man klickar (#309) gäller fortfarande - det är brickorna, inte molnen.
 *
 * Allt är PÅ från början. Valet sparas på enheten (KARTVAL_LAGRING i
 * webbens localStorage, appens egen nyckel i lib/lagring) och för inloggade i
 * users.kartval (KARTVAL_FALT), som vinner över enheten som startstaden gör.
 *
 * DELAS AV WEBBEN OCH APPEN. Ren modul: inget kartbibliotek importeras.
 */
import { POI_SIGN_KEYS, POI_SIGNS, type PoiSignKey } from './poiSigns';

export interface KartVal {
    /** Skylttyperna man slagit av, i POI_SIGNS-ordning. Tom = alla syns. */
    doldaSkyltar: PoiSignKey[];
    /** Snö, regn och sol över kartan, snö på marken, molnens tjocklek efter vädret. */
    vader: boolean;
    /** Molnlagret över kartan. */
    moln: boolean;
}

/** Nyckeln i webbens localStorage (appen har sin i lib/lagring). */
export const KARTVAL_LAGRING = 'vadkul_kartval';
/** Fältet i users-dokumentet. */
export const KARTVAL_FALT = 'kartval';

export const KARTVAL_STANDARD: Readonly<KartVal> = Object.freeze({ doldaSkyltar: [], vader: true, moln: true });

/**
 * Ett sparat val (enhetens JSON eller kontots fält) tolkat. null = inget
 * giltigt val sparat, då gäller standarden eller enhetens val. Okända
 * skylttyper (en typ som tagits bort) faller bort; ett fält som saknas eller
 * har fel typ betyder att det är på.
 */
export function lasKartVal(raw: unknown): KartVal | null {
    let v = raw;
    if (typeof v === 'string') {
        try { v = JSON.parse(v); } catch { return null; }
    }
    if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
    const o = v as Record<string, unknown>;
    const dolda = Array.isArray(o.doldaSkyltar) ? o.doldaSkyltar : [];
    return {
        doldaSkyltar: POI_SIGN_KEYS.filter(k => dolda.includes(k)),
        vader: o.vader !== false,
        moln: o.moln !== false,
    };
}

/** Slå en skylttyp av eller på. */
export function vaxlaSkylt(val: KartVal, key: PoiSignKey): KartVal {
    const dold = val.doldaSkyltar.includes(key);
    const dolda = dold ? val.doldaSkyltar.filter(k => k !== key) : [...val.doldaSkyltar, key];
    return { ...val, doldaSkyltar: POI_SIGN_KEYS.filter(k => dolda.includes(k)) };
}

/** Alla skyltar av eller alla på. */
export function allaSkyltar(val: KartVal, pa: boolean): KartVal {
    return { ...val, doldaSkyltar: pa ? [] : [...POI_SIGN_KEYS] };
}

export function sammaKartVal(a: KartVal, b: KartVal): boolean {
    return a.vader === b.vader && a.moln === b.moln
        && a.doldaSkyltar.length === b.doldaSkyltar.length
        && a.doldaSkyltar.every((k, i) => b.doldaSkyltar[i] === k);
}

/** Mappens text i profilen: "Alla", "Inga" eller "9 av 14". */
export function skyltarSomSyns(val: KartVal): string {
    const alla = POI_SIGN_KEYS.length;
    const syns = alla - val.doldaSkyltar.length;
    if (syns === alla) return 'Alla';
    if (syns === 0) return 'Inga';
    return `${syns} av ${alla}`;
}

/** Kaklens kind-värden för de avslagna skylttyperna. */
export function doldaSkyltKinds(dolda: readonly PoiSignKey[]): string[] {
    return dolda.flatMap(k => [...POI_SIGNS[k].kinds]);
}

// ── Filtret på skyltlagren ──────────────────────────────────────────────────

const KIND = ['get', 'kind'];

function arKindUttryck(x: unknown): boolean {
    return Array.isArray(x) && x.length === 2 && x[0] === KIND[0] && x[1] === KIND[1];
}

/**
 * Skyltlagrens urval på platstyp: ['match', ['get', 'kind'], etiketter, true/false
 * ..., false]. Det är lagrets eget filter ur addPoiSignLayers (och loggskyltLayer),
 * eller samma uttryck som det här filtret redan delat upp. Undantagen (#339) och
 * loggskyltarna (#332) filtrerar på ['id'] och tas aldrig för ett sådant.
 */
function arTypUrval(x: unknown): x is unknown[] {
    if (!Array.isArray(x) || x[0] !== 'match' || !arKindUttryck(x[1])) return false;
    if (x.length < 5 || x.length % 2 === 0 || x[x.length - 1] !== false) return false;
    for (let i = 2; i < x.length - 1; i += 2) {
        const etiketter = x[i];
        if (!Array.isArray(etiketter) || etiketter.length === 0 || !etiketter.every(e => typeof e === 'string')) return false;
        if (typeof x[i + 1] !== 'boolean') return false;
    }
    return true;
}

// Platstyperna i skyltarnas ordning (som addPoiSignLayers skriver dem), så att
// ett lager som slås på igen får tillbaka exakt sitt eget filter.
const KIND_ORDNING: readonly string[] = POI_SIGN_KEYS.flatMap(k => [...POI_SIGNS[k].kinds]);
const ordning = (kind: string) => {
    const i = KIND_ORDNING.indexOf(kind);
    return i < 0 ? KIND_ORDNING.length : i;
};

function delaUpp(urval: unknown[], dolda: ReadonlySet<string>): unknown[] {
    const alla: string[] = [];
    for (let i = 2; i < urval.length - 1; i += 2) alla.push(...(urval[i] as string[]));
    alla.sort((a, b) => ordning(a) - ordning(b));
    const syns = alla.filter(k => !dolda.has(k));
    const borta = alla.filter(k => dolda.has(k));
    // match kräver minst en etikett per gren: en tom gren lämnas bort.
    return [
        'match', KIND,
        ...(syns.length > 0 ? [syns, true] : []),
        ...(borta.length > 0 ? [borta, false] : []),
        false,
    ];
}

/**
 * Ett skyltlagers filter med kartvalet: platstyperna man slagit av ger false,
 * resten som förut. Lagrets typurval delas om PÅ PLATS, var det än står i
 * uttrycket, så undantagens och loggskyltarnas egna villkor (som omsluter det)
 * står kvar orörda - och tvärtom: de kan läggas på före eller efter detta.
 * Uttrycket behåller alla lagrets platstyper, så samma funktion slår på dem
 * igen. Ett filter utan typurval returneras oförändrat.
 */
export function skyltFilterMedVal(filter: unknown, doldaSkyltar: readonly PoiSignKey[]): unknown {
    const dolda = new Set(doldaSkyltKinds(doldaSkyltar));
    const byt = (x: unknown): unknown => {
        if (arTypUrval(x)) return delaUpp(x, dolda);
        return Array.isArray(x) ? x.map(byt) : x;
    };
    return byt(filter);
}
