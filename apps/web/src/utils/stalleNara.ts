/**
 * Står stället redan på kartan (#508)? Den som sätter en egen plats som
 * restaurang eller kafé får förslaget att ta skylten som redan står där, så att
 * det inte blir två bredvid varandra. Ren modul.
 */
import { lasSkyltMatTyp, type SkyltMatTyp, type SkyltSymbol } from '@vadkul/kontrakt';

export interface Stalle { featureId: string | number; typ: SkyltMatTyp; namn: string; lat: number; lng: number }

/** Så nära den valda punkten ska märket stå. */
export const STALLE_MAX_M = 40;

function meter(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
    const [dy, dx] = [(a.lat - b.lat) * 111_320, (a.lng - b.lng) * 111_320 * Math.cos(a.lat * Math.PI / 180)];
    return Math.hypot(dx, dy);
}
const ren = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

/** Stället att föreslå. Samma namn vinner, annars det närmaste, och bara för den som sagt att den är ett matställe. */
export function valjStalle(stallen: readonly Stalle[], punkt: { lat: number; lng: number }, jag: { namn: string; symbol: SkyltSymbol | null }): Stalle | null {
    const nara = stallen
        .map(s => ({ s, m: meter(s, punkt) }))
        .filter(x => x.m <= STALLE_MAX_M)
        .sort((a, b) => a.m - b.m);
    const mitt = ren(jag.namn);
    const lika = mitt.length > 2 ? nara.find(({ s }) => ren(s.namn).includes(mitt) || (ren(s.namn).length > 2 && mitt.includes(ren(s.namn)))) : undefined;
    return (lika ?? (lasSkyltMatTyp(jag.symbol) ? nara[0] : undefined))?.s ?? null;
}
