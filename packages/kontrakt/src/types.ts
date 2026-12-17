// @vadkul/kontrakt — delade dokument-/API-typer. Flyttade från webbens
// src/types/index.ts (fas 0); webben re-exporterar därifrån.
import type { EventCategoryType } from './categories';
import type { StarTier } from './starTier';

/**
 * Strukturell spegel av Firestores Timestamp — paketet får INTE bero på
 * firebase (appen kör @react-native-firebase, functions kör firebase-admin,
 * och alla tre klienternas Timestamp-klasser matchar den här formen).
 * Riktiga Timestamp-instanser är direkt tilldelningsbara.
 */
export interface FirestoreTimestamp {
    seconds: number;
    nanoseconds: number;
    toDate(): Date;
    toMillis(): number;
}

type Timestamp = FirestoreTimestamp;

export interface UserProfile {
  uid: string; // Koppling till Auth
  email: string;
  displayName: string;
  age: number;
  gender?: string; // Kön från registreringen ('kvinna'|'man'|'annat'|'vill_ej_ange') — statistikunderlag
  birthDate?: string; // <--- NY: Födelsedatum (YYYY-MM-DD)
  bio?: string; // <--- NY: Biografi
  photoURL?: string | null; // <--- NY: Profilbild (separat från verifiering)
  isVerified: boolean;
  verificationImage?: string | null; // Base64 sträng av bilden
  verificationStatus?: 'none' | 'pending' | 'verified' | 'rejected'; // <--- NY: Status för verifiering
  rejectionReason?: string | null; // <--- NY: Anledning till nekad verifiering
  createdAt: Date;
  rating?: number;       // Medelbetyg (0-5)
  ratingCount?: number;  // Antal omdömen
  inviteCount?: number;  // <--- NY: Antal inbjudna
  invitedBy?: string;    // <--- NY: Vem bjöd in mig?
  redeemedCodes?: string[]; // <--- NY: Inlösta koder (kampanjkoder)
  savedEventIds?: string[]; // Sparade event (hjärtan) — synkas mellan enheter
  reviretHue?: number; // <--- NY: vald spelfärg (färgton 0–359) för Reviret/topplistan
  /** Stjärn-gåvan ⭐: LEGACY-spegel av starsAvailable ('unused' = har minst en
   *  oplacerad, 'placed' = alla satta). Läs starsAvailable i stället — det här
   *  fältet finns kvar för gamla dokument. SERVERGIVET — skrivs enbart av
   *  Cloud-funktionerna redeemStarGift/placeStar (reglerna blockerar
   *  klientskrivning). */
  starGift?: 'unused' | 'placed';
  /** Antal stjärnor kvar att sätta. Spärren är per kod sedan 22/8: varje
   *  kampanjkod ger en stjärna per konto, och de staplas. SERVERGIVET. */
  starsAvailable?: number;
  /** Koder kontot redan löst in — spärrlistan. SERVERGIVET. */
  starGiftCodes?: string[];
  /** Senast stjärnmärkta eventet. */
  starEventId?: string;
  /** Användarens stad (för stadssegmenterade utskick). city = visningsnamn,
   *  citySlug = slug ur CITIES (cityUtils). */
  city?: string;
  citySlug?: string;
  /** 'gps' = härledd ur kartpositionen (uppdateras automatiskt),
   *  'manual' = valt/rensat i profilen eller vid registrering — skrivs
   *  aldrig över av GPS-vägen.
   *  'map' = kartans stad, sparad när notis-bannern slogs på och kontot
   *  saknade stad (utils/notisBanner). Skrivs över av GPS-vägen som 'gps'. */
  citySource?: 'gps' | 'manual' | 'map';
  /** "Jag har barn (0–13 år)" (kryssruta i registreringen/profilen). Styr
   *  STANDARDLÄGET för kartans kategorifilter: utan barn (vuxen 18+) göms
   *  Familj & barn bakom 🧸-opt-in-cirkeln, med barn syns kategorin som
   *  vanligt — regeln ligger i utils/familyFilter (familyIsOptIn). */
  hasChildren?: boolean;
  /** Barnens åldrar i år (flera barn = flera värden; samma ålder två gånger
   *  behövs inte — fältet är filterunderlag, ingen familjeräkning).
   *  Kompletteras i profilen; registreringen frågar bara ja/nej. */
  childAges?: number[];
  /** Sparade kartfilter (kategorier + opt-in-källor). Att fältet FINNS —
   *  även som tom array — betyder att användaren rört filtret; då rör
   *  profil-defaulterna (65+ ⇒ PRO) det aldrig igen. Se (v2)/page.tsx. */
  mapCategories?: string[];
  /** Kartans kategorifilter (sökpanelens chips, flerval sedan 6/10) + 🔥-
   *  läget, sparat så det överlever nästa besök och följer med mellan
   *  enheter. Skilt från mapCategories (opt-in-källorna ovan). Utloggade
   *  sparar samma sak i localStorage (utils/mapFilter). */
  mapFilter?: { kats?: string[]; pop?: boolean };
  /** "Jag kommer"-event (6/10, spår 3): egna svaret speglas här för snabb
   *  hydrering mellan enheter. Det publika svaret (avatarer + räknare) bor i
   *  eventRsvps/{slug}/svar/{uid} + eventStats.going. */
  goingEventIds?: string[];
  /** "Intresserad"-event — samma mönster som goingEventIds. */
  interestedEventIds?: string[];
}

/** Svaret på ett event: Kommer eller Intresserad (6/10). Ömsesidigt
 *  uteslutande — ett nytt val ersätter det gamla, samma val togglar av. */
export type EventRsvpStatus = 'going' | 'interested';

export interface UserReview {
  id: string;
  reviewerId: string;
  reviewerName: string;
  reviewerImage?: string;
  rating: number; // 1-5
  comment: string;
  createdAt: Timestamp;
  eventId?: string; // Koppla till event om möjligt
}

export interface ChatMessage {
  id?: string;
  senderId: string;     // Vem skickade?
  senderName?: string;  // Visningsnamn
  senderImage?: string | null;
  text: string;
  createdAt: Timestamp; // Firestore timestamp
}

export interface ChatRoom {
  id: string;
  participants: string[]; // ['mitt-uid', 'annat-uid']
  participantDetails: {   // Spara namn/bild så vi slipper hämta dem hela tiden
    [uid: string]: {
      displayName: string;
      photoURL?: string;
    }
  };
  lastMessage: string;
  lastUpdated: Timestamp;
}

export interface EventHost {
  uid: string;
  name: string;
  displayName?: string; // <--- LÄGG TILL DENNA RAD
  initials: string;
  verified: boolean;
  rating: number;
  email: string;
  photoURL?: string | null;
}

export interface EventLocation {
  name: string;
  distance: number;
}

// NY: För att kunna klicka på deltagare måste vi spara mer än bara email
export interface EventAttendee {
  uid: string;
  email: string;
  displayName: string;
  photoURL?: string | null;
  status: 'confirmed' | 'pending'; // <--- NY: Status
}

export interface AppEvent {
  id: string;
  title: string;
  description: string;
  location: EventLocation;
  lat: number;
  lng: number;
  time: Date;
  type: EventCategoryType;
  price: number;
  minParticipants: number;
  maxParticipants: number;
  minAge: number;
  maxAge: number;
  ageCategory: string;
  host: EventHost;
  attendees: EventAttendee[];
  coverImage?: string;
  requiresApproval: boolean; // <--- NY: Kräv godkännande
  createdAt?: Date; // <--- NY: Skapad datum
  visibility?: 'public' | 'hidden'; // <--- NY: Synlighet
  customCategory?: string; // <--- NY: Anpassad kategori (t.ex. "Kalmar Nation")
  views: number; // <--- NY: Antal visningar
  geohash?: string; // <--- NY: Geofire hash
}

export interface AppNotification {
  id: string;
  recipientId: string; // Vem ska ha notisen?
  senderId?: string;   // Vem skickade den? (valfritt)
  senderName?: string; // Namn för visning
  senderImage?: string | null;
  type: 'join' | 'leave' | 'chat' | 'system';
  message: string;
  link?: string;       // Vart ska man hamna om man klickar?
  read: boolean;       // Har användaren sett den?
  createdAt: any;      // Timestamp
}

export interface FirestoreEventData extends Omit<AppEvent, 'id' | 'time' | 'createdAt'> {
  time: Timestamp;
  createdAt?: Timestamp;
  views: number;
}

export interface FeedbackItem {
  id: string;
  rating: number;
  message: string;
  createdAt: Timestamp;
  userAgent?: string;
  userId?: string;
}

export interface LinkEvent {
  id: string;
  title: string;
  url: string;
  time: Date;
  /** Validerat slutdatum (pipelinens validEventEnd: slut > start, max 30
   *  dygn). Bara satt för flerdagars-/sluttids-event — kortet visar då
   *  "Ons 2 sep – Lör 5 sep" (dagfiltreringen går fortsatt på startdagen). */
  endDate?: Date;
  hasSpecificTime?: boolean; // <--- NY: Anger om en specifik tid hämtades
  createdAt: Date;
  locationName: string;
  extractedAddress?: string;
  geocodedQuery?: string;
  lat: number;
  lng: number;
  hostName: string;
  category?: EventCategoryType;
  coverImage?: string;
  description?: string;
  price?: number | string;
  isLocationVerified?: boolean;
  /** true = koordinaten är bara stadens/ortens mittpunkt (aggregatets
   *  approxGeo, #306). Då visas ingen vägbeskrivning (directions.ts). */
  approxGeo?: boolean;
  attendees?: number;
  /** Per-event-emoji från AI-audit (🧘/🏃 osv) — föredras framför kategori-default på kartpinnen. */
  emoji?: string;
  /** true = 🔥 Populär, klassad av pipelinen (apps/scraper utils/popularEvent)
   *  och bakad i aggregaten. Utelämnas när inte populär — gamla cachade lager
   *  saknar fältet helt, så undefined betyder alltid "inte populär". */
  pop?: boolean;
  /** Rangpoängen (#393): aggregatets `ps` för populära, `rs` för icke-populära
   *  med bild som når golvet (apps/scraper utils/popularEvent). Kartan öppnar
   *  de bästa i bild på andra dagar än idag. Saknas = rankas inte in. */
  rankScore?: number;
  /** Silverstjärnan (#365, starTier.ts): någon har klickat på Anmäl. Bakas
   *  av pipelinen i aggregatet (fältet `st`), upp till ett dygn gammal.
   *  Saknas = ingen stjärna; guldstjärnan (boost/stjärngåva) går alltid före. */
  starTier?: StarTier;
  /** Först sedd i pipelinen (YYYY-MM-DD, UTC) — bakas i destinations-aggregatet
   *  (fältet `fs`) BARA för event yngre än 14 dagar; äldre lager saknar fältet
   *  helt. Driver "Nytt sedan sist"-bannern (utils/newSinceLastVisit). */
  firstSeen?: string;
  /** Användarskapade event: skaparens uid — styr "Ta bort eventet" på kortet. */
  hostUid?: string;
  /**
   * Skapat av en användare på VADKUL. TVÅ sorter, särskilda på url-fältet:
   *   • utan url  = EGET event ("jag arrangerar") — grön VADKUL-profil, RSVP på sidan.
   *   • med url   = TIPS ("jag vet att det här händer men arrangerar inte") —
   *     presenteras som ett vanligt länk-event (favicon-värd, ANMÄL-länk ut)
   *     så tipsaren aldrig ser ut som arrangör. Se isVadkulHostedEvent.
   * userCreated/hostUid gäller BÅDA sorterna (ägarskap, ta bort-rätt, reglerna).
   */
  userCreated?: boolean;
  /**
   * Uttryckligt tips ("jag vet att det här händer men arrangerar inte").
   * Behövdes när tips slutade kräva länk: url-fältet ensamt kunde inte längre
   * skilja ett länklöst TIPS från ett EGET event, och ett tips som råkade
   * klassas som eget hade fått grön VADKUL-profil med anmälan på sidan —
   * precis det som aldrig får hända (tipsaren är inte arrangör).
   * Äldre tips saknar fältet men har url, så url-regeln nedan täcker dem.
   */
  isTip?: boolean;
  /**
   * Tipset lämnades UTAN konto (anonym session). Sätts av reglerna i takt med
   * sessionen — den som är inloggad kan inte märka sitt tips som anonymt, och
   * den som inte är det kan inte slippa märkningen.
   *
   * Konsekvensen är att VEM SOM HELST får radera tipset: ett anonymt tips har
   * ingen ägare som kan städa upp efter sig, så spam måste kunna plockas bort
   * av den som råkar se den. Vill man ha kontroll över sitt eget tips får man
   * logga in när man lämnar det — då gäller vanligt ägarskap.
   */
  anonTip?: boolean;
  /**
   * PRIVAT event (#460): syns bara för värden och de inbjudna. Bor i en egen
   * samling (privateEvents, aldrig linkEvents som alla kan läsa och som
   * pipelinen speglar ut). Klientens id har prefixet `privat_` så att varje
   * yta kan känna igen det utan att slå upp dokumentet.
   */
  privat?: boolean;
  /** Privata event: de inbjudnas uid (värden ingår inte). */
  invitedUids?: string[];
  /**
   * Återkommer varje vecka på samma veckodag och klockslag som `time`.
   * Lagras som en REGEL på ett enda dokument — inte som N kopior. Klienten
   * veckla ut den till konkreta tillfällen vid inläsning (expandWeekly), så
   * en ändring av tid eller titel slår igenom på alla framtida tillfällen och
   * kartan slipper tolv dokument per pubquiz.
   */
  repeatWeekly?: boolean;
  /**
   * Hur många veckor serien pågår, inklusive första tillfället (4 = basdatumet
   * plus tre veckor till). Saknas fältet rullar serien tills vidare — det är
   * beteendet alla serier hade innan valet fanns, så gamla dokument fortsätter
   * som förut.
   */
  repeatWeeks?: number;
  /**
   * Serie-rytm: 2 = varannan vecka (15/9). Utelämnad = varje vecka — alla
   * serier skapade innan valet fanns fortsätter exakt som förut. repeatWeeks
   * behåller sin betydelse (hur många VECKOR serien pågår): en varannan
   * vecka-serie på 8 veckor har 4 tillfällen.
   */
  repeatIntervalWeeks?: number;
  /**
   * DAGSSERIE (22/9): eventet pågår så här många dagar i rad, inklusive
   * första dagen, med samma klockslag som `time`. En konstrunda lör+sön är
   * 2. Lagras som EN regel på dokumentet precis som veckoserierna och
   * vecklas ut av expandSeries. 2-14 (MAX_REPEAT_DAYS). Utesluter
   * repeatWeekly: finns båda vinner dagsserien.
   */
  repeatDays?: number;
  /**
   * Sätts BARA på utvecklade tillfällen av en veckoserie: id:t på dokumentet
   * tillfället kommer från. Tillfällena har egna id ("<docId>__2026-08-13")
   * eftersom kartan, dedupen i emit() och React-nycklarna kräver unika id —
   * men allt som rör själva dokumentet (ta bort, äga, redigera) måste gå på
   * seriesId, annars pekar det på ett dokument som inte finns.
   */
  seriesId?: string;
  /**
   * Sätts BARA på utvecklade tillfällen av en BEGRÄNSAD serie: datumet för
   * seriens SISTA tillfälle. Tillfällets egen `time` är dess eget datum, så
   * utan det här fältet kunde "t.o.m."-raden på kortet bara räknas fram från
   * basdokumentet — och hade flyttat fram ett steg för varje tillfälle.
   * Saknas = serien rullar tills vidare (eller så är eventet ingen serie).
   */
  seriesEndsAt?: Date;
  /**
   * Boostat ("featured") event: visas prioriterat på kartan t.o.m. denna tid.
   * Sätts ENBART av servern (Cloud Function) efter en verifierad Stripe-betalning —
   * aldrig av klienten. Saknas/passerat datum = vanligt event.
   */
  featuredUntil?: Date;
}

/**
 * Värdas eventet av en VADKUL-användare? (Skapat här UTAN extern länk — anmälan
 * sker på sidan.) Falskt för TIPS (användarskapat MED länk) och skrapade event:
 * de presenteras som vanliga länk-event. Styr all grön "eget event"-presentation
 * (badge, brickfärg, värd-avatar, platsradens layout) — ägarskap (ta bort/boosta)
 * går däremot fortsatt på userCreated + hostUid.
 */
export function isVadkulHostedEvent(e: Pick<LinkEvent, 'userCreated' | 'url' | 'isTip'>): boolean {
  return !!e.userCreated && !e.url && !e.isTip;
}

export interface FirestoreLinkEventData extends Omit<LinkEvent, 'id' | 'time' | 'createdAt' | 'featuredUntil'> {
  time: Timestamp;
  createdAt: Timestamp;
  featuredUntil?: Timestamp;
}

/**
 * En ÖNSKAN om ett event ("någon borde ordna X här") — egen collection
 * eventWishes, HELT skild från linkEvents/aggregaten/"Nästa"-poolen.
 * Ingen tid, ingen bild. Lever i 14 dagar (expiresAt) eller tills någon
 * skapat eventet av den (fulfilled=true) — därefter försvinner den från kartan.
 */
export interface EventWish {
  id: string;
  title: string;
  category: EventCategoryType;
  description?: string;
  lat: number;
  lng: number;
  /** Önskarens uid — styr "Ta bort önskan" (bara sin egen). */
  uid: string;
  hostName: string;
  createdAt: Date;
  expiresAt: Date;
  fulfilled?: boolean;
}
// ─── APP-FLÖDET (plattformsplanen fas 1) ────────────────────────────────────

/**
 * Ett event i appens per-region-flöde — serveras CDN-cachat av
 * /api/events/app-<region> (blob-only, byggt nattligen av scrapern).
 *
 * SPEGEL av apps/scraper/src/utils/appFeed.ts (scrapern kan inte importera
 * workspace-paket — dess CI kör npm ci standalone). Ändras fälten där MÅSTE
 * den här följa med.
 */
export interface AppFeedEvent {
    /** Käll-URL:en — primärnyckel OCH utlänken (som destinations `id`). */
    id: string;
    title: string;
    time: string;
    endDate?: string;
    hasSpecificTime: boolean;
    lat: number;
    lng: number;
    locationName?: string;
    category: EventCategoryType | string;
    emoji?: string;
    pop?: true;
    /** Rangpoängen (#393, appens #443): aggregatets `ps` på populära, annars
     *  `rs` på event med bild över golvet. Saknas = rankas inte in. Kartan
     *  öppnar de bästa i bild med den på andra dagar än idag. */
    rs?: number;
    /** Omslagsbild (joinad från cards-lagret). */
    img?: string;
    /** Bara när länken skrivits om (~2 % av eventen) — annars ÄR id länken. */
    url?: string;
    /**
     * Arrangörsnamnet — BARA på event vars arrangör har en arrangörssida
     * (organizerPageSlug ≠ null); grunden för appens arrangörsfilter.
     */
    hostName?: string;
    /** Priset som källans råtext ("160:-", "Fri entré") - etiketten görs i
     *  visningen, som webbens normalizePriceLabel. Saknas = okänt pris. */
    price?: string;
    /** true = koordinaten är bara stadens/ortens mittpunkt. Då visas ingen
     *  vägbeskrivning (#306, directions.ts). */
    approxGeo?: true;
}

/** Svarskroppen från /api/events/app-<region>. */
export interface AppFeedPayload {
    updatedAt: string;
    /** Län-slug ur CITIES (cityUtils) — t.ex. 'stockholm', 'skane'. */
    region: string;
    /** Flödets horisont i dagar (60 sedan 28/10, förr 14) — appens dagväljare når så långt. */
    days: number;
    events: AppFeedEvent[];
}
