// Hệ thống menu nổi dùng chung: menu ứng dụng, menu ngữ cảnh (tab, dấu trang, trang web), menu thư mục.
// Hỗ trợ bàn phím (↑ ↓ Enter Esc → ←), click ra ngoài để đóng, kẹp trong cửa sổ, menu con 1 cấp.
import { h, clear, setClass } from '../dom';
import { icon } from '../icons';

export interface MenuItem {
  type?: 'item' | 'separator' | 'header' | 'custom';
  id?: string;
  label?: string;
  icon?: string;
  shortcut?: string;
  danger?: boolean;
  disabled?: boolean;
  checked?: boolean;
  submenu?: MenuItem[];
  custom?: HTMLElement;
  keepOpen?: boolean;
  onSelect?: () => void;
}

export type MenuCloseReason = 'select' | 'escape' | 'outside' | 'program';

export interface OpenMenuOptions {
  items: MenuItem[];
  x?: number;
  y?: number;
  anchor?: HTMLElement;
  align?: 'bottom-start' | 'bottom-end' | 'top-start' | 'top-end' | 'right-start';
  minWidth?: number;
  className?: string;
  ariaLabel?: string;
  onClose?: (reason: MenuCloseReason) => void;
}

export interface MenuController {
  close: (reason?: MenuCloseReason) => void;
  el: HTMLElement;
}

const EDGE = 4;
let current: MenuController | null = null;

export function isMenuOpen(): boolean {
  return !!current;
}

export function closeMenu(): void {
  current?.close('program');
}

interface Level {
  el: HTMLElement;
  items: MenuItem[];
  buttons: (HTMLButtonElement | undefined)[];
  active: number;
  submenu: Level | null;
  submenuOwner: number;
}

class MenuInstance implements MenuController {
  el: HTMLElement;
  private layer: HTMLElement;
  private backdrop: HTMLElement;
  private root: Level;
  private closed = false;
  private opts: OpenMenuOptions;

  constructor(opts: OpenMenuOptions) {
    this.opts = opts;
    this.backdrop = h('div', {
      class: 'menu-backdrop',
      on: {
        pointerdown: (e) => { e.preventDefault(); e.stopPropagation(); this.close('outside'); },
        contextmenu: (e) => { e.preventDefault(); e.stopPropagation(); },
      },
    });
    this.layer = h('div', { class: 'menu-layer' });
    this.el = h('div', {
      class: 'menu ' + (opts.className ?? ''),
      attrs: { role: 'menu', tabindex: '-1', 'aria-label': opts.ariaLabel || 'Menu' },
    });
    this.el.style.minWidth = (opts.minWidth ?? 220) + 'px';
    this.root = { el: this.el, items: [], buttons: [], active: -1, submenu: null, submenuOwner: -1 };
    this.renderLevel(this.root, opts.items);
    this.layer.append(this.backdrop, this.el);
    (document.getElementById('overlays') ?? document.body).appendChild(this.layer);
    this.position();
    this.el.addEventListener('keydown', (e) => this.onKey(e, this.root));
    this.el.addEventListener('contextmenu', (e) => e.preventDefault());
    this.el.focus({ preventScroll: true });
    requestAnimationFrame(() => this.el.classList.add('is-open'));
  }

  private renderLevel(level: Level, items: MenuItem[], minWidth = 0): void {
    clear(level.el);
    if (minWidth > 0) level.el.style.minWidth = minWidth + 'px';
    level.items = items;
    level.buttons = [];
    level.active = -1;
    level.submenu = null;
    level.submenuOwner = -1;
    items.forEach((it, idx) => {
      if (it.type === 'separator') {
        level.el.appendChild(h('div', { class: 'menu-sep', attrs: { role: 'separator' } }));
        return;
      }
      if (it.type === 'header') {
        level.el.appendChild(h('div', { class: 'menu-header', text: it.label || '' }));
        return;
      }
      if (it.type === 'custom') {
        const wrap = h('div', { class: 'menu-custom' });
        if (it.custom) wrap.appendChild(it.custom);
        level.el.appendChild(wrap);
        return;
      }
      const btn = h('button', {
        class: 'menu-item' + (it.danger ? ' is-danger' : '') + (it.checked ? ' is-checked' : ''),
        attrs: { type: 'button', role: 'menuitem', 'aria-disabled': it.disabled ? 'true' : null },
      });
      if (it.disabled) btn.disabled = true;
      const lead = h('span', { class: 'menu-lead' });
      if (it.checked) lead.appendChild(icon('check', 15));
      else if (it.icon) lead.appendChild(icon(it.icon, 16));
      btn.append(lead, h('span', { class: 'menu-label', text: it.label ?? '' }));
      if (it.shortcut) btn.appendChild(h('span', { class: 'menu-shortcut', text: it.shortcut }));
      if (it.submenu) btn.appendChild(icon('chevron-right', 14, 'menu-arrow'));
      btn.addEventListener('mouseenter', () => this.setActive(level, idx, true));
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (it.disabled) return;
        if (it.submenu) this.openSubmenu(level, idx);
        else this.activate(level, idx);
      });
      level.el.appendChild(btn);
      level.buttons[idx] = btn;
    });
  }

  private activate(level: Level, idx: number): void {
    const it = level.items[idx];
    if (!it || it.disabled) return;
    if (it.submenu) {
      this.openSubmenu(level, idx);
      return;
    }
    if (!it.keepOpen) {
      this.close('select');
    }
    try {
      it.onSelect?.();
    } catch (e) {
      console.error('[virex] menu action failed', e);
    }
  }

  private moveActive(level: Level, dir: 1 | -1): void {
    const n = level.items.length;
    for (let step = 0; step < n; step++) {
      const i = (level.active + dir + n * 2) % n;
      const it = level.items[i];
      level.active = i;
      if (it && it.type !== 'separator' && it.type !== 'header' && !it.disabled) break;
    }
    this.applyActive(level);
  }

  private setActive(level: Level, idx: number, closeChildIfOther: boolean): void {
    level.active = idx;
    this.applyActive(level);
    if (closeChildIfOther && level.submenu && level.submenuOwner !== idx) this.closeSubmenu(level);
  }

  private applyActive(level: Level): void {
    level.buttons.forEach((b, i) => b && b.classList.toggle('is-active', i === level.active));
    const btn = level.buttons[level.active];
    if (btn) btn.focus({ preventScroll: true });
  }

  private openSubmenu(level: Level, idx: number): void {
    const it = level.items[idx];
    const btn = level.buttons[idx];
    if (!it?.submenu || !btn) return;
    if (level.submenu && level.submenuOwner === idx) return;
    this.closeSubmenu(level);
    const subEl = h('div', { class: 'menu menu-sub', attrs: { role: 'menu', tabindex: '-1' } });
    subEl.style.minWidth = '200px';
    const sub: Level = { el: subEl, items: [], buttons: [], active: -1, submenu: null, submenuOwner: -1 };
    this.renderLevel(sub, it.submenu);
    this.layer.appendChild(subEl);
    subEl.addEventListener('keydown', (e) => this.onKey(e, sub));
    subEl.addEventListener('contextmenu', (e) => e.preventDefault());
    const br = btn.getBoundingClientRect();
    const sr = subEl.getBoundingClientRect();
    let left = br.right + 2;
    if (left + sr.width > window.innerWidth - EDGE - 2) left = br.left - sr.width - 2;
    let top = br.top - 5;
    if (top + sr.height > window.innerHeight - EDGE - 2) top = window.innerHeight - EDGE - 2 - sr.height;
    subEl.style.left = Math.max(EDGE + 2, left) + 'px';
    subEl.style.top = Math.max(EDGE + 2, top) + 'px';
    level.submenu = sub;
    level.submenuOwner = idx;
    requestAnimationFrame(() => subEl.classList.add('is-open'));
    setClass(btn, 'is-open', true);
  }

  private closeSubmenu(level: Level): void {
    if (!level.submenu) return;
    const owner = level.buttons[level.submenuOwner];
    if (owner) owner.classList.remove('is-open');
    level.submenu.el.remove();
    level.submenu = null;
    level.submenuOwner = -1;
  }

  private onKey(e: KeyboardEvent, level: Level): void {
    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault();
        e.stopPropagation();
        this.moveActive(level, 1);
        break;
      case 'ArrowUp':
        e.preventDefault();
        e.stopPropagation();
        if (level.active < 0) level.active = level.items.length;
        this.moveActive(level, -1);
        break;
      case 'Home':
        e.preventDefault();
        level.active = -1;
        this.moveActive(level, 1);
        break;
      case 'End':
        e.preventDefault();
        level.active = level.items.length;
        this.moveActive(level, -1);
        break;
      case 'ArrowRight': {
        e.preventDefault();
        const it = level.items[level.active];
        if (it?.submenu) {
          this.openSubmenu(level, level.active);
          if (level.submenu) { level.submenu.el.focus({ preventScroll: true }); this.moveActive(level.submenu, 1); }
        }
        break;
      }
      case 'ArrowLeft':
        if (level !== this.root) {
          e.preventDefault();
          e.stopPropagation();
          const root = this.root;
          const owner = root.submenuOwner;
          this.closeSubmenu(root);
          root.active = owner;
          this.applyActive(root);
        }
        break;
      case 'Enter':
      case ' ': {
        e.preventDefault();
        e.stopPropagation();
        if (level.active >= 0) this.activate(level, level.active);
        else this.moveActive(level, 1);
        break;
      }
      case 'Escape':
        e.preventDefault();
        e.stopPropagation();
        this.close('escape');
        break;
      case 'Tab':
        e.preventDefault();
        this.close('outside');
        break;
    }
  }

  private position(): void {
    const o = this.opts;
    const r = this.el.getBoundingClientRect();
    let x = o.x ?? EDGE + 8;
    let y = o.y ?? EDGE + 8;
    if (o.anchor) {
      const a = o.anchor.getBoundingClientRect();
      const align = o.align ?? 'bottom-start';
      if (align === 'bottom-start') { x = a.left; y = a.bottom + 4; }
      else if (align === 'bottom-end') { x = a.right - r.width; y = a.bottom + 4; }
      else if (align === 'top-start') { x = a.left; y = a.top - r.height - 4; }
      else if (align === 'top-end') { x = a.right - r.width; y = a.top - r.height - 4; }
      else if (align === 'right-start') { x = a.right + 4; y = a.top; }
    }
    const maxX = window.innerWidth - EDGE - 2 - r.width;
    const maxY = window.innerHeight - EDGE - 2 - r.height;
    x = Math.min(Math.max(EDGE + 2, x), Math.max(EDGE + 2, maxX));
    y = Math.min(Math.max(EDGE + 2, y), Math.max(EDGE + 2, maxY));
    this.el.style.left = Math.round(x) + 'px';
    this.el.style.top = Math.round(y) + 'px';
  }

  close(reason: MenuCloseReason = 'program'): void {
    if (this.closed) return;
    this.closed = true;
    this.el.classList.add('is-closing');
    this.layer.style.pointerEvents = 'none';
    window.setTimeout(() => this.layer.remove(), 190);
    if (current === this) current = null;
    try {
      this.opts.onClose?.(reason);
    } catch (e) {
      console.error('[virex] menu onClose failed', e);
    }
  }
}

export function openMenu(opts: OpenMenuOptions): MenuController {
  if (current) current.close('program');
  const inst = new MenuInstance(opts);
  current = inst;
  return inst;
}

/** Hàng điều khiển thu phóng cho menu ứng dụng (− 100% +). */
export function zoomControlRow(percent: number, onOut: () => void, onIn: () => void, onReset: () => void, labelReset: string): HTMLElement {
  const row = h('div', { class: 'menu-zoom' });
  const out = h('button', { class: 'icon-btn sm', attrs: { type: 'button', title: '-', 'aria-label': '-' }, on: { click: (e) => { e.stopPropagation(); onOut(); } } }, icon('minus', 16));
  const val = h('button', { class: 'menu-zoom-val', attrs: { type: 'button', title: labelReset }, text: percent + '%' });
  val.addEventListener('click', (e) => { e.stopPropagation(); onReset(); });
  const inc = h('button', { class: 'icon-btn sm', attrs: { type: 'button', title: '+', 'aria-label': '+' }, on: { click: (e) => { e.stopPropagation(); onIn(); } } }, icon('plus', 16));
  row.append(out, val, inc);
  return row;
}
