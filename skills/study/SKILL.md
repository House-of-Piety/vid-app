---
name: "study"
description: "Make a study pack in one go: runs Kokoromake (narrated video with chapters and subtitles) and quizmake (flashcards, quiz and calculation practice for Chapter Player) on the same source. Also keeps the source material (with one PDF of it marked where the script uses it) and uploads the pack to the user's private Remote repo. Defaults: Spanish, female voice, one video with chapters, separate subtitles, checkpoint quizzes. Use when the user says Study / estudio, or wants a video plus a quiz of a text, notes or PDF."
---

# Study

One job that produces, in the library folder:

```
<name>.mp4  <name>.m4b  <name>.chapters.vtt  <name>.captions.vtt  <name>.pdf  <name>.quiz.json  (+ any practice page, .html)
Source - <name>/   ← the source material as given + "<name> - Source (marked).pdf" (kokoromake section 9)
<name>.zip         ← the study pack: all of the above in one zip, Source folder included
```
and the same pack in the user's private **Remote** repo (as the zip and as a folder), so it shows under Online packs in Chapter Player (kokoromake section 10).

It uses the **kokoromake** skill for the media and the **quizmake** skill for the quiz. Follow those skills for every step not changed here.

## 1. Source

The text, notes or PDF the user attached or pasted. If there is none, ask for it first. Read it fully. Save every source file into `source/` in the work folder, unchanged (kokoromake section 1).

## 2. First question: defaults?

Ask with AskUserQuestion, exactly this question text:

**"¿Quieres usar los valores por defecto?"**

- **Sí (Recommended)** — use the defaults below, ask nothing else.
- **No** — ask Kokoromake's questions 1–8 (two AskUserQuestion calls, as in kokoromake section 2), then quizmake's 4 questions (one call).

Write all questions in Spanish unless the user writes in English.

Defaults:

| Setting | Default | config.json |
|---|---|---|
| Language | Spanish | `"lang": "es"` |
| Voice | 1 voice, female narrator `ef_dora` | (V1 only in the script) |
| Pace | Medium | `"speed": 0.95` |
| Breaks between long paragraphs | Yes | `"breaks": true` |
| Content | Regular summary | — |
| Output | One file with chapters (one video) | `"output": "chapters"` |
| Video | Yes | `"video": true` |
| Subtitles | Separate (switchable track + `.captions.vtt`) | `"subs": "separate"` |
| Quiz amount / types | Thorough (about 26 items per 5 min: flashcards, one-answer, true/false, select-all), Mixed | — |
| In-video quiz | Checkpoints | `defaults.playback: "checkpoints"` |
| During playback | Can skip | `defaults.mustAnswer: false` |

If the user isn't around to answer, use the defaults and say so at the top of the reply.

## 3. Run both at the same time

1. Write `script.txt` and, while writing it, `source_map.json` (kokoromake section 3: which source passages each paragraph uses), `config.json`, and start `render.py` in the background (kokoromake section 5). Use `{{Written|phonetic}}` for words the voice would say wrong.
2. **While it renders**, draft the quiz items from `script.txt` and the source (quizmake section 3) — chapter = the `## ` heading they belong to; leave `source`/`checkpoint` empty for now.
3. When the audio is done (`.chapters.vtt` and `.captions.vtt` exist), anchor the items to the timeline (quizmake section 4) and validate (quizmake section 5).
4. Render the video (kokoromake section 7). Once the MP4 exists, set `media.name`/`duration` from it and save `<name>.quiz.json` in the library folder next to it.
5. **Source folder**: render.py made `Source - <name>/` with the marked source PDF (kokoromake section 9). Check its output: fix any quote it couldn't find in `source_map.json` and run `python make_source_pdf.py` again.
6. **Zip and upload** (kokoromake section 10), after the quiz is saved: it zips every file of the pack (media, both `.vtt`, the read-along PDF, practice pages, the quiz) plus the Source folder into `<name>.zip` (stored, no compression), then copies the zip into the user's local clone of the Remote repo and runs its `push-packs.py`, which keeps the pack there both as the zip and as a folder. Check the printed file list: video, audio, both `.vtt`, the PDF, the quiz, any practice page, and "+ Source". Skip the upload only if the user says so.

## 4. Deliver

As kokoromake section 6 / 7, plus the quiz: file list with durations, chapter count, number of quiz items (per type and per chapter). Say first that the pack is online: in Chapter Player, Online packs → Refresh → the pack (in its group folder); tap any file to open it, or "Keep in app" for offline use; the Source tab has the source material and the marked source PDF. Then give the path of `<name>.zip`: the same pack as one file, for copying to the phone directly (iCloud Drive / OneDrive "Keep offline" / USB / AirDrop → Open file(s) → pick the zip). Mention how many source marks were placed (and any not found). Calculation items aren't supported in the app yet (skipped with a warning), so keep them few or leave them out until then.

Reply in the user's language.
