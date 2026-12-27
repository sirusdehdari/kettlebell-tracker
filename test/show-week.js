// Prints both programs' weeks as the owner will see them after loading the
// given stored data with the given webapp. Usage: node test/show-week.js <webapp> <stored.json> [via-commit]
// via-commit: first open the data with that earlier release (e.g. 0e43673), like a phone that already updated once.
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { execFileSync } = require('child_process');
const [dir, storedPath, via] = process.argv.slice(2);
const FILES = ['muscles', 'seed-movements', 'seed-activities', 'seed-program', 'coverage', 'warnings', 'bodymap', 'icons', 'app'];
function run(codeFor, raw) { // KARTA:test-visa-vecka
  const store = new Map([['kbapp_state_v1', raw]]);
  const el = () => ({ innerHTML: '', style: {}, dataset: {}, classList: { add() {}, remove() {}, contains: () => false }, addEventListener() {}, querySelector: () => el(), querySelectorAll: () => [] });
  const sb = {
    localStorage: { getItem: k => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k) },
    document: { addEventListener() {}, getElementById: () => el(), querySelector: () => null, querySelectorAll: () => [], body: { style: {} } },
    window: { addEventListener() {}, scrollTo() {} }, navigator: {}, alert() {}, confirm: () => true, console
  };
  vm.createContext(sb);
  FILES.forEach(f => vm.runInContext(codeFor(f), sb, { filename: f }));
  return { store, sb };
}
let raw = fs.readFileSync(storedPath, 'utf8');
if (via) raw = run(f => { try { return execFileSync('git', ['show', `${via}:js/${f}.js`], { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }); } catch (e) { return ''; } }, raw).store.get('kbapp_state_v1');
const { store } = run(f => fs.readFileSync(path.join(dir, 'js', `${f}.js`), 'utf8'), raw);
const s = JSON.parse(store.get('kbapp_state_v1'));
console.log(`stored schema ${s.meta.schemaVersion}, updates ${JSON.stringify(s.meta.appliedUpdates)}, history ${s.history.length}`);
for (const p of s.programs) {
  console.log(`\n===== ${p.name}`);
  for (const d of ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']) {
    const day = p.schedule[d];
    const ex = day.complex ? `${day.complex.targetWeightKg}kg${day.complex.positionOverride ? ' ' + day.complex.positionOverride : ''}: ` + day.complex.exerciseIds.map(id => (s.exercises[id] || { name: '??' + id }).name).join(' | ') : '—';
    const acts = day.activities.map(a => `${(s.activities[a.activityId] || { name: '??' + a.activityId }).name}${a.timing === 'standalone' ? '' : ` (${a.timing})`}`).join(', ');
    console.log(`${d.toUpperCase()}  ${ex}\n     extras: ${acts || '—'}\n     note: ${day.notes || '—'}${day.complex && day.complex.focusNote ? `\n     focus: ${day.complex.focusNote}` : ''}`);
  }
}
