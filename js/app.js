/* Tempo Studio screens: router, Today (emerald), practice and baseline (cream, full screen), rudiments, settings,
   dialogs, keyboard, PWA install. Data lives in js/data.js (legacy, read-only here) and js/studio.js (new kinds). */
(function(){
"use strict";
var RT = window.RT, PLAN = RT.PLAN, S = RT.studio, esc = RT.esc, SES = RT.session, BL = RT.baseline;
function $(id){ return document.getElementById(id); }
function el(tag, attrs, html){
  var n = document.createElement(tag);
  if(attrs) for(var k in attrs){ if(k === "class") n.className = attrs[k]; else n.setAttribute(k, attrs[k]); }
  if(html != null) n.innerHTML = html;
  return n;
}
var PLAY_SVG = '<path d="M7 4.5v15a1 1 0 0 0 1.5.86l12-7.5a1 1 0 0 0 0-1.72l-12-7.5A1 1 0 0 0 7 4.5z"/>';
var PAUSE_SVG = '<rect x="6" y="5" width="4.2" height="14" rx="1.4"/><rect x="13.8" y="5" width="4.2" height="14" rx="1.4"/>';
function subTxt(s){ return String(s || "").replace("-", "־"); }
function rudName(id){ var r = PLAN.RUD[id]; return r ? r.name : (id || ""); }
function mmss(ms){ return RT.fmtMS(ms); }

/* ---------- toast ---------- */
var toastT;
RT.toast = function(msg){
  var t = $("toast"); if(!t) return;
  t.textContent = msg; t.classList.add("show");
  clearTimeout(toastT); toastT = setTimeout(function(){ t.classList.remove("show"); }, 2600);
};
/* sticking in a bracketed box: [ RR LL ] [ RR LL ], accents marked above the note */
RT.stickHTML = function(s){
  var str = String((s && s.stick) || s || "").trim(); if(!str) return "";
  var h = '<span class="stk" dir="ltr">';
  str.split(/\s+/).forEach(function(g){
    if(g === "…" || g === "..."){ h += '<span class="sg more">…</span>'; return; }
    if(!/^[RLrlz>]+$/.test(g)){ h += '<span class="sg txt">' + esc(g) + '</span>'; return; }
    var inner = "", acc = false;
    for(var i = 0; i < g.length; i++){
      var ch = g[i];
      if(ch === ">"){ acc = true; continue; }
      if(ch === "z"){ inner += '<i class="bz">z</i>'; continue; }
      var main = ch === "R" || ch === "L";
      inner += '<i class="' + ch.toUpperCase() + (main ? "" : " g") + (acc ? " acc" : "") + '">' + ch.toUpperCase() + '</i>';
      acc = false;
    }
    h += '<span class="sg">' + inner + '</span>';
  });
  return h + '</span>';
};

/* ======================= router ======================= */
var ROUTES = ["today","rudiments","settings","practice","baseline"];
var route = "today";
function go(){
  var h = (location.hash || "#today").slice(1).split("?")[0];
  if(h === "home") h = "today";
  if(ROUTES.indexOf(h) < 0) h = "today";
  if(h === "practice" && SES.state().phase === "idle"){ history.replaceState(null, "", "#today"); h = "today"; }
  if(h === "baseline" && BL.state().phase === "idle"){ history.replaceState(null, "", "#today"); h = "today"; }
  route = h;
  document.body.setAttribute("data-route", h);
  document.querySelectorAll(".screen").forEach(function(s){ s.hidden = s.dataset.screen !== h; });
  document.querySelectorAll(".nav-i").forEach(function(a){ var on = a.dataset.route === h; a.classList.toggle("on", on); if(on) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current"); });
  renderRoute();
  window.scrollTo(0, 0);
}
function renderRoute(){
  if(route === "today") renderToday();
  else if(route === "rudiments") renderRudiments();
  else if(route === "settings") renderSettings();
  else if(route === "practice") renderPractice();
  else if(route === "baseline") renderBaseline();
}
window.addEventListener("hashchange", go);
RT.go = function(r){ if(location.hash === "#" + r) go(); else location.hash = r; };

/* ======================= היום ======================= */
function blockTitle(b){ var p = b.parts[0]; return b.kind === "technique" ? "טכניקה · " + p.label : b.title; }
function blockLine(b){ var p = b.parts[0]; return '<span class="num">' + p.bpm + '</span> BPM · ' + subTxt(p.subdiv); }
function firstName(){
  var a = RT.sync.account(); var n = (a.signedIn || a.expired) ? String(a.name || "").trim().split(/\s+/)[0] : "";
  return n ? "שלום " + n : "שלום";
}
function lastAuto(rud){
  var ef = S.effectiveTempo(rud);
  return ef && ef.basis === "auto-change" ? ef : null;
}
var markDay = "";   // «סמן כהושלם» works on today and the previous 2 days (Asia/Jerusalem)
function renderDays(){
  var days = S.manualDays(), box = $("tDays"), names = ["היום", "אתמול", "שלשום"];
  if(days.indexOf(markDay) < 0) markDay = days[0];
  box.innerHTML = '<span class="tdays-l">סימון עבור</span>' + days.map(function(d, i){
    var on = d === markDay;
    return '<button type="button" class="tday' + (on ? " on" : "") + '" role="radio" aria-checked="' + on + '" data-day="' + d + '">' + names[i] + '</button>';
  }).join("");
  return markDay;
}
function renderToday(){
  var plan = S.todaySession(), has = S.hasBaseline(), today = S.todayProgress(), day = renderDays(), isToday = day === S.pDay();
  var prog = isToday ? today : S.todayProgress(null, day);
  $("tStage").textContent = "שלב " + plan.stage.n + " · " + plan.stage.name;
  $("tMode").textContent = "מצב: משולב";
  $("tTitle").textContent = "בניתי לך אימון של " + plan.minutes + " דקות";
  $("tWeek").textContent = "השבוע " + S.weekCount() + " מתוך " + PLAN.WEEK_GOAL;
  $("tHello").textContent = firstName();
  var keys = plan.blocks.map(S.blockKey), started = keys.some(function(k){ return today[k]; });
  var nextKey = keys.filter(function(k){ return !today[k]; })[0] || null;
  var ol = $("tBlocks"); ol.innerHTML = "";
  plan.blocks.forEach(function(b, i){
    var key = keys[i], g = prog[key], here = isToday && started && key === nextKey;
    var li = el("li", {"class":"blk" + (g ? " is-" + g.status : "") + (here ? " here" : ""), "data-block":b.kind, "data-key":key});
    var chips = (b.chips || []).map(function(c){ return '<span class="bchip">' + esc(c) + '</span>'; }).join("");
    var st = g ? (g.status === "done" ? '<span class="st st-done">✓ הושלם' + (g.manual ? " · ידנית" : "") + '</span>' : '<span class="st st-skip">דולג</span>')
      : here ? '<span class="st st-here">ממשיכים מכאן</span>' : "";
    var acts = "";
    if(!g) acts += '<button type="button" class="lnk" data-mark="' + esc(key) + '">סמן כהושלם</button>';
    var au = b.kind === "rudiment" && lastAuto(b.parts[0].rud);
    if(au && !g && isToday) acts += '<button type="button" class="lnk" data-undo="' + esc(au.id) + '">בטל וחזור ל־' + au.rec.from + '</button>';
    li.innerHTML = '<span class="blk-n num">' + (i+1) + '</span><span class="blk-t"><b>' + esc(blockTitle(b)) + chips + st + '</b>' +
      '<small class="blk-l">' + blockLine(b) + '</small><small class="blk-why">' + esc(b.why || "") + '</small>' +
      (acts ? '<span class="blk-acts">' + acts + '</span>' : '') + '</span>' +
      '<span class="blk-m"><b class="num">' + b.min + '</b><small>דק׳</small></span>';
    ol.appendChild(li);
  });
  if(!has){
    $("tHeroN").textContent = String(PLAN.BASELINE.tests.length);
    $("tHeroL").textContent = "רודימנטים במבחן הבסיס";
    $("tStartT").textContent = "התחל מבחן בסיס";
    $("tStart").dataset.act = "baseline";
    $("tAlt").hidden = false; $("tAlt").textContent = "אימון בלי מבחן";
    $("tNote").textContent = "המבחן קובע את הקצבים של כל האימונים. המדידות הישנות נשארות בהיסטוריה.";
  } else {
    $("tHeroN").textContent = String(plan.minutes);
    $("tHeroL").textContent = "דקות אימון";
    var resume = started && nextKey && !SES.active();
    $("tStartT").textContent = SES.active() ? "חזרה לאימון" : resume ? "ממשיכים מבלוק " + (keys.indexOf(nextKey) + 1) : "התחל אימון";
    $("tStart").dataset.act = "session";
    $("tAlt").hidden = true;
    $("tNote").textContent = (S.doneToday() ? "האימון של היום הושלם ✓ · " : "") + plan.blocks.length + " בלוקים לפי הנתונים שלך · הכול על הפד";
  }
}
$("tBlocks").addEventListener("click", function(e){
  var m = e.target.closest("[data-mark]"), u = e.target.closest("[data-undo]");
  if(m){
    var key = m.dataset.mark, plan = S.todaySession(), b = plan.blocks.filter(function(x){ return S.blockKey(x) === key; })[0];
    if(!b) return;
    if(!S.recordBlockDone({block:b.kind, key:key, rud:b.parts[0].rud, session:"", plannedSec:b.min * 60, actualSec:0, manual:true, day:markDay})){
      RT.toast("אפשר לסמן רק את היום ואת היומיים שלפניו"); renderToday(); return;
    }
    RT.toast("סומן כהושלם: " + blockTitle(b) + (markDay === S.pDay() ? "" : " · " + RT.fmtDate(markDay + "T12:00:00")));
    renderToday();
  } else if(u){
    if(S.undo(u.dataset.undo)) RT.toast("בוטל: הטמפו חזר");
    renderToday();
  }
});
$("tDays").addEventListener("click", function(e){ var b = e.target.closest("[data-day]"); if(!b) return; markDay = b.dataset.day; renderToday(); });
$("tStart").addEventListener("click", function(){
  if(this.dataset.act === "baseline"){ startBaseline(); return; }
  startSession();
});
$("tAlt").addEventListener("click", startSession);
function startSession(){
  if(!SES.active()) SES.begin();
  RT.go("practice");
}
function startBaseline(){ BL.begin(); RT.go("baseline"); }

/* ======================= beat pads ======================= */
function pads(box){ if(box.children.length) return; for(var i = 0; i < 4; i++) box.appendChild(el("span", {"class":"pad"}, '<i class="num">' + (i+1) + '</i>')); }
pads($("pBeats")); pads($("bBeats"));
RT.metro.onBeat(function(beat, count){
  document.querySelectorAll(".pads").forEach(function(box){
    [].forEach.call(box.children, function(p, i){ p.classList.toggle("on", i === beat); p.classList.toggle("cnt", i === beat && !!count); });
  });
});

/* ======================= מסך תרגול ======================= */
function runLabel(r){ return r.bpm + " · " + (r.rating ? RT.RATINGS[r.rating] : "בלי דירוג") + " · " + r.bars + " תיבות"; }
function renderPractice(){
  var P = SES.state(), s = SES.step();
  if(P.phase === "done"){ renderDone(P); return; }
  $("pDone").hidden = true;
  if(!s) return;
  var rest = P.phase === "rest", runRest = rest && P.restKind === "run", blockRest = rest && P.restKind === "block";
  $("pSkip").hidden = false;
  $("pBlock").textContent = s.block === "rudiment" ? "רודימנטים" : s.title;
  $("pName").textContent = s.block === "technique" ? s.label : s.rud && s.block !== "cooldown" ? rudName(s.rud) : (s.label || s.title);
  var r = s.rud && PLAN.RUD[s.rud], showStick = !!(r && s.block !== "technique");
  $("pStick").innerHTML = showStick ? RT.stickHTML(r.stick) : "";
  $("pStick").hidden = !showStick;
  $("pWhat").textContent = s.what + (s.why ? " · " + s.why : "");
  $("pBlockN").textContent = "בלוק " + (s.bi + 1) + " מתוך " + s.bn;
  $("pBpm").textContent = String(P.bpm);
  $("pSub").textContent = subTxt(s.subdiv);
  var total = s.sec * 1000, left = Math.max(0, total - P.elapsed);
  $("pProg").style.width = Math.min(100, P.elapsed / total * 100) + "%";
  var line = "", runN = (P.prevRuns || []).length + P.runs.length + 1;   // today's earlier runs of this rudiment count too
  if(P.phase === "ready") line = "לחיצה על נגן מתחילה ספירה של 4 · " + mmss(total);
  else if(P.phase === "countin") line = "ספירה…";
  else if(runRest) line = "ריצה " + runN + " הסתיימה · נשארו " + mmss(left) + " בבלוק";
  else if(blockRest) line = "הבלוק הסתיים";
  else if(s.runs){
    var bars = Math.floor(P.bars);
    line = "ריצה " + runN + " · תיבה " + Math.min(bars + 1, s.bars) + " מתוך " + s.bars + " · נשארו " + mmss(left);
  } else line = mmss(left);
  if(P.paused) line = "בהשהיה · " + mmss(left);
  $("pLine").textContent = line;
  var runs = (P.prevRuns || []).concat(P.runs); if(P.run && P.run.rating) runs.push(P.run);
  $("pRuns").hidden = !(s.runs && runs.length);
  $("pRuns").innerHTML = runs.map(function(x){ return '<li class="run' + (x.rating ? " r-" + x.rating : "") + '">' + esc(runLabel(x)) + '</li>'; }).join("");
  $("pPlayIcon").innerHTML = (P.phase === "play" || P.phase === "countin") && !P.paused ? PAUSE_SVG : PLAY_SVG;
  $("pCtl").hidden = rest;
  $("pRest").hidden = !rest;
  var d = rest ? P.dec : null;
  var showAuto = !!(d && d.auto && (d.kind === "raise" || d.kind === "down") && !d.undone);
  var showAsk = !!(d && d.kind === "raise" && d.need && !d.approved && !d.dismissed);
  $("pAuto").hidden = !showAuto; $("pAsk").hidden = !showAsk;
  if(rest){
    var rateable = runRest || (blockRest && !s.runs);
    $("pRestQ").textContent = runRest ? "ריצה של " + P.run.bars + " תיבות ב־" + P.run.bpm + " · איך היה?" : rateable ? "איך היה?" : "הבלוק הסתיים · ממשיכים לבלוק הבא";
    document.querySelector("#pRest .rates").hidden = !rateable;
    $("pWhy").hidden = !rateable;
    var rec = runRest ? P.run : (P.rec || {});
    document.querySelectorAll("#pRest [data-rate]").forEach(function(b){ var on = rec.rating === b.dataset.rate; b.classList.toggle("on", on); b.setAttribute("aria-pressed", String(on)); });
    document.querySelectorAll("#pWhy [data-why]").forEach(function(b){ var on = P.why.indexOf(b.dataset.why) >= 0; b.classList.toggle("on", on); b.setAttribute("aria-pressed", String(on)); });
    var txt = "", kind = "stay";
    if(d){
      kind = d.kind;
      if(d.kind === "stay" || d.kind === "stop") txt = d.text;
      else if(d.auto && d.undone){ txt = "בוטל ← נשארים ב־" + d.from; kind = "stay"; }
      else if(d.need && d.approved){ txt = "אושר ← ממשיכים ב־" + d.to; kind = "raise"; }
      else if(d.need && d.dismissed){ txt = "לא עכשיו ← נשארים ב־" + d.from; kind = "stay"; }
    }
    $("pSugg").hidden = !txt; $("pSuggT").textContent = txt; $("pSugg").className = "sugg k-" + kind;
    if(showAuto){
      $("pAutoTag").textContent = d.kind === "raise" ? "עלה לבד" : "ירד לבד";
      $("pAutoT").textContent = d.title;
      $("pAutoWhy").textContent = d.text;
      $("pAutoChecks").innerHTML = (d.checks || []).map(function(c){ return '<li>✓ ' + esc(c) + '</li>'; }).join("");
      $("pUndo").textContent = "בטל וחזור ל־" + d.from;
    }
    if(showAsk){
      $("pAskTag").textContent = d.tag;
      $("pAskT").textContent = d.title || d.text;
      $("pAskWhy").textContent = d.text;
      $("pAskChecks").innerHTML = (d.checks || []).map(function(c){ return '<li>✓ ' + esc(c) + '</li>'; }).join("");
      $("pAskNote").textContent = d.note || "";
      $("pAskNote").hidden = !d.note;
    }
    var last = P.i >= P.steps.length - 1 && (blockRest || P.blockOver);
    $("pNextT").textContent = P.stopped ? "סיום להיום" : last ? "סיום האימון" : (P.restHold ? "המשך" : "המשך · " + Math.ceil(P.restLeft / 1000));
  }
}
function renderDone(P){
  $("pCtl").hidden = true; $("pRest").hidden = true; $("pDone").hidden = false; $("pSkip").hidden = true; $("pRuns").hidden = true;
  $("pAuto").hidden = true; $("pAsk").hidden = true;
  $("pBlock").textContent = "סיום"; $("pName").textContent = P.stopped ? "עצרנו להיום" : "האימון הושלם"; $("pStick").hidden = true;
  $("pWhat").textContent = P.stopped ? "כאב: עוצרים להיום. כאב שלא עובר עד הבוקר, או נימול ועקצוץ, הם סימן לפנות לרופא." : "";
  $("pBlockN").textContent = "יום " + P.plan.rot.day + " בסבב";
  $("pBpm").textContent = String(P.plan.minutes); $("pSub").textContent = "דקות";
  $("pProg").style.width = "100%"; $("pLine").textContent = P.stopped ? "הבלוקים שהסתיימו נשמרו" : "היום נספר ✓ · השבוע " + S.weekCount() + " מתוך " + PLAN.WEEK_GOAL;
  $("pDoneT").textContent = "שורה אחת לכל בלוק:";
  $("pSum").innerHTML = P.results.map(function(r){
    if(r.status === "skipped") return '<li><b>' + esc(r.title) + '</b> · דולג</li>';
    return '<li><b>' + esc(r.title) + '</b>' + (r.rud && r.block === "rudiment" ? '' : r.rud ? ' · ' + esc(rudName(r.rud)) : '') + ' · <span class="num">' + r.bpm + '</span> · ' + (r.rating ? RT.RATINGS[r.rating] : "בלי דירוג") +
      (r.runs ? ' · ' + r.runs + ' ריצות' : '') + (r.why && r.why.length ? " (" + r.why.map(S.reasonName).join(", ") + ")" : "") + '</li>';
  }).join("");
}
SES.onChange(function(){ if(route === "practice") renderPractice(); else if(route === "today") renderToday(); });
$("pPlay").addEventListener("click", function(){ RT.ensureAudio(); SES.togglePause(); });
document.querySelectorAll("[data-adj]").forEach(function(b){ b.addEventListener("click", function(){ SES.adjust(+b.dataset.adj); }); });
document.querySelectorAll("#pRest [data-rate]").forEach(function(b){ b.addEventListener("click", function(){ SES.rate(b.dataset.rate); }); });
(function(){ var box = $("pWhy"); PLAN.REASONS.forEach(function(r){ var b = el("button", {"type":"button", "class":"chip", "data-why":r.id, "aria-pressed":"false"}, esc(r.name)); b.addEventListener("click", function(){ SES.why(r.id); }); box.appendChild(b); }); })();
$("pApprove").addEventListener("click", function(){ SES.approve(); });
$("pDismiss").addEventListener("click", function(){ SES.dismiss(); });
$("pUndo").addEventListener("click", function(){ SES.undo(); });
$("pSkip").addEventListener("click", function(){ SES.skip(); });
$("pNext").addEventListener("click", function(){ SES.next(); });
$("pBack").addEventListener("click", function(){ SES.stop(); RT.go("today"); });
$("pExit").addEventListener("click", exitPractice);
function exitPractice(){
  var P = SES.state();
  if(P.phase === "done" || (P.phase === "ready" && !P.results.length)){ SES.stop(); RT.go("today"); return; }
  modal("לצאת מהאימון?", "<p>כל בלוק שהסתיים כבר נשמר. כשתחזור, ממשיכים מהבלוק הבא.</p>", [
    {t:"יציאה", primary:true, fn:function(){ SES.stop(); RT.go("today"); }}, {t:"המשך באימון"}]);
}

/* ======================= מבחן בסיס ======================= */
function renderBaseline(){
  var B = BL.state(), t = BL.test();
  $("bDone").hidden = B.phase !== "done";
  var live = B.phase !== "done";
  ["bRung","bConfirm"].forEach(function(id){ $(id).hidden = true; });
  document.querySelector("#screen-baseline .w-ctl").hidden = !live;
  document.querySelector("#screen-baseline .b-foot").hidden = !live;
  if(!live){
    $("bName").textContent = "המבחן הושלם"; $("bStick").innerHTML = ""; $("bWhat").textContent = "";
    $("bN").textContent = B.results.length + " רודימנטים"; $("bBpm").textContent = String(B.results.length); $("bSub").textContent = "נשמרו";
    $("bLine").textContent = ""; $("bProg").style.width = "100%";
    $("bTable").querySelector("tbody").innerHTML = B.results.map(function(r){ return '<tr><td>' + esc(rudName(r.rud)) + '</td><td>' + subTxt(r.subdiv) + '</td><td class="num">' + r.bpm + '</td></tr>'; }).join("");
    return;
  }
  if(!t) return;
  var r = PLAN.RUD[t.rud];
  $("bName").textContent = r.name;
  $("bStick").innerHTML = RT.stickHTML(r.stick);
  $("bN").textContent = (B.ti + 1) + " מתוך " + PLAN.BASELINE.tests.length;
  $("bBpm").textContent = String(B.bpm);
  $("bSub").textContent = subTxt(r.subdiv);
  var confirm = B.phase === "confirm", goal = confirm ? PLAN.BASELINE.confirmBars * PLAN.BASELINE.confirmReps : PLAN.BASELINE.barsPerRung;
  var bars = Math.floor(B.bars);
  $("bProg").style.width = Math.min(100, B.bars / goal * 100) + "%";
  if(B.phase === "ready") $("bWhat").textContent = "מתחילים ב־" + t.start + ". בכל קצב מנגנים 8 תיבות, ועונים: נקי ורגוע או לא.";
  else if(confirm) $("bWhat").textContent = "16 תיבות פעמיים ברציפות ב־" + B.bpm + ". אם שתי הפעמים נקיות ורגועות, זה הבסיס.";
  else $("bWhat").textContent = "8 תיבות בקצב הזה" + (B.lastClean != null ? " · אחרון נקי: " + B.lastClean : "");
  $("bLine").textContent = B.phase === "ready" ? "לחיצה על נגן מתחילה ספירה של 4"
    : confirm ? "חזרה " + Math.min(2, Math.floor(bars / 16) + 1) + " מתוך 2 · תיבה " + (bars % 16 + 1) + " מתוך 16" + (bars >= goal ? " ✓" : "")
    : "תיבה " + Math.min(bars + 1, goal) + " מתוך " + goal + (bars >= goal ? " ✓ ענה" : "");
  $("bPlayIcon").innerHTML = B.playing ? PAUSE_SVG : PLAY_SVG;
  $("bRung").hidden = confirm;
  $("bConfirm").hidden = !confirm;
  $("bClean").textContent = "נקי ורגוע ← ‎+" + (B.hard ? t.hardStep : t.step);
  $("bHard").textContent = "נקי, אבל קשה ← ‎+" + t.hardStep;
  $("bKeep").textContent = "שתי החזרות נקיות ← שמור " + B.bpm;
  $("bLower").textContent = "לא נקי ← לרדת ל־" + Math.max(30, B.bpm - 5);
}
$("bCrit").innerHTML = PLAN.BASELINE.criteria.map(function(c){ return "<li>" + esc(c) + "</li>"; }).join("");
BL.onChange(function(){ if(route === "baseline") renderBaseline(); else if(route === "today") renderToday(); });
$("bPlay").addEventListener("click", function(){ RT.ensureAudio(); BL.play(); });
document.querySelectorAll("[data-badj]").forEach(function(b){ b.addEventListener("click", function(){ BL.adjust(+b.dataset.badj); }); });
document.querySelectorAll("[data-bans]").forEach(function(b){ b.addEventListener("click", function(){ BL.answer(b.dataset.bans); }); });
$("bKeep").addEventListener("click", function(){ BL.confirm(true); });
$("bLower").addEventListener("click", function(){ BL.confirm(false); });
$("bSkip").addEventListener("click", function(){ BL.skip(); });
$("bBack").addEventListener("click", function(){ BL.stop(); RT.go("today"); });
$("bExit").addEventListener("click", function(){
  if(BL.state().phase === "done"){ BL.stop(); RT.go("today"); return; }
  modal("לצאת מהמבחן?", "<p>רודימנטים שכבר נשמרו נשארים בטבלת הבסיס.</p>", [{t:"יציאה", primary:true, fn:function(){ BL.stop(); RT.go("today"); }}, {t:"המשך במבחן"}]);
});

/* ======================= רודימנטים ======================= */
function sel(){ var id = RT.ui.rud; return PLAN.RUD[id] && PLAN.RUD[id].tier ? id : "single"; }
function legacyBest(id){
  var r = PLAN.RUD[id], best = null;
  r.lib.forEach(function(sid){ var x = RT.latestClean(sid); if(x && (!best || String(x.date) > String(best.date))) best = x; });
  return best;
}
function rowMeta(id){
  var cm = S.cleanMax(id), r = PLAN.RUD[id];
  if(cm) return RT.fmtDate(cm.date) + ' · <span class="num">' + cm.bpm + '</span> BPM · ' + subTxt(r.subdiv);
  var lb = legacyBest(id);
  if(lb) return '<span class="old">היסטוריה</span> ' + RT.fmtDate(lb.date) + ' · <span class="num">' + lb.clean + '</span> BPM · ' + (subTxt(RT.subdivOf(lb)) || "חלוקה לא צוינה");
  return subTxt(r.subdiv) + ' · עוד לא נמדד';
}
/* stage progress: performance based; the move needs Paul's "אשר" */
function stageBar(r, gate){
  var span = gate.band[1] + 10, g = r.gain == null ? 0 : Math.max(0, r.gain);
  var w = Math.min(100, g / span * 100), b0 = gate.band[0] / span * 100, b1 = gate.band[1] / span * 100;
  return '<span class="sbar" aria-hidden="true"><i class="sfill" style="width:' + w.toFixed(1) + '%"></i><i class="sband" style="inset-inline-start:' + b0.toFixed(1) + '%;width:' + (b1 - b0).toFixed(1) + '%"></i></span>';
}
function renderStage(){
  var box = $("stageCard"); if(!box) return;
  if(!S.hasBaseline()){ box.innerHTML = '<p class="muted">ההתקדמות בשלב מופיעה אחרי מבחן הבסיס.</p>'; return; }
  var a = S.stageAdvance(), ok = function(m){ return '<span class="s-ok' + (m ? " on" : "") + '">' + (m ? "✓" : "") + '</span>'; };
  var h = '<div class="stg-main"><header class="stg-h"><h2 id="stageH">שלב ' + a.n + ' · ' + esc(a.stage.name) + '</h2>';
  if(!a.gate){ box.innerHTML = h + '<p class="muted">השלב האחרון בתוכנית. היציאה ממנו היא מבחן בסיס חוזר.</p></header></div>'; return; }
  h += '<p class="muted small">עוברים שלב כשהמקסימום הנקי עלה ב־' + a.gate.band[0] + '–' + a.gate.band[1] + ' BPM, הידיים שוות (פער של עד ' + a.gate.handGap + ') ועברו לפחות ' + (a.gate.minDays / 7) + ' שבועות</p></header>';
  a.rows.forEach(function(r){
    h += '<div class="srow" data-rud="' + r.rud + '"><span class="s-name">' + esc(r.name) + '</span><span class="s-val num">' + (r.base == null ? "—" : r.base) + ' ← ' + (r.now == null ? "—" : r.now) +
      (r.gain != null ? ' <b>(' + (r.gain >= 0 ? "+" : "") + r.gain + ')</b>' : '') + '</span>' + stageBar(r, a.gate) + ok(r.met) + '</div>';
  });
  var hg = a.hands;
  h += '<div class="srow" data-row="hands"><span class="s-name">פער ידיים</span><span class="s-val num">' + (hg.gap == null ? "עוד לא נמדד" : hg.a + ' מול ' + hg.b + ' · <b>' + hg.gap + '</b> BPM') + '</span><span class="s-note muted small">צריך עד ' + hg.max + (hg.source === "hands" ? " · לפי מקס לכל יד" : " · סינגל מול יד חלשה") + ' <button type="button" class="lnk" id="handsBtn">רשום מקס לכל יד</button></span>' + ok(hg.met) + '</div>';
  h += '<div class="srow" data-row="days"><span class="s-name">זמן בשלב</span><span class="s-val num">' + a.days.n + ' ימים</span><span class="s-note muted small">לפחות ' + a.days.min + ' ימים (3 שבועות)</span>' + ok(a.days.met) + '</div>';
  h += '</div>';
  var side = '<aside class="stg-side' + (a.suggest ? " ask" : "") + '">';
  if(a.suggest){
    side += '<span class="dec-tag">דורש אישור · מעבר שלב</span><b>כל התנאים התקיימו ← אפשר לעבור לשלב ' + (a.n + 1) + ' · ' + esc(a.next.name) + '</b>' +
      '<button type="button" class="btn primary" id="stageYes"><span>אשר מעבר לשלב ' + (a.n + 1) + '</span><span class="arr" aria-hidden="true">←</span></button>' +
      '<button type="button" class="btn" id="stageLater">עוד שבוע בשלב ' + a.n + '</button>';
  } else if(a.allMet && a.deferredUntil){
    side += '<b>נשארים עוד קצת בשלב ' + a.n + '</b><p class="muted small">נשאל שוב ב־' + RT.fmtDate(a.deferredUntil) + '</p>';
  } else {
    var miss = a.rows.filter(function(r){ return !r.met; }).length + (a.hands.met ? 0 : 1) + (a.days.met ? 0 : 1);
    side += '<b>עוד ' + miss + ' תנאים עד שלב ' + (a.n + 1) + '</b><p class="muted small">האפליקציה תציע את המעבר כשהכול מסומן ✓. השלב לא משתנה בלי אישור שלך.</p>';
  }
  box.innerHTML = h + side + '</aside>';
  if($("stageYes")) $("stageYes").addEventListener("click", function(){ if(S.approveStage()){ RT.toast("עברנו לשלב " + (a.n + 1)); renderRudiments(); } });
  if($("stageLater")) $("stageLater").addEventListener("click", function(){ S.deferStage(7); RT.toast("נשארים עוד שבוע בשלב " + a.n); renderRudiments(); });
  $("handsBtn").addEventListener("click", handsForm);
}
function handsForm(){
  var body = '<p class="muted small">המקסימום הנקי של סינגל סטרוק כשכל יד מובילה לבד (16 תיבות פעמיים, על הפד).</p>' +
    '<label class="fld inline"><span>יד ימין (R)</span><input type="number" class="tin num" id="fHandR" min="20" max="300" inputmode="numeric"></label>' +
    '<label class="fld inline"><span>יד שמאל (L)</span><input type="number" class="tin num" id="fHandL" min="20" max="300" inputmode="numeric"></label>';
  modal("מקס לכל יד", body, [{t:"שמור", primary:true, fn:function(){
    var R = +$("fHandR").value, L = +$("fHandL").value;
    if(!(R >= 20 && R <= 300 && L >= 20 && L <= 300)){ RT.toast("הזן BPM בין 20 ל־300 לשתי הידיים"); return false; }
    S.recordHands("single", R, L); renderRudiments(); RT.toast("נשמר ✓");
  }}, {t:"ביטול"}]);
}
function renderRudiments(){
  renderStage();
  var cur = sel(), list = $("rList"); list.innerHTML = "";
  PLAN.TIERS.forEach(function(t){
    list.appendChild(el("h2", {"class":"tier-h"}, esc(t.name)));
    PLAN.RUDIMENTS.filter(function(r){ return r.tier === t.n; }).forEach(function(r){
      var b = el("button", {"type":"button", "class":"rrow" + (r.id === cur ? " on" : ""), "data-rud":r.id, "aria-pressed":String(r.id === cur)},
        '<b>' + esc(r.name) + '</b><small>' + rowMeta(r.id) + '</small>');
      b.addEventListener("click", function(){ RT.ui.rud = r.id; RT.saveUi(); renderRudiments(); if(window.innerWidth < 900) $("rDetail").scrollIntoView({block:"start"}); });
      list.appendChild(b);
    });
  });
  renderDetail(cur);
  renderCustom();
}
// one subdivision per chart: an eighth-note tempo next to a sixteenth-note tempo would mislead
function chart(id){
  var sub = PLAN.RUD[id].subdiv;
  var h = S.history(id).filter(function(x){ return x.bpm && x.subdiv === sub; });
  if(h.length < 1) return "";
  var W = 560, H = 140, pl = 34, pr = 10, pt = 10, pb = 22;
  var vals = h.map(function(x){ return x.bpm; }), mn = Math.min.apply(null, vals), mx = Math.max.apply(null, vals);
  if(mx - mn < 20){ mn -= 10; mx += 10; }
  var t0 = new Date(h[0].date).getTime(), t1 = new Date(h[h.length-1].date).getTime(), span = Math.max(1, t1 - t0);
  function X(x){ var f = (new Date(x.date).getTime() - t0) / span; return (W - pr) - f * (W - pr - pl); } // RTL: newest on the left
  function Y(v){ return pt + (1 - (v - mn) / (mx - mn)) * (H - pt - pb); }
  var s = '<svg class="chart" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="היסטוריית טמפו" style="direction:ltr">';
  [mn, (mn + mx) / 2, mx].forEach(function(v){ var y = Y(v).toFixed(1); s += '<line x1="' + pl + '" x2="' + (W - pr) + '" y1="' + y + '" y2="' + y + '" class="grid"/><text x="' + (pl - 6) + '" y="' + (+y + 4) + '" class="ax" text-anchor="end">' + Math.round(v) + '</text>'; });
  var plan = h.filter(function(x){ return !x.legacy && x.kind !== "work"; });
  if(plan.length > 1){
    var d = "M" + X(plan[0]).toFixed(1) + "," + Y(plan[0].bpm).toFixed(1);
    for(var i = 1; i < plan.length; i++) d += "H" + X(plan[i]).toFixed(1) + "V" + Y(plan[i].bpm).toFixed(1);
    s += '<path d="' + d + '" class="step"/>';
  }
  h.forEach(function(x){
    var cx = X(x).toFixed(1), cy = Y(x.bpm).toFixed(1);
    if(x.legacy) s += '<circle cx="' + cx + '" cy="' + cy + '" r="4" class="p-old"/>';
    else if(x.kind === "base") s += '<rect x="' + (cx - 5) + '" y="' + (cy - 5) + '" width="10" height="10" rx="2" class="p-base"/>';
    else s += '<circle cx="' + cx + '" cy="' + cy + '" r="4" class="p-new"/>';
  });
  s += '<text x="' + (W - pr) + '" y="' + (H - 6) + '" class="ax" text-anchor="end">' + RT.fmtDate(h[0].date) + '</text>';
  if(h.length > 1) s += '<text x="' + pl + '" y="' + (H - 6) + '" class="ax" text-anchor="start">' + RT.fmtDate(h[h.length-1].date) + '</text>';
  return s + '</svg>';
}
function renderDetail(id){
  var r = PLAN.RUD[id], b = S.latestBaseline(id), cm = S.cleanMax(id), fc = S.forecast(id), hist = S.history(id);
  var h = '<header class="d-h"><h2>' + esc(r.name) + '</h2><span class="en" dir="ltr">' + esc(r.en) + '</span></header>' +
    '<div class="stickbox sm">' + RT.stickHTML(r.stick) + '</div>' +
    '<p class="d-sub">' + subTxt(r.subdiv) + ' · דרגה ' + r.tier + '</p>' +
    '<dl class="kv"><div><dt>מבחן בסיס</dt><dd class="num">' + (b ? b.bpm : "—") + '</dd></div><div><dt>מקס נקי</dt><dd class="num">' + (cm ? cm.bpm : "—") + '</dd></div><div><dt>בפעם הבאה</dt><dd class="num">' + S.workTempo(id) + '</dd></div></dl>';
  h += '<h3>היסטוריית טמפו</h3>' + chart(id) + '<p class="muted small">בגרף רק ' + subTxt(r.subdiv) + '. כל השאר ברשימה.</p>';
  if(hist.length){
    h += '<ul class="hist">' + hist.slice(-8).reverse().map(function(x){
      return '<li' + (x.legacy ? ' class="old"' : '') + '><span>' + RT.fmtDate(x.date) + ' · <b class="num">' + x.bpm + '</b> BPM</span><small>' + esc(x.what) + (x.subdiv ? " · " + subTxt(x.subdiv) : " · חלוקה לא צוינה") + '</small></li>';
    }).join("") + '</ul>';
  } else h += '<p class="muted small">עוד אין היסטוריה לרודימנט הזה.</p>';
  h += '<h3>תחזית</h3>';
  if(fc){
    h += '<table class="tbl fc"><thead><tr>' + fc.months.map(function(m){ return '<th>' + (m.m === 1 ? "חודש" : m.m + " חודשים") + '</th>'; }).join("") + '</tr></thead><tbody><tr>' +
      fc.months.map(function(m){ return '<td class="num">' + (m.lo === m.hi ? m.lo : m.lo + '–' + m.hi) + '</td>'; }).join("") + '</tr></tbody></table>' +
      '<p class="muted small">הערכה, לא הבטחה · מבוססת על ' + esc(fc.level) + ' ועל הבסיס ' + fc.base + '.</p>';
  } else h += '<p class="muted small">התחזית מופיעה אחרי מבחן בסיס של הרודימנט הזה.</p>';
  if(S.stuck(id)) h += '<p class="hint-line">אין התקדמות כבר 4 שבועות: בדוק טכניקה. מתח, גובה, ריבאונד.</p>';
  h += '<p class="goal">♩ ' + esc(PLAN.GOAL.note) + '</p>';
  $("rDetail").innerHTML = h;
}
$("rBaseline").addEventListener("click", startBaseline);

/* custom exercises: still visible and editable (never deleted) */
function renderCustom(){
  var box = $("customList"), rows = [];
  (RT.state.customEx || []).forEach(function(ex){ rows.push({ex:RT.allEx().filter(function(x){ return x.id === ex.id; })[0] || ex, own:true}); });
  RT.EXERCISES.forEach(function(ex){ if(RT.customOf(ex.id).length) rows.push({ex:ex, own:false}); });
  if(!rows.length){ box.innerHTML = '<p class="muted small">עוד אין תרגילים אישיים.</p>'; return; }
  box.innerHTML = "";
  rows.forEach(function(row){
    var ex = row.ex, subs = row.own ? RT.allSubs(ex) : RT.customOf(ex.id);
    var c = el("div", {"class":"cex", "data-ex":ex.id});
    c.innerHTML = '<div class="cex-h"><b>' + esc(ex.name) + '</b>' + (row.own ? '<button type="button" class="btn sm" data-act="editex">ערוך</button>' : '') + '<button type="button" class="btn sm" data-act="addsub">+ תת־תרגיל</button></div>' +
      (row.own && ex.how ? '<p class="muted small">' + esc(ex.how) + '</p>' : '') +
      '<ul>' + subs.map(function(s){ var lc = RT.latestClean(s.id);
        return '<li data-sub="' + esc(s.id) + '"><span>' + esc(s.name) + (lc ? ' · <span class="num">' + lc.clean + '</span>' : '') + '</span><span class="stickbox xs">' + RT.stickHTML(s) + '</span>' + (s.custom ? '<button type="button" class="btn sm" data-act="editsub">ערוך</button>' : '') + '</li>'; }).join("") + '</ul>';
    c.querySelectorAll("[data-act]").forEach(function(b){
      b.addEventListener("click", function(){
        var li = b.closest("li"), sid = li && li.dataset.sub, act = b.dataset.act;
        if(act === "editex") exForm(ex); else if(act === "addsub") subForm(ex, null); else if(act === "editsub") subForm(ex, RT.SUB[sid]);
      });
    });
    box.appendChild(c);
  });
}
function subForm(ex, s){
  var body = '<label class="fld"><span>שם תת־התרגיל</span><input type="text" class="tin" id="fSubName" maxlength="60"></label>' +
    '<label class="fld"><span>סטיקינג (R / L, ‏&gt; לדגש, r/l לתו חן, z לבאז)</span><input type="text" class="tin" id="fSubStick" maxlength="80" dir="ltr" placeholder="R>R L>L"></label>' +
    '<label class="fld"><span>הערה קצרה (לא חובה)</span><input type="text" class="tin" id="fSubHint" maxlength="120"></label>';
  modal(s ? "עריכת תת־תרגיל" : "תת־תרגיל חדש · " + ex.name, body, [{t:s ? "שמור" : "הוסף", primary:true, fn:function(){
    var name = $("fSubName").value.trim(); if(!name){ RT.toast("תן שם לתת־התרגיל"); return false; }
    var stick = $("fSubStick").value.trim(), hint = $("fSubHint").value.trim();
    if(s){ s.name = name; s.stick = stick; if(hint) s.hint = hint; else delete s.hint; }
    else {
      if(!Array.isArray(RT.state.custom[ex.id])) RT.state.custom[ex.id] = [];
      var o = {id:"c_" + Date.now().toString(36) + Math.random().toString(36).slice(2,6), name:name, stick:stick, custom:true}; if(hint) o.hint = hint;
      RT.state.custom[ex.id].push(o);
    }
    RT.save(); RT.indexSubs(); renderCustom(); RT.toast("נשמר ✓");
  }}, {t:"ביטול"}]);
  if(s){ $("fSubName").value = s.name; $("fSubStick").value = s.stick || ""; $("fSubHint").value = s.hint || ""; }
}
function exForm(ex){
  var body = '<label class="fld"><span>שם התרגיל</span><input type="text" class="tin" id="fExName" maxlength="60"></label>' +
    '<label class="fld"><span>איך מנגנים (הערה קצרה)</span><textarea class="tin" id="fExHow" rows="2" maxlength="300"></textarea></label>' +
    (ex ? '' : '<label class="fld"><span>תת־תרגיל ראשון</span><input type="text" class="tin" id="fExSub" maxlength="60" value="בסיסי"></label><label class="fld"><span>סטיקינג</span><input type="text" class="tin" id="fExStick" maxlength="80" dir="ltr" placeholder="RLRL"></label>');
  modal(ex ? "עריכת תרגיל" : "תרגיל חדש", body, [{t:ex ? "שמור" : "צור תרגיל", primary:true, fn:function(){
    var name = $("fExName").value.trim(); if(!name){ RT.toast("תן שם לתרגיל"); return false; }
    var how = $("fExHow").value.trim();
    if(ex){ var c = RT.state.customEx.filter(function(x){ return x.id === ex.id; })[0]; if(c){ c.name = name; c.how = how; } }
    else {
      var id = "cx_" + Date.now().toString(36) + Math.random().toString(36).slice(2,5);
      RT.state.customEx.push({id:id, name:name, cat:"rud", how:how, custom:true});
      RT.state.custom[id] = [{id:"c_" + Date.now().toString(36) + Math.random().toString(36).slice(2,6), name:$("fExSub").value.trim() || "בסיסי", stick:$("fExStick").value.trim(), custom:true}];
    }
    RT.save(); RT.indexSubs(); renderCustom(); RT.toast("נשמר ✓");
  }}, {t:"ביטול"}]);
  if(ex){ $("fExName").value = ex.name; $("fExHow").value = ex.how || ""; }
}
$("addEx").addEventListener("click", function(){ exForm(null); });

/* ======================= הגדרות ======================= */
function renderSettings(){
  var Sy = RT.sync.state();
  $("syncCode").value = Sy.code; $("syncServer").value = Sy.server;
  $("syncServerFld").hidden = location.protocol !== "file:";
  renderSync();
  $("setRest").value = RT.settings.restSec;
  $("setSubClicks").checked = RT.settings.subClicks !== false;
  renderMetroSound();
  var meta = RT.readJSON(RT.KEYS.meta, {}) || {};
  $("migInfo").textContent = meta.fromV1 ? "הנתונים מגרסה 1 הועברו אוטומטית ב־" + RT.fmtDate(meta.at, true) + ". עותק מלא נשמר בדפדפן כגיבוי." : "";
}
/* Google Identity Services: one init for the button and the quiet re-sign-in */
var gsiInitFor = "", gsiMountedFor = "", gsiLoading = null;
function loadGsi(){
  if(window.google && google.accounts && google.accounts.id) return Promise.resolve();
  if(gsiLoading) return gsiLoading;
  gsiLoading = new Promise(function(res, rej){
    var s = document.createElement("script");
    s.id = "gsiScript"; s.src = "https://accounts.google.com/gsi/client?hl=he"; s.async = true;
    s.onload = function(){ res(); };
    s.onerror = function(){ gsiLoading = null; rej(new Error("gsi")); };
    document.head.appendChild(s);
  });
  return gsiLoading;
}
function initGsi(clientId){
  if(!window.google || !google.accounts || !google.accounts.id) return false;
  if(gsiInitFor === clientId) return true;
  gsiInitFor = clientId;
  google.accounts.id.initialize({client_id:clientId, callback:function(resp){ if(resp && resp.credential) RT.sync.signIn(resp.credential); },
    auto_select:true, cancel_on_tap_outside:true, itp_support:true, use_fedcm_for_prompt:true});
  return true;
}
function mountGsi(clientId){
  if(gsiMountedFor === clientId && $("googleBtn") && $("googleBtn").childNodes.length) return;
  gsiMountedFor = clientId;
  loadGsi().then(function(){
    if(!initGsi(clientId)) return;
    var b = $("googleBtn"); if(!b) return;
    b.innerHTML = "";
    google.accounts.id.renderButton(b, {theme:"outline", size:"large", shape:"pill", text:"signin_with", locale:"he", width:240});
  }, function(){ gsiMountedFor = ""; var h = $("googleHint"); if(h){ h.hidden = false; h.textContent = "כפתור Google לא נטען. בדוק את החיבור ונסה לרענן."; } });
}
var lastSilent = 0;
function silentGoogle(){
  var id = RT.sync.clientId();
  if(!id || !RT.sync.needsRefresh() || navigator.onLine === false) return;
  if(Date.now() - lastSilent < 10*60000) return;
  lastSilent = Date.now();
  loadGsi().then(function(){ if(initGsi(id)) google.accounts.id.prompt(); }, function(){});
}
RT.sync.silent = silentGoogle;
function renderAccount(){
  var slot = $("googleSlot"); if(!slot) return;
  var id = RT.sync.clientId(), a = RT.sync.account(), pv = RT.isPreview();
  slot.hidden = !id;
  var showWho = a.signedIn || a.expired;
  $("googleSigned").hidden = !showWho;
  $("googleBtn").hidden = !!a.signedIn;
  $("googleWho").textContent = showWho ? ("מחובר: " + (a.email || a.name || "חשבון Google")) : "";
  $("googleHint").hidden = !!a.signedIn;
  $("googleHint").textContent = a.expired ? "פג תוקף הכניסה. היכנס שוב עם Google." : "כל חשבון Google רואה רק את התרגולים שלו. בלי כניסה הנתונים נשארים במכשיר.";
  var opened = $("claimBox").dataset.open === "1";
  var pending = a.signedIn && a.hold && !a.claimChecked;
  var showClaim = !pv && a.signedIn && !a.claimed && a.claimChecked && (a.hold || opened);
  $("claimPending").hidden = !pending;
  $("claimBox").hidden = !showClaim;
  $("claimLink").hidden = pv || !(a.signedIn && !a.claimed && a.claimChecked && !showClaim);
  $("claimedNote").hidden = !(a.signedIn && a.claimed);
  $("legacyCode").hidden = !!(a.signedIn || a.expired);
  if(id && !a.signedIn) mountGsi(id);
  if(id && a.expired) silentGoogle();
}
function renderSync(){
  renderAccount();
  var Sy = RT.sync.state(), st = RT.sync.status(), LBL = {none:"לא מוגדר", ok:RT.isPreview() ? "קריאה בלבד" : "מסונכרן", wait:"ממתין", err:"שגיאה", hold:"ממתין לשיוך"};
  document.querySelectorAll("[data-sync-dot]").forEach(function(d){ d.className = "sync-dot " + (st === "none" || st === "hold" ? "" : st); d.title = "סנכרון: " + (LBL[st] || st); });
  var box = $("syncStatus"); if(!box) return;
  var h = 'סטטוס: <b data-st="' + st + '">' + LBL[st] + '</b>', n = RT.sync.pending();
  if(st === "none"){
    var a = RT.sync.account();
    if(a.expired) h += ' · פג תוקף הכניסה. היכנס שוב עם Google';
    else h += ' · הזן קוד גישה' + ($("syncServerFld").hidden ? '' : ' וכתובת שרת') + ' ולחץ „שמור”';
  } else if(st === "hold"){
    h += RT.isPreview() ? ' · בתצוגה המקדימה אין שיוך היסטוריה' : ' · אפשר לשייך היסטוריה קיימת, או להמשיך עם חשבון ריק';
    if(Sy.lastErr) h += '<br><span class="bad">' + esc(Sy.lastErr) + '</span>';
  } else {
    if(RT.sync.busy()) h += ' · מסנכרן…';
    else if(n && !RT.isPreview()) h += ' · <span data-sync-pending>' + n + '</span> שינויים ממתינים';
    if(Sy.lastOk) h += '<br>' + (RT.isPreview() ? 'נקרא לאחרונה' : 'סונכרן לאחרונה') + ': <span data-sync-last>' + RT.fmtDate(Sy.lastOk, true) + '</span>';
    if(Sy.counts) h += ' · <span data-sync-count>' + (Sy.counts.total || 0) + '</span> רשומות בענן';
    if(Sy.lastOk) h += ' · התקבלו עכשיו: <span data-sync-received>' + (Sy.received || 0) + '</span>';
    if(st === "err") h += '<br><span class="bad">' + esc(Sy.lastErr) + (Sy.authErr ? ' – בדוק את הקוד ולחץ „שמור”' : ' – ננסה שוב אוטומטית') + '</span>';
  }
  box.innerHTML = h;
}
RT.sync.onChange(renderSync);
RT.sync.onApplied(function(){ if(route !== "practice" && route !== "baseline") renderRoute(); });
function saveSync(){
  if(!RT.sync.setConfig($("syncCode").value, $("syncServer").value)){ RT.toast("כתובת השרת צריכה להתחיל ב־https://"); $("syncServer").focus(); return false; }
  return true;
}
function syncDirty(){ var Sy = RT.sync.state(); return $("syncCode").value.trim() !== Sy.code || $("syncServer").value.trim() !== Sy.server; }
$("syncSave").addEventListener("click", function(){
  if(!saveSync()) return;
  var a = RT.sync.account();
  RT.toast(RT.sync.configured() ? (a.hold ? "נשמר" : "נשמר – הסנכרון מתחיל") : (RT.sync.state().code ? "חסרה כתובת שרת" : "הסנכרון כבוי"));
});
["syncCode","syncServer"].forEach(function(id){ $(id).addEventListener("keydown", function(e){ if(e.key === "Enter"){ e.preventDefault(); $("syncSave").click(); } }); });
$("syncTest").addEventListener("click", function(){
  if(syncDirty() && !saveSync()) return;
  if(!RT.sync.configured()){ RT.toast(RT.sync.account().signedIn ? "חסרה כתובת שרת" : "קודם הזן קוד גישה"); return; }
  $("syncStatus").innerHTML = 'סטטוס: <b>בודק חיבור…</b>';
  RT.sync.test().then(function(j){ RT.toast("החיבור תקין ✓ · " + ((j.counts && j.counts.total) || 0) + " רשומות בענן"); }, function(e){ RT.toast("החיבור נכשל ✗ " + (e && e.message || "")); });
});
$("syncNow").addEventListener("click", function(){
  if(syncDirty() && !saveSync()) return;
  if(RT.sync.account().hold && !RT.isPreview()){ RT.toast("קודם לשייך את ההיסטוריה, או להמשיך בלי שיוך"); return; }
  if(!RT.sync.full()) RT.toast(RT.sync.account().signedIn ? "חסרה כתובת שרת" : "קודם הזן קוד גישה");
});
$("googleOut").addEventListener("click", function(){ RT.sync.signOut(); });
$("claimBtn").addEventListener("click", function(){
  var btn = $("claimBtn"); btn.disabled = true;
  RT.sync.claim($("claimCode").value).then(function(){ btn.disabled = false; $("claimBox").dataset.open = ""; RT.toast("ההיסטוריה שויכה לחשבון הזה"); renderAccount(); },
    function(e){ btn.disabled = false; RT.toast(e && e.message || "השיוך נכשל"); renderAccount(); });
});
$("claimSkip").addEventListener("click", function(){ RT.sync.skipClaim(); $("claimBox").dataset.open = ""; RT.toast("החשבון מתחיל בלי היסטוריה קודמת"); renderAccount(); });
$("claimLink").addEventListener("click", function(){ $("claimBox").dataset.open = "1"; renderAccount(); $("claimCode").focus(); });
$("claimCode").addEventListener("keydown", function(e){ if(e.key === "Enter"){ e.preventDefault(); $("claimBtn").click(); } });
$("setRest").addEventListener("change", function(){ var v = parseInt(this.value, 10); if(!isFinite(v)) v = RT.DEFAULT_SETTINGS.restSec; v = Math.max(3, Math.min(120, v)); this.value = v; RT.settings.restSec = v; RT.saveSettings(); });
$("setSubClicks").addEventListener("change", function(){ RT.settings.subClicks = this.checked; RT.saveSettings(); });
function renderMetroSound(){
  var St = RT.settings;
  document.querySelectorAll("#metroSoundSeg [data-sound]").forEach(function(b){ var on = b.dataset.sound === St.metroSound; b.classList.toggle("on", on); b.setAttribute("aria-checked", String(on)); });
  $("setVol").value = St.metroVolume; $("setVolVal").textContent = St.metroVolume;
  $("setLoud").checked = St.metroLoud;
}
function setMetro(patch){ Object.assign(RT.settings, patch); RT.normMetroSettings(RT.settings); RT.saveSettings(); RT.metro.applySound(); renderMetroSound(); }
document.querySelectorAll("#metroSoundSeg [data-sound]").forEach(function(b){ b.addEventListener("click", function(){ setMetro({metroSound:b.dataset.sound}); RT.metro.preview(); }); });
$("setVol").addEventListener("input", function(){ setMetro({metroVolume:+$("setVol").value}); });
$("setLoud").addEventListener("change", function(){ setMetro({metroLoud:$("setLoud").checked}); });
$("metroPreview").addEventListener("click", function(){ RT.metro.preview(); });
renderMetroSound();
/* export / import (import only adds what is missing; it never replaces or deletes) */
$("exportBtn").addEventListener("click", function(){
  var payload = RT.exportPayload(); payload.studio = S.raw();
  var blob = new Blob([JSON.stringify(payload, null, 2)], {type:"application/json"});
  var a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "rudiments-" + RT.ymd(new Date()) + ".json";
  document.body.appendChild(a); a.click(); setTimeout(function(){ URL.revokeObjectURL(a.href); a.remove(); }, 500);
  RT.toast("קובץ הנתונים הורד");
});
$("importBtn").addEventListener("click", function(){ $("importFile").value = ""; $("importFile").click(); });
$("importFile").addEventListener("change", function(){
  var f = $("importFile").files && $("importFile").files[0]; if(!f) return;
  var rd = new FileReader();
  rd.onload = function(){
    var p; try{ p = RT.parseImport(rd.result); }catch(e){ RT.toast("הקובץ אינו קובץ נתונים תקין"); return; }
    modal("ייבוא נתונים", '<p>נמצאו <b>' + p.n + '</b> רשומות' + (p.nc ? ' ו־' + p.nc + ' תרגילים אישיים' : '') + ' בקובץ. יתווספו רק רשומות שעוד אין במכשיר.</p>',
      [{t:"ייבוא", primary:true, fn:function(){ RT.applyImport(p, false); renderRoute(); RT.toast("הנתונים מוזגו בהצלחה"); }}, {t:"ביטול"}]);
  };
  rd.readAsText(f);
});

/* ======================= dialogs ======================= */
var modalKeep = null;
function modal(title, bodyHTML, btns){
  $("modalTitle").textContent = title; $("modalBody").innerHTML = bodyHTML;
  var bx = $("modalBtns"); bx.innerHTML = "";
  btns.forEach(function(b){
    var n = el("button", {"type":"button", "class":"btn" + (b.primary ? " primary" : "")}, esc(b.t));
    n.addEventListener("click", function(){ if(b.fn && b.fn() === false) return; closeModal(); });
    bx.appendChild(n);
  });
  modalKeep = document.activeElement;
  $("modal").hidden = false;
}
function closeModal(){ $("modal").hidden = true; if(modalKeep && modalKeep.focus) try{ modalKeep.focus(); }catch(e){} }
$("modal").addEventListener("click", function(e){ if(e.target === $("modal")) closeModal(); });
RT.modal = modal;

/* ======================= keyboard ======================= */
document.addEventListener("keydown", function(e){
  var tag = (e.target.tagName || "").toLowerCase();
  if(tag === "input" || tag === "textarea" || tag === "select" || e.target.isContentEditable) return;
  if(e.ctrlKey || e.metaKey || e.altKey) return;
  if(!$("modal").hidden){ if(e.key === "Escape"){ e.preventDefault(); closeModal(); } return; }
  var k = e.key;
  if(route === "practice"){
    var P = SES.state();
    if(e.code === "Space"){ e.preventDefault(); if(e.target.blur) e.target.blur(); RT.ensureAudio(); SES.togglePause(); }
    else if(k === "ArrowUp"){ e.preventDefault(); SES.adjust(e.shiftKey ? 5 : 1); }
    else if(k === "ArrowDown"){ e.preventDefault(); SES.adjust(e.shiftKey ? -5 : -1); }
    else if((k === "1" || k === "2" || k === "3") && P.phase === "rest"){ e.preventDefault(); SES.rate({"1":"clean", "2":"ok", "3":"broke"}[k]); }
    else if(k === "Enter" && P.phase === "rest"){ e.preventDefault(); SES.next(); }
    else if(k === "Escape"){ e.preventDefault(); exitPractice(); }
  } else if(route === "baseline"){
    if(e.code === "Space"){ e.preventDefault(); if(e.target.blur) e.target.blur(); RT.ensureAudio(); BL.play(); }
    else if(k === "ArrowUp"){ e.preventDefault(); BL.adjust(e.shiftKey ? 5 : 1); }
    else if(k === "ArrowDown"){ e.preventDefault(); BL.adjust(e.shiftKey ? -5 : -1); }
  }
});

/* ======================= PWA install ======================= */
(function(){
  var installBtn = $("installBtn"), iosHint = $("iosInstallHint"), done = $("installDone"), installEvt = null;
  function isStandalone(){ return (window.matchMedia && matchMedia("(display-mode: standalone)").matches) || window.navigator.standalone === true; }
  function isIos(){ var ua = navigator.userAgent || ""; return (/iPad|iPhone|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)) && !window.MSStream; }
  if(isStandalone()){ installBtn.hidden = true; iosHint.hidden = true; done.hidden = false; }
  else if(isIos()) iosHint.hidden = false;
  window.addEventListener("beforeinstallprompt", function(e){ e.preventDefault(); installEvt = e; installBtn.hidden = false; iosHint.hidden = true; });
  window.addEventListener("appinstalled", function(){ installEvt = null; installBtn.hidden = true; done.hidden = false; done.textContent = "האפליקציה הותקנה בהצלחה."; });
  installBtn.addEventListener("click", function(){
    if(!installEvt) return;
    var ev = installEvt; installEvt = null; installBtn.hidden = true; ev.prompt();
    Promise.resolve(ev.userChoice).then(function(c){ if(c && c.outcome === "accepted"){ done.hidden = false; done.textContent = "האפליקציה הותקנה בהצלחה."; } else { installBtn.hidden = false; installEvt = ev; } }).catch(function(){});
  });
  if("serviceWorker" in navigator && /^https?:$/.test(location.protocol)) navigator.serviceWorker.register("sw.js").catch(function(){ return null; });
})();

/* ======================= boot ======================= */
if(RT.demo){ $("demoBanner").hidden = false; document.body.classList.add("is-demo"); }
else if(RT.isPreview()){ $("previewBanner").hidden = false; $("previewNote").hidden = false; document.body.classList.add("is-preview"); }
RT.onChange(function(what){ if((what === "studio" || what === "plan") && route === "today") renderToday(); });
if(!location.hash) history.replaceState(null, "", "#today");
go();
if(RT.demo && RT.demoJump) RT.demoJump();
if(RT.migratedNow && !RT.demo) RT.toast("הנתונים מגרסה 1 הועברו ✓ (נשמר גיבוי)");
document.addEventListener("visibilitychange", function(){ if(!document.hidden && route === "today") renderToday(); });

// test / debugging hooks
function copy(o){ return JSON.parse(JSON.stringify(o)); }
window.__rt = {
  state:function(){ return copy(RT.state); },
  plan:function(){ return copy(RT.plan); },
  studio:function(){ return copy(S.raw()); },
  today:function(){ return copy(S.todaySession()); },
  P:function(){ var P = SES.state(); return copy({phase:P.phase, i:P.i, bpm:P.bpm, paused:P.paused, bars:P.bars, elapsed:P.elapsed, restHold:P.restHold, restKind:P.restKind,
    dec:P.dec, rec:P.rec, run:P.run, runs:P.runs, step:SES.step(), steps:P.steps.map(function(x){ return {key:x.key, sec:x.sec, bpm:x.bpm}; }), n:P.steps.length,
    stopped:P.stopped, resumed:P.resumed, results:P.results, blockOver:!!P.blockOver}); },
  B:function(){ var B = BL.state(); return copy(B); },
  metro:function(){ return {bpm:RT.metro.bpm, running:RT.metro.running, sub:RT.metro.sub, log:RT.metro.log.slice()}; },
  settings:function(){ return copy(RT.settings); },
  sync:function(){ var Sy = RT.sync.state(), a = RT.sync.account(); return copy({cursor:Sy.cursor, lastOk:Sy.lastOk, lastErr:Sy.lastErr, pending:RT.sync.pending(), counts:Sy.counts, received:Sy.received, status:RT.sync.status(), busy:RT.sync.busy(), sub:a.sub, hold:a.hold, claimed:a.claimed, preview:RT.isPreview()}); },
  syncFlush:function(){ return RT.sync.flush(); },
  ui:function(){ return copy(RT.ui); },
  wake:function(){ return RT.wake.mode; }
};
})();
