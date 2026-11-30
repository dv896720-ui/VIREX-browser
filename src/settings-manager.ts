import {
  type ColorPaletteId,
  applyThemeEngine,
  type LiquidGlassSettings,
  type ThemeSettingsPayload
} from "./theme-engine.ts";
import type { SyncClient } from "./sync-client.ts";

export type SearchEngineId =
  | "google"
  | "bing"
  | "duckduckgo"
  | "brave"
  | "ecosia"
  | "yahoo";

export type TabStyle = "rounded" | "floating" | "trapezoid";

export type VirexSettings = {
  version: "1.1.0";
  general: {
    startupBehavior: "newtab" | "restore" | "custom";
    customStartupUrl: string;
    newTabBehavior: "home" | "blank";
  };
  appearance: {
    themeMode: "light" | "dark" | "system";
    paletteId: ColorPaletteId;
    customAccent: string | null;
    fontScale: "small" | "medium" | "large" | "xlarge";
    density: "compact" | "comfortable" | "relaxed";
  };
  elevation: {
    level: number; // 0 - 100
  };
  liquidGlass: LiquidGlassSettings;
  tabs: {
    style: TabStyle;
    closeOnDoubleClick: boolean;
    openNextToActive: boolean;
  };
  browser: {
    searchEngine: SearchEngineId;
    homepageUrl: string;
  };
  downloads: {
    downloadLocation: string;
    askWhereToSave: boolean;
  };
  privacy: {
    saveHistory: boolean;
    doNotTrack: boolean;
  };
  performance: {
    reduceAnimations: boolean;
    reduceVisualEffects: boolean;
    lowEndMode: boolean;
  };
  wallpaper: {
    selectedId: string | null;
  };
};

export const GLASS_PRESETS: Record<"minimal" | "balanced" | "premium", Omit<LiquidGlassSettings, "enabled" | "preset">> = {
  minimal: {
    blur: 8,
    transparency: 88,
    highlight: 25,
    reflection: 20,
    saturation: 110,
    borderBrightness: 60
  },
  balanced: {
    blur: 16,
    transparency: 78,
    highlight: 60,
    reflection: 50,
    saturation: 125,
    borderBrightness: 80
  },
  premium: {
    blur: 24,
    transparency: 68,
    highlight: 85,
    reflection: 80,
    saturation: 140,
    borderBrightness: 100
  }
};

export const DEFAULT_SETTINGS: VirexSettings = {
  version: "1.1.0",
  general: {
    startupBehavior: "newtab",
    customStartupUrl: "https://google.com",
    newTabBehavior: "home"
  },
  appearance: {
    themeMode: "system",
    paletteId: "ocean-blue",
    customAccent: null,
    fontScale: "medium",
    density: "comfortable"
  },
  elevation: {
    level: 50 // Balanced
  },
  liquidGlass: {
    enabled: true,
    blur: 16,
    transparency: 78,
    highlight: 60,
    reflection: 50,
    saturation: 125,
    borderBrightness: 80,
    preset: "balanced"
  },
  tabs: {
    style: "rounded",
    closeOnDoubleClick: false,
    openNextToActive: false
  },
  browser: {
    searchEngine: "google",
    homepageUrl: ""
  },
  downloads: {
    downloadLocation: "~/Downloads",
    askWhereToSave: false
  },
  privacy: {
    saveHistory: true,
    doNotTrack: true
  },
  performance: {
    reduceAnimations: false,
    reduceVisualEffects: false,
    lowEndMode: false
  },
  wallpaper: {
    selectedId: null
  }
};

const SETTINGS_STORAGE_KEY = "virex.settings.v1.1.0";
const LEGACY_STORAGE_KEY = "virex.homepage.wallpaper.v1";

type SettingsListener = (settings: VirexSettings) => void;
const listeners = new Set<SettingsListener>();

let currentSettings: VirexSettings = { ...DEFAULT_SETTINGS };

function deepClone<T>(obj: T): T {
  return JSON.parse(JSON.stringify(obj));
}

function mergeDefaults(parsed: unknown): VirexSettings {
  if (typeof parsed !== "object" || parsed === null) {
    return deepClone(DEFAULT_SETTINGS);
  }

  const p = parsed as Partial<VirexSettings>;
  const base = deepClone(DEFAULT_SETTINGS);

  return {
    version: "1.1.0",
    general: {
      ...base.general,
      ...(p.general || {})
    },
    appearance: {
      ...base.appearance,
      ...(p.appearance || {})
    },
    elevation: {
      ...base.elevation,
      ...(p.elevation || {})
    },
    liquidGlass: {
      ...base.liquidGlass,
      ...(p.liquidGlass || {})
    },
    tabs: {
      ...base.tabs,
      ...(p.tabs || {})
    },
    browser: {
      ...base.browser,
      ...(p.browser || {})
    },
    downloads: {
      ...base.downloads,
      ...(p.downloads || {})
    },
    privacy: {
      ...base.privacy,
      ...(p.privacy || {})
    },
    performance: {
      ...base.performance,
      ...(p.performance || {})
    },
    wallpaper: {
      ...base.wallpaper,
      ...(p.wallpaper || {})
    }
  };
}

export function loadSettings(): VirexSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      currentSettings = mergeDefaults(parsed);
      return currentSettings;
    }

    // Try migration from legacy settings
    const legacyWallpaper = localStorage.getItem(LEGACY_STORAGE_KEY);
    if (legacyWallpaper) {
      currentSettings.wallpaper.selectedId = legacyWallpaper;
    }
  } catch (err) {
    console.error("Failed to read settings from localStorage:", err);
  }

  currentSettings = deepClone(DEFAULT_SETTINGS);
  return currentSettings;
}

export function getSettings(): VirexSettings {
  return currentSettings;
}

export function saveSettings(
  nextSettings: VirexSettings,
  syncClient?: SyncClient | null
): void {
  currentSettings = deepClone(nextSettings);
  try {
    localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(currentSettings));
  } catch (err) {
    console.error("Failed to persist settings to localStorage:", err);
  }

  if (syncClient) {
    void syncClient
      .put("settings", "preferences", currentSettings)
      .catch(err => {
        console.warn("Failed to sync settings record:", err);
      });
  }

  notifyListeners();
}

export function updateSettings(
  mutator: (settings: VirexSettings) => void,
  syncClient?: SyncClient | null
): VirexSettings {
  const clone = deepClone(currentSettings);
  mutator(clone);
  saveSettings(clone, syncClient);
  return currentSettings;
}

export function resetAllSettings(syncClient?: SyncClient | null): VirexSettings {
  // Preserve wallpaper if set
  const currentWallpaper = currentSettings.wallpaper.selectedId;
  const resetState = deepClone(DEFAULT_SETTINGS);
  resetState.wallpaper.selectedId = currentWallpaper;

  saveSettings(resetState, syncClient);
  return currentSettings;
}

export function subscribeSettings(listener: SettingsListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function notifyListeners(): void {
  for (const listener of listeners) {
    try {
      listener(currentSettings);
    } catch (err) {
      console.error("Error in settings listener:", err);
    }
  }
}

export function applySettingsToDOM(
  settings: VirexSettings,
  browserEl?: HTMLElement | null
): { isDark: boolean; accentHex: string } {
  const target = browserEl || document.querySelector<HTMLElement>(".browser") || document.documentElement;

  const payload: ThemeSettingsPayload = {
    themeMode: settings.appearance.themeMode,
    paletteId: settings.appearance.paletteId,
    customAccent: settings.appearance.customAccent,
    elevationLevel: settings.elevation.level,
    liquidGlass: settings.liquidGlass,
    fontScale: settings.appearance.fontScale,
    density: settings.appearance.density,
    reduceAnimations: settings.performance.reduceAnimations,
    reduceVisualEffects: settings.performance.reduceVisualEffects,
    lowEndMode: settings.performance.lowEndMode
  };

  const { isDark, accentHex } = applyThemeEngine(payload, target);

  // Toggle dark class
  target.classList.toggle("dark", isDark);

  // Toggle tab style class
  target.classList.remove("tabs-rounded", "tabs-floating", "tabs-trapezoid");
  target.classList.add(`tabs-${settings.tabs.style}`);

  // Toggle performance classes
  target.classList.toggle("reduced-motion", settings.performance.reduceAnimations || settings.performance.lowEndMode);
  target.classList.toggle("reduced-effects", settings.performance.reduceVisualEffects || settings.performance.lowEndMode);
  target.classList.toggle("low-end-mode", settings.performance.lowEndMode);

  // Toggle solid mode class when liquid glass is off
  const isGlass = settings.liquidGlass.enabled && !settings.performance.reduceVisualEffects && !settings.performance.lowEndMode;
  target.classList.toggle("glass-disabled", !isGlass);

  return { isDark, accentHex };
}
