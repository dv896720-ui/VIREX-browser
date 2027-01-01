// Backend giả lập (mock) cho mọi lệnh trong CONTRACT.md — dùng khi mở dist/index.html bằng trình duyệt thường.
// Cài đặt qua window.cefQuery (cùng đường đi với bridge thật) và phát sự kiện qua window.__virexEvent.
import type {
  Bookmark, BookmarkFolder, BootstrapData, CefQueryRequest, ClearRange, ContextMenuItem, DownloadItem, FreqSite,
  HistoryEntry, JsDialogKind, Layout, PermissionEntry, Settings, SuggestItem, TabGroup, TabInfo, VirexEvent, VirexWindow,
  WallpaperInfo,
} from './types';
import {
  clamp, dayGroup, engineDisplayName, hostOf, isInternalUrl, isWebUrl, looksLikeUrl, normalizeHex, prettyUrl, searchUrlFor,
  startOfDay, uid,
} from './util';
import { APPEARANCE_KEYS, computeLayout, normalizeTab, sanitizePatch, sanitizeSettings } from './defaults';
import { t } from './i18n';
import { mockWallpaper, seedMockData, WALLPAPER_PALETTES, type MockData } from './mock/seed';

const STORAGE_KEY = 'virex.mock.v2';
const MAX_HISTORY = 300;
const MAX_CLOSED = 20;

export interface MockController {
  cefQuery: (req: CefQueryRequest) => void;
  demo: (kind: 'dialog' | 'pageMenu' | 'toast' | 'error') => void;
}

const KNOWN_TITLES: Record<string, string> = {
  'vnexpress.net': 'VNExpress - Tin tức Việt Nam',
  'github.com': 'GitHub · Nền tảng phát triển phần mềm',
  'google.com': 'Google',
  'www.google.com': 'Google',
  'youtube.com': 'YouTube',
  'www.youtube.com': 'YouTube',
  'vi.wikipedia.org': 'Wikipedia tiếng Việt',
  'figma.com': 'Figma',
  'www.figma.com': 'Figma',
  'stackoverflow.com': 'Stack Overflow',
  'facebook.com': 'Facebook',
  'shopee.vn': 'Shopee Việt Nam',
  'tuoitre.vn': 'Báo Tuổi Trẻ',
  'notion.so': 'Notion',
  'linear.app': 'Linear',
  'netflix.com': 'Netflix',
  'open.spotify.com': 'Spotify',
  'coursera.org': 'Coursera',
};

function titleForUrl(url: string): string {
  try {
    const host = new URL(url).hostname.toLowerCase();
    return KNOWN_TITLES[host] ?? KNOWN_TITLES[host.replace(/^www\./, '')] ?? host.replace(/^www\./, '');
  } catch {
    return url;
  }
}

function clone<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T;
}

export function createMock(win: VirexWindow): MockController {
  const w = win as unknown as Window;
  let data: MockData = load();
  let maximized = false;
  let saveTimer: number | null = null;
  let demoTick = 0;
  let lastDialogKind: JsDialogKind = 'alert';

  // ---------- Tiện ích ----------
  const now = () => Date.now();
  const layout = (): Layout => computeLayout(data.settings, w.innerWidth || 1366, w.innerHeight || 768, maximized, true, w.devicePixelRatio || 1);
  const wallpaper = (): WallpaperInfo => mockWallpaper(data);
  const activeTab = (): TabInfo | undefined => data.tabs.find((x) => x.id === data.activeTabId) ?? data.tabs[0];
  const tabsPayload = () => ({ type: 'tabs' as const, tabs: clone(data.tabs), activeId: data.activeTabId, groups: clone(data.groups), closedCount: data.closedCount });
  const bookmarksPayload = () => ({ type: 'bookmarks' as const, bookmarks: clone(data.bookmarks), folders: clone(data.folders) });
  const historyPayload = () => ({ type: 'history' as const, history: clone(data.history.slice(0, MAX_HISTORY)) });
  const downloadsPayload = () => ({ type: 'downloads' as const, downloads: clone(data.downloads) });
  const permissionsPayload = () => ({ type: 'permissions' as const, items: clone(data.permissions) });

  function emit(evt: VirexEvent | { type: string; [k: string]: unknown }): void {
    w.setTimeout(() => {
      try {
        win.__virexEvent?.(JSON.stringify(evt));
      } catch (e) {
        console.error('[virex-mock] emit failed', e);
      }
    }, 0);
  }

  function effectiveBackdrop(): 'mica' | 'acrylic' | 'none' {
    if (data.settings.reducedEffects || data.settings.backdrop === 'off') return 'none';
    if (data.settings.backdrop === 'acrylic') return 'acrylic';
    return 'mica';
  }

  function system() {
    return {
      appVersion: '2.0.0',
      cefVersion: '158.1.1',
      chromiumVersion: '158.0.0.0',
      os: 'Windows 11',
      osBuild: '26100.4652',
      isWin11: true,
      dataDir: 'C:\\Users\\Dung\\AppData\\Roaming\\VIREX',
      defaultDownloadDir: 'C:\\Users\\Dung\\Downloads',
      effectiveBackdrop: effectiveBackdrop(),
      hardwareAccelerationActive: data.appliedHwAccel,
    };
  }

  function bootstrapData(): BootstrapData {
    return {
      settings: clone(data.settings),
      bookmarks: clone(data.bookmarks),
      folders: clone(data.folders),
      history: clone(data.history.slice(0, MAX_HISTORY)),
      downloads: clone(data.downloads),
      tabs: clone(data.tabs),
      activeTabId: data.activeTabId,
      groups: clone(data.groups),
      closedCount: data.closedCount,
      layout: layout(),
      wallpaper: wallpaper(),
      frequent: clone(data.frequent),
      system: system(),
      dataVersion: now(),
    };
  }

  // ---------- Lưu trữ localStorage ----------
  function load(): MockData {
    const seed = seedMockData();
    try {
      const params = new URLSearchParams(w.location.search);
      if (params.get('reset') === '1') {
        w.localStorage.removeItem(STORAGE_KEY);
        return seed;
      }
      const raw = w.localStorage.getItem(STORAGE_KEY);
      if (!raw) return seed;
      const r = JSON.parse(raw) as Partial<MockData>;
      const tabs = Array.isArray(r.tabs) ? r.tabs.map((x, i) => normalizeTab(x, i)).filter((x): x is TabInfo => !!x) : [];
      tabs.forEach((x) => { x.loading = false; });
      const d: MockData = {
        settings: sanitizeSettings(r.settings, seed.settings),
        tabs: tabs.length ? tabs : seed.tabs,
        activeTabId: typeof r.activeTabId === 'string' ? r.activeTabId : seed.activeTabId,
        groups: Array.isArray(r.groups) ? r.groups.filter((g) => g && typeof g.id === 'string') : seed.groups,
        closedStack: Array.isArray(r.closedStack) ? r.closedStack.map((x, i) => normalizeTab(x, i)).filter((x): x is TabInfo => !!x) : [],
        closedCount: typeof r.closedCount === 'number' ? r.closedCount : 0,
        bookmarks: Array.isArray(r.bookmarks) ? r.bookmarks.filter((b) => b && typeof b.id === 'string' && typeof b.url === 'string') : seed.bookmarks,
        folders: Array.isArray(r.folders) ? r.folders.filter((f) => f && typeof f.id === 'string') : seed.folders,
        history: Array.isArray(r.history) ? r.history.filter((h) => h && typeof h.id === 'string') : seed.history,
        downloads: Array.isArray(r.downloads) ? r.downloads.filter((x) => x && typeof x.id === 'string') : seed.downloads,
        frequent: Array.isArray(r.frequent) ? r.frequent.filter((x) => x && typeof x.url === 'string') : seed.frequent,
        permissions: Array.isArray(r.permissions) ? r.permissions.filter((x) => x && typeof x.origin === 'string') : seed.permissions,
        wallpaperIndex: typeof r.wallpaperIndex === 'number' ? clamp(Math.round(r.wallpaperIndex), 0, WALLPAPER_PALETTES.length - 1) : seed.wallpaperIndex,
        wallpaperUpdatedAt: typeof r.wallpaperUpdatedAt === 'number' ? r.wallpaperUpdatedAt : seed.wallpaperUpdatedAt,
        appliedHwAccel: typeof r.appliedHwAccel === 'boolean' ? r.appliedHwAccel : seed.appliedHwAccel,
      };
      if (!d.tabs.some((x) => x.id === d.activeTabId)) d.activeTabId = d.tabs[0]?.id ?? '';
      return d;
    } catch {
      return seed;
    }
  }

  function persist(): void {
    if (saveTimer !== null) return;
    saveTimer = w.setTimeout(() => {
      saveTimer = null;
      try {
        w.localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
      } catch {
        /* localStorage có thể bị chặn — bỏ qua */
      }
    }, 200);
  }

  function afterTabsChange(alsoPersist = true): void {
    if (!data.tabs.some((x) => x.id === data.activeTabId)) data.activeTabId = data.tabs[0]?.id ?? '';
    emit(tabsPayload());
    if (alsoPersist) persist();
  }

  // ---------- Lịch sử / thường truy cập ----------
  function pushHistory(tab: TabInfo): void {
    if (!tab.url || tab.internal) return;
    const entry: HistoryEntry = { id: uid('h'), url: tab.url, title: tab.title || hostOf(tab.url), visitedAt: now() };
    data.history = [entry, ...data.history.filter((h) => h.url !== entry.url || now() - h.visitedAt > 30 * 60_000)].slice(0, MAX_HISTORY);
    const f = data.frequent.find((x) => x.url === entry.url);
    if (f) f.count += 1;
    else data.frequent.push({ url: entry.url, title: entry.title, count: 1, favicon: null });
    data.frequent.sort((x, y) => y.count - x.count);
    data.frequent = data.frequent.slice(0, 12);
    emit(historyPayload());
    emit({ type: 'frequent', frequent: clone(data.frequent) });
  }

  // ---------- Điều hướng tab ----------
  function resolveInput(raw: string): string {
    const s = String(raw ?? '').trim();
    if (!s) return 'virex://newtab';
    if (isInternalUrl(s)) return s;
    if (isWebUrl(s)) return s;
    if (looksLikeUrl(s)) return 'https://' + s;
    return searchUrlFor(data.settings, s);
  }

  function setTabUrl(tab: TabInfo, resolvedUrl: string, push = true): void {
    tab.url = resolvedUrl;
    tab.internal = isInternalUrl(resolvedUrl);
    tab.error = null;
    tab.canGoBack = true;
    tab.canGoForward = false;
    if (tab.internal) {
      tab.title = '';
      tab.favicon = null;
      tab.loading = false;
      emit(tabsPayload());
      if (push) afterTabsChange();
      return;
    }
    const target = resolvedUrl;
    tab.title = hostOf(target) || target;
    tab.favicon = null;
    tab.loading = true;
    emit(tabsPayload());
    if (push) afterTabsChange();
    w.setTimeout(() => {
      const cur = data.tabs.find((x) => x.id === tab.id);
      if (!cur || cur.url !== target) return;
      cur.loading = false;
      cur.title = titleForUrl(target);
      cur.canGoBack = true;
      emit(tabsPayload());
      pushHistory(cur);
      persist();
    }, 450 + Math.floor(Math.random() * 250));
  }

  function createTab(rawUrl?: string, opts: { activate?: boolean; pinned?: boolean; group?: string | null } = {}): TabInfo {
    const url = rawUrl ? resolveInput(rawUrl) : 'virex://newtab';
    const internal = isInternalUrl(url);
    const tab: TabInfo = {
      id: uid('t'),
      url,
      title: internal ? '' : (hostOf(url) || url),
      favicon: null,
      loading: false,
      canGoBack: false,
      canGoForward: false,
      pinned: !!opts.pinned,
      group: opts.group && data.groups.some((g) => g.id === opts.group) ? opts.group : null,
      audio: false,
      zoom: 1,
      internal,
      error: null,
      createdAt: now(),
    };
    if (tab.pinned) {
      const firstUnpinned = data.tabs.findIndex((x) => !x.pinned);
      data.tabs.splice(firstUnpinned < 0 ? data.tabs.length : firstUnpinned, 0, tab);
    } else {
      data.tabs.push(tab);
    }
    if (opts.activate !== false) data.activeTabId = tab.id;
    if (!internal) {
      tab.loading = true;
      const target = tab.url;
      w.setTimeout(() => {
        const cur = data.tabs.find((x) => x.id === tab.id);
        if (!cur || cur.url !== target) return;
        cur.loading = false;
        cur.title = titleForUrl(target);
        emit(tabsPayload());
        pushHistory(cur);
        persist();
      }, 450);
    }
    return tab;
  }

  // ---------- Gợi ý ----------
  function suggestions(query: string): SuggestItem[] {
    const q = query.trim();
    if (!q) return [];
    const ql = q.toLowerCase();
    const items: SuggestItem[] = [];
    const engine = engineDisplayName(data.settings);
    if (looksLikeUrl(q) || isInternalUrl(q)) {
      const target = isInternalUrl(q) ? q : (isWebUrl(q) ? q : 'https://' + q);
      items.push({ kind: 'url', title: q, subtitle: t('addr.openUrl', { url: prettyUrl(target) }), url: target });
    } else {
      items.push({ kind: 'search', title: q, subtitle: t('addr.searchWith', { engine }), url: q });
    }
    const seen = new Set<string>();
    for (const b of data.bookmarks) {
      if (items.length >= 9) break;
      if (b.url.toLowerCase().includes(ql) || b.title.toLowerCase().includes(ql)) {
        items.push({ kind: 'bookmark', title: b.title, subtitle: prettyUrl(b.url), url: b.url });
        seen.add(b.url);
      }
    }
    for (const h of data.history) {
      if (items.length >= 9) break;
      if (seen.has(h.url)) continue;
      if (h.url.toLowerCase().includes(ql) || h.title.toLowerCase().includes(ql)) {
        items.push({ kind: 'history', title: h.title, subtitle: prettyUrl(h.url), url: h.url });
        seen.add(h.url);
      }
    }
    if (!looksLikeUrl(q) && data.settings.searchSuggestions) {
      if (items.length < 9) items.push({ kind: 'remote', title: `${q} là gì`, subtitle: `${t('addr.kind.remote')} · ${engine}`, url: q });
      if (items.length < 9) items.push({ kind: 'remote', title: `${q} hướng dẫn sử dụng`, subtitle: `${t('addr.kind.remote')} · ${engine}`, url: q });
    }
    return items.slice(0, 9);
  }

  // ---------- Cài đặt ----------
  function applySettingsPatch(patch: Partial<Settings>): void {
    const before = data.settings;
    const clean = sanitizePatch(patch, before);
    if (!Object.keys(clean).length) return;
    data.settings = { ...before, ...clean };
    const wpTouched = 'desktopWallpaper' in clean || 'wallpaperColorsOnly' in clean;
    if (wpTouched) data.wallpaperUpdatedAt = now();
    const res = { settings: clone(data.settings), layout: layout(), wallpaper: wallpaper() };
    emit({ type: 'settings', settings: res.settings });
    emit({ type: 'layout', layout: res.layout });
    if (wpTouched) emit({ type: 'wallpaper', wallpaper: res.wallpaper });
    persist();
  }

  // ---------- Tải xuống ----------
  function downloadTick(): void {
    let changed = false;
    const tnow = now();
    for (const d of data.downloads) {
      if (d.state !== 'progress') continue;
      changed = true;
      const step = d.total > 0 ? Math.max(90_000, d.total * (0.035 + Math.random() * 0.03)) : 600_000 + Math.random() * 400_000;
      d.received = Math.min(d.total > 0 ? d.total : d.received + step, d.received + step);
      if (d.total > 0 && d.received >= d.total) {
        d.state = 'done';
        d.completedAt = tnow;
      }
    }
    if (changed) {
      emit(downloadsPayload());
      persist();
    }
  }
  w.setInterval(downloadTick, 650);

  // ---------- Bảng lệnh ----------
  function fail(msg: string): never {
    throw new Error(msg);
  }

  function handle(cmd: string, args: Record<string, any>): unknown {
    const a = args ?? {};
    switch (cmd) {
      // ----- Ứng dụng / cửa sổ -----
      case 'app.bootstrap':
        return bootstrapData();
      case 'window.minimize':
        emit({ type: 'toast', level: 'info', message: t('mock.minimized') });
        return {};
      case 'window.toggleMaximize':
        maximized = !maximized;
        emit({ type: 'layout', layout: layout() });
        return {};
      case 'window.close':
        emit({ type: 'toast', level: 'info', message: t('mock.closed') });
        return {};
      case 'window.dragStart':
        return {};
      case 'window.openShellDevTools':
        emit({ type: 'toast', level: 'info', message: t('mock.devtools') });
        return {};

      // ----- Tab -----
      case 'tab.new': {
        const tab = createTab(typeof a.url === 'string' ? a.url : undefined, {
          activate: a.background === true ? false : a.activate !== false,
          pinned: a.pinned === true,
          group: typeof a.group === 'string' ? a.group : null,
        });
        afterTabsChange();
        return { id: tab.id };
      }
      case 'tab.close': {
        const idx = data.tabs.findIndex((x) => x.id === a.id);
        if (idx < 0) return {};
        const [removed] = data.tabs.splice(idx, 1);
        data.closedStack.push(removed);
        if (data.closedStack.length > MAX_CLOSED) data.closedStack.shift();
        data.closedCount += 1;
        if (data.activeTabId === removed.id) {
          const next = data.tabs[Math.min(idx, data.tabs.length - 1)] ?? data.tabs[idx - 1];
          data.activeTabId = next?.id ?? '';
        }
        afterTabsChange();
        return {};
      }
      case 'tab.activate': {
        if (data.tabs.some((x) => x.id === a.id)) {
          data.activeTabId = a.id;
          afterTabsChange();
        }
        return {};
      }
      case 'tab.move': {
        const from = data.tabs.findIndex((x) => x.id === a.id);
        if (from < 0) return {};
        const [moved] = data.tabs.splice(from, 1);
        const pinnedCount = data.tabs.filter((x) => x.pinned).length;
        let idx = typeof a.index === 'number' ? Math.round(a.index) : from;
        if (moved.pinned) idx = clamp(idx, 0, pinnedCount);
        else idx = clamp(idx, pinnedCount, data.tabs.length);
        data.tabs.splice(idx, 0, moved);
        afterTabsChange();
        return {};
      }
      case 'tab.duplicate': {
        const src = data.tabs.find((x) => x.id === a.id);
        if (!src) return { id: '' };
        const copy: TabInfo = { ...clone(src), id: uid('t'), createdAt: now(), loading: false };
        const idx = data.tabs.indexOf(src);
        data.tabs.splice(idx + 1, 0, copy);
        data.activeTabId = copy.id;
        afterTabsChange();
        return { id: copy.id };
      }
      case 'tab.setPinned': {
        const tab = data.tabs.find((x) => x.id === a.id);
        if (!tab) return {};
        tab.pinned = !!a.pinned;
        const pinned = data.tabs.filter((x) => x.pinned);
        const rest = data.tabs.filter((x) => !x.pinned);
        data.tabs = [...pinned, ...rest];
        afterTabsChange();
        return {};
      }
      case 'tab.setGroup': {
        const tab = data.tabs.find((x) => x.id === a.id);
        if (!tab) return {};
        tab.group = typeof a.group === 'string' && data.groups.some((g) => g.id === a.group) ? a.group : null;
        afterTabsChange();
        return {};
      }
      case 'tab.reopen': {
        const tab = data.closedStack.pop();
        if (!tab) return { id: '' };
        const revived: TabInfo = { ...tab, id: uid('t'), loading: false, canGoForward: false, createdAt: now() };
        data.tabs.push(revived);
        data.activeTabId = revived.id;
        data.closedCount = Math.max(0, data.closedCount - 1);
        afterTabsChange();
        return { id: revived.id };
      }
      case 'group.create': {
        const g: TabGroup = { id: uid('g'), name: String(a.name || 'Nhóm').trim() || 'Nhóm', color: normalizeHex(String(a.color || '#3366CC')) ?? '#3366CC' };
        data.groups.push(g);
        afterTabsChange();
        return clone(g);
      }
      case 'group.update': {
        const g = data.groups.find((x) => x.id === a.id);
        if (!g) fail(t('toast.error'));
        if (typeof a.name === 'string' && a.name.trim()) g.name = a.name.trim();
        if (typeof a.color === 'string') g.color = normalizeHex(a.color) ?? g.color;
        afterTabsChange();
        return clone(g);
      }
      case 'group.remove': {
        data.groups = data.groups.filter((x) => x.id !== a.id);
        data.tabs.forEach((x) => { if (x.group === a.id) x.group = null; });
        afterTabsChange();
        return {};
      }

      // ----- Điều hướng -----
      case 'nav.go': {
        const tab = activeTab();
        if (!tab) return {};
        setTabUrl(tab, resolveInput(String(a.url ?? '')));
        return {};
      }
      case 'nav.home': {
        const tab = activeTab();
        if (tab) setTabUrl(tab, 'virex://newtab', false);
        return {};
      }
      case 'nav.back':
      case 'nav.forward': {
        const tab = activeTab();
        if (!tab) return {};
        if (cmd === 'nav.back' && tab.canGoBack) {
          tab.canGoBack = false;
          tab.canGoForward = true;
          if (!tab.internal) { tab.loading = true; afterTabsChange(); w.setTimeout(() => { tab.loading = false; emit(tabsPayload()); }, 350); }
          else afterTabsChange();
        } else if (cmd === 'nav.forward' && tab.canGoForward) {
          tab.canGoForward = false;
          tab.canGoBack = true;
          afterTabsChange();
        }
        return {};
      }
      case 'nav.reload': {
        const tab = activeTab();
        if (!tab || tab.internal) return {};
        tab.loading = true;
        afterTabsChange();
        w.setTimeout(() => { tab.loading = false; tab.title = titleForUrl(tab.url); emit(tabsPayload()); }, 500);
        return {};
      }
      case 'nav.stop': {
        const tab = activeTab();
        if (tab) { tab.loading = false; afterTabsChange(); }
        return {};
      }
      case 'nav.openInNewTab': {
        const url = String(a.url ?? '');
        if (!url) return { id: '' };
        const tab = createTab(url, { activate: a.background !== true, group: typeof a.group === 'string' ? a.group : null });
        afterTabsChange();
        return { id: tab.id };
      }
      case 'nav.zoom': {
        const tab = activeTab();
        if (!tab) return {};
        tab.zoom = a.reset === true ? 1 : clamp(Math.round((tab.zoom + Number(a.delta ?? 0)) * 100) / 100, 0.25, 5);
        afterTabsChange();
        return {};
      }
      case 'nav.find': {
        const text = String(a.text ?? '').trim();
        let matches = 0;
        if (text) {
          let h = 0;
          for (let i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) >>> 0;
          matches = (h % 9) + 1;
        }
        emit({ type: 'findResult', matches, activeMatch: matches > 0 ? 1 : 0 });
        return {};
      }
      case 'nav.findStop':
        emit({ type: 'findResult', matches: 0, activeMatch: 0 });
        return {};
      case 'page.edit':
        return {};
      case 'page.inspect':
        emit({ type: 'toast', level: 'info', message: t('mock.devtools') });
        return {};
      case 'page.print':
        emit({ type: 'toast', level: 'info', message: t('mock.print') });
        return {};
      case 'suggest.query':
        return { items: suggestions(String(a.query ?? '')) };
      case 'pageContextMenu.select': {
        const label = String(a.label ?? a.itemId ?? '');
        emit({ type: 'toast', level: 'info', message: `${t('mock.pageMenu')}: ${label}` });
        return {};
      }
      case 'pageContextMenu.close':
        return {};

      // ----- Dấu trang -----
      case 'bookmarks.add': {
        const url = String(a.url ?? '').trim();
        if (!url) fail(t('dlg.form.invalidUrl'));
        const folderId = typeof a.folderId === 'string' && data.folders.some((f) => f.id === a.folderId) ? a.folderId : null;
        const b: Bookmark = { id: uid('b'), url, title: String(a.title || url).trim() || url, folderId, createdAt: now() };
        data.bookmarks.push(b);
        emit(bookmarksPayload());
        persist();
        return clone(b);
      }
      case 'bookmarks.update': {
        const b = data.bookmarks.find((x) => x.id === a.id);
        if (!b) fail(t('toast.error'));
        if (typeof a.title === 'string') b.title = a.title.trim() || b.url;
        if (typeof a.url === 'string' && a.url.trim()) b.url = a.url.trim();
        if ('folderId' in a) b.folderId = typeof a.folderId === 'string' && data.folders.some((f) => f.id === a.folderId) ? a.folderId : null;
        emit(bookmarksPayload());
        persist();
        return clone(b);
      }
      case 'bookmarks.remove': {
        data.bookmarks = data.bookmarks.filter((x) => x.id !== a.id);
        emit(bookmarksPayload());
        persist();
        return {};
      }
      case 'bookmarks.folderAdd': {
        const name = String(a.name ?? '').trim();
        if (!name) fail(t('dlg.form.required', { field: t('dlg.form.folderName') }));
        const f: BookmarkFolder = { id: uid('f'), name, createdAt: now() };
        data.folders.push(f);
        emit(bookmarksPayload());
        persist();
        return clone(f);
      }
      case 'bookmarks.folderRename': {
        const f = data.folders.find((x) => x.id === a.id);
        if (!f) fail(t('toast.error'));
        const name = String(a.name ?? '').trim();
        if (name) f.name = name;
        emit(bookmarksPayload());
        persist();
        return clone(f);
      }
      case 'bookmarks.folderRemove': {
        data.folders = data.folders.filter((x) => x.id !== a.id);
        data.bookmarks.forEach((b) => { if (b.folderId === a.id) b.folderId = null; });
        emit(bookmarksPayload());
        persist();
        return {};
      }
      case 'bookmarks.reorder': {
        const folderId = typeof a.folderId === 'string' ? a.folderId : null;
        const ids: string[] = Array.isArray(a.ids) ? a.ids.map(String) : [];
        const inFolder = data.bookmarks.filter((b) => (b.folderId ?? null) === folderId);
        const ordered = ids.map((id) => inFolder.find((b) => b.id === id)).filter((b): b is Bookmark => !!b);
        const rest = inFolder.filter((b) => !ids.includes(b.id));
        const queue = [...ordered, ...rest];
        let k = 0;
        data.bookmarks = data.bookmarks.map((b) => ((b.folderId ?? null) === folderId ? queue[k++] : b));
        emit(bookmarksPayload());
        persist();
        return {};
      }
      case 'bookmarks.export':
        return { path: 'C:\\Users\\Dung\\Documents\\virex-bookmarks.json' };
      case 'bookmarks.import': {
        let folder = data.folders.find((f) => f.name === 'Đã nhập');
        let foldersAdded = 0;
        if (!folder) {
          folder = { id: uid('f'), name: 'Đã nhập', createdAt: now() };
          data.folders.push(folder);
          foldersAdded = 1;
        }
        const stamp = now();
        data.bookmarks.push(
          { id: uid('b'), title: 'Trang chủ Firefox (mẫu nhập)', url: 'https://www.mozilla.org/vi/firefox/', folderId: folder.id, createdAt: stamp },
          { id: uid('b'), title: 'W3Schools', url: 'https://www.w3schools.com/', folderId: folder.id, createdAt: stamp + 1 },
        );
        emit(bookmarksPayload());
        persist();
        return { added: 2, foldersAdded };
      }

      // ----- Lịch sử -----
      case 'history.search': {
        const q = String(a.query ?? '').trim().toLowerCase();
        const limit = typeof a.limit === 'number' && a.limit > 0 ? a.limit : 50;
        const res = data.history.filter((h) => !q || h.title.toLowerCase().includes(q) || h.url.toLowerCase().includes(q));
        return clone(res.slice(0, limit));
      }
      case 'history.remove': {
        data.history = data.history.filter((h) => h.id !== a.id);
        emit(historyPayload());
        persist();
        return {};
      }
      case 'history.clear': {
        const range = String(a.range ?? 'all') as ClearRange;
        const n = now();
        let cutoff = 0;
        if (range === 'hour') cutoff = n - 3_600_000;
        else if (range === 'day') cutoff = startOfDay(n);
        else if (range === 'week') cutoff = startOfDay(n) - 6 * 86_400_000;
        data.history = cutoff > 0 ? data.history.filter((h) => h.visitedAt < cutoff) : [];
        emit(historyPayload());
        persist();
        return {};
      }

      // ----- Tải xuống -----
      case 'downloads.pause': {
        const d = data.downloads.find((x) => x.id === a.id);
        if (d && d.state === 'progress') { d.state = 'paused'; emit(downloadsPayload()); persist(); }
        return {};
      }
      case 'downloads.resume': {
        const d = data.downloads.find((x) => x.id === a.id);
        if (d && d.state === 'paused') { d.state = 'progress'; emit(downloadsPayload()); persist(); }
        return {};
      }
      case 'downloads.retry': {
        const d = data.downloads.find((x) => x.id === a.id);
        if (d && (d.state === 'paused' || d.state === 'interrupted' || d.state === 'cancelled')) {
          d.state = 'progress';
          if (d.total > 0) d.received = Math.max(0, d.received - Math.floor(d.total * 0.08));
          emit(downloadsPayload());
          persist();
        }
        return {};
      }
      case 'downloads.cancel': {
        const d = data.downloads.find((x) => x.id === a.id);
        if (d && (d.state === 'progress' || d.state === 'paused')) { d.state = 'cancelled'; emit(downloadsPayload()); persist(); }
        return {};
      }
      case 'downloads.remove': {
        data.downloads = data.downloads.filter((x) => x.id !== a.id || x.state === 'progress' || x.state === 'paused');
        emit(downloadsPayload());
        persist();
        return {};
      }
      case 'downloads.clear': {
        data.downloads = data.downloads.filter((x) => x.state === 'progress' || x.state === 'paused');
        emit(downloadsPayload());
        persist();
        return {};
      }
      case 'downloads.open': {
        const d = data.downloads.find((x) => x.id === a.id);
        if (d) emit({ type: 'toast', level: 'info', message: t('mock.openedFile', { name: d.fileName }) });
        return {};
      }
      case 'downloads.openFolder': {
        const d = data.downloads.find((x) => x.id === a.id);
        if (d) {
          const dir = d.path.replace(/[\\/][^\\/]+$/, '');
          emit({ type: 'toast', level: 'info', message: t('mock.openedFolder', { path: dir || data.settings.downloadDir }) });
        }
        return {};
      }
      case 'downloads.revealDefaultFolder':
        emit({ type: 'toast', level: 'info', message: t('mock.openedFolder', { path: data.settings.downloadDir || 'C:\\Users\\Dung\\Downloads' }) });
        return {};
      case 'downloads.chooseFolder': {
        const options = ['C:\\Users\\Dung\\Downloads', 'C:\\Users\\Dung\\Documents\\Tải xuống', 'D:\\Tải xuống', 'C:\\Users\\Dung\\Desktop'];
        const cur = data.settings.downloadDir;
        const next = options[(options.indexOf(cur) + 1 + options.length) % options.length] ?? options[0];
        data.settings = { ...data.settings, downloadDir: next };
        emit({ type: 'settings', settings: clone(data.settings) });
        persist();
        return { path: next };
      }

      // ----- Cài đặt / cá nhân hoá -----
      case 'settings.set':
        applySettingsPatch((a.patch ?? {}) as Partial<Settings>);
        return { settings: clone(data.settings), layout: layout(), wallpaper: wallpaper() };
      case 'settings.resetAppearance': {
        const patch: Partial<Settings> = {};
        for (const k of APPEARANCE_KEYS) (patch as Record<string, unknown>)[k] = seedMockData().settings[k];
        data.settings = { ...data.settings, ...patch };
        data.wallpaperUpdatedAt = now();
        const res = { settings: clone(data.settings), layout: layout(), wallpaper: wallpaper() };
        emit({ type: 'settings', settings: res.settings });
        emit({ type: 'layout', layout: res.layout });
        emit({ type: 'wallpaper', wallpaper: res.wallpaper });
        persist();
        return res;
      }
      case 'wallpaper.refresh': {
        data.wallpaperIndex = (data.wallpaperIndex + 1) % WALLPAPER_PALETTES.length;
        data.wallpaperUpdatedAt = now();
        const wp = wallpaper();
        emit({ type: 'wallpaper', wallpaper: wp });
        persist();
        return wp;
      }
      case 'app.restart':
        data.appliedHwAccel = data.settings.hardwareAcceleration;
        emit({ type: 'toast', level: 'info', message: t('mock.restart') });
        persist();
        return {};
      case 'privacy.clear': {
        const types: string[] = Array.isArray(a.types) ? a.types.map(String) : [];
        if (types.includes('history')) {
          data.history = [];
          emit(historyPayload());
        }
        if (types.includes('downloads')) {
          data.downloads = data.downloads.filter((x) => x.state === 'progress' || x.state === 'paused');
          emit(downloadsPayload());
        }
        persist();
        return { cleared: types };
      }
      case 'permissions.list':
        return { items: clone(data.permissions) };
      case 'permissions.revoke':
        data.permissions = data.permissions.filter((p) => p.origin !== a.origin);
        persist();
        return {};
      case 'permissions.revokeAll':
        data.permissions = [];
        persist();
        return {};
      case 'jsdialog.reply': {
        const accept = a.accept === true;
        let msg: string;
        if (lastDialogKind === 'alert') msg = accept ? t('mock.replyAlert') : t('mock.replyConfirmNo');
        else if (lastDialogKind === 'confirm') msg = accept ? t('mock.replyConfirmYes') : t('mock.replyConfirmNo');
        else msg = accept ? t('mock.replyPrompt', { text: String(a.text ?? '') }) : t('mock.replyConfirmNo');
        emit({ type: 'toast', level: 'info', message: msg });
        return {};
      }
      default:
        fail(t('err.unknownCommand', { cmd }));
    }
  }

  // ---------- Demo (chỉ chế độ mock) ----------
  function demo(kind: 'dialog' | 'pageMenu' | 'toast' | 'error'): void {
    if (kind === 'dialog') {
      const kinds: JsDialogKind[] = ['alert', 'confirm', 'prompt'];
      const k = kinds[demoTick++ % kinds.length];
      lastDialogKind = k;
      emit({
        type: 'jsdialog',
        kind: k,
        message: t(k === 'alert' ? 'mock.alertMsg' : k === 'confirm' ? 'mock.confirmMsg' : 'mock.promptMsg'),
        defaultValue: k === 'prompt' ? t('mock.promptDefault') : '',
      });
    } else if (kind === 'pageMenu') {
      const items: ContextMenuItem[] = [
        { id: 'back', type: 'item', labelKey: 'ctx.back', enabled: true },
        { id: 'forward', type: 'item', labelKey: 'ctx.forward', enabled: false },
        { id: 'reload', type: 'item', labelKey: 'ctx.reload', shortcut: 'Ctrl+R' },
        { id: 'sep1', type: 'separator' },
        { id: 'copy', type: 'item', labelKey: 'ctx.copy', shortcut: 'Ctrl+C' },
        { id: 'paste', type: 'item', labelKey: 'ctx.paste', shortcut: 'Ctrl+V' },
        { id: 'selectAll', type: 'item', labelKey: 'ctx.selectAll', shortcut: 'Ctrl+A' },
        { id: 'sep2', type: 'separator' },
        { id: 'openLinkInNewTab', type: 'item', labelKey: 'ctx.openLinkNewTab' },
        { id: 'copyLink', type: 'item', labelKey: 'ctx.copyLink' },
        { id: 'openImageInNewTab', type: 'item', labelKey: 'ctx.openImageNewTab' },
        { id: 'sep3', type: 'separator' },
        { id: 'print', type: 'item', labelKey: 'ctx.print', shortcut: 'Ctrl+P' },
        { id: 'inspect', type: 'item', labelKey: 'ctx.inspect', shortcut: 'F12' },
      ];
      emit({ type: 'pageContextMenu', menuId: 'demo-' + now(), x: 460, y: 300, items });
    } else if (kind === 'toast') {
      emit({ type: 'toast', level: 'info', message: t('mock.toastInfo') });
    } else {
      emit({ type: 'toast', level: 'error', message: t('mock.toastError') });
    }
  }

  // ---------- Trả lời cefQuery ----------
  function cefQuery(req: CefQueryRequest): void {
    let parsed: { cmd?: string; args?: Record<string, any> };
    try {
      parsed = JSON.parse(req.request);
    } catch {
      w.setTimeout(() => req.onSuccess(JSON.stringify({ ok: false, error: t('err.badResponse') })), 0);
      return;
    }
    const cmd = String(parsed.cmd ?? '');
    const args = parsed.args && typeof parsed.args === 'object' ? parsed.args : {};
    w.setTimeout(() => {
      try {
        const dataOut = handle(cmd, args);
        req.onSuccess(JSON.stringify({ ok: true, data: dataOut ?? {} }));
      } catch (e) {
        const message = e instanceof Error ? e.message : String(e);
        req.onSuccess(JSON.stringify({ ok: false, error: message }));
      }
    }, 12);
  }

  // Kích thước cửa sổ đổi → phát layout mới
  w.addEventListener('resize', () => {
    emit({ type: 'layout', layout: layout() });
  });

  return { cefQuery, demo };
}

// Giữ tham chiếu để tránh cảnh báo import thừa (dùng trong kiểm thử/ghi chú).
export const MOCK_HELPERS = { dayGroup };
