
import "./styles.css";
import arcticGlassWallpaper from "./assets/wallpapers/arctic-glass.svg";
import azureHorizonWallpaper from "./assets/wallpapers/azure-horizon.svg";
import oceanBlueWallpaper from "./assets/wallpapers/ocean-blue.svg";
import cosmicFutureWallpaper from "./assets/wallpapers/cosmic-future.svg";
import liquidGlassWallpaper from "./assets/wallpapers/liquid-glass.svg";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { getVersion } from "@tauri-apps/api/app";
import { initializeDownloadManager } from "./download-manager";
import { mountAccountSettings } from "./account-settings";
import {
  moveQuickShortcut,
  normalizeQuickShortcut,
  parseQuickShortcuts,
  type QuickShortcut
} from "./quick-access";
import { resolveSmartAddress, type SmartAddressKind } from "./smart-address";
import { SyncClient, type SyncGroup } from "./sync-client";
import {
  loadSettings,
  getSettings,
  updateSettings,
  applySettingsToDOM,
  subscribeSettings
} from "./settings-manager";
import { mountSettingsUI } from "./settings-ui";
import { initDownloadIndicator } from "./download-indicator";

type WallpaperId =
  | "ocean-blue"
  | "cosmic-future"
  | "liquid-glass"
  | "arctic-glass"
  | "azure-horizon";

type WallpaperOption = {
  id: WallpaperId;
  name: string;
  description: string;
  source: string;
  lightModeOnly?: boolean;
};

type BrowserTab = {
  id: number;
  title: string;
  url: string | null;
  faviconUrl: string | null;
  failedFaviconUrl: string | null;
  isLoading: boolean;
  loadingUrl: string | null;
  canGoBack: boolean;
  canGoForward: boolean;
  isPinned?: boolean;
  needsRestore?: boolean;
};

type PendingAddressNavigation = {
  kind: SmartAddressKind;
  navigationUrl: string;
  webviewUrl: string | null;
  previousUrl: string | null;
  previousTitle: string;
  previousFaviconUrl: string | null;
  previousFailedFaviconUrl: string | null;
};

type PendingWebviewNavigation = {
  navigationUrl: string;
  webviewUrl: string | null;
  previousUrl: string | null;
  previousTitle: string;
  previousFaviconUrl: string | null;
  previousFailedFaviconUrl: string | null;
};

type TabElements = {
  root: HTMLDivElement;
  favicon: HTMLSpanElement;
  faviconUrl: string | null;
  faviconImage: HTMLImageElement | null;
  title: HTMLSpanElement;
  close: HTMLButtonElement;
  pinBadge?: HTMLSpanElement;
};

type BrowserPageLoad = {
  tabId: number;
  url: string;
  state: "started" | "finished";
};

type BrowserNavigationCompleted = {
  tabId: number;
  url: string;
  success: boolean;
  title: string;
  faviconUrl: string | null;
};

type BrowserTabTitle = {
  tabId: number;
  url: string;
  title: string;
};

type BrowserTabFavicon = {
  tabId: number;
  url: string;
  faviconUrl: string;
};

let tabs: BrowserTab[] = [
  {
    id: 1,
    title: "Trang chủ",
    url: null,
    faviconUrl: null,
    failedFaviconUrl: null,
    isLoading: false,
    loadingUrl: null,
    canGoBack: false,
    canGoForward: false
  }
];

let activeTab = 1;
let currentZoom = 1;
const recentlyClosed: { url: string; title: string }[] = [];
let nextTabId = 2;
let quickShortcuts: QuickShortcut[] = [];
let editingShortcutId: string | null = null;
let draggedShortcutId: string | null = null;
let selectedWallpaperId: WallpaperId | null = null;
const pendingAddressNavigations = new Map<number, PendingAddressNavigation>();
const pendingWebviewNavigations = new Map<number, PendingWebviewNavigation>();
const tabElements = new Map<number, TabElements>();
const cancelledNavigationUrls = new Map<number, string>();
let loadingProgressHideTimer: number | undefined;

const legacyWallpaperStorageKey = "virex.homepage.wallpaper.v1";
const quickShortcutsStorageKey = "virex.homepage.quick-shortcuts.v1";
const wallpaperOptions: WallpaperOption[] = [
  {
    id: "ocean-blue",
    name: "Ocean Blue",
    description: "Chiều sâu đại dương và ánh sáng xanh dịu.",
    source: oceanBlueWallpaper
  },
  {
    id: "cosmic-future",
    name: "Cosmic Future",
    description: "Tinh vân xanh và những dải sáng xa.",
    source: cosmicFutureWallpaper
  },
  {
    id: "liquid-glass",
    name: "Liquid Glass",
    description: "Khối thủy tinh xanh trong ánh sáng mềm.",
    source: liquidGlassWallpaper
  },
  {
    id: "arctic-glass",
    name: "Arctic Glass",
    description: "Kính băng trong suốt với ánh sáng pastel.",
    source: arcticGlassWallpaper,
    lightModeOnly: true
  },
  {
    id: "azure-horizon",
    name: "Azure Horizon",
    description: "Chân trời xanh sáng và những lớp mây mềm.",
    source: azureHorizonWallpaper,
    lightModeOnly: true
  }
];

const app = document.querySelector<HTMLDivElement>("#app")!;

app.innerHTML = `
  <div class="browser">
    <div class="page-loading-progress" id="page-loading-progress" hidden
      role="progressbar" aria-label="Tiến trình tải trang"
      aria-valuemin="0" aria-valuemax="100" aria-valuetext="Không tải trang">
      <span class="page-loading-progress__bar"></span>
    </div>
    <div class="top-glow"></div>

    <header class="app-header">
      <div class="brand-mini">
        <div class="mini-logo">V</div>
        <span>VIREX</span>
      </div>

      <section class="tab-section titlebar-tabs" role="tablist" aria-label="Các tab">
        <div class="tab-list" id="tab-list"></div>
        <button class="new-tab" data-action="new-tab" title="Tab mới"
          aria-label="Mở tab mới">＋</button>
      </section>

      <div class="titlebar-drag-region" id="titlebar-drag-region" data-tauri-drag-region
        aria-hidden="true"></div>

      <div class="window-actions">
        <button type="button" class="window-action" data-window-action="minimize"
          aria-label="Thu nhỏ">−</button>
        <button type="button" class="window-action" id="maximize-button" data-window-action="maximize"
          aria-label="Phóng to">□</button>
        <button type="button" class="window-action close-action" data-window-action="close"
          aria-label="Đóng">×</button>
      </div>
    </header>

    <nav class="toolbar">
      <div class="nav-controls">
        <button class="nav-button" id="back-button" data-action="back" title="Quay lại" disabled>‹</button>
        <button class="nav-button" id="forward-button" data-action="forward" title="Tiến tới" disabled>›</button>
        <button class="nav-button" id="reload-button" data-action="reload"
          title="Tải lại" aria-label="Tải lại">↻</button>
        <button class="nav-button home-button" data-action="home" title="Trang chủ">⌂</button>
      </div>

      <form class="address-bar" id="address-form">
        <span class="address-icon">⌕</span>
        <input id="address-input" autocomplete="off"
          placeholder="Tìm kiếm hoặc nhập địa chỉ web..." />
        <span class="address-status" id="address-status" role="status"
          aria-live="polite" hidden></span>
        <span class="connection-icon">◇</span>
      </form>

      <div class="toolbar-actions" id="toolbar-actions">
        <button class="nav-button" data-action="zoom-out" title="Thu nhỏ">−</button>
        <span id="zoom-level">100%</span>
        <button class="nav-button" data-action="zoom-in" title="Phóng to">+</button>
        <button class="nav-button" data-action="palette-shortcut" title="Bảng màu (Color Palette)" hidden>🎨</button>
        <button class="nav-button" data-action="bookmark" title="Đánh dấu trang">☆</button>
        <button class="nav-button" data-action="downloads" title="Tải xuống" hidden>↓</button>
        <button class="nav-button profile-button" data-action="profile" title="Hồ sơ">D</button>
        <button class="nav-button menu-button" data-action="menu" title="Menu">⋯</button>
      </div>
    </nav>

    <div class="menu-panel hidden" id="menu-panel" role="menu">
      <button type="button" data-action="settings" role="menuitem">
        <span>⚙</span> Cài đặt &amp; Giao diện
      </button>
      <button type="button" data-action="theme" role="menuitem">
        <span>◐</span> Đổi giao diện Sáng / Tối
      </button>
      <button type="button" data-action="palette-settings" role="menuitem">
        <span>🎨</span> Bảng màu sắc
      </button>
      <button type="button" data-action="elevation-settings" role="menuitem">
        <span>◬</span> Độ nổi giao diện
      </button>
      <button type="button" data-action="glass-settings" role="menuitem">
        <span>✧</span> Hiệu ứng Liquid Glass
      </button>
      <button type="button" data-action="wallpapers" role="menuitem">
        <span>🖼</span> Hình nền trang chủ
      </button>
      <button type="button" data-action="downloads" role="menuitem">
        <span>↓</span> Quản lý tải xuống
      </button>
      <button type="button" data-action="about" role="menuitem">
        <span>ⓘ</span> Giới thiệu VIREX V1.1.0
      </button>
    </div>

    <dialog class="wallpaper-overlay" id="wallpaper-overlay"
      aria-labelledby="wallpaper-title">
      <section class="wallpaper-window">
        <header class="wallpaper-header">
          <div>
            <span class="wallpaper-eyebrow">VIREX APPEARANCE</span>
            <h2 id="wallpaper-title">Hình nền &amp; giao diện</h2>
            <p>Chọn một không gian xanh cho trang chủ của bạn.</p>
          </div>
          <button type="button" class="wallpaper-close" data-action="close-wallpaper"
            aria-label="Đóng mục hình nền">×</button>
        </header>

        <div class="wallpaper-grid">
          ${wallpaperOptions.map(wallpaper => `
            <button type="button" class="wallpaper-option"
              data-wallpaper-id="${wallpaper.id}"
              data-light-mode-only="${wallpaper.lightModeOnly ? "true" : "false"}"
              aria-pressed="false">
              <span class="wallpaper-preview">
                <img src="${wallpaper.source}" alt="" />
                ${wallpaper.lightModeOnly ? '<span class="wallpaper-mode-tag">LIGHT MODE</span>' : ""}
                <span class="wallpaper-check" aria-hidden="true">✓</span>
              </span>
              <span class="wallpaper-copy">
                <span class="wallpaper-name">${wallpaper.name}</span>
                <span class="wallpaper-description">${wallpaper.description}</span>
              </span>
            </button>
          `).join("")}
        </div>
        <p class="wallpaper-footnote" id="wallpaper-footnote" aria-live="polite">
          Lựa chọn được lưu trên thiết bị này.
        </p>
      </section>
    </dialog>

    <dialog class="wallpaper-overlay" id="quick-access-dialog"
      aria-labelledby="quick-access-title">
      <section class="wallpaper-window quick-access-window">
        <header class="wallpaper-header">
          <div>
            <span class="wallpaper-eyebrow">YOUR COLLECTION</span>
            <h2 id="quick-access-title">Thêm phím tắt</h2>
            <p>Phím tắt được lưu riêng trên thiết bị này.</p>
          </div>
          <button type="button" class="wallpaper-close" data-action="close-quick-access"
            aria-label="Đóng phím tắt">×</button>
        </header>
        <form id="quick-access-form">
          <label class="shortcut-field">
            <span>Tên</span>
            <input id="shortcut-name" maxlength="48" autocomplete="off" required />
          </label>
          <label class="shortcut-field">
            <span>Địa chỉ website</span>
            <input id="shortcut-url" maxlength="2048" placeholder="https://example.com"
              autocomplete="url" required />
          </label>
          <p class="shortcut-form-error" id="shortcut-form-error" role="status" aria-live="polite"></p>
          <div class="shortcut-form-actions">
            <button type="button" class="text-button" data-action="close-quick-access">Hủy</button>
            <button type="submit" class="text-button shortcut-save-button">Lưu phím tắt</button>
          </div>
        </form>
      </section>
    </dialog>

    <div class="browser-viewport" id="browser-viewport">
      <div class="homepage-scroll-container" id="homepage-scroll-container">
        <main class="homepage">
          <section class="hero">
            <div class="hero-content">
              <div class="hero-tag">
                <span class="status-dot"></span>
                YOUR SPACE ON THE WEB
              </div>

              <div class="hero-logo">V</div>
              <h1>Good <span id="greeting">evening</span>.</h1>
              <p class="hero-subtitle">Mọi hành trình đều bắt đầu từ đây.</p>

              <form class="search-box" id="search-form">
                <span class="search-symbol">⌕</span>
                <input id="search-input" placeholder="Bạn muốn khám phá điều gì?"
                  autocomplete="off" />
                <button type="submit" aria-label="Tìm kiếm">→</button>
              </form>

              <div class="search-hint">
                <span>ENTER</span> để tìm kiếm
              </div>
            </div>
          </section>

          <section class="content-section">
            <div class="section-heading">
              <div>
                <span class="eyebrow">YOUR COLLECTION</span>
                <h2>Truy cập nhanh</h2>
              </div>
              <button class="text-button" data-action="add-favorite">＋ Thêm</button>
            </div>

            <div class="favorites-grid" id="favorites-grid" aria-label="Phím tắt website"></div>
            <p class="favorites-empty" id="favorites-empty" hidden>
              Chưa có phím tắt. Chọn “＋ Thêm” để lưu website yêu thích của bạn.
            </p>
          </section>

          <section class="widget-grid">
            <article class="info-card clock-card">
              <div class="card-topline">
                <span class="eyebrow">LOCAL TIME</span>
                <span class="card-symbol">◷</span>
              </div>
              <div class="clock-time" id="clock">--:--</div>
              <div class="clock-date" id="date">Đang cập nhật...</div>
              <div class="clock-divider"></div>
              <div class="clock-footer">
                <span class="live-dot"></span>
                Giờ địa phương
              </div>
            </article>

            <article class="info-card weather-card">
              <div class="card-topline">
                <span class="eyebrow">WEATHER</span>
                <span class="card-symbol">☼</span>
              </div>
              <div class="weather-main">
                <span class="weather-icon">☁</span>
                <div>
                  <div class="weather-title">Thời tiết</div>
                  <div class="weather-description">Widget đang chờ kết nối</div>
                </div>
              </div>
              <p class="weather-note">Thông tin thời tiết sẽ được bổ sung trong bản cập nhật sau.</p>
            </article>

            <article class="info-card news-card">
              <div class="card-topline">
                <span class="eyebrow">DISCOVER</span>
                <span class="card-symbol">✧</span>
              </div>
              <div class="news-illustration">
                <span>V</span>
              </div>
              <div class="news-title">Khám phá thế giới số</div>
              <p class="news-description">Một không gian mới, dành riêng cho những điều anh muốn tìm hiểu.</p>
            </article>
          </section>

          <footer class="app-footer">
            <div class="footer-brand"><span>V</span> VIREX Browser</div>
            <div>Browse Beyond Limits.</div>
            <div class="version">V1.1.0 · UI Customization Edition</div>
<div class="author-signature">Dung x GPT</div>
          </footer>
        </main>
      </div>

      <main class="browser-content" id="browser-content" hidden aria-label="Trang web"></main>
    </div>

    <div class="toast" id="toast"></div>
  </div>
`;

const downloadManager = initializeDownloadManager(document.querySelector(".browser")!);

// Download progress ring — appended before the ⋯ menu button
{
  const toolbarActions = document.querySelector<HTMLElement>("#toolbar-actions");
  const menuBtn = toolbarActions?.querySelector<HTMLElement>('[data-action="menu"]');
  if (toolbarActions && menuBtn) {
    // Create a wrapper so initDownloadIndicator can append to it, then we move it
    const tempContainer = document.createElement("div");
    initDownloadIndicator(tempContainer, () => {
      window.dispatchEvent(new CustomEvent("download-manager-opened"));
      void invoke("toggle_download_overlay").catch(() => downloadManager.open());
    });
    // Move the indicator button (first child of tempContainer) before the menu button
    const indicator = tempContainer.firstElementChild;
    if (indicator) toolbarActions.insertBefore(indicator, menuBtn);
  }
}
window.addEventListener("account-settings-opened", () => {
  const tab = tabs.find(item => item.id === activeTab);
  if (tab?.url) void invoke("set_active_browser_tab", { tabId: null }).catch(() => {});
});
window.addEventListener("account-settings-closed", () => {
  const tab = tabs.find(item => item.id === activeTab);
  if (tab?.url) void invoke("set_active_browser_tab", { tabId: activeTab }).catch(() => {});
});
// Hide WebView2 when any overlay panel opens, restore when it closes
window.addEventListener("settings-opened", () => {
  const tab = tabs.find(item => item.id === activeTab);
  if (tab?.url) void invoke("set_active_browser_tab", { tabId: null }).catch(() => {});
});
window.addEventListener("settings-closed", () => {
  const tab = tabs.find(item => item.id === activeTab);
  if (tab?.url) void invoke("set_active_browser_tab", { tabId: activeTab }).catch(() => {});
});
window.addEventListener("download-manager-closed", () => {
  const tab = tabs.find(item => item.id === activeTab);
  if (tab?.url) void invoke("set_active_browser_tab", { tabId: activeTab }).catch(() => {});
});
const tabList = document.querySelector<HTMLDivElement>("#tab-list")!;
const menuPanel = document.querySelector<HTMLDivElement>("#menu-panel")!;
const browser = document.querySelector<HTMLDivElement>(".browser")!;
const syncClient = new SyncClient();
mountAccountSettings(browser, syncClient);
const addressInput = document.querySelector<HTMLInputElement>("#address-input")!;
const addressBar = document.querySelector<HTMLFormElement>("#address-form")!;
const addressStatus = document.querySelector<HTMLSpanElement>("#address-status")!;
const pageLoadingProgress = document.querySelector<HTMLDivElement>("#page-loading-progress")!;
const reloadButton = document.querySelector<HTMLButtonElement>("#reload-button")!;
const toast = document.querySelector<HTMLDivElement>("#toast")!;
const wallpaperDialog = document.querySelector<HTMLDialogElement>("#wallpaper-overlay")!;
const quickAccessDialog = document.querySelector<HTMLDialogElement>("#quick-access-dialog")!;
const quickAccessForm = document.querySelector<HTMLFormElement>("#quick-access-form")!;
const quickAccessNameInput = document.querySelector<HTMLInputElement>("#shortcut-name")!;
const quickAccessUrlInput = document.querySelector<HTMLInputElement>("#shortcut-url")!;
const quickAccessError = document.querySelector<HTMLParagraphElement>("#shortcut-form-error")!;
const favoritesGrid = document.querySelector<HTMLDivElement>("#favorites-grid")!;
const favoritesEmpty = document.querySelector<HTMLParagraphElement>("#favorites-empty")!;
const homepageScrollContainer = document.querySelector<HTMLElement>("#homepage-scroll-container")!;
const homepage = document.querySelector<HTMLElement>(".homepage")!;
const browserContent = document.querySelector<HTMLElement>("#browser-content")!;
const toolbar = document.querySelector<HTMLElement>(".toolbar")!;
const currentWindow = getCurrentWindow();

// Initialize Settings Manager & UI
const settingsUI = mountSettingsUI(browser, syncClient, showToast, clearBrowsingData);
const currentSettings = loadSettings();
applySettingsToDOM(currentSettings, browser);
subscribeSettings(nextSettings => {
  applySettingsToDOM(nextSettings, browser);
});

if (window.matchMedia) {
  window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => {
    const s = getSettings();
    if (s.appearance.themeMode === "system") {
      applySettingsToDOM(s, browser);
      updateWallpaperForTheme();
  }
  if (menuPanel.classList.contains("hidden")) {
    const tab = tabs.find(item => item.id === activeTab);
    if (tab?.url) void invoke("set_active_browser_tab", { tabId: activeTab }).catch(() => {});
  }
});
}

tabList.addEventListener("wheel", event => {
  if (
    tabList.scrollWidth <= tabList.clientWidth ||
    Math.abs(event.deltaY) <= Math.abs(event.deltaX)
  ) {
    return;
  }
  tabList.scrollLeft += event.deltaY;
  event.preventDefault();
}, { passive: false });

function showToast(message: string) {
  toast.textContent = message;
  toast.classList.add("show");
  window.setTimeout(() => toast.classList.remove("show"), 2400);
}

const maximizeButton = document.querySelector<HTMLButtonElement>("#maximize-button")!;

async function updateMaximizeButton() {
  try {
    const maximized = await currentWindow.isMaximized();
    maximizeButton.textContent = maximized ? "❐" : "□";
    maximizeButton.classList.toggle("is-maximized", maximized);
    maximizeButton.setAttribute(
      "aria-label",
      maximized ? "Khôi phục cửa sổ" : "Phóng to cửa sổ"
    );
  } catch (error) {
    maximizeButton.textContent = "□";
    maximizeButton.classList.remove("is-maximized");
    console.error("Could not read the native window maximize state:", error);
  }
}

function updateNavigationButtons(tab: BrowserTab | undefined) {
  const backButton = document.querySelector<HTMLButtonElement>("#back-button")!;
  const forwardButton = document.querySelector<HTMLButtonElement>("#forward-button")!;
  backButton.disabled = !tab?.canGoBack;
  forwardButton.disabled = !tab?.canGoForward;
}

async function refreshHistoryState(tabId: number) {
  try {
    const state = await invoke<{ tabId: number; canGoBack: boolean; canGoForward: boolean }>(
      "browser_history_state",
      { tabId }
    );
    const tab = tabs.find(item => item.id === state.tabId);
    if (!tab) return;
    tab.canGoBack = state.canGoBack;
    tab.canGoForward = state.canGoForward;
    if (tab.id === activeTab) updateNavigationButtons(tab);
  } catch {
    const tab = tabs.find(item => item.id === tabId);
    if (tab) {
      tab.canGoBack = false;
      tab.canGoForward = false;
      if (tab.id === activeTab) updateNavigationButtons(tab);
    }
  }

}

function setAddressStatus(message: string, isError = false) {
  addressStatus.textContent = message;
  addressStatus.hidden = !message;
  addressStatus.classList.toggle("is-error", isError);
  addressBar.classList.toggle("is-loading", Boolean(message) && !isError);
}

function updatePageLoadingProgress(completed = false) {
  const active = tabs.find(tab => tab.id === activeTab);
  const isLoading = active?.isLoading === true;
  reloadButton.dataset.action = isLoading ? "stop" : "reload";
  reloadButton.textContent = isLoading ? "■" : "↻";
  reloadButton.title = isLoading ? "Dừng tải" : "Tải lại";
  reloadButton.setAttribute("aria-label", reloadButton.title);

  if (loadingProgressHideTimer !== undefined) {
    window.clearTimeout(loadingProgressHideTimer);
    loadingProgressHideTimer = undefined;
  }

  if (isLoading) {
    pageLoadingProgress.hidden = false;
    pageLoadingProgress.setAttribute("aria-valuetext", "Đang tải trang");
    pageLoadingProgress.classList.remove("is-finishing");
    pageLoadingProgress.classList.add("is-visible");
    browserContent.setAttribute("aria-busy", "true");
    return;
  }

  browserContent.removeAttribute("aria-busy");
  if (completed && active) {
    pageLoadingProgress.hidden = false;
    pageLoadingProgress.setAttribute("aria-valuetext", "Trang đã tải xong");
    pageLoadingProgress.classList.add("is-visible", "is-finishing");
    loadingProgressHideTimer = window.setTimeout(() => {
      pageLoadingProgress.classList.remove("is-visible", "is-finishing");
      loadingProgressHideTimer = window.setTimeout(() => {
        pageLoadingProgress.hidden = true;
        loadingProgressHideTimer = undefined;
      }, 180);
    }, 180);
    return;
  }

  pageLoadingProgress.setAttribute("aria-valuetext", "Không tải trang");
  pageLoadingProgress.classList.remove("is-visible", "is-finishing");
  loadingProgressHideTimer = window.setTimeout(() => {
    pageLoadingProgress.hidden = true;
    loadingProgressHideTimer = undefined;
  }, 180);
}

function updateTabAddress(tab: BrowserTab, url: string, resetMetadata = true) {
  const changed = tab.url !== url;
  tab.url = url;
  if (!changed || !resetMetadata) return;

  tab.title = fallbackTabTitle(url);
  tab.faviconUrl = null;
  tab.failedFaviconUrl = null;
}

function fallbackTabTitle(url: string): string {
  try {
    return new URL(url).hostname || url;
  } catch {
    return url;
  }
}

function normalizeUrl(url: string): string {
  try {
    return new URL(url).toString();
  } catch {
    return url;
  }
}

function isCurrentTabLocation(tab: BrowserTab, url: string): boolean {
  const pendingNavigation = pendingAddressNavigations.get(tab.id)
    ?? pendingWebviewNavigations.get(tab.id);
  const expectedUrl = pendingNavigation?.webviewUrl ?? tab.url;
  return expectedUrl !== null && normalizeUrl(expectedUrl) === normalizeUrl(url);
}

function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isWallpaperId(value: unknown): value is WallpaperId {
  return typeof value === "string" && wallpaperOptions.some(wallpaper => wallpaper.id === value);
}

function renderWallpaperSelection(selectedId: WallpaperId | null) {
  const isDarkMode = browser.classList.contains("dark");
  wallpaperDialog
    .querySelectorAll<HTMLButtonElement>("[data-wallpaper-id]")
    .forEach(button => {
      button.hidden = isDarkMode && button.dataset.lightModeOnly === "true";
      button.setAttribute("aria-pressed", String(button.dataset.wallpaperId === selectedId));
    });

  const footnote = wallpaperDialog.querySelector<HTMLParagraphElement>("#wallpaper-footnote")!;
  footnote.textContent = isDarkMode
    ? "Arctic Glass và Azure Horizon chỉ khả dụng trong Light Mode."
    : "Lưu trên thiết bị này; đồng bộ khi bật VIREX Cloud Sync.";
}

function clearAppliedWallpaper() {
  browser.classList.remove("has-wallpaper");
  delete browser.dataset.wallpaper;
  browser.style.removeProperty("--wallpaper-image");
}

function applyWallpaper(wallpaperId: WallpaperId) {
  const wallpaper = wallpaperOptions.find(option => option.id === wallpaperId);
  if (!wallpaper) {
    showToast("Không tìm thấy hình nền đã chọn.");
    return;
  }

  selectedWallpaperId = wallpaper.id;
  if (wallpaper.lightModeOnly && browser.classList.contains("dark")) {
    clearAppliedWallpaper();
    renderWallpaperSelection(selectedWallpaperId);
    return;
  }

  browser.classList.add("has-wallpaper");
  browser.dataset.wallpaper = wallpaper.id;
  browser.style.setProperty("--wallpaper-image", `url("${wallpaper.source}")`);
  renderWallpaperSelection(wallpaper.id);
}

function updateWallpaperForTheme() {
  if (selectedWallpaperId) {
    applyWallpaper(selectedWallpaperId);
  } else {
    clearAppliedWallpaper();
    renderWallpaperSelection(null);
  }
}

function persistSyncRecord(group: SyncGroup, id: string, value: unknown) {
  void syncClient.put(group, id, value).catch(error => {
    showToast(`Không thể lưu dữ liệu ${group}: ${String(error)}`);
  });
}

function persistAppearance() {
  persistSyncRecord("settings", "appearance", {
    theme: browser.classList.contains("dark") ? "dark" : "light",
    wallpaperId: selectedWallpaperId
  });
}

function restoreSavedAppearance() {
  const saved = syncClient.getDocument("settings").records.find(
    record => record.id === "appearance" && record.deletedAt === undefined
  );
  if (!saved) {
    try {
      const legacyWallpaper = window.localStorage.getItem(legacyWallpaperStorageKey);
      if (legacyWallpaper === null) return;
      if (!isWallpaperId(legacyWallpaper)) {
        showToast("Không thể khôi phục hình nền cũ: lựa chọn đã lưu không hợp lệ.");
        return;
      }
      applyWallpaper(legacyWallpaper);
      persistAppearance();
    } catch (error) {
      showToast(`Không thể di chuyển hình nền cũ: ${String(error)}`);
    }
    return;
  }
  if (!isRecord(saved.value)) return;
  const appearance = saved.value;
  if (appearance.theme === "dark" || appearance.theme === "light") {
    browser.classList.toggle("dark", appearance.theme === "dark");
  }
  if (isWallpaperId(appearance.wallpaperId)) {
    applyWallpaper(appearance.wallpaperId);
  } else {
    clearAppliedWallpaper();
  }
  updateWallpaperForTheme();
}

function persistOpenTabs() {
  const openTabs = tabs
    .filter(tab => tab.url !== null && isHttpUrl(tab.url))
    .map(tab => ({ url: tab.url, title: tab.title }));
  const activeUrl = tabs.find(tab => tab.id === activeTab)?.url ?? null;
  persistSyncRecord("tabs", "open-tabs", { tabs: openTabs, activeUrl });
}

function restoreSyncedTabs() {
  const saved = syncClient.getDocument("tabs").records.find(
    record => record.id === "open-tabs" && record.deletedAt === undefined
  );
  if (!saved || !isRecord(saved.value)) return;
  const value = saved.value;
  if (!Array.isArray(value.tabs)) return;
  const restored = value.tabs
    .filter(isRecord)
    .slice(0, 20)
    .map(entry => {
      const url = typeof entry.url === "string" ? entry.url : "";
      return {
        id: nextTabId++,
        title: typeof entry.title === "string" && entry.title.trim()
          ? entry.title
          : fallbackTabTitle(url),
        url,
        faviconUrl: null,
        failedFaviconUrl: null,
        isLoading: false,
        loadingUrl: null,
        canGoBack: false,
        canGoForward: false,
        needsRestore: true
      };
    })
    .filter(tab => isHttpUrl(tab.url));
  if (restored.length === 0) return;

  tabs = restored;
  const activeUrl = typeof value.activeUrl === "string" ? value.activeUrl : null;
  activeTab = restored.find(tab => tab.url === activeUrl)?.id ?? restored[0].id;
  renderTabs();
  activateTab(tabs.find(tab => tab.id === activeTab)!);
}

function selectWallpaper(wallpaperId: WallpaperId) {
  const wallpaper = wallpaperOptions.find(option => option.id === wallpaperId);
  if (!wallpaper) return;
  if (wallpaper.lightModeOnly && browser.classList.contains("dark")) {
    showToast(`${wallpaper.name} chỉ khả dụng trong Light Mode.`);
    return;
  }

  applyWallpaper(wallpaperId);

  persistAppearance();
  showToast(`Đã áp dụng hình nền ${wallpaper.name}.`);
}

function openWallpaperSettings() {
  menuPanel.classList.add("hidden");
  if (!wallpaperDialog.open) wallpaperDialog.showModal();
  void invoke("set_active_browser_tab", { tabId: null }).catch(error => {
    showToast(`Không thể mở mục hình nền: ${String(error)}`);
  });
  wallpaperDialog.querySelector<HTMLButtonElement>('[data-action="close-wallpaper"]')?.focus();
}

function closeWallpaperSettings() {
  if (wallpaperDialog.open) wallpaperDialog.close();
  const tab = tabs.find(item => item.id === activeTab);
  if (tab?.url) activateTab(tab);
  document.querySelector<HTMLButtonElement>(".menu-button")?.focus();
}

function renderTabs() {
  const fragment = document.createDocumentFragment();
  const visibleTabs = new Set<number>();

  for (const tab of tabs) {
    visibleTabs.add(tab.id);
    let elements = tabElements.get(tab.id);
    if (!elements) {
      const root = document.createElement("div");
      root.className = "tab";
      root.dataset.tab = String(tab.id);

      const favicon = document.createElement("span");
      favicon.className = "tab-favicon";
      favicon.textContent = "V";

      const title = document.createElement("span");
      title.className = "tab-title";

      const close = document.createElement("button");
      close.type = "button";
      close.className = "tab-close";
      close.dataset.close = String(tab.id);
      close.setAttribute("aria-label", "Đóng tab");
      close.textContent = "×";

      const pinBadge = document.createElement("span");
      pinBadge.className = "tab-pin-indicator";
      pinBadge.textContent = "📌";
      pinBadge.hidden = true;

      root.append(favicon, title, close, pinBadge);
      elements = { root, favicon, faviconUrl: null, faviconImage: null, title, close, pinBadge };
      tabElements.set(tab.id, elements);
    }

    elements.root.classList.toggle("active", tab.id === activeTab);
    elements.root.classList.toggle("is-loading", tab.isLoading);
    elements.root.classList.toggle("is-pinned", Boolean(tab.isPinned));
    if (elements.pinBadge) elements.pinBadge.hidden = !tab.isPinned;
    elements.close.hidden = Boolean(tab.isPinned);
    elements.root.setAttribute("role", "tab");
    elements.root.setAttribute("aria-selected", String(tab.id === activeTab));
    elements.root.tabIndex = tab.id === activeTab ? 0 : -1;
    elements.title.textContent = tab.title || (tab.url ? fallbackTabTitle(tab.url) : "Tab mới");
    elements.root.title = tab.title || "";

    const faviconUrl = tab.faviconUrl && isHttpUrl(tab.faviconUrl)
      ? tab.faviconUrl
      : null;
    if (elements.faviconUrl !== faviconUrl) {
      elements.faviconUrl = faviconUrl;
      elements.faviconImage = null;

      if (faviconUrl) {
        const image = document.createElement("img");
        image.alt = "";
        image.decoding = "async";
        image.src = faviconUrl;
        image.onerror = () => {
          if (tab.faviconUrl !== faviconUrl || elements.faviconImage !== image) return;
          tab.faviconUrl = null;
          tab.failedFaviconUrl = faviconUrl;
          elements.faviconUrl = null;
          elements.faviconImage = null;
          elements.favicon.textContent = "V";
        };
        elements.faviconImage = image;
        elements.favicon.replaceChildren(image);
      } else {
        elements.favicon.textContent = "V";
      }
    }

    fragment.append(elements.root);
  }

  for (const tabId of tabElements.keys()) {
    if (!visibleTabs.has(tabId)) tabElements.delete(tabId);
  }
  tabList.replaceChildren(fragment);
  tabElements.get(activeTab)?.root.scrollIntoView({
    block: "nearest",
    inline: "nearest"
  });
}

function renderQuickShortcuts() {
  favoritesGrid.replaceChildren();
  favoritesEmpty.hidden = quickShortcuts.length > 0;

  for (const shortcut of quickShortcuts) {
    const tile = document.createElement("article");
    tile.className = "shortcut-tile";
    tile.draggable = true;
    tile.dataset.shortcutId = shortcut.id;

    const openButton = document.createElement("button");
    openButton.type = "button";
    openButton.className = "favorite-card shortcut-open-button";
    openButton.dataset.openShortcut = shortcut.id;
    openButton.setAttribute("aria-label", `Mở ${shortcut.name}`);

    const icon = document.createElement("span");
    icon.className = "favorite-icon shortcut-favicon";
    icon.textContent = shortcut.name.slice(0, 1).toUpperCase();
    const favicon = document.createElement("img");
    favicon.alt = "";
    favicon.decoding = "async";
    favicon.loading = "lazy";
    favicon.src = new URL("/favicon.ico", shortcut.url).toString();
    favicon.addEventListener("error", () => {
      if (favicon.isConnected) favicon.remove();
    }, { once: true });
    icon.append(favicon);

    const name = document.createElement("span");
    name.className = "shortcut-name";
    name.textContent = shortcut.name;
    const hostname = document.createElement("span");
    hostname.className = "shortcut-hostname";
    hostname.textContent = new URL(shortcut.url).hostname;
    openButton.append(icon, name, hostname);

    const actions = document.createElement("div");
    actions.className = "shortcut-actions";
    actions.setAttribute("aria-label", `Tùy chọn ${shortcut.name}`);
    for (const [action, label, symbol] of [
      ["edit-shortcut", `Sửa ${shortcut.name}`, "✎"],
      ["delete-shortcut", `Xóa ${shortcut.name}`, "×"]
    ]) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "shortcut-action";
      button.dataset.shortcutAction = action;
      button.dataset.shortcutId = shortcut.id;
      button.setAttribute("aria-label", label);
      button.textContent = symbol;
      actions.append(button);
    }

    tile.append(openButton, actions);
    favoritesGrid.append(tile);
  }
}

function restoreQuickShortcuts() {
  try {
    const stored = window.localStorage.getItem(quickShortcutsStorageKey);
    if (stored === null) return;
    const parsed = parseQuickShortcuts(stored);
    if (!parsed) {
      showToast("Không thể khôi phục phím tắt: dữ liệu đã lưu không hợp lệ.");
      return;
    }
    quickShortcuts = parsed;
  } catch (error) {
    showToast(`Không thể khôi phục phím tắt: ${String(error)}`);
  }
}

function saveQuickShortcuts(shortcuts: QuickShortcut[]) {
  try {
    window.localStorage.setItem(quickShortcutsStorageKey, JSON.stringify(shortcuts));
    quickShortcuts = shortcuts;
    renderQuickShortcuts();
    return true;
  } catch (error) {
    showToast(`Không thể lưu phím tắt: ${String(error)}`);
    return false;
  }
}

function openQuickAccessDialog(shortcut?: QuickShortcut) {
  editingShortcutId = shortcut?.id ?? null;
  quickAccessNameInput.value = shortcut?.name ?? "";
  quickAccessUrlInput.value = shortcut?.url ?? "";
  quickAccessError.textContent = "";
  document.querySelector<HTMLHeadingElement>("#quick-access-title")!.textContent =
    shortcut ? "Sửa phím tắt" : "Thêm phím tắt";
  document.querySelector<HTMLButtonElement>(".shortcut-save-button")!.textContent =
    shortcut ? "Lưu thay đổi" : "Lưu phím tắt";
  if (!quickAccessDialog.open) quickAccessDialog.showModal();
  quickAccessNameInput.focus();
}

function closeQuickAccessDialog() {
  if (quickAccessDialog.open) quickAccessDialog.close();
  editingShortcutId = null;
}

function syncBrowserChromeLayout() {
  const toolbarBottom = toolbar.getBoundingClientRect().bottom;
  const viewportHeight = Math.max(300, window.innerHeight - toolbarBottom);
  const viewport = document.querySelector<HTMLElement>("#browser-viewport");
  if (viewport) viewport.style.height = `${viewportHeight}px`;
  browserContent.style.height = `${viewportHeight}px`;
  menuPanel.style.top = `${toolbarBottom + 8}px`;
}

function browserBounds() {
  const bounds = browserContent.getBoundingClientRect();
  return {
    x: bounds.left,
    y: bounds.top,
    width: bounds.width,
    height: bounds.height
  };
}

function applyZoom(scale: number) {
  scale = Math.min(2, Math.max(0.5, Math.round(scale * 10) / 10));
  currentZoom = scale;
  const level = document.querySelector<HTMLElement>("#zoom-level");
  if (level) level.textContent = `${Math.round(scale * 100)}%`;
  const tab = tabs.find(t => t.id === activeTab);
  if (tab?.url) {
    void invoke("set_browser_tab_zoom", { tabId: activeTab, scale }).catch(() => {});
    try { localStorage.setItem(`virex-zoom:${new URL(tab.url).origin}`, String(scale)); } catch {}
  }
}

function showHomepage() {
  pendingWebviewNavigations.delete(activeTab);
  homepageScrollContainer.hidden = false;
  homepage.hidden = false;
  browserContent.hidden = true;
  addressInput.value = "";
  setAddressStatus("");
  updatePageLoadingProgress();
  void invoke("set_active_browser_tab", { tabId: null }).catch(error => {
    showToast(`Không thể chuyển về trang chủ: ${String(error)}`);
  });
}

function activateTab(tab: BrowserTab) {
  renderTabs();
  persistOpenTabs();
  updatePageLoadingProgress();
  updateNavigationButtons(tab);
  if (tab.needsRestore && tab.url) {
    tab.needsRestore = false;
    navigateActiveTab(tab.url);
    return;
  }
  if (tab.url) {
    try {
      const saved = localStorage.getItem(`virex-zoom:${new URL(tab.url).origin}`);
      if (saved) currentZoom = Number(saved);
    } catch {}
  }
  const pendingAddressNavigation = pendingAddressNavigations.get(tab.id);
  const pendingWebviewNavigation = pendingWebviewNavigations.get(tab.id);
  if (!tab.url && !pendingAddressNavigation && !pendingWebviewNavigation) {
    showHomepage();
    return;
  }

  homepageScrollContainer.hidden = true;
  homepage.hidden = true;
  browserContent.hidden = false;
  syncBrowserChromeLayout();
  addressInput.value =
    pendingAddressNavigation?.webviewUrl
    ?? (tab.isLoading ? tab.loadingUrl : null)
    ?? pendingWebviewNavigation?.webviewUrl
    ?? tab.url
    ?? "";
  setAddressStatus(
    pendingAddressNavigation?.kind === "search"
      ? "Đang tìm kiếm…"
      : pendingAddressNavigation || pendingWebviewNavigation || tab.isLoading
        ? "Đang tải trang…"
        : ""
  );
  const bounds = browserBounds();
  void invoke("set_active_browser_tab", { tabId: tab.id })
    .then(() => invoke("resize_browser_tab", { tabId: tab.id, ...bounds }))
    .catch(error => showToast(`Không thể hiển thị tab: ${String(error)}`));
}

function navigateActiveTab(value: string) {
  if (!value.trim()) {
    showToast("Hãy nhập địa chỉ website");
    setAddressStatus("");
    return;
  }

  const settings = getSettings();
  const navigation = resolveSmartAddress(value, settings.browser.searchEngine);
  if (!navigation) {
    showToast("Địa chỉ không hợp lệ hoặc giao thức không được hỗ trợ");
    setAddressStatus("Địa chỉ không hợp lệ", true);
    return;
  }

  const tab = tabs.find(item => item.id === activeTab);
  if (!tab) return;
  const pendingNavigation: PendingAddressNavigation = {
    kind: navigation.kind,
    navigationUrl: navigation.url,
    webviewUrl: null,
    previousUrl: tab.url,
    previousTitle: tab.title,
    previousFaviconUrl: tab.faviconUrl,
    previousFailedFaviconUrl: tab.failedFaviconUrl
  };
  pendingAddressNavigations.set(tab.id, pendingNavigation);
  addressInput.value = tab.url ?? "";
  setAddressStatus(
    navigation.kind === "search" ? "Đang tìm kiếm…" : "Đang tải trang…"
  );
  homepageScrollContainer.hidden = true;
  homepage.hidden = true;
  browserContent.hidden = false;
  syncBrowserChromeLayout();
  requestAnimationFrame(() => {
    const bounds = browserBounds();
    void invoke("navigate_browser_tab", {
      tabId: tab.id,
      url: navigation.url,
      ...bounds
    }).catch(error => {
      if (pendingAddressNavigations.get(tab.id) === pendingNavigation) {
        pendingAddressNavigations.delete(tab.id);
        if (tab.isLoading && tab.loadingUrl === pendingNavigation.navigationUrl) {
          tab.isLoading = false;
          tab.loadingUrl = null;
          updatePageLoadingProgress();
        }
        tab.url = pendingNavigation.previousUrl;
        tab.title = pendingNavigation.previousTitle;
        tab.faviconUrl = pendingNavigation.previousFaviconUrl;
        tab.failedFaviconUrl = pendingNavigation.previousFailedFaviconUrl;
        renderTabs();

        if (activeTab === tab.id) {
          addressInput.value = tab.url ?? "";
          if (tab.url) {
            homepageScrollContainer.hidden = true;
            homepage.hidden = true;
            browserContent.hidden = false;
          } else {
            homepageScrollContainer.hidden = false;
            homepage.hidden = false;
            browserContent.hidden = true;
            void invoke("set_active_browser_tab", { tabId: null }).catch(
              restoreError => showToast(`Không thể khôi phục trang chủ: ${String(restoreError)}`)
            );
          }
          setAddressStatus("Không thể điều hướng", true);
        }
      }
      showToast(`Không thể mở website: ${String(error)}`);
    });
  });
}

function createTab(initialUrl: string | null = null, initialTitle: string = "Tab mới", isPinned = false) {
  const settings = getSettings();
  const tab: BrowserTab = {
    id: nextTabId++,
    title: initialTitle,
    url: initialUrl,
    faviconUrl: null,
    failedFaviconUrl: null,
    isLoading: false,
    loadingUrl: null,
    canGoBack: false,
    canGoForward: false,
    isPinned
  };

  if (settings.tabs.openNextToActive && activeTab) {
    const activeIndex = tabs.findIndex(t => t.id === activeTab);
    if (activeIndex !== -1) {
      tabs.splice(activeIndex + 1, 0, tab);
    } else {
      tabs.push(tab);
    }
  } else {
    tabs.push(tab);
  }

  activeTab = tab.id;
  renderTabs();
  persistOpenTabs();
  if (initialUrl) {
    navigateActiveTab(initialUrl);
  } else {
    showHomepage();
  }
  showToast(isPinned ? "Đã ghim tab mới" : "Đã mở tab mới");
}

function duplicateTab(id: number) {
  const target = tabs.find(t => t.id === id);
  if (!target) return;
  createTab(target.url, target.title || "Tab mới", false);
  showToast("Đã nhân đôi tab.");
}

function togglePinTab(id: number) {
  const target = tabs.find(t => t.id === id);
  if (!target) return;
  target.isPinned = !target.isPinned;
  if (target.isPinned) {
    tabs = [...tabs.filter(t => t.isPinned), ...tabs.filter(t => !t.isPinned)];
  }
  renderTabs();
  persistOpenTabs();
  showToast(target.isPinned ? "Đã ghim tab." : "Đã bỏ ghim tab.");
}

function closeOtherTabs(id: number) {
  const otherTabs = tabs.filter(t => t.id !== id && !t.isPinned);
  for (const t of otherTabs) {
    void invoke("close_browser_tab", { tabId: t.id }).catch(() => {});
  }
  tabs = tabs.filter(t => t.id === id || t.isPinned);
  activeTab = id;
  renderTabs();
  persistOpenTabs();
  activateTab(tabs.find(t => t.id === activeTab)!);
  showToast("Đã đóng các tab khác.");
}

function restoreLastClosedTab() {
  const item = recentlyClosed.shift();
  if (!item) { showToast("Không có tab đã đóng gần đây."); return; }
  createTab(item.url, item.title);
}

function closeTab(id: number) {
  const target = tabs.find(t => t.id === id);
  if (target?.url) {
    recentlyClosed.unshift({ url: target.url, title: target.title || "Tab" });
    if (recentlyClosed.length > 20) recentlyClosed.length = 20;
  }
  if (target?.isPinned) {
    showToast("Tab này đã được ghim. Hãy bỏ ghim tab trước khi đóng.");
    return;
  }

  if (tabs.length === 1) {
    void invoke("close_browser_tab", { tabId: id }).catch(error => {
      showToast(`Không thể đóng tab website: ${String(error)}`);
    });
    tabs = [{
      id: nextTabId++,
      title: "Tab mới",
      url: null,
      faviconUrl: null,
      failedFaviconUrl: null,
      isLoading: false,
      loadingUrl: null,
      canGoBack: false,
      canGoForward: false
    }];
    activeTab = tabs[0].id;
    renderTabs();
    persistOpenTabs();
    showHomepage();
    showToast("Đã đóng tab cuối cùng và mở tab mới");
    return;
  }

  const index = tabs.findIndex(tab => tab.id === id);
  tabs = tabs.filter(tab => tab.id !== id);
  pendingAddressNavigations.delete(id);
  pendingWebviewNavigations.delete(id);
  cancelledNavigationUrls.delete(id);
  void invoke("close_browser_tab", { tabId: id }).catch(error => {
    showToast(`Không thể đóng tab website: ${String(error)}`);
  });

  if (activeTab === id) {
    const nextActive = tabs[Math.max(0, index - 1)];
    activeTab = nextActive.id;
    activateTab(nextActive);
  } else {
    renderTabs();
    persistOpenTabs();
  }
}

function showTabContextMenu(tabId: number, x: number, y: number) {
  const existing = document.querySelector(".tab-context-menu");
  if (existing) existing.remove();

  const tab = tabs.find(t => t.id === tabId);
  if (!tab) return;

  const menu = document.createElement("div");
  menu.className = "tab-context-menu";
  menu.style.left = `${Math.min(x, window.innerWidth - 195)}px`;
  menu.style.top = `${Math.min(y, window.innerHeight - 200)}px`;

  menu.innerHTML = `
    <button type="button" data-ctx="pin">
      <span>${tab.isPinned ? "📌 Bỏ ghim tab" : "📌 Ghim tab"}</span>
    </button>
    <button type="button" data-ctx="duplicate">
      <span>❐ Nhân đôi tab</span>
    </button>
    <button type="button" data-ctx="reload">
      <span>↻ Tải lại tab</span>
    </button>
    <hr>
<button type="button" data-ctx="reopen">
      <span>↺ Mở lại tab đã đóng</span>
    </button>
      <span>✕ Đóng các tab khác</span>
    </button>
    <button type="button" class="danger" data-ctx="close">
      <span>✕ Đóng tab</span>
    </button>
  `;

  document.body.append(menu);

  function cleanup() {
    menu.remove();
    document.removeEventListener("click", onDocClick);
    document.removeEventListener("contextmenu", onDocClick);
  }

  function onDocClick(e: MouseEvent) {
    if (!menu.contains(e.target as Node)) {
      cleanup();
    }
  }

  menu.addEventListener("click", e => {
    const btn = (e.target as HTMLElement).closest<HTMLButtonElement>("button");
    if (!btn) return;
    const action = btn.dataset.ctx;
    if (action === "pin") togglePinTab(tabId);
    else if (action === "duplicate") duplicateTab(tabId);
    else if (action === "reload") {
      if (tab.url) void invoke("browser_history", { tabId, action: "reload" });
    }
    else if (action === "close-others") closeOtherTabs(tabId);
    else if (action === "reopen") restoreLastClosedTab();
    else if (action === "close") closeTab(tabId);
    cleanup();
  });

  setTimeout(() => {
    document.addEventListener("click", onDocClick);
    document.addEventListener("contextmenu", onDocClick);
  }, 10);
}

function clearBrowsingData() {
  tabs = [{
    id: nextTabId++,
    title: "Tab mới",
    url: null,
    faviconUrl: null,
    failedFaviconUrl: null,
    isLoading: false,
    loadingUrl: null,
    canGoBack: false,
    canGoForward: false
  }];
  activeTab = tabs[0].id;
  renderTabs();
  persistOpenTabs();
  showHomepage();
  void syncClient.put("history", "history-log", { items: [] }).catch(() => {});
}

function recordHistory(url: string, title: string) {
  if (!isHttpUrl(url)) return;
  persistSyncRecord("history", crypto.randomUUID(), {
    url,
    title: title.trim() || fallbackTabTitle(url),
    visitedAt: Date.now()
  });
}

async function toggleBookmark() {
  await syncClient.waitUntilLoaded();
  const tab = tabs.find(item => item.id === activeTab);
  if (!tab?.url || !isHttpUrl(tab.url)) {
    showToast("Mở một trang web trước khi thêm dấu trang.");
    return;
  }
  const id = `bookmark:${tab.url}`;
  const existing = syncClient.getDocument("bookmarks").records.find(
    record => record.id === id && record.deletedAt === undefined
  );
  if (existing) {
    void syncClient.remove("bookmarks", id)
      .then(() => showToast("Đã xóa dấu trang."))
      .catch(error => showToast(`Không thể xóa dấu trang: ${String(error)}`));
    return;
  }
  void syncClient.put("bookmarks", id, {
    url: tab.url,
    title: tab.title,
    addedAt: Date.now()
  })
    .then(() => showToast("Đã thêm dấu trang."))
    .catch(error => showToast(`Không thể lưu dấu trang: ${String(error)}`));
}

function updateClock() {
  const now = new Date();

  document.querySelector("#clock")!.textContent =
    now.toLocaleTimeString("vi-VN", {
      hour: "2-digit",
      minute: "2-digit",
      hour12: false
    });

  document.querySelector("#date")!.textContent =
    now.toLocaleDateString("vi-VN", {
      weekday: "long",
      day: "numeric",
      month: "long",
      year: "numeric"
    });

  const hour = now.getHours();
  const greeting = hour < 11 ? "morning" : hour < 18 ? "afternoon" : "evening";
  document.querySelector("#greeting")!.textContent = greeting;
}

function handleSearch(value: string) {
  const query = value.trim();

  if (!query) {
    showToast("Hãy nhập nội dung tìm kiếm");
    return;
  }

  navigateActiveTab(query);
}

window.addEventListener("download-manager-opened", () => {
  void invoke("set_active_browser_tab", { tabId: null }).catch(error => {
    showToast(`Không thể mở trình quản lý tải xuống: ${String(error)}`);
  });
});
window.addEventListener("account-settings-opened", () => {
  void invoke("set_active_browser_tab", { tabId: null }).catch(error => {
    showToast(`Không thể mở cài đặt tài khoản: ${String(error)}`);
  });
});
window.addEventListener("account-settings-closed", () => {
  const tab = tabs.find(item => item.id === activeTab);
  if (tab?.url) activateTab(tab);
});
window.addEventListener("virex-download-history", event => {
  if (!(event instanceof CustomEvent) || !isRecord(event.detail)) return;
  const detail = event.detail;
  if (
    typeof detail.id !== "string"
    || typeof detail.fileName !== "string"
    || !["completed", "failed", "cancelled"].includes(String(detail.status))
    || typeof detail.totalBytes !== "number"
    || typeof detail.completedAt !== "number"
  ) {
    showToast("Không thể lưu lịch sử tải xuống: metadata không hợp lệ.");
    return;
  }
  persistSyncRecord("downloads", detail.id, {
    fileName: detail.fileName,
    status: detail.status,
    totalBytes: detail.totalBytes,
    completedAt: detail.completedAt
  });
});

void listen<{ tabId: number; url: string }>("browser-navigation", ({ payload }) => {
  const tab = tabs.find(item => item.id === payload.tabId);
  if (!tab) return;
  const pendingAddressNavigation = pendingAddressNavigations.get(tab.id);
  if (pendingAddressNavigation) {
    pendingAddressNavigation.navigationUrl = payload.url;
  } else {
    const pendingWebviewNavigation = pendingWebviewNavigations.get(tab.id);
    if (!pendingWebviewNavigation) {
      pendingWebviewNavigations.set(tab.id, {
        navigationUrl: payload.url,
        webviewUrl: null,
        previousUrl: tab.url,
        previousTitle: tab.title,
        previousFaviconUrl: tab.faviconUrl,
        previousFailedFaviconUrl: tab.failedFaviconUrl
      });
    } else {
      pendingWebviewNavigation.navigationUrl = payload.url;
    }
  }
  if (tab.id === activeTab) {
    setAddressStatus(
      pendingAddressNavigations.get(tab.id)?.kind === "search"
        ? "Đang tìm kiếm…"
        : "Đang tải trang…"
    );
  }
  renderTabs();
}).catch(error => showToast(`Không thể theo dõi điều hướng: ${String(error)}`));

void listen<{ tabId: number; url: string; isNewDocument: boolean }>(
  "browser-url-changed",
  ({ payload }) => {
    const tab = tabs.find(item => item.id === payload.tabId);
    if (!tab || !isHttpUrl(payload.url)) return;
    if (tab.isLoading) tab.loadingUrl = payload.url;

    const pendingAddressNavigation = pendingAddressNavigations.get(tab.id);
    const pendingWebviewNavigation = pendingWebviewNavigations.get(tab.id);
    if (pendingAddressNavigation) {
      pendingAddressNavigation.navigationUrl = payload.url;
      pendingAddressNavigation.webviewUrl = payload.url;
    } else if (pendingWebviewNavigation) {
      pendingWebviewNavigation.navigationUrl = payload.url;
      pendingWebviewNavigation.webviewUrl = payload.url;
    }
    if (tab.id === activeTab && !browserContent.hidden) {
      addressInput.value = payload.url;
    }
    if (tab.url === payload.url) return;

    updateTabAddress(tab, payload.url, payload.isNewDocument);
    renderTabs();
    persistOpenTabs();
  }
).catch(error => showToast(`Không thể đồng bộ địa chỉ tab: ${String(error)}`));

void listen<BrowserPageLoad>("browser-page-load", ({ payload }) => {
  const tab = tabs.find(item => item.id === payload.tabId);
  if (!tab) return;

  if (payload.state === "started") {
    tab.isLoading = true;
    tab.loadingUrl = payload.url;
    cancelledNavigationUrls.delete(tab.id);
    const pendingAddressNavigation = pendingAddressNavigations.get(tab.id);
    const pendingWebviewNavigation = pendingWebviewNavigations.get(tab.id);
    if (pendingAddressNavigation) {
      pendingAddressNavigation.navigationUrl = payload.url;
      pendingAddressNavigation.webviewUrl = payload.url;
    } else if (pendingWebviewNavigation) {
      pendingWebviewNavigation.navigationUrl = payload.url;
      pendingWebviewNavigation.webviewUrl = payload.url;
    }
    if (tab.id === activeTab) {
      addressInput.value = payload.url;
      setAddressStatus(
        pendingAddressNavigation?.kind === "search" ? "Đang tìm kiếm…" : "Đang tải trang…"
      );
      updatePageLoadingProgress();
    }
    renderTabs();
    return;
  }

  const pendingAddressNavigation = pendingAddressNavigations.get(tab.id);
  const pendingWebviewNavigation = pendingWebviewNavigations.get(tab.id);
  if (pendingAddressNavigation) {
    pendingAddressNavigation.navigationUrl = payload.url;
    pendingAddressNavigation.webviewUrl = payload.url;
  } else if (pendingWebviewNavigation) {
    pendingWebviewNavigation.navigationUrl = payload.url;
    pendingWebviewNavigation.webviewUrl = payload.url;
  } else {
    updateTabAddress(tab, payload.url);
  }
  if (tab.id === activeTab && !browserContent.hidden) {
    addressInput.value = payload.url;
    if (!pendingAddressNavigation && !pendingWebviewNavigation) {
      setAddressStatus("");
    }
  }
  renderTabs();
}).catch(error => showToast(`Không thể theo dõi trạng thái trang: ${String(error)}`));

void listen<BrowserNavigationCompleted>(
  "browser-navigation-completed",
  ({ payload }) => {
    const tab = tabs.find(item => item.id === payload.tabId);
    if (!tab) return;
    if (cancelledNavigationUrls.get(tab.id) === payload.url) {
      cancelledNavigationUrls.delete(tab.id);
      return;
    }
    const wasLoading = tab.isLoading;
    tab.isLoading = false;
    tab.loadingUrl = null;
    updatePageLoadingProgress(payload.success && wasLoading && tab.id === activeTab);

    const pendingAddressNavigation = pendingAddressNavigations.get(tab.id);
    const pendingWebviewNavigation = pendingWebviewNavigations.get(tab.id);

    if (!payload.success) {
      if (pendingAddressNavigation) {
        tab.url = pendingAddressNavigation.previousUrl;
        tab.title = pendingAddressNavigation.previousTitle;
        tab.faviconUrl = pendingAddressNavigation.previousFaviconUrl;
        tab.failedFaviconUrl = pendingAddressNavigation.previousFailedFaviconUrl;
        pendingAddressNavigations.delete(tab.id);
      } else if (pendingWebviewNavigation) {
        tab.url = pendingWebviewNavigation.previousUrl;
        tab.title = pendingWebviewNavigation.previousTitle;
        tab.faviconUrl = pendingWebviewNavigation.previousFaviconUrl;
        tab.failedFaviconUrl = pendingWebviewNavigation.previousFailedFaviconUrl;
      }
      pendingWebviewNavigations.delete(tab.id);

      if (tab.id === activeTab && !browserContent.hidden) {
        if (tab.url) {
          homepage.hidden = true;
          browserContent.hidden = false;
          addressInput.value = tab.url;
          setAddressStatus("Không thể tải trang", true);
          showToast("Không thể tải trang. Đã khôi phục URL trước đó.");
        } else {
          homepage.hidden = false;
          browserContent.hidden = true;
          addressInput.value = "";
          setAddressStatus("Không thể tải trang", true);
          void invoke("set_active_browser_tab", { tabId: null }).catch(error => {
            showToast(`Không thể khôi phục trang chủ: ${String(error)}`);
          });
          showToast("Không thể tải trang. Đã quay lại trang chủ.");
        }
      }
      renderTabs();
      return;
    }

    const completedUrl = payload.url || tab.url;
    if (completedUrl) updateTabAddress(tab, completedUrl);
    if (payload.title.trim()) tab.title = payload.title.trim();
    if (payload.faviconUrl && isHttpUrl(payload.faviconUrl)) {
      tab.faviconUrl = payload.faviconUrl;
      tab.failedFaviconUrl = null;
    }
    if (completedUrl) {
      persistOpenTabs();
      recordHistory(completedUrl, payload.title.trim() || tab.title);
    }
    pendingAddressNavigations.delete(tab.id);
    pendingWebviewNavigations.delete(tab.id);
    if (tab.id === activeTab && !browserContent.hidden) {
      addressInput.value = completedUrl ?? "";
      setAddressStatus("");
    }
    renderTabs();
    void refreshHistoryState(tab.id);
  }
).catch(error => showToast(`Không thể theo dõi kết quả điều hướng: ${String(error)}`));

void listen<BrowserTabTitle>("browser-tab-title", ({ payload }) => {
  const tab = tabs.find(item => item.id === payload.tabId);
  if (!tab || !isCurrentTabLocation(tab, payload.url)) return;

  tab.title = payload.title.trim() || fallbackTabTitle(payload.url);
  renderTabs();
  persistOpenTabs();
}).catch(error => showToast(`Không thể theo dõi tiêu đề tab: ${String(error)}`));

void listen<BrowserTabFavicon>("browser-tab-favicon", ({ payload }) => {
  const tab = tabs.find(item => item.id === payload.tabId);
  if (!tab || !isCurrentTabLocation(tab, payload.url)) return;
  if (!payload.faviconUrl || !isHttpUrl(payload.faviconUrl)) {
    tab.faviconUrl = null;
    tab.failedFaviconUrl = null;
    renderTabs();
    return;
  }
  if (tab.failedFaviconUrl === payload.faviconUrl) return;

  tab.faviconUrl = payload.faviconUrl;
  tab.failedFaviconUrl = null;
  renderTabs();
}).catch(error => showToast(`Không thể theo dõi favicon tab: ${String(error)}`));

app.addEventListener("click", async (event) => {
  const target = event.target;
  if (!(target instanceof HTMLElement)) return;

  const windowButton = target.closest<HTMLElement>("[data-window-action]");
  if (!windowButton) return;

  const windowAction = windowButton.dataset.windowAction;
  try {
    if (windowAction === "minimize") {
      await currentWindow.minimize();
    } else if (windowAction === "maximize") {
      await currentWindow.toggleMaximize();
      await updateMaximizeButton();
    } else if (windowAction === "close") {
      await currentWindow.close();
    }
  } catch (error) {
    showToast(`Không thể điều khiển cửa sổ: ${String(error)}`);
  }
});

const titlebarDragRegion = document.querySelector<HTMLDivElement>("#titlebar-drag-region")!;
titlebarDragRegion.addEventListener("mousedown", event => {
  if (event.button !== 0 || event.detail > 1) return;
  void currentWindow.startDragging().catch(error => {
    showToast(`Không thể kéo cửa sổ: ${String(error)}`);
  });
});
titlebarDragRegion.addEventListener("dblclick", event => {
  if (event.button !== 0) return;
  void currentWindow.toggleMaximize()
    .then(() => updateMaximizeButton())
    .catch(error => {
      showToast(`Không thể phóng to/khôi phục cửa sổ: ${String(error)}`);
    });
});

app.addEventListener("click", (event) => {
  const target = event.target;
  if (!(target instanceof HTMLElement)) return;

  const shortcutAction = target.closest<HTMLButtonElement>("[data-shortcut-action]");
  if (shortcutAction) {
    const shortcut = quickShortcuts.find(item => item.id === shortcutAction.dataset.shortcutId);
    if (!shortcut) {
      showToast("Không tìm thấy phím tắt.");
      return;
    }
    if (shortcutAction.dataset.shortcutAction === "edit-shortcut") {
      openQuickAccessDialog(shortcut);
    } else if (shortcutAction.dataset.shortcutAction === "delete-shortcut") {
      saveQuickShortcuts(quickShortcuts.filter(item => item.id !== shortcut.id));
    }
    return;
  }

  const openShortcut = target.closest<HTMLButtonElement>("[data-open-shortcut]");
  if (openShortcut) {
    const shortcut = quickShortcuts.find(item => item.id === openShortcut.dataset.openShortcut);
    if (shortcut) navigateActiveTab(shortcut.url);
    return;
  }

  if (target === wallpaperDialog) {
    closeWallpaperSettings();
    return;
  }

  const wallpaperButton = target.closest<HTMLButtonElement>("[data-wallpaper-id]");
  if (wallpaperButton) {
    const wallpaperId = wallpaperButton.dataset.wallpaperId;
    if (!isWallpaperId(wallpaperId)) {
      showToast("Hình nền được chọn không hợp lệ.");
      return;
    }
    selectWallpaper(wallpaperId);
    return;
  }

  const closeButton = target.closest<HTMLElement>("[data-close]");
  if (closeButton) {
    closeTab(Number(closeButton.dataset.close));
    return;
  }

  const tab = target.closest<HTMLElement>("[data-tab]");
  if (tab) {
    activeTab = Number(tab.dataset.tab);
    activateTab(tabs.find(item => item.id === activeTab)!);
    return;
  }

  const actionButton = target.closest<HTMLElement>("[data-action]");
  if (!actionButton) return;

  switch (actionButton.dataset.action) {
    case "new-tab":
      createTab();
      break;
    case "home":
      {
        const settings = getSettings();
        if (settings.browser.homepageUrl && isHttpUrl(settings.browser.homepageUrl)) {
          navigateActiveTab(settings.browser.homepageUrl);
        } else {
          const tab = tabs.find(item => item.id === activeTab)!;
          tab.url = null;
          tab.title = "Trang chủ";
          tab.faviconUrl = null;
          tab.failedFaviconUrl = null;
          renderTabs();
          persistOpenTabs();
          showHomepage();
        }
      }
      break;
    case "reload":
      if (tabs.find(item => item.id === activeTab)?.url) {
        void invoke("browser_history", { tabId: activeTab, action: "reload" })
          .then(() => refreshHistoryState(activeTab))
          .catch(error => showToast(`Không thể tải lại trang: ${String(error)}`));
      } else {
        showToast("Trang chủ đã được làm mới");
      }
      break;
    case "stop":
      {
        const tab = tabs.find(item => item.id === activeTab);
        if (!tab?.isLoading) break;
        const stoppedUrl = tab.loadingUrl;
        if (stoppedUrl) cancelledNavigationUrls.set(tab.id, stoppedUrl);
        void invoke("browser_history", { tabId: tab.id, action: "stop" })
          .then(() => {
            const pendingAddressNavigation = pendingAddressNavigations.get(tab.id);
            const pendingWebviewNavigation = pendingWebviewNavigations.get(tab.id);
            const pendingNavigation = pendingAddressNavigation ?? pendingWebviewNavigation;
            if (pendingNavigation) {
              tab.url = pendingNavigation.previousUrl;
              tab.title = pendingNavigation.previousTitle;
              tab.faviconUrl = pendingNavigation.previousFaviconUrl;
              tab.failedFaviconUrl = pendingNavigation.previousFailedFaviconUrl;
            }
            pendingAddressNavigations.delete(tab.id);
            pendingWebviewNavigations.delete(tab.id);
            tab.isLoading = false;
            tab.loadingUrl = null;
            renderTabs();

            if (tab.id === activeTab) {
              if (!tab.url) {
                showHomepage();
              } else {
                addressInput.value = tab.url;
                setAddressStatus("");
                updatePageLoadingProgress();
              }
            } else {
              updatePageLoadingProgress();
            }
          })
          .catch(error => {
            cancelledNavigationUrls.delete(tab.id);
            showToast(`Không thể dừng tải trang: ${String(error)}`);
          });
      }
      break;
    case "back":
    case "forward":
      if (tabs.find(item => item.id === activeTab)?.url) {
        void invoke("browser_history", {
          tabId: activeTab,
          action: actionButton.dataset.action
        })
          .then(() => window.setTimeout(() => refreshHistoryState(activeTab), 180))
          .catch(error => showToast(`Không thể điều hướng: ${String(error)}`));
      } else {
        showToast("Điều hướng sẽ được tích hợp sau");
      }
      break;
    case "bookmark":
      void toggleBookmark().catch(error => showToast(`Không thể lưu dấu trang: ${String(error)}`));
      break;
    case "downloads":
      menuPanel.classList.add("hidden");
      void invoke("set_active_browser_tab", { tabId: null })
        .catch(() => {})
        .then(() => {
          window.dispatchEvent(new CustomEvent("download-manager-opened"));
          downloadManager.open();
        });
      break;
    case "profile":
      window.dispatchEvent(new CustomEvent("virex-open-account-settings"));
      break;
    case "zoom-in":
      applyZoom(currentZoom + 0.1);
      break;
    case "zoom-out":
      applyZoom(currentZoom - 0.1);
      break;
    case "zoom-reset":
      applyZoom(1);
      break;
    case "menu":
      {
        const willShow = menuPanel.classList.contains("hidden");
        menuPanel.classList.toggle("hidden");
        if (willShow && tabs.find(item => item.id === activeTab)?.url) {
          void invoke("set_active_browser_tab", { tabId: null }).catch(() => {});
        } else if (!willShow) {
          void invoke("set_active_browser_tab", { tabId: activeTab }).catch(() => {});
        }
      }
      break;
    case "theme":
      {
        const currentIsDark = browser.classList.contains("dark");
        const nextMode = currentIsDark ? "light" : "dark";
        updateSettings(s => {
          s.appearance.themeMode = nextMode;
        }, syncClient);
        applySettingsToDOM(getSettings(), browser);
        updateWallpaperForTheme();
        menuPanel.classList.add("hidden");
        showToast(`Đã chuyển sang giao diện ${nextMode === "dark" ? "tối" : "sáng"}.`);
      }
      break;
    case "settings":
      void invoke("set_active_browser_tab", { tabId: null }).then(() => { menuPanel.classList.add("hidden"); settingsUI.open("general"); }).catch(() => { menuPanel.classList.add("hidden"); settingsUI.open("general"); });
      break;
    case "palette-shortcut":
    case "palette-settings":
      menuPanel.classList.add("hidden");
      settingsUI.open("palette");
      break;
    case "elevation-settings":
      menuPanel.classList.add("hidden");
      settingsUI.open("elevation");
      break;
    case "glass-settings":
      menuPanel.classList.add("hidden");
      settingsUI.open("liquid-glass");
      break;
    case "wallpapers":
      menuPanel.classList.add("hidden");
      openWallpaperSettings();
      break;
    case "close-wallpaper":
      closeWallpaperSettings();
      break;
    case "about":
      menuPanel.classList.add("hidden");
      settingsUI.open("about");
      break;
    case "add-favorite":
      openQuickAccessDialog();
      break;
    case "close-quick-access":
      closeQuickAccessDialog();
      break;
  }
});

tabList.addEventListener("contextmenu", event => {
  event.preventDefault();
  const target = event.target as HTMLElement;
  const tabEl = target.closest<HTMLElement>("[data-tab]");
  if (!tabEl) return;
  const tabId = Number(tabEl.dataset.tab);
  showTabContextMenu(tabId, event.clientX, event.clientY);
});

tabList.addEventListener("dblclick", event => {
  const target = event.target as HTMLElement;
  const tabEl = target.closest<HTMLElement>("[data-tab]");
  if (!tabEl) return;
  const tabId = Number(tabEl.dataset.tab);
  const settings = getSettings();
  if (settings.tabs.closeOnDoubleClick) {
    closeTab(tabId);
  }
});

quickAccessForm.addEventListener("submit", event => {
  event.preventDefault();
  const id = editingShortcutId ?? crypto.randomUUID();
  const shortcut = normalizeQuickShortcut(
    quickAccessNameInput.value,
    quickAccessUrlInput.value,
    id
  );
  if (!shortcut) {
    quickAccessError.textContent = "Hãy nhập tên và địa chỉ website HTTP hoặc HTTPS hợp lệ.";
    return;
  }

  const nextShortcuts = editingShortcutId
    ? quickShortcuts.map(item => item.id === editingShortcutId ? shortcut : item)
    : [...quickShortcuts, shortcut];
  const wasEditing = editingShortcutId !== null;
  if (saveQuickShortcuts(nextShortcuts)) {
    closeQuickAccessDialog();
    showToast(wasEditing ? "Đã cập nhật phím tắt." : "Đã thêm phím tắt.");
  }
});

quickAccessUrlInput.addEventListener("input", () => {
  quickAccessError.textContent = "";
});

quickAccessNameInput.addEventListener("input", () => {
  quickAccessError.textContent = "";
});

quickAccessDialog.addEventListener("close", () => {
  editingShortcutId = null;
});

favoritesGrid.addEventListener("dragstart", event => {
  const target = event.target;
  if (!(target instanceof HTMLElement)) return;
  const tile = target.closest<HTMLElement>("[data-shortcut-id]");
  if (!tile) return;
  draggedShortcutId = tile.dataset.shortcutId ?? null;
  if (!draggedShortcutId) return;
  tile.classList.add("is-dragging");
  if (event.dataTransfer) {
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("text/plain", draggedShortcutId);
  }
});

favoritesGrid.addEventListener("dragover", event => {
  const target = event.target;
  if (!(target instanceof HTMLElement)) return;
  const tile = target.closest<HTMLElement>("[data-shortcut-id]");
  if (!draggedShortcutId || !tile || tile.dataset.shortcutId === draggedShortcutId) return;
  event.preventDefault();
  if (event.dataTransfer) event.dataTransfer.dropEffect = "move";
  favoritesGrid.querySelector(".drop-target")?.classList.remove("drop-target");
  tile.classList.add("drop-target");
});

favoritesGrid.addEventListener("dragleave", event => {
  const target = event.target;
  if (
    target instanceof HTMLElement
    && (!(event.relatedTarget instanceof Node) || !favoritesGrid.contains(event.relatedTarget))
  ) {
    favoritesGrid.querySelector(".drop-target")?.classList.remove("drop-target");
  }
});

favoritesGrid.addEventListener("drop", event => {
  const target = event.target;
  if (!(target instanceof HTMLElement)) return;
  const tile = target.closest<HTMLElement>("[data-shortcut-id]");
  const targetId = tile?.dataset.shortcutId;
  const fromIndex = quickShortcuts.findIndex(item => item.id === draggedShortcutId);
  const toIndex = quickShortcuts.findIndex(item => item.id === targetId);
  if (fromIndex < 0 || toIndex < 0 || fromIndex === toIndex) return;
  event.preventDefault();
  saveQuickShortcuts(moveQuickShortcut(quickShortcuts, fromIndex, toIndex));
});

favoritesGrid.addEventListener("dragend", () => {
  draggedShortcutId = null;
  favoritesGrid.querySelectorAll(".is-dragging, .drop-target").forEach(tile => {
    tile.classList.remove("is-dragging", "drop-target");
  });
});

favoritesGrid.addEventListener("keydown", event => {
  if (!event.ctrlKey || !["ArrowLeft", "ArrowRight"].includes(event.key)) return;
  const target = event.target;
  if (!(target instanceof HTMLElement)) return;
  const tile = target.closest<HTMLElement>("[data-shortcut-id]");
  const id = tile?.dataset.shortcutId;
  const fromIndex = quickShortcuts.findIndex(item => item.id === id);
  if (!tile || fromIndex < 0) return;
  const toIndex = fromIndex + (event.key === "ArrowLeft" ? -1 : 1);
  if (toIndex < 0 || toIndex >= quickShortcuts.length) return;
  event.preventDefault();
  const moved = quickShortcuts[fromIndex];
  if (saveQuickShortcuts(moveQuickShortcut(quickShortcuts, fromIndex, toIndex))) {
    favoritesGrid.querySelector<HTMLButtonElement>(
      `[data-open-shortcut="${CSS.escape(moved.id)}"]`
    )?.focus();
  }
});

document.querySelector<HTMLFormElement>("#search-form")!
  .addEventListener("submit", (event) => {
    event.preventDefault();
    handleSearch(
      document.querySelector<HTMLInputElement>("#search-input")!.value
    );
  });

document.querySelector<HTMLFormElement>("#address-form")!
  .addEventListener("submit", (event) => {
    event.preventDefault();
    navigateActiveTab(addressInput.value);
  });

addressInput.addEventListener("input", () => {
  if (addressStatus.classList.contains("is-error")) setAddressStatus("");
});

window.addEventListener("resize", () => {
  syncBrowserChromeLayout();
function applyToolbarVisibility() {
  let prefs: Record<string, boolean> = {};
  try { prefs = JSON.parse(localStorage.getItem("virex-toolbar-visibility") || "{}"); } catch {}
  const defaults: Record<string, boolean> = { downloads: false, bookmarks: true, history: true };
  const get = (k: string) => prefs[k] ?? defaults[k] ?? true;
  const toolbar = document.querySelector<HTMLElement>(".toolbar-actions");
  if (!toolbar) return;
  const dlBtn = toolbar.querySelector<HTMLElement>('[data-action="downloads"]');
  if (dlBtn) dlBtn.hidden = !get("downloads");
  const bmBtn = toolbar.querySelector<HTMLElement>('[data-action="bookmark"]');
  if (bmBtn) bmBtn.hidden = !get("bookmarks");
  // Always keep palette-shortcut hidden from toolbar — accessed via menu
  const paletteBtn = toolbar.querySelector<HTMLElement>('[data-action="palette-shortcut"]');
  if (paletteBtn) paletteBtn.hidden = true;
}
applyToolbarVisibility();
window.addEventListener("toolbar-visibility-changed", applyToolbarVisibility);
  const tab = tabs.find(item => item.id === activeTab);
  if (!tab?.url || browserContent.hidden) return;
  const bounds = browserBounds();
  void invoke("resize_browser_tab", { tabId: tab.id, ...bounds }).catch(error => {
    showToast(`Không thể đổi kích thước trang: ${String(error)}`);
  });
});

document.addEventListener("click", (event) => {
  const target = event.target;
  if (
    target instanceof HTMLElement &&
    !target.closest(".menu-panel") &&
    !target.closest(".menu-button")
  ) {
    menuPanel.classList.add("hidden");
    const tab = tabs.find(item => item.id === activeTab);
    if (tab?.url) void invoke("set_active_browser_tab", { tabId: activeTab }).catch(() => {});
  }
});

document.addEventListener("keydown", (event) => {
  if (event.isComposing) return;
  if (event.key === "Escape" && wallpaperDialog.open) {
    closeWallpaperSettings();
    return;
  }

  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "l") {
    event.preventDefault();
    addressInput.focus();
    addressInput.select();
  }

  if ((event.ctrlKey || event.metaKey) && event.shiftKey && event.key.toLowerCase() === "t") {
    event.preventDefault();
    restoreLastClosedTab();
  }

  if ((event.ctrlKey || event.metaKey) && (event.key === "+" || event.key === "=")) {
    event.preventDefault();
    applyZoom(currentZoom + 0.1);
  }
  if ((event.ctrlKey || event.metaKey) && event.key === "-") {
    event.preventDefault();
    applyZoom(currentZoom - 0.1);
  }
  if ((event.ctrlKey || event.metaKey) && event.key === "0") {
    event.preventDefault();
    applyZoom(1);
  }

  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "t") {
    event.preventDefault();
    createTab();
  }
});

void updateMaximizeButton();

syncBrowserChromeLayout();
restoreQuickShortcuts();
renderQuickShortcuts();
renderTabs();
updateClock();
void syncClient.initialize().then(() => {
  restoreSavedAppearance();
  const settings = getSettings();
  if (settings.general.startupBehavior === "restore") {
    restoreSyncedTabs();
  } else if (settings.general.startupBehavior === "custom" && settings.general.customStartupUrl) {
    navigateActiveTab(settings.general.customStartupUrl);
  }
});
window.setInterval(updateClock, 1000);

// --- Splash screen: populate the live version, then dismiss once the UI is ready ---
// The splash is static HTML/CSS (index.html) shown on first paint. We do NOT use a
// fixed timer to fake loading: we wait until the real UI has painted (double rAF)
// and then fade it out via the `.splash--hide` class.
const splashOverlay = document.getElementById("splash");
if (splashOverlay) {
  const splashVersion = splashOverlay.querySelector<HTMLElement>("[data-splash-version]");
  if (splashVersion) {
    void getVersion()
      .then(version => {
        splashVersion.textContent = `v${version}`;
      })
      .catch(() => {
        /* keep the static fallback version */
      });
  }

  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      splashOverlay.classList.add("splash--hide");
      splashOverlay.addEventListener("transitionend", () => splashOverlay.remove(), {
        once: true
      });
      // Safety cleanup in case `transitionend` does not fire; does not gate visibility.
      window.setTimeout(() => splashOverlay.remove(), 800);
    });
  });
}
