/** Mejlet efter ett skapat event (#521): vem som får det och vad det säger. Rent, utan Firebase. */
import { createHash } from 'crypto';
import { HUS_PRIS_KR, eventShareSlug } from '@vadkul/kontrakt';

const TIMME = 3600_000;

/**
 * Event skapade i det här fönstret mejlas. En timmes väntan ger tid att ändra
 * eller ta bort eventet, och 26 timmar bakåt fångar nattens event när
 * körningarna börjar igen kl 9. Fönstret gör också att den första körningen
 * efter en deploy aldrig mejlar gamla event.
 */
export const mejlFonster = (nu: number) => ({ fran: new Date(nu - 26 * TIMME), till: new Date(nu - TIMME) });

/** Ett eget offentligt event. Tipsaren arrangerar inte själv, och ett anonymt konto har ingen adress. */
export const arEgetEvent = (d: Record<string, unknown>): boolean =>
    d.userCreated === true && d.isTip !== true && d.anonTip !== true
    && typeof d.hostUid === 'string' && d.hostUid !== '';

/** Id i mejlStopp: adressen som hash. docs/outreach/mejlstopp.mjs räknar likadant. */
export const stoppId = (epost: string): string =>
    createHash('sha256').update(epost.trim().toLowerCase()).digest('hex');

const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Förnamnet, eller tomt när visningsnamnet inte går att lita på (samma regel som build-medlemslista.mjs). */
export function fornamn(visningsnamn: unknown): string {
    const ra = typeof visningsnamn === 'string' ? visningsnamn.trim() : '';
    if (!ra || lankar(ra)) return '';
    const f = ra.split(/[\s._-]+/)[0].replace(/\d+$/, '');
    return f.length <= 2 || f.length > 30 ? '' : f[0].toUpperCase() + f.slice(1);
}

/**
 * Titel och namn är fri text, och adressen på kontot kan vara någon annans.
 * Text som ser ut som en länk eller adress får aldrig följa med i mejlet.
 */
const lankar = (s: string): boolean => /https?:|www\.|@|\/\/|[\p{L}\d-]\.\p{L}{2,}/iu.test(s);

export function byggSkyltMejl(e: { id: string; titel: unknown; namn: unknown }): { amne: string; html: string } {
    const ra = typeof e.titel === 'string' ? e.titel.replace(/\s+/g, ' ').trim() : '';
    const titel = ra && !lankar(ra) ? ra : '';
    const namn = fornamn(e.namn);
    const utm = (innehall: string) => `utm_source=zoho&amp;utm_medium=email&amp;utm_campaign=skapat-event&amp;utm_content=${innehall}`;
    const eventet = `https://vadkul.se/e/${eventShareSlug(e.id)}?${utm('event')}`;
    const skylten = `https://vadkul.se/skylt?${utm('skylt')}`;
    const p = 'margin:0 0 16px;';
    return {
        amne: titel ? `${titel} är ute på kartan` : 'Ditt event är ute på kartan',
        html: `<div style="max-width:560px;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:24px;color:#1e293b;">
<p style="${p}">Hej${namn ? ` ${esc(namn)}` : ''}!</p>
<p style="${p}">Tack för att du la upp ${titel ? `<strong>${esc(titel)}</strong>` : 'ditt event'} på VADKUL. Det syns nu på kartan, både på webben och i appen. Dela gärna länken med dem du vill ska komma:</p>
<p style="${p}"><a href="${eventet}" style="color:#006AA7;font-weight:bold;">Se ditt event</a></p>
<p style="${p}">Har du ett företag, en förening eller ett ställe? Då kan du också synas på kartan när du inte har något event, med ett eget hus, en skylt eller en egen bild. Det kostar från ${HUS_PRIS_KR.gatan} kr för en månad och förnyas inte av sig självt.</p>
<p style="margin:0 0 24px;"><a href="${skylten}" style="display:inline-block;padding:12px 26px;background-color:#006AA7;border-radius:999px;color:#ffffff;font-weight:bold;text-decoration:none;">Se hur din plats skulle se ut</a></p>
<p style="${p}">Undrar du något? Svara på mejlet, jag läser allt.</p>
<p style="margin:0 0 24px;">Vänliga hälsningar,<br><strong>Josef Anderberg</strong><br><span style="font-size:12px;color:#64748b;">Grundare, VADKUL</span></p>
<p style="margin:0;font-size:12px;line-height:18px;color:#64748b;">Du får det här mejlet en gång, för att du la upp ett event på vadkul.se. Vill du inte ha fler mejl från oss? <a href="mailto:josef@vadkul.se?subject=STOPP" style="color:#64748b;">Svara STOPP</a>.</p>
</div>`,
    };
}
