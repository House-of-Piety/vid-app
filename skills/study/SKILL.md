---
name: "study"
description: "Make a study pack in one go: runs Kokoromake (narrated video with chapters and subtitles) and quizmake (flashcards, quiz and calculation practice for Chapter Player) on the same source. Defaults: Spanish, female voice, one video with chapters, separate subtitles, checkpoint quizzes. Use when the user says Study / estudio, or wants a video plus a quiz of a text, notes or PDF."
---

# Study

One job that produces, in the library folder:

```
<name>.mp4  <name>.m4b  <name>.chapters.vtt  <name>.captions.vtt  <name>.pdf  <name>.quiz.json
<name>.zip   ← the study pack: the six files above in one zip (what the user copies to the phone)
```

It uses the **kokoromake** skill for the media and the **quizmake** skill for the quiz. Follow those skills for every step not changed here.

## 1. Source

The text, notes or PDF the user attached or pasted. If there is none, ask for it first. Read it fully.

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
| Quiz amount / types | Normal (3–5 per chapter), Mixed | — |
| In-video quiz | Checkpoints | `defaults.playback: "checkpoints"` |
| During playback | Can skip | `defaults.mustAnswer: false` |

If the user isn't around to answer, use the defaults and say so at the top of the reply.

## 3. Run both at the same time

1. Write `script.txt` (kokoromake section 3), `config.json`, and start `render.py` in the background (kokoromake section 5).
2. **While it renders**, draft the quiz items from `script.txt` and the source (quizmake section 3) — chapter = the `## ` heading they belong to; leave `source`/`checkpoint` empty for now.
3. When the audio is done (`.chapters.vtt` and `.captions.vtt` exist), anchor the items to the timeline (quizmake section 4) and validate (quizmake section 5).
4. Render the video (kokoromake section 7). Once the MP4 exists, set `media.name`/`duration` from it and save `<name>.quiz.json` in the library folder next to it.
5. **Make the zip** in the library folder (Python standard library, run where the files are):

   ```python
   import zipfile, pathlib
   lib = pathlib.Path(r"<library folder>"); name = "<name>"
   files = [f"{name}{s}" for s in (".mp4", ".m4b", ".chapters.vtt", ".captions.vtt", ".pdf", ".quiz.json")]
   with zipfile.ZipFile(lib / f"{name}.zip", "w", zipfile.ZIP_STORED) as z:   # STORED: no compression
       for f in files:
           if (lib / f).exists(): z.write(lib / f, f)                          # flat: no folders inside
   ```

   Always `ZIP_STORED`: Chapter Player then plays the video straight out of the zip without unpacking it (a compressed video would have to be unpacked into memory first, which fails for big files on a phone). Names stay exactly as Chapter Player expects (`<name>.chapters.vtt` etc.). Check with `zipfile.ZipFile(...).testzip()` → `None`.

## 4. Deliver

As kokoromake section 6 / 7, plus the quiz: file list with durations, chapter count, number of quiz items (per type and per chapter). Give the path of `<name>.zip` first: that single file is what goes to the phone (iCloud Drive / OneDrive "Keep offline" / USB / AirDrop). In Chapter Player: Open file(s) → pick the zip → it plays with chapters, captions and the quiz; tap "Keep in app" so it works offline. Picking the five loose files together still works too. Calculation items aren't supported in the app yet (skipped with a warning), so keep them few or leave them out until then.

Reply in the user's language.
