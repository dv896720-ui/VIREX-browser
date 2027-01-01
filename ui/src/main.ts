// VIREX Browser V2.0 — Điểm vào giao diện shell (bundled thành dist/index.html)
import './styles/base.css';
import './styles/chrome.css';
import './styles/overlays.css';
import './styles/pages.css';
import './styles/settings.css';
import './styles/motion.css';

import type { VirexEvent, VirexWindow } from './types';
import { api, errorMessage } from './api';
import { store, watch } from './state';
import { t } from './i18n';
import { h, clear, isEditableTarget } from './dom';
import { createMock, type MockController } from './mock';
import { createSidebar } from './chrome/sidebar';
import { createTabbar } from './chrome/tabbar';
import { createToolbar } from './chrome/toolbar';
import { createBookmarksBar } from './chrome/bookmarksbar';
import { createOnboarding } from './chrome/onboarding';
import { closeFindBar, initFindBar, isFindBarOpen, openFindBar, refreshFindBarTexts, setFindResult } from './overlays/findbar';
import { enqueueJsDialog, closeAllModals } from './overlays/dialogs';
import { openPageContextMenu } from './overlays/pageContext';
import { showToast } from './overlays/toast';
import { closeMenu } from './overlays/menu';
import {
  activateTabByIndex, back, closeTab, forward, newTab, openInternal, reload, reopenTab,
  switchTabByOffset, toggleBookmarkCurrent,
} from './actions';
import { parseInternal, type SettingsSection } from './util';
import { renderNewtabPage, updateNewtabClock } from './pages/newtab';
import { renderSettingsPage } from './pages/settings';
import { renderBookmarksPage } from './pages/bookmarks';
import { renderHistoryPage } from './pages/history';
import { renderDownloadsPage, refreshDownloadsResults } from './pages/downloads';
import { renderAboutPage } from './pages/about';

const win = window as VirexWindow;
let mockCtrl: MockController | null = null;

function ensureBridge(): boolean {
  if (typeof win.cefQuery === 'function') {
    win.__virexRealBridge = true;
    return false;
  }
  win.__virexMock = true;
  mockCtrl = createMock(win);
  win.cefQuery = mockCtrl.cefQuery;
  return true;
}

function handleEvent(raw: string): void {
  let ev: VirexEvent;
  try {
    ev = JSON.parse(raw) as VirexEvent;
  } catch {
    return;
  }
  switch (ev.type) {
    case 'tabs':
      store.setTabs(ev.tabs, ev.activeId, ev.groups, ev.closedCount);
      break;
    case 'layout':
      store.setLayout(ev.layout);
      break;
    case 'settings':
      store.setSettings(ev.settings);
      refreshFindBarTexts();
      break;
    case 'wallpaper':
      store.setWallpaper(ev.wallpaper);
      break;
    case 'bookmarks':
      store.setBookmarks(ev.bookmarks, ev.folders);
      break;
    case 'history':
      store.setHistory(ev.history);
      break;
    case 'downloads':
      store.setDownloads(ev.downloads);
      break;
    case 'frequent':
      store.setFrequent(ev.frequent);
      break;
    case 'jsdialog':
      enqueueJsDialog({ kind: ev.kind, message: ev.message, defaultValue: ev.defaultValue });
      break;
    case 'findResult':
      setFindResult(ev.matches, ev.activeMatch);
      break;
    case 'toast':
      showToast(ev.message, ev.level);
      break;
    case 'pageContextMenu':
      openPageContextMenu({ menuId: ev.menuId, x: ev.x, y: ev.y, items: ev.items });
      break;
    case 'command':
      if (ev.command === 'focusAddress') toolbarCtrl?.focusAddress();
      else if (ev.command === 'openFind') openFindBar();
      else if (ev.command === 'openMenu') toolbarCtrl?.openMenu();
      else if (ev.command === 'openSettings') void openInternal('settings', ev.section || 'overview');
      break;
  }
}

let toolbarCtrl: ReturnType<typeof createToolbar> | null = null;

function mount(isMock: boolean): void {
  const app = document.getElementById('app') ?? document.body;
  clear(app);

  // Overlays root (menu, modal, findbar, toast)
  let overlays = document.getElementById('overlays');
  if (!overlays) {
    overlays = h('div', { attrs: { id: 'overlays' } });
    document.body.appendChild(overlays);
  }
  initFindBar();

  const shellRoot = h('div', { class: 'shell-root' });
  const sidebar = createSidebar();
  const tabbar = createTabbar();
  const toolbar = createToolbar();
  toolbarCtrl = toolbar;
  const bookmarksbar = createBookmarksBar();
  const onboarding = createOnboarding();

  const chromeTop = h('header', { class: 'chrome-top' }, tabbar.el, toolbar.el, bookmarksbar.el);
  const pageHost = h('main', { class: 'page-host', attrs: { hidden: 'true' } });

  // Chỉ trong chế độ mock: hiển thị nền web giả để thấy rõ vùng content trong suốt.
  let mockBackdrop: HTMLElement | null = null;
  if (isMock) {
    mockBackdrop = h('div', { class: 'mock-backdrop' },
      h('div', { class: 'mock-card' },
        h('span', { class: 'badge badge-accent', text: t('mock.label') }),
        h('h2', { text: t('mock.pageBodyTitle') }),
        h('p', { text: t('mock.pageBody1') }),
        h('p', { text: t('mock.pageBody2') }),
        h('div', { class: 'mock-toolbar' },
          h('button', { class: 'btn btn-sm', attrs: { type: 'button' }, text: t('mock.dialog'), on: { click: () => mockCtrl?.demo('dialog') } }),
          h('button', { class: 'btn btn-sm', attrs: { type: 'button' }, text: t('mock.pageMenu'), on: { click: () => mockCtrl?.demo('pageMenu') } }),
          h('button', { class: 'btn btn-sm', attrs: { type: 'button' }, text: t('mock.toast'), on: { click: () => mockCtrl?.demo('toast') } }),
          h('button', { class: 'btn btn-sm', attrs: { type: 'button' }, text: t('mock.error'), on: { click: () => mockCtrl?.demo('error') } }),
        ),
      ),
    );
    shellRoot.appendChild(mockBackdrop);
  }

  shellRoot.append(sidebar.el, chromeTop, pageHost);
  app.appendChild(shellRoot);
  overlays.appendChild(onboarding.el);

  let lastPageKey = '';
  let hasRenderedPage = false;
  let chromeDirty = true;
  let pageDirty = true;
  let dlDirty = false;
  let raf = 0;

  function renderActivePage(): void {
    const tab = store.activeTab();
    const pageKey = tab?.internal ? tab.url : '';
    if (pageKey !== lastPageKey) {
      lastPageKey = pageKey;
      if (pageKey && hasRenderedPage) {
        pageHost.classList.remove('is-entering');
        void pageHost.offsetWidth;
        pageHost.classList.add('is-entering');
        window.setTimeout(() => pageHost.classList.remove('is-entering'), 240);
      }
      hasRenderedPage = true;
    }
    if (!tab || !tab.internal) {
      pageHost.hidden = true;
      if (mockBackdrop) mockBackdrop.hidden = false;
      return;
    }
    if (mockBackdrop) mockBackdrop.hidden = true;
    pageHost.hidden = false;
    const { page, section } = parseInternal(tab.url);
    switch (page) {
      case 'newtab':
        renderNewtabPage(pageHost);
        break;
      case 'settings':
        renderSettingsPage(pageHost, (section || 'overview') as SettingsSection);
        break;
      case 'bookmarks':
        renderBookmarksPage(pageHost);
        break;
      case 'history':
        renderHistoryPage(pageHost);
        break;
      case 'downloads':
        renderDownloadsPage(pageHost);
        break;
      case 'about':
        renderAboutPage(pageHost);
        break;
      default:
        renderNewtabPage(pageHost);
        break;
    }
  }

  function renderAll(): void {
    sidebar.render();
    tabbar.render();
    toolbar.render();
    bookmarksbar.render();
    onboarding.render();
    renderActivePage();
    chromeDirty = false;
    pageDirty = false;
    dlDirty = false;
  }

  function requestRender(mode: 'all' | 'chrome' | 'page' | 'dl'): void {
    if (mode === 'all') {
      chromeDirty = true;
      pageDirty = true;
    } else if (mode === 'chrome') {
      chromeDirty = true;
    } else if (mode === 'page') {
      pageDirty = true;
    } else {
      dlDirty = true;
    }
    if (raf) return;
    raf = window.requestAnimationFrame(() => {
      raf = 0;
      if (chromeDirty) {
        sidebar.render();
        tabbar.render();
        toolbar.render();
        bookmarksbar.render();
        onboarding.render();
        chromeDirty = false;
      }
      if (pageDirty) {
        renderActivePage();
        pageDirty = false;
      }
      if (dlDirty) {
        dlDirty = false;
        refreshDownloadsResults();
        toolbar.render();
      }
    });
  }

  watch(['ready', 'settings', 'tabs'], () => requestRender('all'));
  watch(['layout'], () => requestRender('chrome'));
  watch(['wallpaper'], () => {
    const url = store.activeTab()?.url || '';
    if (url.startsWith('virex://newtab') || url.startsWith('virex://settings')) requestRender('page');
  });
  watch(['bookmarks'], () => {
    const url = store.activeTab()?.url || '';
    if (url.startsWith('virex://bookmarks') || url.startsWith('virex://settings')) requestRender('page');
  });
  watch(['history'], () => {
    const url = store.activeTab()?.url || '';
    if (url.startsWith('virex://history') || url.startsWith('virex://settings')) requestRender('page');
  });
  watch(['frequent'], () => {
    const url = store.activeTab()?.url || '';
    if (url.startsWith('virex://newtab') || url.startsWith('virex://settings')) requestRender('page');
  });
  watch(['downloads'], () => {
    const url = store.activeTab()?.url || '';
    if (url.startsWith('virex://downloads')) requestRender('dl');
    else if (url.startsWith('virex://settings')) requestRender('page');
    else if (toolbar.downloadsPopoverOpen()) toolbar.render();
  });

  // Theo dõi chế độ sáng/tối hệ thống
  try {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    mq.addEventListener('change', (e) => store.setSystemTheme(e.matches ? 'dark' : 'light'));
  } catch { /* ignore */ }

  // Cập nhật đồng hồ/ngày trên trang thẻ mới mỗi giây.
  window.setInterval(() => {
    const tab = store.activeTab();
    if (tab?.url === 'virex://newtab' && !pageHost.hidden) {
      updateNewtabClock(pageHost);
    }
  }, 1000);

  // Phím tắt toàn cục trong shell
  document.addEventListener('keydown', (e) => {
    const ctrl = e.ctrlKey || e.metaKey;
    const alt = e.altKey;
    const shift = e.shiftKey;
    const k = e.key.toLowerCase();

    if (e.key === 'Escape') {
      if (isFindBarOpen()) closeFindBar();
      closeMenu();
      return;
    }
    if (ctrl && k === 'l') { e.preventDefault(); toolbar.focusAddress(); return; }
    if (ctrl && k === 't' && !shift) { e.preventDefault(); void newTab(); return; }
    if (ctrl && k === 't' && shift) { e.preventDefault(); void reopenTab(); return; }
    if (ctrl && k === 'w') {
      const tab = store.activeTab();
      if (tab) { e.preventDefault(); void closeTab(tab.id); }
      return;
    }
    if (ctrl && k === 'd') { e.preventDefault(); void toggleBookmarkCurrent(); return; }
    if (ctrl && k === 'f') { e.preventDefault(); openFindBar(); return; }
    if (ctrl && k === 'h') { e.preventDefault(); void openInternal('history'); return; }
    if (ctrl && k === 'j') { e.preventDefault(); void openInternal('downloads'); return; }
    if ((ctrl && k === 'r') || e.key === 'F5') { e.preventDefault(); void reload(shift); return; }
    if (alt && e.key === 'ArrowLeft' && !isEditableTarget(e.target)) { e.preventDefault(); void back(); return; }
    if (alt && e.key === 'ArrowRight' && !isEditableTarget(e.target)) { e.preventDefault(); void forward(); return; }
    if (ctrl && e.key === 'Tab') { e.preventDefault(); void switchTabByOffset(shift ? -1 : 1); return; }
    if (ctrl && /^[1-9]$/.test(e.key)) { e.preventDefault(); void activateTabByIndex(Number(e.key)); }
  });

  // Render lần đầu
  renderAll();
}

async function boot(): Promise<void> {
  const isMock = ensureBridge();
  win.__virexEvent = handleEvent;

  const app = document.getElementById('app') ?? document.body;
  app.appendChild(h('div', { class: 'boot-state' }, h('span', { class: 'spinner' }), h('span', { text: t('app.loading') })));

  try {
    closeAllModals();
    const data = await api.call<unknown>('app.bootstrap', {});
    store.initFromBootstrap(data);
    mount(isMock);
  } catch (e) {
    clear(app);
    app.appendChild(h('div', { class: 'boot-state' },
      h('strong', { text: t('err.bootstrap') }),
      h('span', { text: errorMessage(e) }),
      h('button', { class: 'btn btn-primary', attrs: { type: 'button' }, text: t('app.retry'), on: { click: () => { void boot(); } } }),
    ));
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => { void boot(); });
} else {
  void boot();
}
