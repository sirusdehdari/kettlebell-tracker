// Mutation check for the program-update tests: each mutation breaks one piece
// of the new code in a scratch copy; the suite must fail for every one.
// Usage, from the repo root: node test/mutate.js [webapp, default the repo root] [backup.json]
// Runs the suite once per mutation, one process at a time, in a copy under the OS temp folder.
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const webapp = process.argv[2] || path.join(__dirname, '..');
const backup = process.argv[3];
const HERE = __dirname;

const MUTATIONS = [ // KARTA:test-mutationer
  ['updates never run', 'js/app.js', 'if (applied.has(update.id)) return;', 'return;'],
  ['steps never apply', 'js/app.js', 'try { applyProgramStep(program.schedule, step); }', 'try { }'],
  ['update not recorded (runs again)', 'js/app.js', '    applied.add(update.id);\n', '\n'],
  ['moveActivity does nothing', 'js/app.js', "    case 'moveActivity': {", "    case 'moveActivity-x': {"],
  ['memo not moved with the extra', 'js/app.js', 'if (day.memos[key]) { target.memos[key] = day.memos[key]; delete day.memos[key]; }', ''],
  ['ifHasActivity ignored', 'js/app.js', 'if (step.ifHasActivity && !step.ifHasActivity.some(id => has(day, id))) return;', ''],
  ['replaceExercise duplicates', 'js/app.js', 'if (exerciseIds.includes(step.to)) exerciseIds.splice(i, 1);\n      else {', '{'],
  ['no renumber after add', 'js/app.js', "      day.activities.push({ activityId: step.activityId, timing: step.timing || 'after', order: 0 });\n      renumber(day);", "      day.activities.push({ activityId: step.activityId, timing: step.timing || 'after', order: 0 });"],
  ['removal leaves the space', 'js/app.js', "const target = to === '' && text.includes(` ${from}`) ? ` ${from}` : from;", 'const target = from;'],
  ['activity how-to not refreshed', 'js/app.js', '    if (a.notes) mine.notes = a.notes;\n    else delete mine.notes;\n', ''],
  ['fresh install not marked', 'js/app.js', ', appliedUpdates: PROGRAM_UPDATES.map(u => u.id) }', ' }'],
  ['guard misses PROGRAM_UPDATES', 'js/app.js', 'typeof PROGRAM_UPDATES, ', ''],
  ['schema not bumped (no persist)', 'js/app.js', 'const SCHEMA_VERSION = 3;', 'const SCHEMA_VERSION = 2;'],
  ['Program 2 extras back on Thursday (seed)', 'js/seed-program.js', "  { dayKey: 'mon', activityId: 'copenhagen-plank'", "  { dayKey: 'thu', activityId: 'copenhagen-plank'"],
  ['Program 1 seed Sunday not as run', 'js/seed-program.js', "'halo-to-pullover-to-triceps-extension', 'pushup-ex'],", "'halo-to-pullover-to-triceps-extension', 'kb-pushups-on-ball'],"],
  ['update misses Program 2 Tuesday', 'js/seed-program.js', "{ programs: ['program-1', 'program-2'], day: 'tue', op: 'replaceActivity'", "{ programs: ['program-1'], day: 'tue', op: 'replaceActivity'"],
  ['bodyweight check off', 'js/app.js', 'weight: !isBodyweightOnly(ex)', 'weight: true'],
  ['memo not carried on rename', 'js/app.js', 'if (day.memos[from] && !day.memos[to]) day.memos[to] = day.memos[from];', ''],
  ['guard skips the seed check', 'js/app.js', " || !seedFilesBelongTogether()) {", ') {'],
  ['seed check ignores activities', 'js/app.js', '\n      && activityIds.every(id => ACTIVITIES[id]);', ';'],
  ['seed check ignores movements', 'js/app.js', 'return Object.values(EXERCISES).every(e => (e.movementIds || []).every(id => MOVEMENTS[id]))\n      && ', 'return ']
];

let caught = 0;
for (const [name, file, from, to] of MUTATIONS) {
  const dir = path.join(require('os').tmpdir(), 'kb-mutation-copy');
  fs.rmSync(dir, { recursive: true, force: true });
  fs.cpSync(webapp, dir, { recursive: true, filter: src => !src.includes(`${path.sep}.git`) });
  const f = path.join(dir, file);
  const src = fs.readFileSync(f, 'utf8');
  if (src.split(from).length !== 2) { console.log(`?? ${name}: pattern not found exactly once`); continue; }
  fs.writeFileSync(f, src.replace(from, () => to));
  let out = '';
  try { out = execFileSync('node', [path.join(HERE, 'test-migration.js'), dir, ...(backup ? [backup] : [])], { encoding: 'utf8', env: { ...process.env, KB_REPO: webapp } }); }
  catch (e) { out = (e.stdout || '') + (e.stderr || ''); }
  const failed = out.split('\n').filter(l => l.startsWith('FAIL ')).map(l => l.slice(5));
  if (failed.length) caught++;
  console.log(`${failed.length ? 'CAUGHT' : 'MISSED'} ${name}${failed.length ? ` (${failed.length}: ${failed[0]})` : ''}`);
}
fs.rmSync(path.join(require('os').tmpdir(), 'kb-mutation-copy'), { recursive: true, force: true });
console.log(`\n${caught}/${MUTATIONS.length} mutations caught`);
