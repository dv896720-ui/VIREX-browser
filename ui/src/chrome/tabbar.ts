// Thanh tab ngang (40px): hỗ trợ tab ghim, nhóm tab màu, kéo thả sắp xếp, nút điều khiển cửa sổ.
import type { TabInfo } from '../types';
import { h, clear } from '../dom';
import { icon } from '../icons';
import { t } from '../i18n';
import { store } from '../state';
import { activateTab, callApi, moveTab, newTab } from '../actions';
import { internalIcon, internalPageOf, tabTitle } from '../titles';
import { safeFavicon } from '../util';
import { openTabContextMenu } from './tabMenu';
import { requestCloseTab } from './tabMotion';

let dragTabId: string | null = null;

function tabFaviconEl(tab: TabInfo): HTMLElement {
  const wrap = h('span', { class: 'tab-fav' });
  if (tab.loading && !tab.internal) {
    wrap.appendChild(h('span', { class: 'spinner', attrs: { 'aria-label': t('tab.loading') } }));
    return wrap;
  }
  if (tab.internal) {
    wrap.appendChild(internalIcon(internalPageOf(tab), 15));
    return wrap;
  }
  const fav = safeFavicon(tab.favicon);
  if (fav) {
    const img = h('img', { attrs: { src: fav, alt: '', referrerpolicy: 'no-referrer' } });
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

export function createTabbar(): { el: HTMLElement; render: () => void } {
  const scroll = h('div', { class: 'tabbar-scroll', attrs: { role: 'tablist' } });
  const newBtn = h('button', {
    class: 'tab-new-btn',
    attrs: { type: 'button', title: t('tab.new') + ' (Ctrl+T)', 'aria-label': t('tab.new') },
    on: { click: () => { void newTab(); } },
  }, icon('plus', 16));

  let positionScheduled = false;
  function positionNewButton(): void {
    if (positionScheduled) return;
    positionScheduled = true;
    const active = scroll.querySelector('.tab-item.is-active') as HTMLElement | null;
    if (!active) {
      positionScheduled = false;
      return;
    }
    const overflowing = scroll.scrollWidth > scroll.clientWidth + 1;
    if (!overflowing) {
      newBtn.classList.remove('is-follow');
      newBtn.style.position = '';
      newBtn.style.left = '';
      newBtn.style.top = '';
      positionScheduled = false;
      return;
    }
    newBtn.classList.add('is-follow');
    const barRect = el.getBoundingClientRect();
    const activeRect = active.getBoundingClientRect();
    const plusW = newBtn.offsetWidth;
    const plusH = newBtn.offsetHeight;
    const controlsEl = el.querySelector('.win-controls') as HTMLElement | null;
    const controlsRect = controlsEl?.getBoundingClientRect();
    const limitRight = controlsRect ? controlsRect.left - plusW - 2 : barRect.right - plusW - 4;
    const maxActiveRight = Math.min(barRect.right - plusW - 4, limitRight);
    const minActiveRight = barRect.left + plusW + 4;
    const rightShift = Math.max(0, activeRect.right - maxActiveRight);
    const leftShift = Math.max(0, minActiveRight - activeRect.right);
const maxScroll = Math.max(0, scroll.scrollWidth - scroll.clientWidth);
    const firstTab = scroll.querySelector('.tab-item');
    const targetRaw = Math.max(0, Math.min(maxScroll, scroll.scrollLeft + rightShift - leftShift));
    const targetScroll = active === firstTab ? 0 : targetRaw;
    const shift = targetScroll - scroll.scrollLeft;
    if (Math.abs(shift) > 1) scroll.scrollLeft = targetScroll;
    const actualRight = activeRect.right - shift;
    const barWidth = barRect.right - barRect.left;
      const left = Math.max(2, Math.min(actualRight - barRect.left + 2, barWidth - plusW - 2));
    const top = activeRect.top - barRect.top + Math.max(0, (activeRect.height - plusH) / 2);
    newBtn.style.left = `${left}px`;
    newBtn.style.top = `${top}px`;
    positionScheduled = false;
  }

  const dragZone = h('div', { class: 'tabbar-drag' });
  dragZone.addEventListener('mousedown', (e) => {
    if (e.button !== 0) return;
    if (e.detail >= 2) {
      void callApi('window.toggleMaximize', {});
    } else {
      void callApi('window.dragStart', { edge: 'caption' });
    }
  });
  dragZone.addEventListener('dblclick', () => {
    void callApi('window.toggleMaximize', {});
  });

  const minBtn = h('button', {
    class: 'win-btn',
    attrs: { type: 'button', title: t('win.minimize'), 'aria-label': t('win.minimize') },
    on: { click: () => { void callApi('window.minimize', {}); } },
  }, icon('minus', 14));

  const maxBtn = h('button', {
    class: 'win-btn',
    attrs: { type: 'button', title: t('win.maximize'), 'aria-label': t('win.maximize') },
    on: { click: () => { void callApi('window.toggleMaximize', {}); } },
  }, icon('square', 12));

  const closeBtn = h('button', {
    class: 'win-btn is-close',
    attrs: { type: 'button', title: t('win.close'), 'aria-label': t('win.close') },
    on: { click: () => { void callApi('window.close', {}); } },
  }, icon('x', 15));

  const controls = h('div', { class: 'win-controls' }, minBtn, maxBtn, closeBtn);
  const el = h('div', { class: 'tabbar' }, scroll, newBtn, dragZone, controls);

  el.addEventListener('dblclick', (e) => {
    if (e.target === scroll || e.target === dragZone) void newTab();
  });

  let prevTabs = new Set<string>();
  let hasRendered = false;

  function render(): void {
    const { tabs, activeTabId, layout } = store.state;
    const prev = prevTabs;
    prevTabs = new Set(tabs.map((t) => t.id));
    clear(scroll);
    newBtn.title = t('tab.new') + ' (Ctrl+T)';
    minBtn.title = t('win.minimize');
    maxBtn.title = layout.maximized ? t('win.restore') : t('win.maximize');
    clear(maxBtn);
    maxBtn.appendChild(icon(layout.maximized ? 'copy' : 'square', 12));
    closeBtn.title = t('win.close');

    tabs.forEach((tab, index) => {
      const grp = store.groupById(tab.group);
      const item = h('div', {
        class: 'tab-item' + (tab.id === activeTabId ? ' is-active' : '') + (tab.pinned ? ' is-pinned' : ''),
        attrs: {
          role: 'tab',
          'aria-selected': tab.id === activeTabId ? 'true' : 'false',
          'data-tab-id': tab.id,
          title: tabTitle(tab),
          draggable: 'true',
        },
      });
      if (grp) {
        item.appendChild(h('span', { class: 'tab-group-bar', style: { background: grp.color } }));
      }
      item.appendChild(tabFaviconEl(tab));
      if (tab.audio && !tab.internal) {
        item.appendChild(h('span', { class: 'tab-audio-dot', attrs: { title: t('tab.audio') } }));
      }
      item.appendChild(h('span', { class: 'tab-title', text: tabTitle(tab) }));

      const closeTabBtn = h('button', {
        class: 'tab-close',
        attrs: { type: 'button', title: t('tab.close'), 'aria-label': t('tab.close') },
        on: {
          click: (e) => {
            e.stopPropagation();
            requestCloseTab(tab.id);
          },
        },
      }, icon('x', 12));
      item.appendChild(closeTabBtn);

      item.addEventListener('click', () => { void activateTab(tab.id); });
      item.addEventListener('auxclick', (e) => {
        if (e.button === 1) {
          e.preventDefault();
          requestCloseTab(tab.id);
        }
      });
      item.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        e.stopPropagation();
        openTabContextMenu(tab, e.clientX, e.clientY);
      });
      item.addEventListener('dragstart', () => {
        dragTabId = tab.id;
      });
      item.addEventListener('dragover', (e) => {
        e.preventDefault();
        if (dragTabId && dragTabId !== tab.id) item.classList.add('drag-over');
      });
      item.addEventListener('dragleave', () => item.classList.remove('drag-over'));
      item.addEventListener('drop', (e) => {
        e.preventDefault();
        item.classList.remove('drag-over');
        if (dragTabId && dragTabId !== tab.id) {
          void moveTab(dragTabId, index);
        }
        dragTabId = null;
      });
      item.addEventListener('dragend', () => {
        dragTabId = null;
        scroll.querySelectorAll('.drag-over').forEach((n) => n.classList.remove('drag-over'));
      });

scroll.appendChild(item);
        if (hasRendered && !prev.has(tab.id)) {
          item.classList.add('is-entering');
          item.addEventListener('animationend', () => {
            item.classList.remove('is-entering');
            positionNewButton();
          }, { once: true });
          window.setTimeout(positionNewButton, 240);
        }
    });
    hasRendered = true;
    positionNewButton();
  }

  scroll.addEventListener('scroll', positionNewButton, { passive: true });
  window.addEventListener('resize', positionNewButton);

  return { el, render };
}
