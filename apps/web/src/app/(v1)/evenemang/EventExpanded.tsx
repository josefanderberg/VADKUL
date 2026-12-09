'use client';

import EventSymbol from '@/components/ui/EventSymbol';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { useEffect, useRef, useState } from 'react';
import { ArrowRight, CalendarDays, Check, ChevronRight, Lock, Map as MapIcon, MessageCircle, Navigation, Share2, UserPlus, Users, X } from 'lucide-react';
import toast from 'react-hot-toast';
import type { LinkEvent, EventRsvpStatus } from '@/types';
import { fetchDeepLinkEvent } from '@/utils/eventSeed';
import { eventShareSlug } from '@/utils/eventShareSlug';
import { isTicketmasterEvent } from '@/utils/ticketmasterEvent';
import { isAffiliateUrl, AFFILIATE_DISCLOSURE } from '@/utils/affiliateLink';
import { descriptionText, eventOutlink, hostFaviconUrl, pickDescription, stickyChipsPx } from '@/utils/eventExpand';
import { recordEventClick } from '@/services/eventStatsService';
import { linkEventService, type RsvpAttendee } from '@/services/linkEventService';
import { useAuth } from '@/context/AuthContext';
import { useEventRsvp } from '@/hooks/useEventRsvp';
import { hostedAttendeeAction, hostedRegisterAction, inviteUrl, nextRsvp, outlinkRsvpPress } from '@/utils/rsvpTransition';
import EventChatPanel from '@/components/v2/EventChatPanel';
import HScrollRow from '@/components/ui/HScrollRow';
import DirectionsLink from '@/components/ui/DirectionsLink';
import LinkedText from '@/components/ui/LinkedText';
import { usableImageUrl } from '@/lib/deepLinkEventIndex';
import type { ListedEvent } from './DayFilteredList';
import { organizerHref } from '@/utils/organizerPages';
import { descriptionNeedsMore } from '@/utils/listExpand';

/** En bricka i "Fler från samma arrangör"-raden (7/10) — plockad ur stadens
 *  redan laddade lista av DayFilteredList (organizerRowFor). repId/dayKey
 *  behövs för hoppet: utfällningen sitter på REPRESENTANTENS rad. */
export interface ExpandedOrganizerItem {
    id: string;
    repId: string;
    dayKey: string;
    dayLabel: string;
    title: string;
    emoji: string;
    coverImage?: string;
    clock: string | null;
}
export interface ExpandedOrganizerRow {
    slug: string | null;
    name: string;
    items: ExpandedOrganizerItem[];
}

// Inloggningsmodalen laddas först när något faktiskt kräver konto (RSVP/chatt)
// — stadssidorna är SEO-ytor och ska inte bära den i förstabundlen.
const AuthModal = dynamic(() => import('@/components/v2/AuthModal'), { ssr: false });


// Det UTFÄLLDA eventet på stads-/kategorisidorna (Josef 2/9): ett klick på en
// rad öppnar eventet HÄR — beskrivning, när & var, och samma knappar som
// eventkortet på kartan (Anmäl/Boka, Visa på kartan, Dela) — i stället för
// att hoppa till kartan. Kartan är fortfarande ett klick bort ("Karta"-
// knappen bär samma ?event=-länk + sessionStorage-seed som raden gjorde).
//
// Beskrivningen: stadssidans serverrenderade text är kapad vid ~300 tecken
// (schema.org-trimmen i cityData). Den visas DIREKT, och /api/event?id= —
// samma ~1 kB-uppslag som kartans djuplänk använder — fyller på med hela
// texten och kortets utlänk (för Ticketmaster: affiliate-redirecten, som id:t
// saknar). Ingen Firestore-läsning från klienten.

export default function EventExpanded({ e, isDup, dayLabel, onClose, onMapClick, hosted = false, organizerRow = null, onPickOrganizerEvent }: {
    e: Omit<ListedEvent, 'dups'>;
    /** Sant när det utfällda är ett av gruppradens ÖVRIGA tillfällen (dups)
     *  — då står titeln med i panelen, eftersom radens rubrik är
     *  representantens. */
    isDup?: boolean;
    /** Dagrubriken ("torsdag 9 juli") — panelens datumrad. */
    dayLabel: string;
    onClose: () => void;
    /** Karta-knappens klick — skriver sessionStorage-seeden (samma överlämning
     *  som radklicket gjorde före 2/9) så kortet på kartan öppnar direkt. */
    onMapClick: () => void;
    /** Arrangeras på VADKUL (isVadkulHostedEvent) — då sker anmälan HÄR på
     *  sidan (RSVP-knapp + vilka som kommer), som på kartkortet (Josef 6/9).
     *  Bara spotlight-raderna kan vara hosted; daglistans rader är skrapade. */
    hosted?: boolean;
    /** "Fler från samma arrangör" (7/10, Josef: "precis som i eventkorten på
     *  kartan") — DayFilteredList räknar fram raden ur stadens lista. */
    organizerRow?: ExpandedOrganizerRow | null;
    /** Brickklick: hoppar till det eventet i listan (avtäcker dagen, fäller
     *  ut och scrollar dit — DayFilteredList äger mekanismen). */
    onPickOrganizerEvent?: (item: ExpandedOrganizerItem) => void;
}) {
    const rootRef = useRef<HTMLDivElement>(null);
    // undefined = svaret väntas, null = miss/fel (kapade texten får duga).
    const [api, setApi] = useState<LinkEvent | null | undefined>(undefined);
    // Läs mer i beskrivningen (#442): panelen monteras om per event, så den
    // börjar alltid ihopfälld.
    const [descOpen, setDescOpen] = useState(false);

    // RSVP (bara hosted) + chatt (alla event) — samma tjänster som kartkortet
    // (Josef 6/9: "på stadssidorna ska man kunna anmäla sig och chatta").
    const { user } = useAuth();
    const [attendees, setAttendees] = useState<RsvpAttendee[]>([]);
    const [rsvpBusy, setRsvpBusy] = useState(false);
    const [authOpen, setAuthOpen] = useState<string | null>(null);
    useEffect(() => {
        if (!hosted) return;
        const unsub = linkEventService.subscribeAttendees(e.id, setAttendees);
        return () => unsub();
    }, [e.id, hosted]);
    const isAttending = !!user && attendees.some(a => a.uid === user.uid);
    /** Anmälan rakt mot lagret (idempotent) - delas av ANMÄL DIG-knappen och
     *  Kommer-trycket (Kommer = Anmäl dig på värdade event, 4/11). */
    const writeAttendee = async (action: 'register' | 'cancel') => {
        if (!user) return;
        if (action === 'cancel') await linkEventService.cancelRsvp(e.id, user.uid);
        else await linkEventService.rsvp(e.id, {
            uid: user.uid,
            name: user.displayName || user.email || 'VADKUL-användare',
            photoURL: user.photoURL,
        });
    };
    const handleRsvpToggle = async () => {
        if (!user) { setAuthOpen('Logga in för att anmäla dig'); return; }
        // Ska svaret byta trycks Kommer (pressRsvp skriver anmälan på köpet).
        if (hosted && hostedRegisterAction(isAttending, rsvp.my) === 'press') {
            await pressRsvp('going');
            return;
        }
        setRsvpBusy(true);
        try {
            if (isAttending) {
                await linkEventService.cancelRsvp(e.id, user.uid);
            } else {
                await linkEventService.rsvp(e.id, {
                    uid: user.uid,
                    name: user.displayName || user.email || 'VADKUL-användare',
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

    // Monteras om per event (key={id} i DayFilteredList) — därför behöver
    // svaret inte nollas här när man byter tillfälle inom samma grupprad.
    useEffect(() => {
        let alive = true;
        fetchDeepLinkEvent(e.id).then(r => { if (alive) setApi(r); });
        return () => { alive = false; };
    }, [e.id]);

    // Öppnas panelen nära skärmens underkant hamnar innehållet under vecket —
    // rulla upp precis så mycket att den syns, men aldrig så att knappraden
    // (överst i panelen) försvinner bakom toppnaven + dagrubriken (~120 px).
    // Mäts synkront i effekten: bildraden växer (h-28 → h-52) UTAN
    // höjdanimation just för att måttet här ska vara det slutliga — med en
    // transition mättes den gamla bildhöjden och panelen hamnade ~100 px
    // längre ner än scrollen tog höjd för. (En setTimeout som väntade in
    // animationen är prövad och riven: Chrome stryper timers i dolda flikar,
    // och ett ankare ska inte bero på en klocka.) Hoppet är OMEDELBART,
    // inte mjukt: det hör ihop med klicket som ett ankarhopp, och en mjuk
    // rullning kunde avbrytas av nästa fingerdrag halvvägs.
    useEffect(() => {
        const el = rootRef.current;
        if (!el) return;
        const r = el.getBoundingClientRect();
        const overflow = r.bottom - window.innerHeight + 16;
        if (overflow <= 0) return;
        window.scrollBy({ top: Math.min(overflow, Math.max(0, r.top - 120 - stickyChipsPx())), behavior: 'instant' });
    }, [e.id]);

    // Escape stänger, som kortet på kartan.
    useEffect(() => {
        const onKey = (ev: KeyboardEvent) => { if (ev.key === 'Escape') onClose(); };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [onClose]);

    // Radens affiliatelänk (bookUrl) gäller från första klicket — utan den gick
    // BOKA till den rena ticketmaster.se-adressen (ingen provision) tills
    // API-svaret kommit.
    const outlink = eventOutlink(e.id, api?.url ?? e.bookUrl);
    // Värdens favicon ur utlänkens domän (id:t är källans URL för skrapade
    // event, så den finns redan innan API-svaret).
    const faviconUrl = hostFaviconUrl(outlink ?? e.id);
    // Ticketmaster = biljettköp, inte anmälan (ägarbeslut 1/9): BOKA i guld.
    const tm = isTicketmasterEvent({ id: e.id, url: api?.url });
    const description = pickDescription(api?.description, e.description);
    const text = descriptionText(description, api === undefined);
    // "Hämtar beskrivning…" blinkar lugnt, som i kartans eventkort.
    const descriptionPending = !description && api === undefined;

    // Vidarelänknings-statistiken (outreach-underlaget) — samma räknare som
    // kortets ANMÄL. Fire-and-forget; länken öppnas av <a> oavsett.
    const trackOutlink = () => {
        if (!outlink) return;
        recordEventClick({ id: e.id, url: outlink, title: e.title, hostName: e.hostName ?? undefined });
    };

    // KOMMER/INTRESSERAD (7/10): samma svar som kartkortets footer — delad
    // localStorage-nyckel, samma eventRsvps/eventStats-skrivningar, inget
    // konto krävs (anonym session). Skilt från hosted-ANMÄLAN ovan.
    const rsvp = useEventRsvp(e.id, hosted);
    // Kommer/Intresserad-tryck: på ett värdat event följer anmälan med (4/11,
    // "de ska ha samma verkan") - kräver konto som anmälan alltid gjort.
    const pressRsvp = async (status: EventRsvpStatus) => {
        const prev = rsvp.my;
        const next = nextRsvp(prev, status);
        await rsvp.press(status);
        if (!hosted || !user) return;
        const action = hostedAttendeeAction(prev, next);
        if (!action) return;
        try { await writeAttendee(action); }
        catch (err) { console.error('Anmälan misslyckades:', err); toast.error('Kunde inte uppdatera anmälan. Försök igen.'); }
    };

    // BJUD MED (7/10 kväll, Josef: "vi behöver de intresserad, kommer, anmäl
    // och bjud inne på stadssidorna"): samma flöde som kartkortets footer -
    // den som bjuder blir själv Kommer och delar inbjudningslänken (inviteUrl,
    // delad med kartan). Mottagaren landar på kartan med bannern och svarar
    // utan konto. press togglar, så Kommer sätts bara om det inte redan är på.
    // "Kul att du kommer"-erbjudandet: tänds när Kommer just slagits PÅ via
    // knappen (inte via Bjud med, inte när man släpper svaret).
    const [inviteNudge, setInviteNudge] = useState(false);
    const handleGoingPress = async () => {
        const turningOn = rsvp.my !== 'going';
        setInviteNudge(turningOn);
        await pressRsvp('going');
    };

    const handleInvite = async () => {
        setInviteNudge(false);
        if (rsvp.my !== 'going') void rsvp.press('going');
        // Starta den privata tråden för ens inbjudna (spår 3) — samma
        // best-effort som kartans Bjud med; delningen får aldrig vänta på den.
        if (user) {
            void import('@/services/privateChatService').then(m =>
                m.ensurePrivateThread(e.id, hosted, { uid: user.uid, name: user.displayName || null }));
        }
        const url = inviteUrl(window.location.origin, e.id, hosted, user?.uid ?? null);
        const text = `Följer du med på ${e.title}?`;
        try {
            if (navigator.share) {
                await navigator.share({ title: e.title, text, url });
                return;
            }
            await navigator.clipboard.writeText(`${text} ${url}`);
            toast.success('Inbjudningslänk kopierad!');
        } catch {
            // Avbruten delning är inget fel.
        }
    };

    // CHATT-GRINDEN (Josef 6/9, justerad samma dag): bara VADKUL-värdade
    // event grindas på anmälan (RSVP:n bor här på sidan). Externa event har
    // sin anmälan hos arrangören — där räcker inloggning för att chatta
    // (panelens egen låsta rad sköter det), ingen ska tvingas ut till
    // anmälningssidan för att få skriva.
    const chatVisible = !hosted || isAttending;

    // Dela: native share-dialog på mobil, annars kopiera. Samma /e/<slug>-länk
    // som kortets dela-knapp — den sidan bär eventets egen delningsbild.
    const handleShare = async () => {
        const url = `${window.location.origin}/e/${eventShareSlug(e.id)}`;
        try {
            if (navigator.share) {
                await navigator.share({ title: e.title, url });
                return;
            }
            await navigator.clipboard.writeText(url);
            toast.success('Länk kopierad!');
        } catch {
            // Avbruten share-dialog är inget fel.
        }
    };

    const roundBtn = 'w-8 h-8 rounded-full border flex items-center justify-center shrink-0 transition-all active:scale-[0.95] bg-white border-slate-200 text-slate-500 hover:text-[#006AA7] hover:border-sky-200 dark:bg-zinc-800 dark:border-zinc-700 dark:text-zinc-400 dark:hover:text-sky-400 dark:hover:border-sky-900/50';
    const ctaGradient = tm
        ? 'bg-gradient-to-r from-[#fbbf24] to-[#d97706] text-amber-950 shadow-amber-900/30 ring-white/40 hover:from-[#fcd34d] hover:to-[#f59e0b]'
        : 'bg-gradient-to-r from-[#0077BC] to-[#005590] text-white shadow-sky-900/30 ring-white/25 hover:from-[#0083CE] hover:to-[#00619F]';

    const pill = 'h-8 pl-2.5 pr-3 rounded-full border flex items-center gap-1.5 shrink-0 text-[11px] font-black uppercase tracking-wider transition-all active:scale-[0.97] bg-white border-slate-200 text-slate-600 hover:text-[#006AA7] hover:border-sky-200 dark:bg-zinc-800 dark:border-zinc-700 dark:text-zinc-300 dark:hover:text-sky-400 dark:hover:border-sky-900/50';
    const clampDescription = !descOpen && descriptionNeedsMore(description);

    // UTFÄLLNINGEN I LISTANS NYA STIL (#442, Josef 9/12: "detta är nya
    // eventlist stilen ... men då måste den innehålla allt info och
    // knappar"): samma ordning som utfällningen i listan under eventkortet
    // (#438) - arrangören, beskrivningen med Läs mer, Öppna eventet · Hitta
    // hit och svarsraden. Radens huvud ovanför (EventRowCard) visar redan
    // tid, plats, pris och antal, så panelen upprepar dem inte (Josef 2/9:
    // "står 2 gånger"). Dela och Stäng står till höger i knappraden.
    return (
        <div
            ref={rootRef}
            className="px-4 pt-2.5 pb-4 animate-in fade-in slide-in-from-top-1 duration-200"
        >
            {/* Ett ÖVRIGT tillfälle ur en grupprad: radens huvud är
                representantens, så det valda tillfällets titel, dag, tid och
                plats står här. */}
            {isDup && (
                <div className="mb-2.5">
                    <h4 className="text-sm font-black text-slate-900 dark:text-zinc-100 leading-snug">{e.title}</h4>
                    <p className="mt-0.5 flex items-center gap-1.5 min-w-0 text-[11px] font-bold text-slate-500 dark:text-zinc-400">
                        <CalendarDays size={12} className="text-[#006AA7] dark:text-sky-400 shrink-0" />
                        <span className="truncate">
                            <span className="first-letter:uppercase inline-block">{dayLabel}</span>
                            {e.clock ? ` ${e.clock}` : ''}{e.place ? ` · ${e.place}` : ''}{e.price ? ` · ${e.price}` : ''}
                        </span>
                    </p>
                </div>
            )}

            {/* ARRANGÖREN (#438-stilen): favicon (grön initial för event
                skapade på VADKUL) och namnet. Med arrangörssida (29/9) leder
                namnet dit, med pilen som säger att det går vidare. */}
            {e.hostName && (
                <div className="flex items-center gap-2 min-w-0">
                    <span className={`w-6 h-6 rounded-full flex items-center justify-center border overflow-hidden shrink-0 ${hosted
                        ? 'bg-emerald-500 border-emerald-400 text-white'
                        : 'bg-white border-slate-200 dark:border-zinc-700 text-slate-700'}`}>
                        {!hosted && faviconUrl ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={faviconUrl} alt="" className="w-4 h-4 object-contain" />
                        ) : (
                            <span className="font-black text-[9px]">{e.hostName.charAt(0).toUpperCase()}</span>
                        )}
                    </span>
                    {e.hostSlug ? (
                        <Link
                            href={organizerHref(e.hostSlug)}
                            title={`Alla event från ${e.hostName}`}
                            className="group/arr min-w-0 inline-flex items-center gap-0.5 text-xs font-black text-slate-800 dark:text-zinc-100 hover:text-[#006AA7] dark:hover:text-sky-400"
                        >
                            <span className="truncate underline decoration-slate-300 dark:decoration-zinc-600 underline-offset-2 group-hover/arr:decoration-current">{e.hostName}</span>
                            <ChevronRight size={14} aria-hidden className="shrink-0 text-slate-400 group-hover/arr:text-current" />
                        </Link>
                    ) : (
                        <span className="truncate text-xs font-black text-slate-800 dark:text-zinc-100">{e.hostName}</span>
                    )}
                </div>
            )}

            {/* BESKRIVNINGEN med Läs mer (#438-stilen): tre rader, och Läs
                mer fäller ut hela texten på plats. Länkarna i texten är
                klickbara (4/11) - samma LinkedText som kartans eventkort. */}
            {/* Utan text (och när svaret landat) står inget: "Ingen
                beskrivning" var bara brus i den kompakta panelen. */}
            {(descriptionPending || description) && <div className={e.hostName ? 'mt-2' : ''}>
                <p className={`text-[13px] text-slate-700 dark:text-zinc-200 whitespace-pre-wrap break-words leading-snug ${clampDescription ? 'line-clamp-3' : ''}`}>
                    {descriptionPending
                        ? <span className="loading-blink text-slate-500 dark:text-zinc-400">{text}</span>
                        : <LinkedText text={text} />}
                </p>
                {descriptionNeedsMore(description) && (
                    <button
                        type="button"
                        onClick={() => setDescOpen(o => !o)}
                        aria-expanded={descOpen}
                        className="mt-1 text-xs font-black text-[#006AA7] dark:text-sky-400 hover:underline underline-offset-2"
                    >
                        {descOpen ? 'Visa mindre' : 'Läs mer'}
                    </button>
                )}
            </div>}

            {/* KNAPPRADEN: Öppna eventet (hette Karta till #442, Josef 9/12:
                "man kan ju inte gå till eventet ... då kan det vara karta i
                den knappen med stå något annat") bär samma ?event=-länk och
                seed som raden. Hitta hit bara när positionen är platsen och
                inte stadens mittpunkt (#306). Dela och Stäng till höger. */}
            <div className="mt-3 flex items-center gap-2">
                <Link href={e.href} onClick={onMapClick} title="Öppna eventet på kartan" className={pill}>
                    <MapIcon size={14} aria-hidden />
                    Öppna eventet
                </Link>
                <DirectionsLink target={e} name={e.place || e.title} className={pill}>
                    <Navigation size={14} aria-hidden />
                    Hitta hit
                </DirectionsLink>
                <span className="flex-1" />
                <button type="button" onClick={handleShare} aria-label="Dela eventet" title="Dela eventet" className={roundBtn}>
                    <Share2 size={15} />
                </button>
                <button type="button" onClick={onClose} aria-label="Stäng" title="Stäng" className={roundBtn}>
                    <X size={15} />
                </button>
            </div>

            {/* SVARSRADEN (7/10, omgjord samma kväll — Josef: "då ska den
                breda anmälknappen ha först intresserad, kommer, bjud in och
                anmäl i samma rad"): Intresserad · Kommer · Bjud med · ANMÄL,
                ALLT i en rad — ersätter både knappradens lilla pill och den
                breda CTA:n under texten. Samma svar, räknare och inbjudan som
                kartkortets footer (hooks/useEventRsvp): ömsesidigt
                uteslutande, inget konto krävs, inga emojis i knapparna
                (footer-beslutet). Hosted-anmälan (riktiga platser) är kvar
                som egen knapp längre ner. ALDRIG TVÅ RADER (25/10, Josef:
                "de ska aldrig vara på 2 rader. alltid på 1"): ingen
                flex-wrap - textknapparna krymper (truncate) innan något
                bryts, ANMÄL står kvar, som kartkortets RsvpRow. */}
            <div className="mt-3 flex flex-nowrap items-center gap-1.5 sm:gap-2">
                <button
                    type="button"
                    aria-pressed={rsvp.my === 'interested'}
                    onClick={() => void pressRsvp('interested')}
                    className={`min-w-0 shrink inline-flex items-center gap-1.5 rounded-full px-2.5 sm:px-3.5 py-2 text-[12px] sm:text-[13px] font-black border transition active:scale-95 ${
                        rsvp.my === 'interested'
                            ? 'bg-[#006AA7] text-white border-[#005590] shadow-md'
                            : 'bg-white dark:bg-zinc-800 text-slate-700 dark:text-zinc-200 border-slate-200 dark:border-zinc-700 hover:border-[#006AA7]/40'
                    }`}
                >
                    <span className="truncate">Intresserad</span>
                    {rsvp.interestedCount !== null && rsvp.interestedCount > 0 && (
                        <span className={`shrink-0 tabular-nums ${rsvp.my === 'interested' ? 'text-white/70' : 'text-slate-400'}`}>{rsvp.interestedCount}</span>
                    )}
                </button>
                <button
                    type="button"
                    aria-pressed={rsvp.my === 'going'}
                    onClick={() => void handleGoingPress()}
                    className={`min-w-0 shrink inline-flex items-center gap-1.5 rounded-full px-2.5 sm:px-3.5 py-2 text-[12px] sm:text-[13px] font-black border transition active:scale-95 ${
                        rsvp.my === 'going'
                            ? 'bg-[#006AA7] text-white border-[#005590] shadow-md'
                            : 'bg-white dark:bg-zinc-800 text-slate-700 dark:text-zinc-200 border-slate-200 dark:border-zinc-700 hover:border-[#006AA7]/40'
                    }`}
                >
                    <Check size={14} strokeWidth={3} aria-hidden className="shrink-0" />
                    <span className="truncate">Kommer</span>
                    {rsvp.goingCount !== null && rsvp.goingCount > 0 && (
                        <span className={`shrink-0 tabular-nums ${rsvp.my === 'going' ? 'text-white/70' : 'text-slate-400'}`}>{rsvp.goingCount}</span>
                    )}
                </button>
                <button
                    type="button"
                    onClick={() => void handleInvite()}
                    aria-label="Bjud med någon — dela eventet"
                    title="Bjud med någon"
                    className="shrink-0 inline-flex items-center gap-1.5 rounded-full px-2.5 sm:px-3.5 py-2 text-[12px] sm:text-[13px] font-black border transition active:scale-95 bg-white dark:bg-zinc-800 text-slate-700 dark:text-zinc-200 border-slate-200 dark:border-zinc-700 hover:border-[#006AA7]/40"
                >
                    <UserPlus size={14} strokeWidth={2.5} aria-hidden />
                    {/* Bara ikonen på mobil (som kartkortets footer): med
                        texten bröts raden i 375 px nu när ANMÄL också bor här. */}
                    <span className="hidden sm:inline">Bjud med</span>
                </button>
                {/* ANMÄL längst till höger, som listans svarsrad (#442). */}
                {outlink && <span className="flex-1" />}
                {outlink && (
                    <a
                        href={outlink}
                        target="_blank"
                        rel="noopener noreferrer"
                        // ANMÄL/BOKA sätter Kommer på köpet (ägarbeslut 7/11),
                        // som kartkortets rad: statistiken först, sedan svaret
                        // om det inte redan är Kommer (outlinkRsvpPress).
                        onClick={() => {
                            trackOutlink();
                            const press = outlinkRsvpPress(rsvp.my);
                            if (press) void pressRsvp(press);
                        }}
                        className={`group/anmal shrink-0 whitespace-nowrap pl-3 pr-2 sm:pl-3.5 sm:pr-2.5 py-1.5 rounded-full text-xs font-black uppercase tracking-wider sm:tracking-widest inline-flex items-center justify-center gap-1 shadow-md ring-1 ring-inset hover:shadow-lg active:scale-[0.97] transition-all ${ctaGradient}`}
                    >
                        {tm ? 'BOKA' : 'ANMÄL'}
                        <ArrowRight size={13} className="shrink-0 transition-transform group-hover/anmal:translate-x-0.5" />
                    </a>
                )}
            </div>
            {/* Provisionslänkar MÅSTE märkas "Annons" (marknadsföringslagen +
                Impact-villkoren, docs/affiliate.md) — märkningen följer med
                BOKA-knappen hit från den rivna breda CTA:n. */}
            {outlink && isAffiliateUrl(outlink) && (
                <p className="mt-1.5 text-[10px] font-semibold text-slate-400 dark:text-zinc-500">
                    {AFFILIATE_DISCLOSURE}
                </p>
            )}
            {/* BJUD MED-ERBJUDANDET (7/10 kväll, Josef: "om man klickar
                kommer så kan man välja att dela med folk ... eller bjuda in
                vänner"): dyker upp när man just tryckt Kommer — ett tryck
                delar inbjudningslänken (samma handleInvite). Försvinner om
                svaret ändras, vid ✕ eller efter delningen. */}
            {inviteNudge && rsvp.my === 'going' && (
                <div className="mt-2 flex items-center gap-2 rounded-xl border border-[#006AA7]/25 bg-sky-50 dark:bg-sky-950/30 px-3 py-2 animate-in fade-in slide-in-from-top-1 duration-200">
                    <p className="flex-1 min-w-0 text-xs font-bold text-slate-700 dark:text-zinc-200">
                        Kul att du kommer! Vill du bjuda med någon?
                    </p>
                    <button
                        type="button"
                        onClick={() => { setInviteNudge(false); void handleInvite(); }}
                        className="shrink-0 inline-flex items-center gap-1.5 rounded-full bg-[#006AA7] px-3 py-1.5 text-xs font-black text-white hover:bg-[#00598c] active:scale-95 transition"
                    >
                        <UserPlus size={13} strokeWidth={2.5} aria-hidden />
                        Bjud med
                    </button>
                    <button
                        type="button"
                        onClick={() => setInviteNudge(false)}
                        aria-label="Nej tack"
                        className="shrink-0 p-1 rounded-full text-slate-400 hover:text-slate-600 dark:hover:text-zinc-300 transition-colors"
                    >
                        <X size={14} aria-hidden />
                    </button>
                </div>
            )}

            {/* (Den BREDA ANMÄL-CTA:n som stod här är RIVEN 7/10 kväll —
                Josef: "då ska den breda anmälknappen ha först intresserad,
                kommer, bjud in och anmäl i samma rad". ANMÄL/BOKA bor nu i
                svarsraden ovanför beskrivningen, med Annons-märkningen.
                Lägg inte tillbaka den breda knappen.) */}

            {/* VADKUL-värdade event: anmälan sker HÄR på sidan (ingen extern
                länk) — knappen togglar din anmälan och listan visar vilka som
                kommer, som på kartkortet. */}
            {hosted && (
                <div className="mt-4 flex flex-col gap-3">
                    <button
                        type="button"
                        onClick={handleRsvpToggle}
                        disabled={rsvpBusy}
                        aria-pressed={isAttending}
                        className={`flex items-center justify-center gap-2.5 w-full py-3 rounded-full text-base font-black uppercase tracking-widest text-white shadow-lg ring-1 ring-inset ring-white/25 transition-all active:scale-[0.97] disabled:opacity-60 ${
                            isAttending
                                ? 'bg-gradient-to-r from-emerald-500 to-emerald-700 hover:from-emerald-400 hover:to-emerald-600 shadow-emerald-900/30'
                                : 'bg-gradient-to-r from-[#0077BC] to-[#005590] hover:from-[#0083CE] hover:to-[#00619F] shadow-sky-900/30'
                        }`}
                    >
                        {isAttending ? <Check size={20} /> : <Users size={20} />}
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
                                            <img src={a.photoURL} alt="" className="w-6 h-6 rounded-full object-cover" />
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

            {/* FLER FRÅN SAMMA ARRANGÖR (7/10, Josef: "precis som i event-
                korten på kartan"): sidledsrullande brickor med bild-fyrkant
                till vänster (emoji som reserv). Klick hoppar till det eventet
                i listan. Länken till arrangörssidan bor i värdnamnet överst.
                BILDEN KANT I KANT (#432, samma form som eventkortets rad,
                #428): brickan har ingen egen luft, bildkolumnen (w-16) går
                från brickans över- till underkant och ut i vänsterkanten,
                klippt av brickans rundning. Texten har luften i stället.
                isolate: WebKit släpper annars rundningens klippning medan
                active:scale animerar. */}
            {organizerRow && organizerRow.items.length > 0 && (
                <div className="mt-4">
                    <p className="mb-2 text-[10px] font-black uppercase tracking-widest text-slate-500 dark:text-zinc-400 truncate">
                        Fler från {organizerRow.name}
                    </p>
                    <HScrollRow className="-mx-4 px-4 gap-2">
                        {organizerRow.items.map(item => {
                            const img = usableImageUrl(item.coverImage);
                            return (
                                <button
                                    key={item.id}
                                    type="button"
                                    onClick={() => onPickOrganizerEvent?.(item)}
                                    className="relative isolate shrink-0 w-56 min-h-16 text-left rounded-xl border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 overflow-hidden flex items-stretch gap-2.5 hover:border-[#006AA7]/40 active:scale-[0.98] transition"
                                >
                                    <span
                                        aria-hidden
                                        className={`relative shrink-0 w-16 overflow-hidden flex items-center justify-center text-xl leading-none ${
                                            img ? 'bg-slate-200 dark:bg-zinc-700' : 'bg-slate-100 dark:bg-zinc-800'
                                        }`}
                                    >
                                        {img ? (
                                            // eslint-disable-next-line @next/next/no-img-element
                                            <img src={img} alt="" loading="lazy" className="absolute inset-0 w-full h-full object-cover" />
                                        ) : (
                                            <EventSymbol emoji={item.emoji} />
                                        )}
                                    </span>
                                    <span className="flex-1 min-w-0 self-center py-2 pr-2.5">
                                        <span className="block text-[10px] font-black uppercase tracking-wider text-slate-500 dark:text-zinc-400 truncate first-letter:uppercase">
                                            {item.dayLabel}{item.clock ? ` kl ${item.clock}` : ''}
                                        </span>
                                        <span className="block mt-0.5 text-xs font-bold text-slate-800 dark:text-zinc-100 leading-snug line-clamp-2">
                                            {item.title}
                                        </span>
                                    </span>
                                </button>
                            );
                        })}
                    </HScrollRow>
                </div>
            )}

            {/* Chatten — SAMMA panel (och samma trådar) som eventkortet på
                kartan: id:t är detsamma, så det man skriver här syns där.
                Externa event: inloggning räcker (panelens egen låsta rad).
                VADKUL-värdade event: låst rad tills man är ANMÄLD — klicket
                på raden ÄR anmälningsvägen (samma RSVP-toggle som knappen). */}
            <div className="mt-4">
                {chatVisible ? (
                    <EventChatPanel
                        eventId={e.id}
                        eventTitle={e.title}
                        // hosted = userCreated-spåret (samma tolkning som
                        // useEventRsvp ovan) — privata tråden går då på
                        // SERIENS dokument, som inbjudningslänken.
                        userCreated={hosted}
                        onRequireLogin={() => setAuthOpen('Logga in för att chatta')}
                    />
                ) : (
                    <button
                        type="button"
                        onClick={handleRsvpToggle}
                        disabled={rsvpBusy}
                        className="w-full flex items-center gap-2 rounded-xl border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-900/40 px-3 py-2.5 text-left hover:border-[#006AA7]/40 transition-colors disabled:opacity-60"
                    >
                        <MessageCircle size={14} className="text-[#006AA7] dark:text-sky-400 shrink-0" />
                        <span className="text-[10px] font-black uppercase tracking-widest text-slate-500 shrink-0">Chatt</span>
                        <span className="flex-1 min-w-0 truncate text-xs font-semibold text-[#006AA7] dark:text-sky-400">
                            Anmäl dig för att chatta med de andra
                        </span>
                        <Lock size={13} className="text-slate-400 shrink-0" aria-hidden />
                    </button>
                )}
            </div>

            {authOpen !== null && (
                <AuthModal open reason={authOpen} onClose={() => setAuthOpen(null)} />
            )}
        </div>
    );
}
