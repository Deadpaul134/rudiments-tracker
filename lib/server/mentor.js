// Read-only progress view for the mentor agent (GET /api/mentor). See docs/mentor-api.md.
// Only SELECT statements. Tempo rules come from js/tempo-core.js (the same code the app runs).

import PLAN from '../../js/plan.js';
import tempoCore from '../../js/tempo-core.js';

export const SCHEMA_VERSION = 1;
export const TIME_ZONE = 'Asia/Jerusalem';
export const DEFAULT_DAYS = 90;
export const MAX_DAYS = 365;

const core = tempoCore.make(PLAN);
const STUDIO_KINDS = ['b', 'k', 't', 'w', 'r', 'h', 'u', 'y', 'a', 'g'];
const READ_KINDS = [...STUDIO_KINDS, 'e', 's', 'd'];
const DAY_MS = 864e5;

const isObj = (o) => !!o && typeof o === 'object' && !Array.isArray(o);
const num = (v) => { const n = +v; return Number.isFinite(n) && n > 0 ? Math.round(n) : null; };

const dayFmt = new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' });
/** Calendar day ("YYYY-MM-DD") of a timestamp in Paul's time zone. Null for unparsable dates. */
export function dayKey(d) {
  const t = d instanceof Date ? d : new Date(typeof d === 'number' ? d : String(d));
  if (Number.isNaN(t.getTime())) return null;
  const parts = Object.fromEntries(dayFmt.formatToParts(t).map((p) => [p.type, p.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}
const keyToUtc = (k) => { const [y, m, d] = k.split('-').map(Number); return Date.UTC(y, m - 1, d); };
const addDays = (k, n) => new Date(keyToUtc(k) + n * DAY_MS).toISOString().slice(0, 10);
const diffDays = (a, b) => Math.round((keyToUtc(b) - keyToUtc(a)) / DAY_MS);

/** Parse ?since / ?days. Returns {since, until, days} or {error}. */
export function parseWindow(searchParams, now) {
  const until = dayKey(now);
  const sinceAll = searchParams.getAll('since'), daysAll = searchParams.getAll('days');
  if (sinceAll.length > 1 || daysAll.length > 1) return { error: 'since and days may each be given once' };
  if (sinceAll.length && daysAll.length) return { error: 'use either since or days, not both' };
  if (sinceAll.length) {
    const s = sinceAll[0];
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || new Date(keyToUtc(s)).toISOString().slice(0, 10) !== s) {
      return { error: 'since must be a real date in the form YYYY-MM-DD' };
    }
    const days = diffDays(s, until) + 1;
    if (days < 1) return { error: 'since is in the future' };
    if (days > MAX_DAYS) return { error: `since may be at most ${MAX_DAYS - 1} days ago` };
    return { since: s, until, days };
  }
  let days = DEFAULT_DAYS;
  if (daysAll.length) {
    const d = daysAll[0];
    if (!/^\d{1,4}$/.test(d) || +d < 1 || +d > MAX_DAYS) return { error: `days must be a whole number from 1 to ${MAX_DAYS}` };
    days = +d;
  }
  return { since: addDays(until, -(days - 1)), until, days };
}

async function hasTable(db, name) {
  const r = await db.prepare("SELECT 1 AS ok FROM sqlite_master WHERE type = 'table' AND name = ?1").bind(name).first();
  return !!(r && r.ok);
}

/** All reads for one account. Never touches another user's rows or the unclaimed legacy table. */
export async function loadAccount(db, userId) {
  if (!(await hasTable(db, 'user_records')) || !(await hasTable(db, 'users'))) return { notMigrated: true };
  const user = await db.prepare('SELECT name, created_at FROM users WHERE sub = ?1').bind(userId).first();
  const placeholders = READ_KINDS.map((_, i) => `?${i + 2}`).join(', ');
  const res = await db.prepare(
    `SELECT kind, id, data, updated_at FROM user_records WHERE user_sub = ?1 AND deleted = 0 AND kind IN (${placeholders})`
  ).bind(userId, ...READ_KINDS).all();
  const rows = [];
  for (const r of (res && res.results) || []) {
    if (r.data == null) continue;
    let data;
    try { data = JSON.parse(r.data); } catch (e) { continue; }
    rows.push({ kind: r.kind, id: r.id, data, updatedAt: r.updated_at });
  }
  return { user: user || null, rows };
}

// Legacy entries may only carry their subdivision in the notes (same rule as RT.subdivOf in js/data.js).
function legacySubdiv(e) {
  if (e.subdiv) return String(e.subdiv);
  return /(^|[\s(])ב?רבעים/.test(e.notes || '') ? 'רבעים' : null;
}

const LIB_TO_RUD = (() => {
  const m = {};
  for (const r of PLAN.RUDIMENTS) for (const sub of r.lib || []) if (!(sub in m)) m[sub] = r.id;
  return m;
})();

const reasonsOf = (why) => (Array.isArray(why) ? why.map(String) : []);
const reasonNames = (why) => reasonsOf(why).map(core.reasonName);
const iso = (ms) => (Number.isFinite(ms) ? new Date(ms).toISOString() : null);

/** Build the response body (schemaVersion 1) from loaded rows. Pure: no I/O. */
export function buildView({ user, rows }, win, now) {
  const st = Object.fromEntries(STUDIO_KINDS.map((k) => [k, {}]));
  const legacyEntries = [], legacySessions = [], legacyDays = {};
  for (const r of rows) {
    if (!isObj(r.data)) continue;
    if (STUDIO_KINDS.includes(r.kind)) st[r.kind][r.id] = r.data;
    else if (r.kind === 'e') {
      const p = r.id.indexOf('|');
      legacyEntries.push({ sub: p > 0 ? r.id.slice(0, p) : r.id, data: r.data });
    } else if (r.kind === 's') legacySessions.push({ id: r.id, data: r.data });
    else if (r.kind === 'd' && r.data.on) legacyDays[r.id] = true;
  }

  const inWin = (date) => { const k = dayKey(date); return !!k && k >= win.since && k <= win.until; };
  const todayKey = dayKey(now);
  const nowIso = new Date(now).toISOString();

  /* ---------- plan position ---------- */
  const stg = core.stage(st);
  const rot = core.rotation(st);
  const coreToday = (rot.core[stg.n] || rot.core[1]).map((id) => (id === 'check' ? core.checkRud(st, now) : id));
  const workouts = core.list(st, 'w');

  /* ---------- weekly goal ---------- */
  const week = core.weekDays(st, todayKey, dayKey, legacyDays);
  const weekKeys = Object.keys(week).sort();

  /* ---------- per-rudiment ---------- */
  const rudIds = new Set(coreToday);
  for (const k of ['b', 'k', 't']) for (const x of core.list(st, k)) if (x.rud && PLAN.RUD[x.rud]) rudIds.add(x.rud);
  for (const e of legacyEntries) if (LIB_TO_RUD[e.sub]) rudIds.add(LIB_TO_RUD[e.sub]);

  const baselineTests = {};
  for (const b of core.baselines(st)) {
    (baselineTests[b.rud] ||= []).push({ date: b.date, bpm: num(b.bpm), subdivision: b.subdiv || core.subdivOf(b.rud) });
  }

  const legacyClean = {}; // rudiment -> latest legacy clean max (all time)
  for (const { sub, data: e } of legacyEntries) {
    const rud = LIB_TO_RUD[sub];
    if (!rud || e.kind === 'work' || !num(e.clean) || !e.date) continue;
    const prev = legacyClean[rud];
    if (!prev || String(e.date) > String(prev.date)) {
      legacyClean[rud] = { bpm: num(e.clean), date: String(e.date), subdivision: legacySubdiv(e), legacySub: sub };
    }
  }

  const rudiments = {};
  for (const id of [...rudIds].sort()) {
    const meta = PLAN.RUD[id];
    if (!meta) continue;
    const cm = core.cleanMax(st, id);
    const wt = core.workTempoInfo(st, id);
    const rated = core.results(st, id).filter((x) => x.rating && num(x.bpm));
    const last = rated.length ? rated[rated.length - 1] : null;
    let lastSuggestion = null;
    if (last) {
      const r = { ...last, id: last._id };
      const s = core.suggest(st, r, undefined, nowIso);
      if (s) {
        lastSuggestion = {
          kind: s.kind, from: s.from ?? null, to: s.to ?? null, text: s.text, basedOnDate: last.date,
          approved: (s.kind === 'raise' || s.kind === 'down') ? core.approvedFor(st, r) : null,
        };
      }
    }
    rudiments[id] = {
      name: meta.name, en: meta.en, tier: meta.tier, subdivision: meta.subdiv,
      inTodaysSession: coreToday.includes(id),
      latestCleanMax: cm ? { bpm: num(cm.bpm), date: cm.date, source: cm.src === 'baseline' ? 'baseline' : cm.src === 'clean-runs' ? 'clean-runs' : 'clean-block' } : null,
      legacyLatestClean: legacyClean[id] || null,
      nextSuggestedTempo: { bpm: wt.bpm, basis: wt.basis, ...(wt.parent ? { parent: wt.parent } : {}) },
      lastSuggestion,
      cleanRunStreak: (() => { const k = core.streak(st, id); return { runs: k.n, bpm: k.bpm }; })(),
      lastDecision: (() => {
        const rs = core.runs(st, id); const r = rs[rs.length - 1];
        if (!r) return null;
        const d = core.decide(st, { ...r, id: r._id });
        return d ? { kind: d.kind, auto: d.auto ?? null, needsApproval: d.need || null, from: d.from ?? null, to: d.to ?? null,
          text: d.text, basedOnDate: r.date } : null;
      })(),
    };
  }

  /* ---------- tempo history (window) ---------- */
  const tempoHistory = {};
  const push = (key, item) => { (tempoHistory[key] ||= []).push(item); };
  for (const b of core.baselines(st)) {
    if (!inWin(b.date) || !num(b.bpm)) continue;
    push(b.rud, { date: b.date, day: dayKey(b.date), bpm: num(b.bpm), subdivision: b.subdiv || core.subdivOf(b.rud),
      rating: null, reasons: [], reasonNames: [], source: 'studio', kind: 'baseline' });
  }
  for (const x of core.results(st)) {
    if (!x.rud || !x.rating || !num(x.bpm) || !inWin(x.date)) continue;
    push(x.rud, { date: x.date, day: dayKey(x.date), bpm: num(x.bpm), subdivision: x.subdiv || core.subdivOf(x.rud),
      rating: x.rating, reasons: reasonsOf(x.why), reasonNames: reasonNames(x.why), source: 'studio', kind: 'block',
      reps: +x.reps || 0, cleanTwice: core.cleanTwice(x), block: x.block || null, sessionId: x.session || null,
      ...(isObj(x.ladder) ? { ladder: { base: num(x.ladder.base), top: num(x.ladder.top) } } : {}) });
  }
  for (const c of core.changes(st)) {
    if (!c.rud || !num(c.to) || !inWin(c.date)) continue;
    push(c.rud, { date: c.date, day: dayKey(c.date), bpm: num(c.to), subdivision: c.subdiv || core.subdivOf(c.rud),
      rating: null, reasons: [], reasonNames: [], source: 'studio', kind: 'tempo-change',
      change: c.kind === 'down' ? 'down' : 'raise', from: num(c.from) });
  }
  for (const { sub, data: e } of legacyEntries) {
    if (!e.date || !inWin(e.date)) continue;
    const work = e.kind === 'work';
    const bpm = work ? num(e.work) || num(e.clean) : num(e.clean);
    if (!bpm) continue;
    push(LIB_TO_RUD[sub] || `legacy:${sub}`, {
      date: String(e.date), day: dayKey(e.date), bpm, subdivision: legacySubdiv(e),
      rating: work && e.rating ? String(e.rating) : null, reasons: [], reasonNames: [],
      source: 'legacy', kind: work ? 'legacy-work' : 'legacy-clean', legacySub: sub,
      ...(work ? {} : { hard: num(e.hard), breakBpm: num(e.breakBpm), brokeAt: Array.isArray(e.broke) ? e.broke.map(String) : [] }),
      notes: e.notes ? String(e.notes) : '',
    });
  }
  for (const k of Object.keys(tempoHistory)) tempoHistory[k].sort((a, b) => (String(a.date) < String(b.date) ? -1 : String(a.date) > String(b.date) ? 1 : 0));

  /* ---------- sessions (window, newest first) ---------- */
  const sessions = new Map();
  for (const w of workouts) {
    if (!inWin(w.date)) continue;
    sessions.set(w._id, { source: 'studio', id: w._id, date: w.date, day: dayKey(w.date), endedAt: w.endedAt || null,
      done: !!w.done, minutes: +w.minutes || 0, rotationDay: w.rot ?? null, stage: w.stage ?? null, blocks: [] });
  }
  for (const x of core.results(st)) {
    if (!inWin(x.date)) continue;
    const sid = x.session || '(none)';
    if (!sessions.has(sid)) {
      sessions.set(sid, { source: 'studio', id: sid, date: x.date, day: dayKey(x.date), endedAt: null, done: false,
        minutes: null, rotationDay: x.day ?? null, stage: x.stage ?? null, workoutRecord: false, blocks: [] });
    }
    sessions.get(sid).blocks.push({ date: x.date, block: x.block || null, part: x.part ?? null, rudiment: x.rud || null,
      bpm: num(x.bpm), subdivision: x.subdiv || null, rating: x.rating || null, reasons: reasonsOf(x.why),
      reasonNames: reasonNames(x.why), reps: +x.reps || 0 });
  }
  const recentSessions = [...sessions.values()];
  for (const { id, data: s } of legacySessions) {
    const date = s.date || s.ts;
    if (!date || !inWin(date)) continue;
    recentSessions.push({ source: 'legacy', id, date: String(s.date || ''), day: dayKey(date), ts: s.ts ? String(s.ts) : null,
      minutes: +s.minutes || 0, kind: s.kind ? String(s.kind) : null, steps: s.steps ? String(s.steps) : '',
      notes: s.notes ? String(s.notes) : '' });
  }
  for (const s of recentSessions) if (s.blocks) s.blocks.sort((a, b) => (String(a.date) < String(b.date) ? -1 : 1));
  recentSessions.sort((a, b) => (String(a.day) + String(a.date) < String(b.day) + String(b.date) ? 1 : -1));

  /* ---------- practice days (window) ---------- */
  const days = new Map();
  const mark = (k, src) => {
    if (!k || k < win.since || k > win.until) return;
    if (!days.has(k)) days.set(k, new Set());
    days.get(k).add(src);
  };
  for (const w of core.doneWorkouts(st)) mark(dayKey(w.date), 'studio-workout');
  for (const k of Object.keys(legacyDays)) if (/^\d{4}-\d{2}-\d{2}$/.test(k)) mark(k, 'legacy-day');
  for (const { data: s } of legacySessions) mark(dayKey(s.date || s.ts), 'legacy-session');
  const practiceDays = [...days.keys()].sort().map((k) => {
    const sources = [...days.get(k)].sort();
    return { date: k, sources, countsTowardWeeklyGoal: sources.includes('studio-workout') || sources.includes('legacy-day') };
  });

  /* ---------- adaptive plan (direction C) ---------- */
  const undone = new Set(core.list(st, 'u').map((u) => u.targetId));
  const today = core.buildSession(st, now);
  const todayStatus = {};
  for (const y of core.list(st, 'y')) if (y.day === todayKey && y.key && !todayStatus[y.key]) todayStatus[y.key] = 'skipped';
  for (const a of core.list(st, 'a')) if (a.day === todayKey && a.key) todayStatus[a.key] = a.manual ? 'completed-manual' : 'completed';
  const blockKey = (b) => (b.kind === 'rudiment' ? 'rudiment:' + b.parts[0].rud : b.kind);
  const adv = core.stageAdvance(st, now);
  const streaks = {};
  for (const id of new Set(core.list(st, 'r').map((x) => x.rud))) { const k = core.streak(st, id); streaks[id] = { runs: k.n, bpm: k.bpm }; }
  const handMax = core.handMax(st, 'single');
  const hg = core.handGap(st);
  const adaptive = {
    mode: 'hybrid',
    todaysSession: {
      minutes: today.minutes, rudimentPoolMinutes: today.pool, leader: today.leader, dropped: today.dropped,
      blocks: today.blocks.map((b) => ({
        key: blockKey(b), kind: b.kind, title: b.title, rudiment: b.parts[0].rud || null, label: b.parts[0].label || null,
        minutes: b.min, bpm: b.parts[0].bpm, subdivision: b.parts[0].subdiv, score: b.score ?? null, chips: b.chips || [],
        why: b.why || '', tempoBasis: b.tempoBasis || null, statusToday: todayStatus[blockKey(b)] || null,
      })),
    },
    stageAdvance: {
      stage: adv.n, since: adv.since, lastStage: !!adv.last,
      criteria: adv.gate ? {
        rudiments: adv.rows.map((r) => ({ rudiment: r.rud, baseline: r.base, cleanMax: r.now, gain: r.gain, target: adv.gate.band, met: r.met })),
        hands: { gap: adv.hands.gap, max: adv.hands.max, source: adv.hands.source, met: adv.hands.met },
        timeInStage: { days: adv.days.n, minDays: adv.days.min, met: adv.days.met },
      } : null,
      allMet: adv.allMet, suggestNow: adv.suggest, deferredUntil: adv.deferredUntil,
      history: core.list(st, 'g').map((g) => ({ kind: g.kind, date: g.date, from: g.from ?? null, to: g.to ?? null, stage: g.stage ?? null, until: g.until ?? null })),
    },
    cleanRunStreaks: streaks,
    handMax: { R: handMax.R, L: handMax.L, gap: hg ? hg.gap : null, gapSource: hg ? hg.source : null },
    tempoChanges: core.list(st, 't').filter((c) => inWin(c.date)).map((c) => ({
      id: c._id, date: c.date, rudiment: c.rud, from: num(c.from), to: num(c.to), kind: c.kind === 'down' ? 'down' : 'raise',
      auto: !!c.auto, approved: !c.auto, newRecord: !!c.record, reason: c.reason || null, basedOn: c.basedOn || null, undone: undone.has(c._id) })),
    undos: core.list(st, 'u').filter((u) => inWin(u.date)).map((u) => ({ date: u.date, rudiment: u.rud, targetId: u.targetId, revertsTo: num(u.revertsTo) })),
    runs: core.list(st, 'r').filter((r) => inWin(r.date)).map((r) => ({ date: r.date, rudiment: r.rud, bpm: num(r.bpm), bars: +r.bars || 0,
      rating: r.rating || null, clean: core.cleanRun(r), reasons: reasonsOf(r.why), sessionId: r.session || null })),
    skips: core.list(st, 'y').filter((y) => inWin(y.date)).map((y) => ({ date: y.date, day: y.day || dayKey(y.date), block: y.block, key: y.key || null,
      rudiment: y.rud || null, plannedSec: +y.plannedSec || 0, remainingSec: +y.remainingSec || 0, movedTo: y.movedTo || null, sessionId: y.session || null })),
    blockCompletions: core.list(st, 'a').filter((a) => inWin(a.date)).map((a) => ({ date: a.date, day: a.day || dayKey(a.date), block: a.block, key: a.key || null,
      rudiment: a.rud || null, plannedSec: +a.plannedSec || 0, actualSec: +a.actualSec || 0, manual: !!a.manual, sessionId: a.session || null })),
  };

  return {
    schemaVersion: SCHEMA_VERSION,
    generatedAt: nowIso,
    timeZone: TIME_ZONE,
    account: {
      name: (user && user.name) || null,
      memberSince: user ? iso(+user.created_at) : null,
      recordCounts: {
        baselines: Object.keys(st.b).length, blockResults: Object.keys(st.k).length,
        tempoChanges: Object.keys(st.t).length, workouts: Object.keys(st.w).length,
        runs: Object.keys(st.r).length, handMax: Object.keys(st.h).length, undos: Object.keys(st.u).length,
        skips: Object.keys(st.y).length, blockCompletions: Object.keys(st.a).length, stageRecords: Object.keys(st.g).length,
        legacyEntries: legacyEntries.length, legacySessions: legacySessions.length,
        legacyPracticeDays: Object.keys(legacyDays).length,
      },
    },
    window: { since: win.since, until: win.until, days: win.days },
    plan: {
      started: !!core.planStart(st),
      planStart: core.planStart(st),
      planMonth: core.planMonth(st, now),
      stage: { n: stg.n, name: stg.name, months: stg.months, goal: stg.goal, exit: stg.exit },
      rotationDay: { day: rot.day, focus: rot.focus, technique: rot.technique, apply: rot.apply, coreRudiments: coreToday },
      completedWorkouts: core.doneWorkouts(st).length,
    },
    weeklyGoal: {
      daysTarget: PLAN.WEEK_GOAL,
      daysPracticedThisWeek: weekKeys.filter((k) => week[k]).length,
      weekStart: weekKeys[0], weekEnd: weekKeys[6],
      days: weekKeys.map((k) => ({ date: k, practiced: !!week[k] })),
    },
    baselineTests,
    rudiments,
    tempoHistory,
    recentSessions,
    practiceDays,
    adaptive,
  };
}
