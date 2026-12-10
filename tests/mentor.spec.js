// GET /api/mentor: the real Pages Function over an in-memory D1 (node:sqlite) seeded with two accounts.
const crypto = require('crypto');
const path = require('path');
const { pathToFileURL } = require('url');
const { test, expect } = require('@playwright/test');
const { createD1 } = require('./d1-fake');
const { PAUL, FRIEND, fixtures, seedSqlite } = require('./mentor-fixtures');
const { K, seed, open, rt } = require('./helpers');

const MENTOR_URL = pathToFileURL(path.resolve(__dirname, '..', 'functions', 'api', 'mentor.js')).href;
const LIB_URL = pathToFileURL(path.resolve(__dirname, '..', 'lib', 'server', 'mentor.js')).href;
const API = 'https://mentor.test/api/mentor';
const TOKEN = 'test-token-' + crypto.randomBytes(8).toString('hex');   // throwaway, tests only
const HASH = crypto.createHash('sha256').update(TOKEN).digest('hex');

let fn, lib;
test.beforeAll(async () => { fn = await import(MENTOR_URL); lib = await import(LIB_URL); });

function makeEnv(over = {}, opts = {}) {
  const fx = fixtures();
  const DB = createD1(opts.migrations ? { until: opts.migrations } : undefined);
  if (!opts.migrations) seedSqlite(DB.raw, fx);
  return { fx, env: { DB, MENTOR_TOKEN_SHA256: HASH, MENTOR_USER_ID: PAUL, ...over } };
}
function call(env, { method = 'GET', query = '', token = TOKEN, auth } = {}) {
  const headers = {};
  if (auth !== undefined) headers.Authorization = auth;
  else if (token != null) headers.Authorization = 'Bearer ' + token;
  return fn.onRequest({ env, request: new Request(API + query, { method, headers }) });
}
async function body(res) { return JSON.parse(await res.text()); }
function noCors(res) {
  for (const h of ['access-control-allow-origin', 'access-control-allow-methods', 'access-control-allow-headers']) expect(res.headers.get(h)).toBeNull();
}
function commonHeaders(res) {
  expect(res.headers.get('content-type')).toBe('application/json; charset=utf-8');
  expect(res.headers.get('cache-control')).toBe('no-store');
  noCors(res);
}

test.describe('/api/mentor: method, config, auth', () => {
  test('405 with Allow: GET for every other method, before config and auth', async () => {
    const { env } = makeEnv();
    for (const method of ['POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS', 'HEAD']) {
      for (const e of [env, {}]) {
        const res = await call(e, { method });
        expect(res.status, method).toBe(405);
        expect(res.headers.get('allow')).toBe('GET');
        commonHeaders(res);
      }
    }
  });

  test('503 not configured when either env var is missing or malformed, even with no token', async () => {
    const cases = [
      { MENTOR_TOKEN_SHA256: undefined },
      { MENTOR_USER_ID: undefined },
      { MENTOR_USER_ID: '  ' },
      { MENTOR_TOKEN_SHA256: 'not-hex' },
      { MENTOR_TOKEN_SHA256: HASH.slice(1) },
      { DB: undefined },
    ];
    for (const over of cases) {
      const { env } = makeEnv(over);
      for (const token of [TOKEN, null]) {
        const res = await call(env, { token });
        expect(res.status, JSON.stringify(over)).toBe(503);
        expect(await body(res)).toEqual({ error: 'not configured' });
        commonHeaders(res);
      }
    }
  });

  test('401 with WWW-Authenticate for a missing or wrong token; no data in the body', async () => {
    const { env } = makeEnv();
    const auths = [undefined, '', 'Bearer', 'Bearer ', 'Basic ' + TOKEN, 'Bearer wrong-token', 'Bearer ' + TOKEN + 'x', 'Bearer ' + HASH, TOKEN];
    for (const auth of auths) {
      const res = auth === undefined ? await call(env, { token: null }) : await call(env, { auth });
      expect(res.status, String(auth)).toBe(401);
      expect(res.headers.get('www-authenticate')).toBe('Bearer');
      expect(await body(res)).toEqual({ error: 'unauthorized' });
      commonHeaders(res);
    }
    // bad query is not even looked at before auth
    expect((await call(env, { token: 'nope', query: '?days=abc' })).status).toBe(401);
    // upper-case hash in env and "bearer" in any case are accepted
    const { env: env2 } = makeEnv({ MENTOR_TOKEN_SHA256: HASH.toUpperCase() });
    expect((await call(env2, { auth: 'bearer ' + TOKEN })).status).toBe(200);
  });

  test('timingSafeEqual and sha256Hex', async () => {
    expect(await fn.sha256Hex(TOKEN)).toBe(HASH);
    const { timingSafeEqual: eq } = fn;
    expect(eq(HASH, HASH)).toBe(true);
    expect(eq(HASH, 'x' + HASH.slice(1))).toBe(false);        // differs in the first char
    expect(eq(HASH, HASH.slice(0, -1) + 'x')).toBe(false);    // differs in the last char
    expect(eq(HASH, HASH.slice(0, -1))).toBe(false);          // shorter
    expect(eq(HASH, HASH + '0')).toBe(false);                 // longer
    expect(eq('', '')).toBe(true);
    expect(eq('', HASH)).toBe(false);
    // no early exit: the loop body has no return/break, and the length difference is folded into the result
    const src = fn.timingSafeEqual.toString();
    expect(src).not.toMatch(/return\s+false/);
    expect(src).not.toMatch(/break/);
    expect(src).toMatch(/Math\.max\(a\.length, b\.length\)/);
  });
});

test.describe('/api/mentor: data', () => {
  test('200: shape, headers, only the configured account, never an email', async () => {
    const { env } = makeEnv();
    const res = await call(env);
    expect(res.status).toBe(200);
    commonHeaders(res);
    const text = await res.text();
    const j = JSON.parse(text);
    expect(Object.keys(j)).toEqual(['schemaVersion', 'generatedAt', 'timeZone', 'account', 'window', 'plan', 'weeklyGoal',
      'baselineTests', 'rudiments', 'tempoHistory', 'recentSessions', 'practiceDays', 'adaptive']);
    expect(j.schemaVersion).toBe(1);
    expect(j.timeZone).toBe('Asia/Jerusalem');
    expect(j.account.name).toBe('Paul (fixture)');
    expect(j.account).not.toHaveProperty('email');
    // nothing from the other account, the unclaimed legacy table, tombstones or emails
    for (const leak of ['@', 'example.test', 'Friend', 'FRIEND', FRIEND, PAUL, 'LEGACY-TABLE', 's_friend', '"wf']) {
      expect(text, leak).not.toContain(leak);
    }
    const bpms = [];
    JSON.parse(text, (k, v) => { if (['bpm', 'from', 'to', 'hard'].includes(k) && typeof v === 'number') bpms.push(v); return v; });
    for (const b of [222, 223, 333]) expect(bpms).not.toContain(b);
    expect(j.account.recordCounts).toEqual({ baselines: 4, blockResults: 7, tempoChanges: 2, workouts: 3,
      runs: 2, handMax: 2, undos: 1, skips: 1, blockCompletions: 2, stageRecords: 0,
      legacyEntries: 4, legacySessions: 1, legacyPracticeDays: 2 });
    // the friend's own view is the friend's data only (same DB, other MENTOR_USER_ID)
    const other = JSON.parse(await (await call({ ...env, MENTOR_USER_ID: FRIEND })).text());
    expect(other.baselineTests).toEqual({ single: [expect.objectContaining({ bpm: 222 })] });
    expect(JSON.stringify(other)).not.toContain('Paul');
  });

  test('plan position, weekly goal, clean max and next tempo follow the app rules', async () => {
    const { env } = makeEnv();
    const j = await body(await call(env));
    expect(j.plan).toMatchObject({ started: true, planMonth: 2, stage: { n: 1, name: 'בסיס' }, completedWorkouts: 3 });
    // 2 completed workouts since the plan start -> rotation day 3 (flams), stage 1 core: flam + drag
    expect(j.plan.rotationDay).toMatchObject({ day: 3, coreRudiments: ['flam', 'drag'] });
    expect(j.weeklyGoal.daysTarget).toBe(5);
    expect(j.weeklyGoal.days).toHaveLength(7);
    expect(j.weeklyGoal.daysPracticedThisWeek).toBe(j.weeklyGoal.days.filter((d) => d.practiced).length);
    const goalDays = j.practiceDays.filter((d) => d.countsTowardWeeklyGoal && d.date >= j.weeklyGoal.weekStart && d.date <= j.weeklyGoal.weekEnd).map((d) => d.date);
    expect(j.weeklyGoal.days.filter((d) => d.practiced).map((d) => d.date)).toEqual(goalDays);

    expect(Object.keys(j.baselineTests).sort()).toEqual(['double', 'flam', 'para', 'single']);
    expect(j.baselineTests.single[0]).toMatchObject({ bpm: 90, subdivision: 'שש-עשריות' });
    expect(j.baselineTests.flam[0]).toMatchObject({ bpm: 80, subdivision: 'שמיניות' });

    const R = j.rudiments;
    expect(Object.keys(R).sort()).toEqual(['double', 'drag', 'flam', 'para', 'single']);
    expect(R.single.latestCleanMax).toMatchObject({ bpm: 90, source: 'baseline' });
    expect(R.single.nextSuggestedTempo).toEqual({ bpm: 74, basis: 'approved-change' });
    expect(R.single.lastSuggestion).toMatchObject({ kind: 'raise', from: 74, to: 78, approved: false });
    expect(R.single.legacyLatestClean).toMatchObject({ bpm: 120, legacySub: 'single8' });
    expect(R.double.nextSuggestedTempo).toEqual({ bpm: 50, basis: 'undo' });   // auto 50 → 54, then undone
    expect(R.double.lastSuggestion).toMatchObject({ kind: 'down', from: 50, to: 45 });
    expect(R.para.lastSuggestion).toMatchObject({ kind: 'stay' });
    expect(R.flam).toMatchObject({ inTodaysSession: true, lastSuggestion: null, nextSuggestedTempo: { bpm: 60, basis: 'clean-max' } });
    expect(R.drag).toMatchObject({ latestCleanMax: null, nextSuggestedTempo: { bpm: 50, basis: 'parent', parent: 'flam' } });
  });

  test('history and sessions: new and legacy records mapped to one shape, marked by source/kind', async () => {
    const { env } = makeEnv();
    const j = await body(await call(env));
    const H = j.tempoHistory;
    expect(Object.keys(H).sort()).toEqual(['double', 'flam', 'legacy:dyn80', 'para', 'single']);
    const kinds = (arr) => arr.map((x) => `${x.source}/${x.kind}/${x.bpm}`);
    expect(kinds(H.single)).toEqual(['legacy/legacy-clean/120', 'studio/baseline/90', 'studio/block/70', 'studio/block/85',
      'studio/tempo-change/74', 'studio/block/74']);
    for (const arr of Object.values(H)) {
      for (const x of arr) {
        expect(Object.keys(x)).toEqual(expect.arrayContaining(['date', 'day', 'bpm', 'subdivision', 'rating', 'reasons', 'source', 'kind']));
        expect(['studio', 'legacy']).toContain(x.source);
      }
    }
    expect(H.single[0]).toMatchObject({ legacySub: 'single8', hard: 130, brokeAt: ['יד שמאל'], subdivision: null });
    expect(H.single[3]).toMatchObject({ block: 'ladder', ladder: { base: 70, top: 85 }, cleanTwice: false });
    expect(H.single[4]).toMatchObject({ change: 'raise', from: 70 });
    expect(H.double[1]).toMatchObject({ rating: 'broke', reasons: ['weak', 'stops'], reasonNames: ['יד חלשה', 'עצירות'] });
    expect(H.flam.map((x) => x.kind)).toEqual(['baseline', 'legacy-work']);
    expect(H.flam[1]).toMatchObject({ source: 'legacy', rating: 'ok', bpm: 80, subdivision: 'שמיניות', legacySub: 'flamL' });
    expect(H['legacy:dyn80'][0]).toMatchObject({ source: 'legacy', bpm: 80, subdivision: 'רבעים' });

    const S = j.recentSessions;
    expect(S.map((s) => `${s.source}:${s.id}`)).toEqual(['studio:w_3', 'studio:w_2', 'legacy:s_legacy1', 'studio:w_1']);
    expect(S[0]).toMatchObject({ workoutRecord: false, done: false });
    expect(S[0].blocks.map((b) => b.rating)).toEqual(['clean', null]);
    expect(S[1].blocks).toEqual([
      expect.objectContaining({ rudiment: 'double', bpm: 50, rating: 'broke', reasons: ['weak', 'stops'] }),
      expect.objectContaining({ rudiment: 'single', bpm: 74, rating: 'clean', reasons: [] }),
    ]);
    expect(S[2]).toMatchObject({ minutes: 25, kind: 'routine', notes: 'fixture' });
    expect(S[3]).toMatchObject({ done: true, minutes: 31, rotationDay: 1 });
    expect(S[3].blocks.find((b) => b.rudiment === 'para')).toMatchObject({ rating: 'ok', reasons: ['tension'], reasonNames: ['מתח'] });

    const P = j.practiceDays;
    expect(P.map((d) => d.sources.join('+'))).toEqual(['studio-workout', 'legacy-day+legacy-session', 'studio-workout', 'legacy-day']);
    expect(P.every((d, i) => i === 0 || P[i - 1].date < d.date)).toBe(true);
  });

  test('since / days select the window; baselines, clean max and next tempo stay all-time', async () => {
    const { env } = makeEnv();
    const def = await body(await call(env));
    expect(def.window.days).toBe(90);
    expect(def.window.until).toBe(lib.dayKey(Date.now()));
    const year = await body(await call(env, { query: '?days=365' }));
    expect(year.window.days).toBe(365);
    expect(year.recentSessions.map((s) => s.id)).toContain('w_old');
    expect(year.tempoHistory.single.map((x) => x.legacySub).filter(Boolean)).toEqual(['single16', 'single8']);
    const week = await body(await call(env, { query: '?days=7' }));
    expect(week.recentSessions.map((s) => s.id)).toEqual(['w_3', 'w_2']);
    expect(Object.keys(week.tempoHistory).sort()).toEqual(['double', 'para', 'single']);   // the flam block is unrated
    expect(week.rudiments).toEqual(def.rudiments);
    expect(week.baselineTests).toEqual(def.baselineTests);
    const since = def.window.since;
    const s = await body(await call(env, { query: '?since=' + since }));
    expect(s.window).toEqual(def.window);
    const today = await body(await call(env, { query: '?since=' + def.window.until }));
    expect(today.window.days).toBe(1);
  });

  test('400 on invalid since / days', async () => {
    const { env } = makeEnv();
    const until = lib.dayKey(Date.now());
    const future = new Date(Date.now() + 3 * 864e5).toISOString().slice(0, 10);
    const bad = ['?days=0', '?days=366', '?days=-1', '?days=abc', '?days=1.5', '?days=', '?days=1e2', '?since=2026-13-01',
      '?since=2026-02-30', '?since=abc', '?since=', '?since=2026-1-01', '?since=' + future, '?since=2000-01-01',
      '?since=' + until + '&days=5', '?days=5&days=6', '?since=' + until + '&since=' + until];
    for (const q of bad) {
      const res = await call(env, { query: q });
      expect(res.status, q).toBe(400);
      const j = await body(res);
      expect(j.error).toBe('bad request');
      expect(typeof j.detail).toBe('string');
      commonHeaders(res);
    }
  });

  test('zero writes: every statement is a SELECT and the database is unchanged', async () => {
    const { env } = makeEnv();
    const seen = [];
    const real = env.DB;
    const guarded = {
      prepare(sql) {
        seen.push(sql);
        if (!/^\s*SELECT\b/i.test(sql) || /\b(INSERT|UPDATE|DELETE|REPLACE|CREATE|DROP|ALTER|PRAGMA)\b/i.test(sql)) {
          throw new Error('write attempted: ' + sql);
        }
        return real.prepare(sql);
      },
      batch() { throw new Error('batch attempted'); },
      exec() { throw new Error('exec attempted'); },
    };
    const dump = () => ['users', 'user_records', 'records'].map((t) => real.raw.prepare(`SELECT * FROM ${t} ORDER BY rowid`).all());
    const before = JSON.stringify(dump());
    const changesBefore = real.raw.prepare('SELECT total_changes() AS n').get().n;
    for (const query of ['', '?days=365', '?since=' + lib.dayKey(Date.now())]) {
      const res = await call({ ...env, DB: guarded }, { query });
      expect(res.status).toBe(200);
    }
    expect((await call({ ...env, DB: guarded, MENTOR_USER_ID: 'nobody' })).status).toBe(404);
    expect(seen.length).toBeGreaterThan(0);
    for (const sql of seen) expect(sql).toMatch(/^\s*SELECT\b/i);
    expect(real.raw.prepare('SELECT total_changes() AS n').get().n).toBe(changesBefore);
    expect(JSON.stringify(dump())).toBe(before);
  });

  test('404 for an unknown account, 503 when the account tables are missing', async () => {
    const { env } = makeEnv({ MENTOR_USER_ID: 'nobody' });
    const res = await call(env);
    expect(res.status).toBe(404);
    expect(await body(res)).toEqual({ error: 'unknown user' });
    const { env: old } = makeEnv({}, { migrations: '0001_init.sql' });
    const r2 = await call(old);
    expect(r2.status).toBe(503);
    expect(await body(r2)).toEqual({ error: 'not migrated' });
  });
});

test.describe('/api/mentor: adaptive plan', () => {
  test('an approved new record moves the working tempo only; clean max follows two clean runs at that tempo', async () => {
    const { env } = makeEnv();
    const ins = env.DB.raw.prepare('INSERT INTO user_records (user_sub, kind, id, data, deleted, updated_at, seq) VALUES (?, ?, ?, ?, 0, ?, ?)');
    const t0 = Date.now() - 36e5, at = (m) => new Date(t0 + m * 60000).toISOString();
    let seq = 1000;
    const put = (kind, id, data) => ins.run(PAUL, kind, id, JSON.stringify(data), Date.now(), seq++);
    put('t', 'para|rec', { rud: 'para', subdiv: 'שש-עשריות', from: 85, to: 87, date: at(0), kind: 'raise', auto: false, approved: true, record: true, reason: 'record' });
    let R = (await body(await call(env))).rudiments;
    expect(R.para.latestCleanMax).toMatchObject({ bpm: 85, source: 'baseline' });
    expect(R.para.nextSuggestedTempo).toEqual({ bpm: 87, basis: 'approved-change' });
    const runAt = (m, rating, why = []) => put('r', 'r_para' + m, { rud: 'para', block: 'rudiment', session: 's', bpm: 87, subdiv: 'שש-עשריות', bars: 16, rating, clean: rating === 'clean' && !why.length, why, date: at(m) });
    runAt(1, 'clean'); runAt(2, 'clean', ['tension']);
    R = (await body(await call(env))).rudiments;
    expect(R.para.latestCleanMax.bpm).toBe(85);
    runAt(3, 'clean'); runAt(4, 'clean');
    R = (await body(await call(env))).rudiments;
    expect(R.para.latestCleanMax).toMatchObject({ bpm: 87, source: 'clean-runs' });
  });
  test('exposes the adaptive session, streaks, hand max, auto changes + undos, skips, block completions, stage criteria', async () => {
    const { env } = makeEnv();
    const j = await body(await call(env));
    const A = j.adaptive;
    expect(A.mode).toBe('hybrid');
    const s = A.todaysSession;
    expect(s.minutes).toBe(30);
    expect(s.blocks.reduce((a, b) => a + b.minutes, 0)).toBe(30);
    expect(s.blocks[0]).toMatchObject({ key: 'warmup', minutes: 4, bpm: 45 });
    expect(s.blocks[1]).toMatchObject({ key: 'technique', minutes: 3 });
    expect(s.blocks[s.blocks.length - 1]).toMatchObject({ key: 'cooldown', minutes: 3 });
    for (const b of s.blocks) expect(typeof b.why).toBe('string');
    expect(s.blocks.filter((b) => b.kind === 'rudiment').every((b) => b.minutes >= 3 && b.why.length > 0)).toBe(true);
    expect(A.tempoChanges.find((c) => c.auto)).toMatchObject({ rudiment: 'double', from: 50, to: 54, auto: true, reason: 'clean-twice', undone: true });
    expect(A.tempoChanges.find((c) => !c.auto)).toMatchObject({ rudiment: 'single', approved: true, undone: false });
    expect(A.undos).toEqual([expect.objectContaining({ rudiment: 'double', revertsTo: 50 })]);
    expect(A.cleanRunStreaks.double).toEqual({ runs: 0, bpm: null });         // the undo started a new count
    expect(A.runs).toHaveLength(2);
    expect(A.handMax).toMatchObject({ R: { bpm: 92 }, L: { bpm: 84 }, gap: 8, gapSource: 'hands' });
    expect(A.skips).toEqual([expect.objectContaining({ key: 'technique', remainingSec: 120, movedTo: 'rudiment:double' })]);
    expect(A.blockCompletions.map((x) => [x.key, x.manual])).toEqual([['warmup', false], ['cooldown', true]]);
    expect(A.stageAdvance).toMatchObject({ stage: 1, allMet: false, suggestNow: false });
    expect(A.stageAdvance.criteria.rudiments.map((r) => r.rudiment)).toEqual(['single', 'double', 'para']);
    expect(A.stageAdvance.criteria.hands).toMatchObject({ gap: 8, max: 5, met: false });
    expect(A.stageAdvance.criteria.timeInStage).toMatchObject({ minDays: 21, met: true });
  });
});

test.describe('/api/mentor: same rules as the app', () => {
  test('clean max, next tempo, stage and rotation match RT.studio for the same records', async ({ page }) => {
    const { env, fx } = makeEnv();
    const j = await body(await call(env));
    const studio = { __v: 1, b: {}, k: {}, t: {}, w: {}, r: {}, h: {}, u: {}, y: {}, a: {}, g: {} };
    for (const r of fx.userRecords) if (r.user_sub === PAUL && !r.deleted && studio[r.kind]) studio[r.kind][r.id] = r.data;
    await seed(page, { [K + '-studio']: studio });
    await open(page, 'today');
    const app = await rt(page, (ids) => {
      const S = window.RT.studio;
      const out = { stage: S.stage().n, month: S.planMonth(), rot: S.rotation().day, rud: {} };
      ids.forEach((id) => { const cm = S.cleanMax(id); out.rud[id] = { cm: cm ? cm.bpm : null, next: S.workTempo(id) }; });
      return out;
    }, Object.keys(j.rudiments));
    expect(j.plan.stage.n).toBe(app.stage);
    expect(j.plan.planMonth).toBe(app.month);
    expect(j.plan.rotationDay.day).toBe(app.rot);
    for (const [id, r] of Object.entries(j.rudiments)) {
      expect({ cm: r.latestCleanMax ? r.latestCleanMax.bpm : null, next: r.nextSuggestedTempo.bpm }, id).toEqual(app.rud[id]);
    }
  });
});
