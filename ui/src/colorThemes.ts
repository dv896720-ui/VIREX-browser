// Hệ thống Chủ đề màu (Color Themes) tập trung cho VIREX Browser V2.0.
// Gồm 10 chủ đề có sẵn (mặc định: VIREX Blue #3366CC) + chủ đề cá nhân (lưu, đổi tên, sửa, xoá).
// Mỗi chủ đề đều hỗ trợ Sáng / Tối / Theo hệ thống và tuỳ chỉnh màu nhấn, nền, thanh tab, sidebar, nút.
import type { Settings } from './types';
import { mix, normalizeHex, uid } from './util';

export interface ThemeVariant {
  bg: string;
  surface: string;
  tabbar: string;
  sidebar: string;
  button: string;
  text: string;
}

export interface ColorTheme {
  id: string;
  name: string;
  accent: string;
  light: ThemeVariant;
  dark: ThemeVariant;
  custom?: boolean;
}

export interface ThemeOverrides {
  activeThemeId: string;
  useCustomColors: boolean;
  bgColor: string;
  tabbarColor: string;
  sidebarColor: string;
  buttonColor: string;
}

const STORAGE_THEMES = 'virex.colorThemes.v1';
const STORAGE_STATE = 'virex.colorThemeState.v1';

export const PRESET_THEMES: ColorTheme[] = [
  {
    id: 'virex-blue',
    name: 'VIREX Blue',
    accent: '#3366CC',
    light: { bg: '#EDF1F7', surface: '#FFFFFF', tabbar: '#E6ECF5', sidebar: '#EBF0F7', button: '#E0E7F2', text: '#142033' },
    dark: { bg: '#161C26', surface: '#1F2735', tabbar: '#121821', sidebar: '#151B25', button: '#263042', text: '#E9EEF6' },
  },
  {
    id: 'ocean',
    name: 'Ocean',
    accent: '#0E7C99',
    light: { bg: '#EBF3F6', surface: '#FFFFFF', tabbar: '#E1EEF2', sidebar: '#E6F1F5', button: '#D8EAEF', text: '#11252C' },
    dark: { bg: '#122026', surface: '#1A2D35', tabbar: '#0F1B20', sidebar: '#122026', button: '#213842', text: '#E6F2F5' },
  },
  {
    id: 'emerald',
    name: 'Emerald',
    accent: '#15805D',
    light: { bg: '#ECF4F0', surface: '#FFFFFF', tabbar: '#E2EEE8', sidebar: '#E7F1EC', button: '#D9EAE1', text: '#122820' },
    dark: { bg: '#13201B', surface: '#1B2D26', tabbar: '#101B17', sidebar: '#13201B', button: '#22382F', text: '#E7F3EE' },
  },
  {
    id: 'forest',
    name: 'Forest',
    accent: '#3E6B48',
    light: { bg: '#EFF2EE', surface: '#FFFFFF', tabbar: '#E5EAE3', sidebar: '#EAEFE8', button: '#DCE4D9', text: '#1B261D' },
    dark: { bg: '#161D17', surface: '#202921', tabbar: '#121813', sidebar: '#161D17', button: '#28342A', text: '#E9EFE9' },
  },
  {
    id: 'purple',
    name: 'Purple',
    accent: '#6C54B8',
    light: { bg: '#F1EFF7', surface: '#FFFFFF', tabbar: '#E8E4F3', sidebar: '#ECE9F5', button: '#E0DBF0', text: '#1F1A30' },
    dark: { bg: '#1A1726', surface: '#252136', tabbar: '#151320', sidebar: '#1A1726', button: '#2F2944', text: '#EEEAF7' },
  },
  {
    id: 'rose',
    name: 'Rose',
    accent: '#BE4B73',
    light: { bg: '#F6EFF2', surface: '#FFFFFF', tabbar: '#EFE3E8', sidebar: '#F3E8ED', button: '#E9D9E0', text: '#2B1820' },
    dark: { bg: '#22171B', surface: '#2F2026', tabbar: '#1C1317', sidebar: '#22171B', button: '#3B2830', text: '#F5EAEE' },
  },
  {
    id: 'sunset',
    name: 'Sunset',
    accent: '#C96236',
    light: { bg: '#F7F1EC', surface: '#FFFFFF', tabbar: '#F0E6DE', sidebar: '#F3EBE4', button: '#E9DDD3', text: '#2B1D16' },
    dark: { bg: '#221915', surface: '#2F231E', tabbar: '#1C1411', sidebar: '#221915', button: '#3B2C25', text: '#F5EDE8' },
  },
  {
    id: 'amber',
    name: 'Amber',
    accent: '#B07B1A',
    light: { bg: '#F6F3EB', surface: '#FFFFFF', tabbar: '#EEE9DB', sidebar: '#F2EDE1', button: '#E7E0CD', text: '#282213' },
    dark: { bg: '#201C13', surface: '#2C271B', tabbar: '#1A1710', sidebar: '#201C13', button: '#383122', text: '#F4EFE4' },
  },
  {
    id: 'monochrome',
    name: 'Monochrome',
    accent: '#3C424D',
    light: { bg: '#F0F1F2', surface: '#FFFFFF', tabbar: '#E6E7E9', sidebar: '#ECECEE', button: '#DCDEDF', text: '#181A1D' },
    dark: { bg: '#18191B', surface: '#232427', tabbar: '#141517', sidebar: '#18191B', button: '#2E3034', text: '#ECEEEF' },
  },
  {
    id: 'slate',
    name: 'Slate',
    accent: '#4A6482',
    light: { bg: '#EEF1F4', surface: '#FFFFFF', tabbar: '#E3E8EE', sidebar: '#E8ECF1', button: '#D9E0E8', text: '#19222C' },
    dark: { bg: '#171D23', surface: '#212932', tabbar: '#13181E', sidebar: '#171D23', button: '#2A343F', text: '#E8EDF2' },
  },
];

export const DEFAULT_THEME_ID = 'virex-blue';

function safeRead<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function safeWrite(key: string, value: unknown): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* ignore storage errors */
  }
}

export function loadCustomThemes(): ColorTheme[] {
  const list = safeRead<unknown[]>(STORAGE_THEMES, []);
  if (!Array.isArray(list)) return [];
  return list
    .filter((it): it is ColorTheme => {
      if (!it || typeof it !== 'object') return false;
      const o = it as Partial<ColorTheme>;
      return typeof o.id === 'string' && typeof o.name === 'string' && typeof o.accent === 'string' && !!o.light && !!o.dark;
    })
    .map((it) => ({ ...it, custom: true }));
}

export function saveCustomThemes(list: ColorTheme[]): void {
  safeWrite(STORAGE_THEMES, list.map((t) => ({ ...t, custom: true })));
}

export function allThemes(): ColorTheme[] {
  return [...PRESET_THEMES, ...loadCustomThemes()];
}

export function findThemeById(id: string): ColorTheme {
  return allThemes().find((t) => t.id === id) ?? PRESET_THEMES[0];
}

export function loadThemeOverrides(): ThemeOverrides {
  const def = PRESET_THEMES[0].light;
  const raw = safeRead<Partial<ThemeOverrides>>(STORAGE_STATE, {});
  return {
    activeThemeId: typeof raw.activeThemeId === 'string' ? raw.activeThemeId : DEFAULT_THEME_ID,
    useCustomColors: !!raw.useCustomColors,
    bgColor: normalizeHex(raw.bgColor ?? '') ?? def.bg,
    tabbarColor: normalizeHex(raw.tabbarColor ?? '') ?? def.tabbar,
    sidebarColor: normalizeHex(raw.sidebarColor ?? '') ?? def.sidebar,
    buttonColor: normalizeHex(raw.buttonColor ?? '') ?? def.button,
  };
}

export function saveThemeOverrides(o: ThemeOverrides): void {
  safeWrite(STORAGE_STATE, o);
}

/** Trả về bộ màu Light/Dark hiện tại cho theme đang chọn (+ ghi đè tuỳ chỉnh nếu có). */
export function resolveThemeVariant(dark: boolean): { theme: ColorTheme; variant: ThemeVariant; overrides: ThemeOverrides } {
  const overrides = loadThemeOverrides();
  const theme = findThemeById(overrides.activeThemeId);
  const base = dark ? theme.dark : theme.light;
  if (!overrides.useCustomColors) return { theme, variant: base, overrides };
  return {
    theme,
    variant: {
      bg: overrides.bgColor || base.bg,
      surface: base.surface,
      tabbar: overrides.tabbarColor || base.tabbar,
      sidebar: overrides.sidebarColor || base.sidebar,
      button: overrides.buttonColor || base.button,
      text: base.text,
    },
    overrides,
  };
}

/** Tạo chủ đề cá nhân từ cấu hình màu hiện tại. */
export function createCustomTheme(name: string, accent: string, customBg: string, tabbarColor: string, sidebarColor: string, buttonColor: string, isDark: boolean): ColorTheme {
  const acc = normalizeHex(accent) ?? '#3366CC';
  const bg = normalizeHex(customBg) ?? (isDark ? '#161C26' : '#EDF1F7');
  const tb = normalizeHex(tabbarColor) ?? mix(bg, acc, isDark ? 0.08 : 0.06);
  const sb = normalizeHex(sidebarColor) ?? mix(bg, acc, isDark ? 0.06 : 0.04);
  const btn = normalizeHex(buttonColor) ?? mix(bg, isDark ? '#ffffff' : '#000000', isDark ? 0.1 : 0.06);

  const light: ThemeVariant = isDark
    ? {
        bg: mix('#F0F2F6', acc, 0.07),
        surface: '#FFFFFF',
        tabbar: mix('#E6EAF1', acc, 0.09),
        sidebar: mix('#EBF0F6', acc, 0.07),
        button: mix('#DFE5EE', acc, 0.08),
        text: '#162030',
      }
    : {
        bg,
        surface: '#FFFFFF',
        tabbar: tb,
        sidebar: sb,
        button: btn,
        text: '#162030',
      };
  const dark: ThemeVariant = isDark
    ? {
        bg,
        surface: mix(bg, '#ffffff', 0.07),
        tabbar: tb,
        sidebar: sb,
        button: btn,
        text: '#EAEFF6',
      }
    : {
        bg: mix('#151B24', acc, 0.08),
        surface: mix('#1E2633', acc, 0.08),
        tabbar: mix('#11161E', acc, 0.08),
        sidebar: mix('#141A23', acc, 0.08),
        button: mix('#242D3C', acc, 0.08),
        text: '#EAEFF6',
      };
  const theme: ColorTheme = {
    id: uid('theme'),
    name: name.trim() || 'Chủ đề cá nhân',
    accent: acc,
    light,
    dark,
    custom: true,
  };
  const list = loadCustomThemes();
  list.push(theme);
  saveCustomThemes(list);
  return theme;
}

export function renameOrUpdateCustomTheme(id: string, patch: { name?: string; accent?: string; bg?: string; tabbar?: string; sidebar?: string; button?: string }, isDark: boolean): ColorTheme | null {
  const list = loadCustomThemes();
  const idx = list.findIndex((t) => t.id === id);
  if (idx < 0) return null;
  const cur = list[idx];
  const next: ColorTheme = {
    ...cur,
    name: patch.name?.trim() || cur.name,
    accent: normalizeHex(patch.accent ?? '') ?? cur.accent,
    light: isDark ? cur.light : {
      ...cur.light,
      bg: normalizeHex(patch.bg ?? '') ?? cur.light.bg,
      tabbar: normalizeHex(patch.tabbar ?? '') ?? cur.light.tabbar,
      sidebar: normalizeHex(patch.sidebar ?? '') ?? cur.light.sidebar,
      button: normalizeHex(patch.button ?? '') ?? cur.light.button,
    },
    dark: isDark ? {
      ...cur.dark,
      bg: normalizeHex(patch.bg ?? '') ?? cur.dark.bg,
      tabbar: normalizeHex(patch.tabbar ?? '') ?? cur.dark.tabbar,
      sidebar: normalizeHex(patch.sidebar ?? '') ?? cur.dark.sidebar,
      button: normalizeHex(patch.button ?? '') ?? cur.dark.button,
    } : cur.dark,
    custom: true,
  };
  list[idx] = next;
  saveCustomThemes(list);
  return next;
}

export function deleteCustomTheme(id: string): boolean {
  const list = loadCustomThemes();
  const filtered = list.filter((t) => t.id !== id);
  if (filtered.length === list.length) return false;
  saveCustomThemes(filtered);
  const ov = loadThemeOverrides();
  if (ov.activeThemeId === id) {
    saveThemeOverrides({ ...ov, activeThemeId: DEFAULT_THEME_ID, useCustomColors: false });
  }
  return true;
}

/** Patch Settings tương ứng khi chọn 1 ColorTheme. */
export function settingsPatchForTheme(theme: ColorTheme, isDark: boolean): Partial<Settings> {
  const v = isDark ? theme.dark : theme.light;
  return {
    accent: theme.accent,
    customBg: v.bg,
    customSurface: v.surface,
    customText: v.text,
  };
}

export function resetThemeState(): void {
  const def = PRESET_THEMES[0].light;
  saveThemeOverrides({
    activeThemeId: DEFAULT_THEME_ID,
    useCustomColors: false,
    bgColor: def.bg,
    tabbarColor: def.tabbar,
    sidebarColor: def.sidebar,
    buttonColor: def.button,
  });
}
