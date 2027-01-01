// Trang Tải xuống (virex://downloads)
import type { DownloadItem } from '../types';
import { h, clear } from '../dom';
import { icon } from '../icons';
import { t } from '../i18n';
import { store } from '../state';
import { callApi, isDownloadActive } from '../actions';
import { toastSuccess } from '../overlays/toast';
import { downloadPercent, formatBytes, formatDateShort } from '../util';

type DlFilter = 'all' | 'active' | 'completed' | 'failed';

const dlView: { query: string; filter: DlFilter } = { query: '', filter: 'all' };
let activeSection: HTMLElement | null = null;
let historySection: HTMLElement | null = null;
let activeList: HTMLElement | null = null;
let historyList: HTMLElement | null = null;
const filterButtons = new Map<DlFilter, HTMLButtonElement>();

function stateBadgeClass(state: DownloadItem['state']): string {
  switch (state) {
    case 'done': return 'badge badge-success';
    case 'progress': return 'badge badge-accent';
    case 'paused': return 'badge badge-warning';
    default: return 'badge badge-danger';
  }
}

function fileExtension(name: string): string {
  const m = /\.([^.]+)$/.exec(name || '');
  return m ? m[1].toUpperCase() : '';
}

function fileType(d: DownloadItem): string {
  const ext = fileExtension(d.fileName || d.url);
  if (ext === 'PDF') return 'PDF';
  if (ext === 'ZIP' || ext === 'RAR' || ext === '7Z' || ext === 'TAR' || ext === 'GZ') return 'ARCHIVE';
  if (ext === 'MP4' || ext === 'MKV' || ext === 'WEBM' || ext === 'MOV' || ext === 'AVI') return 'VIDEO';
  if (ext === 'MP3' || ext === 'WAV' || ext === 'FLAC' || ext === 'M4A' || ext === 'OGG') return 'AUDIO';
  if (ext === 'PNG' || ext === 'JPG' || ext === 'JPEG' || ext === 'GIF' || ext === 'WEBP' || ext === 'SVG' || ext === 'BMP') return 'IMAGE';
  if (['DOC', 'DOCX', 'XLS', 'XLSX', 'PPT', 'PPTX', 'TXT', 'MD', 'CSV', 'JSON', 'XML'].includes(ext)) return 'DOC';
  const mime = (d.mime || '').toLowerCase();
  if (mime.startsWith('image/')) return 'IMAGE';
  if (mime.startsWith('video/')) return 'VIDEO';
  if (mime.startsWith('audio/')) return 'AUDIO';
  if (mime.includes('zip') || mime.includes('rar') || mime.includes('gzip')) return 'ARCHIVE';
  return ext.slice(0, 5) || 'FILE';
}

function downloadRow(d: DownloadItem): HTMLElement {
  const lang = store.state.settings.language;
  const pct = downloadPercent(d);
  const progressText = d.total > 0
    ? t('dl.ofTotal', { received: formatBytes(d.received, lang), total: formatBytes(d.total, lang) })
    : t('dl.receivedOnly', { received: formatBytes(d.received, lang) });
  const speed = d.speed ?? 0;
  const speedText = speed > 0 ? ` · ${t('dl.speed', { size: formatBytes(speed, lang) })}` : '';
  const type = fileType(d);
  const isDone = d.state === 'done';
  const canRetry = d.state === 'paused' || d.state === 'interrupted' || d.state === 'cancelled';

  const info = h('div', { class: 'dl-info' },
    h('div', { style: { display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' } },
      h('span', { class: 'row-title', text: d.fileName || d.url }),
      h('span', { class: 'dl-type', text: type }),
      h('span', { class: stateBadgeClass(d.state), text: t('dl.state.' + d.state) }),
      pct >= 0 && d.state !== 'done' ? h('span', { class: 'row-meta', text: t('dl.percent', { n: Math.round(pct) }) }) : null,
    ),
    h('span', {
      class: 'row-sub',
      text: isDone
        ? `${formatBytes(d.total > 0 ? d.total : d.received, lang)} · ${d.completedAt ? t('dl.completedAt', { time: formatDateShort(d.completedAt, lang) }) : d.path}`
        : `${progressText}${speedText} · ${d.url}`,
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
  } else if (canRetry) {
    actions.appendChild(h('button', {
      class: 'btn btn-sm',
      attrs: { type: 'button' },
      on: { click: () => { void callApi('downloads.retry', { id: d.id }).then((r) => { if (r !== null) toastSuccess(t('toast.downloadResumed')); }); } },
    }, icon('rotate-cw', 13), t('dl.retry')));
  }
  if (isDone) {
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

  return h('div', { class: 'dl-row' },
    h('div', { class: 'dl-icon' }, icon('file-text', 18)),
    info,
    actions,
  );
}

function emptyState(iconName: string, title: string, desc: string): HTMLElement {
  return h('div', { class: 'empty-state', style: { padding: '26px' } },
    icon(iconName, 24),
    h('h3', { text: title }),
    h('p', { text: desc }),
  );
}

function refreshDownloadResults(): void {
  const aSec = activeSection;
  const hSec = historySection;
  const aList = activeList;
  const hList = historyList;
  if (!aSec || !hSec || !aList || !hList) return;
  const q = dlView.query.trim().toLowerCase();
  const matches = (d: DownloadItem): boolean => {
    if (dlView.filter === 'active' && !isDownloadActive(d)) return false;
    if (dlView.filter === 'completed' && !['done', 'cancelled', 'interrupted'].includes(d.state)) return false;
    if (dlView.filter === 'failed' && d.state !== 'cancelled' && d.state !== 'interrupted') return false;
    if (!q) return true;
    return `${d.fileName} ${d.url} ${d.path} ${d.mime ?? ''} ${d.state}`.toLowerCase().includes(q);
  };
  const active = store.state.downloads.filter((d) => isDownloadActive(d) && matches(d));
  const history = store.state.downloads.filter((d) => !isDownloadActive(d) && matches(d));

  const showActive = dlView.filter === 'all' || dlView.filter === 'active';
  const showHistory = dlView.filter === 'all' || dlView.filter === 'completed' || dlView.filter === 'failed';
  aSec.hidden = !showActive;
  hSec.hidden = !showHistory;

  clear(aList);
  if (active.length === 0) {
    aList.appendChild(emptyState(
      'download',
      dlView.filter === 'active' ? t('dl.emptyActive') : t('dl.noResults'),
      dlView.filter === 'active' ? t('dl.emptyActiveDesc') : t('dl.noResultsDesc'),
    ));
  } else {
    active.forEach((d) => aList.appendChild(downloadRow(d)));
  }

  clear(hList);
  if (history.length === 0) {
    hList.appendChild(emptyState(
      'file-text',
      dlView.filter === 'all' ? t('dl.emptyHistory') : t('dl.noResults'),
      dlView.filter === 'all' ? t('dl.emptyHistoryDesc') : t('dl.noResultsDesc'),
    ));
  } else {
    history.forEach((d) => hList.appendChild(downloadRow(d)));
  }

  for (const [key, btn] of filterButtons) btn.classList.toggle('is-active', key === dlView.filter);
}

export function refreshDownloadsResults(): void {
  refreshDownloadResults();
}

export function renderDownloadsPage(root: HTMLElement): void {
  const activeInput = document.activeElement;
  const wasSearch = activeInput instanceof HTMLInputElement && activeInput.classList.contains('dl-search');
  if (wasSearch && activeInput instanceof HTMLInputElement) dlView.query = activeInput.value;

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

  const search = h('input', {
      class: 'dl-search',
      attrs: { type: 'search', placeholder: t('dl.search'), 'aria-label': t('dl.search'), autocomplete: 'off' },
      on: {
        input: (e) => {
          dlView.query = (e.target as HTMLInputElement).value;
          refreshDownloadResults();
        },
        focus: () => { /* giữ focus khi sự kiện downloads làm lại trang */ },
        blur: () => { /* no-op */ },
      },
    });
    search.value = dlView.query;

  const toolbar = h('div', { class: 'dl-toolbar' },
    h('div', { class: 'dl-search-wrap' },
      h('span', { class: 'dl-search-ico' }, icon('search', 14)),
      search,
    ),
    h('div', { class: 'dl-filters', attrs: { role: 'group', 'aria-label': t('dl.filter') } },
      ...(['all', 'active', 'completed', 'failed'] as DlFilter[]).map((key) => {
        const label = key === 'all' ? t('dl.filterAll') : key === 'active' ? t('dl.filterActive') : key === 'completed' ? t('dl.filterCompleted') : t('dl.filterFailed');
        const btn = h('button', {
          class: 'dl-chip',
          attrs: { type: 'button' },
          text: label,
          on: { click: () => { dlView.filter = key; refreshDownloadResults(); } },
        });
        filterButtons.set(key, btn);
        return btn;
      }),
    ),
  );
  inner.appendChild(toolbar);

  activeSection = h('section', { class: 'dl-section' },
    h('h2', { class: 'dl-section-title', text: t('dl.active') }),
  );
  activeList = h('div', { class: 'list-card' });
  activeSection.appendChild(activeList);
  inner.appendChild(activeSection);

  historySection = h('section', { class: 'dl-section' },
    h('h2', { class: 'dl-section-title', text: t('dl.history') }),
  );
  historyList = h('div', { class: 'list-card' });
  historySection.appendChild(historyList);
  inner.appendChild(historySection);

  refreshDownloadResults();

  root.appendChild(inner);

  if (wasSearch) {
    const input = root.querySelector('.dl-search') as HTMLInputElement | null;
    if (input) {
      input.focus({ preventScroll: true });
      const pos = input.value.length;
      input.setSelectionRange(pos, pos);
    }
  }
}