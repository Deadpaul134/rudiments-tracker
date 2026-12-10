// Preview safety: on any host other than rudiments-tracker.pages.dev the app only READS from the cloud.
// It never sends a change and never calls /api/claim, so a preview deploy cannot alter Paul's D1 data.
const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');
const { K, rt } = require('./helpers');
const { createD1, routeToFunction, loadFunction } = require('./d1-fake');

const CODE = 'drum-code-123';
const ROOT = path.resolve(__dirname, '..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml' };
const PREVIEW = 'https://rebuild-tempo-studio.rudiments-tracker.pages.dev';

async function serveApp(page, origin, env, seen) {
  await routeToFunction(page, origin + '/api/', env, (req) => { seen.push({ path: new URL(req.url()).pathname, method: req.method(), body: req.postData() || '' }); });
  await page.route((u) => u.href.startsWith(origin + '/') && !u.pathname.startsWith('/api/'), (route) => {
    let p = new URL(route.request().url()).pathname;
    if (p === '/') p = '/index.html';
    const file = path.join(ROOT, p);
    if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) return route.fulfill({ status: 404, body: '' });
    return route.fulfill({ status: 200, contentType: TYPES[path.extname(file)] || 'application/octet-stream', body: fs.readFileSync(file) });
  });
}
const rows = (env) => env.DB.raw.prepare('SELECT kind, id, data, deleted, updated_at, seq FROM records ORDER BY seq').all();
async function serverPost(env, changes) {
  const fn = await loadFunction();
  const r = await fn.onRequestPost({ env, request: new Request('https://x/api/sync', { method: 'POST', headers: { Authorization: 'Bearer ' + CODE },
    body: JSON.stringify({ since: 0, changes }) }) });
  if (r.status !== 200) throw new Error('post failed ' + r.status);
}

async function device(browser, origin, env, { prod = false } = {}) {
  const ctx = await browser.newContext({ serviceWorkers: 'block', viewport: { width: 1280, height: 800 } });
  const page = await ctx.newPage();
  const seen = [];
  await page.route('https://accounts.google.com/**', (r) => r.abort());
  await page.addInitScript(([k, prod]) => {
    if (prod) window.__rtHostOverride = 'rudiments-tracker.pages.dev';
    if (window.name === '__seeded') return;
    localStorage.clear();
    localStorage.setItem(k, JSON.stringify({ __v: 2, custom: {}, customEx: [], entries: {
      flamL: [{ date: '2026-10-16T13:31:32.534Z', clean: 120, hard: 135, broke: [], notes: '' }] } }));
    localStorage.setItem(k + '-studio', JSON.stringify({ __v: 1, b: { 'single|2026-12-01T10:00:00.000Z': { rud: 'single', subdiv: 'שש-עשריות', bpm: 90, date: '2026-12-01T10:00:00.000Z', src: 'test' } }, k: {}, t: {}, w: {} }));
    window.name = '__seeded';
  }, [K, prod]);
  await serveApp(page, origin, env, seen);
  await page.goto(origin + '/#settings');
  await page.waitForFunction(() => !!window.__rt);
  return { ctx, page, seen };
}
const changesSent = (seen) => seen.filter((r) => r.path === '/api/sync' && r.method === 'POST')
  .reduce((a, r) => { try { return a + ((JSON.parse(r.body).changes) || []).length; } catch (e) { return a; } }, 0);

test.describe('preview safety mode', () => {
  test('preview host: banner shown, data is pulled, nothing is ever pushed or claimed, D1 is unchanged', async ({ browser }) => {
    const env = { DB: createD1(), SYNC_CODE: CODE };
    await serverPost(env, [
      { kind: 'e', id: 'drag|2026-10-25T08:00:00.000Z', data: { date: '2026-10-25T08:00:00.000Z', clean: 99, hard: 105, broke: [], notes: '' }, updatedAt: 1000 },
      { kind: 'b', id: 'para|2026-12-02T10:00:00.000Z', data: { rud: 'para', subdiv: 'שש-עשריות', bpm: 85, date: '2026-12-02T10:00:00.000Z', src: 'test' }, updatedAt: 1000 },
    ]);
    const before = rows(env);
    const A = await device(browser, PREVIEW, env);
    const { page, seen } = A;

    expect(await rt(page, () => window.RT.isPreview())).toBe(true);
    await expect(page.locator('#previewBanner')).toBeVisible();
    await expect(page.locator('#previewBanner')).toHaveText('תצוגה מקדימה — הנתונים נשמרים רק במכשיר הזה');
    await expect(page.locator('#previewNote')).toBeVisible();

    await page.fill('#syncCode', CODE);
    await page.click('#syncSave');
    await expect.poll(async () => (await rt(page, () => window.__rt.sync())).status, { timeout: 15000 }).toBe('ok');
    // the pull worked: server rows arrived on the device
    await expect.poll(() => rt(page, () => (window.__rt.state().entries.drag || []).length)).toBe(1);
    expect(await rt(page, () => window.RT.studio.list('b').map((x) => x.rud).sort())).toEqual(['para', 'single']);

    // local work in preview: a new record, a session result, "sync now", an explicit delete, a flush
    await rt(page, () => {
      window.RT.addEntry('drag', { date: '2026-12-10T08:00:00.000Z', clean: 101, hard: 110, broke: [], notes: '' });
      window.RT.studio.put('k', 'w_x|2.0', { rud: 'single', subdiv: 'שש-עשריות', bpm: 70, date: '2026-12-10T09:00:00.000Z', rating: 'clean', why: [], reps: 2 });
      const x = window.RT.state.entries.flamL[0]; window.RT.deleteEntry('flamL', x);
    });
    await page.click('#syncNow');
    await rt(page, () => window.__rt.syncFlush());
    await page.waitForTimeout(1500);
    await page.reload(); await page.waitForFunction(() => !!window.__rt);
    await page.click('#syncNow');
    await page.waitForTimeout(1500);

    // claiming is impossible in preview, with no request
    await expect(page.locator('#claimBox')).toBeHidden();
    const err = await rt(page, () => window.RT.sync.claim('drum-code-123').then(() => 'ok', (e) => e.message));
    expect(err).toContain('תצוגה המקדימה');

    expect(seen.filter((r) => r.path === '/api/sync').length).toBeGreaterThan(1);
    expect(seen.filter((r) => r.path.startsWith('/api/claim'))).toHaveLength(0);
    expect(changesSent(seen)).toBe(0);
    expect(rows(env)).toEqual(before);                                     // D1 unchanged, row for row
    // the local work stays on the device
    expect(await rt(page, () => window.RT.studio.list('k').length)).toBe(1);
    await A.ctx.close();
  });

  test('file:// (opened locally) is preview too: nothing is pushed', async ({ browser }) => {
    const env = { DB: createD1(), SYNC_CODE: CODE };
    const ctx = await browser.newContext();
    const page = await ctx.newPage();
    const seen = [];
    await routeToFunction(page, 'https://sync.test', env, (req) => { seen.push({ path: new URL(req.url()).pathname, method: req.method(), body: req.postData() || '' }); });
    await page.goto('file://' + path.resolve(ROOT, 'index.html').replace(/\\/g, '/') + '#settings');
    await page.waitForFunction(() => !!window.__rt);
    await expect(page.locator('#previewBanner')).toBeVisible();
    await page.fill('#syncCode', CODE);
    await page.fill('#syncServer', 'https://sync.test');
    await page.click('#syncSave');
    await expect.poll(async () => (await rt(page, () => window.__rt.sync())).status, { timeout: 15000 }).toBe('ok');
    await rt(page, () => window.RT.addEntry('drag', { date: '2026-12-10T08:00:00.000Z', clean: 101, hard: 110, broke: [], notes: '' }));
    await page.click('#syncNow');
    await page.waitForTimeout(1500);
    expect(seen.length).toBeGreaterThan(0);
    expect(changesSent(seen)).toBe(0);
    expect(rows(env)).toHaveLength(0);
    await ctx.close();
  });

  test('control: on the production host the same steps DO push (so the preview test would notice a push)', async ({ browser }) => {
    const env = { DB: createD1(), SYNC_CODE: CODE };
    const A = await device(browser, PREVIEW, env, { prod: true });
    expect(await rt(A.page, () => window.RT.isPreview())).toBe(false);
    await expect(A.page.locator('#previewBanner')).toBeHidden();
    await A.page.fill('#syncCode', CODE);
    await A.page.click('#syncSave');
    await expect.poll(async () => (await rt(A.page, () => window.__rt.sync())).status, { timeout: 15000 }).toBe('ok');
    await expect.poll(() => rows(env).filter((r) => r.kind === 'e' || r.kind === 'b').map((r) => r.kind).sort(), { timeout: 10000 }).toEqual(['b', 'e']);
    expect(changesSent(A.seen)).toBeGreaterThan(0);
    await A.ctx.close();
  });
});
