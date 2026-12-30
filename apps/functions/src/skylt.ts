/**
 * Prenumerationen på matskylten (#330, del av #232): en restaurang eller ett
 * kafé betalar 99 kr i månaden för en större skylt med sin logga på kartan.
 * Josef 1/12 2026: "vi behöver att folk betalar lite, för vi får för lite
 * intäkter ... så kanske man kan prenumerera på den skylten."
 *
 * EN callable, `skylt`, med fyra handlingar (data.handling), så att bara en ny
 * funktion behöver anropsrättigheten (invoker) vid deployen:
 *   - 'teckna'   skapar Stripe Checkout i prenumerationsläge och svarar { url }
 *   - 'bekrafta' när stället kommer tillbaka (?skylt_session=cs_...): hämtar
 *                sessionen hos Stripe och skriver posten
 *   - 'status'   vad köpsidan ska visa; för ägaren hämtas prenumerationen hos
 *                Stripe först (täcker returen från kundportalen)
 *   - 'portal'   Stripes kundportal, där stället byter kort och säger upp
 * Och ägarens hantering, Min skylt (#466, kontraktets skyltHantering.ts):
 *   - 'mina'     ägarens skyltar med allt hanteringen visar
 *   - 'andra'    namn, adress, hemsida, en egen nåls plats och helbilden
 *   - 'niva'     byter nivå hos Stripe (mellanskillnaden på nästa faktura)
 *   - 'sagUpp'   säger upp vid periodens slut, eller ångrar uppsägningen
 *   - 'bild'     en uppladdad bild läggs i granskningen (npm run skyltlogga)
 *   - 'hus'      ägarens hus och varor (#488), när tillägget är påslaget
 *   - 'varubild' en varas bild eller film (#501) läggs i granskningen
 *   - 'husKop'   köper eller förlänger en plats på kartan (#490, #500), skylt eller
 *                hus: engångsbetalning för en månad eller ett år (husKop.ts).
 *                Webben använder bara den sedan #500; 'teckna' finns kvar för
 *                sidor som redan stod öppna.
 * Plus `synkaSkyltar`, som varje natt följer de levande prenumerationerna hos
 * Stripe. Ingen webhook: extensionens webhook har aldrig avfyrats i projektet
 * (docs/stripe-event-boost.md), så vi frågar Stripe direkt, som confirmBoost.
 *
 * Posten: skyltPrenumerationer/{skyltId}, en per skylt (doc-id = kaklens
 * feature-id, samma nyckel som skyltbilderna). Stängd för klienter i
 * firestore.rules: bara de här funktionerna skriver den. Kartan läser de
 * aktiva skyltarna ur en fil (#332), aldrig posterna.
 *
 * Checkout skapas av oss själva med managed_payments avstängt, av samma skäl
 * som boosten (boost.ts): skylten är annonsering, inte en digital vara, och
 * VADKUL är säljaren. Reglerna (vad en teckning får innehålla, när skylten är
 * aktiv) bor i @vadkul/kontrakt skyltPrenumeration.ts.
 */
import * as functions from "firebase-functions/v1";
import * as admin from "firebase-admin";
import type StripeKlient from 'stripe';
import {
    lasSkyltTeckning, osmFranSkyltId, SKYLT_LEVANDE_STATUSAR, SKYLT_PRENUMERATION_COLLECTION, SKYLT_SESSION_PARAM,
    SKYLT_SIDA, skyltAktiv, skyltMetadata, skyltNyckel, skyltTeckningFranMetadata, SKYLT_STADEN_MAX, stadenHarPlats,
    lasSkyltNiva, lasSkyltSymbol, type SkyltKopNiva, type SkyltPrenumerationLage, type SkyltTeckning,
    lasSkyltAndring, lasSkyltBildSokvag, SKYLT_AGARE_FALT, SKYLT_NIVA_INFO, SKYLT_KOP_NIVAER, SKYLT_LANDET_MAX, skyltAndradeFalt,
    skyltPostTillTeckning,
    arFilmSokvag, filmSokvag, lasHyrtHus, lasVaror, lasVaruBildSokvag, loggaSokvag, medVarubilder, medVarufilmer,
    HUS_PAKET, husPrisKr, husKopFranMetadata, husKopHinder, husKopMetadata, husSlutEfterKop, lasHusKop, lasHusPaket, type HusKop,
} from '@vadkul/kontrakt';
import { db, region } from './shared';
import { skyltLageFranStripe, type StripePrenumerationDel } from './utils/skyltStripe';

const STRIPE_API_VERSION = '2026-07-29.dahlia';
/** Projektets Storage-hink, där ägarens inskickade bild ligger (#466). */
const BILD_BUCKET = 'vadkul-f2cb2.firebasestorage.app';

async function nyStripe(): Promise<StripeKlient> {
    const { default: Stripe } = await import('stripe');
    return new Stripe(process.env.STRIPE_API_KEY as string, { apiVersion: STRIPE_API_VERSION });
}

const fel = (kod: functions.https.FunctionsErrorCode, text: string) => new functions.https.HttpsError(kod, text);

/**
 * Vart Stripe får skicka tillbaka webbläsaren: samma tillåtlista som boosten.
 * Annars vore funktionen en öppen redirect med Stripes namn framför.
 */
const RETURN_ORIGINS = ['https://vadkul.se', 'https://www.vadkul.se', 'http://localhost:3000'];
const STANDARD_RETUR = `https://vadkul.se${SKYLT_SIDA}`;

function säkerRetur(raw: unknown): string {
    if (typeof raw !== 'string' || !raw) return STANDARD_RETUR;
    try {
        const url = new URL(raw);
        return RETURN_ORIGINS.includes(url.origin) ? url.toString() : STANDARD_RETUR;
    } catch {
        return STANDARD_RETUR;
    }
}

/**
 * Returadressen med sessionen. Stripe ersätter {CHECKOUT_SESSION_ID}.
 * Klammrarna får inte url-kodas, så parametern läggs på som råtext (samma
 * knep som boosten).
 */
function medSession(returUrl: string): string {
    const u = new URL(returUrl);
    u.searchParams.delete(SKYLT_SESSION_PARAM);
    const qs = u.searchParams.toString();
    return `${u.origin}${u.pathname}${qs ? `?${qs}&` : '?'}${SKYLT_SESSION_PARAM}={CHECKOUT_SESSION_ID}`;
}

/** Inloggad med ett riktigt konto: en anonym tips-session räcker inte för ett köp. */
function kravKonto(context: functions.https.CallableContext, text: string): string {
    if (!context.auth || context.auth.token?.firebase?.sign_in_provider === 'anonymous') {
        throw fel('unauthenticated', text);
    }
    return context.auth.uid;
}

const postRef = (skyltId: string) => db.collection(SKYLT_PRENUMERATION_COLLECTION).doc(skyltId);

/**
 * Stripes pris för nivån (#465): ett pris per nivå i functions-miljön.
 * Gatan är det ursprungliga priset.
 */
const PRIS_MILJO: Record<SkyltKopNiva, string> = {
    gatan: 'STRIPE_SKYLT_PRICE_ID',
    stadsdelen: 'STRIPE_SKYLT_PRICE_ID_STADSDELEN',
    staden: 'STRIPE_SKYLT_PRICE_ID_STADEN',
};

/** Är någon av landets platser (#498) ledig? Läser bara husen på den nivån. */
async function landetLedigt(skyltId: string): Promise<boolean> {
    const snap = await db.collection(SKYLT_PRENUMERATION_COLLECTION).where('niva', '==', 'landet').get();
    return snap.docs.filter(d => d.id !== skyltId && skyltAktiv(lageFranPost(d.data()), Date.now())).length < SKYLT_LANDET_MAX;
}

/**
 * Har staden plats för en skylt till på nivån Hela staden? Läser bara
 * stadsskyltarna och landets hus, som också syns där (få poster), aldrig hela
 * kollektionen.
 */
async function stadenLedig(t: Pick<SkyltTeckning, 'skyltId' | 'lat' | 'lng'>): Promise<boolean> {
    const snap = await db.collection(SKYLT_PRENUMERATION_COLLECTION).where('niva', 'in', ['staden', 'landet']).get();
    const nu = Date.now();
    const aktiva = snap.docs
        .filter(d => d.id !== t.skyltId && skyltAktiv(lageFranPost(d.data()), nu))
        .map(d => ({ lat: Number(d.get('lat')), lng: Number(d.get('lng')) }))
        .filter(p => Number.isFinite(p.lat) && Number.isFinite(p.lng));
    return stadenHarPlats(aktiva, t);
}

const millis = (v: unknown): number | null => (v instanceof admin.firestore.Timestamp ? v.toMillis() : null);
const tidsstämpel = (ms: number | null | undefined) => (ms == null ? null : admin.firestore.Timestamp.fromMillis(ms));
const iso = (ms: number | null | undefined) => (ms == null ? null : new Date(ms).toISOString());

function lageFranPost(d: admin.firestore.DocumentData): SkyltPrenumerationLage {
    return { status: typeof d.status === 'string' ? d.status : '', periodSlutMs: millis(d.periodSlut), avslutasMs: millis(d.avslutas) };
}

function lageFalt(lage: SkyltPrenumerationLage) {
    return { status: lage.status, periodSlut: tidsstämpel(lage.periodSlutMs), avslutas: tidsstämpel(lage.avslutasMs) };
}

function skyltFalt(t: SkyltTeckning) {
    const osm = osmFranSkyltId(t.skyltId);
    return {
        skyltId: t.skyltId,
        osm: osm ? { typ: osm.typ, id: osm.id } : null,
        typ: t.typ,
        namn: t.namn,
        lat: t.lat,
        lng: t.lng,
        adress: t.adress ?? null,
        sajt: t.sajt ?? null,
        niva: t.niva,
        symbol: t.symbol ?? null,
    };
}

/**
 * Stället som Stripe-kund, på samma form som boosten (boost.ts): stripeId på
 * customers/{uid}, verifierat i nuvarande läge (en testkund finns inte med
 * live-nyckeln, och tvärtom). Finns kunden inte skapas en ny.
 */
async function stripeKund(stripe: StripeKlient, uid: string): Promise<string> {
    const customerRef = db.collection('customers').doc(uid);
    let stripeId = (await customerRef.get()).get('stripeId') as string | undefined;
    if (stripeId) {
        try {
            const finns = await stripe.customers.retrieve(stripeId);
            if ((finns as { deleted?: boolean }).deleted) stripeId = undefined;
        } catch (err) {
            if ((err as { code?: string })?.code !== 'resource_missing') throw err;
            console.warn(`[skylt] Sparad Stripe-kund ${stripeId} finns inte i nuvarande läge, skapar ny.`);
            stripeId = undefined;
        }
    }
    if (!stripeId) {
        const authUser = await admin.auth().getUser(uid);
        const kund = await stripe.customers.create({ email: authUser.email || undefined, metadata: { firebaseUID: uid } });
        stripeId = kund.id;
        await customerRef.set({ stripeId, stripeLink: `https://dashboard.stripe.com/customers/${stripeId}` }, { merge: true });
    }
    return stripeId;
}

// ── Handlingarna ────────────────────────────────────────────────────────────

async function teckna(data: any, context: functions.https.CallableContext) {
    const uid = kravKonto(context, 'Logga in för att teckna skylten.');
    const svar = lasSkyltTeckning(data);
    if (!svar.ok) throw fel('invalid-argument', svar.fel);
    const t = svar.teckning;
    if (t.niva === 'landet') throw fel('invalid-argument', 'Hela Sverige finns bara för hus. Välj en annan nivå.');
    const priceId = process.env[PRIS_MILJO[t.niva]] || '';
    if (!priceId) {
        console.error(`[skylt] ${PRIS_MILJO[t.niva]} saknas i functions-miljön.`);
        throw fel('failed-precondition', 'Den här nivån går inte att teckna ännu.');
    }
    if (t.niva === 'staden' && !(await stadenLedig(t))) {
        throw fel('resource-exhausted', `Staden har redan ${SKYLT_STADEN_MAX} skyltar på nivån Hela staden. Välj Stadsdelen, eller skriv till hej@vadkul.se.`);
    }

    const befintlig = await postRef(t.skyltId).get();
    if (befintlig.exists) {
        const d = befintlig.data() || {};
        if (skyltAktiv(lageFranPost(d), Date.now())) {
            throw fel('already-exists', d.uid === uid
                ? 'Du har redan skylten för det här stället.'
                : 'Det här stället har redan en skylt. Är det fel? Skriv till hej@vadkul.se.');
        }
    }

    const returUrl = säkerRetur(data?.returnUrl);
    const successUrl = medSession(returUrl);

    const stripe = await nyStripe();
    try {
        const kund = await stripeKund(stripe, uid);
        // Teckningen åker med som metadata på både sessionen och
        // prenumerationen: bekräftelsen skriver posten ur sessionens, och den
        // finns kvar på prenumerationen om något behöver redas ut i Stripe.
        const metadata = skyltMetadata(t, uid);
        const session = await stripe.checkout.sessions.create({
            mode: 'subscription',
            customer: kund,
            line_items: [{ price: priceId, quantity: 1 }],
            success_url: successUrl,
            cancel_url: returUrl,
            allow_promotion_codes: true,
            // Samma skäl som boosten: annonsering är ingen digital vara.
            managed_payments: { enabled: false },
            metadata,
            subscription_data: { metadata },
        });
        if (!session.url) throw fel('internal', 'Fick ingen betalningslänk från Stripe.');
        console.log(`[skylt] Checkout ${session.id} skapad för skylt ${t.skyltId} (${t.namn}, ${t.niva}, user ${uid}).`);
        return { url: session.url };
    } catch (err) {
        if (err instanceof functions.https.HttpsError) throw err;
        console.error('[skylt] Kunde inte skapa checkout-session:', err);
        throw fel('internal', 'Kunde inte starta betalningen. Försök igen om en stund.');
    }
}

async function bekrafta(data: any, context: functions.https.CallableContext) {
    const uid = kravKonto(context, 'Logga in för att bekräfta skylten.');
    const sessionId = typeof data?.sessionId === 'string' ? data.sessionId.trim() : '';
    if (!sessionId.startsWith('cs_') || sessionId.length > 200) throw fel('invalid-argument', 'Ogiltig betalning.');

    const stripe = await nyStripe();
    let session: StripeKlient.Checkout.Session;
    try {
        session = await stripe.checkout.sessions.retrieve(sessionId, { expand: ['subscription'] });
    } catch (err) {
        console.error('[skylt] Kunde inte hämta session:', err);
        throw fel('not-found', 'Betalningen kunde inte hittas.');
    }
    const md = (session.metadata || {}) as Record<string, string>;
    const arHus = session.mode === 'payment' && !!md.husPaket;
    if (session.mode !== 'subscription' && !arHus) throw fel('invalid-argument', 'Betalningen gäller inte en skylt.');
    // Sessionen måste tillhöra den som anropar, annars kunde någon med ett
    // session-id ta över en annans skylt.
    if (md.firebaseUID !== uid) throw fel('permission-denied', 'Betalningen tillhör ett annat konto.');
    if (session.status !== 'complete') {
        console.log(`[skylt] Session ${sessionId} har status ${session.status}, ingen skylt än.`);
        return { status: 'ej-klar' as const };
    }
    if (arHus) return registreraHusKop(session, uid);
    const svar = skyltTeckningFranMetadata(md);
    if (!svar.ok) {
        console.error(`[skylt] Session ${sessionId} saknar en giltig skylt i metadatan: ${svar.fel}`);
        throw fel('failed-precondition', 'Betalningen saknar skylt. Skriv till hej@vadkul.se så löser vi det.');
    }
    const t = svar.teckning;
    const sub = typeof session.subscription === 'string'
        ? await stripe.subscriptions.retrieve(session.subscription)
        : session.subscription;
    if (!sub) throw fel('failed-precondition', 'Betalningen saknar prenumeration. Skriv till hej@vadkul.se så löser vi det.');
    const lage = skyltLageFranStripe(sub as unknown as StripePrenumerationDel);
    const kund = typeof session.customer === 'string' ? session.customer : session.customer?.id ?? null;
    const ref = postRef(t.skyltId);

    const utfall = await db.runTransaction(async (tx) => {
        const snap = await tx.get(ref);
        const d = snap.exists ? (snap.data() || {}) : null;
        // Två som tecknar samma ställe samtidigt: den första behåller skylten.
        // Den andra har betalat utan skylt - det reds ut för hand (loggen).
        if (d && d.uid !== uid && d.prenumeration !== sub.id && skyltAktiv(lageFranPost(d), Date.now())) {
            return 'konflikt' as const;
        }
        const post = {
            ...skyltFalt(t),
            uid,
            stripeKund: kund,
            prenumeration: sub.id,
            sessionId,
            ...lageFalt(lage),
            uppdaterad: admin.firestore.FieldValue.serverTimestamp(),
        };
        // Ett utgånget husköp (#490) följer inte med in i en vanlig skylt.
        const husBort = d?.husPaket ? { husPaket: null, husTillagg: false } : {};
        if (d && d.uid === uid) {
            // Samma ägare (en omladdning, eller en ny teckning efter en
            // uppsägning): behåll loggan och bilden från granskningen (#331).
            tx.set(ref, { ...post, ...husBort, ...(d.prenumeration === sub.id ? {} : { skapad: admin.firestore.FieldValue.serverTimestamp() }) }, { merge: true });
        } else {
            // Ny ägare: hela posten ersätts, så att en tidigare ägares logga
            // aldrig hamnar på någon annans skylt.
            tx.set(ref, { ...post, skapad: admin.firestore.FieldValue.serverTimestamp() });
        }
        return 'skriven' as const;
    });

    if (utfall === 'skriven') await markeraAgare(uid);
    if (utfall === 'konflikt') {
        console.error(`[skylt] KONFLIKT: ${uid} betalade för skylt ${t.skyltId} (${t.namn}), som redan är aktiv för ett annat konto. `
            + `Prenumeration ${sub.id}, session ${sessionId}. Återbetala eller lös för hand i Stripe.`);
        return { status: 'konflikt' as const };
    }
    const aktiv = skyltAktiv(lage, Date.now());
    console.log(`[skylt] Skylt ${t.skyltId} (${t.namn}) ${aktiv ? 'aktiv' : 'skriven men inte aktiv'} för ${uid}, prenumeration ${sub.id} (${lage.status}).`);
    return {
        status: aktiv ? 'aktiv' as const : 'inaktiv' as const,
        skyltId: t.skyltId,
        namn: t.namn,
        periodSlut: iso(lage.periodSlutMs),
        // Beloppet för köpstatistiken (GA4) kommer från Stripe, aldrig från klienten.
        amountTotal: session.amount_total,
        currency: session.currency,
    };
}

// ── Spelhuset (#490) ────────────────────────────────────────────────────────

const HUS_HINDER = {
    annans: 'Här står redan någon annans skylt. Välj en annan plats på kartan.',
    prenumeration: 'Du har redan en skylt här som förnyas varje månad. Säg upp den först, välj en annan plats, eller skriv till hej@vadkul.se.',
    niva: 'Den syns redan på en annan nivå. Förläng den under Syns på kartan, eller skriv till hej@vadkul.se om du vill byta nivå.',
};
const husHinderFel = (hinder: keyof typeof HUS_HINDER) => fel('already-exists', HUS_HINDER[hinder]);

const husPostLage = (d: admin.firestore.DocumentData | undefined) => (d
    ? { ...lageFranPost(d), uid: d.uid, husPaket: d.husPaket, prenumeration: d.prenumeration, niva: d.niva }
    : null);

async function husKop(data: any, context: functions.https.CallableContext) {
    const uid = kravKonto(context, 'Logga in för att köpa platsen.');
    let kop: HusKop;
    if (data?.forlang === true) {
        // Förlängningen gäller huset som det är: bara paketet kommer utifrån.
        const { d, t } = await egenPost(data, context);
        const svar = lasHusKop({ ...t, farg: d.hyrtHus?.farg ?? null, paket: data?.paket });
        if (!d.husPaket) throw fel('failed-precondition', 'Den här skylten är en prenumeration och förlängs av sig själv.');
        if (!svar.ok) throw fel('invalid-argument', svar.fel);
        kop = svar.kop;
    } else {
        const svar = lasHusKop(data);
        if (!svar.ok) throw fel('invalid-argument', svar.fel);
        kop = svar.kop;
    }
    const t = kop.teckning;
    const hinder = husKopHinder(husPostLage((await postRef(t.skyltId).get()).data()), uid, Date.now(), t.niva);
    if (hinder) throw husHinderFel(hinder);
    if (t.niva === 'landet' && !(await landetLedigt(t.skyltId))) {
        throw fel('resource-exhausted', `Alla ${SKYLT_LANDET_MAX} platserna på nivån Hela Sverige är upptagna. Välj Hela staden, eller skriv till hej@vadkul.se.`);
    }
    if (t.niva === 'staden' && !(await stadenLedig(t))) {
        throw fel('resource-exhausted', `Staden har redan ${SKYLT_STADEN_MAX} på nivån Hela staden. Välj Stadsdelen, eller skriv till hej@vadkul.se.`);
    }

    const returUrl = säkerRetur(data?.returnUrl);
    const paket = HUS_PAKET[kop.paket];
    const stripe = await nyStripe();
    try {
        const metadata = { ...husKopMetadata(kop, uid), ...(data?.forlang === true ? { husForlang: '1' } : {}) };
        const session = await stripe.checkout.sessions.create({
            mode: 'payment',
            customer: await stripeKund(stripe, uid),
            line_items: [{
                quantity: 1,
                // Beloppet kommer ur kontraktet, aldrig från klienten.
                price_data: {
                    currency: 'sek',
                    unit_amount: husPrisKr(t.niva, kop.paket) * 100,
                    product_data: { name: `${kop.farg ? 'Hus' : 'Skylt'} på vadkul.se: ${SKYLT_NIVA_INFO[t.niva].namn}, ${paket.namn.toLowerCase()}` },
                },
            }],
            success_url: medSession(returUrl),
            cancel_url: data?.avbrytUrl ? säkerRetur(data.avbrytUrl) : returUrl,
            managed_payments: { enabled: false },
            // Företaget behöver ett underlag till bokföringen.
            invoice_creation: { enabled: true },
            metadata,
            payment_intent_data: { metadata },
        });
        if (!session.url) throw fel('internal', 'Fick ingen betalningslänk från Stripe.');
        console.log(`[skylt] Checkout ${session.id} skapad för hus ${t.skyltId} (${t.namn}, ${t.niva}, ${kop.paket}, user ${uid}).`);
        return { url: session.url };
    } catch (err) {
        if (err instanceof functions.https.HttpsError) throw err;
        console.error('[skylt] Kunde inte skapa checkout-session för huset:', err);
        throw fel('internal', 'Kunde inte starta betalningen. Försök igen om en stund.');
    }
}

/**
 * Skriv det betalda huset. Körs när köparen kommer tillbaka och av nattjobbet
 * (för den som stängde fliken efter betalningen), så den tål att köras flera
 * gånger: varje session läggs till högst en gång (husSessioner).
 */
async function registreraHusKop(session: StripeKlient.Checkout.Session, uid: string) {
    // Vissa betalsätt är klara i kassan innan pengarna kommit.
    if (session.payment_status !== 'paid') return { status: 'ej-klar' as const };
    const svar = husKopFranMetadata(session.metadata as Record<string, string>);
    if (!svar.ok) {
        console.error(`[skylt] Session ${session.id} saknar ett giltigt hus i metadatan: ${svar.fel}`);
        throw fel('failed-precondition', 'Betalningen saknar plats. Skriv till hej@vadkul.se så löser vi det.');
    }
    const { teckning: t, farg, paket } = svar.kop;
    const kund = typeof session.customer === 'string' ? session.customer : session.customer?.id ?? null;
    const ref = postRef(t.skyltId);
    const utfall = await db.runTransaction(async (tx) => {
        const d = (await tx.get(ref)).data();
        const egen = d?.uid === uid ? d : null;
        if (egen && Array.isArray(egen.husSessioner) && egen.husSessioner.includes(session.id)) {
            return { nytt: false, konflikt: false, slutMs: millis(egen.periodSlut) };
        }
        if (husKopHinder(husPostLage(d), uid, Date.now(), t.niva)) return { nytt: false, konflikt: true, slutMs: null };
        const slutMs = husSlutEfterKop(session.created * 1000, egen?.husPaket ? millis(egen.periodSlut) : null, paket);
        const nu = admin.firestore.FieldValue.serverTimestamp();
        const betalt = {
            uid,
            stripeKund: kund,
            prenumeration: null,
            sessionId: session.id,
            husPaket: paket,
            niva: t.niva,
            husTillagg: true,
            // Slutet står i båda fälten: huset slocknar då exakt, utan frist.
            ...lageFalt({ status: 'active', periodSlutMs: slutMs, avslutasMs: slutMs }),
            uppdaterad: nu,
        };
        if (egen?.husPaket && (session.metadata?.husForlang || skyltAktiv(lageFranPost(egen), Date.now()))) {
            // En förlängning: utseendet, namnet, platsen och erbjudandena är ägarens senaste.
            tx.update(ref, { ...betalt, husSessioner: admin.firestore.FieldValue.arrayUnion(session.id) });
        } else {
            const post = { ...skyltFalt(t), hyrtHus: farg ? { farg } : null, ...betalt, husSessioner: [session.id], skapad: nu };
            // Samma ägare köper sitt gamla ställe igen: loggan och erbjudandena
            // står kvar. En ny ägare ärver ingenting.
            if (egen) tx.set(ref, post, { merge: true });
            else tx.set(ref, { ...post, varor: [] });
        }
        return { nytt: true, konflikt: false, slutMs };
    });
    if (utfall.konflikt) {
        console.error(`[skylt] KONFLIKT: ${uid} betalade för hus ${t.skyltId} (${t.namn}), men platsen är upptagen eller nivån en annan. Session ${session.id}. Återbetala eller lös för hand i Stripe.`);
        return { status: 'konflikt' as const };
    }
    if (utfall.nytt) {
        await markeraAgare(uid);
        console.log(`[skylt] Hus ${t.skyltId} (${t.namn}) betalt av ${uid}: ${paket}, syns till ${iso(utfall.slutMs)}.`);
    }
    return {
        status: utfall.slutMs !== null && utfall.slutMs > Date.now() ? 'aktiv' as const : 'inaktiv' as const,
        skyltId: t.skyltId,
        namn: t.namn,
        periodSlut: iso(utfall.slutMs),
        amountTotal: session.amount_total,
        currency: session.currency,
    };
}

/** Nattjobbets del: husen som betalats utan retur, och de som tagit slut. */
async function synkaHus(stripe: StripeKlient): Promise<void> {
    const sedan = Math.floor(Date.now() / 1000) - 3 * 24 * 60 * 60;
    for await (const session of stripe.checkout.sessions.list({ status: 'complete', created: { gte: sedan }, limit: 100 })) {
        const uid = session.metadata?.firebaseUID;
        if (session.mode !== 'payment' || !session.metadata?.husPaket || !uid) continue;
        try {
            await registreraHusKop(session, uid);
        } catch (err) {
            console.error(`[skylt] Kunde inte registrera husköpet ${session.id}:`, err);
        }
    }
    const snap = await db.collection(SKYLT_PRENUMERATION_COLLECTION).where('status', '==', 'active').get();
    for (const doc of snap.docs) {
        const d = doc.data();
        if (!d.husPaket || skyltAktiv(lageFranPost(d), Date.now())) continue;
        await doc.ref.update({ status: 'avslutad', uppdaterad: admin.firestore.FieldValue.serverTimestamp() });
        console.log(`[skylt] Hus ${doc.id} (${d.namn}) har tagit slut.`);
    }
}

async function status(data: any, context: functions.https.CallableContext) {
    const skyltId = skyltNyckel(data?.skyltId);
    if (!skyltId) throw fel('invalid-argument', 'Skylten kunde inte hittas.');
    const ref = postRef(skyltId);
    const snap = await ref.get();
    if (!snap.exists) return { finns: false, aktiv: false, minEgen: false };
    const d = snap.data() || {};
    const uid = context.auth && context.auth.token?.firebase?.sign_in_provider !== 'anonymous' ? context.auth.uid : null;
    if (!uid || d.uid !== uid) {
        // Andra får bara veta om stället redan har en skylt (det syns ändå på kartan).
        return { finns: true, aktiv: skyltAktiv(lageFranPost(d), Date.now()), minEgen: false };
    }
    const lage = await färsktLage(ref, d);
    await markeraAgare(uid);
    return {
        finns: true,
        aktiv: skyltAktiv(lage, Date.now()),
        minEgen: true,
        namn: typeof d.namn === 'string' ? d.namn : null,
        niva: lasSkyltNiva(d.niva),
        periodSlut: iso(lage.periodSlutMs),
        avslutas: iso(lage.avslutasMs),
    };
}

/**
 * Läget hämtat hos Stripe och skrivet på posten (täcker returen från
 * kundportalen). Stripe nere: det posten har, synken rättar till det i natt.
 */
async function färsktLage(ref: admin.firestore.DocumentReference, d: admin.firestore.DocumentData, stripe?: StripeKlient): Promise<SkyltPrenumerationLage> {
    let lage = lageFranPost(d);
    if (typeof d.prenumeration !== 'string' || !d.prenumeration) return lage;
    try {
        const s = stripe ?? await nyStripe();
        const sub = await s.subscriptions.retrieve(d.prenumeration);
        lage = skyltLageFranStripe(sub as unknown as StripePrenumerationDel);
        await ref.update({ ...lageFalt(lage), uppdaterad: admin.firestore.FieldValue.serverTimestamp() });
    } catch (err) {
        console.warn(`[skylt] Kunde inte hämta prenumeration ${d.prenumeration}:`, err);
    }
    return lage;
}

/** Profilens rad "Min skylt" (#466): ett fält på kontot, så profilen slipper fråga. */
async function markeraAgare(uid: string): Promise<void> {
    try {
        await db.collection('users').doc(uid).set({ [SKYLT_AGARE_FALT]: true }, { merge: true });
    } catch (err) {
        console.warn(`[skylt] Kunde inte markera ${uid} som skyltägare:`, err);
    }
}

// ── Min skylt (#466) ────────────────────────────────────────────────────────

/** Ägarens egen post, annars ett fel. */
async function egenPost(data: any, context: functions.https.CallableContext) {
    const uid = kravKonto(context, 'Logga in för att hantera skylten.');
    const skyltId = skyltNyckel(data?.skyltId);
    if (!skyltId) throw fel('invalid-argument', 'Skylten kunde inte hittas.');
    const ref = postRef(skyltId);
    const snap = await ref.get();
    const d = snap.data();
    if (!d || d.uid !== uid) throw fel('permission-denied', 'Skylten tillhör ett annat konto.');
    const svar = skyltPostTillTeckning(skyltId, d);
    if (!svar.ok) {
        console.error(`[skylt] Posten ${skyltId} går inte att läsa: ${svar.fel}`);
        throw fel('failed-precondition', 'Skylten går inte att ändra just nu. Skriv till hej@vadkul.se.');
    }
    return { uid, skyltId, ref, d, t: svar.teckning };
}

const tidIso = (v: unknown) => iso(millis(v));

/** Huset och erbjudandena (#488) som hanteringen visar dem. */
function minHus(d: admin.firestore.DocumentData) {
    if (d.husTillagg !== true) return { husTillagg: false, hyrtHus: null, varor: [], varuInskick: {} };
    const hus = d.hyrtHus ? lasHyrtHus(d.hyrtHus) : null;
    const varor = lasVaror(d.varor ?? []);
    const inskick: Record<string, { avvisad: string | null; film: boolean }> = {};
    for (const [id, i] of Object.entries((d.varuInskick ?? {}) as Record<string, { avvisad?: unknown; sokvag?: unknown }>)) {
        inskick[id] = { avvisad: typeof i?.avvisad === 'string' ? i.avvisad : null, film: arFilmSokvag(i?.sokvag) };
    }
    return {
        husTillagg: true,
        hyrtHus: hus?.ok ? hus.hus : null,
        varor: varor.ok ? medVarufilmer(medVarubilder(varor.varor, d.varuBilder, loggaSokvag), d.varuFilmer, filmSokvag) : [],
        varuInskick: inskick,
    };
}

/** Skylten som hanteringen visar den. */
function minSkylt(skyltId: string, d: admin.firestore.DocumentData, lage: SkyltPrenumerationLage) {
    const inskick = d.bildInskick && typeof d.bildInskick === 'object' ? d.bildInskick : null;
    return {
        skyltId,
        typ: typeof d.typ === 'string' ? d.typ : null,
        namn: typeof d.namn === 'string' ? d.namn : '',
        adress: typeof d.adress === 'string' ? d.adress : null,
        sajt: typeof d.sajt === 'string' ? d.sajt : null,
        lat: Number(d.lat),
        lng: Number(d.lng),
        niva: lasSkyltNiva(d.niva),
        symbol: lasSkyltSymbol(d.symbol),
        logga: typeof d.logga === 'string' ? d.logga : null,
        loggaLjus: d.loggaLjus === true,
        loggaFyll: d.loggaFyll === true,
        loggaFri: d.loggaFri === true,
        bildInskick: inskick ? {
            fyll: inskick.fyll === true,
            ljus: inskick.ljus === true,
            fri: inskick.fri === true,
            inskickad: tidIso(inskick.inskickad),
            avvisad: typeof inskick.avvisad === 'string' ? inskick.avvisad : null,
        } : null,
        ...minHus(d),
        // Ett köpt hus (#490): paketet, annars null (en vanlig skylt).
        husPaket: lasHusPaket(d.husPaket),
        aktiv: skyltAktiv(lage, Date.now()),
        status: lage.status,
        periodSlut: iso(lage.periodSlutMs),
        avslutas: iso(lage.avslutasMs),
    };
}

async function mina(_data: any, context: functions.https.CallableContext) {
    const uid = kravKonto(context, 'Logga in för att se dina skyltar.');
    // Bara ägarens poster (oftast en), aldrig hela kollektionen.
    const snap = await db.collection(SKYLT_PRENUMERATION_COLLECTION).where('uid', '==', uid).get();
    const stripe = snap.empty ? null : await nyStripe();
    const skyltar = [];
    for (const doc of snap.docs) {
        const d = doc.data();
        // En avslutad prenumeration behöver ingen fråga till Stripe.
        const lage = SKYLT_LEVANDE_STATUSAR.includes(String(d.status)) && stripe ? await färsktLage(doc.ref, d, stripe) : lageFranPost(d);
        skyltar.push(minSkylt(doc.id, d, lage));
    }
    if (skyltar.length) await markeraAgare(uid);
    // De som syns först, sedan de senast ändrade.
    skyltar.sort((a, b) => Number(b.aktiv) - Number(a.aktiv));
    return { skyltar };
}

async function andra(data: any, context: functions.https.CallableContext) {
    const { uid, skyltId, ref, d, t } = await egenPost(data, context);
    const svar = lasSkyltAndring(t, data?.andring);
    if (!svar.ok) throw fel('invalid-argument', svar.fel);
    const ny = svar.teckning;
    if (svar.flyttad && ny.niva === 'staden' && !(await stadenLedig(ny))) {
        throw fel('resource-exhausted', `Det finns redan ${SKYLT_STADEN_MAX} skyltar på nivån Hela staden där. Välj en annan plats, eller byt nivå först.`);
    }
    const ändrat = skyltAndradeFalt(t, ny);
    // Hur den godkända loggan ritas (helbild, vit logga på mörk botten):
    // ingen ny bild, så ingen granskning.
    const harLogga = typeof d.logga === 'string';
    const bool = (k: string) => (typeof data?.andring?.[k] === 'boolean' ? data.andring[k] as boolean : null);
    const fyll = bool('loggaFyll');
    const ljus = bool('loggaLjus');
    const fyllÄndrad = harLogga && fyll !== null && fyll !== (d.loggaFyll === true);
    const fri = bool('loggaFri');
    const friÄndrad = harLogga && fri !== null && fri !== (d.loggaFri === true);
    const ljusÄndrad = harLogga && ljus !== null && ljus !== (d.loggaLjus === true);
    if (!ändrat.length && !fyllÄndrad && !ljusÄndrad && !friÄndrad) return { skylt: minSkylt(skyltId, d, lageFranPost(d)) };
    const ut: Record<string, unknown> = {
        namn: ny.namn,
        adress: ny.adress ?? null,
        sajt: ny.sajt ?? null,
        lat: ny.lat,
        lng: ny.lng,
        symbol: ny.symbol ?? null,
        uppdaterad: admin.firestore.FieldValue.serverTimestamp(),
    };
    if (fyllÄndrad) ut.loggaFyll = fyll;
    if (ljusÄndrad) ut.loggaLjus = ljus;
    if (friÄndrad) ut.loggaFri = fri;
    await ref.update(ut);
    console.log(`[skylt] ${skyltId} (${ny.namn}) ändrad av ${uid}: ${[...ändrat, ...(fyllÄndrad ? ['loggaFyll'] : []), ...(ljusÄndrad ? ['loggaLjus'] : []), ...(friÄndrad ? ['loggaFri'] : [])].join(', ')}.`);
    // Stripes metadata följer med, så att en uppslagning där visar rätt ställe.
    if (ändrat.length && typeof d.prenumeration === 'string' && d.prenumeration) {
        try {
            const stripe = await nyStripe();
            await stripe.subscriptions.update(d.prenumeration, {
                metadata: {
                    skyltNamn: ny.namn, skyltLat: String(ny.lat), skyltLng: String(ny.lng),
                    skyltAdress: ny.adress ?? '', skyltSajt: ny.sajt ?? '', skyltSymbol: ny.symbol ?? '',
                },
            });
        } catch (err) {
            console.warn(`[skylt] Kunde inte uppdatera metadatan på ${d.prenumeration}:`, err);
        }
    }
    const efter = (await ref.get()).data() || {};
    return { skylt: minSkylt(skyltId, efter, lageFranPost(efter)) };
}

async function niva(data: any, context: functions.https.CallableContext) {
    const { uid, skyltId, ref, d, t } = await egenPost(data, context);
    if (!SKYLT_KOP_NIVAER.includes(data?.niva)) throw fel('invalid-argument', 'Välj en av nivåerna.');
    const ny = data.niva as SkyltKopNiva;
    if (ny === t.niva) return { skylt: minSkylt(skyltId, d, lageFranPost(d)) };
    if (!skyltAktiv(lageFranPost(d), Date.now())) throw fel('failed-precondition', 'Skylten är inte aktiv. Teckna den igen för att välja nivå.');
    const priceId = process.env[PRIS_MILJO[ny]] || '';
    if (!priceId) throw fel('failed-precondition', 'Den här nivån går inte att välja ännu.');
    if (ny === 'staden' && !(await stadenLedig(t))) {
        throw fel('resource-exhausted', `Staden har redan ${SKYLT_STADEN_MAX} skyltar på nivån Hela staden. Skriv till hej@vadkul.se om du vill stå i kö.`);
    }
    if (typeof d.prenumeration !== 'string' || !d.prenumeration) throw fel('failed-precondition', 'Skylten saknar betalningsuppgifter. Skriv till hej@vadkul.se.');
    const stripe = await nyStripe();
    let lage: SkyltPrenumerationLage;
    try {
        const sub = await stripe.subscriptions.retrieve(d.prenumeration);
        const rad = sub.items.data[0];
        if (!rad) throw new Error('prenumerationen saknar rader');
        // Mellanskillnaden för resten av perioden kommer på nästa faktura.
        const uppdaterad = await stripe.subscriptions.update(sub.id, {
            items: [{ id: rad.id, price: priceId }],
            proration_behavior: 'create_prorations',
            metadata: { skyltNiva: ny },
        });
        lage = skyltLageFranStripe(uppdaterad as unknown as StripePrenumerationDel);
    } catch (err) {
        console.error(`[skylt] Kunde inte byta nivå på ${d.prenumeration}:`, err);
        throw fel('internal', 'Det gick inte att byta nivå just nu. Försök igen om en stund.');
    }
    await ref.update({ niva: ny, ...lageFalt(lage), uppdaterad: admin.firestore.FieldValue.serverTimestamp() });
    console.log(`[skylt] ${skyltId} (${t.namn}) bytte nivå ${t.niva} -> ${ny} (${SKYLT_NIVA_INFO[ny].prisKr} kr), user ${uid}.`);
    const efter = (await ref.get()).data() || {};
    return { skylt: minSkylt(skyltId, efter, lage) };
}

async function sagUpp(data: any, context: functions.https.CallableContext) {
    const { uid, skyltId, ref, d, t } = await egenPost(data, context);
    const upp = data?.upp !== false;
    if (typeof d.prenumeration !== 'string' || !d.prenumeration) throw fel('failed-precondition', 'Skylten saknar betalningsuppgifter. Skriv till hej@vadkul.se.');
    const stripe = await nyStripe();
    let lage: SkyltPrenumerationLage;
    try {
        // Skylten syns perioden ut: ingen återbetalning, ingen ny dragning.
        const sub = await stripe.subscriptions.update(d.prenumeration, { cancel_at_period_end: upp });
        lage = skyltLageFranStripe(sub as unknown as StripePrenumerationDel);
    } catch (err) {
        console.error(`[skylt] Kunde inte ${upp ? 'säga upp' : 'återuppta'} ${d.prenumeration}:`, err);
        throw fel('internal', 'Det gick inte just nu. Försök igen om en stund, eller skriv till hej@vadkul.se.');
    }
    await ref.update({ ...lageFalt(lage), uppdaterad: admin.firestore.FieldValue.serverTimestamp() });
    console.log(`[skylt] ${skyltId} (${t.namn}) ${upp ? 'uppsagd' : 'återupptagen'} av ${uid}, syns till ${iso(lage.avslutasMs ?? lage.periodSlutMs)}.`);
    const efter = (await ref.get()).data() || {};
    return { skylt: minSkylt(skyltId, efter, lage) };
}

async function bild(data: any, context: functions.https.CallableContext) {
    const { uid, skyltId, ref, t } = await egenPost(data, context);
    const typ = lasSkyltBildSokvag(uid, skyltId, data?.sokvag);
    if (!typ) throw fel('invalid-argument', 'Bilden hittades inte. Ladda upp den igen.');
    const [finns] = await admin.storage().bucket(BILD_BUCKET).file(data.sokvag).exists();
    if (!finns) throw fel('not-found', 'Bilden hittades inte. Ladda upp den igen.');
    // Den nuvarande loggan står kvar tills granskningen godkänt den nya.
    await ref.update({
        bildInskick: {
            sokvag: data.sokvag,
            fyll: data?.fyll === true,
            ljus: data?.ljus === true,
            fri: data?.fri === true,
            inskickad: admin.firestore.FieldValue.serverTimestamp(),
        },
        uppdaterad: admin.firestore.FieldValue.serverTimestamp(),
    });
    console.log(`[skylt] NY BILD ATT GRANSKA: ${skyltId} (${t.namn}), ${data.sokvag}. Kör npm run skyltlogga i apps/scraper.`);
    const efter = (await ref.get()).data() || {};
    return { skylt: minSkylt(skyltId, efter, lageFranPost(efter)) };
}

/** Tillägget måste vara påslaget av oss, och skylten aktiv. */
function kravHusTillagg(d: admin.firestore.DocumentData) {
    if (d.husTillagg !== true) throw fel('failed-precondition', 'Hus och erbjudanden är inte påslaget för den här skylten. Skriv till hej@vadkul.se.');
    if (!skyltAktiv(lageFranPost(d), Date.now())) throw fel('failed-precondition', 'Den syns inte på kartan längre. Förläng den, så kan du ändra erbjudandena.');
}

async function hus(data: any, context: functions.https.CallableContext) {
    const { uid, skyltId, ref, d, t } = await egenPost(data, context);
    kravHusTillagg(d);
    const varor = lasVaror(data?.varor ?? []);
    if (!varor.ok) throw fel('invalid-argument', varor.fel);
    let nytt = null;
    if (data?.hus) {
        const svar = lasHyrtHus(data.hus);
        if (!svar.ok) throw fel('invalid-argument', svar.fel);
        nytt = svar.hus;
    }
    // Bilderna till borttagna varor följer med ut, godkända som inskickade.
    const kvar = (karta: unknown) => Object.fromEntries(
        Object.entries((karta ?? {}) as Record<string, unknown>).filter(([id]) => varor.varor.some(v => v.id === id)),
    );
    await db.runTransaction(async (tx) => {
        const nu = (await tx.get(ref)).data() || {};
        if (nu.uid !== uid) throw fel('permission-denied', 'Skylten tillhör ett annat konto.');
        tx.update(ref, {
            hyrtHus: nytt,
            varor: varor.varor,
            varuBilder: kvar(nu.varuBilder),
            varuFilmer: kvar(nu.varuFilmer),
            varuInskick: kvar(nu.varuInskick),
            uppdaterad: admin.firestore.FieldValue.serverTimestamp(),
        });
    });
    console.log(`[skylt] ${skyltId} (${t.namn}) hus ${nytt ? nytt.farg : 'av'}, ${varor.varor.length} erbjudanden, user ${uid}.`);
    const efter = (await ref.get()).data() || {};
    return { skylt: minSkylt(skyltId, efter, lageFranPost(efter)) };
}

async function varubild(data: any, context: functions.https.CallableContext) {
    const { uid, skyltId, ref, d, t } = await egenPost(data, context);
    kravHusTillagg(d);
    const varor = lasVaror(d.varor ?? []);
    const vara = varor.ok ? varor.varor.find(v => v.id === data?.varuId) : undefined;
    if (!vara) throw fel('not-found', 'Spara erbjudandet först, och lägg till bilden eller filmen sedan.');
    if (!lasVaruBildSokvag(uid, skyltId, vara.id, data?.sokvag)) throw fel('invalid-argument', 'Filen hittades inte. Ladda upp den igen.');
    const [finns] = await admin.storage().bucket(BILD_BUCKET).file(data.sokvag).exists();
    if (!finns) throw fel('not-found', 'Filen hittades inte. Ladda upp den igen.');
    await ref.update({
        [`varuInskick.${vara.id}`]: { sokvag: data.sokvag, inskickad: admin.firestore.FieldValue.serverTimestamp() },
        uppdaterad: admin.firestore.FieldValue.serverTimestamp(),
    });
    console.log(`[skylt] NY VARUBILD ELLER FILM ATT GRANSKA: ${skyltId} (${t.namn}), ${vara.namn}. Kör npm run skyltlogga i apps/scraper.`);
    const efter = (await ref.get()).data() || {};
    return { skylt: minSkylt(skyltId, efter, lageFranPost(efter)) };
}

async function portal(data: any, context: functions.https.CallableContext) {
    const uid = kravKonto(context, 'Logga in för att hantera skylten.');
    const skyltId = skyltNyckel(data?.skyltId);
    if (!skyltId) throw fel('invalid-argument', 'Skylten kunde inte hittas.');
    const snap = await postRef(skyltId).get();
    const d = snap.data();
    if (!d || d.uid !== uid) throw fel('permission-denied', 'Skylten tillhör ett annat konto.');
    if (typeof d.stripeKund !== 'string' || !d.stripeKund) throw fel('failed-precondition', 'Skylten saknar betalningsuppgifter. Skriv till hej@vadkul.se.');
    try {
        const stripe = await nyStripe();
        const s = await stripe.billingPortal.sessions.create({ customer: d.stripeKund, return_url: säkerRetur(data?.returnUrl) });
        return { url: s.url };
    } catch (err) {
        // Vanligast: kundportalens inställningar är inte sparade i Stripe än.
        console.error('[skylt] Kunde inte öppna kundportalen:', err);
        throw fel('internal', 'Det gick inte att öppna prenumerationen just nu. Skriv till hej@vadkul.se så hjälper vi dig.');
    }
}

export const skylt = functions
    // invoker: 'public', som createBoostCheckout: nya Gen1-funktioner får inte
    // allUsers-invoker automatiskt. Deploya functions LOKALT (deploy-kontot i
    // Actions får inte sätta rättigheten, se docs/stripe-skylt.md).
    // Behörigheten kontrolleras i varje handling.
    .runWith({ secrets: ['STRIPE_API_KEY'], invoker: 'public' })
    .region('europe-west1')
    .https.onCall(async (data: any, context: functions.https.CallableContext) => {
        switch (data?.handling) {
            case 'teckna': return teckna(data, context);
            case 'bekrafta': return bekrafta(data, context);
            case 'status': return status(data, context);
            case 'portal': return portal(data, context);
            case 'mina': return mina(data, context);
            case 'andra': return andra(data, context);
            case 'niva': return niva(data, context);
            case 'sagUpp': return sagUpp(data, context);
            case 'bild': return bild(data, context);
            case 'husKop': return husKop(data, context);
            case 'hus': return hus(data, context);
            case 'varubild': return varubild(data, context);
            default: throw fel('invalid-argument', 'Okänd handling.');
        }
    });

/**
 * Varje natt: följ de levande prenumerationerna hos Stripe (förnyelse,
 * misslyckad dragning, uppsägning). Utan webhook är det här vägen statusen
 * når posten när stället inte själv öppnar köpsidan. Få poster, ett anrop
 * till Stripe per post.
 */
export const synkaSkyltar = region
    .runWith({ secrets: ['STRIPE_API_KEY'], timeoutSeconds: 300 })
    .pubsub.schedule('15 4 * * *')
    .timeZone('Europe/Stockholm')
    .onRun(async () => {
        const snap = await db.collection(SKYLT_PRENUMERATION_COLLECTION)
            .where('status', 'in', [...SKYLT_LEVANDE_STATUSAR])
            .get();
        const stripe = await nyStripe();
        try {
            await synkaHus(stripe);
        } catch (err) {
            console.error('[skylt] Husköpen kunde inte synkas:', err);
        }
        if (snap.empty) {
            console.log('[skylt] Inga levande prenumerationer att synka.');
            return null;
        }
        let ändrade = 0;
        let fel_ = 0;
        for (const doc of snap.docs) {
            const d = doc.data();
            if (typeof d.prenumeration !== 'string' || !d.prenumeration) continue;
            try {
                const sub = await stripe.subscriptions.retrieve(d.prenumeration);
                const lage = skyltLageFranStripe(sub as unknown as StripePrenumerationDel);
                const förut = lageFranPost(d);
                if (förut.status !== lage.status || förut.periodSlutMs !== lage.periodSlutMs || förut.avslutasMs !== (lage.avslutasMs ?? null)) {
                    await doc.ref.update({ ...lageFalt(lage), uppdaterad: admin.firestore.FieldValue.serverTimestamp() });
                    ändrade++;
                    console.log(`[skylt] ${doc.id} (${d.namn}): ${förut.status} -> ${lage.status}, period till ${iso(lage.periodSlutMs)}.`);
                }
            } catch (err) {
                if ((err as { code?: string })?.code === 'resource_missing') {
                    // Prenumerationen finns inte i nuvarande Stripe-läge
                    // (raderad, eller en testprenumeration efter live-växling).
                    await doc.ref.update({ status: 'saknas', uppdaterad: admin.firestore.FieldValue.serverTimestamp() });
                    console.warn(`[skylt] ${doc.id}: prenumeration ${d.prenumeration} finns inte i Stripe, skylten släcks.`);
                    ändrade++;
                } else {
                    fel_++;
                    console.error(`[skylt] Kunde inte synka ${doc.id}:`, err);
                }
            }
        }
        console.log(`[skylt] Synk klar: ${snap.size} levande, ${ändrade} ändrade, ${fel_} fel.`);
        return null;
    });
