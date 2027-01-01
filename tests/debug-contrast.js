const { chromium } = require('playwright-core');
const path = require('path');
const BASE = 'file://' + path.resolve('ui/dist/index.html');
(async () => {
  const b = await chromium.launch({ executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', args: ['--no-sandbox'] });
  const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
  for (const theme of ['light', 'dark']) {
    await p.goto(BASE + '?reset=1'); await p.waitForSelector('.shell-root'); await p.waitForTimeout(400);
    await p.evaluate((t) => {
      const raw = localStorage.getItem('virex.mock.v2'); const d = raw ? JSON.parse(raw) : {};
      d.settings = { ...(d.settings || {}), onboardingDone: true, theme: t };
      localStorage.setItem('virex.mock.v2', JSON.stringify(d));
    }, theme);
    await p.goto(BASE); await p.waitForSelector('.shell-root'); await p.waitForTimeout(500);
    console.log('THEME', theme, JSON.stringify(await p.evaluate(() => {
      const out = [];
      for (const text of ['Công việc', 'VNExpress - Tin tức Việt Nam', 'Quản lý']) {
        const els = [...document.querySelectorAll('span,button,a,h1,h2,h3,h4,p,li')].filter(e => e.children.length === 0 && e.textContent.trim() === text);
        for (const el of els.slice(0, 2)) {
          const chain = [];
          for (let n = el; n && n !== document.documentElement; n = n.parentElement) {
            const cs = getComputedStyle(n);
            chain.push({ tag: n.tagName, cls: typeof n.className === 'string' ? n.className : '', bg: cs.backgroundColor, color: cs.color, img: cs.backgroundImage.slice(0, 30) });
          }
          out.push({ text, cls: el.className, color: getComputedStyle(el).color, bg: getComputedStyle(el).backgroundColor, chain: chain.slice(0, 5) });
        }
      }
      return out;
    }), null, 2));
  }
  await b.close();
})();