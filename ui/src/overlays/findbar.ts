// Thanh tìm trong trang (Ctrl+F hoặc command 'openFind'). Gọi nav.find / nav.findStop, hiển thị "x/y".
import { h, setText, setAttr } from '../dom';
import { icon } from '../icons';
import { t } from '../i18n';
import { api, errorMessage } from '../api';
import { toastError } from './toast';

let bar: HTMLElement | null = null;
let input: HTMLInputElement | null = null;
let countEl: HTMLElement | null = null;
let caseBtn: HTMLButtonElement | null = null;
let isOpen = false;
let matches = 0;
let activeMatch = 0;
let findTimer: number | null = null;
let lastSent = '';

function sendFind(forward: boolean): void {
  const text = input?.value ?? '';
  if (!text) {
    stopFind();
    matches = 0;
    activeMatch = 0;
    renderCount();
    return;
  }
  lastSent = text;
  api.call('nav.find', { text, forward, matchCase: !!caseBtn?.classList.contains('is-on') }).catch((e) => toastError(t('toast.callFailed', { message: errorMessage(e) })));
}

function stopFind(): void {
  lastSent = '';
  api.call('nav.findStop', {}).catch(() => undefined);
}

function renderCount(): void {
  if (!countEl) return;
  const text = input?.value ?? '';
  let s = '';
  if (text) s = matches > 0 ? t('find.count', { active: activeMatch || 1, total: matches }) : t('find.noResults');
  setText(countEl, s);
  countEl.classList.toggle('is-empty', !!text && matches === 0);
}

export function initFindBar(): void {
  const root = document.getElementById('overlays') ?? document.body;
  input = h('input', { class: 'find-input', attrs: { type: 'text', placeholder: t('find.placeholder'), 'aria-label': t('find.placeholder'), spellcheck: 'false', autocomplete: 'off' } });
  countEl = h('span', { class: 'find-count', attrs: { 'aria-live': 'polite' } });
  caseBtn = h('button', { class: 'find-btn find-case', attrs: { type: 'button', title: t('find.case'), 'aria-label': t('find.case'), 'aria-pressed': 'false' }, text: 'Aa' });
  const prev = h('button', { class: 'find-btn', attrs: { type: 'button', title: t('find.prev'), 'aria-label': t('find.prev') } }, icon('chevron-up', 16));
  const next = h('button', { class: 'find-btn', attrs: { type: 'button', title: t('find.next'), 'aria-label': t('find.next') } }, icon('chevron-down', 16));
  const close = h('button', { class: 'find-btn', attrs: { type: 'button', title: t('find.close'), 'aria-label': t('find.close') } }, icon('x', 16));
  bar = h('div', { class: 'findbar', attrs: { role: 'search', 'aria-label': t('find.placeholder') } },
    icon('search', 16, 'find-ico'),
    input,
    countEl,
    h('span', { class: 'find-sep' }),
    caseBtn, prev, next,
    h('span', { class: 'find-sep' }),
    close,
  );
  bar.hidden = true;
  root.appendChild(bar);

  input.addEventListener('input', () => {
    if (findTimer !== null) window.clearTimeout(findTimer);
    findTimer = window.setTimeout(() => {
      findTimer = null;
      matches = 0;
      activeMatch = 0;
      renderCount();
      sendFind(true);
    }, 140);
  });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      if (e.shiftKey) sendFind(false);
      else sendFind(true);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      closeFindBar();
    }
  });
  caseBtn.addEventListener('click', () => {
    const on = !caseBtn!.classList.contains('is-on');
    caseBtn!.classList.toggle('is-on', on);
    setAttr(caseBtn!, 'aria-pressed', on ? 'true' : 'false');
    matches = 0;
    activeMatch = 0;
    renderCount();
    sendFind(true);
  });
  prev.addEventListener('click', () => sendFind(false));
  next.addEventListener('click', () => sendFind(true));
  close.addEventListener('click', () => closeFindBar());
}

export function openFindBar(): void {
  if (!bar || !input) return;
  isOpen = true;
  bar.hidden = false;
  bar.classList.remove('is-closing');
  bar.classList.add('is-open');
  input.focus({ preventScroll: true });
  input.select();
  if (input.value) sendFind(true);
  else renderCount();
}

export function closeFindBar(): void {
  if (!bar || !isOpen) return;
  const el = bar;
  const inputEl = input;
  isOpen = false;
  el.classList.add('is-closing');
  el.style.pointerEvents = 'none';
  window.setTimeout(() => {
    if (isOpen) return;
    el.hidden = true;
    el.classList.remove('is-closing', 'is-open');
    el.style.pointerEvents = '';
  }, 190);
  if (findTimer !== null) { window.clearTimeout(findTimer); findTimer = null; }
  if (lastSent || (inputEl?.value ?? '')) stopFind();
  matches = 0;
  activeMatch = 0;
  if (inputEl) inputEl.blur();
}

export function isFindBarOpen(): boolean {
  return isOpen;
}

export function setFindResult(m: number, a: number): void {
  matches = Math.max(0, Number(m) || 0);
  activeMatch = Math.max(0, Number(a) || 0);
  if (isOpen) renderCount();
}

/** Gọi lại khi đổi ngôn ngữ để cập nhật placeholder/nhãn. */
export function refreshFindBarTexts(): void {
  if (!bar || !input || !countEl) return;
  input.placeholder = t('find.placeholder');
  input.setAttribute('aria-label', t('find.placeholder'));
  countEl.textContent = '';
  renderCount();
}
