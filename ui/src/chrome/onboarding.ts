// Màn hình chào mừng lần đầu (Onboarding) — chọn chủ đề màu + Sáng/Tối/Theo hệ thống.
import { h, clear } from '../dom';
import { brandMark, icon } from '../icons';
import { t } from '../i18n';
import { store } from '../state';
import { settingsSet } from '../actions';
import { PRESET_THEMES, loadThemeOverrides, saveThemeOverrides, settingsPatchForTheme } from '../colorThemes';
import type { ThemeMode } from '../types';

export function createOnboarding(): { el: HTMLElement; render: () => void } {
  const el = h('div', { class: 'onboarding', attrs: { hidden: 'true' } });

  function render(): void {
    const s = store.state.settings;
    if (s.onboardingDone) {
      el.hidden = true;
      return;
    }
    el.hidden = false;
    clear(el);

    const ov = loadThemeOverrides();
    const dark = s.theme === 'dark' || (s.theme === 'system' && store.state.systemTheme === 'dark');

    const card = h('div', { class: 'ob-card' });
    card.appendChild(h('div', { class: 'ob-hero' },
      brandMark(46),
      h('div', null,
        h('h1', { text: t('ob.welcome') }),
        h('p', { text: t('ob.subtitle') }),
      ),
    ));

    // Mode selector
    const modeRow = h('div', { class: 'segmented' });
    (['light', 'dark', 'system'] as ThemeMode[]).forEach((m) => {
      const btn = h('button', {
        class: 'seg-btn' + (s.theme === m ? ' is-active' : ''),
        attrs: { type: 'button' },
        on: { click: () => { void settingsSet({ theme: m }); } },
      },
        icon(m === 'light' ? 'sun' : m === 'dark' ? 'moon' : 'monitor', 14),
        h('span', { text: t('set.theme.' + m) }),
      );
      modeRow.appendChild(btn);
    });
    card.appendChild(h('div', { class: 'ob-section' },
      h('h3', { text: t('ob.themeTitle') }),
      modeRow,
    ));

    // Theme presets
    const grid = h('div', { class: 'ob-themes' });
    PRESET_THEMES.slice(0, 10).forEach((th) => {
      const chip = h('button', {
        class: 'ob-theme-chip' + (ov.activeThemeId === th.id ? ' is-active' : ''),
        attrs: { type: 'button' },
        on: {
          click: () => {
            saveThemeOverrides({ ...ov, activeThemeId: th.id, useCustomColors: false });
            void settingsSet(settingsPatchForTheme(th, dark));
            render();
          },
        },
      },
        h('span', { class: 'ob-dot', style: { background: th.accent } }),
        h('span', { text: th.name }),
      );
      grid.appendChild(chip);
    });
    card.appendChild(h('div', { class: 'ob-section' },
      h('h3', { text: t('ob.accentTitle') }),
      grid,
    ));

    // Features
    const feats = h('div', { class: 'ob-features' },
      h('div', { class: 'ob-feat' }, icon('panel-left', 18), h('strong', { text: t('ob.f1') }), h('span', { text: t('ob.f1d') })),
      h('div', { class: 'ob-feat' }, icon('palette', 18), h('strong', { text: t('ob.f2') }), h('span', { text: t('ob.f2d') })),
      h('div', { class: 'ob-feat' }, icon('search', 18), h('strong', { text: t('ob.f3') }), h('span', { text: t('ob.f3d') })),
      h('div', { class: 'ob-feat' }, icon('shield', 18), h('strong', { text: t('ob.f4') }), h('span', { text: t('ob.f4d') })),
    );
    card.appendChild(feats);

    const startBtn = h('button', {
      class: 'btn btn-primary',
      attrs: { type: 'button' },
      on: { click: () => { void settingsSet({ onboardingDone: true }); } },
    }, h('span', { text: t('ob.start') }), icon('arrow-right', 15));

    card.appendChild(h('div', { class: 'ob-foot' },
      h('small', { text: t('ob.footer') }),
      startBtn,
    ));

    el.appendChild(card);
  }

  return { el, render };
}
