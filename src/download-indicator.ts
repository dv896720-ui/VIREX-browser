import { listen } from "@tauri-apps/api/event";

type IndicatorDownload = {
  downloadedBytes: number;
  totalBytes: number | null;
  percent: number | null;
  active: boolean; // false = completed/cancelled/failed
};

type DownloadProgressEvent = {
  id: string;
  fileName: string;
  downloadedBytes: number;
  totalBytes: number | null;
  speedBytesPerSec: number;
  percent: number | null;
};

type DownloadStartedEvent = {
  id: string;
  fileName: string;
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

const SIZE = 28;
const STROKE = 3;
const RADIUS = (SIZE - STROKE) / 2;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

export function initDownloadIndicator(
  container: HTMLElement,
  openDownloadManager: () => void
): void {
  // --- Build DOM ---
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "nav-button dl-indicator";
  btn.title = "Tiến trình tải xuống";
  btn.setAttribute("aria-label", "Mở Download Manager");
  btn.hidden = true;

  btn.innerHTML = `
    <svg class="dl-indicator__ring" width="${SIZE}" height="${SIZE}" viewBox="0 0 ${SIZE} ${SIZE}"
         fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <circle class="dl-indicator__track"
        cx="${SIZE / 2}" cy="${SIZE / 2}" r="${RADIUS}"
        stroke-width="${STROKE}" />
      <circle class="dl-indicator__fill"
        cx="${SIZE / 2}" cy="${SIZE / 2}" r="${RADIUS}"
        stroke-width="${STROKE}"
        stroke-linecap="round"
        stroke-dasharray="${CIRCUMFERENCE}"
        stroke-dashoffset="${CIRCUMFERENCE}"
        transform="rotate(-90 ${SIZE / 2} ${SIZE / 2})" />
    </svg>
    <span class="dl-indicator__label">···</span>
  `;

  container.appendChild(btn);

  const fillEl = btn.querySelector<SVGCircleElement>(".dl-indicator__fill")!;
  const labelEl = btn.querySelector<HTMLSpanElement>(".dl-indicator__label")!;

  // --- State ---
  const downloads = new Map<string, IndicatorDownload>();

  function computeOverall(): { percent: number | null; hasActive: boolean } {
    let totalDl = 0;
    let totalFull = 0;
    let hasKnownSize = false;
    let hasActive = false;

    for (const d of downloads.values()) {
      if (!d.active) continue;
      hasActive = true;
      totalDl += d.downloadedBytes;
      if (d.totalBytes !== null) {
        totalFull += d.totalBytes;
        hasKnownSize = true;
      }
    }

    if (!hasActive) return { percent: null, hasActive: false };
    if (!hasKnownSize || totalFull === 0) return { percent: null, hasActive: true };
    return { percent: Math.min(100, (totalDl / totalFull) * 100), hasActive: true };
  }

  function update() {
    const { percent, hasActive } = computeOverall();

    if (!hasActive) {
      btn.hidden = true;
      return;
    }

    btn.hidden = false;

    if (percent === null) {
      // Indeterminate — spinning ring
      btn.classList.add("dl-indicator--spin");
      fillEl.style.strokeDashoffset = String(CIRCUMFERENCE * 0.65);
      labelEl.textContent = "···";
    } else {
      btn.classList.remove("dl-indicator--spin");
      const offset = CIRCUMFERENCE * (1 - percent / 100);
      fillEl.style.strokeDashoffset = String(offset);
      labelEl.textContent = `${Math.round(percent)}%`;
    }
  }

  // --- Tauri event listeners ---
  void listen<DownloadStartedEvent>("download-started", ({ payload }) => {
    downloads.set(payload.id, {
      downloadedBytes: 0,
      totalBytes: null,
      percent: null,
      active: true,
    });
    update();
  });

  void listen<DownloadProgressEvent>("download-progress", ({ payload }) => {
    const existing = downloads.get(payload.id);
    if (existing) {
      existing.downloadedBytes = payload.downloadedBytes;
      existing.totalBytes = payload.totalBytes;
      existing.percent = payload.percent;
    } else {
      downloads.set(payload.id, {
        downloadedBytes: payload.downloadedBytes,
        totalBytes: payload.totalBytes,
        percent: payload.percent,
        active: true,
      });
    }
    update();
  });

  void listen<DownloadFinishedEvent>("download-finished", ({ payload }) => {
    const existing = downloads.get(payload.id);
    if (existing) {
      existing.active = false;
      existing.downloadedBytes = payload.totalBytes;
      existing.totalBytes = payload.totalBytes;
      existing.percent = 100;
    }
    update();
    // Auto-hide after 2.5 s when all done
    scheduleAutoHide();
  });

  void listen<DownloadErrorEvent>("download-error", ({ payload }) => {
    const existing = downloads.get(payload.id);
    if (existing) existing.active = false;
    update();
    scheduleAutoHide();
  });

  let hideTimer: ReturnType<typeof setTimeout> | null = null;
  function scheduleAutoHide() {
    if (hideTimer !== null) clearTimeout(hideTimer);
    hideTimer = setTimeout(() => {
      const { hasActive } = computeOverall();
      if (!hasActive) {
        btn.hidden = true;
        // Purge finished downloads from local state after hiding
        for (const [id, d] of downloads) {
          if (!d.active) downloads.delete(id);
        }
      }
    }, 2500);
  }

  // --- Click to open ---
  btn.addEventListener("click", () => {
    openDownloadManager();
  });
}
