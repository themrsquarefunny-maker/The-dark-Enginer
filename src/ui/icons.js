// ui/icons.js — minimalist inline SVG icon set (stroke, currentColor).
// Inline SVG keeps the app dependency-free and renders crisply at any size.

const STROKE = {
  back:   '<path d="M14.5 5.5 8 12l6.5 6.5"/>',
  plus:   '<path d="M12 5v14M5 12h14"/>',
  image:  '<rect x="3.5" y="4.5" width="17" height="15" rx="2.2"/><circle cx="9" cy="9.6" r="1.7"/><path d="M4.5 17.8l4.6-4.6 3.4 3.4 2.9-2.9 4.1 4.1"/>',
  save:   '<path d="M5.5 4.5h10.2l2.8 2.8v12.2a.8.8 0 0 1-.8.8H5.5a.8.8 0 0 1-.8-.8V5.3a.8.8 0 0 1 .8-.8z"/><path d="M8.2 4.7v4.6h7V4.7M8.2 19.5v-6h7.6v6"/>',
  undo:   '<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>',
  redo:   '<path d="m15 14 5-5-5-5"/><path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13"/>',
  trash:  '<path d="M4.5 7h15"/><path d="M9.5 7V5.2a1.2 1.2 0 0 1 1.2-1.2h2.6a1.2 1.2 0 0 1 1.2 1.2V7"/><path d="m6.5 7 .9 12.1a1.9 1.9 0 0 0 1.9 1.9h5.4a1.9 1.9 0 0 0 1.9-1.9L17.5 7"/><path d="M10 11v6M14 11v6"/>',
  pencil: '<path d="M17 3.7a2.1 2.1 0 0 1 3 3L8 18.7l-4.3 1.3 1.3-4.3z"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="m20 20-3.8-3.8"/>',
  clock:  '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  gear:   '<circle cx="12" cy="12" r="3.1"/><path d="M12 3v2.4M12 18.6V21M3 12h2.4M18.6 12H21M5.6 5.6l1.7 1.7M16.7 16.7l1.7 1.7M18.4 5.6l-1.7 1.7M7.3 16.7l-1.7 1.7"/>',
  info:   '<circle cx="12" cy="12" r="8.5"/><path d="M12 11.2V16"/><path d="M12 8.2h.01"/>',
  close:  '<path d="M6 6l12 12M18 6 6 18"/>',
  copy:   '<rect x="9.5" y="9.5" width="10.5" height="10.5" rx="2"/><path d="M14.5 6.5v-1a2 2 0 0 0-2-2h-7a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h1"/>',
  chev:   '<path d="m6 9.5 6 6 6-6"/>',
  layout: '<rect x="3.5" y="4.5" width="17" height="15" rx="2.2"/><path d="M9.7 4.5v15"/>',
  check:  '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  alert:  '<path d="M12 3.8 2.8 19.6a.7.7 0 0 0 .6 1h17.2a.7.7 0 0 0 .6-1z"/><path d="M12 9.5v4.5M12 17.3h.01"/>',
  power:  '<path d="M12 3.5V11"/><path d="M6.7 6.8a7.5 7.5 0 1 0 10.6 0"/>',
  hand:   '<path d="M18 11V6a2 2 0 0 0-4 0v5"/><path d="M14 10V4a2 2 0 0 0-4 0v6"/><path d="M10 10.5V6a2 2 0 0 0-4 0v8"/><path d="M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.86-5.99-2.34l-3.6-3.6a2 2 0 0 1 2.83-2.82L7 15"/>',
  cursor: '<path d="M5.5 4.5 12 19.5l2.2-6.3 6.3-2.2z"/>',
  move:   '<path d="M12 3v18M3 12h18"/><path d="m9 5.5 3-3 3 3M9 18.5l3 3 3-3M5.5 9 2.5 12l3 3M18.5 9l3 3-3 3"/>',
  expand: '<path d="M9 4H4v5M15 4h5v5M9 20H4v-5M15 20h5v-5"/>',
  rotcw:  '<path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/>',
  minus:  '<path d="M5 12h14"/>',
  maximize:'<path d="M8 4H4v4M16 4h4v4M8 20H4v-4M16 20h4v-4"/>',
  refresh:'<path d="M3 12a9 9 0 1 1 2.64 6.36L3 16"/><path d="M3 21v-5h5"/>',
  sliders:'<path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3"/><path d="M2 14h4M10 8h4M18 16h4"/>',
  script: '<rect x="4" y="3.5" width="16" height="17" rx="2.2"/><path d="M8.5 8h7M8.5 12h7M8.5 16h4"/>',
  blocks: '<rect x="4" y="4" width="16" height="7" rx="1.8"/><rect x="4" y="13" width="16" height="7" rx="1.8"/><path d="M7.5 7.5h.01M7.5 16.5h.01"/>',
  button: '<rect x="3.5" y="7" width="17" height="10" rx="3"/><path d="M8.5 12h7"/>',
};

const FILLED = {
  play: '<path d="M8.2 5.4v13.2a.6.6 0 0 0 .9.5l10.4-6.6a.6.6 0 0 0 0-1L9.1 4.9a.6.6 0 0 0-.9.5z"/>',
  stop: '<rect x="6.8" y="6.8" width="10.4" height="10.4" rx="1.6"/>',
  pause: '<rect x="7" y="5.5" width="3.4" height="13" rx="1"/><rect x="13.6" y="5.5" width="3.4" height="13" rx="1"/>',
  more: '<circle cx="12" cy="5.6" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="12" cy="18.4" r="1.5"/>',
};

export function icon(name, size = 18){
  const s = size || 18;
  if(STROKE[name]){
    return `<svg class="ic" width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${STROKE[name]}</svg>`;
  }
  if(FILLED[name]){
    return `<svg class="ic" width="${s}" height="${s}" viewBox="0 0 24 24" fill="currentColor" stroke="none" aria-hidden="true">${FILLED[name]}</svg>`;
  }
  return '';
}

// The Dark Enginer monogram — outlined "D" on a dark rounded square.
export function logo(size = 64){
  return `<svg width="${size}" height="${size}" viewBox="0 0 64 64" aria-hidden="true">`
    + `<rect width="64" height="64" rx="14" fill="#101013"/>`
    + `<rect x="0.5" y="0.5" width="63" height="63" rx="13.5" fill="none" stroke="rgba(255,255,255,.14)"/>`
    + `<path fill-rule="evenodd" fill="#f2f2f4" d="M20 15h9a17 17 0 0 1 0 34h-9zm6 6v22h3a11 11 0 0 0 0-22z"/>`
    + `</svg>`;
}
