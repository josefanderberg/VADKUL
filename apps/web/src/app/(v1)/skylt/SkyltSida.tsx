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
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import dynamic from 'next/dynamic';
import { ExternalLink, ImageUp, Loader2, MapPin, Move } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import {
    lasSkyltNiva, lasSkyltTeckning, SKYLT_ADRESS_MAX, SKYLT_EGEN_TYP, SKYLT_NAL_PARAM, SKYLT_NAMN_MAX, SKYLT_NIVA_INFO,
    SKYLT_SAJT_MAX, SKYLT_SESSION_PARAM, SKYLT_TYPER, skyltNalFlyttHref, skyltNyckel, SKYLT_HANTERA_PARAM, skyltHanteraHref,
    type SkyltNiva, type SkyltTyp,
} from '@/utils/skyltKop';
import { HUS_KOP_PARAM, husKopHref } from '@vadkul/kontrakt';
import HusKop from './HusKop';
import MinaSkyltar, { type Flytt } from './MinSkylt';
import { ACCENT_BUTTON, BODY, datum, FIELD, Forhandsvisning, H2, Kort, LABEL, LINK, NivaVal, QUIET_BUTTON, SMALL } from './skyltDelar';
import {
    bekraftaSkylt, hamtaSkyltStatus, loggaSkyltKop, oppnaSkyltPortal, skyltFeltext, tecknaSkylt,
    type SkyltStatus,
} from '@/services/skyltService';

const AuthModal = dynamic(() => import('@/components/v2/AuthModal'), { ssr: false });


const TYP_TEXT: Record<SkyltTyp, string> = { restaurang: 'Restaurang', kafe: 'Kafé', verksamhet: 'Din valda plats' };

const STEG = ['Välj nivå och plats', 'Se skylten innan du betalar', 'Ladda upp loggan, vi granskar den'];

/** Kartans platsval för en egen nål (#462), med nivån (#465). */
const nalHref = (niva: SkyltNiva) => `/?${SKYLT_NAL_PARAM}=1${niva === 'gatan' ? '' : `&niva=${niva}`}`;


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

type Vy = 'utan-skylt' | 'laddar' | 'ledig' | 'egen' | 'upptagen' | 'bekraftar' | 'klar' | 'ej-klar' | 'konflikt' | 'logga-in';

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
    const p = new URLSearchParams(search);
    if (p.get(SKYLT_HANTERA_PARAM) === '1') return <HanteraSida search={search} />;
    if (p.get(HUS_KOP_PARAM) === '1') return <HusKop search={search} />;
    return <SkyltInnehall search={search} />;
}

/**
 * Min skylt (#466): /skylt?hantera=1, från profilen. Med ?id=&lat=&lng=
 * kommer man tillbaka från kartans platsval och får spara den nya platsen.
 */
function HanteraSida({ search }: { search: string }) {
    const [flytt] = useState<Flytt | null>(() => {
        const p = new URLSearchParams(search);
        const skyltId = skyltNyckel(p.get('id'));
        const lat = Number(p.get('lat'));
        const lng = Number(p.get('lng'));
        return skyltId && p.get('lat') !== null && p.get('lng') !== null && Number.isFinite(lat) && Number.isFinite(lng)
            ? { skyltId, lat, lng }
            : null;
    });
    const [authOpen, setAuthOpen] = useState(false);
    return (
        <div className="max-w-3xl mx-auto px-5 pt-8 pb-14">
            <p className="text-xs font-black uppercase tracking-[0.14em] text-[#a8730a] dark:text-amber-400">Din skylt på kartan</p>
            <h1 className="mt-1.5 text-2xl sm:text-[2rem] font-black leading-tight tracking-tight text-slate-900 dark:text-white">Min skylt</h1>
            <p className={`mt-2 max-w-xl ${BODY}`}>Ändra texten, byt bild eller nivå, flytta skylten eller säg upp den.</p>
            <MinaSkyltar flytt={flytt} onLoggaIn={() => setAuthOpen(true)} />
            {authOpen && <AuthModal open reason="Logga in med kontot du tecknade skylten med" onClose={() => setAuthOpen(false)} />}
        </div>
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
                    <p className={`mt-4 ${BODY}`}>
                        Har du något att sälja? <a href={husKopHref()} className={LINK}>Skaffa ett eget hus med erbjudanden, 100 kr för en månad</a>
                    </p>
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
                            Ladda upp loggan (PNG, JPG eller WebP) eller en bild som får fylla hela skylten. Vi granskar den innan den syns.
                        </p>
                        <a href={skyltHanteraHref()} className={`mt-3 ${ACCENT_BUTTON}`}>
                            <ImageUp size={16} aria-hidden /> Ladda upp loggan
                        </a>
                        <p className={`mt-2 ${SMALL}`}>Där ändrar du också texten, nivån och platsen. Du hittar dit från profilen, under Min skylt.</p>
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
