// Kho trạng thái trung tâm + cơ chế thông báo thay đổi theo nhóm khoá.
import type {
  Bookmark, BookmarkFolder, BootstrapData, DownloadItem, FreqSite, HistoryEntry, Layout, Settings, SystemInfo,
  TabGroup, TabInfo, WallpaperInfo,
} from './types';
import {
  computeLayout, emptyBootstrap, normalizeBootstrap, normalizeTab, sanitizeLayout, sanitizePatch, sanitizeSettings,
} from './defaults';
import { applyTheme } from './theme';
import { setLang } from './i18n';

export type StateKey = 'ready' | 'settings' | 'tabs' | 'layout' | 'wallpaper' | 'bookmarks' | 'history' | 'downloads' | 'frequent' | 'system' | 'systemTheme';
export type StateListener = (keys: StateKey[]) => void;

export interface AppState {
  ready: boolean;
  settings: Settings;
  bookmarks: Bookmark[];
  folders: BookmarkFolder[];
  history: HistoryEntry[];
  downloads: DownloadItem[];
  tabs: TabInfo[];
  activeTabId: string;
  groups: TabGroup[];
  closedCount: number;
  layout: Layout;
  wallpaper: WallpaperInfo;
  frequent: FreqSite[];
  system: SystemInfo;
  systemTheme: 'light' | 'dark';
  dataVersion: number;
}

function detectSystemTheme(): 'light' | 'dark' {
  try {
    return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

class Store {
  state: AppState;
  private listeners = new Set<StateListener>();

  constructor() {
    const b = emptyBootstrap();
    // Trạng thái trước khi bootstrap xong (chưa hiển thị gì quan trọng).
    this.state = {
      ready: false,
      settings: { ...b.settings, onboardingDone: true },
      bookmarks: [], folders: [], history: [], downloads: [],
      tabs: [], activeTabId: '', groups: [], closedCount: 0,
      layout: computeLayout(b.settings, window.innerWidth || 1366, window.innerHeight || 768, false, true, 1),
      wallpaper: b.wallpaper, frequent: [], system: b.system,
      systemTheme: detectSystemTheme(), dataVersion: 0,
    };
    setLang(this.state.settings.language);
    window.addEventListener('resize', () => {
      // layout thật do Rust gửi; nếu chưa có (hoặc mock chậm), vẫn cập nhật hệ số tối thiểu
      void this;
    });
  }

  subscribe(fn: StateListener): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private notify(keys: StateKey[]): void {
    if (keys.some((k) => k === 'settings' || k === 'layout' || k === 'wallpaper' || k === 'system' || k === 'systemTheme' || k === 'ready')) {
      applyTheme({
        settings: this.state.settings,
        layout: this.state.layout,
        wallpaper: this.state.wallpaper,
        system: this.state.system,
        systemTheme: this.state.systemTheme,
      });
    }
    for (const fn of [...this.listeners]) {
      try {
        fn(keys);
      } catch (e) {
        console.error('[virex] listener error', e);
      }
    }
  }

  setReady(v: boolean): void {
    this.state.ready = v;
    this.notify(['ready']);
  }

  initFromBootstrap(raw: unknown): void {
    const b: BootstrapData = normalizeBootstrap(raw);
    this.state.settings = b.settings;
    this.state.bookmarks = b.bookmarks;
    this.state.folders = b.folders;
    this.state.history = b.history;
    this.state.downloads = b.downloads;
    this.state.tabs = b.tabs;
    this.state.activeTabId = b.activeTabId;
    this.state.groups = b.groups;
    this.state.closedCount = b.closedCount;
    this.state.layout = b.layout;
    this.state.wallpaper = b.wallpaper;
    this.state.frequent = b.frequent;
    this.state.system = b.system;
    this.state.dataVersion = b.dataVersion;
    this.state.ready = true;
    setLang(b.settings.language);
    this.notify(['ready', 'settings', 'tabs', 'layout', 'wallpaper', 'bookmarks', 'history', 'downloads', 'frequent', 'system']);
  }

  setSettings(raw: unknown): void {
    const s = sanitizeSettings(raw, this.state.settings);
    const langChanged = s.language !== this.state.settings.language;
    this.state.settings = s;
    if (langChanged) setLang(s.language);
    this.notify(['settings']);
  }

  patchSettings(patch: Partial<Settings>): void {
    this.setSettings({ ...this.state.settings, ...patch });
  }

  setLayout(raw: unknown): void {
    this.state.layout = sanitizeLayout(raw, this.state.settings, this.state.layout);
    this.notify(['layout']);
  }

  setTabs(tabsRaw: unknown, activeId: unknown, groupsRaw: unknown, closedCount: unknown): void {
    const tabs = Array.isArray(tabsRaw) ? tabsRaw.map((t, i) => normalizeTab(t, i)).filter((t): t is TabInfo => !!t) : [];
    this.state.tabs = tabs;
    const aid = typeof activeId === 'string' && tabs.some((t) => t.id === activeId) ? activeId : (tabs.find((t) => t.id === this.state.activeTabId)?.id ?? tabs[0]?.id ?? '');
    this.state.activeTabId = aid;
    if (Array.isArray(groupsRaw)) {
      this.state.groups = (groupsRaw as TabGroup[]).filter((g) => g && typeof g.id === 'string');
    }
    if (typeof closedCount === 'number') this.state.closedCount = closedCount;
    this.notify(['tabs']);
  }

  setWallpaper(raw: unknown): void {
    const w = normalizeBootstrap({ wallpaper: raw }).wallpaper;
    this.state.wallpaper = w;
    this.notify(['wallpaper']);
  }

  setBookmarks(bookmarks: Bookmark[], folders: BookmarkFolder[]): void {
    this.state.bookmarks = Array.isArray(bookmarks) ? bookmarks : [];
    this.state.folders = Array.isArray(folders) ? folders : [];
    this.notify(['bookmarks']);
  }

  setHistory(history: HistoryEntry[]): void {
    this.state.history = Array.isArray(history) ? history : [];
    this.notify(['history']);
  }

  setDownloads(downloads: DownloadItem[]): void {
    this.state.downloads = Array.isArray(downloads) ? downloads : [];
    this.notify(['downloads']);
  }

  setFrequent(frequent: FreqSite[]): void {
    this.state.frequent = Array.isArray(frequent) ? frequent : [];
    this.notify(['frequent']);
  }

  setSystem(raw: Partial<SystemInfo>): void {
    this.state.system = { ...this.state.system, ...raw };
    this.notify(['system']);
  }

  setSystemTheme(t: 'light' | 'dark'): void {
    if (this.state.systemTheme === t) return;
    this.state.systemTheme = t;
    this.notify(['systemTheme']);
  }

  refreshTheme(): void {
    this.notify(['settings']);
  }

  // ---- Truy vấn tiện dụng ----
  activeTab(): TabInfo | undefined {
    return this.state.tabs.find((t) => t.id === this.state.activeTabId) ?? this.state.tabs[0];
  }

  groupById(id: string | null): TabGroup | undefined {
    return id ? this.state.groups.find((g) => g.id === id) : undefined;
  }

  folderById(id: string | null): BookmarkFolder | undefined {
    return id ? this.state.folders.find((f) => f.id === id) : undefined;
  }

  /** Thay đổi cục bộ (lạc quan) cho bookmarks — sự kiện `bookmarks` từ Rust sẽ đồng bộ lại. */
  patchBookmarksLocal(bookmarks: Bookmark[], folders: BookmarkFolder[] = this.state.folders): void {
    this.setBookmarks(bookmarks, folders);
  }
}

export const store = new Store();

/** Lắng nghe thay đổi; chỉ gọi handler khi một trong các khoá quan tâm thay đổi. */
export function watch(keys: StateKey[], handler: () => void): () => void {
  const set = new Set(keys);
  return store.subscribe((changed) => {
    if (changed.some((k) => set.has(k))) handler();
  });
}
