---
name: "kokoromake"
description: "Turn text, notes or PDFs into narrated audio with the local Kokoro TTS engine (English or Spanish, 1–3 voices, full or summarized) as M4B files with chapter marks, optionally an MP4 video with switchable subtitles, photos and the same chapters, plus a PDF of the narrated text for reading along, the source material (with one PDF of it marked where the script uses it) and a study zip uploaded to the user's private Remote repo, made on the user's HP ProDesk. Use when the user says Kokoromake or asks for an audio or video of a text."
---

# Kokoromake

Make narrated audio from the user's text using Kokoro (kokoro-onnx), running locally. Never use Hugging Face — the model comes from the GitHub release.

Output is built for the user's chapter player (an offline PWA on PC and iPhone):
- **Audio → `.m4b`** (AAC, mono, 44.1 kHz, 64 kbps) with the chapters embedded.
- **Video → `.mp4`** (H.264 + AAC, faststart) with the same chapters embedded, photos on screen and, by default, the subtitles as a separate track that can be switched on and off in the player. Burned into the picture or left out only when the user picks that (question 8).
- Next to every media file: **`<name>.chapters.vtt`** (WebVTT chapter list, same times as the embedded chapters; not written for "One file without chapters") and **`<name>.captions.vtt`** (the spoken text as timed captions; for a video it is the same text as its subtitle track, and it is the file to edit when the timing needs fixing).
- Next to every media file: **`<name>.pdf`**, the narrated text (the script as it is spoken: chapter headings with their start times, the questions of voices 2/3 in italics, the video's photos where they appear). The chapter player shows it beside the video or audio ("Read along") so the user can read along and scroll freely; each chapter is a PDF bookmark, which the player uses to jump to the chapter that is playing. Made by `make_pdf.py` (section 8), which render.py runs at the end.
- In the library folder: **`Source - <name>/`**, the source material the user gave (the original files) plus **`<name> - Source (marked).pdf`**: all of it in one PDF, each passage the script uses highlighted, underlined or boxed in its chapter's colour with a "C3 ¶2" label (section 9). Chapter Player shows this folder in the pack's **Source** tab.
- **`<name>.zip`**: the whole pack (media, sidecars, PDFs, the Source folder) in one stored zip, also copied to the user's private **Remote** repo, which keeps it both as the zip and as a folder (section 10). Chapter Player lists it under Online packs.
- Never MP3, MKV or WebM: they lose chapters or don't play on iPhone.

Chapter titles come from the `## ` headings in the script, so every script needs real headings (they are still used to split the script even when the output has no chapter marks).

## 0. Where it runs

The work happens on the user's **HP ProDesk 400 G5** (Windows, i5-8500, 16 GB, NVIDIA Quadro P620 → NVENC works for video).

- **Claude Code running on the ProDesk, or a shell on it** (an `mcp__remote-devices__device_bash` tool): do everything there. Work folder `~/tts-studio/jobs/<title>/`; finished files go to `~/tts-studio/library/<title>/` (`"library"` in config.json). On Windows `~` is the user's home folder, and the Python command is `python` (or `py`), not `python3`.
- **No shell on the ProDesk**: render the audio here in the workspace (`"library": "out"`) and deliver as in section 6; the video is still rendered on the ProDesk (section 7).
- Never write media into the chapter-player's git repo folder: that repo is public on GitHub Pages. The library folder is separate.

## 1. Get the source

The source is whatever the user attached or pasted (text, PDF, notes, slides, photos of pages). If there is none, ask for it before anything else. Read it fully before writing the script.

Save every source file, unchanged and with its own name, into `source/` in the work folder (pasted text: `source/Texto.md`, or `source/Notes.md` in English). make_source_pdf.py (section 9) copies them into `Source - <name>/` next to the media and builds the marked PDF from them.

## 2. Ask the questions

Ask with AskUserQuestion. It takes at most 4 questions per call, so use two calls: questions 1–4, then 5–8. If the user already answered some in their message, skip those. Question 8 only applies to a video: when Video is still unknown at the second call, ask 5–7 first and then 8 on its own if the answer is Yes.

1. **Language** — English / Spanish
2. **Pace** — Slow / Medium / Fast
3. **Breaks between long paragraphs** — Yes / No
4. **Content** — 1:1 (the text exactly as written) / Short summary / Regular summary / Summary of the important points only
5. **Voices** — 1 / 2 / 3. Voice 1 is the main narrator. Voices 2 and 3 only ask questions during the audio, which voice 1 then answers.
6. **Output** — the same choice covers the audio and the video:
   - **One file with chapters (Recommended)**: everything in one `.m4b` (and one `.mp4`), with a chapter mark at every `## ` heading so the player can jump between them. → `"output": "chapters"`
   - **One file without chapters**: one continuous file, no chapter marks and no `.chapters.vtt`. → `"output": "single"`
   - **One file per chapter**: a separate file for each `## ` heading. → `"output": "split"`
7. **Video** — No / Yes (photos + subtitles + chapters, rendered on the ProDesk). If the user already asked for a video, skip this and use Yes.
8. **Subtitles** (only when Video = Yes):
   - **Separate (Recommended)**: a `.captions.vtt` file next to the MP4 plus a subtitle track inside the MP4 that can be switched on and off. The picture stays clean. → `"subs": "separate"`
   - **In the same video**: burned into the picture, always visible, can't be turned off or re-timed without rendering again. → `"subs": "burn"`
   - **No subtitles**: no track and no `.captions.vtt` for the video. → `"subs": "none"`

If the user is not around to answer, use: language of the source, Medium, Yes, Regular summary, 1 voice, One file with chapters, no video (unless they asked for one; then subtitles Separate) — and say so at the top of the reply.

## 3. Write the script

Write `script.txt` (UTF-8) in the chosen language. Format:

- Chapters start with a line `## Chapter title`. These become the chapter marks, so write short, clear titles (under ~60 characters) and always have at least one heading. Split long sources into chapters of roughly 3–15 minutes of audio.
- Each paragraph is separated by a blank line and starts with a speaker tag: `V1:`, `V2:` or `V3:`.
- Only V1 explains. V2/V3 lines are short, natural questions (one sentence) that the next V1 paragraph answers. Roughly one question every 3–5 V1 paragraphs; alternate V2 and V3 when there are 3 voices.

Content rules:
- **1:1** — the source text verbatim, only split into paragraphs. No questions are inserted unless voices > 1 (then insert questions between paragraphs without changing the source text). Use the source's own headings as chapters.
- **Short summary** — about 10–15% of the source length.
- **Regular summary** — about 30–40%, keeps all main ideas and examples.
- **Important only** — key people, dates, definitions and ideas likely to be examined; drop examples and side detail.
- Write for the ear: spell out formulas, symbols and abbreviations ("q por L al cuadrado, entre ocho"), no bullet characters, no URLs, no tables.
- Keep each paragraph under ~120 words (Kokoro handles shorter chunks better).
- **Words the voice says wrong** (foreign names, terms): write them as `{{Written form|spoken form}}`, e.g. `{{Deutscher Werkbund|Dóicher Vérkbund}}`. Kokoro reads the spoken form; the captions, subtitles and the PDFs show the written form. Never put a phonetic respelling in the text without this markup, or it ends up in the PDF.

**Source map** (for the marked source PDF, section 9): while writing each paragraph, note which parts of the source it comes from, in `source_map.json`:

```json
{"marks": [
  {"chapter": 1, "para": 2, "source": "Apuntes.pdf", "quote": "exact words copied from the source", "kind": "used"},
  {"chapter": 1, "para": 3, "source": "Apuntes.pdf", "quote": "1907", "page": 3, "kind": "key"},
  {"chapter": 2, "para": 1, "source": "slide 4.png", "kind": "figure"}
]}
```
- `chapter` / `para` count from 1: the chapter's `## ` heading and its paragraphs in script.txt (V2/V3 questions count too). `source` is the file name in `source/`.
- `quote`: copied **exactly** from the source (same words, accents, punctuation), one sentence or a phrase of 5–30 words; for long passages give several marks (one per sentence used) rather than one huge quote. Add `page` (1-based within that file) when the same words appear more than once.
- `kind`: `used` (the paragraph tells this, summarised or in its own words) = highlight; `key` (a definition, name, date or number the paragraph states, likely exam material) = underline; `figure` (a picture, table or slide shown in the video or described) = box around the pictures on `page` (or the whole page / image file).
- Cover every paragraph that uses the source: aim for at least one mark per V1 paragraph and one `key` mark per definition or date. With 1:1 content, mark every paragraph's passage.

Photos (only when Video = Yes):
- Use the images the user attached, plus the images inside a source PDF. Never add images from the web. Extract PDF images like this (`python -m pip install -q pymupdf`, add `--break-system-packages` on Linux):

```python
import pymupdf as fitz, os, hashlib
doc = fitz.open('source.pdf'); os.makedirs('images', exist_ok=True); seen = set()
for pn, page in enumerate(doc, 1):
    for xref, *_ in page.get_images(full=True):
        pix = fitz.Pixmap(doc, xref)
        if pix.n - pix.alpha >= 4: pix = fitz.Pixmap(fitz.csRGB, pix)
        h = hashlib.md5(pix.samples).hexdigest()
        if h in seen or min(pix.width, pix.height) < 300: continue  # skip repeats and icons
        seen.add(h); pix.save(f'images/p{pn:03d}_{xref}.png')
```

- Look at every image (Read it) so you know what it shows; drop logos, decorations and blank images.
- Put `[IMG: images/name.png]` on its own line at the start of the paragraph where the narration begins talking about that photo. It stays on screen until the next tag. `[IMG: none]` goes back to a plain background. The page number in the file name tells you where the image sat in the source.
- Only say things like "en esta imagen…" while a photo is actually shown.

## 4. Voices and settings

| | English (lang `en-us`) | Spanish (lang `es`) |
|---|---|---|
| V1 (main) | `af_heart` | `ef_dora` |
| V2 | `am_michael` | `em_alex` |
| V3 | `bf_emma` | `em_santa` |

Speed: Slow = 0.85, Medium = 0.95, Fast = 1.10.
Pause between paragraphs: 0.5 s. With breaks = Yes, paragraphs over 60 words are followed by 1.5 s instead. Between chapters (one-file output): 2.5 s, counted as the start of the next chapter's mark.

## 5. Setup and render

One-time setup on the ProDesk (PowerShell):

```powershell
winget install -e --id Gyan.FFmpeg        # full ffmpeg build, includes libass for subtitles
python -m pip install kokoro-onnx soundfile numpy fpdf2 pymupdf   # not plain `pip`: Windows App Control may block pip.exe
winget install -e --id TheDocumentFoundation.LibreOffice   # optional: puts Word / PowerPoint sources into the marked source PDF
```

On Linux (this workspace): `pip install -q --break-system-packages kokoro-onnx soundfile fpdf2 pymupdf` and `which ffmpeg || apt-get install -y ffmpeg`.

Download the model files once (works on Windows and Linux):

```python
import os, urllib.request
K = os.path.expanduser('~/kokoro'); os.makedirs(K, exist_ok=True)
for f in ('kokoro-v1.0.onnx', 'voices-v1.0.bin'):
    p = os.path.join(K, f)
    if not os.path.exists(p):
        urllib.request.urlretrieve(f'https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/{f}', p)
```

Save this as `render.py` in the work folder, and `make_pdf.py` (section 8) and `make_source_pdf.py` (section 9) next to it (render.py runs them at the end). When Video = Yes, also save the `make_video.py` from section 7 in the work folder first (render.py copies it into the video kit).

```python
import os, re, sys, json, shutil, subprocess, numpy as np, soundfile as sf
from kokoro_onnx import Kokoro

cfg = json.load(open('config.json', encoding='utf-8'))  # {lang, speed, breaks, output, title, video, subs, library}
K = os.path.expanduser('~/kokoro')
k = Kokoro(f'{K}/kokoro-v1.0.onnx', f'{K}/voices-v1.0.bin')
VOICES = {'en-us': {'V1':'af_heart','V2':'am_michael','V3':'bf_emma'},
          'es':    {'V1':'ef_dora','V2':'em_alex','V3':'em_santa'}}[cfg['lang']]
SR = 24000
CH_GAP = 2.5
IMG = re.compile(r'^\[IMG:\s*(.+?)\s*\]$', re.I)
WR = re.compile(r'\{\{([^{}|]+)\|([^{}]+)\}\}')  # {{written|spoken}}
def spoken(t): return WR.sub(r'\2', t)   # what Kokoro reads
def written(t): return WR.sub(r'\1', t)  # what captions and PDFs show

# parse script into chapters -> paragraphs (speaker, text, image shown during it)
chapters, cur, img = [], {'title': cfg['title'], 'paras': []}, None
for block in open('script.txt', encoding='utf-8').read().replace('\r\n', '\n').split('\n\n'):
    block = block.strip()
    if not block: continue
    if block.startswith('## '):
        lines = block.split('\n', 1)
        if cur['paras']: chapters.append(cur)
        cur = {'title': lines[0][3:].strip(), 'paras': []}
        block = lines[1].strip() if len(lines) > 1 else ''
    kept = []
    for line in block.split('\n'):
        m = IMG.match(line.strip())
        if m:
            img = None if m.group(1).lower() == 'none' else m.group(1)
        else:
            kept.append(line)
    block = '\n'.join(kept).strip()
    if not block: continue
    m = re.match(r'^(V[123]):\s*(.*)$', block, re.S)
    spk, text = (m.group(1), m.group(2)) if m else ('V1', block)
    cur['paras'].append((spk, ' '.join(text.split()), img))
if cur['paras']: chapters.append(cur)

os.makedirs('parts', exist_ok=True)
def render(ci, pi, spk, text):
    f = f'parts/{ci:02d}_{pi:03d}.wav'
    if not os.path.exists(f):  # resumable after interruptions
        a, sr = k.create(spoken(text), voice=VOICES[spk], speed=cfg['speed'], lang=cfg['lang'])
        sf.write(f, a, sr)
    return sf.read(f, dtype='float32')[0]

def sil(s): return np.zeros(int(SR * s), dtype=np.float32)

def chunks(text, maxc=84):
    """Subtitle cards of at most 2 lines (~42 chars each), split at sentence/word boundaries."""
    out = []
    for sent in re.split(r'(?<=[.!?¿¡;:])\s+', text):
        cardw = []
        for w in sent.split():
            if cardw and len(' '.join(cardw + [w])) > maxc:
                out.append(' '.join(cardw)); cardw = []
            cardw.append(w)
        if cardw: out.append(' '.join(cardw))
    def two_lines(c):
        if len(c) <= 42: return c
        ws, best = c.split(), None
        for i in range(1, len(ws)):
            a, b = ' '.join(ws[:i]), ' '.join(ws[i:])
            score = abs(len(a) - len(b))
            if best is None or score < best[0]: best = (score, a + '\n' + b)
        return best[1]
    return [two_lines(c) for c in out]

def ts(t, sep=','):
    ms = int(round(t * 1000)); h, ms = divmod(ms, 3600000); m, ms = divmod(ms, 60000); s, ms = divmod(ms, 1000)
    return f'{h:02d}:{m:02d}:{s:02d}{sep}{ms:03d}'

# render audio and record what is spoken / shown when (times relative to each chapter)
chapter_audio = []
for ci, ch in enumerate(chapters):
    out, t, subs, shots = [], 0.0, [], []
    for pi, (spk, text, pimg) in enumerate(ch['paras']):
        a = render(ci, pi, spk, text)
        dur = len(a) / SR
        cards = chunks(written(text)); total = sum(len(c) for c in cards) or 1; c0 = t
        for c in cards:
            c1 = c0 + dur * len(c) / total
            subs.append((c0, c1, f'<i>{c}</i>' if spk != 'V1' else c)); c0 = c1
        gap = 1.5 if (cfg['breaks'] and len(written(text).split()) > 60) else 0.5
        out += [a, sil(gap)]
        if shots and shots[-1]['image'] == pimg: shots[-1]['end'] = t + dur + gap
        else: shots.append({'image': pimg, 'start': t, 'end': t + dur + gap})
        t += dur + gap
        print(f'ch {ci+1}/{len(chapters)} para {pi+1}/{len(ch["paras"])}', flush=True)
    chapter_audio.append((ch['title'], np.concatenate(out), subs, shots))

def safe(name): return ' '.join(re.sub(r'[^\w\- ]', '', name).split())

# outputs: (name, audio, subs, shots, chapter marks [(title, start, end)])
# output: 'chapters' = one file with chapter marks, 'single' = one file without marks, 'split' = one file per chapter
MODE = cfg.get('output') or ('split' if cfg.get('chapters') else 'chapters')  # old configs used "chapters": true/false
outputs = []
if MODE == 'split':
    for i, (t, a, s, sh) in enumerate(chapter_audio, 1):
        outputs.append((f"{cfg['title']} - {i:02d} - {t}", a, s, sh, [(t, 0.0, len(a) / SR)]))
else:
    joined, subs, shots, marks, off = [], [], [], [], 0.0
    for i, (title, a, s, sh) in enumerate(chapter_audio):
        if i: joined.append(sil(CH_GAP)); off += CH_GAP
        if shots: shots[-1]['end'] = off  # hold the previous photo through the chapter gap
        subs += [(x + off, y + off, c) for x, y, c in s]
        for seg in sh:
            seg = {**seg, 'start': seg['start'] + off, 'end': seg['end'] + off}
            if shots and shots[-1]['image'] == seg['image']: shots[-1]['end'] = seg['end']
            else: shots.append(seg)
        marks.append([title, off, off + len(a) / SR])
        if i: marks[-2][2] = off  # chapters are contiguous: each ends where the next starts
        joined.append(a); off += len(a) / SR
    if MODE == 'single': marks = []  # one continuous file, no chapter marks
    outputs.append((cfg['title'], np.concatenate(joined), subs, shots, [tuple(m) for m in marks]))

# final files: <name>.m4b + <name>.chapters.vtt (only when there are marks) + <name>.captions.vtt
dest = os.path.expanduser(cfg.get('library', 'out'))
os.makedirs(dest, exist_ok=True)
def esc(s): return re.sub(r'([=;#\\\n])', r'\\\1', s)
def write_vtt(path, cues):
    with open(path, 'w', encoding='utf-8', newline='\n') as f:
        f.write('WEBVTT\n\n')
        for i, (a, b, text) in enumerate(cues, 1):
            f.write(f'{i}\n{ts(a, ".")} --> {ts(b, ".")}\n{text}\n\n')

def m4b(name, audio, marks):
    n = safe(name)
    sf.write('tmp.wav', audio, SR)
    meta = [';FFMETADATA1', f'title={esc(name)}', f'album={esc(cfg["title"])}',
            'artist=Kokoromake', 'genre=Audiobook', '']
    for title, a, b in marks:
        meta += ['[CHAPTER]', 'TIMEBASE=1/1000', f'START={int(round(a * 1000))}',
                 f'END={int(round(b * 1000))}', f'title={esc(title)}', '']
    open('tmp_meta.txt', 'w', encoding='utf-8', newline='\n').write('\n'.join(meta))
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', 'tmp.wav', '-i', 'tmp_meta.txt',
                    '-map', '0:a', '-map_metadata', '1', '-map_chapters', '1',
                    '-ar', '44100', '-ac', '1', '-c:a', 'aac', '-b:a', '64k',
                    '-movflags', '+faststart', os.path.join(dest, f'{n}.m4b')], check=True)
    if marks:
        write_vtt(os.path.join(dest, f'{n}.chapters.vtt'), [(a, b, t) for t, a, b in marks])

for name, audio, subs, shots, marks in outputs:
    m4b(name, audio, marks)
    write_vtt(os.path.join(dest, f'{safe(name)}.captions.vtt'), subs)

# read-along PDF of the narrated text: <name>.pdf next to every media file (make_pdf.py, section 8)
subprocess.run([sys.executable, 'make_pdf.py', '--dest', dest], check=True)
# source material: "Source - <title>/" with the originals + the marked source PDF (section 9)
if os.path.isdir('source') and os.listdir('source'):
    subprocess.run([sys.executable, 'make_source_pdf.py', '--dest', dest], check=False)

# video kit: everything needed to render the MP4s (same chapters) on the user's computer
if cfg.get('video'):
    kit = os.path.join('video_kit', safe(cfg['title']))
    os.makedirs(os.path.join(kit, 'images'), exist_ok=True)
    # subtitle language + how make_video.py handles subtitles: separate / burn / none
    json.dump({'lang': cfg['lang'], 'subs': cfg.get('subs', 'separate')},
              open(os.path.join(kit, 'kit.json'), 'w', encoding='utf-8'))
    for name, audio, subs, shots, marks in outputs:
        n = safe(name)
        for ext in ('m4b', 'chapters.vtt', 'pdf'):
            if os.path.exists(os.path.join(dest, f'{n}.{ext}')):
                shutil.copy(os.path.join(dest, f'{n}.{ext}'), os.path.join(kit, f'{n}.{ext}'))
        with open(os.path.join(kit, f'{n}.srt'), 'w', encoding='utf-8', newline='\n') as f:
            for i, (a, b, c) in enumerate(subs, 1):
                f.write(f'{i}\n{ts(a)} --> {ts(b)}\n{c}\n\n')
        tl = []
        for seg in shots:
            im = seg['image']
            if im and os.path.exists(im):
                shutil.copy(im, os.path.join(kit, 'images', os.path.basename(im)))
                im = 'images/' + os.path.basename(im)
            elif im:
                print(f'warning: image not found: {im}'); im = None
            tl.append({'image': im, 'start': round(seg['start'], 3), 'end': round(seg['end'], 3)})
        json.dump(tl, open(os.path.join(kit, f'{n}.timeline.json'), 'w', encoding='utf-8'), indent=1)
    shutil.copy('make_video.py', kit)
    print(f'video kit -> {kit}')
print(f'done -> {dest}')
```

Write `config.json` from the answers, e.g. `{"lang": "es", "speed": 0.95, "breaks": true, "output": "chapters", "title": "Historia del Diseño - Tema 1", "video": true, "subs": "separate", "library": "~/tts-studio/library/Historia del Diseño - Tema 1"}`.
- `"output"`: `"chapters"` = one file with chapter marks; `"single"` = one file without chapter marks (no `.chapters.vtt`); `"split"` = one file per chapter (each file then carries a single chapter mark with its title). Older configs with `"chapters": true/false` still work (true = split, false = chapters).
- `"subs"` (video only): `"separate"` (default) / `"burn"` / `"none"` — the answer to question 8. It is saved in the kit's `kit.json`, so make_video.py does the right thing with no extra flags.
- Keep the job folder short (`~/tts-studio/jobs/<short-name>/`): a long path such as a OneDrive folder goes over the Windows 260-character limit once the long file names are added.
- Keep `"title"` at **55 characters or fewer** (e.g. `Historia del Diseño - Tema 7 - Aerodinámico y orgánico`). The title appears three times in the marked PDF's path inside the Remote clone (`Remote/<group>/<title>/Source - <title>/<title> - Source (marked).pdf`), and push-packs.py fails past 260 characters (seen 2026-12-10 with a 66-character title). Changing the title after rendering: edit config.json, delete the old library folder and `video_kit/<old title>/`, and run render.py again (cached `parts/` make it quick).

Run it in the background and poll, because long scripts take a while (roughly 1 minute of waiting per minute of audio on the i5-8500): use the Bash tool's background mode (Claude Code on Windows) or `nohup python3 render.py > render.log 2>&1 &` on Linux, then check the last progress line (`ch x/y para a/b`).

If the job dies, just relaunch the same command: finished paragraphs in `parts/` are skipped.

## 6. Deliver

- Check each `.m4b`: duration is plausible and the chapters are there:
  `ffprobe -v error -show_entries format=duration -of csv=p=0 "file.m4b"` and `ffprobe -v error -show_chapters -of compact "file.m4b"`. Each `.m4b` must have its `.captions.vtt` and `.pdf` next to it (open the PDF once and check the text, headings and photos), and its `.chapters.vtt` unless the output is "One file without chapters" (then it has no chapters at all).
- Working on the ProDesk: the files are already in the library folder; tell the user the folder, and list each file with its duration and chapter count. To get them on the iPhone they copy the folder via iCloud Drive / OneDrive / USB into the Files app, then open them in the player (pick the `.vtt` and `.pdf` files together with the media; the book button in the player shows the PDF).
- Working here (no ProDesk shell): send each `.m4b` with its two `.vtt` files and its `.pdf` via SendUserFile. With per-chapter output, send each one as soon as it is ready on long jobs.
- Check `Source - <name>/`: the original files are there, and the marked PDF opens with the chapter legend on its first page; render.py prints how many marks were placed and lists any quote it couldn't find. Fix those quotes in `source_map.json` (copy them exactly from the source) and run `python make_source_pdf.py` again (takes seconds).
- Then make the zip and upload it to the Remote repo (section 10), unless the user said not to.
- Mention that the voice is synthetic so foreign names may be mispronounced — offer to fix any word with `{{Written|phonetic}}` (section 3) and re-render that paragraph only (delete its `parts/` WAV and rerun).
- Reply in the language the user wrote in.

## 7. Video (only when Video = Yes)

render.py leaves a self-contained kit in `video_kit/<title>/`: the `.m4b` files, one `.srt`, `.timeline.json`, `.pdf` and (when there are chapters) `.chapters.vtt` per file, `kit.json` (language and subtitle mode), `images/`, and `make_video.py`. Rendering needs only Python and ffmpeg (Gyan's Windows build or the Debian/Ubuntu package; libass only for `--burn`). The video is always rendered on the ProDesk, never here. make_video.py copies the audio and the chapter marks straight from the `.m4b`, so the MP4 has exactly the same chapters.

Subtitles follow question 8 (`"subs"` in config.json, copied into `kit.json`):
- **separate** (default): not burned in. Each MP4 gets a `mov_text` subtitle track (language `spa`/`eng`, marked default) that the player can switch on and off, plus `<name>.captions.vtt` next to it for the chapter player.
- **burn**: burned into the picture (needs libass, included in Gyan's build). No subtitle track and no video `.captions.vtt`; changing them later means rendering again.
- **none**: no subtitle track and no video `.captions.vtt`. In one-file modes the audio's `<name>.captions.vtt` has the same name as the video and stays in the library for the `.m4b`; the player only shows it if it's picked.

The command-line flags `--subs separate|burn|none` (and the older `--burn`) override `kit.json` for one run. The master copy of make_video.py lives on the ProDesk at `~/tts-studio/video/make_video.py` (usage notes in `~/tts-studio/video/README.md`); keep it identical to the code below.

1. Before rendering, check the kit: every timeline image exists in `images/`, the SRT has no empty cards, and the photo changes fall where the narration talks about them (skim the timeline against the script).
2. With a shell on the ProDesk (Claude Code there, or `device_bash`): the kit is already in the job folder there; run `py -3.12 make_video.py --dest "<library folder>"` in the background and poll. When done, check each MP4 with `ffprobe -show_chapters` (no chapters expected for "One file without chapters") and, with subtitles "separate", that `ffprobe -show_streams` lists a `mov_text` subtitle stream, then tell the user where the MP4s are and how long each is. Don't send the MP4s unless they ask.
3. If the bridge can write to the ProDesk but there is no shell: write the kit into `~/tts-studio/videos/<title>/` and tell them the command: `cd ~/tts-studio/videos/<title>` then `python make_video.py --dest ~/tts-studio/library/<title>`.
4. If the ProDesk isn't connected: zip the kit, send it with SendUserFile, and give the same command after unzipping.

Options: `--encoder cpu` forces CPU encoding (by default it uses NVENC on the Quadro P620 when it works), `--res 1280x720` for smaller files (a good choice for iPhone-only viewing), `--dest DIR` for the output folder (default `out/` in the kit), `--subs separate|burn|none` overrides the subtitle choice saved in `kit.json` (`--burn` = `--subs burn`). The `.m4b` audio files are still delivered as in section 6.

Fixing subtitle timing afterwards, without re-rendering the video (takes seconds):
- Everything a bit early or late: run `py -3.12 make_video.py --subs-only --dest "<folder with the MP4s>" --offset 0.4` from the kit folder (negative = earlier, `--only "<name>"` for one video). The shift is written into `<name>.captions.vtt` too, so it adds up if repeated.
- Single lines wrong: edit `<name>.captions.vtt` (any text editor, or do it for the user), then run the same command with `--offset 0` to put the edited file back into the MP4.
- In one-file mode the audio's `.captions.vtt` in the library is the same file, so the audio captions get the fix too.

Save this as `make_video.py` (uses only the Python standard library + ffmpeg):

```python
#!/usr/bin/env python3
"""Kokoromake video kit renderer. Needs only Python 3 + ffmpeg. Windows, Linux or macOS.

Run inside a kit folder:
    python make_video.py [--res 1920x1080] [--encoder auto|nvenc|cpu] [--dest DIR] [--subs separate|burn|none]
For every <name>.timeline.json it finds, it combines <name>.m4b + the photos in the timeline
into <dest>/<name>.mp4 with the chapter marks of the .m4b (none if the .m4b has none).
Subtitles follow "subs" in kit.json unless --subs is given:
  separate (default): a track you can switch on/off in the player, plus <name>.captions.vtt next
                      to the MP4 (the file to edit if the timing needs fixing)
  burn:               burned into the picture (--burn is the same)
  none:               no subtitles in or next to the video
<name>.chapters.vtt and <name>.pdf (the read-along text) are copied next to it when the kit has them.

Fix subtitle timing later without re-rendering the video (takes seconds):
    python make_video.py --subs-only --dest DIR [--offset 0.4] [--only "<name>"]
It reads <dest>/<name>.captions.vtt (edit it by hand if you like), shifts every cue by --offset
seconds (negative = earlier) and saves that shift into the .vtt, then swaps the subtitle track
inside <name>.mp4.
"""
import argparse, json, os, re, shutil, subprocess, sys, glob

FPS = 25
FONT = "Arial" if os.name == "nt" else "DejaVu Sans"
SUB_STYLE = (f"FontName={FONT},FontSize=17,PrimaryColour=&H00FFFFFF,"
             "OutlineColour=&H99000000,BackColour=&H99000000,BorderStyle=3,"
             "Outline=1,Shadow=0,MarginV=18,Alignment=2")
LANGS = {"es": ("spa", "Español"), "en-us": ("eng", "English"), "en": ("eng", "English")}
TIME = re.compile(r"(\d+):(\d{2}):(\d{2})[.,](\d{3})")


def run(cmd, quiet=True):
    r = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True,
                       encoding="utf-8", errors="replace")
    if r.returncode != 0 and not quiet:
        sys.stderr.write(r.stderr[-2000:])
    return r.returncode == 0


# ---------- subtitle files ----------

def secs(m):
    h, mi, s, ms = (int(x) for x in m.groups())
    return h * 3600 + mi * 60 + s + ms / 1000


def stamp(t, sep="."):
    ms = max(0, int(round(t * 1000)))
    h, ms = divmod(ms, 3600000); m, ms = divmod(ms, 60000); s, ms = divmod(ms, 1000)
    return f"{h:02d}:{m:02d}:{s:02d}{sep}{ms:03d}"


def read_cues(path):
    """Read an .srt or .vtt into [(start, end, text)]."""
    raw = open(path, encoding="utf-8-sig").read().replace("\r\n", "\n")
    cues = []
    for block in re.split(r"\n\s*\n", raw):
        lines = block.strip().split("\n")
        for i, line in enumerate(lines):
            if "-->" in line:
                a, b = line.split("-->", 1)
                ma, mb = TIME.search(a), TIME.search(b)
                if ma and mb:
                    text = "\n".join(lines[i + 1:]).strip()
                    if text:
                        cues.append((secs(ma), secs(mb), text))
                break
    return cues


def write_vtt(path, cues):
    with open(path, "w", encoding="utf-8", newline="\n") as f:
        f.write("WEBVTT\n\n")
        for i, (a, b, t) in enumerate(cues, 1):
            f.write(f"{i}\n{stamp(a)} --> {stamp(b)}\n{t}\n\n")


def write_srt(path, cues):
    with open(path, "w", encoding="utf-8", newline="\n") as f:
        for i, (a, b, t) in enumerate(cues, 1):
            f.write(f"{i}\n{stamp(a, ',')} --> {stamp(b, ',')}\n{t}\n\n")


def shift(cues, offset):
    out = []
    for a, b, t in cues:
        a, b = max(0.0, a + offset), max(0.0, b + offset)
        if b > a:
            out.append((a, b, t))
    return out


def sub_track_args(lang):
    code, title = LANGS.get(lang, ("und", "Subtitles"))
    return ["-c:s", "mov_text", "-metadata:s:s:0", f"language={code}",
            "-metadata:s:s:0", f"title={title}", "-disposition:s:0", "default"]


def kit_cfg():
    """kit.json: {"lang": "es", "subs": "separate" | "burn" | "none"}"""
    try:
        return json.load(open("kit.json", encoding="utf-8"))
    except (OSError, ValueError):
        return {}


# ---------- video ----------

def pick_encoder(choice):
    cpu = ["-c:v", "libx264", "-preset", "veryfast", "-tune", "stillimage", "-crf", "23"]
    nvenc = ["-c:v", "h264_nvenc", "-preset", "p4", "-cq", "23"]
    if choice == "cpu":
        return cpu, "libx264 (CPU)"
    test = ["ffmpeg", "-y", "-loglevel", "error", "-f", "lavfi", "-i",
            "color=black:s=1280x720:d=1", *nvenc, "-f", "null", "-"]
    if run(test):
        return nvenc, "h264_nvenc (GPU)"
    if choice == "nvenc":
        sys.exit("NVENC requested but not working (driver or ffmpeg build).")
    return cpu, "libx264 (CPU)"


def frame(src, dst, w, h):
    """Photo fitted inside the frame (never cropped) over a blurred, darkened copy of itself."""
    if src is None:
        return run(["ffmpeg", "-y", "-loglevel", "error", "-f", "lavfi", "-i",
                    f"color=c=0x1b1f2a:s={w}x{h}", "-frames:v", "1", dst], quiet=False)
    fw, fh = int(w * 0.92), int(h * 0.80)  # leave the bottom free for subtitles
    vf = (f"[0:v]split[a][b];"
          f"[a]scale={w}:{h}:force_original_aspect_ratio=increase,crop={w}:{h},"
          f"boxblur=24:2,eq=brightness=-0.25[bg];"
          f"[b]scale={fw}:{fh}:force_original_aspect_ratio=decrease[fg];"
          f"[bg][fg]overlay=(W-w)/2:(H-h)/2-{int(h*0.06)},format=rgb24")
    return run(["ffmpeg", "-y", "-loglevel", "error", "-i", src,
                "-filter_complex", vf, "-frames:v", "1", dst], quiet=False)


def build(name, w, h, enc, dest, subs_mode, lang):
    tl = json.load(open(f"{name}.timeline.json", encoding="utf-8"))
    os.makedirs("frames", exist_ok=True)
    cache, lines = {}, []
    for seg in tl:
        img = seg.get("image")
        if img and not os.path.exists(img):
            print(f"  missing image {img} -> plain background")
            img = None
        key = img or "__blank__"
        if key not in cache:
            dst = f"frames/{len(cache):04d}.png"
            if not frame(img, dst, w, h):
                sys.exit(f"could not prepare frame for {img}")
            cache[key] = dst
        dur = max(0.04, seg["end"] - seg["start"])
        lines += [f"file '{cache[key]}'", f"duration {dur:.3f}"]
    lines.append(f"file '{cache[key]}'")  # concat demuxer needs the last file twice
    open(f"{name}.frames.txt", "w", encoding="utf-8").write("\n".join(lines) + "\n")

    os.makedirs(dest, exist_ok=True)
    cues = []
    if subs_mode != "none" and os.path.exists(f"{name}.srt"):
        cues = read_cues(f"{name}.srt")
    vf = f"fps={FPS},format=yuv420p"
    inputs = ["-f", "concat", "-safe", "0", "-i", f"{name}.frames.txt", "-i", f"{name}.m4b"]
    maps = ["-map", "0:v", "-map", "1:a"]
    subs = []
    if cues and subs_mode == "burn":
        # plain file name: the subtitles filter is picky about quotes, commas and drive letters
        write_srt("_subs.srt", cues)
        vf += f",subtitles=_subs.srt:force_style='{SUB_STYLE}'"
    elif cues:
        write_srt("_subs.srt", cues)
        inputs += ["-i", "_subs.srt"]
        maps += ["-map", "2:s"]
        subs = sub_track_args(lang)
    out = os.path.join(dest, f"{name}.mp4")
    cmd = ["ffmpeg", "-y", "-loglevel", "error", "-stats", *inputs, *maps,
           "-map_metadata", "1", "-map_chapters", "1",
           "-vf", vf, *enc, "-c:a", "copy", *subs, "-shortest", "-movflags", "+faststart", out]
    if not run(cmd, quiet=False):
        sys.exit(f"ffmpeg failed on {name}")
    if cues and subs_mode == "separate":
        write_vtt(os.path.join(dest, f"{name}.captions.vtt"), cues)
    for side in ("chapters.vtt", "pdf"):
        if os.path.exists(f"{name}.{side}"):
            shutil.copy(f"{name}.{side}", os.path.join(dest, f"{name}.{side}"))


def resub(dest, name, offset, lang):
    """Swap the subtitle track of an existing MP4 for <name>.captions.vtt (+offset). No re-encode."""
    mp4, vtt = os.path.join(dest, f"{name}.mp4"), os.path.join(dest, f"{name}.captions.vtt")
    if not (os.path.exists(mp4) and os.path.exists(vtt)):
        print(f"  skip {name}: needs {name}.mp4 and {name}.captions.vtt in {dest}")
        return
    cues = shift(read_cues(vtt), offset)
    write_vtt(vtt, cues)  # the shift is kept in the file, so the player's sidecar matches
    write_srt("_subs.srt", cues)
    tmp = os.path.join(dest, f"{name}.tmp.mp4")
    cmd = ["ffmpeg", "-y", "-loglevel", "error", "-i", mp4, "-i", "_subs.srt",
           "-map", "0:v", "-map", "0:a", "-map", "1:s", "-map_metadata", "0", "-map_chapters", "0",
           "-c:v", "copy", "-c:a", "copy", *sub_track_args(lang), "-movflags", "+faststart", tmp]
    if not run(cmd, quiet=False):
        sys.exit(f"ffmpeg failed swapping subtitles in {name}")
    os.replace(tmp, mp4)
    print(f"  {name}: {len(cues)} cues, shifted {offset:+.2f}s")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--res", default="1920x1080")
    ap.add_argument("--encoder", default="auto", choices=["auto", "nvenc", "cpu"])
    ap.add_argument("--dest", default="out", help="folder for the MP4s (default: out/ in the kit)")
    ap.add_argument("--subs", choices=["separate", "burn", "none"],
                    help="subtitles: separate track + .captions.vtt / burned in / none (default from kit.json)")
    ap.add_argument("--burn", action="store_true", help="same as --subs burn")
    ap.add_argument("--subs-only", action="store_true",
                    help="don't render: re-insert <dest>/<name>.captions.vtt into existing MP4s")
    ap.add_argument("--offset", type=float, default=0.0,
                    help="with --subs-only: shift all subtitles by this many seconds")
    ap.add_argument("--only", help="with --subs-only: just this video name")
    ap.add_argument("--lang", help="subtitle language (es / en-us); default from kit.json")
    a = ap.parse_args()
    if not shutil.which("ffmpeg"):
        sys.exit("ffmpeg not found - install it first (Windows: winget install -e --id Gyan.FFmpeg).")
    os.chdir(os.path.dirname(os.path.abspath(__file__)))
    dest = os.path.abspath(os.path.expanduser(a.dest))
    kit = kit_cfg()
    lang = a.lang or kit.get("lang", "")
    subs_mode = "burn" if a.burn else (a.subs or kit.get("subs", "separate"))

    if a.subs_only:
        names = [a.only] if a.only else sorted(
            os.path.basename(p)[:-len(".captions.vtt")]
            for p in glob.glob(os.path.join(glob.escape(dest), "*.captions.vtt")))
        for n in names:
            resub(dest, n, a.offset, lang)
        print("done")
        return

    w, h = map(int, a.res.lower().split("x"))
    enc, label = pick_encoder(a.encoder)
    names = sorted(os.path.basename(p)[:-len(".timeline.json")] for p in glob.glob("*.timeline.json"))
    if not names:
        sys.exit("no *.timeline.json in this folder")
    mode = {"separate": "separate track + .captions.vtt", "burn": "burned in", "none": "none"}[subs_mode]
    print(f"encoder: {label}, {len(names)} video(s) at {w}x{h}, subtitles {mode} -> {dest}")
    for i, n in enumerate(names, 1):
        print(f"[{i}/{len(names)}] {n}")
        build(n, w, h, enc, dest, subs_mode, lang)
    print(f"done -> {dest}")


if __name__ == "__main__":
    main()
```

## 8. Read-along PDF

`<name>.pdf` holds the narrated text, so the user can read along in the chapter player (PC and iPhone): the script exactly as spoken (after summarising, so it matches the audio, not the source), one heading per `## ` chapter with its start time, V2/V3 questions in italics, and the photos from the `[IMG: ...]` tags where they appear in the video. A5 pages, so it is readable in a narrow panel beside the video or on a phone. Each chapter is a PDF bookmark with the same title as the chapter mark; the player uses it for "Current chapter", so don't rename chapters between rendering and making the PDF.

- render.py runs it at the end. To make or remake only the PDFs (e.g. after fixing a typo in `script.txt`, or for a job made before this step existed): copy `make_pdf.py` into the job folder and run `python make_pdf.py` there (it needs `script.txt`, `config.json` and `images/`; `--dest DIR` if the media are not in config.json's `"library"`). It writes one PDF per media file, named like the media; the start times come from `<name>.chapters.vtt` in that folder (none for "One file without chapters" and "One file per chapter").
- Fonts: Arial on Windows, DejaVu Sans on Linux (all accents, ñ, ¿¡, dashes). If neither is found it falls back to Helvetica and replaces characters outside Latin-1.
- If the video is rendered into a different folder from the audio, make_video.py copies the PDF from the kit next to each MP4.

Save this as `make_pdf.py` (needs `python -m pip install fpdf2`, which brings Pillow):

```python
#!/usr/bin/env python3
"""Kokoromake read-along PDF: the narrated text of script.txt as <name>.pdf next to the media.

Run in the job folder (render.py runs it at the end; run it alone to add PDFs to an older job):
    python make_pdf.py [--dest DIR]
Reads config.json + script.txt (+ the photos named in [IMG: ...] tags) and, for every output file
render.py makes, writes <dest>/<name>.pdf: A5 pages, one heading per chapter (also a PDF bookmark,
which Chapter Player uses for "jump to the current chapter"), the start time of each chapter when
<name>.chapters.vtt is in <dest>, questions of voices 2/3 in italics, and the photos where they
appear in the video. Needs: python -m pip install fpdf2
"""
import argparse, json, os, re, sys

from fpdf import FPDF
from PIL import Image

IMG = re.compile(r'^\[IMG:\s*(.+?)\s*\]$', re.I)
WR = re.compile(r'\{\{([^{}|]+)\|([^{}]+)\}\}')  # {{written|spoken}}: the PDF shows the written form
TIME = re.compile(r'(\d+):(\d{2}):(\d{2})\.(\d{3})\s*-->')
FONT_DIRS = ['C:/Windows/Fonts', '/usr/share/fonts/truetype/dejavu', '/usr/share/fonts/TTF',
             '/Library/Fonts', '/System/Library/Fonts/Supplemental']
FONT_SETS = [('arial.ttf', 'arialbd.ttf', 'ariali.ttf'),
             ('DejaVuSans.ttf', 'DejaVuSans-Bold.ttf', 'DejaVuSans-Oblique.ttf'),
             ('Arial.ttf', 'Arial Bold.ttf', 'Arial Italic.ttf')]


def safe(name):  # same as render.py
    return ' '.join(re.sub(r'[^\w\- ]', '', name).split())


def parse_script(path='script.txt'):
    """Same parsing as render.py: [{'title', 'paras': [(speaker, text, image)]}]."""
    chapters, cur, img = [], {'title': '', 'paras': []}, None
    for block in open(path, encoding='utf-8').read().replace('\r\n', '\n').split('\n\n'):
        block = block.strip()
        if not block:
            continue
        if block.startswith('## '):
            lines = block.split('\n', 1)
            if cur['paras']:
                chapters.append(cur)
            cur = {'title': lines[0][3:].strip(), 'paras': []}
            block = lines[1].strip() if len(lines) > 1 else ''
        kept = []
        for line in block.split('\n'):
            m = IMG.match(line.strip())
            if m:
                img = None if m.group(1).lower() == 'none' else m.group(1)
            else:
                kept.append(line)
        block = '\n'.join(kept).strip()
        if not block:
            continue
        m = re.match(r'^(V[123]):\s*(.*)$', block, re.S)
        spk, text = (m.group(1), m.group(2)) if m else ('V1', block)
        cur['paras'].append((spk, ' '.join(WR.sub(r'\1', text).split()), img))  # written form of {{written|spoken}}
    if cur['paras']:
        chapters.append(cur)
    return chapters


def chapter_starts(vtt):
    """Start seconds of each cue in <name>.chapters.vtt (empty if there is none)."""
    if not os.path.exists(vtt):
        return []
    out = []
    for m in TIME.finditer(open(vtt, encoding='utf-8-sig').read()):
        h, mi, s, ms = (int(x) for x in m.groups())
        out.append(h * 3600 + mi * 60 + s + ms / 1000)
    return out


def clock(t):
    t = int(t)
    return f'{t // 3600}:{t % 3600 // 60:02d}:{t % 60:02d}' if t >= 3600 else f'{t // 60}:{t % 60:02d}'


def find_fonts():
    for names in FONT_SETS:
        for d in FONT_DIRS:
            paths = [os.path.join(d, n) for n in names]
            if all(os.path.exists(p) for p in paths):
                return paths
    return None


class Doc(FPDF):
    footer_font = 'Helvetica'

    def footer(self):
        self.set_y(-10)
        self.set_font(self.footer_font, '', 8)
        self.set_text_color(130)
        self.cell(0, 5, str(self.page_no()), align='C')


def write_pdf(path, title, chapters, starts):
    pdf = Doc(format=(148, 210))  # 148 x 210 mm: reads well in a narrow panel beside the video or on a phone
    pdf.set_margins(14, 14, 14)
    pdf.set_auto_page_break(True, 16)
    pdf.set_title(title)
    pdf.set_author('Kokoromake')
    fonts = find_fonts()
    if fonts:
        for style, p in zip(('', 'B', 'I'), fonts):
            pdf.add_font('Body', style, p)
        face = 'Body'
    else:  # core font: Latin-1 only, so replace anything outside it
        face = 'Helvetica'
        print('warning: no TTF font found, using Helvetica (Latin-1 only)')
    Doc.footer_font = face
    pdf.footer_font = face

    def txt(s):
        if face == 'Helvetica':
            s = s.replace('—', '-').replace('–', '-').replace('“', '"').replace('”', '"').replace('’', "'")
            s = s.encode('latin-1', 'replace').decode('latin-1')
        return s

    pdf.add_page()
    pdf.set_font(face, 'B', 17)
    pdf.multi_cell(0, 8, txt(title), new_x='LMARGIN', new_y='NEXT')
    pdf.ln(3)
    shown = None
    width = pdf.w - pdf.l_margin - pdf.r_margin
    for ci, ch in enumerate(chapters):
        if ci and pdf.get_y() > pdf.h * 0.62:  # don't start a chapter at the foot of a page
            pdf.add_page()
        elif ci:
            pdf.ln(5)
        pdf.start_section(txt(ch['title']), level=0)  # PDF bookmark = chapter title
        pdf.set_font(face, 'B', 13.5)
        pdf.set_text_color(20)
        pdf.multi_cell(0, 6.5, txt(ch['title']), new_x='LMARGIN', new_y='NEXT')
        if ci < len(starts):
            pdf.set_font(face, '', 8.5)
            pdf.set_text_color(120)
            pdf.cell(0, 4.5, clock(starts[ci]), new_x='LMARGIN', new_y='NEXT')
        pdf.ln(2)
        for spk, text, img in ch['paras']:
            if img != shown:
                shown = img
                if img and os.path.exists(img):
                    with Image.open(img) as im:
                        iw, ih = im.size
                    w = width
                    h = w * ih / iw
                    if h > 80:
                        h, w = 80, 80 * iw / ih
                    if pdf.will_page_break(h + 3):
                        pdf.add_page()
                    pdf.image(img, x=pdf.l_margin + (width - w) / 2, w=w, h=h)
                    pdf.ln(3)
                elif img:
                    print(f'warning: image not found: {img}')
            pdf.set_text_color(25 if spk == 'V1' else 70)
            pdf.set_font(face, '' if spk == 'V1' else 'I', 10.5)
            pdf.multi_cell(0, 5.2, txt(text), new_x='LMARGIN', new_y='NEXT')
            pdf.ln(2.2)
    pdf.output(path)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--dest', help='folder with the media (default: "library" in config.json)')
    a = ap.parse_args()
    cfg = json.load(open('config.json', encoding='utf-8'))
    dest = os.path.expanduser(a.dest or cfg.get('library', 'out'))
    os.makedirs(dest, exist_ok=True)
    chapters = parse_script()
    for ch in chapters:
        ch['title'] = ch['title'] or cfg['title']
    mode = cfg.get('output') or ('split' if cfg.get('chapters') else 'chapters')
    if mode == 'split':  # one PDF per chapter file, named like render.py's files
        jobs = [(f"{cfg['title']} - {i:02d} - {ch['title']}", [ch]) for i, ch in enumerate(chapters, 1)]
    else:
        jobs = [(cfg['title'], chapters)]
    for name, chs in jobs:
        n = safe(name)
        starts = chapter_starts(os.path.join(dest, f'{n}.chapters.vtt')) if mode == 'chapters' else []
        out = os.path.join(dest, f'{n}.pdf')
        write_pdf(out, name, chs, starts)
        print(f'pdf -> {out}')


if __name__ == '__main__':
    main()
```

## 9. Source folder and marked source PDF

Next to the media, in the library folder, `Source - <name>/` holds the source material: the user's original files (copied from `source/`, unchanged) and **`<name> - Source (marked).pdf`**, all of the source in one PDF with the parts the script uses marked:
- each chapter has its own colour; **highlight** = used (the script tells this part), **underline** = key point (definition, name, date, number the script states), **box** = figure shown in the video;
- a small label next to each mark, "C3 ¶2" = chapter 3, paragraph 2 of the script; hovering a mark (on PC) shows the chapter title and the start of that paragraph;
- a first page with the legend, every chapter in its colour with its start time and the source pages it uses (tap a chapter to jump there), and a list of anything not found or not included;
- PDFs go in as they are, images as pages, `.txt` / `.md` typeset, `.html` laid out (styles and images dropped); Word, PowerPoint and OpenDocument files only when LibreOffice is installed (otherwise they are listed as not included, and stay in the Source folder as files).

The folder's name carries the pack's name so several packs never mix up their sources. Chapter Player shows it in the pack's **Source** tab (the marked PDF first); images and PDFs open in the app, other files can be saved to the device.

render.py runs it at the end when `source/` has files. To remake it (after fixing `source_map.json` or adding a source file): `python make_source_pdf.py` in the job folder (`--dest DIR` if the media are not in config.json's `"library"`). It prints how many marks were placed and each quote it couldn't find: copy those quotes exactly from the source (or add `"page"`) and run it again.

Save this as `make_source_pdf.py` (needs `python -m pip install pymupdf`):

```python
#!/usr/bin/env python3
"""Kokoromake source pack: the source material in "Source - <title>/" next to the media, plus one
combined PDF of all of it, marked where the script uses it.

Run in the job folder (render.py runs it at the end; run it alone to remake it):
    python make_source_pdf.py [--dest DIR]
Reads config.json, script.txt, the files in source/ and source_map.json, and writes into
<dest>/Source - <title>/ :
  - a copy of every source file, as the user gave it;
  - "<title> - Source (marked).pdf": every source file in one PDF (PDFs as they are, images as
    pages, text files typeset; Word / PowerPoint / OpenDocument through LibreOffice when it is
    installed), with each passage the script uses marked in its chapter's colour:
      highlight  = "used"   (the script tells this part, summarised or in its own words)
      underline  = "key"    (a definition, name, date or figure the script states: exam material)
      box        = "figure" (a picture or table that is shown in the video)
    and a small label "C3 ¶2" (chapter 3, paragraph 2 of the script) next to each mark. A cover page
    lists the chapters with their colours and start times, and an index links every chapter to the
    pages it uses. Quotes that couldn't be found are listed at the end, so nothing goes unnoticed.
Needs: pip install pymupdf (python -m pip install pymupdf)

source_map.json (written while writing the script; see the skill, section 9):
{"marks": [
  {"chapter": 1, "para": 2, "source": "Apuntes.pdf", "quote": "exact words copied from the source", "kind": "used"},
  {"chapter": 1, "para": 3, "source": "Apuntes.pdf", "quote": "Deutscher Werkbund", "kind": "key"},
  {"chapter": 2, "para": 1, "source": "slide 4.png", "kind": "figure"},
  {"chapter": 2, "para": 1, "source": "Apuntes.pdf", "page": 7, "kind": "figure", "note": "photo of the turbine hall"}
]}
"chapter" and "para" count from 1 (para = the chapter's paragraphs in script.txt, questions
included). "page" (1-based, within that source file) is optional for quotes and narrows the search;
for "figure" it boxes the pictures on that page (the whole page when it is an image).
"""
import argparse, json, os, re, shutil, subprocess, sys, tempfile

import pymupdf

# Distinct, colour-blind-friendly chapter colours (cycled after 12).
PALETTE = [(0.90, 0.38, 0.0), (0.0, 0.45, 0.70), (0.0, 0.62, 0.45), (0.80, 0.47, 0.65), (0.84, 0.10, 0.11),
           (0.34, 0.71, 0.91), (0.60, 0.40, 0.0), (0.42, 0.24, 0.60), (0.20, 0.63, 0.17), (0.89, 0.10, 0.55),
           (0.12, 0.47, 0.71), (0.55, 0.55, 0.0)]
IMG_EXT = {'.png', '.jpg', '.jpeg', '.gif', '.bmp', '.tif', '.tiff', '.webp'}
TXT_EXT = {'.txt', '.md'}
OFFICE_EXT = {'.doc', '.docx', '.odt', '.rtf', '.ppt', '.pptx', '.odp', '.xls', '.xlsx', '.ods'}
IMG = re.compile(r'^\[IMG:\s*(.+?)\s*\]$', re.I)
WR = re.compile(r'\{\{([^{}|]+)\|([^{}]+)\}\}')  # {{written|spoken}}
TIME = re.compile(r'(\d+):(\d{2}):(\d{2})\.(\d{3})\s*-->')


def safe(name):  # same as render.py
    return ' '.join(re.sub(r'[^\w\- ]', '', name).split())


def color(ch):
    return PALETTE[(ch - 1) % len(PALETTE)]


def script_chapters(path='script.txt'):
    """[(title, [first words of each paragraph])], parsed like render.py."""
    out, cur = [], None
    for block in open(path, encoding='utf-8').read().replace('\r\n', '\n').split('\n\n'):
        block = block.strip()
        if not block:
            continue
        if block.startswith('## '):
            lines = block.split('\n', 1)
            cur = (lines[0][3:].strip(), [])
            out.append(cur)
            block = lines[1].strip() if len(lines) > 1 else ''
        block = '\n'.join(l for l in block.split('\n') if not IMG.match(l.strip())).strip()
        if not block:
            continue
        if cur is None:
            cur = ('', [])
            out.append(cur)
        text = WR.sub(r'\1', re.sub(r'^V[123]:\s*', '', block))
        cur[1].append(' '.join(text.split()))
    return out


def chapter_starts(vtt):
    if not os.path.exists(vtt):
        return []
    return [int(h) * 3600 + int(m) * 60 + int(s) for h, m, s, _ in TIME.findall(open(vtt, encoding='utf-8-sig').read())]


def clock(t):
    return f'{t // 3600}:{t % 3600 // 60:02d}:{t % 60:02d}' if t >= 3600 else f'{t // 60}:{t % 60:02d}'


def font_file():
    for p in ('C:/Windows/Fonts/arial.ttf', '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf', '/Library/Fonts/Arial.ttf'):
        if os.path.exists(p):
            return p
    return None


def to_pdf(path, tmp):
    """One source file -> a PDF document (or None, with the reason)."""
    ext = os.path.splitext(path)[1].lower()
    if ext == '.pdf':
        return pymupdf.open(path), None
    if ext in IMG_EXT:
        img = pymupdf.open(path)
        doc = pymupdf.open('pdf', img.convert_to_pdf())
        return doc, None
    if ext in ('.html', '.htm'):
        raw = open(path, encoding='utf-8', errors='replace').read()
        raw = re.sub(r'(?is)<(script|style|svg)[\s>].*?</(script|style|svg)\s*>', '', raw)
        raw = re.sub(r'(?is)<(img|link|meta)[\s/>][^>]*>', '', raw)
        story = pymupdf.Story(html=raw, user_css='body{font-family:sans-serif;font-size:10.5pt;line-height:1.35}')
        out = os.path.join(tmp, os.path.basename(path) + '.pdf')
        writer = pymupdf.DocumentWriter(out)
        rect = pymupdf.paper_rect('a4')
        more = True
        while more:
            dev = writer.begin_page(rect)
            more, _ = story.place(rect + (50, 50, -50, -50))
            story.draw(dev)
            writer.end_page()
        writer.close()
        return pymupdf.open('pdf', open(out, 'rb').read()), None
    if ext in TXT_EXT:
        doc = pymupdf.open()
        text = open(path, encoding='utf-8', errors='replace').read()
        story = pymupdf.Story(html='<pre style="font-family: sans-serif; font-size: 11pt; white-space: pre-wrap">'
                              + text.replace('&', '&amp;').replace('<', '&lt;') + '</pre>')
        out = os.path.join(tmp, os.path.basename(path) + '.pdf')
        writer = pymupdf.DocumentWriter(out)
        rect = pymupdf.paper_rect('a4')
        more = True
        while more:
            dev = writer.begin_page(rect)
            more, _ = story.place(rect + (50, 50, -50, -50))
            story.draw(dev)
            writer.end_page()
        writer.close()
        return pymupdf.open('pdf', open(out, 'rb').read()), None
    if ext in OFFICE_EXT:
        office = shutil.which('soffice') or next((p for p in (r'C:\Program Files\LibreOffice\program\soffice.exe',
                                                              r'C:\Program Files (x86)\LibreOffice\program\soffice.exe') if os.path.exists(p)), None)
        if not office:
            return None, 'LibreOffice is not installed (winget install -e --id TheDocumentFoundation.LibreOffice), so it could not be converted'
        subprocess.run([office, '--headless', '--convert-to', 'pdf', '--outdir', tmp, path], check=False,
                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=300)
        out = os.path.join(tmp, os.path.splitext(os.path.basename(path))[0] + '.pdf')
        if os.path.exists(out):
            return pymupdf.open('pdf', open(out, 'rb').read()), None
        return None, 'LibreOffice could not convert it'
    return None, 'this file type is not shown in the combined PDF'


# search with ligatures expanded ("fi" -> f, i) and words hyphenated across lines joined
FLAGS = pymupdf.TEXT_DEHYPHENATE | pymupdf.TEXT_PRESERVE_WHITESPACE | pymupdf.TEXT_MEDIABOX_CLIP


def find_quote(page, quote):
    """Quads of `quote` on the page: the whole quote, else its pieces (line breaks, hyphenation)."""
    q = ' '.join(quote.split())
    hits = page.search_for(q, quads=True, flags=FLAGS)
    if hits:
        return hits
    words = q.split()
    if len(words) < 4:
        return []
    found, total = [], 0
    for i in range(0, len(words), 5):  # pieces of 5 words; most fit on one line
        piece = ' '.join(words[i:i + 5])
        if len(piece) < 12 and i:
            continue
        total += 1
        h = page.search_for(piece, quads=True, flags=FLAGS)
        if h:
            found += h[:1]
    return found if total and len(found) * 2 >= total else []


def main():
    sys.stdout.reconfigure(errors='replace')
    ap = argparse.ArgumentParser()
    ap.add_argument('--dest', help='library folder (default: "library" in config.json)')
    a = ap.parse_args()
    cfg = json.load(open('config.json', encoding='utf-8'))
    title = cfg['title']
    dest = os.path.expanduser(a.dest or cfg.get('library', 'out'))
    src_dir = 'source'
    if not os.path.isdir(src_dir) or not os.listdir(src_dir):
        sys.exit('no source/ folder with the source files: nothing to do')
    sources = sorted(f for f in os.listdir(src_dir) if os.path.isfile(os.path.join(src_dir, f)) and not f.startswith('.'))
    out_dir = os.path.join(dest, f'Source - {safe(title)}')
    os.makedirs(out_dir, exist_ok=True)
    for f in sources:  # the originals, as the user gave them
        shutil.copy2(os.path.join(src_dir, f), os.path.join(out_dir, f))

    chapters = script_chapters()
    starts = chapter_starts(os.path.join(dest, f'{safe(title)}.chapters.vtt'))
    marks = json.load(open('source_map.json', encoding='utf-8'))['marks'] if os.path.exists('source_map.json') else []

    fontfile = font_file()
    face = 'body' if fontfile else 'helv'
    def text(page, xy, s, size=10, col=(0, 0, 0)):
        page.insert_text(xy, s, fontsize=size, fontname=face, fontfile=fontfile, color=col)

    book = pymupdf.open()
    start_page = {}  # source file -> first page index in the book
    skipped = []
    with tempfile.TemporaryDirectory() as tmp:
        for f in sources:
            doc, why = to_pdf(os.path.join(src_dir, f), tmp)
            if doc is None:
                skipped.append((f, why))
                continue
            start_page[f] = len(book)
            book.insert_pdf(doc)

    # ---- marks
    missing = []
    uses = {}  # chapter -> [(source, page index in book)]
    labels = {}  # page index -> label rects already drawn
    for m in marks:
        ch, para, src = int(m['chapter']), int(m.get('para', 0)), m['source']
        kind = m.get('kind', 'used')
        col = color(ch)
        label = f'C{ch} ¶{para}' if para else f'C{ch}'
        ch_title = chapters[ch - 1][0] if 0 < ch <= len(chapters) else ''
        para_text = chapters[ch - 1][1][para - 1] if 0 < ch <= len(chapters) and 0 < para <= len(chapters[ch - 1][1]) else ''
        info = f'Chapter {ch}: {ch_title}' + (f'\nParagraph {para}: {para_text[:220]}…' if para_text else '')
        if src not in start_page:
            missing.append((m, 'source file not in the combined PDF'))
            continue
        first = start_page[src]
        last = min((start_page[s] for s in start_page if start_page[s] > first), default=len(book)) - 1
        pages = [first + int(m['page']) - 1] if m.get('page') else range(first, last + 1)
        placed = None
        for pi in pages:
            if not first <= pi <= last:
                continue
            page = book[pi]
            if kind == 'figure':
                rects = [r for img in page.get_images(full=True) for r in page.get_image_rects(img[0])]
                rects = rects or [page.rect + (6, 6, -6, -6)]
                for r in rects:
                    annot = page.add_rect_annot(r)
                    annot.set_colors(stroke=col)
                    annot.set_border(width=2.5)
                    annot.set_info(content=info + (f"\n{m['note']}" if m.get('note') else ''), title='Kokoromake')
                    annot.update()
                placed = (pi, rects[0])
                break
            quads = find_quote(page, m.get('quote', ''))
            if not quads:
                continue
            annot = page.add_underline_annot(quads) if kind == 'key' else page.add_highlight_annot(quads)
            annot.set_colors(stroke=col)
            annot.set_info(content=info, title='Kokoromake')
            annot.update(opacity=0.9 if kind == 'key' else 0.35)
            placed = (pi, quads[0].rect)
            break
        if not placed:
            missing.append((m, 'quote not found' if kind != 'figure' else 'page not found'))
            continue
        pi, r = placed
        page = book[pi]
        # label in the page margin (left if there is room, else right), level with the mark,
        # moved down while it would overlap another label
        w, h = 27, 10
        x = 1 if r.x0 >= w + 2 else page.rect.width - w - 1
        box = pymupdf.Rect(x, r.y0, x + w, r.y0 + h)
        taken = labels.setdefault(pi, [])
        while any(box.intersects(t) for t in taken):
            box += (0, h + 1, 0, h + 1)
        taken.append(box)
        page.draw_rect(box, color=col, fill=col, width=0)
        text(page, (box.x0 + 2, box.y1 - 2.3), label, 6.5, (1, 1, 1))
        uses.setdefault(ch, []).append((src, pi))

    # ---- front pages: legend + index (inserted before the sources)
    front = pymupdf.open()
    pg = front.new_page(width=595, height=842)
    y = 60
    text(pg, (50, y), title, 18); y += 22
    text(pg, (50, y), 'Source material, marked where the script uses it', 11, (0.35, 0.35, 0.35)); y += 28
    for kind_txt, how in (('highlight', 'used: the script tells this part'), ('underline', 'key point: stated in the script (definitions, names, dates)'),
                          ('box', 'figure: shown in the video')):
        sw = pymupdf.Rect(50, y - 9, 80, y + 2)
        if kind_txt == 'highlight':
            pg.draw_rect(sw, color=None, fill=(1, 0.85, 0.3), fill_opacity=0.6)
        elif kind_txt == 'underline':
            pg.draw_line((50, y + 2), (80, y + 2), color=(0.2, 0.2, 0.2), width=1.5)
        else:
            pg.draw_rect(sw, color=(0.2, 0.2, 0.2), width=1.5)
        text(pg, (90, y), f'{kind_txt}: {how}', 10); y += 18
    text(pg, (50, y + 4), 'Colour = chapter; the label (C3 ¶2) = chapter and paragraph of the script.', 10, (0.35, 0.35, 0.35)); y += 34
    text(pg, (50, y), 'Chapters', 13); y += 20
    links = []
    for i, (ch_title, _) in enumerate(chapters, 1):
        if y > 790:
            pg = front.new_page(width=595, height=842); y = 60
        pg.draw_rect(pymupdf.Rect(50, y - 9, 62, y + 2), color=None, fill=color(i))
        t = f'{i}. {ch_title}' + (f'  ({clock(starts[i - 1])})' if i - 1 < len(starts) else '')
        text(pg, (70, y), t[:90], 10)
        refs = sorted({(s, p) for s, p in uses.get(i, [])}, key=lambda x: x[1])
        y += 14
        line = '   ' + ('  ·  '.join(f'{s} p.{p - start_page[s] + 1}' for s, p in refs) if refs else 'no marks')
        text(pg, (70, y), line[:110], 8.5, (0.35, 0.35, 0.35))
        for s, p in refs[:1]:
            links.append((front.page_count - 1, pymupdf.Rect(50, y - 24, 545, y + 3), p))
        y += 18
    if skipped or missing:
        y += 10
        if y > 760:
            pg = front.new_page(width=595, height=842); y = 60
        text(pg, (50, y), 'Not in this PDF / not found', 13, (0.7, 0.1, 0.1)); y += 18
        lines = [f'{f}: {why}. It is in the Source folder.' for f, why in skipped]
        lines += [f"C{m['chapter']} ¶{m.get('para', '')} · {m['source']}: {why}: “{(m.get('quote') or m.get('note') or '')[:90]}”" for m, why in missing]
        for line in lines:
            while line:
                if y > 800:
                    pg = front.new_page(width=595, height=842); y = 60
                cut = line if len(line) <= 105 else line[:line.rfind(' ', 0, 105)]
                text(pg, (50, y), cut, 8.5); y += 12
                line = line[len(cut):].strip()
                if line:
                    line = '    ' + line
            y += 2
    n_front = front.page_count
    book.insert_pdf(front, start_at=0)
    for fp, rect, target in links:
        book[fp].insert_link({'kind': pymupdf.LINK_GOTO, 'from': rect, 'page': target + n_front})
    toc = [[1, 'Chapters and legend', 1]] + [[1, f, start_page[f] + n_front + 1] for f in sources if f in start_page]
    book.set_toc(toc)
    book.set_metadata({'title': f'{title} - Source (marked)', 'author': 'Kokoromake'})
    out = os.path.join(out_dir, f'{safe(title)} - Source (marked).pdf')
    book.save(out, garbage=3, deflate=True)
    print(f'source -> {out_dir}  ({len(sources)} files; {len(marks) - len(missing)}/{len(marks)} marks placed'
          + (f'; not in the PDF: {", ".join(f for f, _ in skipped)}' if skipped else '') + ')')
    for m, why in missing:
        print(f"  not placed: C{m['chapter']} ¶{m.get('para', '')} {m['source']}: {why}: {(m.get('quote') or '')[:60]}")


if __name__ == '__main__':
    main()
```

## 10. Study zip and the Remote repo

The finished pack goes to the user's private GitHub repo **House-of-Piety/Remote**, so Chapter Player lists it under Online packs (each file opens on its own; a corrected file later updates alone). The repo keeps every pack both ways: `<name>.zip` and the folder `<name>/` with the same files, kept in step by the repo's own `push-packs.py`. Do this at the end of every job unless the user says not to; with "One file per chapter" the zip holds all the chapter files.

Run this from the job folder (Python standard library + git; the user's GitHub account must be able to push to the repo):

```python
import json, os, pathlib, re, shutil, subprocess, sys, zipfile
sys.stdout.reconfigure(errors='replace')
cfg = json.load(open('config.json', encoding='utf-8'))
name = ' '.join(re.sub(r'[^\w\- ]', '', cfg['title']).split())          # same as safe() in render.py
lib = pathlib.Path(os.path.expanduser(cfg.get('library', 'out')))

# 1. the study zip: every file of the pack (media, .vtt, PDFs, practice pages, quiz) + the Source folder
keep = ('.mp4', '.m4b', '.vtt', '.pdf', '.html', '.json')
files = sorted(f for f in lib.iterdir() if f.is_file() and f.name.startswith(name) and f.name.lower().endswith(keep))
src = lib / f'Source - {name}'
zpath = lib / f'{name}.zip'
with zipfile.ZipFile(zpath, 'w', zipfile.ZIP_STORED) as z:              # STORED: the app plays straight out of it
    for f in files:
        z.write(f, f.name)                                                # flat: no folder for the pack itself
    if src.is_dir():
        for f in sorted(src.rglob('*')):
            if f.is_file():
                z.write(f, f'{src.name}/{f.relative_to(src).as_posix()}')
assert zipfile.ZipFile(zpath).testzip() is None
print('zip:', zpath, [f.name for f in files], '+ Source' if src.is_dir() else '')

# 2. upload: copy the zip into the local clone of the Remote repo and run its push-packs.py
remote = pathlib.Path.home() / 'Desktop' / 'Remote'
if not (remote / 'push-packs.py').exists():
    subprocess.run(['git', 'clone', 'https://github.com/House-of-Piety/Remote.git', str(remote)], check=True)
subprocess.run(['git', 'pull', '--ff-only'], cwd=remote, check=False)
# group folder: an existing one whose name starts the title ("Historia" for "Historia del Diseño - Tema 4"),
# else the part of the title before the first " - "
groups = [d.name for d in remote.iterdir() if d.is_dir() and not d.name.startswith('.') and d.name != 'zips-done'
          and name.lower().startswith(d.name.lower()) and not (remote / d.name / f'{d.name}.zip').exists()]
group = max(groups, key=len) if groups else name.split(' - ')[0]
(remote / group).mkdir(exist_ok=True)
shutil.copy2(zpath, remote / group / zpath.name)
r = subprocess.run([sys.executable, 'push-packs.py'], cwd=remote, capture_output=True, text=True, encoding='utf-8', errors='replace')
print(r.stdout, r.stderr)
```

- push-packs.py unpacks the zip into `<group>/<name>/` (Source subfolder included), keeps the zip next to it, splits anything over 90 MiB into `.001` parts, commits and pushes. Running it again with an updated zip updates only what changed.
- If the clone or the push fails (no GitHub access on this machine), say so and give the user the zip's path: they copy it into their `Remote` folder (any subfolder) and double-click `push-packs.cmd`.
- Tell the user the group folder and that the pack is under Online packs in Chapter Player (Refresh).
