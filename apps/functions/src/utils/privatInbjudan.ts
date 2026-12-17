/**
 * privatInbjudan - REN logik för notiserna om privata event (#460): vilka som
 * nyss bjudits in, vad notisen säger och vart den leder. Testad i
 * privatInbjudan.test.ts; triggern bor i privateEvents.ts.
 *
 * Datamodellen (huvudrepots apps/web/src/utils/privateEvent.ts):
 * privateEvents/{id} med invitedUids (värden ingår inte) och inviteCode.
 * Gäster som gick med själva via länken har ett bevis i intrade/{uid} - de
 * behöver ingen notis om sin egen inbjudan, men värden får veta att de kom.
 */

export function uidLista(v: unknown): string[] {
    if (!Array.isArray(v)) return [];
    const ut: string[] = [];
    for (const x of v) if (typeof x === 'string' && x.length > 0 && !ut.includes(x)) ut.push(x);
    return ut;
}

/** Uid:n som finns i efter men inte i före (värden räknas aldrig). */
export function nyaInbjudna(före: unknown, efter: unknown, värdUid: string | undefined): string[] {
    const fanns = new Set(uidLista(före));
    return uidLista(efter).filter((u) => !fanns.has(u) && u !== värdUid);
}

/** Länken notisen öppnar: samma som inbjudningslänken (webben och appen förstår den). */
export function privatLänk(docId: string, kod: unknown): string {
    if (typeof kod !== 'string' || !kod) return '/';
    return `/?privat=${encodeURIComponent(docId)}&k=${encodeURIComponent(kod)}`;
}

/** "lör 20 dec kl 18:30" i svensk tid (funktionen kör i UTC). */
export function tidText(t: Date): string {
    const dag = t.toLocaleDateString('sv-SE', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'Europe/Stockholm' });
    const kl = t.toLocaleTimeString('sv-SE', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Stockholm' });
    return kl === '00:00' ? dag : `${dag} kl ${kl}`;
}

function kort(s: string, max: number): string {
    const t = s.trim();
    return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t;
}

export function inbjudanNotis(värdNamn: string | undefined, titel: string, tid: Date | null): { title: string; body: string } {
    const vem = kort(värdNamn || 'En vän', 40);
    const vad = kort(titel || 'ett privat event', 80);
    return {
        title: 'Du är bjuden!',
        body: tid ? `${vem} bjuder in dig till ${vad}, ${tidText(tid)}.` : `${vem} bjuder in dig till ${vad}.`,
    };
}

export function gickMedNotis(gästNamn: string | null, titel: string, antal: number): { title: string; body: string } {
    const vad = kort(titel || 'ditt event', 80);
    if (antal > 1) return { title: 'Nya på gästlistan', body: `${antal} personer har gått med i ${vad} via länken.` };
    return { title: 'Ny på gästlistan', body: `${kort(gästNamn || 'Någon', 40)} har gått med i ${vad} via länken.` };
}

/**
 * Hur länge notisen får vänta hos FCM: fram till eventet, högst en vecka,
 * minst en timme (en inbjudan till något som redan börjat är meningslös).
 */
export function notisTtl(tid: Date | null, nuMs: number): number {
    const vecka = 7 * 24 * 3600;
    if (!tid) return vecka;
    const kvar = Math.floor((tid.getTime() - nuMs) / 1000);
    return Math.max(3600, Math.min(vecka, kvar));
}
