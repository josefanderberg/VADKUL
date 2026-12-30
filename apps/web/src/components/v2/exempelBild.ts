'use client';

import { useAuth } from '@/context/AuthContext';
import { EXEMPEL_BILD } from '@/utils/skyltUtkast';

/** Exemplet på en egen bild: ens profilbild (Josef 30/12), annars VADKULs moln. Bara visning, köps aldrig. */
export function useExempelBild(): { url: string; profil: boolean } {
    const { user } = useAuth();
    const foto = user && !user.isAnonymous ? user.photoURL : null;
    return { url: foto || EXEMPEL_BILD, profil: !!foto };
}
