/**
 * HOVERBUBBLANS BRO (#429, Josef 9/12: "den försvinner samtidigt som jag
 * flyttar musen dit, så jag hinner aldrig kunna klicka").
 *
 * Bubblan över en multibricka (#403) har klickbara symboler, men på vägen
 * från brickan upp till den passerar pekaren ofta en grannbricka: hovern
 * bytte då direkt till grannen (en bricka med ett event stängde bubblan, en
 * annan multibricka flyttade den). Samma knep som rullgardinsmenyer: så länge
 * pekaren är i triangeln mellan där den senast var på brickan och bubblans
 * nederkant är den på väg till bubblan, och bubblan står kvar. Går man
 * sidledes eller nedåt hamnar man utanför direkt, och hovern följer musen
 * mellan brickor som förut.
 *
 * Allt i kartcanvasens pixlar (y nedåt), samma som MapLibres e.point.
 */

export interface PeekPoint {
    x: number;
    y: number;
}

export interface PeekRect {
    left: number;
    right: number;
    top: number;
    bottom: number;
}

/** Luft runt bubblan och på triangelns bas: ett litet snett tag förbi
 *  kanten eller hörnet räknas fortfarande som på väg dit. */
export const PEEK_BRIDGE_PAD_PX = 12;

/** Triangelns spets sänks lite under punkten där pekaren lämnade brickan,
 *  så ett darr nedåt i första steget inte räknas som att man gått därifrån. */
export const PEEK_APEX_SLACK_PX = 6;

function cross(o: PeekPoint, u: PeekPoint, v: PeekPoint): number {
    return (u.x - o.x) * (v.y - o.y) - (u.y - o.y) * (v.x - o.x);
}

function inTriangle(p: PeekPoint, a: PeekPoint, b: PeekPoint, c: PeekPoint): boolean {
    const d1 = cross(a, b, p);
    const d2 = cross(b, c, p);
    const d3 = cross(c, a, p);
    const hasNeg = d1 < 0 || d2 < 0 || d3 < 0;
    const hasPos = d1 > 0 || d2 > 0 || d3 > 0;
    return !(hasNeg && hasPos);
}

/**
 * Är pekaren `p` på väg till bubblan `box`? `apex` = senaste punkten där
 * pekaren var på bubblans bricka. Sant i triangeln apex -> bubblans
 * nederkant (med luft) och precis runt själva bubblan.
 */
export function isHeadingToPeek(
    p: PeekPoint,
    apex: PeekPoint,
    box: PeekRect,
    pad: number = PEEK_BRIDGE_PAD_PX,
    slack: number = PEEK_APEX_SLACK_PX,
): boolean {
    if (p.x >= box.left - pad && p.x <= box.right + pad && p.y >= box.top - pad && p.y <= box.bottom + pad) {
        return true;
    }
    const a = { x: apex.x, y: apex.y + slack };
    const baseY = box.bottom + pad;
    // Spetsen ovanför basen (bubblan under brickan) - ingen triangel att gå i.
    if (a.y <= baseY) return false;
    return inTriangle(p, a, { x: box.left - pad, y: baseY }, { x: box.right + pad, y: baseY });
}

/**
 * KORRIDOREN TILL BUBBLAN (#429 andra varvet, Josef 9/12: "när jag hovrar så
 * försvinner den fortfarande"). Triangeln ovan räckte inte: pekaren lämnar
 * brickans träffyta bara ~6 px under bubblan (bubblan står HOVER_PEEK_GAP_PX
 * över brickans topp), så spetsen och basen hamnade på samma höjd och
 * triangeln blev platt. Och grannarnas träffytor (en cirkel på 34 px runt
 * varje kropp) överlappar, så hovern hoppade till en granne medan pekaren
 * fortfarande låg på brickans övre halva.
 *
 * Därför står bubblan också kvar i hela rektangeln som rymmer bubblan och
 * brickans kropp ner till dess mitt, med PEEK_BRIDGE_PAD_PX luft runt om -
 * vad som än ligger under. Varje väg från brickans övre halva till någon
 * symbol i bubblan går inom den. Under kroppens mitt och utanför sidorna
 * följer hovern grannarna som förut.
 */
export interface PeekBody {
    /** Kroppens mitt i x (skärm-px). */
    x: number;
    /** Kroppens mitt i y: korridoren slutar här. */
    mid: number;
    /** Halva kroppens bredd på skärmen. */
    halfW: number;
}

export function inPeekCorridor(p: PeekPoint, box: PeekRect, body: PeekBody, pad: number = PEEK_BRIDGE_PAD_PX): boolean {
    const left = Math.min(box.left, body.x - body.halfW) - pad;
    const right = Math.max(box.right, body.x + body.halfW) + pad;
    return p.x >= left && p.x <= right && p.y >= box.top - pad && p.y <= body.mid;
}

/** Ska bubblan stå kvar fast pekaren inte är på dess bricka? Triangeln eller korridoren. */
export function keepsPeek(p: PeekPoint, apex: PeekPoint, box: PeekRect, body: PeekBody | null): boolean {
    return isHeadingToPeek(p, apex, box) || (!!body && inPeekCorridor(p, box, body));
}
