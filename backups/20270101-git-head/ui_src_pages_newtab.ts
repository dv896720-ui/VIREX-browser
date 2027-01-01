// Trang tháº» má»›i (virex://newtab) â€” logo VIREX, lá»i chĂ o, Ä‘á»“ng há»“, ngĂ y thĂ¡ng, tĂ¬m kiáº¿m, thÆ°á»ng truy cáº­p, dáº¥u trang, vá»«a truy cáº­p.
import { h, clear } from '../dom';
import { brandMark, icon } from '../icons';
import { t } from '../i18n';
import { store } from '../state';
import { navigate, openInternal, openUrl } from '../actions';
import {
  cssUrl, engineDisplayName, formatClock, formatDateLong, hostOf, hueFromString, safeBgUrl, safeFavicon,
} from '../util';

function greetingKey(hour: number): string {
  if (hour < 12) return 'nt.greeting.morning';
  if (hour < 18) return 'nt.greeting.afternoon';
  return 'nt.greeting.evening';
}

function siteTile(title: string, url: string, favUrl: string | null): HTMLElement {
  const icoBox = h('div', { class: 'nt-tile-ico' });
  const fav = safeFavicon(favUrl);
  if (fav) {
    icoBox.style.background = 'var(--bg-surface-2)';
    const img = h('img', { attrs: { src: fav, alt: '', referrerpolicy: 'no-referrer' } });
    img.addEventListener('error', () => {
      clear(icoBox);
      const hue = hueFromString(hostOf(url) || title);
      icoBox.style.background = `hsl(${hue}, 46%, 46%)`;
      icoBox.textContent = (title || hostOf(url) || '?').charAt(0).toUpperCase();
    });
    icoBox.appendChild(img);
  } else {
    const hue = hueFromString(hostOf(url) || title);
    icoBox.style.background = `hsl(${hue}, 46%, 46%)`;
    icoBox.textContent = (title || hostOf(url) || '?').charAt(0).toUpperCase();
  }
  return h('button', {
    class: 'nt-tile',
    attrs: { type: 'button', title: url },
    on: { click: () => { void openUrl(url); } },
  },
    icoBox,
    h('span', { class: 'nt-tile-label', text: title || hostOf(url) || url }),
  );
}

export function renderNewtabPage(root: HTMLElement): void {
  clear(root);
  const s = store.state.settings;
  const wp = store.state.wallpaper;
  const now = new Date();

  const page = h('div', { class: `nt-page layout-${s.newtabLayout}` });

  // Background layer
  let hasBgImage = false;
  const bg = h('div', { class: 'nt-bg' });
  const dim = h('div', { class: 'nt-dim' });

  if (s.newtabBackground === 'accent') {
    bg.style.background = `linear-gradient(135deg, ${s.accent}22 0%, ${s.accent}0a 55%, var(--bg-page) 100%)`;
  } else if (s.newtabBackground === 'custom' && s.newtabBgImage) {
    const safe = safeBgUrl(s.newtabBgImage);
    if (safe) {
      bg.style.backgroundImage = cssUrl(safe);
      bg.style.backgroundSize = s.newtabBgFit === 'stretch' ? '100% 100%' : s.newtabBgFit === 'center' ? 'auto' : s.newtabBgFit;
      bg.style.filter = `brightness(${s.newtabBrightness})`;
      dim.style.background = `rgba(0,0,0,${(s.wallpaperDim / 100).toFixed(2)})`;
      hasBgImage = true;
    }
  } else if (s.newtabBackground === 'wallpaper' && wp.active) {
    if (s.wallpaperColorsOnly) {
      const c1 = wp.colors[0] ?? s.accent;
      const c2 = wp.colors[1] ?? '#1f2d47';
      bg.style.background = `linear-gradient(145deg, ${c1}55 0%, ${c2}55 100%)`;
    } else {
      const safe = safeBgUrl(wp.url);
      if (safe) {
        bg.style.backgroundImage = cssUrl(safe);
        bg.style.backgroundSize = 'cover';
        bg.style.filter = `brightness(${s.newtabBrightness})`;
        dim.style.background = `rgba(0,0,0,${(s.wallpaperDim / 100).toFixed(2)})`;
        hasBgImage = true;
      }
    }
  }

  if (hasBgImage) page.classList.add('has-bg-image');
  page.append(bg, dim);

  const content = h('div', { class: 'nt-content' });

  // Brand
  content.appendChild(h('div', { class: 'nt-brand' },
    brandMark(36),
    h('span', { class: 'nt-brand-word', text: 'VIREX' }),
  ));

  // Clock & date & greeting
  if (s.newtabShowClock || s.newtabShowDate) {
    const hero = h('div', { class: 'nt-hero-time' });
    if (s.newtabShowClock) {
      hero.appendChild(h('div', { class: 'nt-clock', text: formatClock(now) }));
    }
    if (s.newtabShowDate) {
      hero.appendChild(h('div', { class: 'nt-date', text: formatDateLong(now, s.language) }));
    }
    hero.appendChild(h('div', { class: 'nt-greeting', text: t(greetingKey(now.getHours())) }));
    content.appendChild(hero);
  }

  // Search box
  if (s.newtabShowSearch || (!s.newtabShowClock && !s.newtabShowFrequent && !s.newtabShowBookmarks && !s.newtabShowRecent)) {
    const input = h('input', {
      class: 'nt-search-input',
      attrs: {
        type: 'text',
        placeholder: t('nt.searchPlaceholder'),
        autocomplete: 'off',
        spellcheck: 'false',
        'aria-label': t('nt.searchLabel'),
      },
    });
    const form = h('form', {
      class: 'nt-search-form',
      on: {
        submit: (e) => {
          e.preventDefault();
          const val = input.value.trim();
          if (val) void navigate(val);
        },
      },
    },
      icon('search', 18),
      input,
      h('span', { class: 'nt-engine-pill', text: engineDisplayName(s) }),
    );
    content.appendChild(h('div', { class: 'nt-search-wrap' }, form));
  }

  // Frequent sites
  if (s.newtabLayout !== 'minimal' && s.newtabShowFrequent) {
    const sec = h('section', { class: 'nt-section' });
    sec.appendChild(h('div', { class: 'nt-section-head' },
      h('h2', { class: 'nt-section-title', text: t('nt.frequent') }),
    ));
    const list = store.state.frequent.slice(0, 8);
    if (list.length > 0) {
      const grid = h('div', { class: 'nt-grid' });
      list.forEach((f) => grid.appendChild(siteTile(f.title, f.url, f.favicon)));
      sec.appendChild(grid);
    } else {
      sec.appendChild(h('div', { class: 'card', style: { textAlign: 'center', color: 'var(--text-2)' }, text: t('nt.emptyFrequent') }));
    }
    content.appendChild(sec);
  }

  // Bookmarks
  if (s.newtabLayout !== 'minimal' && s.newtabShowBookmarks) {
    const sec = h('section', { class: 'nt-section' });
    sec.appendChild(h('div', { class: 'nt-section-head' },
      h('h2', { class: 'nt-section-title', text: t('nt.bookmarks') }),
      h('button', {
        class: 'nt-section-link',
        attrs: { type: 'button' },
        text: t('nt.manage'),
        on: { click: () => { void openInternal('bookmarks'); } },
      }),
    ));
    const bms = store.state.bookmarks.slice(0, 8);
    if (bms.length > 0) {
      const grid = h('div', { class: 'nt-grid' });
      bms.forEach((b) => grid.appendChild(siteTile(b.title, b.url, null)));
      sec.appendChild(grid);
    } else {
      sec.appendChild(h('div', { class: 'card', style: { textAlign: 'center', color: 'var(--text-2)' }, text: t('nt.emptyBookmarks') }));
    }
    content.appendChild(sec);
  }

  // Recent history
  if (s.newtabLayout !== 'minimal' && s.newtabShowRecent) {
    const sec = h('section', { class: 'nt-section' });
    sec.appendChild(h('div', { class: 'nt-section-head' },
      h('h2', { class: 'nt-section-title', text: t('nt.recent') }),
      h('button', {
        class: 'nt-section-link',
        attrs: { type: 'button' },
        text: t('nt.allHistory'),
        on: { click: () => { void openInternal('history'); } },
      }),
    ));
    const rec = store.state.history.slice(0, 6);
    if (rec.length > 0) {
      const list = h('div', { class: 'nt-recent-list' });
      rec.forEach((r) => {
        list.appendChild(h('button', {
          class: 'nt-recent-item',
          attrs: { type: 'button', title: r.url },
          on: { click: () => { void openUrl(r.url); } },
        },
          icon('clock', 14),
          h('span', { class: 'row-main' },
            h('span', { class: 'row-title', text: r.title || hostOf(r.url) || r.url }),
            h('span', { class: 'row-sub', text: hostOf(r.url) || r.url }),
          ),
        ));
      });
      sec.appendChild(list);
    } else {
      sec.appendChild(h('div', { class: 'card', style: { textAlign: 'center', color: 'var(--text-2)' }, text: t('nt.emptyRecent') }));
    }
    content.appendChild(sec);
  }

  page.appendChild(content);

  const custBtn = h('button', {
    class: 'nt-customize-btn',
    attrs: { type: 'button' },
    on: { click: () => { void openInternal('settings', 'personalization'); } },
  }, icon('sliders', 14), h('span', { text: t('nt.customize') }));
  page.appendChild(custBtn);

  root.appendChild(page);
}
