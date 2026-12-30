import { ImageResponse } from 'next/og';
import { NextResponse } from 'next/server';
import { readFile } from 'fs/promises';
import path from 'path';
import { FRI_BILD_LUFT, friBildRuta, lasLoggskyltBild, LOGGSKYLT_BILD_TATHET, loggskyltSymbol, SPELHUS, SPELHUS_SYMBOL, spelhusHojd, spelhusSvg } from '@vadkul/kontrakt';
import { LOGGSKYLT_RITNING as R, loggskyltBildHojd } from '@/components/v2/v2MapLoggskyltar';
import { SIGN_INK } from '@/components/v2/v2MapPoiSignImages';
import { loggskyltNamnRader } from '@/utils/loggskyltNamn';

/**
 * Loggskylten som färdig bild (appen, #333): appens karta har ingen canvas,
 * så servern ritar samma skylt som webbens kartcanvas (v2MapLoggskyltar
 * ritaLoggskyltCanvas) med samma mått, lutning och färger, i
 * LOGGSKYLT_BILD_TATHET gånger måtten. Appen lägger bilden i kartan och
 * skalar ner den lika mycket.
 *
 * Adressen bär allt som ritas (kontraktets loggskyltBildHref), så ingen post
 * läses och CDN:en cachar bilden länge: en ny logga har en ny ?v= i sin
 * sökväg och därmed en ny adress. Loggan läses ur public/skyltloggor/, aldrig
 * från någon annan domän.
 *
 * Satori ritar inte WebP: en logga i WebP ritas därför som namnet tills den
 * läggs in som PNG eller JPG (granskningen, npm run skyltlogga).
 */
export const dynamic = 'force-dynamic';

const S = LOGGSKYLT_BILD_TATHET;
/** Plattan är bakad med luft för skuggan runt om (scripts/baka-skyltplattor.mjs). */
const PLATTA_LUFT = 3;

const CACHE = 'public, max-age=86400, s-maxage=2592000, immutable';

async function dataUrl(fil: string, mime: string): Promise<string | null> {
    try {
        return `data:${mime};base64,${(await readFile(fil)).toString('base64')}`;
    } catch {
        return null;
    }
}

/** Typsnittet till namnet (kartans canvas ritar systemets fetstil, 800). */
let typsnitt: Promise<Buffer | null> | null = null;
function lasTypsnitt(pub: string): Promise<Buffer | null> {
    typsnitt ??= readFile(path.join(pub, 'fonts', 'inter-800.ttf')).catch(() => null);
    return typsnitt;
}

export async function GET(request: Request) {
    const s = lasLoggskyltBild(new URL(request.url).searchParams);
    if (!s) return new NextResponse(null, { status: 400, headers: { 'Cache-Control': 'no-store' } });

    const pub = path.join(process.cwd(), 'public');
    const symbol = loggskyltSymbol(s);
    const platta = symbol ? await dataUrl(path.join(pub, 'skyltplattor', `${symbol}.png`), 'image/png') : null;
    const px = (v: number) => v * S;

    // Företagets spelhus (#488): kontraktets ritning, en bild per färg och symbol.
    if (s.hyrtHus) {
        const matt = { width: px(SPELHUS.bredd), height: px(spelhusHojd(!!symbol)) };
        const { x, y, sida, stolpe: p, hojd } = SPELHUS_SYMBOL;
        const svg = Buffer.from(spelhusSvg(s.hyrtHus.farg, S)).toString('base64');
        return new ImageResponse(
            <div style={{ width: '100%', height: '100%', display: 'flex', position: 'relative' }}>
                {symbol && (
                    <div style={{
                        position: 'absolute', left: px(p.x - 1), top: px(p.y), width: px(p.bredd + 2), height: px(p.hojd),
                        backgroundColor: '#9aa4b2', borderLeft: `${px(1)}px solid ${SIGN_INK}`, borderRight: `${px(1)}px solid ${SIGN_INK}`,
                    }} />
                )}
                {platta && (
                    <img
                        src={platta} alt="" width={px(sida + PLATTA_LUFT * 2)} height={px(sida + PLATTA_LUFT * 2)}
                        style={{ position: 'absolute', left: px(x - PLATTA_LUFT), top: px(y - PLATTA_LUFT) }}
                    />
                )}
                <img
                    src={`data:image/svg+xml;base64,${svg}`} alt="" width={px(SPELHUS.bredd)} height={px(SPELHUS.hojd)}
                    style={{ position: 'absolute', left: 0, top: symbol ? px(hojd) : 0 }}
                />
            </div>,
            { ...matt, headers: { 'Cache-Control': CACHE } },
        );
    }

    const medSymbol = !!symbol;
    const H = loggskyltBildHojd(medSymbol);
    const W = R.W;
    const cx = W / 2;
    const foot = H - R.FOOT_PAD;
    const symbolY = R.PAD;
    const boardY = medSymbol ? symbolY + R.SYMBOL + R.GAP : R.PAD;
    const boardX = R.PAD;
    const poleTop = medSymbol ? symbolY + R.SYMBOL / 2 : boardY + R.BOARD_H / 2;
    const iw = R.BOARD_W - R.BOARD_OUTLINE * 2;
    const ih = R.BOARD_H - R.BOARD_OUTLINE * 2;

    // Loggan: bara PNG och JPG (satori). Sökvägen är redan prövad mot LOGGA_MAPP.
    let logga: string | null = null;
    if (s.logga) {
        const fil = s.logga.split('?')[0].replace(/^\/skyltloggor\//, '');
        const ext = fil.split('.').pop()?.toLowerCase();
        const mime = ext === 'png' ? 'image/png' : ext === 'jpg' || ext === 'jpeg' ? 'image/jpeg' : null;
        if (mime) logga = await dataUrl(path.join(pub, 'skyltloggor', fil), mime);
    }
    // En egen bild i sin egen form (#504): ingen tavla, stående på platsen.
    if (logga && s.loggaFri) {
        const matt = { width: SPELHUS.bredd * S, height: SPELHUS.hojd * S };
        // Satori centrerar bilden i höjdled: måtten ur PNG-huvudet ställer den på marken.
        const huvud = Buffer.from(logga.slice(logga.indexOf(',') + 1, logga.indexOf(',') + 45), 'base64');
        const png = huvud.toString('latin1', 1, 4) === 'PNG';
        const r = (png && friBildRuta(huvud.readUInt32BE(16), huvud.readUInt32BE(20)))
            || { x: FRI_BILD_LUFT, y: FRI_BILD_LUFT, bredd: SPELHUS.bredd - FRI_BILD_LUFT * 2, hojd: SPELHUS.hojd - FRI_BILD_LUFT * 2 };
        return new ImageResponse(
            <div style={{ width: '100%', height: '100%', display: 'flex', position: 'relative' }}>
                <img src={logga} alt="" width={px(r.bredd)} height={px(r.hojd)} style={{ position: 'absolute', left: px(r.x), top: px(r.y), objectFit: 'contain' }} />
            </div>,
            { ...matt, headers: { 'Cache-Control': CACHE } },
        );
    }
    const botten = logga && s.loggaLjus ? R.MÖRK_BOTTEN : '#ffffff';
    const fyll = !!logga && s.loggaFyll === true;
    // Namnet bryts och krymper som på kartans canvas (utils/loggskyltNamn).
    const namn = loggskyltNamnRader(s.namn, iw - R.LOGO_PAD * 2, R.NAMN_STORLEKAR, R.NAMN_RADER, ih - 2);
    const font = await lasTypsnitt(pub);

    return new ImageResponse(
        (
            <div style={{ width: '100%', height: '100%', display: 'flex', position: 'relative' }}>
                {/* Hela skylten lutar runt foten, som på kartan. */}
                <div style={{
                    position: 'absolute', left: 0, top: 0, width: px(W), height: px(H), display: 'flex',
                    transform: `rotate(${R.TILT_GRADER}deg)`, transformOrigin: `${px(cx)}px ${px(foot)}px`,
                }}>
                    {/* Stolpen */}
                    <div style={{
                        position: 'absolute', left: px(cx - R.POLE_W / 2 - 1), top: px(poleTop),
                        width: px(R.POLE_W + 2), height: px(foot - poleTop + 1), borderRadius: px(2), backgroundColor: SIGN_INK,
                    }} />
                    <div style={{
                        position: 'absolute', left: px(cx - R.POLE_W / 2), top: px(poleTop),
                        width: px(R.POLE_W), height: px(foot - poleTop), borderRadius: px(1.5), backgroundColor: '#9aa4b2',
                    }} />
                    {/* Tavlan: mörk kontur med mjuk skugga */}
                    <div style={{
                        position: 'absolute', left: px(boardX), top: px(boardY), width: px(R.BOARD_W), height: px(R.BOARD_H),
                        borderRadius: px(6), backgroundColor: SIGN_INK, boxShadow: `0 ${px(2)}px ${px(3)}px rgba(15,23,42,0.4)`,
                    }} />
                    <div style={{
                        position: 'absolute', left: px(boardX + R.BOARD_OUTLINE), top: px(boardY + R.BOARD_OUTLINE),
                        width: px(iw), height: px(ih), borderRadius: px(4.5), backgroundColor: botten, overflow: 'hidden',
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                        padding: logga ? (fyll ? 0 : px(R.LOGO_PAD)) : `${px(1)}px ${px(R.LOGO_PAD)}px`,
                    }}>
                        {logga ? (
                            <img
                                src={logga}
                                alt=""
                                width={fyll ? px(iw) : px(iw - R.LOGO_PAD * 2)}
                                height={fyll ? px(ih) : px(ih - R.LOGO_PAD * 2)}
                                style={{ objectFit: fyll ? 'cover' : 'contain', width: '100%', height: '100%' }}
                            />
                        ) : (
                            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                                {namn.rader.map((rad, i) => (
                                    <div key={i} style={{
                                        display: 'flex', color: SIGN_INK, fontSize: px(namn.storlek), fontWeight: 800,
                                        lineHeight: 1.15, whiteSpace: 'nowrap', fontFamily: 'Inter',
                                    }}>
                                        {rad}
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>
                    {/* Matsymbolen överst (inte en egen nål) */}
                    {platta && (
                        <img
                            src={platta}
                            alt=""
                            width={px(R.SYMBOL + PLATTA_LUFT * 2)}
                            height={px(R.SYMBOL + PLATTA_LUFT * 2)}
                            style={{ position: 'absolute', left: px(cx - R.SYMBOL / 2 - PLATTA_LUFT), top: px(symbolY - PLATTA_LUFT) }}
                        />
                    )}
                </div>
            </div>
        ),
        {
            width: px(W),
            height: px(H),
            headers: { 'Cache-Control': CACHE },
            ...(font ? { fonts: [{ name: 'Inter', data: font, weight: 800 as const, style: 'normal' as const }] } : {}),
        },
    );
}
