// Tiện ích dùng chung: màu sắc, định dạng, URL, thời gian.
import type { Language, Settings } from './types';

export const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

export function uid(prefix = 'id'): string {
  return prefix + '-' + Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4);
}

export function debounce<A extends unknown[]>(fn: (...args: A) => void, ms: number): (...args: A) => void {
  let timer: number | null = null;
  return (...args: A) => {
    if (timer !== null) window.clearTimeout(timer);
    timer = window.setTimeout(() => {
      timer = null;
      fn(...args);
    }, ms);
  };
}

// ---------- Màu sắc ----------
export interface RGB { r: number; g: number; b: number }

export function hexToRgb(hex: string): RGB | null {
  if (typeof hex !== 'string') return null;
  let s = hex.trim().replace(/^#/, '');
  if (s.length === 3) s = s.split('').map((c) => c + c).join('');
  if (!/^[0-9a-fA-F]{6}$/.test(s)) return null;
  return { r: parseInt(s.slice(0, 2), 16), g: parseInt(s.slice(2, 4), 16), b: parseInt(s.slice(4, 6), 16) };
}

export function rgbToHex(r: number, g: number, b: number): string {
  const c = (n: number) => clamp(Math.round(n), 0, 255).toString(16).padStart(2, '0');
  return '#' + c(r) + c(g) + c(b);
}

/** Chuẩn hoá "#abc" / "abc" → "#aabbcc"; trả null nếu không hợp lệ. */
export function normalizeHex(input: string): string | null {
  if (typeof input !== 'string') return null;
  let s = input.trim();
  if (!s.startsWith('#')) s = '#' + s;
  if (/^#[0-9a-fA-F]{3}$/.test(s)) s = '#' + s.slice(1).split('').map((c) => c + c).join('');
  if (!/^#[0-9a-fA-F]{6}$/.test(s)) return null;
  return s.toLowerCase();
}

export function mix(hexA: string, hexB: string, t: number): string {
  const a = hexToRgb(hexA) ?? { r: 0, g: 0, b: 0 };
  const b = hexToRgb(hexB) ?? { r: 255, g: 255, b: 255 };
  return rgbToHex(a.r + (b.r - a.r) * t, a.g + (b.g - a.g) * t, a.b + (b.b - a.b) * t);
}

export function rgbaStr(hex: string, alpha: number): string {
  const c = hexToRgb(hex) ?? { r: 0, g: 0, b: 0 };
  return `rgba(${c.r}, ${c.g}, ${c.b}, ${clamp(alpha, 0, 1).toFixed(3)})`;
}

export function rgbTriplet(hex: string): string {
  const c = hexToRgb(hex) ?? { r: 0, g: 0, b: 0 };
  return `${c.r}, ${c.g}, ${c.b}`;
}

/** Độ sáng tương đối 0..1 (WCAG). */
export function luminance(hex: string): number {
  const c = hexToRgb(hex);
  if (!c) return 0.5;
  const f = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b);
}

export function contrastText(hex: string): '#ffffff' | '#0b1220' {
  return luminance(hex) > 0.48 ? '#0b1220' : '#ffffff';
}

// ---------- URL ----------
export interface UrlInfo { page: string; section: string }

const INTERNAL_PAGES = ['newtab', 'settings', 'bookmarks', 'history', 'downloads', 'about'];

export function isInternalUrl(url: string): boolean {
  return typeof url === 'string' && url.toLowerCase().startsWith('virex://');
}

export function parseInternal(url: string): UrlInfo {
  if (!isInternalUrl(url)) return { page: '', section: '' };
  const rest = url.replace(/^virex:\/\//i, '');
  const [rawPath, rawQuery = ''] = rest.split('?');
  const parts = rawPath.split('/').filter(Boolean);
  const page = (parts[0] || 'newtab').toLowerCase();
  let section = (parts[1] || '').toLowerCase();
  if (page === 'settings') {
    if (!section) {
      const m = /(?:^|&)section=([a-z]+)/i.exec(rawQuery);
      section = m ? m[1].toLowerCase() : 'overview';
    }
    if (!(SETTINGS_SECTIONS as readonly string[]).includes(section)) section = 'overview';
  }
  return { page: INTERNAL_PAGES.includes(page) ? page : 'unknown', section };
}

export const SETTINGS_SECTIONS = [
  'overview', 'appearance', 'personalization', 'search', 'tabs', 'bookmarks',
  'history', 'downloads', 'privacy', 'performance', 'language', 'about',
] as const;
export type SettingsSection = (typeof SETTINGS_SECTIONS)[number];

export function internalUrl(page: string, section?: string): string {
  if (page === 'settings') return 'virex://settings' + (section ? '/' + section : '');
  return 'virex://' + page;
}

export function hostOf(url: string): string {
  try {
    const u = new URL(url);
    return u.hostname.replace(/^www\./i, '');
  } catch {
    return '';
  }
}

/** Rút gọn URL để hiển thị: bỏ https://, www., dấu / cuối. */
export function prettyUrl(url: string): string {
  if (!url) return '';
  if (isInternalUrl(url)) return url;
  try {
    const u = new URL(url);
    let s = u.hostname.replace(/^www\./i, '') + (u.port ? ':' + u.port : '');
    const path = u.pathname.replace(/\/$/, '');
    s += path + u.search + u.hash;
    return s;
  } catch {
    return url;
  }
}

/** Chỉ cho phép URL http/https (dùng cho link điều hướng từ dữ liệu người dùng). */
export function isWebUrl(url: string): boolean {
  if (typeof url !== 'string') return false;
  try {
    const u = new URL(url);
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
}

/** URL hợp lệ cho điều hướng: web (http/https) hoặc trang nội bộ virex://. */
export function isNavigableUrl(url: string): boolean {
  return isWebUrl(url) || isInternalUrl(url);
}

/** Favicon an toàn để đưa vào <img src>. */
export function safeFavicon(url: string | null | undefined): string | null {
  if (!url || typeof url !== 'string') return null;
  if (/^https?:\/\//i.test(url)) return url;
  if (/^data:image\/(png|jpeg|jpg|webp|gif|x-icon|svg\+xml);/i.test(url)) return url;
  return null;
}

/** Ảnh nền an toàn cho CSS url(): https, virex:// (wallpaper), data:image. */
export function safeBgUrl(url: string | null | undefined): string | null {
  if (!url || typeof url !== 'string') return null;
  const u = url.trim();
  if (/^https?:\/\//i.test(u)) return u;
  if (/^virex:\/\/wallpaper\//i.test(u)) return u;
  if (/^data:image\/(png|jpeg|jpg|webp|gif|svg\+xml);/i.test(u)) return u;
  return null;
}

export function cssUrl(url: string): string {
  return `url("${url.replace(/["\\\r\n]/g, (m) => encodeURIComponent(m))}")`;
}

export function looksLikeUrl(text: string): boolean {
  const s = text.trim();
  if (!s || /\s/.test(s)) return false;
  if (/^https?:\/\//i.test(s)) return true;
  if (/^virex:\/\//i.test(s)) return true;
  if (/^localhost(:\d+)?(\/.*)?$/i.test(s)) return true;
  if (/^(\d{1,3}\.){3}\d{1,3}(:\d+)?(\/.*)?$/.test(s)) return true;
  return /^[a-z0-9-]+(\.[a-z0-9-]+)+(:\d+)?(\/.*)?$/i.test(s);
}

/** Chuẩn hoá chuỗi người dùng nhập thành URL để điều hướng. */
export function toNavigableUrl(text: string): string | null {
  const s = text.trim();
  if (!s) return null;
  if (isNavigableUrl(s)) return s;
  if (looksLikeUrl(s)) return 'https://' + s;
  return null;
}

export function isImageDataUrl(url: string): boolean {
  return /^data:image\/(png|jpeg|jpg|webp|gif|svg\+xml);/i.test(url);
}

// ---------- Định dạng số / dung lượng ----------
export function formatNumber(n: number, lang: Language = 'vi'): string {
  const loc = lang === 'en' ? 'en-US' : 'vi-VN';
  try {
    return new Intl.NumberFormat(loc).format(n);
  } catch {
    return String(n);
  }
}

export function formatBytes(bytes: number, lang: Language = 'vi'): string {
  if (typeof bytes !== 'number' || !isFinite(bytes) || bytes < 0) return '—';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let v = bytes;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i++;
  }
  const dec = i === 0 ? 0 : v >= 100 ? 0 : 1;
  let s: string;
  try {
    s = v.toLocaleString(lang === 'en' ? 'en-US' : 'vi-VN', { minimumFractionDigits: dec, maximumFractionDigits: dec });
  } catch {
    s = v.toFixed(dec);
  }
  return `${s} ${units[i]}`;
}

export function downloadPercent(d: { received: number; total: number; state: string }): number {
  if (d.state === 'done') return 100;
  if (d.total > 0) return clamp((d.received / d.total) * 100, 0, 100);
  return -1;
}

// ---------- Thời gian ----------
const WEEKDAYS_VI = ['Chủ Nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];
const WEEKDAYS_EN = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS_EN = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export function formatClock(d: Date): string {
  return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
}

/** "Thứ Tư, 1 tháng 1, 2027" (vi) / "Wednesday, January 1, 2027" (en) */
export function formatDateLong(d: Date, lang: Language): string {
  if (lang === 'en') return `${WEEKDAYS_EN[d.getDay()]}, ${MONTHS_EN[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`;
  return `${WEEKDAYS_VI[d.getDay()]}, ${d.getDate()} tháng ${d.getMonth() + 1}, ${d.getFullYear()}`;
}

export function formatDateShort(ts: number, lang: Language, withTime = true): string {
  const d = new Date(ts);
  const loc = lang === 'en' ? 'en-US' : 'vi-VN';
  try {
    const date = d.toLocaleDateString(loc, { day: '2-digit', month: '2-digit', year: 'numeric' });
    if (!withTime) return date;
    const time = d.toLocaleTimeString(loc, { hour: '2-digit', minute: '2-digit' });
    return lang === 'en' ? `${date}, ${time}` : `${time} ${date}`;
  } catch {
    return d.toLocaleString();
  }
}

export function startOfDay(ts: number): number {
  const d = new Date(ts);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

export type DayGroup = 'today' | 'yesterday' | 'week' | 'older';

export function dayGroup(ts: number, now = Date.now()): DayGroup {
  const today = startOfDay(now);
  if (ts >= today) return 'today';
  const day = 24 * 3600 * 1000;
  if (ts >= today - day) return 'yesterday';
  if (ts >= today - 7 * day) return 'week';
  return 'older';
}

/** Khoảng thời gian tương đối, dùng khoá i18n time.* */
export function timeAgoKey(ts: number, now = Date.now()): { key: string; n: number } {
  const diff = Math.max(0, now - ts);
  const min = Math.floor(diff / 60000);
  if (min < 1) return { key: 'time.justNow', n: 1 };
  if (min < 60) return { key: 'time.minutesAgo', n: min };
  const h = Math.floor(min / 60);
  if (h < 24) return { key: 'time.hoursAgo', n: h };
  const d = Math.floor(h / 24);
  if (d < 7) return { key: 'time.daysAgo', n: d };
  return { key: 'time.date', n: ts };
}

// ---------- Tìm kiếm ----------
export const SEARCH_ENGINES: { id: Settings['searchEngine']; name: string; home: string }[] = [
  { id: 'google', name: 'Google', home: 'https://www.google.com/search?q=%s' },
  { id: 'bing', name: 'Bing', home: 'https://www.bing.com/search?q=%s' },
  { id: 'brave', name: 'Brave Search', home: 'https://search.brave.com/search?q=%s' },
  { id: 'duckduckgo', name: 'DuckDuckGo', home: 'https://duckduckgo.com/?q=%s' },
];

export function searchUrlFor(settings: Pick<Settings, 'searchEngine' | 'customSearchUrl'>, query: string): string {
  const q = encodeURIComponent(query);
  if (settings.searchEngine === 'custom') {
    const tpl = (settings.customSearchUrl || '').trim();
    if (/^https?:\/\//i.test(tpl) && tpl.includes('%s')) return tpl.replace(/%s/g, q);
    return 'https://www.google.com/search?q=' + q;
  }
  const e = SEARCH_ENGINES.find((x) => x.id === settings.searchEngine) ?? SEARCH_ENGINES[0];
  return e.home.replace('%s', q);
}

export function engineDisplayName(settings: Pick<Settings, 'searchEngine' | 'customSearchUrl'>): string {
  if (settings.searchEngine === 'custom') {
    try {
      const host = hostOf(settings.customSearchUrl);
      return host || 'Google';
    } catch {
      return 'Google';
    }
  }
  return SEARCH_ENGINES.find((x) => x.id === settings.searchEngine)?.name ?? 'Google';
}

/** Màu ổn định theo chuỗi (dùng cho tile chữ cái đầu của trang web). */
export function hashString(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function hueFromString(s: string): number {
  return hashString(s) % 360;
}
