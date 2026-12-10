# אפיון מוצר – בנייה מחדש של מעקב הרודימנטים

שלב: ניתוח ואפיון בלבד. אין שינוי קוד, ענפים, merge או deploy.
בסיס התוכן: תוכנית הרודימנטים של מאסטרו (`plan-research-canvas.txt`).
מצב קיים: `current-app-audit.md`.

## 1. עקרונות
1. **קל לשימוש.** פותחים, רואים מה עושים היום, לוחצים "התחל".
2. **בלי העתקה ידנית.** התוכנית, הבלוקים, הקצבים, החלוקה, הבסיס והימים בשבוע מחושבים ונרשמים לבד מתוך מה שפול מנגן ומדרג.
3. **רק מעקב ושיפור רודימנטים.** בלי לוחות סטטיסטיקה, תגים, התראות או שיתוף.
4. **מסך תרגול נפרד**, גדול, ממוקד במטרונום, בלי ניווט.
5. **עברית, מימין לשמאל.** מחשב וטאבלט, כפתורים גדולים שאפשר ללחוץ עם מקל ביד.
6. **הנתונים הקיימים נשמרים.** כל ההיסטוריה עוברת, ולא נמחק כלום.

## 2. מסכים
ניווט מינימלי, 3 פריטים: **היום**, **רודימנטים**, **הגדרות** (ערכת צבעים, חשבון וסנכרון, גיבוי).

### 2.1 היום (מסך הבית)
- כותרת: "יום 2 בסבב · דאבלים ורולים", והשלב בתוכנית (למשל "שלב 1 · בסיס").
- רשימת 6 הבלוקים של האימון עם דקות: חימום 5, טכניקה 5, רודימנטים 10, סולם טמפו 5, יישום 3, קירור 2. ליד כל בלוק: הרודימנט, **BPM ההתחלה והחלוקה** (למשל "90 · שש־עשריות").
- כפתור גדול אחד: **התחל אימון**.
- שורה קטנה אחת: "השבוע 3/5 ימים".
- אם עוד לא נעשה מבחן בסיס: במקום הרשימה מופיע כרטיס "מבחן בסיס" עם כפתור "התחל מבחן בסיס".

### 2.2 מסך תרגול (נפרד, מסך מלא)
- בלי סרגל ניווט ובלי כותרות מסך.
- למעלה: שם הבלוק והרודימנט, סטיקינג, "בלוק 3/6".
- במרכז: **BPM ענק**, ומתחתיו החלוקה (שמיניות / שש־עשריות).
- נקודות פעמה גדולות, פס זמן של הבלוק, ומונה תיבות (למשל "תיבה 9/16 · חזרה 1/2") בבלוקים שבהם סופרים תיבות.
- כפתור הפעלה/השהיה גדול. שינוי טמפו ב־±1 / ±2 / ±5 בכפתורים גדולים בצדדים.
- בסיום כל בלוק: **דירוג בלחיצה אחת**: נקי / סביר / נשבר. אופציונלי, כפתור קטן "למה": מתח / יד חלשה / עצירות / כאב (נשמר כסיבת עצירה).
- המערכת מחליטה לבד מה לעשות עם הדירוג (ראו סעיף 4) ומציגה משפט אחד: "נקי פעמיים ברצף ← בפעם הבאה 96". לא מבקשת מפול לשנות מספרים.
- מעבר אוטומטי לבלוק הבא אחרי מנוחה קצרה.
- בסוף האימון: סיכום של שורה אחת לכל בלוק, והיום נספר אוטומטית.
- כלים משניים (הקלטה, מטרונום עם הפסקות, צליל) מוסתרים מאחורי כפתור אחד "כלים".

### 2.3 רודימנטים (רשימה + מבחן בסיס)
- רשימה לפי Tier של Vic Firth (1 עד 4). כל שורה: שם, חלוקה, **מקסימום נקי אחרון**, תאריך.
- לחיצה על רודימנט פותחת היסטוריית טמפו מינימלית: רשימת תאריכים וקצבים, ואולי קו אחד פשוט. בלי גרפונים ובלי אחוזים.
- כפתור "מבחן בסיס" / "בדיקה חוזרת" (ביום 5 של הסבב, ובסוף כל שלב).
- כאן נמצאת גם הספרייה: סטיקינג והסבר קצר.

### 2.4 מבחן בסיס (זרימה מודרכת בתוך מסך התרגול)
- רודימנטים: סינגל, דאבל, פרדידל, פלאם (שמיניות), ויד חלשה מובילה.
- סולם: מתחילים ב־60 (דאבל ב־50), עולים ב־10, וכשקשה ב־5.
- בכל קצב: 8 תיבות. בקצב שנראה נקי: 16 תיבות פעמיים.
- אחרי כל קצב: "נקי ורגוע" / "לא נקי", ולחיצה אחת על "כאן עצרתי".
- המערכת רושמת את הקצב הנקי האחרון כבסיס, עם החלוקה, וממשיכה לרודימנט הבא.
- בסוף: טבלת בסיס אחת, ומהיום כל האימונים נבנים ממנה.

### 2.5 התקדמות מול התחזית (מינימלי, בתוך "רודימנטים")
- לכל רודימנט מרכזי: הבסיס, עכשיו, והטווח הצפוי ל־1, 3, 6 ו־12 חודשים.
- אם אין התקדמות 3–4 שבועות: משפט אחד, "בדוק טכניקה: מתח, גובה, ריבאונד". בלי התראה.
- יעד ארוך: Caravan, רבע = 142.

## 3. זרימות מרכזיות
1. **פתיחה ראשונה** ← מבחן בסיס מודרך ← טבלת בסיס נשמרת ← "היום" מתמלא לבד.
2. **אימון רגיל** ← "היום" ← "התחל אימון" ← מסך תרגול, בלוק אחרי בלוק ← דירוג בסוף כל בלוק ← סיכום ← היום נספר.
3. **העלאת טמפו** ← המערכת סופרת חזרות נקיות ← כשהתנאי מתקיים, הטמפו הבא של הרודימנט מתעדכן לבד (או מוצע בלחיצה אחת, לפי החלטת פול).
4. **יום 5 בסבב** ← בדיקה מהירה של רודימנט אחד מהבסיס, אותה זרימה כמו מבחן הבסיס.
5. **מעבר שלב** ← כשתנאי המעבר מתקיים (למשל עלייה של 10–15 BPM ושתי ידיים שוות) מופיעה שורה "אפשר לעבור לשלב 2" עם אישור.

## 4. כללי התוכנית (נכנסים לקוד כנתונים, לא כעריכה ידנית)
- **אימון**: 30 דקות, 5 ימים בשבוע. הבלוקים: חימום 5 (חצי מהמקסימום הנקי), טכניקה 5, רודימנטים 10 (שני רודימנטים, 5 דק׳ כל אחד, מקסימום נקי פחות 20), סולם טמפו 5 (עולים 5 אחרי כ־90 שניות נקיות, בסוף יורדים 20–30), יישום 3, קירור 2.
- **סבב 5 הימים** (לא לפי יום בשבוע, אלא לפי מספר האימונים שהושלמו, בגלל המשמרות):
  1. סינגלים ופרדידלים
  2. דאבלים ורולים
  3. פלאמים
  4. שליטה ודינמיקה (Stick Control, יד חלשה)
  5. שרשור ובדיקה
- **ארבעה שלבים**: 1 בסיס (חודשים 1–3, Tier 1), 2 הרחבה (4–6, Tier 2), 3 עומק (7–9, Tier 3), 4 שילוב (10–12, Tier 4).
- **כלל העלאה**: שתי חזרות נקיות רצופות של 16 תיבות. רחוק מהתקרה: ‎+8–10. בטווח של כ־20 מהתקרה: ‎+4. ליד התקרה: ‎+2. "סביר" = נשארים. "נשבר" = יורדים.
- **לא עולים** כשיש מתח, יד חלשה, עצירות או כאב.
- **חלוקה**: שש־עשריות לרולים ולפרדידלים, שמיניות לפלאמים ולדראגים. מוצגת ליד כל קצב.
- **תחזית**: שתי נקודות פתיחה (שנה ראשונה / חובבן נוח) ל־1, 3, 6, 12 חודשים, לסינגל, דאבל ופרדידל.

## 5. איך תוכן התוכנית נכנס אוטומטית
- התוכנית נשמרת כקובץ נתונים בתוך האפליקציה (למשל `js/plan.js`): בלוקים, סבב ימים, שלבים, רודימנטים לכל שלב, כללי העלאה, טבלאות תחזית. פול לא מקליד כלום.
- **היסטוריה קיימת**: ההיסטוריה של פול מאוקטובר 2026 כבר כוללת מדידות (למשל סינגל בשש־עשריות 110, דאבל 165, פרדידל 180, דראג 90, פלאם שמאל 120). המערכת מציעה אותן כבסיס ראשוני, עם החלוקה אם ידועה, ופול רק מאשר. אם החלוקה לא ידועה, היא מסומנת "לא צוין".
- **טמפו של כל בלוק** מחושב מהמקסימום הנקי האחרון של אותו רודימנט ואותה חלוקה.
- **ימי התרגול** נרשמים אוטומטית כשאימון הושלם.

## 6. שינויים במודל הנתונים
לא משנים ולא מוחקים רשומות קיימות. מוסיפים סוגי רשומות חדשים (אותה טבלה, `kind` חדש), כך שהסנכרון הקיים ממשיך לעבוד:
| סוג חדש (הצעה) | תוכן |
|---|---|
| `b` בסיס | רודימנט, חלוקה, BPM נקי, תאריך, מקור (מבחן / היסטוריה) |
| `g` תוכנית פעילה | תאריך התחלה, שלב נוכחי, מיקום בסבב הימים |
| `k` בלוק שהושלם | תאריך, יום בסבב, בלוק, רודימנט, BPM, חלוקה, דירוג, סיבת עצירה, מספר חזרות נקיות |

- בכל רשומה חדשה יש **חלוקה חובה**.
- רשומות ישנות (`e`) נקראות להצגת היסטוריה ולהצעת בסיס.
- הוספת סוג רשומה בשרת דורשת עדכון של רשימת הסוגים ב־`functions/api/sync.js`, ואולי מיגרציה. זה שינוי שדורש אישור של פול.

## 7. פריסה במחשב ובטאבלט
- **טאבלט לרוחב (1024×768 ומעלה)**: המצב העיקרי על הפד. מסך התרגול: BPM במרכז, גדול מאוד; כפתורי טמפו משני הצדדים; דירוג בתחתית בכפתורים רחבים. מסך "היום": רשימת הבלוקים בצד ימין, כפתור התחלה גדול.
- **מחשב (1440×900)**: אותו מבנה, עם יותר אוויר. לא מוסיפים עמודות מידע.
- **טאבלט לאורך וטלפון**: עמודה אחת. ניווט תחתון.
- כפתורים של 56px לפחות במסך התרגול.
- ערכת צבעים בהירה וכהה, נשמרת.

## 8. מה יורד מהאפליקציה הנוכחית
- שורת הסטטיסטיקה בבית (רצף, 7 ימים, ימים ליעד).
- כרטיסי היעדים הישנים ו־30.10.
- גרפים וגרפונים במסך ההתקדמות, והשוואת ידיים (אפשר להשאיר כשורה אחת ברודימנט).
- כפתור שיתוף וכרטיס התקנה בבית.
- עורך השגרה ורשימת המדידה בהגדרות (התוכנית מגיעה מהקובץ).
- כפילות הבמה בין בית לתרגול.

---

## Prompt for Gemini

You are a senior product designer. Design visual directions for a rebuilt Hebrew (RTL) web app: a drum-rudiments practice tracker for one user, Paul, an adult drummer who practices on a practice pad at home and in practice rooms, on a desktop and a tablet.

### The product in one sentence
Open the app, see exactly what to practice today and at what tempo, press one big button, and practice with a big metronome. The app logs everything automatically; Paul never types or copies numbers.

### Paul's taste and constraints
- Simple and uncluttered. Only tracking and improving rudiments. NO statistics dashboards, NO charts walls, NO badges, NO notifications, NO sharing.
- Hebrew UI, right-to-left. All labels below are the real labels to use in the mockups.
- Works on desktop (1440×900) and tablet landscape (1024×768, the main practice device). Touch targets at least 56 px on the practice screen (he may tap with a drumstick in hand).
- Light and dark are both welcome; show light unless the direction is inherently dark.
- Existing look for reference only (may be replaced): "Warm Sand" — warm off-white #f6f0e8, cards #fffaf4, terracotta accent #de7a60, dark warm brown #2a221d, font Heebo.

### Screens to mock up (for EACH direction)
1. **"היום" (Today) screen** — tablet landscape, and desktop if space allows.
   - Top: "יום 2 בסבב · דאבלים ורולים" and a small stage label "שלב 1 · בסיס".
   - A list of the 6 blocks of today's 30-minute session, each with minutes, rudiment, starting BPM and subdivision:
     - חימום · 5 דק׳ · סינגל סטרוק · 55 · שש־עשריות
     - טכניקה · 5 דק׳ · חצי מכה ומכה מלאה
     - רודימנטים · 10 דק׳ · דאבל סטרוק, רול של 5 · 90 · שש־עשריות
     - סולם טמפו · 5 דק׳ · סינגל סטרוק
     - יישום · 3 דק׳ · דאבלים על הסנר
     - קירור · 2 דק׳
   - One big primary button: "התחל אימון".
   - One small line: "השבוע 3/5 ימים".
   - Minimal navigation, 3 items on the right side: היום · רודימנטים · הגדרות.
2. **Practice screen** — tablet landscape, full screen, no navigation.
   - Top: block name "רודימנטים", rudiment "דאבל סטרוק", sticking "RR LL RR LL", "בלוק 3/6".
   - Center: a very large BPM number "90", with subdivision under it "שש־עשריות".
   - Large beat dots (4), a block time bar, a bar counter "תיבה 9/16 · חזרה 1/2".
   - Big play/pause button; tempo buttons −5 −2 −1 and +1 +2 +5.
   - At the end of a block, three big rating buttons: "נקי" · "סביר" · "נשבר", and a small optional "למה?" (reasons: מתח / יד חלשה / עצירות / כאב).
   - One short system line after rating, e.g. "נקי פעמיים ברצף ← בפעם הבאה 96".
   - One small "כלים" button hiding recording and metronome options.
3. Optional small view: **"רודימנטים" list** grouped by Tier 1–4, each row: rudiment name, subdivision, last clean max BPM, date. Keep it a plain list.

### What I need back
**4 distinct visual design directions.** They must differ clearly in look and feel (not just accent color). For each direction give:
- A name (Hebrew and English).
- Palette: 5–7 hex colors with roles (background, surface, text, accent, clean/ok/broke rating colors).
- Typography: Hebrew font(s) available on Google Fonts, and how big the BPM number is relative to everything else.
- Mood: 2–3 sentences.
- Layout notes for the Today screen and the practice screen in tablet landscape and desktop.
- A generated image mockup of the Today screen and of the practice screen (tablet landscape, RTL). If you cannot generate images, give a precise layout description a designer could draw from.

Some directions to consider (you may propose others): a calm warm "paper and wood" studio feel; a high-contrast dark "stage / metronome display" feel with a huge numeric readout; a clean minimal Swiss/typographic feel; a playful but restrained music-notebook feel.

Rules for all directions: Hebrew text must render correctly right-to-left; numbers and "BPM" and sticking letters (RR LL) stay left-to-right; do not add statistics, badges, notifications or extra menus; the practice screen must be readable from about 1.5 meters away while sitting at a practice pad.
