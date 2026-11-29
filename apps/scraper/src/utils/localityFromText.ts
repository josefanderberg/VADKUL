/**
 * Orten ur eventets egen text när geokodningen bara gav en mittpunkt (#298,
 * precisionsjämförelsen mot Runt knuten 29/11 2026).
 *
 * Runt knuten anger för varje rad orten inom kommunen ("Villie församlingshem ·
 * Skurup · Villie"). Hos oss stod en tredjedel av de matchade eventen på en
 * mittpunkt, och när de angav en by låg vår punkt mer än 5 km bort i en
 * fjärdedel av fallen: "Mörarps församlingshem" på Helsingborgs mitt,
 * "Trekanten, Vattholma" på Uppsalas. Orten står ofta i texten. Den här regeln
 * letar efter en tätort ur SCB:s register i adressen, lokalnamnet och (med
 * preposition) titeln, och flyttar eventet från stadens mitt till ortens.
 *
 * Vakter, alla från fel i provkörningen:
 *  - Församlings-, pastorats- och föreningsnamn räknas inte: "Västerhaninge-Muskö
 *    församling" säger inget om var eventet är, och "PRO Älvkarleby" är föreningen.
 *  - Å, ä och ö är egna bokstäver: "Stora Kopparbergs" är inte Storå.
 *  - Namnet måste stå med stor bokstav och som eget ord ("Vrena" i
 *    "Stigtomta-Vrena" räknas inte).
 *  - Titeln räknas bara efter i/på/vid ("Jul i Timmernabben"): en titel som
 *    "Malmö Symfoniorkester spelar" säger inget om platsen.
 *  - Orten måste ligga inom 40 km från punkten och mer än 1,5 km därifrån
 *    (annars är det samma mittpunkt).
 */

export interface TatortRow { name: string; lat: number; lng: number; kommun?: string }

export interface LocalityHit { name: string; lat: number; lng: number; km: number }

const MAX_KM = 40;
const MIN_KM = 1.5;

/** Segment som namnger en församling, ett pastorat eller en förening, inte en plats. */
const ORG_SEGMENT = /\b(?:församling|pastorat|distrikt|samfällighet|stift|kommun|nation(?:en)?)\s*$|^(?:PRO|SPF(?:\s+Seniorerna)?|Korpen|ABF|SV|Studieförbundet|Studiefrämjandet|Bilda|Sensus|Medborgarskolan|Vuxenskolan|Folkuniversitetet|Röda\s+Korset|Lions|Rotary|Friluftsfrämjandet|Naturskyddsföreningen|Svenska\s+kyrkan)\b/i;

/** Tätortsnamn som också är vanliga ord eller lokaldelar. */
const STOP = new Set(['Centrum', 'Hamnen', 'Torget', 'Parken', 'Kyrkan', 'Skolan', 'Ön', 'Strand', 'Viken', 'Berga', 'Backa', 'Sand']);

function km(a: number, b: number, c: number, d: number): number {
    const r = (x: number) => (x * Math.PI) / 180;
    const h = Math.sin(r(c - a) / 2) ** 2 + Math.cos(r(a)) * Math.cos(r(c)) * Math.sin(r(d - b) / 2) ** 2;
    return 2 * 6371 * Math.asin(Math.sqrt(h));
}

export interface LocalityIndex { re: RegExp; byName: Map<string, TatortRow[]>; all: TatortRow[]; kommuner: Set<string> }

/** Bygg sökmönstret en gång per körning. Exporterad för test. */
export function buildLocalityIndex(rows: TatortRow[]): LocalityIndex {
    const byName = new Map<string, TatortRow[]>();
    for (const t of rows) {
        const n = (t.name || '').trim();
        if (n.length < 4 || STOP.has(n) || !/^\p{Lu}/u.test(n)) continue;
        const list = byName.get(n) ?? [];
        list.push(t);
        byName.set(n, list);
    }
    const names = [...byName.keys()].sort((a, b) => b.length - a.length)
        .map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    // Inget bokstavstecken eller bindestreck före, ingen bokstav efter. Siffror före
    // är tillåtna: adresser skrivs ibland ihop ("Sibbhultsvägen 5Glimåkra").
    // Genitiv-s får följa: "Mörarps församlingshem", "Lunds domkyrka".
    // Inget bindestreck efter heller: "Kalix-Nyborg" är Nyborg, inte Kalix.
    const re = new RegExp(`(?<![\\p{L}-])(${names.join('|')})s?(?![\\p{L}\\d-])`, 'gu');
    return {
        re, byName,
        all: rows.filter((t) => typeof t.lat === 'number' && typeof t.lng === 'number'),
        kommuner: new Set(rows.map((t) => (t.kommun || '').trim()).filter(Boolean)),
    };
}

function matchesIn(text: string, idx: LocalityIndex): string[] {
    const out: string[] = [];
    if (!text) return out;
    idx.re.lastIndex = 0;
    for (const m of text.matchAll(idx.re)) out.push(m[1]);
    return out;
}

/**
 * Första tätort i adressen, lokalnamnet eller titeln (i den ordningen) som
 * ligger mellan 1,5 och 40 km från punkten. null = ingen bättre ort.
 */
export function findLocalityInText(
    ev: { address?: string | null; venueName?: string | null; title?: string | null; city?: string | null },
    lat: number, lng: number, idx: LocalityIndex,
): LocalityHit | null {
    const city = (ev.city || '').trim().toLowerCase();
    // Lokalnamnets led. Ett led som bara är ett kommunnamn ("…, Leksand",
    // "Gävle") är en kommunangivelse, inte platsen: det räknas inte. Byar
    // ("Trekanten, Vattholma") räknas.
    const venue = (ev.venueName || '').split(',').map((s) => s.trim())
        .filter((s) => s && !ORG_SEGMENT.test(s) && !idx.kommuner.has(s)).join(', ');
    const title = [...(ev.title || '').matchAll(/\b(?:i|på|vid|utanför)\s+(\p{Lu}[\p{L}-]*(?:\s+\p{Lu}[\p{L}-]*)?)/gu)].map((m) => m[1]).join(' · ');
    const nearest = (name: string): LocalityHit | null => {
        let best: LocalityHit | null = null;
        for (const t of idx.byName.get(name) ?? []) {
            const d = km(lat, lng, t.lat, t.lng);
            if (d <= MAX_KM && (!best || d < best.km)) best = { name, lat: t.lat, lng: t.lng, km: d };
        }
        return best;
    };
    // Orten punkten redan står i (närmaste tätort): en träff på den är ingen
    // flytt, bara en annan mittpunkt för samma stad.
    let here: string | null = null;
    let hereKm = Infinity;
    for (const t of idx.all) {
        const d = km(lat, lng, t.lat, t.lng);
        if (d < hereKm) { hereKm = d; here = t.name; }
    }
    const isHere = (name: string): boolean => name === here || name.toLowerCase() === city;
    // Adressen väger tyngst: bekräftar den orten där punkten redan står, får
    // lokalnamnet eller titeln inte flytta eventet.
    for (const name of matchesIn(ev.address || '', idx)) {
        const hit = nearest(name);
        if (!hit) continue;
        return hit.km > MIN_KM && !isHere(name) ? hit : null;
    }
    // Nämner lokalnamnet eller titeln orten där punkten redan står är den
    // bekräftad: "Landvetters Kulturhus, Landvetter, Härryda" ska inte till
    // Härryda, "Lokal Storholmen, Lidingö stadshus" är ett rum i stadshuset.
    const names = [...matchesIn(venue, idx), ...matchesIn(title, idx)];
    if (names.some(isHere)) return null;
    for (const name of names) {
        const hit = nearest(name);
        if (hit && hit.km > MIN_KM) return hit;
    }
    return null;
}
