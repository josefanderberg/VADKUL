'use client';

/**
 * Köpsidan för skylten (#330, del av #232): en förening, ett företag eller ett
 * ställe tecknar en skylt med sin logga på kartan.
 *
 * NIVÅERNA (#465): Gatan, Stadsdelen och Hela staden, efter hur långt ut
 * skylten syns (kontraktets SKYLT_NIVA_INFO). Nivån väljs överst och följer
 * med i adressen (?niva=), till platsvalet på kartan och tillbaka från Stripe.
 *
 * Två vägar hit, båda med skylten i adressen (?id=&typ=&namn=&lat=&lng=):
 *   - skyltkortet på kartan ("Ditt ställe?") för restauranger och kaféer
 *     (kontraktets skyltKopHref, nyckeln = kaklens OSM-id)
 *   - platsvalet för en egen nål (#462, ?skyltnal på kartan, skyltNalKopHref):
 *     alla andra, typen verksamhet, ingen symbol över loggan. Husskyltarna
 *     ("Vill du synas här?") leder hit samma väg, med nivån.
 * Utan skylt visar sidan knappen till platsvalet. Förhandsvisningen ritar
 * skylten precis som kartan gör. Lägena:
 *   ledig      formuläret och Teckna-knappen
 *   egen       skylten är den inloggades: status och kundportalen
 *   upptagen   skylten är redan tecknad (av någon annan)
 *   klar       tillbaka från Stripe (?skylt_session=), köpet bekräftat
 * Köpet görs av functions (callablen `skylt`, services/skyltService), aldrig
 * på klientens ord.
 *
 * UTSEENDET (Josef 21/12: "för stora kontraster och inte enhetligt ... sälj
 * in det kort och snyggt"): ljus sida, en enda accentfärg (skyltens guld),
 * samma kort överallt och korta texter.
 */
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import dynamic from 'next/dynamic';
import { ExternalLink, ImageUp, Loader2, Mail, MapPin, Move } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import {
    lasSkyltNiva, lasSkyltTeckning, SKYLT_ADRESS_MAX, SKYLT_EGEN_TYP, SKYLT_NAL_PARAM, SKYLT_NAMN_MAX, SKYLT_NIVA_INFO,
    SKYLT_NIVAER, SKYLT_SAJT_MAX, SKYLT_SESSION_PARAM, SKYLT_TYPER, skyltNalFlyttHref, skyltNyckel,
    type SkyltNiva, type SkyltTyp,
} from '@/utils/skyltKop';
import { ritaLoggskyltCanvas } from '@/components/v2/v2MapLoggskyltar';
import {
    bekraftaSkylt, hamtaSkyltStatus, loggaSkyltKop, oppnaSkyltPortal, skyltFeltext, tecknaSkylt,
    type SkyltStatus,
} from '@/services/skyltService';

const AuthModal = dynamic(() => import('@/components/v2/AuthModal'), { ssr: false });

// En accentfärg (skyltens guld) och samma kort överallt.
const ACCENT_BUTTON = 'inline-flex items-center justify-center gap-2 rounded-full bg-[#c98a0c] px-6 py-3 text-sm font-black text-white shadow-sm hover:bg-[#b57b08] transition-colors disabled:opacity-60 disabled:cursor-wait';
const QUIET_BUTTON = 'inline-flex items-center justify-center gap-2 rounded-full bg-slate-100 dark:bg-zinc-800 px-5 py-2.5 text-sm font-black text-slate-800 dark:text-zinc-100 hover:bg-slate-200 dark:hover:bg-zinc-700 transition-colors disabled:opacity-60 disabled:cursor-wait';
const LINK = 'font-bold text-[#a8730a] dark:text-amber-400 underline underline-offset-2';
const FIELD = 'mt-1 w-full rounded-xl border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-3 py-2.5 text-sm font-medium text-slate-900 dark:text-white placeholder:text-slate-400 focus:border-[#c98a0c] focus:outline-none focus:ring-2 focus:ring-[#c98a0c]/25';
const LABEL = 'block text-xs font-bold text-slate-600 dark:text-zinc-300';
const H2 = 'text-lg font-black tracking-tight text-slate-900 dark:text-white';
const BODY = 'text-sm font-medium leading-relaxed text-slate-600 dark:text-zinc-300';
const SMALL = 'text-xs font-medium leading-relaxed text-slate-500 dark:text-zinc-400';

const TYP_TEXT: Record<SkyltTyp, string> = { restaurang: 'Restaurang', kafe: 'Kafé', verksamhet: 'Din valda plats' };

const STEG = ['Välj nivå och plats', 'Se skylten innan du betalar', 'Mejla loggan, vi lägger upp den'];

/** Kartans platsval för en egen nål (#462), med nivån (#465). */
const nalHref = (niva: SkyltNiva) => `/?${SKYLT_NAL_PARAM}=1${niva === 'gatan' ? '' : `&niva=${niva}`}`;

/** Ringarna i nivåkortet: hur långt ut skylten syns. */
function Rackvidd({ niva, vald }: { niva: SkyltNiva; vald: boolean }) {
    const steg = SKYLT_NIVAER.indexOf(niva) + 1;
    return (
        <svg width="44" height="44" viewBox="0 0 44 44" aria-hidden className="shrink-0">
            {[20, 14, 8].map((r, i) => {
                const fylld = 3 - i <= steg;
                return (
                    <circle
                        key={r} cx="22" cy="22" r={r}
                        fill={fylld ? (vald ? '#c98a0c' : '#e9c46a') : 'transparent'}
                        fillOpacity={fylld ? 0.22 + i * 0.26 : 0}
                        stroke={fylld ? '#c98a0c' : '#cbd5e1'}
                        strokeOpacity={fylld ? 0.7 : 1}
                        strokeWidth="1.25"
                        strokeDasharray={fylld ? undefined : '2 2'}
                    />
                );
            })}
            <circle cx="22" cy="22" r="2.5" fill="#12384f" />
        </svg>
    );
}

/** De tre nivåerna som valbara kort (#465). */
function NivaVal({ valt, onVal }: { valt: SkyltNiva | null; onVal?: (n: SkyltNiva) => void }) {
    return (
        <div role="radiogroup" aria-label="Välj nivå" className="grid gap-2.5 sm:grid-cols-3">
            {SKYLT_NIVAER.map(n => {
                const info = SKYLT_NIVA_INFO[n];
                const vald = valt === n;
                return (
                    <button
                        key={n}
                        type="button"
                        role="radio"
                        aria-checked={vald}
                        disabled={!onVal}
                        onClick={() => onVal?.(n)}
                        className={`flex sm:flex-col items-center sm:items-start gap-3 rounded-2xl px-4 py-3.5 text-left transition ${vald
                            ? 'bg-amber-50 dark:bg-amber-500/10 ring-2 ring-[#c98a0c]'
                            : 'bg-white dark:bg-zinc-900 ring-1 ring-slate-200 dark:ring-zinc-800 hover:ring-slate-300 dark:hover:ring-zinc-600'} disabled:cursor-default`}
                    >
                        <Rackvidd niva={n} vald={vald} />
                        <span className="min-w-0">
                            <span className="flex items-baseline gap-2">
                                <span className="text-sm font-black text-slate-900 dark:text-white">{info.namn}</span>
                                <span className="text-sm font-black text-[#a8730a] dark:text-amber-400">{info.prisKr} kr<span className="text-xs font-bold text-slate-500 dark:text-zinc-400">/mån</span></span>
                            </span>
                            <span className="mt-0.5 block text-xs font-medium leading-snug text-slate-500 dark:text-zinc-400">{info.syns}</span>
                        </span>
                    </button>
                );
            })}
        </div>
    );
}

/** Rubriken och nivåerna: sidans säljdel. */
function Erbjudandet({ rubrikNamn, typ, niva, onNiva }: {
    rubrikNamn: string | null; typ: SkyltTyp | null; niva: SkyltNiva | null; onNiva?: (n: SkyltNiva) => void;
}) {
    return (
        <section>
            <p className="text-xs font-black uppercase tracking-[0.14em] text-[#a8730a] dark:text-amber-400">Annonsera på kartan</p>
            <h1 className="mt-1.5 text-2xl sm:text-[2rem] font-black leading-tight tracking-tight text-slate-900 dark:text-white">
                {rubrikNamn ? `${rubrikNamn} på kartan` : 'Syns där folk letar efter något att göra'}
            </h1>
            <p className={`mt-2 max-w-xl ${BODY}`}>
                En skylt med din logga på vadkul.se. För föreningar, företag, arrangörer och ställen. Välj hur långt ut den syns.
            </p>
            {typ && (
                <p className="mt-2 inline-flex items-center gap-1.5 text-xs font-bold text-slate-500 dark:text-zinc-400">
                    <MapPin size={13} aria-hidden /> {TYP_TEXT[typ]}
                </p>
            )}
            <div className="mt-5">
                <NivaVal valt={niva} onVal={onNiva} />
            </div>
            <ol className="mt-4 flex flex-col sm:flex-row gap-x-5 gap-y-1.5">
                {STEG.map((text, i) => (
                    <li key={text} className="flex items-center gap-2 text-xs font-bold text-slate-600 dark:text-zinc-300">
                        <span aria-hidden className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-slate-100 dark:bg-zinc-800 text-[11px] font-black text-slate-700 dark:text-zinc-200">{i + 1}</span>
                        {text}
                    </li>
                ))}
            </ol>
            <p className={`mt-3 ${SMALL}`}>Säg upp när du vill. Skylten märks som annons.</p>
        </section>
    );
}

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
    const [fyll, setFyll] = useState(false);
    const ruta = useRef<HTMLDivElement>(null);
    const visatNamn = namn.trim() || 'Ditt namn';
    const [logga, setLogga] = useState<HTMLImageElement | null>(null);
    const [ljus, setLjus] = useState(false);
    const [loggaFel, setLoggaFel] = useState<string | null>(null);
    useEffect(() => {
        const el = ruta.current;
        if (!el) return;
        const pr = Math.max(2, Math.ceil(window.devicePixelRatio || 1)) * FORHAND_SKALA;
        const cv = ritaLoggskyltCanvas({
            typ, namn: visatNamn,
            ...(logga && ljus ? { loggaLjus: true as const } : {}),
            ...(logga && fyll ? { loggaFyll: true as const } : {}),
        }, logga, pr);
        if (!cv) return;
        cv.style.width = `${cv.width / pr * FORHAND_SKALA}px`;
        cv.style.height = `${cv.height / pr * FORHAND_SKALA}px`;
        cv.setAttribute('aria-hidden', 'true');
        el.replaceChildren(cv);
    }, [typ, visatNamn, logga, ljus, fyll]);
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
                className="relative flex h-44 items-end justify-center overflow-hidden rounded-2xl ring-1 ring-slate-200 dark:ring-zinc-700 pb-6"
                style={{
                    backgroundColor: '#eef1ea',
                    backgroundImage: 'linear-gradient(90deg, transparent 47%, #ffffff 47%, #ffffff 53%, transparent 53%), linear-gradient(0deg, transparent 62%, #ffffff 62%, #ffffff 67%, transparent 67%), radial-gradient(60% 50% at 15% 20%, #d7e8cf 0 60%, transparent 61%)',
                }}
            >
                <div ref={ruta} role="img" aria-label={`Förhandsvisning av skylten: ${visatNamn}`} />
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1.5">
                <label className={`inline-flex cursor-pointer items-center gap-1.5 text-xs ${LINK}`}>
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
                            <input type="checkbox" checked={fyll} onChange={e => setFyll(e.target.checked)} className="accent-[#c98a0c]" />
                            Fyll hela skylten
                        </label>
                        <label className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-600 dark:text-zinc-300">
                            <input type="checkbox" checked={ljus} onChange={e => setLjus(e.target.checked)} className="accent-[#c98a0c]" />
                            Vit logga (mörk botten)
                        </label>
                        <button type="button" onClick={() => { setLogga(null); setLjus(false); setFyll(false); }} className="text-xs font-bold text-slate-500 dark:text-zinc-400 underline">
                            Visa namnet i stället
                        </button>
                    </>
                )}
            </div>
            {loggaFel && <p role="alert" className="mt-1 text-xs font-bold text-rose-700 dark:text-rose-400">{loggaFel}</p>}
            <figcaption className="mt-1.5 text-xs font-medium text-slate-500 dark:text-zinc-400">
                {logga
                    ? 'Så här blir skylten. Bilden stannar i din webbläsare: efter köpet mejlar du den, och vi lägger upp den när vi granskat den.'
                    : 'Så här ser skylten ut på kartan. Tills din logga är uppe står namnet på skylten.'}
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
    return <section className="mt-6 rounded-3xl bg-white dark:bg-zinc-900 ring-1 ring-slate-200 dark:ring-zinc-800 px-5 py-6 sm:px-6">{children}</section>;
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
            <div className="max-w-3xl mx-auto px-5 pt-8 pb-14">
                <Erbjudandet rubrikNamn={null} typ={null} niva={null} />
            </div>
        );
    }
    return <SkyltInnehall search={search} />;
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
    const [niva, setNiva] = useState<SkyltNiva>(() => lasSkyltNiva(params.get('niva')));
    // Nivån står i adressen, så att Stripes Avbryt och platsvalet tar med den.
    const valjNiva = useCallback((n: SkyltNiva) => {
        setNiva(n);
        const url = new URL(window.location.href);
        if (n === 'gatan') url.searchParams.delete('niva');
        else url.searchParams.set('niva', n);
        window.history.replaceState(null, '', url.toString());
    }, []);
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

    const köper = vy === 'utan-skylt' || vy === 'ledig' || vy === 'laddar';
    const kartHref = harPlats ? `/?plats=${lat.toFixed(6)},${lng.toFixed(6)},17` : '/';
    const egenNal = typ === SKYLT_EGEN_TYP;
    // Flytta nålen: tillbaka till platsvalet över punkten, med nyckeln och
    // namnet som man skrivit (#462).
    const flyttHref = egenNal && harPlats && skyltId
        ? skyltNalFlyttHref({ lat, lng, skyltId, namn: namn.trim() || null, niva })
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
        const svar = lasSkyltTeckning({ skyltId, typ, namn, lat, lng, adress, sajt, niva });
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
    }, [skyltId, typ, namn, lat, lng, adress, sajt, niva, user]);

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
        <div className="max-w-3xl mx-auto px-5 pt-8 pb-14">
            {/* Nivåerna går att välja bara medan skylten köps. */}
            <Erbjudandet
                rubrikNamn={rubrikNamn ?? null}
                typ={typ}
                niva={köper ? niva : (status?.minEgen ? status.niva ?? null : null)}
                onNiva={köper ? valjNiva : undefined}
            />

            {vy === 'utan-skylt' && (
                <Kort>
                    <h2 className={H2}>Välj var skylten ska stå</h2>
                    <p className={`mt-1.5 ${BODY}`}>
                        Flytta kartan till din lokal, ditt kontor eller där ni brukar synas. Sedan ser du skylten innan du betalar.
                    </p>
                    <a href={nalHref(niva)} className={`mt-5 ${ACCENT_BUTTON}`}>
                        <MapPin size={16} strokeWidth={2.5} aria-hidden /> Sätt din skylt på kartan
                    </a>
                    <p className={`mt-4 ${SMALL}`}>
                        Har du en restaurang eller ett kafé på kartan? Tryck på dess skylt och välj &quot;Ditt ställe?&quot;.
                        Frågor? <a href="mailto:hej@vadkul.se" className={LINK}>hej@vadkul.se</a>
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
                    <h2 className={H2}>Logga in för att slutföra</h2>
                    <p className={`mt-1.5 ${BODY}`}>
                        Logga in med kontot du betalade med, så kopplar vi skylten till det.
                    </p>
                    <button type="button" onClick={() => setAuthOpen(true)} className={`mt-4 ${QUIET_BUTTON}`}>Logga in</button>
                </Kort>
            )}

            {vy === 'ledig' && (
                <Kort>
                    <h2 className={H2}>Så blir din skylt</h2>
                    {typ && <Forhandsvisning typ={typ} namn={namn} />}
                    <form
                        className="mt-4 flex flex-col gap-4"
                        onSubmit={e => { e.preventDefault(); void teckna(); }}
                    >
                        <label className={LABEL}>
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
                        <label className={LABEL}>
                            Adress <span className="font-medium text-slate-400 dark:text-zinc-500">(valfri)</span>
                            <input
                                className={FIELD}
                                value={adress}
                                onChange={e => setAdress(e.target.value)}
                                maxLength={SKYLT_ADRESS_MAX}
                                placeholder="Storgatan 1, Växjö"
                                autoComplete="street-address"
                            />
                        </label>
                        <label className={LABEL}>
                            Hemsida <span className="font-medium text-slate-400 dark:text-zinc-500">(valfri)</span>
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
                            <p className={SMALL}>
                                Skylten står på punkten du valde. Adressen visas bara i skyltens ruta, den flyttar inte skylten.{' '}
                                <a href={flyttHref} className={`inline-flex items-center gap-1 ${LINK}`}>
                                    <Move size={12} aria-hidden /> Flytta skylten
                                </a>
                            </p>
                        ) : (
                            <p className={SMALL}>
                                Skylten står där ditt ställe står på kartan.{' '}
                                <a href={kartHref} className={LINK}>Se platsen</a>.
                                Står den fel? Skriv adressen så flyttar vi den.
                            </p>
                        )}
                        {fel && <p role="alert" className="text-sm font-bold text-rose-700 dark:text-rose-400">{fel}</p>}
                        <div>
                            <button type="submit" disabled={upptagen} className={ACCENT_BUTTON}>
                                {upptagen && <Loader2 size={16} className="animate-spin" aria-hidden />}
                                Teckna {SKYLT_NIVA_INFO[niva].namn} för {SKYLT_NIVA_INFO[niva].prisKr} kr/mån
                            </button>
                            {!user && (
                                <p className={`mt-2 ${SMALL}`}>Du loggar in eller skapar ett konto först, och trycker sedan på knappen igen.</p>
                            )}
                        </div>
                        <p className={SMALL}>
                            Du betalar hos Stripe. Prenumerationen förnyas varje månad och du säger upp den när du vill.
                        </p>
                    </form>
                </Kort>
            )}

            {(vy === 'egen' || vy === 'klar') && (
                <Kort>
                    <h2 className={H2}>
                        {vy === 'klar' ? 'Klart! Skylten är din.' : 'Skylten är din'}
                    </h2>
                    {vy === 'egen' && status && (
                        <p className={`mt-1.5 ${BODY}`}>
                            {status.niva ? `${SKYLT_NIVA_INFO[status.niva].namn}. ` : ''}
                            {status.avslutas
                                ? `Uppsagd. Skylten syns till och med ${datum(status.avslutas)}.`
                                : status.periodSlut ? `Aktiv. Nästa dragning ${datum(status.periodSlut)}.` : 'Aktiv.'}
                        </p>
                    )}
                    <div className="mt-4 rounded-2xl bg-amber-50 dark:bg-amber-500/10 px-4 py-3.5">
                        <p className="text-sm font-black text-slate-900 dark:text-white">Nästa steg: din logga</p>
                        <p className={`mt-1 ${BODY}`}>
                            Skicka loggan (PNG, JPG eller WebP) eller en bild som får fylla hela skylten. Vi granskar den och hör av oss när den är uppe.
                        </p>
                        <a href={loggaMejl(rubrikNamn ?? namn, skyltId)} className={`mt-2 inline-flex items-center gap-1.5 text-sm ${LINK}`}>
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
                        <a href={kartHref} className={`text-sm ${LINK}`}>Till kartan</a>
                    </div>
                </Kort>
            )}

            {vy === 'upptagen' && (
                <Kort>
                    <h2 className={H2}>Det finns redan en skylt här</h2>
                    <p className={`mt-1.5 ${BODY}`}>
                        Någon har redan tecknat den här skylten. Är det ditt ställe, eller tecknade du den med ett annat konto?{' '}
                        <a href="mailto:hej@vadkul.se" className={LINK}>Skriv till hej@vadkul.se</a>{' '}
                        så reder vi ut det.
                    </p>
                </Kort>
            )}

            {vy === 'ej-klar' && (
                <Kort>
                    <h2 className={H2}>Betalningen är inte klar än</h2>
                    <p className={`mt-1.5 ${BODY}`}>
                        {fel ?? 'Stripe har inte bekräftat betalningen ännu.'} Ladda om sidan om en stund. Har du dragits pengar men ser ingen skylt?
                        Skriv till <a href="mailto:hej@vadkul.se" className={LINK}>hej@vadkul.se</a>.
                    </p>
                </Kort>
            )}

            {vy === 'konflikt' && (
                <Kort>
                    <h2 className={H2}>Någon hann före</h2>
                    <p className={`mt-1.5 ${BODY}`}>
                        Ett annat konto tecknade samma skylt precis innan dig. Vi har sett det och hör av oss om
                        återbetalningen. Du kan också skriva till{' '}
                        <a href="mailto:hej@vadkul.se" className={LINK}>hej@vadkul.se</a>.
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
