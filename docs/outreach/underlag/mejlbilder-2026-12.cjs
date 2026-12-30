/**
 * Bilderna till nyårsmejlet (#512). Kör från repots rot:
 *   node docs/outreach/underlag/mejlbilder-2026-12.cjs <mapp med skärmdumpar>
 * Mappen: a.png (kartan 640x560), kort.png och lista.png (mobil 430x900),
 * hus.png (640x700), alla i 2x från vadkul.se, och moln-utblast.png från
 * nyarsmoln-2026-12.cjs.
 */
const sharp = require('sharp');
const path = require('path');
const IN = process.argv[2];
if (!IN) throw new Error('Ange mappen med skärmdumparna');
const UT = path.join(__dirname, '../../../apps/web/public/mejl/2026-12');
const f = n => path.join(IN, n);
const jpg = (s, n) => s.jpeg({ quality: 84, mozjpeg: true }).toFile(path.join(UT, n));

(async () => {
  // Toppen: molnet på ljusblå platta med konfetti (räknad spridning, inte slumpad).
  const W = 1152, H = 660, FÄRG = ['#fecc02', '#006aa7', '#5b9bd5', '#fecc02', '#ffffff'];
  const bitar = Array.from({ length: 64 }, (_, i) => {
    const x = ((i * 0.5698) % 1) * W, y = ((i * 0.7549 + 0.3) % 1) * H;
    return `<rect x="${x}" y="${y}" width="${11 + i % 3 * 4}" height="${20 + i % 4 * 4}" rx="4" fill="${FÄRG[i % 5]}" transform="rotate(${i * 47 % 180} ${x} ${y})"/>`;
  }).join('');
  const moln = await sharp(f('moln-utblast.png')).resize({ height: 600 }).toBuffer({ resolveWithObject: true });
  await jpg(sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><rect width="${W}" height="${H}" fill="#d9edfa"/>${bitar}</svg>`))
    .composite([{ input: moln.data, left: Math.round((W - moln.info.width) / 2), top: 30 }]), 'gott-nytt-ar.jpg');

  await jpg(sharp(f('a.png')).extract({ left: 0, top: 0, width: 1280, height: 890 }).resize(1152), 'kartan-bilder.jpg');

  // Kortet och listan bredvid varandra, rundade som två telefoner.
  const b = 556, h = 1100, mask = Buffer.from(`<svg width="${b}" height="${h}"><rect width="${b}" height="${h}" rx="40"/></svg>`);
  const ram = Buffer.from(`<svg width="${b}" height="${h}"><rect x="2" y="2" width="${b - 4}" height="${h - 4}" rx="38" fill="none" stroke="#cbd5e1" stroke-width="4"/></svg>`);
  const tel = n => sharp(f(n)).resize({ width: b }).extract({ left: 0, top: 0, width: b, height: h })
    .composite([{ input: mask, blend: 'dest-in' }, { input: ram }]).png().toBuffer();
  await jpg(sharp({ create: { width: 1152, height: h, channels: 3, background: '#ffffff' } })
    .composite([{ input: await tel('kort.png'), left: 0, top: 0 }, { input: await tel('lista.png'), left: 1152 - b, top: 0 }]), 'kort-och-lista.jpg');

  await jpg(sharp(f('hus.png')).extract({ left: 0, top: 440, width: 1280, height: 960 }).resize(1152), 'eget-hus.jpg');
})();
