import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { openPath, revealItemInDir } from "@tauri-apps/plugin-opener";

type DownloadStatus =
  | "starting"
  | "downloading"
  | "cancelling"
  | "completed"
  | "failed"
  | "cancelled";

type DownloadItem = {
  id: string;
  fileName: string;
  status: DownloadStatus;
  downloadedBytes: number;
  totalBytes: number | null;
  speedBytesPerSec: number;
  percent: number | null;
  detail?: string;
  path?: string;
  retryable: boolean;
};

type DownloadStartedEvent = {
  id: string;
  fileName: string;
};

type DownloadProgressEvent = {
  id: string;
  fileName: string;
  downloadedBytes: number;
  totalBytes: number | null;
  speedBytesPerSec: number;
  percent: number | null;
};

type DownloadFinishedEvent = {
  id: string;
  fileName: string;
  path: string;
  totalBytes: number;
};

type DownloadErrorEvent = {
  id: string;
  fileName: string;
  error: string;
  cancelled: boolean;
  retryable: boolean;
};

export interface DownloadManagerOptions {
  isOverlay?: boolean;
  onClose?: () => void;
  onHeightChange?: (height: number) => void;
}

export function initializeDownloadManager(
  root: HTMLElement,
  options: DownloadManagerOptions = {}
): { open: () => void; close: () => void } {
  const overlay = document.createElement("div");
  overlay.className = "download-manager-backdrop";
  overlay.id = "download-manager";
  overlay.hidden = options.isOverlay ? false : true;
  overlay.innerHTML = `
    <section class="download-manager-window" role="dialog" aria-modal="true"
      aria-labelledby="download-manager-title">
      <header class="download-manager-header">
        <div>
          <span class="download-manager-eyebrow">VIREX TRANSFERS</span>
          <h2 id="download-manager-title">Tải xuống</h2>
        </div>
        <button type="button" class="download-manager-close" data-action="close-downloads"
          aria-label="Đóng trình quản lý tải xuống">×</button>
      </header>

      <p class="download-manager-hint">Tải xuống từ website sẽ tự động xuất hiện tại đây.</p>
      <details class="download-manager-advanced">
        <summary>Tải thủ công từ URL (nâng cao)</summary>
        <form class="download-manager-form" id="download-form">
          <label class="download-manager-label" for="download-url">Địa chỉ tải xuống</label>
          <div class="download-manager-input-row">
            <input id="download-url" type="url" autocomplete="url"
              placeholder="https://example.com/file.zip" />
            <button type="submit" class="download-manager-start">Tải file</button>
          </div>
        </form>
      </details>

      <p class="download-manager-message" id="download-message" role="status" hidden></p>
      <div class="download-manager-list" id="downloads-list" aria-live="polite"></div>
      <p class="download-manager-empty" id="downloads-empty">
        Chưa có tác vụ tải xuống.
      </p>
    </section>
  `;
  root.append(overlay);

  const form = overlay.querySelector<HTMLFormElement>("#download-form")!;
  const urlInput = overlay.querySelector<HTMLInputElement>("#download-url")!;
  const message = overlay.querySelector<HTMLParagraphElement>("#download-message")!;
  const list = overlay.querySelector<HTMLDivElement>("#downloads-list")!;
  const empty = overlay.querySelector<HTMLParagraphElement>("#downloads-empty")!;
  const closeButton = overlay.querySelector<HTMLButtonElement>(".download-manager-close")!;
  const downloads = new Map<string, DownloadItem>();
  let listenersPromise: Promise<void> | null = null;
  let listenerError: string | null = null;

  function setMessage(value: string, isError = false) {
    message.textContent = value;
    message.classList.toggle("is-error", isError);
    message.hidden = !value;
  }

  function ensureItem(id: string, fileName: string): DownloadItem {
    const existing = downloads.get(id);
    if (existing) {
      if (fileName) existing.fileName = fileName;
      return existing;
    }

    const item: DownloadItem = {
      id,
      fileName: fileName || "Đang tải file",
      status: "downloading",
      downloadedBytes: 0,
      totalBytes: null,
      speedBytesPerSec: 0,
      percent: null,
      retryable: false
    };
    downloads.set(id, item);
    return item;
  }

  function formatBytes(bytes: number): string {
    if (bytes < 1024) return `${bytes} B`;
    const units = ["KB", "MB", "GB", "TB"];
    let value = bytes / 1024;
    let unitIndex = 0;
    while (value >= 1024 && unitIndex < units.length - 1) {
      value /= 1024;
      unitIndex += 1;
    }
    return `${value.toFixed(value >= 100 ? 0 : 1)} ${units[unitIndex]}`;
  }

  function statusLabel(status: DownloadStatus): string {
    switch (status) {
      case "starting": return "Đang khởi tạo";
      case "downloading": return "Đang tải";
      case "cancelling": return "Đang hủy";
      case "completed": return "Hoàn tất";
      case "failed": return "Thất bại";
      case "cancelled": return "Đã hủy";
    }
  }

  function createAction(
    label: string,
    action: string,
    item: DownloadItem
  ): HTMLButtonElement {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "download-manager-action";
    button.dataset.downloadAction = action;
    button.dataset.downloadId = item.id;
    button.textContent = label;
    return button;
  }

  function renderItem(item: DownloadItem): HTMLElement {
    const row = document.createElement("article");
    row.className = "download-manager-item";

    const heading = document.createElement("div");
    heading.className = "download-manager-item-heading";
    const name = document.createElement("span");
    name.className = "download-manager-file-name";
    name.textContent = item.fileName;
    name.title = item.path ?? item.fileName;
    const status = document.createElement("span");
    status.className = `download-manager-status is-${item.status}`;
    status.textContent = statusLabel(item.status);
    heading.append(name, status);
    row.append(heading);

    const progress = document.createElement("progress");
    progress.className = "download-manager-progress";
    progress.max = 100;
    if (item.percent === null) {
      progress.removeAttribute("value");
    } else {
      progress.value = item.percent;
    }
    row.append(progress);

    const size = item.totalBytes === null
      ? formatBytes(item.downloadedBytes)
      : `${formatBytes(item.downloadedBytes)} / ${formatBytes(item.totalBytes)}`;
    const percent = item.percent === null ? "" : ` · ${Math.floor(item.percent)}%`;
    const speed = item.status === "downloading" || item.status === "cancelling"
      ? ` · ${formatBytes(item.speedBytesPerSec)}/s`
      : "";
    const details = document.createElement("div");
    details.className = "download-manager-details";
    details.textContent = `${size}${percent}${speed}`;
    row.append(details);

    if (item.detail) {
      const detail = document.createElement("p");
      detail.className = item.status === "failed"
        ? "download-manager-error"
        : "download-manager-note";
      detail.textContent = item.detail;
      row.append(detail);
    }

    const actions = document.createElement("div");
    actions.className = "download-manager-actions";
    if (item.status === "starting" || item.status === "downloading") {
      actions.append(createAction("Hủy", "cancel", item));
    }
    if (item.status === "failed" && item.retryable) {
      actions.append(createAction("Thử lại", "retry", item));
    }
    if (item.status === "completed" && item.path) {
      actions.append(
        createAction("Mở file", "open-file", item),
        createAction("Mở thư mục", "open-folder", item)
      );
    }
    if (actions.childElementCount > 0) row.append(actions);
    return row;
  }

  function renderGroup(title: string, items: DownloadItem[]): HTMLElement | null {
    if (items.length === 0) return null;
    const section = document.createElement("section");
    section.className = "download-manager-section";
    const heading = document.createElement("h3");
    heading.textContent = title;
    section.append(heading, ...items.map(renderItem));
    return section;
  }

  function render() {
    list.replaceChildren();
    const items = Array.from(downloads.values()).reverse();
    empty.hidden = items.length > 0;

    const active = items.filter(item =>
      item.status === "starting"
      || item.status === "downloading"
      || item.status === "cancelling"
    );
    const completed = items.filter(item => item.status === "completed");
    const interrupted = items.filter(item =>
      item.status === "failed" || item.status === "cancelled"
    );

    for (const section of [
      renderGroup("Đang tải", active),
      renderGroup("Completed", completed),
      renderGroup("Chưa hoàn tất", interrupted)
    ]) {
      if (section) list.append(section);
    }

    if (options.onHeightChange) {
      requestAnimationFrame(() => {
        const windowEl = overlay.querySelector<HTMLElement>(".download-manager-window");
        if (windowEl) {
          const naturalHeight = windowEl.scrollHeight;
          const targetHeight = Math.min(520, Math.max(200, naturalHeight));
          options.onHeightChange!(targetHeight);
        }
      });
    }
  }

  async function ensureListeners() {
    if (!listenersPromise) {
      let setup!: Promise<void>;
      setup = (async () => {
        const unlisten: UnlistenFn[] = [];
        try {
          unlisten.push(await listen<DownloadStartedEvent>("download-started", ({ payload }) => {
            const item = ensureItem(payload.id, payload.fileName);
            item.status = "starting";
            item.detail = undefined;
            item.retryable = false;
            render();
          }));
          unlisten.push(await listen<DownloadProgressEvent>("download-progress", ({ payload }) => {
            const item = ensureItem(payload.id, payload.fileName);
            item.status = "downloading";
            item.downloadedBytes = payload.downloadedBytes;
            item.totalBytes = payload.totalBytes;
            item.speedBytesPerSec = payload.speedBytesPerSec;
            item.percent = payload.percent;
            render();
          }));
          unlisten.push(await listen<DownloadFinishedEvent>("download-finished", ({ payload }) => {
            const item = ensureItem(payload.id, payload.fileName);
            item.status = "completed";
            item.fileName = payload.fileName;
            item.downloadedBytes = payload.totalBytes;
            item.totalBytes = payload.totalBytes;
            item.percent = 100;
            item.speedBytesPerSec = 0;
            item.path = payload.path;
            item.detail = `Đã lưu tại ${payload.path}`;
            item.retryable = false;
            render();
            window.dispatchEvent(new CustomEvent("virex-download-history", {
              detail: {
                id: payload.id,
                fileName: payload.fileName,
                status: "completed",
                totalBytes: payload.totalBytes,
                completedAt: Date.now()
              }
            }));
          }));
          unlisten.push(await listen<DownloadErrorEvent>("download-error", ({ payload }) => {
            const item = ensureItem(payload.id, payload.fileName);
            item.status = payload.cancelled ? "cancelled" : "failed";
            item.fileName = payload.fileName;
            item.speedBytesPerSec = 0;
            item.detail = payload.error;
            item.retryable = payload.retryable;
            render();
            window.dispatchEvent(new CustomEvent("virex-download-history", {
              detail: {
                id: payload.id,
                fileName: payload.fileName,
                status: payload.cancelled ? "cancelled" : "failed",
                totalBytes: item.downloadedBytes,
                completedAt: Date.now()
              }
            }));
          }));
        } catch (error) {
          unlisten.forEach(stopListening => stopListening());
          if (listenersPromise === setup) listenersPromise = null;
          throw error;
        }
      })();
      listenersPromise = setup;
    }

    await listenersPromise;
  }

  form.addEventListener("submit", async event => {
    event.preventDefault();
    const url = urlInput.value.trim();
    if (!url) {
      setMessage("Hãy nhập địa chỉ HTTP hoặc HTTPS.", true);
      return;
    }

    try {
      await ensureListeners();
    } catch (error) {
      setMessage(`Không thể kết nối trình quản lý tải xuống: ${String(error)}`, true);
      return;
    }

    const id = crypto.randomUUID();
    downloads.set(id, {
      id,
      fileName: "Đang nhận tên file…",
      status: "starting",
      downloadedBytes: 0,
      totalBytes: null,
      speedBytesPerSec: 0,
      percent: null,
      retryable: false
    });
    render();
    setMessage("");

    try {
      await invoke<string>("start_download", { id, url });
      urlInput.value = "";
    } catch (error) {
      const item = downloads.get(id)!;
      item.status = "failed";
      item.detail = String(error);
      render();
      setMessage(`Không thể bắt đầu tải: ${String(error)}`, true);
    }
  });

  overlay.addEventListener("click", async event => {
    const target = event.target;
    if (!(target instanceof HTMLElement)) return;

    if (target.closest("[data-action='close-downloads']")) {
      overlay.hidden = true;
      if (options.onClose) {
        options.onClose();
      }
      window.dispatchEvent(new CustomEvent("download-manager-closed"));
      return;
    }

    const button = target.closest<HTMLButtonElement>("[data-download-action]");
    if (!button) return;
    const id = button.dataset.downloadId;
    const action = button.dataset.downloadAction;
    const item = id ? downloads.get(id) : undefined;
    if (!item) return;

    if (action === "cancel") {
      item.status = "cancelling";
      render();
      try {
        await invoke("cancel_download", { id });
      } catch (error) {
        item.status = "downloading";
        item.detail = String(error);
        render();
      }
      return;
    }

    if (action === "retry") {
      item.status = "starting";
      item.downloadedBytes = 0;
      item.totalBytes = null;
      item.speedBytesPerSec = 0;
      item.percent = null;
      item.detail = undefined;
      item.retryable = false;
      render();
      try {
        await invoke("retry_download", { id });
      } catch (error) {
        item.status = "failed";
        item.detail = String(error);
        render();
      }
      return;
    }

    if (item.path && action === "open-file") {
      try {
        await openPath(item.path);
      } catch (error) {
        item.detail = `Không thể mở file: ${String(error)}`;
        render();
      }
    } else if (item.path && action === "open-folder") {
      try {
        await revealItemInDir(item.path);
      } catch (error) {
        item.detail = `Không thể mở thư mục: ${String(error)}`;
        render();
      }
    }
  });

  void ensureListeners().catch(error => {
    listenerError = String(error);
  });

  return {
    open() {
      overlay.hidden = false;
      setMessage(listenerError
        ? `Không thể kết nối trình quản lý tải xuống: ${listenerError}`
        : "");
      void ensureListeners().then(render).catch(error => {
        setMessage(`Không thể kết nối trình quản lý tải xuống: ${String(error)}`, true);
      });
      closeButton.focus();
    },
    close() {
      overlay.hidden = true;
      if (options.onClose) options.onClose();
      window.dispatchEvent(new CustomEvent("download-manager-closed"));
    }
  };
}
