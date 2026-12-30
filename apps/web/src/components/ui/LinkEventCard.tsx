import EventSymbol from '@/components/ui/EventSymbol';
import { usableImageUrl } from '@/lib/deepLinkEventIndex';
import { Trash2, Clock, MapPin, Ticket, Heart, Navigation, Sparkles, Users, Check, Rocket, ArrowRight, Star, MessageCircle, List, Pencil, X, Image as ImageIcon, LogIn, Lightbulb, Repeat } from 'lucide-react';
import { ToastIkon } from '@/components/ui/MolnToast';
import { createPortal } from 'react-dom';
import { isVadkulHostedEvent, type LinkEvent, type EventRsvpStatus } from '../../types';
import { hostedRegisterAction } from '../../utils/rsvpTransition';
import { formatEventDateSpan } from '../../utils/dateUtils';
import { normalizePriceLabel } from '../../utils/priceLabel';
import { hostLabelFor } from '../../utils/hostLabel';
import { hasOrganizerPage, organizerHref, organizerPageSlug } from '../../utils/organizerPages';
import HScrollRow from './HScrollRow';
import DirectionsLink from './DirectionsLink';
import { hasExactPosition } from '@/utils/directions';
import { boostedUntilLabel } from '../../utils/boostLabel';
import { seriesLabel } from '../../utils/weeklySeries';
import { EVENT_CATEGORIES, EventCategoryType } from '../../utils/categories';
import { eventShareSlug } from '../../utils/eventShareSlug';
// Radbrytnings-återställningen + värd-faviconen delas med stadssidornas utfällda event (2/9).
import { hostFaviconUrl, withRecoveredLineBreaks } from '../../utils/eventExpand';
import { linkEventService, isEventFeatured, type RsvpAttendee } from '../../services/linkEventService';
import { fetchBoostCredit, type BoostChoice } from '../../services/boostService';
import BoostTierPicker from './BoostTierPicker';
import BoostStar from './BoostStar';
import TierStar from './TierStar';
import LinkedText from './LinkedText';
import { getEventLikes } from '../../services/eventStatsService';
import { displayedLikeCount } from '../../utils/likeCount';
import { feedbackService } from '../../services/feedbackService';
import { useAuth } from '../../context/AuthContext';
import { useState, useEffect, useRef, useMemo, type ReactNode } from 'react';
import toast from 'react-hot-toast';

// Adresser som indikerar en geokod-fallback (bara stadsnamn, inte en faktisk gatuadress).
const ADDRESS_FALLBACKS = new Set(['växjö', 'vaxjo', 'stockholm', 'sverige', 'sweden', '']);

// Sessionscache för gilla-siffran (eventStats.likes): högst EN Firestore-
// läsning per event och besök, oavsett hur många gånger kortet återöppnas.
// savedAtFetch-baslinjen sparas med så egna tryck justeras rätt vid återbesök.
const likeCache = new Map<string, { base: number; savedAtFetch: boolean }>();

function isSpecificAddress(addr: string | undefined | null): boolean {
    if (!addr) return false;
    const trimmed = addr.trim();
    if (trimmed.length === 0) return false;
    return !ADDRESS_FALLBACKS.has(trimmed.toLowerCase());
}

// Avstånd från användarens position — samma formatregler som EventCards
// närhetslista (<1 km → jämna tiotal meter, <10 km → en decimal).
function formatDistanceKm(km: number): string {
    if (km < 1) return `${Math.max(10, Math.round((km * 1000) / 10) * 10)} m`;
    if (km < 10) return `${km.toFixed(1)} km`;
    return `${Math.round(km)} km`;
}

interface LinkEventCardProps {
    linkEvent: LinkEvent;
    isAdmin?: boolean;
    distance?: number;
    onDelete?: () => void;
    isPanelMode?: boolean;
    showFullAddress?: boolean;
    onRevealStepChange?: (step: number) => void;
    /** Reveal-steget kortet MONTERAS med (default 0 = bara header). Djuplänks-
     *  öppningen i helskärm (EventCard) monterar med 2 så hela innehållet syns
     *  direkt. Läses bara vid mount — senare eventbyten stegar som vanligt. */
    initialRevealStep?: 0 | 1 | 2;
    // När true: kortet är alltid fullt utvecklat. peek-bilden + "Stäng
    // detaljer"-knappen visas inte. Klick på header/bild/beskrivning fäller i
    // stället ihop bottensheeten via onContentTap (se nedan).
    alwaysExpanded?: boolean;
    // I alwaysExpanded-läget: fyrar när man klickar på header, bild eller
    // beskrivning. Föräldern (bottensheeten) använder det för att fälla ihop
    // kortet — så man kan stänga den uppfällda bilden genom att klicka igen.
    onContentTap?: () => void;
    /** Hjärtat på kortet: nuvarande status + toggle. Utan handler → ingen knapp. */
    saved?: boolean;
    onToggleSave?: () => void;
    /** Ägaren av ett användarskapat event får ta bort det (reglerna verifierar). */
    canDelete?: boolean;
    onDeleteOwn?: () => void;
    /** Ägaren får REDIGERA sitt event (Josef 6/9) — öppnar skapa-formuläret
     *  förifyllt. Snävare än canDelete: anonyma tips får raderas av vem som
     *  helst (spam-städning) men bara ändras av sin ägare. */
    canEdit?: boolean;
    onEditOwn?: () => void;
    /** Ägaren får boosta sitt event (Stripe Checkout). Visas bredvid "Ta bort".
     *  Nivån (1 dag/vecka/månad) väljs i BoostTierPicker innan callbacken fyras;
     *  'credit' = lägg kontots kreditdagar på eventet (4/11, ingen betalning). */
    onBoost?: (choice: BoostChoice) => void;
    /** Värdnamnet tryckt (29/9): kartan filtreras till arrangörens event.
     *  Utan callback leder namnet till arrangörssidan i stället. */
    onSelectOrganizer?: (slug: string, name: string) => void;
    /** Chatt-vyn (sektionen med chatt/aktivitet): true = kortet visar BARA
     *  headern — föräldern renderar chatten direkt under. Togglas via knappen
     *  på headerns översta rad (onToggleActivityView). */
    activityView?: boolean;
    onToggleActivityView?: () => void;
    /** List-vyn: som chatt-vyn fast för närhetslistan ("Fler event i
     *  närheten") — kortet visar bara headern och föräldern renderar listan
     *  direkt under. Egen pill bredvid Chatt på översta raden. */
    nearbyView?: boolean;
    onToggleNearbyView?: () => void;
    /** KORTSÖKET längst till vänster i knappraden (ägarbeslut 7/10 kväll:
     *  "sök rutan ska vara lite bredare och inte en knapp, utan direkt
     *  input") - fältet självt, EventCard äger tillståndet. Fyller raden
     *  fram till knapparna till höger. */
    searchField?: ReactNode;
    /** Rad direkt under knappraden (kategorichipsen när sökningen är igång). */
    belowToolbar?: ReactNode;
    /** Stjärn-gåvan ⭐: eventet har redan (någons) stjärna → guld-indikator. */
    /** KOMMER = ANMÄL DIG (4/11): kortets eget svar + svarsknappen, så
     *  ANMÄL DIG-knappen kan slå Kommer (och Kommer slår anmälan i sidans
     *  handleSetRsvp). Utelämnade = anmälan sköts lokalt som förut. */
    myRsvp?: EventRsvpStatus | null;
    onSetRsvp?: (status: EventRsvpStatus) => void;
    hasStar?: boolean;
    /** Inloggad + oanvänd stjärna (och eventet inte passerat) → ⭐-knappen är
     *  klickbar och placerar stjärnan (bekräftelsedialog, går inte att ångra). */
    canPlaceStar?: boolean;
    onPlaceStar?: () => void;
}

export default function LinkEventCard({ linkEvent, isAdmin = false, distance, onDelete, isPanelMode = false, showFullAddress = false, onRevealStepChange, initialRevealStep = 0, alwaysExpanded = false, onContentTap, saved = false, onToggleSave, canDelete = false, onDeleteOwn, canEdit = false, onEditOwn, onBoost, onSelectOrganizer, activityView = false, onToggleActivityView, nearbyView = false, onToggleNearbyView, searchField, belowToolbar, hasStar = false, canPlaceStar = false, onPlaceStar, myRsvp = null, onSetRsvp }: LinkEventCardProps) {
    const { user } = useAuth();
    const [isDeleting, setIsDeleting] = useState(false);
    const [internalRevealStep, setInternalRevealStep] = useState<number>(initialRevealStep); // 0: header, 1: +img/truncated, 2: +full
    const revealStep = alwaysExpanded ? 2 : internalRevealStep;

    // Beskrivningen hämtas först när kortet visar eventet — en HINK i taget
    // (linkEventService.requestDescriptionFor, ~90 beskrivningar), inte hela
    // lagret. Mergen pekar om selectedEvent i page.tsx → description dyker upp
    // här via props när svaret landat; pending styr bara fallbacktexten.
    // Destinations-lagret sätter description/coverImage till '' (inte
    // undefined), så "saknas" kan bara avgöras när svaret landat - därav
    // settled-frågorna. (`=== undefined`-kollen som stod här gjorde att
    // pending aldrig blev sann: "Ingen beskrivning tillgänglig." stod där
    // redan medan lagret hämtades.)
    // PER EVENT-ID: kortet återanvänds när Nästa byter event (ingen key per
    // event), och nästa event kan ligga i en hink som inte hämtats än.
    // Pending härleds i render: hinken var inte hämtad när kortet började
    // visa eventet, och nådperioden efter svaret (se nedan) har inte gått ut.
    const descAlreadySettled = useMemo(
        () => linkEventService.descriptionSettledFor(linkEvent.id),
        [linkEvent.id],
    );
    const [descReleasedId, setDescReleasedId] = useState<string | null>(null);
    const descriptionRaw = (linkEvent as { description?: string }).description;
    const descriptionsPending = !linkEvent.userCreated
        && !descriptionRaw
        && !descAlreadySettled
        && descReleasedId !== linkEvent.id;
    // Kortlagret (bild/värd/pris/affiliate-länk) är också lazy - tills det
    // landat visar bildytan ett skelett i stället för att se ut som att
    // eventet saknar bild.
    const [cardsPending, setCardsPending] = useState(
        () => !linkEvent.userCreated
            && !linkEvent.coverImage
            && !linkEventService.cardsSettledNow(),
    );
    // NÅDPERIODEN efter settle: löftet löser i samma veva som servicens emit,
    // men emit-datan når kortet via en transition-render som kan committa
    // EFTER settle-mikrotasken — släpptes pending direkt blinkade bildytan
    // bort en cykel (224 px) innan den mergade coverImage-proppen hann fram.
    // Finns bilden byts skelettet sömlöst när proppen landar; saknas den
    // kollapsar ytan en gång när nådperioden gått ut.
    const SETTLE_GRACE_MS = 1200;
    useEffect(() => {
        let mounted = true;
        // Ett öppnat kort är signalen att hämta kortlagret; mergen pekar om
        // selectedEvent i page.tsx per id.
        linkEventService.requestCards().then(() => {
            setTimeout(() => { if (mounted) setCardsPending(false); }, SETTLE_GRACE_MS);
        });
        // Säkerhetsnät: hänger nätet ska kortet inte stå på skelett för evigt.
        const guard = setTimeout(() => { if (mounted) setCardsPending(false); }, 12000);
        return () => { mounted = false; clearTimeout(guard); };
    }, []);
    const descEventId = linkEvent.id;
    const descSkip = !!linkEvent.userCreated || descAlreadySettled;
    useEffect(() => {
        if (descSkip) return;
        let mounted = true;
        const release = () => { if (mounted) setDescReleasedId(descEventId); };
        linkEventService.requestDescriptionFor(descEventId).then(() => {
            setTimeout(release, SETTLE_GRACE_MS);
        });
        // Säkerhetsnät: hänger nätet ska kortet inte stå på "Hämtar…" för evigt.
        const guard = setTimeout(release, 12000);
        return () => { mounted = false; clearTimeout(guard); };
    }, [descEventId, descSkip]);

    // VADKUL-värdat = skapat här UTAN länk (anmälan sker på sidan). Användar-
    // skapade event MED länk är TIPS — de presenteras som vanliga länk-event
    // (favicon-värd, ANMÄL ut) så tipsaren aldrig ser ut som arrangör.
    const vadkulHosted = isVadkulHostedEvent(linkEvent);
    const isTip = !!linkEvent.userCreated && !vadkulHosted;

    // Anmälningar (RSVP) — bara för VADKUL-värdade event (de länkar inte ut, allt
    // sker här på sidan). Live-lyssnare på linkEvents/{id}/attendees.
    const [attendees, setAttendees] = useState<RsvpAttendee[]>([]);
    const [rsvpBusy, setRsvpBusy] = useState(false);
    useEffect(() => {
        if (!vadkulHosted) { setAttendees([]); return; }
        const unsub = linkEventService.subscribeAttendees(linkEvent.id, setAttendees);
        return () => unsub();
    }, [linkEvent.id, vadkulHosted]);
    const isAttending = !!user && attendees.some(a => a.uid === user.uid);
    const handleRsvpToggle = async (e: React.MouseEvent) => {
        e.preventDefault();
        e.stopPropagation();
        if (!user) { toast('Logga in för att anmäla dig.', { icon: <ToastIkon icon={LogIn} tone="bla" /> }); return; }
        // Samma verkan som Kommer (4/11): ska svaret byta trycks Kommer-
        // knappen, som skriver anmälan på köpet; annars bara anmälan.
        if (onSetRsvp && hostedRegisterAction(isAttending, myRsvp) === 'press') {
            onSetRsvp('going');
            return;
        }
        setRsvpBusy(true);
        try {
            if (isAttending) {
                await linkEventService.cancelRsvp(linkEvent.id, user.uid);
            } else {
                await linkEventService.rsvp(linkEvent.id, {
                    uid: user.uid,
                    name: user.displayName || 'VADKUL-användare',
                    photoURL: user.photoURL,
                });
            }
        } catch (err) {
            console.error('RSVP misslyckades:', err);
            toast.error('Kunde inte uppdatera anmälan. Försök igen.');
        } finally {
            setRsvpBusy(false);
        }
    };
    // Sant när den RIKTIGA omslagsbilden inte gick att ladda (t.ex. ett
    // facebook-event utan bild bakom URL:en). Då har vi ingen fallback att visa
    // → rendera INGEN bild i stället för webbläsarens trasiga bild-ikon med
    // titeln (alt-texten) bredvid.
    const [coverFailed, setCoverFailed] = useState(false);
    // Helskärmsvisning av omslagsbilden — för ALLA event (ägarbeslut 14/9
    // kväll: "man ska kunna se hela bilden på alla, oavsett ifall de är
    // scrapade eller så"; började som VADKUL-värdade-only samma morgon, tips
    // på eftermiddagen). Affischer bär ofta all info I bilden och h-56-
    // beskärningen gjorde dem oläsliga. Bildklicket som stegade reveal på
    // skrapade event är därmed ERSATT — beskrivningsytan stegar som förut.
    const [coverFull, setCoverFull] = useState(false);

    useEffect(() => {
        if (!coverFull) return;
        const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setCoverFull(false); };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [coverFull]);
    // Nollställ när eventet (eller dess bild-URL) byts så felet inte "fastnar".
    useEffect(() => { setCoverFailed(false); }, [linkEvent.id, linkEvent.coverImage]);

    // (👁-visningsbadgen är BORTTAGEN 31/8 på ägarbeslut — siffran ska inte
    // VISAS längre. Insamlingen är kvar: increment:et fyras fortfarande när
    // kortet öppnas (recordEventView i (v2)/page.tsx) så statistiken finns
    // internt. Att läsningen (getEventViews per kortöppning) försvann sparar
    // dessutom Firestore-reads.)
    // Byt event (Nästa/Bakåt): var kortet redan uppfällt ska det FÖRBLI uppfällt
    // så bilden fortsatt syns — men i topp-läget (steg 1). Var det hopfällt börjar
    // det hopfällt som vanligt. (Sheet-höjden bevaras separat i föräldern.)
    // Körs bara vid FAKTISKT eventbyte (id-jämförelsen, inte deps): på mount
    // var effekten alltid ett no-op (0 → 0) tills initialRevealStep kom — nu
    // skulle den nolla djuplänkens uppfällda start (och StrictModes dubbel-
    // körning i dev gör en ren "skippa första varvet"-flagga opålitlig).
    const prevRevealIdRef = useRef(linkEvent.id);
    useEffect(() => {
        if (prevRevealIdRef.current === linkEvent.id) return;
        prevRevealIdRef.current = linkEvent.id;
        setInternalRevealStep(prev => (prev >= 1 ? 1 : 0));
    }, [linkEvent.id]);

    // Rapportera event: liten textknapp → orsaksval → tack. Nollställs per event.
    const [reportOpen, setReportOpen] = useState(false);
    const [reportSent, setReportSent] = useState(false);
    useEffect(() => { setReportOpen(false); setReportSent(false); }, [linkEvent.id]);

    // Boost-nivåväljaren (1 dag/vecka/månad) — öppnas av "Boosta eventet"-
    // knappen; valet fyrar onBoost(tier). Stängs vid eventbyte så väljaren
    // aldrig hänger kvar över fel event.
    const [boostPickerOpen, setBoostPickerOpen] = useState(false);
    useEffect(() => { setBoostPickerOpen(false); }, [linkEvent.id]);
    // KREDITDAGAR (4/11): saldot hämtas när väljaren öppnas - anropet
    // avräknar samtidigt kvitton vars event hunnit vara (backend). null tills
    // svaret kommit (nollas i knappens klick, inte i effekten); utloggad/fel
    // → 0 (raden visas inte).
    const [creditDays, setCreditDays] = useState<number | null>(null);
    useEffect(() => {
        if (!boostPickerOpen) return;
        let stale = false;
        fetchBoostCredit()
            .then(r => { if (!stale) setCreditDays(r.days); })
            .catch(() => { if (!stale) setCreditDays(0); });
        return () => { stale = true; };
    }, [boostPickerOpen]);
    const handleReport = async (e: React.MouseEvent, reason: string) => {
        e.preventDefault();
        e.stopPropagation();
        try {
            // Inloggad → namn/e-post följer med rapporten så vi kan återkoppla;
            // utloggade kan fortfarande rapportera anonymt (medvetet).
            await feedbackService.reportEvent(
                linkEvent,
                reason,
                user?.uid,
                user ? { name: user.displayName, email: user.email } : undefined,
            );
            setReportSent(true);
        } catch (err) {
            console.error('Kunde inte skicka eventrapporten:', err);
            toast.error('Kunde inte skicka rapporten. Försök igen.');
        }
    };

    // Notifiera förälder när expansionsnivån ändras (för t.ex. karta-offset)
    useEffect(() => {
        onRevealStepChange?.(revealStep);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [revealStep]);

    const secondaryAddress = (() => {
        if (!showFullAddress) return null;
        if (isSpecificAddress(linkEvent.extractedAddress)
            && linkEvent.extractedAddress !== linkEvent.locationName) {
            return linkEvent.extractedAddress as string;
        }
        return null;
    })();

    const handleDelete = async (e: React.MouseEvent) => {
        e.preventDefault();
        e.stopPropagation();
        if (!confirm(`Vill du ta bort "${linkEvent.title}"?`)) return;
        setIsDeleting(true);
        try {
            await linkEventService.delete(linkEvent.id);
            toast.success('Länk-event borttaget!');
            if (onDelete) onDelete();
        } catch (error) {
            console.error('Error deleting link event:', error);
            toast.error('Kunde inte ta bort länk-event');
        } finally {
            setIsDeleting(false);
        }
    };

    // (tmEvent/handleVisitSite revs 7/10 kväll med den stora CTA:n —
    // utlänken, guldet och klickstatistiken bor i RSVP-footern, se
    // footerCta i EventCard.)

    const handleToggleSave = (e: React.MouseEvent) => {
        e.preventDefault();
        e.stopPropagation();
        onToggleSave?.();
    };

    // Gilla-siffran vid hjärtat (Josef 27/9: "vid varje like-knapp ska man se
    // hur många som klickat på like") - eventStats.likes, HÖGST EN läsning
    // per event och besök: sessionscachen (modulnivå, som visningsräknarens
    // dedupe i page.tsx) svarar direkt vid återbesök, och hämtningen väntar
    // 400 ms så snabb Nästa-bläddring inte eldar en läsning per steg - bara
    // event man faktiskt stannar på läses. Ens eget tryck ska synas direkt:
    // posten bär gillat-läget när den hämtades, och displayedLikeCount
    // justerar +-1 när läget flippats sedan dess (serverns increment är
    // fire-and-forget från föräldern och hinner inte alltid fram) - därför
    // förblir cachade poster korrekta även efter egna tryck.
    const [likeFetch, setLikeFetch] = useState<{ base: number; savedAtFetch: boolean } | null>(
        () => likeCache.get(linkEvent.id) ?? null,
    );
    const savedNowRef = useRef(saved);
    savedNowRef.current = saved;
    useEffect(() => {
        const id = linkEvent.id;
        const cached = likeCache.get(id);
        setLikeFetch(cached ?? null);
        if (cached) return;
        let mounted = true;
        const timer = setTimeout(() => {
            getEventLikes(id).then(n => {
                // null = offline/regler nere → ingen siffra i stället för att ljuga "0".
                if (n === null) return;
                const entry = { base: n, savedAtFetch: savedNowRef.current };
                likeCache.set(id, entry);
                if (mounted) setLikeFetch(entry);
            });
        }, 400);
        return () => { mounted = false; clearTimeout(timer); };
    }, [linkEvent.id]);
    const likeCount = likeFetch === null
        ? null
        : displayedLikeCount(likeFetch.base, likeFetch.savedAtFetch, saved);

    // Stjärn-gåvan ⭐: placeringen är ENGÅNGS (kan aldrig ångras eller flyttas)
    // → alltid bekräftelsedialog innan Cloud-funktionen kallas.
    const handlePlaceStar = (e: React.MouseEvent) => {
        e.preventDefault();
        e.stopPropagation();
        if (!confirm(`Sätt din stjärna på "${linkEvent.title}"? Det går inte att ångra.`)) return;
        onPlaceStar?.();
    };

    // (handleShare är BORTTAGEN 7/10 med dela-knappen — delningen bor i
    // RSVP-footerns Bjud med, som bygger samma /e/<slug>-länk med
    // inbjudningsparametrarna. Se handleInviteFriend i (v2)/page.tsx.)

    const handleHeaderClick = () => {
        // I chatt-/listvyn är innehållet dolt — reveal-stegning vore ett no-op
        // som ändå rapporterar steg uppåt (och kan växa sheeten). Gör inget.
        if (activityView || nearbyView) return;
        if (alwaysExpanded) { onContentTap?.(); return; }
        setInternalRevealStep(prev => prev === 0 ? 1 : 0);
    };

    const handleContentClick = (e: React.MouseEvent) => {
        if (alwaysExpanded) { onContentTap?.(); return; }
        e.stopPropagation();
        setInternalRevealStep(prev => prev === 1 ? 2 : 1);
    };

    // Bara den riktiga omslagsbilden visas — saknas den visas ingen bild alls
    // (ingen fallback-platshållare längre).
    const hasRealCover = !!linkEvent.coverImage;

    const faviconUrl = hostFaviconUrl(linkEvent.url);

    // Formatera pris för visning. Normaliserar de vanliga svenska varianter vi
    // ser i scraper-datan: "Fri entré"/"Avgiftsfritt"/"kostnadsfritt" → "Gratis";
    // "30kr"/"160:-"/"40 SEK" → "X kr"; rena siffror/intervall får "kr" påsatt.
    const priceLabel = normalizePriceLabel(linkEvent.price);
    // Källans domän tills cards-lagret mergat in värden (aldrig "Okänd" med länk).
    const hostLabel = hostLabelFor(linkEvent.hostName, linkEvent.url);
    // Arrangörsfiltret (29/9): värdnamnet visar alla arrangörens event.
    // Bara skrapade event med riktig arrangör (utils/organizerPages) -
    // användarskapade har inget URL-id och får null.
    const hostSlug = linkEvent.userCreated ? null : organizerPageSlug(linkEvent.hostName, linkEvent.id);
    // "Varannan lördag · t.o.m. 31 okt." — null för allt som inte är en serie.
    const seriesText = seriesLabel(linkEvent);
    // Aktiv boost → guldstjärnan uppe till vänster (4/11). Samma regel som
    // kartan (isEventFeatured): passerad boost = ingen stjärna.
    const boosted = isEventFeatured(linkEvent);
    // Silverstjärnan (#365, Josef 8/12): någon har klickat på Anmäl. Nivån
    // är bakad i aggregatet (upp till ett dygn gammal) och bär ingen siffra
    // - 👁-siffran är fortsatt borttagen (31/8), och en bronsstjärna för
    // visningar revs samma dag. Guldpillen "Boostat" går före.
    const starTier = boosted ? undefined : linkEvent.starTier;

    // Eventets emoji (samma logik som kartnålen/EventCard): per-event-emoji, annars
    // kategori-fallback. Visas i början av titeln.
    const catKey = (linkEvent.category && linkEvent.category in EVENT_CATEGORIES ? linkEvent.category : 'other') as EventCategoryType;
    const titleEmoji = linkEvent.emoji || (EVENT_CATEGORIES[catKey]?.emoji ?? '🎫');

    return (
        <div className="w-full bg-card border-b border-border flex flex-col group">
            {/* 1. Header. INTE sticky längre (Josef 21/8): den satt fast i
                toppen medan bild/beskrivning scrollade in under den tills
                chatten kom och puttade ut den — nu scrollar ALLT direkt ut
                över kanten när kortet är fullt uppdraget. */}
            <div
                // pt-1 (var pt-4, dessförinnan pt-10): kortets scrollcontainer
                // bär pt-6 för den solida grip-zonen, så luften ovanför
                // knappraden är 28 px. Josef 30/9: 40 px var "en så stor
                // padding i toppen" - knapparna står nu strax under strecken.
                className={`p-4 md:p-6 pt-1 md:pt-1 flex flex-col w-full relative bg-card ${alwaysExpanded ? '' : 'cursor-pointer'}`}
                onClick={handleHeaderClick}
            >
                {isAdmin && (
                    <button
                        onClick={handleDelete}
                        disabled={isDeleting}
                        className="absolute top-4 right-4 z-50 bg-red-500 text-white p-2 rounded disabled:opacity-50"
                    >
                        <Trash2 size={16} />
                    </button>
                )}

                {/* HÄRKOMST-RADEN. Badgen till vänster (VADKUL-värdat = grön;
                    TIPS = egen dämpad bricka sedan 24/8, tipsaren ska aldrig se
                    ut som arrangör) och för ÅTERKOMMANDE event seriens rytm +
                    slutdatum LÄNGST TILL HÖGER (Josef 16/9: "det kan stå längst
                    åt höger där det står skapat av en vadkul-användare, så man
                    vet hur länge det håller på"). Serien stod tidigare som en
                    ensam 🔁-rad längst NER i kortet — den är FLYTTAD hit, inte
                    dubblerad. */}
                {/* I LISTVYN (nearbyView = kortsöket är igång) visas INGET av
                    eventet (Josef 7/10 kväll: "om jag söker, då tar vi bort
                    det eventet som visas högst upp") - bara sökraden +
                    kategorichipsen står kvar; listan renderas av föräldern
                    direkt under. Fältet ligger kvar i SAMMA position i trädet
                    så inputen aldrig remountas (tangentbordet ska inte
                    stängas när första tecknet växlar vy). */}
                {/* BOOST-STJÄRNAN LÄNGST TILL VÄNSTER (Josef 4/11, andra
                    betalande kunden: "ha en stjärna längst upp åt vänster på
                    eventkortet") - guldpillen "⭐ Boostat" före härkomst-
                    badgen, också på skrapade event (raden renderas då bara
                    för stjärnan). Samma kvitto som kartbrickans ⭐. */}
                {!nearbyView && (boosted || vadkulHosted || isTip || seriesText) && (
                    <div className="flex items-start justify-between gap-2 mb-2">
                        <div className="min-w-0 flex flex-wrap items-center gap-1.5">
                            {boosted && (
                                <BoostStar pill title={linkEvent.featuredUntil ? `Boostat t.o.m. ${boostedUntilLabel(linkEvent.featuredUntil)}` : 'Boostat event'} />
                            )}
                            {vadkulHosted && (
                                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-gradient-to-r from-emerald-500 to-emerald-600 text-white text-[10px] font-black uppercase tracking-wider shadow-sm">
                                    <Sparkles size={11} className="shrink-0" />
                                    Skapat på VADKUL
                                </span>
                            )}
                            {isTip && (
                                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-50 dark:bg-amber-900/30 border border-amber-200 dark:border-amber-800 text-amber-700 dark:text-amber-300 text-[10px] font-black uppercase tracking-wider">
                                    <Lightbulb size={12} strokeWidth={2.6} aria-hidden />
                                    Tipsat av en VADKUL-användare
                                </span>
                            )}
                        </div>
                        {seriesText && (
                            <span
                                className="shrink-0 max-w-[45%] pt-0.5 text-right text-[10px] font-bold leading-tight text-slate-500 dark:text-zinc-400"
                                title={`Återkommande event: ${seriesText}`}
                            >
                                <Repeat size={11} strokeWidth={2.6} aria-hidden className="inline -mt-0.5 mr-1" />{seriesText}
                            </span>
                        )}
                    </div>
                )}

                {/* Översta raden: chatt-vytoggeln till vänster, åtgärdsknapparna
                    (stjärna/klocka/hjärta/ANMÄL) till höger. Titeln + emojin bor
                    på EGEN rad direkt under (ägarbeslut 18/8) — den fick flytta
                    ner ett snäpp för att ge plats åt toggeln på knappraden. */}
                <div className="flex justify-between items-center gap-2 mb-2">
                    {/* Vy-togglar: växlar hela kortet till chatt-/aktivitets-
                        sektionen respektive närhetslistan (som annars ligger
                        långt ner och sällan nås via scroll). Tydligt på/av-läge:
                        fylld blå när vyn är aktiv. */}
                    {(searchField || onToggleActivityView || onToggleNearbyView) ? (
                        <div className={`${searchField ? 'flex-1 min-w-0' : 'shrink-0'} flex items-center gap-1.5`}>
                            {/* (TILLBAKA TILL MULTIEVENT-LISTAN satt här 1/9-7/10.
                                Flyttad upp till navraden, direkt till vänster om
                                1/2-pagern - ägarbeslut 7/10 kväll. Se EventCard.) */}
                            {onToggleActivityView && !nearbyView && (
                                <button
                                    onClick={(e) => { e.preventDefault(); e.stopPropagation(); onToggleActivityView(); }}
                                    aria-pressed={activityView}
                                    title={activityView ? 'Tillbaka till eventinfon' : 'Visa chatten och aktiviteten för eventet'}
                                    className={`inline-flex items-center gap-1.5 h-8 px-3 rounded-full border text-[10px] font-black uppercase tracking-widest transition-all active:scale-[0.97] ${
                                        activityView
                                            ? 'bg-[#006AA7] border-[#006AA7] text-white'
                                            : 'bg-white border-slate-200 text-slate-500 hover:text-[#006AA7] hover:border-sky-200 dark:bg-zinc-800 dark:border-zinc-700 dark:text-zinc-400 dark:hover:text-sky-400 dark:hover:border-sky-900/50'
                                    }`}
                                >
                                    <MessageCircle size={13} fill={activityView ? 'currentColor' : 'none'} />
                                    Chatt
                                </button>
                            )}
                            {onToggleNearbyView && (
                                <button
                                    onClick={(e) => { e.preventDefault(); e.stopPropagation(); onToggleNearbyView(); }}
                                    aria-pressed={nearbyView}
                                    title={nearbyView ? 'Tillbaka till eventinfon' : 'Visa listan med fler event i närheten'}
                                    className={`inline-flex items-center gap-1.5 h-8 px-3 rounded-full border text-[10px] font-black uppercase tracking-widest transition-all active:scale-[0.97] ${
                                        nearbyView
                                            ? 'bg-[#006AA7] border-[#006AA7] text-white'
                                            : 'bg-white border-slate-200 text-slate-500 hover:text-[#006AA7] hover:border-sky-200 dark:bg-zinc-800 dark:border-zinc-700 dark:text-zinc-400 dark:hover:text-sky-400 dark:hover:border-sky-900/50'
                                    }`}
                                >
                                    <List size={13} />
                                    Lista
                                </button>
                            )}
                            {/* KORTSÖKET (7/10 kväll: ett riktigt fält i
                                stället för sök/filter-ikonen från samma
                                morgon). Ersätter ikonen - lägg inte tillbaka
                                den. */}
                            {searchField}
                        </div>
                    ) : (
                        /* Tom platshållare så knapparna ligger kvar till höger
                           även när togglarna saknas (t.ex. stadssidornas kort). */
                        <div aria-hidden />
                    )}
                    {/* Hjärta för att spara samt primär ANMÄL-knapp. Döljs i
                        listvyn — de hör till eventet som söket gömt. */}
                    {!nearbyView && (
                    <div className="shrink-0 flex items-center gap-2">
                        {/* Stjärn-gåvan ⭐ bredvid hjärtat: klickbar när man har en
                            oanvänd stjärna, annars ren guld-indikator på event som
                            redan HAR en stjärna (syns för alla). */}
                        {canPlaceStar && onPlaceStar ? (
                            <button
                                onClick={handlePlaceStar}
                                aria-label="Sätt din stjärna på eventet"
                                title="Sätt din stjärna här — eventet lyser då för alla"
                                className="w-8 h-8 rounded-full border transition-all active:scale-[0.95] flex items-center justify-center shrink-0 bg-amber-50 border-amber-300 text-amber-500 hover:bg-amber-100 hover:border-amber-400 dark:bg-amber-950/30 dark:border-amber-900/60 dark:text-amber-400"
                            >
                                <Star size={15} fill={hasStar ? 'currentColor' : 'none'} />
                            </button>
                        ) : hasStar ? (
                            <span
                                aria-label="Det här eventet har fått en stjärna"
                                title="Det här eventet har fått en stjärna av en tidig VADKUL-användare"
                                className="w-8 h-8 rounded-full border flex items-center justify-center shrink-0 bg-amber-100 border-amber-300 text-amber-500 dark:bg-amber-950/40 dark:border-amber-900/60 dark:text-amber-400"
                            >
                                <Star size={15} fill="currentColor" />
                            </span>
                        ) : null}
                        {/* Hjärtat = gilla + notiser i ETT (Josef 27/9: klockan
                            är borttagen, "det räcker med hjärtat/like knappen.
                            den kan vara för att få notiser") - påminnelsen 1 h
                            före går redan till alla som gillat (functions-jobbet
                            över savedEventIds; nudgen vid första gillningen
                            frågar om tillståndet). Siffran = hur många som
                            gillat (eventStats.likes); vid 0 visas bara hjärtat. */}
                        {onToggleSave && (
                            <button
                                onClick={handleToggleSave}
                                aria-label={saved ? 'Ta bort din gillning' : 'Gilla eventet'}
                                title={likeCount ? `${likeCount} har gillat det här eventet` : undefined}
                                className={`h-8 rounded-full border transition-all active:scale-[0.95] flex items-center justify-center shrink-0 ${
                                    likeCount ? 'px-2.5 gap-1' : 'w-8'
                                } ${
                                    saved
                                        ? 'bg-rose-50 border-rose-200 text-rose-500 dark:bg-rose-950/30 dark:border-rose-900/50'
                                        : 'bg-white border-slate-200 text-slate-400 hover:text-rose-500 hover:border-rose-200 dark:bg-zinc-800 dark:border-zinc-700 dark:text-zinc-500 dark:hover:text-rose-400 dark:hover:border-rose-900/50'
                                }`}
                            >
                                <Heart size={15} fill={saved ? 'currentColor' : 'none'} />
                                {likeCount ? (
                                    <span className="text-[11px] font-black tabular-nums leading-none">{likeCount}</span>
                                ) : null}
                            </button>
                        )}
                        {/* DELA-KNAPPEN ÄR BORTTAGEN (ägarbeslut 7/10: "ta
                            bort delaknappen, vi har ju den längst ner redan")
                            — Bjud med i RSVP-footern delar eventet, med
                            inbjudningslänken. Lägg inte tillbaka den.
                            ANMÄL/BOKA-pillret flyttade samtidigt NER till
                            footern ("anmäl direkt i anslutning till det") —
                            stora CTA:n under beskrivningen är kvar. */}
                    </div>
                    )}
                </div>

                {/* Kategorichipsen under kortsöket (EventCard bestämmer när). */}
                {belowToolbar}

                {/* Resten av headern (titel, tid/plats, Värd/Pris) göms i
                    listvyn — se kommentaren vid härkomst-raden. */}
                {!nearbyView && (<>
                {/* Titelraden — emoji + titel på egen rad under knapparna.
                    Fast 2-radshöjd: enradstitlar centreras vertikalt. */}
                <div className="min-w-0 h-[2.8rem] md:h-[3.2rem] flex items-center overflow-hidden mb-3">
                    <h3 className="font-black text-black dark:text-white leading-tight text-lg md:text-xl group-hover:text-primary transition-colors line-clamp-2 w-full">
                        <span aria-hidden className="mr-2 text-[1.5em] leading-none align-middle"><EventSymbol emoji={titleEmoji} category={catKey} size="1em" /></span>
                        {/* Silverstjärnan (#365) direkt efter emojin -
                            samma kvitto som på kartbrickan. I textflödet, så
                            titelradens fasta höjd och radklippning står kvar. */}
                        {starTier && <TierStar tier={starTier} bare className="mr-1.5 align-middle" />}
                        {linkEvent.title}
                    </h3>
                </div>

                {/* VADKUL-värdade event länkar inte ut någonstans — platsen är
                    enda sättet att hitta dit och får därför ALDRIG trunkeras:
                    den får en egen rad (nedan) som radbryts fritt. Skrapade
                    event och tips har platsen inline — RADEN RULLAR I SIDLED
                    (Josef 16/9: "då ser du inte alltid plats ifall det är
                    väldigt mycket text … precis som i sökfältet, så att du kan
                    slida och se all text"). Inget trunkeras längre: texten
                    glider under kortets kant (-mx/px = ända ut till kanten)
                    och hela raden går att dra fram, med finger eller mus. */}
                <HScrollRow panY className={`-mx-4 md:-mx-6 px-4 md:px-6 gap-x-4 text-xs font-bold text-slate-600 dark:text-zinc-300 ${vadkulHosted ? 'mb-1.5' : 'mb-4'}`}>
                    <div className="flex items-center gap-2 shrink-0">
                        <Clock size={14} className="text-primary" />
                        <span className="whitespace-nowrap">{formatEventDateSpan(linkEvent.time, linkEvent.endDate, linkEvent.hasSpecificTime !== false)}</span>
                    </div>
                    {/* Avstånd från användarens plats (kartans blå prick) — visas
                        bara när positionen är känd (distance-propen satt). */}
                    {/* HITTA HIT (#306): vägbeskrivning i kartappen, på
                        avståndets plats så den syns utan att raden rullas.
                        Avståndet följer med i pillret när det är känt. Bara
                        när positionen är platsen - för stadens mittpunkt
                        (approxGeo) står avståndet kvar som förut. */}
                    {hasExactPosition(linkEvent) ? (
                        <DirectionsLink
                            target={linkEvent}
                            name={linkEvent.locationName || linkEvent.title}
                            className="flex items-center gap-1.5 shrink-0 rounded-full border border-sky-200 bg-sky-50 px-2 py-0.5 leading-none text-primary hover:bg-sky-100 dark:border-sky-900/60 dark:bg-sky-950/40 dark:text-sky-300 dark:hover:bg-sky-950/70 transition-colors active:scale-[0.97]"
                        >
                            <Navigation size={12} className="shrink-0" />
                            <span className="whitespace-nowrap">
                                {typeof distance === 'number' ? `${formatDistanceKm(distance)} · ` : ''}Hitta hit
                            </span>
                        </DirectionsLink>
                    ) : typeof distance === 'number' && (
                        <div className="flex items-center gap-1.5 shrink-0" title="Avstånd från din plats">
                            <Navigation size={13} className="text-primary" />
                            <span className="whitespace-nowrap">{formatDistanceKm(distance)}</span>
                        </div>
                    )}
                    {!vadkulHosted && (
                        <div className="flex items-center gap-2 shrink-0">
                            <MapPin size={14} className="text-primary shrink-0" />
                            <span className="text-sm whitespace-nowrap">{linkEvent.locationName}</span>
                            {secondaryAddress && (
                                <span className="text-[11px] font-medium text-slate-500 dark:text-zinc-400 whitespace-nowrap">
                                    · {secondaryAddress}
                                </span>
                            )}
                        </div>
                    )}
                    {/* (👁-visningsbadgen som stod här är borttagen 31/8 —
                        se kommentaren vid recordEventView-inforutan ovan.) */}
                    {/* Silverstjärnans förklaring i text (#365), sist i
                        raden: "Klick på anmäl". Nivån, aldrig siffran. */}
                    {starTier && <TierStar tier={starTier} pill className="shrink-0" />}
                    {/* (Multievent-pagern "3/7" satt här t.o.m. 16/9 men åt upp
                        platsraden på mobil — tid, avstånd och plats fick inte
                        plats. Den bor nu bredvid NÄSTA-knappen ovanför kortet,
                        se navraden i EventCard.) */}
                </HScrollRow>

                {vadkulHosted && (
                    <div className="flex items-start gap-2 mb-4 text-xs font-bold text-slate-600 dark:text-zinc-300">
                        <MapPin size={14} className="text-primary shrink-0 mt-0.5" />
                        <span className="text-sm min-w-0 break-words">
                            {linkEvent.locationName}
                            {secondaryAddress && (
                                <span className="text-[11px] font-medium text-slate-500 dark:text-zinc-400">
                                    {' '}· {secondaryAddress}
                                </span>
                            )}
                        </span>
                    </div>
                )}

                <div data-peek-boundary className="border-t border-border pt-2 flex items-end justify-between gap-4">
                    {/* Värd */}
                    <div className="flex flex-col gap-1 min-w-0 flex-1">
                        <span className="text-[10px] uppercase font-black text-slate-400 tracking-widest">Värd</span>
                        <div className="flex items-center gap-2">
                            {/* VADKUL-värdade event: grön avatar med värdens initial
                                (de saknar favicon — ingen extern sajt). Tips har en
                                länk → favicon som de skrapade eventen. */}
                            <div className={`w-6 h-6 rounded-full flex items-center justify-center border overflow-hidden shrink-0 ${
                                vadkulHosted
                                    ? 'bg-emerald-500 border-emerald-400 text-white'
                                    : 'bg-white border-border'
                            }`}>
                                {!vadkulHosted && faviconUrl ? (
                                    <img src={faviconUrl} alt="" className="w-4 h-4 object-contain" />
                                ) : (
                                    <span className="font-bold text-[8px]">{hostLabel.charAt(0).toUpperCase()}</span>
                                )}
                            </div>
                            {/* Långa värdnamn rullar i sidled i stället för
                                att kapas — samma rad-mekanik som tid/plats. */}
                            <HScrollRow panY className="min-w-0 flex-1">
                                {hostSlug && onSelectOrganizer ? (
                                    // På kartan: filtrera PÅ PLATS till arrangörens
                                    // event (brickan under dagplattan släpper).
                                    <button
                                        type="button"
                                        // stopPropagation: namnet ligger i kortets rubrik, vars
                                        // klick fäller ut kortet (handleHeaderClick). Filtret
                                        // ska inte flytta kortet (Josef 30/9).
                                        onClick={(e) => { e.stopPropagation(); onSelectOrganizer(hostSlug, hostLabel); }}
                                        title={`Visa alla event från ${hostLabel} på kartan`}
                                        className="text-xs font-black text-black dark:text-white whitespace-nowrap underline decoration-slate-300 dark:decoration-zinc-600 underline-offset-2 hover:text-primary hover:decoration-current"
                                    >
                                        {hostLabel}
                                    </button>
                                ) : hostSlug && hasOrganizerPage([linkEvent]) ? (
                                    <a
                                        href={organizerHref(hostSlug)}
                                        className="text-xs font-black text-black dark:text-white whitespace-nowrap underline decoration-slate-300 dark:decoration-zinc-600 underline-offset-2 hover:text-primary hover:decoration-current"
                                    >
                                        {hostLabel}
                                    </a>
                                ) : (
                                    <span className="text-xs font-black text-black dark:text-white whitespace-nowrap">{hostLabel}</span>
                                )}
                            </HScrollRow>
                        </div>
                    </div>

                    {/* Pris — ersätter "Kommer" (vi har sällan riktig anmälningsdata,
                        t.ex. från Tickster). Visas bara när vi faktiskt har ett pris. */}
                    {priceLabel && (
                        <div className="flex flex-col items-end gap-1 shrink-0">
                            <span className="text-[10px] uppercase font-black text-slate-400 tracking-widest">Pris</span>
                            <span className="inline-flex items-center gap-1 text-sm font-black text-black dark:text-white whitespace-nowrap">
                                <Ticket size={14} className="text-primary" />
                                {priceLabel}
                            </span>
                        </div>
                    )}
                </div>
                </>)}
            </div>


            {/* 2. Innehåll (bild + beskrivning + åtgärder) — ALLTID renderat, så
                hopfällt och uppfällt skiljer sig BARA i sheet-höjd: drar man upp
                det hopfällda kortet syns samma bild/beskrivning. UNDANTAG:
                chatt-/listvyn (activityView/nearbyView) — då byts hela innehållet
                ut mot sektionen som föräldern renderar direkt under headern. */}
            {!activityView && !nearbyView && (
            <div className="flex flex-col w-full">
                    {/* Omslagsbild — visas BARA när eventet har en riktig bild
                        (ingen fallback). FAST höjd h-56 (dubbla närhetslistans
                        h-28), beskuren med object-cover. Expandera-på-klick +
                        "Visa hela bilden"-chipen provades och TOGS BORT (Josef
                        21/8) — de flesta omslag är liggande, så "full höjd" på
                        mobilbredd blev LÄGRE än h-56 och klicket såg ut att
                        göra ingenting. Klick stegar reveal, som förut. */}
                    {/* SKELETT medan kortlagret hämtas: samma h-56 som riktiga
                        bilden (måtten för tapp-stoppet ska inte hoppa när den
                        landar). Landar lagret utan bild försvinner ytan -
                        "visas BARA när eventet har en riktig bild" gäller. */}
                    {cardsPending && !hasRealCover && (
                        // data-cover-area: bildens yta för svarsradens mätning
                        // (#224) - skelettet räknas med, så raden inte byter
                        // utseende när bilden landar på samma plats.
                        <div data-cover-area className="w-full h-56 bg-muted/30 border-t border-border animate-pulse flex flex-col items-center justify-center gap-2" aria-hidden>
                            <ImageIcon size={28} className="text-slate-300 dark:text-zinc-700" />
                            <span className="text-[10px] font-bold text-slate-400 dark:text-zinc-600">Hämtar bild…</span>
                        </div>
                    )}
                    {hasRealCover && !coverFailed && (
                        <div
                            // data-cover-zone: kart-kortets gestlogik (EventCard
                            // onPointerDown) behandlar ytan som knapp/länk och
                            // sätter pointer-capturen HÄR i stället för på kortet
                            // — annars retargetas klicket bort och helskärmen
                            // öppnas aldrig (desktop-rapporten 14/9: "eventkortet
                            // åker ner när jag klickar på bilden").
                            data-cover-zone
                            data-cover-area
                            className="relative w-full bg-muted/30 border-t border-border overflow-hidden flex justify-center cursor-pointer"
                            onClick={(e) => { e.stopPropagation(); setCoverFull(true); }}
                        >
                            <img
                                data-cover-img
                                src={usableImageUrl(linkEvent.coverImage)}
                                alt={linkEvent.title}
                                onError={() => setCoverFailed(true)}
                                className="w-full h-56 object-cover"
                            />
                            {/* Klick → HELSKÄRM, INTE 21/8-expansionen i kortet
                                (riven: liggande bilder blev LÄGRE än h-56-
                                beskärningen och klicket såg trasigt ut — helskärm
                                funkar åt båda hållen). Chipen berättar att bilden
                                går att trycka. */}
                            <span className="absolute bottom-2 left-1/2 -translate-x-1/2 px-2.5 py-1 rounded-full bg-black/50 text-white text-[10px] font-bold backdrop-blur-sm pointer-events-none whitespace-nowrap">
                                Tryck för hela bilden
                            </span>
                        </div>
                    )}
                    {/* Helskärmsvisningen PORTALAS till body: kortet ligger i en
                        transformerad sheet, och fixed inuti en transform fastnar
                        i kortet i stället för viewporten (samma skäl som
                        ProfilePanel portalas). */}
                    {coverFull && hasRealCover && !coverFailed && typeof document !== 'undefined' && createPortal(
                        <div
                            className="fixed inset-0 z-[1350] bg-black/90 flex items-center justify-center p-3"
                            onClick={(e) => { e.stopPropagation(); setCoverFull(false); }}
                            // Portalen bor i body i DOM men i kortets REACT-träd —
                            // synthetic pointerdown bubblar därför ändå upp till
                            // kart-kortets gestlogik, vars tap-toggle fällde ihop
                            // kortet bakom overlayn vid varje stängningsklick.
                            onPointerDown={(e) => e.stopPropagation()}
                        >
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                                src={usableImageUrl(linkEvent.coverImage)}
                                alt={linkEvent.title}
                                className="max-w-full max-h-full object-contain"
                            />
                            <button
                                type="button"
                                aria-label="Stäng bilden"
                                onClick={(e) => { e.stopPropagation(); setCoverFull(false); }}
                                className="absolute top-4 right-4 w-10 h-10 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center text-white transition-colors"
                            >
                                <X size={20} />
                            </button>
                        </div>,
                        document.body,
                    )}

                    {/* Description Section */}
                    <div
                        className={`p-4 md:p-8 bg-slate-50 dark:bg-zinc-900/50 border-t border-border ${alwaysExpanded ? '' : 'cursor-pointer'}`}
                        onClick={handleContentClick}
                    >
                        {/* Länkarna i texten är KLICKBARA (Josef 4/11: "Den har ju
                            2 Spotify-länkar bland annat") - LinkedText delar texten
                            med kontraktets textLinks, samma som appen. */}
                        <p data-event-description className="text-sm text-slate-800 dark:text-zinc-100 whitespace-pre-wrap break-words leading-relaxed font-medium">
                            {descriptionRaw
                                ? <LinkedText text={withRecoveredLineBreaks(descriptionRaw)} />
                                : (descriptionsPending
                                    ? <span className="loading-blink text-slate-500 dark:text-zinc-400">Hämtar beskrivning…</span>
                                    : 'Ingen beskrivning tillgänglig.')}
                        </p>
                        
                        <div className="mt-6 flex flex-col gap-3">
                                {/* (Den STORA ANMÄL/BOKA-CTA:n som stod här är
                                    RIVEN 7/10 kväll — Josef: "ta bort den stora
                                    anmälknappen. ha de knapparna som är i
                                    footern istället". ANMÄL/BOKA bor i den
                                    sticky RSVP-footern (EventRsvpFooter), med
                                    Annons-märkningen för affiliatelänkar.
                                    Lägg inte tillbaka den breda knappen.) */}

                                {/* VADKUL-värdade event: anmälan sker HÄR på sidan, ingen
                                    extern länk. Knappen togglar din anmälan och listan visar
                                    vilka som kommer. (Tips har url → ANMÄL-knappen ovan.) */}
                                {vadkulHosted && (
                                    <div className="flex flex-col gap-3">
                                        <button
                                            onClick={handleRsvpToggle}
                                            disabled={rsvpBusy}
                                            aria-pressed={isAttending}
                                            className={`flex items-center justify-center gap-3 w-full py-4 rounded-full text-lg md:text-xl font-black uppercase tracking-widest text-white shadow-lg ring-1 ring-inset ring-white/25 transition-all active:scale-[0.97] disabled:opacity-60 ${
                                                isAttending
                                                    ? 'bg-gradient-to-r from-emerald-500 to-emerald-700 hover:from-emerald-400 hover:to-emerald-600 shadow-emerald-900/30'
                                                    : 'bg-gradient-to-r from-[#0077BC] to-[#005590] hover:from-[#0083CE] hover:to-[#00619F] shadow-sky-900/30'
                                            }`}
                                        >
                                            {isAttending ? <Check size={24} /> : <Users size={24} />}
                                            <span>{isAttending ? 'DU ÄR ANMÄLD' : 'ANMÄL DIG'}</span>
                                        </button>

                                        <div>
                                            <p className="flex items-center gap-1.5 text-xs font-black uppercase tracking-widest text-slate-500 dark:text-zinc-400 mb-2">
                                                <Users size={13} />
                                                {attendees.length === 0
                                                    ? 'Ingen anmäld än — bli först!'
                                                    : `${attendees.length} ${attendees.length === 1 ? 'anmäld' : 'anmälda'}`}
                                            </p>
                                            {attendees.length > 0 && (
                                                <div className="flex flex-wrap gap-2">
                                                    {attendees.map(a => (
                                                        <span
                                                            key={a.uid}
                                                            className="flex items-center gap-1.5 pl-1 pr-2.5 py-1 rounded-full bg-white dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700"
                                                        >
                                                            {a.photoURL ? (
                                                                // eslint-disable-next-line @next/next/no-img-element
                                                                <img src={usableImageUrl(a.photoURL)} alt="" className="w-6 h-6 rounded-full object-cover" />
                                                            ) : (
                                                                <span className="w-6 h-6 rounded-full bg-[#006AA7] text-white text-[11px] font-black flex items-center justify-center">
                                                                    {a.name.charAt(0).toUpperCase()}
                                                                </span>
                                                            )}
                                                            <span className="text-xs font-bold text-slate-700 dark:text-zinc-200 max-w-[120px] truncate">{a.name}</span>
                                                        </span>
                                                    ))}
                                                </div>
                                            )}
                                        </div>
                                    </div>
                                )}
                                {/* Småtext-åtgärder: rapportera (alla) + ta bort (ägaren) */}
                                <div className="flex flex-col items-center gap-1 pt-1">
                                    {/* (Veckoserie-raden som stod här flyttade 16/9 upp till
                                        härkomst-raden i headern — med slutdatum i sig.) */}
                                    {reportSent ? (
                                        <p className="text-xs font-bold text-emerald-600 py-1.5">Tack! Vi tittar på det.</p>
                                    ) : reportOpen ? (
                                        <div className="flex flex-wrap justify-center gap-2 py-1" onClick={(e) => e.stopPropagation()}>
                                            {['Fel information', 'Eventet finns inte', 'Olämpligt innehåll'].map(reason => (
                                                <button
                                                    key={reason}
                                                    onClick={(e) => handleReport(e, reason)}
                                                    className="text-[11px] font-bold px-3 py-1.5 rounded-full border border-slate-300 dark:border-zinc-600 text-slate-600 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors"
                                                >
                                                    {reason}
                                                </button>
                                            ))}
                                        </div>
                                    ) : (
                                        <button
                                            onClick={(e) => { e.preventDefault(); e.stopPropagation(); setReportOpen(true); }}
                                            className="text-[10px] uppercase tracking-widest font-bold text-slate-400 hover:text-slate-600 dark:hover:text-zinc-300 py-1.5 transition-colors"
                                        >
                                            Rapportera event
                                        </button>
                                    )}
                                    {/* Aktiv boost: visa hur länge eventet lyfts fram —
                                        köparen (och alla andra) ska se när guldstjärnan
                                        slocknar utan att behöva gissa. */}
                                    {isEventFeatured(linkEvent) && linkEvent.featuredUntil && (
                                        <p className="text-[10px] font-bold text-amber-600 dark:text-amber-400 py-0.5">
                                            <Star size={11} strokeWidth={2.4} aria-hidden className="inline -mt-0.5 mr-1 fill-current" />Boostad t.o.m. {boostedUntilLabel(linkEvent.featuredUntil)}
                                        </p>
                                    )}
                                    {/* Boost är öppen för ALLA (5/8) — man får lyfta någon annans
                                        event också. Föräldern skickar bara onBoost när eventet är
                                        boostbart. Knappen öppnar BoostTierPicker — checkouten
                                        startar först vid valet där. */}
                                    {onBoost && (
                                        <button
                                            onClick={(e) => {
                                                e.preventDefault();
                                                e.stopPropagation();
                                                setCreditDays(null);
                                                setBoostPickerOpen(true);
                                            }}
                                            className="inline-flex items-center gap-1.5 text-[10px] uppercase tracking-widest font-bold text-amber-600 hover:text-amber-700 dark:text-amber-400 dark:hover:text-amber-300 py-1.5 transition-colors"
                                        >
                                            <Rocket size={14} />
                                            {isEventFeatured(linkEvent) ? 'Förläng boost' : 'Boosta eventet'}
                                        </button>
                                    )}
                                    {canEdit && onEditOwn && (
                                        <button
                                            onClick={(e) => {
                                                e.preventDefault();
                                                e.stopPropagation();
                                                onEditOwn();
                                            }}
                                            className="inline-flex items-center gap-1.5 text-[10px] uppercase tracking-widest font-bold text-[#006AA7] hover:text-[#00598c] dark:text-sky-400 dark:hover:text-sky-300 py-1.5 transition-colors"
                                        >
                                            <Pencil size={13} />
                                            Redigera eventet
                                        </button>
                                    )}
                                    {canDelete && onDeleteOwn && (
                                        <button
                                            onClick={(e) => {
                                                e.preventDefault();
                                                e.stopPropagation();
                                                if (confirm(`Ta bort "${linkEvent.title}" permanent?`)) onDeleteOwn();
                                            }}
                                            className="text-[10px] uppercase tracking-widest font-bold text-red-400 hover:text-red-600 py-1.5 transition-colors"
                                        >
                                            Ta bort eventet
                                        </button>
                                    )}
                                </div>
                            </div>
                    </div>
                </div>
            )}

            {/* Boost-nivåväljaren — modal ovanpå kortet; valet startar checkouten. */}
            {boostPickerOpen && onBoost && (
                <BoostTierPicker
                    isExtension={isEventFeatured(linkEvent)}
                    onClose={() => setBoostPickerOpen(false)}
                    onSelect={(tier) => {
                        setBoostPickerOpen(false);
                        onBoost(tier);
                    }}
                    creditDays={creditDays}
                    onUseCredit={() => {
                        setBoostPickerOpen(false);
                        onBoost('credit');
                    }}
                />
            )}
        </div>
    );
}
