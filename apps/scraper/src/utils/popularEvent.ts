/**
 * popularEvent.ts — klassar event som 🔥 Populära (stora arrangemang som drar
 * folk: konserter, föreställningar, festivaler, matcher med publikvärde) till
 * skillnad från vardagsutbudet (sagostunder, studiecirklar, hembygdsträffar).
 *
 * Körs vid aggregate-steget och bakas som valfritt `pop: true` i lagren —
 * kartans 🔥-filter och stadssidornas Populära-chip läser samma facit.
 * Ingen recency-decay med flit: flaggan ska vara en egenskap hos EVENTET,
 * inte hos när aggregatet råkade köras, annars flippar den mellan nätter.
 *
 * Signalerna är en sammanslagning av två beprövade poängmodeller:
 * dragScore (stadsinläggens urval, cityPostText.ts) och stadssidornas
 * scoreEvent (apps/web .../evenemang/cityData.ts). Vikterna kalibreras mot
 * verkligt data med scripts/analyze-popular.ts — kör om analysen, tyck aldrig.
 *
 * Ren logik utan I/O — testas i popularEvent.test.ts.
 */

import { isOptInSource, isChoirRehearsal, rankCategory, ticketBoost } from './cityPostText';
import { isTrustedTicketSource, isAffiliateLink } from './ticketSources';

export interface PopularInput {
    url: string;
    title: string;
    time: string;          // ISO
    category: string;
    hasSpecificTime: boolean;
    coverImage?: string | null;
    price?: string | null;
    attendees?: number | null;
    locationName?: string | null;
}

/** Spegel av `normTitle` i apps/web .../evenemang/cityData.ts — ändras den
 *  ena måste den andra med, annars betyder repeatCount olika saker i
 *  klassningen och på stadssidorna. */
export const normTitlePop = (t: string): string =>
    t.toLowerCase().replace(/[^a-z0-9åäö]+/g, ' ').trim();

/** Global titelfrekvens över aggregatets radmängd — rutindetektorn.
 *  "Sommarcafé" ×400 = verksamhet; engångstitel = riktig händelse. */
export function buildTitleFreq(rows: { title: string | null }[]): Map<string, number> {
    const freq = new Map<string, number>();
    for (const r of rows) {
        const key = normTitlePop(r.title || '');
        if (!key) continue;
        freq.set(key, (freq.get(key) ?? 0) + 1);
    }
    return freq;
}

/** Spegel av SPECIAL_WORDS/ROUTINE_WORDS i apps/web .../evenemang/cityData.ts
 *  — ändras den ena måste den andra med. Matchas mot normTitlePop-titeln. */
const SPECIAL_WORDS = /festival|premiär|vernissage|invigning|turné|mässa|stand.?up|konsert|final|release|cirkus|opera|musikal|nationaldag|midsommar|utställning|föreställning/;
const ROUTINE_WORDS = /gudstjänst|morgonbön|middagsbön|aftonbön|vägkyrka|sommarkyrka|öppen kyrka|sommarcafé|drop.?in|öppen förskola|språkcafé|stickcafé|promenadgrupp|bokcirkel/;

/** SÄSONGSFOLKFESTER (Ölands Skördefest-fyndet 23/9): byarnas skördefester,
 *  skördemarknader och äppeldagar drar hela bygder men saknar biljett/arena
 *  och fastnade på 32–37 — Öland hade 0 skördefest-event bland Populära
 *  helgen den största skördefesten pågick. Mätt på aggregatet 22/9: 23 event
 *  lyfts över ribban, nästan alla riktiga skördefester. Oktoberfest (mest
 *  pubernas AW-temakvällar) och höstfest (föreningsträffar) är MEDVETET
 *  ute. Inga \b — JS-regexens \b ser inte å/ä/ö som ordtecken. */
const FOLKFEST_WORDS = 'skördefest|skördemarknad|skördeyra|äppelfest|äppeldag|byafest|hamnfest';

/** EGNA dragord utöver spegel-listan (INTE en spegel av cityData — kamp-
 *  sport/galor saknas där): FCR30-fallet 10/9, MMA-galan på Fortnox Arena
 *  hade inga andra signaler än titeln och arenan. */
const EXTRA_DRAW_WORDS = new RegExp(String.raw`\bgala\b|\bderby\b|boxning|\bmma\b|fight club|fight night|kulturnatt|stadsfest|karneval|` + FOLKFEST_WORDS);

/** STADSFESTENS HUVUDEVENT (Eskilstuna-fyndet 10/9): "Kulturnatten" från
 *  kommunguiden har inga starka signaler (ingen biljett/arena) men fyller
 *  hela stan. Bara EXAKT titel — under-eventen ("Kulturnatt på stadsmuseet",
 *  "Rio under Kulturnatten") är venue-programpunkter och ska INTE lyftas. */
const CITYWIDE_MAIN = /^(kulturnatt(en)?|stadsfest(en)?|stadsfestival(en)?|karneval(en)?)$/;

/** ORTENS EGEN DAG (Rydaholmsdagen-fyndet 28/9: kommunens familjedag i
 *  Rydaholm fick ~5 poäng — ingen biljett, ingen arena, rc 2 av två källor).
 *  Små orters stadsfest heter "<Ort>dagen"/"<Ort>dagarna" och är byns
 *  största händelse — samma roll som CITYWIDE_MAIN i städerna. Kravet som
 *  skiljer den från TEMADAGAR (Beredskapsdagen, Digitaldagen, Arkeologidagen
 *  — nationella koncept på många orter): stammen före "dagen" måste vara en
 *  RIKTIG ORT — återfinnas i eventets platsnamn ("Rydaholmsdagen" på
 *  "Rydaholms bibliotek") eller i SCB:s tätortsregister (uppslaget skickas
 *  in av aggregatet; kommunguiderna sätter ofta bara kommunen som plats:
 *  "Aspödagen" i "Karlskrona"). Helgdagar utesluts av samma krav —
 *  "midsommardagen" är ingen ort. En titel = ETT ord: "AI-dagarna"
 *  normaliseras till två och matchar aldrig. */
const TOWN_DAY = /^([a-zåäö0-9]+)dag(en|arna)$/;
export function isTownDay(
    title: string,
    locationName?: string | null,
    isTownName?: (stem: string) => boolean,
): boolean {
    const m = TOWN_DAY.exec(normTitlePop(title));
    if (!m) return false;
    // Genitiv-s:et hör till orten ("Rydaholms-") — pröva båda stammarna.
    const raw = m[1];
    const stems = (raw.endsWith('s') ? [raw, raw.slice(0, -1)] : [raw]).filter(st => st.length >= 4);
    if (stems.length === 0) return false;
    if (locationName) {
        const loc = normTitlePop(locationName);
        if (stems.some(st => loc.includes(st))) return true;
    }
    return !!isTownName && stems.some(st => isTownName(st));
}

/** Målgrupps-/kursklasser: betald verksamhet som ser ut som event (bild,
 *  pris, scen-kategori) men är en KLASS — "Dans för Parkinson" (850 kr =
 *  terminsavgift) flaggades i Växjö 10/9. Straff, inte veto: en stor
 *  festival med "workshop" i titeln kan fortfarande kvala på övriga signaler. */
const CLASS_WORDS = /prova.?på|\bkurs(en)?\b|nybörjar|workshop|studiecirkel|babyrytmik|föräldragrupp|\byoga\b|för parkinson|för seniorer|för daglediga/;

/** Biograf-visningar (ägarbeslut 10/9: "biofilmer känns inte bra bland
 *  populära"): repertoarfilm på bio är inte ett stort event ens via
 *  biljettsystem — "The Throne på Bio Skandia" och "Met på bio" flaggades.
 *  Matchar plats ("Bio Skandia", Filmstaden) OCH titel ("BIO: …", "på bio"). */
const CINEMA = /\bbio\b|biograf|filmstaden|\bkino\b|\bcinema\b/i;

/** Seriematch-/motståndarmönstret "Lag A - Lag B". */
const MATCH_DASH = /\s[-–]\s/;

/** Arenor och stadion i platsnamnet = kapacitetsproxy (Vida Arena, Fortnox
 *  Arena, Strawberry Arena … ~900 event bär mönstret). "hallen" är medvetet
 *  UTE — Folkets hus-hallar är inte storpublik. */
const ARENA_VENUE = /\barena\b|\bstadion\b/i;

/**
 * Domäner vars utbud per definition är småskaligt (bibliotek, hembygd,
 * studieförbund, folkrörelser) — vetas oavsett poäng. OBS `sv.se`
 * (Studieförbundet Vuxenskolan) MÅSTE matchas som exakt host/suffix:
 * substrängen "sv" träffar svenskakyrkan.se och halva svenska webben.
 */
const SMALL_VENUE_SUFFIXES = ['hembygd.se', 'abf.se', 'bilda.nu', 'sv.se'];
const SMALL_VENUE_SUBSTRINGS = [
    'bibliotek', 'medborgarskolan', 'friluftsframjandet',
    'rotary', 'rodakorset', 'naturskyddsforeningen',
];

export function isSmallVenueHost(url: string): boolean {
    let host: string;
    try { host = new URL(url).hostname.toLowerCase(); } catch { return false; }
    if (SMALL_VENUE_SUFFIXES.some(s => host === s || host.endsWith(`.${s}`))) return true;
    return SMALL_VENUE_SUBSTRINGS.some(s => host.includes(s));
}

/** Ribban — sätts från analyze-popular-utfallet, aldrig ur magkänsla.
 *  Kalibrerad 10/9 på 48k event: 30 → 16 % (lunchföreläsningar slank in),
 *  40 → 8,6 % (ägarens val), 45 → 5,5 % (tunt utanför storstan). */
export const POPULAR_THRESHOLD = 40;

export function popularScore(
    e: PopularInput,
    repeatCount: number,
    isTownName?: (stem: string) => boolean,
): number {
    let s = 0;

    // Biljettsläpp: någon tar betalt = arrangemang med publik. Ticketmaster/
    // affiliate tyngst (ägarens prioritet 1/9), övriga kuraterade system näst.
    const ticketed = isTrustedTicketSource(e.url) || isAffiliateLink(e.url) || ticketBoost(e.url) > 0;
    if (/ticketmaster/i.test(e.url) || isAffiliateLink(e.url)) s += 14;
    else if (ticketed) s += 10;

    // Unikhet: engångstitel = händelse, mångfaldig titel = verksamhet — MEN
    // bara för obiljetterat. Ett kuraterat biljettsystem listar
    // FÖRESTÄLLNINGAR, inte veckorutiner: "MAMMA MIA! THE PARTY" spelas ~20
    // kvällar och fick −39 av rutindetektorn (ägarfyndet 10/9). Flerdatums-
    // produktion med biljettsläpp är en etablerad uppsättning → litet plus.
    const nt = normTitlePop(e.title);
    // Stadsfestnamn ("Kulturnatten") delas AV DESIGN mellan städer — sju
    // kommuners kulturnätter gav rc=7 och −22 som åt upp huvudevent-bonusen
    // (Eskilstuna-fyndet 10/9). Unikhets-termen hoppar över dem helt.
    // Ortens egen dag ("Rydaholmsdagen") behandlas likadant: flera källor
    // (kommunguiden + biblioteket) delar titeln by design.
    const citywideMain = CITYWIDE_MAIN.test(nt) || isTownDay(e.title, e.locationName, isTownName);
    if (citywideMain) { /* varken plus eller straff */ }
    else if (repeatCount <= 1) s += 12;
    // >60 datum i fönstret ≈ dagligen = bokningsbar VERKSAMHET även med
    // biljettsystem ("Öppen ateljé" ×135 via Tickster smet in på 41) —
    // varken plus eller straff.
    else if (ticketed) s += repeatCount <= 60 ? 6 : 0;
    else s += Math.round(-8 * Math.log2(repeatCount));

    // Kategori: musik/scen/marknad bär, kurser drar ned (dragScore-skalan).
    s += (rankCategory(e.category) - 2) * 4;

    // BILJETTSATT ARENAMATCH (Växjö Lakers-fallet 10/9): "Lag A - Lag B" med
    // biljettsläpp är elitseriesport som fyller arenor — men sport/other ger
    // 0 kategoripoäng och matchen nådde aldrig ribban. Bonusen kompenserar,
    // bara för sport/other så konserter inte dubbelräknas.
    if (ticketed && MATCH_DASH.test(e.title) && (e.category === 'sport' || e.category === 'other')) s += 14;

    // Arena/stadion i platsnamnet = kapacitetsproxy.
    if (e.locationName && ARENA_VENUE.test(e.locationName)) s += 8;

    if (SPECIAL_WORDS.test(nt)) s += 8;
    if (EXTRA_DRAW_WORDS.test(nt)) s += 8;
    if (citywideMain) s += 35;
    if (CLASS_WORDS.test(nt)) s -= 15;
    if (CINEMA.test(nt) || (e.locationName != null && CINEMA.test(e.locationName))) s -= 20;

    if (e.coverImage) s += 8;              // arrangören har lagt jobb på eventet
    if (e.price) s += 6;                   // biljettbelagt = arrangemang
    if ((e.attendees ?? 0) > 0) s += 6;    // FB-going — fylls sällan men säkert

    const d = new Date(e.time);
    if (e.hasSpecificTime) {
        s += 2;
        const h = d.getHours();
        if (h >= 17 && h <= 22) s += 4;    // kvällstid = när man går ut
    }
    const day = d.getDay();
    if (day === 0 || day === 5 || day === 6) s += 3;   // fre/lör/sön

    return s;
}

/** Hårt veto — aldrig populär oavsett poäng.
 *  OBS: INTE cityPostText:s isNoiseEvent — dess "Lag - Lag"-regel dödade
 *  Växjö Lakers och FCR30 (10/9). Seriematcher utan publikvärde faller ändå
 *  på poängen (ingen biljett, ingen arena, ingen bild ⇒ långt under ribban);
 *  körrep och kyrkrutiner vetas fortfarande. */
export function isVetoed(e: PopularInput): boolean {
    return isOptInSource(e.url)                        // kyrkan/PRO/Korpen är opt-in-dolda överallt
        || isChoirRehearsal(e.title)                   // körens veckorep
        || ROUTINE_WORDS.test(normTitlePop(e.title))
        || isSmallVenueHost(e.url);
}

/** Hårda veton först, sedan poängribban. */
export function isPopularEvent(
    e: PopularInput,
    repeatCount: number,
    isTownName?: (stem: string) => boolean,
): boolean {
    return popularRank(e, repeatCount, isTownName) !== undefined;
}

/**
 * Poängen för ett POPULÄRT event, annars undefined (vetat eller under
 * ribban). Aggregatet bakar den som `ps` bredvid pop-flaggan, så ytor som
 * ska välja DET MEST populära (helgtipsets notis, Josef 21/9) kan rangordna
 * i stället för att bara veta ja/nej. Samma veto och ribba som
 * isPopularEvent - den ÄR den här funktionen.
 */
export function popularRank(
    e: PopularInput,
    repeatCount: number,
    isTownName?: (stem: string) => boolean,
): number | undefined {
    if (isVetoed(e)) return undefined;
    const s = popularScore(e, repeatCount, isTownName);
    return s >= POPULAR_THRESHOLD ? s : undefined;
}

/** Golvet för rangpoängen (#393). Under det ligger rutinerna: bioserier och
 *  återkommande titlar får minuspoäng ("Wicker" -39 i Örebro), och medianen
 *  för ej vetade event med bild var 18 (8/12 2026). */
export const RANK_FLOOR = 20;

/**
 * RANGPOÄNGEN FÖR DE ICKE-POPULÄRA (#393, ägarbeslut 8/12 kväll): kartan
 * öppnar på andra dagar än idag de bästa eventen i bild, inte bara de
 * 🔥-populära. Ribban 40 är absolut, så en ort som Växjö hade 0-4 populära
 * per dag och Alvesta inga alls. Aggregatet bakar poängen som `rs` bredvid
 * `ps`, och kartan rangordnar på `ps ?? rs` inom sin synliga yta.
 *
 * Samma poäng och veto som popularRank, men bara för event som INTE är
 * populära (de bär redan `ps`), som har en bild (en öppen bricka är en
 * bildbricka) och som når RANK_FLOOR. Annars undefined.
 */
export function rankScore(
    e: PopularInput,
    repeatCount: number,
    isTownName?: (stem: string) => boolean,
): number | undefined {
    if (!e.coverImage || isVetoed(e)) return undefined;
    const s = popularScore(e, repeatCount, isTownName);
    return s >= RANK_FLOOR && s < POPULAR_THRESHOLD ? s : undefined;
}
