/**
 * venueFixes.ts — manuellt VERIFIERADE koordinater för platser som geokodats
 * fel (buggrapporter). Nattkedjan kör apply-venue-fixes.ts som idempotent:
 *   1. upsertar varje namn i known_venues (→ kandidat 0 i geocodeVenueSweden,
 *      så FRAMTIDA event på platsen geokodas rätt direkt),
 *   2. rensar geocode_cache-rader som matchar namnen (90-dagars felträffar
 *      annars kvar och vinner över nya uppslag i no-nearCity-vägen),
 *   3. flyttar BEFINTLIGA framtida event vars locationName matchar exakt
 *      (SQLite + Firestore via stamped).
 *
 * Det här är rätt hem för "kartnålen står i skogen"-rapporter — samma klass
 * som PARISH_CITY_ALIAS i repair-misplaced-geo (Sundsvall-tråden 6/8), men
 * för enskilda venues: en rad här i stället för ett oneoff-skript per rapport.
 * Koordinaten ska vara KONTROLLERAD mot källa (sajt/karta), inte gissad.
 */

export interface VenueFix {
    /** locationName-värden som hör till platsen — matchas EXAKT (trim +
     *  case-okänsligt). Exakt, inte substring: "Saga" får inte suga åt sig
     *  landets alla Saga-biografer. */
    names: string[];
    /** Stad för known_venues-radens cross-city-skydd. */
    city: string;
    lat: number;
    lng: number;
    /** Varifrån koordinaten kommer + vilken rapport som föranledde fixen. */
    note: string;
    /** Märkningen eventen får. Standard 'poi' (huset självt); 'gata' när
     *  punkten bara är verifierad till gata/kvarter (julkryssningens kaj). */
    precision?: 'poi' | 'gata';
    /** Bara event som redan står inom så många km flyttas. För gatuadresser
     *  som namn ("Nygatan 6" finns i varannan stad): en namne i en annan
     *  ort får inte dras till Växjö. Utan fältet flyttas alla träffar —
     *  Väven-fixen ska just hämta hem event som hamnat 40 mil bort. */
    withinKm?: number;
}

/** Gäller fixen ett event på den här punkten? Event utan koordinater: ja. */
export function fixAppliesAt(fix: VenueFix, lat: number | null | undefined, lng: number | null | undefined): boolean {
    if (!fix.withinKm || !lat || !lng) return true;
    const rad = (d: number) => (d * Math.PI) / 180;
    const dLat = rad(fix.lat - lat), dLng = rad(fix.lng - lng);
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(lat)) * Math.cos(rad(fix.lat)) * Math.sin(dLng / 2) ** 2;
    return 2 * 6371 * Math.asin(Math.sqrt(h)) <= fix.withinKm;
}

export const VENUE_FIXES: VenueFix[] = [
    {
        // Biografen Bio 3:an i Småstaden-gallerian, Hamngatan 52, Piteå.
        // Tre salonger (Saga/Röda Kvarn/Metropol) — samma byggnad, men
        // Tickster-eventen geokodades åt tre håll: Saga → en namne i skogen
        // 12 km SV om stan, Metropol → stadscentroiden, Röda Kvarn → en
        // tredje punkt. Rapport 27/8 ("salongen Saga ligger i skogen").
        // Koordinat: Småstaden/Hamngatan 52 (biograf-registerposter).
        names: ['Saga - Bio 3:an', 'Röda Kvarn - Bio 3:an', 'Metropol - Bio 3:an', 'Bio 3:an'],
        city: 'Piteå',
        lat: 65.32058,
        lng: 21.47594,
        note: 'Bio 3:an, Hamngatan 52 (Småstaden), Piteå — rapport 27/8, Saga-salongen låg i skogen',
    },
    {
        // Kollektivet Livet (Stadsgårdsterminalen/gamla Birkaterminalen,
        // Stadsgårdsleden 19, Södermalm). TRE källor, TRE koordinater ~760 m
        // isär (rapport 10/9: samma konsert på två brickor "några hundra
        // meter ifrån"): egna sajten geokodades till Slussen (18.0712),
        // Nortic till Fotografiska-kvarteret (18.0846), Tickster nästan rätt.
        // Koordinat: OSM:s egen POI för scenen (node "Kollektivet Livet").
        names: [
            'Kollektivet Livet', 'Kollektivet Livet, Stockholm',
            'Kollektivet Livet Bar & Scen',
            'Kollektivet Livet (Lilla Scen)', 'Lilla Scen, Kollektivet Livet',
            'Kollektivet Livet (Stora scen)', 'Stora Scen, Kollektivet Livet',
            'Stora scen, Kollektivet Livet',
            'Kollektivet Livet (KL Terrassen)', 'KL Terrassen, Kollektivet Livet',
            'Hallen, Kollektivet Livet',
        ],
        city: 'Stockholm',
        lat: 59.31931,
        lng: 18.07831,
        note: 'Kollektivet Livet, Stadsgårdsleden 19 (OSM-POI) — rapport 10/9, tre källor spretade Slussen↔Fotografiska',
    },
    {
        // Kulturhuset Väven i Umeå. FB-rapport 25/9 (Skönsmon-gruppen, "event
        // 50 mil härifrån"): "Christoffer Nyqvist – Umeå, Väven" kom in via
        // Sundsvalls sök-kö, ankrades på Sundsvall och Nominatim hittade en
        // Väven-namne där (62.4067, 17.3348); "Program i Väven" (Vävens egen
        // programserie) låg samtidigt på Karlstads mittpunkt. Bara Umeå-huset
        // heter så. Koordinat: samma punkt som källornas korrekt geokodade
        // Väven-event ("Umeå, Väven" / "Väven, Vävenscenen, Umeå").
        names: ['Väven', 'Program i Väven'],
        city: 'Umeå',
        lat: 63.8256568,
        lng: 20.2630745,
        note: 'Kulturhuset Väven, Umeå — FB-rapport 25/9 (Skönsmon), "Väven" ur Sundsvalls-kön fick en namne i Sundsvall',
    },
    {
        // Ordenshuset (IOGT-NTO), Skolgatan 48, Umeå. FB-kritik 30/9 ("Det
        // händer i Umeå": "inget från Ordenshuset"): FB-eventen ("Ordenshuset
        // Umeå", swingkvällarna) låg på 0,0 och syntes aldrig; Ticksters
        // "Ordenshuset, Umeå" låg på den delade Umeå-punkten (63.8281, 20.2609).
        // Bara "Ordenshuset" räcker inte — namnet finns i Skutskär, Vitsand m.fl.
        // Koordinat: företagskatalogens (cylex) punkt för Skolgatan 48.
        names: ['Ordenshuset Umeå', 'Ordenshuset, Umeå'],
        city: 'Umeå',
        lat: 63.8274329,
        lng: 20.258368,
        note: 'Ordenshuset, Skolgatan 48, Umeå — FB-kritik 30/9, swingkvällarna låg på 0,0',
    },
    {
        // Ersboda Folkets Hus, Byttgränd 13 (Östra Ersboda centrum), Umeå.
        // Samma FB-tråd 30/9 ("inget från Ersboda Folkets Hus"): 12 av 13
        // Tickster-event (fredags-/lördagsdanserna) låg på den delade
        // Umeå-punkten (63.8281, 20.2609) ~5 km från huset.
        // Koordinat: Wikidata Q19631631 (63°51'28.148"N 20°20'8.362"E) — samma
        // punkt som det enda redan korrekt placerade Ersboda-eventet.
        names: ['Ersboda Folkets Hus', 'Ersboda Folketshus'],
        city: 'Umeå',
        lat: 63.857819,
        lng: 20.335656,
        note: 'Ersboda Folkets Hus, Byttgränd 13, Umeå — Wikidata Q19631631; FB-kritik 30/9, danserna låg mitt i stan',
    },
    {
        // Kulturhuset Saga (gamla Sagabiografen), Storgatan 52, Torshälla.
        // FB 30/9 ("Evenemang i Sörmland", ägarens egen affisch): Ticksters
        // "Kulturhuset Saga Torshälla" (Knogjärn, G&T-provningen, The Crown)
        // låg på Eskilstunas stadspunkt (59.3717, 16.5051) ~6 km bort —
        // Tickster anger kommunen som stad och geokodningen föll tillbaka på
        // kommuncentroiden. Bara Torshälla-kvalificerade namn: "Saga" och
        // "Kulturhuset Saga" finns på fler orter.
        // Koordinat: KultuNauts platsregister (Storgatan 52, 59.4235/16.4709),
        // ~230 m från Torshällas ortpunkt (Wikidata Q21608335) — i gamla stan.
        names: [
            'Kulturhuset Saga Torshälla', 'Kulturhuset Saga, Torshälla',
            'Saga Torshälla', 'Saga, Torshälla',
            'Saga Salongen Torshälla', 'Saga Salongen, Torshälla', 'Sagasalongen Torshälla',
        ],
        city: 'Eskilstuna',
        lat: 59.4235,
        lng: 16.4709,
        note: 'Kulturhuset Saga, Storgatan 52, Torshälla (KultuNaut) — FB 30/9, Tickster-eventen låg på Eskilstunas stadspunkt',
    },
    {
        // Isaberg Mountain Resort, Hestra. Visit Isabergsregionens "Plats"-fält
        // (28/9) geokodades till en punkt vid Kisa, 60 km bort.
        // Koordinat: OSM-noden "Isaberg Mountain Resort, Transporten, Hestra".
        names: ['Isaberg Mountain Resort'],
        city: 'Hestra',
        lat: 57.4349124,
        lng: 13.609752,
        note: 'Isaberg Mountain Resort, Hestra — OSM; Visit Isabergsregionen 28/9 hamnade vid Kisa',
    },
    {
        // Gislesalen i Musikskolan, Södra Storgatan 34, Gislaved. Visit Isaberg-
        // regionens platstext geokodades till Storgatan i Anderstorp (28/9).
        // Koordinat: Gislaveds Symfoniorkesters egen källkoordinat för salen.
        names: ['Gislesalen S Storgatan 34 Gislaved (Musikskolan)', 'Gislesalen, Musikskolan', 'Gislesalen'],
        city: 'Gislaved',
        lat: 57.29895,
        lng: 13.53051,
        note: 'Gislesalen/Musikskolan, Gislaved — orkesterns källkoordinat; Visit Isabergsregionen 28/9 hamnade i Anderstorp',
    },

    // ─── Hockeyarenor (28/9) ────────────────────────────────────────────────
    // stats.swehockey.se och sportality-ligorna ger BARA arenanamnet — ingen
    // ort, ingen koordinat. Sponsornamnen (Wibe Arena, VBO Arena, Coop
    // Norrbotten Arena …) finns inte i OSM, och utan ort kan runnern inte
    // stads-ankra frågan: 122 kommande SHL-/HockeyAllsvenskan-matcher låg på
    // 0,0 och syntes aldrig på kartan. Varje koordinat nedan är OSM-objektet
    // för hallen, korskollad mot HockeyAllsvenskans egna arenakoordinater
    // (hockeyallsvenskan.se/pages/matcher, homeTeam.arenaLatitude/-Longitude)
    // där laget spelar i HA — samstämmiga inom ~100 m.
    {
        names: ['Be-Ge Hockey Center', 'Be Ge Hockeycenter'],
        city: 'Oskarshamn',
        lat: 57.2637799,
        lng: 16.4361222,
        note: 'Be-Ge Hockey Center, Döderhultsvägen 5, Oskarshamn — OSM-nod 10144549589 + HA-ligans koordinat; swehockey-matcherna låg på 0,0 (28/9)',
    },
    {
        // Almtunas hemmahall. swehockey skriver "Gränby Ishallar A-hall",
        // HA-sajten "Gränby ishall".
        names: ['Gränby Ishallar A-hall', 'Gränby Ishallar', 'Gränby ishall'],
        city: 'Uppsala',
        lat: 59.8802371,
        lng: 17.6565848,
        note: 'Gränby ishallar, Råbyvägen 71, Uppsala — OSM-way 98822088 + HA-ligans koordinat; swehockey-matcherna låg på 0,0 (28/9)',
    },
    {
        // Mora IK:s hall — samma byggnad under flera sponsornamn: HA-sajten
        // säger venue "Wibe Arena" men teamArena "Smidjegrav Arena"; OSM
        // kallar den "Jalas Arena" (Hantverkaregatan).
        names: ['Wibe Arena', 'Smidjegrav Arena'],
        city: 'Mora',
        lat: 61.0069827,
        lng: 14.5308656,
        note: 'Wibe Arena (f.d. Smidjegrav/Jalas Arena), Hantverkaregatan 31, Mora — OSM-relation 15514912 + HA-ligans koordinat; låg på 0,0 (28/9)',
    },
    {
        // Luleå HF:s hall i Bergviken (gamla Delfinen). OSM: "Coop Arena";
        // Nominatim hittar inte "Coop Norrbotten Arena" och ett nearCity-
        // uppslag i Skellefteå-kön gav Skellefteås ortcentroid.
        names: ['Coop Norrbotten Arena'],
        city: 'Luleå',
        lat: 65.5978683,
        lng: 22.1482751,
        note: 'Coop Norrbotten Arena, Delfingatan/Bergviken, Luleå — OSM-way 155814842 ("Coop Arena"); SHL/SDHL-matcherna låg på 0,0 (28/9)',
    },
    {
        names: ['VBO Arena', 'Vimmerby Ishall'],
        city: 'Vimmerby',
        lat: 57.671908,
        lng: 15.8715516,
        note: 'VBO Arena (OSM "Vimmerby Ishall"), Kungsgatan 52, Vimmerby — OSM-way 268022311 + HA-ligans koordinat; låg på 0,0 (28/9)',
    },
    {
        names: ['Hägglunds Arena'],
        city: 'Örnsköldsvik',
        lat: 63.283881,
        lng: 18.7249665,
        note: 'Hägglunds Arena, Viktoriaesplanaden 1, Örnsköldsvik — OSM-way 93485452 + HA-ligans koordinat; swehockey-matcherna låg på 0,0 (28/9)',
    },
    {
        names: ['Hatstore Arena'],
        city: 'Kalmar',
        lat: 56.6681999,
        lng: 16.347558,
        note: 'Hatstore Arena, Kalmar — OSM-way 875517753 (ice_rink) + HA-ligans koordinat; swehockey-matcherna låg på 0,0 (28/9)',
    },
    {
        names: ['Visby Ishall'],
        city: 'Visby',
        lat: 57.6262402,
        lng: 18.329611,
        note: 'Visby ishall, Rävhagen, Visby — OSM-way 9357257 + HA-ligans koordinat; swehockey-matcherna låg på 0,0 (28/9)',
    },
    {
        // SDE Hockeys hemmahall (SDHL).
        names: ['Enebybergs Ishall', 'Enebybergshallen'],
        city: 'Danderyd',
        lat: 59.4253473,
        lng: 18.0277713,
        note: 'Enebybergshallen (sport=ice_hockey), Enebybergs IP, Danderyd — OSM-way 20907879; SDHL-matchen låg på 0,0 (28/9)',
    },
    {
        // "Östersund Arena Hall A" (swehockey) geokodades till en ortcentroid
        // 4,5 km söder om hallen; HA-sajtens "Östersund Arena" låg redan rätt.
        names: ['Östersund Arena Hall A', 'Östersund Arena'],
        city: 'Östersund',
        lat: 63.196044,
        lng: 14.6609381,
        note: 'Östersund Arena, Lugnvik, Östersund — OSM-way 451773679 + HA-ligans koordinat; swehockey-namnet låg på ortcentroiden (28/9)',
    },

    // ─── Växjö: de allmänt kända husen (ägarrapport 2/10) ───────────────────
    // "Domkyrkan, konserthuset och teatern står inte där markören är." Orsak:
    // juni-seedens handskrivna VAXJO_VENUES (venueCoordinates.ts) — gissade
    // punkter klumpade runt Stortorget, 200–500 m fel. known_venues-raderna
    // ärvde dem, och Nortic lägger arrangörens egen nål (56.87998, 14.79946)
    // på både teatern och domkyrkan. Varje koordinat nedan är OSM-objektet.
    // Bara stadsunika namn — bare "Domkyrkan"/"Konserthuset"/"Teatern"
    // hade dragit hit landets alla domkyrkor (matchningen är stadsblind).
    {
        names: [
            'Växjö Konserthus', 'Växjö Konserthus, Växjö', 'Vaxjo Konserthus',
            'Konserthuset i Växjö', 'Konserthuset, Växjö', 'Konserthuset Växjö',
        ],
        city: 'Växjö',
        lat: 56.8804,
        lng: 14.80302,
        note: 'Växjö Konserthus, Västra Esplanaden 10–14 — OSM-nod 1000792668; ägarrapport 2/10, handseeden låg 460 m fel',
    },
    {
        names: [
            'Växjö Teater', 'Växjö Teater, Växjö', 'Växjö Teater.', 'Växjö, Växjö Teater',
            'Vaxjo Teater', 'Teatern, Växjö', 'Teatern i Växjö',
        ],
        city: 'Växjö',
        lat: 56.87986,
        lng: 14.80348,
        note: 'Växjö Teater, Västra Esplanaden — OSM-nod 1000792670; ägarrapport 2/10, handseeden låg 220 m fel och Nortic 250 m',
    },
    {
        names: [
            'Växjö domkyrka', 'Växjö domkyrka, Växjö', 'Växjö domkyrka, Växjö stads- och domkyrkoförsamling',
            'Domkyrkan, Växjö', 'Domkyrkan i Växjö', 'Växjö Cathedral',
        ],
        city: 'Växjö',
        lat: 56.8774,
        lng: 14.81213,
        note: 'Växjö domkyrka, Domkyrkoplan — OSM-way 30749764; ägarrapport 2/10, handseeden låg 255 m fel och Nortic 820 m',
    },
    {
        // Kulturparken Smålands eget tribe-REST anger venue-punkt 545 m väster
        // om museet (vid järnvägen).
        names: ['Smålands museum', 'Smålands museum, Växjö', 'Kulturparken Småland, Smålands museum'],
        city: 'Växjö',
        lat: 56.87576,
        lng: 14.80732,
        note: 'Smålands museum (Kulturparken Småland), Södra Järnvägsgatan 2 — OSM-way 103452956; källans venue-punkt låg 545 m fel (2/10)',
    },
    {
        // Östers IF:s arena: Myresjöhus Arena → Visma Arena → Spiris Arena
        // (Visma Spcs blev Spiris 2025). Damallsvenskan skriver "Spiris Arena 1,
        // Växjö" och hamnade på stadscentroiden 2 km bort. Bare "Spiris Arena"
        // utelämnad tills vi vet att namnet är unikt i landet.
        names: [
            'Spiris Arena, Växjö', 'Spiris Arena 1, Växjö', 'Spiris Arena Växjö',
            'Visma Arena', 'Visma Arena, Växjö', 'Myresjöhus Arena', 'Myresjöhus Arena, Växjö',
        ],
        city: 'Växjö',
        lat: 56.88009,
        lng: 14.77684,
        note: 'Spiris Arena (f.d. Visma/Myresjöhus Arena), Arenastaden — OSM-relation 3272129; damallsvenskan låg på centroiden 2 km bort (2/10)',
    },
    {
        names: ['Fortnox Arena', 'Fortnox Arena, Växjö'],
        city: 'Växjö',
        lat: 56.8823,
        lng: 14.77604,
        note: 'Fortnox Arena, Arenastaden — OSM-way 242047568; handseeden låg 460 m fel (2/10)',
    },
    {
        names: ['Teleborgshallen', 'Teleborgshallen, Växjö'],
        city: 'Växjö',
        lat: 56.84989,
        lng: 14.82124,
        note: 'Teleborgshallen — OSM-way 115931305; handseeden låg 790 m fel (2/10)',
    },
    {
        // Bare "Palladium" utelämnad — Palladium i Malmö har ~50 event.
        names: ['Palladium Växjö', 'Palladium Folkets Bio Växjö', 'Palladium, Växjö'],
        city: 'Växjö',
        lat: 56.87881,
        lng: 14.80675,
        note: 'Palladium Folkets Bio, Växjö — OSM-nod 11053581281 (2/10)',
    },
    {
        names: ['Filmstaden Växjö', 'Filmstaden, Växjö'],
        city: 'Växjö',
        lat: 56.87889,
        lng: 14.79793,
        note: 'Filmstaden Växjö, Oxtorget 10 — OSM-nod 1000792946; handseeden låg 700 m fel (2/10)',
    },

    // ─── Linköping (samma granskning 2/10) ──────────────────────────────────
    // Registret har rätt punkter här (OSM-/bibdb-seeden), men Visit Linköping
    // geokodade "X (Öppnas i ett nytt fönster)" — länktexten fällde uppslaget
    // och eventen föll till stadscentroiden. Götabiblioteken ankrade sina
    // filialer på Linköping och första-ords-tricket gjorde "Linköpings
    // huvudbibliotek" till orten Linköping. Koordinaterna är OSM/bibdb.
    {
        names: [
            'Linköping Konsert & Kongress', 'Linköping Konsert & Kongress, Garden',
            'Linköping Konsert & Kongress (ingång Vasavägen)', 'Konsert & Kongress, Linköping',
            'Linköpings Konsert & Kongress',
        ],
        city: 'Linköping',
        lat: 58.41369,
        lng: 15.61439,
        note: 'Linköping Konsert & Kongress, Konsistoriegatan 7 — OSM (arts_centre); Visit Linköping låg på centroiden 730 m bort (2/10)',
    },
    {
        names: [
            'Linköpings huvudbibliotek', 'Linköpings huvudbibliotek, Linköping', 'Linköpings huvudbibliotek, Scenen',
            'Linköpings stadsbibliotek', 'Linköpings stadsbibliotek, Östgötagatan 5',
        ],
        city: 'Linköping',
        lat: 58.41097,
        lng: 15.61383,
        note: 'Linköpings stadsbibliotek (huvudbiblioteket), Östgötagatan 5 — bibdb; Götabibliotekens 48 event låg på centroiden (2/10)',
    },
    {
        names: ['Linköpings slott', 'Linköpings slotts- och domkyrkomuseum'],
        city: 'Linköping',
        lat: 58.41046,
        lng: 15.61588,
        note: 'Linköpings slott (slotts- och domkyrkomuseet) — OSM; Visit Linköping låg på centroiden (2/10)',
    },
    {
        names: ['Gamla Linköping', 'Gamla Linköping, Linköping, Sweden', 'Gamla Linköpings'],
        city: 'Linköping',
        lat: 58.40573,
        lng: 15.58961,
        note: 'Gamla Linköping (friluftsmuseet) — OSM (attraction); låg på centroiden 2 km bort (2/10)',
    },
    {
        names: ['Linköping, Forumteatern', 'Forumteatern, Linköping', 'Forumteatern i Linköping', 'Forumteatern Linköping'],
        city: 'Linköping',
        lat: 58.41226,
        lng: 15.61882,
        note: 'Forumteatern, Linköping — OSM-nod 1163217126; Tickster-kontorsadressen gav centroiden (2/10)',
    },
    {
        names: ['Skylten - Linköpings kreativa kraftkälla', 'Skylten, Linköping', 'Skyltenlkpg'],
        city: 'Linköping',
        lat: 58.41803,
        lng: 15.62516,
        note: 'Skylten, Linköping — OSM (arts_centre); låg delvis på en ortcentroid 2 km söderut (2/10)',
    },
    {
        names: ['Babettes Kulturpalats', 'Babettes Kulturpalats, Klosterg. 46'],
        city: 'Linköping',
        lat: 58.40909,
        lng: 15.62329,
        note: 'Babettes Kulturpalats, Klostergatan 46 — OSM-nod 282525120 (2/10)',
    },
    {
        names: ['Quality Hotel Ekoxen', 'Quality Hotel™ Ekoxen', 'Quality Hotel Ekoxen, Linköping'],
        city: 'Linköping',
        lat: 58.40562,
        lng: 15.62373,
        note: 'Quality Hotel Ekoxen, Klostergatan 68 — OSM; låg på två olika centroider, och juni-seeden hade hotellet i Växjö (2/10)',
    },
    {
        names: ['Scandic Frimurarehotellet', 'Scandic Frimurarehotellet, Linköping'],
        city: 'Linköping',
        lat: 58.41417,
        lng: 15.62305,
        note: 'Scandic Frimurarehotellet, Linköping — OSM (2/10)',
    },
    {
        // Götabibliotekens filial i Motala kommun — ankrades på Linköping.
        names: ['Borensbergs bibliotek', 'Borensberg bibliotek', 'Borensbergs bibliotek, Motala'],
        city: 'Borensberg',
        lat: 58.56259,
        lng: 15.28104,
        note: 'Borensbergs bibliotek — bibdb; Götabiblioteken ankrade filialen på Linköpings centroid (2/10)',
    },
    {
        // Götabibliotekens filial i Norrköpings kommun — samma fel.
        names: ['Åby bibliotek', 'Åby bibliotek, Norrköping'],
        city: 'Norrköping',
        lat: 58.66209,
        lng: 16.17405,
        note: 'Åby bibliotek, Hultvägen 2, Åby — OSM-nod 864465338; Götabiblioteken ankrade filialen på Linköpings centroid (2/10)',
    },
    {
        // Kulturhuset i Sävsjö / Röda Kvarn-salongen. Fem stavningar ur Nortic,
        // kommunen och husets egen sajt; en av dem (gatugeokodad) låg 270 m
        // söderut. Bare "Röda Kvarn" utelämnad — biografer i Orsa, Kalix m.fl.
        names: [
            'Kulturhuset Sävsjö', 'Kulturhuset i Sävsjö', 'Kulturhuset Sävsjö Röda Kvarn',
            'Röda Kvarn, Kulturhuset Sävsjö', 'Röda Kvarn - Kulturhuset Sävsjö', 'Kulturhuset, Röda Kvarn, Sävsjö',
        ],
        city: 'Sävsjö',
        lat: 57.40122,
        lng: 14.66196,
        note: 'Kulturhuset Sävsjö (Röda Kvarn) — OSM (overpass-seedens biografrad); arrangörsförfrågan 2/10',
    },
    {
        // Hestra Handsken (Martin Magnusson & Co AB), Äspåsvägen 5, 335 71
        // Hestra i Gislaved kommun. Värnamo kommuns Cruncho-kalender lade
        // "Affärsmöjligheter i Asien" på BYN Hestra vid Rydaholm: postnummer
        // 331 77, orten "Hestra, Rydaholm", koordinat 57.05, 14.316667 — ~50 km
        // fel (rapport 13/11, #199). Källan är konsekvent fel, så bara den här
        // raden rättar det. OSM saknar firman; koordinaten är Nominatims punkt
        // för Äspåsvägen 5, Hestra (företagsregistrets besöksadress).
        names: ['Hestra Handsken', 'Hestra-Handsken', 'Hestra Handsken, Hestra'],
        city: 'Hestra',
        lat: 57.44829,
        lng: 13.58983,
        note: 'Hestra Handsken, Äspåsvägen 5, Hestra (Gislaved) — Nominatim; Värnamo-Cruncho lade den vid Rydaholm (13/11, #199)',
    },
    {
        // Folkets Hus Kulturhuset, Kungsgatan 25, 461 30 Trollhättan. Husets
        // egen källa (trollhattan.fh.se) sätter namnet på alla sina event, men
        // "Folkets Hus Kulturhuset, Trollhättan" geokodade aldrig till huset:
        // 54 kommande event låg på två olika mittpunkter (58.2828, 12.2909 och
        // 58.2913, 12.2953), ~400 m åt var sitt håll (14/11). Salongerna
        // (Hebeteatern, Clio, Kulturbaren, Apollon) ligger alla i huset; så
        // heter venuen i sajtens Tickster-poster och hos Riksteatern.
        // Koordinat: husets egen platspost på trollhattan.fh.se
        // (geoLocations → "Folkets Hus Kulturhuset", latitude/longitude).
        names: [
            'Folkets Hus Kulturhuset', 'Folkets Hus Kulturhuset, Trollhättan',
            'Hebeteatern, Folkets Hus Kulturhuset', 'Hebeteatern (Onumrerad), Folkets Hus Kulturhuset',
            'Clio, Folkets Hus Kulturhuset', 'Kulturbaren, Folkets Hus Kulturhuset', 'Apollon, Folkets Hus Kulturhuset',
            'Folkets Hus Kulturhuset, Clio, Trollhättan',
        ],
        city: 'Trollhättan',
        lat: 58.286293,
        lng: 12.291213,
        note: 'Folkets Hus Kulturhuset, Kungsgatan 25, Trollhättan — sajtens egen platspost (trollhattan.fh.se); 54 event låg på ortens mittpunkter (14/11)',
    },
    {
        // Aurora kultur och kongress, Stadshustorget 10, 981 30 Kiruna (sajtens
        // sidfot). Kulturhuset i nya centrum, med stadsbiblioteket i huset —
        // därför är kalendern mest bibliotekets. Huset saknas i OSM under alla
        // namn, så alla 14 event låg på Kirunas mittpunkt (stadssvepet 17/11, #245).
        // Koordinat: OSM:s biblioteksnod (amenity=library, Torggatan, Kiruna nya
        // centrum), ~90 m från Stadshustorget.
        // Salarna Kaamos, Dálvi, Lumi och Konsthallen ligger i huset; Kaamos-eventen
        // med källans egen koordinat står 20 m från biblioteksnoden.
        names: [
            'Aurora kultur och kongress', 'Aurora kultur och kongress, Kiruna', 'Aurora, Kiruna', 'Kulturhuset Aurora',
            'Aurora Kultur & Kongress', 'Aurora Kultur & Kongress, Kiruna',
            'Kaamos, Aurora kultur & kongress', 'Aurora Kultur & Kongress, Kaamos, Kiruna', 'Aurora kultur och Kongress, Kaamos',
            'Aurora kultur och kongress, Dálvi', 'Aurora Kultur & Kongress, Lumi, Kiruna', 'Konsthallen, Aurora kultur & kongress',
        ],
        city: 'Kiruna',
        lat: 67.8490679,
        lng: 20.3043598,
        note: 'Aurora kultur och kongress, Stadshustorget 10, Kiruna — OSM:s biblioteksnod i huset; 14 event låg på Kirunas mittpunkt (17/11, #245)',
    },
    {
        // Kafé de luxe, Sandgärdsgatan 19, Växjö. Husets egen källa lade
        // eventen 300 m väster om huset, medan kommunens kalender stod rätt,
        // så Vit Päls 20/11 blev två nålar och dubblettrensningen såg två hus
        // (rapport 17/11, #257). Koordinat: OSM:s nod "Kafe de Luxe"
        // (amenity=restaurant, Sandgärdsgatan 19), samma som Nominatim ger.
        names: ['Kafé de luxe', 'Kafe de luxe', 'Kafé de luxe, Växjö', 'Kafe de luxe, Växjö'],
        city: 'Växjö',
        lat: 56.8777658,
        lng: 14.8062466,
        note: 'Kafé de luxe, Sandgärdsgatan 19, Växjö — OSM-noden; egna källan låg 300 m fel (17/11, #257)',
        withinKm: 30,
    },
    {
        // Nygatan 6, Musik i Syds konserthus i Växjö. Tre källor gav tre
        // punkter, alla 280–450 m från huset: Facebook, husets egen sajt
        // (defaultVenue geokodad) och kommunens kalender. "Kom som du är"
        // 20/11 låg därför på tre nålar (rapport 17/11, #257). Huset saknar
        // husnummer i OSM. Koordinat: kartlänken på husets egna eventsidor
        // ("Se karta", Google Maps-platsen "Nygatan 6, 352 33 Växjö"), som
        // stämmer med OSM:s Nygatan-segment för 352 33.
        // withinKm: Nygatan 6 finns i många städer.
        names: ['Nygatan 6', 'Nygatan 6, Växjö', 'Nygatan 6, 352 33 Växjö', 'Nygatan 6, 352 33 Växjö, Sweden'],
        city: 'Växjö',
        lat: 56.8805096,
        lng: 14.8104961,
        note: 'Nygatan 6 (Musik i Syd), Växjö — husets egen kartlänk; tre källor spretade 280–450 m (17/11, #257)',
        withinKm: 30,
    },
    {
        // Öresund Cruise Lines julkryssningar med M/S Tilda. Arrangören har
        // registrerat lokalen hos Nortic som bara "Öresund" (adress "Öresund",
        // ort "öresund", postnummer 261 29), och Nortics API ger den
        // koordinater i Kinna, 20 mil bort (rapport 17/11, #258). Kryssningarna
        // går från Landskrona, Malmö och Helsingborg; den första i fönstret
        // (20/11) och lokalens postnummer är Landskrona. Kajen anges inte, så
        // punkten är postnumret 261 29 vid Landskronas hamn (Nominatim) och
        // märks 'gata', inte 'poi'.
        names: ['Öresund, öresund', 'M/S Tilda'],
        city: 'Landskrona',
        lat: 55.8682572,
        lng: 12.8278203,
        note: 'Öresund Cruise Line (Nortic-lokal "Öresund" utan adress), postnummer 261 29 Landskrona — Nortic gav Kinna (17/11, #258)',
        precision: 'gata',
    },
    // ── Staplarna på stadsmitten (#298, 29/11 2026). Precisionsgranskningen mot
    // Runt knuten: biograferna nedan stod på Stockholms och Göteborgs mittpunkt
    // (Nominatim hittar inte namnen). Punkten är gatuadressen (Nominatim),
    // märkt 'gata'; withinKm så att namnar i andra städer inte dras hit.
    {
        names: ['Bio Skandia'],
        city: 'Stockholm',
        lat: 59.33545,
        lng: 18.05995,
        note: 'Biografen Skandia, Drottninggatan 82, Stockholm — 23 event på stadsmitten (#298)',
        precision: 'gata',
        withinKm: 15,
    },
    {
        names: ['Klarabiografen'],
        city: 'Stockholm',
        lat: 59.33232,
        lng: 18.06574,
        note: 'Klarabiografen i Kulturhuset, Sergels torg 3, Stockholm — på stadsmitten (#298)',
        precision: 'gata',
        withinKm: 15,
    },
    {
        names: ['Bio Roy', 'Bio Roy, Kungsportsavenyen 45'],
        city: 'Göteborg',
        lat: 57.69783,
        lng: 11.97816,
        note: 'Bio Roy, Kungsportsavenyen 45, Göteborg — 18 event på stadsmitten (#298)',
        precision: 'gata',
        withinKm: 15,
    },
    {
        // uu.se ger bara "Villavägen 8" som adress. Utan ort blev det en
        // Villavägen i Östersund, 45 mil från Botaniska trädgården i Uppsala.
        // Punkten: Nominatims "Tropiska växthuset" nära Uppsala, 140 m från
        // adressen Villavägen 8, Uppsala. Ingen withinKm: eventet ska hämtas hem.
        names: ['Botaniska trädgården, Tropiska växthuset, Villavägen 8'],
        city: 'Uppsala',
        lat: 59.85053,
        lng: 17.62780,
        note: 'Tropiska växthuset, Botaniska trädgården, Villavägen 8, Uppsala — stod i Östersund (#353)',
    },
    {
        // roslagen.se ger "Brovallsvägen 21" utan ort och eventets titel som
        // lokal. Punkten: Brovallsvägen 21 i Rydbo (Österåker), sidans adress.
        names: ['Squash-SM på Rydbo 360', 'Rydbo 360'],
        city: 'Rydbo',
        lat: 59.46389,
        lng: 18.19156,
        note: 'Rydbo 360, Brovallsvägen 21, Rydbo — Squash-SM stod i Halland (#353)',
        precision: 'gata',
    },
];

/** Exakt (trim + case-okänslig) matchning av ett locationName mot fixarna. */
export function matchVenueFix(locationName: string | null | undefined, fixes: VenueFix[] = VENUE_FIXES): VenueFix | null {
    const needle = (locationName ?? '').trim().toLowerCase();
    if (!needle) return null;
    for (const fix of fixes) {
        if (fix.names.some(n => n.trim().toLowerCase() === needle)) return fix;
    }
    return null;
}

/**
 * SKRIVVÄGSVAKTEN: tvinga verifierade koordinater på ett event vars
 * locationName matchar en fix — källkoordinater (Ticksters spretande
 * salongspunkter) och geokodningsträffar (Saga-namnen i skogen) räknas
 * inte när platsen är manuellt verifierad. Anropas CENTRALT i dbHelper
 * (addEventToDb + addEventsBatch, samma mönster som sanitizeEndDate) så
 * regeln gäller ALLA skrapare och kan inte glömmas i en ny källa.
 * Muterar eventet; returnerar true när koordinaterna sattes.
 */
export function applyVenueFixInPlace(
    e: { locationName?: string | null; lat?: number; lng?: number; isLocationVerified?: boolean; geoPrecision?: string },
    fixes: VenueFix[] = VENUE_FIXES,
): boolean {
    const fix = matchVenueFix(e.locationName, fixes);
    if (!fix || !fixAppliesAt(fix, e.lat, e.lng)) return false;
    e.lat = fix.lat;
    e.lng = fix.lng;
    e.isLocationVerified = true;
    e.geoPrecision = fix.precision ?? 'poi';
    return true;
}
