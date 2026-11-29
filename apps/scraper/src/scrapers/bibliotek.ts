/**
 * Bibliotek (Axiell Arena Nova) — nätverks-engine för svenska folkbiblioteks
 * evenemangskalendrar. Sagostunder, pyssel, författarkvällar, släktforskning —
 * typiska småorts-event som sällan finns någon annanstans strukturerat.
 *
 * ETT delat, auth-fritt API för alla tenants (recon 2026-06-12, verifierat):
 *   GET https://api.axiell.com/event/api/customers/{customerId}/search
 *     ?queryString=*
 *     &rangeFilters=[{"field":"event.endDate","gte":"<ISO-UTC-nu>"}]
 *     &termFilters=[{"field":"event.status","values":["PUBLISHED"]},
 *                   {"type":"NOT_IN","field":"event.deleted","values":[true]}]
 *     &sorts=[{"field":"event.startDate","order":"ASC"}]
 *     &start=0&size=500
 *
 * En tenant = en kommun ELLER ett helt läns-konsortium (Familjen Helsingborg =
 * 27 bibliotek i 11 kommuner; Bibliotek Värmland = 18 filialer). Filial-namnet
 * ligger i event.location.value. ~250/290 kommuner kör Axiell — seed-listan
 * nedan växer via get-calendar-config-discovery (se registry-notes).
 *
 * Fallgropar: description är HTML (strippas); location.value kan vara null
 * (online-event); API-roten är 401 (ingen tenant-listning) men per-tenant-sök
 * är helt öppet; events saknar publik detalj-URL i API:t → länka till
 * tenantens /evenemang-sida + #uuid.
 */

import { RawEvent, Engine } from '../sources/types';
import { mapPool } from '../utils/mapPool';
import { decodeHtmlEntities, truncateAtBoundary, DEFAULT_DESCRIPTION_MAX } from '../utils/text';
import { extractVenueFromText } from '../utils/venueFromText';
import { lookupTownCentroid, lookupTatortNear, lookupTatortRows } from '../utils/sqliteHelper';

const API_BASE = 'https://api.axiell.com/event/api';
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';
const PAGE_SIZE = 500;
const CONCURRENCY = 4;

export interface AxiellTenant {
    /** Stabil nyckel + del av event-URL:ens fragment */
    id: string;
    customerId: string;
    /** Publika kalendersidan — blir klickbar event-URL (+ #uuid) */
    eventsUrl: string;
    /** Portalnamn för logg + host-fallback */
    name: string;
    /**
     * Stad för geokodning av filialnamn ("Stadsbiblioteket" finns överallt).
     * Utelämnas för läns-konsortier — där är filialnamnen oftast unika nog
     * ("Åstorps bibliotek") och fel stad vore värre än ingen.
     */
    cityHint?: string;
    /**
     * Konsortier (flera kommuner, ingen cityHint): medlemsorterna, så filial-
     * namnet kan geokodas som "<filial>, <ort>" i tur och ordning och eventet
     * alltid får en stad (hellre stadscentrum än null-ön). 2026-08-20: 279
     * biblioteksevent saknade koordinater — alla från konsortier.
     */
    cities?: string[];
}

/** Verifierade tenants: 8 st 2026-06-12 + 30 st 2026-07-02 (≈4 000 framtida event). Växer via discovery. */
export const AXIELL_TENANTS: AxiellTenant[] = [
    { id: 'uppsala',      customerId: '5de8fb519cf47722f2bb9871', eventsUrl: 'https://bibliotekuppsala.se/evenemang',       name: 'Bibliotek Uppsala',            cityHint: 'Uppsala' },
    { id: 'orebro',       customerId: '671758c4296c3201a2484671', eventsUrl: 'https://bibliotek.orebro.se/evenemang',       name: 'Bibliotek Örebro',             cityHint: 'Örebro' },
    { id: 'gota',         customerId: '62834578bbee2204026d7529', eventsUrl: 'https://www.gotabiblioteken.se/evenemang',    name: 'Götabiblioteken',
      cities: ['Linköping', 'Norrköping', 'Motala', 'Mjölby', 'Finspång', 'Söderköping', 'Åtvidaberg', 'Kisa', 'Vadstena', 'Ödeshög', 'Boxholm', 'Valdemarsvik', 'Österbymo'] },
    { id: 'snoka',        customerId: '61516cdee9a84303da337ecb', eventsUrl: 'https://www.snokabibliotek.se/evenemang',     name: 'Snokabiblioteken',
      cities: ['Kristianstad', 'Hässleholm', 'Osby', 'Bromölla', 'Broby', 'Hörby', 'Perstorp'] },
    { id: 'helsingborg',  customerId: '635903c8703695290b575cd8', eventsUrl: 'https://www.bibliotekfh.se/evenemang',        name: 'Bibliotek Familjen Helsingborg',
      cities: ['Helsingborg', 'Bjuv', 'Båstad', 'Höganäs', 'Klippan', 'Landskrona', 'Perstorp', 'Svalöv', 'Åstorp', 'Ängelholm', 'Örkelljunga'] },
    { id: 'kalmar',       customerId: '5f801bab9cf477217a2912cd', eventsUrl: 'https://bibliotek.kalmar.se/evenemang',       name: 'Biblioteken i Kalmar',         cityHint: 'Kalmar' },
    { id: 'huddinge',     customerId: '5fbfa17e9cf4776ba2b1a711', eventsUrl: 'https://bibliotek.huddinge.se/evenemang',     name: 'Huddinge bibliotek',           cityHint: 'Huddinge' },
    { id: 'varmland',     customerId: '5fda02f69cf4776ba2b1a819', eventsUrl: 'https://www.bibliotekvarmland.se/evenemang',  name: 'Bibliotek Värmland',
      cities: ['Karlstad', 'Arvika', 'Kristinehamn', 'Säffle', 'Skoghall', 'Forshaga', 'Kil', 'Sunne', 'Torsby', 'Hagfors', 'Munkfors', 'Filipstad', 'Storfors', 'Grums', 'Årjäng', 'Charlottenberg'] },

    // ── Discovery-runda 2026-07-02 (≈1 900 framtida event till) ──────────────
    // customerId fångad ur browserns api.axiell.com-anrop (config-endpointen är
    // numera 403; se scratchpad/axiell-puppeteer-discover.cjs). cityHint utelämnad
    // för läns-/regionkonsortier (Umeåregionen) — filialnamnet bär orten då.
    { id: 'jonkoping',     customerId: '6489becd8094f362d53890d9', eventsUrl: 'https://bibliotek.jonkoping.se/evenemang',    name: 'Biblioteken i Jönköping',      cityHint: 'Jönköping' },
    { id: 'umea',          customerId: '67efbbec296c3258c8eaf816', eventsUrl: 'https://www.minabibliotek.se/evenemang',      name: 'Umeåregionens bibliotek',
      cities: ['Umeå', 'Bjurholm', 'Nordmaling', 'Robertsfors', 'Vindeln', 'Vännäs'] },
    { id: 'vaxjo',         customerId: '62418559ae077e04267beb89', eventsUrl: 'https://bibliotek.vaxjo.se/evenemang',        name: 'Biblioteken i Växjö',          cityHint: 'Växjö' },
    { id: 'sundsvall',     customerId: '5dceb8c39cf47722f2bb983a', eventsUrl: 'https://bibliotek.sundsvall.se/evenemang',    name: 'Sundsvalls bibliotek',         cityHint: 'Sundsvall' },
    { id: 'molndal',       customerId: '6638d1d9f9286e318ed74d05', eventsUrl: 'https://bibliotek.molndal.se/evenemang',      name: 'Mölndals bibliotek',           cityHint: 'Mölndal' },
    { id: 'lidingo',       customerId: '68b69024a2fccd7fbf6612a8', eventsUrl: 'https://bibliotek.lidingo.se/evenemang',      name: 'Lidingö bibliotek',            cityHint: 'Lidingö' },
    { id: 'solna',         customerId: '6149c6bce9a84303da337dbc', eventsUrl: 'https://bibliotek.solna.se/evenemang',        name: 'Solna bibliotek',              cityHint: 'Solna' },
    { id: 'jarfalla',      customerId: '63f5de79ca75745f4f4e22e3', eventsUrl: 'https://bibliotek.jarfalla.se/evenemang',     name: 'Järfälla bibliotek',           cityHint: 'Järfälla' },
    { id: 'botkyrka',      customerId: '62aae50fbbee2204026d77fc', eventsUrl: 'https://bibliotek.botkyrka.se/evenemang',     name: 'Botkyrka bibliotek',           cityHint: 'Botkyrka' },
    { id: 'haninge',       customerId: '65c5fc645e592b04e0b56544', eventsUrl: 'https://bibliotek.haninge.se/evenemang',      name: 'Haninge bibliotek',            cityHint: 'Haninge' },
    { id: 'norrtalje',     customerId: '5dceb8969cf47722f2bb9839', eventsUrl: 'https://bibliotek.norrtalje.se/evenemang',    name: 'Norrtälje bibliotek',          cityHint: 'Norrtälje' },
    { id: 'taby',          customerId: '612de570a5a63e0394389918', eventsUrl: 'https://bibliotek.taby.se/evenemang',         name: 'Täby bibliotek',               cityHint: 'Täby' },
    { id: 'tyreso',        customerId: '66cd7c2af9286e318ed75a97', eventsUrl: 'https://bibliotek.tyreso.se/evenemang',       name: 'Tyresö bibliotek',             cityHint: 'Tyresö' },
    { id: 'osteraker',     customerId: '61939a5de9a84303da338712', eventsUrl: 'https://bibliotek.osteraker.se/evenemang',    name: 'Österåkers bibliotek',         cityHint: 'Åkersberga' },
    { id: 'upplandsvasby', customerId: '672b50ac296c3201a2484d32', eventsUrl: 'https://bibliotek.upplandsvasby.se/evenemang', name: 'Väsby bibliotek',             cityHint: 'Upplands Väsby' },
    { id: 'sigtuna',       customerId: '692948d5cdc95c5435968696', eventsUrl: 'https://bibliotek.sigtuna.se/evenemang',      name: 'Sigtuna bibliotek',            cityHint: 'Sigtuna' },
    { id: 'nykoping',      customerId: '67bc4753296c3258c8eae737', eventsUrl: 'https://bibliotek.nykoping.se/evenemang',     name: 'Nyköpings bibliotek',          cityHint: 'Nyköping' },
    { id: 'kungsbacka',    customerId: '5fc0e7799cf4776ba2b1a71f', eventsUrl: 'https://bibliotek.kungsbacka.se/evenemang',   name: 'Kungsbacka bibliotek',         cityHint: 'Kungsbacka' },
    { id: 'salem',         customerId: '63737c9f71432976b7d81926', eventsUrl: 'https://bibliotek.salem.se/evenemang',        name: 'Salems bibliotek',             cityHint: 'Salem' },
    { id: 'ekero',         customerId: '66d6d049f9286e318ed75da9', eventsUrl: 'https://bibliotek.ekero.se/evenemang',        name: 'Ekerö bibliotek',              cityHint: 'Ekerö' },
    { id: 'katrineholm',   customerId: '675c2772296c323bdabd9479', eventsUrl: 'https://bibliotek.katrineholm.se/evenemang',  name: 'Katrineholms bibliotek',       cityHint: 'Katrineholm' },
    { id: 'nykvarn',       customerId: '68e4dd92a2fccd7fbf6623f3', eventsUrl: 'https://bibliotek.nykvarn.se/evenemang',      name: 'Nykvarns bibliotek',           cityHint: 'Nykvarn' },

    // ── Discovery-runda 2 samma dag, ur axiell.com/se/bibliotek-med-arena-nova/ ──
    // Fyrstad (Trollhättan/Uddevalla/Vänersborg/Lysekil) och Dalsland är
    // konsortier → ingen cityHint, filialnamnet bär orten.
    { id: 'fyrstad',       customerId: '6392e838d76e6e2eb0e75894', eventsUrl: 'https://bibliotekenifyrstad.se/evenemang',    name: 'Biblioteken i Fyrstad',
      cities: ['Trollhättan', 'Uddevalla', 'Vänersborg', 'Lysekil'] },
    { id: 'varnamo',       customerId: '5ed608059cf47776dc7b115a', eventsUrl: 'https://bibliotek.varnamo.se/evenemang',     name: 'Värnamo bibliotek',            cityHint: 'Värnamo' },
    { id: 'kavlinge',      customerId: '613b2517e9a84303da337bf1', eventsUrl: 'https://bibliotek.kavlinge.se/evenemang',    name: 'Kävlinge bibliotek',           cityHint: 'Kävlinge' },
    { id: 'laholm',        customerId: '639059cfd76e6e2eb0e75860', eventsUrl: 'https://bibliotek.laholm.se/evenemang',      name: 'Laholms bibliotek',            cityHint: 'Laholm' },
    { id: 'harnosand',     customerId: '5e37d5ab9cf47722f2bb98aa', eventsUrl: 'https://bibliotek.harnosand.se/evenemang',   name: 'Härnösands bibliotek',         cityHint: 'Härnösand' },
    { id: 'dalsland',      customerId: '5dceb9039cf47722f2bb983c', eventsUrl: 'https://bibliotekdalsland.se/evenemang',     name: 'Dalslands bibliotek',
      cities: ['Bengtsfors', 'Ed', 'Färgelanda', 'Mellerud', 'Åmål'] },
    { id: 'gislaved',      customerId: '5e25b56b9cf47722f2bb9889', eventsUrl: 'https://bibliotek.gislaved.se/evenemang',    name: 'Gislaveds bibliotek',          cityHint: 'Gislaved' },
    { id: 'gnesta',        customerId: '5fbfa0e49cf4776ba2b1a710', eventsUrl: 'https://bibliotek.gnesta.se/evenemang',      name: 'Gnesta bibliotek',             cityHint: 'Gnesta' },
    // Runda 3 (2026-07-03): Skellefteå hade 0 event vid proben (sommardvala) —
    // giltig tenant, fylls på till hösten.
    { id: 'ornskoldsvik',  customerId: '60af2bf84cfcfc2892c16572', eventsUrl: 'https://bibliotek.ornskoldsvik.se/evenemang', name: 'Örnsköldsviks bibliotek',     cityHint: 'Örnsköldsvik' },
    { id: 'gnosjo',        customerId: '615c380fe9a84303da33805a', eventsUrl: 'https://bibliotek.gnosjo.se/evenemang',      name: 'Gnosjö bibliotek',             cityHint: 'Gnosjö' },
    { id: 'skelleftea',    customerId: '6087d3134cfcfc2892c15af1', eventsUrl: 'https://bibliotek.skelleftea.se/evenemang',  name: 'Skellefteå bibliotek',         cityHint: 'Skellefteå' },
    // V8 = åtta inlandskommuner i Västerbotten (Lycksele/Storuman/Vilhelmina m.fl.) — konsortium, filialen bär orten.
    { id: 'v8',            customerId: '68f0ea72cdc95c54359674f8', eventsUrl: 'https://v8biblioteken.se/evenemang',         name: 'V8-biblioteken',
      cities: ['Lycksele', 'Storuman', 'Sorsele', 'Vilhelmina', 'Dorotea', 'Åsele', 'Malå', 'Norsjö'] },
    // Runda 4 (2026-07-03, agent-probe): Varberg fyller topp-40-luckan (OBS
    // eventsidan är /kalender, inte /evenemang). Blekinge = delad tenant
    // (karlshamn+ronneby CNAME:ar dit) — konsortium, filialen bär orten.
    { id: 'varberg',       customerId: '62431e61ae077e04267bebc4', eventsUrl: 'https://bibliotek.varberg.se/kalender',      name: 'Varbergs bibliotek',           cityHint: 'Varberg' },
    { id: 'blekinge',      customerId: '61447a53e9a84303da337d16', eventsUrl: 'https://blekingebiblioteken.se/evenemang',   name: 'Blekingebiblioteken',
      cities: ['Karlskrona', 'Karlshamn', 'Ronneby', 'Sölvesborg', 'Olofström'] },
    // Runda 5 (2026-08-26, kommun-svans-svepet): fyra Arena-tenants till ur
    // otäckta kommuner. Sjöbo ligger på biblioteksso.se (inte bibliotek.sjobo.se).
    { id: 'sjobo',         customerId: '5dceb8149cf47722f2bb9838', eventsUrl: 'https://www.biblioteksso.se/evenemang',     name: 'Sjöbo bibliotek',              cityHint: 'Sjöbo' },
    { id: 'osthammar',     customerId: '64f194758094f34fdca7fb02', eventsUrl: 'https://bibliotek.osthammar.se/evenemang',  name: 'Östhammars bibliotek',         cityHint: 'Östhammar' },
    { id: 'timra',         customerId: '60c9e48d4cfcfc2892c167d4', eventsUrl: 'https://bibliotek.timra.se/evenemang',      name: 'Timrå bibliotek',              cityHint: 'Timrå' },
    { id: 'are',           customerId: '68b68fa7a2fccd7fbf6612a6', eventsUrl: 'https://bibliotek.are.se/evenemang',        name: 'Åre bibliotek',                cityHint: 'Åre' },
    // ── Runda 6 (2026-09-28, första discover-axiell-svepet): 179 kommuner
    // probade → 19 nya, 0 dubbletter, 160 missar (ej Arena Nova eller egen
    // host utanför bibliotek.<kommun>.se-mönstren). ────────────────────────────
    // "Säter"-fyndet är i själva verket HELA Dalarnas läns-tenant —
    // dalabiblioteken.se sniffar samma customerId. Konsortium, filialen bär
    // orten ("Falu stadsbibliotek", "Smedjebackens bibliotek" …).
    { id: 'dalarna',       customerId: '626a3a52bbee2204026d72ef', eventsUrl: 'https://dalabiblioteken.se/evenemang',      name: 'Dalabiblioteken',
      cities: ['Falun', 'Borlänge', 'Ludvika', 'Avesta', 'Hedemora', 'Mora', 'Leksand', 'Rättvik', 'Säter', 'Smedjebacken', 'Malung', 'Orsa', 'Vansbro', 'Älvdalen', 'Gagnef', 'Djurås', 'Söderbärke', 'Särna', 'Bjursås', 'Horndal', 'Furudal'] },
    { id: 'sundbyberg',    customerId: '6156bf69e9a84303da337fdb', eventsUrl: 'https://bibliotek.sundbyberg.se/evenemang', name: 'Sundbybergs bibliotek',        cityHint: 'Sundbyberg' },
    { id: 'svedala',       customerId: '5dceb8e39cf47722f2bb983b', eventsUrl: 'https://bibliotek.svedala.se/evenemang',    name: 'Svedala bibliotek',            cityHint: 'Svedala' },
    { id: 'ljungby',       customerId: '5fbf9fd99cf4776ba2b1a70f', eventsUrl: 'https://bibliotek.ljungby.se/evenemang',    name: 'Ljungby bibliotek',            cityHint: 'Ljungby' },
    { id: 'hultsfred',     customerId: '67dc0769296c3258c8eaf1ef', eventsUrl: 'https://bibliotek.hultsfred.se/evenemang',  name: 'Hultsfreds bibliotek',         cityHint: 'Hultsfred' },
    // Älvkarleby: enda filialen är "Biblioteket i Skutskär" — kommunhuvudorten
    // som hint (Österåker/Åkersberga-mönstret).
    { id: 'alvkarleby',    customerId: '64f194c48094f34fdca7fb04', eventsUrl: 'https://bibliotek.alvkarleby.se/evenemang', name: 'Älvkarlebys bibliotek',        cityHint: 'Skutskär' },
    // Härjedalen: en kommun men ~10 mil mellan filialorterna (Sveg–Funäsdalen)
    // — cities i stället för cityHint, filialen bär orten.
    { id: 'herjedalen',    customerId: '68b68ffda2fccd7fbf6612a7', eventsUrl: 'https://bibliotek.herjedalen.se/evenemang', name: 'Härjedalens bibliotek',
      cities: ['Sveg', 'Lillhärdal', 'Vemdalen', 'Funäsdalen'] },
    { id: 'vingaker',      customerId: '61555ed3e9a84303da337f9d', eventsUrl: 'https://bibliotek.vingaker.se/evenemang',   name: 'Vingåkers bibliotek',          cityHint: 'Vingåker' },
    // Håbo: kommunen heter Håbo, biblioteket ligger i Bålsta.
    { id: 'habo',          customerId: '6374e8b771432976b7d81958', eventsUrl: 'https://bibliotekhabo.se/evenemang',        name: 'Håbo bibliotek',               cityHint: 'Bålsta' },
    { id: 'enkoping',      customerId: '67122b13296c3201a2484510', eventsUrl: 'https://bibliotekenkoping.se/evenemang',    name: 'Enköpings bibliotek',          cityHint: 'Enköping' },
    // Heby: tre filialorter med ~3 mil emellan (Heby/Östervåla/Tärnsjö) — cities.
    { id: 'heby',          customerId: '64f1949e8094f34fdca7fb03', eventsUrl: 'https://bibliotek.heby.se/evenemang',       name: 'Heby bibliotek',
      cities: ['Heby', 'Östervåla', 'Tärnsjö'] },
    { id: 'trosa',         customerId: '651ea9388094f30ef37ff5f4', eventsUrl: 'https://bibliotek.trosa.se/evenemang',      name: 'Trosa bibliotek',              cityHint: 'Trosa' },
    // Mörbylånga: Färjestaden ligger ~2 mil från huvudorten — cities.
    { id: 'morbylanga',    customerId: '5e79d0df9cf4774dbe19996b', eventsUrl: 'https://bibliotek.morbylanga.se/evenemang', name: 'Mörbylånga bibliotek',
      cities: ['Mörbylånga', 'Färjestaden', 'Degerhamn'] },
    { id: 'vastervik',     customerId: '6960cf70cf04866f401d1b3d', eventsUrl: 'https://bibliotek.vastervik.se/evenemang',  name: 'Västerviks bibliotek',         cityHint: 'Västervik' },
    { id: 'vimmerby',      customerId: '691dacdecdc95c5435968417', eventsUrl: 'https://bibliotek.vimmerby.se/evenemang',   name: 'Vimmerby bibliotek',           cityHint: 'Vimmerby' },
    { id: 'nybro',         customerId: '627e268dbbee2204026d74db', eventsUrl: 'https://bibliotek.nybro.se/evenemang',      name: 'Nybro bibliotek',              cityHint: 'Nybro' },
    { id: 'hoor',          customerId: '653b66e2e2092146b23391bd', eventsUrl: 'https://bibliotek.hoor.se/evenemang',       name: 'Höörs bibliotek',              cityHint: 'Höör' },
    { id: 'monsteras',     customerId: '68f89ea8cdc95c5435967794', eventsUrl: 'https://bibliotek.monsteras.se/evenemang',  name: 'Mönsterås bibliotek',          cityHint: 'Mönsterås' },
    { id: 'emmaboda',      customerId: '64f194eb8094f34fdca7fb05', eventsUrl: 'https://bibliotek.emmaboda.se/evenemang',   name: 'Emmaboda bibliotek',           cityHint: 'Emmaboda' },
    // ── Runda 7 (2026-11-28, källgranskningen #300): tio bibliotek som
    // discover-svepet missade. Sju ligger på EGEN host (svepet gissade bara
    // bibliotek.<kommun>.se), Lund och Tierp har kalendern på /kalender och
    // /aktiviteter. Kalenderadresserna kom ur en extern källista, customerId
    // sniffades i webbläsaren. Tillsammans 1 197 kommande event vid upptäckt.
    // Kommuner med filialer i flera orter står som `cities`, kommunhuvudorten
    // först, så att stadsdelsfilialer ("Göta bibliotek") hamnar där.
    { id: 'knalle',        customerId: '64a55c618094f37d64b9e5e7', eventsUrl: 'https://knallebiblioteken.se/evenemang',     name: 'Knallebiblioteken',
      cities: ['Borås', 'Sandared', 'Viskafors', 'Fristad', 'Dalsjöfors', 'Svenljunga', 'Tranemo', 'Herrljunga', 'Bollebygd', 'Vårgårda', 'Kinna', 'Skene', 'Horred', 'Sätila', 'Fritsla', 'Ulricehamn'] },
    { id: 'lund',          customerId: '61827e63e9a84303da338528', eventsUrl: 'https://folkbiblioteken.lund.se/kalender',  name: 'Folkbiblioteken i Lund',
      cities: ['Lund', 'Dalby', 'Genarp', 'Veberöd', 'Södra Sandby', 'Stångby'] },
    { id: 'sollentuna',    customerId: '5f6096459cf477217a2910ea', eventsUrl: 'https://www.bibliotekenisollentuna.se/evenemang', name: 'Biblioteken i Sollentuna', cityHint: 'Sollentuna' },
    { id: 'nacka-forum',   customerId: '61deed18ae077e04267be088', eventsUrl: 'https://forumbiblioteken.se/evenemang',     name: 'Forumbiblioteken i Nacka',
      cities: ['Nacka', 'Älta', 'Fisksätra', 'Orminge', 'Saltsjöbaden'] },
    { id: 'karlskrona',    customerId: '603e12f94cfcfc2892c1454c', eventsUrl: 'https://bibliotek.karlskrona.se/evenemang', name: 'Biblioteken i Karlskrona',
      cities: ['Karlskrona', 'Jämjö', 'Rödeby', 'Lyckeby', 'Nättraby', 'Holmsjö'] },
    { id: 'ranrike',       customerId: '601d00009cf4776ba2b1aa8f', eventsUrl: 'https://bibliotek.ranrike.se/evenemang',    name: 'Ranrikebiblioteken',
      cities: ['Strömstad', 'Munkedal', 'Kungshamn', 'Tanumshede', 'Fjällbacka', 'Hedekas'] },
    { id: 'knivsta',       customerId: '61a8cff5e9a84303da3388fd', eventsUrl: 'https://www.knivstabibliotek.se/evenemang', name: 'Knivsta bibliotek',            cityHint: 'Knivsta' },
    { id: 'lomma',         customerId: '64b156368094f37d64b9e643', eventsUrl: 'https://biblioteklb.se/evenemang',          name: 'Lomma och Bjärreds bibliotek', cities: ['Lomma', 'Bjärred'] },
    { id: 'ostersund',     customerId: '617fc165e9a84303da3384b0', eventsUrl: 'https://www.ostersundsbibliotek.se/evenemang', name: 'Östersunds bibliotek',
      cities: ['Östersund', 'Lit', 'Torvalla'] },
    { id: 'tierp',         customerId: '64f194488094f34fdca7fb00', eventsUrl: 'https://bibliotek.tierp.se/aktiviteter',    name: 'Tierps bibliotek',
      cities: ['Tierp', 'Söderfors', 'Örbyhus', 'Skärplinge', 'Karlholm'] },
];

export interface AxiellHit {
    id: string;
    event?: {
        title?: string;
        description?: string;
        startDate?: string;
        endDate?: string;
        status?: string;
        location?: { value?: string | null };
        images?: Array<{ imageUrl?: string; primaryImage?: boolean }>;
        targetAudiences?: Array<{ value?: string }>;
        deleted?: boolean;
    };
}

/** Strippa HTML till ren text (description är HTML i API:t). */
export function stripHtml(html: string | undefined): string {
    if (!html) return '';
    return decodeHtmlEntities(
        html
            .replace(/<br\s*\/?>/gi, ' ')
            .replace(/<\/p>/gi, ' ')
            .replace(/<[^>]+>/g, ''),
    )
        .replace(/\s+/g, ' ')
        .trim();
}

/**
 * Heldagsevent i Arena-kalendern: start i lokala midnattstimmen (00:00 eller
 * 00:01 — redaktörerna använder båda). Inget biblioteksevent börjar på
 * riktigt mellan 00 och 01. Lokal tid = processens (Europe/Stockholm).
 */
export function isAllDayStart(start: Date): boolean {
    return start.getHours() === 0;
}

/**
 * Allt som tyder på att eventet kostar: ett belopp ("50 kr", "kr 50", "100:-"),
 * eller avgift/kostnad/biljett/betalning nämnd utan att vara fri.
 */
const COST_HINT_RE = /\d\s*(?:kr\b|kronor|:-|sek\b)|\b(?:kr|sek)\.?\s*\d|avgift(?!sfri)|kostar|kostnad(?!sfri)|biljett|betal|swish/i;

/**
 * Pris för ett biblioteksevent. Axiells eventmodell har inget prisfält (sökning
 * och detaljanrop, undersökt 15/11 2026), och bara ~30 av 2 200 event på två
 * veckor nämner ett belopp. ÄGARBESLUT (Josef 15/11 2026, #249): ett
 * biblioteksevent utan någon kostnadsuppgift visas som gratis. Står det något
 * som tyder på kostnad lämnas priset tomt — runnerns textparser och
 * AI-granskningen får då plocka det ur beskrivningen. Exporterad för test.
 */
export function libraryDefaultPrice(title: string, text: string): string | undefined {
    return COST_HINT_RE.test(`${title} ${text}`) ? undefined : 'Gratis';
}

/**
 * Filialens ort när den INTE står i konsortiets lista men är en SCB-tätort
 * inom medlemsorternas område: "Sturefors bibliotek" → Sturefors (Linköpings
 * kommun), "Linghems bibliotek" → Linghem. Entydig i registret och ankrad i
 * medlemsorterna (80 km: Sysslebäck–Torsby) så att en namne aldrig väljs. Utan den här orten
 * provades filialen ihop med varje medlemsort, och "Sturefors bibliotek,
 * Söderköping" vann — 38 km fel (#247). townIn injiceras för test.
 */
export function branchTown(
    branch: string | undefined, cities: string[] | undefined,
    townIn: (name: string, cities: string[]) => boolean = isTownInArea,
): string | undefined {
    if (!branch || !cities?.length) return undefined;
    const m = branch.match(/^(.+?)\s+(?:huvud|stads|folk)?bibliotek/i);
    if (!m) return undefined;
    const base = m[1].trim();
    const variants = /s$/i.test(base) && base.length > 4 ? [base.slice(0, -1), base] : [base];
    return variants.find((v) => townIn(v, cities));
}

const BRANCH_TOWN_KM = 80;
function isTownInArea(name: string, cities: string[]): boolean {
    // Bara entydiga orter: orten blir eventets nearCity, och en namne
    // ("Ekeby" finns tre gånger) slås upp i fel landsände.
    const own = lookupTownCentroid(name);
    if (!own) return false;
    // Och i en av medlemsorternas KOMMUNER. Avståndet ensamt släppte in
    // grannkommunernas orter: Borås stadsdelsfilial "Göta bibliotek" blev
    // Göta i Lilla Edet, 63 km bort, med 161 event på en punkt (29/11 2026).
    const kommuner = new Set(cities.flatMap((c) => lookupTatortRows(c).map((r) => r.kommun)).filter(Boolean));
    if (!lookupTatortRows(name).some((r) => r.kommun && kommuner.has(r.kommun))) return false;
    return cities.some((c) => {
        const cc = lookupTownCentroid(c);
        return !!cc && !!lookupTatortNear(name, cc[0], cc[1], BRANCH_TOWN_KM);
    });
}

/** Mappa ett Axiell-event → RawEvent. Exporterad för test. */
export function mapAxiellEvent(
    hit: AxiellHit, tenant: AxiellTenant,
    townIn: (name: string, cities: string[]) => boolean = isTownInArea,
): RawEvent | null {
    const e = hit.event;
    if (!e || e.deleted || e.status !== 'PUBLISHED') return null;
    const title = (e.title || '').trim();
    if (!title || !e.startDate) return null;
    const startDate = new Date(e.startDate);
    if (isNaN(startDate.getTime())) return null;

    const apiBranch = e.location?.value?.trim() || '';
    const branch = apiBranch || branchFromText(title, e.description) || '';
    const image = (e.images || []).find((i) => i.primaryImage)?.imageUrl || e.images?.[0]?.imageUrl;
    const audiences = (e.targetAudiences || []).map((a) => a.value).filter(Boolean).join(', ');
    const text = stripHtml(e.description);
    // Filialens egen ort: listans medlemsort, annars tätorten i namnet.
    const ownTown = tenant.cityHint ? undefined
        : branchCity(branch, tenant.cities) ?? branchTown(branch, tenant.cities, townIn);

    return {
        externalId: hit.id,
        title,
        startDate,
        endDate: e.endDate ? new Date(e.endDate) : undefined,
        // API:t saknar publik detalj-URL — kalendersidan + uuid-fragment är
        // klickbar och unik (URL = PRIMARY KEY).
        url: `${tenant.eventsUrl}#${hit.id}`,
        venueName: branch || undefined,
        city: tenant.cityHint ?? ownTown,
        imageUrl: image ? image.replace(/^http:\/\//, 'https://') : undefined,
        description: [truncateAtBoundary(text, DEFAULT_DESCRIPTION_MAX), audiences ? `Målgrupp: ${audiences}.` : '']
            .filter(Boolean).join(' '),
        // Hela texten, inte den kapade: ett "Pris 50 kr" sist får inte missas.
        price: libraryDefaultPrice(title, text),
        hostName: apiBranch || tenant.name,
        // API:t levererar riktiga klockslag (UTC) — UTOM för heldagsevent
        // (utställningar, lovaktiviteter, bokförsäljning), som saknar allDay-
        // flagga och i stället startar 00:00 eller 00:01 lokal tid och slutar
        // 23:59. Höganäs bibliotek 12/10: 8 sådana låg "kl 00" på kartan.
        hasSpecificTime: !isAllDayStart(startDate),
        geocodeCandidates: [
            branch && tenant.cityHint ? `${branch}, ${tenant.cityHint}` : '',
            // Konsortier: filialens egen ort när den går att härleda ("Åstorps
            // bibliotek" → Åstorp) — och BARA den. Övriga medlemsorter provas
            // bara för stadsdelsfilialer utan ort i namnet ("Sylte bibliotek"):
            // "Vilhelmina folkbibliotek, Lycksele" gav Lyckseles mittpunkt,
            // 95 km fel (#247).
            ...(branch && !tenant.cityHint && tenant.cities
                ? (ownTown ? [ownTown] : tenant.cities).map((c) => `${branch}, ${c}`)
                : []),
            branch,
            tenant.cityHint ?? ownTown ?? '',
        ].filter(Boolean) as string[],
    };
}

/**
 * Filialen när API:ts location är tom ({ value: null }) — titeln eller
 * texten bär den ofta. Götabiblioteken 12/10: 25 event utan location låg på
 * null-ön som "Sverige" ("Digitalhjälpen på Linghems bibliotek", "Plats: Ung
 * Zon i Linghem (Gällstadsvägen 22)"). Hellre ingen plats än fel: bara en
 * i/på/vid-fras i TITELN som slutar på ett platsord och har minst två ord
 * ("Stadsbiblioteket" ensamt finns i varje medlemskommun), eller
 * beskrivningens egen "Plats:"-rad (parentesen — gatuadressen — kapas).
 * Exporterad för test.
 */
export function branchFromText(title: string, descriptionHtml: string | undefined): string | undefined {
    const fromTitle = extractVenueFromText(title);
    if (fromTitle && /\s/.test(fromTitle)) return fromTitle;
    const lines = decodeHtmlEntities((descriptionHtml || '')
        .replace(/<br\s*\/?>|<\/(?:p|div|li|h[1-6])>/gi, '\n')
        .replace(/<[^>]+>/g, ' '))
        .split('\n');
    for (const line of lines) {
        const m = line.replace(/\s+/g, ' ').trim().match(/^Plats\s*:\s*([^(]{3,80})/i);
        if (m) return m[1].trim();
    }
    return undefined;
}

/**
 * Ort ur filialnamnet för konsortier: "Åstorps bibliotek" → Åstorp,
 * "Linköpings huvudbibliotek" → Linköping (svensk genitiv: strippa -s när
 * basen är en medlemsort). Stadsdelsfilialer ("Sylte bibliotek") ger
 * undefined → kandidatkedjan provar medlemsorterna i stället.
 */
export function branchCity(branch: string | undefined, cities: string[] | undefined): string | undefined {
    if (!branch || !cities?.length) return undefined;
    const m = branch.match(/^(.+?)\s+(?:huvud|stads|folk)?bibliotek/i);
    const base = (m ? m[1] : branch).trim();
    const lower = base.toLowerCase();
    for (const c of cities) {
        const cl = c.toLowerCase();
        if (lower === cl || lower === cl + 's' || lower === cl.replace(/[aeiouyåäö]$/, '') + 's') return c;
    }
    return undefined;
}

async function fetchTenantEvents(tenant: AxiellTenant, nowIso: string, log: (m: string) => void, signal?: AbortSignal): Promise<RawEvent[]> {
    const events: RawEvent[] = [];
    let start = 0;
    let total = Infinity;
    while (start < total && start < 5000) {
        const params = new URLSearchParams({
            queryString: '*',
            rangeFilters: JSON.stringify([{ field: 'event.endDate', gte: nowIso }]),
            termFilters: JSON.stringify([
                { field: 'event.status', values: ['PUBLISHED'] },
                { type: 'NOT_IN', field: 'event.deleted', values: [true] },
            ]),
            sorts: JSON.stringify([{ field: 'event.startDate', order: 'ASC' }]),
            start: String(start),
            size: String(PAGE_SIZE),
        });
        try {
            const res = await fetch(`${API_BASE}/customers/${tenant.customerId}/search?${params}`, {
                headers: { 'User-Agent': UA, 'Accept': 'application/json' },
                signal: signal ?? AbortSignal.timeout(30_000),
            });
            if (!res.ok) { log(`${tenant.id}: HTTP ${res.status}`); break; }
            const data: any = await res.json();
            total = data.totalHits ?? 0;
            const hits: AxiellHit[] = data.hits ?? [];
            if (hits.length === 0) break;
            for (const h of hits) {
                const ev = mapAxiellEvent(h, tenant);
                if (ev) events.push(ev);
            }
            start += hits.length;
        } catch (err) {
            log(`${tenant.id}: ${(err as Error).message}`);
            break;
        }
    }
    return events;
}

export const bibliotekEngine: Engine = async (config, ctx) => {
    let tenants = AXIELL_TENANTS;
    if (config?.tenantIds?.length) {
        tenants = tenants.filter((t) => config.tenantIds.includes(t.id));
    }
    const nowIso = ctx.windowStart.toISOString();

    const perTenant = await mapPool(tenants, CONCURRENCY, async (t) => {
        const evs = await fetchTenantEvents(t, nowIso, ctx.log, ctx.signal);
        ctx.log(`${t.id}: ${evs.length} event`);
        return evs;
    });

    const all = perTenant.flat();
    ctx.log(`${tenants.length} tenants → ${all.length} event totalt`);
    return all;
};
