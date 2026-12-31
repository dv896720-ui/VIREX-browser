// Menu ứng dụng (⋮) — chỉ chứa các mục hoạt động thật.
import { store } from '../state';
import { t } from '../i18n';
import { openMenu, zoomControlRow, type MenuItem } from '../overlays/menu';
import { callApi, newTab, openInternal, settingsSet, zoomBy, zoomReset } from '../actions';

export function openAppMenu(anchor?: HTMLElement): void {
  const s = store.state.settings;
  const tab = store.activeTab();
  const zoomPct = Math.round(((tab?.zoom ?? 1) * 100));

  const items: MenuItem[] = [
    { type: 'header', label: t('menu.group.browser') },
    { label: t('menu.newTab'), icon: 'plus', shortcut: 'Ctrl+T', onSelect: () => { void newTab(); } },
    { label: t('menu.bookmarks'), icon: 'bookmark', onSelect: () => { void openInternal('bookmarks'); } },
    { label: t('menu.history'), icon: 'clock', shortcut: 'Ctrl+H', onSelect: () => { void openInternal('history'); } },
    { label: t('menu.downloads'), icon: 'download', shortcut: 'Ctrl+J', onSelect: () => { void openInternal('downloads'); } },
    { type: 'separator' },
    { type: 'header', label: t('menu.group.view') },
    {
      label: s.sidebarVisible ? t('menu.hideSidebar') : t('menu.showSidebar'),
      icon: 'panel-left',
      onSelect: () => { void settingsSet({ sidebarVisible: !s.sidebarVisible }); },
    },
    {
      label: s.bookmarksBar ? t('menu.hideBookmarksBar') : t('menu.showBookmarksBar'),
      icon: 'layout',
      onSelect: () => { void settingsSet({ bookmarksBar: !s.bookmarksBar }); },
    },
    {
      type: 'custom',
      custom: zoomControlRow(
        zoomPct,
        () => { void zoomBy(-0.1); },
        () => { void zoomBy(0.1); },
        () => { void zoomReset(); },
        t('menu.zoomReset'),
      ),
    },
    { type: 'separator' },
    { label: t('menu.print'), icon: 'printer', shortcut: 'Ctrl+P', disabled: !tab || tab.internal, onSelect: () => { void callApi('page.print', {}); } },
    { label: t('menu.devtools'), icon: 'code', shortcut: 'F12', disabled: !tab || tab.internal, onSelect: () => { void callApi('page.inspect', {}); } },
    { label: t('menu.settings'), icon: 'sliders', onSelect: () => { void openInternal('settings', 'overview'); } },
    { type: 'separator' },
    { label: t('menu.about'), icon: 'info', onSelect: () => { void openInternal('about'); } },
    { label: t('menu.exit'), icon: 'power', danger: true, onSelect: () => { void callApi('window.close', {}); } },
  ];

  openMenu({
    items,
    anchor,
    x: anchor ? undefined : window.innerWidth - 260,
    y: anchor ? undefined : 84,
    align: 'bottom-end',
    minWidth: 248,
    ariaLabel: t('tb.menu'),
  });
}
