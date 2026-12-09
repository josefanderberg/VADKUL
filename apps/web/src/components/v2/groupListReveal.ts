/**
 * DEN MARKERADE RADEN RULLAS FRAM I VÄLJARLISTAN (#431, Josef 9/12: "sen måste
 * ju eventkortet scrollas ner så att man ser eventet i listan samtidigt").
 *
 * Stegar man i högen (kortets pager eller Nästa på kartans markör) ska kortet
 * rulla precis så mycket att den markerade raden syns: ingenting om den redan
 * syns, annars ner tills raden står ovanför kortets nederkant eller upp tills
 * den står under de klistrade rubrikerna. Står raden högre än ytan vinner dess
 * överkant.
 *
 * Allt i skärmens pixlar (getBoundingClientRect). Returnerar hur mycket
 * scrollcontainern ska rulla: positivt = nedåt, negativt = uppåt.
 */

export interface RevealSpan {
    top: number;
    bottom: number;
}

/** Luft mellan raden och ytans kant när den rullats fram. */
export const GROUP_LIST_REVEAL_MARGIN_PX = 8;

export function revealScrollDelta(
    row: RevealSpan,
    view: RevealSpan,
    margin: number = GROUP_LIST_REVEAL_MARGIN_PX,
): number {
    if (view.bottom - view.top <= 0) return 0;
    const up = row.top - (view.top + margin);
    if (up < 0) return up;
    const down = row.bottom - (view.bottom - margin);
    if (down > 0) return Math.min(down, up);
    return 0;
}
