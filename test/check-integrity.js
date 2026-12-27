// Seed-data integrity + Program 2 hard-rule checks. Usage, from the repo root: node test/check-integrity.js [webapp dir, default the repo root]
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const dir = process.argv[2] || path.join(__dirname, '..');
const files = ['muscles', 'seed-movements', 'seed-activities', 'seed-program', 'coverage', 'warnings', 'bodymap'].map(f => `js/${f}.js`);
const problems = []; // KARTA:test-integritet

// Duplicate object keys (JS would silently keep the last one), checked per
// top-level `const X = {` block — the same day keys legitimately appear in
// both WEEKLY_SCHEDULE and PROGRAM_2_COMPLEXES.
['js/seed-movements.js', 'js/seed-activities.js', 'js/seed-program.js'].forEach(f => {
  const src = fs.readFileSync(path.join(dir, f), 'utf8');
  src.split(/^const /m).slice(1).forEach(block => {
    const name = block.split(/\s/)[0];
    const seen = {};
    const re = /^\s{2}(?:'([\w-]+)'|"([\w-]+)"|(\w[\w-]*)):\s*\{/gm;
    let m;
    while ((m = re.exec(block))) { const k = m[1] || m[2] || m[3]; seen[k] = (seen[k] || 0) + 1; }
    Object.entries(seen).filter(([, c]) => c > 1).forEach(([k, c]) => problems.push(`${f} ${name}: key "${k}" appears ${c} times`));
  });
});

const sb = {};
vm.createContext(sb);
vm.runInContext(files.map(f => fs.readFileSync(path.join(dir, f), 'utf8')).join('\n;\n') +
  '\n;this.S = { MOVEMENTS, ACTIVITIES, EXERCISES, WEEKLY_SCHEDULE, PENDING_CHANGES_SEED, PROGRAM_2_COMPLEXES, PROGRAM_2_ACTIVITY_CHANGES, PROGRAM_2_DAY_NOTES, PROGRAM_UPDATES, MUSCLE_KEYS, EQUIPMENT_TYPES, BODY_POSITIONS, ACTIVITY_CATEGORIES, IMPACT_LEVELS, DAY_ORDER }; this.svg = renderBodyMapSVG();', sb);
const S = JSON.parse(JSON.stringify(sb.S));
const has = (arr, v) => arr.includes(v);

Object.values(S.MOVEMENTS).forEach(m => {
  [...m.primaryMuscles, ...m.secondaryMuscles].forEach(k => { if (!has(S.MUSCLE_KEYS, k)) problems.push(`movement ${m.id}: bad muscle ${k}`); });
  if (!has(S.EQUIPMENT_TYPES, m.equipment)) problems.push(`movement ${m.id}: bad equipment ${m.equipment}`);
  if (!has(S.BODY_POSITIONS, m.position)) problems.push(`movement ${m.id}: bad position ${m.position}`);
});
Object.values(S.ACTIVITIES).forEach(a => {
  [...a.primaryMuscles, ...a.secondaryMuscles].forEach(k => { if (!has(S.MUSCLE_KEYS, k)) problems.push(`activity ${a.id}: bad muscle ${k}`); });
  if (!has(S.ACTIVITY_CATEGORIES, a.category)) problems.push(`activity ${a.id}: bad category`);
  if (!has(S.IMPACT_LEVELS, a.impactLevel)) problems.push(`activity ${a.id}: bad impact`);
  ['weight', 'reps', 'duration', 'distance', 'pace'].forEach(f => { if (typeof a.logFields[f] !== 'boolean') problems.push(`activity ${a.id}: logFields.${f} not boolean`); });
});
Object.values(S.EXERCISES).forEach(e => {
  e.movementIds.forEach(m => { if (!S.MOVEMENTS[m]) problems.push(`exercise ${e.id}: missing movement ${m}`); });
  if (e.replacesExerciseId && !S.EXERCISES[e.replacesExerciseId]) problems.push(`exercise ${e.id}: bad replacesExerciseId`);
});
S.DAY_ORDER.forEach(d => {
  const day = S.WEEKLY_SCHEDULE[d];
  if (day.complex) day.complex.exerciseIds.forEach(id => { if (!S.EXERCISES[id]) problems.push(`P1 ${d}: missing exercise ${id}`); });
  day.activities.forEach(a => { if (!S.ACTIVITIES[a.activityId]) problems.push(`P1 ${d}: missing activity ${a.activityId}`); });
});

// Program 2 hard rules.
const FORBIDDEN = { snatch: 'snatch', 'push-press': 'one-arm rack', 'bottoms-up-press': 'one-arm rack', windmill: 'one-arm overhead', 'turkish-get-up': 'one-arm overhead', 'kb-pushup': 'pushup on a bell', 'renegade-row': 'body weight on bells', 'rack-hold': 'rack' };
const seedV1 = id => !(S.EXERCISES[id] && S.EXERCISES[id].seedVersion >= 2);
Object.entries(S.PROGRAM_2_COMPLEXES).forEach(([d, c]) => {
  if (!has(S.DAY_ORDER, d)) problems.push(`P2: bad day ${d}`);
  if (c.exerciseIds.length < 4 || c.exerciseIds.length > 6) problems.push(`P2 ${d}: ${c.exerciseIds.length} exercises (4-6)`);
  if (!(c.targetWeightKg > 0)) problems.push(`P2 ${d}: bad weight`);
  if (c.positionOverride !== null && !has(S.BODY_POSITIONS, c.positionOverride)) problems.push(`P2 ${d}: bad positionOverride ${c.positionOverride}`);
  c.exerciseIds.forEach(id => {
    const e = S.EXERCISES[id];
    if (!e) { problems.push(`P2 ${d}: missing exercise ${id}`); return; }
    if (e.status !== 'active') problems.push(`P2 ${d}: exercise ${id} not active`);
    e.movementIds.forEach(m => { if (FORBIDDEN[m]) problems.push(`P2 ${d}: ${id} uses ${m} (${FORBIDDEN[m]})`); });
    e.movementIds.forEach(m => { if (/clean/.test(m) && m !== 'clean') problems.push(`P2 ${d}: ${id} uses ${m} — check it is a two-hand clean`); });
  });
});
S.PROGRAM_2_ACTIVITY_CHANGES.forEach(ch => {
  if (!S.ACTIVITIES[ch.activityId]) problems.push(`P2 change: missing activity ${ch.activityId}`);
  if (ch.replaceActivityId && !S.ACTIVITIES[ch.replaceActivityId]) problems.push(`P2 change: missing replaced activity ${ch.replaceActivityId}`);
  if (!has(S.DAY_ORDER, ch.dayKey)) problems.push(`P2 change: bad day ${ch.dayKey}`);
});
Object.entries(S.PROGRAM_2_DAY_NOTES).forEach(([d, note]) => {
  if (!has(S.DAY_ORDER, d)) problems.push(`P2 day note: bad day ${d}`);
  if (typeof note !== 'string' || !note.trim()) problems.push(`P2 day note ${d}: empty`);
});
// Program updates: known ops, valid days and programs, every id exists.
const OPS = { replaceExercise: ['from', 'to'], replaceActivity: ['from', 'to'], addActivity: ['activityId'], removeActivity: ['activityId'], moveActivity: ['activityId', 'toDay'], replaceNoteText: ['from', 'to'], appendNote: ['text'], replaceFocusText: ['from', 'to'], appendFocusText: ['text'] };
const updateIds = S.PROGRAM_UPDATES.map(u => u.id);
if (new Set(updateIds).size !== updateIds.length) problems.push('updates: duplicate id');
S.PROGRAM_UPDATES.forEach(u => u.steps.forEach((st, i) => {
  const at = `update ${u.id} step ${i + 1} (${st.op})`;
  if (!OPS[st.op]) { problems.push(`${at}: unknown op`); return; }
  OPS[st.op].forEach(k => { if (typeof st[k] !== 'string') problems.push(`${at}: ${k} missing`); });
  if (!Array.isArray(st.programs) || !st.programs.length || st.programs.some(p => !['program-1', 'program-2'].includes(p))) problems.push(`${at}: bad programs`);
  if (!has(S.DAY_ORDER, st.day)) problems.push(`${at}: bad day`);
  if (st.op === 'moveActivity' && !has(S.DAY_ORDER, st.toDay)) problems.push(`${at}: bad toDay`);
  if (st.op === 'replaceExercise') ['from', 'to'].forEach(k => { if (!S.EXERCISES[st[k]]) problems.push(`${at}: no exercise ${st[k]}`); });
  if (st.op === 'replaceActivity') ['from', 'to'].forEach(k => { if (!S.ACTIVITIES[st[k]]) problems.push(`${at}: no activity ${st[k]}`); });
  if (['addActivity', 'removeActivity', 'moveActivity'].includes(st.op) && !S.ACTIVITIES[st.activityId]) problems.push(`${at}: no activity ${st.activityId}`);
  if (st.op === 'addActivity' && !['before', 'standalone', 'after'].includes(st.timing)) problems.push(`${at}: bad timing`);
  if (['appendNote', 'appendFocusText'].includes(st.op) && !st.text.trim()) problems.push(`${at}: empty text`);
  if (['replaceNoteText', 'replaceFocusText'].includes(st.op) && !st.from.trim()) problems.push(`${at}: empty from`);
  (st.ifHasActivity || []).forEach(id => { if (!S.ACTIVITIES[id]) problems.push(`${at}: ifHasActivity ${id} unknown`); });
}));
// Every activity whose start is staggered (its notes say "Start in week N")
// must have that timing in a visible Program 2 day note too.
S.PROGRAM_2_ACTIVITY_CHANGES.forEach(ch => {
  const a = S.ACTIVITIES[ch.activityId];
  if (a && /start in week/i.test(a.notes || '') && !/week/i.test(S.PROGRAM_2_DAY_NOTES[ch.dayKey] || '')) problems.push(`P2 ${ch.dayKey}: ${a.id} has a staggered start but no visible day note`);
});
// A complex exercise made only of bodyweight movements must not be named
// after a progression its notes say to wait for (the name is what shows).
Object.values(S.PROGRAM_2_COMPLEXES).forEach(c => c.exerciseIds.forEach(id => {
  const e = S.EXERCISES[id];
  if (e && /only once/i.test(e.notes || '') && /close-grip|narrow/i.test(e.name)) problems.push(`P2: ${id} is named after a later progression`);
}));
// Everything Program 2 needs that a first-release install lacks must be seedVersion 2,
// or older phones would never receive it.
const firstReleaseExercises = Object.values(S.EXERCISES).filter(e => !(e.seedVersion >= 2)).map(e => e.id);
Object.values(S.PROGRAM_2_COMPLEXES).forEach(c => c.exerciseIds.forEach(id => {
  if (!firstReleaseExercises.includes(id) && !(S.EXERCISES[id] && S.EXERCISES[id].seedVersion >= 2)) problems.push(`P2: ${id} needs seedVersion 2`);
  (S.EXERCISES[id] ? S.EXERCISES[id].movementIds : []).forEach(m => {
    if (S.EXERCISES[id].seedVersion >= 2 && !S.MOVEMENTS[m]) problems.push(`P2: movement ${m} missing`);
  });
}));
// Body map has a region for every muscle.
const front = sb.svg.split('data-view="front"')[1].split('data-view="back"')[0];
const back = sb.svg.split('data-view="back"')[1];
S.MUSCLE_KEYS.forEach(k => { if (!front.includes(`data-muscle="${k}"`) && !back.includes(`data-muscle="${k}"`)) problems.push(`body map: no region for ${k}`); });

const p2Movements = new Set(Object.values(S.PROGRAM_2_COMPLEXES).flatMap(c => c.exerciseIds.flatMap(id => S.EXERCISES[id].movementIds)));
console.log(JSON.stringify({
  problems,
  counts: { movements: Object.keys(S.MOVEMENTS).length, exercises: Object.keys(S.EXERCISES).length, activities: Object.keys(S.ACTIVITIES).length },
  program2: Object.fromEntries(Object.entries(S.PROGRAM_2_COMPLEXES).map(([d, c]) => [d, c.exerciseIds.length])),
  program2DistinctMovements: p2Movements.size
}, null, 2));
if (problems.length) process.exitCode = 1;
