// Symbole als Inline-SVG (24er-Raster, Strichfarbe = Textfarbe), damit sie überall gleich aussehen.

const PATHS = {
  back: '<path d="M15 5l-7 7 7 7"/>',
  next: '<path d="M9 5l7 7-7 7"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  more: '<path d="M5 12h.01M12 12h.01M19 12h.01" stroke-width="3.2"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  play: '<path d="M8 5.5v13l10.5-6.5z" fill="currentColor"/>',
  settings: '<path d="M4 7h8M18 7h2M4 17h2M12 17h8"/><circle cx="15" cy="7" r="3"/><circle cx="9" cy="17" r="3"/>',
  fullscreen: '<path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/>',
  shrink: '<path d="M9 4v5H4M20 9h-5V4M15 20v-5h5M4 15h5v5"/>',
  sound: '<path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z"/><path d="M15.5 9a4 4 0 010 6M18 6.5a8 8 0 010 11"/>',
  muted: '<path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z"/><path d="M16 10l4.5 4.5M20.5 10L16 14.5"/>',
  pad: '<rect x="2.5" y="7" width="19" height="10.5" rx="5.2"/><path d="M8 10.2v4M6 12.2h4"/><path d="M15 13.4h.01M17.8 11.2h.01" stroke-width="2.6"/>',
  swap: '<path d="M4 8.5h14M14.5 5L18 8.5 14.5 12M20 15.5H6M9.5 12L6 15.5 9.5 19"/>',
  restart: '<path d="M19 12a7 7 0 11-2.2-5.1"/><path d="M19.5 3.5v4.2h-4.2"/>',
  exit: '<path d="M10 4H5v16h5M14 8l4 4-4 4M18 12H9"/>',
  file: '<path d="M6 3.5h8l4 4v13H6z"/><path d="M14 3.5v4h4"/>',
  backup: '<path d="M12 4v10M8 10.5l4 4 4-4M5 19.5h14"/>',
  restore: '<path d="M12 14.5v-10M8 8l4-4 4 4M5 19.5h14"/>',
  cart: '<path d="M5 3.5h11.5V6H19v14.5H5z"/><path d="M8 9.5h8v6.5H8z"/>',
  hull: '<rect x="6" y="2.5" width="12" height="19" rx="2.5"/><path d="M8.7 5.5h6.6v5.5H8.7zM9.8 14.5v3M8.3 16h3M15 15.3h.01"/>',
  keyboard: '<rect x="2.5" y="6" width="19" height="12" rx="2.5"/><path d="M6.5 10h.01M10 10h.01M14 10h.01M17.5 10h.01M8 14.2h8"/>',
  trash: '<path d="M5 7h14M9.5 7V4.5h5V7M7 7l.8 13h8.4L17 7"/>',
};

export const icon = (name) =>
  `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${PATHS[name]}</svg>`;
