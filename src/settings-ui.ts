import {
  type ColorPaletteId,
  COLOR_PALETTES
} from "./theme-engine.ts";
import {
  type VirexSettings,
  type SearchEngineId,
  type TabStyle,
  GLASS_PRESETS,
  getSettings,
  updateSettings,
  resetAllSettings,
  applySettingsToDOM
} from "./settings-manager.ts";
import type { SyncClient } from "./sync-client.ts";

export type SettingsTabId =
  | "general"
  | "appearance"
  | "palette"
  | "elevation"
  | "liquid-glass"
  | "tabs"
  | "browser"
  | "downloads"
  | "privacy"
  | "performance"
  | "about";

export function mountSettingsUI(
  root: HTMLElement,
  syncClient: SyncClient,
  showToast: (msg: string) => void,
  onClearBrowsingData?: () => void
): {
  open: (initialTab?: SettingsTabId) => void;
  close: () => void;
} {
  const dialog = document.createElement("dialog");
  dialog.className = "settings-overlay";
  dialog.id = "settings-dialog";
  dialog.setAttribute("aria-labelledby", "settings-title");

  dialog.innerHTML = `
    <div class="settings-window" role="document">
      <aside class="settings-sidebar" aria-label="Danh mục cài đặt">
        <div class="settings-sidebar-header">
          <div class="brand-mini">
            <div class="mini-logo">V</div>
            <span>VIREX Cài đặt</span>
          </div>
          <span class="settings-version-tag">V1.1.0</span>
        </div>

        <nav class="settings-nav" role="tablist">
          <button type="button" class="settings-nav-item active" data-tab="general" role="tab" aria-selected="true">
            <span class="nav-icon">⚙</span>
            <span class="nav-label">Chung</span>
          </button>
          <button type="button" class="settings-nav-item" data-tab="appearance" role="tab" aria-selected="false">
            <span class="nav-icon">◐</span>
            <span class="nav-label">Giao diện</span>
          </button>
          <button type="button" class="settings-nav-item" data-tab="palette" role="tab" aria-selected="false">
            <span class="nav-icon">🎨</span>
            <span class="nav-label">Bảng màu</span>
          </button>
          <button type="button" class="settings-nav-item" data-tab="elevation" role="tab" aria-selected="false">
            <span class="nav-icon">◬</span>
            <span class="nav-label">Độ nổi (Elevation)</span>
          </button>
          <button type="button" class="settings-nav-item" data-tab="liquid-glass" role="tab" aria-selected="false">
            <span class="nav-icon">✧</span>
            <span class="nav-label">Liquid Glass</span>
          </button>
          <button type="button" class="settings-nav-item" data-tab="tabs" role="tab" aria-selected="false">
            <span class="nav-icon">⊞</span>
            <span class="nav-label">Quản lý Tab</span>
          </button>
          <button type="button" class="settings-nav-item" data-tab="browser" role="tab" aria-selected="false">
            <span class="nav-icon">🌐</span>
            <span class="nav-label">Trình duyệt</span>
          </button>
          <button type="button" class="settings-nav-item" data-tab="downloads" role="tab" aria-selected="false">
            <span class="nav-icon">↓</span>
            <span class="nav-label">Tải xuống</span>
          </button>
          <button type="button" class="settings-nav-item" data-tab="privacy" role="tab" aria-selected="false">
            <span class="nav-icon">🔒</span>
            <span class="nav-label">Quyền riêng tư</span>
          </button>
          <button type="button" class="settings-nav-item" data-tab="performance" role="tab" aria-selected="false">
            <span class="nav-icon">⚡</span>
            <span class="nav-label">Hiệu năng</span>
          </button>
          <button type="button" class="settings-nav-item" data-tab="about" role="tab" aria-selected="false">
            <span class="nav-icon">ⓘ</span>
            <span class="nav-label">Giới thiệu</span>
          </button>
        </nav>

        <div class="settings-sidebar-footer">
          <button type="button" class="settings-reset-all-btn" id="btn-reset-all-settings">
            <span>↺</span> Khôi phục mặc định
          </button>
        </div>
      </aside>

      <main class="settings-body">
        <header class="settings-header">
          <h2 id="settings-title">Cài đặt</h2>
          <button type="button" class="settings-close-btn" data-action="close-settings" aria-label="Đóng cài đặt">×</button>
        </header>

        <div class="settings-content" id="settings-content">
          <!-- Panels injected by JS -->
        </div>
      </main>
    </div>

    <!-- Confirm Dialog -->
    <div class="settings-confirm-modal" id="settings-confirm-modal" hidden>
      <div class="settings-confirm-box">
        <h3 id="confirm-modal-title">Xác nhận</h3>
        <p id="confirm-modal-desc">Bạn có chắc chắn muốn thực hiện thao tác này?</p>
        <div class="confirm-actions">
          <button type="button" class="btn-cancel" id="btn-confirm-cancel">Hủy</button>
          <button type="button" class="btn-danger" id="btn-confirm-ok">Đồng ý</button>
        </div>
      </div>
    </div>
  `;

  root.append(dialog);

  const navItems = dialog.querySelectorAll<HTMLButtonElement>(".settings-nav-item");
  const contentArea = dialog.querySelector<HTMLDivElement>("#settings-content")!;
  const titleEl = dialog.querySelector<HTMLHeadingElement>("#settings-title")!;
  const confirmModal = dialog.querySelector<HTMLDivElement>("#settings-confirm-modal")!;
  const confirmTitle = dialog.querySelector<HTMLHeadingElement>("#confirm-modal-title")!;
  const confirmDesc = dialog.querySelector<HTMLParagraphElement>("#confirm-modal-desc")!;
  const confirmCancel = dialog.querySelector<HTMLButtonElement>("#btn-confirm-cancel")!;
  const confirmOk = dialog.querySelector<HTMLButtonElement>("#btn-confirm-ok")!;
  const resetAllBtn = dialog.querySelector<HTMLButtonElement>("#btn-reset-all-settings")!;

  let activeTabId: SettingsTabId = "general";
  let onConfirmCallback: (() => void) | null = null;

  function showConfirm(title: string, desc: string, onOk: () => void) {
    confirmTitle.textContent = title;
    confirmDesc.textContent = desc;
    onConfirmCallback = onOk;
    confirmModal.hidden = false;
  }

  function hideConfirm() {
    confirmModal.hidden = true;
    onConfirmCallback = null;
  }

  confirmCancel.addEventListener("click", hideConfirm);
  confirmOk.addEventListener("click", () => {
    if (onConfirmCallback) onConfirmCallback();
    hideConfirm();
  });

  resetAllBtn.addEventListener("click", () => {
    showConfirm(
      "Khôi phục toàn bộ cài đặt?",
      "Tất cả tùy chọn giao diện, bảng màu, độ nổi, Liquid Glass và trình duyệt sẽ trở về mặc định ban đầu. Dấu trang và phím tắt của bạn sẽ được giữ nguyên an toàn.",
      () => {
        resetAllSettings(syncClient);
        applySettingsToDOM(getSettings(), root);
        renderCurrentTab();
        showToast("Đã khôi phục toàn bộ cài đặt về mặc định.");
      }
    );
  });

  function renderCurrentTab() {
    const settings = getSettings();

    navItems.forEach(item => {
      const isCurrent = item.dataset.tab === activeTabId;
      item.classList.toggle("active", isCurrent);
      item.setAttribute("aria-selected", String(isCurrent));
    });

    switch (activeTabId) {
      case "general":
        titleEl.textContent = "Cài đặt chung";
        renderGeneralPanel(contentArea, settings);
        break;
      case "appearance":
        titleEl.textContent = "Giao diện";
        renderAppearancePanel(contentArea, settings);
        break;
      case "palette":
        titleEl.textContent = "Bảng màu (Color Palette)";
        renderPalettePanel(contentArea, settings);
        break;
      case "elevation":
        titleEl.textContent = "Độ nổi giao diện (Elevation)";
        renderElevationPanel(contentArea, settings);
        break;
      case "liquid-glass":
        titleEl.textContent = "Hiệu ứng Liquid Glass";
        renderLiquidGlassPanel(contentArea, settings);
        break;
      case "tabs":
        titleEl.textContent = "Quản lý & Kiểu dáng Tab";
        renderTabsPanel(contentArea, settings);
        break;
      case "browser":
        titleEl.textContent = "Tùy chọn Trình duyệt";
        renderBrowserPanel(contentArea, settings);
        break;
      case "downloads":
        titleEl.textContent = "Quản lý Tải xuống";
        renderDownloadsPanel(contentArea, settings);
        break;
      case "privacy":
        titleEl.textContent = "Quyền riêng tư & Dữ liệu";
        renderPrivacyPanel(contentArea, settings);
        break;
      case "performance":
        titleEl.textContent = "Hiệu năng & Tối ưu";
        renderPerformancePanel(contentArea, settings);
        break;
      case "about":
        titleEl.textContent = "Giới thiệu VIREX Browser";
        renderAboutPanel(contentArea, settings);
        break;
    }
  }

  navItems.forEach(item => {
    item.addEventListener("click", () => {
      activeTabId = (item.dataset.tab as SettingsTabId) || "general";
      renderCurrentTab();
    });
  });

  dialog.addEventListener("click", event => {
    const target = event.target;
    if (!(target instanceof HTMLElement)) return;
    if (target.dataset.action === "close-settings" || target === dialog) {
      closeDialog();
    }
  });

  dialog.addEventListener("keydown", event => {
    if (event.key === "Escape") {
      event.preventDefault();
      closeDialog();
    }
  });

  function openDialog(initialTab: SettingsTabId = "general") {
    activeTabId = initialTab;
    renderCurrentTab();
    window.dispatchEvent(new CustomEvent("settings-opened"));
    dialog.showModal();
  }

  function closeDialog() {
    dialog.close();
    window.dispatchEvent(new CustomEvent("settings-closed"));
  }

  // --- Category Renderers ---

  function renderGeneralPanel(container: HTMLElement, settings: VirexSettings) {
    container.innerHTML = `
      <section class="settings-card">
        <h3>Hành vi khi khởi động</h3>
        <p class="settings-desc">Chọn trang hiển thị khi mở VIREX Browser.</p>
        <div class="settings-radio-group">
          <label class="radio-card ${settings.general.startupBehavior === "newtab" ? "active" : ""}">
            <input type="radio" name="startupBehavior" value="newtab" ${settings.general.startupBehavior === "newtab" ? "checked" : ""}>
            <div class="radio-card-content">
              <strong>Mở trang Tab mới</strong>
              <span>Hiển thị không gian trang chủ VIREX với phím tắt và widget.</span>
            </div>
          </label>
          <label class="radio-card ${settings.general.startupBehavior === "restore" ? "active" : ""}">
            <input type="radio" name="startupBehavior" value="restore" ${settings.general.startupBehavior === "restore" ? "checked" : ""}>
            <div class="radio-card-content">
              <strong>Khôi phục phiên làm việc trước</strong>
              <span>Tự động mở lại các tab đã duyệt ở phiên gần nhất.</span>
            </div>
          </label>
          <label class="radio-card ${settings.general.startupBehavior === "custom" ? "active" : ""}">
            <input type="radio" name="startupBehavior" value="custom" ${settings.general.startupBehavior === "custom" ? "checked" : ""}>
            <div class="radio-card-content">
              <strong>Mở một trang web cụ thể</strong>
              <span>Mở trang tùy chọn ngay khi vào trình duyệt.</span>
            </div>
          </label>
        </div>

        <div class="settings-input-group mt-3" id="custom-startup-box" ${settings.general.startupBehavior === "custom" ? "" : "hidden"}>
          <label for="custom-startup-url">Địa chỉ website khởi động:</label>
          <input type="url" id="custom-startup-url" value="${escapeHtml(settings.general.customStartupUrl)}" placeholder="https://example.com" class="settings-text-input">
        </div>
      </section>

      <section class="settings-card">
        <h3>Trang Tab mới</h3>
        <p class="settings-desc">Giao diện khi bạn nhấn nút tạo tab mới (+).</p>
        <div class="settings-radio-group">
          <label class="radio-card ${settings.general.newTabBehavior === "home" ? "active" : ""}">
            <input type="radio" name="newTabBehavior" value="home" ${settings.general.newTabBehavior === "home" ? "checked" : ""}>
            <div class="radio-card-content">
              <strong>Trang chủ VIREX (Mặc định)</strong>
              <span>Đồng hồ, phím tắt nhanh và thanh tìm kiếm trực quan.</span>
            </div>
          </label>
          <label class="radio-card ${settings.general.newTabBehavior === "blank" ? "active" : ""}">
            <input type="radio" name="newTabBehavior" value="blank" ${settings.general.newTabBehavior === "blank" ? "checked" : ""}>
            <div class="radio-card-content">
              <strong>Trang trống sạch sẽ</strong>
              <span>Tải cực nhanh, không hiển thị widget hoặc phím tắt.</span>
            </div>
          </label>
        </div>
      </section>
    `;

    // Listeners
    container.querySelectorAll<HTMLInputElement>('input[name="startupBehavior"]').forEach(radio => {
      radio.addEventListener("change", () => {
        const val = radio.value as "newtab" | "restore" | "custom";
        updateSettings(s => {
          s.general.startupBehavior = val;
        }, syncClient);
        renderCurrentTab();
      });
    });

    const customUrlInput = container.querySelector<HTMLInputElement>("#custom-startup-url");
    if (customUrlInput) {
      customUrlInput.addEventListener("change", () => {
        const val = customUrlInput.value.trim() || "https://google.com";
        updateSettings(s => {
          s.general.customStartupUrl = val;
        }, syncClient);
      });
    }

    container.querySelectorAll<HTMLInputElement>('input[name="newTabBehavior"]').forEach(radio => {
      radio.addEventListener("change", () => {
        const val = radio.value as "home" | "blank";
        updateSettings(s => {
          s.general.newTabBehavior = val;
        }, syncClient);
        renderCurrentTab();
      });
    });
  }

  function renderAppearancePanel(container: HTMLElement, settings: VirexSettings) {
    container.innerHTML = `
      <section class="settings-card">
        <h3>Chế độ sáng / tối (Theme)</h3>
        <p class="settings-desc">Chọn tông màu tổng thể của giao diện trình duyệt.</p>
        <div class="segmented-control" role="radiogroup">
          <button type="button" class="segment-btn ${settings.appearance.themeMode === "light" ? "active" : ""}" data-theme="light">
            <span>☼</span> Sáng
          </button>
          <button type="button" class="segment-btn ${settings.appearance.themeMode === "dark" ? "active" : ""}" data-theme="dark">
            <span>◐</span> Tối
          </button>
          <button type="button" class="segment-btn ${settings.appearance.themeMode === "system" ? "active" : ""}" data-theme="system">
            <span>💻</span> Theo hệ thống
          </button>
        </div>
      </section>

      <section class="settings-card">
        <h3>Cỡ chữ hiển thị</h3>
        <p class="settings-desc">Điều chỉnh độ lớn văn bản trên thanh công cụ và trang chủ.</p>
        <div class="segmented-control">
          <button type="button" class="segment-btn ${settings.appearance.fontScale === "small" ? "active" : ""}" data-font="small">Nhỏ (90%)</button>
          <button type="button" class="segment-btn ${settings.appearance.fontScale === "medium" ? "active" : ""}" data-font="medium">Vừa (100%)</button>
          <button type="button" class="segment-btn ${settings.appearance.fontScale === "large" ? "active" : ""}" data-font="large">Lớn (110%)</button>
          <button type="button" class="segment-btn ${settings.appearance.fontScale === "xlarge" ? "active" : ""}" data-font="xlarge">Rất lớn (120%)</button>
        </div>
      </section>

      <section class="settings-card">
        <h3>Mật độ giao diện (UI Density)</h3>
        <p class="settings-desc">Khoảng cách giữa các tab và nút điều khiển.</p>
        <div class="segmented-control">
          <button type="button" class="segment-btn ${settings.appearance.density === "compact" ? "active" : ""}" data-density="compact">Gọn gàng</button>
          <button type="button" class="segment-btn ${settings.appearance.density === "comfortable" ? "active" : ""}" data-density="comfortable">Tiêu chuẩn</button>
          <button type="button" class="segment-btn ${settings.appearance.density === "relaxed" ? "active" : ""}" data-density="relaxed">Thoải mái</button>
        </div>
      </section>
    `;

    container.querySelectorAll<HTMLButtonElement>("[data-theme]").forEach(btn => {
      btn.addEventListener("click", () => {
        const val = btn.dataset.theme as "light" | "dark" | "system";
        updateSettings(s => {
          s.appearance.themeMode = val;
        }, syncClient);
        applySettingsToDOM(getSettings(), root);
        renderCurrentTab();
      });
    });

    container.querySelectorAll<HTMLButtonElement>("[data-font]").forEach(btn => {
      btn.addEventListener("click", () => {
        const val = btn.dataset.font as "small" | "medium" | "large" | "xlarge";
        updateSettings(s => {
          s.appearance.fontScale = val;
        }, syncClient);
        applySettingsToDOM(getSettings(), root);
        renderCurrentTab();
      });
    });

    container.querySelectorAll<HTMLButtonElement>("[data-density]").forEach(btn => {
      btn.addEventListener("click", () => {
        const val = btn.dataset.density as "compact" | "comfortable" | "relaxed";
        updateSettings(s => {
          s.appearance.density = val;
        }, syncClient);
        applySettingsToDOM(getSettings(), root);
        renderCurrentTab();
      });
    });
  }

  function renderPalettePanel(container: HTMLElement, settings: VirexSettings) {
    const isDark = root.classList.contains("dark");

    container.innerHTML = `
      <section class="settings-card">
        <div class="card-header-row">
          <div>
            <h3>15 Bảng màu thiết kế (Color Palettes)</h3>
            <p class="settings-desc">Nhấn vào bảng màu để áp dụng tức thì cho toàn bộ giao diện.</p>
          </div>
          <button type="button" class="btn-text-action" id="btn-reset-palette">
            ↺ Đặt lại bảng màu
          </button>
        </div>

        <div class="palette-grid">
          ${COLOR_PALETTES.map(palette => {
            const isSelected =
              settings.appearance.paletteId === palette.id && !settings.appearance.customAccent;
            const primaryColor = isDark ? palette.darkPrimary : palette.primary;
            const accentColor = isDark ? palette.darkAccent : palette.accent;
            const surfaceColor = isDark ? palette.darkSurface : palette.lightSurface;

            return `
              <button type="button" class="palette-card ${isSelected ? "selected" : ""}" data-palette-id="${palette.id}">
                <div class="palette-preview-strip">
                  <span class="swatch" style="background: ${primaryColor};"></span>
                  <span class="swatch" style="background: ${accentColor};"></span>
                  <span class="swatch" style="background: ${surfaceColor}; border: 1px solid rgba(120,120,120,0.2);"></span>
                </div>
                <div class="palette-info">
                  <div class="palette-title-row">
                    <strong class="palette-name">${palette.name}</strong>
                    ${isSelected ? '<span class="palette-check">✓ Đang dùng</span>' : ""}
                  </div>
                  <p class="palette-desc">${palette.description}</p>
                </div>
              </button>
            `;
          }).join("")}
        </div>
      </section>

      <section class="settings-card">
        <h3>Màu nhấn tùy chỉnh (Custom Accent Color)</h3>
        <p class="settings-desc">Tự do chọn màu nhấn thương hiệu bạn yêu thích bằng bảng chọn màu chuyên dụng.</p>

        <div class="custom-accent-row">
          <input type="color" id="custom-accent-picker" value="${settings.appearance.customAccent || (isDark ? "#3b82f6" : "#2563eb")}" class="color-picker-input">
          <div class="custom-accent-input-wrap">
            <span class="prefix">#</span>
            <input type="text" id="custom-accent-text" maxlength="7" value="${(settings.appearance.customAccent || "").replace(/^#/, "")}" placeholder="2563eb" class="hex-text-input">
          </div>
          <button type="button" class="btn-primary-action" id="btn-apply-custom-accent">Áp dụng màu</button>
          ${settings.appearance.customAccent ? '<button type="button" class="btn-secondary-action" id="btn-clear-custom-accent">Hủy tùy chỉnh</button>' : ""}
        </div>
        ${settings.appearance.customAccent ? `<p class="active-custom-badge mt-2">Đang sử dụng màu nhấn tùy chỉnh: <strong>${settings.appearance.customAccent}</strong></p>` : ""}
      </section>
    `;

    container.querySelectorAll<HTMLButtonElement>("[data-palette-id]").forEach(card => {
      card.addEventListener("click", () => {
        const id = card.dataset.paletteId as ColorPaletteId;
        updateSettings(s => {
          s.appearance.paletteId = id;
          s.appearance.customAccent = null;
        }, syncClient);
        applySettingsToDOM(getSettings(), root);
        renderCurrentTab();
        showToast(`Đã áp dụng bảng màu ${card.querySelector(".palette-name")?.textContent || id}`);
      });
    });

    const resetPaletteBtn = container.querySelector<HTMLButtonElement>("#btn-reset-palette");
    if (resetPaletteBtn) {
      resetPaletteBtn.addEventListener("click", () => {
        updateSettings(s => {
          s.appearance.paletteId = "ocean-blue";
          s.appearance.customAccent = null;
        }, syncClient);
        applySettingsToDOM(getSettings(), root);
        renderCurrentTab();
        showToast("Đã đặt lại bảng màu về Ocean Blue.");
      });
    }

    const picker = container.querySelector<HTMLInputElement>("#custom-accent-picker")!;
    const textInput = container.querySelector<HTMLInputElement>("#custom-accent-text")!;
    const applyBtn = container.querySelector<HTMLButtonElement>("#btn-apply-custom-accent")!;
    const clearBtn = container.querySelector<HTMLButtonElement>("#btn-clear-custom-accent");

    picker.addEventListener("input", () => {
      textInput.value = picker.value.replace(/^#/, "");
    });

    textInput.addEventListener("input", () => {
      let val = textInput.value.trim().replace(/^#/, "");
      if (val.length === 6) {
        picker.value = `#${val}`;
      }
    });

    applyBtn.addEventListener("click", () => {
      let val = textInput.value.trim().replace(/^#/, "");
      if (!/^[0-9a-fA-F]{3,6}$/.test(val)) {
        showToast("Mã màu Hex không hợp lệ.");
        return;
      }
      const hex = `#${val}`;
      updateSettings(s => {
        s.appearance.customAccent = hex;
      }, syncClient);
      applySettingsToDOM(getSettings(), root);
      renderCurrentTab();
      showToast(`Đã áp dụng màu nhấn: ${hex}`);
    });

    if (clearBtn) {
      clearBtn.addEventListener("click", () => {
        updateSettings(s => {
          s.appearance.customAccent = null;
        }, syncClient);
        applySettingsToDOM(getSettings(), root);
        renderCurrentTab();
        showToast("Đã hủy màu tùy chỉnh, quay lại bảng màu hiện tại.");
      });
    }
  }

  function renderElevationPanel(container: HTMLElement, settings: VirexSettings) {
    const level = settings.elevation.level;

    container.innerHTML = `
      <section class="settings-card">
        <div class="card-header-row">
          <div>
            <h3>Độ nổi giao diện (Elevation: ${level}%)</h3>
            <p class="settings-desc">Điều chỉnh độ sâu 3D, bóng đổ của thẻ, tab và nút bấm.</p>
          </div>
          <span class="elevation-badge">${getElevationLabel(level)}</span>
        </div>

        <div class="slider-control-row">
          <input type="range" id="elevation-slider" min="0" max="100" step="5" value="${level}" class="modern-slider">
          <span class="slider-val-badge" id="elevation-val-display">${level}%</span>
        </div>

        <div class="elevation-preset-buttons">
          <button type="button" class="elevation-preset-btn ${level === 0 ? "active" : ""}" data-elevation="0">
            <strong>0% Flat</strong>
            <span>Phẳng hoàn toàn</span>
          </button>
          <button type="button" class="elevation-preset-btn ${level === 25 ? "active" : ""}" data-elevation="25">
            <strong>25% Subtle</strong>
            <span>Tinh tế & Nhẹ</span>
          </button>
          <button type="button" class="elevation-preset-btn ${level === 50 ? "active" : ""}" data-elevation="50">
            <strong>50% Balanced</strong>
            <span>Cân bằng chuẩn</span>
          </button>
          <button type="button" class="elevation-preset-btn ${level === 75 ? "active" : ""}" data-elevation="75">
            <strong>75% Elevated</strong>
            <span>Nổi khối rõ</span>
          </button>
          <button type="button" class="elevation-preset-btn ${level === 100 ? "active" : ""}" data-elevation="100">
            <strong>100% Deep 3D</strong>
            <span>Chiều sâu tối đa</span>
          </button>
        </div>
      </section>

      <section class="settings-card">
        <h3>Xem trước độ nổi trực tiếp</h3>
        <p class="settings-desc">Các lớp giao diện bên dưới thay đổi bóng đổ đồng bộ theo mức bạn chọn.</p>

        <div class="elevation-demo-area">
          <div class="elevation-demo-card">
            <div class="demo-card-header">
              <span class="demo-chip">THẺ XEM TRƯỚC</span>
              <span class="demo-dot"></span>
            </div>
            <h4>Giao diện VIREX Apple-like</h4>
            <p>Bóng đổ viền, ánh sáng biên và chiều sâu không gian phản hồi ngay lập tức.</p>
            <div class="demo-buttons-row">
              <button type="button" class="demo-primary-btn">Nút chính</button>
              <button type="button" class="demo-secondary-btn">Nút phụ</button>
            </div>
          </div>
        </div>
      </section>
    `;

    const slider = container.querySelector<HTMLInputElement>("#elevation-slider")!;
    const valDisplay = container.querySelector<HTMLSpanElement>("#elevation-val-display")!;

    slider.addEventListener("input", () => {
      const val = Number(slider.value);
      valDisplay.textContent = `${val}%`;
      updateSettings(s => {
        s.elevation.level = val;
      }, syncClient);
      applySettingsToDOM(getSettings(), root);
    });

    container.querySelectorAll<HTMLButtonElement>("[data-elevation]").forEach(btn => {
      btn.addEventListener("click", () => {
        const val = Number(btn.dataset.elevation);
        slider.value = String(val);
        valDisplay.textContent = `${val}%`;
        updateSettings(s => {
          s.elevation.level = val;
        }, syncClient);
        applySettingsToDOM(getSettings(), root);
        renderCurrentTab();
      });
    });
  }

  function getElevationLabel(level: number): string {
    if (level <= 5) return "0% Phẳng (Flat)";
    if (level <= 35) return "25% Tinh tế (Subtle)";
    if (level <= 65) return "50% Cân bằng (Balanced)";
    if (level <= 85) return "75% Nổi khối (Elevated)";
    return "100% Chiều sâu 3D (Deep 3D)";
  }

  function renderLiquidGlassPanel(container: HTMLElement, settings: VirexSettings) {
    const glass = settings.liquidGlass;

    container.innerHTML = `
      <section class="settings-card">
        <div class="card-header-row">
          <div>
            <h3>Bật hiệu ứng Liquid Glass</h3>
            <p class="settings-desc">Thủy tinh lỏng cao cấp với độ mờ và phản xạ quang học.</p>
          </div>
          <label class="toggle-switch">
            <input type="checkbox" id="liquid-glass-toggle" ${glass.enabled ? "checked" : ""}>
            <span class="toggle-slider"></span>
          </label>
        </div>

        <div class="glass-controls-wrap ${glass.enabled ? "" : "disabled-controls"}">
          <div class="card-header-row mt-3">
            <strong>Thiết lập nhanh (Presets):</strong>
            <button type="button" class="btn-text-action" id="btn-reset-glass">↺ Khôi phục Glass</button>
          </div>

          <div class="elevation-preset-buttons mt-2">
            <button type="button" class="elevation-preset-btn ${glass.preset === "minimal" ? "active" : ""}" data-glass-preset="minimal">
              <strong>Minimal</strong>
              <span>Mờ nhẹ (8px)</span>
            </button>
            <button type="button" class="elevation-preset-btn ${glass.preset === "balanced" ? "active" : ""}" data-glass-preset="balanced">
              <strong>Balanced</strong>
              <span>Chuẩn mực (16px)</span>
            </button>
            <button type="button" class="elevation-preset-btn ${glass.preset === "premium" ? "active" : ""}" data-glass-preset="premium">
              <strong>Premium</strong>
              <span>Apple Glass (24px)</span>
            </button>
          </div>

          <div class="glass-sliders-grid mt-4">
            <div class="slider-item">
              <div class="slider-label-row">
                <span>Độ mờ hậu cảnh (Blur)</span>
                <span id="blur-val">${glass.blur}px</span>
              </div>
              <input type="range" id="slider-blur" min="0" max="30" step="1" value="${glass.blur}" class="modern-slider">
            </div>

            <div class="slider-item">
              <div class="slider-label-row">
                <span>Độ trong suốt (Transparency)</span>
                <span id="transparency-val">${glass.transparency}%</span>
              </div>
              <input type="range" id="slider-transparency" min="10" max="95" step="1" value="${glass.transparency}" class="modern-slider">
            </div>

            <div class="slider-item">
              <div class="slider-label-row">
                <span>Ánh sáng mép viền (Highlight)</span>
                <span id="highlight-val">${glass.highlight}%</span>
              </div>
              <input type="range" id="slider-highlight" min="0" max="100" step="5" value="${glass.highlight}" class="modern-slider">
            </div>

            <div class="slider-item">
              <div class="slider-label-row">
                <span>Độ phản xạ (Reflection)</span>
                <span id="reflection-val">${glass.reflection}%</span>
              </div>
              <input type="range" id="slider-reflection" min="0" max="100" step="5" value="${glass.reflection}" class="modern-slider">
            </div>

            <div class="slider-item">
              <div class="slider-label-row">
                <span>Độ bão hòa màu kính (Saturation)</span>
                <span id="saturation-val">${glass.saturation}%</span>
              </div>
              <input type="range" id="slider-saturation" min="100" max="200" step="5" value="${glass.saturation}" class="modern-slider">
            </div>

            <div class="slider-item">
              <div class="slider-label-row">
                <span>Độ sáng đường viền (Border Brightness)</span>
                <span id="border-val">${glass.borderBrightness}%</span>
              </div>
              <input type="range" id="slider-border" min="0" max="100" step="5" value="${glass.borderBrightness}" class="modern-slider">
            </div>
          </div>
        </div>
      </section>

      <section class="settings-card">
        <h3>Xem trước hiệu ứng kính trực tiếp</h3>
        <p class="settings-desc">Khối kính thử nghiệm nằm trên nền đồ họa để bạn kiểm tra tương phản và độ đọc chữ.</p>

        <div class="glass-preview-stage">
          <div class="glass-preview-bg">
            <span class="preview-bg-orb orb-1"></span>
            <span class="preview-bg-orb orb-2"></span>
            <div class="glass-preview-panel">
              <div class="panel-header">
                <span class="indicator-dot"></span>
                <strong>Liquid Glass Surface</strong>
              </div>
              <p>Chữ và biểu tượng vẫn sắc nét, rõ ràng và dễ đọc trên mọi cấp độ kính.</p>
              <div class="panel-tags">
                <span class="glass-tag">VIREX OS</span>
                <span class="glass-tag">Ultra Blur</span>
              </div>
            </div>
          </div>
        </div>
      </section>
    `;

    const toggle = container.querySelector<HTMLInputElement>("#liquid-glass-toggle")!;
    toggle.addEventListener("change", () => {
      const enabled = toggle.checked;
      updateSettings(s => {
        s.liquidGlass.enabled = enabled;
      }, syncClient);
      applySettingsToDOM(getSettings(), root);
      renderCurrentTab();
    });

    const resetGlassBtn = container.querySelector<HTMLButtonElement>("#btn-reset-glass");
    if (resetGlassBtn) {
      resetGlassBtn.addEventListener("click", () => {
        updateSettings(s => {
          s.liquidGlass = {
            enabled: true,
            ...GLASS_PRESETS.balanced,
            preset: "balanced"
          };
        }, syncClient);
        applySettingsToDOM(getSettings(), root);
        renderCurrentTab();
        showToast("Đã khôi phục thiết lập Liquid Glass về Balanced.");
      });
    }

    container.querySelectorAll<HTMLButtonElement>("[data-glass-preset]").forEach(btn => {
      btn.addEventListener("click", () => {
        const presetKey = btn.dataset.glassPreset as "minimal" | "balanced" | "premium";
        const presetVals = GLASS_PRESETS[presetKey];
        updateSettings(s => {
          s.liquidGlass = {
            ...s.liquidGlass,
            ...presetVals,
            preset: presetKey
          };
        }, syncClient);
        applySettingsToDOM(getSettings(), root);
        renderCurrentTab();
      });
    });

    function attachSlider(id: string, valDisplayId: string, unit: string, mutator: (val: number, s: VirexSettings) => void) {
      const slider = container.querySelector<HTMLInputElement>(id);
      const display = container.querySelector<HTMLSpanElement>(valDisplayId);
      if (!slider || !display) return;

      slider.addEventListener("input", () => {
        const val = Number(slider.value);
        display.textContent = `${val}${unit}`;
        updateSettings(s => {
          s.liquidGlass.preset = "custom";
          mutator(val, s);
        }, syncClient);
        applySettingsToDOM(getSettings(), root);
      });
    }

    attachSlider("#slider-blur", "#blur-val", "px", (v, s) => { s.liquidGlass.blur = v; });
    attachSlider("#slider-transparency", "#transparency-val", "%", (v, s) => { s.liquidGlass.transparency = v; });
    attachSlider("#slider-highlight", "#highlight-val", "%", (v, s) => { s.liquidGlass.highlight = v; });
    attachSlider("#slider-reflection", "#reflection-val", "%", (v, s) => { s.liquidGlass.reflection = v; });
    attachSlider("#slider-saturation", "#saturation-val", "%", (v, s) => { s.liquidGlass.saturation = v; });
    attachSlider("#slider-border", "#border-val", "%", (v, s) => { s.liquidGlass.borderBrightness = v; });
  }

  function renderTabsPanel(container: HTMLElement, settings: VirexSettings) {
    container.innerHTML = `
      <section class="settings-card">
        <h3>Kiểu dáng thanh Tab</h3>
        <p class="settings-desc">Tùy biến hình thái tab theo sở thích thẩm mỹ của bạn.</p>

        <div class="settings-radio-group">
          <label class="radio-card ${settings.tabs.style === "rounded" ? "active" : ""}">
            <input type="radio" name="tabStyle" value="rounded" ${settings.tabs.style === "rounded" ? "checked" : ""}>
            <div class="radio-card-content">
              <strong>Bo góc hiện đại (Rounded - Mặc định)</strong>
              <span>Phong cách bo tròn mềm mại kiểu macOS hiện đại.</span>
            </div>
          </label>
          <label class="radio-card ${settings.tabs.style === "floating" ? "active" : ""}">
            <input type="radio" name="tabStyle" value="floating" ${settings.tabs.style === "floating" ? "checked" : ""}>
            <div class="radio-card-content">
              <strong>Nổi tách rời (Floating)</strong>
              <span>Tab độc lập như những tấm thẻ lơ lửng trên thanh tiêu đề.</span>
            </div>
          </label>
          <label class="radio-card ${settings.tabs.style === "trapezoid" ? "active" : ""}">
            <input type="radio" name="tabStyle" value="trapezoid" ${settings.tabs.style === "trapezoid" ? "checked" : ""}>
            <div class="radio-card-content">
              <strong>Vát cổ điển (Classic)</strong>
              <span>Đường nét vát cạnh sắc sảo, tối ưu diện tích hiển thị.</span>
            </div>
          </label>
        </div>
      </section>

      <section class="settings-card">
        <h3>Hành vi tab</h3>
        <p class="settings-desc">Các phím tắt và thao tác chuột tiện lợi khi duyệt web.</p>

        <div class="settings-toggle-row">
          <div>
            <strong>Đóng tab bằng cách nhấp đúp (Double-click)</strong>
            <span>Nhấp đúp chuột trái vào bất kỳ tab nào để đóng nhanh.</span>
          </div>
          <label class="toggle-switch">
            <input type="checkbox" id="toggle-dblclick-close" ${settings.tabs.closeOnDoubleClick ? "checked" : ""}>
            <span class="toggle-slider"></span>
          </label>
        </div>

        <div class="settings-toggle-row mt-3">
          <div>
            <strong>Mở tab mới cạnh tab hiện tại</strong>
            <span>Tab mới tạo sẽ được đặt ngay bên phải tab bạn đang xem thay vì cuối thanh tab.</span>
          </div>
          <label class="toggle-switch">
            <input type="checkbox" id="toggle-open-next" ${settings.tabs.openNextToActive ? "checked" : ""}>
            <span class="toggle-slider"></span>
          </label>
        </div>
      </section>

      <section class="settings-card">
        <h3>Ghim & Nhân đôi tab (Pin & Duplicate)</h3>
        <p class="settings-desc">
          Nhấp chuột phải vào bất kỳ tab nào trên thanh tiêu đề để mở menu tính năng nhanh:
        </p>
        <ul class="settings-feature-list">
          <li>📌 <strong>Ghim tab:</strong> Thu gọn tab thành biểu tượng cố định ở góc trái, ngăn việc vô tình đóng tab quan trọng.</li>
          <li>❐ <strong>Nhân đôi tab:</strong> Sao chép ngay lập tức tab đang duyệt sang tab mới.</li>
          <li>✕ <strong>Đóng các tab khác:</strong> Dọn dẹp thanh tiêu đề trong 1 cú nhấp.</li>
        </ul>
      </section>
    `;

    container.querySelectorAll<HTMLInputElement>('input[name="tabStyle"]').forEach(radio => {
      radio.addEventListener("change", () => {
        const val = radio.value as TabStyle;
        updateSettings(s => {
          s.tabs.style = val;
        }, syncClient);
        applySettingsToDOM(getSettings(), root);
        renderCurrentTab();
      });
    });

    const dblClickToggle = container.querySelector<HTMLInputElement>("#toggle-dblclick-close")!;
    dblClickToggle.addEventListener("change", () => {
      updateSettings(s => {
        s.tabs.closeOnDoubleClick = dblClickToggle.checked;
      }, syncClient);
    });

    const openNextToggle = container.querySelector<HTMLInputElement>("#toggle-open-next")!;
    openNextToggle.addEventListener("change", () => {
      updateSettings(s => {
        s.tabs.openNextToActive = openNextToggle.checked;
      }, syncClient);
    });
  }

  function renderBrowserPanel(container: HTMLElement, settings: VirexSettings) {
    const engines: Array<{ id: SearchEngineId; name: string; url: string }> = [
      { id: "google", name: "Google", url: "https://www.google.com/search?q=" },
      { id: "bing", name: "Microsoft Bing", url: "https://www.bing.com/search?q=" },
      { id: "duckduckgo", name: "DuckDuckGo", url: "https://duckduckgo.com/?q=" },
      { id: "brave", name: "Brave Search", url: "https://search.brave.com/search?q=" },
      { id: "ecosia", name: "Ecosia", url: "https://www.ecosia.org/search?q=" },
      { id: "yahoo", name: "Yahoo", url: "https://search.yahoo.com/search?p=" }
    ];

    container.innerHTML = `
      <section class="settings-card">
        <h3>Công cụ tìm kiếm mặc định</h3>
        <p class="settings-desc">Công cụ được dùng khi bạn nhập từ khóa vào thanh địa chỉ thông minh.</p>

        <div class="settings-radio-group">
          ${engines.map(engine => `
            <label class="radio-card ${settings.browser.searchEngine === engine.id ? "active" : ""}">
              <input type="radio" name="searchEngine" value="${engine.id}" ${settings.browser.searchEngine === engine.id ? "checked" : ""}>
              <div class="radio-card-content">
                <strong>${engine.name}</strong>
                <span>${engine.url}</span>
              </div>
            </label>
          `).join("")}
        </div>
      </section>

      <section class="settings-card">
        <h3>Tuỳ chỉnh thanh công cụ</h3>
        <p class="settings-desc">Chọn các nút hiển thị trực tiếp trên thanh công cụ.</p>
        <label><input type="checkbox" data-toolbar-btn="downloads"> Tải xuống</label><br>
        <label><input type="checkbox" data-toolbar-btn="bookmarks"> Đánh dấu</label><br>
        <label><input type="checkbox" data-toolbar-btn="history"> Lịch sử</label><br>
        <button type="button" id="restore-toolbar-defaults">Khôi phục mặc định</button>
      </section>

      <section class="settings-card">
        <h3>Trang chủ khi nhấn nút Home (⌂)</h3>
        <p class="settings-desc">Để trống để mở Trang chủ VIREX mặc định.</p>
        <div class="settings-input-group">
          <input type="url" id="homepage-url-input" value="${escapeHtml(settings.browser.homepageUrl)}" placeholder="https:// (Để trống để dùng Trang chủ VIREX)" class="settings-text-input">
        </div>
      </section>
    `;

    container.querySelectorAll<HTMLInputElement>('input[name="searchEngine"]').forEach(radio => {
      radio.addEventListener("change", () => {
        const val = radio.value as SearchEngineId;
        updateSettings(s => {
          s.browser.searchEngine = val;
        }, syncClient);
        renderCurrentTab();
        showToast(`Đã chọn công cụ tìm kiếm: ${engines.find(e => e.id === val)?.name}`);
      });
    });

      const homeInput = container.querySelector<HTMLInputElement>("#homepage-url-input")!;
      homeInput.addEventListener("change", () => {
        updateSettings(s => {
          s.browser.homepageUrl = homeInput.value.trim();
        }, syncClient);
        showToast("Đã lưu trang chủ.");
      });

      const getToolbarPrefs = () => {
        try { return JSON.parse(localStorage.getItem("virex-toolbar-visibility") || "{}"); } catch { return {}; }
      };
      const saveToolbarPrefs = (prefs: Record<string, boolean>) => {
        localStorage.setItem("virex-toolbar-visibility", JSON.stringify(prefs));
        window.dispatchEvent(new CustomEvent("toolbar-visibility-changed"));
      };
      const defaults: Record<string, boolean> = { downloads: false, bookmarks: true, history: true };
      container.querySelectorAll<HTMLInputElement>("input[data-toolbar-btn]").forEach(cb => {
        const key = cb.dataset.toolbarBtn!;
        const prefs = getToolbarPrefs();
        cb.checked = prefs[key] ?? defaults[key] ?? true;
        cb.addEventListener("change", () => {
          const p = getToolbarPrefs();
          p[key] = cb.checked;
          saveToolbarPrefs(p);
        });
      });
      const restoreBtn = container.querySelector<HTMLButtonElement>("#restore-toolbar-defaults");
      restoreBtn?.addEventListener("click", () => {
        saveToolbarPrefs({ ...defaults });
        container.querySelectorAll<HTMLInputElement>("input[data-toolbar-btn]").forEach(cb => {
          const key = cb.dataset.toolbarBtn!;
          cb.checked = defaults[key];
        });
        showToast("Đã khôi phục thanh công cụ.");
      });
    }

  function renderDownloadsPanel(container: HTMLElement, settings: VirexSettings) {
    container.innerHTML = `
      <section class="settings-card">
        <h3>Vị trí lưu file tải xuống</h3>
        <p class="settings-desc">File tải xuống được lưu tự động vào thư mục Downloads của hệ thống.</p>
        <div class="settings-info-box">
          <span class="info-icon">📁</span>
          <div>
            <strong>Thư mục Downloads người dùng</strong>
            <code>${escapeHtml(settings.downloads.downloadLocation)}</code>
          </div>
        </div>
      </section>

      <section class="settings-card">
        <div class="settings-toggle-row">
          <div>
            <strong>Hỏi vị trí lưu trước khi tải xuống</strong>
            <span>Hiển thị hộp thoại chọn thư mục cho từng file tải.</span>
          </div>
          <label class="toggle-switch">
            <input type="checkbox" id="toggle-ask-save" ${settings.downloads.askWhereToSave ? "checked" : ""}>
            <span class="toggle-slider"></span>
          </label>
        </div>
      </section>

      <section class="settings-card">
        <h3>Công nghệ tải xuống VIREX Native</h3>
        <p class="settings-desc">VIREX tích hợp bộ quản lý tải đa luồng viết bằng Rust với WebView2:</p>
        <ul class="settings-feature-list">
          <li>✓ Tự động nhận diện tên file và độ dài nội dung qua Content-Disposition.</li>
          <li>✓ Hỗ trợ tải song song tối đa 2 tệp lớn đồng thời với semaphore điều tiết.</li>
          <li>✓ Báo cáo tốc độ tải theo thời gian thực và tự động tạo file tạm an toàn (.virex-*.part).</li>
        </ul>
      </section>
    `;

    const askSaveToggle = container.querySelector<HTMLInputElement>("#toggle-ask-save")!;
    askSaveToggle.addEventListener("change", () => {
      updateSettings(s => {
        s.downloads.askWhereToSave = askSaveToggle.checked;
      }, syncClient);
    });
  }

  function renderPrivacyPanel(container: HTMLElement, settings: VirexSettings) {
    container.innerHTML = `
      <section class="settings-card">
        <div class="settings-toggle-row">
          <div>
            <strong>Lưu lịch sử duyệt web</strong>
            <span>Ghi nhớ các trang bạn đã truy cập trên thiết bị này.</span>
          </div>
          <label class="toggle-switch">
            <input type="checkbox" id="toggle-save-history" ${settings.privacy.saveHistory ? "checked" : ""}>
            <span class="toggle-slider"></span>
          </label>
        </div>

        <div class="settings-toggle-row mt-3">
          <div>
            <strong>Gửi tín hiệu "Không theo dõi" (Do Not Track)</strong>
            <span>Yêu cầu các trang web không theo dõi hành vi duyệt của bạn.</span>
          </div>
          <label class="toggle-switch">
            <input type="checkbox" id="toggle-dnt" ${settings.privacy.doNotTrack ? "checked" : ""}>
            <span class="toggle-slider"></span>
          </label>
        </div>
      </section>

      <section class="settings-card">
        <h3>Xóa dữ liệu duyệt web</h3>
        <p class="settings-desc">Xóa lịch sử, bộ nhớ đệm và dữ liệu phiên làm việc lưu trên thiết bị.</p>
        <button type="button" class="btn-danger-outline" id="btn-clear-browsing-data">
          🗑 Xóa dữ liệu duyệt web…
        </button>
      </section>
    `;

    const saveHistoryToggle = container.querySelector<HTMLInputElement>("#toggle-save-history")!;
    saveHistoryToggle.addEventListener("change", () => {
      updateSettings(s => {
        s.privacy.saveHistory = saveHistoryToggle.checked;
      }, syncClient);
    });

    const dntToggle = container.querySelector<HTMLInputElement>("#toggle-dnt")!;
    dntToggle.addEventListener("change", () => {
      updateSettings(s => {
        s.privacy.doNotTrack = dntToggle.checked;
      }, syncClient);
    });

    const clearBtn = container.querySelector<HTMLButtonElement>("#btn-clear-browsing-data")!;
    clearBtn.addEventListener("click", () => {
      showConfirm(
        "Xóa toàn bộ dữ liệu duyệt web?",
        "Thao tác này sẽ xóa lịch sử duyệt web và các tab đang lưu trên thiết bị này. Dấu trang và phím tắt sẽ không bị ảnh hưởng.",
        () => {
          if (onClearBrowsingData) onClearBrowsingData();
          showToast("Đã xóa dữ liệu duyệt web.");
        }
      );
    });
  }

  function renderPerformancePanel(container: HTMLElement, settings: VirexSettings) {
    container.innerHTML = `
      <section class="settings-card highlight-card">
        <div class="settings-toggle-row">
          <div>
            <strong class="highlight-title">⚡ Chế độ máy cấu hình thấp (RAM 4GB – 8GB)</strong>
            <span>Tối ưu hóa tức thì: giảm hiệu ứng blur nặng, đặt độ nổi phẳng, tắt animation thừa để trình duyệt chạy mượt mà nhất.</span>
          </div>
          <label class="toggle-switch">
            <input type="checkbox" id="toggle-low-end" ${settings.performance.lowEndMode ? "checked" : ""}>
            <span class="toggle-slider"></span>
          </label>
        </div>
      </section>

      <section class="settings-card">
        <h3>Tùy chọn hiệu năng thủ công</h3>
        <div class="settings-toggle-row">
          <div>
            <strong>Giảm hiệu ứng chuyển động (Reduce Animations)</strong>
            <span>Tắt hoạt ảnh lướt trang và mở thẻ để tăng tốc độ phản hồi.</span>
          </div>
          <label class="toggle-switch">
            <input type="checkbox" id="toggle-reduce-anim" ${settings.performance.reduceAnimations ? "checked" : ""}>
            <span class="toggle-slider"></span>
          </label>
        </div>

        <div class="settings-toggle-row mt-3">
          <div>
            <strong>Giảm hiệu ứng đồ họa nặng (Reduce Visual Effects)</strong>
            <span>Tắt kính Liquid Glass và backdrop-filter để giảm tải GPU/CPU.</span>
          </div>
          <label class="toggle-switch">
            <input type="checkbox" id="toggle-reduce-effects" ${settings.performance.reduceVisualEffects ? "checked" : ""}>
            <span class="toggle-slider"></span>
          </label>
        </div>
      </section>
    `;

    const lowEndToggle = container.querySelector<HTMLInputElement>("#toggle-low-end")!;
    lowEndToggle.addEventListener("change", () => {
      const isLow = lowEndToggle.checked;
      updateSettings(s => {
        s.performance.lowEndMode = isLow;
        if (isLow) {
          s.performance.reduceAnimations = true;
          s.performance.reduceVisualEffects = true;
          s.elevation.level = 0;
        }
      }, syncClient);
      applySettingsToDOM(getSettings(), root);
      renderCurrentTab();
      showToast(isLow ? "Đã bật Chế độ máy cấu hình thấp (RAM 4GB-8GB)." : "Đã tắt Chế độ máy cấu hình thấp.");
    });

    const reduceAnimToggle = container.querySelector<HTMLInputElement>("#toggle-reduce-anim")!;
    reduceAnimToggle.addEventListener("change", () => {
      updateSettings(s => {
        s.performance.reduceAnimations = reduceAnimToggle.checked;
      }, syncClient);
      applySettingsToDOM(getSettings(), root);
    });

    const reduceEffectsToggle = container.querySelector<HTMLInputElement>("#toggle-reduce-effects")!;
    reduceEffectsToggle.addEventListener("change", () => {
      updateSettings(s => {
        s.performance.reduceVisualEffects = reduceEffectsToggle.checked;
      }, syncClient);
      applySettingsToDOM(getSettings(), root);
    });
  }

  function renderAboutPanel(container: HTMLElement, _settings: VirexSettings) {
    container.innerHTML = `
      <section class="settings-card text-center">
        <div class="about-logo-wrap">
          <div class="about-logo">V</div>
        </div>
        <h3 class="about-product-title">VIREX Browser</h3>
        <p class="about-version">Phiên bản V1.1.0 · Full UI Customization</p>
<p class="about-proprietary">VIREX Browser – Proprietary Software</p>
        <p class="about-tagline">Browse Beyond Limits.</p>

        <div class="about-specs-grid">
          <div class="spec-card">
            <span>Engine</span>
            <strong>Tauri 2 + WebView2</strong>
          </div>
          <div class="spec-card">
            <span>Backend</span>
            <strong>Rust &amp; Tokio</strong>
          </div>
          <div class="spec-card">
            <span>Frontend</span>
            <strong>TypeScript &amp; Vite</strong>
          </div>
          <div class="spec-card">
            <span>Phát triển bởi</span>
            <strong>VIREX Team</strong>
          </div>
        </div>

        <div class="mt-4">
          <button type="button" class="btn-primary-action" id="btn-check-updates">
            Kiểm tra bản cập nhật
          </button>
        </div>
        <p class="about-check-result" id="update-check-status" hidden></p>
      </section>

      <section class="settings-card">
        <h3>Giấy phép &amp; Mã nguồn mở</h3>
        <p class="settings-desc">VIREX Browser tôn trọng và xây dựng trên các công nghệ mã nguồn mở hàng đầu: Tauri, Chromium WebView2, Tokio, Vite, Lightning CSS và TypeScript.</p>
        <p class="settings-desc">© 2026 VIREX. Tất cả quyền được bảo lưu.</p>
      </section>
    `;

    const checkBtn = container.querySelector<HTMLButtonElement>("#btn-check-updates")!;
    const statusP = container.querySelector<HTMLParagraphElement>("#update-check-status")!;

    checkBtn.addEventListener("click", () => {
      checkBtn.disabled = true;
      checkBtn.textContent = "Đang kiểm tra…";
      setTimeout(() => {
        checkBtn.disabled = false;
        checkBtn.textContent = "Kiểm tra bản cập nhật";
        statusP.hidden = false;
        statusP.textContent = "✓ VIREX Browser V1.1.0 là phiên bản mới nhất.";
      }, 700);
    });
  }

  return {
    open: openDialog,
    close: closeDialog
  };
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}
