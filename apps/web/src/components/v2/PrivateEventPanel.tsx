'use client';

import { useEffect, useMemo, useState } from 'react';
import { Link2, Lock, RefreshCw, UserPlus, X } from 'lucide-react';
import toast from 'react-hot-toast';
import type { LinkEvent } from '@/types';
import { fetchUserLite, type UserLite } from '@/services/friendService';
import {
    invitePrivateGuests, leavePrivateEvent, removePrivateGuest, rotatePrivateInviteCode,
    setPrivateSvar, subscribePrivateSvar,
} from '@/services/privateEventService';
import {
    buildPrivateInviteUrl, privateDocId, privateGuestRows, privateSvarSummary,
    type PrivateSvar,
} from '@/utils/privateEvent';
import PrivateInvitePicker, { FriendAvatar } from './PrivateInvitePicker';

/**
 * PRIVATA EVENTETS PANEL i kortet (#460). Ersätter den publika svarsraden
 * (eventRsvps/eventStats är publika) och chatten för ett privat event:
 * gästlistan med svar, egna svaret, och för värden inbjudan (vänner +
 * den hemliga länken), ta bort gäst och byt länk.
 */
const SVAR_LABEL: Record<PrivateSvar, string> = { kommer: 'Kommer', kanske: 'Kanske', 'kan-inte': 'Kan inte' };

interface Props {
    event: LinkEvent;
    currentUid: string | null;
    /** Bara för värden: koden till inbjudningslänken. */
    inviteCode?: string;
}

export default function PrivateEventPanel({ event, currentUid, inviteCode }: Props) {
    const docId = privateDocId(event.id);
    const isHost = !!currentUid && event.hostUid === currentUid;
    const invited = useMemo(() => event.invitedUids ?? [], [event.invitedUids]);
    const [svar, setSvar] = useState<Record<string, PrivateSvar>>({});
    const [people, setPeople] = useState<Record<string, UserLite>>({});
    const [picking, setPicking] = useState(false);
    const [toInvite, setToInvite] = useState<Set<string>>(() => new Set());
    const [busy, setBusy] = useState(false);

    useEffect(() => subscribePrivateSvar(docId, setSvar), [docId]);

    // Namn och bild per person (users är publikt läsbar; sessionscachat).
    const uidKey = [event.hostUid ?? '', ...invited].join(',');
    useEffect(() => {
        let alive = true;
        const uids = uidKey.split(',').filter(Boolean);
        Promise.all(uids.map(fetchUserLite)).then((rows) => {
            if (!alive) return;
            setPeople(Object.fromEntries(rows.map((r) => [r.uid, r])));
        });
        return () => { alive = false; };
    }, [uidKey]);

    const rows = privateGuestRows(event.hostUid, invited, svar);
    const summary = privateSvarSummary(rows);
    const mine = currentUid ? svar[currentUid] ?? null : null;

    const answer = (s: PrivateSvar) => {
        if (!currentUid) return;
        const next = mine === s ? null : s;
        setSvar((prev) => {
            const out = { ...prev };
            if (next) out[currentUid] = next; else delete out[currentUid];
            return out;
        });
        setPrivateSvar(docId, currentUid, next).catch(() => toast.error('Kunde inte spara svaret. Försök igen.'));
    };

    const inviteLink = inviteCode ? buildPrivateInviteUrl(window.location.origin, docId, inviteCode) : null;
    const shareLink = async () => {
        if (!inviteLink) return;
        const text = `Du är bjuden till ${event.title} på VADKUL`;
        // Delningsarket i samma tryck (Safari kräver det); annars urklipp.
        if (typeof navigator.share === 'function' && window.matchMedia('(pointer: coarse)').matches) {
            try { await navigator.share({ title: event.title, text, url: inviteLink }); return; } catch { /* avbrutet */ return; }
        }
        try {
            await navigator.clipboard.writeText(inviteLink);
            toast.success('Inbjudningslänken är kopierad. Alla som öppnar den och loggar in kommer med på gästlistan.');
        } catch {
            toast.error('Kunde inte kopiera länken.');
        }
    };

    const rotate = async () => {
        setBusy(true);
        try {
            await rotatePrivateInviteCode(docId);
            toast.success('Ny länk skapad. Den gamla fungerar inte längre - de som redan är med är kvar.');
        } catch {
            toast.error('Kunde inte byta länk.');
        } finally { setBusy(false); }
    };

    const sendInvites = async () => {
        if (toInvite.size === 0) return;
        setBusy(true);
        try {
            await invitePrivateGuests(docId, [...toInvite]);
            toast.success(toInvite.size === 1 ? 'Vännen är bjuden.' : `${toInvite.size} vänner är bjudna.`);
            setToInvite(new Set());
            setPicking(false);
        } catch {
            toast.error('Kunde inte bjuda in. Försök igen.');
        } finally { setBusy(false); }
    };

    const removeGuest = async (uid: string) => {
        const name = people[uid]?.name ?? 'gästen';
        if (!window.confirm(`Ta bort ${name} från gästlistan?`)) return;
        try {
            await removePrivateGuest(docId, uid);
        } catch {
            toast.error('Kunde inte ta bort gästen.');
        }
    };

    const leave = async () => {
        if (!currentUid || !window.confirm('Lämna eventet? Du ser det inte längre efteråt.')) return;
        try {
            await leavePrivateEvent(docId, currentUid);
            toast.success('Du har lämnat eventet.');
        } catch {
            toast.error('Kunde inte lämna eventet.');
        }
    };

    return (
        <section className="px-4 md:px-6 pt-3 pb-4 flex flex-col gap-3" aria-label="Privat event">
            <div className="flex items-center gap-2 text-xs font-bold text-slate-600 dark:text-zinc-300">
                <Lock size={14} aria-hidden className="text-green-600 dark:text-green-400" />
                <span>Privat event - syns bara för gästlistan</span>
            </div>

            {!isHost && currentUid && (
                <div className="flex gap-2" role="group" aria-label="Ditt svar">
                    {(['kommer', 'kanske', 'kan-inte'] as const).map((s) => (
                        <button
                            key={s}
                            type="button"
                            aria-pressed={mine === s}
                            onClick={() => answer(s)}
                            className={`flex-1 min-w-0 truncate rounded-full px-3 py-2 text-[13px] font-bold transition-colors ${mine === s
                                ? s === 'kan-inte' ? 'bg-slate-700 text-white dark:bg-zinc-200 dark:text-zinc-900' : 'bg-green-600 text-white'
                                : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700'}`}
                        >
                            {SVAR_LABEL[s]}
                        </button>
                    ))}
                </div>
            )}

            <div className="flex flex-col gap-1">
                <div className="flex items-baseline justify-between gap-2">
                    <span className="text-sm font-black text-slate-800 dark:text-white">
                        Gästlistan <span className="font-semibold text-slate-400">({rows.length})</span>
                    </span>
                    {summary && <span className="text-xs text-slate-500 dark:text-zinc-400 truncate">{summary}</span>}
                </div>
                <ul className="flex flex-col">
                    {rows.map((r) => {
                        const p = people[r.uid];
                        return (
                            <li key={r.uid} className="flex items-center gap-3 py-1.5">
                                <FriendAvatar name={p?.name ?? null} photoURL={p?.photoURL} />
                                <span className="min-w-0 flex-1 truncate text-sm font-semibold text-slate-700 dark:text-zinc-200">
                                    {p?.name ?? (p ? 'VADKUL-användare' : '…')}
                                    {r.uid === currentUid && <span className="font-normal text-slate-400"> (du)</span>}
                                </span>
                                <span className={`shrink-0 text-xs font-bold ${r.isHost ? 'text-green-700 dark:text-green-400' : r.svar === 'kommer' ? 'text-green-700 dark:text-green-400' : 'text-slate-400 dark:text-zinc-500'}`}>
                                    {r.isHost ? 'Värd' : r.svar ? SVAR_LABEL[r.svar] : 'Inte svarat'}
                                </span>
                                {isHost && !r.isHost && (
                                    <button
                                        type="button"
                                        onClick={() => removeGuest(r.uid)}
                                        aria-label={`Ta bort ${p?.name ?? 'gästen'} från gästlistan`}
                                        className="shrink-0 p-1 rounded-full text-slate-300 hover:text-red-500 dark:text-zinc-600 dark:hover:text-red-400 transition-colors"
                                    >
                                        <X size={16} />
                                    </button>
                                )}
                            </li>
                        );
                    })}
                </ul>
            </div>

            {isHost && currentUid && (
                <div className="flex flex-col gap-2">
                    <div className="flex gap-2">
                        <button
                            type="button"
                            onClick={() => setPicking((v) => !v)}
                            aria-expanded={picking}
                            className="flex-1 min-w-0 inline-flex items-center justify-center gap-1.5 rounded-full bg-[#006AA7] text-white px-3 py-2 text-[13px] font-bold hover:bg-[#005590] transition-colors"
                        >
                            <UserPlus size={15} aria-hidden />
                            <span className="truncate">Bjud in vänner</span>
                        </button>
                        <button
                            type="button"
                            onClick={shareLink}
                            disabled={!inviteLink}
                            className="flex-1 min-w-0 inline-flex items-center justify-center gap-1.5 rounded-full border border-slate-300 dark:border-zinc-600 px-3 py-2 text-[13px] font-bold text-slate-700 dark:text-zinc-200 hover:bg-slate-50 dark:hover:bg-zinc-800 disabled:opacity-40 transition-colors"
                        >
                            <Link2 size={15} aria-hidden />
                            <span className="truncate">Dela länk</span>
                        </button>
                    </div>
                    {picking && (
                        <div className="flex flex-col gap-2 rounded-xl border border-slate-200 dark:border-zinc-700 p-3">
                            <PrivateInvitePicker uid={currentUid} selected={toInvite} onChange={setToInvite} alreadyInvited={invited} />
                            {toInvite.size > 0 && (
                                <button
                                    type="button"
                                    onClick={sendInvites}
                                    disabled={busy}
                                    className="self-end rounded-full bg-green-600 hover:bg-green-500 text-white px-4 py-1.5 text-[13px] font-bold disabled:opacity-50 transition-colors"
                                >
                                    Bjud in {toInvite.size}
                                </button>
                            )}
                        </div>
                    )}
                    <button
                        type="button"
                        onClick={rotate}
                        disabled={busy}
                        className="self-start inline-flex items-center gap-1 text-[11px] font-semibold text-slate-400 hover:text-slate-600 dark:text-zinc-500 dark:hover:text-zinc-300 disabled:opacity-50"
                    >
                        <RefreshCw size={11} aria-hidden />
                        Gör gamla länken ogiltig
                    </button>
                </div>
            )}

            {!isHost && currentUid && (
                <button
                    type="button"
                    onClick={leave}
                    className="self-start text-[11px] font-semibold text-slate-400 hover:text-red-500 dark:text-zinc-500 dark:hover:text-red-400"
                >
                    Lämna eventet
                </button>
            )}
        </section>
    );
}
