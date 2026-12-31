// Toast stack (góc dưới-phải), tự ẩn sau ~3.5 giây. Dùng cho sự kiện `toast` và lỗi gọi IPC.
import { h, clear } from '../dom';
import { icon } from '../icons';

export type ToastLevel = 'info' | 'success' | 'error';

interface ToastItem {
  id: number;
  el: HTMLElement;
  timer: number | null;
}

const MAX_VISIBLE = 4;
const DEFAULT_MS = 3500;
let container: HTMLElement | null = null;
let seq = 0;
const items: ToastItem[] = [];

function ensureContainer(): HTMLElement {
  if (container && container.isConnected) return container;
  container = document.getElementById('toast-root');
  if (!container) {
    container = h('div', { class: 'toast-root', attrs: { id: 'toast-root', 'aria-live': 'polite' } });
    (document.getElementById('overlays') ?? document.body).appendChild(container);
  }
  return container;
}

function removeToast(item: ToastItem): void {
  if (item.timer !== null) window.clearTimeout(item.timer);
  const idx = items.indexOf(item);
  if (idx >= 0) items.splice(idx, 1);
  item.el.classList.add('is-leaving');
  window.setTimeout(() => item.el.remove(), 200);
}

export function showToast(message: string, level: ToastLevel = 'info', duration = DEFAULT_MS): void {
  const text = String(message ?? '').trim();
  if (!text) return;
  const root = ensureContainer();
  while (items.length >= MAX_VISIBLE) removeToast(items[0]);

  const item: ToastItem = { id: ++seq, el: h('div', { class: 'toast', attrs: { role: level === 'error' ? 'alert' : 'status', 'data-level': level } }), timer: null };
  const ico = icon(level === 'success' ? 'check-circle' : level === 'error' ? 'alert-circle' : 'info', 18, 'toast-ico');
  const msg = h('div', { class: 'toast-msg', text });
  const close = h('button', { class: 'toast-close', attrs: { type: 'button', 'aria-label': 'Đóng' }, on: { click: () => removeToast(item) } }, icon('x', 14));
  item.el.append(ico, msg, close);
  root.appendChild(item.el);
  items.push(item);

  // Buộc trình duyệt tính layout để animation vào chạy.
  void item.el.offsetWidth;
  item.el.classList.add('is-in');

  if (duration > 0) {
    item.timer = window.setTimeout(() => removeToast(item), duration);
  }
}

export function toastError(message: string, duration = 5000): void {
  showToast(message, 'error', duration);
}
export function toastSuccess(message: string, duration = 3000): void {
  showToast(message, 'success', duration);
}
export function toastInfo(message: string, duration = 3500): void {
  showToast(message, 'info', duration);
}

/** Tránh cảnh báo biến không dùng khi cần dọn container (dùng khi debug). */
export function clearToasts(): void {
  for (const it of [...items]) removeToast(it);
  if (container) clear(container);
}
