// Tempo Studio plan derivation: session blocks, rotation, stage, week count, tempos,
// the raise rule (including every never-raise case) and the forecast.
const { test, expect } = require('@playwright/test');
const { K, seed, open, rt } = require('./helpers');

const S16 = 'שש-עשריות';
const S8 = 'שמיניות';
const START = '2026-12-01T10:00:00.000Z';
const base = (rud, bpm, date = START, subdiv = S16) => ({ [`${rud}|${date}`]: { rud, subdiv, bpm, date, src: 'test' } });
const studio = (o) => ({ [K + '-studio']: { __v: 1, b: {}, k: {}, t: {}, w: {}, ...o } });
const BASES = { ...base('single', 90), ...base('double', 80), ...base('para', 85), ...base('flam', 70, START, S8), ...base('weak', 70) };
const day = (n) => new Date(Date.parse(START) + n * 864e5).getTime();

test.describe('plan derivation', () => {
  test('before any baseline: stage 1, warm-up 4 + technique 3 + rudiment blocks + cool-down 3 = 30 minutes, Today offers the baseline test', async ({ page }) => {
    await page.clock.install({ time: new Date('2026-12-10T10:00:00') });
    await seed(page, {});
    await open(page);
    const s = await rt(page, () => {
      const S = window.RT.studio, x = S.todaySession();
      return { has: S.hasBaseline(), stage: x.stage.n, day: x.rot.day, minutes: x.minutes, mode: x.mode,
        blocks: x.blocks.map((b) => ({ id: b.id, min: b.min, sec: b.parts.reduce((a, p) => a + p.sec, 0), rud: b.parts[0].rud })) };
    });
    expect(s.has).toBe(false);
    expect(s.stage).toBe(1);
    expect(s.day).toBe(1);
    expect(s.minutes).toBe(30);
    expect(s.mode).toBe('hybrid');
    expect(s.blocks[0]).toMatchObject({ id: 'warmup', min: 4 });
    expect(s.blocks[1]).toMatchObject({ id: 'technique', min: 3 });
    expect(s.blocks[s.blocks.length - 1]).toMatchObject({ id: 'cooldown', min: 3 });
    expect(s.blocks.slice(2, -1).every((b) => b.id === 'rudiment' && b.min >= 3)).toBe(true);
    expect(s.blocks.map((b) => b.id)).not.toContain('ladder');
    expect(s.blocks.map((b) => b.id)).not.toContain('apply');
    expect(s.blocks.reduce((a, b) => a + b.min, 0)).toBe(30);
    for (const b of s.blocks) expect(b.sec).toBe(b.min * 60);
    await expect(page.locator('#tStartT')).toHaveText('התחל מבחן בסיס');
    await expect(page.locator('#tAlt')).toBeVisible();
    await expect(page.locator('#tBlocks .blk')).toHaveCount(s.blocks.length);
  });

  test('tempos come from the baseline: clean max − 20, half for the warm-up, parent − 10 for new rudiments; blocks by need', async ({ page }) => {
    await page.clock.install({ time: new Date('2026-12-10T10:00:00') });
    await seed(page, studio({ b: BASES }));
    await open(page);
    const r = await rt(page, () => {
      const S = window.RT.studio, x = S.todaySession();
      return { blocks: x.blocks.map((b) => [b.id, b.parts[0].rud, b.parts[0].bpm, b.parts[0].subdiv, b.min]),
        work: ['single', 'double', 'para', 'flam', 'buzz', 'drag', 'single7', 'r5'].map((id) => S.workTempo(id)) };
    });
    // single 90 → 70, double 80 → 60, para 85 → 65, flam 70 → 50, buzz ← double 60 − 10, drag ← flam 50 − 10 (min 50),
    // single7 ← single 70 − 10, r5 ← double 60 − 10
    expect(r.work).toEqual([70, 60, 65, 50, 50, 50, 60, 50]);
    // leader single 90: weak 70 is the weakest (30 × 1.5 = 45) + hand gap 20 (+10) = 55, double 20, para 15, flam 15 (eighths)
    // pool 20: para and flam get the minimum 3, weak 10, double 4
    expect(r.blocks).toEqual([
      ['warmup', 'single', 45, S16, 4],
      ['technique', null, 70, S8, 3],
      ['rudiment', 'weak', 50, S16, 10],
      ['rudiment', 'double', 60, S16, 4],
      ['rudiment', 'para', 65, S16, 3],
      ['rudiment', 'flam', 50, S8, 3],
      ['cooldown', 'single', 60, S8, 3],
    ]);
    await expect(page.locator('#tStartT')).toHaveText('התחל אימון');
    await expect(page.locator('#tHeroN')).toHaveText('30');
  });

  test('stage no longer follows the calendar: still stage 1 after a year; an approved advance ("g") moves it', async ({ page }) => {
    await seed(page, studio({ b: BASES }));
    await open(page);
    const s = await rt(page, (ds) => ds.map((d) => [window.RT.studio.stage(d).n, window.RT.studio.planMonth(d)]),
      [day(10), day(95), day(400)]);
    expect(s).toEqual([[1, 1], [1, 4], [1, 12]]);
    const n = await rt(page, () => { window.RT.studio.put('g', 'g1', { kind: 'advance', from: 1, to: 2, date: '2026-12-30T10:00:00.000Z' }); return window.RT.studio.stage().n; });
    expect(n).toBe(2);
  });

  test('rotation advances only with completed sessions and wraps after 5; the technique text rotates with it', async ({ page }) => {
    await seed(page, studio({ b: BASES }));
    await open(page);
    const days = await rt(page, () => {
      const S = window.RT.studio, out = [S.rotation().day];
      S.put('w', 'w_half', { date: '2026-12-02T10:00:00.000Z', done: false });
      out.push(S.rotation().day);
      for (let i = 0; i < 5; i++) { S.put('w', 'w' + i, { date: `2026-12-0${3 + i}T10:00:00.000Z`, done: true }); out.push(S.rotation().day); }
      return out;
    });
    expect(days).toEqual([1, 1, 2, 3, 4, 5, 1]);
    const tech = await rt(page, () => {
      const S = window.RT.studio, out = [];
      S.raw().w = {};
      for (let i = 0; i < 3; i++) { out.push(S.todaySession().blocks[1].parts[0].label); S.put('w', 'v' + i, { date: `2026-12-0${2 + i}T10:00:00.000Z`, done: true }); }
      return out;
    });
    expect(tech).toEqual(['חצי מכה ומכה מלאה', 'ריבאונד: מכה מלאה וטאפ', 'גובה תו החן: נמוך ושקט']);
  });

  test('week count: Sunday to Saturday, completed sessions plus legacy practice days', async ({ page }) => {
    await page.clock.install({ time: new Date('2026-12-10T10:00:00') }); // Thursday; week starts Sunday 6.12
    await seed(page, { ...studio({ b: BASES, w: {
      a: { date: '2026-12-05T10:00:00', done: true },   // previous week
      b: { date: '2026-12-06T10:00:00', done: true },
      c: { date: '2026-12-08T10:00:00', done: true },
      d: { date: '2026-12-09T10:00:00', done: false } } }),
    [K + '-plan']: { days: { '2026-12-09': 1, '2026-12-01': 1 }, steps: {}, kit: {}, sessions: {}, routine: {} } });
    await open(page);
    expect(await rt(page, () => window.RT.studio.weekCount())).toBe(3);
    await expect(page.locator('#tWeek')).toContainText('3');
  });
});

test.describe('raise rule (suggest only, Paul approves)', () => {
  test.beforeEach(async ({ page }) => {
    await page.clock.install({ time: new Date('2026-12-10T10:00:00') });
    await seed(page, studio({ b: BASES }));
    await open(page);
  });
  const sg = (page, r, prior) => rt(page, ([r, prior]) => window.RT.studio.suggest(r, prior), [r, prior === undefined ? null : prior]);
  const R = (o) => ({ rud: 'single', subdiv: S16, bpm: 70, rating: 'clean', why: [], reps: 2, ...o });

  test('two clean 16-bar reps → raise; step size depends on the distance to clean max', async ({ page }) => {
    expect(await sg(page, R({ bpm: 60 }))).toMatchObject({ kind: 'raise', from: 60, to: 68, by: 8 });   // far (30 below)
    expect(await sg(page, R({ bpm: 70 }))).toMatchObject({ kind: 'raise', to: 74, by: 4 });             // ~20 below
    expect(await sg(page, R({ bpm: 84 }))).toMatchObject({ kind: 'raise', to: 88, by: 4 });
    expect(await sg(page, R({ bpm: 88 }))).toMatchObject({ kind: 'raise', to: 90, by: 2 });             // near the ceiling
    expect(await sg(page, R({ bpm: 95 }))).toMatchObject({ kind: 'raise', to: 97, by: 2 });             // above it
    expect((await sg(page, R({ bpm: 70 }))).text).toBe('נקי פעמיים ברצף ← מציע להעלות ל־74');
  });

  test('one clean rep is not enough, unless the previous result was clean at the same tempo', async ({ page }) => {
    expect(await sg(page, R({ reps: 1 }))).toMatchObject({ kind: 'stay' });
    expect(await sg(page, R({ reps: 1 }), { rating: 'clean', bpm: 66, why: [] })).toMatchObject({ kind: 'stay' });
    expect(await sg(page, R({ reps: 1 }), { rating: 'clean', bpm: 70, why: ['tension'] })).toMatchObject({ kind: 'stay' });
    expect(await sg(page, R({ reps: 1 }), { rating: 'ok', bpm: 70, why: [] })).toMatchObject({ kind: 'stay' });
    expect(await sg(page, R({ reps: 1 }), { rating: 'clean', bpm: 70, why: [] })).toMatchObject({ kind: 'raise', to: 74 });
  });

  test('never raise after "נשבר" or with any reason chip; "סביר" stays; pain stops', async ({ page }) => {
    expect(await sg(page, R({ rating: 'broke' }))).toMatchObject({ kind: 'down', from: 70, to: 65 });
    expect(await sg(page, R({ rating: 'broke', why: ['weak'] }))).toMatchObject({ kind: 'down' });
    expect(await sg(page, R({ rating: 'ok' }))).toMatchObject({ kind: 'stay' });
    for (const why of ['tension', 'weak', 'stops']) {
      const s = await sg(page, R({ why: [why] }));
      expect(s.kind).toBe('stay');
    }
    expect(await sg(page, R({ why: ['pain'] }))).toMatchObject({ kind: 'stop' });
    expect(await sg(page, R({ rating: 'broke', why: ['pain'] }))).toMatchObject({ kind: 'stop' });
    // a clean result with a reason never counts towards the clean max either
    const cm = await rt(page, () => {
      const S = window.RT.studio;
      S.put('k', 'x|1', { rud: 'single', subdiv: 'שש-עשריות', bpm: 120, date: '2026-12-05T10:00:00.000Z', rating: 'clean', why: ['tension'], reps: 3 });
      S.put('k', 'x|2', { rud: 'single', subdiv: 'שש-עשריות', bpm: 118, date: '2026-12-05T10:05:00.000Z', rating: 'broke', why: [], reps: 3 });
      S.put('k', 'x|3', { rud: 'single', subdiv: 'שש-עשריות', bpm: 116, date: '2026-12-05T10:10:00.000Z', rating: 'clean', why: [], reps: 1 });
      const a = S.cleanMax('single').bpm;
      S.put('k', 'x|4', { rud: 'single', subdiv: 'שש-עשריות', bpm: 96, date: '2026-12-05T10:15:00.000Z', rating: 'clean', why: [], reps: 2 });
      return [a, S.cleanMax('single').bpm];
    });
    expect(cm).toEqual([90, 96]);
  });

  test('approving writes a tempo change that the next session uses; nothing changes without approval', async ({ page }) => {
    const r = await rt(page, () => {
      const S = window.RT.studio, rec = { id: 'w1|2.0', rud: 'single', subdiv: 'שש-עשריות', bpm: 70, rating: 'clean', why: [], reps: 2 };
      const before = S.workTempo('single'), s = S.suggest(rec);
      const after1 = S.workTempo('single');
      S.approve(s, rec);
      return { before, after1, after2: S.workTempo('single'), approved: S.approvedFor(rec), t: S.list('t'),
        next: S.workTempo('single'), stay: S.approve({ kind: 'stay' }, rec) };
    });
    expect(r.before).toBe(70);
    expect(r.after1).toBe(70);
    expect(r.after2).toBe(74);
    expect(r.approved).toBe(true);
    expect(r.t).toHaveLength(1);
    expect(r.t[0]).toMatchObject({ rud: 'single', from: 70, to: 74, kind: 'raise', basedOn: 'w1|2.0' });
    expect(r.next).toBe(74);
    expect(r.stay).toBeNull();
  });
});

test.describe('forecast (estimates from the plan tables)', () => {
  test('single from 90: 1m 90–95, 3m 105–110, 6m 120–125, 12m 130–135; level B for a faster base; eighths are halved', async ({ page }) => {
    await seed(page, studio({ b: { ...BASES, ...base('double', 120, '2026-12-02T10:00:00.000Z'), ...base('para', 170, '2026-12-02T10:00:00.000Z') } }));
    await open(page);
    const f = await rt(page, () => ['single', 'double', 'para', 'flam', 'buzz'].map((id) => window.RT.studio.forecast(id)));
    expect(f[0].months).toEqual([{ m: 1, lo: 90, hi: 95 }, { m: 3, lo: 105, hi: 110 }, { m: 6, lo: 120, hi: 125 }, { m: 12, lo: 130, hi: 135 }]);
    expect(f[0].level).toBe('רמת שנה ראשונה');
    expect(f[0].base).toBe(90);
    // the latest baseline counts; double 120 ≥ level B start → level B
    expect(f[1].base).toBe(120);
    expect(f[1].level).toBe('חובבן נוח');
    expect(f[1].months.map((m) => [m.lo, m.hi])).toEqual([[120, 120], [125, 130], [135, 140], [145, 150]]);
    // para 170 is above 160: gains are halved
    expect(f[2].months.map((m) => [m.lo, m.hi])).toEqual([[170, 170], [173, 175], [178, 180], [183, 185]]);
    // flam (eighths) gains are halved
    expect(f[3].months.map((m) => [m.lo, m.hi])).toEqual([[70, 73], [78, 80], [83, 85], [90, 95]]);
    // no baseline → no forecast
    expect(f[4]).toBeNull();
  });

  test('the rudiments screen shows clean max, history (old values marked) and the forecast', async ({ page }) => {
    await seed(page, { ...studio({ b: BASES }), [K]: { __v: 2, custom: {}, entries: {
      single16: [{ date: '2026-10-16T13:00:00.000Z', clean: 100, hard: 110, broke: [], notes: '' }] } } });
    await open(page, 'rudiments');
    await expect(page.locator('#rDetail .kv dd').nth(0)).toHaveText('90');
    await expect(page.locator('#rDetail .kv dd').nth(1)).toHaveText('90');
    await expect(page.locator('#rDetail .kv dd').nth(2)).toHaveText('70');
    await expect(page.locator('#rDetail .hist li.old')).toContainText('100');
    await expect(page.locator('#rDetail .fc td')).toHaveText(['90–95', '105–110', '120–125', '130–135']);
    await expect(page.locator('#rDetail svg.chart')).toBeVisible();
  });
});
