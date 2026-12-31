// Bộ icon SVG inline (phong cách Lucide, nét 1.75, đầu nét tròn). Không tải tài nguyên ngoài.

const P = (d: string) => `<path d="${d}"/>`;

const ICONS: Record<string, string> = {
  'arrow-left': P('M19 12H5') + P('m12 19-7-7 7-7'),
  'arrow-right': P('M5 12h14') + P('m12 5 7 7-7 7'),
  'arrow-up': P('m5 12 7-7 7 7') + P('M12 19V5'),
  'arrow-down': P('M12 5v14') + P('m19 12-7 7-7-7'),
  'rotate-cw': P('M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8') + P('M21 3v5h-5'),
  'rotate-ccw': P('M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8') + P('M3 3v5h5'),
  'refresh-cw': P('M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8') + P('M21 3v5h-5') + P('M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16') + P('M8 16H3v5'),
  x: P('M18 6 6 18') + P('m6 6 12 12'),
  plus: P('M5 12h14') + P('M12 5v14'),
  minus: P('M5 12h14'),
  home: P('M3 10.5 12 3l9 7.5') + P('M5 9.5V21h14V9.5') + P('M9 21v-6h6v6'),
  square: '<rect width="13" height="13" x="5.5" y="5.5" rx="2"/>',
  copy: '<rect width="13" height="13" x="8.5" y="8.5" rx="2"/>' + P('M5 16.5A2.5 2.5 0 0 1 2.5 14V5A2.5 2.5 0 0 1 5 2.5h9A2.5 2.5 0 0 1 16.5 5'),
  lock: '<rect width="17" height="11" x="3.5" y="10.5" rx="2.5"/>' + P('M7.5 10.5V7a4.5 4.5 0 0 1 9 0v3.5') + '<circle cx="12" cy="16" r="1" fill="currentColor" stroke="none"/>',
  info: '<circle cx="12" cy="12" r="9.5"/>' + P('M12 16.5v-5') + P('M12 8h.01'),
  'alert-triangle': P('m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z') + P('M12 9v4') + P('M12 17h.01'),
  'alert-circle': '<circle cx="12" cy="12" r="9.5"/>' + P('M12 8v4.5') + P('M12 16h.01'),
  'check-circle': P('M21.8 10A10 10 0 1 1 17 3.34') + P('m9 11 3 3L22 4'),
  'x-circle': '<circle cx="12" cy="12" r="9.5"/>' + P('m15 9-6 6') + P('m9 9 6 6'),
  globe: '<circle cx="12" cy="12" r="9.5"/>' + P('M12 2.5a14.5 14.5 0 0 0 0 19 14.5 14.5 0 0 0 0-19') + P('M2.5 12h19'),
  search: '<circle cx="11" cy="11" r="7.5"/>' + P('m21 21-4.3-4.3'),
  star: P('M11.5 3.2a.6.6 0 0 1 1 0l2.4 4.9 5.4.8a.6.6 0 0 1 .3 1l-3.9 3.8.9 5.4a.6.6 0 0 1-.9.6L12 17.2l-4.8 2.5a.6.6 0 0 1-.9-.6l.9-5.4-3.9-3.8a.6.6 0 0 1 .3-1l5.4-.8Z'),
  download: P('M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4') + P('m7 10 5 5 5-5') + P('M12 15V3'),
  'more-vertical': '<circle cx="12" cy="5" r="1.5" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.5" fill="currentColor" stroke="none"/><circle cx="12" cy="19" r="1.5" fill="currentColor" stroke="none"/>',
  'more-horizontal': '<circle cx="5" cy="12" r="1.5" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.5" fill="currentColor" stroke="none"/><circle cx="19" cy="12" r="1.5" fill="currentColor" stroke="none"/>',
  sliders: P('M21 4h-7') + P('M10 4H3') + P('M21 12h-9') + P('M8 12H3') + P('M21 20h-5') + P('M12 20H3') + P('M14 2v4') + P('M8 10v4') + P('M16 18v4'),
  bookmark: P('m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2Z'),
  clock: '<circle cx="12" cy="12" r="9.5"/>' + P('M12 6.5V12l3.5 2'),
  compass: '<circle cx="12" cy="12" r="9.5"/>' + P('m16.2 7.8-2.1 6.3-6.3 2.1 2.1-6.3Z'),
  'panel-left': '<rect width="18" height="18" x="3" y="3" rx="2.5"/>' + P('M9 3v18'),
  'panel-left-close': '<rect width="18" height="18" x="3" y="3" rx="2.5"/>' + P('M9 3v18') + P('m16.5 15-3-3 3-3'),
  'panel-left-open': '<rect width="18" height="18" x="3" y="3" rx="2.5"/>' + P('M9 3v18') + P('m13.5 9 3 3-3 3'),
  printer: P('M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2') + P('M6 9V3h12v6') + '<rect x="6" y="14" width="12" height="7" rx="1"/>',
  code: P('m16 18 6-6-6-6') + P('m8 6-6 6 6 6'),
  'log-out': P('M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4') + P('m16 17 5-5-5-5') + P('M21 12H9'),
  power: P('M12 2.5v9') + P('M18.4 6.9a8.5 8.5 0 1 1-12.77.04'),
  sun: '<circle cx="12" cy="12" r="4"/>' + P('M12 2.5v2') + P('M12 19.5v2') + P('m4.93 4.93 1.41 1.41') + P('m17.66 17.66 1.41 1.41') + P('M2.5 12h2') + P('M19.5 12h2') + P('m6.34 17.66-1.41 1.41') + P('m19.07 4.93-1.41 1.41'),
  moon: P('M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z'),
  monitor: '<rect width="19" height="13" x="2.5" y="3.5" rx="2"/>' + P('M8 21h8') + P('M12 16.5V21'),
  palette: '<circle cx="13.5" cy="6.5" r="1" fill="currentColor" stroke="none"/><circle cx="17.5" cy="10.5" r="1" fill="currentColor" stroke="none"/><circle cx="8.5" cy="7.5" r="1" fill="currentColor" stroke="none"/><circle cx="6.5" cy="12.5" r="1" fill="currentColor" stroke="none"/>' + P('M12 2.5C6.8 2.5 2.5 6.8 2.5 12s4.3 9.5 9.5 9.5c.93 0 1.65-.74 1.65-1.65 0-.42-.18-.8-.44-1.08-.28-.28-.44-.63-.44-1.1a1.63 1.63 0 0 1 1.67-1.67h1.96c3 0 5.6-2.5 5.6-5.55C21.97 6.2 17.5 2.5 12 2.5Z'),
  image: '<rect width="18" height="18" x="3" y="3" rx="2.5"/>' + '<circle cx="8.8" cy="8.8" r="1.7"/>' + P('m21 15-3.1-3.1a2 2 0 0 0-2.8 0L6 21'),
  folder: P('M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z'),
  'folder-open': P('m6 14 1.5-2.9A2 2 0 0 1 9.24 10H20a2 2 0 0 1 1.94 2.5l-1.54 6a2 2 0 0 1-1.95 1.5H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H18a2 2 0 0 1 2 2v2'),
  'folder-plus': P('M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z') + P('M12 10v6') + P('M9 13h6'),
  trash: P('M3 6h18') + P('M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6') + P('M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2') + P('M10 11v6') + P('M14 11v6'),
  edit: P('M17 3a2.85 2.85 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z') + P('m15 5 4 4'),
  check: P('M20 6 9 17l-5-5'),
  'chevron-down': P('m6 9 6 6 6-6'),
  'chevron-right': P('m9 18 6-6-6-6'),
  'chevron-left': P('m15 18-6-6 6-6'),
  'chevron-up': P('m18 15-6-6-6 6'),
  'external-link': P('M15 3h6v6') + P('M10 14 21 3') + P('M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6'),
  play: '<path d="m7 4 13 8-13 8Z" fill="currentColor" stroke="none"/>',
  pause: '<rect x="6" y="4.5" width="4.2" height="15" rx="1.2" fill="currentColor" stroke="none"/><rect x="13.8" y="4.5" width="4.2" height="15" rx="1.2" fill="currentColor" stroke="none"/>',
  pin: P('M12 17v5') + P('M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z'),
  volume: P('M11 4.7a.7.7 0 0 0-1.2-.5L6.4 7.6A1.4 1.4 0 0 1 5.4 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.4a1.4 1.4 0 0 1 1 .4l3.4 3.4a.7.7 0 0 0 1.2-.5z') + P('M15.5 8.5a5 5 0 0 1 0 7') + P('M18.6 5.4a9 9 0 0 1 0 14.2'),
  zap: P('M4 14a1 1 0 0 1-.78-1.63l9.9-10.2a.5.5 0 0 1 .86.46l-1.92 6.02A1 1 0 0 0 13 10h7a1 1 0 0 1 .78 1.63l-9.9 10.2a.5.5 0 0 1-.86-.46l1.92-6.02A1 1 0 0 0 11 14z'),
  shield: P('M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z'),
  languages: P('m5 8 6 6') + P('m4 14 6-6 2-3') + P('M2 5h12') + P('M7 2h1') + P('m22 22-5-10-5 10') + P('M14 18h6'),
  cpu: '<rect width="15" height="15" x="4.5" y="4.5" rx="2"/>' + '<rect width="5" height="5" x="9.5" y="9.5" rx="1"/>' + P('M15 2.5v2') + P('M15 19.5v2') + P('M2.5 15h2') + P('M2.5 9h2') + P('M19.5 15h2') + P('M19.5 9h2') + P('M9 2.5v2') + P('M9 19.5v2'),
  'hard-drive': P('M22 12H2') + P('M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z') + P('M6 16h.01') + P('M10 16h.01'),
  'file-text': P('M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z') + P('M14 2v4a2 2 0 0 0 2 2h4') + P('M10 9H8') + P('M16 13H8') + P('M16 17H8'),
  layout: '<rect width="7" height="9" x="3" y="3" rx="1.5"/><rect width="7" height="5" x="14" y="3" rx="1.5"/><rect width="7" height="9" x="14" y="12" rx="1.5"/><rect width="7" height="5" x="3" y="16" rx="1.5"/>',
  upload: P('M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4') + P('m17 8-5-5-5 5') + P('M12 3v12'),
  save: P('M15.2 3a2 2 0 0 1 1.4.6l3.8 3.8a2 2 0 0 1 .6 1.4V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z') + P('M17 21v-7a1 1 0 0 0-1-1H8a1 1 0 0 0-1 1v7') + P('M7 3v4a1 1 0 0 0 1 1h7'),
  'corner-down-right': P('m15 10 5 5-5 5') + P('M4 4v7a4 4 0 0 0 4 4h12'),
  grid: '<rect width="7" height="7" x="3.5" y="3.5" rx="1.5"/><rect width="7" height="7" x="13.5" y="3.5" rx="1.5"/><rect width="7" height="7" x="13.5" y="13.5" rx="1.5"/><rect width="7" height="7" x="3.5" y="13.5" rx="1.5"/>',
  'list-filter': P('M3 6h18') + P('M7 12h10') + P('M10 18h4'),
  spark: P('M12 3v3') + P('M12 18v3') + P('M3 12h3') + P('M18 12h3') + P('m5.6 5.6 2.1 2.1') + P('m16.3 16.3 2.1 2.1') + P('m18.4 5.6-2.1 2.1') + P('m7.7 16.3-2.1 2.1'),
  'circle-dot': '<circle cx="12" cy="12" r="9.5"/>' + '<circle cx="12" cy="12" r="2.6" fill="currentColor" stroke="none"/>',
  'mouse-pointer': P('M4.5 3.5 20 10.2l-7 2.3-2.4 6.9Z'),
  'rotate-3d': P('M21 12a9 9 0 1 1-2.64-6.36') + P('M21 3v6h-6'),
  bell: P('M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9') + P('M10.3 21a1.94 1.94 0 0 0 3.4 0'),
  'move-vertical': '<circle cx="9" cy="6" r="1.2" fill="currentColor" stroke="none"/><circle cx="9" cy="12" r="1.2" fill="currentColor" stroke="none"/><circle cx="9" cy="18" r="1.2" fill="currentColor" stroke="none"/><circle cx="15" cy="6" r="1.2" fill="currentColor" stroke="none"/><circle cx="15" cy="12" r="1.2" fill="currentColor" stroke="none"/><circle cx="15" cy="18" r="1.2" fill="currentColor" stroke="none"/>',
  database: '<ellipse cx="12" cy="5.5" rx="8.5" ry="3"/>' + P('M3.5 5.5v6c0 1.66 3.8 3 8.5 3s8.5-1.34 8.5-3v-6') + P('M3.5 11.5v6c0 1.66 3.8 3 8.5 3s8.5-1.34 8.5-3v-6'),
  cookie: P('M12 2.5a9.5 9.5 0 1 0 9.5 9.5 4.5 4.5 0 0 1-5.9-4.3A4.5 4.5 0 0 1 12 2.5Z') + P('M8.5 9.5h.01') + P('M15 15.5h.01') + P('M10.5 15h.01') + P('M8 13.5h.01'),
  'trash-2': P('M3 6h18') + P('M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6'),
};

export const ICON_NAMES = Object.keys(ICONS);

/** Trả về phần tử <span class="ico"> chứa SVG inline. */
export function icon(name: string, size = 18, extraClass = ''): HTMLSpanElement {
  const span = document.createElement('span');
  span.className = 'ico' + (extraClass ? ' ' + extraClass : '');
  span.setAttribute('aria-hidden', 'true');
  const body = ICONS[name] ?? ICONS['circle-dot'];
  // Nội dung icon là hằng số tĩnh trong mã nguồn, không phải dữ liệu trang.
  span.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;
  return span;
}

/** Biểu tượng thương hiệu VIREX (chữ V cách điệu trong ô bo góc). */
export function brandMark(size = 24, cls = ''): HTMLSpanElement {
  const span = document.createElement('span');
  span.className = 'brand-mark' + (cls ? ' ' + cls : '');
  span.setAttribute('aria-hidden', 'true');
  span.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 32 32" fill="none"><rect width="32" height="32" rx="9" fill="var(--accent)"/><path d="M8.2 10.2 15.1 22a1 1 0 0 0 1.8 0l6.9-11.8" stroke="var(--accent-contrast)" stroke-width="3.3" stroke-linecap="round" stroke-linejoin="round"/><circle cx="23.4" cy="9.2" r="2.2" fill="var(--accent-contrast)"/></svg>`;
  return span;
}

/** Logo đầy đủ: mark + chữ VIREX. */
export function brandLogo(size = 24): HTMLSpanElement {
  const wrap = document.createElement('span');
  wrap.className = 'brand-logo';
  wrap.append(brandMark(size));
  const word = document.createElement('span');
  word.className = 'brand-word';
  word.textContent = 'VIREX';
  wrap.append(word);
  return wrap;
}
