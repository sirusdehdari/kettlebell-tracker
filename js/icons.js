// Line icons (24x24, drawn with currentColor) used instead of emoji, which
// look different on every device. icon(name) returns inline SVG markup.

const ICON_PATHS = { // KARTA:ikoner
  kettlebell: '<path d="M9 9V6.5a3 3 0 0 1 6 0V9"/><path d="M7.2 19.5a6.5 6.5 0 1 1 9.6 0Z"/>',
  body: '<circle cx="12" cy="4.5" r="2"/><path d="M5 9l7-1.5L19 9M12 7.5V14M9 21l3-7 3 7"/>',
  more: '<circle cx="5" cy="12" r="1.4"/><circle cx="12" cy="12" r="1.4"/><circle cx="19" cy="12" r="1.4"/>',
  ball: '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5v17M6.5 5.5c2.8 3.6 2.8 9.4 0 13M17.5 5.5c-2.8 3.6-2.8 9.4 0 13"/>',
  jump: '<path d="M12 15V4M8 8l4-4 4 4M6 20h12"/>',
  bar: '<path d="M3 4.5h18M8 4.5v3M16 4.5v3"/><circle cx="12" cy="10.5" r="2"/><path d="M8 7.5l4 5 4-5M12 15v5"/>',
  stretch: '<path d="M12 20c-4-2-7-6-7-11 4 0 7 3 7 6 0-3 3-6 7-6 0 5-3 9-7 11Z"/>',
  dumbbell: '<path d="M6.5 7v10M17.5 7v10M3.5 9.5v5M20.5 9.5v5M6.5 12h11"/>',
  rest: '<path d="M19 14.5A7.5 7.5 0 1 1 9.5 5a6 6 0 0 0 9.5 9.5Z"/>',
  warning: '<path d="M12 4l9 16H3Z"/><path d="M12 10v4M12 17v.01"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.01"/>'
};

function icon(name, cls = '') { // KARTA:ikon
  return `<svg class="icon ${cls}" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${ICON_PATHS[name] || ''}</svg>`;
}

// Program tab: a calendar page with the program's number on it.
function programIcon(number) {
  return `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><rect x="3.5" y="5" width="17" height="15.5" rx="2.5"/><path d="M3.5 9.5h17M8 3v4M16 3v4"/><text x="12" y="18.2" text-anchor="middle" class="icon-number">${number}</text></svg>`;
}
