import { describe, it, expect } from 'vitest';
import {
    parseSoleilDate, mapSoleilItem, parseRestAppDate, mapRestAppHit, pickCityFromVenue, cleanCardTitle, mapPageApiItem, mapEventServiceItem, isMunicipalMeeting,
    parseSearchAppDate, mapSearchAppHit, parseSearchAppDetail, bodyDescFromHtml, organizerFromRestAppHtml,
    mapCalendarListItem, mapWebstepArticle, mapHiqSearchEvent,
    extractInitialState, limeLocationsFromListHtml, mapLimeListItem,
} from './sitevision';

describe('parseSoleilDate', () => {
    it('YYYY-MM-DD + HH:MM → lokal tid med klocka', () => {
        const r = parseSoleilDate('2026-07-10', '18:00');
        expect(r?.date.getFullYear()).toBe(2026);
        expect(r?.date.getMonth()).toBe(6); // juli = 6
        expect(r?.date.getDate()).toBe(10);
        expect(r?.date.getHours()).toBe(18);
        expect(r?.hasClock).toBe(true);
    });

    it('utan tid (null) → midnatt + hasClock=false', () => {
        const r = parseSoleilDate('2026-07-10', null);
        expect(r?.date.getHours()).toBe(0);
        expect(r?.hasClock).toBe(false);
    });

    it('punkt-klocka "18.30" normaliseras', () => {
        const r = parseSoleilDate('2026-07-10', '18.30');
        expect(r?.date.getHours()).toBe(18);
        expect(r?.date.getMinutes()).toBe(30);
    });

    it('skräp → null', () => {
        expect(parseSoleilDate('10/07/2026', null)).toBeNull();
        expect(parseSoleilDate(undefined, '18:00')).toBeNull();
    });
});

describe('mapSoleilItem', () => {
    const BASE_URL = 'https://malmo.se/evenemangskalender';
    const item = {
        id: '5.50574bcf196ed960a55951',
        title: 'Stort Junior 3D',
        url: '/Uppleva-och-gora/Evenemang/Evenemang-i-Malmo/Evenemangssida.html?id=5.50574bcf196ed960a55951',
        desc: 'Vetenskapsfilm på 360-gradersduk.',
        image: 'https://devenemang.malmo.se/images/bild.jpg',
        place: ['Malmö museum'],
        dates: { date: '2026-07-10', time: null, locations: ['Malmö museum'] },
    };

    it('relativ intern URL görs absolut mot malmo.se', () => {
        const ev = mapSoleilItem(item, BASE_URL, 'Malmö')!;
        expect(ev.url).toBe('https://malmo.se/Uppleva-och-gora/Evenemang/Evenemang-i-Malmo/Evenemangssida.html?id=5.50574bcf196ed960a55951');
        expect(ev.title).toBe('Stort Junior 3D');
        expect(ev.venueName).toBe('Malmö museum');
        expect(ev.city).toBe('Malmö');
        expect(ev.hasSpecificTime).toBeUndefined(); // date-only → runnerns heuristik
    });

    it('extern absolut URL lämnas orörd (typeOfEvent=external)', () => {
        const ev = mapSoleilItem(
            { ...item, url: 'https://odet.nu/farmers-market/' },
            BASE_URL, 'Malmö',
        )!;
        expect(ev.url).toBe('https://odet.nu/farmers-market/');
    });

    it('klockslag → hasSpecificTime=true', () => {
        const ev = mapSoleilItem(
            { ...item, dates: { date: '2026-07-10', time: '18:00' } },
            BASE_URL, 'Malmö',
        )!;
        expect(ev.hasSpecificTime).toBe(true);
        expect(ev.startDate.getHours()).toBe(18);
    });

    it('place[] tom → fallback till dates.locations', () => {
        const ev = mapSoleilItem(
            { ...item, place: [], dates: { date: '2026-07-10', time: null, locations: ['Rosengårdsbiblioteket'] } },
            BASE_URL, 'Malmö',
        )!;
        expect(ev.venueName).toBe('Rosengårdsbiblioteket');
    });

    it('titel- eller datum-lösa items → null', () => {
        expect(mapSoleilItem({ ...item, title: '' }, BASE_URL, 'Malmö')).toBeNull();
        expect(mapSoleilItem({ ...item, dates: {} }, BASE_URL, 'Malmö')).toBeNull();
    });
});

describe('parseRestAppDate', () => {
    it('"YYYY-MM-DD HH:MM" → lokal tid med klocka', () => {
        const r = parseRestAppDate('2026-07-24 18:00');
        expect(r?.date.getFullYear()).toBe(2026);
        expect(r?.date.getMonth()).toBe(6);
        expect(r?.date.getDate()).toBe(24);
        expect(r?.date.getHours()).toBe(18);
        expect(r?.hasClock).toBe(true);
    });

    it('"00:00" behandlas som datum utan tid', () => {
        const r = parseRestAppDate('2026-07-20 00:00');
        expect(r?.date.getHours()).toBe(0);
        expect(r?.hasClock).toBe(false);
    });

    it('bara datum utan klocka funkar', () => {
        const r = parseRestAppDate('2026-07-20');
        expect(r?.hasClock).toBe(false);
    });

    it('skräp → null', () => {
        expect(parseRestAppDate('24/07/2026 18:00')).toBeNull();
        expect(parseRestAppDate(undefined)).toBeNull();
        expect(parseRestAppDate('')).toBeNull();
    });
});

describe('mapRestAppHit', () => {
    const BASE_URL = 'https://visiteskilstuna.se/evenemangsguiden/evenemangsguiden';
    const hit = {
        id: '5.3274af7f19d24e4a02a5b98',
        title: 'Countryfesten med Jill Johnson',
        description: 'Parken Zoo möter Nashville.',
        uri: '/evenemangsguiden/evenemangsguiden/evenemang/2026-03-26-countryfesten',
        url: 'https://visiteskilstuna.se/evenemangsguiden/evenemangsguiden/evenemang/2026-03-26-countryfesten',
        image: { src: 'https://visiteskilstuna.se/images/18.x/jill.webp' },
        info: {
            start: '2026-07-24 18:00',
            end: '2026-07-24 21:00',
            location: { name: 'Parken Zoo', id: '4.abc' },
        },
    };

    it('fullt hit → komplett RawEvent', () => {
        const ev = mapRestAppHit(hit, BASE_URL, 'Eskilstuna')!;
        expect(ev.externalId).toBe('5.3274af7f19d24e4a02a5b98');
        expect(ev.title).toBe('Countryfesten med Jill Johnson');
        expect(ev.startDate.getHours()).toBe(18);
        expect(ev.endDate?.getHours()).toBe(21);
        expect(ev.url).toBe(hit.url);
        expect(ev.venueName).toBe('Parken Zoo');
        expect(ev.city).toBe('Eskilstuna');
        expect(ev.geocodeCandidates).toBeUndefined();
        expect(ev.imageUrl).toBe('https://visiteskilstuna.se/images/18.x/jill.webp');
        expect(ev.hasSpecificTime).toBe(true);
    });

    it('"Digitalt evenemang" → geocode ankras på staden', () => {
        const ev = mapRestAppHit(
            { ...hit, info: { ...hit.info, location: { name: 'Digitalt evenemang' } } },
            BASE_URL, 'Eskilstuna',
        )!;
        expect(ev.venueName).toBe('Digitalt evenemang');
        expect(ev.geocodeCandidates).toEqual(['Eskilstuna']);
    });

    it('end före start ignoreras', () => {
        const ev = mapRestAppHit(
            { ...hit, info: { ...hit.info, end: '2026-07-23 21:00' } },
            BASE_URL, 'Eskilstuna',
        )!;
        expect(ev.endDate).toBeUndefined();
    });

    it('url saknas → uri görs absolut', () => {
        const ev = mapRestAppHit({ ...hit, url: undefined }, BASE_URL, 'Eskilstuna')!;
        expect(ev.url).toBe('https://visiteskilstuna.se/evenemangsguiden/evenemangsguiden/evenemang/2026-03-26-countryfesten');
    });

    it('titel- eller startlösa hits → null', () => {
        expect(mapRestAppHit({ ...hit, title: '' }, BASE_URL, 'Eskilstuna')).toBeNull();
        expect(mapRestAppHit({ ...hit, info: {} }, BASE_URL, 'Eskilstuna')).toBeNull();
    });
});

describe('organizerFromRestAppHtml', () => {
    // Utdrag ur visiteskilstuna.se:s registerInitialState-blob (12/10).
    const page = (organizer: string) =>
        `<script>AppRegistry.registerInitialState('12.48cb',{"title":"Språkcafé","info":{"ticket":"",` +
        `"organizer":${organizer},"facebook":"","start":"2026-10-12 15:00",` +
        `"location":{"name":"Stadsbiblioteket","id":"4.70a8"}}});</script>`;

    it('läser arrangörens namn, trimmat', () => {
        const html = page('{"name":" Röda Korset och Eskilstuna bibliotek ","link":"https://bibliotek.eskilstuna.se/","mail":"","phone":""}');
        expect(organizerFromRestAppHtml(html)).toBe('Röda Korset och Eskilstuna bibliotek');
    });

    it('avkodar JSON-escapes och HTML-entiteter', () => {
        expect(organizerFromRestAppHtml(page('{"name":"Kultur \\u0026 Fritid \\"Scen\\"","link":""}')))
            .toBe('Kultur & Fritid "Scen"');
        expect(organizerFromRestAppHtml(page('{"name":"Bild &amp; Form","link":""}'))).toBe('Bild & Form');
    });

    it('tomt namn eller saknat fält → null', () => {
        expect(organizerFromRestAppHtml(page('{"name":" ","link":""}'))).toBeNull();
        expect(organizerFromRestAppHtml('<html><body>Inget här</body></html>')).toBeNull();
    });
});

// ── searchApp-varianten (visit.norrkoping.se) ────────────────────────────────

describe('parseSearchAppDate', () => {
    // Alla fall ankras på en fast "nu" så årsgissningen är deterministisk.
    const NOW = new Date(2026, 7, 9); // 9 aug 2026

    it('"9 aug" → innevarande år, midnatt', () => {
        const r = parseSearchAppDate('9 aug', NOW)!;
        expect(r.start.getFullYear()).toBe(2026);
        expect(r.start.getMonth()).toBe(7);
        expect(r.start.getDate()).toBe(9);
        expect(r.start.getHours()).toBe(0);
        expect(r.end).toBeUndefined();
    });

    it('"13 mar 2027" → explicit år vinner', () => {
        const r = parseSearchAppDate('13 mar 2027', NOW)!;
        expect(r.start.getFullYear()).toBe(2027);
        expect(r.start.getMonth()).toBe(2);
        expect(r.start.getDate()).toBe(13);
    });

    it('årslöst datum långt bakåt tolkas som nästa år', () => {
        // "5 feb" sett i augusti → feb 2027, inte feb 2026.
        const r = parseSearchAppDate('5 feb', NOW)!;
        expect(r.start.getFullYear()).toBe(2027);
        expect(r.start.getMonth()).toBe(1);
    });

    it('nyss passerat årslöst datum behåller innevarande år', () => {
        const r = parseSearchAppDate('1 aug', NOW)!;
        expect(r.start.getFullYear()).toBe(2026);
    });

    it('"5 aug - 6 sep" → intervall med start och slut', () => {
        const r = parseSearchAppDate('5 aug - 6 sep', NOW)!;
        expect(r.start.getMonth()).toBe(7);
        expect(r.start.getDate()).toBe(5);
        expect(r.end!.getMonth()).toBe(8);
        expect(r.end!.getDate()).toBe(6);
    });

    it('"13 - 15 aug" → månaden ärvs från slutdatumet', () => {
        const r = parseSearchAppDate('13 - 15 aug', NOW)!;
        expect(r.start.getMonth()).toBe(7);
        expect(r.start.getDate()).toBe(13);
        expect(r.end!.getDate()).toBe(15);
    });

    it('"25 sep 2026 - 27 jan 2027" → intervall över årsskiftet', () => {
        const r = parseSearchAppDate('25 sep 2026 - 27 jan 2027', NOW)!;
        expect(r.start.getFullYear()).toBe(2026);
        expect(r.start.getMonth()).toBe(8);
        expect(r.end!.getFullYear()).toBe(2027);
        expect(r.end!.getMonth()).toBe(0);
    });

    it('tankstreck (–) fungerar som avgränsare', () => {
        const r = parseSearchAppDate('4 – 6 sep', NOW)!;
        expect(r.start.getDate()).toBe(4);
        expect(r.end!.getDate()).toBe(6);
    });

    it('skräp → null', () => {
        expect(parseSearchAppDate('', NOW)).toBeNull();
        expect(parseSearchAppDate(undefined, NOW)).toBeNull();
        expect(parseSearchAppDate('Löpande', NOW)).toBeNull();
        expect(parseSearchAppDate('9 smurf', NOW)).toBeNull();
    });
});

describe('mapSearchAppHit', () => {
    const BASE_URL = 'https://visit.norrkoping.se/kalender';
    const NOW = new Date(2026, 7, 9);
    const WINDOW_START = new Date(2026, 7, 9);
    const hit = {
        id: '4.523ac55219e631884d623c9',
        title: 'Kyrkogårdsvandring – Matteus kyrkogård',
        summary: 'Följ med på en kulturhistorisk vandring.',
        date: '9 aug',
        image: '/images/200.5048c0b619e632d671f25b7/1780653034701/Kyrko.png',
        url: '/se-och-gora/evenemangskalender/evenemang-augusti-2026/kyrkogardsvandring---matteus-kyrkogard',
        categories: 'Citynära, Guidning, Museum',
        type: 'event',
    };

    it('fullt hit → komplett RawEvent med absoluta URL:er', () => {
        const ev = mapSearchAppHit(hit, BASE_URL, 'Norrköping', WINDOW_START, NOW)!;
        expect(ev.externalId).toBe('4.523ac55219e631884d623c9');
        expect(ev.title).toBe('Kyrkogårdsvandring – Matteus kyrkogård');
        expect(ev.url).toBe('https://visit.norrkoping.se/se-och-gora/evenemangskalender/evenemang-augusti-2026/kyrkogardsvandring---matteus-kyrkogard');
        expect(ev.imageUrl).toBe('https://visit.norrkoping.se/images/200.5048c0b619e632d671f25b7/1780653034701/Kyrko.png');
        expect(ev.city).toBe('Norrköping');
        expect(ev.description).toBe('Följ med på en kulturhistorisk vandring.');
        // Listan saknar klockslag — runnerns heuristik får avgöra tills
        // detaljsidan berikat eventet.
        expect(ev.hasSpecificTime).toBeUndefined();
    });

    it('pågående fleradagars-event ankras på windowStart', () => {
        const ev = mapSearchAppHit(
            { ...hit, date: '6 jun - 31 aug' }, BASE_URL, 'Norrköping', WINDOW_START, NOW,
        )!;
        expect(ev.startDate.getTime()).toBe(WINDOW_START.getTime());
        expect(ev.endDate!.getMonth()).toBe(7);
        expect(ev.endDate!.getDate()).toBe(31);
    });

    it('framtida intervall behåller sitt riktiga startdatum', () => {
        const ev = mapSearchAppHit(
            { ...hit, date: '29 aug - 13 sep' }, BASE_URL, 'Norrköping', WINDOW_START, NOW,
        )!;
        expect(ev.startDate.getMonth()).toBe(7);
        expect(ev.startDate.getDate()).toBe(29);
    });

    it('icke-event-typer filtreras bort', () => {
        expect(mapSearchAppHit({ ...hit, type: 'place' }, BASE_URL, 'Norrköping', WINDOW_START, NOW)).toBeNull();
    });

    it('titel-, url- eller datumlösa hits → null', () => {
        expect(mapSearchAppHit({ ...hit, title: '' }, BASE_URL, 'Norrköping', WINDOW_START, NOW)).toBeNull();
        expect(mapSearchAppHit({ ...hit, url: undefined }, BASE_URL, 'Norrköping', WINDOW_START, NOW)).toBeNull();
        expect(mapSearchAppHit({ ...hit, date: 'Löpande' }, BASE_URL, 'Norrköping', WINDOW_START, NOW)).toBeNull();
    });
});

describe('parseSearchAppDetail', () => {
    const HTML = `
      <div class="vn-object-page__occasions">
        <div class="vn-object-page__occasion-item-metadata-row">
          <span class="vn-object-page__occasion-item-metadata-time-icon" aria-hidden="true"></span>
          <span class="show-for-sr">Tid:</span>19:00&#150;20:40
        </div>
        <div class="vn-object-page__occasion-item-metadata-row">
          <span class="vn-object-page__occasion-item-metadata-location-icon" aria-hidden="true"></span>
          <span class="show-for-sr">Plats:</span>Flygeln
        </div>
      </div>
      <div class="vn-object-page__information-box-metadata-item">
        <div class="vn-object-page__information-box-metadata-item-title">
          <span class="vn-object-page__information-box-metadata-email" aria-hidden="true"></span>E-postadress</div>
        <div class="vn-object-page__information-box-metadata-item-value">
          <a href="mailto:x@y.se">x@y.se</a></div>
      </div>
      <div class="vn-object-page__information-box-metadata-item">
        <div class="vn-object-page__information-box-metadata-item-title">
          <span class="vn-object-page__information-box-metadata-address" aria-hidden="true"></span>Adress</div>
        <div class="vn-object-page__information-box-metadata-item-value">Holmengatan 4, 602 32 Norrköping</div>
      </div>
      <div class="vn-object-page__information-map">
        <iframe src="https://www.google.com/maps/embed?pb=!1m18!1d519.86!2d16.18078509919739!3d58.5879991!2m3!1f0"></iframe>
      </div>`;

    it('plockar tid, plats, adress och koordinater', () => {
        const d = parseSearchAppDetail(HTML);
        expect(d.time).toBe('19:00–20:40');
        expect(d.venueName).toBe('Flygeln');
        expect(d.address).toBe('Holmengatan 4, 602 32 Norrköping');
        expect(d.coords).toEqual([58.5879991, 16.18078509919739]);
    });

    it('E-postadress förväxlas inte med Adress', () => {
        expect(parseSearchAppDetail(HTML).address).not.toContain('@');
    });

    it('koordinater utanför Sverige förkastas', () => {
        const foreign = HTML.replace('!2d16.18078509919739!3d58.5879991', '!2d-73.9857!3d40.7484');
        expect(parseSearchAppDetail(foreign).coords).toBeUndefined();
    });

    it('sida utan fälten → tomt objekt, inget kast', () => {
        expect(parseSearchAppDetail('<html><body><p>404</p></body></html>')).toEqual({});
    });
});

describe('pickCityFromVenue', () => {
    const CITIES = ['Köping', 'Arboga', 'Kungsör'];

    it('plockar orten ur venue-namnets suffix', () => {
        expect(pickCityFromVenue('Mötesplats Tallåsgården, Kungsör', CITIES, 'Köping')).toBe('Kungsör');
    });

    it('matchar orten var som helst i namnet', () => {
        expect(pickCityFromVenue('Arboga bibliotek', CITIES, 'Köping')).toBe('Arboga');
        expect(pickCityFromVenue('Medborgarhuset Arboga', CITIES, 'Köping')).toBe('Arboga');
    });

    it('faller tillbaka på defaultCity utan träff', () => {
        expect(pickCityFromVenue('Malmberga Loge', CITIES, 'Köping')).toBe('Köping');
        expect(pickCityFromVenue(undefined, CITIES, 'Köping')).toBe('Köping');
    });

    it('rör inte källor utan cities-lista', () => {
        expect(pickCityFromVenue('Arboga bibliotek', undefined, 'Eskilstuna')).toBe('Eskilstuna');
        expect(pickCityFromVenue('Arboga bibliotek', [], 'Eskilstuna')).toBe('Eskilstuna');
    });

    it('längsta träffen vinner när ett ortnamn är prefix till ett annat', () => {
        expect(pickCityFromVenue('Bygdegården i Västra Ämtervik', ['Ämtervik', 'Västra Ämtervik'], 'Sunne'))
            .toBe('Västra Ämtervik');
    });

    it('är skiftlägesokänslig', () => {
        expect(pickCityFromVenue('KÖPINGS STADSHOTELL', CITIES, 'Arboga')).toBe('Köping');
    });
});

describe('cleanCardTitle', () => {
    const OPTS = { titleStripRe: /^Evenemang\s+/i, stripVenue: true };

    it('tar bort både kategorietikett och venue-svans (vaggeryd.se)', () => {
        expect(cleanCardTitle('Evenemang Mareld - Piratlajv Berghems Lajvby, Skillingaryd', 'Berghems Lajvby, Skillingaryd', OPTS))
            .toBe('Mareld - Piratlajv');
        expect(cleanCardTitle('Evenemang Bokcirklar för ungdomar Vaggeryds bibliotek', 'Vaggeryds bibliotek', OPTS))
            .toBe('Bokcirklar för ungdomar');
    });

    it('rör inte titeln utan opt-in', () => {
        const raw = 'Evenemang Bio: Marsuplami Folkets hus i Vaggeryd';
        expect(cleanCardTitle(raw, 'Folkets hus i Vaggeryd')).toBe(raw);
    });

    it('behåller venue-namnet när det hör till titeln', () => {
        expect(cleanCardTitle('Konsert i Berghems Lajvby', 'Berghems Lajvby', OPTS))
            .toBe('Konsert i Berghems Lajvby');
    });

    it('kapar inte när för lite blir kvar', () => {
        expect(cleanCardTitle('Bio Folkets hus', 'Folkets hus', OPTS)).toBe('Bio Folkets hus');
    });

    it('matchar venue skiftlägesokänsligt och normaliserar blanksteg', () => {
        expect(cleanCardTitle('Evenemang  Shared   reading   VAGGERYDS BIBLIOTEK', 'Vaggeryds bibliotek', OPTS))
            .toBe('Shared reading');
    });

    it('klarar saknad venue', () => {
        expect(cleanCardTitle('Evenemang WIK-dagen 2026', undefined, OPTS)).toBe('WIK-dagen 2026');
    });
});

describe('mapPageApiItem', () => {
    const BASE = 'https://www.varmdo.se/upplevaochgora/evenemang.html';
    const ITEM = {
        id: '5.3a37c4d819e632d26612cf',
        displayName: 'Pratb&auml;nk p&aring; Gustavsg&aring;rden',
        URI: '/upplevaochgora/evenemang/pratbank.5.467d267619ed4689c71472.html',
        startDate: 1787832000000,
        endDate: 1787835600000,
        img: '/images/200.360bac7a19ed441e94fd67/fotoparken.jpg',
        text: 'Kom och prata bort en stund.',
    };

    it('läser epoch-ms som riktig tid', () => {
        const e = mapPageApiItem(ITEM, BASE, 'Gustavsberg')!;
        expect(e.startDate.getTime()).toBe(1787832000000);
        expect(e.endDate?.getTime()).toBe(1787835600000);
    });

    it('avkodar entiteter i titeln', () => {
        expect(mapPageApiItem(ITEM, BASE, 'Gustavsberg')!.title).toBe('Pratbänk på Gustavsgården');
    });

    it('gör URI och bild absoluta', () => {
        const e = mapPageApiItem(ITEM, BASE, 'Gustavsberg')!;
        expect(e.url).toBe('https://www.varmdo.se/upplevaochgora/evenemang/pratbank.5.467d267619ed4689c71472.html');
        expect(e.imageUrl).toBe('https://www.varmdo.se/images/200.360bac7a19ed441e94fd67/fotoparken.jpg');
    });

    it('struntar i sluttid som inte ligger efter starttid', () => {
        expect(mapPageApiItem({ ...ITEM, endDate: ITEM.startDate }, BASE, 'X')!.endDate).toBeUndefined();
        expect(mapPageApiItem({ ...ITEM, endDate: undefined }, BASE, 'X')!.endDate).toBeUndefined();
    });

    it('avvisar poster utan titel, URI eller giltig epoch', () => {
        expect(mapPageApiItem({ ...ITEM, displayName: '' }, BASE, 'X')).toBeNull();
        expect(mapPageApiItem({ ...ITEM, URI: undefined }, BASE, 'X')).toBeNull();
        expect(mapPageApiItem({ ...ITEM, startDate: 0 }, BASE, 'X')).toBeNull();
        expect(mapPageApiItem({ ...ITEM, startDate: undefined }, BASE, 'X')).toBeNull();
    });
});

describe('mapEventServiceItem', () => {
    const BASE = 'https://www.vansbro.se/arkiv/evenemang.html';
    const IT = {
        identifier: '5.4755fb0619b828d3dbd7cb0b',
        name: 'Vansbro Bio &ndash; Five Nights at Freddy&apos;s 2',
        uri: 'https://www.vansbro.se/arkiv/evenemang/evenemang/2026-01-08-vansbro-bio.html',
        startDate: '2026-01-09T21:00:00+01:00',
        endDate: '2026-01-09T22:44:00+01:00',
        startTime: '21:00',
        location: 'Medborgarhuset, Norra Allégatan 30, 78631 Vansbro',
        description: 'Skräckfenomenet är tillbaka.',
        image: { uri: 'https://www.vansbro.se/images/18.x/fnaf.jpg' },
    };

    it('läser ISO-datum med offset och full adress', () => {
        const e = mapEventServiceItem(IT, BASE, 'Vansbro')!;
        expect(e.startDate.toISOString()).toBe('2026-01-09T20:00:00.000Z');
        expect(e.endDate?.toISOString()).toBe('2026-01-09T21:44:00.000Z');
        expect(e.address).toBe('Medborgarhuset, Norra Allégatan 30, 78631 Vansbro');
        expect(e.city).toBe('Vansbro');
        expect(e.hasSpecificTime).toBe(true);
    });

    it('avkodar entiteter i titeln', () => {
        expect(mapEventServiceItem(IT, BASE, 'Vansbro')!.title).toBe("Vansbro Bio – Five Nights at Freddy's 2");
    });

    it('litar inte på klockslag utan startTime', () => {
        expect(mapEventServiceItem({ ...IT, startTime: '' }, BASE, 'X')!.hasSpecificTime).toBeUndefined();
    });

    it('avvisar poster utan namn, uri eller startDate', () => {
        expect(mapEventServiceItem({ ...IT, name: '' }, BASE, 'X')).toBeNull();
        expect(mapEventServiceItem({ ...IT, uri: undefined }, BASE, 'X')).toBeNull();
        expect(mapEventServiceItem({ ...IT, startDate: undefined }, BASE, 'X')).toBeNull();
        expect(mapEventServiceItem({ ...IT, startDate: 'aldrig' }, BASE, 'X')).toBeNull();
    });
});

describe('isMunicipalMeeting', () => {
    it('fångar nämnder och sammanträden i titeln', () => {
        expect(isMunicipalMeeting('Arbetsmarknads- och vuxenutbildningsnämnden sammanträder')).toBe(true);
        expect(isMunicipalMeeting('Kommunstyrelsen sammaträder')).toBe(true);
        expect(isMunicipalMeeting('Kommunfullmäktige')).toBe(true);
        expect(isMunicipalMeeting('Socialnämnden')).toBe(true);
        expect(isMunicipalMeeting('Årsmöte i föreningen')).toBe(true);
    });

    it('fångar dem via URL:en när titeln är intetsägande', () => {
        expect(isMunicipalMeeting('Möte', 'https://x.se/2026-08-10-kommunstyrelsen')).toBe(true);
        expect(isMunicipalMeeting('Möte', 'https://x.se/2026-08-10-sammantrade')).toBe(true);
    });

    it('släpper igenom publika event', () => {
        expect(isMunicipalMeeting('Schackklubb')).toBe(false);
        expect(isMunicipalMeeting('Open Mic Night med Mariama Jobe')).toBe(false);
        expect(isMunicipalMeeting('Promenad med korvgrillning')).toBe(false);
        expect(isMunicipalMeeting('Politiska ideologier – snabbkurs för förstagångsväljare')).toBe(false);
    });

    it('klarar både a och ä i stavningarna', () => {
        expect(isMunicipalMeeting('Barn- och utbildningsnamnden')).toBe(true);
        expect(isMunicipalMeeting('Barn- och utbildningsnämnden')).toBe(true);
    });
});

describe('bodyDescFromHtml', () => {
    const portlet = (inner: string) =>
        `<div class="sv-text-portlet-content">${inner}</div>`;

    it('tar längsta brödtext-blocket, inte rubrik-portleten', () => {
        const html =
            portlet('<h1>Naturpasset skog</h1>') +
            portlet('<p>Orientering i Kvarnskogen. Leta kontroller med hjälp av karta</p>');
        expect(bodyDescFromHtml(html, 'Naturpasset skog'))
            .toBe('Orientering i Kvarnskogen. Leta kontroller med hjälp av karta');
    });

    it('hoppar över translate-/lyssna-/cookie-krom', () => {
        const html =
            portlet('<p>Translate Use Google to translate the web site. We take no responsibility.</p>') +
            portlet('<p>Vill du lyssna på innehållet på webben? Tryck på knappen nedan.</p>') +
            portlet('<p>På denna webbplats använder vi cookies för att webbplatsen ska fungera bra.</p>') +
            portlet('<p>Krånglar din hörapparat? Vi hjälper dig direkt på plats med byte av slang.</p>');
        expect(bodyDescFromHtml(html, 'Drop-in hos hörselombuden'))
            .toBe('Krånglar din hörapparat? Vi hjälper dig direkt på plats med byte av slang.');
    });

    it('krom-frasen fäller inte riktiga beskrivningar med ordet kakor', () => {
        const html = portlet('<p>Vi bjuder på kaffe och kakor i bygdegården efter promenaden.</p>');
        expect(bodyDescFromHtml(html, 'Höstpromenad')).toContain('kaffe och kakor');
    });

    it('nästlade divar kapar inte blocket (djup-räknad avgränsning)', () => {
        const html = portlet(
            '<div id="Ingress"><!-- Ingress --></div>' +
            '<p class="vmkf-p">Hitta härliga fynd hos 20 säljare på 13 säljställen.<br><br>' +
            'Karta finns på www.bygdegardarna.se/tyringe</p>',
        );
        const desc = bodyDescFromHtml(html, 'Höstloppis i Arbogas södra trakter');
        expect(desc).toContain('Hitta härliga fynd');
        expect(desc).toContain('Karta finns på www.bygdegardarna.se/tyringe');
    });

    it('<br> blir radbrytning så vägbeskrivningar behåller sin form', () => {
        const html = portlet('<p>Vägbeskrivning från Arboga: åk mot Säterbo kyrka.<br>Vägbeskrivning från Eskilstuna: åk mot Västermo.</p>');
        expect(bodyDescFromHtml(html, 'x'))
            .toBe('Vägbeskrivning från Arboga: åk mot Säterbo kyrka.\nVägbeskrivning från Eskilstuna: åk mot Västermo.');
    });

    it('inget dugligt block → tom sträng', () => {
        expect(bodyDescFromHtml(portlet('<p>Kontakt</p>'), 'Event')).toBe('');
        expect(bodyDescFromHtml('<div class="annat">Lång text som inte ligger i en text-portlet alls, trettio+ tecken.</div>', 'Event')).toBe('');
    });
});

describe('mapCalendarListItem — Consids calendar-list-app (Vallentuna 15/11)', () => {
    const BASE = 'https://www.vallentuna.se/uppleva-och-gora/evenemang-och-motesplatser/evenemang';
    const item = {
        linkHtml: '<a href="/uppleva-och-gora/evenemang-och-motesplatser/evenemang/evenemang/2026-09-23-film-brand" class="con-event-archive__item-link">Film: Br&auml;nd</a>',
        fromDate: 'Söndag 15 november',
        fromDateIso: '2026-11-15',
        toDateIso: '',
        place: 'Kulturrummet, Vallentuna Kulturhus',
        categories: ['Film'],
        preamble: 'Välkommen på gratis film i Kulturhuset på Tema MAT!',
        image: { uri: '/images/200.61a7/1791202414674/Br%C3%A4nd%20liggande.webp' },
    };

    it('titel och adress ur linkHtml, plats och kategori ur kortet, datumet som lokal dag', () => {
        const ev = mapCalendarListItem(item, BASE, 'Vallentuna')!;
        expect(ev.title).toBe('Film: Bränd');
        expect(ev.url).toBe('https://www.vallentuna.se/uppleva-och-gora/evenemang-och-motesplatser/evenemang/evenemang/2026-09-23-film-brand');
        expect([ev.startDate.getFullYear(), ev.startDate.getMonth(), ev.startDate.getDate(), ev.startDate.getHours()]).toEqual([2026, 10, 15, 0]);
        expect(ev.endDate).toBeUndefined();
        expect(ev.venueName).toBe('Kulturrummet, Vallentuna Kulturhus');
        expect(ev.city).toBe('Vallentuna');
        expect(ev.classifyHints).toBe('Film');
        expect(ev.description).toContain('gratis film');
        expect(ev.imageUrl).toBe('https://www.vallentuna.se/images/200.61a7/1791202414674/Br%C3%A4nd%20liggande.webp');
    });

    it('slutdatum bara när det ligger efter startdagen', () => {
        expect(mapCalendarListItem({ ...item, toDateIso: '2026-11-17' }, BASE, 'Vallentuna')!.endDate?.getDate()).toBe(17);
        expect(mapCalendarListItem({ ...item, toDateIso: '2026-11-15' }, BASE, 'Vallentuna')!.endDate).toBeUndefined();
    });

    it('en webbadress i platsfältet är ingen lokal', () => {
        expect(mapCalendarListItem({ ...item, place: 'www.vallentuna.se' }, BASE, 'Vallentuna')!.venueName).toBeUndefined();
        expect(mapCalendarListItem({ ...item, place: 'https://teams.microsoft.com/x' }, BASE, 'Vallentuna')!.venueName).toBeUndefined();
        expect(mapCalendarListItem({ ...item, place: 'Vallentuna Teater' }, BASE, 'Vallentuna')!.venueName).toBe('Vallentuna Teater');
    });

    it('kort utan titel, länk eller giltigt datum hoppas', () => {
        expect(mapCalendarListItem({ ...item, linkHtml: '<a class="x"></a>' }, BASE, undefined)).toBeNull();
        expect(mapCalendarListItem({ ...item, fromDateIso: '' }, BASE, undefined)).toBeNull();
        expect(mapCalendarListItem({ ...item, fromDateIso: '2026-02-30' }, BASE, undefined)).toBeNull();
        expect(mapCalendarListItem({}, BASE, undefined)).toBeNull();
    });
});

// Källgranskningen 28/11 (#300): fyra kommuner gav "0 event (count=N)" för att
// posterna hade en form mappern inte kände. Posterna nedan är hämtade ur svaren.
describe('mapSoleilItem — formerna C till F', () => {
    it('C, Gällivare: start.fullDate + start.time, bild som objekt', () => {
        const ev = mapSoleilItem({
            id: '5_54621bb91a01f6d5d8c70b6b', title: 'Ahmed Berhan - Stand up i Gällivare',
            uri: '/arkiv/evenemang/2026/2026-12-04-ahmed-berhan---stand-up-i-gallivare',
            start: { fullDate: '2026-12-04', time: '19:00' }, end: { fullDate: '2026-12-04', time: '00:00' },
            image: { uri: '/images/200.x/Ahmed_Berhan_webb.jpg' }, desc: 'Stand up',
        }, 'https://gallivare.se/uppleva-och-gora/evenemang', 'Gällivare')!;
        expect(ev.startDate).toEqual(new Date(2026, 11, 4, 19, 0));
        expect(ev.hasSpecificTime).toBe(true);
        expect(ev.endDate).toBeUndefined();
        expect(ev.url).toBe('https://gallivare.se/arkiv/evenemang/2026/2026-12-04-ahmed-berhan---stand-up-i-gallivare');
        expect(ev.imageUrl).toBe('https://gallivare.se/images/200.x/Ahmed_Berhan_webb.jpg');
    });

    it('D, Lindesberg: start.full med klockslag, orten som lista i fields', () => {
        const ev = mapSoleilItem({
            title: 'Julmarknad i Fellingsbro', uri: '/evenemang/arkiv/julmarknad-i-fellingsbro',
            start: { full: '2026-11-29T11:00', time: '11.00' }, end: { full: '2026-11-29T15:00', time: '15.00' },
            fields: [{ id: 'sol.event.location', value: 'Folkhögskolan' }, { id: 'sol.event.locationCities', value: ['Fellingsbro'] }],
        }, 'https://visitlindesberg.se/evenemang', 'Lindesberg')!;
        expect(ev.startDate).toEqual(new Date(2026, 10, 29, 11, 0));
        expect(ev.endDate).toEqual(new Date(2026, 10, 29, 15, 0));
        expect(ev.venueName).toBe('Folkhögskolan');
        expect(ev.city).toBe('Fellingsbro');
    });

    it('D, heldag: full är bara dagen', () => {
        const ev = mapSoleilItem({ title: 'Vinterutställning', uri: '/evenemang/arkiv/vinter', start: { full: '2027-03-05' } },
            'https://visitlindesberg.se/evenemang', 'Lindesberg')!;
        expect(ev.startDate).toEqual(new Date(2027, 2, 5));
        expect(ev.hasSpecificTime).toBeUndefined();
    });

    it('E, Enköping: full är dagen, time bär klockan, 00:00 är heldag, orten i city', () => {
        const base = 'https://enkoping.se/upplev-enkoping/evenemang/evenemangskalender.html';
        const ev = mapSoleilItem({ title: 'Stickcafé', uri: '/x/lista/stickcafe.html', city: 'Örsundsbro',
            start: { full: '2026-12-02', time: '17:00' }, end: { full: '2026-12-02', time: '23:59' } }, base, 'Enköping')!;
        expect(ev.startDate).toEqual(new Date(2026, 11, 2, 17, 0));
        expect(ev.city).toBe('Örsundsbro');
        const allDay = mapSoleilItem({ title: 'Julskyltning', uri: '/x/lista/julskyltning.html', start: { full: '2026-12-06', time: '00:00' } }, base, 'Enköping')!;
        expect(allDay.hasSpecificTime).toBeUndefined();
        expect(allDay.city).toBe('Enköping');
    });

    it('F, Kalmar (CGI): name, absolut url, date/time.start.machine, venue', () => {
        const ev = mapSoleilItem({
            id: '5.34e2', name: 'Adventsuppvisning av drillarna på kulturskolan',
            uri: '/arkiv/evenemang/arkiv---2026/adventsuppvisning.html',
            url: 'https://kalmar.se/arkiv/evenemang/arkiv---2026/adventsuppvisning.html',
            date: { start: { machine: '2026-11-28' }, end: { machine: '2026-11-28' } },
            time: { start: { machine: '16:00' } }, venue: 'Kulturhuset Strömmen', preamble: 'Drillflickorna visar upp sig.',
            image: { url: 'https://kalmar.se/images/18.x/drill.jpg' },
        }, 'https://kalmar.se/arkiv/evenemang.html', 'Kalmar')!;
        expect(ev.title).toBe('Adventsuppvisning av drillarna på kulturskolan');
        expect(ev.startDate).toEqual(new Date(2026, 10, 28, 16, 0));
        expect(ev.venueName).toBe('Kulturhuset Strömmen');
        expect(ev.description).toBe('Drillflickorna visar upp sig.');
        expect(ev.imageUrl).toBe('https://kalmar.se/images/18.x/drill.jpg');
    });
});

describe('mapCalendarListItem — form B (Mölndal, calendar-listning)', () => {
    const BASE = 'https://www.molndal.se/evenemang';
    const item = {
        title: 'Träffa tomten och julfirande på torget', uri: '/evenemang/evenemang/2026-04-28-traffa-tomten-och-julfirande-pa-torget',
        id: '5.669609c219dcad410ad7a7a_1795820400000', sortTime: 1795820400000,
        startDate: '2026-11-28', endDate: '2026-11-28', startTime: '11.00', place: 'Mölndals torg',
        imageUri: '/images/200.x/tomten.webp', canceled: 'no',
    };

    it('en adress per tillfälle, byggd som webappen gör', () => {
        const ev = mapCalendarListItem(item, BASE, 'Mölndal')!;
        expect(ev.url).toBe('https://www.molndal.se/evenemang/evenemang/2026-04-28-traffa-tomten-och-julfirande-pa-torget?selectedDate=2026-11-28&startTime=11:00');
        expect(ev.startDate).toEqual(new Date(2026, 10, 28, 11, 0));
        expect(ev.hasSpecificTime).toBe(true);
        expect(ev.venueName).toBe('Mölndals torg');
        expect(ev.imageUrl).toBe('https://www.molndal.se/images/200.x/tomten.webp');
    });

    it('utan klockslag: bara dagen i adressen. Inställt sparas inte', () => {
        const ev = mapCalendarListItem({ ...item, startTime: undefined }, BASE, 'Mölndal')!;
        expect(ev.url.endsWith('?selectedDate=2026-11-28')).toBe(true);
        expect(ev.hasSpecificTime).toBeUndefined();
        expect(mapCalendarListItem({ ...item, canceled: 'yes' }, BASE, 'Mölndal')).toBeNull();
    });
});

describe('mapSearchAppHit — Jönköpings fältnamn (volunteer-list)', () => {
    const BASE = 'https://www.jonkoping.se/evenemangskalender/evenemangskalender';
    const WIN = new Date(2026, 10, 28);
    const NOW = new Date(2026, 10, 28, 12, 0);

    it('ISO-start, lokal och ort ur location, koordinater ur locationCoordinates', () => {
        const ev = mapSearchAppHit({
            id: '5.288bb0df1a1a174f688833', title: 'BE LIKE WATER - DEMOKRATISK SALONG', dateText: '17 dec',
            structuredStartDate: '2026-12-17T11:00:00+01:00', structuredEndDate: '2026-12-17T17:00:00+01:00',
            preamble: 'I Österängens konsthalls fjärde demokratiska salong.', time: '11.00 – 17.00',
            url: 'https://www.jonkoping.se/evenemangskalender/evenemangskalender/evenemang/belikewater.5.288.html',
            imageUrl: 'https://www.jonkoping.se/images/18.x/eventimage.jpg',
            location: 'Österängens konsthall, Jönköping', locationCoordinates: '57.78682559999999, 14.243184',
            categories: ['Konst', 'Utställning'],
        }, BASE, 'Jönköping', WIN, NOW)!;
        expect(ev.startDate.toISOString()).toBe('2026-12-17T10:00:00.000Z');
        expect(ev.endDate?.toISOString()).toBe('2026-12-17T16:00:00.000Z');
        expect(ev.hasSpecificTime).toBe(true);
        expect(ev.venueName).toBe('Österängens konsthall');
        expect(ev.city).toBe('Jönköping');
        expect(ev.coords).toEqual([57.78682559999999, 14.243184]);
        expect(ev.description).toContain('demokratiska salong');
        expect(ev.imageUrl).toBe('https://www.jonkoping.se/images/18.x/eventimage.jpg');
    });

    it('pågående serie ankras på fönstrets start, utan klockslag', () => {
        const ev = mapSearchAppHit({
            title: 'Språkcafé', url: 'https://www.jonkoping.se/x/sprakcafe', time: '17.00 – 18.30',
            structuredStartDate: '2026-08-27T17:00:00+02:00', structuredEndDate: '2026-12-17T18:30:00+01:00',
            location: 'Stadsbiblioteket Jönköping, Jönköping',
        }, BASE, 'Jönköping', WIN, NOW)!;
        expect(ev.startDate).toEqual(WIN);
        expect(ev.hasSpecificTime).toBeUndefined();
        expect(ev.venueName).toBe('Stadsbiblioteket Jönköping');
    });
});

// Websteps kalenderappar (28/11 2026, #300): Solna, Båstad, Laholm.
describe('mapWebstepArticle', () => {
    it('Solna: ingen egen adress, byggs av listsidan + titel + dag; lokal tid utan zon', () => {
        const ev = mapWebstepArticle({
            title: 'Öppna guidningar i Gamla Filmstaden', ingress: 'Guidningar varje söndag klockan 14.00.',
            start: '2026-11-29T14:00:00', end: '2026-11-29T15:00:00', place: 'Gamla Filmstaden',
        }, 'https://www.solna.se/uppleva--gora/evenemang', 'Solna')!;
        expect(ev.url).toBe('https://www.solna.se/uppleva--gora/evenemang#oppna-guidningar-i-gamla-filmstaden-2026-11-29');
        expect(ev.startDate).toEqual(new Date(2026, 10, 29, 14, 0));
        expect(ev.endDate).toEqual(new Date(2026, 10, 29, 15, 0));
        expect(ev.hasSpecificTime).toBe(true);
        expect(ev.venueName).toBe('Gamla Filmstaden');
        expect(ev.description).toBe('Guidningar varje söndag klockan 14.00.');
    });

    it('Båstad: dagen ur startDate (JS-datumsträng), klockslaget ur startTime, bild ur <img>', () => {
        const ev = mapWebstepArticle({
            title: 'Språkkafé', url: '/uppleva-och-gora/evenemang/evenemang/2026-09-01-sprakkafe.html',
            startDate: 'Tue Dec 01 2026 14:30:00 GMT+0100 (CET)', endDate: '2026-12-01', startTime: '12:30', endTime: '14:00',
            place: 'Båstads bibliotek', image: '<img src="/images/200.x/sprak.webp" loading="lazy" alt="x" class="sv-noborder">',
        }, 'https://www.bastad.se/uppleva-och-gora/evenemang.html', 'Båstad')!;
        expect(ev.startDate).toEqual(new Date(2026, 11, 1, 12, 30));
        expect(ev.endDate).toEqual(new Date(2026, 11, 1, 14, 0));
        expect(ev.url).toBe('https://www.bastad.se/uppleva-och-gora/evenemang/evenemang/2026-09-01-sprakkafe.html');
        expect(ev.imageUrl).toBe('https://www.bastad.se/images/200.x/sprak.webp');
    });

    it('Laholm: dag utan klocka + startTime; tomt startTime ger heldag', () => {
        const base = 'https://visitlaholm.se/evenemang/evenemangskalender';
        const ev = mapWebstepArticle({ title: 'Lucia i Höks', url: '/evenemang/evenemangskalender/evenemang/2026-11-19-lucia-i-hoks',
            startDate: '2026-12-11', endDate: '2026-12-11', startTime: '18:00', endTime: null, place: 'Ränneslövs kyrka' }, base, 'Laholm')!;
        expect(ev.startDate).toEqual(new Date(2026, 11, 11, 18, 0));
        expect(ev.venueName).toBe('Ränneslövs kyrka');
        const allDay = mapWebstepArticle({ title: 'Utställning', url: '/x/utstallning', startDate: '2026-12-11', endDate: '2026-12-20', startTime: null }, base, 'Laholm')!;
        expect(allDay.hasSpecificTime).toBeUndefined();
        expect(allDay.endDate).toEqual(new Date(2026, 11, 20, 23, 59));
    });

    it('utan titel eller datum: null', () => {
        expect(mapWebstepArticle({ title: '', startDate: '2026-12-11' }, 'https://x.se/k', 'X')).toBeNull();
        expect(mapWebstepArticle({ title: 'Något' }, 'https://x.se/k', 'X')).toBeNull();
    });
});

// HiQ:s event-calendar-new (Västerås 28/11 2026, #300).
describe('mapHiqSearchEvent', () => {
    const base = 'https://www.vasteras.se/kalender.html';
    it('dag och klockslag i lokal tid, rotrelativ adress och bild blir absoluta, stadsdelen blir ingen lokal', () => {
        const ev = mapHiqSearchEvent({
            title: 'Jul på Vallby med gammaldags julmarknad',
            url: '/kalender/kalenderhandelser/2026-11-17-jul-pa-vallby-med-gammaldags-julmarknad.html',
            dateStart: '2026-11-28', dateTimeStart: '2026-11-28 11:00', dateEnd: '2026-11-29',
            startTime: '11.00', endTime: '16.00', location: 'Centrala staden', image: '/images/18.x/julmarknad%201.jpg',
        }, base, 'Västerås')!;
        expect(ev.url).toBe('https://www.vasteras.se/kalender/kalenderhandelser/2026-11-17-jul-pa-vallby-med-gammaldags-julmarknad.html');
        expect(ev.startDate).toEqual(new Date(2026, 10, 28, 11, 0));
        expect(ev.endDate).toEqual(new Date(2026, 10, 29, 16, 0));
        expect(ev.hasSpecificTime).toBe(true);
        expect(ev.venueName).toBeUndefined();
        expect(ev.city).toBe('Västerås');
        expect(ev.imageUrl).toBe('https://www.vasteras.se/images/18.x/julmarknad%201.jpg');
    });

    it('utan startTime: klockan ur dateTimeStart; utan klocka alls: heldag', () => {
        const ev = mapHiqSearchEvent({ title: 'A', url: '/k/a.html', dateStart: '2026-12-03', dateTimeStart: '2026-12-03 12:15' }, base, 'Västerås')!;
        expect(ev.startDate).toEqual(new Date(2026, 11, 3, 12, 15));
        const allDay = mapHiqSearchEvent({ title: 'B', url: '/k/b.html', dateStart: '2026-12-03', dateEnd: '2026-12-06' }, base, 'Västerås')!;
        expect(allDay.hasSpecificTime).toBe(false);
        expect(allDay.endDate).toEqual(new Date(2026, 11, 6, 23, 59));
    });

    it('samma dag utan sluttid: inget slut; saknad titel eller dag: null', () => {
        expect(mapHiqSearchEvent({ title: 'C', url: '/k/c.html', dateStart: '2026-12-03', dateEnd: '2026-12-03', startTime: '10.00' }, base, 'V')!.endDate).toBeUndefined();
        expect(mapHiqSearchEvent({ title: '', url: '/k/d.html', dateStart: '2026-12-03' }, base, 'V')).toBeNull();
        expect(mapHiqSearchEvent({ title: 'E', url: '/k/e.html' }, base, 'V')).toBeNull();
    });
});

// Limeparks filterable list (Vingåker, Tierp 28/11 2026, #300).
describe('Limeparks filterable list', () => {
    const base = 'https://vingaker.se/visit-vingaker/evenemangskalender';
    it('extractInitialState: klamrar och citattecken inne i listHtml bryter inte av objektet', () => {
        const html = `<script>AppRegistry.registerInitialState('12.abc',{"totalCount":2,"listHtml":"<li>{ \\"x\\" }</li>","items":[{"name":"A"}]});</script>`;
        const st = extractInitialState(html, '12.abc');
        expect(st.totalCount).toBe(2);
        expect(st.items[0].name).toBe('A');
        expect(extractInitialState(html, '12.annan')).toBeNull();
    });

    it('lokal ur listHtml per adress', () => {
        const lh = '<ul><li class="lp-filterable-list-item"><a href="/visit-vingaker/evenemangskalender/kalender/a">A</a>'
            + '<span class="lp-filterable-list-item-location">Vingåkers biograf</span></li>'
            + '<li class="lp-filterable-list-item"><a href="/x/b">B</a></li></ul>';
        const m = limeLocationsFromListHtml(lh, base);
        expect(m.get('https://vingaker.se/visit-vingaker/evenemangskalender/kalender/a')).toBe('Vingåkers biograf');
        expect(m.size).toBe(1);
    });

    it("datespan: start och slut ur tidsstämplarna, gatuadress blir adress", () => {
        const start = new Date(2026, 10, 29, 10, 0).getTime();
        const ev = mapLimeListItem({
            name: 'Nyöppning av Marielunds hem &amp; antik', link: '/visit-vingaker/evenemangskalender/kalender/2026-11-25-nyoppning',
            date: { type: 'datespan', startDate: { timestamp: start }, endDate: { timestamp: start + 3 * 3600_000 } },
            image: { url: '/images/200.x/a.webp' },
        }, base, 'Vingåker', 'Skolgatan 13, ingång från Erik Dahlbergsvägen')!;
        expect(ev.title).toBe('Nyöppning av Marielunds hem & antik');
        expect(ev.startDate).toEqual(new Date(2026, 10, 29, 10, 0));
        expect(ev.endDate).toEqual(new Date(2026, 10, 29, 13, 0));
        expect(ev.hasSpecificTime).toBe(true);
        expect(ev.address).toBe('Skolgatan 13, ingång från Erik Dahlbergsvägen');
        expect(ev.venueName).toBeUndefined();
        expect(ev.imageUrl).toBe('https://vingaker.se/images/200.x/a.webp');
    });

    it('single: dagen ur date.timestamp; midnatt är heldag; lokal utan siffror blir lokal', () => {
        const ev = mapLimeListItem({ name: 'Språkcafé', link: '/k/sprakcafe.5.1.html',
            date: { type: 'single', timestamp: new Date(2026, 11, 1, 0, 0).getTime() } }, 'https://www.tierp.se/k.html', 'Tierp', 'Kulturhuset Möbeln')!;
        expect(ev.hasSpecificTime).toBe(false);
        expect(ev.venueName).toBe('Kulturhuset Möbeln');
        expect(ev.url).toBe('https://www.tierp.se/k/sprakcafe.5.1.html');
        expect(mapLimeListItem({ name: 'X', link: '/k/x', date: { type: 'single' } }, base, 'V')).toBeNull();
    });
});
