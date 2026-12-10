/* Tempo Studio: the 12-month practice plan as DATA. PAD ONLY: every block is playable on a practice pad (no kit,
   toms, hi-hat, cymbals or feet), and the copy says "פד".
   Plan source (from Maestro's plan, docs/rebuild/plan-research-canvas.txt).
   Nothing here touches storage or the DOM. js/studio.js derives today's session, stage, rotation day, tempos,
   raise suggestions and the forecast from this file plus the records Paul creates by practising.
   Subdivisions use the same strings as the legacy `subdiv` field: "שמיניות" / "שש-עשריות". */
(function(){
"use strict";
// browser: window.RT.PLAN; Pages Functions (functions/api/mentor.js) import the same data via module.exports
var RT = typeof window !== "undefined" ? (window.RT = window.RT || {}) : {};
var S8 = "שמיניות", S16 = "שש-עשריות";

/* Plan rudiments. `stick` follows the library notation (R/L main, r/l grace, > accent, z buzz).
   `lib`: legacy library sub-exercises whose history belongs to this rudiment (shown, never rewritten).
   `parent`: whose tempo seeds this one until it has its own clean data. */
var RUDIMENTS = [
  // Tier 1 (Vic Firth): the foundation, measured by the baseline test
  {id:"single", tier:1, name:"סינגל סטרוק", en:"Single Stroke Roll", subdiv:S16, stick:"RLRL RLRL", lib:["single16","single8"]},
  {id:"buzz", tier:1, name:"באז רול", en:"Multiple Bounce Roll", subdiv:S16, stick:"Rz Lz Rz Lz", lib:["r_buzz"], parent:"double"},
  {id:"double", tier:1, name:"דאבל סטרוק", en:"Double Stroke Open Roll", subdiv:S16, stick:"RRLL RRLL", lib:["d_16","double8","r_open","d_acc2"]},
  {id:"para", tier:1, name:"פרדידל", en:"Single Paradiddle", subdiv:S16, stick:">RLRR >LRLL", lib:["para8"]},
  {id:"flam", tier:1, name:"פלאם", en:"Flam", subdiv:S8, stick:"lR rL", lib:["flamR","flamL"]},
  {id:"drag", tier:1, name:"דראג", en:"Drag", subdiv:S8, stick:"llR rrL", lib:["drag","dr_ruff"], parent:"flam"},
  {id:"weak", tier:1, name:"סינגל מיד חלשה", en:"Weak-hand lead singles", subdiv:S16, stick:"LRLR LRLR", lib:["singleL"], parent:"single"},
  {id:"accent", tier:1, name:"אקצנט וטאפ", en:"Stick Control: accents and taps", subdiv:S16, stick:">RLRL >LRLR", lib:["s_acc4alt","s_acc4r"], parent:"single"},
  // Tier 2: expansion
  {id:"single4", tier:2, name:"סינגל סטרוק 4", en:"Single Stroke Four", subdiv:S16, stick:"RLRL LRLR", lib:[], parent:"single"},
  {id:"single7", tier:2, name:"סינגל סטרוק 7", en:"Single Stroke Seven", subdiv:S16, stick:"RLRLRLR LRLRLRL", lib:[], parent:"single"},
  {id:"dpara", tier:2, name:"פרדידל כפול", en:"Double Paradiddle", subdiv:S16, stick:">RLRLRR >LRLRLL", lib:["p_double"], parent:"para"},
  {id:"tpara", tier:2, name:"טריפל פרדידל", en:"Triple Paradiddle", subdiv:S16, stick:">RLRLRLRR >LRLRLRLL", lib:["p_triple"], parent:"para"},
  {id:"pdd", tier:2, name:"פרדידל־דידל", en:"Paradiddle-Diddle", subdiv:S16, stick:">RLRRLL >LRLLRR", lib:["p_pdd"], parent:"para"},
  {id:"r5", tier:2, name:"רול של 5", en:"Five Stroke Roll", subdiv:S16, stick:"RRLL >R LLRR >L", lib:["r5","r5_l","r5_acc"], parent:"double"},
  {id:"r7", tier:2, name:"רול של 7", en:"Seven Stroke Roll", subdiv:S16, stick:"RRLLRR >L", lib:["r7","r7_l","r7_acc"], parent:"double"},
  {id:"r9", tier:2, name:"רול של 9", en:"Nine Stroke Roll", subdiv:S16, stick:"RRLLRRLL >R", lib:["r9","r9_l","r9_acc"], parent:"double"},
  {id:"flamtap", tier:2, name:"פלאם טאפ", en:"Flam Tap", subdiv:S8, stick:"lRR rLL", lib:["f_tap"], parent:"flam"},
  {id:"flamacc", tier:2, name:"פלאם אקסנט", en:"Flam Accent", subdiv:S8, stick:"lRLR rLRL", lib:["f_acc"], parent:"flam"},
  {id:"l25", tier:2, name:"לסון 25", en:"Lesson 25", subdiv:S8, stick:"llRLR rrLRL", lib:["dr_l25"], parent:"drag"},
  {id:"sdt", tier:2, name:"דראג טאפ", en:"Single Drag Tap", subdiv:S8, stick:"llRL rrLR", lib:["dr_tap"], parent:"drag"},
  // Tier 3: depth
  {id:"r6", tier:3, name:"רול של 6", en:"Six Stroke Roll", subdiv:S16, stick:">R LLRR >L", lib:["r6","r6_l"], parent:"double"},
  {id:"r13", tier:3, name:"רול של 13", en:"Thirteen Stroke Roll", subdiv:S16, stick:"RRLLRRLLRRLL >R", lib:["r13","r13_l","r13_acc"], parent:"double"},
  {id:"r17", tier:3, name:"רול של 17", en:"Seventeen Stroke Roll", subdiv:S16, stick:"RRLLRRLLRRLLRRLL >R", lib:["r17","r17_l","r17_acc"], parent:"double"},
  {id:"sdd", tier:3, name:"סינגל דרגדידל", en:"Single Dragadiddle", subdiv:S16, stick:"llRLRR rrLRLL", lib:[], parent:"para"},
  {id:"flammill", tier:3, name:"פלאם מיל", en:"Flammed Mill", subdiv:S16, stick:"lRRLR rLLRL", lib:[], parent:"flam"},
  {id:"swiss", tier:3, name:"סוויס ארמי טריפלט", en:"Swiss Army Triplet", subdiv:S8, stick:"lRRL lRRL", lib:[], parent:"flam"},
  {id:"flamacue", tier:3, name:"פלאמקיו", en:"Flamacue", subdiv:S8, stick:"lR>LRL lR", lib:["f_cue"], parent:"flam"},
  // Tier 4: integration (slow samples)
  {id:"triple", tier:4, name:"טריפל סטרוק רול", en:"Triple Stroke Roll", subdiv:S16, stick:"RRR LLL", lib:["r_triple","r_triple_l"], parent:"double"},
  {id:"fpara", tier:4, name:"פלאם פרדידל", en:"Flam Paradiddle", subdiv:S16, stick:"lRLRR rLRLL", lib:["f_para"], parent:"para"},
  {id:"pataflafla", tier:4, name:"פטפלפלה", en:"Pataflafla", subdiv:S16, stick:"lRLRrL rLRLlR", lib:[], parent:"flam"},
  {id:"ratamacue", tier:4, name:"רטמקיו", en:"Single Ratamacue", subdiv:S8, stick:"llRLR rrLRL", lib:[], parent:"drag"},
  // practice-only material (not a rudiment of its own)
  {id:"chain", tier:0, name:"שרשרת רודימנטים", en:"Rudiment chain", subdiv:S16, stick:"RLRL RRLL >RLRR >LRLL", lib:[], parent:"para"}
];
var RUD = {}; RUDIMENTS.forEach(function(r){ RUD[r.id]=r; });

var TIERS = [
  {n:1, name:"דרגה 1 · בסיס"},
  {n:2, name:"דרגה 2 · הרחבה"},
  {n:3, name:"דרגה 3 · עומק"},
  {n:4, name:"דרגה 4 · שילוב"}
];

/* The 30-minute session: six blocks. `tempo` says how the block's BPM is derived (js/studio.js). */
var BLOCKS = [
  {id:"warmup", title:"חימום", min:5, tempo:"half", what:"סינגלים ודאבלים בחצי מהקצב הנקי שלך, רפוי לגמרי"},
  {id:"technique", title:"טכניקה", min:5, tempo:"fixed", bpm:70, subdiv:S8, what:"סוג מכה אחד מתוך Stick Control, בקצב איטי. מצלמים או מסתכלים במראה"},
  {id:"rudiments", title:"רודימנטים", min:10, tempo:"work", parts:2, bars:16, reps:2, what:"שני הרודימנטים של היום, 5 דקות כל אחד, מהמקסימום הנקי פחות 20 ועולים בצעדים קטנים"},
  {id:"ladder", title:"סולם טמפו", min:5, tempo:"ladder", what:"עולים 5 BPM אחרי כ־90 שניות נקיות, ובסוף יורדים 20 עד 30 BPM וחוזרים לשלוט"},
  {id:"apply", title:"יישום", min:3, tempo:"work", what:"הרודימנט של היום על הפד, עם הדגשים במקומות שונים"},
  {id:"cooldown", title:"קירור", min:2, tempo:"fixed", bpm:60, subdiv:S8, what:"סינגלים איטיים ורפויים, ו־30 שניות מתיחה לכל כיוון של שורש היד"}
];

/* Ladder rule inside the tempo-ladder block */
var LADDER = {stepBpm:5, stepSec:90, dropFromTop:25, dropSec:60};

/* 5-day rotation, advanced by completed sessions (not by weekday). Per stage: the two core rudiments. */
var ROTATION = [
  {day:1, focus:"סינגלים ופרדידלים", technique:"חצי מכה ומכה מלאה", apply:"סינגלים על הפד עם דגש בכל 4 כמילוי", ladder:"single", warm:"single",
    core:{1:["single","para"], 2:["single7","dpara"], 3:["single","sdd"], 4:["fpara","single"]}},
  {day:2, focus:"דאבלים ורולים", technique:"ריבאונד: מכה מלאה וטאפ", apply:"דאבלים על הפד, רול קצר שנגמר בדגש", ladder:"double", warm:"double",
    core:{1:["double","buzz"], 2:["r5","r9"], 3:["r6","r13"], 4:["triple","r17"]}},
  {day:3, focus:"פלאמים", technique:"גובה תו החן: נמוך ושקט", apply:"פלאם על הפד בין טאפים שקטים", ladder:"single", warm:"single",
    core:{1:["flam","drag"], 2:["flamtap","flamacc"], 3:["flamacue","flammill"], 4:["pataflafla","flam"]}},
  {day:4, focus:"שליטה ודינמיקה", technique:"אקצנטים וטאפים בגבהים שונים", apply:"פסאז׳ שקט על הפד ואחר כך חזק, בלי לשנות את הקצב", ladder:"double", warm:"double",
    core:{1:["accent","weak"], 2:["l25","pdd"], 3:["swiss","weak"], 4:["ratamacue","weak"]}},
  {day:5, focus:"שרשור ובדיקה", technique:"מכה מלאה, חצי מכה וטאפ ברצף", apply:"מילוי של 4 תיבות על הפד שמשלב כמה רודימנטים", ladder:"single", warm:"single",
    core:{1:["chain","check"], 2:["chain","check"], 3:["chain","check"], 4:["chain","check"]}}
];
// day 5 "check": one baseline rudiment, rotating week by week
var CHECK_ORDER = ["single","double","para","flam"];

/* 4 stages over 12 months, mapped to the Vic Firth tiers */
var STAGES = [
  {n:1, name:"בסיס", months:[1,3], tier:1, adds:"Tier 1: סינגל, באז, דאבל, פרדידל, פלאם, דראג. ריבאונד ורפיון",
    goal:"סינגלים ופרדידל נקיים, דאבלים שווים, יד חלשה לא נשארת מאחור", exit:"מקסימום נקי עלה בכ־10 עד 15 BPM ושתי הידיים שוות"},
  {n:2, name:"הרחבה", months:[4,6], tier:2, adds:"Tier 2 ותחילת מילר וגבהי אקצנט",
    goal:"אקצנטים נשמעים שונים מטאפים, גם בקצבים בינוניים", exit:"ארבעה שבועות רצופים בלי פגיעה באיכות"},
  {n:3, name:"עומק", months:[7,9], tier:3, adds:"בחירה מ־Tier 3, שרשראות בסגנון Lifetime Warmup",
    goal:"שרשרת של 3 עד 4 רודימנטים בלי עצירה", exit:"16 תיבות נקיות בקצב היעד"},
  {n:4, name:"שילוב", months:[10,12], tier:4, adds:"דגימה איטית מ־Tier 4, עיקר הזמן ליישום על הפד ובקרוואן",
    goal:"רודימנטים שנשמעים כמוזיקה על הסט", exit:"בדיקה חוזרת של מבחן הבסיס"}
];

/* Baseline test (stage 0): ladder per rudiment, 8 bars per tempo, then 16 bars twice at the clean tempo */
var BASELINE = {
  barsPerRung: 8, confirmBars: 16, confirmReps: 2,
  tests: [
    {rud:"single", start:60, step:10, hardStep:5},
    {rud:"double", start:50, step:10, hardStep:5},
    {rud:"para", start:60, step:10, hardStep:5},
    {rud:"flam", start:60, step:5, hardStep:5},
    {rud:"weak", start:60, step:10, hardStep:5}
  ],
  criteria: [
    "שתי הידיים באותה עוצמה והמכות מרווחות שווה, גם ביד החלשה",
    "גובה המקל זהה בשתי הידיים, והדאבלים לא הופכים לשתי מכות נפרדות",
    "אין מתח בכתפיים, בשורש היד ובאמה, ואין לחיצה על המקל",
    "מתאוששים מטעות קטנה בלי לעצור",
    "אחרי 16 התיבות היד עדיין רפויה"
  ]
};

/* Tempo raise rule (Paul approves every change with one tap) */
var RAISE = {
  steps: [ {gapOver:20, by:8}, {gapOver:5, by:4}, {gapOver:-Infinity, by:2} ], // distance below the ceiling → step
  workBelowMax: 20,     // the rudiments block starts at clean max minus 20
  downBy: 5,            // after "נשבר": offer to go down
  never: ["tension","weak","stops","pain"]
};
var REASONS = [
  {id:"tension", name:"מתח"},
  {id:"weak", name:"יד חלשה"},
  {id:"stops", name:"עצירות"},
  {id:"pain", name:"כאב"}
];

/* Adaptive session (direction C, "hybrid"): the app builds each 30-minute session from the data (js/tempo-core.js
   buildSession). Fixed bookends, then rudiment blocks that share the pool by need (allocateMinutes). */
var ADAPTIVE = {
  total: 30, warmMin: 4, techMin: 3, coolMin: 3, minBlock: 3, bars: 16,
  techBpm: 70, coolBpm: 60,
  eighthScore: 15,       // an eighth-note rudiment can't be compared to the 16th-note leader: fixed weight
  scorePlus: 10,         // need = leader clean max − clean max + 10
  weakestX: 1.5,         // the weakest 16th-note rudiment gets ×1.5
  handGapBonus: 10,      // the weak-hand block gets +10 when the hand gap is at least…
  handGapFrom: 10,       // …this many BPM
  // candidates per stage; "single" plays only when it is not the leader (the strongest 16th-note rudiment)
  pool: {1:["double","weak","para","flam","single"], 2:["single7","dpara","r5","flamtap","weak","single"],
    3:["sdd","r6","r13","flammill","weak","single"], 4:["fpara","triple","r17","pataflafla","weak","single"]}
};
/* Stage advance is performance based (not by month). A stage ends when every core rudiment gained at least `gain`
   BPM of clean max since the stage started, the hands are within `handGap` BPM, and `minDays` passed. The app only
   SUGGESTS the move; the stage changes after Paul approves (a "g" record). Stages 2–3 use their own core rudiments
   (a sensible guess, to be confirmed); stage 4 is the last one (its exit is a repeat of the baseline test). */
var STAGE_GATES = {
  1: {core:["single","double","para"], gain:10, band:[10,15], handGap:5, minDays:21},
  2: {core:["single7","dpara","r5"], gain:10, band:[10,15], handGap:5, minDays:21},
  3: {core:["sdd","r6","r13"], gain:10, band:[10,15], handGap:5, minDays:21}
};

/* Forecast: two starting points from the plan (estimates, not promises), 16ths, months 1/3/6/12 */
var FORECAST = {
  months: [1,3,6,12],
  slowFrom: 160, // above this the plan expects slower progress (finger control), gains are halved
  levels: {
    A: {name:"רמת שנה ראשונה", rows:{
      single:{start:[80,100], m:{1:[85,100], 3:[100,115], 6:[110,130], 12:[120,140]}},
      double:{start:[60,80], m:{1:[65,80], 3:[80,95], 6:[90,105], 12:[100,120]}},
      para:{start:[80,100], m:{1:[85,100], 3:[100,115], 6:[110,125], 12:[120,140]}}}},
    B: {name:"חובבן נוח", rows:{
      single:{start:[110,140], m:{1:[110,140], 3:[120,145], 6:[130,155], 12:[140,165]}},
      double:{start:[90,115], m:{1:[90,115], 3:[100,120], 6:[105,130], 12:[115,145]}},
      para:{start:[110,135], m:{1:[110,135], 3:[120,140], 6:[130,150], 12:[140,160]}}}}
  },
  eighthScale: 0.5   // flams / drags (eighths): a more modest estimate
};
var GOAL = {name:"Caravan", quarter:142, note:"יעד ארוך: Caravan, רבע = 142"};

RT.PLAN = {S8:S8, S16:S16, RUDIMENTS:RUDIMENTS, RUD:RUD, TIERS:TIERS, BLOCKS:BLOCKS, LADDER:LADDER, ROTATION:ROTATION,
  CHECK_ORDER:CHECK_ORDER, STAGES:STAGES, ADAPTIVE:ADAPTIVE, STAGE_GATES:STAGE_GATES, BASELINE:BASELINE, RAISE:RAISE, REASONS:REASONS, FORECAST:FORECAST, GOAL:GOAL,
  SESSION_MIN: ADAPTIVE.total, WEEK_GOAL:5};
if(typeof module === "object" && module && module.exports) module.exports = RT.PLAN;
})();
