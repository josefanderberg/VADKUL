'use client';

import { useEffect, useState } from 'react';
import { Check } from 'lucide-react';
import { fetchMyFriends } from '@/services/friendService';
import type { FriendRow } from '@/utils/friendStatus';
import { MAX_INVITED, uninvitedFriends } from '@/utils/privateEvent';

/**
 * Vänväljaren för privata event (#460): skapa-formuläret och kortets
 * "Bjud in fler". Läser vänlistan EN gång när den visas (ingen stående
 * lyssnare, som FriendsSection). Bara accepterade vänner kan bjudas in här -
 * alla andra når eventet via den hemliga länken.
 */
export function FriendAvatar({ name, photoURL, size = 8 }: { name: string | null; photoURL?: string | null; size?: 6 | 8 }) {
    const dim = size === 6 ? 'w-6 h-6 text-[10px]' : 'w-8 h-8 text-xs';
    return photoURL ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={photoURL} alt="" className={`${dim} rounded-full object-cover bg-slate-200 shrink-0`} />
    ) : (
        <span className={`${dim} rounded-full bg-[#006AA7] text-white font-black flex items-center justify-center shrink-0`}>
            {name ? name.trim().charAt(0).toUpperCase() : '?'}
        </span>
    );
}

interface Props {
    uid: string;
    selected: Set<string>;
    onChange: (next: Set<string>) => void;
    /** Redan inbjudna (kortets "Bjud in fler") - visas inte. */
    alreadyInvited?: string[];
}

export default function PrivateInvitePicker({ uid, selected, onChange, alreadyInvited = [] }: Props) {
    const [friends, setFriends] = useState<FriendRow[] | null>(null);

    useEffect(() => {
        let alive = true;
        fetchMyFriends(uid).then((rows) => {
            if (!alive) return;
            setFriends(rows
                .filter((r) => r.status === 'accepted')
                .sort((a, b) => (a.name ?? '').localeCompare(b.name ?? '', 'sv')));
        });
        return () => { alive = false; };
    }, [uid]);

    if (friends === null) {
        return <p className="text-xs text-slate-400 dark:text-slate-500">Hämtar dina vänner…</p>;
    }
    const rows = uninvitedFriends(friends, alreadyInvited, uid);
    if (rows.length === 0) {
        return (
            <p className="text-xs text-slate-500 dark:text-slate-400">
                {friends.length === 0
                    ? 'Du har inga vänner på VADKUL än. Dela inbjudningslänken i stället - den finns i eventkortet när eventet är skapat.'
                    : 'Alla dina vänner är redan bjudna.'}
            </p>
        );
    }
    const room = MAX_INVITED - alreadyInvited.length;
    const toggle = (id: string) => {
        const next = new Set(selected);
        if (next.has(id)) next.delete(id);
        else if (next.size < room) next.add(id);
        onChange(next);
    };
    return (
        <ul className="flex flex-col gap-1 max-h-56 overflow-y-auto overscroll-contain -mx-1 px-1">
            {rows.map((f) => {
                const on = selected.has(f.uid);
                return (
                    <li key={f.uid}>
                        <button
                            type="button"
                            role="checkbox"
                            aria-checked={on}
                            onClick={() => toggle(f.uid)}
                            className={`w-full flex items-center gap-3 rounded-xl px-2 py-1.5 text-left transition-colors ${on ? 'bg-green-50 dark:bg-green-500/15' : 'hover:bg-slate-50 dark:hover:bg-slate-800'}`}
                        >
                            <FriendAvatar name={f.name} photoURL={f.photoURL} />
                            <span className="min-w-0 flex-1 truncate text-sm font-semibold text-slate-700 dark:text-slate-200">
                                {f.name ?? 'Vän'}
                            </span>
                            <span
                                aria-hidden
                                className={`w-5 h-5 shrink-0 rounded-md border flex items-center justify-center ${on ? 'bg-green-600 border-green-600 text-white' : 'border-slate-300 dark:border-slate-600'}`}
                            >
                                {on && <Check size={14} strokeWidth={3} />}
                            </span>
                        </button>
                    </li>
                );
            })}
        </ul>
    );
}
