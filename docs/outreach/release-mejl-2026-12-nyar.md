# Medlemsmejl nyår 2026 - gott nytt år och det nya sedan november

Skrivet 2026-12-30 (#512). HTML: `release-mejl-2026-12-nyar.html`, byggd ur den vita
novembermallen.

**SKICKAT 2026-12-31 kl 17:39** via Zoho Campaigns, kampanjen "Medlemsmejl nyar 2026
(gott nytt ar)", id 292391000000499009, till listan "Medlemmar dec 2026": 1 538 mottagare.
Zoho visade "Ska granskas" direkt efter Skicka, godkände inom någon minut och stod på
"Pågående" när vi tittade sist. Leveransen är inte kontrollerad, se Visa rapport i Zoho.

## Innehåll

1. Molnet med festhatt och blåsa, Gott nytt år.
2. Kartan visar eventens bilder, tid och pris (#383, #389, #425, #449), egna symboler (#371).
3. Större bilder i listan (#448, #451), söket håller sig nära (#447).
4. Appen finns i Google Play sedan 3/12 (#168).
5. Privata event (#460), vädret och snön på kartan (#308, #381, #459).
6. Egen plats på kartan från 100 kr per månad (#508).
7. Frågan: vad vill du se på VADKUL 2027? Svar på mejlet.

## Bilderna

Ligger i `apps/web/public/mejl/2026-12/`, tagna från vadkul.se 30/12 (Stockholm på
nyårsafton, provhuset i Växjö). Görs om med `underlag/nyarsmoln-2026-12.cjs` och
`underlag/mejlbilder-2026-12.cjs`.

**De måste vara pushade och deployade innan mejlet skickas.** Kontrollera:
`curl -sI https://vadkul.se/mejl/2026-12/gott-nytt-ar.jpg` (200, samma för de tre andra).

## Zoho Campaigns

- Ämne: `Gott nytt år från VADKUL! Här är allt nytt på kartan`
- Avsändare: hej@vadkul.se, Josef på VADKUL. utm_campaign: `medlemsmejl-nyar-2026`.
- Bygg en ny medlemslista strax före utskicket (`build-medlemslista.mjs`) och kör
  `medlemmar-att-ta-bort.mjs` (#479). Vägen genom Zoho står i `release-mejl-2026-11.md`.
- Bilderna visar nyårsafton: skicka på förmiddagen 31/12. Efter nyår behöver knappen
  "Se vad som händer på nyår" en ny text.

## Inte kontrollerat

Mejlet är granskat i Chrome i 680 och 390 px bredd, inte i en riktig mejlklient.
