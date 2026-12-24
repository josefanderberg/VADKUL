/**
 * Vad andra får se av ett konto (#477). users/{uid} är kontots EGET dokument:
 * bara ägaren och admin läser det. Functions (profilspegel.ts) speglar ut:
 *
 *   publicProfiles/{uid}  alla läser: namn, bild, troféer
 *   friendProfiles/{uid}  ägaren och accepterade vänner läser: svaren
 *                         Kommer/Intresserad, tomma när reglaget är av
 *
 * Fältnamnen är desamma som i users. Klienterna skriver aldrig speglarna.
 * Ett nytt fält som andra ska se läggs till HÄR, aldrig genom att öppna users.
 */
import { readTrophies, type TrophyMirror } from './trophies';

export const PUBLIC_PROFILES = 'publicProfiles';
export const FRIEND_PROFILES = 'friendProfiles';

/** Samma tak som klienternas spegling av listorna. */
const SVAR_MAX = 500;

export interface PublicProfile {
    displayName?: string;
    photoURL?: string;
    trophies?: TrophyMirror[];
}

export interface FriendProfile {
    rsvpVisibleToFriends: boolean;
    goingEventIds: string[];
    interestedEventIds: string[];
}

type UserDoc = Record<string, unknown>;

/** Ett @ mitt i ett ord utan mellanslag. Inget regex med upprepningar: namnet
 *  väljs av användaren och kan vara hur långt som helst. */
const serUtSomEpost = (namn: string) => namn.indexOf('@') > 0 && !/\s/.test(namn);

export function publicProfileOf(user: UserDoc): PublicProfile {
    const namn = typeof user.displayName === 'string' ? user.displayName.trim() : '';
    const bild = typeof user.photoURL === 'string' ? user.photoURL : '';
    const trofeer = readTrophies(user.trophies);
    return {
        // En e-postadress är aldrig ett visningsnamn, även om någon sparat den så.
        ...(namn && !serUtSomEpost(namn) ? { displayName: namn } : {}),
        ...(bild ? { photoURL: bild } : {}),
        ...(trofeer.length ? { trophies: trofeer } : {}),
    };
}

export function friendProfileOf(user: UserDoc): FriendProfile {
    const synlig = user.rsvpVisibleToFriends !== false;
    const lista = (v: unknown) => synlig && Array.isArray(v)
        ? v.filter((x): x is string => typeof x === 'string' && x.length > 0).slice(-SVAR_MAX)
        : [];
    return {
        rsvpVisibleToFriends: synlig,
        goingEventIds: lista(user.goingEventIds),
        interestedEventIds: lista(user.interestedEventIds),
    };
}
