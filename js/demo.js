/* ?demo=adaptive — a SAFE, local-only demo of the adaptive plan (direction C) for checking a preview without real data.
   js/data.js switches every storage key to the "rimon-rudiments-demo" prefix and wipes it on each load; js/sync.js
   is switched off (no /api calls, nothing reaches D1). This file seeds made-up records and opens one state:
     ?demo=adaptive&screen=today | today-progress | practice-play | practice-auto-raise | practice-approval |
                          practice-broke | practice-skip | stage | rudiments | settings | baseline
   Baselines: single 100, double 80, para 85, weak 85, flam 60 (eighths). */
(function(){
"use strict";
var RT = window.RT; if(!RT.demo) return;
var S = RT.studio, S16 = RT.PLAN.S16, S8 = RT.PLAN.S8;
var screen = RT.demo.screen;
var now = RT.now();
function ago(days){ return new Date(now - days * 864e5).toISOString(); }
function base(rud, bpm, at, sub){ S.put("b", rud + "|" + at, {rud:rud, subdiv:sub || S16, bpm:bpm, date:at, src:"test"}); }
function run(rud, bpm, at, rating){ S.put("r", S.uid("r_"), {rud:rud, block:"rudiment", session:"demo", bpm:bpm, subdiv:S16, bars:16, rating:rating || "clean", clean:(rating || "clean") === "clean", why:[], date:at}); }
function change(rud, from, to, at, auto){ S.put("t", rud + "|" + at, {rud:rud, subdiv:S16, from:from, to:to, date:at, kind:to > from ? "raise" : "down", auto:!!auto, approved:!auto, reason:auto ? "clean-twice" : "approved", basedOn:"demo"}); }
function blockTwice(rud, bpm, at){ S.put("k", "demo|" + rud + "|" + at, {date:at, session:"demo", day:1, stage:1, block:"rudiment", part:0, rud:rud, subdiv:S16, bpm:bpm, rating:"clean", why:[], reps:2, src:"studio"}); }

var t0 = screen === "stage" ? 43 : 9, B = ago(t0);
base("single", 100, B); base("double", 80, B); base("para", 85, B); base("weak", 85, B); base("flam", 60, B, S8);
// five completed sessions: the rotation is back at day 1 («חצי מכה ומכה מלאה» in the technique block)
for(var wi = 1; wi <= 5; wi++) S.put("w", "w_demo" + wi, {date:ago(wi + 0.1), day:RT.ymd(new Date(now - (wi + 0.1) * 864e5)), rot:6 - wi, stage:1, done:true, minutes:30, blocks:7});
var tenMin = new Date(now - 10 * 60000).toISOString(), hour = new Date(now - 60 * 60000).toISOString();
if(screen === "practice-auto-raise") run("double", 60, tenMin);                                 // one clean run at 60 already
if(screen === "practice-approval"){ change("double", 76, 80, hour, false); run("double", 80, tenMin); }  // at clean max 80
if(screen === "practice-broke"){ change("double", 63, 67, hour, true); run("double", 67, tenMin); }
if(screen === "today-progress"){
  S.recordBlockDone({block:"warmup", key:"warmup", rud:"single", session:"demo", plannedSec:240, actualSec:240});
  S.recordSkip({block:"technique", key:"technique", rud:"", session:"demo", plannedSec:180, remainingSec:150, movedTo:"rudiment:double"});
}
if(screen === "stage"){
  var at = ago(3);
  blockTwice("single", 113, at); blockTwice("double", 92, at); blockTwice("para", 97, at); blockTwice("weak", 108, at);
}

RT.demoJump = function(){
  var SES = RT.session;
  function toBlock(key){ var P = SES.begin(); for(var i = 0; i < P.steps.length; i++) if(P.steps[i].key === key){ SES.goto(i); break; } }
  if(screen === "stage" || screen === "rudiments"){ RT.go("rudiments"); return; }
  if(screen === "settings"){ RT.go("settings"); return; }
  if(screen === "baseline"){ RT.baseline.begin(); RT.go("baseline"); return; }
  if(screen === "practice-play"){ toBlock("rudiment:double"); RT.go("practice"); SES.start(); return; }
  if(screen === "practice-skip"){ toBlock("technique"); RT.go("practice"); return; }
  if(screen === "practice-auto-raise" || screen === "practice-approval" || screen === "practice-broke"){
    toBlock("rudiment:double"); SES.demoRun();
    SES.rate(screen === "practice-broke" ? "broke" : "clean");
    RT.go("practice"); return;
  }
  RT.go("today");
};
})();
