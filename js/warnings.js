// Pure, rule-based advisory warnings — never blocking. Consumes coverage.js
// output + a program view ({ movements, exercises, activities, schedule },
// built by programView() in app.js), returns plain data; app.js is the only
// place that ever renders these (a compact badge that opens a popup list).
// Each warning: { id, severity: 'info'|'warn', scope: 'day'|'week', dayKey, message }

function dayHasComplexOrActivities(day) {
  return !!day.complex || day.activities.length > 0;
}

function checkDayRedundancy(view, dayKey) { // KARTA:varning-dubbel
  const day = view.schedule[dayKey];
  if (!dayHasComplexOrActivities(day)) return [];
  const contributors = {}; // muscleKey -> [labels]
  // The complex is one block of work: in a full-body complex several of its
  // exercises share muscles on purpose, so it counts once. The warning is for
  // the complex and an extra (or two extras) loading the same muscle, and it
  // is a note, not a warning: a core finisher after the complex is a choice.
  if (day.complex) {
    const complexMuscles = new Set();
    day.complex.exerciseIds.forEach(id => {
      const exercise = view.exercises[id];
      if (!exercise || exercise.status !== 'active') return;
      getExerciseMuscles(exercise, view.movements).primary.forEach(m => complexMuscles.add(m));
    });
    complexMuscles.forEach(m => { (contributors[m] = contributors[m] || []).push('the complex'); });
  }
  day.activities.forEach(a => {
    const activity = view.activities[a.activityId];
    if (!activity) return;
    activity.primaryMuscles.forEach(m => { (contributors[m] = contributors[m] || []).push(activity.name); });
  });
  const warnings = [];
  Object.entries(contributors).forEach(([muscle, names]) => {
    if (names.length >= 2) {
      warnings.push({
        id: `redundancy-${dayKey}-${muscle}`, severity: 'info', scope: 'day', dayKey,
        message: `${MUSCLE_LABELS[muscle]} is primary for ${names.slice(0, -1).join(', ')} and ${names[names.length - 1]} today — possibly more than needed.`
      });
    }
  });
  return warnings;
}

function checkWeeklyGaps(weeklyCoverage) { // KARTA:varning-lucka
  return Object.entries(weeklyCoverage)
    .filter(([, row]) => row.primaryCount === 0)
    .map(([muscle]) => ({
      id: `gap-${muscle}`, severity: 'info', scope: 'week', dayKey: null,
      message: `${MUSCLE_LABELS[muscle]} has zero primary work anywhere this week.`
    }));
}

function checkHighImpactClash(view, dayKey) { // KARTA:varning-belastning
  const day = view.schedule[dayKey];
  const highImpact = day.activities
    .map(a => view.activities[a.activityId])
    .filter(a => a && a.impactLevel === 'high');
  if (highImpact.length >= 2) {
    return [{
      id: `impact-${dayKey}`, severity: 'warn', scope: 'day', dayKey,
      message: `${highImpact.map(a => a.name).join(' + ')} are ${highImpact.length === 2 ? 'both' : 'all'} high-impact/explosive and scheduled the same day.`
    }];
  }
  return [];
}

function checkAdjacentDayOverlap(view) { // KARTA:varning-intilliggande
  const warnings = [];
  for (let i = 0; i < DAY_ORDER.length; i++) {
    const dayA = DAY_ORDER[i];
    const dayB = DAY_ORDER[(i + 1) % DAY_ORDER.length]; // wraps sun -> mon
    const musclesA = getDayMuscles(view, dayA).primary;
    const musclesB = getDayMuscles(view, dayB).primary;
    const shared = [...musclesA].filter(m => musclesB.has(m));
    if (shared.length > 0) {
      warnings.push({
        id: `adjacent-${dayA}-${dayB}`, severity: 'info', scope: 'day', dayKey: dayB,
        message: `${DAY_LABELS[dayA]} and ${DAY_LABELS[dayB]} are back-to-back and both hit ${shared.map(m => MUSCLE_LABELS[m]).join(', ')} as primary — no rest day between them.`
      });
    }
  }
  return warnings;
}

function getAllWarnings(view) { // KARTA:varningar
  const weeklyCoverage = getWeeklyCoverage(view);
  return [
    ...DAY_ORDER.flatMap(d => checkDayRedundancy(view, d)),
    ...checkWeeklyGaps(weeklyCoverage),
    ...DAY_ORDER.flatMap(d => checkHighImpactClash(view, d)),
    ...checkAdjacentDayOverlap(view)
  ];
}
