# Arrangörserbjudandet

Hur arrangörerna kontaktas, vad de erbjuds och vad som kan bli betalt. Planen togs fram
29/9 2026 och det här dokumentet skrevs 30/9. Allt arbete sker i Vad kul-studion:
**vadkul.se/admin → Marknad**. Tekniken står i `vadkulyt/README.md` under Marknad.

## Målet

1. **Länkar tillbaka till vadkul.se** från arrangörernas sajter. Det är den största
   SEO-hävstången för en ung domän.
2. **Betalande arrangörer.** Gratis först, fråga om det betalda, och bygg det betalda först
   när någon har sagt ja. Priset är en gissning tills en arrangör har svarat.

Boost (99 kr per event och vecka) passar en förening med en konsert, men inte Visit
Linköping med hundratals event. Kommuner och destinationsbolag köper hellre en sak per år
som går att fakturera. Siffrorna är fortfarande blygsamma (Visit Linköping: cirka 1 500
visningar och 110 klick), så det som säljs är synlighet och en egen plats, inte klick.

## Trappan

| Steg | Innehåll | Pris | Läge 30/9 |
|---|---|---|---|
| 1. Gratis dörröppnare | Arrangörssida (`vadkul.se/arrangor/<namn>`) med alla deras event, och en månadsrapport med deras siffror. I utbyte: en länk från deras sajt. | 0 kr | Sidan live sedan 29/9. Månadsrapporten inte byggd. |
| 2. Arrangör Plus | Deras logga i brickan på kartan, klick på loggan visar alla deras event, "Följ arrangör" (notis om nya event), några boost-veckor ingår, mer statistik. | 300-500 kr/mån eller årspris | Bara filtret "visa alla deras event" (`?arrangor=`) finns. |
| 3. Karta på deras sajt | Inbäddad karta med "Drivs av vadkul.se". Arrangörsläge (deras egna event, del av Plus) eller stadsläge (allt i kommunen, egen affär med kommuner och destinationsbolag). | Några tusen kr/år | Inte byggt. |

## Vem får vad

Studion väljer mall själv och visar den ovanför texten ("Mall: …"). Antalen gäller 30/9.

| Segment | Antal | Kanal | Mejlet innehåller | Frågan om det betalda |
|---|---|---|---|---|
| Kommun eller destinationsbolag (Visit X, X kommun, X stad) | ~225 | Mejl | Arrangörssidan, siffrorna, be om en länk | En karta över allt som händer i orten på deras egen sajt, och en månadsrapport |
| Övriga arrangörer med arrangörssida | ~768 | Mejl | Arrangörssidan, siffrorna, be om en länk | Deras logga på kartan, och en månadsrapport |
| Facebook-arrangörer | ~257 | Messenger | Kort version av samma sak | Samma som deras typ |
| Svenska kyrkan, PRO, Korpen (ingen arrangörssida) | ~1 350 | Vänta | Bara att eventen finns med | Ingen. De är dolda som förval på kartan. Vänta tills erbjudandet är testat på de andra. |
| Privat adress (gmail, telia, hotmail …) | - | Mejl | Bara gratissidan | Ingen (se Juridik). Leta hellre upp föreningens egen adress. |

Siffrorna nämns bara när de är värda att visa: minst 50 visningar, och klicken bara från 10.

Länkfrågan fungerar inte på kommunernas förvaltningar. Se [Kommuner](#kommuner-lärdomar-från-svaren-1210) nedan.

### Synas på kartan (1/1 2027): första mejlet till arrangörer

Boosten och en egen plats på kartan går att köpa på [vadkul.se/skylt](https://vadkul.se/skylt),
så första mejlet till övriga arrangörer visar nu det som finns i stället för det som är på gång.
Varianten heter **Synas på kartan** och studion väljer den själv. Den ersätter Start för den
gruppen, och regeln om inget pris i första mejlet gäller inte längre för det som redan säljs.

1. Vem Josef är, två av deras populäraste event och arrangörskortet.
2. Tre rutor: **Gratis** (det de redan har), **Boosta ett event** (99 kr för en vecka) och
   **Egen plats på kartan** (från 100 kr för en månad). En länk, till vadkul.se/skylt, mätt med
   `utm_campaign=arrangorsmejl`.
3. En enda fråga: vill ni se ett förslag med er logga på kartan? Svara ja, så kommer en bild.
   Den som svarar ja väntar på en bild, så gör förslaget samma dag.

**Utseendet är medlemsmejlens** (Josef 2/1 2027, efter nyårsmejlet): ordmärket, kartbilden, huset
och blå knappar, byggt av `kampanjmejl.py` i vadkulyt. Bilderna ligger i
`apps/web/public/mejl/arrangor/` och måste vara deployade. Påminnelser och svar är vanliga mejl.

Länkfrågan är borttagen ur första mejlet. Den tas när de har svarat.

**Lova aldrig fler klick i siffror.** 1/1 2027 hade 183 arrangörer egen adress och var inte
kontaktade. Fyra av dem hade minst 50 visningar och ingen hade 10 klick.

Kommuner, destinationsbolag, Svenska kyrkan, PRO, Korpen och privata adresser får fortfarande
Start, utan priser. Påminnelsen till arrangörer ställer samma fråga om bildförslaget.

### Varianterna (7/10): stegvis, inte erbjudandet direkt

Start gäller sedan 1/1 2027 bara dem som inte får Synas på kartan. Punkterna 1 och 2 nedan är
historik: appen är släppt, och Start säger nu att den finns.

Studion har fyra varianter att välja mellan ovanför mejltexten: **Start**, **Erbjudande**,
**Påminnelse** och **Svar**. Studion föreslår en utifrån mejlhistoriken (start för första
kontakten), men valet är ditt.

**Start** är nya förstahandsvalet: bygg relationen först, kom inte med erbjudandet direkt.
Den innehåller arrangörssidan, länkfrågan och två nyheter i stället för paketen:

1. **Appen och förhandskoden:** vi släpper snart VADKUL som app, och den som svarar står på
   listan för en förhandskod när den släpps. Gratis, ofarlig för alla segment, och ger en
   anledning att svara - då har vi en dialog.
2. **Det som är på gång för arrangörer** (bara för dem som får frågan om betalt): egen symbol
   på kartan så att deras event känns igen direkt, och kampanj-event där de väljer vilka av
   sina event som ska lyftas fram lite extra. Formulerat som "det öppnar vi stegvis", inget
   pris och inga paket.

**Erbjudande** är det gamla fulla mejlet med paketrutorna och frågan om det betalda. Används
som steg två när någon har nappat, eller direkt när det känns rätt.

### Så är erbjudande-mejlet uppbyggt (1/10)

1. Hälsning och vem Josef är, med två av arrangörens **populäraste** kommande event som
   exempel (🔥 enligt kartans klassning först, sedan högst popularitetspoäng). Pipelinen
   väljer dem (`organizerStats` i apps/scraper), inte de närmaste i tid.
2. **Arrangörskortet:** deras sida på vadkul.se med knappen *Se er sida*. Hur många event de
   har på kartan **just nu** (och hur många av dem som är 🔥 populära) står för sig.
   Visningar och klick står för sig med bildtexten "för era event från den senaste månaden
   och framåt". Det är vad siffrorna mäter: totalt antal visningar och klick för event i
   spegelns fönster (30 dagar bak och alla kommande). Visningar har ingen dagshink, så en
   ren 30-dagarssiffra går inte att räkna ännu.
3. Sidan är gratis och uppdateras varje natt. Be om en länk.
4. **Paketen** ("Så kan ni få ut ännu mer av vadkul.se"):
   - **Gratis** (grå ruta): egen sida, länk vidare till deras sajt och biljetter, på kartan
     och stadssidorna.
   - **Arrangör Plus** (blå ruta): logga på kartan, event framlyfta hela veckan, följare får
     notis, månadsrapport.
   - **Karta på er egen sajt** (blå ruta, bara kommuner och destinationsbolag).
5. Frågan: "Vi öppnar Arrangör Plus för ett fåtal arrangörer först. Vill ni vara med från
   början? Svara bara på det här mejlet, så berättar jag mer och vad det kostar." Inget pris
   i första mejlet; det sätts när de första har svarat.
6. Rättelser och avregistrering, hälsning, signatur.

I studions textruta skrivs paketen som en **fetstilad** rad följd av rader som börjar med
"- ". **Förhandsvisa** visar hur det ser ut hos mottagaren.

## Kommuner: lärdomar från svaren (12/10)

Två kommuner svarade samma dag. Båda svaren gäller fler än dem. Hela arbetssättet mot
kommuner står i [kommunstrategi.md](kommunstrategi.md).

**Förvaltningarna länkar inte till oss.** Jönköpings kommun (kommunikationsenheten) svarade
att de inte länkar till enskilda företags webbplatser i marknadsföringssyfte. Kommunen ska
vara opartisk enligt regeringsformen och får inte gynna enskilda företag utan sakliga skäl.
Räkna med samma svar från de flesta förvaltningar. Argumentera inte emot: det är en princip,
inte en bedömning av vadkul.se.

**En evenemangsguide är källan, inte arrangören.** Visit Eskilstuna påpekade att arrangörerna
själva registrerar sina event i Eskilstunas evenemangsguide, som drivs av Kultur- och
fritidsförvaltningen. Det var alltså missvisande att Visit Eskilstuna stod som arrangör.
Rättat i pipelinen 12/10 (`detailOrganizer` i sitevision-motorn, PR #128): eventen visar nu
arrangören från guiden. Fler kommunala kalendrar fungerar så. Kolla det innan ett mejl kallar
kommunen arrangör.

### Vad vi frågar kommuner om i stället

- **Rättelser och en kontaktperson för kalendern:** vem ska vi höra av oss till om datat
  ändras? Frågan är ofarlig och ger en kontakt.
- **Neutral listning, på samma villkor som andra.** Sakliga skäl och likabehandling är vägen
  in. Det kan vara en sida om var invånarna hittar evenemang som listar flera kalendrar, eller
  en sida om hur kommunens öppna data används. Fråga en gång och tryck inte på.
- **Argumentet är invånarnyttan, inte vår.** Kommunens kalender visar kommunens evenemang.
  Vi visar dessutom föreningarnas, församlingarnas och scenernas, gratis för alla. Fler
  invånare hittar då det som händer, vilket ligger i kommunens uppdrag. Ge en siffra för orten
  (Jönköping 12/10: drygt 600 evenemang de kommande 30 dagarna inom 15 km, från ett 80-tal
  arrangörer, och ungefär en fjärdedel från kommunens egna sidor). Två gränser: argumentet
  löser inte likabehandlingen, så be om en plats där flera kalendrar kan stå, inte om en länk
  bara till oss. Påstå inte heller att vi är ideella, för boost och affiliate syns på sajten.
- **Över kommungränsen:** kartan visar hela regionen. Invånarna ser vad som händer i
  grannkommunerna, och kommunerna ser varandras utbud och kan inspireras av det. Argumentet
  passar regionen och kultur- och fritidsnämnderna bättre än den som förvaltar webben.
- **Rätt mottagare:** argumentet passar kultur- och fritidsförvaltningen, som ska stödja
  förenings- och kulturlivet, bättre än kommunikationsenheten, som förvaltar webben.
- **Skriv för diariet.** Allt till en kommun blir allmän handling och kan läsas av politiker
  och journalister. Det är en fördel för medborgarargumentet, men bara om texten håller: en
  saklig ton, siffror som stämmer och inga överdrifter.
- **Länkfrågan** behåller vi för destinationsbolag som drivs som aktiebolag och för övriga
  arrangörer. De har oftast friare händer än en förvaltning, men vissa svarar som Jönköping.

### Så dokumenteras ett kommunsvar

- **I studion**, som är källan för varje kontakt: status **Svarat** och inte Nej tack, så länge
  de inte bett oss sluta höra av oss. Skriv under Anteckning vad de sa, deras skäl och ett
  eventuellt ärendenummer.
- **Här i tabellen**: bara svar som säger något om hur kommuner resonerar i allmänhet, till
  exempel en princip, en rättelse eller ett ja. Nästa mall kan bygga på dem. Inga namn på
  tjänstepersoner, bara roll.

| Datum | Kommun | Vem | Vad de sa | Vad vi gjorde |
|---|---|---|---|---|
| 12/10 2026 | Eskilstuna | Visit Eskilstuna, info@ | Evenemangsguiden är inte arrangör. Arrangörerna registrerar själva, och guiden drivs av Kultur- och fritidsförvaltningen. | Arrangören visas per event (PR #128). Svarar när arrangörssidorna är uppdaterade. |
| 12/10 2026 | Jönköping | Webbansvarig kommunikatör, kommunikationsenheten | Länkar inte till företag i marknadsföringssyfte, med hänvisning till opartiskheten i regeringsformen. Ärende 2026KC159200. | Ingen länk. Tackar och frågar om neutral listning. |

## Så jobbar du i Marknad

1. **Välj arrangörer:** sortera på *Flest visningar*. Kolumnen ✓ visar vilka som har e-post.
   Börja med de största som har arrangörssida.
2. **Kolla adressen:** under e-postfältet står var den hittades. Öppna källan om du är osäker.
   Hembygdsföreningarnas adresser är ofta en styrelseledamots privata.
3. **Välj variant** (Start för första kontakten), **skriv om första raden personligt** och
   klicka **Skicka**, eller **Lägg som utkast i Zoho** om du vill se det där först.
   Facebook-arrangörer: **Kopiera texten**, skicka i Messenger och klicka **Markera som
   skickat**.
4. **Svar** syns i studion inom tio minuter (status Svarat). Läs och svara i Zoho, sätt
   sedan status **Positiv** (vill ha loggan, kartan eller rapporten) eller **Nej tack**, och
   skriv vad de sa under Anteckning.
5. **Följ upp:** filtret *Följ upp* visar de som fått mejl för minst en vecka sedan utan att
   svara. Studion föreslår en kort påminnelse. En påminnelse, sedan släpper du det.

Takt: högst 20 mejl om dagen. Studion stoppar vid 20.

## Regler

- Personliga mejl från josef@vadkul.se, ett i taget. Aldrig massutskick eller BCC.
- Varje första mejl har raden "Vill ni inte att jag hör av mig igen räcker det med ett kort
  svar." Den som tackar nej får status Nej tack, och studion skickar inte till dem.
- Högst en påminnelse.
- Månadsrapporten går bara till dem som sagt ja.
- Det som inte är byggt (Arrangör Plus, karta på deras sajt) presenteras som nästa steg, aldrig
  som något som finns att köpa, och utan pris. Det som säljs i dag får ha sitt pris i mejlet.
- Siffrorna knappas aldrig in för hand. De räknas varje natt av pipelinen.
- Visningssiffrorna visas aldrig publikt på vadkul.se, bara för arrangören själv.

## Juridik i korthet

Det här är ingen juridisk rådgivning, men det är utgångspunkten för mallarna:

- E-post till företag, föreningar och kommuner (juridiska personer) får användas i
  marknadsföring utan förhandssamtycke, men mottagaren ska enkelt kunna tacka nej. Det
  gör raden om att svara.
- Till privatpersoner, även enskild firma, krävs samtycke. Därför frågar studion inte om
  något betalt när adressen ser privat ut.
- Adresserna är hämtade från arrangörernas egna sajter och finns bara i studion. Ber någon
  om det: sätt Nej tack och töm e-postfältet.

## När någon säger ja

- Samla Positiv-svaren. När två eller tre vill ha samma sak: sätt pris och bygg.
- **Plus:** Stripe-abonnemang (månad eller år), med faktura som alternativ för kommuner.
  Loggan i brickan ska stämmas av mot kartans ägarbeslut i `.claude/skills/kart-ui/` först.
- **Karta på deras sajt:** räkna på kostnaden per kartvisning först. Alternativ: egna
  kartplattor, eller en lista med en statisk kartbild som öppnar kartan vid klick.
- **Månadsrapporten:** ett automatiskt mejl från studion till Positiv-arrangörerna.
  Datat finns redan (`arrangor_historik` i studion).

## Övriga intäkter

- **Boost:** 99 kr per event och vecka, live sedan 19/8 ([stripe-event-boost.md](../stripe-event-boost.md)).
- **Affiliate:** Ticketmaster via Impact, live sedan 31/8. Tiotals kronor i månaden med dagens
  trafik ([affiliate.md](../affiliate.md)).
- **Datalicens:** Voxcompanion (Guide My Trip) har pratat om 2 500-5 000 kr/mån och väntar
  tills de har egna kunder.

## Öppet

- Studions kommunmall ber förvaltningar om en länk. Byt mot frågan om kontaktperson och neutral
  listning (se Kommuner ovan). Mallen bor i vadkulyt.
- Skicka de första 15-20 mejlen, störst först, och se vad som händer.
- Länkar med `?ref=mejl` för att se om mottagarna klickar (inte byggt).
- Studsade mejl (mailer-daemon) hanteras inte än.
- DMARC-post saknas för vadkul.se (`_dmarc.vadkul.se`, TXT `v=DMARC1; p=none`).
- Adress saknas för ~1 420 arrangörer på delade sajter utan egen undersida (Svenska kyrkan,
  Göteborgs kalender, biblioteken, Naturskyddsföreningen, Friluftsfrämjandet) och för ett
  tjugotal stora som bara har kontaktformulär (Linköpings kommun, Upplev Växjö, Visit Stockholm …).
