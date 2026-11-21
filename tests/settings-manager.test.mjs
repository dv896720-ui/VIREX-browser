import assert from "node:assert/strict";
import test from "node:test";
import {
  DEFAULT_SETTINGS,
  loadSettings,
  saveSettings,
  updateSettings,
  resetAllSettings,
  getSettings
} from "../src/settings-manager.ts";

test("DEFAULT_SETTINGS has all categories with valid initial values", () => {
  assert.equal(DEFAULT_SETTINGS.version, "1.1.0");
  assert.equal(DEFAULT_SETTINGS.general.startupBehavior, "newtab");
  assert.equal(DEFAULT_SETTINGS.appearance.paletteId, "ocean-blue");
  assert.equal(DEFAULT_SETTINGS.appearance.themeMode, "system");
  assert.equal(DEFAULT_SETTINGS.elevation.level, 50);
  assert.equal(DEFAULT_SETTINGS.liquidGlass.enabled, true);
  assert.equal(DEFAULT_SETTINGS.liquidGlass.preset, "balanced");
  assert.equal(DEFAULT_SETTINGS.tabs.style, "rounded");
  assert.equal(DEFAULT_SETTINGS.browser.searchEngine, "google");
  assert.equal(DEFAULT_SETTINGS.privacy.saveHistory, true);
  assert.equal(DEFAULT_SETTINGS.performance.lowEndMode, false);
});

test("loadSettings, updateSettings and resetAllSettings operate reliably", () => {
  // Mock localStorage
  const store = new Map();
  globalThis.localStorage = {
    getItem: k => store.get(k) ?? null,
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: k => store.delete(k),
    clear: () => store.clear()
  };

  const loaded = loadSettings();
  assert.equal(loaded.version, "1.1.0");

  updateSettings(s => {
    s.appearance.paletteId = "sunset";
    s.elevation.level = 75;
    s.tabs.style = "floating";
  });

  const current = getSettings();
  assert.equal(current.appearance.paletteId, "sunset");
  assert.equal(current.elevation.level, 75);
  assert.equal(current.tabs.style, "floating");

  // Verify persistence in localStorage
  const storedJson = JSON.parse(globalThis.localStorage.getItem("virex.settings.v1.1.0"));
  assert.equal(storedJson.appearance.paletteId, "sunset");
  assert.equal(storedJson.elevation.level, 75);

  // Reset settings
  const reset = resetAllSettings();
  assert.equal(reset.appearance.paletteId, "ocean-blue");
  assert.equal(reset.elevation.level, 50);
  assert.equal(reset.tabs.style, "rounded");
});
