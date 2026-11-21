export type ColorPaletteId =
  | "ocean-blue"
  | "arctic-blue"
  | "midnight"
  | "graphite"
  | "monochrome"
  | "emerald"
  | "lavender"
  | "rose-quartz"
  | "sunset"
  | "warm-sand"
  | "cyber-blue"
  | "aurora"
  | "deep-purple"
  | "crimson"
  | "mint";

export interface ColorPalette {
  id: ColorPaletteId;
  name: string;
  description: string;
  primary: string;
  accent: string;
  lightSurface: string;
  darkSurface: string;
  darkPrimary: string;
  darkAccent: string;
}

export const COLOR_PALETTES: ColorPalette[] = [
  {
    id: "ocean-blue",
    name: "Ocean Blue",
    description: "Chiều sâu đại dương và ánh sáng xanh nguyên bản của VIREX.",
    primary: "#2563eb",
    accent: "#3b82f6",
    lightSurface: "#f0f6ff",
    darkSurface: "#0f172a",
    darkPrimary: "#3b82f6",
    darkAccent: "#60a5fa"
  },
  {
    id: "arctic-blue",
    name: "Arctic Blue",
    description: "Băng tuyết Bắc Cực trong veo với sắc xanh lam tươi sáng.",
    primary: "#0284c7",
    accent: "#38bdf8",
    lightSurface: "#f0f9ff",
    darkSurface: "#082f49",
    darkPrimary: "#38bdf8",
    darkAccent: "#7dd3fc"
  },
  {
    id: "midnight",
    name: "Midnight",
    description: "Bầu trời đêm huyền ảo với ánh chàm tinh tế và bí ẩn.",
    primary: "#4f46e5",
    accent: "#6366f1",
    lightSurface: "#eef2ff",
    darkSurface: "#1e1b4b",
    darkPrimary: "#6366f1",
    darkAccent: "#818cf8"
  },
  {
    id: "graphite",
    name: "Graphite",
    description: "Than chì titan hiện đại, tối giản và chuyên nghiệp.",
    primary: "#475569",
    accent: "#64748b",
    lightSurface: "#f8fafc",
    darkSurface: "#0f172a",
    darkPrimary: "#94a3b8",
    darkAccent: "#cbd5e1"
  },
  {
    id: "monochrome",
    name: "Monochrome",
    description: "Đen trắng thuần túy, tương phản sắc nét phong cách Apple.",
    primary: "#18181b",
    accent: "#3f3f46",
    lightSurface: "#fafafa",
    darkSurface: "#121215",
    darkPrimary: "#e4e4e7",
    darkAccent: "#f4f4f5"
  },
  {
    id: "emerald",
    name: "Emerald",
    description: "Ngọc lục bảo thanh lịch, mang lại cảm giác dễ chịu cho mắt.",
    primary: "#059669",
    accent: "#10b981",
    lightSurface: "#ecfdf5",
    darkSurface: "#064e3b",
    darkPrimary: "#10b981",
    darkAccent: "#34d399"
  },
  {
    id: "lavender",
    name: "Lavender",
    description: "Hoa oải hương dịu nhẹ, thanh nhã và cân bằng thị giác.",
    primary: "#7c3aed",
    accent: "#8b5cf6",
    lightSurface: "#f5f3ff",
    darkSurface: "#2e1065",
    darkPrimary: "#8b5cf6",
    darkAccent: "#a78bfa"
  },
  {
    id: "rose-quartz",
    name: "Rose Quartz",
    description: "Thạch anh hồng ấm áp, hiện đại và tràn đầy cảm hứng.",
    primary: "#e11d48",
    accent: "#f43f5e",
    lightSurface: "#fff1f2",
    darkSurface: "#4c0519",
    darkPrimary: "#f43f5e",
    darkAccent: "#fb7185"
  },
  {
    id: "sunset",
    name: "Sunset",
    description: "Hoàng hôn rực rỡ với sắc cam ấm áp và năng lượng tươi mới.",
    primary: "#ea580c",
    accent: "#f97316",
    lightSurface: "#fff7ed",
    darkSurface: "#431407",
    darkPrimary: "#f97316",
    darkAccent: "#fb923c"
  },
  {
    id: "warm-sand",
    name: "Warm Sand",
    description: "Cát vàng sa mạc tự nhiên, ấm cúng và dịu dàng.",
    primary: "#d97706",
    accent: "#f59e0b",
    lightSurface: "#fffbeb",
    darkSurface: "#451a03",
    darkPrimary: "#f59e0b",
    darkAccent: "#fbbf24"
  },
  {
    id: "cyber-blue",
    name: "Cyber Blue",
    description: "Sắc xanh điện tử tương lai, sáng bừng và công nghệ cao.",
    primary: "#0891b2",
    accent: "#06b6d4",
    lightSurface: "#ecfeff",
    darkSurface: "#164e63",
    darkPrimary: "#06b6d4",
    darkAccent: "#22d3ee"
  },
  {
    id: "aurora",
    name: "Aurora",
    description: "Bắc cực quang huyền ảo với dải xanh ngọc lấp lánh.",
    primary: "#0d9488",
    accent: "#14b8a6",
    lightSurface: "#f0fdfa",
    darkSurface: "#134e4a",
    darkPrimary: "#14b8a6",
    darkAccent: "#2dd4bf"
  },
  {
    id: "deep-purple",
    name: "Deep Purple",
    description: "Tím hoàng gia quý phái, quyền lực và cuốn hút.",
    primary: "#9333ea",
    accent: "#a855f7",
    lightSurface: "#faf5ff",
    darkSurface: "#3b0764",
    darkPrimary: "#a855f7",
    darkAccent: "#c084fc"
  },
  {
    id: "crimson",
    name: "Crimson",
    description: "Đỏ ruby rực lửa, mạnh mẽ và nổi bật từng đường nét.",
    primary: "#dc2626",
    accent: "#ef4444",
    lightSurface: "#fef2f2",
    darkSurface: "#450a0a",
    darkPrimary: "#ef4444",
    darkAccent: "#f87171"
  },
  {
    id: "mint",
    name: "Mint",
    description: "Bạc hà sảng khoái, trong lành và tràn đầy sức sống.",
    primary: "#047857",
    accent: "#10b981",
    lightSurface: "#ecfdf5",
    darkSurface: "#022c22",
    darkPrimary: "#34d399",
    darkAccent: "#6ee7b7"
  }
];

export interface LiquidGlassSettings {
  enabled: boolean;
  blur: number; // 0 - 30px
  transparency: number; // 10 - 90 (%)
  highlight: number; // 0 - 100 (%)
  reflection: number; // 0 - 100 (%)
  saturation: number; // 100 - 200 (%)
  borderBrightness: number; // 0 - 100 (%)
  preset: "minimal" | "balanced" | "premium" | "custom";
}

export interface ThemeSettingsPayload {
  themeMode: "light" | "dark" | "system";
  paletteId: ColorPaletteId;
  customAccent: string | null;
  elevationLevel: number; // 0 - 100
  liquidGlass: LiquidGlassSettings;
  fontScale: "small" | "medium" | "large" | "xlarge";
  density: "compact" | "comfortable" | "relaxed";
  reduceAnimations: boolean;
  reduceVisualEffects: boolean;
  lowEndMode: boolean;
}

export function hexToRgb(hex: string): { r: number; g: number; b: number } | null {
  const cleanHex = hex.replace(/^#/, "").trim();
  if (![3, 6, 8].includes(cleanHex.length)) return null;

  let r = 0;
  let g = 0;
  let b = 0;

  if (cleanHex.length === 3) {
    r = parseInt(cleanHex[0] + cleanHex[0], 16);
    g = parseInt(cleanHex[1] + cleanHex[1], 16);
    b = parseInt(cleanHex[2] + cleanHex[2], 16);
  } else {
    r = parseInt(cleanHex.slice(0, 2), 16);
    g = parseInt(cleanHex.slice(2, 4), 16);
    b = parseInt(cleanHex.slice(4, 6), 16);
  }

  if (isNaN(r) || isNaN(g) || isNaN(b)) return null;
  return { r, g, b };
}

export function adjustRgb(
  rgb: { r: number; g: number; b: number },
  factor: number
): { r: number; g: number; b: number } {
  return {
    r: Math.max(0, Math.min(255, Math.round(rgb.r * factor))),
    g: Math.max(0, Math.min(255, Math.round(rgb.g * factor))),
    b: Math.max(0, Math.min(255, Math.round(rgb.b * factor)))
  };
}

export function rgbToString(rgb: { r: number; g: number; b: number }): string {
  return `rgb(${rgb.r}, ${rgb.g}, ${rgb.b})`;
}

export function rgbaToString(rgb: { r: number; g: number; b: number }, alpha: number): string {
  return `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${Math.max(0, Math.min(1, alpha))})`;
}

export function getSystemIsDarkMode(): boolean {
  return (
    typeof window !== "undefined" &&
    Boolean(window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches)
  );
}

export function resolveIsDarkMode(mode: "light" | "dark" | "system"): boolean {
  if (mode === "dark") return true;
  if (mode === "light") return false;
  return getSystemIsDarkMode();
}

export function applyThemeEngine(
  payload: ThemeSettingsPayload,
  targetElement: HTMLElement = document.documentElement
): { isDark: boolean; accentHex: string } {
  const isDark = resolveIsDarkMode(payload.themeMode);
  const palette =
    COLOR_PALETTES.find(p => p.id === payload.paletteId) || COLOR_PALETTES[0];

  const effectivePrimaryHex = payload.customAccent
    ? payload.customAccent
    : isDark
      ? palette.darkPrimary
      : palette.primary;

  const effectiveAccentHex = payload.customAccent
    ? payload.customAccent
    : isDark
      ? palette.darkAccent
      : palette.accent;

  const primaryRgb = hexToRgb(effectivePrimaryHex) || { r: 37, g: 99, b: 235 };
  const accentRgb = hexToRgb(effectiveAccentHex) || { r: 59, g: 130, b: 246 };

  const hoverRgb = isDark ? adjustRgb(accentRgb, 1.15) : adjustRgb(primaryRgb, 0.85);
  const activeRgb = isDark ? adjustRgb(accentRgb, 0.85) : adjustRgb(primaryRgb, 0.72);

  const style = targetElement.style;

  // 1. Accent & Brand Tokens
  style.setProperty("--accent", rgbToString(primaryRgb));
  style.setProperty("--accent-hover", rgbToString(hoverRgb));
  style.setProperty("--accent-active", rgbToString(activeRgb));
  style.setProperty("--accent-subtle", rgbaToString(accentRgb, isDark ? 0.22 : 0.12));
  style.setProperty("--accent-glow", rgbaToString(accentRgb, isDark ? 0.38 : 0.24));
  style.setProperty(
    "--accent-gradient",
    `linear-gradient(135deg, ${rgbToString(primaryRgb)} 0%, ${rgbToString(accentRgb)} 100%)`
  );
  style.setProperty("--accent-text", "#ffffff");
  style.setProperty("--focus-ring", rgbaToString(accentRgb, 0.6));

  // Legacy mappings for backward compatibility
  style.setProperty("--blue", rgbToString(primaryRgb));
  style.setProperty("--blue-dark", rgbToString(activeRgb));

  // 2. Base & Surface Tokens based on Light/Dark
  if (isDark) {
    style.setProperty("--bg-page", "#0c1322");
    style.setProperty(
      "--bg-page-gradient",
      `radial-gradient(ellipse at 50% 0%, ${rgbaToString(accentRgb, 0.18)} 0%, transparent 65%), #0c1322`
    );
    style.setProperty("--surface-solid", "#131d2e");
    style.setProperty("--surface-subtle", "rgba(22, 33, 51, 0.75)");
    style.setProperty("--surface-hover", "rgba(30, 45, 69, 0.85)");
    style.setProperty("--surface-active", "rgba(38, 57, 86, 0.95)");
    style.setProperty("--header-bg", "rgba(13, 20, 33, 0.94)");
    style.setProperty("--toolbar-bg", "rgba(18, 27, 43, 0.9)");
    style.setProperty("--address-bar-bg", "rgba(26, 38, 59, 0.85)");
    style.setProperty("--address-bar-border", rgbaToString(accentRgb, 0.3));
    style.setProperty("--tab-bg", "rgba(77, 111, 158, 0.2)");
    style.setProperty("--tab-bg-hover", "rgba(89, 128, 183, 0.35)");
    style.setProperty(
      "--tab-bg-active",
      `linear-gradient(140deg, ${rgbaToString(accentRgb, 0.35)}, rgba(26, 40, 62, 0.85))`
    );
    style.setProperty("--tab-border", rgbaToString(accentRgb, 0.25));
    style.setProperty("--text-primary", "#f8fafc");
    style.setProperty("--text-secondary", "#94a3b8");
    style.setProperty("--text-muted", "#64748b");
    style.setProperty("--border-subtle", "rgba(51, 65, 85, 0.65)");
    style.setProperty("--border-medium", "rgba(71, 85, 105, 0.75)");
    style.setProperty("--border-strong", "rgba(100, 116, 139, 0.8)");
    style.setProperty("--line", "rgba(38, 54, 77, 0.85)");

    // Legacy variables
    style.setProperty("--page", "#0c1322");
    style.setProperty("--text", "#f8fafc");
    style.setProperty("--subtext", "#94a3b8");
  } else {
    style.setProperty("--bg-page", "#f4f7fc");
    style.setProperty(
      "--bg-page-gradient",
      `radial-gradient(ellipse at 50% 0%, ${rgbaToString(accentRgb, 0.12)} 0%, transparent 60%), #f4f7fc`
    );
    style.setProperty("--surface-solid", "#ffffff");
    style.setProperty("--surface-subtle", "rgba(240, 244, 252, 0.75)");
    style.setProperty("--surface-hover", "rgba(235, 242, 253, 0.85)");
    style.setProperty("--surface-active", "rgba(224, 235, 252, 0.95)");
    style.setProperty("--header-bg", "rgba(245, 248, 253, 0.92)");
    style.setProperty("--toolbar-bg", "rgba(255, 255, 255, 0.88)");
    style.setProperty("--address-bar-bg", "rgba(238, 243, 251, 0.88)");
    style.setProperty("--address-bar-border", rgbaToString(accentRgb, 0.25));
    style.setProperty("--tab-bg", "rgba(206, 225, 251, 0.24)");
    style.setProperty("--tab-bg-hover", "rgba(204, 224, 252, 0.45)");
    style.setProperty(
      "--tab-bg-active",
      `linear-gradient(140deg, rgba(255, 255, 255, 0.92), ${rgbaToString(accentRgb, 0.12)})`
    );
    style.setProperty("--tab-border", "rgba(255, 255, 255, 0.85)");
    style.setProperty("--text-primary", "#1e293b");
    style.setProperty("--text-secondary", "#64748b");
    style.setProperty("--text-muted", "#94a3b8");
    style.setProperty("--border-subtle", "rgba(226, 232, 240, 0.85)");
    style.setProperty("--border-medium", "rgba(203, 213, 225, 0.9)");
    style.setProperty("--border-strong", "rgba(148, 163, 184, 0.7)");
    style.setProperty("--line", "rgba(231, 237, 245, 0.9)");

    // Legacy variables
    style.setProperty("--page", "#f4f7fc");
    style.setProperty("--text", "#1e293b");
    style.setProperty("--subtext", "#8290a4");
  }

  // 3. Elevation Control (0% to 100%)
  const elevationRatio = payload.lowEndMode ? 0.25 : Math.max(0, Math.min(100, payload.elevationLevel)) / 100;
  const shadowBaseAlpha = isDark ? 0.45 : 0.08;

  if (elevationRatio <= 0.02) {
    // 0% Flat
    style.setProperty("--shadow-sm", "none");
    style.setProperty("--shadow-md", "none");
    style.setProperty("--shadow-lg", "none");
    style.setProperty("--shadow-card", "none");
    style.setProperty("--button-depth", "0px");
    style.setProperty("--tab-elevation", "none");
    style.setProperty("--edge-highlight", "none");
    style.setProperty("--shadow", "none");
  } else {
    const s1 = Math.round(1 + elevationRatio * 3);
    const s2 = Math.round(3 + elevationRatio * 15);
    const s3 = Math.round(8 + elevationRatio * 32);

    const a1 = (shadowBaseAlpha * (0.6 + elevationRatio * 0.4)).toFixed(3);
    const a2 = (shadowBaseAlpha * (0.8 + elevationRatio * 0.6)).toFixed(3);
    const a3 = (shadowBaseAlpha * (1.0 + elevationRatio * 0.9)).toFixed(3);

    const shadowColor = isDark ? "0, 0, 0" : "15, 23, 42";

    style.setProperty("--shadow-sm", `0 1px ${s1}px rgba(${shadowColor}, ${a1})`);
    style.setProperty("--shadow-md", `0 ${s1 * 2}px ${s2}px rgba(${shadowColor}, ${a2})`);
    style.setProperty("--shadow-lg", `0 ${s1 * 4}px ${s3}px rgba(${shadowColor}, ${a3})`);
    style.setProperty(
      "--shadow-card",
      `0 ${Math.round(4 + elevationRatio * 18)}px ${Math.round(12 + elevationRatio * 30)}px rgba(${shadowColor}, ${a2})`
    );
    style.setProperty("--shadow", `0 12px 38px rgba(${shadowColor}, ${a2})`);

    const depthPx = Math.max(0, Math.round(elevationRatio * 3.5));
    style.setProperty("--button-depth", `${depthPx}px`);
    style.setProperty(
      "--tab-elevation",
      `0 ${Math.round(1 + elevationRatio * 6)}px ${Math.round(3 + elevationRatio * 12)}px rgba(${shadowColor}, ${a2})`
    );

    const highlightAlpha = (isDark ? 0.15 : 0.5) * (0.5 + elevationRatio * 0.5);
    style.setProperty(
      "--edge-highlight",
      `inset 0 1px 0 rgba(255, 255, 255, ${highlightAlpha.toFixed(2)})`
    );
  }

  // 4. Liquid Glass Control
  const isGlassActive =
    payload.liquidGlass.enabled && !payload.reduceVisualEffects && !payload.lowEndMode;

  if (!isGlassActive) {
    // Solid UI Mode
    style.setProperty("--glass-blur", "0px");
    style.setProperty("--glass-opacity", "1");
    style.setProperty("--glass-saturation", "100%");
    style.setProperty("--glass-highlight", "none");
    style.setProperty("--glass-reflection", "none");
    style.setProperty("--glass-border-brightness", "1");
    style.setProperty("--glass-backdrop", "none");
    style.setProperty("--surface", isDark ? "#131d2e" : "#ffffff");
  } else {
    // Liquid Glass Mode
    const blurPx = Math.max(0, Math.min(30, payload.liquidGlass.blur));
    const transAlpha = Math.max(0.1, Math.min(0.95, payload.liquidGlass.transparency / 100));
    const satPercent = Math.max(100, Math.min(200, payload.liquidGlass.saturation));
    const hlAlpha = Math.max(0, Math.min(1, payload.liquidGlass.highlight / 100));
    const borderBright = Math.max(0, Math.min(1, payload.liquidGlass.borderBrightness / 100));

    style.setProperty("--glass-blur", `${blurPx}px`);
    style.setProperty("--glass-opacity", `${transAlpha}`);
    style.setProperty("--glass-saturation", `${satPercent}%`);
    style.setProperty(
      "--glass-backdrop",
      `blur(${blurPx}px) saturate(${satPercent}%)`
    );

    if (isDark) {
      style.setProperty("--surface", `rgba(19, 29, 46, ${transAlpha.toFixed(2)})`);
      style.setProperty(
        "--glass-highlight",
        `inset 0 1px 0 rgba(255, 255, 255, ${(hlAlpha * 0.35).toFixed(2)})`
      );
    } else {
      style.setProperty("--surface", `rgba(255, 255, 255, ${transAlpha.toFixed(2)})`);
      style.setProperty(
        "--glass-highlight",
        `inset 0 1px 0 rgba(255, 255, 255, ${(hlAlpha * 0.85).toFixed(2)})`
      );
    }

    style.setProperty("--glass-border-brightness", `${borderBright}`);
  }

  // 5. Typography Scale
  const fontScales: Record<ThemeSettingsPayload["fontScale"], number> = {
    small: 0.9,
    medium: 1.0,
    large: 1.1,
    xlarge: 1.2
  };
  const fontScale = fontScales[payload.fontScale] || 1.0;
  style.setProperty("--ui-font-scale", `${fontScale}`);
  style.setProperty("--base-font-size", `${14 * fontScale}px`);

  // 6. UI Density Scale
  const densityScales: Record<ThemeSettingsPayload["density"], number> = {
    compact: 0.85,
    comfortable: 1.0,
    relaxed: 1.15
  };
  const spacingScale = densityScales[payload.density] || 1.0;
  style.setProperty("--ui-spacing-scale", `${spacingScale}`);

  return { isDark, accentHex: effectivePrimaryHex };
}
