import assert from "node:assert/strict";
import test from "node:test";
import {
  COLOR_PALETTES,
  hexToRgb,
  adjustRgb,
  applyThemeEngine
} from "../src/theme-engine.ts";

test("all 15 required palettes are present with valid colors and descriptions", () => {
  const expectedPalettes = [
    "ocean-blue",
    "arctic-blue",
    "midnight",
    "graphite",
    "monochrome",
    "emerald",
    "lavender",
    "rose-quartz",
    "sunset",
    "warm-sand",
    "cyber-blue",
    "aurora",
    "deep-purple",
    "crimson",
    "mint"
  ];

  assert.equal(COLOR_PALETTES.length, 15);

  for (const id of expectedPalettes) {
    const palette = COLOR_PALETTES.find(p => p.id === id);
    assert.ok(palette, `Palette ${id} should exist`);
    assert.ok(palette.name.length > 0, `Palette ${id} must have a name`);
    assert.ok(palette.description.length > 0, `Palette ${id} must have a description`);
    assert.match(palette.primary, /^#[0-9a-fA-F]{6}$/);
    assert.match(palette.accent, /^#[0-9a-fA-F]{6}$/);
    assert.match(palette.darkPrimary, /^#[0-9a-fA-F]{6}$/);
    assert.match(palette.darkAccent, /^#[0-9a-fA-F]{6}$/);
  }
});

test("color math utilities convert and adjust RGB correctly", () => {
  const rgb = hexToRgb("#2563eb");
  assert.deepEqual(rgb, { r: 37, g: 99, b: 235 });

  const shortRgb = hexToRgb("#fff");
  assert.deepEqual(shortRgb, { r: 255, g: 255, b: 255 });

  const invalid = hexToRgb("invalid");
  assert.equal(invalid, null);

  const adjusted = adjustRgb({ r: 100, g: 100, b: 100 }, 1.2);
  assert.deepEqual(adjusted, { r: 120, g: 120, b: 120 });
});

test("applyThemeEngine sets CSS variables on target element", () => {
  // Mock target element with style
  const mockStyle = new Map();
  const mockElement = {
    style: {
      setProperty: (k, v) => mockStyle.set(k, v),
      getPropertyValue: k => mockStyle.get(k)
    }
  };

  const payload = {
    themeMode: "light",
    paletteId: "emerald",
    customAccent: null,
    elevationLevel: 50,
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
    fontScale: "medium",
    density: "comfortable",
    reduceAnimations: false,
    reduceVisualEffects: false,
    lowEndMode: false
  };

  const result = applyThemeEngine(payload, mockElement);
  assert.equal(result.isDark, false);
  assert.equal(result.accentHex, "#059669");

  assert.ok(mockStyle.has("--accent"));
  assert.ok(mockStyle.has("--accent-gradient"));
  assert.ok(mockStyle.has("--surface"));
  assert.ok(mockStyle.has("--shadow-card"));
  assert.ok(mockStyle.has("--glass-blur"));
  assert.equal(mockStyle.get("--glass-blur"), "16px");
});

test("applyThemeEngine solid mode when liquid glass disabled", () => {
  const mockStyle = new Map();
  const mockElement = {
    style: {
      setProperty: (k, v) => mockStyle.set(k, v),
      getPropertyValue: k => mockStyle.get(k)
    }
  };

  const payload = {
    themeMode: "dark",
    paletteId: "ocean-blue",
    customAccent: "#ff0055",
    elevationLevel: 0,
    liquidGlass: {
      enabled: false,
      blur: 16,
      transparency: 78,
      highlight: 60,
      reflection: 50,
      saturation: 125,
      borderBrightness: 80,
      preset: "balanced"
    },
    fontScale: "large",
    density: "compact",
    reduceAnimations: true,
    reduceVisualEffects: true,
    lowEndMode: false
  };

  const result = applyThemeEngine(payload, mockElement);
  assert.equal(result.isDark, true);
  assert.equal(result.accentHex, "#ff0055");
  assert.equal(mockStyle.get("--glass-blur"), "0px");
  assert.equal(mockStyle.get("--glass-backdrop"), "none");
  assert.equal(mockStyle.get("--shadow-card"), "none");
});
