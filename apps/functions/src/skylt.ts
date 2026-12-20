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
    lasSkyltNiva, type SkyltNiva, type SkyltPrenumerationLage, type SkyltTeckning,
} from '@vadkul/kontrakt';
import { db, region } from './shared';
import { skyltLageFranStripe, type StripePrenumerationDel } from './utils/skyltStripe';

const STRIPE_API_VERSION = '2026-07-29.dahlia';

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
const PRIS_MILJO: Record<SkyltNiva, string> = {
    gatan: 'STRIPE_SKYLT_PRICE_ID',
    stadsdelen: 'STRIPE_SKYLT_PRICE_ID_STADSDELEN',
    staden: 'STRIPE_SKYLT_PRICE_ID_STADEN',
};

/**
 * Har staden plats för en skylt till på nivån Hela staden? Läser bara
 * stadsskyltarna (få poster), aldrig hela kollektionen.
 */
async function stadenLedig(t: SkyltTeckning): Promise<boolean> {
    const snap = await db.collection(SKYLT_PRENUMERATION_COLLECTION).where('niva', '==', 'staden').get();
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
    // Stripe ersätter {CHECKOUT_SESSION_ID}. Klammrarna får inte url-kodas,
    // så parametern läggs på som råtext (samma knep som boosten).
    const successUrl = (() => {
        const u = new URL(returUrl);
        u.searchParams.delete(SKYLT_SESSION_PARAM);
        const qs = u.searchParams.toString();
        return `${u.origin}${u.pathname}${qs ? `?${qs}&` : '?'}${SKYLT_SESSION_PARAM}={CHECKOUT_SESSION_ID}`;
    })();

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
    if (session.mode !== 'subscription') throw fel('invalid-argument', 'Betalningen gäller inte en skylt.');
    const md = (session.metadata || {}) as Record<string, string>;
    // Sessionen måste tillhöra den som anropar, annars kunde någon med ett
    // session-id ta över en annans skylt.
    if (md.firebaseUID !== uid) throw fel('permission-denied', 'Betalningen tillhör ett annat konto.');
    if (session.status !== 'complete') {
        console.log(`[skylt] Session ${sessionId} har status ${session.status}, ingen skylt än.`);
        return { status: 'ej-klar' as const };
    }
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
        if (d && d.uid === uid) {
            // Samma ägare (en omladdning, eller en ny teckning efter en
            // uppsägning): behåll loggan och bilden från granskningen (#331).
            tx.set(ref, { ...post, ...(d.prenumeration === sub.id ? {} : { skapad: admin.firestore.FieldValue.serverTimestamp() }) }, { merge: true });
        } else {
            // Ny ägare: hela posten ersätts, så att en tidigare ägares logga
            // aldrig hamnar på någon annans skylt.
            tx.set(ref, { ...post, skapad: admin.firestore.FieldValue.serverTimestamp() });
        }
        return 'skriven' as const;
    });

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
    let lage = lageFranPost(d);
    if (typeof d.prenumeration === 'string' && d.prenumeration) {
        try {
            const stripe = await nyStripe();
            const sub = await stripe.subscriptions.retrieve(d.prenumeration);
            lage = skyltLageFranStripe(sub as unknown as StripePrenumerationDel);
            await ref.update({ ...lageFalt(lage), uppdaterad: admin.firestore.FieldValue.serverTimestamp() });
        } catch (err) {
            // Stripe nere: svara med det vi har, synken rättar till det i natt.
            console.warn(`[skylt] Kunde inte hämta prenumeration ${d.prenumeration}:`, err);
        }
    }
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
        if (snap.empty) {
            console.log('[skylt] Inga levande prenumerationer att synka.');
            return null;
        }
        const stripe = await nyStripe();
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
