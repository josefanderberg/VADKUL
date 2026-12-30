/**
 * Bakar skyltsymbolerna (kontraktets SKYLT_SYMBOLER) till PNG med kartans egen
 * ritkod (drawSignPlate i components/v2/v2MapPoiSignImages.ts), till
 * loggskylten som färdig bild (api/skyltar/bild, appen #333). Servern har
 * ingen canvas, så plattan läggs in som bild ovanför tavlan.
 *
 * Kör från apps/web när vägmärket ändrats:
 *   node scripts/baka-skyltplattor.mjs
 * Kräver huvudrepots node_modules (esbuild + puppeteer).
 */
import { Buffer } from 'node:buffer';
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Samma täthet som bilden (kontraktets LOGGSKYLT_BILD_TATHET). */
const TÄTHET = 3;
/** Plattans storlek ovanför tavlan (v2MapLoggskyltar SYMBOL) och luft för skuggan. */
const STORLEK = 20;
const LUFT = 3;

const webRot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const huvudRot = resolve(webRot, '../..');
const req = createRequire(join(huvudRot, 'package.json'));
const esbuild = req('esbuild');
const puppeteer = req('puppeteer');

const bundle = await esbuild.build({
    stdin: {
        contents: `
            import { drawSignPlate } from './components/v2/v2MapPoiSignImages';
            import { SKYLT_SYMBOLER } from '@vadkul/kontrakt';
            window.__baka = { drawSignPlate, SKYLT_SYMBOLER };
        `,
        resolveDir: join(webRot, 'src'),
        loader: 'ts',
    },
    bundle: true,
    write: false,
    format: 'iife',
    platform: 'browser',
    alias: {
        '@': join(webRot, 'src'),
        '@vadkul/kontrakt': join(huvudRot, 'packages/kontrakt/src/index.ts'),
    },
    loader: { '.png': 'empty', '.svg': 'empty', '.jpg': 'empty' },
    nodePaths: [join(huvudRot, 'node_modules')],
});

// Puppeteers egen Chrome, annars den installerade (channel chrome).
const browser = await puppeteer.launch({ headless: true }).catch(() => puppeteer.launch({ headless: true, channel: 'chrome' }));
try {
    const page = await browser.newPage();
    await page.setContent('<!doctype html><meta charset="utf-8"><body></body>');
    await page.addScriptTag({ content: bundle.outputFiles[0].text });
    const bilder = await page.evaluate((täthet, storlek, luft) => {
        return window.__baka.SKYLT_SYMBOLER.map(nyckel => {
            const sida = storlek + luft * 2;
            const cv = document.createElement('canvas');
            cv.width = sida * täthet;
            cv.height = sida * täthet;
            const ctx = cv.getContext('2d');
            ctx.scale(täthet, täthet);
            window.__baka.drawSignPlate(ctx, luft, luft, storlek, nyckel);
            return { nyckel, png: cv.toDataURL('image/png') };
        });
    }, TÄTHET, STORLEK, LUFT);
    const mapp = join(webRot, 'public/skyltplattor');
    mkdirSync(mapp, { recursive: true });
    for (const b of bilder) writeFileSync(join(mapp, `${b.nyckel}.png`), Buffer.from(b.png.split(',')[1], 'base64'));
    console.log(`${bilder.length} plattor bakade (${STORLEK}+${LUFT * 2} px, ${TÄTHET}x) i public/skyltplattor/`);
} finally {
    await browser.close();
}
