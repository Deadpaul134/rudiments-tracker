// Adaptive plan (direction C, "hybrid"): the pure rules in js/tempo-core.js (node, no browser), then the session,
// Today screen, stage card, sync server and the ?demo=adaptive route in the real app.
const { test, expect } = require('@playwright/test');
const PLAN = require('../js/plan.js');
const core = require('../js/tempo-core.js').make(PLAN);
const { K, APP_URL, seed, open, rt, prodHost } = require('./helpers');
const { createD1, loadFunction, routeToFunction } = require('./d1-fake');

const S16 = 'שש-עשריות', S8 = 'שמיניות';
const START = '2026-12-01T10:00:00.000Z';
const NOW = Date.parse('2026-12-10T10:00:00.000Z');
const iso = (ms) => new Date(ms).toISOString();
const base = (rud, bpm, date = START, subdiv = S16) => ({ [`${rud}|${date}`]: { rud, subdiv, bpm, date, src: 'test' } });
// Paul's real baselines today
const REAL = { ...base('single', 100), ...base('double', 80), ...base('para', 85), ...base('weak', 85), ...base('flam', 60, START, S8) };
const store = (o = {}) => ({ b: {}, k: {}, t: {}, w: {}, r: {}, h: {}, u: {}, y: {}, a: {}, g: {}, ...o });
let seq = 0;
const run = (rud, bpm, rating = 'clean', why = [], at = NOW - 60000 + seq++) =>
  ({ [`r${seq}`]: { rud, bpm, bars: 16, rating, clean: rating === 'clean' && !why.length, why, date: iso(at), subdiv: S16 } });
const studioKey = (o) => ({ [K + '-studio']: { __v: 1, ...store(o) } });

/* ======================= pure rules ======================= */
test.describe('minute allocation (pure)', () => {
  test('45/35/25/15 into a pool of 20 with min 3: largest remainder, sums exactly to the pool', () => {
    expect(core.allocateMinutes([45, 35, 25, 15], 20, 3)).toEqual([7, 6, 4, 3]);
  });
  test('every block gets at least the minimum; minutes always sum to the pool', () => {
    for (const [scores, pool] of [[[100, 1, 1, 1], 20], [[10, 10, 10], 20], [[5, 50, 20, 15, 30], 20], [[45, 35, 25, 15], 17], [[1], 20], [[30, 30, 30, 30, 30, 30], 20]]) {
      const m = core.allocateMinutes(scores, pool, 3);
      const kept = m.filter((x) => x > 0);
      expect(kept.every((x) => x >= 3), JSON.stringify(scores)).toBe(true);
      expect(m.reduce((a, b) => a + b, 0), JSON.stringify(scores)).toBe(pool);
    }
  });
  test('when the pool cannot hold every block at the minimum, the lowest scores drop out', () => {
    expect(core.allocateMinutes([10, 40, 20, 30], 9, 3)).toEqual([0, 3, 3, 3]);
    expect(core.allocateMinutes([0, 10], 20, 3)).toEqual([0, 20]);
  });
  test('today\'s real baselines → double 45, weak 35, para 25, flam 15; single is the leader and has no block', () => {
    const st = store({ b: REAL });
    const p = core.rudimentPlan(st, 1);
    expect(p.leader.rud).toBe('single');
    expect(p.blocks.map((b) => [b.rud, b.score, b.min])).toEqual([['double', 45, 7], ['weak', 35, 6], ['para', 25, 4], ['flam', 15, 3]]);
    expect(p.blocks[0].why).toBe('הכי חלש: 80 מול סינגל 100, פער של 20 ← הכי הרבה זמן');
    expect(p.blocks[0].chips).toEqual(['הכי חלש']);
    expect(p.blocks[1].why).toBe('היד החלשה ב־85 מול 100: פער ידיים של 15 ← בלוק משלה');
    expect(p.blocks[1].chips).toEqual(['פער ידיים']);
    expect(p.blocks[3].why).toBe('פלאם בשמיניות לא ניתן להשוואה ← משקל קבוע');
    const s = core.buildSession(st, NOW);
    expect(s.blocks.map((b) => [b.kind, b.min, b.parts[0].bpm])).toEqual([
      ['warmup', 4, 50], ['technique', 3, 70], ['rudiment', 7, 60], ['rudiment', 6, 65], ['rudiment', 4, 65], ['rudiment', 3, 40], ['cooldown', 3, 60]]);
    expect(s.blocks.reduce((a, b) => a + b.min, 0)).toBe(30);
  });
  test('single gets a block when it is not the leader; the hand bonus needs a gap of 10', () => {
    const st = store({ b: { ...REAL, ...base('para', 110), ...base('weak', 95) } });
    const p = core.rudimentPlan(st, 1);
    expect(p.leader.rud).toBe('para');
    expect(p.blocks.map((b) => b.rud)).toContain('single');
    expect(p.blocks.find((b) => b.rud === 'weak').chips).not.toContain('פער ידיים');   // 100 − 95 = 5
  });
});

test.describe('hybrid tempo rule (pure)', () => {
  const st0 = () => store({ b: REAL });
  const decideAfter = (st, r) => { const id = Object.keys(r)[0]; Object.assign(st.r, r); return core.decide(st, { ...r[id], id }); };
  test('auto raise of 4 / 2 within clean max after 2 clean 16-bar runs at the same tempo', () => {
    let st = st0(); decideAfter(st, run('double', 60));
    expect(decideAfter(st, run('double', 60))).toMatchObject({ kind: 'raise', auto: true, need: null, from: 60, to: 64, by: 4 });
    st = st0(); decideAfter(st, run('double', 76));
    expect(decideAfter(st, run('double', 76))).toMatchObject({ kind: 'raise', auto: true, to: 78, by: 2 });
  });
  test('one clean run is not enough; a clean run at another tempo does not count', () => {
    const st = st0();
    expect(decideAfter(st, run('double', 60))).toMatchObject({ kind: 'stay', streak: 1 });
    decideAfter(st, run('double', 62));
    expect(core.streak(st, 'double')).toEqual({ n: 1, bpm: 62 });
  });
  test('a jump of 8 needs approval', () => {
    const st = st0(); decideAfter(st, run('double', 50));
    expect(decideAfter(st, run('double', 50))).toMatchObject({ kind: 'raise', auto: false, need: 'jump', to: 58, by: 8 });
  });
  test('above the clean max needs approval ("שיא חדש"): double clean twice at 80 → 82', () => {
    const st = st0(); decideAfter(st, run('double', 80));
    const d = decideAfter(st, run('double', 80));
    expect(d).toMatchObject({ kind: 'raise', auto: false, need: 'record', from: 80, to: 82, tag: 'דורש אישור · שיא חדש' });
    expect(d.text).toBe('נקי פעמיים ב־80 ← להעלות ל־82, מעל המקסימום הנקי');
  });
  test('"נשבר" drops 5 by itself and the streak starts again', () => {
    const st = st0(); decideAfter(st, run('double', 67));
    expect(decideAfter(st, run('double', 67, 'broke'))).toMatchObject({ kind: 'down', auto: true, from: 67, to: 62, streak: 0 });
    expect(core.streak(st, 'double').n).toBe(0);
  });
  test('tension / stops / weak hand / "סביר" stay; pain stops for today', () => {
    for (const why of [['tension'], ['stops'], ['weak']]) {
      const st = st0(); decideAfter(st, run('double', 60));
      expect(decideAfter(st, run('double', 60, 'clean', why)).kind).toBe('stay');
    }
    const st = st0(); decideAfter(st, run('double', 60));
    expect(decideAfter(st, run('double', 60, 'ok')).kind).toBe('stay');
    expect(decideAfter(st0(), run('double', 60, 'ok', ['pain']))).toMatchObject({ kind: 'stop' });
    expect(decideAfter(st0(), run('double', 60, 'broke', ['pain'])).kind).toBe('stop');
  });
  test('undo is a new record: the tempo goes back, the change stays, the streak restarts', () => {
    const st = st0();
    st.t['double|x|a'] = { rud: 'double', from: 60, to: 64, date: iso(NOW - 5000), kind: 'raise', auto: true, reason: 'clean-twice' };
    expect(core.workTempoInfo(st, 'double')).toEqual({ bpm: 64, basis: 'auto-change' });
    st.u.u1 = { rud: 'double', targetId: 'double|x|a', revertsTo: 60, date: iso(NOW - 1000) };
    expect(core.workTempoInfo(st, 'double')).toEqual({ bpm: 60, basis: 'undo' });
    expect(Object.keys(st.t)).toHaveLength(1);
    expect(core.streak(st, 'double').n).toBe(0);
  });
  test('an approved new record raises the working tempo only; the clean max waits for clean results at that tempo', () => {
    const st = st0();
    st.t['double|y'] = { rud: 'double', from: 80, to: 82, date: iso(NOW - 120000), kind: 'raise', auto: false, approved: true, record: true };
    expect(core.workTempoInfo(st, 'double')).toEqual({ bpm: 82, basis: 'approved-change' });
    expect(core.cleanMax(st, 'double')).toMatchObject({ bpm: 80, src: 'baseline' });
    // one clean run at 82 is not enough (the rule is two in a row)
    Object.assign(st.r, run('double', 82));
    expect(core.cleanMax(st, 'double').bpm).toBe(80);
    // a second clean 16-bar run in a row at 82 → clean max 82; the next raise (84) is again a new record → «אשר»
    const d = decideAfter(st, run('double', 82));
    expect(core.cleanMax(st, 'double')).toMatchObject({ bpm: 82, src: 'clean-runs' });
    expect(d).toMatchObject({ kind: 'raise', need: 'record', from: 82, to: 84, cleanMax: 82 });
  });
  test('after an approved record: broke, tension, stops or pain at the new tempo never raise the clean max', () => {
    for (const [rating, why] of [['broke', []], ['clean', ['tension']], ['clean', ['stops']], ['clean', ['pain']], ['ok', []]]) {
      const st = st0();
      st.t['double|y'] = { rud: 'double', from: 80, to: 82, date: iso(NOW - 120000), kind: 'raise', auto: false, approved: true, record: true };
      Object.assign(st.r, run('double', 82), run('double', 82, rating, why));
      expect(core.cleanMax(st, 'double').bpm, rating + ' ' + why).toBe(80);
      // a block summary that was not clean twice does not count either
      st.k.k1 = { rud: 'double', bpm: 82, date: iso(NOW - 1000), rating, why, reps: 1, subdiv: S16 };
      expect(core.cleanMax(st, 'double').bpm, 'k ' + rating).toBe(80);
    }
    const st = st0();
    st.k.k2 = { rud: 'double', bpm: 82, date: iso(NOW - 1000), rating: 'clean', why: [], reps: 2, subdiv: S16 };
    expect(core.cleanMax(st, 'double')).toMatchObject({ bpm: 82, src: 'clean' });
  });
  test('undo of an approved record: a new record reverts the working tempo; nothing deleted, clean max untouched', () => {
    const st = st0();
    st.t['double|y'] = { rud: 'double', from: 80, to: 82, date: iso(NOW - 5000), kind: 'raise', auto: false, approved: true, record: true };
    st.u.u2 = { rud: 'double', targetId: 'double|y', revertsTo: 80, date: iso(NOW - 1000) };
    expect(core.workTempoInfo(st, 'double')).toEqual({ bpm: 80, basis: 'undo' });
    expect(Object.keys(st.t)).toEqual(['double|y']);
    expect(core.cleanMax(st, 'double').bpm).toBe(80);
  });
});

test.describe('stage advance (pure, performance based)', () => {
  const D = (days) => iso(NOW - days * 864e5);
  const twice = (rud, bpm, at) => ({ [`k|${rud}|${at}`]: { rud, bpm, date: at, rating: 'clean', why: [], reps: 2, subdiv: S16 } });
  const after6weeks = () => ({ b: { ...base('single', 100, D(43)), ...base('double', 80, D(43)), ...base('para', 85, D(43)), ...base('weak', 85, D(43)) },
    k: { ...twice('single', 113, D(3)), ...twice('double', 92, D(3)), ...twice('para', 97, D(3)), ...twice('weak', 108, D(3)) } });
  test('all three criteria met after ~6 weeks → suggest stage 2 (needs approval)', () => {
    const a = core.stageAdvance(store(after6weeks()), NOW);
    expect(a.rows.map((r) => [r.rud, r.base, r.now, r.gain, r.met])).toEqual([['single', 100, 113, 13, true], ['double', 80, 92, 12, true], ['para', 85, 97, 12, true]]);
    expect(a.hands).toMatchObject({ gap: 5, met: true });
    expect(a.days).toMatchObject({ n: 43, met: true });
    expect(a).toMatchObject({ allMet: true, suggest: true, n: 1 });
    expect(core.stage(store(after6weeks())).n).toBe(1);                     // not before approval
  });
  test('each criterion blocks on its own: gain < 10, hand gap > 5, fewer than 21 days', () => {
    const lowGain = after6weeks(); Object.assign(lowGain.k, twice('para', 94, D(2)));
    lowGain.k = Object.fromEntries(Object.entries(lowGain.k).filter(([, v]) => !(v.rud === 'para' && v.bpm === 97)));
    expect(core.stageAdvance(store(lowGain), NOW)).toMatchObject({ allMet: false, suggest: false });
    const hands = after6weeks(); hands.h = { hR: { rud: 'single', hand: 'R', bpm: 113, date: D(1) }, hL: { rud: 'single', hand: 'L', bpm: 105, date: D(1) } };
    const h = core.stageAdvance(store(hands), NOW);
    expect(h.hands).toMatchObject({ gap: 8, source: 'hands', met: false });
    expect(h.allMet).toBe(false);
    expect(core.stageAdvance(store(after6weeks()), NOW - 23 * 864e5).days).toMatchObject({ n: 20, met: false });
    expect(core.stageAdvance(store(after6weeks()), NOW - 22 * 864e5).days).toMatchObject({ n: 21, met: true });
  });
  test('months alone never change the stage; an approved advance does; a deferral hides the card for a week', () => {
    const st = store({ b: REAL });
    expect(core.stage(st).n).toBe(1);
    const s2 = store({ ...after6weeks(), g: { g1: { kind: 'defer', stage: 1, until: iso(NOW + 7 * 864e5), date: iso(NOW) } } });
    expect(core.stageAdvance(s2, NOW)).toMatchObject({ allMet: true, suggest: false });
    expect(core.stageAdvance(s2, NOW + 8 * 864e5).suggest).toBe(true);
    s2.g.g2 = { kind: 'advance', from: 1, to: 2, date: iso(NOW + 9 * 864e5) };
    expect(core.stage(s2).n).toBe(2);
  });
});

test.describe('manual completion window (pure)', () => {
  test('today and the previous 2 days in Asia/Jerusalem, never older, never in the future', () => {
    expect(core.manualDays('2026-12-01')).toEqual(['2026-12-01', '2026-11-30', '2026-11-29']);
    expect(core.canMarkManual('2026-11-29', '2026-12-01')).toBe(true);
    expect(core.canMarkManual('2026-11-28', '2026-12-01')).toBe(false);
    expect(core.canMarkManual('2026-12-02', '2026-12-01')).toBe(false);
    expect(core.canMarkManual('bad', '2026-12-01')).toBe(false);
    // 23:30 in Jerusalem on 10.12 is already the 11th there (UTC+2)
    expect(core.jerusalemDay(Date.parse('2026-12-10T22:30:00Z'))).toBe('2026-12-11');
  });
});

/* ======================= in the app ======================= */
const P = (page) => rt(page, () => window.__rt.P());
const countIn = (bpm) => Math.ceil(4 * 60000 / bpm) + 300;
async function toEnd(page) {
  let p = await P(page);
  if (p.phase === 'ready') { await page.click('#pPlay'); p = await P(page); }
  if (p.phase === 'countin') await page.clock.fastForward(countIn(p.bpm));
  p = await P(page);
  await page.clock.fastForward(p.step.sec * 1000 + 300);
}

test.describe('skip, block completion and resume', () => {
  test.beforeEach(async ({ page }) => {
    await page.clock.install({ time: new Date('2026-12-10T10:00:00') });
    await seed(page, studioKey({ b: REAL }));
  });

  test('every block can be skipped (warm-up and technique too); skip has no tempo effect and never breaks the streak', async ({ page }) => {
    await open(page);
    await rt(page, () => { window.RT.studio.put('r', 'r_prev', { rud: 'double', bpm: 60, bars: 16, rating: 'clean', clean: true, why: [], date: '2026-12-10T07:00:00.000Z' }); });
    await page.click('#tStart');
    const keys = [];
    for (;;) {
      const p = await P(page);
      if (p.phase === 'done') break;
      keys.push(p.step.key);
      await expect(page.locator('#pSkip')).toBeVisible();
      await page.click('#pSkip');
    }
    expect(keys).toEqual(['warmup', 'technique', 'rudiment:double', 'rudiment:weak', 'rudiment:para', 'rudiment:flam', 'cooldown']);
    const s = await rt(page, () => { const S = window.RT.studio;
      return { y: S.list('y').map((x) => [x.key, x.movedTo]), t: S.list('t').length, r: S.list('r').length, a: S.list('a').length,
        streak: S.streak('double').n, w: S.list('w').map((x) => [x.done, x.skipped]) }; });
    // time moves to the next rudiment block; the last rudiment block and the cool-down move nothing (never into the cool-down)
    expect(s.y).toEqual([['warmup', 'rudiment:double'], ['technique', 'rudiment:double'], ['rudiment:double', 'rudiment:weak'],
      ['rudiment:weak', 'rudiment:para'], ['rudiment:para', 'rudiment:flam'], ['rudiment:flam', null], ['cooldown', null]]);
    expect([s.t, s.r, s.a]).toEqual([0, 1, 0]);
    expect(s.streak).toBe(1);                                             // skips are not runs
    expect(s.w).toEqual([[true, 7]]);                                     // the session can always advance to the end
  });

  test('stuck in "חצי מכה ומכה מלאה" while playing: skip gets out, the time goes to the first rudiment block', async ({ page }) => {
    await open(page);
    await page.click('#tStart');
    await rt(page, () => window.RT.session.goto(1));
    await page.click('#pPlay');
    await page.clock.fastForward(countIn(70));
    await page.clock.fastForward(30000);
    await expect(page.locator('#pName')).toHaveText('חצי מכה ומכה מלאה');
    await page.click('#pSkip');
    const p = await P(page);
    expect(p).toMatchObject({ phase: 'ready', i: 2 });
    expect(p.step.key).toBe('rudiment:double');
    expect(p.step.sec).toBe(420 + 150);
    await expect(page.locator('#pBpm')).toHaveText('60');                  // tempo untouched by the skip
  });

  test('a block is saved as completed the moment it ends; leaving mid-block and coming back resumes at the next open block', async ({ page }) => {
    await open(page);
    await page.click('#tStart');
    await toEnd(page);                                                    // warm-up ends
    expect(await rt(page, () => window.RT.studio.list('a').map((x) => [x.key, x.day, !!x.manual]))).toEqual([['warmup', '2026-12-10', false]]);
    await page.click('#pNext');                                           // technique starts…
    await page.clock.fastForward(countIn(70) + 20000);
    await page.click('#pExit');                                           // …and Paul leaves in the middle
    await page.locator('#modal').getByRole('button', { name: 'יציאה', exact: true }).click();
    await expect(page).toHaveURL(/#today$/);
    // Today: warm-up marked, technique is where we continue
    await expect(page.locator('#tBlocks .blk').nth(0).locator('.st-done')).toHaveText('✓ הושלם');
    await expect(page.locator('#tBlocks .blk').nth(1)).toHaveClass(/here/);
    await expect(page.locator('#tBlocks .blk').nth(1).locator('.st-here')).toHaveText('ממשיכים מכאן');
    await expect(page.locator('#tStartT')).toHaveText('ממשיכים מבלוק 2');
    await page.click('#tStart');
    const p = await P(page);
    expect(p.i).toBe(1);
    expect(p.step.key).toBe('technique');
    // a reload keeps it (the records are stored)
    await page.reload(); await page.waitForFunction(() => !!window.__rt);
    expect(await rt(page, () => window.RT.studio.todayProgress())).toEqual({ warmup: expect.objectContaining({ status: 'done' }) });
  });

  test('Today: completed = emerald ✓ «הושלם», skipped = sage dashed «דולג»; «סמן כהושלם» by hand has no tempo effect and is never a run', async ({ page }) => {
    await open(page);
    await rt(page, () => { const S = window.RT.studio;
      S.recordBlockDone({ block: 'warmup', key: 'warmup', rud: 'single', plannedSec: 240, actualSec: 240 });
      S.recordSkip({ block: 'technique', key: 'technique', plannedSec: 180, remainingSec: 180, movedTo: 'rudiment:double' }); });
    await page.reload(); await page.waitForFunction(() => !!window.__rt);
    const rows = page.locator('#tBlocks .blk');
    await expect(rows.nth(0)).toHaveClass(/is-done/);
    await expect(rows.nth(1)).toHaveClass(/is-skipped/);
    await expect(rows.nth(1).locator('.st-skip')).toHaveText('דולג');
    const before = await rt(page, () => { const S = window.RT.studio; return { work: S.workTempo('double'), cm: S.cleanMax('double').bpm, streak: S.streak('double').n, r: S.list('r').length, t: S.list('t').length }; });
    await rows.nth(2).locator('[data-mark]').click();
    await expect(rows.nth(2).locator('.st-done')).toHaveText('✓ הושלם · ידנית');
    const after = await rt(page, () => { const S = window.RT.studio; return { work: S.workTempo('double'), cm: S.cleanMax('double').bpm, streak: S.streak('double').n, r: S.list('r').length, t: S.list('t').length,
      a: S.list('a').filter((x) => x.manual).map((x) => [x.key, x.day]) }; });
    expect({ ...after, a: undefined }).toEqual({ ...before, a: undefined });
    expect(after.a).toEqual([['rudiment:double', '2026-12-10']]);
    // resume skips over the hand-marked block too
    await page.click('#tStart');
    expect((await P(page)).step.key).toBe('rudiment:weak');
  });

  test('«סמן כהושלם» works for today, yesterday and the day before only; older days are refused', async ({ page }) => {
    await open(page);
    await expect(page.locator('#tDays .tday')).toHaveText(['היום', 'אתמול', 'שלשום']);
    await page.click('#tDays [data-day="2026-12-08"]');
    await page.locator('#tBlocks .blk').nth(0).locator('[data-mark]').click();
    await expect(page.locator('#tBlocks .blk').nth(0)).toHaveClass(/is-done/);
    await page.click('#tDays [data-day="2026-12-10"]');
    await expect(page.locator('#tBlocks .blk').nth(0)).not.toHaveClass(/is-done/);   // marked for the 8th, not today
    const r = await rt(page, () => { const S = window.RT.studio;
      return ['2026-12-10', '2026-12-09', '2026-12-08', '2026-12-07', '2026-12-11'].map((day) =>
        !!S.recordBlockDone({ block: 'warmup', key: 'warmup', manual: true, day, plannedSec: 240, actualSec: 0 })); });
    expect(r).toEqual([true, true, true, false, false]);
    expect(await rt(page, () => window.RT.studio.list('a').map((x) => x.day).sort())).toEqual(['2026-12-08', '2026-12-08', '2026-12-09', '2026-12-10']);
  });
});

test.describe('stage card', () => {
  test('rows with baseline → clean max, dashed 10–15 band, hands and time rows with ✓; approval records a stage change', async ({ page }) => {
    await page.clock.install({ time: new Date('2026-12-10T10:00:00') });
    await page.goto(APP_URL + '?demo=adaptive&screen=stage');
    await page.waitForFunction(() => !!window.__rt);
    await expect(page).toHaveURL(/#rudiments$/);
    await expect(page.locator('#stageCard .srow')).toHaveCount(5);
    await expect(page.locator('#stageCard .s-ok.on')).toHaveCount(5);
    await expect(page.locator('#stageCard .sband')).toHaveCount(3);
    await expect(page.locator('#stageCard .srow[data-rud="double"] .s-val')).toContainText('80 ← 92');
    await page.click('#stageLater');
    await expect(page.locator('#stageYes')).toHaveCount(0);
    await rt(page, () => { window.RT.studio.raw().g = {}; });
    await page.evaluate(() => window.RT.go('today'));
    await page.evaluate(() => window.RT.go('rudiments'));
    await page.click('#stageYes');
    expect(await rt(page, () => [window.RT.studio.stage().n, window.RT.studio.list('g').map((g) => [g.kind, g.from, g.to])])).toEqual([2, [['advance', 1, 2]]]);
  });
});

test.describe('demo route (?demo=adaptive)', () => {
  test('every state opens, uses its own storage key, never touches Paul\'s keys and never calls the server', async ({ page }) => {
    const calls = [];
    page.on('request', (r) => { if (/\/api\//.test(r.url())) calls.push(r.url()); });
    await seed(page, { [K]: { __v: 2, custom: {}, customEx: [], entries: {} }, [K + '-studio']: { __v: 1, b: { x: { rud: 'single', bpm: 77, date: START, subdiv: S16 } } } });
    const expectD = {
      'today': ['today', null], 'today-progress': ['today', null], 'practice-play': ['practice', null],
      'practice-auto-raise': ['practice', { kind: 'raise', auto: true, from: 60, to: 64 }],
      'practice-approval': ['practice', { kind: 'raise', need: 'record', from: 80, to: 82 }],
      'practice-broke': ['practice', { kind: 'down', auto: true, from: 67, to: 62 }],
      'practice-skip': ['practice', null], 'stage': ['rudiments', null], 'settings': ['settings', null],
    };
    for (const [screen, [route, dec]] of Object.entries(expectD)) {
      await page.goto(APP_URL + '?demo=adaptive&screen=' + screen);
      await page.waitForFunction(() => !!window.__rt);
      await expect(page.locator('body')).toHaveAttribute('data-route', route);
      if (dec) expect((await P(page)).dec).toMatchObject(dec);
      if (screen === 'practice-broke') expect((await P(page)).bpm).toBe(62);
      if (screen === 'today-progress') {
        await expect(page.locator('#tBlocks .blk.is-done')).toHaveCount(1);
        await expect(page.locator('#tBlocks .blk.is-skipped')).toHaveCount(1);
        await expect(page.locator('#tBlocks .blk.here .st-here')).toHaveText('ממשיכים מכאן');
        await expect(page.locator('#tBlocks [data-mark]').first()).toHaveText('סמן כהושלם');
      }
      if (screen === 'practice-skip') await expect(page.locator('#pName')).toHaveText('חצי מכה ומכה מלאה');
      if (screen === 'practice-play') expect((await P(page)).phase).toMatch(/countin|play/);
    }
    const keys = await page.evaluate(() => Object.keys(localStorage));
    expect(keys.filter((k) => k.startsWith('rimon-rudiments-demo')).length).toBeGreaterThan(0);
    // Paul's keys untouched
    expect(await page.evaluate((k) => JSON.parse(localStorage.getItem(k + '-studio')).b.x.bpm, K)).toBe(77);
    expect(calls).toEqual([]);
    expect(await rt(page, () => window.RT.sync.configured())).toBe(false);
  });
});

/* ======================= sync server ======================= */
test.describe('sync server: adaptive kinds', () => {
  const CODE = 'drum-code-123', API = 'https://sync.test/api/sync';
  let fn;
  test.beforeAll(async () => { fn = await loadFunction(); });
  const post = (env, changes) => fn.onRequestPost({ env, request: new Request(API, { method: 'POST', headers: { Authorization: 'Bearer ' + CODE }, body: JSON.stringify({ since: 0, changes }) }) });
  const now = Date.now(), d = new Date(now).toISOString();
  const jer = (t) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem' }).format(new Date(t));
  const good = {
    r: { rud: 'double', block: 'rudiment', session: 'w1', bpm: 60, subdiv: S16, bars: 16, rating: 'clean', clean: true, why: [], date: d },
    h: { rud: 'single', hand: 'L', bpm: 90, date: d },
    u: { rud: 'double', targetId: 'double|x|a', revertsTo: 60, date: d },
    y: { block: 'technique', key: 'technique', rud: '', session: 'w1', day: jer(now), plannedSec: 180, remainingSec: 120, movedTo: 'rudiment:double', date: d },
    a: { block: 'warmup', key: 'warmup', rud: 'single', session: 'w1', day: jer(now), plannedSec: 240, actualSec: 240, date: d },
    g: { kind: 'advance', from: 1, to: 2, date: d, criteria: {} },
  };
  test('accepts every new kind and keeps them append-only (a delete marker from an old app is ignored)', async () => {
    const env = { DB: createD1(), SYNC_CODE: CODE };
    const changes = Object.entries(good).map(([kind, data], i) => ({ kind, id: kind + i, data, updatedAt: now }));
    changes.push({ kind: 'a', id: 'a_manual', data: { ...good.a, manual: true, day: jer(now - 2 * 864e5) }, updatedAt: now });
    changes.push({ kind: 'g', id: 'g_defer', data: { kind: 'defer', stage: 1, until: d, date: d }, updatedAt: now });
    const res = await post(env, changes);
    expect(res.status).toBe(200);
    const j = await res.json();
    for (const k of ['r', 'h', 'u', 'y', 'a', 'g']) expect(j.counts[k], k).toBeGreaterThan(0);
    const del = await post(env, [{ kind: 'r', id: 'r0', deleted: true, updatedAt: now + 1 }]);
    expect(del.status).toBe(200);
    expect(env.DB.raw.prepare("SELECT deleted FROM records WHERE kind = 'r' AND id = 'r0'").get().deleted).toBe(0);
  });
  test('rejects malformed adaptive records (400) and manual completions older than 2 days', async () => {
    const env = { DB: createD1(), SYNC_CODE: CODE };
    const bad = [
      ['r', { ...good.r, rating: 'great' }], ['r', { ...good.r, bpm: 'fast' }], ['r', { ...good.r, bars: 0 }], ['r', { ...good.r, why: 'x' }],
      ['h', { ...good.h, hand: 'X' }], ['u', { ...good.u, revertsTo: null }], ['y', { ...good.y, remainingSec: -5 }],
      ['a', { ...good.a, actualSec: 'long' }], ['a', { ...good.a, manual: true, day: jer(now - 3 * 864e5) }],
      ['a', { ...good.a, manual: true, day: jer(now + 864e5) }], ['g', { kind: 'advance', from: 1, to: 3, date: d }],
      ['g', { kind: 'jump', date: d }], ['r', 'not-an-object'],
    ];
    for (const [kind, data] of bad) {
      const res = await post(env, [{ kind, id: 'x', data, updatedAt: now }]);
      expect(res.status, kind + ' ' + JSON.stringify(data)).toBe(400);
    }
    expect(env.DB.raw.prepare('SELECT COUNT(*) AS n FROM records').get().n).toBe(0);
  });
  test('an app on the production host pushes the new kinds through /api/sync', async ({ browser }) => {
    const env = { DB: createD1(), SYNC_CODE: CODE };
    const ctx = await browser.newContext(); const page = await ctx.newPage();
    await prodHost(page);
    await seed(page, studioKey({ b: REAL }));
    await routeToFunction(page, 'https://sync.test', env);
    await open(page, 'settings');
    await page.fill('#syncCode', CODE); await page.fill('#syncServer', 'https://sync.test'); await page.click('#syncSave');
    await rt(page, () => { const S = window.RT.studio;
      S.recordBlockDone({ block: 'warmup', key: 'warmup', rud: 'single', plannedSec: 240, actualSec: 240 });
      S.recordRun({ rud: 'double', block: 'rudiment', session: 'w', bpm: 60, subdiv: 'שש-עשריות', bars: 16, rating: 'clean', clean: true, why: [], date: new Date().toISOString() });
      S.recordHands('single', 100, 92); });
    await expect.poll(() => env.DB.raw.prepare("SELECT kind, COUNT(*) AS n FROM records WHERE kind IN ('a','r','h') GROUP BY kind ORDER BY kind").all().map((x) => [x.kind, x.n]), { timeout: 15000 })
      .toEqual([['a', 1], ['h', 2], ['r', 1]]);
    await ctx.close();
  });
});

/* ======================= preview review fixes ======================= */
test.describe('preview review: runs, ratings, approval card, Today links, boot', () => {
  const demo = async (page, screen) => {
    await page.goto(APP_URL + '?demo=adaptive&screen=' + screen);
    await page.waitForFunction(() => !!window.__rt);
  };
  const bg = (page, sel) => page.locator(sel).evaluate((b) => getComputedStyle(b).backgroundColor);
  const CLEAR = 'rgba(0, 0, 0, 0)';

  test('the run counter and the runs strip include today\'s earlier runs of the block (both runs of the streak)', async ({ page }) => {
    const cases = {
      'practice-auto-raise': ['60 · נקי · 16 תיבות', '60 · נקי · 16 תיבות'],
      'practice-approval': ['80 · נקי · 16 תיבות', '80 · נקי · 16 תיבות'],
      'practice-broke': ['67 · נקי · 16 תיבות', '67 · נשבר · 16 תיבות'],
    };
    for (const [screen, chips] of Object.entries(cases)) {
      await demo(page, screen);
      await expect(page.locator('#pLine'), screen).toContainText('ריצה 2 הסתיימה');
      await expect(page.locator('#pRuns li'), screen).toHaveText(chips);
    }
  });

  test('ratings: only the picked one is filled; the others are outline', async ({ page }) => {
    await demo(page, 'practice-broke');
    await expect(page.locator('#pRest [data-rate="broke"]')).toHaveClass(/\bon\b/);
    expect(await bg(page, '#pRest [data-rate="clean"]')).toBe(CLEAR);
    expect(await bg(page, '#pRest [data-rate="ok"]')).toBe(CLEAR);
    expect(await bg(page, '#pRest [data-rate="broke"]')).not.toBe(CLEAR);
    await demo(page, 'practice-approval');
    expect(await bg(page, '#pRest [data-rate="clean"]')).not.toBe(CLEAR);
    expect(await bg(page, '#pRest [data-rate="broke"]')).toBe(CLEAR);
  });

  test('the approval card has a title, the why line, the ✓ chips and the clean-max explanation', async ({ page }) => {
    await demo(page, 'practice-approval');
    await expect(page.locator('#pAskTag')).toHaveText('דורש אישור · שיא חדש');
    await expect(page.locator('#pAskT')).toHaveText('להעלות מ־80 ל־82?');
    await expect(page.locator('#pAskWhy')).toHaveText('נקי פעמיים ב־80 ← להעלות ל־82, מעל המקסימום הנקי');
    await expect(page.locator('#pAskChecks li')).toHaveText(['✓ 2 חזרות נקיות של 16 תיבות', '✓ בלי מתח', '✓ בלי עצירות', '✓ בלי כאב']);
    await expect(page.locator('#pAskNote')).toHaveText('עד המקסימום הנקי (80) הטמפו עולה לבד; מעליו זה שיא חדש ומחכה לאישור');
    const st = store({ b: REAL, r: { ...run('double', 50), ...run('double', 50) } });
    const jump = core.decide(st, { rud: 'double', bpm: 50, bars: 16, rating: 'clean', why: [], id: Object.keys(st.r)[1] });
    expect(jump).toMatchObject({ need: 'jump', title: 'לקפוץ מ־50 ל־58?', note: 'צעדים של 2 או 4 עולים לבד; קפיצה של 8 מחכה לאישור' });
  });

  test('Today: «סמן כהושלם» and undo links are at least 44px tall', async ({ page }) => {
    await demo(page, 'today-progress');
    const hs = await page.locator('#tBlocks [data-mark], #tBlocks [data-undo]').evaluateAll((bs) => bs.map((b) => b.getBoundingClientRect().height));
    expect(hs.length).toBeGreaterThan(0);
    for (const h of hs) expect(h).toBeGreaterThanOrEqual(44);
  });

  // a script request dropped on the way (seen on the preview: RT.PLAN / RT.session undefined, demo not applied)
  const http = require('http'), fs = require('fs'), path = require('path');
  let server, origin;
  test.beforeAll(async () => {
    const root = path.resolve(__dirname, '..');
    const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
    server = http.createServer((req, res) => {
      const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
      const f = path.join(root, p === '/' ? 'index.html' : p);
      if (!f.startsWith(root) || /\/api\//.test(p) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end(); return; }
      res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res);
    });
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    origin = 'http://127.0.0.1:' + server.address().port;
  });
  test.afterAll(() => server && server.close());

  test('a script that failed to load: the page reloads once and the demo state still opens', async ({ browser }) => {
    const ctx = await browser.newContext({ serviceWorkers: 'block' }); const page = await ctx.newPage();
    let n = 0;
    await page.route('**/js/plan.js', (r) => (++n === 1 ? r.abort() : r.continue()));
    await page.goto(origin + '/?demo=adaptive&screen=practice-approval');
    await expect(page.locator('body')).toHaveAttribute('data-route', 'practice');
    expect(n).toBe(2);
    expect((await P(page)).dec).toMatchObject({ kind: 'raise', need: 'record', from: 80, to: 82 });
    await expect(page.locator('.boot-err')).toHaveCount(0);
    await ctx.close();
  });

  test('a script that keeps failing: one reload only, then a short note (no reload loop)', async ({ browser }) => {
    const ctx = await browser.newContext({ serviceWorkers: 'block' }); const page = await ctx.newPage();
    let n = 0;
    await page.route('**/js/session.js', (r) => { n++; return r.abort(); });
    await page.goto(origin + '/?demo=adaptive&screen=today');
    await expect(page.locator('.boot-err')).toHaveText('האפליקציה לא נטענה עד הסוף. בדקו את החיבור ורעננו את הדף.');
    await page.waitForTimeout(500);
    expect(n).toBe(2);
    await ctx.close();
  });

  test('service worker: scripts are network-first (a stale cached copy is never served next to a fresh page)', async ({ browser }) => {
    const ctx = await browser.newContext(); const page = await ctx.newPage();
    await page.goto(origin + '/?demo=adaptive&screen=today');
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.reload(); await page.waitForFunction(() => !!navigator.serviceWorker.controller);
    // poison the cached plan.js: a cache-first worker would serve it and the app would break
    await page.evaluate(async () => {
      for (const k of await caches.keys()) { const c = await caches.open(k); await c.put(new Request(location.origin + '/js/plan.js'), new Response('window.RT.PLAN = undefined;', { headers: { 'Content-Type': 'text/javascript' } })); }
    });
    const errs = []; page.on('pageerror', (e) => errs.push(e.message));
    await page.goto(origin + '/?demo=adaptive&screen=practice-approval');
    await expect(page.locator('body')).toHaveAttribute('data-route', 'practice');
    expect(errs).toEqual([]);
    await ctx.close();
  });
});

test.describe('count-in', () => {
  test.beforeEach(async ({ page }) => {
    await page.clock.install({ time: new Date('2026-12-10T10:00:00') });
    await seed(page, studioKey({ b: REAL }));
  });

  test('a pause during the count-in does not leave the session stuck on "ספירה…": resume counts in again, then plays', async ({ page }) => {
    await open(page);
    await page.click('#tStart');
    await page.click('#pPlay');                                           // count-in starts
    let p = await P(page);
    expect(p.phase).toBe('countin');
    await page.clock.fastForward(700);
    await page.click('#pPlay');                                           // pause inside the count-in
    expect((await P(page)).paused).toBe(true);
    await page.clock.fastForward(3000);
    await page.click('#pPlay');                                           // resume
    p = await P(page);
    expect(p).toMatchObject({ phase: 'countin', paused: false });
    await page.clock.fastForward(countIn(p.bpm));
    p = await P(page);
    expect(p.phase).toBe('play');                                         // used to stay 'countin' for good
    const before = p.elapsed;
    await page.clock.fastForward(5000);
    expect((await P(page)).elapsed).toBeGreaterThan(before + 4000);       // the timer moves again
    await expect(page.locator('#pLine')).not.toHaveText('ספירה…');
  });
});
