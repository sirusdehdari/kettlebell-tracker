// Schematic front and back body map, drawn side by side in one SVG. Each
// figure is drawn as its left half and mirrored, so both sides always match.
// Muscle shapes carry data-muscle="<MUSCLE_KEYS value>" and are coloured by
// colorBodyMap(); the silhouette is never touched by JS. Every muscle key must
// have at least one shape (test/check-integrity.js checks this).

const BODY_HALF = 90; // the figure's centre line; mirroring is around it

// Silhouette parts drawn on one side and mirrored (the centre parts are symmetric already).
const SILHOUETTE_SIDE = [
  'M52 64C42 66 36 78 35 96C34 114 36 128 39 142L55 142C56 126 57 110 56 96C55 84 55 72 52 64Z', // upper arm
  'M39 144C35 160 32 178 31 198L43 200C46 184 52 164 55 146Z', // forearm
  'M37 200C31 202 29 210 31 217C33 223 41 223 43 217C45 211 44 203 37 200Z', // hand
  'M60 214C57 240 57 270 61 298C62 306 63 312 64 318L87 318C88 290 89 250 89 216Z', // thigh
  'M64 320C61 350 63 380 66 410L82 410C85 380 88 350 87 320Z', // shin
  'M66 408C60 412 60 422 68 424L84 424C86 418 85 411 82 408Z' // foot
];
const SILHOUETTE_CENTRE = [
  '<ellipse cx="90" cy="25" rx="16" ry="19"/>',
  '<rect x="82" y="38" width="16" height="20" rx="6"/>',
  '<path d="M78 54C70 56 58 58 52 64C48 70 50 84 54 96C58 118 62 142 62 164C62 182 58 198 60 214L120 214C122 198 118 182 118 164C118 142 122 118 126 96C130 84 132 70 128 64C122 58 110 56 102 54Z"/>'
];

// [muscle key, path] for one side of each view.
const FRONT_MUSCLES = [
  ['side-delts', 'M51 64C43 66 38 74 37 86C38 93 41 97 45 98C45 88 47 78 52 70Z'],
  ['front-delts', 'M56 64C50 66 47 74 47 84C51 82 55 80 59 80C61 74 60 68 56 64Z'],
  ['chest', 'M88 66C80 64 67 66 61 74C58 84 61 94 69 98C77 101 85 99 88 94Z'],
  ['biceps', 'M40 101C38 112 39 125 42 135C47 135 52 129 53 118C53 108 50 101 45 99Z'],
  ['forearms', 'M40 147C36 160 34 175 34 189C38 189 42 181 46 170C49 160 52 152 53 147Z'],
  ['abs', 'M80 104h8v12h-8z'],
  ['abs', 'M80 120h8v12h-8z'],
  ['abs', 'M80 136h8v12h-8z'],
  ['abs', 'M80 152h8v18h-8z'],
  ['obliques', 'M65 106C63 126 65 148 70 166L77 164C76 146 76 126 77 104Z'],
  ['hip-flexors', 'M69 176C73 186 78 196 84 206L88 202C84 190 80 182 76 174Z'],
  ['quads', 'M62 224C59 250 61 280 68 304C72 312 80 312 84 304C88 276 88 244 85 222C78 216 68 216 62 224Z'],
  ['calves', 'M65 326C62 342 63 360 67 374C70 370 72 356 72 340C72 332 70 326 65 326Z']
];
const BACK_MUSCLES = [
  ['traps', 'M89 42L89 112C84 100 76 86 66 74C61 70 57 68 54 66C64 60 75 56 82 54Z'],
  ['rear-delts', 'M52 64C44 66 39 76 39 87C45 89 51 85 56 78C58 72 56 66 52 64Z'],
  ['side-delts', 'M40 78C36 84 36 92 39 98C42 96 44 90 44 84Z'],
  ['triceps', 'M40 101C37 112 38 126 41 137C46 137 52 131 54 118C54 108 51 101 46 99Z'],
  ['forearms', 'M40 147C36 160 34 175 34 189C38 189 42 181 46 170C49 160 52 152 53 147Z'],
  ['lats', 'M62 90C60 110 64 134 74 152C80 148 84 136 86 120C80 108 74 98 66 88Z'],
  ['lower-back', 'M82 128h6v50h-6z'],
  ['glutes', 'M62 190C58 204 62 220 76 224C84 225 89 218 89 206L89 190C80 184 69 184 62 190Z'],
  ['hamstrings', 'M63 230C60 256 63 284 70 306L84 306C88 282 88 254 86 230C78 226 70 226 63 230Z'],
  ['calves', 'M66 324C60 338 61 360 69 374C76 375 84 364 86 346C87 334 84 326 79 322C74 320 69 321 66 324Z']
];

function bodyFigure(view, muscles, label) {
  const mirror = inner => `${inner}<g transform="translate(${BODY_HALF * 2} 0) scale(-1 1)">${inner}</g>`;
  const silhouette = SILHOUETTE_CENTRE.join('') + mirror(SILHOUETTE_SIDE.map(d => `<path d="${d}"/>`).join(''));
  const shapes = mirror(muscles.map(([key, d]) => `<path data-muscle="${key}" d="${d}"><title>${MUSCLE_LABELS[key]}</title></path>`).join(''));
  const centreLine = view === 'back' ? '<path class="body-line" d="M90 58V188"/>' : '<path class="body-line" d="M90 62V100"/>';
  return `
    <g class="silhouette">${silhouette}</g>
    ${centreLine}
    <g data-view="${view}" class="muscle-layer">${shapes}</g>
    <text class="bodymap-label" x="${BODY_HALF}" y="446">${label}</text>`;
}

function renderBodyMapSVG() { // KARTA:kroppskarta-svg
  return `
    <svg id="bodymap-svg" viewBox="0 0 372 452" xmlns="http://www.w3.org/2000/svg" class="bodymap" role="img" aria-label="Body map, front and back">
      <g>${bodyFigure('front', FRONT_MUSCLES, 'Front')}</g>
      <g transform="translate(192 0)">${bodyFigure('back', BACK_MUSCLES, 'Back')}</g>
    </svg>`;
}

// muscleUnion: { primary: Set, secondary: Set }. levels (optional): { key: 0..4 }
// for the week's load; when given it decides the colour instead.
function colorBodyMap(svgRoot, muscleUnion, levels) { // KARTA:kroppskarta-farg
  if (!svgRoot) return;
  MUSCLE_KEYS.forEach(key => {
    let fill = 'var(--muscle-none)';
    if (levels) fill = levels[key] ? `var(--heat-${Math.min(levels[key], 4)})` : 'var(--muscle-none)';
    else if (muscleUnion.primary.has(key)) fill = 'var(--muscle-primary)';
    else if (muscleUnion.secondary.has(key)) fill = 'var(--muscle-secondary)';
    svgRoot.querySelectorAll(`[data-muscle="${key}"]`).forEach(el => { el.style.fill = fill; });
  });
}
