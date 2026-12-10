# Mentora design system: reference for the rudiments tracker redesign

Read-only research, 2026-12-10. Source: repo `Deadpaul134/ear-trainer`, `main` at commit `cf71e0b` (the new-logo PR #68), service worker `et-v64`. Both live URLs serve `et-v64`: https://mentora-music.pages.dev and https://ear-trainer-do6.pages.dev (both return 200).
Files read: `css/redesign.css` (the green look; its header says "This is the only look ... sand is gone"), `index.html` (inline landing logo), `assets/icons/logo.svg`, `CLAUDE.md`, `docs/decisions/2026-11-26-ui-cleanup.md`. Also the local design skill `/workspace/mentora-green-design-skill/SKILL.md` and `tokens.css`.
Screenshots: `mentora-shots/` (live, headless Chrome, guest mode).

## 1. The idea in one paragraph
Mentora's look is called **«אולפן ירוק»** (green studio, F3). It is a calm emerald-and-cream studio with no decoration: **no shadows, no gradients, no glow, no red** on student screens. It uses two surfaces. **Emerald is for the bookends:** the landing, home, progress, the moment after a correct answer, and the end of a session. **Cream is for the work:** exercises, practice, workshop, settings. The feel Paul wants is human and calm, not "AI-looking". The big type, flat colour blocks and rounded but solid shapes do the work.

## 2. Palette (exact tokens from `css/redesign.css`)
| Token | Hex | Role |
|---|---|---|
| `--em` | #0E4D3C | emerald: landing, home, progress, correct moment, session end; primary button and tiles on cream |
| `--em-2` | #0B3F31 | bottom nav bar |
| `--cream` | #F2EBDD | cream: exercise/work screens; cards and rows on emerald |
| `--cream-2` | #E6DCC8 | darker cream accent, pressed primary on emerald |
| `--deep` | #12392D | text on cream; pressed tile fill |
| `--mint-txt` | #B9D3C8 | secondary text on emerald (inactive nav labels) |
| `--sage` | #5C6B64 | secondary text and dashed outlines on cream |
| `--wash` | #C9D9CF | non-text fills (rulers, week bars), a "wrong pick" background |
| `--miss` | #6B3A1F | only a thin bar on a mismatched column in progression feedback (now on main) |
| `--card` (cream surface) | #FAF6EE | light cards on cream |
| `--card` (emerald surface) | #175C49 | cards on emerald; the landing card in the screenshot |
| `--line` (cream) | #D9D0BE | hairlines on cream |
| `--line` (emerald) | #3F7464 | hairlines on emerald |
| `--muted` (cream) | #52615A | secondary text on cream |
| `--accent-soft` | #D6E3DA | soft sage fill (seen on the current level row in practice) |
| logo square | #F7F4EC | cream rounded square behind the M |
| logo black keys | #171B21 | black piano keys inside the M |

Rules: no new hues; **no red** for students (a miss uses sage, wash or deep, plus an outline and text, never colour alone). The only red-family colour is teacher-only `--danger #A3262D`. Light/dark theming does not apply to this look.

## 3. Typography
- One family: **Noto Sans Hebrew** (self-hosted woff2; fallbacks Rubik, Segoe UI, Arial Hebrew). Weights **500 / 700 / 900 only, never 600**. Tabular figures.
- Fixed scale only: **13 / 16 / 22 / 40 / 72 / 200 / 280 px**. 200 is the hero number on phones and landscape tablets (the big "3" on home). 280 is the portrait-tablet hero.
- Hebrew UI, `dir="rtl"`. Numbers stay readable (isolated, not forced LTR). Primary "next/home" buttons end with a trailing `←`.

## 4. Shape, space, motion
- **One radius: 24px** on every block, button, chip, card, tile and nav pill. Anything shorter than 48px becomes a capsule.
- Spacing scale: 4 / 8 / 12 / 16 / 24 / 32 / 48. Side margins 16 on mobile, 32 on tablet.
- **No shadows, no gradients, no glow** (`--shadow: none`). Separation comes from flat colour blocks and 1.5px outlines.
- Press: `scale(.97)`. Motion is opacity or transform only, easing `cubic-bezier(.2,.7,.2,1)`; off under reduced motion. No shake.
- Touch targets at least 44px; primary actions 72px tall.

## 5. Components
- **Primary button:** filled flat block, weight 900, min-height 72px. On emerald it is cream with deep text (home "התחל אימון ←"). On cream it is emerald with cream text (exercise "השמע שוב"). The label sits on the right, the arrow on the left.
- **Outline button:** transparent, 1.5px stroke, weight 700 ("תרגול בלי התחברות", top-bar pills "התחברות", "שתף", gear). Round icon buttons (close ✕, speaker) are outline circles.
- **Cards / rows:** flat, no border shadow. Home exercise rows are cream on emerald, min-height 84px, with a large 40px index number (1, 2, 3) and a small "1~ דק׳" on the far side.
- **Answer tiles (exercise):** big emerald blocks on cream, about 200px tall, large label (P8, P5, 3M) and a small name at the bottom, a small numbered circle in the corner. The dashed "עוד 9 בהמשך" cell lists upcoming items and is never an answer.
- **Progress:** a thin segmented bar across the top of the exercise (one segment per question, current segment emerald).
- **Bottom nav:** sits on `--em-2`, centred, text labels only, no icons (התקדמות · תרגול · בית). The current tab is a cream capsule.
- **Top bar:** outline pill buttons on the left (settings, share, sign-in), title and greeting on the right.
- **Landing:** emerald background, centred card one shade lighter (#175C49) with 24px corners, the logo, the title «מֶנְטוֹרָה», a short paragraph, three short bold lines, the white Google button, "או", and an outline "תרגול בלי התחברות".
- **After an answer:** the whole play screen crossfades cream to emerald in 180ms on a correct answer. A sticky bottom action bar keeps «הבא» on screen.

## 6. Logo
Deep-green (#0E4D3C) M whose two legs are piano keys (white keys #FFFFFF, black keys #171B21), on a cream (#F7F4EC) rounded square (corner radius about 22% of the side). Flat, no shine.

## 7. Copy voice
Calm and human. Fractions use **«מתוך»** («1 מתוך 8», «3 משחקים קצרים, בערך 4 דקות»), never "/". Feedback is «נכון» or «כמעט» plus one human sentence. No XP, points, stars, badges, fire or zigzag maps on student screens.

## 8. Layout on tablets
- Tablet landscape (1200×800): two columns. On home, the big number and primary button are on one side and the exercise list on the other (RTL: greeting and number on the right, list on the left). In an exercise, the question and play button are on the right, the answer tiles on the left.
- Tablet portrait (800×1280): a centred 680px column.
- Paul uses Mentora on a Xiaomi Android tablet.

## 9. Screenshots taken
| File | What |
|---|---|
| `mentora-shots/1-landing-tablet-1280x800.png` | Landing (emerald, logo card) |
| `mentora-shots/2-home-tablet-1280x800.png` | Home, emerald, big "3 תרגילים", cream rows, cream primary button, bottom nav |
| `mentora-shots/3-exercise-tablet-1280x800.png` | Exercise (intervals), cream background, emerald answer tiles, segmented progress |
| `mentora-shots/4-practice-tablet-1280x800.png` | Practice list, cream background, light cards, sage level rows |
| `mentora-shots/5-landing-phone-390x844.png` | Landing on a phone |

## 10. What this means for the rudiments tracker
- Reuse the palette, Noto Sans Hebrew 500/700/900, the 24px radius and the flat no-shadow blocks, so the two apps read as siblings.
- Map the surfaces: **«היום» = emerald** (like Mentora home: big hero, cream block rows, cream "התחל אימון ←"). **Practice screen = cream work surface** with the giant BPM in deep green (like the big "3" on Mentora home, but on cream). **«רודימנטים» list = cream**, with flat rows.
- Rating buttons: no red for "נשבר". Use fill vs outline plus text labels (emerald filled = נקי, outline = סביר, sage/wash or the brown #6B3A1F bar = נשבר).
- Bottom nav with three text labels (היום · רודימנטים · הגדרות), current one a cream capsule, like Mentora.
