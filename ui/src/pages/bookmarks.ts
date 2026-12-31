// Trang quản lý Dấu trang (virex://bookmarks)
import { h, clear } from '../dom';
import { icon } from '../icons';
import { t } from '../i18n';
import { store } from '../state';
import {
  copyText, exportBookmarks, importBookmarks, openUrl, removeBookmark, removeFolder, reorderBookmarks,
} from '../actions';
import { bookmarkFormDialog, editBookmarkDialog, folderFormDialog } from '../overlays/entityDialogs';
import { confirmDialog } from '../overlays/dialogs';
import { toastSuccess } from '../overlays/toast';
import { prettyUrl } from '../util';

let selectedFolder: string | 'ALL' | null = 'ALL';
let searchText = '';

export function renderBookmarksPage(root: HTMLElement): void {
  clear(root);
  const inner = h('div', { class: 'page-inner' });

  const head = h('div', { class: 'page-head' },
    h('div', null,
      h('h1', { class: 'page-title', text: t('page.bookmarks') }),
      h('p', { class: 'page-sub', text: t('set.bm.count', { n: store.state.bookmarks.length, m: store.state.folders.length }) }),
    ),
    h('div', { class: 'page-actions' },
      h('button', { class: 'btn', attrs: { type: 'button' }, on: { click: () => { void folderFormDialog(); } } }, icon('folder-plus', 15), t('bmk.newFolder')),
      h('button', { class: 'btn', attrs: { type: 'button' }, on: { click: () => { void importBookmarks(); } } }, icon('upload', 15), t('bmk.import')),
      h('button', { class: 'btn', attrs: { type: 'button' }, on: { click: () => { void exportBookmarks(); } } }, icon('save', 15), t('bmk.export')),
      h('button', {
        class: 'btn btn-primary',
        attrs: { type: 'button' },
        on: { click: () => { void bookmarkFormDialog({ defaultFolderId: selectedFolder === 'ALL' ? null : selectedFolder }); } },
      }, icon('plus', 15), t('bmk.add')),
    ),
  );
  inner.appendChild(head);

  const searchInput = h('input', {
    class: 'input',
    attrs: { type: 'text', placeholder: t('bmk.searchPlaceholder'), value: searchText, autocomplete: 'off', spellcheck: 'false' },
  });
  searchInput.addEventListener('input', () => {
    searchText = searchInput.value;
    renderList();
  });
  inner.appendChild(h('div', { class: 'page-search-row' },
    h('div', { class: 'search-box' }, icon('search', 15), searchInput),
  ));

  const layout = h('div', { class: 'bmk-layout' });
  const foldersPane = h('div', { class: 'bmk-folders' });
  const listPane = h('div');
  layout.append(foldersPane, listPane);
  inner.appendChild(layout);
  root.appendChild(inner);

  function renderFolders(): void {
    clear(foldersPane);
    const makeBtn = (label: string, key: string | 'ALL' | null, count: number, icoName: string) => {
      const btn = h('button', {
        class: 'bmk-folder-btn' + (selectedFolder === key ? ' is-active' : ''),
        attrs: { type: 'button' },
        on: {
          click: () => {
            selectedFolder = key;
            renderFolders();
            renderList();
          },
        },
      },
        icon(icoName, 14),
        h('span', { class: 'bmk-folder-name', text: label }),
        h('span', { class: 'bmk-folder-count', text: String(count) }),
      );
      return btn;
    };
    foldersPane.appendChild(makeBtn(t('bmk.all'), 'ALL', store.state.bookmarks.length, 'bookmark'));
    foldersPane.appendChild(makeBtn(t('dlg.form.folderRoot'), null, store.state.bookmarks.filter((b) => !b.folderId).length, 'compass'));
    store.state.folders.forEach((f) => {
      const count = store.state.bookmarks.filter((b) => b.folderId === f.id).length;
      const row = h('div', { style: { display: 'flex', alignItems: 'center', gap: '2px' } });
      const b = makeBtn(f.name, f.id, count, 'folder');
      b.style.flex = '1';
      row.appendChild(b);
      row.appendChild(h('button', {
        class: 'icon-btn sm',
        attrs: { type: 'button', title: t('bmk.renameFolder') },
        on: { click: () => { void folderFormDialog(f); } },
      }, icon('edit', 12)));
      row.appendChild(h('button', {
        class: 'icon-btn sm',
        attrs: { type: 'button', title: t('bmk.deleteFolder') },
        on: {
          click: async () => {
            const ok = await confirmDialog({
              title: t('bmk.folderDeleteConfirm'),
              message: t('bmk.folderDeleteConfirmDesc', { name: f.name }),
              danger: true,
              confirmLabel: t('common.delete'),
            });
            if (ok) {
              if (await removeFolder(f.id)) {
                if (selectedFolder === f.id) selectedFolder = 'ALL';
                toastSuccess(t('toast.folderDeleted'));
              }
            }
          },
        },
      }, icon('trash', 12)));
      foldersPane.appendChild(row);
    });
  }

  function renderList(): void {
    clear(listPane);
    const q = searchText.trim().toLowerCase();
    const filtered = store.state.bookmarks.filter((b) => {
      if (selectedFolder !== 'ALL' && (b.folderId ?? null) !== selectedFolder) return false;
      if (q && !b.title.toLowerCase().includes(q) && !b.url.toLowerCase().includes(q)) return false;
      return true;
    });

    if (filtered.length === 0) {
      listPane.appendChild(h('div', { class: 'empty-state' },
        icon('bookmark', 28),
        h('h3', { text: q ? t('bmk.emptySearch') : t('bmk.emptyTitle') }),
        h('p', { text: q ? '' : t('bmk.emptyDesc') }),
      ));
      return;
    }

    const canReorder = selectedFolder !== 'ALL' && !q;
    const card = h('div', { class: 'list-card' });
    filtered.forEach((b, idx) => {
      const folderName = b.folderId ? store.folderById(b.folderId)?.name : '';
      const row = h('div', { class: 'list-row' },
        icon('globe', 16),
        h('div', {
          class: 'row-main',
          on: { click: () => { void openUrl(b.url); } },
        },
          h('span', { class: 'row-title', text: b.title || b.url }),
          h('span', { class: 'row-sub', text: prettyUrl(b.url) }),
        ),
        folderName ? h('span', { class: 'badge', text: folderName }) : null,
        h('div', { class: 'row-actions' },
          canReorder ? h('button', {
            class: 'icon-btn sm',
            attrs: { type: 'button', title: t('bmk.moveUp'), disabled: idx === 0 },
            on: {
              click: () => {
                const ids = filtered.map((x) => x.id);
                [ids[idx - 1], ids[idx]] = [ids[idx], ids[idx - 1]];
                void reorderBookmarks(selectedFolder === 'ALL' ? null : selectedFolder, ids);
              },
            },
          }, icon('chevron-up', 14)) : null,
          canReorder ? h('button', {
            class: 'icon-btn sm',
            attrs: { type: 'button', title: t('bmk.moveDown'), disabled: idx === filtered.length - 1 },
            on: {
              click: () => {
                const ids = filtered.map((x) => x.id);
                [ids[idx], ids[idx + 1]] = [ids[idx + 1], ids[idx]];
                void reorderBookmarks(selectedFolder === 'ALL' ? null : selectedFolder, ids);
              },
            },
          }, icon('chevron-down', 14)) : null,
          h('button', {
            class: 'icon-btn sm',
            attrs: { type: 'button', title: t('bmb.openNewTab') },
            on: { click: () => { void openUrl(b.url, { newTab: true }); } },
          }, icon('external-link', 14)),
          h('button', {
            class: 'icon-btn sm',
            attrs: { type: 'button', title: t('common.copy') },
            on: { click: () => copyText(b.url) },
          }, icon('copy', 14)),
          h('button', {
            class: 'icon-btn sm',
            attrs: { type: 'button', title: t('common.edit') },
            on: { click: () => { void editBookmarkDialog(b); } },
          }, icon('edit', 14)),
          h('button', {
            class: 'icon-btn sm',
            attrs: { type: 'button', title: t('common.delete') },
            on: {
              click: async () => {
                const ok = await confirmDialog({
                  title: t('bmk.deleteConfirm'),
                  message: t('bmk.deleteConfirmDesc', { title: b.title }),
                  danger: true,
                  confirmLabel: t('common.delete'),
                });
                if (ok && await removeBookmark(b.id)) toastSuccess(t('toast.bookmarkDeleted'));
              },
            },
          }, icon('trash', 14)),
        ),
      );
      card.appendChild(row);
    });
    listPane.appendChild(card);
    listPane.appendChild(h('p', {
      style: { marginTop: '10px', fontSize: '12px', color: 'var(--text-3)' },
      text: t('bmk.footer', { shown: filtered.length, total: store.state.bookmarks.length }),
    }));
  }

  renderFolders();
  renderList();
}
