const fs = require('fs');
const path = require('path');
const css = fs.readdirSync(path.join(__dirname, '..', 'ui/src/styles'))
  .filter(f => f.endsWith('.css'))
  .map(f => fs.readFileSync(path.join(__dirname, '..', 'ui/src/styles', f), 'utf8'))
  .join('\n');
const has = (c) => [`.${c} `, `.${c}{`, `.${c}:`, `.${c}[`, `.${c}.`, `.${c}\n`].some(s => css.includes(s));
for (const c of ['shell-root','mock-backdrop','mock-card','badge-accent','mock-toolbar','btn-sm','sidebar-head','sidebar-brand','brand-logo','brand-mark','brand-word','icon-btn','color-custom-grid','color-field','color-field-row','hex-input','about-hero','about-grid','kv-table','kv-key','layout-center','search-box','find-ico','find-input','find-sep','addr-wrap','bmb-label','chrome-top']) {
  console.log(c, has(c));
}