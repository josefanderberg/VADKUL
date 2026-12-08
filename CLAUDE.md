# VADKUL

Eventkarta för Sverige — skrapade + användarskapade event på en Mapbox-karta.

## Struktur

- `apps/web` — Next.js-appen (kartan, stadssidor, outreach-konsolen). Deployas till Firebase Hosting.
- `apps/scraper` — event-pipelinen: skrapning → Firestore (`linkEvents`) → lokal SQLite-spegel (`events.db`) → aggregat-JSON:er i `apps/web/public/`.
- `apps/functions` — Cloud Functions (boost, notiser, digest). `index.ts` är bara exports — logiken bor i en modul per område (`boost.ts`, `stars.ts`, …) med delat fundament i `shared.ts`. Bygget bundlar med esbuild (inte tsc-emit): `@vadkul/kontrakt` bakas in i `lib/`, eftersom Cloud Build aldrig kan lösa workspace-deps.
- `packages/kontrakt` — det delade kontraktet (`@vadkul/kontrakt`): typer, kategori-nycklarna och ren logik som `eventShareSlug`. Får ALDRIG bero på firebase/react/node — ska importeras oförändrat i web, functions och appen. Webben når det via shims i `src/types/` och `src/utils/`.
- `infra/launchd` — schemalagda jobb (nattkedjan 00:30, dagsinlägget 07:00, ig-kön, audit-daemon).
- `docs/` — arbetsdokument per område.
- `.github/` — Actions-workflows samt issue- och PR-mallarna för ticketflödet (`.claude/skills/tickets/`).
- `vadkulyt/` — Vad kul-studion, lokalt klippverktyg för marknadsföringsvideor. **Eget git-repo** (`github.com/josefanderberg/vadkulyt`) som det här repot ignorerar; ingår inte i deploy eller CI. Jobba i den mappen med dess egen `CLAUDE.md` och `README.md`.

## Två maskiner, en main

- **MacBook Pro (josefanderberg)** äger frontend-arbetet.
- **Mac mini (user "ai", klon `~/Repos/VADKUL`)** äger backend/pipelinen och kör nattkedjan (`apps/scraper/scripts/run-daily.sh`). Den pushar nattens data med hård whitelist (aggregat-JSON:er + FB-watchlist) - aldrig kod. Pushen av aggregat-JSON:erna (`events-*.json`) startar morgonbygget i `deploy.yml`, som bakar om stadssidorna med dagens datum (#363); övriga datafiler ignoreras där.
- Okommitterat arbete + minins nattliga pull/push = känd konfliktkälla. Committa färdigt arbete samma dag.

## Hårda regler

- **Varje uppgift utgår från en ticket på GitHub.** Läs `.claude/skills/tickets/SKILL.md` först: kör `tickets.sh lista` för att se var vi är, hitta eller skapa ticketen i rätt grupp (även snabba saker), och referera `#nr` i commit-ämnesraden och i PR:en (`Closes #nr`).
- **Deploya aldrig oombedd.** På uttrycklig begäran: följ skillen `.claude/skills/deploy/SKILL.md`.
- **Starta aldrig en andra dev-server** — delad `.next` korrumperas. Kolla `lsof -i :3000` först. Se `.claude/skills/dev-miljo/`.
- **Alla skrivningar till `linkEvents` MÅSTE gå via `stamped()`** (`apps/scraper/src/utils/firestoreStamp.ts`) — annars missar den inkrementella SQLite-syncen dokumenten.
- **`url` är primärnyckel i hela pipelinen.** Länklösa event hör hemma på userCreated-spåret.
- **Läs aldrig hela Firestore-kollektioner i nya skript** — läs SQLite-spegeln (`sqliteHelper.ts`) eller använd `count()`-aggregering. Firestore-reads/egress är den största driftkostnaden.
- Kart-/UI-ändringar: läs `.claude/skills/kart-ui/` först — där ligger fastslagna ägarbeslut (borttagna features ska inte tillbaka).
- Pipelineändringar: läs `.claude/skills/pipeline/` först.

## Outreach och kontakter

- **Studion är källan för varje kontakt** med arrangörer och kommuner (vadkul.se/admin -> Marknad, körs på minin). Zoho-mejlen synkas dit var tionde minut med hela texten, kopiorna och anteckningar per arrangör. Fråga inte Josef om en mejlväxling som redan finns där - läs den:
  `ssh mini 'cd ~/Repos/vadkulyt && /opt/homebrew/bin/python3 mejl.py konversation <namn eller id>'` (utan namn: alla arrangörer med mejl).
- Strategin: `docs/outreach/arrangorserbjudandet.md` (trappan, svarsloggen, reglerna) och `docs/outreach/kommunstrategi.md` (kommuner).
- Svar och nya mejl läggs som **utkast i Zoho** via studion (`mejl.skicka` med `utkast`). Josef skickar själv.

## Miljö-gotchas

- Icke-interaktiv shell får gammal node — prefixa: `PATH="$HOME/.nvm/versions/node/v22.23.2/bin:$PATH"`.
- Deploy-nätverksflakighet: `NODE_OPTIONS=--dns-result-order=ipv4first`.
- Konstiga JSON-/curl-fel kan vara full disk — kolla `df -h`.
- **Ta inte bort `overrides.sharp` i `apps/web/package.json`.** Den gäller bara firebase-tools genererade SSR-bundle (firebase-frameworks har optional peer `sharp ^0.32 || ^0.33`, och Nexts egen sharp hoistas annars dit och fäller Cloud Builds `npm ci`). Rotens lockfil påverkas inte — workspace-overrides ignoreras där. Deployerna var röda 23–26/8 av exakt det här.

## Test & verifiering

- Scraper: `cd apps/scraper && npm test` (vitest, 300+ tester).
- Web: `cd apps/web && npm test` (vitest, rena funktioner — inget nät/Firebase i tester) + `npx tsc --noEmit`.
- **Kör alltid berörd apps tester + typecheck efter kodändringar, innan du rapporterar klart.** Ny ren logik (utils/, lib/, React-fria moduler) ska få tester i samma veva.
- `eventShareSlug.test.ts` (i `packages/kontrakt`, kör `npm test` där) är ett GULDTEST — går det rött har du brutit alla delade /e/-länkar; backa ändringen i stället för att uppdatera testvärdena.
- Skrapproblem: `npm run alerts` (i roten) visar nattens samlade larmlista — samma lista skrivs ut överst vid `npm run dev`. Fixad källa i karantän? Ta bort dess post i `apps/scraper/quarantine.json`.
- CI (`.github/workflows/typecheck.yml`) kör tsc + tester för scraper, web, kontrakt-paketet och functions (inkl. esbuild-bygget) på varje push till main.
- **Starta aldrig simulator, emulator eller preview för att verifiera** (ägarbeslut 11/10 2026, Josef: "det tar så mycket på min dator. kontrollera koden istället"). Verifiera genom att granska koden + tester och typecheck. iOS-simulatorn, Android-emulatorn, `expo run:*` och webbpreview bara när Josef uttryckligen ber om det. Josef testar appen själv via TestFlight. (Kartkoden granskades redan statiskt förut: WebGL degraderar vid reload.)
