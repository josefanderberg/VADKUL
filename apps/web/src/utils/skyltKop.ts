/**
 * Köpet av skylten (#330, del av #232; egna nålar #462): spärren och kontraktets regler.
 *
 * SPÄRREN: SKYLT_KOP_OPPET styr knapparna som leder till köpsidan (skyltkortet
 * på kartan och pitch-rutan på stadssidorna). Den står STÄNGD tills köpet
 * fungerar i produktion, annars möts stället av "Skylten går inte att teckna
 * ännu". Slå på den när allt i docs/stripe-skylt.md under "Lansera" är gjort:
 * priset i Stripe, STRIPE_SKYLT_PRICE_ID, kundportalen, functions och rules
 * deployade. I dev-läget (npm run dev) syns knapparna ändå, för att kunna
 * prova flödet mot functions-emulatorn eller testläget.
 *
 * Köpsidorna (/skylt) finns oavsett spärren. Den är indexerad och står i
 * sitemapen sedan spärren öppnades.
 */
export {
    arEgenSkyltId, lasSkyltTeckning, SKYLT_ADRESS_MAX, SKYLT_EGEN_TYP, SKYLT_NAL_PARAM, SKYLT_NAMN_MAX, SKYLT_PRIS_KR_MANAD,
    SKYLT_SAJT_MAX, SKYLT_SESSION_PARAM, SKYLT_SIDA, SKYLT_KOP_SIDA, SKYLT_TYPER, skyltKopHref, skyltNalFlyttHref, skyltNalKopHref,
    skyltNyckel, type SkyltTeckning, type SkyltTyp,
    lasSkyltNiva, lasSkyltKopNiva, SKYLT_KOP_NIVAER, SKYLT_NIVA_INFO, SKYLT_NIVAER, SKYLT_STADEN_MAX, type SkyltKopNiva, type SkyltNiva,
    lasSkyltAndring, SKYLT_AGARE_FALT, SKYLT_BILD_MAX_BYTES, SKYLT_BILD_MAX_PX, SKYLT_HANTERA_PARAM, skyltBildSokvag,
    skyltBildTyp, skyltHanteraHref, type SkyltBildTyp,
} from '@vadkul/kontrakt';

/** Köpet behåller det man byggt fast stället är ett annat (#508, components/v2/StalleForslag). */
export const KOP_BEHALL_PARAM = 'behall';

// Öppnad 21/12 2026 (#330): nivåerna och husskyltarna är ute (#465).
export const SKYLT_KOP_OPPET = true;

/** Ska köpknapparna synas? Öppen spärr, eller dev-läget. */
export function skyltKopSynlig(oppet: boolean = SKYLT_KOP_OPPET, miljo: string | undefined = process.env.NODE_ENV): boolean {
    return oppet || miljo === 'development';
}
