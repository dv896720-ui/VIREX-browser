// Menu ngữ cảnh dùng chung cho tab ngang và sidebar dọc.
import type { TabInfo } from '../types';
import { store } from '../state';
import { t } from '../i18n';
import { openMenu, type MenuItem } from './../overlays/menu';
import { tabGroupFormDialog } from '../overlays/entityDialogs';
import { activateTab, duplicateTab, newTab, reload, removeGroup, reopenTab, setTabGroup, setTabPinned } from '../actions';
import { requestCloseTab } from './tabMotion';

export function openTabContextMenu(tab: TabInfo, x: number, y: number): void {
  const tabs = store.state.tabs;
  const idx = tabs.findIndex((item) => item.id === tab.id);
  const others = tabs.filter((item) => item.id !== tab.id);
  const rightTabs = idx >= 0 ? tabs.slice(idx + 1) : [];

  const groupItems: MenuItem[] = [
    {
      label: t('tab.noGroup'),
      icon: 'x',
      checked: !tab.group,
      onSelect: () => { void setTabGroup(tab.id, null); },
    },
  ];
  if (store.state.groups.length > 0) {
    groupItems.push({ type: 'separator' });
    for (const g of store.state.groups) {
      groupItems.push({
        label: g.name,
        icon: 'grid',
        checked: tab.group === g.id,
        onSelect: () => { void setTabGroup(tab.id, g.id); },
      });
    }
  }
  groupItems.push(
    { type: 'separator' },
    {
      label: t('tab.groupNew'),
      icon: 'plus',
      onSelect: () => { void tabGroupFormDialog({ tabId: tab.id }); },
    },
  );
  if (store.state.groups.length > 0) {
    groupItems.push({ type: 'separator' });
    groupItems.push({
      label: t('tab.manageGroups'),
      icon: 'grid',
      submenu: store.state.groups.map((g) => ({
        label: g.name,
        icon: 'grid',
        submenu: [
          {
            label: t('tab.groupEdit'),
            icon: 'edit',
            onSelect: () => { void tabGroupFormDialog({ group: g }); },
          },
          {
            label: t('tab.groupRemove'),
            icon: 'trash',
            danger: true,
            onSelect: () => { void removeGroup(g.id); },
          },
        ],
      })),
    });
  }
  if (tab.group) {
    const curG = store.groupById(tab.group);
    if (curG) {
      groupItems.push(
        { type: 'separator' },
        {
          label: t('tab.groupEdit'),
          icon: 'edit',
          onSelect: () => { void tabGroupFormDialog({ group: curG }); },
        },
        {
          label: t('tab.groupRemove'),
          icon: 'trash',
          danger: true,
          onSelect: () => { void removeGroup(curG.id); },
        },
      );
    }
  }

  const items: MenuItem[] = [
    { label: t('tab.new'), icon: 'plus', shortcut: 'Ctrl+T', onSelect: () => { void newTab(); } },
    { label: t('tab.reload'), icon: 'rotate-cw', shortcut: 'Ctrl+R', onSelect: () => { void activateTab(tab.id).then(() => reload()); } },
    { label: t('tab.duplicate'), icon: 'copy', onSelect: () => { void duplicateTab(tab.id); } },
    { label: tab.pinned ? t('tab.unpin') : t('tab.pin'), icon: 'pin', onSelect: () => { void setTabPinned(tab.id, !tab.pinned); } },
    { label: t('tab.groupWith'), icon: 'grid', submenu: groupItems },
    { type: 'separator' },
    {
      label: 'Khôi phục thẻ vừa đóng',
      icon: 'rotate-ccw',
      shortcut: 'Ctrl+Shift+T',
      disabled: store.state.closedCount <= 0,
      onSelect: () => { void reopenTab(); },
    },
    { type: 'separator' },
    {
      label: t('tab.closeOthers'),
      disabled: others.length === 0,
      onSelect: () => { others.forEach((o) => { void requestCloseTab(o.id); }); },
    },
    {
      label: t('tab.closeRight'),
      disabled: rightTabs.length === 0,
      onSelect: () => { rightTabs.forEach((o) => { void requestCloseTab(o.id); }); },
    },
    {
      label: t('tab.close'),
      icon: 'x',
      shortcut: 'Ctrl+W',
      danger: true,
      onSelect: () => { void requestCloseTab(tab.id); },
    },
  ];

  openMenu({ items, x, y, minWidth: 230, ariaLabel: t('tab.menu') });
}
