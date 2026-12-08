'use client';

import { Plus } from 'lucide-react';
import HoverLabel from './HoverLabel';

interface CreateEventButtonProps {
    creationMode?: 'idle' | 'placing' | 'editing';
    /** false → knappen renderas inte alls (shop-flaggan "Skapa event" av). */
    enabled?: boolean;
    onStartCreate?: () => void;
    /** Visningsrundan efter veckoblinken (Josef 10/9): true i 4 s → knappen
     *  står i sitt hover-läge (större + etiketten framme). */
    hint?: boolean;
}

/**
 * Skapa/tipsa/önska — RUND +-KNAPP OVANFÖR DAGVÄLJARENS HÖGERKOLUMN (ägarbeslut
 * 7/10 kväll: "lägg till symbolen som ett plus på motsvarande sida som den
 * reset knappen. alltså ovanför åt höger om dagsväljaren" — spegelbild av ↺,
 * som står ovanför bakåtpilen till vänster). Renderas INUTI väljarens relativa
 * container i page.tsx (absolute bottom-full right-0), med samma tryckyte-
 * recept som väljarens cirklar: osynlig 66px-knapp, cirkeln på ett inre spann.
 * Historik: "+ Lägg till"-pill uppe till höger 7/10 (hörnet ägs nu av
 * filterknappen), under profilknappen 24/9-7/10 (och 14/8-15/9), botten-
 * dockans vänstra hörn 15/9-24/9. Formspråket: blå gradient, gul kant, STILL
 * (guld-glöden riven 29/9 — lägg inte tillbaka den).
 *
 * Knappen startar bara platsvalet och syns inte medan det eller formuläret
 * är öppet (#375, 8/12): brickan i kartans mitt och dess "Välj här" bor i
 * PlacePicker. Förr föll plusset självt till mitten och blev bekräfta-bocken.
 */
export default function CreateEventButton({
    creationMode = 'idle',
    enabled = true,
    onStartCreate,
    hint = false,
}: CreateEventButtonProps) {
    if (creationMode !== 'idle' || !enabled) return null;

    const label = 'Skapa event, tipsa eller önska';

    return (
        <>
            {/* Samma frikoppling av träffyta och utseende som väljarens
                cirklar (2c i page.tsx): knappen är en osynlig 66×66-kolumn,
                cirkeln (56px) sitter på det inre spannet. bottom-full right-0
                = rakt ovanför framåtpilen, i lod — spegelbilden av ↺. */}
            <button
                type="button"
                onClick={() => onStartCreate?.()}
                aria-label={`Lägg till: ${label}`}
                title={label}
                className="peer group pointer-events-auto absolute bottom-full right-0 flex h-[66px] w-[66px] items-center justify-center outline-none"
            >
                <span className={`flex h-14 w-14 items-center justify-center rounded-full bg-gradient-to-br from-[#006AA7] via-[#005590] to-[#003C66] border-2 border-[#FECC02] text-white shadow-lg transition-transform duration-200 ${hint ? 'scale-110' : 'group-hover:scale-110'} group-active:scale-95 group-focus-visible:ring-2 group-focus-visible:ring-white/70`}>
                    <Plus size={24} strokeWidth={3} className="text-[#FECC02] shrink-0" />
                </span>
            </button>
            {/* Etiketten ovanför cirkeln: visningsrundans create-steg. */}
            <HoverLabel show={hint} className="absolute bottom-full right-0 mb-[66px]">
                {label}
            </HoverLabel>
        </>
    );
}
