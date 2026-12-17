'use client';

/**
 * Köpsidan för skylten (#330, del av #232): en förening, ett företag eller ett
 * ställe tecknar en skylt med sin logga på kartan för 99 kr i månaden.
 *
 * Två vägar hit, båda med skylten i adressen (?id=&typ=&namn=&lat=&lng=):
 *   - skyltkortet på kartan ("Ditt ställe?") för restauranger och kaféer
 *     (kontraktets skyltKopHref, nyckeln = kaklens OSM-id)
 *   - platsvalet för en egen nål (#462, ?skyltnal på kartan, skyltNalKopHref):
 *     alla andra, typen verksamhet, ingen symbol över loggan
 * Utan skylt visar sidan knappen till platsvalet. Förhandsvisningen ritar
 * skylten precis som kartan gör (Josef 17/12: "jag har inte ens sett den
 * testskylten för att se om det blev bra"). Lägena:
 *   ledig      formuläret och Teckna-knappen
 *   egen       skylten är den inloggades: status och kundportalen
 *   upptagen   skylten är redan tecknad (av någon annan)
 *   klar       tillbaka från Stripe (?skylt_session=), köpet bekräftat
 * Köpet görs av functions (callablen `skylt`, services/skyltService), aldrig
 * på klientens ord. Samma mörka stil med guld som pitch-rutan på stadssidorna
 * (#434), med loggskylten som symbol.
 */
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from 'react';
import dynamic from 'next/dynamic';
import { Check, ExternalLink, ImageUp, Loader2, Mail, MapPin, Move } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import {
    lasSkyltTeckning, SKYLT_ADRESS_MAX, SKYLT_EGEN_TYP, SKYLT_NAL_PARAM, SKYLT_NAMN_MAX, SKYLT_PRIS_KR_MANAD,
    SKYLT_SAJT_MAX, SKYLT_SESSION_PARAM, SKYLT_TYPER, skyltNalFlyttHref, skyltNyckel, type SkyltTyp,
} from '@/utils/skyltKop';
import { ritaLoggskyltCanvas } from '@/components/v2/v2MapLoggskyltar';
import {
    bekraftaSkylt, hamtaSkyltStatus, loggaSkyltKop, oppnaSkyltPortal, skyltFeltext, tecknaSkylt,
    type SkyltStatus,
} from '@/services/skyltService';
import { PitchLoggskylt } from '../evenemang/PitchSymbols';

const AuthModal = dynamic(() => import('@/components/v2/AuthModal'), { ssr: false });

/** Samma botten och djup som pitch-rutan (CityCreatePitch). */
const SURFACE: CSSProperties = {
    backgroundImage: 'radial-gradient(120% 80% at 100% 0%, rgba(240,180,41,0.16), transparent 55%), linear-gradient(160deg, #0d2340 0%, #071629 55%, #040d1a 100%)',
};
const DEPTH = 'ring-1 ring-inset ring-[#f0b429]/25 shadow-[0_18px_40px_-18px_rgba(2,8,23,0.85),inset_0_1px_0_rgba(255,233,163,0.14)]';
const GOLD_TEXT = 'bg-gradient-to-r from-[#ffe9a3] via-[#f5c542] to-[#e0a21c] bg-clip-text text-transparent';
const GOLD_BUTTON = 'inline-flex items-center justify-center gap-2 rounded-full bg-gradient-to-br from-[#ffe9a3] via-[#f5c542] to-[#d99a12] px-6 py-3 text-sm font-black text-[#2b1a02] ring-1 ring-inset ring-[#fff3c4]/60 shadow-[0_10px_24px_-10px_rgba(240,180,41,0.8)] hover:brightness-105 transition disabled:opacity-60 disabled:cursor-wait';
const QUIET_BUTTON = 'inline-flex items-center justify-center gap-2 rounded-full bg-[#052846] px-5 py-2.5 text-sm font-black text-white hover:bg-[#083558] transition-colors disabled:opacity-60 disabled:cursor-wait';
const FIELD = 'mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:border-[#f0b429] focus:outline-none focus:ring-2 focus:ring-[#f0b429]/30';

const TYP_TEXT: Record<SkyltTyp, string> = { restaurang: 'Restaurang', kafe: 'Kafé', verksamhet: 'Din valda plats' };

const FORDELAR = [
    'En skylt med din logga på kartan, där du väljer. Den syns redan på avstånd, innan kartans andra skyltar tänds.',
    'Din egen bild, adress och hemsida när någon trycker på skylten.',
    'För föreningar, företag, arrangörer och ställen: syns där folk letar efter något att göra.',
    'Säg upp när du vill. Skylten syns perioden ut.',
];

/** Kartans platsval för en egen nål (#462). */
const NAL_HREF = `/?${SKYLT_NAL_PARAM}=1`;

/** Förstoringen i förhandsvisningen: kartans skylt är liten på en stor skärm. */
const FORHAND_SKALA = 2.25;

/**
 * Förhandsvisningen (#462): skylten ritad med kartans egen ritning
 * (ritaLoggskyltCanvas), på en ljus kartbotten. Namnet uppdateras medan man
 * skriver. Utan logga står namnet på tavlan, precis som på kartan tills
 * loggan är godkänd. "Prova med din logga" ritar en egen bildfil på tavlan
 * direkt i webbläsaren (Josef 17/12: "hur får vi loggan då? måste jag köpa
 * igen?"): filen skickas ingenstans, den riktiga loggan mejlas efter köpet.
 */
function Forhandsvisning({ typ, namn }: { typ: SkyltTyp; namn: string }) {
    const ruta = useRef<HTMLDivElement>(null);
    const visatNamn = namn.trim() || 'Ditt namn';
    const [logga, setLogga] = useState<HTMLImageElement | null>(null);
    const [ljus, setLjus] = useState(false);
    const [loggaFel, setLoggaFel] = useState<string | null>(null);
    useEffect(() => {
        const el = ruta.current;
        if (!el) return;
        const pr = Math.max(2, Math.ceil(window.devicePixelRatio || 1)) * FORHAND_SKALA;
        const cv = ritaLoggskyltCanvas({ typ, namn: visatNamn, ...(logga && ljus ? { loggaLjus: true as const } : {}) }, logga, pr);
        if (!cv) return;
        cv.style.width = `${cv.width / pr * FORHAND_SKALA}px`;
        cv.style.height = `${cv.height / pr * FORHAND_SKALA}px`;
        cv.setAttribute('aria-hidden', 'true');
        el.replaceChildren(cv);
    }, [typ, visatNamn, logga, ljus]);
    const valjLogga = (fil: File | undefined) => {
        setLoggaFel(null);
        if (!fil) return;
        if (!/^image\/(png|jpeg|webp)$/.test(fil.type)) {
            setLoggaFel('Välj en PNG, JPG eller WebP.');
            return;
        }
        const url = URL.createObjectURL(fil);
        const img = new Image();
        img.onload = () => { setLogga(img); URL.revokeObjectURL(url); };
        img.onerror = () => { setLoggaFel('Bilden gick inte att läsa.'); URL.revokeObjectURL(url); };
        img.src = url;
    };
    return (
        <figure className="mt-4">
            <div
                className="relative flex h-44 items-end justify-center overflow-hidden rounded-2xl border border-slate-200 dark:border-zinc-700 pb-6"
                style={{
                    backgroundColor: '#eef1ea',
                    backgroundImage: 'linear-gradient(90deg, transparent 47%, #ffffff 47%, #ffffff 53%, transparent 53%), linear-gradient(0deg, transparent 62%, #ffffff 62%, #ffffff 67%, transparent 67%), radial-gradient(60% 50% at 15% 20%, #d7e8cf 0 60%, transparent 61%)',
                }}
            >
                <div ref={ruta} role="img" aria-label={`Förhandsvisning av skylten: ${visatNamn}`} />
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1.5">
                <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-black text-[#006AA7] dark:text-sky-400 underline">
                    <ImageUp size={13} aria-hidden /> {logga ? 'Byt logga' : 'Prova med din logga'}
                    <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        className="sr-only"
                        onChange={e => { valjLogga(e.target.files?.[0]); e.target.value = ''; }}
                    />
                </label>
                {logga && (
                    <>
                        <label className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-600 dark:text-zinc-300">
                            <input type="checkbox" checked={ljus} onChange={e => setLjus(e.target.checked)} />
                            Vit logga (mörk botten)
                        </label>
                        <button type="button" onClick={() => { setLogga(null); setLjus(false); }} className="text-xs font-bold text-slate-500 dark:text-zinc-400 underline">
                            Visa namnet i stället
                        </button>
                    </>
                )}
            </div>
            {loggaFel && <p role="alert" className="mt-1 text-xs font-bold text-rose-700 dark:text-rose-400">{loggaFel}</p>}
            <figcaption className="mt-1.5 text-xs font-medium text-slate-500 dark:text-zinc-400">
                {logga
                    ? 'Så här ser skylten ut med din logga. Bilden stannar i din webbläsare: efter köpet mejlar du loggan, och vi lägger upp den när vi granskat den.'
                    : 'Så här ser skylten ut på kartan. Tills vi lagt upp din logga står namnet på tavlan.'}
            </figcaption>
        </figure>
    );
}

type Vy = 'utan-skylt' | 'laddar' | 'ledig' | 'egen' | 'upptagen' | 'bekraftar' | 'klar' | 'ej-klar' | 'konflikt' | 'logga-in';

const datum = (isoText?: string | null) => (isoText
    ? new Date(isoText).toLocaleDateString('sv-SE', { day: 'numeric', month: 'long', year: 'numeric' })
    : null);

function loggaMejl(namn: string, skyltId: string | null): string {
    const ämne = `Logga till skylten: ${namn}`;
    const text = `Hej!\n\nHär är loggan (och gärna en bild) till vår skylt.\n\n(skylt ${skyltId ?? 'okänd'})\n`;
    return `mailto:hej@vadkul.se?subject=${encodeURIComponent(ämne)}&body=${encodeURIComponent(text)}`;
}

function Kort({ children }: { children: ReactNode }) {
    return <section className="mt-4 rounded-3xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 px-5 py-6 shadow-sm">{children}</section>;
}

const ingenPrenumeration = () => () => {};

/**
 * Sidan är statisk: servern känner inte adressens parametrar. Innehållet
 * monteras därför först efter hydreringen (serverns ögonblicksbild är null),
 * annars skulle klientens första rendering inte matcha serverns HTML.
 */
export default function SkyltSida() {
    const search = useSyncExternalStore(ingenPrenumeration, () => window.location.search, () => null);
    if (search === null) {
        return (
            <div className="max-w-2xl mx-auto px-5 pt-6 pb-14">
                <Erbjudandet rubrikNamn={null} typ={null} />
            </div>
        );
    }
    return <SkyltInnehall search={search} />;
}

function Erbjudandet({ rubrikNamn, typ }: { rubrikNamn: string | null; typ: SkyltTyp | null }) {
    return (
        <section style={SURFACE} className={`rounded-3xl px-5 py-6 sm:px-7 sm:py-7 text-white ${DEPTH}`}>
            <div className="flex items-start gap-4">
                <PitchLoggskylt size={64} className="shrink-0 mt-1" />
                <div className="min-w-0">
                    <p className={`text-[11px] font-black uppercase tracking-[0.14em] ${GOLD_TEXT}`}>För föreningar, företag och ställen</p>
                    <h1 className="mt-1 text-2xl sm:text-3xl font-black tracking-tight">
                        {rubrikNamn ? <>{rubrikNamn} <span className={GOLD_TEXT}>på kartan</span></> : <>Din skylt <span className={GOLD_TEXT}>på kartan</span></>}
                    </h1>
                    {typ && (
                        <p className="mt-1 inline-flex items-center gap-1.5 text-xs font-bold text-sky-100/70">
                            <MapPin size={13} aria-hidden /> {TYP_TEXT[typ]}
                        </p>
                    )}
                </div>
            </div>
            <ul className="mt-5 flex flex-col gap-2.5">
                {FORDELAR.map(text => (
                    <li key={text} className="flex gap-2.5 text-sm font-medium leading-snug text-sky-50/85">
                        <span aria-hidden className="shrink-0 mt-0.5 w-5 h-5 rounded-full bg-gradient-to-br from-[#ffe9a3] to-[#f0b429] flex items-center justify-center text-[#3d2604]">
                            <Check size={12} strokeWidth={3.5} />
                        </span>
                        {text}
                    </li>
                ))}
            </ul>
            <p className="mt-5 flex items-baseline gap-2">
                <span className={`text-3xl font-black ${GOLD_TEXT}`}>{SKYLT_PRIS_KR_MANAD} kr</span>
                <span className="text-sm font-bold text-sky-100/70">i månaden</span>
            </p>
            <p className="mt-1 text-[11px] font-medium text-sky-100/55">
                Skylten märks som annons på kartan.
            </p>
        </section>
    );
}

function SkyltInnehall({ search }: { search: string }) {
    const { user, loading } = useAuth();

    // Adressen läses EN gång (useState): Stripes retur tas bort ur adressen
    // efter bekräftelsen, och den ändringen ska inte läsas om.
    const [params] = useState(() => new URLSearchParams(search));
    const skyltId = useMemo(() => skyltNyckel(params.get('id')), [params]);
    const typ = useMemo(() => SKYLT_TYPER.find(t => t === params.get('typ')) ?? null, [params]);
    const lat = Number(params.get('lat'));
    const lng = Number(params.get('lng'));
    const harPlats = Number.isFinite(lat) && Number.isFinite(lng) && params.get('lat') !== null && params.get('lng') !== null;
    const sessionId = params.get(SKYLT_SESSION_PARAM);
    const giltig = !!(skyltId && typ && harPlats);

    // Läget härleds: effekterna sätter bara svaren från functions (i sina
    // återanrop), aldrig läget direkt.
    const [bekraftelse, setBekraftelse] = useState<Vy | null>(null);
    // Statussvaret gäller en viss skylt för ett visst konto: loggar någon in
    // frågas det om, och ett svar för utloggad räknas inte för inloggad.
    const statusNyckel = `${skyltId}|${user?.uid ?? ''}`;
    const [statusSvar, setStatusSvar] = useState<{ nyckel: string; vy: Vy; status: SkyltStatus | null } | null>(null);
    const [klarNamn, setKlarNamn] = useState<string | null>(null);
    const [namn, setNamn] = useState(() => params.get('namn') ?? '');
    const [adress, setAdress] = useState('');
    const [sajt, setSajt] = useState('');
    const [upptagen, setUpptagen] = useState(false);
    const [fel, setFel] = useState<string | null>(null);
    const [authOpen, setAuthOpen] = useState(false);
    const bekraftad = useRef(false);

    const aktuelltStatus = statusSvar?.nyckel === statusNyckel ? statusSvar : null;
    const status = aktuelltStatus?.status ?? null;
    const vy: Vy = sessionId
        ? bekraftelse ?? (!loading && !user ? 'logga-in' : 'bekraftar')
        : !giltig ? 'utan-skylt'
        : aktuelltStatus?.vy ?? 'laddar';

    const kartHref = harPlats ? `/?plats=${lat.toFixed(6)},${lng.toFixed(6)},17` : '/';
    const egenNal = typ === SKYLT_EGEN_TYP;
    // Flytta nålen: tillbaka till platsvalet över punkten, med nyckeln och
    // namnet som man skrivit (#462).
    const flyttHref = egenNal && harPlats && skyltId
        ? skyltNalFlyttHref({ lat, lng, skyltId, namn: namn.trim() || null })
        : null;

    // Returen från Stripe: bekräfta köpet hos functions (kräver kontot som betalade).
    useEffect(() => {
        if (!sessionId || loading || !user || bekraftad.current) return;
        bekraftad.current = true;
        bekraftaSkylt(sessionId).then(b => {
            setKlarNamn(b.namn ?? null);
            if (b.status === 'aktiv' || b.status === 'inaktiv') {
                setBekraftelse('klar');
                if (b.status === 'aktiv') loggaSkyltKop(sessionId, b);
            } else {
                setBekraftelse(b.status);
            }
            // Ta bort sessionen ur adressen: en omladdning ska inte bekräfta igen.
            const url = new URL(window.location.href);
            url.searchParams.delete(SKYLT_SESSION_PARAM);
            window.history.replaceState(null, '', url.toString());
        }, err => {
            bekraftad.current = false;
            setFel(skyltFeltext(err));
            setBekraftelse('ej-klar');
        });
    }, [sessionId, loading, user]);

    // Vem har skylten? Frågas om när någon loggar in (då kan den bli ens egen).
    useEffect(() => {
        if (sessionId || !giltig || !skyltId || loading) return;
        let aktuell = true;
        const nyckel = statusNyckel;
        hamtaSkyltStatus(skyltId).then(s => {
            if (!aktuell) return;
            setStatusSvar({ nyckel, status: s, vy: s.aktiv ? (s.minEgen ? 'egen' : 'upptagen') : 'ledig' });
        }, err => {
            // Går statusen inte att få (t.ex. nätet) visas formuläret ändå;
            // köpet kontrollerar samma sak på servern.
            if (!aktuell) return;
            console.warn('[skylt] Kunde inte hämta status:', err);
            setStatusSvar({ nyckel, status: null, vy: 'ledig' });
        });
        return () => { aktuell = false; };
    }, [sessionId, giltig, skyltId, loading, statusNyckel]);

    const teckna = useCallback(async () => {
        setFel(null);
        const svar = lasSkyltTeckning({ skyltId, typ, namn, lat, lng, adress, sajt });
        if (!svar.ok) {
            setFel(svar.fel);
            return;
        }
        // Utloggad: logga in först, sedan trycker man Teckna igen (texten
        // under knappen säger det).
        if (!user) {
            setAuthOpen(true);
            return;
        }
        setUpptagen(true);
        try {
            await tecknaSkylt(svar.teckning);
            // Webbläsaren är på väg till Stripe: knappen står kvar i laddläge.
        } catch (err) {
            setFel(skyltFeltext(err));
            setUpptagen(false);
        }
    }, [skyltId, typ, namn, lat, lng, adress, sajt, user]);

    const portal = useCallback(async () => {
        if (!skyltId) return;
        setFel(null);
        setUpptagen(true);
        try {
            await oppnaSkyltPortal(skyltId);
        } catch (err) {
            setFel(skyltFeltext(err));
            setUpptagen(false);
        }
    }, [skyltId]);

    const rubrikNamn = (vy === 'klar' ? klarNamn : null) ?? (status?.minEgen ? status.namn : null) ?? params.get('namn');

    return (
        <div className="max-w-2xl mx-auto px-5 pt-6 pb-14">
            {/* Erbjudandet: samma mörka ruta med guld som pitch-rutan. */}
            <Erbjudandet rubrikNamn={rubrikNamn ?? null} typ={typ} />

            {vy === 'utan-skylt' && (
                <Kort>
                    <h2 className="text-lg font-black text-slate-900 dark:text-white">Välj var skylten ska stå</h2>
                    <p className="mt-2 text-sm font-medium text-slate-600 dark:text-zinc-300">
                        Flytta kartan tills brickan står där du vill ha skylten, vid din lokal, ditt kontor eller där
                        ni brukar hålla till. Sedan ser du skylten innan du betalar.
                    </p>
                    <a href={NAL_HREF} className={`mt-5 ${GOLD_BUTTON}`}>
                        <MapPin size={16} strokeWidth={2.5} aria-hidden /> Sätt din skylt på kartan
                    </a>
                    <p className="mt-4 text-xs font-medium text-slate-500 dark:text-zinc-400">
                        Har du en restaurang eller ett kafé som redan står på kartan? Tryck på dess skylt och välj
                        &quot;Ditt ställe?&quot;, så hamnar loggan på just den. Frågor? Skriv till{' '}
                        <a href="mailto:hej@vadkul.se" className="font-bold text-[#006AA7] dark:text-sky-400 underline">hej@vadkul.se</a>.
                    </p>
                </Kort>
            )}

            {(vy === 'laddar' || vy === 'bekraftar') && (
                <Kort>
                    <p className="flex items-center gap-2 text-sm font-bold text-slate-600 dark:text-zinc-300">
                        <Loader2 size={16} className="animate-spin" aria-hidden />
                        {vy === 'bekraftar' ? 'Bekräftar betalningen...' : 'Hämtar skylten...'}
                    </p>
                </Kort>
            )}

            {vy === 'logga-in' && (
                <Kort>
                    <h2 className="text-lg font-black text-slate-900 dark:text-white">Logga in för att slutföra</h2>
                    <p className="mt-2 text-sm font-medium text-slate-600 dark:text-zinc-300">
                        Logga in med kontot du betalade med, så kopplar vi skylten till det.
                    </p>
                    <button type="button" onClick={() => setAuthOpen(true)} className={`mt-4 ${QUIET_BUTTON}`}>Logga in</button>
                </Kort>
            )}

            {vy === 'ledig' && (
                <Kort>
                    <h2 className="text-lg font-black text-slate-900 dark:text-white">Teckna skylten</h2>
                    {typ && <Forhandsvisning typ={typ} namn={namn} />}
                    <form
                        className="mt-4 flex flex-col gap-4"
                        onSubmit={e => { e.preventDefault(); void teckna(); }}
                    >
                        <label className="block text-xs font-black uppercase tracking-wider text-slate-500 dark:text-zinc-400">
                            Namn på skylten
                            <input
                                className={FIELD}
                                value={namn}
                                onChange={e => setNamn(e.target.value)}
                                maxLength={SKYLT_NAMN_MAX}
                                required
                                autoComplete="organization"
                            />
                        </label>
                        <label className="block text-xs font-black uppercase tracking-wider text-slate-500 dark:text-zinc-400">
                            Adress <span className="normal-case tracking-normal font-medium">(valfri)</span>
                            <input
                                className={FIELD}
                                value={adress}
                                onChange={e => setAdress(e.target.value)}
                                maxLength={SKYLT_ADRESS_MAX}
                                placeholder="Storgatan 1, Växjö"
                                autoComplete="street-address"
                            />
                        </label>
                        <label className="block text-xs font-black uppercase tracking-wider text-slate-500 dark:text-zinc-400">
                            Hemsida <span className="normal-case tracking-normal font-medium">(valfri)</span>
                            <input
                                className={FIELD}
                                value={sajt}
                                onChange={e => setSajt(e.target.value)}
                                maxLength={SKYLT_SAJT_MAX}
                                placeholder="dinsida.se"
                                inputMode="url"
                                autoComplete="url"
                            />
                        </label>
                        {flyttHref ? (
                            <p className="text-xs font-medium text-slate-500 dark:text-zinc-400">
                                Skylten står på punkten du valde. Adressen visas bara i skyltens ruta, den flyttar inte skylten.{' '}
                                <a href={flyttHref} className="inline-flex items-center gap-1 font-bold text-[#006AA7] dark:text-sky-400 underline">
                                    <Move size={12} aria-hidden /> Flytta skylten
                                </a>
                            </p>
                        ) : (
                            <p className="text-xs font-medium text-slate-500 dark:text-zinc-400">
                                Skylten står där ditt ställe står på kartan.{' '}
                                <a href={kartHref} className="font-bold text-[#006AA7] dark:text-sky-400 underline">Se platsen</a>.
                                Står den fel? Skriv adressen så flyttar vi den.
                            </p>
                        )}
                        {fel && <p role="alert" className="text-sm font-bold text-rose-700 dark:text-rose-400">{fel}</p>}
                        <div>
                            <button type="submit" disabled={upptagen} className={GOLD_BUTTON}>
                                {upptagen && <Loader2 size={16} className="animate-spin" aria-hidden />}
                                Teckna för {SKYLT_PRIS_KR_MANAD} kr/månad
                            </button>
                            {!user && (
                                <p className="mt-2 text-xs font-medium text-slate-500 dark:text-zinc-400">Du loggar in eller skapar ett konto först, och trycker sedan på knappen igen.</p>
                            )}
                        </div>
                        <p className="text-[11px] leading-relaxed font-medium text-slate-400 dark:text-zinc-500">
                            Du betalar hos Stripe. Prenumerationen förnyas varje månad och du säger upp den när du vill.
                            Loggan skickar du efter köpet, och vi granskar den innan den syns på kartan.
                        </p>
                    </form>
                </Kort>
            )}

            {(vy === 'egen' || vy === 'klar') && (
                <Kort>
                    <h2 className="text-lg font-black text-slate-900 dark:text-white">
                        {vy === 'klar' ? 'Klart! Skylten är din.' : 'Skylten är din'}
                    </h2>
                    {vy === 'egen' && status && (
                        <p className="mt-2 text-sm font-medium text-slate-600 dark:text-zinc-300">
                            {status.avslutas
                                ? `Uppsagd. Skylten syns till och med ${datum(status.avslutas)}.`
                                : status.periodSlut ? `Aktiv. Nästa dragning ${datum(status.periodSlut)}.` : 'Aktiv.'}
                        </p>
                    )}
                    <div className="mt-4 rounded-2xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200/70 dark:border-amber-500/30 px-4 py-3">
                        <p className="text-sm font-black text-amber-900 dark:text-amber-200">Nästa steg: din logga</p>
                        <p className="mt-1 text-sm font-medium text-amber-900/80 dark:text-amber-100/80">
                            Skicka loggan (PNG, JPG eller WebP, gärna med genomskinlig botten) och gärna en bild på er eller lokalen. Vi granskar dem och hör av oss när skylten är uppe.
                        </p>
                        <a href={loggaMejl(rubrikNamn ?? namn, skyltId)} className="mt-2 inline-flex items-center gap-1.5 text-sm font-black text-amber-900 dark:text-amber-200 underline">
                            <Mail size={14} aria-hidden /> Mejla loggan till hej@vadkul.se
                        </a>
                    </div>
                    {fel && <p role="alert" className="mt-3 text-sm font-bold text-rose-700 dark:text-rose-400">{fel}</p>}
                    <div className="mt-5 flex flex-wrap items-center gap-3">
                        {skyltId && (
                            <button type="button" onClick={() => void portal()} disabled={upptagen} className={QUIET_BUTTON}>
                                {upptagen ? <Loader2 size={15} className="animate-spin" aria-hidden /> : <ExternalLink size={15} aria-hidden />}
                                Hantera prenumerationen
                            </button>
                        )}
                        <a href={kartHref} className="text-sm font-black text-[#006AA7] dark:text-sky-400 underline">Till kartan</a>
                    </div>
                </Kort>
            )}

            {vy === 'upptagen' && (
                <Kort>
                    <h2 className="text-lg font-black text-slate-900 dark:text-white">Det finns redan en skylt här</h2>
                    <p className="mt-2 text-sm font-medium text-slate-600 dark:text-zinc-300">
                        Någon har redan tecknat den här skylten. Är det ditt ställe, eller tecknade du den med ett annat konto?{' '}
                        <a href="mailto:hej@vadkul.se" className="font-bold text-[#006AA7] dark:text-sky-400 underline">Skriv till hej@vadkul.se</a>{' '}
                        så reder vi ut det.
                    </p>
                </Kort>
            )}

            {vy === 'ej-klar' && (
                <Kort>
                    <h2 className="text-lg font-black text-slate-900 dark:text-white">Betalningen är inte klar än</h2>
                    <p className="mt-2 text-sm font-medium text-slate-600 dark:text-zinc-300">
                        {fel ?? 'Stripe har inte bekräftat betalningen ännu.'} Ladda om sidan om en stund. Har du dragits pengar men ser ingen skylt?
                        Skriv till <a href="mailto:hej@vadkul.se" className="font-bold text-[#006AA7] dark:text-sky-400 underline">hej@vadkul.se</a>.
                    </p>
                </Kort>
            )}

            {vy === 'konflikt' && (
                <Kort>
                    <h2 className="text-lg font-black text-slate-900 dark:text-white">Någon hann före</h2>
                    <p className="mt-2 text-sm font-medium text-slate-600 dark:text-zinc-300">
                        Ett annat konto tecknade samma skylt precis innan dig. Vi har sett det och hör av oss om
                        återbetalningen. Du kan också skriva till{' '}
                        <a href="mailto:hej@vadkul.se" className="font-bold text-[#006AA7] dark:text-sky-400 underline">hej@vadkul.se</a>.
                    </p>
                </Kort>
            )}

            {authOpen && (
                <AuthModal
                    open
                    reason={vy === 'logga-in' ? 'Logga in med kontot du betalade med' : 'Logga in för att teckna skylten'}
                    onClose={() => setAuthOpen(false)}
                />
            )}
        </div>
    );
}
