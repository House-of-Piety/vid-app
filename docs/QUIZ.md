# Quiz system — design (2026-12-03)

Status (2026-12-03): **phases 1, 2 and 4 built** — flashcards and multiple choice in Study and during playback (Off / End of chapter / Checkpoints, Must answer / Can skip). **Not built yet:** calculation items (phase 3: parsed files skip `calc` items with a warning; User: "can wait"), VR answering (phase 6: **skipped** by User 2026-12-03), `pendingQuizItem` on resume, and the Home due-count badge (Home shows "· quiz" and a Study list). Study adds a **Random round** (weighted random sample of N, new selection and order each round) and a **Mistakes** round, asked for by User. Flashcards, multiple choice and material-science calculation practice that check whether User learned what a Kokoromake video/audio taught. Everything runs offline in Chapter Player once a quiz file exists. Quiz files are made by the `quizmake` Claude skill (`skills/quizmake/`), or together with the media by the `study` skill (`skills/study/`).

Decided with User (2026-12-03): the quiz lives in vid-app (not AppDesk); offline after the file exists; in-video quizzes have a mode toggle (Off / End of chapter / Checkpoints).

---

## 1. Sidecar file `<name>.quiz.json`

Sits next to Kokoromake's output, same base name:

```
Materiales - Tema 1.mp4
Materiales - Tema 1.m4b            (optional, same base → same quiz)
Materiales - Tema 1.chapters.vtt
Materiales - Tema 1.captions.vtt
Materiales - Tema 1.quiz.json
```

### How the app picks it up

- `media.ts`: add `'.quiz.json'` to the suffix list in `baseOf()`; in `groupFiles()` collect a `quiz` map like `chapters`/`captions`; add `getQuizJson?: () => Promise<File>` to `MediaItem`; add `.json` and `application/json` to `FILE_ACCEPT` (needed for the iOS Files picker).
- `importStore.ts`: add `'quiz'` to `Role`; `importItem()` copies it like the `.vtt` files; `importedToMedia()` exposes `getQuizJson`.
- **Quiz cache**: when a quiz is first loaded its JSON text is also stored in a new IndexedDB store `quizzes` (key = `quiz.id`). It is a few KB of text, not media, so the Study screen works later even when the media file isn't picked again (important on iPhone, where picked files aren't remembered).

### Schema (version 1)

| Field | Meaning |
|---|---|
| `format` | always `"chapter-player-quiz"` |
| `version` | `1`. The parser refuses a higher major version with a plain message; unknown fields are ignored. |
| `id` | stable random id (UUID) made by quizmake. **Progress is keyed by it**, not by the media file, so re-rendering the video keeps progress. Re-running quizmake on the same title reuses the id. |
| `title`, `lang` | display title; `es` / `en` |
| `media` | `{ name, duration }` of the media it was made for — only used to warn "this quiz was made for a different version" when duration differs by > 2 s |
| `chapters` | snapshot `[{ index, title, start }]` from `.chapters.vtt` (index is 1-based = VTT cue number) |
| `defaults` | `{ playback: "off"\|"end"\|"checkpoints", mustAnswer: bool }` — the starting toggle values; User can change them per file. Since 2027-01-01 the app ignores `playback` (off unless turned on in Ajustes or the player) |
| `items[]` | see below |

Every item has: `id` (stable string, e.g. `c2-mc-1`), `type`, `chapter` (index), `source: { start, end }` = seconds of the narration that teaches it (from `.captions.vtt`, used for "Rewind to explanation"), optional `checkpoint` = second at which it is asked in Checkpoints mode (only items with a `checkpoint` are asked then; a file where no item has one asks them all at `source.end`), optional `tags`.

Times are plain seconds (numbers) — quizmake converts from VTT.

### Item types

- **`flashcard`**: `front`, `back`, optional `hint`. Flip, then self-grade Again / Hard / Good / Easy.
- **`choice`**: `prompt`, `choices[]`, `answer` (index), `explanation`; `shuffle` (default true). True/false is `choice` with `choices: ["Verdadero","Falso"]` and `shuffle: false`.
- **`multi`** (2026-12-11): select all that apply. `prompt`, `choices[]`, `answers` (array of indexes, may be empty: none right), `explanation`, `shuffle` (default true). The user marks any number of options (no minimum or maximum) and taps «Comprobar»; right = exactly the right set (Good), else Again; missed right options are shown. Older app versions skip `multi` items with a warning.
- In Study the user picks which **kinds** appear (Tarjetas = flashcard, Test = choice with one answer, Verdadero o falso = two-option choice whose options are Verdadero/Falso/True/False, Varias correctas = multi), how many of each in a random round, and the order (mixed, or kind by kind in a chosen order): `lib/quiz/mix.ts`, localStorage `studyMix`.
- **`calc`**: calculation template (section 2).
- **Pictures** (2026-12-16, User: tests with images, "who invented this?", "what movement is this?"): any item may have `image` and optional `imageAlt` (what the picture shows, never the answer). `image` is a key of the file's top-level `images` table (`{"p1": "data:image/jpeg;base64,…"}`, so one picture can serve several items) or a data URI itself. Only embedded `data:image/…;base64` pictures are read (the app loads nothing from the web for a quiz); a missing picture gives a warning and the item is asked without it. Shown above the question in Study and during playback; tap to see it full screen. Keep each picture small (about 480 px, JPEG ~70 %) — the whole file is kept in the app for offline study. Older app versions ignore the fields.

### Full example

```json
{
  "format": "chapter-player-quiz",
  "version": 1,
  "id": "6f1c2a9e-3b7d-4e55-9a10-2c8d4f0b7e11",
  "title": "Materiales - Tema 1",
  "lang": "es",
  "media": { "name": "Materiales - Tema 1.mp4", "duration": 1834.2 },
  "chapters": [
    { "index": 1, "title": "Esfuerzo y deformación", "start": 0 },
    { "index": 2, "title": "Dilatación térmica", "start": 612.5 }
  ],
  "defaults": { "playback": "checkpoints", "mustAnswer": false },
  "items": [
    {
      "id": "c1-fc-1", "type": "flashcard", "chapter": 1,
      "source": { "start": 41.2, "end": 55.8 },
      "front": "¿Qué es el esfuerzo de ingeniería?",
      "back": "La fuerza dividida entre el área original de la sección: σ = F / A₀. Se mide en Pa (N/m²) o MPa."
    },
    {
      "id": "c1-mc-1", "type": "choice", "chapter": 1,
      "source": { "start": 130.0, "end": 151.4 }, "checkpoint": 152.0,
      "prompt": "En la zona elástica, el módulo de Young es…",
      "choices": ["la pendiente de la curva esfuerzo-deformación", "el esfuerzo de rotura", "la deformación máxima", "el área bajo la curva"],
      "answer": 0,
      "explanation": "En la zona elástica σ = E·ε, así que E es la pendiente de la recta."
    },
    {
      "id": "c1-tf-1", "type": "choice", "chapter": 1,
      "source": { "start": 200.3, "end": 214.0 },
      "prompt": "La deformación unitaria tiene unidades de metros.",
      "choices": ["Verdadero", "Falso"], "shuffle": false, "answer": 1,
      "explanation": "ε = ΔL / L₀ es adimensional (m/m)."
    },
    {
      "id": "c1-calc-stress", "type": "calc", "chapter": 1,
      "source": { "start": 300.0, "end": 342.5 },
      "prompt": "Una barra cilíndrica de diámetro {d} mm soporta una carga de {F} N. ¿Cuál es el esfuerzo?",
      "vars": {
        "F": { "min": 5000, "max": 50000, "step": 500 },
        "d": { "min": 5, "max": 20, "step": 0.5 }
      },
      "derived": { "A": "pi * (d/2)^2" },
      "answer": { "formula": "F / A", "unit": "MPa", "tolerance": 1, "sigFigs": 3 },
      "steps": [
        "Área: A₀ = π·(d/2)² = π·({d}/2)² = {A} mm²",
        "Esfuerzo: σ = F / A₀ = {F} N / {A} mm² = {answer} MPa (N/mm² = MPa)"
      ],
      "check": { "vars": { "F": 10000, "d": 10 }, "expect": 127.32 }
    },
    {
      "id": "c2-calc-thermal", "type": "calc", "chapter": 2,
      "source": { "start": 640.0, "end": 690.0 }, "checkpoint": 691.0,
      "prompt": "Una barra de {mat} de {L0} m se calienta {dT} °C (α = {alpha}·10⁻⁶ /°C). ¿Cuánto se alarga?",
      "vars": {
        "alpha": { "choices": [ { "value": 23.6, "label": "aluminio", "as": "mat" }, { "value": 17.0, "label": "cobre", "as": "mat" }, { "value": 12.0, "label": "acero", "as": "mat" } ] },
        "L0": { "min": 0.5, "max": 5, "step": 0.5 },
        "dT": { "min": 20, "max": 200, "step": 10 }
      },
      "answer": { "formula": "alpha * 1e-6 * L0 * dT * 1000", "unit": "mm", "tolerance": 1, "sigFigs": 3 },
      "steps": [
        "ΔL = α·L₀·ΔT = {alpha}·10⁻⁶ /°C · {L0} m · {dT} °C",
        "= {answer} mm (×1000 para pasar de m a mm)"
      ],
      "check": { "vars": { "alpha": 23.6, "L0": 2, "dT": 50 }, "expect": 2.36 }
    }
  ]
}
```

---

## 2. Calculation templates

### Fields

- `vars`: name → `{ min, max, step }` (uniform on the step grid) **or** `{ choices: [{ value, label, as? }] }` (a material table; `as` names a text placeholder for the label, e.g. `{mat}`).
- `derived`: name → expression, evaluated in order; may use `round(x, n)` so that **every number shown to User is exactly the number used** (rule: anything displayed is rounded before the answer is computed from it).
- `answer`: `formula`, `unit` (shown next to the input; User doesn't type units), `tolerance` in % (relative error, default 1), `sigFigs` (how the correct answer is shown, default 3).
- `steps`: worked solution; `{x}` = value of a var/derived/`answer`, formatted to `sigFigs`.
- `check`: a fixed case with the expected answer. quizmake must include one; `npm test` evaluates every `check` in the fixtures, and the parser marks templates whose check fails as invalid.
- Numbers are drawn with a seeded PRNG (mulberry32). The seed is saved with the attempt so the worked solution and "same numbers again" reproduce.

Unit handling: the template author picks input units so the formula yields the answer unit (N and mm → MPa), or writes the conversion into the formula. No unit algebra in the app.

### Expression evaluator (`src/lib/quiz/expr.ts`, no `eval`/`Function`, no dependency)

Hand-written tokenizer + recursive-descent parser (~150 lines), compiled once to a small AST, then evaluated with a variable map.

```
expr    := term   (('+' | '-') term)*
term    := unary  (('*' | '/') unary)*
unary   := ('-' | '+') unary | power
power   := atom ('^' unary)?            -- right-associative; -2^2 = -4
atom    := number | name | name '(' expr (',' expr)* ')' | '(' expr ')'
number  := digits ('.' digits)? (('e'|'E') ('+'|'-')? digits)?
name    := [A-Za-z_][A-Za-z0-9_]*
```

Functions (whitelist): `sqrt exp ln log10 sin cos tan abs min max pow round(x, n)`. Constants: `pi`, `R` = 8.314 J/(mol·K), `NA` = 6.02214076e23, `kB` = 1.380649e-23. Unknown names are an error at load time, not at answer time. Non-finite results invalidate the template.

### Example templates (formula part; prompts/steps as in the example file)

| Template | Vars (ranges) | Derived / formula | Unit, tol | Check |
|---|---|---|---|---|
| Stress | F 5000–50000 N, d 5–20 mm | A = pi·(d/2)^2; σ = F/A | MPa, 1 % | F=10000, d=10 → 127.32 |
| Strain | L0 50–200 mm, dL 0.05–0.50 mm | ε = dL/L0 | — (unitless), 1 % | 100, 0.06 → 6.00e-4 |
| Young's modulus | mat choice E (Al 70, Cu 110, steel 207 GPa), F, d, L0 | A = pi·(d/2)^2; dL = round(F/A/(E·1000)·L0, 4); E = (F/A)/(dL/L0)/1000 | GPa, 2 % | steel, 10000 N, 10 mm, 100 mm → dL 0.0615, E ≈ 207 |
| Thermal expansion | α choice, L0 0.5–5 m, ΔT 20–200 °C | ΔL = α·1e-6·L0·ΔT·1000 | mm, 1 % | 23.6, 2, 50 → 2.36 |
| Density from unit cell | structure choice n (FCC 4, BCC 2), a 0.25–0.60 nm, A 20–200 g/mol | ρ = n·A/((a·1e-7)^3·NA) | g/cm³, 1 % | FCC, 0.3615, 63.55 → 8.93 |
| Arrhenius diffusion | D0 choice (C in γ-Fe 2.3e-5 m²/s …), Q 80–250 kJ/mol, T 500–1100 °C | D = D0·exp(−Q·1000/(R·(T+273.15))) | m²/s, 2 % | 2.3e-5, 148, 900 → 5.9e-12 |
| Lever rule | Ca 5–20 wt %, Cb 60–95 wt %, f 0.1–0.9 | C0 = round(Ca + f·(Cb−Ca), 1); Wα = (Cb−C0)/(Cb−Ca) | fraction, 1 % | 10, 80, C0=31 → 0.700 |

`f` in the lever rule is hidden (not in the prompt); it only guarantees Ca < C0 < Cb without comparison operators.

---

## 3. Spaced repetition: Leitner (5 boxes)

Chosen over SM-2 because it is simpler to explain, test and tune, and good enough for a few hundred items per subject.

- Boxes 1–5, intervals **0 d, 1 d, 3 d, 7 d, 21 d**. Due = `lastReview + interval(box)`.
- Flashcards: Again → box 1; Hard → same box; Good → +1; Easy → +2 (max 5).
- `choice` / `calc` are graded automatically: right = Good, wrong = Again. A `calc` item is one card for the template (new numbers each time).
- Answers given during playback count too.

Storage: new IndexedDB store `quizProgress` (DB_VERSION 2 in `idb.ts`), keyPath `key` = `` `${quiz.id}|${item.id}` ``, value `{ key, box, lastReview, due, seen, correct, lapses, lastAnsweredAt }`. IndexedDB only (no localStorage mirror: each answer is saved immediately, not on `pagehide`). Per-file settings (`playback`, `mustAnswer`) in `kv` as `quiz.settings.<quiz.id>`. Logic in `src/lib/quiz/srs.ts` (pure, tested).

---

## 4. Screens

**Entry points**: Home lists a "Quiz · 24 (5 due)" badge on items with a quiz; the player toolbar gets a **Study** button; a "Study" list on Home shows cached quizzes (works without the media).

**Study screen** (per quiz):
- Header: title, due count, "Chapter ▾" filter (all / one chapter, chips on PC).
- Start buttons: **Due now (n)**, **All cards**, **Calculations only**, **Mixed 10**.
- One card at a time, full width. Flashcard: tap to flip; Again/Hard/Good/Easy along the bottom, each with its next interval ("1 d"). Choice: big tappable rows (≥ 56 px). Every card has **"▶ Watch this part"** when the media is available (opens the player at `source.start`).

**Number pad (calc answers)** — no system keyboard (input is a read-only display, `inputmode="none"`), so iOS doesn't zoom or cover the question:

```
┌──────────────────────────────┐
│  3.42 × 10⁻⁵         m²/s    │  display + unit
├───────┬───────┬───────┬──────┤
│   7   │   8   │   9   │  ⌫   │
│   4   │   5   │   6   │ ×10ⁿ │
│   1   │   2   │   3   │  ±   │
│   0   │   .   │  Ans  │Check │
└───────┴───────┴───────┴──────┘
```

iPhone 13 Pro (390 × 844 CSS px): 4 columns ≈ 90 px wide, rows 64 px, pad ≈ 280 px + `env(safe-area-inset-bottom)`; question scrolls above it. `×10ⁿ` switches entry to the exponent (± then applies to it). Physical keyboard works on PC (digits, `.`, `e`, `-`, Backspace, Enter).

**Result view**: ✓/✗, your answer vs correct answer (to `sigFigs`), relative error, worked solution (`steps` with the numbers filled in), buttons **Rewind to explanation**, **Same numbers again**, **New numbers**, **Next**. A wrong sig-fig count is a gentle note, not a wrong answer.

---

## 5. During playback

**Off by default since 2027-01-01** (User: "I want tests turned off by default so I can quickly just press on a video"): the file's `defaults.playback` is ignored; Ajustes → «Preguntas durante la reproducción» sets it for every file (localStorage `quizPlayback`), and the player's toggle still overrides it for one file.

Per-file toggles in the player's ⋯ menu: **Quiz: Off / End of chapter / Checkpoints** and **Must answer / Can skip**. Defaults from `defaults` in the file.

- **End of chapter**: when playback crosses a chapter end (previous `timeupdate` < end ≤ current, gap < 2 s so seeks don't count), pause and show that chapter's items (due ones first, at most 5).
- **Checkpoints**: same crossing test for each item's `checkpoint` time; one item at a time.
- Pure logic in `src/lib/quiz/trigger.ts` (`crossed(prev, cur, items)`), unit-tested.
- Overlay over the video (or the audio cover), same card UI as Study. **Can skip** shows "Skip"; **Must answer** hides it — any answer (right or wrong) continues.
- **Wrong answer** → "Rewind to explanation" seeks to `source.start − 2 s` and plays; the item is asked again at its checkpoint. "Continue" goes on.
- An item answered in the last 12 h isn't re-triggered (so the 3 s resume rewind or rewinding to the explanation doesn't loop).

**Resume**: the quiz pause is a normal pause, so the position is saved as usual. If the app is closed with a question open in Must answer mode, `ResumeState` gets `pendingQuizItem` and the question is shown again on reopen. The initial resume seek never triggers a question.

**Media Session / background audio**: if a trigger fires while the page is hidden (screen locked, AirPods, audio in a pocket), playback **does not pause**; the item goes to a "Missed checkpoints" list shown on return and in Study. While an overlay is open, lock-screen play continues playback (skips the question, adds it to the list); ⏮/⏭ still change chapter.

**VR (later)**: `src/vr` must not import quiz code, so `VRHost` passes a generic `VRPrompt { text, options: string[], onPick(i) }` to a new HUD panel. Answer with gaze dwell 1.5 s / tap, or remote left/right + button 0. Flashcards in VR: "Show answer" then Again / Good. Calc in VR: shown as 4 numeric choices (correct + generated distractors such as ×1000 unit slip or diameter used as radius).

---

## 6. quizmake skill

Written: [`skills/quizmake/SKILL.md`](../skills/quizmake/SKILL.md). Input = the source given to Kokoromake (text, notes, PDF, `script.txt`) and/or `<name>.captions.vtt`; it reads `<name>.chapters.vtt` + `.captions.vtt` to anchor every item (chapter index, `source` = caption cues where the fact is said, `checkpoint` after it) and writes `<name>.quiz.json` next to the media. Making the file needs Claude; using it is fully offline.

[`skills/study/SKILL.md`](../skills/study/SKILL.md) runs Kokoromake and quizmake as one job (first question: "¿Quieres usar los valores por defecto?"; defaults: Spanish, female voice, one video with chapters, separate subtitles, checkpoints).

---

## 7. Build phases

| # | Phase | Size |
|---|---|---|
| 1 | Format types, parser/validator, `expr.ts`, media.ts/importStore sidecar, quiz cache + tests (incl. every `check`) | ~1 session, ~600 lines + tests |
| 2 | Study screen: flashcards + choice, Leitner, progress store, Home badge | ~1 session |
| 3 | Calc templates, number pad, result + worked solution | ~1 session |
| 4 | In-video quizzes: toggles, triggers, overlay, rewind, resume/Media Session rules | ~1 session + iPhone test |
| 5 | quizmake + study skills — **done as drafts 2026-12-03**; refine after the first real quiz | small |
| 6 | VR answering (`VRPrompt` HUD panel, gaze/remote) | ~½–1 session |

---

## 8. Open questions for User

1. Must answer: should seeking/skipping past a checkpoint also force the question, or only normal playback (current design: only normal playback)?
2. Lock screen / background listening: is "don't pause, collect missed checkpoints" right, or should it pause and wait?
3. Sig figs: note only (current), or mark wrong when the sig-fig count is off?
4. Multi-part calculations (σ, then ε, then E with the same numbers) — needed in v1, or separate templates are fine?
5. Should units be part of the answer (pick the unit) or always given (current)?
6. Leitner intervals 0/1/3/7/21 days — OK, or want an exam date mode (cram everything due before a date)?
7. How many items per chapter by default (proposal: 3–5, 1–2 of them calculations when the chapter has formulas)?
8. App UI language: stay English, or Spanish (the quizzes themselves follow the media language)?
