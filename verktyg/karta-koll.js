// Kontrollerar KARTA.md mot koden, åt båda håll. Inga beroenden.
// Körs från repots rot: node verktyg/karta-koll.js   (ska ge 0 fel)
// - varje KARTA:-tagg som kartan nämner finns på exakt ett ställe i koden
// - varje KARTA:-tagg i koden står i kartan
// - varje fil som kartan nämner inom `...` finns
// - varje beslutsnummer (B1, B2 ...) som kartan nämner finns i BESLUT.md
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const SKIP_DIRS = new Set(['.git', 'node_modules', 'icons']);
const SKIP_FILES = new Set(['KARTA.md', 'BESLUT.md', path.join('verktyg', 'karta-koll.js')]);
const TAG = /KARTA:([a-z0-9-]+)/g;

function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) { if (!SKIP_DIRS.has(e.name)) walk(full, out); }
    else if (/\.(js|css|html|json|md)$/.test(e.name)) out.push(full);
  }
  return out;
}

const errors = [];
const codeTags = {}; // tag -> ["fil:rad", ...]
for (const file of walk(root)) {
  const rel = path.relative(root, file);
  if (SKIP_FILES.has(rel)) continue;
  fs.readFileSync(file, 'utf8').split('\n').forEach((line, i) => {
    for (const m of line.matchAll(TAG)) (codeTags[m[1]] = codeTags[m[1]] || []).push(`${rel}:${i + 1}`);
  });
}

const map = fs.readFileSync(path.join(root, 'KARTA.md'), 'utf8');
const mapTags = new Set([...map.matchAll(TAG)].map(m => m[1]));

for (const tag of mapTags) {
  if (!codeTags[tag]) errors.push(`Kartan nämner KARTA:${tag}, men taggen finns inte i koden`);
}
for (const [tag, places] of Object.entries(codeTags)) {
  if (places.length > 1) errors.push(`KARTA:${tag} står på flera ställen: ${places.join(', ')}`);
  if (!mapTags.has(tag)) errors.push(`KARTA:${tag} (${places[0]}) saknas i kartan`);
}

// Filer inom backticks: allt som slutar på en filändelse (.js, .css, .html, .md, .json, .png) eller på /
for (const m of map.matchAll(/`([^`\s]+)`/g)) {
  const p = m[1];
  if (p.startsWith('KARTA:') || !/(\w\.(js|css|html|md|json|png)|\/)$/.test(p) || /[*<>]/.test(p)) continue;
  if (!fs.existsSync(path.join(root, p))) errors.push(`Kartan nämner \`${p}\`, men filen finns inte`);
}

const decisions = fs.existsSync(path.join(root, 'BESLUT.md')) ? fs.readFileSync(path.join(root, 'BESLUT.md'), 'utf8') : '';
const known = new Set([...decisions.matchAll(/^## (B\d+)\b/gm)].map(m => m[1]));
for (const m of new Set([...map.matchAll(/\b(B\d+)\b/g)].map(x => x[1]))) {
  if (!known.has(m)) errors.push(`Kartan nämner ${m}, men det finns inte i BESLUT.md`);
}

if (errors.length) {
  console.log(errors.map(e => `FEL: ${e}`).join('\n'));
  console.log(`\n${errors.length} fel`);
  process.exitCode = 1;
} else {
  console.log(`0 fel (${Object.keys(codeTags).length} taggar, ${known.size} beslut)`);
}
