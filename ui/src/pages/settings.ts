// Trang Cài đặt (virex://settings/<section>) — 12 mục + Hệ thống Chủ đề màu (Color Themes) đầy đủ.
import type { ClearType, PermissionEntry, SearchEngine, Settings, ThemeMode } from '../types';
import { h, clear } from '../dom';
import { icon } from '../icons';
import { t } from '../i18n';
import { store } from '../state';
import { api, errorMessage } from '../api';
import { callApi, openInternal, refreshWallpaper, resetAppearance, settingsSet } from '../actions';
import { confirmDialog, formDialog } from '../overlays/dialogs';
import { toastError, toastInfo, toastSuccess } from '../overlays/toast';
import { cssUrl, formatDateShort, normalizeHex, safeBgUrl, type SettingsSection } from '../util';
import {
  allThemes, createCustomTheme, DEFAULT_THEME_ID, deleteCustomTheme, loadThemeOverrides,
  renameOrUpdateCustomTheme, resetThemeState, saveThemeOverrides, settingsPatchForTheme,
} from '../colorThemes';

const NAV_GROUPS: { labelKey: string; items: { id: SettingsSection; icon: string }[] }[] = [
  {
    labelKey: 'set.nav.personal',
    items: [
      { id: 'overview', icon: 'compass' },
      { id: 'appearance', icon: 'palette' },
      { id: 'personalization', icon: 'spark' },
      { id: 'search', icon: 'search' },
      { id: 'tabs', icon: 'panel-left' },
    ],
  },
  {
    labelKey: 'set.nav.data',
    items: [
      { id: 'bookmarks', icon: 'bookmark' },
      { id: 'history', icon: 'clock' },
      { id: 'downloads', icon: 'download' },
      { id: 'privacy', icon: 'shield' },
    ],
  },
  {
    labelKey: 'set.nav.system',
    items: [
      { id: 'performance', icon: 'zap' },
      { id: 'language', icon: 'languages' },
      { id: 'about', icon: 'info' },
    ],
  },
];

function toggleRow(label: string, desc: string, checked: boolean, onChange: (v: boolean) => void, disabled = false): HTMLElement {
  const inp = h('input', { attrs: { type: 'checkbox', checked: checked ? 'true' : null, disabled: disabled ? 'true' : null } });
  inp.checked = checked;
  inp.addEventListener('change', () => onChange(inp.checked));
  return h('div', { class: 'set-row' },
    h('div', { class: 'set-row-info' },
      h('div', { class: 'set-row-label', text: label }),
      desc ? h('div', { class: 'set-row-desc', text: desc }) : null,
    ),
    h('label', { class: 'switch' }, inp, h('span', { class: 'switch-track' }, h('span', { class: 'switch-thumb' }))),
  );
}

function rangeRow(label: string, desc: string, value: number, min: number, max: number, step: number, unit: string, onChange: (v: number) => void): HTMLElement {
  const valEl = h('span', { class: 'range-val', text: `${value}${unit}` });
  const inp = h('input', { attrs: { type: 'range', min, max, step, value } });
  inp.addEventListener('input', () => {
    const n = Number(inp.value);
    valEl.textContent = `${n}${unit}`;
  });
  inp.addEventListener('change', () => onChange(Number(inp.value)));
  return h('div', { class: 'set-row' },
    h('div', { class: 'set-row-info' },
      h('div', { class: 'set-row-label', text: label }),
      desc ? h('div', { class: 'set-row-desc', text: desc }) : null,
    ),
    h('div', { class: 'range-wrap' }, inp, valEl),
  );
}

function segControl<T extends string>(options: { value: T; label: string; icon?: string }[], value: T, onSelect: (v: T) => void): HTMLElement {
  const wrap = h('div', { class: 'segmented' });
  options.forEach((o) => {
    wrap.appendChild(h('button', {
      class: 'seg-btn' + (o.value === value ? ' is-active' : ''),
      attrs: { type: 'button' },
      on: { click: () => onSelect(o.value) },
    }, o.icon ? icon(o.icon, 13) : null, h('span', { text: o.label })));
  });
  return wrap;
}

function colorInputField(label: string, value: string, onCommit: (hex: string) => void): HTMLElement {
  const picker = h('input', { class: 'input input-color', attrs: { type: 'color', value: normalizeHex(value) ?? '#3366cc' } });
  const hex = h('input', { class: 'input hex-input', attrs: { type: 'text', value: (normalizeHex(value) ?? '#3366CC').toUpperCase(), maxlength: 7 } });
  picker.addEventListener('change', () => {
    const n = normalizeHex(picker.value);
    if (n) {
      hex.value = n.toUpperCase();
      onCommit(n);
    }
  });
  hex.addEventListener('change', () => {
    const n = normalizeHex(hex.value);
    if (n) {
      picker.value = n;
      hex.value = n.toUpperCase();
      onCommit(n);
    }
  });
  return h('div', { class: 'color-field' },
    h('label', { text: label }),
    h('div', { class: 'color-field-row' }, picker, hex),
  );
}

export function renderSettingsPage(root: HTMLElement, section: SettingsSection): void {
  clear(root);
  const s = store.state.settings;
  const sys = store.state.system;
  const dark = s.theme === 'dark' || (s.theme === 'system' && store.state.systemTheme === 'dark');

  const shell = h('div', { class: 'settings-shell' });

  // Left navigation
  const nav = h('nav', { class: 'settings-nav', attrs: { 'aria-label': t('set.title') } },
    h('h1', { class: 'settings-nav-title', text: t('set.title') }),
  );
  NAV_GROUPS.forEach((grp) => {
    nav.appendChild(h('div', { class: 'settings-nav-group', text: t(grp.labelKey) }));
    grp.items.forEach((it) => {
      nav.appendChild(h('button', {
        class: 'settings-nav-btn' + (section === it.id ? ' is-active' : ''),
        attrs: { type: 'button' },
        on: { click: () => { void openInternal('settings', it.id); } },
      }, icon(it.icon, 15), h('span', { text: t('set.nav.' + it.id) })));
    });
  });

  const body = h('div', { class: 'settings-body' });
  body.appendChild(h('div', { class: 'page-head' },
    h('div', null,
      h('h2', { class: 'page-title', text: t('set.nav.' + section) }),
      h('p', { class: 'page-sub', text: t('set.sec.' + section + '.desc') }),
    ),
  ));

  const rerender = () => renderSettingsPage(root, section);

  switch (section) {
    case 'overview': renderOverview(body); break;
    case 'appearance': renderAppearance(body, s, dark, rerender); break;
    case 'personalization': renderPersonalization(body, s, sys.isWin11); break;
    case 'search': renderSearch(body, s); break;
    case 'tabs': renderTabs(body, s); break;
    case 'bookmarks': renderBookmarksSection(body, s); break;
    case 'history': renderHistorySection(body); break;
    case 'downloads': renderDownloadsSection(body, s); break;
    case 'privacy': renderPrivacySection(body, s); break;
    case 'performance': renderPerformanceSection(body, s, sys.hardwareAccelerationActive); break;
    case 'language': renderLanguageSection(body, s); break;
    case 'about': renderAboutSection(body); break;
  }

  shell.append(nav, body);
  root.appendChild(shell);
}

function renderOverview(body: HTMLElement): void {
  const stats = h('div', { class: 'ov-stats' },
    h('div', { class: 'ov-stat' }, h('div', { class: 'ov-stat-num', text: String(store.state.tabs.length) }), h('div', { class: 'ov-stat-label', text: t('ov.stat.tabs') })),
    h('div', { class: 'ov-stat' }, h('div', { class: 'ov-stat-num', text: String(store.state.bookmarks.length) }), h('div', { class: 'ov-stat-label', text: t('ov.stat.bookmarks') })),
    h('div', { class: 'ov-stat' }, h('div', { class: 'ov-stat-num', text: String(store.state.history.length) }), h('div', { class: 'ov-stat-label', text: t('ov.stat.history') })),
    h('div', { class: 'ov-stat' }, h('div', { class: 'ov-stat-num', text: String(store.state.downloads.length) }), h('div', { class: 'ov-stat-label', text: t('ov.stat.downloads') })),
  );
  body.appendChild(stats);

  const quick = h('div', { class: 'ov-quick-grid' },
    h('button', { class: 'ov-quick-btn', attrs: { type: 'button' }, on: { click: () => { void openInternal('settings', 'appearance'); } } }, icon('palette', 16), t('ov.openAppearance')),
    h('button', { class: 'ov-quick-btn', attrs: { type: 'button' }, on: { click: () => { void openInternal('settings', 'personalization'); } } }, icon('spark', 16), t('ov.openPersonalization')),
    h('button', { class: 'ov-quick-btn', attrs: { type: 'button' }, on: { click: () => { void openInternal('bookmarks'); } } }, icon('bookmark', 16), t('ov.openBookmarks')),
    h('button', { class: 'ov-quick-btn', attrs: { type: 'button' }, on: { click: () => { void openInternal('history'); } } }, icon('clock', 16), t('ov.openHistory')),
    h('button', { class: 'ov-quick-btn', attrs: { type: 'button' }, on: { click: () => { void openInternal('downloads'); } } }, icon('download', 16), t('ov.openDownloads')),
    h('button', { class: 'ov-quick-btn', attrs: { type: 'button' }, on: { click: () => { void openInternal('newtab'); } } }, icon('home', 16), t('ov.openNewtab')),
  );
  body.appendChild(quick);

  const sys = store.state.system;
  body.appendChild(h('div', { class: 'set-card' },
    h('div', { class: 'set-card-head' }, h('h3', { text: t('ov.status') })),
    h('div', { class: 'set-row' }, h('span', { text: t('ov.engine') }), h('span', { class: 'badge badge-accent', text: `CEF ${sys.cefVersion} · ${sys.chromiumVersion}` })),
    h('div', { class: 'set-row' }, h('span', { text: t('ov.backdrop') }), h('span', { class: 'badge', text: sys.effectiveBackdrop })),
    h('div', { class: 'set-row' }, h('span', { text: t('ov.hw') }), h('span', { class: 'badge ' + (sys.hardwareAccelerationActive ? 'badge-success' : 'badge-warning'), text: sys.hardwareAccelerationActive ? t('status.on') : t('status.off') })),
    h('div', { class: 'set-row' }, h('span', { text: t('ov.accent') }), h('span', { class: 'badge', text: store.state.settings.accent.toUpperCase() })),
  ));
}

function renderAppearance(body: HTMLElement, s: Settings, dark: boolean, rerender: () => void): void {
  const ov = loadThemeOverrides();
  const themes = allThemes();

  // Light / Dark / System / Custom
  body.appendChild(h('div', { class: 'set-card' },
    h('div', { class: 'set-row' },
      h('div', { class: 'set-row-info' },
        h('div', { class: 'set-row-label', text: t('set.theme') }),
        h('div', { class: 'set-row-desc', text: t('set.theme.desc') }),
      ),
      segControl<ThemeMode>([
        { value: 'light', label: t('set.theme.light'), icon: 'sun' },
        { value: 'dark', label: t('set.theme.dark'), icon: 'moon' },
        { value: 'system', label: t('set.theme.system'), icon: 'monitor' },
        { value: 'custom', label: t('set.theme.custom'), icon: 'palette' },
      ], s.theme, (v) => { void settingsSet({ theme: v }); }),
    ),
  ));

  // Color Themes Studio
  const themeCard = h('div', { class: 'set-card' });
  const saveThemeBtn = h('button', {
    class: 'btn btn-sm btn-primary',
    attrs: { type: 'button' },
    on: {
      click: async () => {
        const res = await formDialog({
          title: 'Lưu chủ đề cá nhân',
          icon: 'palette',
          fields: [{ name: 'name', label: 'Tên chủ đề', value: '', required: true, maxLength: 36 }],
          submitLabel: t('common.save'),
        });
        if (!res) return;
        const th = createCustomTheme(res.name, s.accent, ov.bgColor, ov.tabbarColor, ov.sidebarColor, ov.buttonColor, dark);
        saveThemeOverrides({ ...ov, activeThemeId: th.id });
        toastSuccess(`Đã lưu chủ đề “${th.name}”`);
        rerender();
      },
    },
  }, icon('plus', 13), 'Lưu chủ đề');

  themeCard.appendChild(h('div', { class: 'set-card-head', style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', flexWrap: 'wrap' } },
    h('div', null,
      h('h3', { text: 'Chủ đề màu (Color Themes)' }),
      h('p', { text: 'Chọn nhanh 10 bộ chủ đề thiết kế sẵn hoặc tạo và lưu chủ đề riêng của bạn.' }),
    ),
    saveThemeBtn,
  ));

  const grid = h('div', { class: 'theme-grid' });
  themes.forEach((th) => {
    const v = dark ? th.dark : th.light;
    const isActive = ov.activeThemeId === th.id;
    const card = h('div', {
      class: 'theme-card' + (isActive ? ' is-active' : ''),
      attrs: { role: 'button', tabindex: '0' },
      on: {
        click: () => {
          saveThemeOverrides({
            activeThemeId: th.id,
            useCustomColors: false,
            bgColor: v.bg,
            tabbarColor: v.tabbar,
            sidebarColor: v.sidebar,
            buttonColor: v.button,
          });
          void settingsSet(settingsPatchForTheme(th, dark));
          rerender();
        },
      },
    },
      h('div', { class: 'theme-swatch-bar' },
        h('span', { style: { background: th.accent, flex: '1.3' } }),
        h('span', { style: { background: v.tabbar } }),
        h('span', { style: { background: v.sidebar } }),
        h('span', { style: { background: v.bg } }),
      ),
      h('div', { class: 'theme-card-foot' },
        h('span', { class: 'theme-card-name', text: th.name }),
        th.custom ? h('span', { class: 'theme-card-actions' },
          h('button', {
            class: 'icon-btn sm',
            attrs: { type: 'button', title: 'Đổi tên / sửa chủ đề' },
            on: {
              click: async (e) => {
                e.stopPropagation();
                const res = await formDialog({
                  title: 'Chỉnh sửa chủ đề',
                  fields: [
                    { name: 'name', label: 'Tên chủ đề', value: th.name, required: true, maxLength: 36 },
                    { name: 'accent', label: 'Màu nhấn (HEX)', value: th.accent, type: 'color' },
                  ],
                });
                if (!res) return;
                const updated = renameOrUpdateCustomTheme(th.id, { name: res.name, accent: res.accent }, dark);
                if (updated) {
                  if (ov.activeThemeId === th.id) void settingsSet({ accent: updated.accent });
                  toastSuccess('Đã cập nhật chủ đề');
                  rerender();
                }
              },
            },
          }, icon('edit', 11)),
          h('button', {
            class: 'icon-btn sm',
            attrs: { type: 'button', title: 'Xoá chủ đề' },
            on: {
              click: async (e) => {
                e.stopPropagation();
                const ok = await confirmDialog({
                  title: 'Xoá chủ đề cá nhân?',
                  message: `Chủ đề “${th.name}” sẽ bị xoá.`,
                  danger: true,
                  confirmLabel: t('common.delete'),
                });
                if (ok && deleteCustomTheme(th.id)) {
                  toastSuccess('Đã xoá chủ đề');
                  rerender();
                }
              },
            },
          }, icon('trash', 11)),
        ) : (isActive ? icon('check', 13) : null),
      ),
    );
    grid.appendChild(card);
  });
  themeCard.appendChild(grid);
  body.appendChild(themeCard);

  // Fine-grained color customization
  const customColorsCard = h('div', { class: 'set-card' });
  customColorsCard.appendChild(h('div', { class: 'set-card-head' },
    h('h3', { text: 'Tuỳ chỉnh chi tiết màu giao diện' }),
    h('p', { text: 'Áp dụng tức thì bằng biến CSS tập trung. Thay đổi được lưu tự động.' }),
  ));
  const cgrid = h('div', { class: 'color-custom-grid' },
    colorInputField('Màu nhấn (Accent)', s.accent, (hex) => {
      void settingsSet({ accent: hex });
    }),
    colorInputField('Màu nền giao diện', ov.useCustomColors ? ov.bgColor : (s.theme === 'custom' ? s.customBg : (dark ? '#161C26' : '#EDF1F7')), (hex) => {
      saveThemeOverrides({ ...ov, useCustomColors: true, bgColor: hex });
      void settingsSet({ customBg: hex });
    }),
    colorInputField('Màu thanh tab', ov.tabbarColor, (hex) => {
      const cur = loadThemeOverrides();
      saveThemeOverrides({ ...cur, useCustomColors: true, tabbarColor: hex });
      store.refreshTheme();
    }),
    colorInputField('Màu thanh bên (Sidebar)', ov.sidebarColor, (hex) => {
      const cur = loadThemeOverrides();
      saveThemeOverrides({ ...cur, useCustomColors: true, sidebarColor: hex });
      store.refreshTheme();
    }),
    colorInputField('Màu nút & tương tác', ov.buttonColor, (hex) => {
      const cur = loadThemeOverrides();
      saveThemeOverrides({ ...cur, useCustomColors: true, buttonColor: hex });
      store.refreshTheme();
    }),
  );
  customColorsCard.appendChild(cgrid);
  body.appendChild(customColorsCard);

  // Density, Radius, Shadow, Animations
  body.appendChild(h('div', { class: 'set-card' },
    h('div', { class: 'set-row' },
      h('div', { class: 'set-row-info' }, h('div', { class: 'set-row-label', text: t('set.density') })),
      segControl([
        { value: 'compact', label: t('set.density.compact') },
        { value: 'comfortable', label: t('set.density.comfortable') },
        { value: 'spacious', label: t('set.density.spacious') },
      ], s.density, (v) => { void settingsSet({ density: v }); }),
    ),
    rangeRow(t('set.radius'), t('set.radius.desc'), s.radius, 0, 20, 1, 'px', (v) => { void settingsSet({ radius: v }); }),
    rangeRow(t('set.shadow'), t('set.shadow.desc'), s.shadow, 0, 100, 5, '%', (v) => { void settingsSet({ shadow: v }); }),
    toggleRow(t('set.animations'), t('set.animations.desc'), s.animations, (v) => { void settingsSet({ animations: v }); }),
    rangeRow(t('set.animationSpeed'), '', s.animationSpeed, 0.5, 2, 0.1, '×', (v) => { void settingsSet({ animationSpeed: v }); }),
  ));

  // Reset appearance
  body.appendChild(h('div', { class: 'set-card' },
    h('div', { class: 'set-row' },
      h('div', { class: 'set-row-info' },
        h('div', { class: 'set-row-label', text: t('set.resetAppearance') }),
        h('div', { class: 'set-row-desc', text: t('set.resetAppearance.desc') }),
      ),
      h('button', {
        class: 'btn',
        attrs: { type: 'button' },
        on: {
          click: async () => {
            const ok = await confirmDialog({
              title: t('set.resetAppearance.confirm'),
              message: t('set.resetAppearance.confirmDesc'),
              confirmLabel: t('common.reset'),
            });
            if (ok) {
              resetThemeState();
              await resetAppearance();
              rerender();
            }
          },
        },
      }, icon('rotate-ccw', 14), t('common.reset')),
    ),
  ));
}

function renderPersonalization(body: HTMLElement, s: Settings, isWin11: boolean): void {
  const wp = store.state.wallpaper;
  const wpCard = h('div', { class: 'set-card' },
    h('div', { class: 'set-card-head', style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' } },
      h('div', null, h('h3', { text: t('set.wp.title') }), h('p', { text: t('set.wp.desc') })),
      h('button', { class: 'btn btn-sm', attrs: { type: 'button' }, on: { click: () => { void refreshWallpaper(); } } }, icon('refresh-cw', 13), t('set.wp.refresh')),
    ),
    toggleRow(t('set.wp.desktop'), t('set.wp.desktopDesc'), s.desktopWallpaper, (v) => { void settingsSet({ desktopWallpaper: v }); }),
    toggleRow(t('set.wp.colorsOnly'), t('set.wp.colorsOnlyDesc'), s.wallpaperColorsOnly, (v) => { void settingsSet({ wallpaperColorsOnly: v }); }, !s.desktopWallpaper),
    toggleRow(t('set.wp.inUi'), t('set.wp.inUiDesc'), s.wallpaperInUi, (v) => { void settingsSet({ wallpaperInUi: v }); }, !s.desktopWallpaper),
    rangeRow(t('set.wp.dim'), '', s.wallpaperDim, 0, 80, 5, '%', (v) => { void settingsSet({ wallpaperDim: v }); }),
  );
  const safeWp = safeBgUrl(wp.url);
  if (wp.active && safeWp && !s.wallpaperColorsOnly) {
    const pv = h('div', { class: 'wp-preview-box' });
    pv.style.backgroundImage = cssUrl(safeWp);
    wpCard.appendChild(pv);
  }
  body.appendChild(wpCard);

  body.appendChild(h('div', { class: 'set-card' },
    h('div', { class: 'set-row' },
      h('div', { class: 'set-row-info' }, h('div', { class: 'set-row-label', text: t('set.blur') }), h('div', { class: 'set-row-desc', text: t('set.blur.desc') })),
      segControl([
        { value: 'off', label: t('set.blur.off') },
        { value: 'light', label: t('set.blur.light') },
        { value: 'medium', label: t('set.blur.medium') },
        { value: 'strong', label: t('set.blur.strong') },
        { value: 'custom', label: t('set.blur.custom') },
      ], s.blur, (v) => { void settingsSet({ blur: v }); }),
    ),
    s.blur === 'custom' ? rangeRow(t('set.blur.intensity'), '', s.blurIntensity, 0, 40, 1, 'px', (v) => { void settingsSet({ blurIntensity: v }); }) : null,
    h('div', { class: 'set-row' },
      h('div', { class: 'set-row-info' },
        h('div', { class: 'set-row-label', text: t('set.backdrop') }),
        h('div', { class: 'set-row-desc', text: isWin11 ? t('set.backdrop.effective', { value: store.state.system.effectiveBackdrop }) : t('set.backdrop.win11Hint') }),
      ),
      segControl([
        { value: 'auto', label: t('set.backdrop.auto') },
        { value: 'mica', label: t('set.backdrop.mica') },
        { value: 'acrylic', label: t('set.backdrop.acrylic') },
        { value: 'off', label: t('set.backdrop.off') },
      ], s.backdrop, (v) => { void settingsSet({ backdrop: v }); }),
    ),
  ));

  // New tab customization
  const fileInput = h('input', { attrs: { type: 'file', accept: 'image/png,image/jpeg,image/webp,image/bmp', hidden: 'true' } });
  fileInput.addEventListener('change', () => {
    const f = fileInput.files?.[0];
    if (!f) return;
    if (f.size > 6 * 1024 * 1024) { toastError(t('toast.bgImageTooLarge')); return; }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        void settingsSet({ newtabBackground: 'custom', newtabBgImage: reader.result }).then(() => toastSuccess(t('toast.imageUpdated')));
      }
    };
    reader.readAsDataURL(f);
  });

  body.appendChild(h('div', { class: 'set-card' },
    h('div', { class: 'set-card-head' }, h('h3', { text: t('set.nt.blocks') }), h('p', { text: t('set.nt.blocksDesc') })),
    h('div', { class: 'set-row' },
      h('div', { class: 'set-row-info' }, h('div', { class: 'set-row-label', text: t('set.nt.layout') })),
      segControl([
        { value: 'center', label: t('set.nt.layout.center') },
        { value: 'top', label: t('set.nt.layout.top') },
        { value: 'minimal', label: t('set.nt.layout.minimal') },
      ], s.newtabLayout, (v) => { void settingsSet({ newtabLayout: v }); }),
    ),
    h('div', { class: 'set-row' },
      h('div', { class: 'set-row-info' }, h('div', { class: 'set-row-label', text: t('set.nt.background') })),
      segControl([
        { value: 'default', label: t('set.nt.bg.default') },
        { value: 'wallpaper', label: t('set.nt.bg.wallpaper') },
        { value: 'custom', label: t('set.nt.bg.custom') },
        { value: 'accent', label: t('set.nt.bg.accent') },
      ], s.newtabBackground, (v) => { void settingsSet({ newtabBackground: v }); }),
    ),
    h('div', { class: 'set-row' },
      h('div', { class: 'set-row-info' }, h('div', { class: 'set-row-label', text: t('set.nt.bgImage') })),
      h('div', { class: 'set-row-ctrl' },
        fileInput,
        h('button', { class: 'btn btn-sm', attrs: { type: 'button' }, on: { click: () => fileInput.click() } }, icon('image', 13), t('set.nt.chooseImage')),
        s.newtabBgImage ? h('button', { class: 'btn btn-sm', attrs: { type: 'button' }, on: { click: () => { void settingsSet({ newtabBgImage: '', newtabBackground: 'default' }).then(() => toastSuccess(t('toast.imageRemoved'))); } } }, t('set.nt.removeImage')) : null,
      ),
    ),
    rangeRow(t('set.nt.brightness'), '', s.newtabBrightness, 0.3, 1.2, 0.05, '×', (v) => { void settingsSet({ newtabBrightness: v }); }),
    toggleRow(t('set.nt.showClock'), '', s.newtabShowClock, (v) => { void settingsSet({ newtabShowClock: v }); }),
    toggleRow(t('set.nt.showDate'), '', s.newtabShowDate, (v) => { void settingsSet({ newtabShowDate: v }); }),
    toggleRow(t('set.nt.showSearch'), '', s.newtabShowSearch, (v) => { void settingsSet({ newtabShowSearch: v }); }),
    toggleRow(t('set.nt.showFrequent'), '', s.newtabShowFrequent, (v) => { void settingsSet({ newtabShowFrequent: v }); }),
    toggleRow(t('set.nt.showBookmarks'), '', s.newtabShowBookmarks, (v) => { void settingsSet({ newtabShowBookmarks: v }); }),
    toggleRow(t('set.nt.showRecent'), '', s.newtabShowRecent, (v) => { void settingsSet({ newtabShowRecent: v }); }),
  ));
}

function renderSearch(body: HTMLElement, s: Settings): void {
  const engines: SearchEngine[] = ['google', 'bing', 'brave', 'duckduckgo', 'custom'];
  const grid = h('div', { class: 'engine-grid' });
  engines.forEach((e) => {
    grid.appendChild(h('button', {
      class: 'engine-card' + (s.searchEngine === e ? ' is-active' : ''),
      attrs: { type: 'button' },
      on: { click: () => { void settingsSet({ searchEngine: e }); } },
    },
      h('strong', { text: t('set.search.' + e) }),
      h('span', { text: t('set.search.desc.' + e) }),
    ));
  });

  const urlInp = h('input', {
    class: 'input',
    attrs: { type: 'text', value: s.customSearchUrl, placeholder: 'https://www.google.com/search?q=%s' },
  });
  body.appendChild(h('div', { class: 'set-card' },
    h('div', { class: 'set-card-head' }, h('h3', { text: t('set.search.engine') }), h('p', { text: t('set.search.engineDesc') })),
    grid,
    h('div', { class: 'set-row' },
      h('div', { class: 'set-row-info' },
        h('div', { class: 'set-row-label', text: t('set.search.customUrl') }),
        h('div', { class: 'set-row-desc', text: t('set.search.customUrlHint') }),
      ),
      h('div', { class: 'set-row-ctrl', style: { width: '100%' } },
        urlInp,
        h('button', {
          class: 'btn btn-primary btn-sm',
          attrs: { type: 'button' },
          on: {
            click: () => {
              const v = urlInp.value.trim();
              if (!/^https?:\/\//i.test(v) || !v.includes('%s')) {
                toastError(t('set.search.customUrlInvalid'));
                return;
              }
              void settingsSet({ customSearchUrl: v, searchEngine: 'custom' }).then((ok) => {
                if (ok) toastSuccess(t('toast.customSearchSaved'));
              });
            },
          },
        }, t('set.search.customUrlSave')),
      ),
    ),
    toggleRow(t('set.search.suggestions'), t('set.search.suggestionsDesc'), s.searchSuggestions, (v) => { void settingsSet({ searchSuggestions: v }); }),
  ));
}

function renderTabs(body: HTMLElement, s: Settings): void {
  const modeVal = !s.sidebarVisible ? 'hidden' : (s.sidebarCollapsed ? 'collapsed' : 'show');
  body.appendChild(h('div', { class: 'set-card' },
    h('div', { class: 'set-row' },
      h('div', { class: 'set-row-info' }, h('div', { class: 'set-row-label', text: t('set.sidebar.mode') }), h('div', { class: 'set-row-desc', text: t('set.sidebar.desc') })),
      segControl([
        { value: 'show', label: t('set.sidebar.show') },
        { value: 'collapsed', label: t('set.sidebar.collapsed') },
        { value: 'hidden', label: t('set.sidebar.hidden') },
      ], modeVal, (v) => {
        if (v === 'hidden') void settingsSet({ sidebarVisible: false });
        else if (v === 'collapsed') void settingsSet({ sidebarVisible: true, sidebarCollapsed: true });
        else void settingsSet({ sidebarVisible: true, sidebarCollapsed: false });
      }),
    ),
    rangeRow(t('set.sidebar.width'), t('set.sidebar.widthHint'), s.sidebarWidth, 200, 340, 4, 'px', (v) => { void settingsSet({ sidebarWidth: v }); }),
    toggleRow(t('set.tabs.bookmarksBar'), t('set.tabs.bookmarksBarDesc'), s.bookmarksBar, (v) => { void settingsSet({ bookmarksBar: v }); }),
    toggleRow(t('set.tabs.restore'), t('set.tabs.restoreDesc'), s.restoreSession, (v) => { void settingsSet({ restoreSession: v }); }),
  ));
}

function renderBookmarksSection(body: HTMLElement, s: Settings): void {
  body.appendChild(h('div', { class: 'set-card' },
    toggleRow(t('set.bm.bar'), '', s.bookmarksBar, (v) => { void settingsSet({ bookmarksBar: v }); }),
    h('div', { class: 'set-row' },
      h('div', { class: 'set-row-info' }, h('div', { class: 'set-row-label', text: t('set.bm.count', { n: store.state.bookmarks.length, m: store.state.folders.length }) })),
      h('button', { class: 'btn btn-primary btn-sm', attrs: { type: 'button' }, on: { click: () => { void openInternal('bookmarks'); } } }, icon('bookmark', 14), t('set.bm.openManager')),
    ),
  ));
}

function renderHistorySection(body: HTMLElement): void {
  const clearRange = async (range: 'hour' | 'day' | 'week' | 'all') => {
    if (range === 'all') {
      const ok = await confirmDialog({ title: t('set.hist.clearAllConfirm'), message: t('set.hist.clearAllConfirmDesc'), danger: true });
      if (!ok) return;
    }
    const r = await callApi('history.clear', { range });
    if (r !== null) toastSuccess(t('toast.historyCleared'));
  };
  body.appendChild(h('div', { class: 'set-card' },
    h('div', { class: 'set-row' },
      h('div', { class: 'set-row-info' }, h('div', { class: 'set-row-label', text: t('set.hist.count', { n: store.state.history.length }) })),
      h('button', { class: 'btn btn-primary btn-sm', attrs: { type: 'button' }, on: { click: () => { void openInternal('history'); } } }, icon('clock', 14), t('set.hist.open')),
    ),
    h('div', { class: 'set-row' },
      h('div', { class: 'set-row-info' }, h('div', { class: 'set-row-label', text: t('set.hist.clearTitle') }), h('div', { class: 'set-row-desc', text: t('set.hist.clearDesc') })),
      h('div', { class: 'set-row-ctrl' },
        h('button', { class: 'btn btn-sm', attrs: { type: 'button' }, on: { click: () => { void clearRange('hour'); } } }, t('set.hist.clearHour')),
        h('button', { class: 'btn btn-sm', attrs: { type: 'button' }, on: { click: () => { void clearRange('day'); } } }, t('set.hist.clearDay')),
        h('button', { class: 'btn btn-sm', attrs: { type: 'button' }, on: { click: () => { void clearRange('week'); } } }, t('set.hist.clearWeek')),
        h('button', { class: 'btn btn-sm btn-danger', attrs: { type: 'button' }, on: { click: () => { void clearRange('all'); } } }, t('set.hist.clearAll')),
      ),
    ),
  ));
}

function renderDownloadsSection(body: HTMLElement, s: Settings): void {
  body.appendChild(h('div', { class: 'set-card' },
    h('div', { class: 'set-row' },
      h('div', { class: 'set-row-info' },
        h('div', { class: 'set-row-label', text: t('set.dl.folder') }),
        h('div', { class: 'set-row-desc', text: s.downloadDir || store.state.system.defaultDownloadDir }),
      ),
      h('div', { class: 'set-row-ctrl' },
        h('button', { class: 'btn btn-sm', attrs: { type: 'button' }, on: { click: () => { void callApi('downloads.revealDefaultFolder', {}); } } }, icon('folder-open', 13), t('set.dl.openFolder')),
        h('button', { class: 'btn btn-sm btn-primary', attrs: { type: 'button' }, on: { click: () => { void callApi<{ path: string }>('downloads.chooseFolder', {}).then((r) => { if (r?.path) toastSuccess(t('toast.downloadFolderChanged')); }); } } }, t('set.dl.choose')),
      ),
    ),
    toggleRow(t('set.dl.ask'), t('set.dl.askDesc'), s.askDownloadDir, (v) => { void settingsSet({ askDownloadDir: v }); }),
    h('div', { class: 'set-row' },
      h('span', { text: t('set.dl.openPage') }),
      h('button', { class: 'btn btn-sm', attrs: { type: 'button' }, on: { click: () => { void openInternal('downloads'); } } }, icon('download', 13), t('set.dl.openPage')),
    ),
  ));
}

function renderPrivacySection(body: HTMLElement, s: Settings): void {
  const chosen = new Set<ClearType>(['cache', 'cookies', 'history']);
  const types: ClearType[] = ['cache', 'cookies', 'history', 'downloads', 'storage'];
  const list = h('div', { class: 'clear-list' });
  const btn = h('button', { class: 'btn btn-danger btn-sm', attrs: { type: 'button' } });
  const updateBtn = () => { btn.textContent = t('clear.selected', { n: chosen.size }); };
  types.forEach((tp) => {
    const chk = h('input', { attrs: { type: 'checkbox' } });
    chk.checked = chosen.has(tp);
    chk.addEventListener('change', () => {
      if (chk.checked) chosen.add(tp);
      else chosen.delete(tp);
      updateBtn();
    });
    list.appendChild(h('label', { class: 'clear-item' },
      chk,
      h('div', { class: 'set-row-info' },
        h('div', { class: 'set-row-label', text: t('clear.' + tp) }),
        h('div', { class: 'set-row-desc', text: t('clear.' + tp + 'Desc') }),
      ),
    ));
  });
  updateBtn();
  btn.addEventListener('click', async () => {
    if (chosen.size === 0) { toastInfo(t('toast.nothingToClear')); return; }
    const arr = [...chosen];
    const ok = await confirmDialog({
      title: t('clear.confirmTitle'),
      message: t('clear.confirmDesc', { items: arr.map((x) => t('clear.' + x)).join(', ') }),
      danger: true,
      confirmLabel: t('common.delete'),
    });
    if (!ok) return;
    const r = await callApi('privacy.clear', { types: arr });
    if (r !== null) toastSuccess(t('clear.done'));
  });

  body.appendChild(h('div', { class: 'set-card' },
    toggleRow(t('set.priv.dnt'), t('set.priv.dntDesc'), s.doNotTrack, (v) => { void settingsSet({ doNotTrack: v }); }),
  ));

  body.appendChild(h('div', { class: 'set-card' },
    h('div', { class: 'set-card-head' }, h('h3', { text: t('set.priv.clearTitle') }), h('p', { text: t('set.priv.clearDesc') })),
    list,
    h('div', { class: 'set-row', style: { justifyContent: 'flex-end' } }, btn),
  ));

  // Permissions list
  const permList = h('div', { class: 'clear-list' });
  const loadPerms = () => {
    clear(permList);
    api.call<{ items: PermissionEntry[] }>('permissions.list', {}).then((res) => {
      const items = res?.items ?? [];
      if (items.length === 0) {
        permList.appendChild(h('div', { class: 'set-row-desc', style: { padding: '8px 0' }, text: t('set.priv.permsEmpty') }));
        return;
      }
      items.forEach((p) => {
        const desc = Object.entries(p.permissions).map(([k, v]) => `${k}: ${v}`).join(' · ');
        permList.appendChild(h('div', { class: 'clear-item' },
          h('div', { class: 'set-row-info' },
            h('div', { class: 'set-row-label', text: p.origin }),
            h('div', { class: 'set-row-desc', text: `${desc} · ${t('set.priv.updated', { date: formatDateShort(p.updatedAt, s.language) })}` }),
          ),
          h('button', {
            class: 'btn btn-sm',
            attrs: { type: 'button' },
            on: { click: () => { void callApi('permissions.revoke', { origin: p.origin }).then(() => { toastSuccess(t('toast.permissionRevoked', { origin: p.origin })); loadPerms(); }); } },
          }, t('set.priv.revoke')),
        ));
      });
    }).catch((e) => {
      permList.appendChild(h('div', { class: 'set-row-desc', text: t('set.priv.loadFailed', { message: errorMessage(e) }) }));
    });
  };
  loadPerms();
  body.appendChild(h('div', { class: 'set-card' },
    h('div', { class: 'set-card-head', style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center' } },
      h('div', null, h('h3', { text: t('set.priv.permsTitle') }), h('p', { text: t('set.priv.permsDesc') })),
      h('button', { class: 'btn btn-sm', attrs: { type: 'button' }, on: { click: () => { void callApi('permissions.revokeAll', {}).then(() => { toastSuccess(t('toast.permissionsRevokedAll')); loadPerms(); }); } } }, t('set.priv.revokeAll')),
    ),
    permList,
  ));
}

function renderPerformanceSection(body: HTMLElement, s: Settings, hwActive: boolean): void {
  body.appendChild(h('div', { class: 'set-card' },
    toggleRow(t('set.perf.reduced'), t('set.perf.reducedDesc'), s.reducedEffects, (v) => { void settingsSet({ reducedEffects: v }); }),
    toggleRow(t('set.perf.animations'), t('set.perf.animationsDesc'), s.animations, (v) => { void settingsSet({ animations: v }); }),
    toggleRow(t('set.perf.hw'), t('set.perf.hwDesc'), s.hardwareAcceleration, (v) => { void settingsSet({ hardwareAcceleration: v }); }),
    s.hardwareAcceleration !== hwActive ? h('div', { class: 'set-row' },
      h('span', { class: 'badge badge-warning', text: t('set.perf.restartNotice') }),
      h('button', {
        class: 'btn btn-sm btn-primary',
        attrs: { type: 'button' },
        on: {
          click: async () => {
            const ok = await confirmDialog({ title: t('set.perf.restartConfirm'), message: t('set.perf.restartConfirmDesc') });
            if (ok) void callApi('app.restart', {});
          },
        },
      }, t('set.perf.restartNow')),
    ) : null,
  ));
}

function renderLanguageSection(body: HTMLElement, s: Settings): void {
  body.appendChild(h('div', { class: 'set-card' },
    h('div', { class: 'set-row' },
      h('div', { class: 'set-row-info' },
        h('div', { class: 'set-row-label', text: t('set.lang.title') }),
        h('div', { class: 'set-row-desc', text: t('set.lang.desc') }),
      ),
      segControl([
        { value: 'vi', label: t('set.lang.vi') },
        { value: 'en', label: t('set.lang.en') },
      ], s.language === 'en' ? 'en' : 'vi', (v) => {
        void settingsSet({ language: v }).then((ok) => { if (ok) toastSuccess(t('toast.languageChanged')); });
      }),
    ),
    h('div', { class: 'set-row' },
      h('span', { class: 'set-row-desc', text: t('set.lang.note') }),
    ),
  ));
}

function renderAboutSection(body: HTMLElement): void {
  const sys = store.state.system;
  body.appendChild(h('div', { class: 'set-card' },
    h('div', { class: 'set-row' }, h('span', { text: t('set.about.version') }), h('span', { text: sys.appVersion })),
    h('div', { class: 'set-row' }, h('span', { text: t('set.about.engine') }), h('span', { text: `CEF ${sys.cefVersion} · ${sys.chromiumVersion}` })),
    h('div', { class: 'set-row' }, h('span', { text: t('set.about.dataDir') }), h('span', { text: sys.dataDir })),
    h('div', { class: 'set-row' }, h('span', { text: t('set.about.licenses') }), h('span', { text: t('set.about.licensesValue') })),
    h('div', { class: 'set-row' },
      h('button', { class: 'btn btn-sm btn-primary', attrs: { type: 'button' }, on: { click: () => { void openInternal('about'); } } }, icon('info', 14), t('set.about.openPage')),
      h('button', { class: 'btn btn-sm', attrs: { type: 'button' }, on: { click: () => { void settingsSet({ onboardingDone: false }); } } }, icon('spark', 14), t('set.about.replay')),
    ),
  ));
}
