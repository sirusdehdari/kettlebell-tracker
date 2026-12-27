// Deterministic tests for app.js state loading/migration/saving (plus a few
// rendering and service-worker checks), run in a Node vm sandbox with stubbed
// browser globals and a minimal fake DOM.
// Usage, from the repo root: node test/test-migration.js [webapp dir, default the repo root] [real v1 backup .json]
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

const dir = process.argv[2] || path.join(__dirname, '..');
const realBackupPath = process.argv[3];
const FILES = ['muscles', 'seed-movements', 'seed-activities', 'seed-program', 'coverage', 'warnings', 'bodymap', 'icons', 'app']
  .map(f => path.join(dir, 'js', `${f}.js`));
const BASE_CODE = FILES.map(f => fs.readFileSync(f, 'utf8')).join('\n;\n');
const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];

// opts: { storage: {key: raw}, patchCode: code => code, failWrites: bool (already during boot),
//         missingIds: [ids getElementById can't find], legacyTabbar: bool (a .tabbar element without id) }
function boot(opts = {}) { // KARTA:test-migrering
  const env = makeSandbox(opts);
  const code = opts.patchCode ? opts.patchCode(BASE_CODE) : BASE_CODE;
  vm.runInContext(`${code}
;this.api = {
  state: () => state, migrateState, freshState, loadState, saveState, render, refreshFromExternalChange,
  updateMemo, kgText, programView, getAllWarnings, getDayMuscles, getWeeklyCoverage, allSeedIds,
  renderDayDetail, renderProgram, dayTypeLabel, importDataFile,
  setView: (programId, view, dayKey) => { currentProgramId = programId; currentView = view; selectedDayKey = dayKey || null; },
  flags: () => ({ unsavedChanges, storageLocked, loadNotice, saveFailureReported }),
  STORAGE_KEY, PRE_MIGRATION_BACKUP_KEY, SCHEMA_VERSION,
  seeds: { MOVEMENTS, EXERCISES, ACTIVITIES, WEEKLY_SCHEDULE, PROGRAM_2_COMPLEXES, PROGRAM_2_ACTIVITY_CHANGES, PROGRAM_2_DAY_NOTES, PROGRAM_UPDATES }
};`, env.sandbox);
  env.sandbox.api.fireDOMContentLoaded = env.fireDOMContentLoaded;
  return { api: env.sandbox.api, ...env };
}

// As on the page: each file is its own classic script, so a throw in one
// doesn't stop the next. codeFor(name) may swap in another release's file.
function bootAsScripts(opts = {}, codeFor = () => null) {
  const env = makeSandbox(opts);
  const errors = [];
  FILES.forEach(f => {
    const name = path.basename(f);
    try { vm.runInContext(codeFor(name) || fs.readFileSync(f, 'utf8'), env.sandbox, { filename: name }); }
    catch (e) { errors.push(`${name}: ${e.message}`); }
  });
  return { ...env, errors };
}

// Earlier releases, as deployed: the first one (one weekly schedule, schema
// v1) and the one that added the programs (schema v2).
const FIRST_RELEASE = '9d3a0c5';
const PROGRAMS_RELEASE = '0e43673';
const releaseFile = (commit, rel) => require('child_process').execFileSync('git', ['show', `${commit}:${rel}`], { cwd: process.env.KB_REPO || dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
// Runs an earlier release's scripts on the given storage, like opening that
// release on the phone; save: true also saves once (a fresh install only
// writes on its first save).
function runRelease(commit, storage, { save = false } = {}) {
  const env = bootAsScripts({ storage }, name => { try { return releaseFile(commit, `js/${name}`); } catch (e) { return '/* not in this release */'; } });
  assert.deepStrictEqual(env.errors, [], `${commit} boots`);
  if (save) vm.runInContext('saveState()', env.sandbox);
  return env;
}

function makeSandbox(opts = {}) {
  const store = new Map(Object.entries(opts.storage || {}));
  const io = { failWrites: !!opts.failWrites };
  const writes = [];
  const all = [];
  function fakeElement(props = {}) {
    const el = {
      id: '', className: '', innerHTML: '', value: '', style: {}, dataset: {},
      classList: { contains: () => false, add() {}, remove() {}, toggle() {} },
      addEventListener() {}, querySelector: () => fakeElement(), querySelectorAll: () => [],
      ...props
    };
    all.push(el);
    return el;
  }
  const dom = {
    byId: id => all.find(e => e.id === id) || null,
    legacyTabbar: opts.legacyTabbar ? fakeElement({ className: 'tabbar' }) : null
  };
  const docListeners = {};
  const sandbox = {
    localStorage: {
      getItem: k => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => { writes.push(k); if (io.failWrites) { const e = new Error('quota'); e.name = 'QuotaExceededError'; throw e; } store.set(k, String(v)); },
      removeItem: k => { writes.push(`remove:${k}`); store.delete(k); }
    },
    document: {
      addEventListener: (type, fn) => { (docListeners[type] = docListeners[type] || []).push(fn); },
      getElementById: id => dom.byId(id) || ((opts.missingIds || []).includes(id) ? null : fakeElement({ id })),
      querySelector: sel => (sel === '.tabbar' ? dom.legacyTabbar : null),
      querySelectorAll: () => [], body: { style: {} }
    },
    window: { addEventListener() {}, scrollTo() {} },
    navigator: {},
    FileReader: class { readAsText(file) { this.result = file.text; this.onload(); } },
    alerts: [],
    console
  };
  sandbox.alert = m => sandbox.alerts.push(m);
  sandbox.confirm = () => true;
  vm.createContext(sandbox);
  const fireDOMContentLoaded = () => (docListeners.DOMContentLoaded || []).forEach(fn => fn());
  return { store, sandbox, io, dom, docListeners, writes, fireDOMContentLoaded };
}

const clone = x => JSON.parse(JSON.stringify(x));
// What this release stores: `schedule` mirrors Program 1 (one object in
// memory). A plain clone would break that alias.
const asStored = s => { const c = clone(s); c.schedule = c.programs[0].schedule; return c; };
// Values created inside the vm sandbox have that realm's Object/Array
// prototypes, which deepStrictEqual treats as different — compare plain JSON.
const eq = (a, b, msg) => assert.deepStrictEqual(clone(a), clone(b), msg);
const stripMemos = schedule => {
  const s = clone(schedule);
  Object.values(s).forEach(d => { delete d.memos; });
  return s;
};

const tests = [];
function test(name, fn) { tests.push([name, fn]); }

// A phone that installed the first release: no seedVersion-2 items, plate
// pinch still logged weight+duration, some logged history, a custom exercise,
// an edited Monday weight, and "Wood chop" deliberately deleted by the user.
const seeds = clone(boot().api.seeds);
function firstReleasePhoneState() {
  const movements = clone(seeds.MOVEMENTS);
  const exercises = clone(seeds.EXERCISES);
  Object.keys(exercises).forEach(id => { if (exercises[id].seedVersion >= 2) delete exercises[id]; });
  Object.keys(movements).forEach(id => { if (movements[id].seedVersion >= 2) delete movements[id]; });
  delete exercises['wood-chop-ex'];
  exercises['exercise-123'] = { id: 'exercise-123', name: 'Zercher carry', movementIds: [], status: 'active', blockerNote: null, replacesExerciseId: null, custom: true };
  const activities = clone(seeds.ACTIVITIES);
  activities['plate-pinch'].logFields = { weight: true, duration: true, distance: false, pace: false };
  const schedule = clone(seeds.WEEKLY_SCHEDULE);
  schedule.fri.complex.exerciseIds = schedule.fri.complex.exerciseIds.filter(id => id !== 'wood-chop-ex');
  schedule.mon.complex.targetWeightKg = 24;
  return {
    meta: { schemaVersion: 1 }, movements, exercises, activities, schedule,
    pendingChanges: [{ id: 'p1', description: 'x', status: 'pending' }],
    history: [{ id: 'h1', date: '2026-08-01', dayOfWeek: 'mon', complexSnapshot: null, activitiesSnapshot: [], note: 'kept' }]
  };
}

function assertNormalized(s) {
  s.programs.forEach(p => DAYS.forEach(d => {
    const day = p.schedule[d];
    assert.ok(day && Array.isArray(day.activities) && typeof day.notes === 'string' && day.memos && typeof day.memos === 'object', `${p.id}.${d} normalized`);
  }));
}

function assertReferencesResolve(s, label) {
  s.programs.forEach(p => Object.entries(p.schedule).forEach(([d, day]) => {
    if (day.complex) day.complex.exerciseIds.forEach(id => {
      const ex = s.exercises[id];
      assert.ok(ex, `${label} ${p.id}.${d}: exercise ${id} exists`);
      ex.movementIds.forEach(m => assert.ok(s.movements[m], `${label} ${p.id}.${d}: movement ${m} of ${id} exists`));
    });
    day.activities.forEach(a => assert.ok(s.activities[a.activityId], `${label} ${p.id}.${d}: activity ${a.activityId} exists`));
  }));
}

function assertProgram2MirrorsProgram1(p1, p2, label) {
  const swapped = new Set(Object.keys(seeds.PROGRAM_2_COMPLEXES));
  const changedDays = new Set(seeds.PROGRAM_2_ACTIVITY_CHANGES.map(c => c.dayKey));
  DAYS.forEach(d => {
    if (swapped.has(d)) {
      const expected = clone(seeds.PROGRAM_2_COMPLEXES[d]);
      const p1Weight = p1.schedule[d].complex && p1.schedule[d].complex.targetWeightKg;
      if (p1Weight > 0) expected.targetWeightKg = p1Weight;
      eq(p2.schedule[d].complex, expected, `${label} ${d}: new complex, Program 1's weight`);
    } else {
      eq(p2.schedule[d].complex, p1.schedule[d].complex, `${label} ${d}: complex copied`);
    }
    if (!changedDays.has(d)) eq(p2.schedule[d].activities, p1.schedule[d].activities, `${label} ${d}: activities copied`);
    const expectedNotes = [p1.schedule[d].notes, seeds.PROGRAM_2_DAY_NOTES[d]].filter(Boolean).join(' ');
    assert.strictEqual(p2.schedule[d].notes, expectedNotes, `${label} ${d}: notes copied (plus Program 2's addition)`);
  });
}

// The week-list label before this release, to prove Program 1 reads the same.
function previousDayTypeLabel(day, activities) {
  const bits = [];
  if (day.complex) bits.push(`Kettlebell (${day.complex.targetWeightKg}kg)${day.complex.positionOverride ? ' · position' : ''}`);
  const cats = new Set(day.activities.map(a => (activities[a.activityId] || {}).category).filter(Boolean));
  if (cats.has('cardio-sport')) bits.push('Cardio/sport');
  if (cats.has('plyometric')) bits.push('Plyometrics');
  if (cats.has('calisthenics')) bits.push('Calisthenics');
  if (!day.complex && cats.has('strength-extra')) bits.push('Rehab/stretch');
  return bits.join(' + ') || 'Rest';
}
function assertProgram1LabelsUnchanged(api, label) {
  const s = api.state();
  DAYS.forEach(d => {
    const day = s.programs[0].schedule[d];
    if (day.complex && day.complex.positionOverride) return; // position text differs only by the label lookup
    assert.strictEqual(api.dayTypeLabel(day), previousDayTypeLabel(day, s.activities), `${label} Program 1 ${d} label unchanged`);
  });
}

// Program 1 as the user runs it (2026-11), written out by hand from an older
// schedule — independent of the update engine it checks.
function expectedAsRun(schedule) {
  const s = clone(schedule);
  const swap = (d, from, to) => { const ids = s[d].complex.exerciseIds; const i = ids.indexOf(from); if (i > -1) ids[i] = to; };
  swap('wed', 'one-hand-swing-ex', 'two-hand-swing-ex');
  swap('fri', 'two-hand-row-ex', 'gorilla-rows');
  swap('sun', 'kb-pushups-on-ball', 'pushup-ex');
  s.fri.complex.focusNote += ' Gorilla rows can be swapped for ballistic rows some weeks.';
  s.tue.activities.forEach(a => { if (a.activityId === 'football') a.activityId = 'basketball'; });
  s.tue.notes = s.tue.notes.replace('football afterward', 'basketball afterward');
  const wedBasketball = s.wed.activities.findIndex(a => a.activityId === 'basketball');
  if (wedBasketball > -1) { s.wed.activities.splice(wedBasketball, 1); s.wed.activities.forEach((a, i) => { a.order = i; }); }
  s.wed.notes = s.wed.notes.replace(' Basketball after training.', '');
  if (!s.thu.activities.some(a => a.activityId === 'football')) s.thu.activities.push({ activityId: 'football', timing: 'standalone', order: s.thu.activities.length });
  s.thu.notes = s.thu.notes.replace(' Placed here (not Saturday) so it isn’t the same day as football.', '');
  s.sun.activities.push({ activityId: 'football', timing: 'standalone', order: s.sun.activities.length });
  return s;
}

// Rows of a rendered day page, one per complex exercise (each cut at its
// next section, so the last row doesn't run on into the extras below).
function exerciseRows(api, programId, dayKey) {
  api.setView(programId, 'day', dayKey);
  return api.renderDayDetail(dayKey).split('<div class="exercise-row">').slice(1)
    .map(chunk => chunk.split(/<div class="(?:section-title|action-row)"/)[0]);
}

test('v1 phone data migrates to two programs without losing anything', () => {
  const v1 = firstReleasePhoneState();
  const raw = JSON.stringify(v1);
  const { api, store } = boot({ storage: { kbapp_state_v1: raw } });
  const s = api.state();
  assert.strictEqual(s.meta.schemaVersion, api.SCHEMA_VERSION);
  eq(s.programs.map(p => p.id), ['program-1', 'program-2']);
  eq(stripMemos(s.programs[0].schedule), v1.schedule, 'Program 1 must be the old schedule, untouched');
  assert.strictEqual(s.programs[0].schedule.mon.complex.targetWeightKg, 24, 'user edit kept');
  assert.ok(s.exercises['exercise-123'], 'custom exercise kept');
  assert.ok(!s.exercises['wood-chop-ex'], 'deliberately deleted first-release exercise must not come back');
  assert.ok(s.exercises['ballistic-rows'] && s.movements['ballistic-row'], 'post-release seed items added');
  assert.strictEqual(s.activities['plate-pinch'].logFields.reps, true, 'activity field config refreshed');
  assert.strictEqual(s.activities['plate-pinch'].logFields.duration, false);
  eq(s.history, v1.history, 'legacy history kept untouched');
  eq(s.pendingChanges, v1.pendingChanges);
  assert.strictEqual(store.get(api.PRE_MIGRATION_BACKUP_KEY), raw, 'pre-upgrade backup stored');
  assert.strictEqual(JSON.parse(store.get(api.STORAGE_KEY)).meta.schemaVersion, api.SCHEMA_VERSION, 'upgrade persisted');
  assert.strictEqual(api.flags().unsavedChanges, false);
  assertNormalized(s);
});

test('Program 2 = Program 1 week, new complexes at Program 1\'s weights', () => {
  const { api } = boot({ storage: { kbapp_state_v1: JSON.stringify(firstReleasePhoneState()) } });
  const [p1, p2] = api.state().programs;
  assertProgram2MirrorsProgram1(p1, p2, 'synthetic');
  assert.notStrictEqual(p1.schedule, p2.schedule, 'programs must not share objects');
  p2.schedule.tue.notes = 'changed';
  assert.notStrictEqual(p1.schedule.tue.notes, 'changed', 'editing Program 2 must not touch Program 1');
});

test('stored v2 data stays readable by the previous release (legacy keys kept)', () => {
  const { api, store } = boot({ storage: { kbapp_state_v1: JSON.stringify(firstReleasePhoneState()) } });
  const stored = JSON.parse(store.get(api.STORAGE_KEY));
  assert.ok(stored.schedule && stored.movements && stored.exercises, "previous release's loadState check passes");
  assert.ok(Array.isArray(stored.history));
  eq(stored.schedule, stored.programs[0].schedule, 'legacy schedule mirrors Program 1');
  assert.strictEqual(api.state().schedule, api.state().programs[0].schedule, 'same object in memory, so it stays in sync');
  const fresh = boot().api.state();
  assert.ok(fresh.schedule === fresh.programs[0].schedule && Array.isArray(fresh.history), 'fresh installs too');
});

test('Program 1 edits made in the previous release survive the next load', () => {
  // That release only knows `schedule`: it edits it and saves `programs` back unchanged.
  const { store } = boot({ storage: { kbapp_state_v1: JSON.stringify(firstReleasePhoneState()) } });
  const stored = JSON.parse(store.get('kbapp_state_v1'));
  const p2Before = clone(stored.programs[1]);
  stored.schedule.mon.complex.targetWeightKg = 18;
  stored.schedule.wed.notes = 'edited in the old release';
  delete stored.exercises['gorilla-rows'];                                  // its delete: library + every day of schedule
  Object.values(stored.schedule).forEach(d => { if (d.complex) d.complex.exerciseIds = d.complex.exerciseIds.filter(id => id !== 'gorilla-rows'); });
  stored.schedule.tue = { complex: null, activities: [], notes: '' };       // its "Reset day" (no memos)
  stored.history.push({ id: 'h2', date: '2026-11-19', dayOfWeek: 'thu', note: 'logged in the old release' });
  const raw = JSON.stringify(stored);
  const { api, store: store2 } = boot({ storage: { kbapp_state_v1: raw } });
  const s = api.state();
  const p1 = s.programs[0];
  assert.strictEqual(p1.schedule.mon.complex.targetWeightKg, 18, 'weight change kept');
  assert.strictEqual(p1.schedule.wed.notes, 'edited in the old release', 'note kept');
  assert.ok(!p1.schedule.mon.complex.exerciseIds.includes('gorilla-rows'), 'removed from Program 1');
  assert.ok(!s.exercises['gorilla-rows'], 'deletion not undone from the seeds');
  eq(p1.schedule.tue, { complex: null, activities: [], notes: '', memos: {} }, 'reset day kept, and normalized');
  assert.strictEqual(s.history.length, 2, 'its logged session kept');
  eq(s.programs[1], p2Before, 'Program 2 untouched');
  assert.strictEqual(s.schedule, p1.schedule, 're-mirrored');
  assert.strictEqual(store2.get('kbapp_state_v1'), raw, 'nothing written at boot');
  api.updateMemo(s.programs[1], 'tue', { dataset: { memoKey: 'act:football', memoField: 'reps' }, value: '1' });
  const after = JSON.parse(store2.get('kbapp_state_v1'));
  assert.strictEqual(after.programs[0].schedule.mon.complex.targetWeightKg, 18, 'still there after the next save');
  eq(after.schedule, after.programs[0].schedule, 'stored mirror again');
  eq(api.migrateState(JSON.parse(raw)).programs[0].schedule.mon.complex.targetWeightKg, 18, 'same for an imported backup');
});

test('migration is idempotent across reloads', () => {
  const { api, store } = boot({ storage: { kbapp_state_v1: JSON.stringify(firstReleasePhoneState()) } });
  const first = clone(api.state());
  const second = api.loadState();
  eq(second, first);
  assert.strictEqual(second.programs.length, 2);
  eq(JSON.parse(store.get(api.STORAGE_KEY)), first);
});

test('every program reference resolves (fresh install and migrated)', () => {
  assertReferencesResolve(boot().api.state(), 'fresh');
  assertReferencesResolve(boot({ storage: { kbapp_state_v1: JSON.stringify(firstReleasePhoneState()) } }).api.state(), 'migrated');
});

test('warnings and muscle coverage run for every program', () => {
  const { api } = boot({ storage: { kbapp_state_v1: JSON.stringify(firstReleasePhoneState()) } });
  api.state().programs.forEach(p => {
    const view = api.programView(p);
    assert.ok(Array.isArray(api.getAllWarnings(view)));
    api.getWeeklyCoverage(view);
    DAYS.forEach(d => api.getDayMuscles(view, d));
  });
});

test('v2: a newly shipped seed item is added, a deleted offered one is not', () => {
  const { api } = boot();
  const s = asStored(api.state());
  delete s.exercises['ballistic-rows'];
  s.meta.seededIds = s.meta.seededIds.filter(id => id !== 'exercises:ballistic-rows'); // "never offered"
  delete s.exercises['goblet-squat-ex'];                                                 // offered, then deleted
  s.programs.forEach(p => DAYS.forEach(d => { const c = p.schedule[d].complex; if (c) c.exerciseIds = c.exerciseIds.filter(id => id !== 'goblet-squat-ex'); }));
  const m = api.migrateState(s);
  assert.ok(m.exercises['ballistic-rows'], 'never-offered item added');
  assert.ok(!m.exercises['goblet-squat-ex'], 'offered-then-deleted item stays deleted');
});

test('a program still referencing a seed item the library lacks gets it restored', () => {
  const { api } = boot();
  const s = asStored(api.state());
  delete s.exercises['ballistic-rows'];
  delete s.movements['ballistic-row'];                       // offered (in seededIds) but missing
  s.programs[1].schedule.mon.complex = { exerciseIds: ['ballistic-rows'], targetWeightKg: 16, focusNote: '', positionOverride: null };
  const m = api.migrateState(s);
  assert.ok(m.exercises['ballistic-rows'] && m.movements['ballistic-row'], 'referenced exercise and its movement restored');
});

test('importing an old v1 backup works the same way', () => {
  const m = boot().api.migrateState(firstReleasePhoneState());
  assert.ok(m && m.programs.length === 2 && m.meta.schemaVersion === 3);
});

test('unreadable data is set aside exactly once and the user is told', () => {
  for (const bad of ['{not json', JSON.stringify({ foo: 1 }), JSON.stringify({ movements: {}, exercises: {}, programs: [] })]) {
    const { api, store, sandbox } = boot({ storage: { kbapp_state_v1: bad } });
    assert.strictEqual(api.state().programs.length, 2, 'falls back to a fresh state');
    assert.ok(api.flags().loadNotice, 'a notice is queued');
    api.fireDOMContentLoaded();
    assert.strictEqual(sandbox.alerts.length, 1, 'shown at startup');
    api.loadState(); api.loadState();                       // later reloads
    api.refreshFromExternalChange();
    assert.strictEqual(sandbox.alerts.length, 1, 'shown once');
    const parked = [...store.keys()].filter(k => k.startsWith('kbapp_unreadable_'));
    assert.strictEqual(parked.length, 1, 'parked once, not on every load');
    assert.strictEqual(store.get(parked[0]), bad);
    assert.strictEqual(JSON.parse(store.get(api.STORAGE_KEY)).meta.schemaVersion, api.SCHEMA_VERSION, 'stored copy replaced only after parking');
  }
});

test('data that turns unreadable mid-session is set aside and the user is told once', () => {
  const { api, store, sandbox } = boot();
  api.fireDOMContentLoaded();
  api.saveState();
  store.set('kbapp_state_v1', '{not json');                 // e.g. another copy of the app wrote garbage
  api.refreshFromExternalChange();
  assert.strictEqual(sandbox.alerts.length, 1, 'told');
  assert.ok([...store.keys()].some(k => k.startsWith('kbapp_unreadable_')), 'set aside');
  api.refreshFromExternalChange();
  assert.strictEqual(sandbox.alerts.length, 1, 'told once');
});

test('if unreadable data cannot be set aside, nothing ever overwrites it', () => {
  const { api, store, io, sandbox } = boot({ storage: { kbapp_state_v1: '{not json' }, failWrites: true });
  assert.ok(api.flags().storageLocked, 'storage locked');
  io.failWrites = false;                                     // even once writes would work again...
  api.saveState();
  api.refreshFromExternalChange();
  assert.strictEqual(store.get('kbapp_state_v1'), '{not json', '...the unreadable original is never overwritten');
  assert.ok(sandbox.alerts.length >= 1, 'user told');
});

test('locked storage: the notice is shown once, and an import says it is not saved', () => {
  const { api, store, io, sandbox } = boot({ storage: { kbapp_state_v1: '{not json' }, failWrites: true });
  api.fireDOMContentLoaded();
  assert.strictEqual(sandbox.alerts.length, 1, 'notice at startup');
  api.saveState(); api.refreshFromExternalChange();
  assert.strictEqual(sandbox.alerts.length, 1, 'not repeated by the first save or app switch');
  io.failWrites = false;
  api.importDataFile({ text: JSON.stringify(firstReleasePhoneState()) });
  assert.strictEqual(sandbox.alerts.length, 2);
  assert.ok(/this session only/.test(sandbox.alerts[1]) && !/restored/i.test(sandbox.alerts[1]), `import message is honest: ${sandbox.alerts[1]}`);
  assert.strictEqual(store.get('kbapp_state_v1'), '{not json', 'unreadable original still protected');
});

test('an import that cannot be saved says so; a normal import is restored', () => {
  const { api, store, io, sandbox } = boot();
  io.failWrites = true;
  api.importDataFile({ text: JSON.stringify(firstReleasePhoneState()) });
  assert.ok(/couldn't be saved yet/.test(sandbox.alerts[sandbox.alerts.length - 1]), 'failed save reported');
  io.failWrites = false;
  api.importDataFile({ text: JSON.stringify(firstReleasePhoneState()) });
  assert.strictEqual(sandbox.alerts[sandbox.alerts.length - 1], 'Data restored!');
  assert.strictEqual(JSON.parse(store.get('kbapp_state_v1')).programs[0].schedule.mon.complex.targetWeightKg, 24, 'saved');
});

test('a failed save keeps edits in memory across app switches and retries', () => {
  const { api, store, io, sandbox } = boot();
  api.saveState();
  const p1 = api.state().programs[0];
  io.failWrites = true;
  api.updateMemo(p1, 'mon', { dataset: { memoKey: 'ex:two-hand-swing-ex', memoField: 'weightKg' }, value: '24' });
  api.updateMemo(p1, 'mon', { dataset: { memoKey: 'ex:two-hand-swing-ex', memoField: 'reps' }, value: '15' });
  assert.ok(api.flags().unsavedChanges, 'flagged unsaved');
  assert.strictEqual(sandbox.alerts.length, 1, 'one alert, not one per keystroke');
  api.refreshFromExternalChange();                           // switch away and back while storage is still failing
  eq(api.state().programs[0].schedule.mon.memos['ex:two-hand-swing-ex'], { weightKg: 24, reps: 15 }, 'memo survives the app switch');
  io.failWrites = false;
  api.refreshFromExternalChange();                           // storage works again
  assert.strictEqual(api.flags().unsavedChanges, false, 'saved on retry');
  eq(JSON.parse(store.get(api.STORAGE_KEY)).programs[0].schedule.mon.memos['ex:two-hand-swing-ex'], { weightKg: 24, reps: 15 }, 'persisted');
});

test('kg memos accept a decimal comma and render with one', () => {
  const { api } = boot();
  const p1 = api.state().programs[0];
  api.updateMemo(p1, 'mon', { dataset: { memoKey: 'ex:gorilla-rows', memoField: 'weightKg' }, value: '16,5' });
  assert.strictEqual(p1.schedule.mon.memos['ex:gorilla-rows'].weightKg, 16.5);
  assert.strictEqual(api.kgText(16.5), '16,5');
  assert.strictEqual(api.kgText(20), '20');
  assert.strictEqual(api.kgText(undefined), '');
  api.updateMemo(p1, 'mon', { dataset: { memoKey: 'ex:gorilla-rows', memoField: 'weightKg' }, value: '' });
  assert.ok(!p1.schedule.mon.memos['ex:gorilla-rows'], 'clearing the last field removes the memo');
});

test('bodyweight-only exercises get a reps box only; bell exercises keep kg', () => {
  const { api } = boot();
  const bodyweightOnly = new Set();
  const all = [];
  ['program-1', 'program-2'].forEach(pid => DAYS.forEach(d => exerciseRows(api, pid, d).forEach(row => {
    const id = (row.match(/data-memo-key="ex:([^"]+)"/) || [])[1];
    assert.ok(id, 'every row has memo inputs');
    all.push(id);
    assert.ok(row.includes('data-memo-field="reps"'), `${id}: reps box`);
    if (!row.includes('data-memo-field="weightKg"')) bodyweightOnly.add(id);
  })));
  eq([...bodyweightOnly].sort(), ['pushup-ex', 'pushup-to-y-t-w', 'tempo-pushup-ex'], 'only the floor-pushup exercises lose the kg box');
  assert.ok(all.length >= 30);
  const s = api.state();
  s.exercises['exercise-9'] = { id: 'exercise-9', name: 'Custom', movementIds: [], status: 'active', blockerNote: null, replacesExerciseId: null, custom: true };
  s.programs[1].schedule.wed.complex.exerciseIds.push('exercise-9');
  const custom = exerciseRows(api, 'program-2', 'wed').find(r => r.includes('ex:exercise-9'));
  assert.ok(custom.includes('data-memo-field="weightKg"'), 'a custom exercise without movements keeps its kg box');
});

test('Program 2 Sunday pushup is named after what week 1 is', () => {
  const { api } = boot();
  const row = exerciseRows(api, 'program-2', 'sun').find(r => r.includes('ex:pushup-to-y-t-w'));
  const visible = row.replace(/<details[\s\S]*?<\/details>/g, '');
  assert.ok(/Pushup to Y-T-W/.test(visible) && !/close-grip/i.test(visible), 'no close-grip label in week 1');
});

test('Program 2 Monday shows the staggered start of the new extras without opening How to', () => {
  const { api } = boot({ storage: realBackupPath && fs.existsSync(realBackupPath) ? { kbapp_state_v1: fs.readFileSync(realBackupPath, 'utf8') } : {} });
  api.setView('program-2', 'day', 'mon');
  const html = api.renderDayDetail('mon');
  const visible = html.replace(/<details[\s\S]*?<\/details>/g, '');
  assert.ok(/week 1/.test(visible) && /week 2/.test(visible) && /week 3–4/.test(visible), 'start weeks visible');
  assert.ok(/Copenhagen plank/.test(html) && /Nordic hamstring curl/.test(html), 'both extras listed on Monday');
  for (const [pid, d] of [['program-2', 'thu'], ['program-1', 'thu'], ['program-1', 'mon']]) {
    api.setView(pid, 'day', d);
    assert.ok(!/Copenhagen|Nordic/.test(api.renderDayDetail(d)), `${pid} ${d}: no Copenhagen/Nordic`);
  }
});

test('week list: recovery days and the new extras are labelled apart; Program 1 reads as before', () => {
  const { api } = boot();
  const [p1, p2] = api.state().programs;
  assert.strictEqual(api.dayTypeLabel(p1.schedule.tue), 'Cardio/sport + Rehab/stretch');
  assert.strictEqual(api.dayTypeLabel(p2.schedule.tue), 'Cardio/sport + Rehab/stretch');
  assert.strictEqual(api.dayTypeLabel(p2.schedule.thu), 'Cardio/sport + Plyometrics');
  const extrasOnly = { complex: null, notes: '', memos: {}, activities: [{ activityId: 'nordic-hamstring-curl', timing: 'after', order: 0 }] };
  assert.strictEqual(api.dayTypeLabel(extrasOnly), 'Extras', 'strength extras that aren\'t rehab or stretching');
  assertProgram1LabelsUnchanged(api, 'fresh');
  assertProgram1LabelsUnchanged(boot({ storage: { kbapp_state_v1: JSON.stringify(firstReleasePhoneState()) } }).api, 'migrated');
});

test('the new app.js also runs under an index.html cached before this release', () => {
  const { api, dom, sandbox } = boot({ missingIds: ['tabbar'], legacyTabbar: true });
  api.fireDOMContentLoaded();                                // must not throw
  assert.ok(dom.legacyTabbar.innerHTML.includes('data-program-id="program-2"'), 'new tabs rendered into the old tab bar');
  assert.ok(dom.byId('view').innerHTML.includes('Program 1'), 'week view rendered');
  assert.strictEqual(sandbox.alerts.length, 0);
  const bare = boot({ missingIds: ['tabbar'] });             // no tab bar at all: still renders
  bare.api.fireDOMContentLoaded();
  assert.ok(bare.dom.byId('view').innerHTML.includes('Program 1'));
});

test('loaded as separate scripts (as on the page), the release boots normally', () => {
  const raw = JSON.stringify(firstReleasePhoneState());
  const env = bootAsScripts({ storage: { kbapp_state_v1: raw } });
  eq(env.errors, [], 'no script throws');
  env.fireDOMContentLoaded();
  assert.ok(env.dom.byId('view').innerHTML.includes('Program 1'), 'week view rendered');
  assert.strictEqual(JSON.parse(env.store.get('kbapp_state_v1')).meta.schemaVersion, 3, 'migrated');
});

test('a launch that mixes in an earlier release\'s seed-program.js shows a message and touches no data', () => {
  const firstRelease = releaseFile(FIRST_RELEASE, 'js/seed-program.js');
  const programsRelease = releaseFile(PROGRAMS_RELEASE, 'js/seed-program.js');
  assert.ok(!firstRelease.includes('PROGRAM_2_COMPLEXES'), 'the first release predates Program 2');
  assert.ok(!programsRelease.includes('PROGRAM_UPDATES'), 'the programs release predates program updates');
  const raw = JSON.stringify(firstReleasePhoneState());
  const first = name => releaseFile(FIRST_RELEASE, `js/${name}`);
  for (const swap of [{ 'seed-program.js': firstRelease }, { 'seed-program.js': programsRelease }, { 'bodymap.js': '/* 404 */' },
    { 'seed-movements.js': first('seed-movements.js'), 'coverage.js': first('coverage.js') }, { 'seed-movements.js': first('seed-movements.js') }, { 'seed-activities.js': first('seed-activities.js') }]) {
    const env = bootAsScripts({ storage: { kbapp_state_v1: raw } }, name => swap[name]);
    assert.strictEqual(env.errors.length, 1, `only app.js stops, on purpose: ${env.errors}`);
    assert.ok(env.errors[0].startsWith('app.js: Scripts from different releases'), env.errors[0]);
    eq(env.writes, [], 'nothing written');
    assert.strictEqual(env.store.get('kbapp_state_v1'), raw, 'stored data byte-identical');
    env.fireDOMContentLoaded();
    assert.ok(/didn't load/.test(env.dom.byId('view').innerHTML) && /untouched/.test(env.dom.byId('view').innerHTML), 'a message, not a blank page');
    assert.strictEqual((env.docListeners.visibilitychange || []).length, 1, 'reloads when the app is opened again');
  }
});

test('seed and helper files from the programs release next to this app.js still boot normally', () => {
  const raw = JSON.stringify(firstReleasePhoneState());
  const older = ['seed-movements.js', 'seed-activities.js', 'coverage.js', 'warnings.js'];
  const env = bootAsScripts({ storage: { kbapp_state_v1: raw } }, name => (older.includes(name) ? releaseFile(PROGRAMS_RELEASE, `js/${name}`) : null));
  eq(env.errors, [], 'no script stops');
  env.fireDOMContentLoaded();
  assert.ok(env.dom.byId('view').innerHTML.includes('Program 1'), 'week view rendered');
});

// BESLUT B9: work on how things look must not change the user's programs.
test('B9: no new program update, same schema, and browsing every view leaves stored programs as they were', () => {
  eq(seeds.PROGRAM_UPDATES.map(u => u.id), ['2026-11-program-1-as-run'], 'no new program update');
  assert.strictEqual(boot().api.SCHEMA_VERSION, 3, 'no schema bump');
  const v1 = realBackupPath && fs.existsSync(realBackupPath) ? fs.readFileSync(realBackupPath, 'utf8') : JSON.stringify(firstReleasePhoneState());
  const stored = boot({ storage: { kbapp_state_v1: v1 } }).store.get('kbapp_state_v1');      // the phone after the update
  const { api, store } = boot({ storage: { kbapp_state_v1: stored } });
  api.fireDOMContentLoaded();
  for (const p of ['program-1', 'program-2']) {
    api.setView(p, 'program'); api.render();
    DAYS.forEach(d => { api.setView(p, 'day', d); api.render(); });
    api.setView(p, 'muscles'); api.render();
    api.setView(p, 'more'); api.render();
  }
  api.saveState();
  eq(JSON.parse(store.get('kbapp_state_v1')).programs, JSON.parse(stored).programs, 'programs unchanged');
});

test('a Program 2 replace never lists the same extra twice', () => {
  const DECL = /const PROGRAM_2_ACTIVITY_CHANGES = \[[\s\S]*?\];/;
  assert.ok(DECL.test(BASE_CODE), 'test can find the declaration to patch');
  const withChanges = changes => boot({ patchCode: code => code.replace(DECL, `const PROGRAM_2_ACTIVITY_CHANGES = ${JSON.stringify(changes)};`) }).api.state().programs[1].schedule.wed.activities.map(a => a.activityId);
  const dup = withChanges([{ dayKey: 'wed', activityId: 'dead-bug', replaceActivityId: 'dip' }]);
  assert.strictEqual(dup.filter(id => id === 'dead-bug').length, 1, 'no duplicate');
  assert.ok(!dup.includes('dip'), 'replaced activity removed');
  const swap = withChanges([{ dayKey: 'wed', activityId: 'toe-to-sky', replaceActivityId: 'dip' }]);
  assert.strictEqual(swap.indexOf('toe-to-sky'), seeds.WEEKLY_SCHEDULE.wed.activities.findIndex(a => a.activityId === 'dip'), 'ordinary replace swaps in place');
  const self = withChanges([{ dayKey: 'wed', activityId: 'dip', replaceActivityId: 'dip' }]);
  assert.ok(self.includes('dip'), 'self-replace keeps the activity');
});

test('a v2 state whose program-2 is missing gets it rebuilt; extra programs survive', () => {
  const { api } = boot();
  const s = asStored(api.state());
  s.programs = [s.programs[0], { id: 'program-x', name: 'Program X', schedule: clone(s.programs[0].schedule) }];
  const m = api.migrateState(s);
  eq(m.programs.map(p => p.id), ['program-1', 'program-x', 'program-2']);
});

test('the service worker installs fresh files, bypassing the HTTP cache', async () => {
  const handlers = {};
  const added = [];
  const sb = {
    self: { addEventListener: (t, fn) => { handlers[t] = fn; }, skipWaiting: () => Promise.resolve(), clients: { claim: () => Promise.resolve() } },
    caches: { open: () => Promise.resolve({ addAll: reqs => { added.push(...reqs); return Promise.resolve(); } }), keys: () => Promise.resolve([]) },
    Request: class { constructor(url, init) { this.url = url; this.cache = init && init.cache; } }
  };
  vm.createContext(sb);
  vm.runInContext(fs.readFileSync(path.join(dir, 'sw.js'), 'utf8') + '\n;this.ASSETS = ASSETS;', sb);
  let pending;
  handlers.install({ waitUntil: p => { pending = p; } });
  await pending;
  assert.strictEqual(added.length, sb.ASSETS.length, 'every asset');
  assert.ok(added.every(r => r.cache === 'reload'), 'each one with cache: reload');
  sb.ASSETS.forEach(a => assert.ok(fs.existsSync(path.join(dir, a === './' ? 'index.html' : a)), `${a} exists`));
});

// A phone that already opened the programs release: its stored data is v2,
// with Program 2 built from the old Program 1 (extras on Thursday, one-hand
// swing on Wednesday).
function assertProgramUpdateOnV2(label, rawV2) {
  const v2 = JSON.parse(rawV2);
  assert.strictEqual(v2.meta.schemaVersion, 2, `${label}: fixture is v2`);
  // Values typed in that release: they follow a moved extra and a renamed
  // row, and stay everywhere else.
  v2.programs[1].schedule.thu.memos['act:copenhagen-plank'] = { reps: 6 };
  v2.programs[1].schedule.wed.memos['ex:one-hand-swing-ex'] = { weightKg: 16, reps: 10 };
  v2.programs[0].schedule.mon.memos['ex:gorilla-rows'] = { weightKg: 16 };
  v2.programs[0].schedule.wed.memos['ex:one-hand-swing-ex'] = { weightKg: 16, reps: 15 };
  v2.programs[0].schedule.fri.memos['ex:two-hand-row-ex'] = { weightKg: 16, reps: 10 };
  v2.programs[0].schedule.sun.memos['ex:kb-pushups-on-ball'] = { reps: 8 };
  v2.schedule = v2.programs[0].schedule;
  const raw = JSON.stringify(v2);
  const { api, store } = boot({ storage: { kbapp_state_v1: raw } });
  const s = api.state();
  const [p1, p2] = s.programs;
  assert.strictEqual(s.meta.schemaVersion, api.SCHEMA_VERSION, `${label}: upgraded`);
  assert.ok(s.meta.appliedUpdates.includes('2026-11-program-1-as-run'), `${label}: update recorded`);
  eq(stripMemos(p1.schedule), expectedAsRun(stripMemos(v2.programs[0].schedule)), `${label}: Program 1 as run`);
  assert.strictEqual(p2.schedule.wed.complex.exerciseIds[0], 'two-hand-swing-ex', `${label}: Program 2 Wednesday two-hand swing`);
  assert.ok(p2.schedule.wed.complex.focusNote.includes('Swings: two-hand') && !p2.schedule.wed.complex.focusNote.includes('5 per hand'), `${label}: its note too`);
  assert.ok(p2.schedule.sun.complex.focusNote.includes('football on Saturday and Sunday'), `${label}: Program 2 Sunday note`);
  const ids = d => p2.schedule[d].activities.map(a => a.activityId);
  assert.ok(!ids('thu').includes('copenhagen-plank') && !ids('thu').includes('nordic-hamstring-curl'), `${label}: extras off Thursday`);
  eq(ids('mon').slice(-2), ['copenhagen-plank', 'nordic-hamstring-curl'], `${label}: extras last on Monday`);
  eq(p2.schedule.mon.activities.map(a => a.order), p2.schedule.mon.activities.map((a, i) => i), `${label}: Monday order renumbered`);
  assert.ok(p2.schedule.mon.notes.endsWith(seeds.PROGRAM_2_DAY_NOTES.mon) && !p2.schedule.thu.notes.includes('New in Program 2'), `${label}: start-week note moved to Monday`);
  for (const d of ['tue', 'wed', 'thu', 'sat', 'sun']) {
    eq(p2.schedule[d].activities, p1.schedule[d].activities, `${label}: Program 2 ${d} activities as Program 1`);
    assert.strictEqual(p2.schedule[d].notes, p1.schedule[d].notes, `${label}: Program 2 ${d} note as Program 1`);
  }
  eq(p2.schedule.mon.memos['act:copenhagen-plank'], { reps: 6 }, `${label}: memo moved with the extra`);
  assert.ok(!p2.schedule.thu.memos['act:copenhagen-plank'] && !p2.schedule.wed.memos['ex:one-hand-swing-ex'], `${label}: old keys gone`);
  eq(p2.schedule.wed.memos['ex:two-hand-swing-ex'], { weightKg: 16, reps: 10 }, `${label}: Program 2 memo follows the renamed row`);
  eq(p1.schedule.wed.memos['ex:two-hand-swing-ex'], { weightKg: 16, reps: 15 }, `${label}: Program 1 Wednesday memo follows the row`);
  eq(p1.schedule.fri.memos['ex:gorilla-rows'], { weightKg: 16, reps: 10 }, `${label}: Program 1 Friday memo follows the row`);
  eq(p1.schedule.sun.memos['ex:pushup-ex'], { reps: 8 }, `${label}: Program 1 Sunday memo follows the row`);
  assert.ok(!p1.schedule.wed.memos['ex:one-hand-swing-ex'] && !p1.schedule.fri.memos['ex:two-hand-row-ex'] && !p1.schedule.sun.memos['ex:kb-pushups-on-ball'], `${label}: no stale keys in Program 1`);
  eq(p1.schedule.mon.memos['ex:gorilla-rows'], { weightKg: 16 }, `${label}: other memos kept`);
  assert.ok(s.exercises['pushup-ex'], `${label}: Pushups added to the library`);
  assert.ok(s.activities['nordic-hamstring-curl'].notes.includes('the next morning'), `${label}: how-to refreshed from the seed`);
  assertReferencesResolve(s, label);
  assertNormalized(s);
  assert.strictEqual(store.get(api.PRE_MIGRATION_BACKUP_KEY), raw, `${label}: pre-update copy kept`);
  eq(JSON.parse(store.get(api.STORAGE_KEY)), s, `${label}: persisted`);
  eq(api.loadState(), s, `${label}: nothing more on the next load`);
  // An edit made afterwards is never undone by the update.
  p1.schedule.wed.complex.exerciseIds[0] = 'one-hand-swing-ex';
  api.saveState();
  assert.strictEqual(api.loadState().programs[0].schedule.wed.complex.exerciseIds[0], 'one-hand-swing-ex', `${label}: later edit kept`);
}

test('a phone that already opened the programs release gets the program update, once', () => {
  assertProgramUpdateOnV2('fresh programs-release install', runRelease(PROGRAMS_RELEASE, {}, { save: true }).store.get('kbapp_state_v1'));
  if (realBackupPath && fs.existsSync(realBackupPath)) {
    const viaV2 = runRelease(PROGRAMS_RELEASE, { kbapp_state_v1: fs.readFileSync(realBackupPath, 'utf8') });
    assertProgramUpdateOnV2('real backup via the programs release', viaV2.store.get('kbapp_state_v1'));
  }
});

test('an update step only acts where the day still looks as expected', () => {
  const v2 = JSON.parse(runRelease(PROGRAMS_RELEASE, {}, { save: true }).store.get('kbapp_state_v1'));
  const [p1, p2] = v2.programs;
  p1.schedule.wed.complex.exerciseIds[0] = 'dead-stop-swing-ex';                        // changed since
  p1.schedule.sun.complex.exerciseIds = p1.schedule.sun.complex.exerciseIds.map(id => (id === 'kb-pushups-on-ball' ? 'one-kb-pushup' : id));
  p1.schedule.fri.complex.exerciseIds.push('gorilla-rows');                               // replacement already there
  p1.schedule.wed.notes = 'Dips optional here (see Monday note). Basketball after training. Bring chalk.'; // text after the removed sentence
  p2.schedule.thu.activities = p2.schedule.thu.activities.filter(a => !['copenhagen-plank', 'nordic-hamstring-curl'].includes(a.activityId));
  v2.schedule = p1.schedule;
  const m = boot().api.migrateState(v2);
  const [q1, q2] = m.programs;
  assert.strictEqual(q1.schedule.wed.complex.exerciseIds[0], 'dead-stop-swing-ex', 'a changed exercise is left alone');
  assert.ok(!q1.schedule.sun.complex.exerciseIds.includes('pushup-ex'), 'nothing to replace, nothing added');
  const fri = q1.schedule.fri.complex.exerciseIds;
  assert.ok(!fri.includes('two-hand-row-ex') && fri.filter(id => id === 'gorilla-rows').length === 1, 'never listed twice');
  assert.ok(!q2.schedule.mon.activities.some(a => a.activityId === 'copenhagen-plank'), 'removed extras are not brought back');
  assert.strictEqual(q1.schedule.wed.notes, 'Dips optional here (see Monday note). Bring chalk.', 'a sentence removed mid-note leaves single spacing');
  assert.ok(!q2.schedule.mon.notes.includes('New in Program 2') && !q2.schedule.thu.notes.includes('New in Program 2'), 'no note about extras that are not there');
});

test('the seed week already includes every program update (fresh installs need none)', () => {
  const { api } = boot();
  const fresh = clone(api.state());
  eq(fresh.meta.appliedUpdates, seeds.PROGRAM_UPDATES.map(u => u.id), 'recorded from the start');
  const s = asStored(fresh);
  s.meta.appliedUpdates = [];
  eq(api.migrateState(s).programs, fresh.programs, 'running them anyway changes nothing');
});

test('the programs-release app.js with this release\'s other files, then this release, ends as a direct upgrade', () => {
  const rawV1 = realBackupPath && fs.existsSync(realBackupPath) ? fs.readFileSync(realBackupPath, 'utf8') : JSON.stringify(firstReleasePhoneState());
  const direct = boot({ storage: { kbapp_state_v1: rawV1 } }).api.state();
  const mixed = bootAsScripts({ storage: { kbapp_state_v1: rawV1 } }, name => (name === 'app.js' ? releaseFile(PROGRAMS_RELEASE, 'js/app.js') : null));
  eq(mixed.errors, [], 'the older app.js runs on the newer seeds');
  assert.strictEqual(JSON.parse(mixed.store.get('kbapp_state_v1')).meta.schemaVersion, 2);
  const after = boot({ storage: { kbapp_state_v1: mixed.store.get('kbapp_state_v1') } }).api.state();
  eq(after.programs, direct.programs, 'same programs');
  eq(after.history, direct.history, 'same history');
  eq(Object.keys(after.exercises).sort(), Object.keys(direct.exercises).sort(), 'same exercise library');
});

if (realBackupPath && fs.existsSync(realBackupPath)) {
  const raw = fs.readFileSync(realBackupPath, 'utf8');
  const backup = JSON.parse(raw);
  test(`real backup (${path.basename(realBackupPath)}) migrates cleanly`, () => {
    const { api, store } = boot({ storage: { kbapp_state_v1: raw } });
    const s = api.state();
    eq(stripMemos(s.programs[0].schedule), expectedAsRun(backup.schedule), 'Program 1 is the phone\'s schedule, updated to how it is run');
    eq(s.history, backup.history, `all ${backup.history.length} logged sessions kept`);
    assertProgram2MirrorsProgram1(s.programs[0], s.programs[1], 'real');
    assertReferencesResolve(s, 'real');
    assertNormalized(s);
    assertProgram1LabelsUnchanged(api, 'real');
    assert.strictEqual(store.get(api.PRE_MIGRATION_BACKUP_KEY), raw);
    s.programs.forEach(p => api.getAllWarnings(api.programView(p)));
    eq(api.loadState(), s, 'idempotent on the real data too');
  });
} else if (realBackupPath) {
  console.log(`SKIP real backup: ${realBackupPath} not found`);
}

(async () => {
  let passed = 0;
  for (const [name, fn] of tests) {
    try { await fn(); passed++; console.log(`PASS ${name}`); }
    catch (e) { console.log(`FAIL ${name}\n  ${e.stack.split('\n').slice(0, 4).join('\n  ')}`); process.exitCode = 1; }
  }
  console.log(`\n${passed} passed${process.exitCode ? ', SOME FAILED' : ''}`);
})();
