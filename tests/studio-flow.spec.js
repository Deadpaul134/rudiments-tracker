// Tempo Studio flows in the real UI under a fake clock: the guided baseline test, a full 30-minute session
// (ratings, reasons, approve → next session), the tempo ladder, keyboard, and legacy records left untouched.
const { test, expect } = require('@playwright/test');
const fs = require('fs');
const { K, DATA_FILE, seed, open, rt } = require('./helpers');

const S16 = 'שש-עשריות';
const START = '2026-12-01T10:00:00.000Z';
const base = (rud, bpm, subdiv = S16) => ({ [`${rud}|${START}`]: { rud, subdiv, bpm, date: START, src: 'test' } });
const BASES = { ...base('single', 90), ...base('double', 80), ...base('para', 85), ...base('flam', 70, 'שמיניות'), ...base('weak', 70) };
const studio = (o) => ({ [K + '-studio']: { __v: 1, b: {}, k: {}, t: {}, w: {}, ...o } });
const PAUL = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
const legacy = () => ({ [K]: PAUL.data, [K + '-plan']: { ...PAUL.plan, days: { ...(PAUL.plan && PAUL.plan.days) } } });
// every legacy key, exactly as stored
const snapshot = (page) => rt(page, (k) => {
  const out = {};
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (key === k || key === k + '-plan' || key === k + '-v1backup' || key === k + '-premigration') out[key] = JSON.parse(localStorage.getItem(key));
  }
  return out;
}, K);

const P = (page) => rt(page, () => window.__rt.P());
const B = (page) => rt(page, () => window.__rt.B());
// move the fake clock in 5-second jumps (each jump fires the 200 ms tick once), much faster than runFor
async function advance(page, ms) { for (let t = 0; t < ms; t += 5000) await page.clock.fastForward(Math.min(5000, ms - t)); }
const countIn = (bpm) => Math.ceil(4 * 60000 / bpm) + 300;
// play the current step to its end (count-in, then the block's time)
async function playStep(page) {
  let p = await P(page);
  if (p.phase === 'ready') { await page.click('#pPlay'); p = await P(page); }
  if (p.phase === 'countin') { await page.clock.fastForward(countIn(p.bpm)); p = await P(page); }
  expect(p.phase).toBe('play');
  const s = p.step;
  await page.clock.fastForward(s.sec * 1000 + 300);
  p = await P(page);
  expect(p.phase).toBe('rest');
  return p;
}

test.describe('baseline test', () => {
  test('guided ladder per rudiment stores a NEW baseline; the October values are not used', async ({ page }) => {
    await page.clock.install({ time: new Date('2026-12-10T10:00:00') });
    await seed(page, legacy());
    await open(page);
    const before = await snapshot(page);
    await expect(page.locator('#tStartT')).toHaveText('התחל מבחן בסיס');
    await page.click('#tStart');
    await expect(page).toHaveURL(/#baseline$/);
    await expect(page.locator('#bName')).toHaveText('סינגל סטרוק');
    await expect(page.locator('#bBpm')).toHaveText('60');                 // starts low, not at the October max
    await expect(page.locator('#bCrit li')).toHaveCount(5);

    await page.click('#bPlay');
    expect((await B(page)).phase).toBe('rung');
    await page.clock.fastForward(countIn(60) + 8 * 4000);                 // 8 bars at 60
    await expect(page.locator('#bLine')).toContainText('✓');
    await page.click('[data-bans="clean"]');                               // 60 → 70
    await page.click('[data-bans="clean"]');                               // 70 → 80
    await page.click('[data-bans="hard"]');                                // 80 → 85, steps of 5 from now on
    await expect(page.locator('#bBpm')).toHaveText('85');
    await expect(page.locator('#bClean')).toContainText('+5');
    await page.click('[data-bans="stop"]');                                // back to the last clean tempo
    await expect(page.locator('#bConfirm')).toBeVisible();
    await expect(page.locator('#bBpm')).toHaveText('80');
    await page.click('#bKeep');

    await expect(page.locator('#bName')).toHaveText('דאבל סטרוק');
    await page.click('#bSkip');
    await expect(page.locator('#bName')).toHaveText('פרדידל');
    await page.click('[data-bans="clean"]');                               // 60 → 70
    await page.click('[data-bans="stop"]');                                // confirm 60
    await page.click('#bLower');                                           // not clean twice → 55
    await expect(page.locator('#bBpm')).toHaveText('55');
    await page.click('#bKeep');
    await page.click('#bSkip');
    await page.click('#bSkip');
    await expect(page.locator('#bDone')).toBeVisible();
    await expect(page.locator('#bTable tbody tr')).toHaveCount(2);

    const b = await rt(page, () => window.RT.studio.list('b').map((x) => [x.rud, x.bpm, x.src]));
    expect(b).toEqual([['single', 80, 'test'], ['para', 55, 'test']]);
    expect(await rt(page, () => window.RT.studio.cleanMax('single').bpm)).toBe(80);
    expect(await snapshot(page)).toEqual(before);                          // legacy data untouched

    await page.click('#bBack');
    await expect(page).toHaveURL(/#today$/);
    await expect(page.locator('#tStartT')).toHaveText('התחל אימון');
  });

  test('keyboard in the baseline test: Space plays, arrows change the tempo', async ({ page }) => {
    await page.clock.install({ time: new Date('2026-12-10T10:00:00') });
    await seed(page, {});
    await open(page);
    await page.click('#tStart');
    await expect(page).toHaveURL(/#baseline$/);                          // the route switches on hashchange
    await expect(page.locator('#screen-baseline')).toBeVisible();
    await page.keyboard.press('Space');
    expect((await B(page)).playing).toBe(true);
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('Shift+ArrowUp');
    await expect(page.locator('#bBpm')).toHaveText('66');
    await page.keyboard.press('Space');
    expect((await B(page)).playing).toBe(false);
  });
});

test.describe('30-minute session', () => {
  test.beforeEach(async ({ page }) => {
    await page.clock.install({ time: new Date('2026-12-10T10:00:00') });
    await seed(page, { ...legacy(), ...studio({ b: BASES }) });
  });

  test('hybrid session: blocks save on end, runs rate → auto raise + undo, skip moves time, broke drops 5, pain stops; legacy deep-equal', async ({ page }) => {
    await open(page);
    const before = await snapshot(page);
    await page.click('#tStart');
    await expect(page).toHaveURL(/#practice$/);
    await expect(page.locator('.bnav')).toBeHidden();
    await expect(page.locator('#pBlock')).toHaveText('חימום');
    await expect(page.locator('#pBpm')).toHaveText('45');
    await expect(page.locator('#pSkip')).toBeVisible();

    // 1 warm-up (4 min): saved as completed the moment it ends, before any rating; no tempo advice
    await playStep(page);
    expect(await rt(page, () => window.RT.studio.list('a').map((x) => [x.key, x.manual || false]))).toEqual([['warmup', false]]);
    await page.click('#pRest [data-rate="clean"]');
    await expect(page.locator('#pAuto')).toBeHidden();
    await expect(page.locator('#pAsk')).toBeHidden();
    await page.click('#pNext');

    // 2 technique: left unrated, the rest runs out and the next block starts by itself
    await playStep(page);
    await page.clock.fastForward(16000);
    let p = await P(page);
    expect(p.i).toBe(2);
    expect(p.phase).toBe('countin');

    // 3 weak-hand block at 50: 16-bar runs. Run 1 clean → stay; run 2 clean → auto raise 50 → 54 (≤ clean max 70)
    await expect(page.locator('#pName')).toHaveText('סינגל מיד חלשה');
    await page.clock.fastForward(countIn(50));
    await page.clock.fastForward(16 * 4800 + 300);
    p = await P(page);
    expect(p).toMatchObject({ phase: 'rest', restKind: 'run' });
    await page.click('#pRest [data-rate="clean"]');
    await expect(page.locator('#pSuggT')).toContainText('עוד ריצה נקייה אחת');
    await page.click('#pNext');
    await page.clock.fastForward(countIn(50));
    await page.clock.fastForward(16 * 4800 + 300);
    await page.click('#pRest [data-rate="clean"]');
    await expect(page.locator('#pAuto')).toBeVisible();
    await expect(page.locator('#pAutoTag')).toHaveText('עלה לבד');
    await expect(page.locator('#pAutoT')).toHaveText('הטמפו עלה מ־50 ל־54');
    await expect(page.locator('#pAutoChecks li')).toHaveCount(4);
    await expect(page.locator('#pBpm')).toHaveText('54');
    await expect(page.locator('#pRuns li')).toHaveCount(2);
    // one tap undo: a new record sends it back, the change stays
    await page.click('#pUndo');
    await expect(page.locator('#pBpm')).toHaveText('50');
    await expect(page.locator('#pAuto')).toBeHidden();

    // skip the rest of the block: no tempo effect, time moves to the next rudiment block (double)
    const left = await rt(page, () => { const P = window.__rt.P(); return Math.round(P.step.sec - P.elapsed / 1000); });
    await page.click('#pSkip');
    p = await P(page);
    expect(p).toMatchObject({ i: 3, phase: 'ready' });
    expect(p.step.key).toBe('rudiment:double');
    expect(p.step.sec).toBe(240 + left);

    // 4 double at 60: broke → drops 5 by itself (brown only on the rating, emerald strip says "ירד לבד")
    await page.click('#pPlay');
    await page.clock.fastForward(countIn(60));
    await page.clock.fastForward(16 * 4000 + 300);
    await page.click('#pRest [data-rate="broke"]');
    await expect(page.locator('#pAutoTag')).toHaveText('ירד לבד');
    await expect(page.locator('#pAutoT')).toHaveText('הטמפו ירד מ־60 ל־55');
    await page.click('#pSkip');      // the rated run stays; the rest of the block is skipped
    // 5 para: skipped from "ready"; its time goes to flam (the next rudiment block), never into the cool-down
    const paraSec = (await P(page)).step.sec;
    expect(paraSec).toBeGreaterThan(180);                                 // double's leftover moved here
    await page.click('#pSkip');
    p = await P(page);
    expect(p.step.key).toBe('rudiment:flam');
    expect(p.step.sec).toBe(180 + paraSec);
    // 6 flam: pain stops the session for today
    await page.click('#pPlay');
    await page.clock.fastForward(countIn(50));
    await page.clock.fastForward(16 * 4800 + 300);
    await page.click('#pWhy [data-why="pain"]');
    await page.click('#pRest [data-rate="ok"]');
    await expect(page.locator('#pSuggT')).toContainText('כאב');
    await expect(page.locator('#pNextT')).toHaveText('סיום להיום');
    await page.clock.fastForward(60000);
    expect((await P(page)).phase).toBe('rest');                           // held until Paul answers
    await page.click('#pNext');
    await expect(page.locator('#pDone')).toBeVisible();
    await expect(page.locator('#pName')).toHaveText('עצרנו להיום');

    const s = await rt(page, () => {
      const S = window.RT.studio;
      return { w: S.list('w').map((x) => [x.done, x.stopped, x.skipped]),
        t: S.list('t').map((x) => [x.rud, x.from, x.to, x.kind, x.auto, x.reason]),
        u: S.list('u').map((x) => [x.rud, x.revertsTo]),
        r: S.list('r').map((x) => [x.rud, x.bpm, x.rating, x.clean, x.bars]),
        y: S.list('y').map((x) => [x.key, x.movedTo]),
        a: S.list('a').map((x) => x.key),
        weak: S.workTempo('weak'), double: S.workTempo('double'), flam: S.workTempo('flam') };
    });
    expect(s.w).toEqual([[false, 'pain', 3]]);
    expect(s.t).toEqual([['weak', 50, 54, 'raise', true, 'clean-twice'], ['double', 60, 55, 'down', true, 'broke']]);
    expect(s.u).toEqual([['weak', 50]]);
    expect(s.r).toEqual([['weak', 50, 'clean', true, 16], ['weak', 50, 'clean', true, 16], ['double', 60, 'broke', false, 16], ['flam', 50, 'ok', false, 16]]);
    expect(s.y).toEqual([['rudiment:weak', 'rudiment:double'], ['rudiment:double', 'rudiment:para'], ['rudiment:para', 'rudiment:flam']]);
    expect(s.a).toEqual(['warmup', 'technique', 'rudiment:flam']);
    expect([s.weak, s.double, s.flam]).toEqual([50, 55, 50]);                // undo kept 50; broke dropped 60 → 55
    expect(await snapshot(page)).toEqual(before);                         // legacy records deep-equal
  });

  test('keyboard: Space starts, arrows change tempo (Shift = 5), 1/2/3 rate, Enter continues, Esc asks before leaving', async ({ page }) => {
    await open(page);
    await page.click('#tStart');
    await expect(page).toHaveURL(/#practice$/);                          // the route switches on hashchange
    await expect(page.locator('#screen-practice')).toBeVisible();
    await page.keyboard.press('Space');
    expect((await P(page)).phase).toBe('countin');
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('Shift+ArrowUp');
    await page.keyboard.press('ArrowDown');
    await expect(page.locator('#pBpm')).toHaveText('50');
    await page.clock.fastForward(countIn(50));
    await page.clock.fastForward(301000);
    expect((await P(page)).phase).toBe('rest');
    await page.keyboard.press('2');
    expect((await P(page)).rec.rating).toBe('ok');
    await page.keyboard.press('1');
    expect((await P(page)).rec.rating).toBe('clean');
    await page.keyboard.press('Enter');
    expect((await P(page)).i).toBe(1);
    await page.keyboard.press('Escape');
    await expect(page.locator('#modal')).toBeVisible();
    await page.locator('#modal').getByRole('button', { name: 'יציאה', exact: true }).click();
    await expect(page).toHaveURL(/#today$/);
    const w = await rt(page, () => window.RT.studio.list('w'));
    expect(w).toHaveLength(1);
    expect(w[0].done).toBe(false);                                        // an unfinished session does not count
    expect(await rt(page, () => window.RT.studio.weekCount())).toBe(0);
  });
});
