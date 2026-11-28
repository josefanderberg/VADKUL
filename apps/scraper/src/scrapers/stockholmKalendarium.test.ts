import { describe, it, expect } from 'vitest';
import { parseKalendariumCards, mapKalendariumCard } from './stockholmKalendarium';

// Utsnitt ur start.stockholm/aktuellt/?t=event&sida=3 (28/11 2026), nedkortat.
const card = (href: string, title: string, datum: string, tid: string, plats: string) => `
<div class="card">
  <div class="card-image"><figure class="image"><picture>
    <img src="/optimized/c8x5_medium/globalassets/aktuellt/kalendarium/formular/disc.jpg?format=jpeg" alt="" loading="lazy" />
  </picture></figure></div>
  <div class="card-inner">
    <h4 class="h3 arrow-link card-title"><a class="expanded-link" href="${href}">${title}</a></h4>
    <div class="card-inner-info">
      <p class="m-none"><span class="t-bold">Datum:</span> ${datum}</p>
      ${tid ? `<p class="m-none"><span class="t-bold">Tid:</span> ${tid}</p>` : ''}
      <p class="m-none"><span class="t-bold">Plats:</span> ${plats}</p>
    </div>
  </div>
</div>`;
const day = (d: string) => `<time datetime='${d}' aria-label='x'>${d.slice(8)}</time><span>&nbsp;november</span>`;
const clock = (a: string, b?: string) => `<time datetime="${a}">${a}</time>${b ? `<span>–</span><time datetime="${b}">${b}</time>` : ''}`;

const PAGE = `<main>
${card('https://ung.stockholm/aktuellt/kalendarium/2026/11/discgolf/', 'Discgolf', day('2026-11-30'), clock('13.00', '16.00'), 'Karlav&#xE4;gen 32C')}
${card('/aktuellt/kalendarium/2026/12/nobel-week-lights/', 'Nobel Week Lights &ndash; Matmarknad', day('2026-12-12'), clock('16.00', '20.00'), 'Tensta centrum, Tenstag&#xE5;ngen 25')}
${card('https://ung.stockholm/aktuellt/kalendarium/2026/11/laga-mat-tillsammans/', 'Laga mat tillsammans', `${day('2026-11-13')}–${day('2026-12-18')}`, clock('17.00', '20.00'), 'Humlanhusets ungdomsg&#xE5;rd, Engelbrektsgatan 2')}
${card('https://start.stockholm/aktuellt/kalendarium/2026/12/sammantrade-aldrenamnden/', 'Äldrenämndens sammanträde', day('2026-12-08'), clock('16.00'), 'Stadshuset')}
<a class="paging-item paging-item--next" href="?t=event&amp;sida=4">Nästa</a>
</main>`;

describe('parseKalendariumCards', () => {
    const cards = parseKalendariumCards(PAGE);

    it('läser alla kort med adress, titel, datum, tid, plats och bild', () => {
        expect(cards).toHaveLength(4);
        expect(cards[0]).toMatchObject({
            url: 'https://ung.stockholm/aktuellt/kalendarium/2026/11/discgolf/', title: 'Discgolf',
            dates: ['2026-11-30'], times: ['13.00', '16.00'], place: 'Karlavägen 32C',
        });
        expect(cards[0].image).toBe('https://start.stockholm/optimized/c8x5_medium/globalassets/aktuellt/kalendarium/formular/disc.jpg?format=jpeg');
    });

    it('rotrelativ adress blir start.stockholm, intervall ger två dagar', () => {
        expect(cards[1].url).toBe('https://start.stockholm/aktuellt/kalendarium/2026/12/nobel-week-lights/');
        expect(cards[1].title).toBe('Nobel Week Lights – Matmarknad');
        expect(cards[2].dates).toEqual(['2026-11-13', '2026-12-18']);
    });
});

describe('mapKalendariumCard', () => {
    const [disc, nobel, serie, namnd] = parseKalendariumCards(PAGE);

    it('gatuadress som plats blir adress, inte lokal', () => {
        const ev = mapKalendariumCard(disc)!;
        expect(ev.startDate).toEqual(new Date(2026, 10, 30, 13, 0));
        expect(ev.endDate).toEqual(new Date(2026, 10, 30, 16, 0));
        expect(ev.hasSpecificTime).toBe(true);
        expect(ev.venueName).toBeUndefined();
        expect(ev.address).toBe('Karlavägen 32C');
        expect(ev.hostName).toBe('Ung i Stockholm');
    });

    it('"Lokal, gata" delas i lokal och adress', () => {
        const ev = mapKalendariumCard(nobel)!;
        expect(ev.venueName).toBe('Tensta centrum');
        expect(ev.address).toBe('Tenstagången 25');
        expect(ev.hostName).toBe('Stockholms stad');
    });

    it('intervall: startdagen med starttiden, slutdagen med sluttiden', () => {
        const ev = mapKalendariumCard(serie)!;
        expect(ev.startDate).toEqual(new Date(2026, 10, 13, 17, 0));
        expect(ev.endDate).toEqual(new Date(2026, 11, 18, 20, 0));
    });

    it('nämndsammanträden väljs bort', () => {
        expect(mapKalendariumCard(namnd)).toBeNull();
    });

    it('rent digitala träffar väljs bort', () => {
        expect(mapKalendariumCard({ ...disc, place: 'Digitalt på zoom' })).toBeNull();
        expect(mapKalendariumCard({ ...disc, place: 'Digitala verkstaden, Kista' })).not.toBeNull();
    });
});
