// Trang Lịch sử (virex://history)
import type { HistoryEntry } from '../types';
import { h, clear } from '../dom';
import { icon } from '../icons';
import { t } from '../i18n';
import { store } from '../state';
import { callApi, copyText, openUrl } from '../actions';
import { openMenu } from '../overlays/menu';
import { confirmDialog } from '../overlays/dialogs';
import { toastSuccess } from '../overlays/toast';
import { dayGroup, formatDateShort, prettyUrl, type DayGroup } from '../util';

let histSearch = '';

export function renderHistoryPage(root: HTMLElement): void {
  clear(root);
  const inner = h('div', { class: 'page-inner' });

  const clearBtn = h('button', { class: 'btn', attrs: { type: 'button' } }, icon('trash', 15), t('hist.clearMenu'), icon('chevron-down', 13));
  clearBtn.addEventListener('click', () => {
    const clearRange = async (range: 'hour' | 'day' | 'week' | 'all') => {
      if (range === 'all') {
        const ok = await confirmDialog({
          title: t('hist.confirmClearAll'),
          message: t('hist.confirmClearAllDesc'),
          danger: true,
          confirmLabel: t('common.delete'),
        });
        if (!ok) return;
      }
      const res = await callApi('history.clear', { range });
      if (res !== null) toastSuccess(t('toast.historyCleared'));
    };
    openMenu({
      anchor: clearBtn,
      align: 'bottom-end',
      items: [
        { label: t('hist.clearHour'), icon: 'clock', onSelect: () => { void clearRange('hour'); } },
        { label: t('hist.clearDay'), icon: 'clock', onSelect: () => { void clearRange('day'); } },
        { label: t('hist.clearWeek'), icon: 'clock', onSelect: () => { void clearRange('week'); } },
        { type: 'separator' },
        { label: t('hist.clearAll'), icon: 'trash', danger: true, onSelect: () => { void clearRange('all'); } },
      ],
    });
  });

  inner.appendChild(h('div', { class: 'page-head' },
    h('div', null,
      h('h1', { class: 'page-title', text: t('page.history') }),
      h('p', { class: 'page-sub', text: t('hist.count', { n: store.state.history.length }) }),
    ),
    h('div', { class: 'page-actions' }, clearBtn),
  ));

  const searchInput = h('input', {
    class: 'input',
    attrs: { type: 'text', placeholder: t('hist.searchPlaceholder'), value: histSearch, autocomplete: 'off', spellcheck: 'false' },
  });
  const listWrap = h('div');
  searchInput.addEventListener('input', () => {
    histSearch = searchInput.value;
    renderList();
  });
  inner.appendChild(h('div', { class: 'page-search-row' },
    h('div', { class: 'search-box' }, icon('search', 15), searchInput),
  ));
  inner.appendChild(listWrap);
  root.appendChild(inner);

  function renderList(): void {
    clear(listWrap);
    const q = histSearch.trim().toLowerCase();
    const filtered = store.state.history.filter((e) => {
      if (!q) return true;
      return e.title.toLowerCase().includes(q) || e.url.toLowerCase().includes(q);
    });
    if (filtered.length === 0) {
      listWrap.appendChild(h('div', { class: 'empty-state' },
        icon('clock', 28),
        h('h3', { text: q ? t('hist.noResults', { q: histSearch }) : t('hist.emptyTitle') }),
        h('p', { text: q ? '' : t('hist.emptyDesc') }),
      ));
      return;
    }

    const groups: Record<DayGroup, HistoryEntry[]> = { today: [], yesterday: [], week: [], older: [] };
    filtered.forEach((item) => groups[dayGroup(item.visitedAt)].push(item));

    (['today', 'yesterday', 'week', 'older'] as DayGroup[]).forEach((g) => {
      const items = groups[g];
      if (items.length === 0) return;
      const sec = h('section', { class: 'hist-group' },
        h('h2', { class: 'hist-group-title', text: t('day.' + g) }),
      );
      const card = h('div', { class: 'list-card' });
      items.forEach((item) => {
        card.appendChild(h('div', { class: 'list-row' },
          icon('globe', 15),
          h('div', {
            class: 'row-main',
            on: { click: () => { void openUrl(item.url); } },
          },
            h('span', { class: 'row-title', text: item.title || item.url }),
            h('span', { class: 'row-sub', text: prettyUrl(item.url) }),
          ),
          h('span', { class: 'row-meta', text: formatDateShort(item.visitedAt, store.state.settings.language) }),
          h('div', { class: 'row-actions' },
            h('button', {
              class: 'icon-btn sm',
              attrs: { type: 'button', title: t('hist.openNewTab') },
              on: { click: () => { void openUrl(item.url, { newTab: true }); } },
            }, icon('external-link', 14)),
            h('button', {
              class: 'icon-btn sm',
              attrs: { type: 'button', title: t('hist.copyUrl') },
              on: { click: () => copyText(item.url) },
            }, icon('copy', 14)),
            h('button', {
              class: 'icon-btn sm',
              attrs: { type: 'button', title: t('hist.delete') },
              on: {
                click: () => {
                  void callApi('history.remove', { id: item.id }).then((r) => {
                    if (r !== null) toastSuccess(t('toast.historyRemoved'));
                  });
                },
              },
            }, icon('trash', 14)),
          ),
        ));
      });
      sec.appendChild(card);
      listWrap.appendChild(sec);
    });
  }

  renderList();
}
