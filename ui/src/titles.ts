// Tiêu đề + biểu tượng hiển thị cho thẻ và trang nội bộ.
import type { TabInfo } from './types';
import { hostOf, parseInternal } from './util';
import { t } from './i18n';
import { brandMark, icon } from './icons';

export function internalTitle(url: string): string {
  const { page, section } = parseInternal(url);
  switch (page) {
    case 'newtab': return t('page.newtab');
    case 'settings':
      return section && section !== 'overview' ? `${t('page.settings')} — ${t('set.nav.' + section)}` : t('page.settings');
    case 'bookmarks': return t('page.bookmarks');
    case 'history': return t('page.history');
    case 'downloads': return t('page.downloads');
    case 'about': return t('page.about');
    default: return t('page.unknown');
  }
}

export function tabTitle(tab: TabInfo): string {
  if (tab.internal) return internalTitle(tab.url);
  const title = (tab.title || '').trim();
  if (title) return title;
  return hostOf(tab.url) || tab.url || t('tab.untitled');
}

export function internalIcon(page: string, size = 16): HTMLElement {
  switch (page) {
    case 'newtab': return brandMark(size);
    case 'settings': return icon('sliders', size);
    case 'bookmarks': return icon('bookmark', size);
    case 'history': return icon('clock', size);
    case 'downloads': return icon('download', size);
    case 'about': return icon('info', size);
    default: return icon('globe', size);
  }
}

/** Trang nội bộ tương ứng với tab (rỗng nếu là trang web). */
export function internalPageOf(tab: TabInfo | undefined): string {
  if (!tab || !tab.internal) return '';
  return parseInternal(tab.url).page;
}
