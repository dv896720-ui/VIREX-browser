// Hộp thoại: JS dialog (alert/confirm/prompt từ trang web), xác nhận, biểu mẫu (dấu trang, thư mục, nhóm thẻ).
import { h } from '../dom';
import { icon } from '../icons';
import { t } from '../i18n';
import { api, errorMessage } from '../api';
import { toastError } from './toast';

export interface ModalHandle {
  close: () => void;
  el: HTMLElement;
}

const openModals: ModalHandle[] = [];

export function isModalOpen(): boolean {
  return openModals.length > 0;
}

function openModal(build: (close: () => void) => HTMLElement, opts: { onEscape?: () => void; label?: string } = {}): ModalHandle {
  const layer = h('div', { class: 'modal-layer' });
  const backdrop = h('div', { class: 'modal-backdrop' });
  const card = build(() => close());
  card.setAttribute('role', 'dialog');
  card.setAttribute('aria-modal', 'true');
  if (opts.label) card.setAttribute('aria-label', opts.label);
  layer.append(backdrop, card);
  (document.getElementById('overlays') ?? document.body).appendChild(layer);
  let closed = false;
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      if (opts.onEscape) opts.onEscape();
      else close();
    }
  };
  const close = () => {
    if (closed) return;
    closed = true;
    document.removeEventListener('keydown', onKey, true);
    layer.remove();
    const i = openModals.indexOf(handle);
    if (i >= 0) openModals.splice(i, 1);
  };
  const handle: ModalHandle = { close, el: card };
  openModals.push(handle);
  document.addEventListener('keydown', onKey, true);
  requestAnimationFrame(() => layer.classList.add('is-open'));
  return handle;
}

// ---------- Hộp thoại xác nhận ----------
export interface ConfirmOptions {
  title: string;
  message?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
}

export function confirmDialog(opts: ConfirmOptions): Promise<boolean> {
  return new Promise((resolve) => {
    let done = false;
    const finish = (v: boolean, close: () => void) => {
      if (done) return;
      done = true;
      close();
      resolve(v);
    };
    const handle = openModal((close) => {
      const card = h('div', { class: 'modal modal-sm' });
      card.appendChild(h('div', { class: 'modal-head' },
        icon(opts.danger ? 'alert-triangle' : 'info', 20, 'modal-head-ico' + (opts.danger ? ' is-danger' : '')),
        h('h2', { class: 'modal-title', text: opts.title }),
      ));
      if (opts.message) card.appendChild(h('div', { class: 'modal-body' }, h('p', { text: opts.message })));
      const cancel = h('button', { class: 'btn', attrs: { type: 'button' }, text: opts.cancelLabel ?? t('common.cancel') });
      const ok = h('button', { class: 'btn ' + (opts.danger ? 'btn-danger' : 'btn-primary'), attrs: { type: 'button' }, text: opts.confirmLabel ?? t('common.ok') });
      cancel.addEventListener('click', () => finish(false, close));
      ok.addEventListener('click', () => finish(true, close));
      card.appendChild(h('div', { class: 'modal-foot' }, cancel, ok));
      requestAnimationFrame(() => ok.focus({ preventScroll: true }));
      card.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') { e.preventDefault(); finish(true, close); }
      });
      return card;
    }, { onEscape: () => finish(false, handle.close), label: opts.title });
  });
}

// ---------- Hộp thoại biểu mẫu ----------
export interface FormField {
  name: string;
  label: string;
  type?: 'text' | 'url' | 'select' | 'color' | 'textarea';
  value?: string;
  placeholder?: string;
  options?: { value: string; label: string }[];
  required?: boolean;
  hint?: string;
  maxLength?: number;
}

export interface FormOptions {
  title: string;
  description?: string;
  fields: FormField[];
  submitLabel?: string;
  icon?: string;
  validate?: (values: Record<string, string>) => string | null;
}

export function formDialog(opts: FormOptions): Promise<Record<string, string> | null> {
  return new Promise((resolve) => {
    let done = false;
    const finish = (v: Record<string, string> | null, close: () => void) => {
      if (done) return;
      done = true;
      close();
      resolve(v);
    };
    const handle = openModal((close) => {
      const card = h('div', { class: 'modal modal-form' });
      card.appendChild(h('div', { class: 'modal-head' },
        icon(opts.icon ?? 'edit', 20, 'modal-head-ico'),
        h('h2', { class: 'modal-title', text: opts.title }),
      ));
      const body = h('div', { class: 'modal-body' });
      if (opts.description) body.appendChild(h('p', { class: 'modal-desc', text: opts.description }));
      const inputs = new Map<string, HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>();
      for (const f of opts.fields) {
        const id = 'ff-' + f.name + '-' + Math.random().toString(36).slice(2, 6);
        const wrap = h('div', { class: 'field' });
        wrap.appendChild(h('label', { class: 'field-label', attrs: { for: id }, text: f.label }));
        let input: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;
        if (f.type === 'select') {
          const sel = h('select', { class: 'input', attrs: { id } });
          for (const o of f.options ?? []) {
            const opt = h('option', { attrs: { value: o.value }, text: o.label });
            if (o.value === (f.value ?? '')) opt.selected = true;
            sel.appendChild(opt);
          }
          input = sel;
        } else if (f.type === 'textarea') {
          input = h('textarea', { class: 'input', attrs: { id, rows: 3, placeholder: f.placeholder ?? '' } });
          input.value = f.value ?? '';
        } else {
          const inp = h('input', { class: 'input', attrs: { id, type: f.type === 'color' ? 'color' : (f.type === 'url' ? 'text' : 'text'), placeholder: f.placeholder ?? '', autocomplete: 'off', spellcheck: 'false', maxlength: f.maxLength ?? null } });
          inp.value = f.value ?? '';
          if (f.type === 'color') inp.classList.add('input-color');
          input = inp;
        }
        wrap.appendChild(input);
        if (f.hint) wrap.appendChild(h('div', { class: 'field-hint', text: f.hint }));
        inputs.set(f.name, input);
        body.appendChild(wrap);
      }
      const err = h('div', { class: 'form-error', attrs: { role: 'alert' } });
      body.appendChild(err);
      card.appendChild(body);
      const cancel = h('button', { class: 'btn', attrs: { type: 'button' }, text: t('common.cancel') });
      const submit = h('button', { class: 'btn btn-primary', attrs: { type: 'submit' }, text: opts.submitLabel ?? t('common.save') });
      cancel.addEventListener('click', () => finish(null, close));
      const submitFn = () => {
        const values: Record<string, string> = {};
        for (const f of opts.fields) {
          const el = inputs.get(f.name);
          values[f.name] = (el?.value ?? '').trim();
        }
        for (const f of opts.fields) {
          if (f.required && !values[f.name]) {
            err.textContent = t('dlg.form.required', { field: f.label.toLowerCase() });
            inputs.get(f.name)?.focus();
            return;
          }
        }
        const msg = opts.validate?.(values) ?? null;
        if (msg) {
          err.textContent = msg;
          return;
        }
        finish(values, close);
      };
      submit.addEventListener('click', (e) => { e.preventDefault(); submitFn(); });
      const form = h('div', { class: 'modal-form-inner' });
      card.appendChild(h('div', { class: 'modal-foot' }, cancel, submit));
      card.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !(e.target instanceof HTMLTextAreaElement) && !(e.target instanceof HTMLButtonElement)) {
          e.preventDefault();
          submitFn();
        }
      });
      void form;
      requestAnimationFrame(() => {
        const first = opts.fields[0] ? inputs.get(opts.fields[0].name) : null;
        if (first) { first.focus({ preventScroll: true }); if (first instanceof HTMLInputElement && first.type !== 'color') first.select(); }
        else submit.focus({ preventScroll: true });
      });
      return card;
    }, { onEscape: () => finish(null, handle.close), label: opts.title });
  });
}

// ---------- JS dialog (sự kiện jsdialog) ----------
export interface JsDialogRequest {
  kind: 'alert' | 'confirm' | 'prompt';
  message: string;
  defaultValue: string;
}

const jsQueue: JsDialogRequest[] = [];
let jsActive = false;

export function enqueueJsDialog(req: JsDialogRequest): void {
  jsQueue.push({
    kind: req.kind === 'confirm' || req.kind === 'prompt' ? req.kind : 'alert',
    message: String(req.message ?? ''),
    defaultValue: typeof req.defaultValue === 'string' ? req.defaultValue : '',
  });
  if (!jsActive) showNextJsDialog();
}

function showNextJsDialog(): void {
  const req = jsQueue.shift();
  if (!req) { jsActive = false; return; }
  jsActive = true;
  const kind = req.kind;
  const title = t(kind === 'alert' ? 'dlg.js.alert' : kind === 'confirm' ? 'dlg.js.confirm' : 'dlg.js.prompt');
  const input = kind === 'prompt' ? h('input', { class: 'input', attrs: { type: 'text', autocomplete: 'off', spellcheck: 'false', 'aria-label': title } }) : null;
  if (input) input.value = req.defaultValue;

  let answered = false;
  const reply = (accept: boolean, text: string | undefined, close: () => void) => {
    if (answered) return;
    answered = true;
    close();
    const args: Record<string, unknown> = { accept };
    if (kind === 'prompt') args.text = text ?? '';
    api.call('jsdialog.reply', args).catch((e) => toastError(t('toast.callFailed', { message: errorMessage(e) })));
    window.setTimeout(showNextJsDialog, 60);
  };

  const handle = openModal((close) => {
    const card = h('div', { class: 'modal modal-js' });
    const icoName = kind === 'alert' ? 'info' : kind === 'confirm' ? 'alert-circle' : 'edit';
    card.appendChild(h('div', { class: 'modal-head' },
      icon(icoName, 20, 'modal-head-ico'),
      h('h2', { class: 'modal-title', text: title }),
    ));
    const body = h('div', { class: 'modal-body' });
    body.appendChild(h('p', { class: 'js-message', text: req.message }));
    if (input) body.appendChild(h('div', { class: 'field' }, input));
    card.appendChild(body);

    const foot = h('div', { class: 'modal-foot' });
    if (kind !== 'alert') {
      const cancel = h('button', { class: 'btn', attrs: { type: 'button' }, text: t('common.cancel') });
      cancel.addEventListener('click', () => reply(false, undefined, close));
      foot.appendChild(cancel);
    }
    const ok = h('button', { class: 'btn btn-primary', attrs: { type: 'button' }, text: t('common.ok') });
    ok.addEventListener('click', () => reply(true, input?.value ?? undefined, close));
    foot.appendChild(ok);
    card.appendChild(foot);

    card.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !(e.target instanceof HTMLButtonElement)) {
        e.preventDefault();
        reply(true, input?.value ?? undefined, close);
      }
    });
    requestAnimationFrame(() => {
      if (input) { input.focus({ preventScroll: true }); input.select(); }
      else ok.focus({ preventScroll: true });
    });
    return card;
  }, { onEscape: () => reply(false, undefined, handle.close), label: title });
}

/** Đóng mọi modal đang mở (dùng khi bootstrap lại). */
export function closeAllModals(): void {
  jsQueue.length = 0;
  jsActive = false;
  for (const m of [...openModals]) m.close();
}
