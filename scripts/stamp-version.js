// Run by .github/workflows/deploy.yml only, on its throwaway checkout: node scripts/stamp-version.js <number> <YYYY-MM-DD>
// Writes the version into index.html and version.json, and ?v=<number> onto every local script and stylesheet link, so a cached file of an older
// version is never mixed with a new page. js/app/version.js reads both.
const fs = require('node:fs');
const path = require('node:path');

const META = '<meta name="app-version" content="">';

function stampHtml(html, number, date) {
  if (!/^[1-9]\d*$/.test(number) || !/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error(`Bad version: "${number} ${date}"`);
  if (html.split(META).length !== 2) throw new Error(`index.html must have exactly one ${META}`);
  return html.replace(META, `<meta name="app-version" content="${number} ${date}">`)
    .replace(/(<(?:script|link)\b[^>]*\b(?:src|href)=")((?:(?:js|css)\/[^"?]+|config)\.(?:js|css))"/g, `$1$2?v=${number}"`);
}

function main([number, date]) {
  const root = path.resolve(__dirname, '..');
  const page = path.join(root, 'index.html');
  fs.writeFileSync(page, stampHtml(fs.readFileSync(page, 'utf8'), number, date));
  fs.writeFileSync(path.join(root, 'version.json'), `${JSON.stringify({ version: `${number} ${date}` })}\n`);
  process.stdout.write(`Stamped version ${number} (${date})\n`);
}

if (require.main === module) main(process.argv.slice(2));
module.exports = { stampHtml };
