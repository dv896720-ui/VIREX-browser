// Trang Tải xuống (virex://downloads)
import type { DownloadItem } from '../types';
import { h, clear } from '../dom';
import { icon } from '../icons';
import { t } from '../i18n';
import { store } from '../state';
import { callApi } from '../actions';
import { toastSuccess } from '../overlays/toast';
import { downloadPercent, formatBytes, formatDateShort } from '../util';

function stateBadgeClass(state: DownloadItem['state']): string {
  switch (state) {
    case 'done': return 'badge badge-success';
    case 'progress': return 'badge badge-accent';
    case 'paused': return 'badge badge-warning';
    default: return 'badge badge-danger';
  }
}

function downloadRow(d: DownloadItem): HTMLElement {
  const lang = store.state.settings.language;
  const pct = downloadPercent(d);
  const progressText = d.total > 0
    ? t('dl.ofTotal', { received: formatBytes(d.received, lang), total: formatBytes(d.total, lang) })
    : t('dl.receivedOnly', { received: formatBytes(d.received, lang) });

  const info = h('div', { class: 'dl-info' },
    h('div', { style: { display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' } },
      h('span', { class: 'row-title', text: d.fileName || d.url }),
      h('span', { class: stateBadgeClass(d.state), text: t('dl.state.' + d.state) }),
      pct >= 0 && d.state !== 'done' ? h('span', { class: 'row-meta', text: t('dl.percent', { n: Math.round(pct) }) }) : null,
    ),
    h('span', {
      class: 'row-sub',
      text: d.state === 'done'
        ? `${formatBytes(d.total > 0 ? d.total : d.received, lang)} · ${d.completedAt ? t('dl.completedAt', { time: formatDateShort(d.completedAt, lang) }) : d.path}`
        : `${progressText} · ${d.url}`,
    }),
  );

  if (d.state === 'progress' || d.state === 'paused') {
    const bar = h('div', { class: 'dl-progress-bar' + (pct < 0 ? ' is-indeterminate' : '') });
    if (pct >= 0) bar.style.width = `${pct.toFixed(1)}%`;
    info.appendChild(h('div', { class: 'dl-progress' }, bar));
  }

  const actions = h('div', { class: 'row-actions' });
  if (d.state === 'progress') {
    actions.appendChild(h('button', {
      class: 'icon-btn sm',
      attrs: { type: 'button', title: t('dl.pause') },
      on: { click: () => { void callApi('downloads.pause', { id: d.id }).then((r) => { if (r !== null) toastSuccess(t('toast.downloadPaused')); }); } },
    }, icon('pause', 14)));
    actions.appendChild(h('button', {
      class: 'icon-btn sm',
      attrs: { type: 'button', title: t('dl.cancel') },
      on: { click: () => { void callApi('downloads.cancel', { id: d.id }).then((r) => { if (r !== null) toastSuccess(t('toast.downloadCancelled')); }); } },
    }, icon('x', 14)));
  } else if (d.state === 'paused') {
    actions.appendChild(h('button', {
      class: 'icon-btn sm',
      attrs: { type: 'button', title: t('dl.resume') },
      on: { click: () => { void callApi('downloads.resume', { id: d.id }).then((r) => { if (r !== null) toastSuccess(t('toast.downloadResumed')); }); } },
    }, icon('play', 14)));
    actions.appendChild(h('button', {
      class: 'icon-btn sm',
      attrs: { type: 'button', title: t('dl.cancel') },
      on: { click: () => { void callApi('downloads.cancel', { id: d.id }).then((r) => { if (r !== null) toastSuccess(t('toast.downloadCancelled')); }); } },
    }, icon('x', 14)));
  } else {
    if (d.state === 'done') {
      actions.appendChild(h('button', {
        class: 'btn btn-sm',
        attrs: { type: 'button' },
        on: { click: () => { void callApi('downloads.open', { id: d.id }); } },
      }, icon('external-link', 13), t('dl.open')));
      actions.appendChild(h('button', {
        class: 'icon-btn sm',
        attrs: { type: 'button', title: t('dl.openFolder') },
        on: { click: () => { void callApi('downloads.openFolder', { id: d.id }); } },
      }, icon('folder-open', 14)));
    }
    actions.appendChild(h('button', {
      class: 'icon-btn sm',
      attrs: { type: 'button', title: t('dl.remove') },
      on: { click: () => { void callApi('downloads.remove', { id: d.id }).then((r) => { if (r !== null) toastSuccess(t('toast.downloadRemoved')); }); } },
    }, icon('trash', 14)));
  }

  return h('div', { class: 'dl-row' },
    h('div', { class: 'dl-icon' }, icon('file-text', 18)),
    info,
    actions,
  );
}

export function renderDownloadsPage(root: HTMLElement): void {
  clear(root);
  const inner = h('div', { class: 'page-inner' });
  const s = store.state.settings;

  inner.appendChild(h('div', { class: 'page-head' },
    h('div', null,
      h('h1', { class: 'page-title', text: t('page.downloads') }),
      h('p', { class: 'page-sub', text: t('dl.folderLabel', { path: s.downloadDir || store.state.system.defaultDownloadDir }) }),
    ),
    h('div', { class: 'page-actions' },
      h('button', {
        class: 'btn',
        attrs: { type: 'button' },
        on: { click: () => { void callApi('downloads.revealDefaultFolder', {}); } },
      }, icon('folder-open', 15), t('dl.openDefaultFolder')),
      h('button', {
        class: 'btn',
        attrs: { type: 'button' },
        on: { click: () => { void callApi<{ path: string }>('downloads.chooseFolder', {}).then((r) => { if (r?.path) toastSuccess(t('toast.downloadFolderChanged')); }); } },
      }, icon('folder', 15), t('dl.chooseFolder')),
      h('button', {
        class: 'btn',
        attrs: { type: 'button' },
        on: { click: () => { void callApi('downloads.clear', {}).then((r) => { if (r !== null) toastSuccess(t('toast.downloadsCleared')); }); } },
      }, icon('trash', 15), t('dl.clearCompleted')),
    ),
  ));

  const active = store.state.downloads.filter((d) => d.state === 'progress' || d.state === 'paused');
  const finished = store.state.downloads.filter((d) => d.state !== 'progress' && d.state !== 'paused');

  inner.appendChild(h('h2', { class: 'dl-section-title', text: t('dl.active') }));
  if (active.length === 0) {
    inner.appendChild(h('div', { class: 'empty-state', style: { padding: '26px' } },
      icon('download', 24),
      h('h3', { text: t('dl.emptyActive') }),
      h('p', { text: t('dl.emptyActiveDesc') }),
    ));
  } else {
    const card = h('div', { class: 'list-card' });
    active.forEach((d) => card.appendChild(downloadRow(d)));
    inner.appendChild(card);
  }

  inner.appendChild(h('h2', { class: 'dl-section-title', text: t('dl.history') }));
  if (finished.length === 0) {
    inner.appendChild(h('div', { class: 'empty-state', style: { padding: '26px' } },
      icon('file-text', 24),
      h('h3', { text: t('dl.emptyHistory') }),
      h('p', { text: t('dl.emptyHistoryDesc') }),
    ));
  } else {
    const card = h('div', { class: 'list-card' });
    finished.forEach((d) => card.appendChild(downloadRow(d)));
    inner.appendChild(card);
  }

  root.appendChild(inner);
}
