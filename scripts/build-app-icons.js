// Renders the home-screen PNG icons from icons/icon-512.svg (run after changing that SVG):
//   node scripts/build-app-icons.js
// The SVG's background is a rounded square; iOS and Android apply their own mask, so the script drops that
// rect and paints the same radial gradient full-bleed behind the artwork instead (no transparent corners, no
// seam). The artwork is shrunk so the masks don't clip the ears: a little for the iOS / plain icons, into the
// 80% safe zone for the maskable one.
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

const ICONS = path.resolve(__dirname, '..', 'icons');
const BG_RECT = '<rect width="512" height="512" rx="100" ry="100" fill="url(#bg)"/>';
const OUTPUTS = [
  { file: 'apple-touch-icon.png', size: 180, scale: 0.9 },
  { file: 'icon-192.png', size: 192, scale: 0.9 },
  { file: 'icon-512.png', size: 512, scale: 0.9 },
  { file: 'icon-maskable-512.png', size: 512, scale: 0.8 },
];

function pageHtml(src, size, scale) {
  const art = Math.round(size * scale);
  // Matches the SVG's radialGradient: centre 50% / 55%, radius 60% of the side, #1e2d4a -> #0a1628.
  const bg = `radial-gradient(circle ${Math.round(size * 0.6)}px at 50% 55%, #1e2d4a, #0a1628)`;
  return `<body style="margin:0;width:${size}px;height:${size}px;background:${bg};display:grid;place-items:center">
<img src="${src}" width="${art}" height="${art}"></body>`;
}

async function main() {
  const svg = fs.readFileSync(path.join(ICONS, 'icon-512.svg'), 'utf8');
  if (!svg.includes(BG_RECT)) throw new Error('icons/icon-512.svg background rect changed; update BG_RECT');
  const src = 'data:image/svg+xml;base64,' + Buffer.from(svg.replace(BG_RECT, '')).toString('base64');
  const browser = await chromium.launch();
  try {
    for (const { file, size, scale } of OUTPUTS) {
      const page = await browser.newPage({ viewport: { width: size, height: size } });
      await page.setContent(pageHtml(src, size, scale), { waitUntil: 'load' });
      await page.screenshot({ path: path.join(ICONS, file) });
      await page.close();
      console.log('wrote icons/' + file);
    }
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
