/**
 * julmarknader.ts - marknadssidornas julvariant (#364, 8/12 2026).
 *
 * Search Console 23/11-5/12 2026: /evenemang/<stad>/marknader fick fler
 * exponeringar på julmarknadsfrågor ("julmarknad göteborg idag", 268
 * exponeringar på plats 6,6), men titeln sa "Marknader & loppisar" och
 * klickfrekvensen låg på 0,7-2 %. Under säsongen heter sidan därför
 * "Julmarknader, marknader & loppisar" i titel, rubrik och beskrivning - men
 * bara när listan faktiskt har en julmarknad. De gamla orden står kvar:
 * "marknad stockholm idag" låg på plats 1-2 med den vanliga titeln.
 *
 * Ren logik utan beroenden på fs eller React; texterna och inkopplingen bor
 * i cityData (seasonalCategory, categoryLead).
 */
import { ärJulevent } from '@/utils/julevent';

/**
 * Fönstret: 1 november till och med julafton. Ett EGET fönster, inte
 * jultemats (första advent) eller Jul-chippets (20/11-26/12, utils/julsasong):
 * folk söker julmarknader redan i början av november, Google behöver några
 * dagar på sig att läsa om titeln, och efter julafton finns inga kvar att
 * hitta. `dagKey` är dagens datum i svensk tid, 'ÅÅÅÅ-MM-DD' (todayKey i
 * cityData) - sidorna byggs på GitHub i UTC, så Date-objektets egna
 * månad/dag duger inte.
 */
export function ärJulmarknadSäsong(dagKey: string): boolean {
    const månadDag = dagKey.slice(5);
    return månadDag >= '11-01' && månadDag <= '12-24';
}

/** Antal julmarknader i en eventlista: marknadsevent (kategorin 'market')
 *  vars titel är jul enligt samma regel som 🎄 Jul-chippet på kartan. */
export function antalJulmarknader(events: readonly { category: string; title: string }[]): number {
    return events.reduce((n, e) => n + (e.category === 'market' && ärJulevent(e.title) ? 1 : 0), 0);
}

/** Beskrivningens första mening i julvarianten: julmarknaderna först, med
 *  sitt eget antal, sedan resten av marknadssidans event. */
export function julmarknadsLedning(antalJul: number, antalAlla: number, stad: string): string {
    const jul = `${antalJul} ${antalJul === 1 ? 'julmarknad' : 'julmarknader'}`;
    const övriga = antalAlla - antalJul;
    if (övriga <= 0) return `${jul} i ${stad} med omnejd.`;
    const rest = övriga === 1 ? '1 annan marknad eller loppis' : `${övriga} andra marknader och loppisar`;
    return `${jul} och ${rest} i ${stad} med omnejd.`;
}
