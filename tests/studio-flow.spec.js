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

  test('block by block: ratings, reasons, approve a raise → the next session uses it; legacy records deep-equal', async ({ page }) => {
    await open(page);
    const before = await snapshot(page);
    await expect(page.locator('#tStartT')).toHaveText('התחל אימון');
    await page.click('#tStart');
    await expect(page).toHaveURL(/#practice$/);
    await expect(page.locator('.bnav')).toBeHidden();                     // full screen, no nav
    await expect(page.locator('#pBlock')).toHaveText('חימום');
    await expect(page.locator('#pBpm')).toHaveText('45');

    // 1 warm-up: a rating, but never a tempo suggestion outside the rudiments block
    await playStep(page);
    await expect(page.locator('#pRest')).toBeVisible();
    await page.click('#pRest [data-rate="clean"]');
    await expect(page.locator('#pSugg')).toBeHidden();
    await page.click('#pNext');

    // 2 technique: left unrated, the rest runs out and the next block starts by itself
    await playStep(page);
    await page.clock.fastForward(16000);
    let p = await P(page);
    expect(p.i).toBe(2);
    expect(p.phase).toBe('countin');

    // 3 rudiments, single at 70: two clean reps → suggest 74, the rest waits for the answer
    await expect(page.locator('#pName')).toContainText('סינגל סטרוק');
    await expect(page.locator('#pStick .sg')).not.toHaveCount(0);
    p = await playStep(page);
    expect(p.rec.reps).toBeGreaterThanOrEqual(2);
    await page.click('#pRest [data-rate="clean"]');
    await expect(page.locator('#pSuggT')).toHaveText('נקי פעמיים ברצף ← מציע להעלות ל־74');
    await expect(page.locator('#pApprove')).toBeVisible();
    await page.clock.fastForward(60000);
    expect((await P(page)).phase).toBe('rest');                           // held until Paul answers
    await page.click('#pApprove');
    await expect(page.locator('#pSuggT')).toContainText('אושר');
    await page.click('#pNext');

    // 4 rudiments, para at 65: clean with a reason chip → stay, never a raise
    p = await playStep(page);
    await page.click('#pWhy [data-why="tension"]');
    await page.click('#pRest [data-rate="clean"]');
    await expect(page.locator('#pSuggT')).toContainText('נשארים ב־65');
    await expect(page.locator('#pApprove')).toBeHidden();
    // switching to "נשבר" offers a lower tempo; Paul can dismiss it
    await page.click('#pRest [data-rate="broke"]');
    await expect(page.locator('#pSuggT')).toHaveText('נשבר ← מציע לרדת ל־60');
    await page.click('#pDismiss');
    await page.click('#pNext');

    // 5 tempo ladder: +5 every 90 s, the last minute drops 25 below the top
    p = await P(page);
    if (p.phase === 'countin') await page.clock.fastForward(countIn(p.bpm));
    expect((await P(page)).ladder).toMatchObject({ base: 70, top: 70 });
    await advance(page, 95000);
    expect((await P(page)).bpm).toBe(75);
    await page.click('#pHold');                                           // "not clean yet": stay on this rung
    await advance(page, 90000);
    expect((await P(page)).bpm).toBe(75);
    await advance(page, 90000);
    p = await P(page);
    expect(p.ladder.dropped).toBe(true);
    expect(p.bpm).toBe(50);                                               // top 75 − 25
    await advance(page, 26000);                                           // 301 s: the block ends
    p = await P(page);
    expect(p.phase).toBe('rest');
    expect(p.rec).toMatchObject({ block: 'ladder', bpm: 75, ladder: { base: 70, top: 75 } });
    await page.click('#pRest [data-rate="clean"]');
    await expect(page.locator('#pSugg')).toBeHidden();
    await page.click('#pNext');

    // 6 apply, 7 cool-down
    await playStep(page);
    await page.click('#pRest [data-rate="ok"]');
    await page.click('#pNext');
    await playStep(page);
    await expect(page.locator('#pNextT')).toHaveText('סיום האימון');
    await page.clock.fastForward(120000);
    expect((await P(page)).phase).toBe('rest');                           // the last rest waits
    await page.click('#pNext');
    await expect(page.locator('#pDone')).toBeVisible();
    await expect(page.locator('#pSum li')).toHaveCount(7);
    await expect(page.locator('#pLine')).toContainText('השבוע 1 מתוך 5');

    const s = await rt(page, () => {
      const S = window.RT.studio;
      return { w: S.list('w').map((x) => [x.done, x.rot, x.stage, x.blocks]), k: S.list('k').length,
        t: S.list('t').map((x) => [x.rud, x.from, x.to]), single: S.workTempo('single'), para: S.workTempo('para'),
        day: S.rotation().day, week: S.weekCount() };
    });
    expect(s.w).toEqual([[true, 1, 1, 7]]);
    expect(s.k).toBe(7);
    expect(s.t).toEqual([['single', 70, 74]]);
    expect(s.single).toBe(74);
    expect(s.para).toBe(65);                                              // dismissed: unchanged
    expect(s.day).toBe(2);
    expect(s.week).toBe(1);
    expect(await snapshot(page)).toEqual(before);                         // legacy records deep-equal

    // the approved tempo flows into the next day-1 session automatically
    await rt(page, () => { const S = window.RT.studio; for (let i = 0; i < 4; i++) S.put('w', 'x' + i, { date: '2026-12-10T1' + (i + 1) + ':00:00', done: true }); });
    expect(await rt(page, () => window.RT.studio.todaySession().blocks[2].parts.map((x) => [x.rud, x.bpm]))).toEqual([['single', 74], ['para', 65]]);
    await page.click('#pBack');
    await expect(page).toHaveURL(/#today$/);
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
