/* Tempo Studio data: the NEW record kinds and everything derived from them.
   Stored in their own localStorage key, next to (never inside) the legacy data:
     b  baseline      {rud, subdiv, bpm, date, src:"test"}
     k  block result  {date, session, day, stage, block, part, rud, subdiv, bpm, rating, why[], reps, src:"studio"}
     t  tempo change  {rud, subdiv, from, to, date, kind:"raise"|"down", basedOn}   (only after Paul taps "אשר")
     w  workout       {date, day, rot, stage, done, endedAt, minutes, blocks}
   Every record is append-only: the app never rewrites, re-keys or deletes a legacy record (e/s/d/x/c/p).
   Plan position, stage, rotation day, tempos, suggestions and the forecast are derived, never typed. */
(function(){
"use strict";
var RT = window.RT, PLAN = RT.PLAN;
var KEY = RT.STORE_KEY + "-studio";
var KINDS = ["b","k","t","w"];
RT.KEYS.studio = KEY;
RT.STUDIO_KINDS = KINDS;

function fresh(){ return {__v:1, b:{}, k:{}, t:{}, w:{}}; }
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
function list(kind){
  var o = st[kind] || {};
  return Object.keys(o).map(function(id){ var d = o[id]; return RT.isObj(d) ? Object.assign({_id:id}, d) : null; })
    .filter(Boolean).sort(function(a,b){ return String(a.date) < String(b.date) ? -1 : String(a.date) > String(b.date) ? 1 : 0; });
}
function uid(p){ return p + RT.now().toString(36) + Math.random().toString(36).slice(2,6); }
function iso(){ return new Date(RT.now()).toISOString(); }
function dayKey(d){ return RT.ymd(d ? new Date(d) : new Date(RT.now())); }

/* ---------- plan position ---------- */
function baselines(rud){ return list("b").filter(function(x){ return !rud || x.rud === rud; }); }
function planStart(){ var b = baselines(); return b.length ? b[0].date : null; }
function monthsSince(date, now){ return (now - new Date(date).getTime()) / (30.44 * 864e5); }
function stage(now){
  now = now == null ? RT.now() : now;
  var s = planStart(); if(!s) return PLAN.STAGES[0];
  return PLAN.STAGES[Math.min(3, Math.max(0, Math.floor(monthsSince(s, now) / 3)))];
}
function planMonth(now){
  now = now == null ? RT.now() : now;
  var s = planStart(); if(!s) return 1;
  return Math.min(12, Math.max(1, Math.floor(monthsSince(s, now)) + 1));
}
function doneWorkouts(){ return list("w").filter(function(w){ return w.done; }); }
// rotation follows completed sessions (shift work), counted from the plan start
function rotation(){
  var s = planStart();
  var n = doneWorkouts().filter(function(w){ return !s || String(w.date) >= String(s); }).length;
  return PLAN.ROTATION[n % PLAN.ROTATION.length];
}
function weekDays(now){
  now = now == null ? RT.now() : now;
  var ws = RT.weekStart(new Date(now)), days = {};
  for(var i=0;i<7;i++) days[RT.ymd(RT.addDays(ws,i))] = false;
  doneWorkouts().forEach(function(w){ var k = dayKey(w.date); if(k in days) days[k] = true; });
  var legacy = (RT.plan && RT.plan.days) || {};
  Object.keys(days).forEach(function(k){ if(legacy[k]) days[k] = true; });
  return days;
}
function weekCount(now){ var d = weekDays(now); return Object.keys(d).filter(function(k){ return d[k]; }).length; }
function doneToday(now){ var k = dayKey(now == null ? RT.now() : now); return doneWorkouts().some(function(w){ return dayKey(w.date) === k; }); }

/* ---------- tempos ---------- */
function rud(id){ return PLAN.RUD[id] || null; }
function subdivOf(id){ var r = rud(id); return r ? r.subdiv : PLAN.S16; }
function latestBaseline(id){ var b = baselines(id); return b.length ? b[b.length-1] : null; }
function results(id){ return list("k").filter(function(x){ return !id || x.rud === id; }); }
function changes(id){ return list("t").filter(function(x){ return !id || x.rud === id; }); }
function cleanTwice(x){ return x.rating === "clean" && !(x.why && x.why.length) && (+x.reps || 0) >= 2; }
// current clean max: the latest baseline, raised by any later block played clean twice (two 16-bar reps)
function cleanMax(id){
  var b = latestBaseline(id); if(!b) return null;
  var best = {bpm:b.bpm, date:b.date, src:"baseline"};
  results(id).forEach(function(x){ if(String(x.date) >= String(b.date) && cleanTwice(x) && x.bpm > best.bpm) best = {bpm:x.bpm, date:x.date, src:"clean"}; });
  return best;
}
// tempo the next session uses: the last approved change since the baseline, else clean max − 20,
// else the parent rudiment's working tempo − 10, else 60
function workTempo(id, depth){
  depth = depth || 0;
  var b = latestBaseline(id), ch = changes(id).filter(function(x){ return !b || String(x.date) >= String(b.date); });
  if(ch.length) return ch[ch.length-1].to;
  var cm = cleanMax(id);
  if(cm) return Math.max(40, cm.bpm - PLAN.RAISE.workBelowMax);
  var r = rud(id);
  if(r && r.parent && depth < 4) return Math.max(50, workTempo(r.parent, depth+1) - 10);
  return 60;
}
function checkRud(now){
  var s = planStart(), weeks = s ? Math.floor((now - new Date(s).getTime()) / (7*864e5)) : 0;
  return PLAN.CHECK_ORDER[Math.max(0, weeks) % PLAN.CHECK_ORDER.length];
}
function part(id, bpm, extra){ return Object.assign({rud:id, bpm:RT.clampBpm(bpm), subdiv:subdivOf(id)}, extra || {}); }

/* today's 30-minute session, derived */
function todaySession(now){
  now = now == null ? RT.now() : now;
  var rot = rotation(), stg = stage(now), core = rot.core[stg.n] || rot.core[1];
  var blocks = PLAN.BLOCKS.map(function(bl){
    var o = {id:bl.id, title:bl.title, min:bl.min, what:bl.what, parts:[]};
    if(bl.id === "warmup"){
      var cm = cleanMax(rot.warm);
      o.parts.push(part(rot.warm, cm ? Math.max(40, Math.round(cm.bpm/2)) : 50));
    } else if(bl.id === "technique"){
      o.parts.push({rud:null, label:rot.technique, bpm:bl.bpm, subdiv:bl.subdiv});
    } else if(bl.id === "rudiments"){
      core.forEach(function(id){
        if(id === "check"){ var c = checkRud(now), m = cleanMax(c); o.parts.push(part(c, m ? m.bpm : workTempo(c), {check:true, bars:bl.bars, reps:bl.reps})); }
        else o.parts.push(part(id, workTempo(id), {bars:bl.bars, reps:bl.reps}));
      });
    } else if(bl.id === "ladder"){
      o.parts.push(part(rot.ladder, workTempo(rot.ladder), {ladder:true}));
    } else if(bl.id === "apply"){
      var a = core[0] === "chain" ? "single" : core[0];
      o.parts.push(part(a, Math.max(50, workTempo(a) - 10), {label:rot.apply}));
    } else if(bl.id === "cooldown"){
      o.parts.push({rud:"single", label:"סינגלים איטיים ומתיחות", bpm:bl.bpm, subdiv:bl.subdiv});
    }
    var each = bl.min / o.parts.length;
    o.parts.forEach(function(p){ p.sec = Math.round(each * 60); });
    return o;
  });
  return {rot:rot, stage:stg, month:planMonth(now), blocks:blocks, minutes:PLAN.SESSION_MIN};
}

/* ---------- the raise rule (suggest only; Paul approves) ---------- */
function stepFor(gap){ var s = PLAN.RAISE.steps; for(var i=0;i<s.length;i++) if(gap > s[i].gapOver) return s[i].by; return 2; }
// r: {rud, subdiv, bpm, rating, why[], reps, id?}. Returns {kind:"raise"|"down"|"stay"|"stop", ...}
function suggest(r, prior){
  var why = r.why || [];
  if(why.indexOf("pain") >= 0) return {kind:"stop", text:"כאב: עוצרים להיום. כאב שלא עובר עד הבוקר, או נימול ועקצוץ, הם סימן לפנות לרופא."};
  if(r.rating === "broke") return {kind:"down", from:r.bpm, to:Math.max(30, r.bpm - PLAN.RAISE.downBy), text:"נשבר ← מציע לרדת ל־"+Math.max(30, r.bpm - PLAN.RAISE.downBy)};
  if(why.length) return {kind:"stay", text:"נשארים ב־"+r.bpm+": לא מעלים כשיש "+why.map(reasonName).join(", ")};
  if(r.rating === "ok") return {kind:"stay", text:"סביר ← נשארים ב־"+r.bpm+" בפעם הבאה"};
  if(r.rating !== "clean") return null;
  prior = prior === undefined ? previousResult(r) : prior;
  var two = (+r.reps || 0) >= 2 || (prior && prior.rating === "clean" && !(prior.why && prior.why.length) && +prior.bpm === +r.bpm);
  if(!two) return {kind:"stay", text:"נקי ← עוד חזרה נקייה אחת באותו קצב ומציעים להעלות"};
  var cm = cleanMax(r.rud), ceiling = cm ? Math.max(cm.bpm, r.bpm) : r.bpm, by = stepFor(ceiling - r.bpm);
  if(cm && r.bpm < cm.bpm) by = stepFor(cm.bpm - r.bpm);
  return {kind:"raise", from:r.bpm, to:r.bpm + by, by:by, text:"נקי פעמיים ברצף ← מציע להעלות ל־"+(r.bpm + by)};
}
function previousResult(r){
  var all = results(r.rud).filter(function(x){ return x._id !== r.id && x.rating && String(x.date) <= String(r.date || iso()); });
  return all.length ? all[all.length-1] : null;
}
function reasonName(id){ for(var i=0;i<PLAN.REASONS.length;i++) if(PLAN.REASONS[i].id === id) return PLAN.REASONS[i].name; return id; }
function approve(s, r){
  if(!s || (s.kind !== "raise" && s.kind !== "down") || !r || !r.rud) return null;
  var id = r.rud + "|" + iso();
  return put("t", id, {rud:r.rud, subdiv:r.subdiv || subdivOf(r.rud), from:s.from, to:s.to, date:iso(), kind:s.kind, basedOn:r.id || ""});
}
function approvedFor(r){ return !!r && changes(r.rud).some(function(x){ return x.basedOn && x.basedOn === r.id; }); }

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
  changes(id).forEach(function(x){ out.push({date:x.date, bpm:x.to, subdiv:x.subdiv, what:(x.kind === "raise" ? "אושר: העלאה" : "אושר: ירידה") + " מ־" + x.from, kind:"change"}); });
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
  return !changes(id).some(function(x){ return x.kind === "raise" && String(x.date) >= since; });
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
  subdivOf:subdivOf, todaySession:todaySession, suggest:suggest, approve:approve, approvedFor:approvedFor, stepFor:stepFor,
  forecast:forecast, history:history, stuck:stuck, reasonName:reasonName, hasBaseline:function(){ return baselines().length > 0; }
};
})();
