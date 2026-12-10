/* Tempo Studio rules as pure functions over the record store {b, k, t, w} (see js/studio.js for the shapes).
   One copy of the logic, shared by:
     - the app (classic script, file:// safe): window.RT.tempoCore(PLAN)
     - the read-only mentor endpoint (functions/api/mentor.js): `import core from '../../js/tempo-core.js'`
   No DOM, no storage, no clock: callers pass `now` (ms) and, where days matter, a day-key function
   (date -> "YYYY-MM-DD" in the player's own time zone). */
(function(root){
"use strict";

function make(PLAN){
  function isObj(o){ return !!o && typeof o === "object" && !Array.isArray(o); }
  function list(st, kind){
    var o = (st && st[kind]) || {};
    return Object.keys(o).map(function(id){ var d = o[id]; return isObj(d) ? Object.assign({_id:id}, d) : null; })
      .filter(Boolean).sort(function(a,b){ return String(a.date) < String(b.date) ? -1 : String(a.date) > String(b.date) ? 1 : 0; });
  }

  /* ---------- plan position ---------- */
  function baselines(st, rud){ return list(st, "b").filter(function(x){ return !rud || x.rud === rud; }); }
  function planStart(st){ var b = baselines(st); return b.length ? b[0].date : null; }
  function monthsSince(date, now){ return (now - new Date(date).getTime()) / (30.44 * 864e5); }
  function stage(st, now){
    var s = planStart(st); if(!s) return PLAN.STAGES[0];
    return PLAN.STAGES[Math.min(3, Math.max(0, Math.floor(monthsSince(s, now) / 3)))];
  }
  function planMonth(st, now){
    var s = planStart(st); if(!s) return 1;
    return Math.min(12, Math.max(1, Math.floor(monthsSince(s, now)) + 1));
  }
  function doneWorkouts(st){ return list(st, "w").filter(function(w){ return w.done; }); }
  // rotation follows completed sessions (shift work), counted from the plan start
  function rotation(st){
    var s = planStart(st);
    var n = doneWorkouts(st).filter(function(w){ return !s || String(w.date) >= String(s); }).length;
    return PLAN.ROTATION[n % PLAN.ROTATION.length];
  }
  // day 5 "check": one baseline rudiment, rotating week by week from the plan start
  function checkRud(st, now){
    var s = planStart(st), weeks = s ? Math.floor((now - new Date(s).getTime()) / (7*864e5)) : 0;
    return PLAN.CHECK_ORDER[Math.max(0, weeks) % PLAN.CHECK_ORDER.length];
  }
  // the 7 day keys (Sunday..Saturday) of the week that holds `todayKey` ("YYYY-MM-DD")
  function weekKeys(todayKey){
    var p = String(todayKey).split("-"), t = Date.UTC(+p[0], +p[1] - 1, +p[2]), dow = new Date(t).getUTCDay(), out = [];
    for(var i = 0; i < 7; i++) out.push(new Date(t + (i - dow) * 864e5).toISOString().slice(0, 10));
    return out;
  }
  // {dayKey: practiced?} for this week: completed sessions plus legacy practice days (plan.days)
  function weekDays(st, todayKey, dayKey, legacyDays){
    var days = {};
    weekKeys(todayKey).forEach(function(k){ days[k] = false; });
    doneWorkouts(st).forEach(function(w){ var k = dayKey(w.date); if(k in days) days[k] = true; });
    legacyDays = legacyDays || {};
    Object.keys(days).forEach(function(k){ if(legacyDays[k]) days[k] = true; });
    return days;
  }

  /* ---------- tempos ---------- */
  function rud(id){ return PLAN.RUD[id] || null; }
  function subdivOf(id){ var r = rud(id); return r ? r.subdiv : PLAN.S16; }
  function latestBaseline(st, id){ var b = baselines(st, id); return b.length ? b[b.length-1] : null; }
  function results(st, id){ return list(st, "k").filter(function(x){ return !id || x.rud === id; }); }
  function changes(st, id){ return list(st, "t").filter(function(x){ return !id || x.rud === id; }); }
  function cleanTwice(x){ return x.rating === "clean" && !(x.why && x.why.length) && (+x.reps || 0) >= 2; }
  // current clean max: the latest baseline, raised by any later block played clean twice (two 16-bar reps)
  function cleanMax(st, id){
    var b = latestBaseline(st, id); if(!b) return null;
    var best = {bpm:b.bpm, date:b.date, src:"baseline"};
    results(st, id).forEach(function(x){ if(String(x.date) >= String(b.date) && cleanTwice(x) && x.bpm > best.bpm) best = {bpm:x.bpm, date:x.date, src:"clean"}; });
    return best;
  }
  // tempo the next session uses, with where it came from: the last approved change since the baseline,
  // else clean max − 20, else the parent rudiment's working tempo − 10, else 60
  function workTempoInfo(st, id, depth){
    depth = depth || 0;
    var b = latestBaseline(st, id), ch = changes(st, id).filter(function(x){ return !b || String(x.date) >= String(b.date); });
    if(ch.length) return {bpm:ch[ch.length-1].to, basis:"approved-change"};
    var cm = cleanMax(st, id);
    if(cm) return {bpm:Math.max(40, cm.bpm - PLAN.RAISE.workBelowMax), basis:"clean-max"};
    var r = rud(id);
    if(r && r.parent && depth < 4) return {bpm:Math.max(50, workTempoInfo(st, r.parent, depth+1).bpm - 10), basis:"parent", parent:r.parent};
    return {bpm:60, basis:"default"};
  }
  function workTempo(st, id){ return workTempoInfo(st, id).bpm; }

  /* ---------- the raise rule (suggest only; Paul approves) ---------- */
  function stepFor(gap){ var s = PLAN.RAISE.steps; for(var i=0;i<s.length;i++) if(gap > s[i].gapOver) return s[i].by; return 2; }
  function reasonName(id){ for(var i=0;i<PLAN.REASONS.length;i++) if(PLAN.REASONS[i].id === id) return PLAN.REASONS[i].name; return id; }
  function previousResult(st, r, nowIso){
    var all = results(st, r.rud).filter(function(x){ return x._id !== r.id && x.rating && String(x.date) <= String(r.date || nowIso); });
    return all.length ? all[all.length-1] : null;
  }
  // r: {rud, subdiv, bpm, rating, why[], reps, id?}. Returns {kind:"raise"|"down"|"stay"|"stop", ...}
  function suggest(st, r, prior, nowIso){
    var why = r.why || [];
    if(why.indexOf("pain") >= 0) return {kind:"stop", text:"כאב: עוצרים להיום. כאב שלא עובר עד הבוקר, או נימול ועקצוץ, הם סימן לפנות לרופא."};
    if(r.rating === "broke") return {kind:"down", from:r.bpm, to:Math.max(30, r.bpm - PLAN.RAISE.downBy), text:"נשבר ← מציע לרדת ל־"+Math.max(30, r.bpm - PLAN.RAISE.downBy)};
    if(why.length) return {kind:"stay", text:"נשארים ב־"+r.bpm+": לא מעלים כשיש "+why.map(reasonName).join(", ")};
    if(r.rating === "ok") return {kind:"stay", text:"סביר ← נשארים ב־"+r.bpm+" בפעם הבאה"};
    if(r.rating !== "clean") return null;
    prior = prior === undefined ? previousResult(st, r, nowIso) : prior;
    var two = (+r.reps || 0) >= 2 || (prior && prior.rating === "clean" && !(prior.why && prior.why.length) && +prior.bpm === +r.bpm);
    if(!two) return {kind:"stay", text:"נקי ← עוד חזרה נקייה אחת באותו קצב ומציעים להעלות"};
    var cm = cleanMax(st, r.rud), ceiling = cm ? Math.max(cm.bpm, r.bpm) : r.bpm, by = stepFor(ceiling - r.bpm);
    if(cm && r.bpm < cm.bpm) by = stepFor(cm.bpm - r.bpm);
    return {kind:"raise", from:r.bpm, to:r.bpm + by, by:by, text:"נקי פעמיים ברצף ← מציע להעלות ל־"+(r.bpm + by)};
  }
  function approvedFor(st, r){ return !!r && changes(st, r.rud).some(function(x){ return x.basedOn && x.basedOn === r.id; }); }

  return {
    list:list, baselines:baselines, planStart:planStart, stage:stage, planMonth:planMonth, doneWorkouts:doneWorkouts,
    rotation:rotation, checkRud:checkRud, weekKeys:weekKeys, weekDays:weekDays, subdivOf:subdivOf, latestBaseline:latestBaseline,
    results:results, changes:changes, cleanTwice:cleanTwice, cleanMax:cleanMax, workTempoInfo:workTempoInfo,
    workTempo:workTempo, stepFor:stepFor, reasonName:reasonName, previousResult:previousResult, suggest:suggest,
    approvedFor:approvedFor
  };
}

if(typeof module === "object" && module && module.exports) module.exports = {make:make};
else { root.RT = root.RT || {}; root.RT.tempoCore = make; }
})(typeof window !== "undefined" ? window : this);
