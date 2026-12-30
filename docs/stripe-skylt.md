# Skylten med Stripe (#330, egna nålar #462)

Prenumerationen på skylten: en förening, ett företag eller ett ställe betalar
99 kr i månaden och får en större skylt med sin logga på kartan (#232, kartlagret i
#332, granskningen av loggan i #331). Byggd 9/12 2026 på samma sätt som
boosten (`docs/stripe-event-boost.md`): vi skapar Stripe Checkout själva med
`managed_payments` avstängt, och vi frågar Stripe direkt i stället för att
vänta på en webhook.

## Två vägar in (#462, 17/12 2026)

- **Märket:** restauranger och kaféer trycker på sitt märke på kartan
  ("Ditt ställe?"). Nyckeln är kaklens OSM-id och skylten bär matsymbolen.
- **Egen nål:** alla andra. Köpsidan (och stadssidans pitch) leder till
  `/?skyltnal=1`, platsvalet med guldbrickan, och Välj här leder till
  `/skylt?id=<egen nyckel>&typ=verksamhet&lat=…&lng=…`. Nyckeln har typkod 4
  i feature-id:ts form (krockar aldrig med OSM), skylten har ingen symbol och
  följer inget kartval. "Flytta skylten" går tillbaka till platsvalet med
  samma nyckel.
- Köpsidan visar en förhandsvisning med kartans egen ritning innan man betalar.
- Reglerna bor i kontraktet, som functions bakar in: **functions `skylt` måste
  deployas om** för att servern ska godta typen `verksamhet`.

## Tre nivåer och husskyltar (#465, 21/12 2026)

Skylten säljs i tre nivåer efter hur långt ut den syns (kontraktets `SKYLT_NIVA_INFO`):

| Nivå | Pris | Tänds från (webben) | Stripe-pris i functions-miljön |
|---|---|---|---|
| Gatan | 99 kr/mån | zoom 14 | `STRIPE_SKYLT_PRICE_ID` |
| Stadsdelen | 249 kr/mån | zoom 12 | `STRIPE_SKYLT_PRICE_ID_STADSDELEN` |
| Hela staden | 499 kr/mån | zoom 10, högst 3 inom 15 km | `STRIPE_SKYLT_PRICE_ID_STADEN` |

Appen tänder alla ett steg tidigare. Nivån följer med i teckningen, i Stripes metadata
(`skyltNiva`) och på posten (`niva`). Poster utan nivå är gatuskyltar. Kartan har ett
lager per nivå (`loggskyltLayers`), dyrast överst.

**Husskyltarna** ("Vill du synas på kartan?", `packages/kontrakt/src/husskyltar.ts`): tre per
stad i de tio största städerna, en per nivå, med ljust gyllene tavla. Trycket visar vad
man kan bygga och priset, och knappen leder till `/skylt/kop` (#508). De är ingen prenumeration: `api/skyltar` lägger till dem,
och bara när köpspärren är öppen (`SKYLT_KOP_OPPET`). En husskylt viker för en tecknad
skylt på samma nivå inom 400 m, och stadsskylten när staden har sina tre. Platserna är
ungefärliga torg och gator: flytta en genom att ändra koordinaterna i filen.

**Helbild:** `npm run skyltlogga -- <id> <bild> --fyll` låter bilden täcka hela tavlan.

## Köpsidorna (#492, 30/12 2026)

`/skylt` visar allt man kan köpa (hus, skylt, boost) och är portalen från
stadssidorna, profilen och kartan. Varje köp har en egen adress, så att servern
ritar rätt sida direkt: `/skylt/kop` (skylten), `/skylt/hus`, `/skylt/boost`
(egna event) och `/skylt/min?id=` (ändra en plats, #508). De äldre adresserna med
parametrar (`?id=`, `?hus=1`, `?hantera=1`, `?skylt_session=`) skickas vidare av
ett skript först i `/skylt` (`gamlaAdresser.ts`). Lägg nya köp under `/skylt/`:
iOS-appens universella länkar undantar hela mappen.

## Köpa ett spelhus (#490, 30/12 2026)

Företaget betalar en gång: **100 kr för en månad eller 1 000 kr för ett år** (Josef 30/12).
Ingen prenumeration, huset slocknar av sig självt. Köpsidan är `/skylt/hus`.

- Priserna bor i kontraktets `HUS_PAKET` och skickas med till Stripe Checkout
  (`price_data`, mode payment). Det finns **inget pris att lägga upp i Stripe**.
- Callablens handling `husKop` köper och förlänger (`forlang: true`), och `bekrafta`
  skriver posten: `husPaket`, `husTillagg`, `periodSlut` = `avslutas`, `husSessioner`.
  Varje betalning räknas högst en gång, och tiden räknas från betalningen.
- Stänger köparen fliken efter betalningen skriver nattjobbet `synkaSkyltar` huset
  04:15 (det går igenom de senaste tre dygnens betalningar), och släcker de som tagit slut.
- Ett hus kan aldrig köpas ovanpå någon annans aktiva skylt eller en egen levande
  prenumeration. Hinner två betala säger loggen `[skylt] KONFLIKT`: återbetala i Stripe.
- Functions måste deployas före webben: `firebase deploy --only functions:skylt,functions:synkaSkyltar`.

## Hur det hänger ihop

```
Skyltkortet på kartan: "Ditt ställe? Syns med din logga"   (v2MapPoiSignPopup)
        │  länk via kontraktets skyltKopHref
        ▼
/skylt?id=<feature-id>&typ=restaurang&namn=…&lat=…&lng=…    (app/(v1)/skylt)
   status: callable skylt { handling: 'status' }  → ledig / din / upptagen
   formuläret: namn, adress, hemsida → "Teckna för 99 kr/månad"
        │  callable skylt { handling: 'teckna' }
        ▼
Stripe Checkout (mode subscription, STRIPE_SKYLT_PRICE_ID)
        │  success_url = samma sida + ?skylt_session=cs_…
        ▼
callable skylt { handling: 'bekrafta' }
   hämtar sessionen hos Stripe, kräver status complete och att
   metadata.firebaseUID är anroparen, skriver skyltPrenumerationer/{skyltId}
        │
        ▼
Nattjobbet synkaSkyltar 04:15 följer prenumerationerna hos Stripe
(förnyelse, misslyckad dragning, uppsägning). "Hantera prenumerationen" på
köpsidan öppnar Stripes kundportal (handling 'portal'), och returen därifrån
synkar posten direkt (handling 'status').
```

## Loggskylten på kartan (#332)

Kartan hämtar de aktiva skyltarna från `/api/skyltar` (webbens server,
`app/api/skyltar/route.ts`) när den laddas. Svaret CDN-cachas i tio minuter,
så Firestore frågas några gånger i timmen oavsett antalet besökare, och en ny
skylt syns inom tio minuter efter köpet. Varje skylt bär när den slocknar, så
en uppsagd skylt släcks i rätt stund även ur ett cachat svar.

Skylten tänds från zoom 14 (vanliga matställen vid 16): matsymbolen (H6
eller H5) liten överst och under den en vit tavla med loggan, eller med
ställets namn tills loggan är inlagd. Den står på prenumerationens egen
position och den vanliga skylten på samma OSM-nyckel döljs. Skyltkortet är
märkt **Annons** och visar ställets egen adress och hemsida. Logiken bor i
kontraktets `loggskyltar.ts`, ritningen i `components/v2/v2MapLoggskyltar.ts`.

**Loggan** (tills uppladdningen och granskningen i #331 finns): stället
mejlar den efter köpet. Titta på den och lägg in den från MacBooken:

```bash
cd apps/scraper
npm run skyltlogga                                     # prenumeranterna och deras loggor
npm run skyltlogga -- <skylt-id> ~/Downloads/logga.png # lägg in (png, jpg eller webp, högst 300 kB)
npm run skyltlogga -- <skylt-id> ~/Downloads/logga.png --ljus   # vit logga på genomskinlig botten
npm run skyltlogga -- <skylt-id> bort                  # ta bort loggan
```

Filen hamnar i `apps/web/public/skyltloggor/` och ska committas: den syns på
kartan efter nästa deploy. Posten får sökvägen direkt, och fram till deployen
står ställets namn på skylten.

Posten `skyltPrenumerationer/{skyltId}`: en per skylt, doc-id = kaklens
feature-id (samma nyckel som skyltbilderna och undantagen). Fälten: `skyltId`,
`osm` {typ, id}, `typ`, `namn`, `lat`, `lng`, `adress`, `sajt`, `uid`,
`stripeKund`, `prenumeration`, `status`, `periodSlut`, `avslutas`,
`sessionId`, `skapad`, `uppdaterad`, och när loggan är inlagd `logga` och
`loggaLjus`. Stängd för klienter i firestore.rules; bara functions (och
`npm run skyltlogga`) skriver. Kartan läser de aktiva skyltarna ur
`/api/skyltar`, aldrig posterna.

När skylten syns avgör kontraktets `skyltAktiv`
(`packages/kontrakt/src/skyltPrenumeration.ts`, testad): status active,
trialing eller past_due, och periodens slut plus tre dagars frist. En
uppsagd prenumeration syns perioden ut och slocknar sedan exakt.

Två som tecknar samma ställe: köpet nekas om stället redan har en aktiv
skylt. Hinner två betala samtidigt behåller den första skylten, den andra får
"Någon hann före" och functions-loggen säger `[skylt] KONFLIKT`. Återbetala
den andra för hand i Stripe.

## Lansera (det Josef gör)

1. **Priset i Stripe.** Products → ny produkt "Skylt med logga på VADKUL",
   ett **återkommande** pris, 99 kr per månad i SEK. Avgör moms här: VADKUL
   är säljaren och redovisar momsen (samma som boosten). Kopiera Price-ID:t
   (`price_…`).
2. **Price-ID:t till functions**: lägg till i `apps/functions/.env.vadkul-f2cb2`:
   ```
   STRIPE_SKYLT_PRICE_ID=price_XXXXXXXXXXXX
   ```
   Utan den svarar köpet "Skylten går inte att teckna ännu".
3. **Kundportalen i Stripe**: Settings → Billing → Customer portal, slå på
   uppsägning och byte av kort och **spara** (i både test- och liveläget).
   Utan sparade inställningar går "Hantera prenumerationen" inte att öppna.
4. **Deploya functions LOKALT**, inte via Actions-workflown:
   ```bash
   firebase deploy --only functions:skylt,functions:synkaSkyltar --project=vadkul-f2cb2
   ```
   Nya callables behöver anropsrättigheten `allUsers` (koden sätter
   `invoker: 'public'`). Deploy-kontot i `deploy-functions.yml` får inte
   sätta den, och då svarar funktionen 403 (samma sak som hände
   kreditdagarna 4/11). Fastnar den ändå: Cloud Console → funktionen `skylt`
   → Permissions → `allUsers` + **Cloud Functions Invoker**.
5. **Rules för hand**: `firebase deploy --only firestore:rules` (posterna är
   stängda för klienter, vilket de är även utan regeln, men regeln
   dokumenterar det).
6. **Slå på köpet**: `SKYLT_KOP_OPPET = true` i
   `apps/web/src/utils/skyltKop.ts` och ta bort `robots: noindex` i
   `apps/web/src/app/(v1)/skylt/page.tsx`. Då syns "Ditt ställe?" i
   skyltkortet och pitch-rutan på stadssidorna länkar till köpsidan i stället
   för intresseanmälan. Pushen till main deployar webben.

Förrän steg 6 finns köpsidan, men den är olänkad och noindex. I dev-läget
(`npm run dev`) syns knapparna ändå.

## Testa (testläge)

Produktionens `STRIPE_API_KEY` är en live-nyckel, så testköp görs mot
functions-emulatorn med en testnyckel:

1. Skapa samma pris i Stripes **testläge** och spara kundportalen där.
2. `apps/functions/.secret.local` med `STRIPE_API_KEY=sk_test_…` och
   `STRIPE_SKYLT_PRICE_ID=price_…` (test) i `.env.local`. Båda filerna är
   gitignorerade.
3. Starta emulatorerna från roten
   (`firebase emulators:start --only functions,firestore,auth,storage`) och
   sätt `NEXT_PUBLIC_USE_EMULATOR=true` i `apps/web/.env.local`: då ansluter
   webben till alla fyra (`lib/firebase.ts`). Öppna en matskylt på kartan i
   dev-läget, tryck "Ditt ställe?" och betala med `4242 4242 4242 4242`.
4. Klart när: köpet ger en post med status `active`, och en uppsägning i
   kundportalen ger `avslutas` (och `canceled` efter perioden).

Loggarna: `firebase functions:log --only skylt,synkaSkyltar`.

## Bara på webben

I apparna kräver Apple och Google sina egna köp, med avgift, för sådant som
säljs i appen. Appen visar loggskylten (#333) men säljer den inte. iOS-appens
universella länkar undantar `/skylt` (`public/.well-known/apple-app-site-association`),
annars hade Stripes retur öppnat appen och bekräftelsen aldrig körts (samma
läxa som boosten i #254). Android-appen fångar bara `/e/`, `/evenemang/` och
`/arrangor/`.

## Min skylt (#466, 21/12 2026)

Ägaren hanterar skylten själv på `/skylt?hantera=1`. Profilen visar raden
"Min skylt" när kontot har fältet `skyltAgare` (skrivs av functions vid köpet,
statusen och `mina`). Reglerna bor i kontraktets `skyltHantering.ts`.

- **Texten** (namn, adress, hemsida) ändras direkt (`andra`). Kartan visar
  det inom tio minuter (api/skyltar cachar).
- **Platsen**: bara en egen nål flyttas, via kartans platsval
  (`skyltNalFlyttHref` med `hantera`), som leder tillbaka till hanteringen
  där ägaren sparar punkten. Hela staden-taket kontrolleras vid flytten.
- **Nivån** byts hos Stripe (`niva`): prenumerationens rad får nivåns pris,
  `proration_behavior: create_prorations`, alltså mellanskillnaden på nästa
  faktura.
- **Uppsägningen** (`sagUpp`) sätter `cancel_at_period_end` och går att
  ångra. Kort och kvitton finns kvar i kundportalen.
- **Bilden**: webbläsaren skalar ner den (högst 512 px, 300 kB) och laddar
  upp den till `users/{uid}/skyltlogga/{skyltId}.{typ}` (Storage-reglernas
  ägarmapp). `bild` lägger ett `bildInskick` på posten. Den gamla loggan
  står kvar tills granskningen:
  ```bash
  cd apps/scraper
  npm run skyltlogga                        # listan visar NY BILD ATT GRANSKA
  npm run skyltlogga -- <id> granska        # hämtar och öppnar bilden
  npm run skyltlogga -- <id> godkann        # lägger in den (committa filen sedan)
  npm run skyltlogga -- <id> avvisa "Bilden är för suddig."
  ```
  Ägarens val av helbild och vit logga följer med. Utan ny bild kan ägaren
  slå på helbild eller vit logga för den godkända loggan direkt.

Deploy: functions `skylt` (lokalt, som förut) FÖRE webben, annars svarar
de nya handlingarna "Okänd handling".

## Spelhuset och erbjudandena (#488, #489)

Tillägget slås på för hand och har inget pris än. Kontrollera först att
företaget verkligen finns på platsen.

```
npm run skyltlogga -- <id> hus-pa                  # ägaren får Mitt hus under Min skylt
npm run skyltlogga -- <id> hus-av                  # huset och varorna försvinner från kartan
npm run skyltlogga -- <id> vara <vara> granska     # hämtar och öppnar varans bild
npm run skyltlogga -- <id> vara <vara> godkann     # lägger in den (committa filen sedan)
npm run skyltlogga -- <id> vara <vara> avvisa "Bilden är för suddig."
```

Fälten på posten: `husTillagg`, `hyrtHus`, `varor`, `varuBilder` (godkända) och
`varuInskick` (väntar). Functions måste vara deployade före webben.

Varje erbjudande kan ha `kvar` (#494): kortet visar "4 kvar", "3 tider kvar" eller
"Slut" (då utan knapp). Ägaren ändrar siffran själv, eftersom köpet sker på
företagets egen sida. På köpsidan fyller man i erbjudandena före betalningen;
de ligger i webbläsaren och sparas på huset när köpet är bekräftat. Bilder går att
prova på samma sätt (#495): de syns i kortet direkt och skickas till granskningen
efter betalningen.

### Nivåerna (#498)

Priset följer hur tidigt huset syns (kontraktets `HUS_PRIS_KR`): Gatan 100,
Stadsdelen 250, Hela staden 500 och Hela Sverige 2 000 kr för en månad, tio
gånger så mycket för ett år. Hela Sverige finns bara för hus och har tre platser i landet;
husen där räknas också in i stadens tre. Ett hus som syns behåller sin nivå när
det förlängs. Vill någon byta nivå gör vi det för hand.

### En sida för det man har och det man skapar (#508)

`/skylt` visar platserna man redan har överst (`DinaPlatser.tsx`) och under dem
det man kan skapa. Ändra (`AndraPlats.tsx`) har samma steg som köpet
(`steg.tsx`) och en enda Spara, som bara skickar det som ändrats
(`utils/platsAndring.ts`). Platsen flyttas direkt på kartan överst
(`PlatsKarta.tsx`). En egen plats kan säga att den är restaurang eller kafé
(`symbol` i prenumerationsposten och Stripes metadata) och får då matsymbolen
ovanför skylten (aldrig på ett hus eller en egen bild, `visadSymbol`), men typen är fortfarande `verksamhet`. Den som
sätter sig bredvid ett matställe som redan står på kartan får förslaget att ta
dess skylt (`utils/stalleNara.ts`). Deploya functions före webben.

### Ett köp för skylt och hus (#500)

Sedan 30/12 2026 är skylten och huset samma köp: en plats på kartan, med samma
priser och nivåer, där man väljer utseende. Utseendet går att byta gratis under
Syns på kartan, och erbjudandena ingår för båda. Köpet är en
engångsbetalning (`husKop`), och en skylt är en post med `husPaket` satt och
`hyrtHus` tomt. Köpsidan är `/skylt/kop` i tre steg: bygg den, erbjudanden (går att
hoppa över), plats och betalning. `/skylt/hus` visar samma sida.

Prenumerationerna från före #500 (99, 249 och 499 kr) rörs inte. De hanteras som
förut under Min skylt tills de sägs upp. Functions måste ut före webben.

### Film i ett erbjudande (#501)

Ett erbjudande har en bild eller en film. Ägaren laddar upp filmen som den är
(MP4, MOV eller WebM, högst 50 MB). `npm run skyltlogga -- <id> vara <vara> godkann`
gör om den med ffmpeg: högst 15 sekunder, 480 px bred, utan ljud och utan
metadata, högst 2 MB, plus en stillbild. Båda filerna committas och syns efter
nästa deploy. Kräver att storage-reglerna är ute
(`firebase deploy --only storage`), annars nekas uppladdningen.

### Egen bild utan skylt (#504)

`loggaFri` på posten: den godkända bilden står på kartan i sin egen form, i
husets ruta, utan tavla och stolpe. Ägaren väljer "Egen bild" på köpsidan eller
"Bara bilden, utan skylt" i Min skylt. Bäst är en PNG utan bakgrund; tom luft
runt motivet skärs bort före uppladdningen. Valet följer med granskningen
(`--fri` lägger in för hand). Appen visar skylten tills kontraktet synkats.
