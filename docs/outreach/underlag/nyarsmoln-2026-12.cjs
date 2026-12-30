/**
 * Ritar nyårsmolnet (#511, #512): appens moln (vadkul-app splash-icon.png) med
 * festhatt och blåsa i samma tecknade stil. Kör från repots rot:
 *   node docs/outreach/underlag/nyarsmoln-2026-12.cjs <utmapp>
 * Skriver moln-hoprullad.png, moln-utblast.png (genomskinliga, samma ruta).
 */
const sharp = require('sharp');
const path = require('path');
const ut = process.argv[2];
if (!ut) throw new Error('Ange utmapp');
const MOLN = path.join(__dirname, '../../../vadkul-app/assets/images/splash-icon.png');
const W = 1320, H = 1080, DX = 40, DY = 340; // molnets plats i rutan (1024 x ~716)
const BLÅ = '#5b9bd5', MÖRK = '#006aa7', GUL = '#fecc02';

// Hatten: ritad rakt upp runt (0,0) = brättets mitt, lutad på molnets topp.
const hatt = `
<g transform="translate(${DX + 470} ${DY + 38}) rotate(-9)">
  <defs><clipPath id="kon"><path d="M -128 0 Q 0 46 128 0 L 10 -262 Q 0 -278 -10 -262 Z"/></clipPath></defs>
  <g clip-path="url(#kon)">
    <rect x="-140" y="-290" width="280" height="340" fill="${MÖRK}"/>
    <g stroke="${GUL}" stroke-width="30" fill="none">
      <path d="M -150 -10 L 150 -110"/><path d="M -150 -100 L 150 -200"/><path d="M -150 -190 L 150 -290"/><path d="M -150 80 L 150 -20"/>
    </g>
    <path d="M -128 0 L -10 -262 L -40 -262 L -170 0 Z" fill="#fff" opacity=".18" transform="translate(34 0)"/>
  </g>
  <path d="M -128 0 Q 0 46 128 0 L 10 -262 Q 0 -278 -10 -262 Z" fill="none" stroke="${BLÅ}" stroke-width="16" stroke-linejoin="round"/>
  <g stroke="${GUL}" stroke-width="15" stroke-linecap="round">
    ${[0, 30, 60, 90, 120, 150].map(a => `<path d="M -46 0 L 46 0" transform="translate(0 -276) rotate(${a})"/>`).join('')}
  </g>
  <circle cx="0" cy="-276" r="20" fill="#fff"/>
</g>`;

const MUN = [DX + 636, DY + 462];
function blåsa(utblåst) {
  const rör = `<path d="M -16 -15 L 92 -27 L 92 27 L -16 15 Z" fill="${GUL}" stroke="${BLÅ}" stroke-width="12" stroke-linejoin="round"/>`;
  const rand = (x) => `<path d="M ${x} -40 L ${x + 34} -40 L ${x + 22} 40 L ${x - 12} 40 Z" fill="${GUL}"/>`;
  if (utblåst) return `
<g transform="translate(${MUN}) rotate(-8)">
  <defs><clipPath id="remsa"><path d="M 92 -34 L 500 -34 L 500 34 L 92 34 Z"/></clipPath></defs>
  <path d="M 500 0 m -4 -34 a 58 58 0 1 1 -40 100 a 36 36 0 0 1 48 -52" fill="none" stroke="${BLÅ}" stroke-width="40" stroke-linecap="round"/>
  <path d="M 500 0 m -4 -20 a 46 46 0 1 1 -32 78" fill="none" stroke="${MÖRK}" stroke-width="20" stroke-linecap="round"/>
  <g clip-path="url(#remsa)"><rect x="92" y="-40" width="420" height="80" fill="${MÖRK}"/>${[120, 200, 280, 360, 440].map(rand).join('')}</g>
  <path d="M 92 -34 L 500 -34 M 500 34 L 92 34 L 92 -34" fill="none" stroke="${BLÅ}" stroke-width="12" stroke-linejoin="round" stroke-linecap="round"/>
  ${rör}
</g>`;
  return `
<g transform="translate(${MUN}) rotate(-8)">
  <circle cx="142" cy="24" r="60" fill="${MÖRK}" stroke="${BLÅ}" stroke-width="12"/>
  <path d="M 142 24 m 0 -6 a 12 12 0 1 1 -14 14 a 28 28 0 1 1 42 14 a 42 42 0 1 1 8 -58" fill="none" stroke="${GUL}" stroke-width="11" stroke-linecap="round"/>
  ${rör}
</g>`;
}

(async () => {
  for (const [namn, u] of [['moln-hoprullad', false], ['moln-utblast', true]]) {
    const svg = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">${hatt}${blåsa(u)}</svg>`);
    const hel = await sharp({ create: { width: W, height: H, channels: 4, background: '#0000' } })
      .composite([{ input: MOLN, left: DX, top: DY }, { input: svg, left: 0, top: 0 }]).png().toBuffer();
    await sharp(hel).resize(792).png({ compressionLevel: 9 }).toFile(path.join(ut, namn + '.png'));
  }
})();
