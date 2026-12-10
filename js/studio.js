/* Tempo Studio data: the NEW record kinds and everything derived from them.
   Stored in their own localStorage key, next to (never inside) the legacy data:
     b  baseline      {rud, subdiv, bpm, date, src:"test"}
     k  block result  {date, session, day, stage, block, part, rud, subdiv, bpm, rating, why[], reps, src:"studio"}
     t  tempo change  {rud, subdiv, from, to, date, kind:"raise"|"down", basedOn}   approved after Paul taps "אשר"
                      adaptive (hybrid): + {auto:true, reason, basedOn:<run id>}      applied by itself (2/4 ≤ clean max, every drop)
                                         + {auto:false, approved:true, record?, reason} approved (jump of 8 / new record)
     w  workout       {date, day, rot, stage, done, endedAt, minutes, blocks[, stopped:"pain", skipped]}
   Adaptive plan (direction C) adds, all append-only:
     r  run           {rud, block, session, bpm, subdiv, bars, rating, clean, why[], date}   one 16-bar run; streak is derived
     h  hand max      {rud, hand:"R"|"L", bpm, date}
     u  undo          {rud, targetId, revertsTo, date}             a tempo change ("t" id) reverted; nothing is deleted
     y  skipped block {block, key, rud, session, day, plannedSec, remainingSec, movedTo, date}   no tempo effect, not a run
     a  block done    {block, key, rud, session, day, plannedSec, actualSec, date[, manual:true]}   saved the moment a
                      block ends (and by "סמן כהושלם" with manual:true: no tempo effect, never a run)
     g  stage         {kind:"advance", from, to, date, criteria} | {kind:"defer", stage, until, date}
   Every record is append-only: the app never rewrites, re-keys or deletes a legacy record (e/s/d/x/c/p).
   Plan position, stage, rotation day, tempos, suggestions and the forecast are derived, never typed. */
(function(){
"use strict";
var RT = window.RT, PLAN = RT.PLAN;
var KEY = RT.STORE_KEY + "-studio";
var KINDS = ["b","k","t","w","r","h","u","y","a","g"];
RT.KEYS.studio = KEY;
RT.STUDIO_KINDS = KINDS;

function fresh(){ var o = {__v:1}; KINDS.forEach(function(k){ o[k] = {}; }); return o; }
function load(){
  var s = RT.readJSON(KEY, null);
  if(!RT.isObj(s)) s = fresh();
  KINDS.forEach(function(k){ if(!RT.isObj(s[k])) s[k] = {}; });
  s.__v = 1;
  return s;
}
var st = load();
RT.now = RT.now || function(){ return Date.now(); };

function save(){ RT.writeJSON(KEY, st); RT.changed("studio"); }
function put(kind, id, data){ st[kind][id] = data; save(); return data; }
function uid(p){ return p + RT.now().toString(36) + Math.random().toString(36).slice(2,6); }
function iso(){ return new Date(RT.now()).toISOString(); }
function dayKey(d){ return RT.ymd(d ? new Date(d) : new Date(RT.now())); }

/* ---------- plan position + tempos: the rules live in js/tempo-core.js (shared with /api/mentor) ---------- */
var core = RT.tempoCore(PLAN);
function list(kind){ return core.list(st, kind); }
function baselines(rud){ return core.baselines(st, rud); }
function planStart(){ return core.planStart(st); }
function stage(){ return core.stage(st); }
function planMonth(now){ return core.planMonth(st, now == null ? RT.now() : now); }
function rotation(){ return core.rotation(st); }
function weekDays(now){
  now = now == null ? RT.now() : now;
  return core.weekDays(st, dayKey(now), dayKey, (RT.plan && RT.plan.days) || {});
}
function weekCount(now){ var d = weekDays(now); return Object.keys(d).filter(function(k){ return d[k]; }).length; }
function doneToday(now){ var k = dayKey(now == null ? RT.now() : now); return core.doneWorkouts(st).some(function(w){ return dayKey(w.date) === k; }); }

function rud(id){ return PLAN.RUD[id] || null; }
function subdivOf(id){ return core.subdivOf(id); }
function latestBaseline(id){ return core.latestBaseline(st, id); }
function results(id){ return core.results(st, id); }
function changes(id){ return core.changes(st, id); }
var cleanTwice = core.cleanTwice;
function cleanMax(id){ return core.cleanMax(st, id); }
function workTempo(id){ return core.workTempo(st, id); }
function checkRud(now){ return core.checkRud(st, now); }
function part(id, bpm, extra){ return Object.assign({rud:id, bpm:RT.clampBpm(bpm), subdiv:subdivOf(id)}, extra || {}); }

/* today's 30-minute session, built from the data (js/tempo-core.js buildSession) */
function todaySession(now){
  now = now == null ? RT.now() : now;
  var x = core.buildSession(st, now);
  x.month = planMonth(now);
  return x;
}

/* ---------- adaptive records (append-only) ---------- */
function recordRun(r){ var id = r.id || uid("r_"); var d = Object.assign({}, r); delete d.id; put("r", id, d); return Object.assign({id:id}, d); }
function decide(run){ return core.decide(st, run); }
// write a decision that applies by itself (auto raise ≤ clean max, every drop)
function applyAuto(dec, run){
  if(!dec || !dec.auto || (dec.kind !== "raise" && dec.kind !== "down")) return null;
  var id = run.rud + "|" + iso() + "|a";
  put("t", id, {rud:run.rud, subdiv:run.subdiv || subdivOf(run.rud), from:dec.from, to:dec.to, date:iso(), kind:dec.kind,
    auto:true, reason:dec.reason, basedOn:run.id || ""});
  return id;
}
// Paul tapped "אשר" on a jump of 8 or a new record
function approveDecision(dec, run){
  if(!dec || dec.kind !== "raise" || !run) return null;
  var id = run.rud + "|" + iso();
  put("t", id, {rud:run.rud, subdiv:run.subdiv || subdivOf(run.rud), from:dec.from, to:dec.to, date:iso(), kind:"raise",
    auto:false, approved:true, record:dec.need === "record", reason:dec.need || "approved", basedOn:run.id || ""});
  return id;
}
// undo = a new record that sends the tempo back; the change itself stays
function undo(targetId){
  var t = st.t[targetId]; if(!t) return null;
  if(list("u").some(function(u){ return u.targetId === targetId; })) return null;
  var id = uid("u_");
  put("u", id, {rud:t.rud, targetId:targetId, revertsTo:t.from, date:iso()});
  return id;
}
function undone(targetId){ return list("u").some(function(u){ return u.targetId === targetId; }); }
function recordHands(rud, R, L){
  var d = iso();
  [["R", R], ["L", L]].forEach(function(x){ var v = Math.round(+x[1]); if(v > 0) put("h", uid("h_"), {rud:rud || "single", hand:x[0], bpm:v, date:d}); });
}
// a block's identity within a day: "warmup", "technique", "rudiment:double", "cooldown"
function blockKey(b){ var p = b.parts ? b.parts[0] : b; return (b.kind || b.block || b.id) === "rudiment" ? "rudiment:" + (p.rud || b.rud) : (b.kind || b.block || b.id); }
// block days are Paul's calendar days in Asia/Jerusalem (same keys as /api/mentor)
function pDay(t){ return core.jerusalemDay(t == null ? RT.now() : t); }
// o.manual: «סמן כהושלם» for today or the previous 2 days (o.day), never older; no tempo effect, never a run
function recordBlockDone(o){
  var today = pDay(), day = o.manual && o.day ? o.day : today;
  if(o.manual && !core.canMarkManual(day, today)) return null;
  var d = {block:o.block, key:o.key, rud:o.rud || "", session:o.session || "", day:day, plannedSec:Math.round(+o.plannedSec || 0),
    actualSec:Math.round(+o.actualSec || 0), date:iso()};
  if(o.manual) d.manual = true;
  return put("a", uid("a_"), d);
}
function recordSkip(o){
  return put("y", uid("y_"), {block:o.block, key:o.key, rud:o.rud || "", session:o.session || "", day:pDay(),
    plannedSec:Math.round(+o.plannedSec || 0), remainingSec:Math.round(+o.remainingSec || 0), movedTo:o.movedTo || null, date:iso()});
}
// today's block status by key: {done|skipped, manual, date}; a completion wins over a skip
function todayProgress(now, day){
  var k = day || pDay(now), out = {};
  list("y").forEach(function(x){ if(x.day === k && x.key && !out[x.key]) out[x.key] = {status:"skipped", date:x.date, movedTo:x.movedTo, remainingSec:+x.remainingSec || 0}; });
  list("a").forEach(function(x){ if(x.day === k && x.key) out[x.key] = {status:"done", date:x.date, manual:!!x.manual}; });
  return out;
}
function stageAdvance(now){ return core.stageAdvance(st, now == null ? RT.now() : now); }
function approveStage(now){
  var a = stageAdvance(now); if(!a.allMet || !a.next) return null;
  return put("g", uid("g_"), {kind:"advance", from:a.n, to:a.n + 1, date:iso(),
    criteria:{rows:a.rows.map(function(r){ return {rud:r.rud, base:r.base, now:r.now, gain:r.gain}; }), handGap:a.hands.gap, days:a.days.n}});
}
function deferStage(days){
  var a = stageAdvance();
  return put("g", uid("g_"), {kind:"defer", stage:a.n, until:new Date(RT.now() + (days || 7) * 864e5).toISOString(), date:iso()});
}

/* ---------- the raise rule (suggest only; Paul approves) ---------- */
var stepFor = core.stepFor, reasonName = core.reasonName;
// r: {rud, subdiv, bpm, rating, why[], reps, id?}. Returns {kind:"raise"|"down"|"stay"|"stop", ...}
function suggest(r, prior){ return core.suggest(st, r, prior, iso()); }
function approve(s, r){
  if(!s || (s.kind !== "raise" && s.kind !== "down") || !r || !r.rud) return null;
  var id = r.rud + "|" + iso();
  return put("t", id, {rud:r.rud, subdiv:r.subdiv || subdivOf(r.rud), from:s.from, to:s.to, date:iso(), kind:s.kind, basedOn:r.id || ""});
}
function approvedFor(r){ return core.approvedFor(st, r); }

/* ---------- forecast (estimates from the plan tables) ---------- */
var FAMILY = {single:"single", weak:"single", accent:"single", single4:"single", single7:"single", chain:"para",
  double:"double", buzz:"double", r5:"double", r6:"double", r7:"double", r9:"double", r13:"double", r17:"double", triple:"double"};
function forecast(id){
  var b = latestBaseline(id); if(!b) return null;
  var F = PLAN.FORECAST, fam = FAMILY[id] || "para", scale = subdivOf(id) === PLAN.S8 ? F.eighthScale : 1;
  var level = b.bpm < F.levels.B.rows[fam].start[0] ? "A" : "B", row = F.levels[level].rows[fam];
  if(b.bpm >= F.slowFrom) scale *= 0.5;
  return {base:b.bpm, level:F.levels[level].name, estimate:true, months:F.months.map(function(m){
    var g0 = (row.m[m][0] - row.start[0]) * scale, g1 = (row.m[m][1] - row.start[1]) * scale;
    var lo = Math.round(b.bpm + Math.max(0, Math.min(g0, g1))), hi = Math.round(b.bpm + Math.max(0, g0, g1));
    if(hi === lo) hi = lo + (m >= 3 ? 5 : 0);
    return {m:m, lo:lo, hi:hi};
  })};
}

/* ---------- history: new records plus the legacy measurements (read only) ---------- */
function history(id){
  var r = rud(id), out = [];
  baselines(id).forEach(function(x){ out.push({date:x.date, bpm:x.bpm, subdiv:x.subdiv, what:"מבחן בסיס", kind:"base"}); });
  results(id).forEach(function(x){ if(x.rating && x.bpm) out.push({date:x.date, bpm:x.bpm, subdiv:x.subdiv, what:RT.RATINGS[x.rating] + (cleanTwice(x) ? " · פעמיים" : ""), kind:"work", rating:x.rating}); });
  changes(id).forEach(function(x){ out.push({date:x.date, bpm:x.to, subdiv:x.subdiv, what:(x.auto ? (x.kind === "raise" ? "עלה לבד" : "ירד לבד") : (x.kind === "raise" ? "אושר: העלאה" : "אושר: ירידה")) + " מ־" + x.from + (undone(x._id) ? " · בוטל" : ""), kind:"change"}); });
  list("u").filter(function(x){ return x.rud === id; }).forEach(function(x){ out.push({date:x.date, bpm:x.revertsTo, subdiv:subdivOf(id), what:"בוטל: חזרה ל־" + x.revertsTo, kind:"change"}); });
  (r ? r.lib : []).forEach(function(sid){
    RT.entries(sid).forEach(function(e){
      if(!e || !e.date) return;
      var v = RT.isWork(e) ? e.work : e.clean; if(!v) return;
      out.push({date:e.date, bpm:v, subdiv:RT.subdivOf(e) || "", what:(RT.isWork(e) ? "טמפו עבודה" : "מקס נקי") + " · " + (RT.SUB[sid] ? RT.SUB[sid].name : sid), kind:"legacy", legacy:true});
    });
  });
  return out.sort(function(a,b){ return String(a.date) < String(b.date) ? -1 : 1; });
}
// "no progress in 3–4 weeks" → one sentence, no notification
function stuck(id, now){
  now = now == null ? RT.now() : now;
  var b = latestBaseline(id); if(!b || now - new Date(b.date).getTime() < 28*864e5) return false;
  var since = new Date(now - 28*864e5).toISOString();
  var cm = cleanMax(id);
  if(cm && cm.src !== "baseline" && String(cm.date) >= since) return false;
  return !changes(id).some(function(x){ return x.kind === "raise" && String(x.date) >= since && !undone(x._id); });
}

RT.studio = {
  KEY:KEY, KINDS:KINDS,
  raw:function(){ return st; }, reload:function(){ st = load(); },
  list:list, put:put, save:save, uid:uid, iso:iso,
  // append-only: a pulled delete marker (from an older app version) never removes a Tempo Studio record
  apply:function(kind, id, data){ if(KINDS.indexOf(kind) < 0 || data == null) return; st[kind][id] = data; },
  persist:function(){ RT.writeJSON(KEY, st); },
  planStart:planStart, stage:stage, planMonth:planMonth, rotation:rotation, weekDays:weekDays, weekCount:weekCount, doneToday:doneToday,
  latestBaseline:latestBaseline, baselines:baselines, results:results, changes:changes, cleanMax:cleanMax, workTempo:workTempo,
  subdivOf:subdivOf, todaySession:todaySession, suggest:suggest, decide:decide, recordRun:recordRun, applyAuto:applyAuto,
  approveDecision:approveDecision, undo:undo, undone:undone, recordHands:recordHands, stageAdvance:stageAdvance,
  approveStage:approveStage, deferStage:deferStage, blockKey:blockKey, recordBlockDone:recordBlockDone, recordSkip:recordSkip,
  todayProgress:todayProgress, dayKey:dayKey, pDay:pDay, manualDays:function(){ return core.manualDays(pDay()); },
  canMarkManual:function(day){ return core.canMarkManual(day, pDay()); }, streak:function(id){ return core.streak(st, id); },
  effectiveTempo:function(id){ return core.effectiveTempo(st, id); }, handGap:function(){ return core.handGap(st); },
  handMax:function(rud){ return core.handMax(st, rud); }, allocateMinutes:core.allocateMinutes, approve:approve, approvedFor:approvedFor, stepFor:stepFor,
  forecast:forecast, history:history, stuck:stuck, reasonName:reasonName, hasBaseline:function(){ return baselines().length > 0; }
};
})();
