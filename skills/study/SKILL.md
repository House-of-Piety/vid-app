---
name: "study"
description: "Make a study pack in one go: runs Kokoromake (narrated video with chapters and subtitles) and quizmake (flashcards, quiz and calculation practice for Chapter Player) on the same source. Defaults: Spanish, female voice, one video with chapters, separate subtitles, checkpoint quizzes. Use when the user says Study / estudio, or wants a video plus a quiz of a text, notes or PDF."
---

# Study

One job that produces, in the library folder:

```
<name>.mp4  <name>.m4b  <name>.chapters.vtt  <name>.captions.vtt  <name>.pdf  <name>.quiz.json  (+ any practice page, .html)
<name>.zip   ← the study pack: all of the files above in one zip (what the user copies to the phone)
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
   # every file of the pack: media, .vtt, the read-along PDF (<name>.pdf or "<name> - Guion.pdf"),
   # practice pages (.html), the quiz — anything in the folder whose name starts with <name>
   keep = (".mp4", ".m4b", ".vtt", ".pdf", ".html", ".json")
   files = sorted(f.name for f in lib.iterdir()
                  if f.is_file() and f.name.startswith(name) and f.name.lower().endswith(keep))
   with zipfile.ZipFile(lib / f"{name}.zip", "w", zipfile.ZIP_STORED) as z:   # STORED: no compression
       for f in files:
           z.write(lib / f, f)                                                  # flat: no folders inside
   print(files)
   ```

   Always `ZIP_STORED`: Chapter Player then plays the video straight out of the zip without unpacking it (a compressed video would have to be unpacked into memory first, which fails for big files on a phone). Names stay exactly as Chapter Player expects (`<name>.chapters.vtt` etc.; the PDF may be `<name>.pdf` or `<name> - <anything>.pdf`, both are read along with the video). Check with `zipfile.ZipFile(...).testzip()` → `None`, and that the printed list has the video, the audio, both `.vtt`, the PDF, the quiz and any practice page.
6. **Online (optional, if the user wants it on their phone without copying files):** copy `<name>.zip` into the user's local clone of the private Remote repo (the `Remote` folder on their desktop, any subfolder such as `Historia/`) and run `python push-packs.py` there. It unpacks the zip into a folder next to it, keeps both, and pushes; Chapter Player then lists the pack under Online packs, where each file opens on its own and a corrected file later updates alone.

## 4. Deliver

As kokoromake section 6 / 7, plus the quiz: file list with durations, chapter count, number of quiz items (per type and per chapter). Give the path of `<name>.zip` first: that single file is what goes to the phone (iCloud Drive / OneDrive "Keep offline" / USB / AirDrop). In Chapter Player: Open file(s) → pick the zip → it plays with chapters, captions and the quiz; tap "Keep in app" so it works offline. Picking the loose files together still works too. If it was pushed to the Remote repo, say so: it's under Online packs in the app. Calculation items aren't supported in the app yet (skipped with a warning), so keep them few or leave them out until then.

Reply in the user's language.
