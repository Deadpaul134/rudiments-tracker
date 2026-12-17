/* Tempo Studio engines: the 30-minute session (block by block) and the guided baseline test.
   Timing is Date.now()-based on a 200 ms tick, so it survives background tabs and runs under a fake clock.
   Bars are counted from play time at the current tempo (a tempo change restarts the rep count). */
(function(){
"use strict";
var RT = window.RT, PLAN = RT.PLAN, S = RT.studio, metro = RT.metro;
var TICK = 200, COUNT_IN = 4, BEATS = 4;
function barMs(bpm){ return BEATS * 60000 / bpm; }
function subN(subdiv){ return subdiv === PLAN.S8 ? 2 : subdiv === PLAN.S16 ? 4 : 1; }
var fns = [];
function emit(){ fns.forEach(function(f){ try{ f(); }catch(e){ console.error(e); } }); }

/* ======================= session ======================= */
/* Adaptive session (direction C): warm-up, technique, rudiment blocks by need, cool-down (js/tempo-core.js buildSession).
   Rudiment blocks are played in 16-bar RUNS: after each run Paul rates it, the hybrid rule decides (auto raise ≤ clean
   max / auto drop / needs approval / stay / stop), and the next run starts at the new tempo until the block's time is
   used. Every block is saved as completed ("a") the moment it ends; "דלג על בלוק" ("y") works on every block. */
var P = {phase:"idle", steps:[], i:0, plan:null, id:"", startedAt:"", bpm:0, elapsed:0, bars:0, last:0, paused:false,
  restLeft:0, restHold:false, restKind:"", rec:null, run:null, dec:null, runs:[], results:[], why:[], stopped:"", resumed:0, sugg:null};
var timer = null;

function flatten(plan){
  var out = [];
  plan.blocks.forEach(function(b, bi){
    b.parts.forEach(function(p, pi){
      out.push(Object.assign({}, p, {block:b.kind || b.id, title:b.title, what:b.what, why:b.why, chips:b.chips || [], bi:bi, pi:pi,
        pn:b.parts.length, bn:plan.blocks.length, key:S.blockKey(b), planSec:p.sec}));
    });
  });
  return out;
}
function cur(){ return P.steps[P.i] || null; }
function runMs(s){ return barMs(P.bpm) * (s.bars || 16); }
function begin(){
  stopTimer(); metro.stop(true);
  var plan = S.todaySession(), prog = S.todayProgress(), steps = flatten(plan);
  // time moved by today's earlier skips goes to its rudiment block (when that block is still open)
  Object.keys(prog).forEach(function(k){
    var g = prog[k]; if(g.status !== "skipped" || !g.movedTo || !g.remainingSec) return;
    steps.forEach(function(s){ if(s.key === g.movedTo && !prog[s.key]) s.sec += g.remainingSec; });
  });
  // resume: today's first block that is neither completed nor skipped
  var i0 = 0; while(i0 < steps.length && prog[steps[i0].key]) i0++;
  if(i0 >= steps.length) i0 = 0;
  P = {phase:"ready", steps:steps, i:i0, plan:plan, id:S.uid("w_"), startedAt:S.iso(), bpm:0, elapsed:0, bars:0, last:0,
    paused:false, restLeft:0, restHold:false, restKind:"", rec:null, run:null, dec:null, runs:[], prevRuns:[], results:[], why:[], stopped:"", resumed:i0, sugg:null};
  setupStep();
  emit();
  return P;
}
function setupStep(){
  var s = cur(); if(!s) return;
  if(s.runs) s.bpm = S.workTempo(s.rud);     // a tempo change earlier today flows into the block
  P.bpm = s.bpm; P.elapsed = 0; P.bars = 0; P.rec = null; P.run = null; P.dec = null; P.sugg = null; P.why = []; P.runs = []; P.restKind = "";
  P.prevRuns = s.runs ? todaysRuns(s.rud) : [];
  metro.setBpm(P.bpm); metro.setSub(subN(s.subdiv));
}
// runs of this rudiment already played today (an earlier, interrupted session or a resume): they count toward the
// streak, so the run counter and the runs strip show them too
function todaysRuns(rud){
  var day = S.pDay();
  return S.list("r").filter(function(x){ return x.rud === rud && x.block === "rudiment" && S.pDay(x.date) === day; })
    .map(function(x){ return {bpm:+x.bpm, rating:x.rating || null, clean:!!x.clean, bars:+x.bars || 0, why:(x.why || []).slice()}; });
}
function startStep(){
  var s = cur(); if(!s) return;
  P.phase = "countin"; P.paused = false; P.bars = 0;
  metro.setBpm(P.bpm); metro.setSub(subN(s.subdiv));
  countIn();
  RT.keepAwake(true);
  startTimer(); emit();
}
// the count-in bar, then play. Used by a new run/block and by a resume that comes back into the count-in (a pause
// during the count-in stops the metronome, and its onReady with it; without a fresh one the session stayed in
// "ספירה…" for good and the timer never moved).
function countIn(){
  P.countEnd = RT.now() + COUNT_IN * 60000 / P.bpm;
  metro.start({countIn:COUNT_IN, onReady:playNow});
}
function playNow(){ if(P.phase !== "countin" || P.paused) return; P.phase = "play"; P.last = RT.now(); emit(); }
function startTimer(){ if(!timer) timer = setInterval(tick, TICK); }
function stopTimer(){ clearInterval(timer); timer = null; }
function tick(){
  var now = RT.now();
  // safety net: the count-in is over by the clock but its onReady never came → play anyway
  if(P.phase === "countin" && !P.paused && P.countEnd && now >= P.countEnd + 1500) playNow();
  if(P.phase === "play" && !P.paused){
    var s = cur(), dt = Math.max(0, now - (P.last || now));
    P.last = now; P.elapsed += dt; P.bars += dt / barMs(P.bpm);
    if(s.runs && P.bars >= s.bars) endRun();
    else if(P.elapsed >= s.sec * 1000) endStep();
    emit();
  } else if(P.phase === "rest" && !P.restHold){
    var left = P.restLeft - (now - (P.last || now)); P.last = now;
    P.restLeft = Math.max(0, left);
    if(P.restLeft <= 0) next();
    else emit();
  } else P.last = now;
}
function setBpm(v){ P.bpm = RT.clampBpm(v); metro.setBpm(P.bpm); P.bars = 0; }
function adjust(d){
  if(P.phase !== "ready" && P.phase !== "countin" && P.phase !== "play") return;
  setBpm(P.bpm + d); emit();
}
function togglePause(){
  if(P.phase === "ready"){ startStep(); return; }
  if(P.phase === "rest"){ next(); return; }
  if(P.phase !== "play" && P.phase !== "countin") return;
  if(P.paused){
    P.paused = false; P.last = RT.now();
    if(P.phase === "countin") countIn();          // paused during the count-in: count in again, then play
    else metro.start({countIn:0});
  }
  else { P.paused = true; metro.stop(true); }
  emit();
}
function restFor(){ return (RT.settings.restSec || 15) * 1000; }
function isLast(){ return P.i >= P.steps.length - 1; }
// the block is over: saved as completed right away ("a"), before any rating
function blockDone(s){
  if(s.doneSaved) return;
  s.doneSaved = true;
  S.recordBlockDone({block:s.block, key:s.key, rud:s.rud, session:P.id, plannedSec:s.sec, actualSec:P.elapsed / 1000});
}
// rudiment block summary ("k", as before): last tempo, last rating, reps = trailing clean runs at that tempo
function blockSummary(s){
  if(!s.runs || s.sumSaved) return;
  s.sumSaved = true;
  var rated = P.runs.filter(function(r){ return r.rating; }), last = rated[rated.length - 1] || null, reps = 0;
  for(var i = rated.length - 1; i >= 0; i--){ if(rated[i].clean && last && rated[i].bpm === last.bpm) reps++; else break; }
  var d = {date:S.iso(), session:P.id, day:P.plan.rot.day, stage:P.plan.stage.n, block:"rudiment", part:0, rud:s.rud, subdiv:s.subdiv,
    bpm:last ? last.bpm : P.bpm, rating:last ? last.rating : null, why:last ? last.why.slice() : [], reps:reps, runs:P.runs.length,
    min:Math.round(P.elapsed / 600) / 100, src:"studio"};
  S.put("k", P.id + "|" + s.bi + "." + s.pi, d);
  P.results.push({block:s.block, title:s.title, rud:s.rud, bpm:d.bpm, rating:d.rating, why:d.why, status:"done", runs:P.runs.length});
}
// one 16-bar run of a rudiment block is over: rest, rate, decide
function endRun(){
  var s = cur();
  metro.stop(true); RT.chime("mark");
  P.phase = "rest"; P.restKind = "run"; P.restLeft = restFor(); P.restHold = false; P.last = RT.now(); P.why = []; P.dec = null;
  P.run = {id:S.uid("r_"), rud:s.rud, block:"rudiment", session:P.id, bpm:P.bpm, subdiv:s.subdiv, bars:s.bars, rating:null, clean:false, why:[], date:S.iso()};
  P.blockOver = P.elapsed + runMs(s) * 0.5 >= s.sec * 1000;
  if(P.blockOver) blockDone(s);
  emit();
}
// a timed block ran out (warm-up, technique, cool-down, or a rudiment block in the middle of a run)
function endStep(){
  metro.stop(true); RT.chime("end");
  var s = cur();
  P.phase = "rest"; P.restKind = "block"; P.restLeft = restFor(); P.restHold = false; P.last = RT.now(); P.why = []; P.dec = null;
  blockDone(s);
  if(s.runs){ blockSummary(s); P.rec = null; }
  else {
    // logged as soon as it ends (rating null until Paul taps one)
    P.rec = {id:P.id + "|" + s.bi + "." + s.pi, date:S.iso(), session:P.id, day:P.plan.rot.day, stage:P.plan.stage.n,
      block:s.block, part:s.pi, rud:s.rud || "", subdiv:s.subdiv, bpm:P.bpm, rating:null, why:[], reps:0,
      min:Math.round(P.elapsed / 600) / 100, src:"studio"};
    writeRec();
  }
  if(isLast()) P.restLeft = Infinity;   // last block: wait for the rating / "סיום"
  emit();
}
function writeRec(){ var r = P.rec; if(!r) return; var d = Object.assign({}, r); delete d.id; S.put("k", r.id, d); }
function rate(rating){
  if(P.phase !== "rest" || !RT.RATINGS[rating]) return;
  if(P.restKind === "run" && P.run){ P.run.rating = rating; P.run.why = P.why.slice(); rethinkRun(); emit(); return; }
  if(!P.rec) return;
  P.rec.rating = rating; P.rec.why = P.why.slice(); writeRec();
  rethinkBlock(); emit();
}
function toggleWhy(id){
  if(P.phase !== "rest") return;
  var i = P.why.indexOf(id); if(i >= 0) P.why.splice(i, 1); else P.why.push(id);
  if(P.restKind === "run" && P.run && P.run.rating){ P.run.why = P.why.slice(); rethinkRun(); }
  else if(P.rec && P.rec.rating){ P.rec.why = P.why.slice(); writeRec(); rethinkBlock(); }
  emit();
}
// a rating changed within the same rest: a change it already made goes back (an undo record, nothing deleted)
function revertDecision(){
  var d = P.dec;
  if(d && d.tId && !d.undone){ S.undo(d.tId); P.bpm = d.from; metro.setBpm(P.bpm); }
}
function rethinkRun(){
  var r = P.run; revertDecision(); P.dec = null; P.stopped = ""; P.restHold = false;
  if(!r || !r.rating) return;
  r.clean = r.rating === "clean" && !r.why.length;
  var d = S.decide(r); if(!d){ return; }
  d = Object.assign({}, d);
  if(d.kind === "stop"){ P.stopped = "pain"; P.restHold = true; }
  else if(d.auto){ d.tId = S.applyAuto(d, r); P.bpm = d.to; metro.setBpm(P.bpm); }
  else if(d.kind === "raise" && d.need){ P.restHold = true; }
  P.dec = d;
}
// non-run blocks: only pain matters (no tempo advice outside the rudiment runs)
function rethinkBlock(){
  var r = P.rec; P.dec = null; P.stopped = ""; P.restHold = false;
  if(r && r.why && r.why.indexOf("pain") >= 0){ P.dec = S.decide({rud:r.rud, bpm:r.bpm, rating:r.rating, why:r.why}); P.stopped = "pain"; P.restHold = true; }
}
function approve(){
  var d = P.dec; if(!d || d.kind !== "raise" || !d.need || d.approved || !P.run) return;
  d.tId = S.approveDecision(d, P.run); d.approved = true; P.bpm = d.to; metro.setBpm(P.bpm);
  P.restHold = false; P.last = RT.now();
  RT.toast("אושר: עובדים ב־" + d.to + " · המקסימום הנקי יעלה אחרי פעמיים נקי");
  emit();
}
function dismiss(){ var d = P.dec; if(!d || !d.need || d.approved) return; d.dismissed = true; P.restHold = false; P.last = RT.now(); emit(); }
function undoDecision(){
  var d = P.dec; if(!d || !d.auto || !d.tId || d.undone) return;
  S.undo(d.tId); d.undone = true; P.bpm = d.from; metro.setBpm(P.bpm);
  RT.toast("בוטל: חוזרים ל־" + d.from);
  emit();
}
function finalizeRun(){
  var r = P.run; if(!r) return;
  if(r.rating){ S.recordRun(r); }
  P.runs.push({bpm:r.bpm, rating:r.rating, clean:!!r.clean, bars:r.bars, why:r.why.slice()});
  P.run = null;
}
function next(){
  if(P.phase !== "rest" && P.phase !== "play" && P.phase !== "countin" && P.phase !== "ready") return;
  var s = cur();
  if(P.phase === "ready"){ startStep(); return; }
  if(P.phase === "play" || P.phase === "countin"){ endStep(); return; }
  if(P.restKind === "run"){
    finalizeRun();
    if(P.stopped){ blockDone(s); blockSummary(s); finish(false); return; }
    if(!P.blockOver){ P.dec = null; P.why = []; startStep(); return; }
    blockSummary(s);
  } else if(P.rec){
    P.results.push({block:s.block, title:s.title, rud:s.rud, bpm:P.rec.bpm, rating:P.rec.rating, why:P.rec.why, status:"done"});
    if(P.stopped){ finish(false); return; }
  }
  if(isLast()){ finish(true); return; }
  P.i++; setupStep(); startStep();
}
// "דלג על בלוק": works on every block, any phase. No tempo effect, not a run, the streak stays. The time left moves to
// the next rudiment block (never into the cool-down); after the last rudiment block the session goes on to the cool-down.
function skip(){
  var s = cur(); if(!s || P.phase === "idle" || P.phase === "done") return;
  if(P.phase === "rest" && P.restKind === "block"){ next(); return; }        // the block already ended (and was saved)
  if(P.phase === "rest" && P.restKind === "run"){
    finalizeRun();
    if(P.blockOver){ blockSummary(s); if(isLast()){ finish(true); return; } P.i++; setupStep(); metro.stop(true); P.phase = "ready"; emit(); return; }
  }
  metro.stop(true);
  var remaining = Math.max(0, Math.round(s.sec - P.elapsed / 1000)), movedTo = null;
  if(s.block !== "cooldown" && remaining > 0){
    for(var j = P.i + 1; j < P.steps.length; j++) if(P.steps[j].runs){ P.steps[j].sec += remaining; movedTo = P.steps[j].key; break; }
  }
  S.recordSkip({block:s.block, key:s.key, rud:s.rud, session:P.id, plannedSec:s.sec, remainingSec:remaining, movedTo:movedTo});
  if(s.runs && P.runs.length) blockSummary(s);
  P.results.push({block:s.block, title:s.title, rud:s.rud, bpm:P.bpm, rating:null, why:[], status:"skipped"});
  RT.toast(movedTo ? "דילגנו · " + Math.round(remaining / 60 * 10) / 10 + " דק׳ עברו לבלוק הבא" : "דילגנו על הבלוק");
  if(isLast()){ finish(true); return; }
  P.i++; setupStep(); P.phase = "ready"; P.paused = false;
  emit();
}
function finish(done){
  stopTimer(); metro.stop(true); RT.keepAwake(false);
  if(P.phase === "rest" && P.run) finalizeRun();
  var mins = Math.round((RT.now() - new Date(P.startedAt).getTime()) / 60000);
  var w = {date:P.startedAt, day:RT.ymd(new Date(P.startedAt)), rot:P.plan.rot.day, stage:P.plan.stage.n, done:!!done,
    endedAt:S.iso(), minutes:Math.max(0, mins), blocks:P.results.length, mode:"hybrid",
    skipped:P.results.filter(function(r){ return r.status === "skipped"; }).length};
  if(P.stopped) w.stopped = P.stopped;
  S.put("w", P.id, w);
  if(done) RT.chime("done");
  P.phase = done || P.stopped ? "done" : "idle";
  emit();
}
function stop(){
  if(P.phase === "idle" || P.phase === "done"){ P.phase = "idle"; emit(); return; }
  if(P.phase === "ready" && !P.results.length){ P.phase = "idle"; metro.stop(true); emit(); return; }
  finish(false);
}
// demo only (?demo=adaptive): pretend the current rudiment run was just played to the end
function demoRun(){
  var s = cur(); if(!s || !s.runs) return;
  P.phase = "play"; P.bars = s.bars; P.elapsed = Math.max(P.elapsed, runMs(s)); endRun(); stopTimer();
}
RT.session = {
  begin:begin, start:startStep, togglePause:togglePause, adjust:adjust, rate:rate, why:toggleWhy, approve:approve, dismiss:dismiss,
  undo:undoDecision, skip:skip, next:next, stop:stop, onChange:function(f){ fns.push(f); }, demoRun:demoRun,
  goto:function(i){ if(i < 0 || i >= P.steps.length) return; metro.stop(true); P.i = i; setupStep(); P.phase = "ready"; emit(); },
  state:function(){ return P; }, step:cur, active:function(){ return P.phase !== "idle" && P.phase !== "done"; },
  setBpm:function(v){ setBpm(v); emit(); }
};

/* ======================= baseline test ======================= */
var B = {phase:"idle"};
var bTimer = null, bFns = [];
function bEmit(){ bFns.forEach(function(f){ try{ f(); }catch(e){ console.error(e); } }); }
function bTest(){ return PLAN.BASELINE.tests[B.ti] || null; }
function bBegin(){
  metro.stop(true);
  B = {phase:"ready", ti:0, bpm:0, lastClean:null, hard:false, bars:0, elapsed:0, last:0, playing:false, results:[], confirmAt:0};
  bSetup(); bEmit(); return B;
}
function bSetup(){
  var t = bTest(); if(!t) return;
  B.bpm = t.start; B.lastClean = null; B.hard = false; B.bars = 0; B.phase = B.ti === 0 && B.phase === "ready" ? "ready" : "rung";
  metro.setBpm(B.bpm); metro.setSub(subN(S.subdivOf(t.rud)));
}
function bPlay(){
  if(B.playing){ B.playing = false; metro.stop(true); bEmit(); return; }
  if(B.phase === "ready") B.phase = "rung";
  if(B.phase !== "rung" && B.phase !== "confirm") return;
  B.playing = true; B.last = RT.now();
  metro.setBpm(B.bpm); metro.setSub(subN(S.subdivOf(bTest().rud)));
  metro.start({countIn:COUNT_IN});
  RT.keepAwake(true);
  if(!bTimer) bTimer = setInterval(bTick, TICK);
  bEmit();
}
function bTick(){
  var now = RT.now();
  if(B.playing){
    var before = B.bars;
    B.bars += Math.max(0, now - (B.last || now)) / barMs(B.bpm);
    var goal = B.phase === "confirm" ? PLAN.BASELINE.confirmBars * PLAN.BASELINE.confirmReps : PLAN.BASELINE.barsPerRung;
    if(before < goal && B.bars >= goal) RT.chime("mark");
    bEmit();
  }
  B.last = now;
}
function bTempo(v){ B.bpm = RT.clampBpm(v); B.bars = 0; metro.setBpm(B.bpm); }
// after each 8-bar rung: clean & relaxed → +10, clean but getting hard → +5, not clean → confirm the last clean tempo
function bAnswer(a){
  var t = bTest(); if(!t || B.phase !== "rung") return;
  if(a === "clean" || a === "hard"){
    B.lastClean = B.bpm; if(a === "hard") B.hard = true;
    bTempo(B.bpm + (B.hard ? t.hardStep : t.step));
  } else {
    // "לא נקי" or "כאן עצרתי": go back to the last clean tempo and play it 16 bars twice
    B.phase = "confirm"; bTempo(B.lastClean != null ? B.lastClean : Math.max(30, B.bpm - t.step));
  }
  bEmit();
}
function bConfirm(ok){
  var t = bTest(); if(!t || B.phase !== "confirm") return;
  if(!ok){ bTempo(Math.max(30, B.bpm - 5)); bEmit(); return; }
  var rec = {rud:t.rud, subdiv:S.subdivOf(t.rud), bpm:B.bpm, date:S.iso(), src:"test"};
  S.put("b", t.rud + "|" + rec.date, rec);
  B.results.push(rec);
  bNext();
}
function bSkip(){ bNext(); }
function bNext(){
  B.ti++; B.playing = false; metro.stop(true);
  if(!bTest()){ B.phase = "done"; clearInterval(bTimer); bTimer = null; RT.keepAwake(false); RT.chime("done"); bEmit(); return; }
  B.phase = "rung"; bSetup(); bEmit();
}
function bStop(){ metro.stop(true); clearInterval(bTimer); bTimer = null; RT.keepAwake(false); B.playing = false; B.phase = "idle"; bEmit(); }
RT.baseline = {
  begin:bBegin, play:bPlay, answer:bAnswer, confirm:bConfirm, skip:bSkip, stop:bStop,
  adjust:function(d){ if(B.phase === "rung" || B.phase === "confirm" || B.phase === "ready"){ bTempo(B.bpm + d); bEmit(); } },
  state:function(){ return B; }, test:bTest, onChange:function(f){ bFns.push(f); },
  active:function(){ return B.phase !== "idle" && B.phase !== "done"; }
};
})();
