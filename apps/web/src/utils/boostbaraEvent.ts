/**
 * Kontots egna event som går att boosta (#492): de som inte varit än, närmast
 * först. En serie står kvar även när första tillfället passerat. Ren modul.
 */
export interface BoostbartEvent {
    id: string;
    title: string;
    time: Date;
    serie: boolean;
    /** Redan boostat till och med. En ny vecka läggs på. */
    boostadTill: Date | null;
}

function datum(v: unknown): Date | null {
    const t = v as { toDate?: () => Date } | null | undefined;
    const d = t && typeof t.toDate === 'function' ? t.toDate() : typeof v === 'string' || v instanceof Date ? new Date(v) : null;
    return d && Number.isFinite(d.getTime()) ? d : null;
}

export function boostbaraEvent(poster: readonly (Record<string, unknown> & { id: string })[], nu: Date): BoostbartEvent[] {
    const idag = new Date(nu);
    idag.setHours(0, 0, 0, 0);
    const ut: BoostbartEvent[] = [];
    for (const p of poster) {
        const time = datum(p.time);
        if (!time || typeof p.title !== 'string' || !p.title || p.hidden) continue;
        const serie = p.repeatWeekly === true;
        const dagar = typeof p.repeatDays === 'number' ? p.repeatDays : 1;
        const sista = new Date(time);
        sista.setDate(sista.getDate() + Math.max(0, dagar - 1));
        if (!serie && sista < idag) continue;
        const till = datum(p.featuredUntil);
        ut.push({ id: p.id, title: p.title, time, serie: serie || dagar > 1, boostadTill: till && till > nu ? till : null });
    }
    return ut.sort((a, b) => a.time.getTime() - b.time.getTime());
}
