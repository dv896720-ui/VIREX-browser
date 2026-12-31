// Hộp thoại nghiệp vụ dùng chung: thêm/sửa dấu trang, thư mục, nhóm thẻ.
import type { Bookmark, BookmarkFolder, TabGroup } from '../types';
import { formDialog } from './dialogs';
import { t } from '../i18n';
import { store } from '../state';
import { addBookmark, updateBookmark, addFolder, renameFolder, createGroup, updateGroup, setTabGroup, tabTitle } from '../actions';
import { toastError, toastSuccess } from './toast';
import { isNavigableUrl, normalizeHex } from '../util';

export async function bookmarkFormDialog(opts: { bookmark?: Bookmark; defaultFolderId?: string | null; defaultUrl?: string; defaultTitle?: string } = {}): Promise<void> {
  const bm = opts.bookmark;
  const folders = store.state.folders;
  const folderOptions = [{ value: '', label: t('dlg.form.folderRoot') }, ...folders.map((f) => ({ value: f.id, label: f.name }))];
  const initialFolder = bm?.folderId ?? opts.defaultFolderId ?? '';
  const res = await formDialog({
    title: bm ? t('dlg.form.editBookmark') : t('dlg.form.addBookmark'),
    icon: bm ? 'edit' : 'bookmark',
    fields: [
      { name: 'title', label: t('dlg.form.bookmarkTitle'), value: bm?.title ?? opts.defaultTitle ?? '', required: true, maxLength: 200 },
      { name: 'url', label: t('dlg.form.bookmarkUrl'), type: 'url', value: bm?.url ?? opts.defaultUrl ?? '', required: true, placeholder: 'https://', maxLength: 2048 },
      { name: 'folderId', label: t('dlg.form.folder'), type: 'select', value: initialFolder, options: folderOptions },
    ],
    validate: (v) => (isNavigableUrl(v.url) ? null : t('dlg.form.invalidUrl')),
    submitLabel: bm ? t('common.save') : t('common.add'),
  });
  if (!res) return;
  const folderId = res.folderId && folders.some((f) => f.id === res.folderId) ? res.folderId : null;
  if (bm) {
    await updateBookmark(bm.id, { title: res.title, url: res.url, folderId }, t('toast.bookmarkUpdated'));
  } else {
    const added = await addBookmark({ title: res.title, url: res.url, folderId });
    if (!added) toastError(t('toast.error'));
  }
}

export async function folderFormDialog(folder?: BookmarkFolder): Promise<void> {
  const res = await formDialog({
    title: folder ? t('dlg.form.renameFolder') : t('dlg.form.addFolder'),
    icon: 'folder-plus',
    fields: [{ name: 'name', label: t('dlg.form.folderName'), value: folder?.name ?? '', required: true, maxLength: 80 }],
    submitLabel: folder ? t('common.save') : t('common.add'),
  });
  if (!res) return;
  if (folder) {
    const f = await renameFolder(folder.id, res.name);
    if (f) toastSuccess(t('toast.folderRenamed'));
  } else {
    const f = await addFolder(res.name);
    if (f) toastSuccess(t('toast.folderCreated'));
  }
}

export async function tabGroupFormDialog(opts: { group?: TabGroup; tabId?: string } = {}): Promise<void> {
  const g = opts.group;
  const palette = [store.state.settings.accent, '#3366CC', '#0F8B8D', '#2E7D4F', '#B7791F', '#C2456B', '#6B4FD8', '#5A6577'];
  const res = await formDialog({
    title: g ? t('dlg.form.editGroup') : t('dlg.form.newGroup'),
    icon: 'grid',
    fields: [
      { name: 'name', label: t('dlg.form.groupName'), value: g?.name ?? '', required: true, maxLength: 40 },
      { name: 'color', label: t('dlg.form.groupColor'), type: 'color', value: g?.color ?? palette[0], hint: palette.slice(0, 5).join('  ') },
    ],
    submitLabel: g ? t('common.save') : t('common.add'),
  });
  if (!res) return;
  const color = normalizeHex(res.color) ?? normalizeHex(palette[0]) ?? '#3366CC';
  if (g) {
    const updated = await updateGroup(g.id, { name: res.name, color });
    if (updated) toastSuccess(t('toast.groupSaved'));
  } else {
    const created = await createGroup(res.name, color);
    if (created) {
      if (opts.tabId) await setTabGroup(opts.tabId, created.id);
      toastSuccess(t('toast.groupSaved'));
    }
  }
}

/** Tiện ích: mở hộp thoại sửa dấu trang cho một bookmark (dùng ở thanh dấu trang, trang quản lý). */
export function editBookmarkDialog(b: Bookmark): Promise<void> {
  return bookmarkFormDialog({ bookmark: b });
}

/** Thêm dấu trang cho tab đang hoạt động (dùng ở thanh dấu trang, cài đặt). */
export function addCurrentPageDialog(): Promise<void> {
  const tab = store.activeTab();
  return bookmarkFormDialog({
    defaultUrl: tab?.url ?? 'https://',
    defaultTitle: tab ? tabTitle(tab) : '',
    defaultFolderId: null,
  });
}
