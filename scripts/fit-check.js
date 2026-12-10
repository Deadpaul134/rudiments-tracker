// Responsive fit check (headless Chromium, demo data only): no horizontal overflow on any screen, and on Practice
// no vertical scrolling while playing; Practice tap targets at least 64px; every visible button
// fully inside the viewport (not only scrollWidth: overflow:hidden can clip a button without any scroll). Usage: node scripts/fit-check.js [--shots dir]
const { chromium } = require('@playwright/test');
const path = require('path');
const { pathToFileURL } = require('url');
const APP = pathToFileURL(path.resolve(__dirname, '..', 'index.html')).href;
const VIEWPORTS = [[375, 812], [375, 667], [768, 1024], [1024, 768], [1366, 768], [1280, 800], [812, 375], [667, 375]];
const SCREENS = ['today', 'today-progress', 'practice-play', 'practice-auto-raise', 'practice-approval', 'practice-broke', 'practice-skip', 'stage', 'settings', 'baseline'];
const shots = process.argv.indexOf('--shots') > 0 ? process.argv[process.argv.indexOf('--shots') + 1] : null;
(async () => {
  const browser = await chromium.launch();
  const fails = [];
  for (const [w, h] of VIEWPORTS) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: true });
    for (const screen of SCREENS) {
      const page = await ctx.newPage();
      await page.goto(APP + '?demo=adaptive&screen=' + screen);
      await page.waitForFunction(() => !!window.__rt);
      await page.waitForTimeout(250);
      const m = await page.evaluate(() => {
        const de = document.documentElement, practice = /^(practice|baseline)$/.test(document.body.dataset.route);
        const small = [], out = [];
        document.querySelectorAll('.screen:not([hidden]) button, body > nav a').forEach((b) => {
          const r = b.getBoundingClientRect();
          if (!r.width || !r.height || !b.offsetParent || getComputedStyle(b).visibility === 'hidden') return;
          if (r.left < -0.5 || r.right > innerWidth + 0.5 || (practice && (r.top < -0.5 || r.bottom > innerHeight + 0.5)))
            out.push((b.id || b.dataset.adj || b.textContent).trim().slice(0, 24) + ' [' + [r.left, r.top, r.right, r.bottom].map(Math.round) + ']');
        });
        if (practice) {
          const scr = document.querySelector('.screen:not([hidden])');
          scr.querySelectorAll('button').forEach((b) => {
            const r = b.getBoundingClientRect();
            if (r.width && r.height && b.offsetParent && !b.closest('details') && (r.height < 63.5 || r.width < 63.5)) small.push((b.id || b.className || b.textContent).slice(0, 24) + ' ' + Math.round(r.width) + 'x' + Math.round(r.height));
          });
        }
        return { route: document.body.dataset.route, sw: de.scrollWidth, iw: innerWidth, sh: de.scrollHeight, ih: innerHeight, practice, small, out };
      });
      const bad = [];
      if (m.sw > m.iw) bad.push(`overflow-x ${m.sw}>${m.iw}`);
      if (m.practice && m.sh > m.ih) bad.push(`scroll-y ${m.sh}>${m.ih}`);
      if (m.small.length) bad.push('small: ' + m.small.join(', '));
      if (m.out.length) bad.push('outside the viewport: ' + m.out.join(', '));
      if (bad.length) fails.push(`${w}x${h} ${screen}: ${bad.join(' | ')}`);
      if (shots) await page.screenshot({ path: path.join(shots, `${w}x${h}-${screen}.png`) });
      await page.close();
    }
    await ctx.close();
  }
  await browser.close();
  console.log(fails.length ? fails.join('\n') : 'all fit');
  process.exitCode = fails.length ? 1 : 0;
})();
