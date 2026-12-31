// Menu ngữ cảnh trang do Rust gửi qua sự kiện `pageContextMenu`.
// Chọn mục → pageContextMenu.select { menuId, itemId }; đóng mà không chọn → pageContextMenu.close { menuId }.
import type { ContextMenuItem } from '../types';
import { openMenu, type MenuItem } from './menu';
import { api } from '../api';
import { store } from '../state';
import { t } from '../i18n';
import { engineDisplayName } from '../util';

export interface PageContextPayload {
  menuId: string;
  x: number;
  y: number;
  items: ContextMenuItem[];
}

let activeMenuId: string | null = null;

function labelFor(it: ContextMenuItem): string {
  const engine = engineDisplayName(store.state.settings);
  if (it.labelKey) {
    const translated = t(it.labelKey, { text: '', engine });
    if (translated !== it.labelKey) return translated;
  }
  return it.label || t(it.labelKey || '') || '';
}

export function openPageContextMenu(payload: PageContextPayload): void {
  const menuId = String(payload.menuId ?? '');
  const items: MenuItem[] = (Array.isArray(payload.items) ? payload.items : []).map((it) => {
    if (it.type === 'separator') return { type: 'separator' as const };
    return {
      type: 'item' as const,
      id: it.id,
      label: labelFor(it),
      shortcut: it.shortcut,
      danger: !!it.danger,
      disabled: it.enabled === false,
      onSelect: () => {
        api.call('pageContextMenu.select', { menuId, itemId: it.id }).catch((e) => {
          console.error('[virex] pageContextMenu.select failed', e);
        });
      },
    };
  });
  if (!items.length) return;
  activeMenuId = menuId;
  const x = Number.isFinite(payload.x) ? payload.x : 0;
  const y = Number.isFinite(payload.y) ? payload.y : 0;
  openMenu({
    items,
    x,
    y,
    className: 'menu-context',
    minWidth: 232,
    ariaLabel: t('mock.pageMenu'),
    onClose: (reason) => {
      if (reason === 'select') return;
      if (activeMenuId === menuId) activeMenuId = null;
      api.call('pageContextMenu.close', { menuId }).catch((e) => {
        console.error('[virex] pageContextMenu.close failed', e);
      });
    },
  });
}
