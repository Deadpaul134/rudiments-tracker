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
var P = {phase:"idle", steps:[], i:0, plan:null, id:"", startedAt:"", bpm:0, elapsed:0, bars:0, last:0, paused:false,
  restLeft:0, restHold:false, rec:null, sugg:null, ladder:null, results:[], why:[]};
var timer = null;

function flatten(plan){
  var out = [];
  plan.blocks.forEach(function(b, bi){
    b.parts.forEach(function(p, pi){
      out.push(Object.assign({}, p, {block:b.id, title:b.title, what:b.what, bi:bi, pi:pi, pn:b.parts.length, bn:plan.blocks.length}));
    });
  });
  return out;
}
function cur(){ return P.steps[P.i] || null; }
function begin(){
  stopTimer(); metro.stop(true);
  var plan = S.todaySession();
  P = {phase:"ready", steps:flatten(plan), i:0, plan:plan, id:S.uid("w_"), startedAt:S.iso(), bpm:0, elapsed:0, bars:0, last:0,
    paused:false, restLeft:0, restHold:false, rec:null, sugg:null, ladder:null, results:[], why:[]};
  setupStep();
  emit();
  return P;
}
function setupStep(){
  var s = cur(); if(!s) return;
  P.bpm = s.bpm; P.elapsed = 0; P.bars = 0; P.rec = null; P.sugg = null; P.why = [];
  P.ladder = s.ladder ? {base:s.bpm, top:s.bpm, hold:false, rungAt:0, dropped:false} : null;
  metro.setBpm(P.bpm); metro.setSub(subN(s.subdiv));
}
function startStep(){
  var s = cur(); if(!s) return;
  P.phase = "countin"; P.paused = false;
  metro.setBpm(P.bpm); metro.setSub(subN(s.subdiv));
  metro.start({countIn:COUNT_IN, onReady:function(){ if(P.phase !== "countin") return; P.phase = "play"; P.last = RT.now(); emit(); }});
  RT.keepAwake(true);
  startTimer(); emit();
}
function startTimer(){ if(!timer) timer = setInterval(tick, TICK); }
function stopTimer(){ clearInterval(timer); timer = null; }
function tick(){
  var now = RT.now();
  if(P.phase === "play" && !P.paused){
    var s = cur(), dt = Math.max(0, now - (P.last || now));
    P.last = now; P.elapsed += dt; P.bars += dt / barMs(P.bpm);
    if(P.ladder) ladderTick(s);
    if(P.elapsed >= s.sec * 1000) endStep();
    emit();
  } else if(P.phase === "rest" && !P.restHold){
    var left = P.restLeft - (now - (P.last || now)); P.last = now;
    P.restLeft = Math.max(0, left);
    if(P.restLeft <= 0) next();
    else emit();
  } else P.last = now;
}
// tempo ladder: +5 every 90 s while it stays clean ("לא נקי" holds the rung); the last minute drops 20–30 below the top
function ladderTick(s){
  var L = P.ladder, R = PLAN.LADDER, t = P.elapsed / 1000;
  if(!L.dropped && t >= s.sec - R.dropSec){ L.dropped = true; setBpm(Math.max(30, L.top - R.dropFromTop), true); return; }
  if(L.dropped) return;
  if(t - L.rungAt >= R.stepSec){ L.rungAt = t; if(!L.hold){ L.top = P.bpm + R.stepBpm; setBpm(L.top, true); } L.hold = false; }
}
function setBpm(v, keepBars){
  P.bpm = RT.clampBpm(v); metro.setBpm(P.bpm);
  if(!keepBars) P.bars = 0;
  if(P.ladder && !P.ladder.dropped) P.ladder.top = Math.max(P.ladder.top, P.bpm);
}
function adjust(d){
  if(P.phase !== "ready" && P.phase !== "countin" && P.phase !== "play") return;
  setBpm(P.bpm + d); emit();
}
function togglePause(){
  if(P.phase === "ready"){ startStep(); return; }
  if(P.phase === "rest"){ next(); return; }
  if(P.phase !== "play" && P.phase !== "countin") return;
  if(P.paused){ P.paused = false; P.last = RT.now(); metro.start({countIn:0}); }
  else { P.paused = true; metro.stop(true); }
  emit();
}
function ladderHold(){ if(P.ladder && !P.ladder.dropped){ P.ladder.hold = true; emit(); } }
function endStep(){
  metro.stop(true); RT.chime("end");
  P.phase = "rest"; P.restLeft = (RT.settings.restSec || 15) * 1000; P.restHold = false; P.last = RT.now();
  var s = cur();
  // the block is logged as soon as it ends (rating null until Paul taps one)
  P.rec = {id:P.id + "|" + s.bi + "." + s.pi, date:S.iso(), session:P.id, day:P.plan.rot.day, stage:P.plan.stage.n,
    block:s.block, part:s.pi, rud:s.rud || "", subdiv:s.subdiv, bpm:P.ladder ? P.ladder.top : P.bpm, rating:null, why:[],
    reps:s.bars ? Math.floor(P.bars / s.bars) : 0, min:Math.round(P.elapsed / 600) / 100, src:"studio"};
  if(P.ladder) P.rec.ladder = {base:P.ladder.base, top:P.ladder.top};
  writeRec();
  if(P.i === P.steps.length - 1) P.restLeft = Infinity;   // last block: wait for the rating / "סיום"
  emit();
}
function writeRec(){ var r = P.rec; if(!r) return; var d = Object.assign({}, r); delete d.id; S.put("k", r.id, d); }
function rate(rating){
  if(P.phase !== "rest" || !P.rec || !RT.RATINGS[rating]) return;
  P.rec.rating = rating; P.rec.why = P.why.slice(); writeRec();
  rethink(); emit();
}
function toggleWhy(id){
  if(P.phase !== "rest") return;
  var i = P.why.indexOf(id); if(i >= 0) P.why.splice(i, 1); else P.why.push(id);
  if(P.rec && P.rec.rating){ P.rec.why = P.why.slice(); writeRec(); rethink(); }
  emit();
}
// suggestions only for rated rudiment work (not the warm-up, technique, ladder or cool-down)
function rethink(){
  var s = cur(), r = P.rec;
  P.sugg = null;
  if(!r || !r.rating || !s.rud) return;
  var sg = S.suggest(r), tempoBlock = s.block === "rudiments" && !s.check;
  if(sg && sg.kind !== "stop" && !tempoBlock) sg = null;   // pain stops in any block; tempo advice only for the rudiments
  P.sugg = sg;
  P.restHold = !!(sg && (sg.kind === "raise" || sg.kind === "down") && !S.approvedFor(r));
}
function approve(){
  if(!P.sugg || !P.rec) return;
  S.approve(P.sugg, P.rec); P.sugg = Object.assign({}, P.sugg, {approved:true}); P.restHold = false; P.last = RT.now();
  RT.toast("אושר: בפעם הבאה " + P.sugg.to + " BPM");
  emit();
}
function dismiss(){ if(!P.sugg) return; P.sugg = Object.assign({}, P.sugg, {dismissed:true}); P.restHold = false; P.last = RT.now(); emit(); }
function next(){
  if(P.phase !== "rest" && P.phase !== "play" && P.phase !== "countin" && P.phase !== "ready") return;
  if(P.phase === "play" || P.phase === "countin"){ endStep(); return; }
  if(P.rec) P.results.push(P.rec);
  if(P.i >= P.steps.length - 1){ finish(true); return; }
  P.i++; setupStep(); startStep();
}
function finish(done){
  stopTimer(); metro.stop(true); RT.keepAwake(false);
  if(P.phase === "rest" && P.rec && P.results.indexOf(P.rec) < 0) P.results.push(P.rec);
  var mins = Math.round((RT.now() - new Date(P.startedAt).getTime()) / 60000);
  S.put("w", P.id, {date:P.startedAt, day:RT.ymd(new Date(P.startedAt)), rot:P.plan.rot.day, stage:P.plan.stage.n, done:!!done,
    endedAt:S.iso(), minutes:Math.max(0, mins), blocks:P.results.length});
  if(done) RT.chime("done");
  P.phase = done ? "done" : "idle";
  emit();
}
function stop(){
  if(P.phase === "idle" || P.phase === "done"){ P.phase = "idle"; emit(); return; }
  if(P.phase === "ready"){ P.phase = "idle"; metro.stop(true); emit(); return; }
  finish(false);
}
RT.session = {
  begin:begin, start:startStep, togglePause:togglePause, adjust:adjust, rate:rate, why:toggleWhy, approve:approve, dismiss:dismiss,
  next:next, stop:stop, hold:ladderHold, onChange:function(f){ fns.push(f); },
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
