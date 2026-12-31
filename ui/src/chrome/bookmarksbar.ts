// Thanh dấu trang (32px) — hiển thị dấu trang gốc + thư mục (bấm để xổ menu).
import { h, clear } from '../dom';
import { icon } from '../icons';
import { t } from '../i18n';
import { store } from '../state';
import { copyText, openUrl, removeBookmark, removeFolder } from '../actions';
import { openMenu, type MenuItem } from '../overlays/menu';
import { addCurrentPageDialog, editBookmarkDialog, folderFormDialog } from '../overlays/entityDialogs';
import { toastSuccess } from '../overlays/toast';

export function createBookmarksBar(): { el: HTMLElement; render: () => void } {
  const el = h('div', { class: 'bookmarks-bar' });

  function render(): void {
    const s = store.state.settings;
    el.hidden = !s.bookmarksBar;
    if (!s.bookmarksBar) return;
    clear(el);

    const folders = store.state.folders;
    const rootBookmarks = store.state.bookmarks.filter((b) => !b.folderId);

    folders.forEach((f) => {
      const children = store.state.bookmarks.filter((b) => b.folderId === f.id);
      const btn = h('button', {
        class: 'bmb-item',
        attrs: { type: 'button', title: t('bmb.folderItems', { n: children.length }) },
      }, icon('folder', 13), h('span', { class: 'bmb-label', text: f.name }), icon('chevron-down', 11));
      btn.addEventListener('click', () => {
        const items: MenuItem[] = children.length > 0
          ? children.map((b) => ({
              label: b.title || b.url,
              icon: 'globe',
              onSelect: () => { void openUrl(b.url); },
            }))
          : [{ label: t('bmb.folderEmpty'), disabled: true }];
        if (children.length > 0) {
          items.push({ type: 'separator' });
          items.push({
            label: t('bmb.openAll'),
            icon: 'external-link',
            onSelect: () => { children.forEach((b) => { void openUrl(b.url, { newTab: true, background: true }); }); },
          });
        }
        openMenu({ items, anchor: btn, align: 'bottom-start', minWidth: 210 });
      });
      btn.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        openMenu({
          x: e.clientX,
          y: e.clientY,
          items: [
            { label: t('bmb.renameFolder'), icon: 'edit', onSelect: () => { void folderFormDialog(f); } },
            {
              label: t('bmb.deleteFolder'),
              icon: 'trash',
              danger: true,
              onSelect: () => {
                void removeFolder(f.id).then((ok) => { if (ok) toastSuccess(t('toast.folderDeleted')); });
              },
            },
          ],
        });
      });
      el.appendChild(btn);
    });

    rootBookmarks.forEach((b) => {
      const btn = h('button', {
        class: 'bmb-item',
        attrs: { type: 'button', title: b.url },
      }, icon('globe', 13), h('span', { class: 'bmb-label', text: b.title || b.url }));
      btn.addEventListener('click', () => { void openUrl(b.url); });
      btn.addEventListener('auxclick', (e) => {
        if (e.button === 1) {
          e.preventDefault();
          void openUrl(b.url, { newTab: true });
        }
      });
      btn.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        openMenu({
          x: e.clientX,
          y: e.clientY,
          items: [
            { label: t('bmb.openNewTab'), icon: 'external-link', onSelect: () => { void openUrl(b.url, { newTab: true }); } },
            { label: t('bmb.copyUrl'), icon: 'copy', onSelect: () => copyText(b.url) },
            { label: t('bmb.edit'), icon: 'edit', onSelect: () => { void editBookmarkDialog(b); } },
            { type: 'separator' },
            {
              label: t('bmb.delete'),
              icon: 'trash',
              danger: true,
              onSelect: () => {
                void removeBookmark(b.id).then((ok) => { if (ok) toastSuccess(t('toast.bookmarkDeleted')); });
              },
            },
          ],
        });
      });
      el.appendChild(btn);
    });

    if (folders.length === 0 && rootBookmarks.length === 0) {
      el.appendChild(h('span', { class: 'bmb-empty', text: t('bmb.empty') }));
    }

    const addBtn = h('button', {
      class: 'icon-btn sm',
      attrs: { type: 'button', title: t('bmb.addCurrent'), 'aria-label': t('bmb.addCurrent') },
      style: { marginLeft: 'auto' },
      on: { click: () => { void addCurrentPageDialog(); } },
    }, icon('plus', 13));
    el.appendChild(addBtn);
  }

  return { el, render };
}
