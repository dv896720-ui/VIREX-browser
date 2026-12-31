// Giá trị mặc định + hàm chuẩn hoá dữ liệu (phòng thủ trước dữ liệu thiếu/sai từ backend).
import type {
  Bookmark, BookmarkFolder, BootstrapData, DownloadItem, FreqSite, HistoryEntry, Layout, Settings, SystemInfo,
  TabGroup, TabInfo, WallpaperInfo,
} from './types';
import { clamp, normalizeHex, uid } from './util';

export const TABBAR_H = 40;
export const TOOLBAR_H = 44;
export const BOOKMARKS_H = 32;
export const SIDEBAR_COLLAPSED_W = 52;
export const SIDEBAR_MIN_W = 200;
export const SIDEBAR_MAX_W = 340;
export const EDGE = 4;
export const DEFAULT_ACCENT = '#3366CC';

export function defaultSettings(): Settings {
  return {
    theme: 'light',
    accent: DEFAULT_ACCENT,
    customBg: '#f3f6fb',
    customSurface: '#ffffff',
    customText: '#13203a',
    desktopWallpaper: true,
    wallpaperColorsOnly: false,
    wallpaperInUi: true,
    wallpaperDim: 25,
    blur: 'medium',
    blurIntensity: 14,
    backdrop: 'auto',
    sidebarVisible: true,
    sidebarCollapsed: false,
    sidebarWidth: 236,
    density: 'comfortable',
    radius: 10,
    shadow: 45,
    animations: true,
    animationSpeed: 1,
    searchEngine: 'google',
    customSearchUrl: '',
    searchSuggestions: true,
    bookmarksBar: true,
    restoreSession: true,
    newtabLayout: 'center',
    newtabShowClock: true,
    newtabShowDate: true,
    newtabShowSearch: true,
    newtabShowFrequent: true,
    newtabShowBookmarks: true,
    newtabShowRecent: true,
    newtabBackground: 'default',
    newtabBgImage: '',
    newtabBgFit: 'cover',
    newtabBrightness: 0.8,
    downloadDir: 'C:\\Users\\Dung\\Downloads',
    askDownloadDir: false,
    doNotTrack: false,
    reducedEffects: false,
    hardwareAcceleration: true,
    language: 'vi',
    onboardingDone: true,
  };
}

/** Các trường thuộc "giao diện / cá nhân hoá" — dùng cho settings.resetAppearance và nhận diện patch. */
export const APPEARANCE_KEYS: (keyof Settings)[] = [
  'theme', 'accent', 'customBg', 'customSurface', 'customText',
  'desktopWallpaper', 'wallpaperColorsOnly', 'wallpaperInUi', 'wallpaperDim',
  'blur', 'blurIntensity', 'backdrop',
  'sidebarVisible', 'sidebarCollapsed', 'sidebarWidth',
  'density', 'radius', 'shadow', 'animations', 'animationSpeed', 'reducedEffects',
  'newtabLayout', 'newtabShowClock', 'newtabShowDate', 'newtabShowSearch', 'newtabShowFrequent', 'newtabShowBookmarks', 'newtabShowRecent',
  'newtabBackground', 'newtabBgImage', 'newtabBgFit', 'newtabBrightness',
];

export function defaultAppearance(): Partial<Settings> {
  const d = defaultSettings();
  const out: Partial<Settings> = {};
  for (const k of APPEARANCE_KEYS) (out as Record<string, unknown>)[k] = d[k];
  return out;
}

const ENUMS: Partial<Record<keyof Settings, string[]>> = {
  theme: ['light', 'dark', 'system', 'custom'],
  blur: ['off', 'light', 'medium', 'strong', 'custom'],
  backdrop: ['auto', 'mica', 'acrylic', 'off'],
  density: ['compact', 'comfortable', 'spacious'],
  searchEngine: ['google', 'bing', 'brave', 'duckduckgo', 'custom'],
  newtabLayout: ['center', 'top', 'minimal'],
  newtabBackground: ['default', 'wallpaper', 'custom', 'accent'],
  newtabBgFit: ['cover', 'contain', 'stretch', 'center'],
  language: ['vi', 'en', 'ja', 'zh'],
};

/** Chuẩn hoá một patch Settings: chỉ giữ khoá hợp lệ, đúng kiểu, kẹp khoảng giá trị. */
export function sanitizePatch(raw: unknown, base: Settings): Partial<Settings> {
  if (!raw || typeof raw !== 'object') return {};
  const src = raw as Record<string, unknown>;
  const out: Partial<Settings> = {};
  for (const key of Object.keys(src) as (keyof Settings)[]) {
    const v = src[key];
    const cur = base[key];
    if (typeof cur === 'boolean') {
      if (typeof v === 'boolean') (out as Record<string, unknown>)[key] = v;
    } else if (typeof cur === 'number') {
      if (typeof v === 'number' && isFinite(v)) {
        let n = v;
        switch (key) {
          case 'wallpaperDim': n = clamp(n, 0, 80); break;
          case 'blurIntensity': n = clamp(n, 0, 40); break;
          case 'sidebarWidth': n = clamp(n, SIDEBAR_MIN_W, SIDEBAR_MAX_W); break;
          case 'radius': n = clamp(n, 0, 20); break;
          case 'shadow': n = clamp(n, 0, 100); break;
          case 'animationSpeed': n = clamp(n, 0.5, 2); break;
          case 'newtabBrightness': n = clamp(n, 0.3, 1.2); break;
        }
        (out as Record<string, unknown>)[key] = n;
      }
    } else if (typeof cur === 'string') {
      if (typeof v !== 'string') continue;
      const en = ENUMS[key];
      if (en) {
        if (en.includes(v)) (out as Record<string, unknown>)[key] = v;
      } else if (key === 'accent' || key === 'customBg' || key === 'customSurface' || key === 'customText') {
        const hex = normalizeHex(v);
        if (hex) (out as Record<string, unknown>)[key] = hex;
      } else if (key === 'newtabBgImage') {
        // chỉ chấp nhận ảnh data URL hoặc rỗng
        if (v === '' || /^data:image\/(png|jpeg|jpg|webp|gif|svg\+xml);/i.test(v)) (out as Record<string, unknown>)[key] = v;
      } else {
        (out as Record<string, unknown>)[key] = v;
      }
    }
  }
  return out;
}

export function sanitizeSettings(raw: unknown, base: Settings = defaultSettings()): Settings {
  return { ...base, ...sanitizePatch(raw, base) };
}

export function computeLayout(s: Pick<Settings, 'sidebarVisible' | 'sidebarCollapsed' | 'sidebarWidth' | 'bookmarksBar'>, width: number, height: number, maximized = false, active = true, dpiScale = 1): Layout {
  const w = Math.max(0, Math.round(width));
  const h = Math.max(0, Math.round(height));
  const sidebarW = !s.sidebarVisible ? 0 : (s.sidebarCollapsed ? SIDEBAR_COLLAPSED_W : clamp(Math.round(s.sidebarWidth), SIDEBAR_MIN_W, SIDEBAR_MAX_W));
  const bookmarksH = s.bookmarksBar ? BOOKMARKS_H : 0;
  const y = TABBAR_H + TOOLBAR_H + bookmarksH;
  return {
    width: w,
    height: h,
    sidebarW,
    tabbarH: TABBAR_H,
    toolbarH: TOOLBAR_H,
    bookmarksH,
    content: { x: sidebarW, y, w: Math.max(0, w - sidebarW), h: Math.max(0, h - y) },
    maximized,
    active,
    dpiScale,
  };
}

export function defaultLayout(): Layout {
  return computeLayout(defaultSettings(), 1280, 800, false, true, 1);
}

export function defaultWallpaper(): WallpaperInfo {
  return { active: false, url: null, colors: ['#8FB3DD', '#4C6FA8', '#22344F'], isLight: false, updatedAt: 0 };
}

export function defaultSystem(): SystemInfo {
  return {
    appVersion: '2.0.0',
    cefVersion: '158.1.1',
    chromiumVersion: '158.0.0.0',
    os: 'Windows 11',
    osBuild: '26100',
    isWin11: true,
    dataDir: 'C:\\Users\\Dung\\AppData\\Roaming\\VIREX',
    defaultDownloadDir: 'C:\\Users\\Dung\\Downloads',
    effectiveBackdrop: 'none',
    hardwareAccelerationActive: true,
  };
}

export function sanitizeLayout(raw: unknown, s: Settings, fallback: Layout): Layout {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<Layout>;
  const width = typeof r.width === 'number' && r.width > 0 ? r.width : fallback.width;
  const height = typeof r.height === 'number' && r.height > 0 ? r.height : fallback.height;
  const auto = computeLayout(s, width, height, !!r.maximized, r.active !== false, typeof r.dpiScale === 'number' && r.dpiScale > 0 ? r.dpiScale : 1);
  const c = r.content;
  if (c && typeof c.x === 'number' && typeof c.y === 'number' && typeof c.w === 'number' && typeof c.h === 'number') {
    return {
      ...auto,
      sidebarW: typeof r.sidebarW === 'number' ? r.sidebarW : auto.sidebarW,
      tabbarH: typeof r.tabbarH === 'number' ? r.tabbarH : auto.tabbarH,
      toolbarH: typeof r.toolbarH === 'number' ? r.toolbarH : auto.toolbarH,
      bookmarksH: typeof r.bookmarksH === 'number' ? r.bookmarksH : auto.bookmarksH,
      content: { x: c.x, y: c.y, w: c.w, h: c.h },
    };
  }
  return auto;
}

export function normalizeTab(raw: unknown, i = 0): TabInfo | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const id = typeof r.id === 'string' && r.id ? r.id : uid('tab' + i);
  const url = typeof r.url === 'string' && r.url ? r.url : 'virex://newtab';
  const internal = typeof r.internal === 'boolean' ? r.internal : url.toLowerCase().startsWith('virex://');
  return {
    id,
    url,
    title: typeof r.title === 'string' ? r.title : '',
    favicon: typeof r.favicon === 'string' ? r.favicon : null,
    loading: !!r.loading,
    canGoBack: !!r.canGoBack,
    canGoForward: !!r.canGoForward,
    pinned: !!r.pinned,
    group: typeof r.group === 'string' ? r.group : null,
    audio: !!r.audio,
    zoom: typeof r.zoom === 'number' && r.zoom > 0 ? r.zoom : 1,
    internal,
    error: typeof r.error === 'string' ? r.error : null,
    createdAt: typeof r.createdAt === 'number' ? r.createdAt : Date.now(),
  };
}

export function normalizeBootstrap(raw: unknown): BootstrapData {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const settings = sanitizeSettings(r.settings);
  const win = typeof window !== 'undefined' ? window : null;
  const fallbackLayout = computeLayout(settings, win?.innerWidth || 1366, win?.innerHeight || 768, false, true, 1);
  const layout = sanitizeLayout(r.layout, settings, fallbackLayout);
  const tabs = Array.isArray(r.tabs) ? r.tabs.map((t, i) => normalizeTab(t, i)).filter((t): t is TabInfo => !!t) : [];
  const activeTabId = typeof r.activeTabId === 'string' && tabs.some((t) => t.id === r.activeTabId) ? r.activeTabId : (tabs[0]?.id ?? '');
  const w = (r.wallpaper && typeof r.wallpaper === 'object' ? r.wallpaper : {}) as Partial<WallpaperInfo>;
  const wallpaper: WallpaperInfo = {
    active: !!w.active,
    url: typeof w.url === 'string' ? w.url : null,
    colors: Array.isArray(w.colors) && w.colors.length ? w.colors.filter((c): c is string => typeof c === 'string') : defaultWallpaper().colors,
    isLight: !!w.isLight,
    updatedAt: typeof w.updatedAt === 'number' ? w.updatedAt : 0,
  };
  const sy = (r.system && typeof r.system === 'object' ? r.system : {}) as Partial<SystemInfo>;
  const system: SystemInfo = {
    appVersion: typeof sy.appVersion === 'string' ? sy.appVersion : '2.0.0',
    cefVersion: typeof sy.cefVersion === 'string' ? sy.cefVersion : '—',
    chromiumVersion: typeof sy.chromiumVersion === 'string' ? sy.chromiumVersion : '—',
    os: typeof sy.os === 'string' ? sy.os : 'Windows',
    osBuild: typeof sy.osBuild === 'string' ? sy.osBuild : '',
    isWin11: !!sy.isWin11,
    dataDir: typeof sy.dataDir === 'string' ? sy.dataDir : '',
    defaultDownloadDir: typeof sy.defaultDownloadDir === 'string' ? sy.defaultDownloadDir : '',
    effectiveBackdrop: sy.effectiveBackdrop === 'mica' || sy.effectiveBackdrop === 'acrylic' ? sy.effectiveBackdrop : 'none',
    hardwareAccelerationActive: sy.hardwareAccelerationActive !== false,
  };
  const arr = <T>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);
  const bookmarks = arr<Bookmark>(r.bookmarks).filter((b) => b && typeof b.url === 'string' && typeof b.id === 'string');
  const folders = arr<BookmarkFolder>(r.folders).filter((f) => f && typeof f.id === 'string');
  return {
    settings,
    bookmarks,
    folders,
    history: arr<HistoryEntry>(r.history).filter((h) => h && typeof h.id === 'string'),
    downloads: arr<DownloadItem>(r.downloads).filter((d) => d && typeof d.id === 'string'),
    tabs,
    activeTabId,
    groups: arr<TabGroup>(r.groups).filter((g) => g && typeof g.id === 'string'),
    closedCount: typeof r.closedCount === 'number' ? r.closedCount : 0,
    layout,
    wallpaper,
    frequent: arr<FreqSite>(r.frequent).filter((f) => f && typeof f.url === 'string'),
    system,
    dataVersion: typeof r.dataVersion === 'number' ? r.dataVersion : 0,
  };
}

export function emptyBootstrap(): BootstrapData {
  return normalizeBootstrap({});
}
