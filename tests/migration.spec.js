const { test, expect } = require('@playwright/test');
const fs = require('fs');
const { DATA_FILE, K, seed, open, rt } = require('./helpers');

test.describe('v1 migration and import', () => {
  test('migrates existing v1 localStorage on first load and keeps a backup', async ({ page }) => {
    await seed(page, {
      [K]: { __v: 2, entries: { flamL: [{ date: '2026-10-16T13:31:32.534Z', clean: 120, hard: 135, broke: [], notes: '' }] },
        custom: { para: [{ id: 'c_x1', name: 'פרדידל שלי', stick: 'RLRR' }] } },
      [K + '-plan']: { days: { '2026-10-16': 1 }, steps: {}, kit: {}, sessions: {}, routine: { 2: { bpm: 110 }, 3: { link: 'dr_tap' } } },
      [K + '-ui']: { cat: 'rud', open: {}, tab: {} },
    });
    await open(page);
    await expect(page.locator('#toast')).toContainText('הנתונים מגרסה 1 הועברו');

    const st = await rt(page, () => window.__rt.state());
    expect(st.entries.flamL[0].clean).toBe(120);
    expect(st.custom.para[0].name).toBe('פרדידל שלי');

    const plan = await rt(page, () => window.__rt.plan());
    expect(plan.routine2).toHaveLength(5);
    expect(plan.routine2[2].bpm).toBe(110);          // v1 per-step override kept
    expect(plan.routine2[3].link).toBe('dr_tap');
    expect(plan.routine2[0].bpm).toBe(120);          // defaults for the rest
    expect(plan.days['2026-10-16']).toBe(1);

    const ls = await rt(page, () => ({ backup: localStorage.getItem('rimon-rudiments-v1-v1backup'), meta: JSON.parse(localStorage.getItem('rimon-rudiments-v1-v2meta')) }));
    expect(ls.meta.migrated).toBe(true);
    expect(ls.meta.fromV1).toBe(true);
    const backup = JSON.parse(ls.backup);
    expect(JSON.parse(backup['rimon-rudiments-v1']).entries.flamL[0].clean).toBe(120);

    // the rudiments screen shows the migrated measurement as history, not as a new baseline
    await page.goto(page.url().replace(/#.*$/, '#rudiments'));
    await expect(page.locator('.rrow[data-rud="flam"] small')).toContainText('היסטוריה');
    await expect(page.locator('.rrow[data-rud="flam"] small')).toContainText('120');

    // second load: no migration toast again
    await page.reload();
    await page.waitForFunction(() => !!window.__rt);
    await page.waitForTimeout(300);
    await expect(page.locator('#toast')).not.toContainText('הועברו');
  });

  test('upgrades the oldest flat v1 format (subId → entries)', async ({ page }) => {
    await seed(page, { [K]: { drag: [{ date: '2026-10-10T10:00:00.000Z', clean: 85, hard: 95, broke: [], notes: '' }] } });
    await open(page);
    const st = await rt(page, () => window.__rt.state());
    expect(st.__v).toBe(2);
    expect(st.entries.drag[0].clean).toBe(85);
    const pre = await rt(page, () => localStorage.getItem('rimon-rudiments-v1-premigration'));
    expect(JSON.parse(pre).drag[0].clean).toBe(85);
  });

  test('imports Paul\'s v1 export file – every record arrives, and the October values stay history, not baseline', async ({ page }) => {
    await open(page, 'settings');
    await page.setInputFiles('#importFile', DATA_FILE);
    await expect(page.locator('#modal')).toBeVisible();
    await expect(page.locator('#modalBody')).toContainText('13');
    await page.locator('#modal').getByRole('button', { name: 'ייבוא', exact: true }).click();
    await expect(page.locator('#toast')).toContainText('מוזגו');

    const st = await rt(page, () => window.__rt.state());
    const n = Object.values(st.entries).reduce((a, x) => a + x.length, 0);
    expect(n).toBe(13);
    expect(st.entries.double8[0].clean).toBe(165);
    expect(st.entries.drag[0].clean).toBe(90);
    expect(st.entries.singleL[1].clean).toBe(120);
    const plan = await rt(page, () => window.__rt.plan());
    expect(plan.days['2026-10-16']).toBe(1);
    // no baseline is created from the old values
    expect(await rt(page, () => window.RT.studio.list('b').length)).toBe(0);
    await page.goto(page.url().replace(/#.*$/, '#rudiments'));
    await page.click('.rrow[data-rud="double"]');
    await expect(page.locator('#rDetail .hist')).toContainText('165');
    await expect(page.locator('#rDetail .kv dd').first()).toHaveText('—');
    await page.goto(page.url().replace(/#.*$/, '#today'));
    await expect(page.locator('#tStartT')).toContainText('מבחן בסיס');
  });

  test('merge import does not duplicate entries', async ({ page }) => {
    const text = fs.readFileSync(DATA_FILE, 'utf8');
    await seed(page, { [K]: JSON.parse(text).data });
    await open(page, 'settings');
    await page.setInputFiles('#importFile', DATA_FILE);
    await page.locator('#modal').getByRole('button', { name: 'ייבוא', exact: true }).click();
    await expect(page.locator('#toast')).toContainText('מוזגו');
    const st = await rt(page, () => window.__rt.state());
    expect(Object.values(st.entries).reduce((a, x) => a + x.length, 0)).toBe(13);
  });

  test('rejects an invalid file', async ({ page }) => {
    await open(page, 'settings');
    await page.setInputFiles('#importFile', { name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{"hello":1}') });
    await expect(page.locator('#toast')).toContainText('אינו קובץ נתונים תקין');
  });

});
