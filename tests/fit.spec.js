// Responsive fit on every device class (demo data only): no horizontal overflow on any screen; on the playing
// screens (practice, baseline) no vertical scrolling and every visible button at least 64px. Same checks as
// scripts/fit-check.js.
const { test, expect } = require('@playwright/test');
const { APP_URL } = require('./helpers');

const VIEWPORTS = [[375, 812], [375, 667], [768, 1024], [1024, 768], [1366, 768], [1280, 800], [812, 375], [667, 375]];
const SCREENS = ['today', 'today-progress', 'practice-play', 'practice-auto-raise', 'practice-approval', 'practice-broke', 'practice-skip', 'stage', 'settings', 'baseline'];

for (const [w, h] of VIEWPORTS) {
  test(`fits ${w}x${h}`, async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: true });
    const page = await ctx.newPage();
    for (const screen of SCREENS) {
      await page.goto(APP_URL + '?demo=adaptive&screen=' + screen);
      await page.waitForFunction(() => !!window.__rt);
      const m = await page.evaluate(() => {
        const de = document.documentElement, playing = /^(practice|baseline)$/.test(document.body.dataset.route), small = [];
        if (playing) document.querySelector('.screen:not([hidden])').querySelectorAll('button').forEach((b) => {
          const r = b.getBoundingClientRect();
          if (r.width && r.height && b.offsetParent && (r.height < 63.5 || r.width < 63.5)) small.push(b.id || b.textContent.trim());
        });
        return { sw: de.scrollWidth, iw: innerWidth, sh: de.scrollHeight, ih: innerHeight, playing, small };
      });
      expect(m.sw, `${screen}: horizontal overflow`).toBeLessThanOrEqual(m.iw);
      if (m.playing) {
        expect(m.sh, `${screen}: scrolls while playing`).toBeLessThanOrEqual(m.ih);
        expect(m.small, `${screen}: targets under 64px`).toEqual([]);
      }
    }
    await ctx.close();
  });
}
