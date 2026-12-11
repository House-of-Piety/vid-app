---
name: "quizmake"
description: "Make a quiz file (a .quiz.json next to the media) for Chapter Player from a Kokoromake job: flashcards, multiple choice / true-false and material-science calculation templates, each anchored to the chapter and second of the narration that teaches it. Use when the user says quizmake, or asks for flashcards, a quiz or practice questions for a Kokoromake audio/video."
---

# quizmake

Writes `<name>.quiz.json` next to a Kokoromake `.mp4` / `.m4b`. Chapter Player (the user's offline PWA) loads it as a sidecar and uses it for Study (flashcards, spaced repetition), calculation practice and quizzes during playback. Making the file needs Claude; using it is fully offline. The format is defined in the chapter-player repo, `docs/QUIZ.md` — follow it exactly (`format: "chapter-player-quiz"`, `version: 1`).

## 1. Inputs

Find, in this order (ask only if none exist):
- The Kokoromake job folder (`~/tts-studio/jobs/<title>/`): `script.txt`, `config.json` (language, title), source PDF/notes.
- The library folder (`~/tts-studio/library/<title>/`): `<name>.chapters.vtt`, `<name>.captions.vtt`, and the media (only read its duration: `ffprobe -v error -show_entries format=duration -of csv=p=0 "<file>"`).
- Or whatever the user attached: notes, PDF, a `.captions.vtt` alone.

`<name>` is the media file name without extension (Kokoromake's `safe(title)`). With "one file per chapter" output, make one quiz per file.

Never write media into the chapter-player repo; the quiz goes in the library folder next to the media.

## 2. Questions (skip when called from the study skill or when the user already said)

Ask with AskUserQuestion, one call:
1. **Amount** — Light (2–3 per chapter) / Normal (3–5, Recommended) / Thorough (6–8)
2. **Types** — Mixed (Recommended) / Flashcards only / Calculations focus
3. **In-video quiz** — Checkpoints (Recommended) / End of chapter / Off
4. **During playback** — Can skip (Recommended) / Must answer

Defaults if the user isn't around: Normal, Mixed, Checkpoints, Can skip.

## 3. Write the items

Language = the media's language (`config.json` `lang`: `es` → Spanish). Base items on what the narration actually says (the script / captions), not on outside knowledge; the source PDF may add the numbers a calculation needs.

Per chapter:
- **flashcard**: definitions, key facts, "why" questions. Short front, complete back.
- **choice**: 4 options with plausible distractors (common misconceptions), one correct; `explanation` says why. True/false = `choices: ["Verdadero","Falso"]` (or True/False), `shuffle: false`.
- **calc** (only when the chapter has a formula): variables with realistic ranges for materials, `derived` with `round()` for any number shown to the user, `answer` with `formula`, `unit`, `tolerance` (1 %; 2 % with `exp`), `sigFigs` 3, worked `steps`, and a `check` case. Expression grammar: `+ - * / ^`, parentheses, numbers like `1.5e-6`, functions `sqrt exp ln log10 sin cos tan abs min max pow round(x,n)`, constants `pi R NA kB`. Nothing else (no comparisons, no `**`). Choose input units so the formula gives the answer unit, or put the conversion in the formula.

Ids: `c<chapter>-<fc|mc|tf|calc>-<n>` (calc may use a name: `c1-calc-stress`). Keep ids stable when re-running on the same title so the user's progress carries over; reuse the old file's `id` (UUID) too.

## 4. Anchor to the timeline

1. Parse `<name>.chapters.vtt`: cue n → `{ index: n, title, start }` → the file's `chapters` array. Each item's `chapter` = the index whose time range holds its source.
2. Parse `<name>.captions.vtt` (cues = start, end, text; strip `<i>` tags). For each item find the cue run where the fact/formula is said (match key terms; the script paragraph order helps). `source = { start: first cue start, end: last cue end }`, rounded to 0.1 s.
3. `checkpoint` = 1 s after the end of the **explanation**, not after the sentence that first names the point: if the following sentences go on explaining it (definition, example, the answer to the question), `checkpoint` = the end of the last of those cues + 1 (still inside the chapter). `source` stays where the fact is said. The app adds the user's delay from Ajustes on top (default 20 s, then the end of the sentence). Checkpoint-worthy items (choice, calc, important flashcards), not more than one per ~60 s of audio; leave it out on the rest (they then only appear in Study and End-of-chapter).
4. `media = { name, duration }` from the media file; `defaults = { playback, mustAnswer }` from the answers.

## 5. Validate before saving

Run a short Python check (write it to the job folder, not the repo):
- JSON parses; `format`, `version`, `id`, every item has a unique `id`, a valid `type` and `chapter`, `0 ≤ source.start < source.end ≤ duration`, `checkpoint` inside the media.
- `choice`: `answer` is a valid index.
- `calc`: evaluate `derived` and `answer.formula` with the `check.vars` (Python with `math`, translating `^`→`**`, `ln`→`math.log`, `pi R NA kB`); result within `tolerance` % of `check.expect`; also evaluate at the min and max of every range: result finite and positive where it should be.

Fix anything that fails. Save as UTF-8 `<name>.quiz.json` (2-space indent) next to the media; with an `.m4b` and `.mp4` of the same name, one file serves both.

## 6. Report

Say where the file is, how many items per type and per chapter, and how to use it: copy it with the media and `.vtt` files and pick them together in Chapter Player (or open the folder on PC). Reply in the user's language.
