// Trang thẻ mới (virex://newtab) — logo VIREX, đồng hồ/ngày, thanh tìm kiếm,
// thường truy cập, dấu trang, vừa truy cập. Nền tuỳ chọn của người dùng.
import { h, clear } from '../dom';
import { brandMark, icon } from '../icons';
import { t } from '../i18n';
import { store } from '../state';
import { navigate, openInternal, openUrl } from '../actions';
import {
  cssUrl, engineDisplayName, formatClock, formatDateLong, hostOf, hueFromString, mix, safeBgUrl, safeFavicon,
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

function section(
  title: string,
  linkLabel: string | null,
  linkAction: (() => void) | null,
  body: HTMLElement,
): HTMLElement {
  const head = h('div', { class: 'nt-section-head' },
    h('h2', { class: 'nt-section-title', text: title }),
  );
  if (linkLabel && linkAction) {
    head.appendChild(h('button', {
      class: 'nt-section-link',
      attrs: { type: 'button' },
      text: linkLabel,
      on: { click: linkAction },
    }));
  }
  const sec = h('section', { class: 'nt-section' });
  sec.appendChild(head);
  sec.appendChild(body);
  return sec;
}

function emptyState(message: string): HTMLElement {
  return h('div', {
    class: 'card',
    style: { textAlign: 'center', color: 'var(--text-2)' },
    text: message,
  });
}

export function updateNewtabClock(root: HTMLElement): void {
  const s = store.state.settings;
  const now = new Date();
  const clock = root.querySelector('.nt-clock');
  if (clock && s.newtabShowClock) clock.textContent = formatClock(now);
  const date = root.querySelector('.nt-date');
  if (date && (s.newtabShowClock || s.newtabShowDate)) {
    const meta: string[] = [];
    if (s.newtabShowDate) meta.push(formatDateLong(now, s.language));
    if (s.newtabShowClock) meta.push(t(greetingKey(now.getHours())));
    date.textContent = meta.join(' · ');
  }
}

export function renderNewtabPage(root: HTMLElement): void {
  clear(root);
  const s = store.state.settings;
  const now = new Date();

  const page = h('div', { class: `nt-page layout-${s.newtabLayout}` });
  const bg = h('div', { class: 'nt-bg' });
  const dim = h('div', { class: 'nt-dim' });
  const wp = store.state.wallpaper;
  const isDark = document.documentElement.dataset.mode === 'dark';

  let hasImage = false;
  const customSafe = s.newtabBackground === 'custom' ? safeBgUrl(s.newtabBgImage) : null;
  const wpSafe = s.newtabBackground === 'wallpaper' ? safeBgUrl(wp.url) : null;

  if (customSafe) {
    bg.style.backgroundImage = cssUrl(customSafe);
    bg.style.backgroundSize = s.newtabBgFit === 'stretch'
      ? '100% 100%'
      : s.newtabBgFit === 'center' ? 'auto' : s.newtabBgFit;
    bg.style.filter = `brightness(${s.newtabBrightness})`;
    const scrim = Math.max(0, Math.min(0.45, (1.05 - s.newtabBrightness) * 0.5));
    dim.style.background = `rgba(15, 23, 42, ${scrim.toFixed(3)})`;
    hasImage = true;
  } else if (s.newtabBackground === 'wallpaper' && wp.active) {
    if (s.wallpaperColorsOnly && wp.colors.length > 0) {
      bg.style.background = mix(wp.colors[0], isDark ? '#0b1020' : '#ffffff', 0.82);
    } else if (wpSafe) {
      bg.style.backgroundImage = cssUrl(wpSafe);
      bg.style.backgroundSize = 'cover';
      bg.style.filter = `brightness(${s.newtabBrightness})`;
      dim.style.background = `rgba(15, 23, 42, ${(s.wallpaperDim / 100).toFixed(2)})`;
      hasImage = true;
    }
  } else if (s.newtabBackground === 'accent') {
    bg.style.background = `color-mix(in srgb, ${s.accent} 9%, var(--bg-page))`;
  } else {
    bg.style.background = 'var(--bg-page)';
  }

  if (hasImage) page.classList.add('has-bg-image');
  page.append(bg, dim);

  const content = h('div', { class: 'nt-content' });
  content.appendChild(h('div', { class: 'nt-brand' },
    brandMark(34),
    h('span', { class: 'nt-brand-word', text: 'VIREX' }),
  ));

  if (s.newtabShowClock || s.newtabShowDate) {
    const hero = h('div', { class: 'nt-hero' });
    if (s.newtabShowClock) hero.appendChild(h('div', { class: 'nt-clock', text: formatClock(now) }));
    const meta: string[] = [];
    if (s.newtabShowDate) meta.push(formatDateLong(now, s.language));
    if (s.newtabShowClock) meta.push(t(greetingKey(now.getHours())));
    hero.appendChild(h('div', { class: 'nt-date', text: meta.join(' · ') }));
    content.appendChild(hero);
  }

  const showSections = s.newtabLayout !== 'minimal'
    && (s.newtabShowFrequent || s.newtabShowBookmarks || s.newtabShowRecent);
  const showSearch = s.newtabShowSearch || (!showSections && s.newtabLayout !== 'minimal');

  if (showSearch) {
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

  const sections: HTMLElement[] = [];
  if (s.newtabLayout !== 'minimal' && s.newtabShowFrequent) {
    const list = store.state.frequent.slice(0, 8);
    const body = list.length > 0
      ? h('div', { class: 'nt-grid' }, ...list.map((f) => siteTile(f.title, f.url, f.favicon)))
      : emptyState(t('nt.emptyFrequent'));
    sections.push(section(t('nt.frequent'), null, null, body));
  }

  if (s.newtabLayout !== 'minimal' && s.newtabShowBookmarks) {
    const bms = store.state.bookmarks.slice(0, 8);
    const body = bms.length > 0
      ? h('div', { class: 'nt-grid' }, ...bms.map((b) => siteTile(b.title, b.url, null)))
      : emptyState(t('nt.emptyBookmarks'));
    sections.push(section(
      t('nt.bookmarks'),
      t('nt.manage'),
      () => { void openInternal('bookmarks'); },
      body,
    ));
  }

  if (s.newtabLayout !== 'minimal' && s.newtabShowRecent) {
    const rec = store.state.history.slice(0, 6);
    const body = rec.length > 0
      ? h('div', { class: 'nt-recent-list' }, ...rec.map((r) => h('button', {
        class: 'nt-recent-item',
        attrs: { type: 'button', title: r.url },
        on: { click: () => { void openUrl(r.url); } },
      },
        icon('clock', 14),
        h('span', { class: 'row-main' },
          h('span', { class: 'row-title', text: r.title || hostOf(r.url) || r.url }),
          h('span', { class: 'row-sub', text: hostOf(r.url) || r.url }),
        ),
      )))
      : emptyState(t('nt.emptyRecent'));
    sections.push(section(
      t('nt.recent'),
      t('nt.allHistory'),
      () => { void openInternal('history'); },
      body,
    ));
  }

  sections.forEach((el) => content.appendChild(el));
  content.classList.toggle('nt-content--solo', sections.length === 0);

  page.appendChild(content);

  const custBtn = h('button', {
    class: 'nt-customize-btn',
    attrs: { type: 'button' },
    on: { click: () => { void openInternal('settings', 'personalization'); } },
  }, icon('sliders', 14), h('span', { text: t('nt.customize') }));
  page.appendChild(custBtn);

  root.appendChild(page);
}