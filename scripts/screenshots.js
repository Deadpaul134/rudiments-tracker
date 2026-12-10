// Tempo Studio screenshots: Today, Practice (mid-block), Rudiments and the Baseline test at 1280x800 and 1440x900.
// Usage:
//   npm run screenshots                                   → local index.html, saved to docs/rebuild/preview-shots/
//   node scripts/screenshots.js <url> [outDir]            → any deployed copy, e.g. the Cloudflare preview
// The page gets demo data in ITS OWN browser storage only. Sync is never configured here, so nothing reaches the server.
const { chromium } = require('@playwright/test');
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');

const ROOT = path.resolve(__dirname, '..');
const BASE = (process.argv[2] || pathToFileURL(path.join(ROOT, 'index.html')).href).replace(/#.*$/, '');
const OUT = path.resolve(process.argv[3] || path.join(ROOT, 'docs', 'rebuild', 'preview-shots'));
const K = 'rimon-rudiments-v1';
const paul = JSON.parse(fs.readFileSync(path.join(ROOT, 'reference', 'rudiments-data-2026-10-17.json'), 'utf8'));
const VIEWS = [{ width: 1280, height: 800 }, { width: 1440, height: 900 }];
const NOW = new Date('2026-12-10T10:00:00');

// demo practice history: a baseline on 1.12, a few sessions, one approved raise
const S16 = 'שש-עשריות', S8 = 'שמיניות';
const b = (rud, bpm, subdiv = S16) => [`${rud}|2026-12-01T09:00:00.000Z`, { rud, subdiv, bpm, date: '2026-12-01T09:00:00.000Z', src: 'test' }];
const studio = {
  __v: 1,
  b: Object.fromEntries([b('single', 90), b('double', 80), b('para', 85), b('flam', 70, S8), b('weak', 70)]),
  k: {
    'w_a|2.0': { rud: 'single', subdiv: S16, bpm: 70, date: '2026-12-03T09:12:00.000Z', block: 'rudiments', rating: 'clean', why: [], reps: 2, src: 'studio' },
    'w_b|2.0': { rud: 'single', subdiv: S16, bpm: 74, date: '2026-12-08T09:12:00.000Z', block: 'rudiments', rating: 'ok', why: [], reps: 2, src: 'studio' },
    'w_c|2.0': { rud: 'single', subdiv: S16, bpm: 74, date: '2026-12-09T09:12:00.000Z', block: 'rudiments', rating: 'clean', why: [], reps: 1, src: 'studio' },
  },
  t: { 'single|2026-12-03T09:13:00.000Z': { rud: 'single', subdiv: S16, from: 70, to: 74, date: '2026-12-03T09:13:00.000Z', kind: 'raise', basedOn: 'w_a|2.0' } },
  w: {
    w_a: { date: '2026-12-03T09:00:00.000Z', day: '2026-12-03', rot: 1, stage: 1, done: true, minutes: 31, blocks: 7 },
    w_b: { date: '2026-12-08T09:00:00.000Z', day: '2026-12-08', rot: 2, stage: 1, done: true, minutes: 30, blocks: 7 },
    w_c: { date: '2026-12-09T09:00:00.000Z', day: '2026-12-09', rot: 3, stage: 1, done: true, minutes: 30, blocks: 7 },
  },
};

async function shoot(browser, view) {
  const ctx = await browser.newContext({ viewport: view, deviceScaleFactor: 1, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.route('https://accounts.google.com/**', (r) => r.abort());   // no Google sign-in prompt in the shots
  await page.clock.install({ time: NOW });
  await page.addInitScript(({ K, data, studio }) => {
    if (sessionStorage.getItem('__shots')) return;
    localStorage.clear();
    localStorage.setItem(K, JSON.stringify(data.data));
    if (data.plan) localStorage.setItem(K + '-plan', JSON.stringify(data.plan));
    localStorage.setItem(K + '-studio', JSON.stringify(studio));
    localStorage.setItem(K + '-v2meta', JSON.stringify({ migrated: true, at: '2026-10-19T07:00:00.000Z', fromV1: true }));
    localStorage.setItem(K + '-ui', JSON.stringify({ rud: 'single' }));
    sessionStorage.setItem('__shots', '1');
  }, { K, data: paul, studio });

  const tag = `${view.width}x${view.height}`;
  const go = async (hash) => {
    await page.goto(BASE + '#' + hash);
    await page.waitForFunction(() => !!window.__rt);
    await page.evaluate(() => document.fonts && document.fonts.ready);
    await page.waitForTimeout(300);
  };
  const snap = async (name) => { await page.waitForTimeout(200); await page.screenshot({ path: path.join(OUT, `${name}-${tag}.png`) }); };

  await go('today');
  await snap('1-today');

  // practice: day 4 rotation, rudiments block, about halfway through the first part
  await page.evaluate(() => { window.RT.session.begin(); window.RT.go('practice'); window.RT.session.start(); });
  for (let i = 0; i < 2; i++) await page.evaluate(() => { window.RT.session.next(); window.RT.session.next(); });
  const bpm = await page.evaluate(() => window.RT.session.state().bpm);
  await page.clock.fastForward(Math.ceil(4 * 60000 / bpm) + 300);
  await page.clock.fastForward(150000);
  await page.evaluate(() => window.RT.session.togglePause());           // freeze the frame (no sound runs during shots)
  await page.evaluate(() => window.RT.session.togglePause());
  await snap('2-practice');
  await page.evaluate(() => { window.RT.session.stop(); });

  await go('rudiments');
  await snap('3-rudiments');

  // baseline test: second rung of the single-stroke ladder, a few bars in
  await page.evaluate(() => { window.RT.baseline.begin(); window.RT.go('baseline'); window.RT.baseline.play(); });
  await page.clock.fastForward(4300);
  await page.evaluate(() => window.RT.baseline.answer('clean'));
  await page.clock.fastForward(4 * 60000 / 70 * 5);
  await snap('4-baseline');
  await page.evaluate(() => window.RT.baseline.stop());

  await ctx.close();
  return errors;
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch();
  let errors = [];
  for (const v of VIEWS) errors = errors.concat(await shoot(browser, v));
  await browser.close();
  console.log('screenshots from ' + BASE + ' → ' + path.relative(ROOT, OUT));
  if (errors.length) { console.error('page errors:\n' + errors.join('\n')); process.exit(1); }
})();
