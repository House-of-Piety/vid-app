# Chapter Player

The app's interface is in Castellano (Spain); see CLAUDE.md.

An offline-first web app (PWA) that plays local audio and video files with chapter marks, jumps to any chapter, and always resumes where you left off. Dark, dense, keyboard-friendly player UI, plus a VR mode for watching with an iPhone in a Cardboard-style viewer.

- Runs on **Windows** (Edge/Chrome, installed as an app) and **iPhone** (Safari → Share → Add to Home Screen).
- After the first visit it works with **no internet at all**. No backend, no accounts, no analytics.
- **Media never leaves the device.** Files are read locally; nothing is uploaded.

Live: <https://house-of-piety.github.io/vid-app/>

## Features

- Chapters from a sidecar `name.chapters.vtt`, MP4/M4B Nero `chpl`, the QuickTime chapter track, or MP3 ID3 `CHAP` frames (in that order).
- Resume: position, chapter, speed and volume saved every 5 s and on pause / seek / chapter change / app hide; reopening jumps back 3 s with a "Resumed at …" toast and a Start-over button. Continue list on the home screen.
- Pinch to zoom the video (like YouTube on a phone): zoom in up to 5×, drag to look around, pinch back to fit; snaps to "fill the screen". Ctrl + wheel on PC.
- Touch screens: big −10 s / pause / +10 s buttons over the video, double tap for ±10 s.
- **Reproducir todo**: a pack's separate videos one after another on one timeline, like chapters of one long video.
- Seek bar with chapter ticks and a time + chapter tooltip, chapters drawer (PC) / bottom sheet (iPhone), speed 0.5×–3× per file, captions.
- Lock screen / headphone controls (Media Session): play/pause, ±10/30 s, previous/next **chapter**.
- Library: "Open folder" on PC (remembered between launches), "Open file(s)" everywhere, drag and drop.
- Bottom tabs: **Inicio** (Guardado en la app / En línea, filter Todo · Vídeos · Audio · Documentos, sort by name, recently added or time spent in both; En línea can show only the packs already saved), **Shorts**, **Buscar** (kept and online packs, file names too), **En este dispositivo** (files opened from the phone or a folder).
- **Shorts**: 30–60 s clips cut from the captions of kept packs at sentence ends, mixed across packs, a quiz question every 4 clips, an end card after each round of 12 (no endless feed); "Ver desde aquí" opens the full video at that moment.
- Media rows show durations; packs show Video / Audio totals.
- "Keep in app": copy a file and its .vtt files into app storage so it reopens with one tap, even offline on iPhone.
- VR mode: stereo virtual screen with lens-distortion correction that uses the same viewer profile as the Google Cardboard app (scan the viewer's QR code), head tracking, in-VR controls (gaze, tap, or a VR Box / Bluetooth game-controller remote), test pattern and fine-tuning. The phone model defaults to iPhone 13 Pro.

## Supported formats

| | Windows (Chrome/Edge) | iPhone (Safari) |
|---|---|---|
| M4B, M4A, MP4, M4V, MP3, AAC, WAV | ✓ | ✓ |
| WebM, OGG/Opus | ✓ | ✗ |
| MKV | most files | ✗ |

When a file can't play, the app says so plainly (for example "iPhone can't play MKV files.").

## Kokoromake file conventions

Files with the same `<name>` belong together:

| File | What it is |
|---|---|
| `<name>.m4b` | AAC audio with embedded chapters (Nero `chpl` + QuickTime chapter track, written by ffmpeg) |
| `<name>.mp4` | H.264/AAC video with the same chapters |
| `<name>.chapters.vtt` | WebVTT chapter list, one cue per chapter, cue text = title (takes priority over embedded chapters) |
| `<name>.captions.vtt` | Timed captions of the narration (shown as a transcript line for audio, or captions on video) |
| `<name>.pdf` (or `<name> - Guion.pdf`) | The narrated text, shown beside the player with the book button ("Read along") or on its own; its bookmarks = chapter titles. Any PDF can be pinch-zoomed, bookmarked, highlighted, underlined and annotated (kept on the device) |
| `<name>.practica.html` (any `.html`) | A practice page, opened inside the app in a sandbox |

Select the media file and its `.vtt` / `.pdf` files together (or open the whole folder on PC).

## Run locally

Needs Node.js 22+.

```powershell
npm install
npm run dev        # http://localhost:5173/vid-app/
npm test           # unit tests (Vitest)
npm run build
npm run preview    # production build with the service worker: http://localhost:4173/vid-app/
```

Regenerate test fixtures (needs ffmpeg on PATH): `npm run fixtures`, `npm run fixtures:qr` and `npm run fixtures:zip` (Python). Regenerate the icons: `npm run icons`.

## Setting up a new PC

Needs Git, Node.js 22+ (LTS) and, for fixtures and study packs, ffmpeg and Python. Sign in to GitHub with the account that can push to House-of-Piety.

```powershell
git clone https://github.com/House-of-Piety/Video-control.git
cd Video-control
git config user.name "<GitHub login>"
git config user.email "<id>+<login>@users.noreply.github.com"
Copy-Item scripts/pre-push .git/hooks/pre-push
git remote add pages https://github.com/House-of-Piety/vid-app.git
git remote set-url --add --push origin https://github.com/House-of-Piety/Video-control.git
git remote set-url --add --push origin https://github.com/House-of-Piety/vid-app.git
npm install
npm test
```

- The e-mail must be the GitHub no-reply one (GitHub → Settings → Emails): vid-app is public. The hook refuses pushes with any other e-mail or with local user paths.
- After the two `set-url` lines, every `git push` of `main` **publishes the app**. Leave out the vid-app one to push without deploying.
- Study packs: also clone [House-of-Piety/Remote](https://github.com/House-of-Piety/Remote) (private, several GB). The pack generators are in a separate `tts-studio` folder with no GitHub copy: copy it from the old PC, with the Kokoro models (`~/kokoro`), and follow its `SETUP.md`.
- Not in Git: `tmp-media/` (local test media; optional).
- What the app keeps (packs, positions, quiz progress, PDF notes, settings, the GitHub token) lives in each browser and doesn't move with the repo. On the new PC open the live site, connect the repo again with a token and keep the packs again. The iPhone isn't affected.

## Repositories and deploy

The same `main` branch lives in two repositories:

| Remote | Repository | Role |
|---|---|---|
| `origin` | [House-of-Piety/Video-control](https://github.com/House-of-Piety/Video-control) (private) | Development and handover docs. The deploy workflow is skipped here. |
| `pages` | [House-of-Piety/vid-app](https://github.com/House-of-Piety/vid-app) (public) | Hosts the live site. |

On User's PC `origin` has a second push URL for vid-app, so `git push` publishes too (auto-deploy). In another clone, publish by pushing `main` to the `pages` remote:

```powershell
git push pages main
```

That runs [.github/workflows/deploy.yml](.github/workflows/deploy.yml) in vid-app: install → test → build → publish `dist/` to GitHub Pages. The workflow only runs when the repository is `House-of-Piety/vid-app`.

Pages setup (already done): vid-app is public, **Settings → Pages → Source** is **GitHub Actions**, and the org allows Pages creation. The Vite `base` is `/vid-app/` (see [vite.config.ts](vite.config.ts)); change it if the deploy repository is renamed.

## Study zips

A `.zip` with the media and its `.vtt` / `.quiz.json` files inside can be opened directly (Open file(s), drag-and-drop, or inside an opened folder); nothing is unpacked. «Guardar como zip» on a pack saves all of it as one `.zip`. Several packs can be tapped at once; they are saved one after another. Zips should be made without compression (the `study` skill does this) so videos play straight from the zip.

### Online packs (private GitHub repo)

Study zips can live in the private repo [House-of-Piety/Remote](https://github.com/House-of-Piety/Remote) (local clone: a `Remote` folder on User's PC desktop). Copy zips into that folder and run `push-packs.cmd`; zips over 90 MiB are pushed as `.zip.001`, `.002` … parts (GitHub refuses files over 100 MB). In the app: **Online packs → Connect a repo**, enter `House-of-Piety/Remote` and a fine-grained token with **Contents: Read-only** on that repo only (how to make one: the Remote repo's README). Each pack downloads straight into Kept in app. The app only reads the repo; it never uploads.

## Quizzes

A `<name>.quiz.json` next to the media adds flashcards and multiple-choice questions tied to chapters: a Study screen and, if turned on in Ajustes or the player, questions during playback (off by default). Design and status: [docs/QUIZ.md](docs/QUIZ.md). The files are made by the Claude skills in [skills/quizmake/](skills/quizmake/SKILL.md) and [skills/study/](skills/study/SKILL.md).

## Testing on iPhone

See [docs/IPHONE_TEST.md](docs/IPHONE_TEST.md).
