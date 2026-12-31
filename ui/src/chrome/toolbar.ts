// Thanh công cụ (44px): Quay lại, Tiến tới, Tải lại/Dừng, Trang chủ, Thanh địa chỉ + gợi ý, Dấu trang ★, Tải xuống, Menu ⋮.
import type { SuggestItem } from '../types';
import { h, clear } from '../dom';
import { icon } from '../icons';
import { t } from '../i18n';
import { store } from '../state';
import { api } from '../api';
import {
  back, bookmarkFor, downloadsWithActivity, forward, goHome, navigate, openInternal, reload, stop,
  toggleBookmarkCurrent,
} from '../actions';
import { debounce, engineDisplayName, isInternalUrl, prettyUrl } from '../util';
import { openAppMenu } from './appMenu';

export interface ToolbarController {
  el: HTMLElement;
  render: () => void;
  focusAddress: () => void;
  openMenu: () => void;
}

export function createToolbar(): ToolbarController {
  const backBtn = h('button', {
    class: 'icon-btn',
    attrs: { type: 'button', title: t('tb.back'), 'aria-label': t('tb.back') },
    on: { click: () => { void back(); } },
  }, icon('arrow-left', 16));
  const fwdBtn = h('button', {
    class: 'icon-btn',
    attrs: { type: 'button', title: t('tb.forward'), 'aria-label': t('tb.forward') },
    on: { click: () => { void forward(); } },
  }, icon('arrow-right', 16));
  const reloadBtn = h('button', {
    class: 'icon-btn',
    attrs: { type: 'button', title: t('tb.reload'), 'aria-label': t('tb.reload') },
    on: {
      click: () => {
        const tab = store.activeTab();
        if (tab?.loading && !tab.internal) void stop();
        else void reload();
      },
    },
  }, icon('rotate-cw', 15));
  const homeBtn = h('button', {
    class: 'icon-btn',
    attrs: { type: 'button', title: t('tb.home'), 'aria-label': t('tb.home') },
    on: { click: () => { void goHome(); } },
  }, icon('home', 15));

  // Addressbar
  const secIco = h('span', { class: 'addr-sec' });
  const input = h('input', {
    class: 'addr-input',
    attrs: {
      type: 'text',
      placeholder: t('addr.placeholder'),
      autocomplete: 'off',
      spellcheck: 'false',
      'aria-label': t('addr.placeholder'),
    },
  });
  const starBtn = h('button', {
    class: 'addr-star',
    attrs: { type: 'button', title: t('addr.bookmarkAdd'), 'aria-label': t('addr.bookmarkAdd') },
    on: { click: () => { void toggleBookmarkCurrent(); } },
  }, icon('star', 15));

  const addrBox = h('div', { class: 'addr-box' }, secIco, input, starBtn);
  const suggestDrop = h('div', { class: 'suggest-drop', attrs: { hidden: 'true', role: 'listbox' } });
  const addrWrap = h('div', { class: 'addr-wrap' }, addrBox, suggestDrop);

  // Right buttons
  const dlDot = h('span', { class: 'toolbar-dl-dot', attrs: { hidden: 'true' } });
  const dlBtn = h('button', {
    class: 'icon-btn',
    attrs: { type: 'button', title: t('tb.downloads'), 'aria-label': t('tb.downloads') },
    on: { click: () => { void openInternal('downloads'); } },
  }, icon('download', 16), dlDot);
  const menuBtn = h('button', {
    class: 'icon-btn',
    attrs: { type: 'button', title: t('tb.menu'), 'aria-label': t('tb.menu') },
    on: { click: () => openAppMenu(menuBtn) },
  }, icon('more-vertical', 16));

  const el = h('div', { class: 'toolbar' },
    h('div', { class: 'toolbar-group' }, backBtn, fwdBtn, reloadBtn, homeBtn),
    addrWrap,
    h('div', { class: 'toolbar-group' }, dlBtn, menuBtn),
  );

  let focused = false;
  let suggestions: SuggestItem[] = [];
  let activeIdx = -1;
  let reqSeq = 0;

  function hideSuggest(): void {
    suggestDrop.hidden = true;
    activeIdx = -1;
  }

  function renderSuggest(): void {
    clear(suggestDrop);
    if (!focused || suggestions.length === 0) {
      hideSuggest();
      return;
    }
    suggestDrop.hidden = false;
    suggestions.forEach((it, i) => {
      const icoName = it.kind === 'bookmark' ? 'star'
        : it.kind === 'history' ? 'clock'
          : it.kind === 'url' ? 'globe'
            : 'search';
      const row = h('button', {
        class: 'suggest-item' + (i === activeIdx ? ' is-active' : ''),
        attrs: { type: 'button', role: 'option' },
      },
        h('span', { class: 'suggest-ico' }, icon(icoName, 14)),
        h('span', { class: 'suggest-text' },
          h('span', { class: 'suggest-title', text: it.title }),
          it.subtitle ? h('span', { class: 'suggest-sub', text: it.subtitle }) : null,
        ),
        h('span', { class: 'suggest-kind', text: t('addr.kind.' + it.kind) }),
      );
      row.addEventListener('mousedown', (e) => {
        e.preventDefault();
        hideSuggest();
        input.blur();
        void navigate(it.url || it.title);
      });
      suggestDrop.appendChild(row);
    });
  }

  const fetchSuggest = debounce((q: string) => {
    const query = q.trim();
    if (!query || !store.state.settings.searchSuggestions) {
      suggestions = [];
      renderSuggest();
      return;
    }
    const mySeq = ++reqSeq;
    const engine = engineDisplayName(store.state.settings);
    api.call<{ items: SuggestItem[] }>('suggest.query', { query }).then((res) => {
      if (mySeq !== reqSeq || !focused) return;
      const items = Array.isArray(res?.items) ? res.items : [];
      suggestions = items.length > 0 ? items : [{ kind: 'search', title: query, subtitle: t('addr.searchWith', { engine }) }];
      activeIdx = -1;
      renderSuggest();
    }).catch(() => {
      if (mySeq !== reqSeq) return;
      suggestions = [{ kind: 'search', title: query, subtitle: t('addr.searchWith', { engine }) }];
      renderSuggest();
    });
  }, 120);

  input.addEventListener('focus', () => {
    focused = true;
    addrBox.classList.add('is-focus');
    const tab = store.activeTab();
    if (tab && !tab.internal) input.value = tab.url;
    else input.value = '';
    input.select();
  });

  input.addEventListener('blur', () => {
    focused = false;
    addrBox.classList.remove('is-focus');
    hideSuggest();
    syncAddressText();
  });

  input.addEventListener('input', () => {
    fetchSuggest(input.value);
  });

  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') {
      if (suggestions.length > 0) {
        e.preventDefault();
        activeIdx = (activeIdx + 1) % suggestions.length;
        renderSuggest();
      }
    } else if (e.key === 'ArrowUp') {
      if (suggestions.length > 0) {
        e.preventDefault();
        activeIdx = (activeIdx - 1 + suggestions.length) % suggestions.length;
        renderSuggest();
      }
    } else if (e.key === 'Escape') {
      hideSuggest();
      input.blur();
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const chosen = activeIdx >= 0 ? suggestions[activeIdx] : null;
      const val = chosen ? (chosen.url || chosen.title) : input.value;
      hideSuggest();
      input.blur();
      void navigate(val);
    }
  });

  function syncAddressText(): void {
    const tab = store.activeTab();
    clear(secIco);
    secIco.className = 'addr-sec';
    if (!tab || tab.url === 'virex://newtab') {
      if (!focused) input.value = '';
      secIco.classList.add('is-internal');
      secIco.appendChild(icon('search', 14));
      secIco.title = t('addr.searchIcon');
    } else if (isInternalUrl(tab.url)) {
      if (!focused) input.value = tab.url;
      secIco.classList.add('is-internal');
      secIco.appendChild(icon('info', 14));
      secIco.title = t('addr.internal');
    } else if (tab.url.startsWith('https://')) {
      if (!focused) input.value = prettyUrl(tab.url);
      secIco.classList.add('is-secure');
      secIco.appendChild(icon('lock', 13));
      secIco.title = t('addr.secure');
    } else {
      if (!focused) input.value = prettyUrl(tab.url);
      secIco.classList.add('is-insecure');
      secIco.appendChild(icon('alert-triangle', 14));
      secIco.title = t('addr.insecure');
    }
  }

  function render(): void {
    const tab = store.activeTab();
    backBtn.disabled = !tab?.canGoBack;
    fwdBtn.disabled = !tab?.canGoForward;
    backBtn.title = t('tb.back');
    fwdBtn.title = t('tb.forward');
    homeBtn.title = t('tb.home');
    dlBtn.title = t('tb.downloads');
    menuBtn.title = t('tb.menu');
    input.placeholder = t('addr.placeholder');

    clear(reloadBtn);
    if (tab?.loading && !tab.internal) {
      reloadBtn.title = t('tb.stop');
      reloadBtn.appendChild(icon('x', 15));
    } else {
      reloadBtn.title = t('tb.reload');
      reloadBtn.appendChild(icon('rotate-cw', 15));
    }

    syncAddressText();

    const saved = tab ? !!bookmarkFor(tab.url) : false;
    starBtn.classList.toggle('is-saved', saved);
    starBtn.title = saved ? t('addr.bookmarkRemove') : t('addr.bookmarkAdd');
    dlDot.hidden = downloadsWithActivity() === 0;
  }

  return {
    el,
    render,
    focusAddress: () => {
      input.focus({ preventScroll: true });
      input.select();
    },
    openMenu: () => openAppMenu(menuBtn),
  };
}
