/* Tempo Studio rules as pure functions over the record store {b, k, t, w, r, h, y, a, u, g} (shapes: js/studio.js).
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
  // stage = 1 + approved stage advances ("g" records, kind "advance"); no longer by months
  function stageInfo(st){
    var n = 1, since = planStart(st);
    list(st, "g").forEach(function(g){ if(g.kind === "advance" && +g.to >= 1 && +g.to <= 4){ n = +g.to; since = g.date; } });
    return {n:n, since:since, stage:PLAN.STAGES[n-1]};
  }
  function stage(st){ return stageInfo(st).stage; }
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
  function undos(st, id){ return list(st, "u").filter(function(x){ return !id || x.rud === id; }); }
  function undoneSet(st){ var o = {}; list(st, "u").forEach(function(u){ if(u.targetId) o[u.targetId] = u; }); return o; }
  // current clean max: the latest baseline, raised ONLY by clean results played later: a block played clean twice
  // ("k", two 16-bar reps) or two clean 16-bar runs in a row at the same tempo ("r", the streak rule). An approved
  // new-record raise ("שיא חדש") moves the WORKING tempo only; the max follows once that tempo is played clean twice.
  // `until` (ISO) limits the records to a point in time.
  function cleanMax(st, id, until){
    var bs = baselines(st, id).filter(function(x){ return !until || String(x.date) <= String(until); });
    var b = bs.length ? bs[bs.length-1] : null; if(!b) return null;
    var best = {bpm:b.bpm, date:b.date, src:"baseline"};
    function ok(x){ return String(x.date) >= String(b.date) && (!until || String(x.date) <= String(until)); }
    results(st, id).forEach(function(x){ if(ok(x) && cleanTwice(x) && x.bpm > best.bpm) best = {bpm:x.bpm, date:x.date, src:"clean"}; });
    var rs = runs(st, id).filter(ok);
    for(var i = 1; i < rs.length; i++){
      var a = rs[i-1], c = rs[i];
      if(cleanRun(a) && cleanRun(c) && +a.bpm === +c.bpm && +c.bpm > best.bpm) best = {bpm:+c.bpm, date:c.date, src:"clean-runs"};
    }
    return best;
  }
  // tempo events since the latest baseline, oldest first: changes (auto or approved, "t") and undos ("u")
  function tempoEvents(st, id){
    var b = latestBaseline(st, id), since = b ? String(b.date) : "";
    var ev = changes(st, id).map(function(x){ return {type:"change", date:x.date, rec:x}; })
      .concat(undos(st, id).map(function(x){ return {type:"undo", date:x.date, rec:x}; }))
      .filter(function(e){ return String(e.date) >= since; });
    return ev.sort(function(a,b){ return String(a.date) < String(b.date) ? -1 : String(a.date) > String(b.date) ? 1 : 0; });
  }
  // the tempo the last event left behind: a change sets `to`, an undo goes back to `revertsTo`
  function effectiveTempo(st, id){
    var cur = null;
    tempoEvents(st, id).forEach(function(e){
      var x = e.rec;
      if(e.type === "change" && +x.to > 0) cur = {bpm:+x.to, basis:x.auto ? "auto-change" : "approved-change", id:x._id, date:x.date, rec:x};
      else if(e.type === "undo" && +x.revertsTo > 0) cur = {bpm:+x.revertsTo, basis:"undo", id:x._id, date:x.date, rec:x};
    });
    return cur;
  }
  // tempo the next block uses, with where it came from: the latest tempo change or undo since the baseline,
  // else clean max − 20, else the parent rudiment's working tempo − 10, else 60
  function workTempoInfo(st, id, depth){
    depth = depth || 0;
    var ef = effectiveTempo(st, id);
    if(ef) return {bpm:ef.bpm, basis:ef.basis};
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

  /* ---------- hybrid tempo logic (direction C) ---------- */
  // per-run records ("r"): {rud, bpm, bars, rating, clean, why[], date}. The clean-run streak is derived: trailing runs
  // of this rudiment after its latest tempo event, clean with no reason, 16 bars, at the same tempo. A skip is not a run.
  function runs(st, id){ return list(st, "r").filter(function(x){ return !id || x.rud === id; }); }
  function cleanRun(x){ return !!x && x.rating === "clean" && !(x.why && x.why.length) && (+x.bars || 0) >= PLAN.ADAPTIVE.bars; }
  // `extra`: a run not stored yet (the one being rated); added when its id is not in `st`
  function streak(st, id, extra){
    var ev = tempoEvents(st, id), since = ev.length ? String(ev[ev.length-1].date) : "";
    var rs = runs(st, id);
    if(extra && extra.rud === id && !rs.some(function(x){ return x._id === extra.id; })) rs = rs.concat([extra]);
    rs = rs.filter(function(x){ return String(x.date) > since; });
    var n = 0, bpm = null;
    for(var i = rs.length - 1; i >= 0; i--){
      var x = rs[i];
      if(!cleanRun(x)) break;
      if(bpm == null) bpm = +x.bpm; else if(+x.bpm !== bpm) break;
      n++;
    }
    return {n:n, bpm:bpm};
  }
  var BLOCKERS = ["tension","weak","stops"];
  // run: the run just played (already in `st`). Returns
  //   {kind:"stop"} pain → stop for today | {kind:"down", auto:true} broke → −5 now, streak reset
  //   {kind:"stay"} reasons / "סביר" / one clean run | {kind:"raise", auto, need:null|"jump"|"record"}
  // AUTO: raises of 2 or 4 that stay ≤ clean max, and every drop. NEEDS APPROVAL: a jump of 8, anything above clean max.
  function decide(st, run){
    var why = (run.why || []).map(String), bpm = +run.bpm, R = PLAN.RAISE;
    if(why.indexOf("pain") >= 0) return {kind:"stop", reason:"pain", text:"כאב: עוצרים להיום. כאב שלא עובר עד הבוקר, או נימול ועקצוץ, הם סימן לפנות לרופא."};
    if(run.rating === "broke"){
      var to = Math.max(30, bpm - R.downBy);
      return {kind:"down", auto:true, from:bpm, to:to, by:bpm - to, reason:"broke", streak:0,
        title:"הטמפו ירד מ־" + bpm + " ל־" + to, text:"נשבר ← יורדים " + R.downBy + " ומתחילים לספור מחדש",
        checks:["נשבר ב־" + bpm, "הרצף התאפס"]};
    }
    var blocked = why.filter(function(w){ return BLOCKERS.indexOf(w) >= 0; });
    if(blocked.length) return {kind:"stay", reason:"reasons", text:"נשארים ב־" + bpm + ": לא מעלים כשיש " + blocked.map(reasonName).join(", ")};
    if(run.rating === "ok") return {kind:"stay", reason:"ok", text:"סביר ← נשארים ב־" + bpm};
    if(run.rating !== "clean") return null;
    var s = streak(st, run.rud, run).n;
    if(s < 2) return {kind:"stay", reason:"streak", streak:s, text:"נקי ← עוד ריצה נקייה אחת ב־" + bpm + " ועולים"};
    var cm = cleanMax(st, run.rud), ceil = cm ? +cm.bpm : bpm, by = stepFor(ceil - bpm), up = bpm + by;
    var record = up > ceil, jump = by >= 8, need = record ? "record" : jump ? "jump" : null;
    var d = {kind:"raise", auto:!need, need:need, from:bpm, to:up, by:by, reason:"clean-twice", streak:s, cleanMax:ceil,
      checks:["2 חזרות נקיות של 16 תיבות", "בלי מתח", "בלי עצירות", "בלי כאב"]};
    if(need === "record"){
      d.tag = "דורש אישור · שיא חדש"; d.title = "להעלות מ־" + bpm + " ל־" + up + "?";
      d.text = "נקי פעמיים ב־" + bpm + " ← להעלות ל־" + up + ", מעל המקסימום הנקי";
      d.note = "עד המקסימום הנקי (" + ceil + ") הטמפו עולה לבד; מעליו זה שיא חדש ומחכה לאישור";
    } else if(need === "jump"){
      d.tag = "דורש אישור · קפיצה של " + by; d.title = "לקפוץ מ־" + bpm + " ל־" + up + "?";
      d.text = "נקי פעמיים ב־" + bpm + " ← לקפוץ ל־" + up + " (רחוק מהמקסימום הנקי " + ceil + ")";
      d.note = "צעדים של 2 או 4 עולים לבד; קפיצה של 8 מחכה לאישור";
    }
    else { d.title = "הטמפו עלה מ־" + bpm + " ל־" + up; d.text = "נקי פעמיים ב־" + bpm + " ← עולים " + by + ", עדיין מתחת למקסימום הנקי " + ceil; }
    return d;
  }

  /* ---------- hands ---------- */
  function handMax(st, rud){
    var o = {R:null, L:null};
    list(st, "h").forEach(function(x){ if((x.rud || "single") === (rud || "single") && (x.hand === "R" || x.hand === "L") && +x.bpm > 0) o[x.hand] = {bpm:+x.bpm, date:x.date}; });
    return o;
  }
  // hand gap: per-hand max when both hands were recorded, else single clean max − weak-hand clean max
  function handGap(st){
    var h = handMax(st, "single");
    if(h.R && h.L) return {gap:Math.abs(h.R.bpm - h.L.bpm), a:Math.max(h.R.bpm, h.L.bpm), b:Math.min(h.R.bpm, h.L.bpm), source:"hands"};
    var s = cleanMax(st, "single"), w = cleanMax(st, "weak");
    if(!s || !w) return null;
    return {gap:+s.bpm - +w.bpm, a:+s.bpm, b:+w.bpm, source:"weak"};
  }

  /* ---------- session builder ---------- */
  // largest-remainder split of `pool` minutes by score; every block gets at least `min`. When the pool can't hold
  // them all, the lowest scores drop out. Pure: returns whole minutes in the input order (0 = dropped).
  function allocateMinutes(scores, pool, min){
    var n = scores.length, out = scores.map(function(){ return 0; });
    var idx = scores.map(function(s, i){ return i; }).filter(function(i){ return +scores[i] > 0; })
      .sort(function(a, b){ return scores[b] - scores[a] || a - b; });
    while(idx.length && idx.length * min > pool) idx.pop();
    if(!idx.length) return out;
    var fixed = {}, active = idx.slice(), share = {};
    for(;;){
      var rest = pool - min * Object.keys(fixed).length, tot = active.reduce(function(a, i){ return a + +scores[i]; }, 0), low = [];
      active.forEach(function(i){ share[i] = tot > 0 ? scores[i] / tot * rest : 0; if(share[i] < min) low.push(i); });
      if(!low.length || low.length === active.length){
        if(low.length){ low.forEach(function(i){ fixed[i] = 1; }); active = []; }
        break;
      }
      low.forEach(function(i){ fixed[i] = 1; });
      active = active.filter(function(i){ return !fixed[i]; });
    }
    Object.keys(fixed).forEach(function(i){ out[i] = min; });
    var left = pool - min * Object.keys(fixed).length;
    active.forEach(function(i){ out[i] = Math.floor(share[i]); left -= out[i]; });
    active.slice().sort(function(a, b){ return (share[b] - Math.floor(share[b])) - (share[a] - Math.floor(share[a])) || scores[b] - scores[a] || a - b; })
      .forEach(function(i){ if(left > 0){ out[i]++; left--; } });
    if(left > 0 && idx.length) out[idx[0]] += left;   // only when every block was fixed at the minimum
    return out;
  }
  function strengthOf(st, id){ var cm = cleanMax(st, id); return cm ? {v:+cm.bpm, measured:true} : {v:workTempo(st, id) + PLAN.RAISE.workBelowMax, measured:false}; }
  // rudiment blocks with scores and Hebrew "why" lines; minutes by allocateMinutes
  function rudimentPlan(st, n){
    var A = PLAN.ADAPTIVE, pool = A.total - A.warmMin - A.techMin - A.coolMin;
    var ids = (A.pool[n] || A.pool[1]).filter(function(id){ return PLAN.RUD[id]; });
    var all = ids.map(function(id){ var s = strengthOf(st, id); return {rud:id, v:s.v, measured:s.measured, s16:subdivOf(id) === PLAN.S16}; });
    var s16 = all.filter(function(x){ return x.s16; });
    var leader = s16.slice().sort(function(a, b){ return b.v - a.v || (a.rud === "single" ? -1 : b.rud === "single" ? 1 : 0); })[0] || null;
    var c = all.filter(function(x){ return !leader || x.rud !== leader.rud; });
    var hg = handGap(st);
    c.forEach(function(x){ x.score = x.s16 && leader ? leader.v - x.v + A.scorePlus : A.eighthScore; x.chips = []; });
    var weakest = c.filter(function(x){ return x.s16; }).sort(function(a, b){ return a.v - b.v; })[0];
    if(weakest){ weakest.score = Math.round(weakest.score * A.weakestX * 10) / 10; weakest.weakest = true; weakest.chips.push("הכי חלש"); }
    c.forEach(function(x){
      if(x.rud === "weak" && hg && hg.gap >= A.handGapFrom){ x.score += A.handGapBonus; x.hand = true; x.chips.push("פער ידיים"); }
    });
    var mins = allocateMinutes(c.map(function(x){ return x.score; }), pool, A.minBlock);
    c.forEach(function(x, i){ x.min = mins[i]; });
    var lname = leader ? (PLAN.RUD[leader.rud].name.split(" ")[0]) : "";
    c.forEach(function(x){
      var gap = leader ? leader.v - x.v : 0;
      if(!x.s16) x.why = PLAN.RUD[x.rud].name + " בשמיניות לא ניתן להשוואה ← משקל קבוע";
      else if(x.hand) x.why = "היד החלשה ב־" + x.v + " מול " + (hg.source === "hands" ? hg.a : leader.v) + ": פער ידיים של " + hg.gap + " ← בלוק משלה";
      else if(x.weakest) x.why = "הכי חלש: " + x.v + " מול " + lname + " " + leader.v + ", פער של " + gap + " ← הכי הרבה זמן";
      else x.why = x.v + " מול " + lname + " " + leader.v + ", פער של " + gap;
      if(!x.measured) x.why += " (הערכה, עוד לא נמדד)";
    });
    var blocks = c.filter(function(x){ return x.min > 0; }).sort(function(a, b){ return b.score - a.score; });
    return {pool:pool, leader:leader, handGap:hg, blocks:blocks, dropped:c.filter(function(x){ return !x.min; }).map(function(x){ return x.rud; })};
  }
  function part(id, bpm, extra){ return Object.assign({rud:id, bpm:Math.max(20, Math.min(300, Math.round(bpm))), subdiv:subdivOf(id)}, extra || {}); }
  // today's 30-minute session: warm-up 4, technique 3, rudiment blocks (the pool, by need), cool-down 3
  function buildSession(st, now){
    var A = PLAN.ADAPTIVE, rot = rotation(st), si = stageInfo(st), rp = rudimentPlan(st, si.n), blocks = [];
    var cmS = cleanMax(st, "single");
    blocks.push({id:"warmup", kind:"warmup", title:"חימום", min:A.warmMin, what:"סינגלים בחצי מהקצב הנקי שלך, רפוי לגמרי", chips:[],
      why:cmS ? "חצי מהמקסימום הנקי של הסינגל (" + cmS.bpm + ")" : "קצב נוח, עוד אין מקסימום נקי",
      parts:[part("single", cmS ? Math.max(40, Math.round(cmS.bpm / 2)) : 50)]});
    blocks.push({id:"technique", kind:"technique", title:"טכניקה", min:A.techMin, chips:[],
      what:"סוג מכה אחד מתוך Stick Control, בקצב איטי. מצלמים או מסתכלים במראה", why:"סוג המכה של היום, מתחלף כל אימון",
      parts:[{rud:null, label:rot.technique, bpm:A.techBpm, subdiv:PLAN.S8}]});
    rp.blocks.forEach(function(x){
      var wt = workTempoInfo(st, x.rud);
      blocks.push({id:"rudiment", kind:"rudiment", title:PLAN.RUD[x.rud].name, min:x.min, score:x.score, chips:x.chips, why:x.why,
        what:"16 תיבות בכל ריצה. שתי ריצות נקיות ברצף באותו קצב ← הטמפו עולה", tempoBasis:wt.basis,
        parts:[part(x.rud, wt.bpm, {bars:A.bars, runs:true})]});
    });
    blocks.push({id:"cooldown", kind:"cooldown", title:"קירור", min:A.coolMin, chips:[], what:"סינגלים איטיים ורפויים, ו־30 שניות מתיחה לכל כיוון של שורש היד",
      why:"יורדים לאט ומשחררים את הידיים", parts:[{rud:"single", label:"סינגלים איטיים ומתיחות", bpm:A.coolBpm, subdiv:PLAN.S8}]});
    blocks.forEach(function(b){ b.parts.forEach(function(p){ p.sec = Math.round(b.min * 60 / b.parts.length); }); });
    return {mode:"hybrid", rot:rot, stage:si.stage, stageSince:si.since, blocks:blocks, minutes:A.total,
      pool:rp.pool, leader:rp.leader ? rp.leader.rud : null, handGap:rp.handGap, dropped:rp.dropped};
  }

  /* ---------- stage advance (performance based) ---------- */
  function earliestBaseline(st, id){ var b = baselines(st, id); return b.length ? b[0] : null; }
  // the reference each core rudiment must beat: its clean max when the stage started (stage 1: its first baseline)
  function stageRef(st, id, si){
    if(si.n === 1){ var e = earliestBaseline(st, id); return e ? +e.bpm : null; }
    var cm = cleanMax(st, id, si.since); if(cm) return +cm.bpm;
    var e2 = earliestBaseline(st, id); return e2 ? +e2.bpm : null;
  }
  function stageAdvance(st, now){
    var si = stageInfo(st), gate = PLAN.STAGE_GATES[si.n];
    if(!gate) return {n:si.n, stage:si.stage, since:si.since, gate:null, rows:[], allMet:false, suggest:false, last:true};
    var rows = gate.core.map(function(id){
      var ref = stageRef(st, id, si), cm = cleanMax(st, id), cur = cm ? +cm.bpm : null;
      var gain = ref != null && cur != null ? cur - ref : null;
      return {rud:id, name:PLAN.RUD[id] ? PLAN.RUD[id].name : id, base:ref, now:cur, gain:gain, met:gain != null && gain >= gate.gain};
    });
    var hg = handGap(st), handsMet = !!hg && hg.gap <= gate.handGap;
    var days = si.since ? Math.floor((now - new Date(si.since).getTime()) / 864e5) : 0, daysMet = !!si.since && days >= gate.minDays;
    var allMet = rows.every(function(r){ return r.met; }) && handsMet && daysMet;
    var defer = null;
    list(st, "g").forEach(function(g){ if(g.kind === "defer" && +g.stage === si.n && String(g.date) >= String(si.since || "")) defer = g; });
    var deferred = !!defer && new Date(defer.until).getTime() > now;
    return {n:si.n, stage:si.stage, since:si.since, gate:gate, rows:rows,
      hands:{gap:hg ? hg.gap : null, a:hg ? hg.a : null, b:hg ? hg.b : null, source:hg ? hg.source : null, met:handsMet, max:gate.handGap},
      days:{n:days, min:gate.minDays, met:daysMet}, allMet:allMet, deferredUntil:deferred ? defer.until : null,
      suggest:allMet && !deferred, next:PLAN.STAGES[si.n] || null};
  }

  /* ---------- block completions: the manual «סמן כהושלם» window ---------- */
  // Paul's calendar day ("YYYY-MM-DD") in Asia/Jerusalem, whatever the device's zone
  var jerFmt = null;
  try{ jerFmt = new Intl.DateTimeFormat("en-CA", {timeZone:"Asia/Jerusalem", year:"numeric", month:"2-digit", day:"2-digit"}); }catch(e){}
  function jerusalemDay(t){
    var d = new Date(typeof t === "number" ? t : String(t)); if(isNaN(d.getTime())) return null;
    if(!jerFmt) return d.toISOString().slice(0, 10);
    var o = {}; jerFmt.formatToParts(d).forEach(function(p){ o[p.type] = p.value; });
    return o.year + "-" + o.month + "-" + o.day;
  }
  function dayDiff(a, b){   // b − a in whole days, for "YYYY-MM-DD" keys
    function u(k){ var p = String(k).split("-"); return Date.UTC(+p[0], +p[1] - 1, +p[2]); }
    return Math.round((u(b) - u(a)) / 864e5);
  }
  var MANUAL_DAYS = 2;     // today and the previous 2 days, never older, never in the future
  function manualDays(todayKey){ var out = []; for(var i = 0; i <= MANUAL_DAYS; i++){ var p = String(todayKey).split("-"); out.push(new Date(Date.UTC(+p[0], +p[1] - 1, +p[2]) - i * 864e5).toISOString().slice(0, 10)); } return out; }
  function canMarkManual(day, todayKey){
    if(!/^\d{4}-\d{2}-\d{2}$/.test(String(day)) || !/^\d{4}-\d{2}-\d{2}$/.test(String(todayKey))) return false;
    var d = dayDiff(day, todayKey); return d >= 0 && d <= MANUAL_DAYS;
  }

  return {
    jerusalemDay:jerusalemDay, dayDiff:dayDiff, manualDays:manualDays, canMarkManual:canMarkManual, MANUAL_DAYS:MANUAL_DAYS,
    list:list, baselines:baselines, planStart:planStart, stage:stage, stageInfo:stageInfo, planMonth:planMonth, doneWorkouts:doneWorkouts,
    rotation:rotation, checkRud:checkRud, weekKeys:weekKeys, weekDays:weekDays, subdivOf:subdivOf, latestBaseline:latestBaseline,
    results:results, changes:changes, cleanTwice:cleanTwice, cleanMax:cleanMax, workTempoInfo:workTempoInfo,
    workTempo:workTempo, stepFor:stepFor, reasonName:reasonName, previousResult:previousResult, suggest:suggest,
    approvedFor:approvedFor, undos:undos, tempoEvents:tempoEvents, effectiveTempo:effectiveTempo, runs:runs,
    cleanRun:cleanRun, streak:streak, decide:decide, handMax:handMax, handGap:handGap, allocateMinutes:allocateMinutes,
    rudimentPlan:rudimentPlan, buildSession:buildSession, stageAdvance:stageAdvance
  };
}

if(typeof module === "object" && module && module.exports) module.exports = {make:make};
else { root.RT = root.RT || {}; root.RT.tempoCore = make; }
})(typeof window !== "undefined" ? window : this);
