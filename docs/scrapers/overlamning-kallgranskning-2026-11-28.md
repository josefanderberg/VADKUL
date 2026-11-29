# Överlämning: källgranskningen 28/11 2026

Samlingsticket: #298. Delar: #299 (kyrkan, klar), #300 (kommunkällor som gav för lite), #301 (kommunkalendrar
vi saknade), #302 (avkastningsvakt och struktur), #303 (sitemap-taket), #304 (bibliotek).

Läs det här först om du tar vid. Det säger vad som är gjort, vad som ska kontrolleras, vad som är kvar i
vilken ordning, och vilka fällor som kostade tid.

## Bakgrund

En jämförelse mot konkurrenten Runt knuten visade att vi i dag har 2 727 event mot deras 3 370, men bara
48 % av deras finns hos oss. Vi trodde att kommunerna var täckta. De var det inte: källorna fanns i
registret men läste bara första sidan av kalendern, och inget larm såg det. Ägarens besked: laga
källorna, hämta in och kontrollera allt, och gör sedan en genomgång av strukturen. Fönstret ligger kvar
på 30 dagar.

Rapport och underlag ligger utanför repot, i `~/3d/runtknuten-granskning/` på minin:
`RAPPORT.md`, `data/` (bl.a. `kommunkalendrar-diagnos.csv` och `alla-deras-kallor.csv`), `kommun/`
(utredarnas configs och resultat per kommun) och `verktyg/`.

## Gjort 28/11

Allt ligger på main. Kör `git log --oneline --since=2026-11-28` för listan.

| Område | Vad | Mätt |
|---|---|---|
| Svenska kyrkan (#299) | Sidtaket 400 kapade fönstret vid 9 december. Taket är 1 500 och motorn varnar om den inte når listans slut. | 11 747 → 21 491 kandidater, 9 723 nya sparade |
| Sitemap-motorn (#303) | Datumminne: sidor med passerade event, eller event bortom fönstret, hoppas över före taket. Taket räknar bara olästa sidor. | 222 av 705 källor kastade minst 80 % av det de hämtade |
| Runnern (#303) | Pågående event (giltigt slut, högst 30 dygn) sparas även när starten har passerat. Kända adresser vars tillfälle har passerat läses om och tiden flyttas fram. | Gävle: 15 av 92 poster stod på en passerad dag |
| SiteVision-motorn (#300) | Fyra nya postformer i items-API:t, Jönköpings och Mölndals fältnamn, nytt läge `webstepApi`, sammanträdesfiltret i alla API-lägen. | Jönköping 9 → 228, Kalmar 1 → 79, Mölndal 13 → 68 |
| Nya och ändrade motorer (#300) | `stockholm-kalendarium` (ny), wp-rest `acfDate`, Optimizely `listApi: 'eventlistpage'`, Cruncho läser alla sidor, årlösa datumintervall, "klockan 15.00". | Stockholm 9 → 377 sparade |
| Registret (#300, #301) | Cirka 45 kommunkällor lagade eller nya. | 2 385 + 349 + 270 nya event sparade i de skarpa körningarna |
| Bibliotek (#304) | Tio Axiell-bibliotek på egen adress. | 903 nya event |
| Larm (#302) | `ctx.warn` i motorerna och larmtypen `ofullstandig` i `npm run alerts`. | |

Sparade event per källa i den skarpa körningen: Stockholms kalendarium 377, Sundsvall 231, Jönköping 223,
Haninge 166, Åre 167, Sigtuna 162, Skellefteå 128, Södertälje 108, Nacka 103, Lund 99 (316 hittade, resten
kända), Kalmar 85, Boden 67, Visit Varberg 66, Mölndal 63, Umeå universitet 63, Gnesta 56, Kungälv 47,
Partille 42, Flen 41, imariefred 41, Tierp 39, Västerås 38, Härryda 36, Oskarshamn 34, Huddinge 31.

## Gjort 28/11 kväll (andra passet)

| Område | Vad | Mätt |
|---|---|---|
| Torrkörda källor | Solna, Båstads kommun, Laholm och Linköping körda skarpt. | 22 + 23 + 0 (alla 27 fanns) + 84 nya |
| SiteVision `hiqSearchApi` (#300) | Västerås läser kalenderns POST /search i stället för sitemapen. | 57 event, 55 i fönstret i spegeln |
| SiteVision `limeListApi` (#300) | Limeparks filterable list: Vingåker och Tierp. Kopiorna av serier finns bara i listan. | Vingåker 60 i fönstret mot 42, Tierp 43 mot 41 |
| `urlDateRegex` borttagen (#300) | Sundbyberg, Östra Göinge, Tranemo, Kil, Borlänge, Eksjö, Visit Eksjö. Datumminnet ersätter filtret. | Borlänge +10, Kil +4, Visit Eksjö +4, Eksjö +3, Tranemo +1 |
| Östersund (#300) | `visit-ostersund` tar startdagen ur `.kontakt-wrap`; nytt `contentSweep`. `ostersund` (wp-rest) avstängd. | 132 tider rättade, Julbord på Tiki 4/12 |
| Spärr i runnern (#303) | Ett passerat event flyttas bara fram till ett tillfälle inom 35 dagar (`STALE_MOVE_MAX_DAYS`). | Se fällan nedan |
| Skräprader | Älvkarleby, Götene och 16 Jönköpingsrader med "Läs mer om" dolda. Tre felflyttade Östra Göinge-rader dolda. | |
| Helsingborg (#300) | Ny post `helsingborg-event` på sitemap-motorn (sidornas JSON-LD); wp-rest-posten avstängd. Två nya motorval: `jsonLdUtcIsLocal` och `dateMemoryIgnoresLastmod`. | 53 → 170 i fönstret efter första 300 av 892 sidor; tiderna stämmer mot sidorna |
| Ånge (#300) | `ange-kommun` avstängd: 28 av 29 event fanns i `cruncho-destinationsundsvall` med rätt punkt, medan den här lade dem upp till 23 km fel. 28 tvillingar dolda. | |

**Fällan i #303 som hittades i kväll:** när en känd adress med passerat tillfälle läses om tar datumtolken
det första framtida datumet på sidan. Östra Göinges sidor bär listan "Fler evenemang", så "Byakväll med
julskyltning" (26/11) flyttades till 14 januari. Samma sak har alltid kunnat hända i refresh-körningarna. Spärren
stoppar långa hopp, men inte ett datum ur en sidolista inom 35 dagar. Botemedlet per källa är ett utpekat
datumfält (`detailDateSelector`). Kontrollera raderna `⏭️ nästa tillfälle` i nattloggen: samma nya dag på
flera olika titlar från samma källa är tecknet.

**Inte gjort, med skäl:**
- **Hoodin** (Hässleholm, Kävlinge): API-anropet med sidans `hoodinToken` nekades av behörighetsspärren i
  Claude Code, samma som för utredarna. Sidan själv bär bara platshållare, ingen sitemap finns. Kräver att
  Josef godkänner anropet, eller att någon kör proben för hand.
- **Helsingborg**: KLAR samma kväll, se tabellen. De första nätterna läser 300 sidor i taget (cirka 11
  minuter); 110 av de första 300 sidorna i sitemapen var borttagna (404) och är ihågkomna.
- **Alingsås och Eslöv** (samma Municipio-mall): sitemap-vägen ger inget mer. Alingsås 33 i fönstret som i
  dag, Eslöv har redan 61 mot konkurrentens 38.
- **Tysta scener, kontrollerade:** Nalen (`nalen`, status dead) har nu JSON-LD med `startDate` på
  konsertsidorna, men provkörningen gav 260 av 262 bortom fönstret: sidan bär också andra konserters datum,
  så motorn tar fel nod. Kräver att rätt Event-nod väljs (namnet mot sidans h1) innan källan slås på.
  Norrbottensteatern ger 2 event ur 7 föreställningssidor; deras 83 är speldatum (ägarbeslut 1).
  Skansen: 22 sidor, alla utanför fönstret i dag. GöteborgsOperan och NorrlandsOperan ej provade i kväll.
- **Flen**: kalendern har 60 event, så taket på 120 kostar inget i dag.
- **Kil** fick inte datumrutan: Kils ruta saknar klockslag, och fritexten ger rätt tid på alla 15.

## Gjort 29/11

| Område | Vad | Mätt |
|---|---|---|
| Nattkörningen 29/11 | Klar 07:07, exit 0, alla 29 commits pushade. Spärren höll: 245 framflyttningar, ingen längre än 35 dagar. | 52 393 synliga från 29/11 00:00 |
| Datumtolken | `(?<!\d)` före dagen i tre mönster: Destination Uppsalas månadsväljare ("…2026 december 2026") gav 161 event på 26/12. Klustret dolt med `oneoff-hide-stale-dateclusters` (159 dolda, 2 riktiga kvar). | |
| Ny mätning mot Runt knuten | Se "Precisionen mot Runt knuten". | 43 % → 56,5 % |
| Ortsregeln | `utils/localityFromText` i runnern + `repair-centroids-from-text`. | 519 event till rätt ort |
| bio.se | Ny motor `bio-se`: ~260 biografer, en rad per visning, biografens koordinater. | 2 434 visningar i 30 dagar, 0 → 2 434 |
| Tickster-orter | Tolv orter till i `TICKSTER_TOWNS` (Hudiksvall, Ystad, Katrineholm, Strängnäs, Söderhamn, Söderköping, Kiruna, Vimmerby, Norrtälje, Filipstad, Sjöbo, Alvesta). | ~500 event på ortssidorna |
| Equmeniakyrkan | 65 församlingar som avstängda poster (`EQUMENIA_FORSAMLINGAR`), väntar på #305. | Borlänge provkörd: 13 i fönstret |
| Webbticket #305 | Frikyrkor och SPF bara inzoomat; listan under kortet visar inzoom-källan när man kommit via dess markör. | |

**Inte gjort, med skäl:** Hoodin och kyrkans plats-API kräver en nyckel ur sajtens publika JavaScript;
båda anropen nekades av behörighetsspärren. SPF har ingen gemensam datakälla (föreningarnas kalendrar är
inbäddade Google-kalendrar och egna sajter). Idrottens svenskalag/laget kräver urval av seniorlagens
hemmamatcher ur klubbkalendrar med träningar. Nalen tar fel JSON-LD-nod.

## Gjort 29/11 kväll: tider, staplar och spökevent

Josef 29/11: "Viktigast är att kolla så det stämmer med runtknuten. Vi vill inte ha massa event på samma
plats eller att de blir fel tid." Mätt mot de 23 694 matchade eventen, varje event räknat en gång (tiderna
i SQLite är UTC, jämförelsen räknar om till svensk tid). Skripten ligger utanför repot i
`~/3d/runtknuten-granskning/skript/qa-2026-11-29/` (LÄSMIG där).

| Fel | Orsak | Åtgärd | Mätt |
|---|---|---|---|
| Sluttiden som start | "Tid: 08.00 - 18.00": kvällsregeln (≥17) i sitemap-motorn tog slutet. Mullsjö, Tyresö, Upplands Väsby, Bollnäs, Norrtälje, Västervik | `utils/startClock`: intervallets start efter rubriken, inga öppet-/telefontider, ingen kvällsregel | 715 sidor: 507 → 597 rätt, 0 blev fel |
| Vetlanda 29 av 29 fel | Svelte-mallen bär SLUTET i datumelementets `datetime` | Klockan ur syskonet `<time datetime="14:00">` | 25/26 rätt |
| Inget klockslag | Indraget åt 4 000-teckensbudgeten (Studiefrämjandet); `.content` utan tid (Kulturkvarteret) | Blanktecken ihop före kapning; läs vidare från rubriken | |
| Visit Helsingborg +1 h | JSON-LD lokal tid märkt `+00:00` | `jsonLdUtcIsLocal` | 30/32 fel → rätt |
| wp-rest utan tid | "Datum: … Tid: 13.00–18.00": datumtolken tar bara tid direkt efter datumet; Tribe märker allt heldag (Roslagen) | `pickStartClock`/`clockOnDay` på innehållet, också för Tribe-heldag | Eslöv 2→31/31, Alingsås 4→23/23, Roslagen 1→20/20, Ängelholm 1→8/8 |
| SiteVision utan tid | Listan har bara datum | Nytt val `detailTime` på tio källor (`clockOnDay`: raden med eventets dag) | Järfälla 62/63, Gnesta 15/17, Visit Flen 27/27 |
| `fix-times` | Tog första "klockan" i rå-HTML (telefontider, publiceringstid), 300/natt, flaggan skrevs inte till Firestore | Samma regler; flaggan med; kön körd i kväll | 319 sidor: 198 → 245 rätt, 62 → 24 fel |
| Omläsning flyttade dagens event | Datumtolken hoppar över dagens datum (publiceringsdag) | `refreshEventTime`: ett event i dag flyttas inte till en senare dag | Tyresö 29/11→24/12, Vetlanda |
| Kyrkans hus i Uppsala | "Kyrkans hus" utan ort gav kansliet: 87 event från hela landet | `GENERIC_HOUSE_RE`: generiskt hus bara mot en ort i frågan, inom 8 km | 82 flyttade, 5 utan ort av kartan |
| Göta bibliotek | Borås stadsdel blev orten Göta i Lilla Edet (63 km) | Filialens ort måste ligga i en medlemskommun | 161 flyttade |
| Scener på stadsmitten | En-venue-källor med staden som plats (Stora Teatern, Dramaten, Liljevalchs …) | `defaultVenue` på 13 källor; "plats = staden" räknas som saknad; `venueFixes` Bio Skandia, Klarabiografen, Bio Roy | 147 + 36 flyttade |
| Faktaruta som platsnamn | ": Nya Allén 11, Trädgår'n Datum: … Ålder: 18+" | `stripLabelSoup` i `normalizeLocation` | 69 tvättade, 7 flyttade |
| Spökevent | Passerat event, datum utan år gissat framåt ("JULSHOW 2025" i dec 2026, "Rytmus Jul 2024") | `titleNamesEarlierYear` i runnern; `oneoff-hide-past-year-titles` | 44 dolda |
| Studentnationer | Nattens `repair-geo` läste "Kalmar" i "Kalmar nation" som stad och flyttade Uppsala-nationerna till Kalmar, Stockholm, Göteborg | "… nation" är ingen ort i repair-geo, första-ordsregeln och ortsregeln | 71 tillbaka |
| Tekniska museet 0 event | Ny sajtkarta (`event-sitemap.xml`, `/event/`) | Config | 20 event |
| Fel dag på flertillfällessidor | "fram till 18 december" i ingressen vann över sidans "Datum: 4 december" | `labeledSingleDate`: ett ensamt etiketterat datum vinner | 0 dagar ändrade på 715 provsidor |

Resultat i spegeln efter körningarna (45 sitemap-källor omlästa, 488 tider rättade; `fix-times` över hela
kön: 1 327 klockslag ifyllda): **samma tid som Runt knuten 93,5 % → 96,2 %**, vi saknar klockslag 572 → 118,
fel klockslag 424 → 316. Det mesta som är kvar är källor där källan själv säger annat än Runt knuten (Visit
Värmlands API, kyrkans kalender) och biografsidor med flera visningar. Event utan klockslag i 30 dagar:
2 103 → 754. Alla sitemap-källor läser om sina sidor en gång vid nästa ordinarie körning
(`ENGINE_SWEEP_VERSIONS`: sitemap och wp-rest `'2026-11-29'`; de tio `detailTime`-källorna har egen
`contentSweep`), så rättningen når resten under de närmaste nätterna.

Dubbletter: 209 av 46 929 är samma titel och minut inom 1 km från två källor. Nattens `dedupe-cross`
gömmer 320, bio.se-överlappen inräknad.

Kvar på listan:
- **Korpens scheman på stadsmitten** (146 i Göteborg, 83 i Umeå): Zoezi-passen bär hallen, motorn tar
  den inte. Korpen visas bara inzoomat.
- **Biografsidor med flera visningar** (Bio Röda Kvarn, Folkets Hus och Parker): en sida, många tider.
  Hör till ägarbeslut 1.
- **Melodifestivalen 2026** på Malmö Arena står i februari 2027. Sidan kräver JavaScript, inte
  verifierat. Troligen spökevent.
- Granska nästa natts `🔄 tid uppdaterad` i loggen för sitemap-svepet.
- 741 synliga kommande event står på 0,0 (ingen plats): U20 SM-slutspel 55, kyrkans församlingar. Syns
  inte på kartan.
- ~~Korpens seriematcher~~ **BESLUTAT 29/11 (Josef): "behåll bara de öppna passen".** `isLeagueMatch` i
  Korpen-motorn (inget platsantal, ingen kurs, lag- eller racketsport, "Lag A - Lag B"); 1 156 matcher dolda
  med `oneoff-hide-korpen-league-matches`. Kvar: 386 öppna pass. Göteborgs mittpunkt 295 → 96 event.
- Mittpunkterna som är kvar (matchade event utom kyrkan: 31 %): PRO 1 250 av 1 765 och studieförbunden
  (ABF 175/192, SV 99/108, Medborgarskolan 63/65). Utan dem 22 %. PRO-texten har en plats i cirka 380 av
  1 433 mittpunktsevent ("Plats: Stora salen, Seniorcenter, Nygatan 5a", "Var: Gruvan, Grums"), brokigt.

## Kontrollera först

1. **Att nattkedjan gick och pushade.** `git status` ska vara rent från kod, och `git log origin/main..main`
   tomt. Kedjan rebasar 00:30: starta inget 00:29–00:32.
2. **`npm run alerts`.** Leta efter raderna `[ofullstandig]` och `[krasch]`. Fem enstaka event föll på
   "fetch failed" under dagens körningar (Sollentuna, Umeå, Huddinge, Haninge, Lilla Edet). De tas om av sig
   själva.
3. ~~Källor som bara är torrkörda~~ Körda skarpt och kontrollerade i kväll. Solna lägger 58 event på
   "Biblioteket i Solna centrum" utan träff i geokodningen (ortens mittpunkt), se ägarbeslut 3.
4. **Datumminnets omgång två.** De 45 sitemap-källor som stod vid taket (`verktyg/capped.json`) har gjort
   omgång ett: 10 466 sidor hämtade, 124 event sparade, resten ihågkomna. Det är omgång två som når de
   olästa sidorna. Mät då andelen `skipped_outside_window` i `scrape_runs` och skriv siffran i #303.
5. **Dubbletter mellan källor.** Dubblettrensningen kräver samma hus inom 200 m, och flera av de nya
   källorna lägger event på ortens mittpunkt. Kontrollera särskilt:
   - Skellefteå: 112 av 129 titlar finns redan från `visit-skelleftea` under andra adresser.
   - Haninge och Sigtuna mot `bibliotek.haninge.se` och `bibliotek.sigtuna.se` (15 av 162 i Sigtuna).
   - Visit Varberg mot `sb-varberg-se`. Sundsvall: 26 gamla visitsundsvall.se-event ligger kvar tills de
     åldras ut. Ånges event läses både av `cruncho-destinationsundsvall` och `ange-kommun`.
6. ~~Skräprader i spegeln att dölja~~ Dolda i kväll.
7. **Framflyttningarna i nattloggen** (`⏭️ nästa tillfälle`), se fällan under "Gjort 28/11 kväll".
8. **Dubbletter kontrollerade i kväll:** Skellefteå, Visit Varberg och Sigtuna ligger på samma punkt som
   tvillingen (86 av 87, 66 av 67, 25 av 30 par), så nattens dubblettrensning slår ihop dem. Ånge åtgärdat.
   Haninge: "Västerhaninge bibliotek" och "Handens bibliotek" geokodas inte i kommunens källa och hamnar
   12–15 km från bibliotekets punkt. Det är rader i `data/venueFixes.ts`, ägarbeslut 3.

Kontrollskriptet `verktyg/verify_source.py '%värd%'` läser spegeln och skriver antal i fönstret, spridning
per vecka, platsprecision och möjliga dubbletter mot andra källor.

## Så arbetar man

```bash
cd ~/Repos/VADKUL/apps/scraper
export PATH=/usr/local/bin:$PATH
export NODE_OPTIONS="--dns-result-order=ipv4first --network-family-autoselection-attempt-timeout=1000"
```

Utan `NODE_OPTIONS` ger node "fetch failed" mot flera sajter. Flödet per källa:

1. **Prova fristående:** `npx ts-node scout/try-source.ts <motor> <config.js>`. Kör mot en tom databas i
   minnet och skriver ingenting (`--db` för den riktiga spegeln). Configen är en CommonJS-fil,
   `module.exports = { … };`.
2. **Jämför mot facit.** Antalet i fönstret ska ligga i nivå med kalenderns eget antal. Största dag under
   cirka 40 %. Titlarna ska vara event, inte nyheter eller sammanträden.
3. **För in i registret**, kör `npx tsc --noEmit` och `npx vitest run`.
4. **Torrkör:** `npm run sources -- --ids=<id> --dry-run`. Sedan skarpt utan `--dry-run`.
5. **Ticket först, commit sedan.** `gh` saknas på minin: tickets skapas i Chrome. En förifylld adress
   fungerar: `…/issues/new?title=…&body=…&labels=grupp:pipeline,prio:nu&projects=josefanderberg/3`. Sätt
   sedan förälder med alt+shift+P och 153.

`verktyg/apply_cfg.py` för in en config ur `kommun/cfg/` i registret efter en spec-fil. **Fälla:** en
config skriven på en rad blir ett tomt `config: {}`. Det hände Partille och gav "currentPageId saknas"
tills det rättades. Skriv configen på flera rader, och läs diffen.

Sitemap-motorns minnen ligger i `sync_meta` i `events.db`, nycklarna `sitemapDates.v1.<sitemapUrl>` och
`sitemapGone.<sitemapUrl>`. Radera raden för att nollställa en källa. `SCRAPE_FORCE_REFRESH=1` går förbi
datumminnet. Höj `DATE_MEMORY_VERSION` i `engines/sitemap.ts` när datumtolkningen ändras, annars ligger
gamla feltolkade dagar kvar i 45 dagar.

## Kvar att göra, i ordning

### 1. Motorlägen som är utredda men inte byggda

Exempelsvar och fullständiga fält står i `kommun/out/batchN-resultat.json` (fälten `motorandring` och
`motorbehov`) och i `kommun/out/batch5-exempelposter.json`.

- **Hoodin** (Hässleholm 61 event i fönstret, Kävlinge 29; #301). Ny motor. Hämta kalendersidan och läs
  `hoodinToken='…'` ur ett inline-skript. Anrop: `GET /api/v2/items?token=<token>&offset=N&after=<unix-sekunder>&group-events=true&limit=L&output=html&output-template=row&order=ascending&type=event&cleaner=true`
  med `X-Requested-With: XMLHttpRequest`. Svar `{ data: { count, items: [{ id, html }] } }`, bläddra med
  `offset += limit` tills `count < limit`. I `html`: adress `a.wrap_content[href]`, titel `h1.notranslate`,
  start i `time.event abbr.month[title]` (ISO, UTC), lokal `p.venue.location`. `article[data-timestamp]`
  är senast ändrad, inte eventets tid. Värdar: `hassleholms-evenemangskalender.hoodin.com`,
  `evenemang.kavlinge.se`. Utredarna fick inte anropa API:t med sidans token från sin session, så större
  `limit` är oprövat. Token är samma slags öppna klientnyckel som kyrkans.
- ~~**Västerås**~~ KLAR 28/11 kväll (`hiqSearchApi`). (67 event; mellanlösning inne som ger 38). `POST https://www.vasteras.se/appresource/4.7f771e6f148c737db085556/12.5dbd94c219b2bf8e3dc64f07/search`,
  `Content-Type: application/json`, kropp
  `{"currentFilter":{"page":N,"query":"","location":"","categories":[],"startDate":"","endDate":""},"initialLoad":false,"svAjaxReqParam":"ajax"}`.
  Svar `{ total, events: [{ title, url, dateStart, dateTimeStart, dateEnd, startTime, endTime, location, image }] }`,
  15 per sida, `page` från 0, inte kumulativ. Lokalen står bara på detaljsidan (`Plats:` i
  `.sv-event-information`). 9 av 67 är nämndsammanträden.
- **Linköping** (152 kommande; `linkoping-kommun` läser sitemapen, 148 av 152). `POST …/appresource/4.17c8f30e197e3166ee96698/12.54277fb919936ff84a71b6db/search`,
  kropp `query=&page=N&size=50&svAjaxReqParam=ajax`. Svar `{ results: [{ displayName, uri, date: { start: { fullDate }, end: { fullDate } }, location, organizer, admissionFee, description, image: { uri } }], pagination }`.
- ~~**Limeparks "filterable list"**~~ KLAR 28/11 kväll (`limeListApi`, Vingåker och Tierp; Bergsliv behövde det inte). (Vingåker 78 event mot sitemapens 59, Tierp 69 mot 58, Bergsliv).
  `GET <listsida>?page<portletId med _ i stället för .>=N`, 1-indexerad. Läs
  `AppRegistry.registerInitialState('<portletId>', { items, totalCount, listHtml })`. Post:
  `{ name, link, date: { startDate: { screenreader, timestamp } }, image: { url } }`. Lokalen står i
  `listHtml` (`.lp-filterable-list-item-content-details__location`). Vingåker:
  `https://vingaker.se/visit-vingaker/evenemangskalender?page12_3bd80ad31932973acc5cab9=N`.
- **Naturhistoriska riksmuseets dagsprogram.** Dagarna står i `whitelistedDates` i kalendersidans
  `registerInitialState('12.3fcad20519d04843eac29f8b', …)`. Per dag:
  `GET https://www.nrm.se/vart-utbud/kalendarium?sv.target=12.3fcad20519d04843eac29f8b&sv.12.3fcad20519d04843eac29f8b.route=/search&svAjaxReqParam=ajax&date=ÅÅÅÅ-MM-DD`.
  En rad per visning, samma `eventNodeUri` varje dag.
- **Flen**: `…/appresource/4.1e9be04b1926afdd87e38b1/12.12354f29193678fefd026/filter?filters=%5B%5D&page=N&query=*&date=ÅÅÅÅ-MM-DD`
  ger `{ hitCount, offset, events }`, 6 per sida. Dagens lösning räknar upp 20 sidor och kapar tyst vid 120.
- **Sala** (hemtillsala.se): servern skickar inte mellancertifikatet. Sätt `NODE_EXTRA_CA_CERTS` med Telia
  RSA OV CA v4, eller lägg ett val per källa. Config finns i `kommun/cfg/sala.js`.
- ~~**Östersund**~~ KLAR 28/11 kväll: slå på `detailDateSelector: '.kontakt-wrap'` och `detailDateRangeStart: true` på
  `visit-ostersund` nu när slutdagen följer med. 17 event står på intervallets slutdag. Inte provkört.
- **Två små rättningar i SiteVisions grundläge:** kortläsaren saknar platsfältet `[class*="address"]`
  (Haninge gör därför 273 detaljhämtningar första gången), och `closest('[class*="item"]')` stannar på
  rubriken i Limeparks kort.

### 2. Kontroller som inte är gjorda

- ~~**Källor med `urlDateRegex` mot SiteVisions datumslugg.**~~ KLAR 28/11 kväll: filtret borttaget i alla sju. Sluggens datum är publiceringsdagen, inte
  eventdagen. Västerås, Nässjö och Vetlanda är rättade. Kvar att kontrollera: Sundbyberg, Östra Göinge,
  Tranemo, Kil, Borlänge, Eksjö och Visit Eksjö.
- **De 24 minsta kommunerna** i `kommun/rest.json` (140 saknade event) är inte utredda.
- **De 29 kommuner där antalet stämmer men urvalet skiljer** (Gotland, Helsingborg, Malmö, Karlstad,
  Bollnäs). Mest återkommande tillfällen, se ägarbeslut 1.
- **Helsingborg** (se "Gjort 28/11 kväll" för sitemap-vägen och dess två fällor): cirka 450 poster saknar datum i API-texten och hoppas över (`detailDateFallback: false`).
  Datumet står i sidans JSON-LD. Det kräver att wp-rest får samma datumminne som sitemap-motorn.
- **Vara Konserthus:** datumminnet fungerar, men sidtolkningen är trasig (titeln blir "Ev e nemang" och
  två event får samma dag). Behöver egna selektorer.
- ~~**Posten `ostersund` (wp-rest)**~~ AVSTÄNGD 28/11 kväll. läser samma adresser som `visit-ostersund`, sämre. Bör stängas efter
  kontroll.

### 3. Källfamiljer från granskningen som inte är påbörjade

Antal saknade event i 30-dagarsfönstret står i rapportens avsnitt 4.

- Bio: bio.se (152 biografer) och egna biografsajter, 2 615 event. Stockholms biografer ligger i #244.
- Idrottens hemmamatcher via svenskalag.se och laget.se, 1 432. `scout/svenskalag-probe.cjs` finns.
- Frikyrkor (#246), 2 191. SPF och patientföreningar, cirka 570. Riksnäten (Munskänkarna,
  Bygdegårdarna m.fl.), cirka 500.
- Den externa källistan genom snöbollen: 1 791 oprovade domäner med kalenderadress
  (`data/alla-deras-kallor.csv`).
- Tysta scener: GöteborgsOperan, Norrbottensteatern, Nalen, NorrlandsOperan, Skansen.
- Teatrarnas speldatum: Dramaten 9 event mot 368, Kulturhuset Stadsteatern 12 mot 961. Se ägarbeslut 1.
- Bibliotek som inte kör Axiell (#304): Västmanland, Stockholms stadsbibliotek, Södertälje, Alvesta,
  Tingsryd, Danderyd, Karlskoga, Borgholm.
- Julmarknadssvepet och konkurrentens 535 Facebooksidor.

### 4. Strukturen (#302)

Det som gjorde att felen inte syntes:

1. Ingen källa jämför det den läste med vad sajten säger sig ha. Motorerna varnar nu i några lägen, men
   måttet saknas i `scrape_runs` och i täckningsrapporten.
2. Mönstret `catch → logga → return []` finns i många motorer. Ett nätfel ser ut som "inga event".
   Cruncho och Optimizely kastar nu; resten är kvar (bl.a. `goteborgstad`, `slagthuset`, `swehockey`,
   bibliotekens `fetchTenantEvents`).
3. Dagsrapporten listade "hög found, 0 saved" varje dag utan att någon agerade.
4. Registrets `notes` bär kända brister som aldrig blev tickets. 423 av 669 källor står som `experimental`.
5. Prober kördes bara mot kommuner som räknades som otäckta. Södertälje och Sigtuna räknades som täckta
   och provades aldrig. `verktyg/bestevent-all.cjs` provar alla 290 på en minut.
6. `npm run coverage` mäter om något event hamnar i kommunen, inte om kommunens kalender läses.
7. `skipped_outside_window` skiljer inte passerat från bortom fönstret.
8. node når inte `start.stockholm` över IPv6 inom nattkedjans anslutningstid. Stockholmsmotorn hämtar
   därför med `node:https` och `family: 4`. Fler sajter kan ha samma fel.

## Ägarbeslut som väntar

1. **Återkommande event och speldatum.** Josef frågade 29/11 kväll vad det betyder; exemplet som gavs:
   "En döing på drömsemester" på Wermland Opera har sex föreställningar (29/11, 2–6/12) hos Runt knuten,
   en rad hos oss (29/11). De flesta motorer sparar bara första tillfället ("serie-dedup").
   Minst 12 % av det som saknades mot konkurrenten fanns hos oss, på en tidigare dag. BestEvent,
   biblioteken, Nacka, Haninge och Stockholm sparar redan en rad per tillfälle med egen adress. Ska det
   bli regeln? Det rör `url` som nyckel och ger fler rader.
2. ~~Vad som ska synas direkt~~ **BESLUTAT 29/11 (Josef):** frikyrkor och PRO bara inzoomat ("lekplatsnivå"),
   inte i listorna, utom listan under kortet när man kommit via en sådan markör. SPF behandlas som PRO
   (Claudes förslag, inte bekräftat). Webbticket #305. Seniorgympa, disputationer och julottor är
   fortfarande obesvarade.
3. **Platsprecisionen.** Josef 29/11: "Runt knuten har bättre precision än oss. Så vi får komma på hur de
   har tänkt." Se "Precisionen mot Runt knuten" nedan.
4. **AA-möten** (252 hos Runt knuten). Josef 29/11 kväll: "Kanske. Isf bara när man är inzoomad på
   lekplatsnivå." Alltså samma regel som frikyrkor och PRO (#305) om de läggs in. Ingen källa byggd.
5. **Kyrkans plats-API.** Josef 29/11 kväll: "Vi har redan väldigt många av deras event. Så vi hade kunnat
   chilla med dem." Inte aktuellt nu; kyrkans event visas bara inzoomat.

## Precisionen mot Runt knuten (mätt 29/11)

Ny mätning med samma skript som granskningen (deras 290 kommunsidor hämtade på nytt, 41 911 event i
jämförbara fönster): **56,5 % finns hos oss** (28/11: 43 %). Kyrkan 63 % (42 %), PRO 91 % (88 %), allt annat
49 % (41 %). Störst kvar utanför kyrkan/PRO: bio.se 1 367 (åtgärdat samma dag), Tickster-biografer 438,
Equmeniakyrkan 316 och SPF 291 (väntar på #305), svenskalag/laget 469, AA-möten 252.

Fält för fält på de 23 694 matchade eventen:
- **Klockslag:** samma i 91 %, annat i 5 %, vi saknar i 3 %. Inget problem.
- **Lokalnamn:** vi saknar det i 5 %. Inget problem.
- **Platsen:** en tredjedel står på en mittpunkt hos oss (stad 18 %, ort 15 %). När Runt knuten anger en by
  inom kommunen ligger vår punkt mer än 5 km därifrån i 25 % av fallen.

Hur Runt knuten har tänkt: ingen karta, så de hittar aldrig på en punkt. Varje rad har lokal och ORT inom
kommunen ("Villie församlingshem · Skurup · Villie"), och JSON-LD har `geo` bara när de vet den (63 % av ett
stickprov på 103 eventsidor). Kyrkans event har exakt punkt hos dem i 40 av 46: de läser en kyrkvy med
platsernas koordinater (källänkar `svenskakyrkan.se/kalender?eventId=<32 hex>&webId=…`).

Gjort 29/11:
- **Ortsregeln** (`utils/localityFromText`, i runnern och `repair-centroids-from-text`): en mittpunkt flyttas
  till den tätort som står i adressen, lokalnamnet eller titeln. 519 lagrade event flyttade.
- **bio.se** som ny motor: visningarna har biografens egna koordinater.

Kvar, i storleksordning:
1. **Kyrkans platser** (8 899 av 16 037 mittpunktsevent är kyrkans). Kyrkans webbplats hämtar platser från
   `api.svenskakyrkan.se/platser/v4/place?apikey=…&id=<plats-id>` med en nyckel ur sin publika JavaScript;
   vårt kalenderanrop har plats-id:t (`place.id`). Anropet nekades av behörighetsspärren i Claude Code.
   Josef 29/11 kväll: inte nu (se ägarbeslut 5).
2. **Förfiningssteget hinner inte:** 16 037 mittpunktsevent har aldrig provats av `geo-refine` (350 uppslag
   per natt), och Overpass gav upp efter 8 missar i natt. Några förfiningar ser fel ut (en workshop i Östra
   Göinge till Kristianstad, ett bryggeribesök i Hjo till kommunhuset): granska innan takten höjs.
3. **Lokalregistret** (`repair-centroids-from-register`) skulle flytta 218, men registret bär skräpnamn
   ("Information Tid Den 13 december kl. 11.00 …") och rena ortnamn. Städa registret först.

## Fällor som kostade tid

- "Har domänen" betyder ibland bara biblioteket (`bibliotek.<kommun>.se`), inte kommunens kalender.
- `found` i körloggen är bara nya adresser när kända hoppas över. "Hittar 23" kan vara en frisk källa.
- Datumet i SiteVisions adress (`/2026-09-24-familjejulbord`) är publiceringsdagen.
- `<time datetime>` på en detaljsida är ofta "Senast uppdaterad" eller dagen mallen skapades.
- En kalender kan ligga på en annan värd än kommunsajten: `kalender.<kommun>.se` (BestEvent),
  `<namn>.cruncho.co` i en iframe, Hoodin.
- Crunchos destination heter inte alltid som värdnamnet (`atvidaberg`, inte `visitatvidaberg`).
- Ett API kan kräva en parameter för att svara alls (Mölndals `pageSize`).
