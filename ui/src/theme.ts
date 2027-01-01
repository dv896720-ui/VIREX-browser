// Hệ thống biến CSS: tính bảng màu từ Settings + Layout + Wallpaper + System rồi áp lên <html>.
import type { Layout, Settings, SystemInfo, WallpaperInfo } from './types';
import { clamp, contrastText, hexToRgb, luminance, mix, rgbaStr, rgbTriplet } from './util';
import { BOOKMARKS_H, EDGE, SIDEBAR_COLLAPSED_W, TABBAR_H, TOOLBAR_H } from './defaults';
import { resolveThemeVariant } from './colorThemes';

export type ResolvedMode = 'light' | 'dark' | 'custom';

export interface ThemeInput {
  settings: Settings;
  layout: Layout;
  wallpaper: WallpaperInfo;
  system: SystemInfo;
  systemTheme: 'light' | 'dark';
}

export function resolvedMode(theme: Settings['theme'], systemTheme: 'light' | 'dark'): ResolvedMode {
  if (theme === 'custom') return 'custom';
  if (theme === 'dark') return 'dark';
  if (theme === 'light') return 'light';
  return systemTheme === 'dark' ? 'dark' : 'light';
}

export function blurPx(s: Settings): number {
  if (s.reducedEffects) return 0;
  switch (s.blur) {
    case 'off': return 0;
    case 'light': return 6;
    case 'medium': return 14;
    case 'strong': return 24;
    case 'custom': return clamp(s.blurIntensity, 0, 40);
    default: return 14;
  }
}

export function backdropOn(s: Settings, system: SystemInfo): boolean {
  return system.effectiveBackdrop !== 'none' && !s.reducedEffects;
}

export function animMs(s: Settings): number {
  if (!s.animations || s.reducedEffects) return 0;
  return Math.round(160 / clamp(s.animationSpeed || 1, 0.5, 2));
}

interface BasePalette {
  dark: boolean;
  bg: string;        // nền chrome
  surface: string;   // bề mặt nổi (thẻ đang chọn, popover, thẻ card)
  surface2: string;
  page: string;      // nền trang nội bộ
  text: string;
  text2: string;
  text3: string;
}

function basePalette(s: Settings, mode: ResolvedMode): BasePalette {
  if (mode === 'custom') {
    const bg = s.customBg;
    const surface = s.customSurface;
    const text = s.customText;
    const dark = luminance(bg) < 0.42;
    return {
      dark,
      bg,
      surface,
      surface2: dark ? mix(surface, '#ffffff', 0.05) : mix(surface, text, 0.04),
      page: dark ? mix(bg, '#000000', 0.16) : mix(bg, surface, 0.42),
      text,
      text2: mix(text, bg, 0.34),
      text3: mix(text, bg, 0.42),
    };
  }
  if (mode === 'dark') {
    const { variant } = resolveThemeVariant(true);
    return {
      dark: true,
      bg: variant.bg,
      surface: variant.surface,
      surface2: mix(variant.surface, '#ffffff', 0.05),
      page: mix(variant.bg, '#000000', 0.2),
      text: variant.text,
      text2: mix(variant.text, variant.bg, 0.32),
      text3: mix(variant.text, variant.bg, 0.42),
    };
  }
  const { variant } = resolveThemeVariant(false);
  return {
    dark: false,
    bg: variant.bg,
    surface: variant.surface,
    surface2: mix(variant.surface, variant.text, 0.045),
    page: mix(variant.bg, variant.surface, 0.55),
    text: variant.text,
    text2: mix(variant.text, variant.bg, 0.34),
    text3: mix(variant.text, variant.bg, 0.38),
  };
}

export function applyTheme(input: ThemeInput): void {
  const root = document.documentElement;
  const s = input.settings;
  const l = input.layout;
  const mode = resolvedMode(s.theme, input.systemTheme);
  const p = basePalette(s, mode);
  const dark = p.dark;
  const accent = s.accent;

  // Chrome luôn đục để không lấy hình nền Desktop Windows làm nền/blur.
  // Blur thật chỉ áp dụng cho menu/dropdown/gợi ý trên nội dung nội bộ của VIREX.
  const translucent = false;
  const chromeAlpha = 1;

  // Pha màu hình nền vào chrome khi bật wallpaperInUi và có hình nền.
  let chromeHex = p.bg;
  const wpOn = s.wallpaperInUi && input.wallpaper.active && input.wallpaper.colors.length > 0;
  if (wpOn) {
    const tint = input.wallpaper.colors[0];
    chromeHex = mix(p.bg, tint, dark ? 0.1 : 0.16);
  }
  const textRgb = hexToRgb(p.text) ?? { r: 0, g: 0, b: 0 };
  const tr = `${textRgb.r}, ${textRgb.g}, ${textRgb.b}`;
  const a = (v: number) => `rgba(${tr}, ${v})`;

  const set = (name: string, value: string) => root.style.setProperty(name, value);

  // Thuộc tính
  root.dataset.theme = mode;
  root.dataset.mode = dark ? 'dark' : 'light';
  root.dataset.themeMode = s.theme;
  root.dataset.density = s.density;
  root.dataset.backdrop = translucent ? input.system.effectiveBackdrop : 'none';
  root.dataset.anim = animMs(s) > 0 ? 'on' : 'off';
  root.dataset.windowActive = l.active === false ? '0' : '1';
  root.dataset.wallpaper = wpOn ? 'on' : 'off';
  root.style.colorScheme = dark ? 'dark' : 'light';

  // Màu nhấn
  set('--accent', accent);
  set('--accent-rgb', rgbTriplet(accent));
  set('--accent-hover', dark ? mix(accent, '#ffffff', 0.14) : mix(accent, '#000000', 0.1));
  set('--accent-active', dark ? mix(accent, '#000000', 0.1) : mix(accent, '#000000', 0.2));
  set('--accent-soft', rgbaStr(accent, dark ? 0.22 : 0.11));
  set('--accent-soft-2', rgbaStr(accent, dark ? 0.34 : 0.18));
  set('--accent-contrast', contrastText(accent));
  set('--accent-text', dark ? mix(accent, '#ffffff', 0.45) : accent);
  set('--accent-border', rgbaStr(accent, dark ? 0.55 : 0.42));

  // Nền & bề mặt
  const { variant: tv } = resolveThemeVariant(dark);
  const tabbarHex = wpOn ? mix(tv.tabbar, input.wallpaper.colors[0], dark ? 0.1 : 0.16) : (mode === 'custom' ? p.bg : tv.tabbar);
  const sideHex = wpOn
    ? mix(tv.sidebar, input.wallpaper.colors[Math.min(1, input.wallpaper.colors.length - 1)], dark ? 0.12 : 0.18)
    : (mode === 'custom' ? p.bg : tv.sidebar);
  const btnHex = mode === 'custom' ? mix(p.surface, p.text, dark ? 0.08 : 0.05) : tv.button;

  set('--bg-chrome', rgbaStr(chromeHex, chromeAlpha));
  set('--bg-chrome-solid', chromeHex);
  set('--bg-tabbar', rgbaStr(tabbarHex, chromeAlpha));
  set('--bg-sidebar', rgbaStr(sideHex, chromeAlpha));
  set('--bg-toolbar', rgbaStr(chromeHex, chromeAlpha));
  set('--bg-btn', btnHex);
  set('--bg-btn-hover', dark ? mix(btnHex, '#ffffff', 0.09) : mix(btnHex, '#000000', 0.06));
  set('--bg-btn-active', dark ? mix(btnHex, '#ffffff', 0.15) : mix(btnHex, '#000000', 0.11));
  const tabActiveHex = dark ? mix(p.surface, chromeHex, 0.12) : p.surface;
  set('--bg-tab-active', translucent ? rgbaStr(tabActiveHex, 0.94) : tabActiveHex);
  set('--bg-tab-hover', a(dark ? 0.06 : 0.045));
  const popHex = dark ? mix(p.surface, chromeHex, 0.15) : mix(p.surface, p.bg, 0.12);
  set('--bg-popover', popHex);
  set('--bg-popover-solid', popHex);
  set('--bg-popover-blur', rgbaStr(popHex, 0.9));
  set('--bg-page', p.page);
  set('--bg-surface', p.surface);
  set('--bg-surface-2', p.surface2);
  set('--bg-surface-3', dark ? mix(p.surface2, '#ffffff', 0.06) : mix(p.surface2, p.text, 0.05));
  set('--bg-input', dark ? a(0.065) : a(0.05));
  set('--bg-input-focus', p.surface);
  set('--bg-hover', a(dark ? 0.07 : 0.055));
  set('--bg-active', a(dark ? 0.12 : 0.09));
  set('--bg-selected', rgbaStr(accent, dark ? 0.2 : 0.1));
  set('--bg-chip', a(dark ? 0.08 : 0.06));
  set('--bg-overlay', dark ? 'rgba(5, 8, 12, 0.62)' : 'rgba(15, 23, 42, 0.38)');

  // Chữ
  set('--text', p.text);
  set('--text-2', p.text2);
  set('--text-3', p.text3);
  set('--text-on-accent', contrastText(accent));

  // Viền
  set('--border', a(dark ? 0.11 : 0.1));
  set('--border-strong', a(dark ? 0.2 : 0.17));
  set('--border-faint', a(dark ? 0.06 : 0.06));
  set('--divider', a(dark ? 0.08 : 0.08));

  // Trạng thái
  set('--danger', dark ? '#f07a7a' : '#cf3f3f');
  set('--danger-hover', dark ? '#f79595' : '#b83232');
  set('--danger-soft', dark ? 'rgba(240, 122, 122, 0.16)' : 'rgba(207, 63, 63, 0.1)');
  set('--danger-contrast', '#ffffff');
  set('--success', dark ? '#55c08d' : '#1f7a4f');
  set('--success-soft', dark ? 'rgba(85, 192, 141, 0.16)' : 'rgba(31, 122, 79, 0.1)');
  set('--warning', dark ? '#e2ab52' : '#8f5b10');
  set('--warning-soft', dark ? 'rgba(226, 171, 82, 0.16)' : 'rgba(143, 91, 16, 0.11)');

  // Bóng
  const shadowRgb = dark ? '0, 0, 0' : rgbTriplet(mix(p.text, '#000000', 0.55));
  set('--shadow-rgb', shadowRgb);
  set('--shadow-alpha', (clamp(s.shadow, 0, 100) / 100 * (dark ? 0.5 : 0.3)).toFixed(3));
  set('--shadow-alpha-strong', (clamp(s.shadow, 0, 100) / 100 * (dark ? 0.72 : 0.46)).toFixed(3));

  // Bo góc
  const r = clamp(s.radius, 0, 20);
  set('--radius', r + 'px');
  set('--radius-xs', Math.max(0, Math.round(r * 0.35)) + 'px');
  set('--radius-sm', Math.max(0, Math.round(r * 0.65)) + 'px');
  set('--radius-lg', Math.round(r + 4) + 'px');
  set('--radius-xl', Math.round(r + 10) + 'px');

  // Làm mờ & chuyển động
  set('--blur', blurPx(s) + 'px');
  set('--blur-side', Math.round(blurPx(s) * 0.6) + 'px');
  const ms = animMs(s);
  set('--anim-ms', ms + 'ms');
  set('--anim-fast', Math.max(100, Math.round(ms * 0.6)) + 'ms');
  set('--anim-slow', Math.min(260, Math.max(180, Math.round(ms * 1.5))) + 'ms');

  // Mật độ
  const space = s.density === 'compact' ? 0.88 : s.density === 'spacious' ? 1.14 : 1;
  set('--space', String(space));

  // Bố cục (từ layout của Rust; thiếu thì tự tính)
  const sideW = typeof l.sidebarW === 'number' ? l.sidebarW : (!s.sidebarVisible ? 0 : (s.sidebarCollapsed ? SIDEBAR_COLLAPSED_W : s.sidebarWidth));
  set('--side-w', Math.max(0, sideW) + 'px');
  set('--tabbar-h', (l.tabbarH || TABBAR_H) + 'px');
  set('--toolbar-h', (l.toolbarH || TOOLBAR_H) + 'px');
  set('--bm-h', (l.bookmarksH ?? (s.bookmarksBar ? BOOKMARKS_H : 0)) + 'px');
  set('--edge', EDGE + 'px');
  if (l.width) set('--win-w', l.width + 'px');
  if (l.height) set('--win-h', l.height + 'px');

  // Nền trong suốt khi xem trang web (chỉ dùng cho gợi ý/tiện ích nếu cần)
  set('--content-x', (l.content?.x ?? sideW) + 'px');
  set('--content-y', (l.content?.y ?? 0) + 'px');
  set('--content-w', (l.content?.w ?? 0) + 'px');
  set('--content-h', (l.content?.h ?? 0) + 'px');
}
