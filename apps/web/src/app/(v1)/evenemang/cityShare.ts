/**
 * Rena hjälpare för stads-/kategorisidornas delningsbild (opengraph-image).
 * Fristående från satori/fs så de kan testas.
 */
import type { CityEvent } from './cityData';
import { pickRecommended, shortDayLabel, clockLabel } from './cityData';
import { belongsToTown } from '@/utils/townBoundary';
import { CITY_POINTS } from '@/utils/cityPoints';

/** emoji + category väljer radens ikon i bilden (#439) - emojin ritas aldrig. */
export type ShareLine = { emoji: string; category?: string; title: string; when: string };

/** KOMMUNFILTRET på delningsbilden (Josef 7/9): bilden lovar "i <Staden>" och
 *  delas i kommunens egna FB-grupper — grannkommunens event i raderna var
 *  exakt det som fick Landskrona-gruppen att avvisa oss 1/9 (Vallentuna-
 *  bilden visade två Täby-rader). Samma townBoundary-logik som sidinläggs-
 *  bandet, mot webbens fulla ortlista. Filtrerar ALLT bilden bygger på —
 *  rader, idag/veckan-siffror och kartbrickor säger samma sak. Stadssidan
 *  själv filtreras INTE (radie-tilldelningen kvar) — bara bilden lovar kommun. */
export function kommunEvents(city: { name: string; lat: number; lng: number }, events: CityEvent[]): CityEvent[] {
    const self = { name: city.name, lat: city.lat, lng: city.lng };
    return events.filter(e => belongsToTown({ locationName: e.locationName, lat: e.lat, lng: e.lng }, self, CITY_POINTS));
}

/** "1234" → "1 234" (svensk tusentalsavgränsning, vanligt mellanslag). */
export function formatCount(n: number): string {
    return String(Math.max(0, Math.floor(n))).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}

/** Kapa vid ordgräns med ellips; max räknas i tecken. */
export function truncateTitle(title: string, max = 48): string {
    const t = title.trim();
    if (t.length <= max) return t;
    const cut = t.slice(0, max - 1);
    const sp = cut.lastIndexOf(' ');
    return `${(sp > max * 0.6 ? cut.slice(0, sp) : cut).trimEnd()}…`;
}

/** Rader till bilden: veckans bästa (pickRecommended — spridning över
 *  kategori/värd/plats), bara inom `horizonDays` framåt, kapade titlar,
 *  "Lör 6/9 · 19:00" (klockslag när eventet har ett). Delas länken varje dag
 *  (ägarens plan 4/9) ska bilden vara den dagens veckolista, i datumordning. */
export function pickShareLines(events: CityEvent[], n = 5, now = Date.now(), horizonDays = 7): ShareLine[] {
    const from = now - 60 * 60 * 1000;
    const to = now + horizonDays * 24 * 60 * 60 * 1000;
    const upcoming = events.filter(e => {
        const t = new Date(e.time).getTime();
        return t >= from && t < to;
    });
    // Urvalet är kvalitetsrankat; raderna visas i datumordning (ägaren 4/9).
    return pickRecommended(upcoming, n)
        .sort((a, b) => new Date(a.time).getTime() - new Date(b.time).getTime())
        .map(e => ({
        emoji: e.emoji || '🎉',
        category: e.category,
        title: truncateTitle(e.title, 44),
        when: e.hasSpecificTime ? `${shortDayLabel(e.time)} · ${clockLabel(e.time)}` : shortDayLabel(e.time),
    }));
}
