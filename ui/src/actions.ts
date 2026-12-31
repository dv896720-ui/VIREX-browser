// Hành động dùng chung: gọi IPC kèm toast lỗi, cập nhật lạc quan, điều hướng, dấu trang…
import type {
  Bookmark, BookmarkFolder, DownloadItem, Settings, SettingsResult, TabGroup, WallpaperInfo,
} from './types';
import { api, errorMessage } from './api';
import { store } from './state';
import { toastError, toastInfo, toastSuccess } from './overlays/toast';
import { t } from './i18n';
import { internalUrl, isInternalUrl, isNavigableUrl, parseInternal } from './util';
import { internalTitle, tabTitle } from './titles';
import { sanitizePatch } from './defaults';

export { tabTitle, internalTitle };

/** Gọi IPC; lỗi → toast tiếng Việt (trừ khi opts.silent) và trả null. */
export async function callApi<T>(cmd: string, args: Record<string, unknown> = {}, opts: { silent?: boolean } = {}): Promise<T | null> {
  try {
    return await api.call<T>(cmd, args);
  } catch (e) {
    if (!opts.silent) toastError(t('toast.callFailed', { message: errorMessage(e) }));
    return null;
  }
}

function applyResultParts(res: Partial<SettingsResult> | null | undefined, skipSettings: boolean): void {
  if (!res) return;
  if (!skipSettings && res.settings) store.setSettings(res.settings);
  if (res.layout) store.setLayout(res.layout);
  if (res.wallpaper) store.setWallpaper(res.wallpaper);
  if (!skipSettings && !res.settings && (res.layout || res.wallpaper)) {
    // một số backend chỉ trả layout/wallpaper — vẫn ổn
  }
}

let pendingSettings = 0;

/** Cập nhật cài đặt: áp dụng lạc quan (xem trước tức thì) rồi gọi settings.set; lỗi → hoàn tác + toast. */
export async function settingsSet(patch: Partial<Settings>): Promise<boolean> {
  const clean = sanitizePatch(patch, store.state.settings);
  const keys = Object.keys(clean) as (keyof Settings)[];
  if (!keys.length) return false;
  const prev = { ...store.state.settings };
  pendingSettings++;
  store.patchSettings(clean); // xem trước tức thì + áp dụng biến CSS
  try {
    const res = await api.call<SettingsResult>('settings.set', { patch: clean });
    pendingSettings = Math.max(0, pendingSettings - 1);
    applyResultParts(res, pendingSettings > 0);
    return true;
  } catch (e) {
    pendingSettings = Math.max(0, pendingSettings - 1);
    if (pendingSettings === 0) {
      const now = store.state.settings;
      const rollback: Partial<Settings> = {};
      for (const k of keys) {
        if (now[k] === clean[k]) (rollback as Record<string, unknown>)[k] = prev[k];
      }
      if (Object.keys(rollback).length) store.patchSettings(rollback);
    }
    toastError(t('toast.callFailed', { message: errorMessage(e) }));
    return false;
  }
}

export async function resetAppearance(): Promise<void> {
  try {
    const res = await api.call<SettingsResult>('settings.resetAppearance', {});
    applyResultParts(res, false);
    toastSuccess(t('set.resetAppearance.done'));
  } catch (e) {
    toastError(t('toast.callFailed', { message: errorMessage(e) }));
  }
}

export async function refreshWallpaper(): Promise<void> {
  try {
    const w = await api.call<WallpaperInfo>('wallpaper.refresh', {});
    if (w) store.setWallpaper(w);
    toastSuccess(t('toast.wallpaperRefreshed'));
  } catch (e) {
    toastError(t('toast.callFailed', { message: errorMessage(e) }));
  }
}

// ---------- Điều hướng ----------
/** Điều hướng tab hiện tại bằng chuỗi người dùng nhập (Rust tự phân tích URL / tìm kiếm). */
export async function navigate(input: string): Promise<void> {
  const text = String(input ?? '').trim();
  if (!text) return;
  await callApi('nav.go', { url: text });
}

/** Mở URL đã biết (đã kiểm tra hợp lệ): web http(s) hoặc virex://. */
export async function openUrl(url: string, opts: { newTab?: boolean; background?: boolean; group?: string | null } = {}): Promise<void> {
  const u = String(url ?? '').trim();
  if (!isNavigableUrl(u)) {
    toastError(t('dlg.form.invalidUrl'));
    return;
  }
  if (opts.newTab) {
    await callApi('nav.openInNewTab', { url: u, background: !!opts.background, group: opts.group ?? null });
  } else {
    await callApi('nav.go', { url: u });
  }
}

export async function openInternal(page: string, section?: string, opts: { newTab?: boolean; background?: boolean } = {}): Promise<void> {
  await openUrl(internalUrl(page, section), opts);
}

export async function back(): Promise<void> {
  await callApi('nav.back', {});
}
export async function forward(): Promise<void> {
  await callApi('nav.forward', {});
}
export async function reload(ignoreCache = false): Promise<void> {
  await callApi('nav.reload', ignoreCache ? { ignoreCache: true } : {});
}
export async function stop(): Promise<void> {
  await callApi('nav.stop', {});
}
export async function goHome(): Promise<void> {
  await callApi('nav.home', {});
}
export async function zoomBy(delta: number): Promise<void> {
  await callApi('nav.zoom', { delta });
}
export async function zoomReset(): Promise<void> {
  await callApi('nav.zoom', { reset: true });
}

// ---------- Thẻ ----------
export async function newTab(opts: { url?: string; activate?: boolean; pinned?: boolean; group?: string | null; background?: boolean } = {}): Promise<string | null> {
  const args: Record<string, unknown> = {};
  if (opts.url) args.url = opts.url;
  if (opts.activate !== undefined) args.activate = opts.activate;
  if (opts.pinned !== undefined) args.pinned = opts.pinned;
  if (opts.group !== undefined) args.group = opts.group;
  if (opts.background !== undefined) args.background = opts.background;
  const res = await callApi<{ id: string }>('tab.new', args);
  return res?.id ?? null;
}

export async function closeTab(id: string): Promise<void> {
  await callApi('tab.close', { id });
}
export async function activateTab(id: string): Promise<void> {
  if (store.state.activeTabId === id) return;
  await callApi('tab.activate', { id });
}
export async function moveTab(id: string, index: number): Promise<void> {
  await callApi('tab.move', { id, index });
}
export async function duplicateTab(id: string): Promise<void> {
  await callApi('tab.duplicate', { id });
}
export async function setTabPinned(id: string, pinned: boolean): Promise<void> {
  await callApi('tab.setPinned', { id, pinned });
}
export async function setTabGroup(id: string, group: string | null): Promise<void> {
  await callApi('tab.setGroup', { id, group });
}
export async function reopenTab(): Promise<void> {
  await callApi('tab.reopen', {});
}
export async function switchTabByOffset(delta: number): Promise<void> {
  const tabs = store.state.tabs;
  if (tabs.length < 2) return;
  const idx = tabs.findIndex((x) => x.id === store.state.activeTabId);
  const next = tabs[(idx + delta + tabs.length) % tabs.length];
  if (next) await activateTab(next.id);
}
export async function activateTabByIndex(index: number): Promise<void> {
  const tabs = store.state.tabs;
  if (!tabs.length) return;
  const t0 = index === 9 ? tabs[tabs.length - 1] : tabs[Math.min(index - 1, tabs.length - 1)];
  if (t0) await activateTab(t0.id);
}

export async function createGroup(name: string, color: string): Promise<TabGroup | null> {
  return callApi<TabGroup>('group.create', { name, color });
}
export async function updateGroup(id: string, patch: { name?: string; color?: string }): Promise<TabGroup | null> {
  return callApi<TabGroup>('group.update', { id, ...patch });
}
export async function removeGroup(id: string): Promise<void> {
  await callApi('group.remove', { id });
}

// ---------- Dấu trang ----------
export function bookmarkFor(url: string): Bookmark | undefined {
  if (!url) return undefined;
  return store.state.bookmarks.find((b) => b.url === url);
}

export async function toggleBookmarkCurrent(): Promise<void> {
  const tab = store.activeTab();
  if (!tab) return;
  const existing = bookmarkFor(tab.url);
  if (existing) {
    try {
      await api.call('bookmarks.remove', { id: existing.id });
      store.patchBookmarksLocal(store.state.bookmarks.filter((b) => b.id !== existing.id));
      toastSuccess(t('toast.bookmarkRemoved'));
    } catch (e) {
      toastError(t('toast.callFailed', { message: errorMessage(e) }));
    }
    return;
  }
  const added = await addBookmark({ url: tab.url, title: tabTitle(tab) });
  if (added) toastSuccess(t('toast.bookmarkAdded'));
}

export async function addBookmark(input: { url: string; title: string; folderId?: string | null }): Promise<Bookmark | null> {
  const url = input.url.trim();
  if (!isNavigableUrl(url)) {
    toastError(t('dlg.form.invalidUrl'));
    return null;
  }
  try {
    const b = await api.call<Bookmark>('bookmarks.add', { url, title: input.title.trim() || url, folderId: input.folderId ?? null });
    if (b && b.id) {
      store.patchBookmarksLocal([...store.state.bookmarks.filter((x) => x.id !== b.id), b]);
    }
    return b ?? null;
  } catch (e) {
    toastError(t('toast.callFailed', { message: errorMessage(e) }));
    return null;
  }
}

export async function updateBookmark(id: string, patch: { title?: string; url?: string; folderId?: string | null }, okMessage?: string): Promise<Bookmark | null> {
  if (patch.url !== undefined && !isNavigableUrl(patch.url.trim())) {
    toastError(t('dlg.form.invalidUrl'));
    return null;
  }
  try {
    const b = await api.call<Bookmark>('bookmarks.update', { id, ...patch });
    if (b && b.id) {
      store.patchBookmarksLocal(store.state.bookmarks.map((x) => (x.id === id ? b : x)));
      if (okMessage) toastSuccess(okMessage);
    }
    return b ?? null;
  } catch (e) {
    toastError(t('toast.callFailed', { message: errorMessage(e) }));
    return null;
  }
}

export async function removeBookmark(id: string): Promise<boolean> {
  try {
    await api.call('bookmarks.remove', { id });
    store.patchBookmarksLocal(store.state.bookmarks.filter((b) => b.id !== id));
    return true;
  } catch (e) {
    toastError(t('toast.callFailed', { message: errorMessage(e) }));
    return false;
  }
}

export async function addFolder(name: string): Promise<BookmarkFolder | null> {
  try {
    const f = await api.call<BookmarkFolder>('bookmarks.folderAdd', { name: name.trim() });
    if (f && f.id) store.patchBookmarksLocal(store.state.bookmarks, [...store.state.folders.filter((x) => x.id !== f.id), f]);
    return f ?? null;
  } catch (e) {
    toastError(t('toast.callFailed', { message: errorMessage(e) }));
    return null;
  }
}

export async function renameFolder(id: string, name: string): Promise<BookmarkFolder | null> {
  try {
    const f = await api.call<BookmarkFolder>('bookmarks.folderRename', { id, name: name.trim() });
    if (f && f.id) store.patchBookmarksLocal(store.state.bookmarks, store.state.folders.map((x) => (x.id === id ? f : x)));
    return f ?? null;
  } catch (e) {
    toastError(t('toast.callFailed', { message: errorMessage(e) }));
    return null;
  }
}

export async function removeFolder(id: string): Promise<boolean> {
  try {
    await api.call('bookmarks.folderRemove', { id });
    store.patchBookmarksLocal(
      store.state.bookmarks.map((b) => (b.folderId === id ? { ...b, folderId: null } : b)),
      store.state.folders.filter((f) => f.id !== id),
    );
    return true;
  } catch (e) {
    toastError(t('toast.callFailed', { message: errorMessage(e) }));
    return false;
  }
}

export async function reorderBookmarks(folderId: string | null, ids: string[]): Promise<boolean> {
  // lạc quan: sắp xếp lại các dấu trang trong thư mục theo ids
  const inFolder = store.state.bookmarks.filter((b) => (b.folderId ?? null) === folderId);
  const ordered = ids.map((id) => inFolder.find((b) => b.id === id)).filter((b): b is Bookmark => !!b);
  if (ordered.length === inFolder.length) {
    const others = store.state.bookmarks.filter((b) => (b.folderId ?? null) !== folderId);
    const rest = inFolder.filter((b) => !ids.includes(b.id));
    // giữ vị trí tương đối: thay các dấu trang trong thư mục bằng thứ tự mới
    const next: Bookmark[] = [];
    let k = 0;
    for (const b of store.state.bookmarks) {
      if ((b.folderId ?? null) === folderId) {
        next.push(ordered[k++] ?? b);
      } else {
        next.push(b);
      }
    }
    void others; void rest;
    store.patchBookmarksLocal(next);
  }
  try {
    await api.call('bookmarks.reorder', { folderId, ids });
    return true;
  } catch (e) {
    toastError(t('toast.callFailed', { message: errorMessage(e) }));
    return false;
  }
}

export async function exportBookmarks(): Promise<void> {
  try {
    const res = await api.call<{ path: string | null }>('bookmarks.export', {});
    if (res && res.path) toastSuccess(t('toast.exported', { path: res.path }));
    else toastInfo(t('toast.exportCancel'));
  } catch (e) {
    toastError(t('toast.callFailed', { message: errorMessage(e) }));
  }
}

export async function importBookmarks(): Promise<void> {
  try {
    const res = await api.call<{ added: number; foldersAdded: number }>('bookmarks.import', {});
    const added = res?.added ?? 0;
    const foldersAdded = res?.foldersAdded ?? 0;
    if (added > 0 || foldersAdded > 0) toastSuccess(t('toast.imported', { added, folders: foldersAdded }));
    else toastInfo(t('toast.importNone'));
  } catch (e) {
    toastError(t('toast.callFailed', { message: errorMessage(e) }));
  }
}

// ---------- Tải xuống: trạng thái dùng chung ----------
export function downloadsWithActivity(): number {
  return store.state.downloads.filter((d) => d.state === 'progress' || d.state === 'paused').length;
}
export function isDownloadActive(d: Pick<DownloadItem, 'state'>): boolean {
  return d.state === 'progress' || d.state === 'paused';
}

// ---------- Tiện ích ----------
export function copyText(text: string): void {
  const done = () => toastSuccess(t('toast.copied'));
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      navigator.clipboard.writeText(text).then(done).catch(() => legacyCopy(text, done));
      return;
    }
  } catch {
    /* fallback bên dưới */
  }
  legacyCopy(text, done);
}
function legacyCopy(text: string, done: () => void): void {
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.left = '-9999px';
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
    done();
  } catch {
    /* không thể sao chép */
  }
}

export interface PageRef { page: string; section: string }
export function currentPageRef(): PageRef {
  const tab = store.activeTab();
  if (!tab || !tab.internal) return { page: '', section: '' };
  return parseInternal(tab.url);
}

export { isInternalUrl };
