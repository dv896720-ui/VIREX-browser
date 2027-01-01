const { chromium } = require('playwright-core');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const BASE = 'file://' + path.join(ROOT, 'ui/dist/index.html');
const CSS = fs.readdirSync(path.join(ROOT, 'ui/src/styles'))
  .filter(f => f.endsWith('.css'))
  .map(f => fs.readFileSync(path.join(ROOT, 'ui/src/styles', f), 'utf8'))
  .join('\n');

const results = [];
const check = (name, ok, extra = '') => {
  results.push({ name, ok: !!ok });
  if (!ok) console.log(`FAIL  ${name}${extra ? ' — ' + extra : ''}`);
};

const NAV_TITLE = { bookmarks: 'Dấu trang', history: 'Lịch sử', downloads: 'Tải xuống' };

async function reset(page, patch = {}) {
  await page.goto(BASE + '?reset=1');
  await page.waitForSelector('.shell-root', { timeout: 5000 });
  await page.evaluate((p) => {
    const raw = localStorage.getItem('virex.mock.v2');
    const d = raw ? JSON.parse(raw) : {};
    d.settings = { ...(d.settings || {}), onboardingDone: true, ...(p.settings || {}) };
    Object.assign(d, p.data || {});
    localStorage.setItem('virex.mock.v2', JSON.stringify(d));
  }, patch);
  await page.goto(BASE);
  await page.waitForSelector('.shell-root', { timeout: 5000 });
  await page.waitForTimeout(350);
}

async function nav(page, name) {
  if (name === 'settings') {
    await page.evaluate(() => [...document.querySelectorAll('.side-tab')].find(e => /Cài đặt|Settings/.test(e.textContent))?.click());
  } else if (NAV_TITLE[name]) {
    await page.evaluate((title) => {
      const btn = document.querySelector(`.sidebar-foot .icon-btn[title="${title}"]`) ||
        [...document.querySelectorAll('.sidebar-foot .icon-btn')].find(e => new RegExp(title, 'i').test(e.title || ''));
      btn?.click();
    }, NAV_TITLE[name]);
  } else if (name === 'about') {
    await page.evaluate(() => document.querySelector('.toolbar .icon-btn[title="Menu VIREX"]')?.click());
    await page.waitForTimeout(200);
    await page.evaluate(() => [...document.querySelectorAll('.menu-item')].find(e => /Giới thiệu VIREX|About VIREX/.test(e.innerText))?.click());
  }
  await page.waitForTimeout(450);
}

async function metrics(page, css) {
  return page.evaluate((css) => {
    const visible = (el) => {
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none' && Number(cs.opacity) > 0;
    };
    const box = (el) => {
      const r = el.getBoundingClientRect();
      return { x: +r.x.toFixed(1), y: +r.y.toFixed(1), w: +r.width.toFixed(1), h: +r.height.toFixed(1), right: +r.right.toFixed(1), bottom: +r.bottom.toFixed(1) };
    };
    const parse = (c) => {
      if (!c || c === 'transparent' || c === 'rgba(0, 0, 0, 0)') return null;
      let m = c.match(/rgba?\(([^)]+)\)/);
      if (m) { const p = m[1].split(/[ ,]+/).filter(Boolean).map(Number); return { r: p[0], g: p[1], b: p[2], a: p[3] ?? 1 }; }
      m = c.match(/color\(srgb\s+([^)]+)\)/);
      if (m) { const p = m[1].split(/\s+/).map(Number); return { r: p[0] * 255, g: p[1] * 255, b: p[2] * 255, a: p[3] ?? 1 }; }
      m = c.match(/rgb\(\s*(\d+)\s*,?\s*(\d+)\s*,?\s*(\d+)\s*\)/);
      if (m) return { r: +m[1], g: +m[2], b: +m[3], a: 1 };
      return null;
    };
    const lum = ({ r, g, b }) => {
      const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
      return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
    };
    const contrast = (a, b) => {
      const l1 = lum(a), l2 = lum(b);
      const [hi, lo] = l1 > l2 ? [l1, l2] : [l2, l1];
      return (hi + 0.05) / (lo + 0.05);
    };
    const bgOf = (el) => {
      let n = el;
      while (n && n !== document.documentElement) {
        const c = parse(getComputedStyle(n).backgroundColor);
        if (c && c.a > 0.9) return c;
        n = n.parentElement;
      }
      return parse(getComputedStyle(document.body).backgroundColor) || { r: 255, g: 255, b: 255, a: 1 };
    };
    const hasBgImage = (el) => {
      for (let n = el; n && n !== document.documentElement; n = n.parentElement) {
        if (getComputedStyle(n).backgroundImage !== 'none') return true;
      }
      return false;
    };
    const interactive = [...document.querySelectorAll('button,a,input,select,textarea,[role="tab"],[role="menuitem"],[role="switch"],[role="checkbox"],[role="radio"]')].filter(visible);
    const zeroSize = interactive.filter((el) => { const r = el.getBoundingClientRect(); return r.width < 1 || r.height < 1; });
    const textEls = [...document.querySelectorAll('h1,h2,h3,h4,p,span,a,button,label,li,td,th')].filter((el) => {
      if (!visible(el) || hasBgImage(el)) return false;
      if (el.children.length > 0) return false;
      return el.textContent.trim().length > 0;
    });
    const lowContrast = [];
    for (const el of textEls) {
      const cs = getComputedStyle(el);
      const fg = parse(cs.color);
      if (!fg) continue;
      const bg = bgOf(el);
      const ratio = contrast(fg, bg);
      const size = parseFloat(cs.fontSize);
      const bold = Number(cs.fontWeight) >= 700;
      const threshold = size >= 24 || (size >= 18.66 && bold) ? 3 : 4.5;
      if (ratio < threshold) lowContrast.push({ tag: el.tagName, cls: el.className?.baseVal ?? el.className, text: el.textContent.trim().slice(0, 40), ratio: +ratio.toFixed(2), fg: cs.color, bg: `rgb(${bg.r},${bg.g},${bg.b})`, size, threshold: +threshold.toFixed(1) });
    }
    const classes = new Set();
    for (const el of document.querySelectorAll('body *')) {
      for (const c of (el.className?.baseVal ?? el.className ?? '').toString().split(/\s+/)) if (c) classes.add(c);
    }
    const missingClasses = [...classes].filter(c => !css.includes('.' + c));
    const host = document.querySelector('.page-host');
    return {
      title: document.title,
      mode: document.documentElement.dataset.mode,
      overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      hostOverflowX: host ? host.scrollWidth - host.clientWidth : null,
      interactive: interactive.length,
      zeroSize: zeroSize.map(el => el.outerHTML.slice(0, 120)),
      lowContrast: lowContrast.slice(0, 12),
      emptyStates: [...document.querySelectorAll('.empty-state')].map(e => e.innerText.trim().replace(/\s+/g, ' ').slice(0, 120)),
      missingClasses: missingClasses.slice(0, 40),
      missingCount: missingClasses.length,
      tabbar: (() => { const b = document.querySelector('.tabbar'); const a = document.querySelector('.tab-item.is-active'); const p = document.querySelector('.tab-new-btn'); if (!b || !a || !p) return null; const br = b.getBoundingClientRect(), ar = a.getBoundingClientRect(), pr = p.getBoundingClientRect(); return { barBottom: br.bottom, activeBottom: ar.bottom, plusLeft: pr.left, activeRight: ar.right, gap: +(pr.left - ar.right).toFixed(1) }; })(),
    };
  }, css);
}

(async () => {
  const browser = await chromium.launch({ executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', args: ['--no-sandbox'] });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });

  const sizes = [[1440, 900], [1024, 768]];
  const modes = ['light', 'dark'];
  const pages = ['newtab', 'settings', 'bookmarks', 'history', 'downloads', 'about'];

  for (const [w, h] of sizes) {
    for (const mode of modes) {
      await page.setViewportSize({ width: w, height: h });
      for (const name of pages) {
        await reset(page, { settings: { theme: mode } });
        await nav(page, name);
const m = await metrics(page, CSS);
        check(`${name} ${mode} ${w}x${h}: no horizontal overflow`, m.overflowX === 0 && (m.hostOverflowX ?? 0) === 0, JSON.stringify({ overflowX: m.overflowX, hostOverflowX: m.hostOverflowX }));
        check(`${name} ${mode} ${w}x${h}: no zero-size interactive`, m.zeroSize.length === 0, JSON.stringify(m.zeroSize.slice(0, 3)));
        check(`${name} ${mode} ${w}x${h}: text contrast`, m.lowContrast.length === 0, JSON.stringify(m.lowContrast.slice(0, 3)));
        if (m.missingCount > 0) {
          console.log(`INFO  ${name} ${mode} ${w}: ${m.missingCount} class tokens not found in CSS`, m.missingClasses.slice(0, 12));
        }
      }
    }
  }

  // Empty data states on a normal-size viewport
  for (const name of ['bookmarks', 'history', 'downloads']) {
    await page.setViewportSize({ width: 1440, height: 900 });
    await reset(page, { settings: { theme: 'light' }, data: { bookmarks: [], folders: [], history: [], downloads: [], frequent: [] } });
    await nav(page, name);
    const m = await metrics(page, CSS);
    check(`empty ${name}: empty state visible`, m.emptyStates.length > 0, JSON.stringify(m.emptyStates));
    check(`empty ${name}: no overflow`, m.overflowX === 0 && (m.hostOverflowX ?? 0) === 0, JSON.stringify({ overflowX: m.overflowX, hostOverflowX: m.hostOverflowX }));
  }

  // Control states on settings (light)
  await page.setViewportSize({ width: 1440, height: 900 });
  await reset(page, { settings: { theme: 'light' } });
  await nav(page, 'settings');
  const hoverHandle = await page.evaluateHandle(() => {
    const btn = [...document.querySelectorAll('.btn')].find((e) => {
      if (e.disabled || e.classList.contains('btn-primary')) return false;
      const r = e.getBoundingClientRect();
      const cs = getComputedStyle(e);
      return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none' && Number(cs.opacity) > 0;
    });
    return btn || null;
  });
  const readBtn = (e) => {
    const cs = getComputedStyle(e);
    return { bg: cs.backgroundColor, color: cs.color, border: cs.borderColor };
  };
  const hoverBefore = hoverHandle ? await hoverHandle.evaluate(readBtn) : null;
  if (hoverHandle) await hoverHandle.evaluate((e) => e.scrollIntoView({ block: 'center' }));
  await page.waitForTimeout(150);
  const hoverBox = hoverHandle ? await hoverHandle.boundingBox() : null;
  if (hoverBox) {
    await page.mouse.move(hoverBox.x + hoverBox.width / 2, hoverBox.y + hoverBox.height / 2);
    await page.waitForTimeout(120);
  }
  const hoverAfter = hoverHandle ? await hoverHandle.evaluate(readBtn) : null;
  check('button hover changes style',
    hoverBefore && hoverAfter && (hoverAfter.bg !== hoverBefore.bg || hoverAfter.color !== hoverBefore.color || hoverAfter.border !== hoverBefore.border),
    JSON.stringify({ before: hoverBefore, after: hoverAfter, box: hoverBox }));

  const focus = await page.evaluate(() => {
    const input = document.querySelector('.input');
    if (!input) return null;
    input.focus();
    const cs = getComputedStyle(input);
    return { outlineStyle: cs.outlineStyle, outlineWidth: cs.outlineWidth, boxShadow: cs.boxShadow, borderColor: cs.borderColor };
  });
  check('input focus visible', focus && (focus.outlineStyle !== 'none' || focus.outlineWidth !== '0px' || (focus.boxShadow && focus.boxShadow !== 'none') || focus.borderColor !== ''), JSON.stringify(focus));

  const disabled = await page.evaluate(() => {
    const host = document.querySelector('.page-host') || document.body;
    const b = document.createElement('button');
    b.className = 'btn';
    b.disabled = true;
    b.textContent = 'disabled';
    host.appendChild(b);
    const cs = getComputedStyle(b);
    return { opacity: cs.opacity, cursor: cs.cursor, display: cs.display, visibility: cs.visibility };
  });
  check('disabled button style', disabled && parseFloat(disabled.opacity) < 1 && disabled.cursor === 'default', JSON.stringify(disabled));

  check('no page errors', errors.length === 0, errors.slice(0, 5).join(' | '));

  const passed = results.filter(r => r.ok).length;
  console.log(`\n${passed}/${results.length} checks passed`);
  await browser.close();
  process.exit(results.every(r => r.ok) ? 0 : 1);
})();