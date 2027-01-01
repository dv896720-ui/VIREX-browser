// Thanh bên dọc bên trái: logo, thu gọn/mở rộng, tab ghim, nhóm tab màu, kéo thả sắp xếp, kéo đổi độ rộng.
import type { TabInfo } from '../types';
import { h, clear } from '../dom';
import { brandLogo, brandMark, icon } from '../icons';
import { t } from '../i18n';
import { store } from '../state';
import { activateTab, callApi, closeTab, moveTab, newTab, openInternal, settingsSet } from '../actions';
import { internalIcon, internalPageOf, tabTitle } from '../titles';
import { clamp, safeFavicon } from '../util';
import { SIDEBAR_MAX_W, SIDEBAR_MIN_W } from '../defaults';
import { openTabContextMenu } from './tabMenu';

let dragSideId: string | null = null;

function fav(tab: TabInfo): HTMLElement {
  const wrap = h('span', { class: 'tab-fav' });
  if (tab.loading && !tab.internal) {
    wrap.appendChild(h('span', { class: 'spinner' }));
    return wrap;
  }
  if (tab.internal) {
    wrap.appendChild(internalIcon(internalPageOf(tab), 15));
    return wrap;
  }
  const f = safeFavicon(tab.favicon);
  if (f) {
    const img = h('img', { attrs: { src: f, alt: '', referrerpolicy: 'no-referrer' } });
    img.addEventListener('error', () => {
      clear(wrap);
      wrap.appendChild(icon('globe', 14));
    });
    wrap.appendChild(img);
  } else {
    wrap.appendChild(icon('globe', 14));
  }
  return wrap;
}

export function createSidebar(): { el: HTMLElement; render: () => void } {
  const brand = h('div', { class: 'sidebar-brand' });
  brand.addEventListener('mousedown', (e) => {
    if (e.button === 0) void callApi('window.dragStart', { edge: 'caption' });
  });
  brand.addEventListener('dblclick', () => { void callApi('window.toggleMaximize', {}); });

  const toggleBtn = h('button', {
    class: 'icon-btn sm',
    attrs: { type: 'button' },
    on: {
      click: () => {
        void settingsSet({ sidebarCollapsed: !store.state.settings.sidebarCollapsed });
      },
    },
  });

  const head = h('div', { class: 'sidebar-head' }, brand, toggleBtn);
  const newTabBtn = h('button', {
    class: 'sidebar-newtab',
    attrs: { type: 'button' },
    on: { click: () => { void newTab(); } },
  });
  const list = h('div', { class: 'sidebar-list' });
  const foot = h('div', { class: 'sidebar-foot' });
  const resizer = h('div', { class: 'sidebar-resizer', attrs: { title: t('side.resize') } });

  let resizing = false;
  resizer.addEventListener('mousedown', (e) => {
    if (e.button !== 0 || store.state.settings.sidebarCollapsed) return;
    e.preventDefault();
    resizing = true;
    const onMove = (ev: MouseEvent) => {
      if (!resizing) return;
      const w = clamp(Math.round(ev.clientX), SIDEBAR_MIN_W, SIDEBAR_MAX_W);
      document.documentElement.style.setProperty('--side-w', w + 'px');
    };
    const onUp = (ev: MouseEvent) => {
      if (!resizing) return;
      resizing = false;
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      const w = clamp(Math.round(ev.clientX), SIDEBAR_MIN_W, SIDEBAR_MAX_W);
      void settingsSet({ sidebarWidth: w });
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  });

  const el = h('aside', { class: 'sidebar' }, head, newTabBtn, list, foot, resizer);

  function makeTabRow(tab: TabInfo, index: number): HTMLElement {
    const row = h('div', {
      class: 'side-tab' + (tab.id === store.state.activeTabId ? ' is-active' : '') + (tab.pinned ? ' is-pinned' : ''),
      attrs: { title: tabTitle(tab), draggable: 'true' },
    });
    row.appendChild(fav(tab));
    if (!tab.pinned) {
      row.appendChild(h('span', { class: 'tab-title', text: tabTitle(tab) }));
      row.appendChild(h('button', {
        class: 'tab-close',
        attrs: { type: 'button', title: t('tab.close'), 'aria-label': t('tab.close') },
        on: { click: (e) => { e.stopPropagation(); void closeTab(tab.id); } },
      }, icon('x', 12)));
    }
    row.addEventListener('click', () => { void activateTab(tab.id); });
    row.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      e.stopPropagation();
      openTabContextMenu(tab, e.clientX, e.clientY);
    });
    row.addEventListener('dragstart', () => { dragSideId = tab.id; });
    row.addEventListener('dragover', (e) => {
      e.preventDefault();
      if (dragSideId && dragSideId !== tab.id) row.classList.add('drag-over');
    });
    row.addEventListener('dragleave', () => row.classList.remove('drag-over'));
    row.addEventListener('drop', (e) => {
      e.preventDefault();
      row.classList.remove('drag-over');
      if (dragSideId && dragSideId !== tab.id) void moveTab(dragSideId, index);
      dragSideId = null;
    });
    row.addEventListener('dragend', () => { dragSideId = null; });
    return row;
  }

  function render(): void {
    const s = store.state.settings;
    el.classList.toggle('is-hidden', !s.sidebarVisible);
    el.classList.toggle('is-collapsed', s.sidebarCollapsed);

    clear(brand);
    brand.appendChild(s.sidebarCollapsed ? brandMark(22) : brandLogo(22));
    clear(toggleBtn);
    toggleBtn.title = s.sidebarCollapsed ? t('side.expand') : t('side.collapse');
    toggleBtn.appendChild(icon(s.sidebarCollapsed ? 'panel-left-open' : 'panel-left-close', 16));

    clear(newTabBtn);
    newTabBtn.title = t('tab.new');
    newTabBtn.append(icon('plus', 15), h('span', { text: t('tab.new') }));

    clear(list);
    const tabs = store.state.tabs;
    const pinned = tabs.map((tab, i) => ({ tab, i })).filter((x) => x.tab.pinned);
    const normal = tabs.map((tab, i) => ({ tab, i })).filter((x) => !x.tab.pinned);

    if (pinned.length > 0) {
      const grid = h('div', { class: 'side-pinned-grid' });
      pinned.forEach(({ tab, i }) => grid.appendChild(makeTabRow(tab, i)));
      list.appendChild(grid);
    }

    const renderedGroups = new Set<string>();
    normal.forEach(({ tab, i }) => {
      if (tab.group && !renderedGroups.has(tab.group)) {
        renderedGroups.add(tab.group);
        const grp = store.groupById(tab.group);
        if (grp) {
          list.appendChild(h('div', { class: 'sidebar-group-label' },
            h('span', { class: 'sidebar-group-dot', style: { background: grp.color } }),
            h('span', { text: grp.name }),
          ));
        }
      }
      list.appendChild(makeTabRow(tab, i));
    });

    clear(foot);
    const bmBtn = h('button', {
      class: 'icon-btn sm',
      attrs: { type: 'button', title: t('page.bookmarks'), 'aria-label': t('page.bookmarks') },
      on: { click: () => { void openInternal('bookmarks'); } },
    }, icon('bookmark', 15));
    const histBtn = h('button', {
      class: 'icon-btn sm',
      attrs: { type: 'button', title: t('page.history'), 'aria-label': t('page.history') },
      on: { click: () => { void openInternal('history'); } },
    }, icon('clock', 15));
    const dlBtn = h('button', {
      class: 'icon-btn sm',
      attrs: { type: 'button', title: t('page.downloads'), 'aria-label': t('page.downloads') },
      on: { click: () => { void openInternal('downloads'); } },
    }, icon('download', 15));
    const setBtn = h('button', {
      class: 'icon-btn sm',
      attrs: { type: 'button', title: t('page.settings'), 'aria-label': t('page.settings') },
      on: { click: () => { void openInternal('settings', 'overview'); } },
    }, icon('sliders', 15));
    foot.append(bmBtn, histBtn, dlBtn, setBtn);
  }

  return { el, render };
}
