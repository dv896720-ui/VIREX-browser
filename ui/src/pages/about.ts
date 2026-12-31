// Trang Giới thiệu VIREX (virex://about)
import { h, clear } from '../dom';
import { brandMark, icon } from '../icons';
import { t } from '../i18n';
import { store } from '../state';
import { openInternal, settingsSet } from '../actions';

export function renderAboutPage(root: HTMLElement): void {
  clear(root);
  const sys = store.state.system;
  const inner = h('div', { class: 'page-inner' });

  inner.appendChild(h('div', { class: 'about-hero' },
    brandMark(56),
    h('div', { style: { flex: '1' } },
      h('h1', { text: 'VIREX Browser' }),
      h('p', { class: 'page-sub', text: `${t('ab.version', { v: sys.appVersion })} · ${t('ab.tagline')}` }),
    ),
    h('button', {
      class: 'btn btn-primary',
      attrs: { type: 'button' },
      on: { click: () => { void openInternal('settings', 'overview'); } },
    }, icon('sliders', 15), t('ab.openSettings')),
  ));

  inner.appendChild(h('div', { class: 'card', style: { marginBottom: '16px' } },
    h('h3', { style: { margin: '0 0 8px' }, text: t('ab.introTitle') }),
    h('p', { style: { margin: '0 0 8px', color: 'var(--text-2)' }, text: t('ab.intro1') }),
    h('p', { style: { margin: '0', color: 'var(--text-2)' }, text: t('ab.intro2') }),
  ));

  inner.appendChild(h('div', { class: 'about-grid' },
    h('div', { class: 'card' }, icon('panel-left', 18), h('h4', { style: { margin: '8px 0 4px' }, text: t('ab.f1') }), h('p', { style: { margin: '0', color: 'var(--text-2)', fontSize: '12px' }, text: t('ab.f1d') })),
    h('div', { class: 'card' }, icon('palette', 18), h('h4', { style: { margin: '8px 0 4px' }, text: t('ab.f2') }), h('p', { style: { margin: '0', color: 'var(--text-2)', fontSize: '12px' }, text: t('ab.f2d') })),
    h('div', { class: 'card' }, icon('search', 18), h('h4', { style: { margin: '8px 0 4px' }, text: t('ab.f3') }), h('p', { style: { margin: '0', color: 'var(--text-2)', fontSize: '12px' }, text: t('ab.f3d') })),
    h('div', { class: 'card' }, icon('shield', 18), h('h4', { style: { margin: '8px 0 4px' }, text: t('ab.f4') }), h('p', { style: { margin: '0', color: 'var(--text-2)', fontSize: '12px' }, text: t('ab.f4d') })),
  ));

  const kv = (k: string, v: string) => h('div', { class: 'kv-row' },
    h('span', { class: 'kv-key', text: k }),
    h('span', { class: 'kv-val', text: v }),
  );
  inner.appendChild(h('div', { class: 'card', style: { marginBottom: '16px' } },
    h('h3', { style: { margin: '0 0 8px' }, text: t('ab.systemTitle') }),
    h('div', { class: 'kv-table' },
      kv(t('ab.appVersion'), sys.appVersion),
      kv(t('ab.cef'), sys.cefVersion),
      kv(t('ab.chromium'), sys.chromiumVersion),
      kv(t('ab.os'), `${sys.os} (Build ${sys.osBuild || '—'})`),
      kv(t('ab.backdrop'), sys.effectiveBackdrop),
      kv(t('ab.hw'), sys.hardwareAccelerationActive ? t('set.perf.on') : t('set.perf.off')),
      kv(t('ab.dataDir'), sys.dataDir),
      kv(t('ab.dlDir'), sys.defaultDownloadDir),
    ),
  ));

  inner.appendChild(h('div', { class: 'card' },
    h('h3', { style: { margin: '0 0 8px' }, text: t('ab.licensesTitle') }),
    h('p', { style: { margin: '0 0 10px', color: 'var(--text-2)', fontSize: '12.5px' }, text: t('ab.licenses1') }),
    h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' } },
      h('small', { style: { color: 'var(--text-3)' }, text: t('ab.copyright') }),
      h('button', {
        class: 'btn btn-sm',
        attrs: { type: 'button' },
        on: { click: () => { void settingsSet({ onboardingDone: false }); } },
      }, icon('spark', 13), t('set.about.replay')),
    ),
  ));

  root.appendChild(inner);
}
