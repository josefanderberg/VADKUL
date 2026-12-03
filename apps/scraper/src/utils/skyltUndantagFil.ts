/**
 * Fel på skylten? (#339), admins sida: anmälningarna ur Firestore och
 * undantagsfilen apps/web/public/skylt-undantag.json som kartan läser.
 *
 * Läsningen av filen bor i kontraktet (packages/kontrakt/src/skyltUndantag.ts,
 * lasSkyltUndantag). ts-node kan inte läsa ESM-paketet, så skrivningen här
 * håller sig till samma form, och skyltUndantagFil.test.ts läser det som
 * skrivs med kontraktets läsare. Orsakernas texter är en KOPIA av
 * kontraktets SKYLT_ANMALAN_ORSAKER (testet håller dem lika).
 *
 * Ren modul: Firestore och filen bor i scripts/skyltanmalningar.ts.
 */

export const SKYLT_ANMALAN_COLLECTION = 'skyltAnmalningar';

export const ORSAKER: Readonly<Record<string, string>> = {
    bild: 'Fel bild',
    namn: 'Fel namn',
    plats: 'Står på fel plats',
    sajt: 'Fel hemsida',
    finnsInte: 'Finns inte längre',
    annat: 'Något annat',
};

const OSM_ID_STEG = 2 ** 44;
const KOD_TYP: Readonly<Record<number, string>> = { 1: 'node', 2: 'way', 3: 'relation' };
const NAMN_MAX = 80;

/** OSM-objektet bakom kaklens feature-id, eller null. */
export function osmObjekt(skyltId: string): { typ: string; id: number } | null {
    if (!/^\d+$/.test(skyltId)) return null;
    const n = Number(skyltId);
    if (!Number.isSafeInteger(n)) return null;
    const typ = KOD_TYP[Math.floor(n / OSM_ID_STEG)];
    const id = n % OSM_ID_STEG;
    return typ && id > 0 ? { typ, id } : null;
}

export function osmLank(skyltId: string): string | null {
    const o = osmObjekt(skyltId);
    return o ? `https://www.openstreetmap.org/${o.typ}/${o.id}` : null;
}

export type Atgard =
    | { dold: true }
    | { namn: string }
    | { utanBilder: true }
    | { utanSajt: true }
    | 'bort';

/**
 * Åtgärderna ur kommandoraden: dold, namn=Nytt namn, utan-bilder, utan-sajt,
 * bort (tar bort skyltens undantag). null om något är okänt eller tomt.
 */
export function tolkaAtgarder(args: readonly string[]): Atgard[] | null {
    if (args.length === 0) return null;
    const ut: Atgard[] = [];
    for (const a of args) {
        if (a === 'dold') ut.push({ dold: true });
        else if (a === 'utan-bilder') ut.push({ utanBilder: true });
        else if (a === 'utan-sajt') ut.push({ utanSajt: true });
        else if (a === 'bort') ut.push('bort');
        else if (a.startsWith('namn=')) {
            const namn = a.slice(5).replace(/\s+/g, ' ').trim().slice(0, NAMN_MAX).trim();
            if (!namn) return null;
            ut.push({ namn });
        } else return null;
    }
    // bort ihop med något annat är motsägelsefullt.
    if (ut.includes('bort') && ut.length > 1) return null;
    return ut;
}

export interface UndantagsFil {
    om?: string;
    undantag: Record<string, Record<string, unknown>>;
}

/**
 * Filen med skyltens undantag ändrat: åtgärderna läggs till det som redan
 * står där, bort tar bort skylten ur listan. Nycklarna sorteras, så en
 * ändring blir en rad i diffen. Kastar för ett id som inte är kaklens.
 */
export function medUndantag(fil: unknown, skyltId: string, atgarder: readonly Atgard[]): UndantagsFil {
    if (!osmObjekt(skyltId)) throw new Error(`${skyltId} är inte ett skylt-id (kaklens feature-id, 14 siffror)`);
    const rå = fil && typeof fil === 'object' ? fil as Partial<UndantagsFil> : {};
    const undantag: Record<string, Record<string, unknown>> = { ...(rå.undantag && typeof rå.undantag === 'object' ? rå.undantag : {}) };
    const nyckel = String(Number(skyltId));
    if (atgarder.includes('bort')) delete undantag[nyckel];
    else {
        const u = { ...(undantag[nyckel] ?? {}) };
        for (const a of atgarder) if (a !== 'bort') Object.assign(u, a);
        undantag[nyckel] = u;
    }
    const sorterad: Record<string, Record<string, unknown>> = {};
    for (const k of Object.keys(undantag).sort()) sorterad[k] = undantag[k];
    return { ...(typeof rå.om === 'string' ? { om: rå.om } : {}), undantag: sorterad };
}

/** Åtgärden i klartext, till anmälans atgard-fält och utskriften. */
export function atgardText(atgarder: readonly Atgard[]): string {
    return atgarder.map(a => a === 'bort' ? 'undantaget borttaget'
        : 'dold' in a ? 'dold'
        : 'namn' in a ? `nytt namn: ${a.namn}`
        : 'utanBilder' in a ? 'utan bilder'
        : 'utan länk').join(', ');
}

export interface AnmalanRad {
    id: string;
    skyltId?: unknown;
    orsak?: unknown;
    typ?: unknown;
    namn?: unknown;
    text?: unknown;
    lat?: unknown;
    lng?: unknown;
    datum?: string;
}

/** En anmälan som läsbara rader för terminalen. */
export function anmalanRader(a: AnmalanRad): string[] {
    const skyltId = typeof a.skyltId === 'string' ? a.skyltId : '?';
    const orsak = typeof a.orsak === 'string' ? ORSAKER[a.orsak] ?? a.orsak : '?';
    const namn = typeof a.namn === 'string' && a.namn ? a.namn : '(namnlös)';
    const typ = typeof a.typ === 'string' ? a.typ : '';
    const rader = [`${a.datum ?? ''}  ${namn} (${typ}): ${orsak}`.trim()];
    if (typeof a.text === 'string' && a.text) rader.push(`  "${a.text}"`);
    const osm = osmLank(skyltId);
    rader.push(`  skylt ${skyltId}${osm ? `  ${osm}` : ''}`);
    if (typeof a.lat === 'number' && typeof a.lng === 'number') {
        rader.push(`  läge ${a.lat.toFixed(5)},${a.lng.toFixed(5)}`);
    }
    rader.push(`  anmälan ${a.id}`);
    return rader;
}
