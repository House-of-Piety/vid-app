# Active context — 2027-01-01

Work now happens on User's new PC. The focus is the Materials final exam. Its clone has no `node_modules` (installs wait until User can watch), so app changes are tested on a GitHub runner; see CLAUDE.md «Testing without node_modules».

## What's live

- **2027-01-01 — player and online packs** (User's five requests):
  - Touch screens: big −10 s / pause / +10 s buttons over the picture, shown with the controls.
  - The speed and test menus close when the video (or anything outside them) is pressed; that press does nothing else.
  - Questions during playback are **off by default**; Ajustes → «Preguntas durante la reproducción» turns them on for every file, the player's test button for one.
  - En línea: same sort menu as Guardado en la app; «Guardados» shows only the packs already in the app.
- **2026-12-31 — «Reproducir todo»** (`ca9a7eb`) and checkpoint questions limited to the marked ones (`7f7a959`).
- **Remote, `Materiales/` (2026-12-31, head `1c2ba33`)**: «Materiales 1 - Los materiales» (14 videos, 1 h 25 min) and «Materiales 2 - Los cálculos» (8 videos, 48 min), 1,178 questions. Published files checked (hashes, zips, quizzes, sound level, frames). User has both on the iPhone.
- **Live now: `81f0de2` (2026-12-16)** — deploy run succeeded, checked in the live bundle: «Práctica» label in the document viewer (was "Practice") and `loading="lazy"` removed from HTML pages when they open. `3c27439`, also live, brought the items below.
  - **Quiz pictures**: items may carry `image` (key of the file's top-level `images` table of `data:image/…;base64` URIs, or a data URI itself) + `imageAlt`; shown above the question in Study and during playback, tap to enlarge (`QuizCard.tsx` `QuizImage`, `parse.ts` `IMAGE_URI`). Format in [docs/QUIZ.md](docs/QUIZ.md).
  - **Chapter title hidden when it names the answer** (`chapterGivesAway`): shows «Capítulo N» instead (Study and playback overlay).
  - **«Guardar» on each file of an online pack** (`OnlinePacks.tsx` `keepOne`): a video is kept with its chapters, subtitles, quiz and PDF; a document alone; a test is cached for Study. Per-file queue/cancel buttons. Pack button reads «Guardar lo que falta» once part of it is kept.
  - **Updates**: «Actualizar (n)» now counts only files kept (or tests opened) that changed, plus new chapters/subtitles/quiz/PDF of a kept video; files never kept are no longer "updates". `update()` records versions only of the files it fetched. Quiz progress survives an update (same quiz id).
  - Earlier this session (2026-12-15): cancel a running pack download («Cancelar», AbortController in `lib/jobs.ts`); «Añadir zip» in Guardado en la app; fix: «Ver esta parte» opened the pack's PDF instead of its video (`mediaForQuiz` in Home.tsx).
- **Remote packs (2026-12-15/16)**: «Cultura y Práctica del Proyecto - Lecturas S1-S5»; «Historia del Diseño - Movimientos - Temas 0-7 / 0-3 / 4-7» (videos 82:49 / 49:35 / 33:12; 26 / 16 / 10 chapters). On 2026-12-16 their quizzes got picture questions (420 / 237 / 183 items, 210 / 111 / 99 with a photo) and their guide PDF and read-along PDF were remade in the editorial style of User's example PDFs (catalogue and «guion con fotos»). Then the HTML guides were fixed for the iPhone (see Not verified). Remote head `b05ccbb`.

- **2026-12-11 (newest)** — «Varias correctas» question type; Study lets you choose question types, how many of each and their order (also in Ajustes). quizmake now writes far more items; existing packs need their quizzes remade to get them.
- **2026-12-11 (latest)** — Shorts skip each video's title page by default; Ajustes lets you untick chapters per pack and make each short a whole chapter.
- **2026-12-11 (later)** — Ajustes tab (fifth tab): choose which kept packs go into Shorts and their priority, shorts per round, quiz card frequency; checkpoint questions asked 20 s later by default and at the end of the sentence (configurable). Pushed to main (deploys).
- **Live now: `a62c0c4` (2026-12-11)** — the app is in Castellano, with the bottom tab bar (Inicio · Shorts · Buscar · En este dispositivo) and the Shorts feed. Deploy run finished successfully; the live page serves `lang="es"`.
- https://house-of-piety.github.io/vid-app/ — deployed from `House-of-Piety/vid-app` (commit `11103b2` or later — every push deploys). Loads, registers the service worker and precaches the app; the second load is served by the service worker.
- `House-of-Piety/Video-control` (private) holds the same code plus the handover docs. vid-app was redeployed at `b5b7dcf` (centred captions, speed panel on phones, pinch zoom). Quiz phases 1, 2, 4 deployed to vid-app at `ff0ee39` (2026-12-03). Study zips deployed at `6f24348`; background play for video (PiP + audio hand-off) deployed at `809f516` for User's iPhone test. From 2026-12-03 every `git push` also deploys (origin has a second push URL for vid-app; see CLAUDE.md).

## Done and verified (desktop Chrome / browser pane, 2026-11-23 – 12-03)

- Chapter parsers (sidecar VTT, Nero chpl, QuickTime chapter track, ID3 CHAP) — 53 unit tests pass locally and in GitHub Actions.
- Player: chapters panel, keyboard chapter jumps, captions line, video playback.
- Resume across a full reload ("Resumed at 0:47 — …" toast), Continue list with "Pick the file again to resume".
- Keep in app via OPFS, reopened after reload without the original file.
- Offline cold start (local preview with the server stopped).
- VR desktop preview: test pattern with lens pre-distortion, live fine-tune HUD, video and audio cover on the virtual screen, HUD chapter jump, exit back to the player.
- Audit of vid-app for personal information: none found (files, full history, media tags, PNG metadata, live HTML).

- Captions: only one text track shows (sidecar preferred, else embedded), checked in Chrome with a simulated embedded track.
- Captions drawn by the app, centred on the picture; speed popover fits on phones; pinch zoom/pan on video (2026-11-24, deployed).
- Quiz phases 1, 2, 4 (2026-12-03): `.quiz.json` sidecar + IndexedDB cache, Study screen (random / due / all / mistakes, Leitner), questions during playback. `npm test`: 83 tests pass after the zip work (2026-12-03).
- VR remote: simulated gamepad in Chrome — buttons, stick, chapter jumps, play/pause, HUD navigation to Exit VR. Default phone = iPhone 13 Pro on a fresh install.

- Online packs (2026-12-04): live test lists the private Remote repo and downloads Sample.zip byte-exact and joins parts (node, gh token). In desktop Chrome: real API call with a made-up token shows the "token not accepted" message (CORS fine); with GitHub's answers simulated, a 2-part pack downloaded, joined in OPFS, kept with chapters + captions, played; temp file removed.

- Read along (2026-12-08): `<name>.pdf` beside the player (book button / T). Checked in desktop Chrome at PC, phone-portrait and phone-landscape sizes: renders the Kokoromake test PDF (accents, photo), free scroll stays put during playback and seeks, "Current chapter" lands on the heading, divider drag + zoom remembered. Kokoromake skill updated in `skills/kokoromake/` (make_pdf.py tested on a sample job, one-file and per-chapter modes); not yet uploaded to claude.ai, not yet run on the ProDesk with a real render.

- Packs (2026-12-08): Opened / Online / Kept in app as one folder per pack with files labelled by type, delete pack, PDF and practice page on their own, `- Guion.pdf` matched for read along. Remote repo converted to folder packs (push-packs.py unpacks zips; pushed `3f65e23`); online: open one file, keep, Update only changed files. Checked in desktop Chrome (real v2 zip; online with simulated GitHub answers) and by the live node test; not yet on an iPhone.

- PDF zoom / bookmarks / annotations (2026-12-10, commit `affb678`): pinch or Ctrl + wheel zoom 40–600 % around the fingers, page bookmarks + list, highlight / underline snapping to text lines, notes; stored in IndexedDB per PDF (name + size). Checked in desktop Chrome (mouse drag, synthetic Ctrl+wheel and two-finger touch events, the point under the fingers stays within 2 px on pages 1 and 7, phone size). `npm test`: 104 pass. Deployed by the devend push.

- Study packs (2026-12-10): Historia del Diseño Temas 0, 1, 2, 3, 6, 7 made with the study skill (1:1 text, every slide and text-PDF photo shown, captions of works narrated, quizzes 39–56 items) and pushed to the Remote repo under `Historia/`. Old Tema 4 pack removed from Remote (v2 stays); Sample kept (the live test uses it).

- Storage clean-up (2026-12-10, `86b9ecf`, `714ef42`): User's iPhone showed 25 GB → 69 GB used with ~1.4 GB kept; **Limpiar** removed ~60 GB of leftovers from interrupted Keeps / downloads. Afterwards 6.0 GB used vs 1.4 GB kept with nothing left to clean (space the page can't see).
- Durations on media rows and Video / Audio totals per pack (2026-12-10, `714ef42`); checked in desktop Chrome.
- Remote: Tema 5 renamed to "Historia del Diseño - Tema 5 - Bauhaus" (Remote `2d0f896`). User then kept all Temas 0–7 on the iPhone.
- Tabs + Shorts (2026-12-11, `b2dfeda`) and the Castellano translation (`a62c0c4`): checked in desktop Chrome at 375×812 with two real packs (Tema 0, Tema 5): clips play with captions, quiz card after 4 clips, wrong answer offers the explaining part, end card + "Otra ronda", "Ver desde aquí" opens the player at that moment and Back returns to the same card, filters, sort by time spent, search. `npm test`: 111 pass.

## Not verified (to check)

- On a real iPhone: the centre buttons, menus closing on a tap, and the sort by date in En línea with User's real token (the commits request uses the same read permission; tested with simulated GitHub answers).
- «Reproducir todo» with the screen locked on a real iPhone, and from an online pack that isn't saved.
- The voices of the 21 new Materiales videos: nobody has listened to them for mispronounced terms.
- HTML guides of the movement packs on the iPhone (User's screenshots, 2026-12-16: an opened author showed blank space, no photo and no text, while the movement's own picture did show). Likely cause: the author was a `<details>` inside another `<details>`, which iPhone Safari leaves unpainted. Authors are now a button + `div` (`make_html.py`), works in desktop Chrome; User hasn't confirmed on the iPhone. Lazy loading was the first guess and was wrong (the movement pictures were lazy too).
- Shorts on a real iPhone: does the first clip need "Toca para reproducir", do the following clips then start by themselves (one shared `<video>`), scroll-snap feel, captions size.
- The new tab bar and Home layout on the iPhone (safe area at the bottom, sort menu wrapping).
- Whether the 4.6 GB that Limpiar can't see drops after fully closing and reopening the app on the iPhone.

- PDF zoom / bookmarks / annotations on a real iPhone (real pinch, one-finger drawing with a tool on, note editor keyboard) and inside the player's read-along panel at phone sizes.
- The new Historia packs opened from Online packs in the app (only the pushes were checked).

- Everything on a real iPhone: install to home screen, airplane-mode cold start, Files picker with .vtt, background audio, lock-screen chapter buttons, AirPods, OPFS backend actually chosen, motion permission + head tracking, wake lock in standalone, VR frame rate (target 60 fps on iPhone 13 Pro), camera QR scan. Checklist: [docs/IPHONE_TEST.md](docs/IPHONE_TEST.md).
- Live site with the network actually off (only the local preview was tested offline).
- "Open folder" on Edge with a real folder (the persisted-handle reopen flow wasn't clicked through).
- A real VR Box remote (only a simulated gamepad was used); real embedded-subtitle MP4 on iPhone.
- iPhone (User, 2026-12-04): sound keeps playing when leaving from fullscreen; PiP doesn't work in the Home Screen app (Apple limit, now explained in the app). Still to check: leaving from inline playback (not fullscreen), and PiP in a Safari tab.
- Background play of video on a real iPhone (only simulated in desktop Chrome) and the PiP button (the browser pane has no PiP).
- Online packs with User's real token (needs User to make it) and on iPhone (Safari < 26 joins in memory).
- Study .zip on iPhone/Android (only desktop Chrome checked: zip opened, played with chapters + captions, Keep in app from the zip, Save-as-zip contents).
- Quiz on a real iPhone (file picking with `.quiz.json`, overlay, Keep in app with a quiz).
- Lens correctness through real Cardboard lenses (only the maths is tested).

## Known limits

- Files longer than 12.5 min: the 98 % rule marks them finished before the "last 15 s" rule (by design of the two rules).
- SBS 3D assumes half-width side-by-side.
- In Safari with browser bars (not installed), the VR lens placement is approximate; it's exact in standalone mode.
- GitHub Actions warns that `actions/*@v4/v5` run on Node 20 (deprecated, forced to Node 24). Harmless for now.
- `npm audit`: moderate issues in a build-time dependency of vite-plugin-pwa (not shipped).

## AI study tutor

Its own local project since 2026-12-24 (no GitHub copy), kept apart from this repo; its plan and docs live there. Nothing of it is part of Chapter Player.

## iOS app for better picture in picture (idea, 2027-01-01)

User: "I want to explore the possibilities of turning this into an iOS app so I can run Picture in Picture better." Researched only; nothing built or decided.

- Why: PiP is refused in Home Screen web apps. WebKit bug 303885 is still open (status NEW, last seen failing on iOS 26.6). It works in a Safari tab.
- **Web app in a native shell** (WKWebView, e.g. Capacitor): keeps nearly all the code. PiP works when started by a tap, and goes on outside the app; Apple's engineer says there is no documented way to start it automatically for a video inside WKWebView (<https://developer.apple.com/forums/thread/849984>). One developer reports that leaving from fullscreen does start it (<https://developer.apple.com/forums/thread/819235>, seen only in search results).
- **Shell + native player** (AVPictureInPictureController, `canStartPictureInPictureAutomaticallyFromInline`): PiP can start by itself when leaving the app. Needs a native player screen, kept files moved from OPFS to native storage, and a bridge for chapters, questions, resume and play all. To check on a device: subtitles inside the PiP window (the app's own line is drawn outside the video; the MP4s carry an embedded track).
- **Full native rewrite**: most work, no extra PiP gain over the option above.
- Installing on the iPhone: paid Apple Developer Program (about 99 USD / year; price not checked on Apple's site) + TestFlight, where each build lasts 90 days; or a free account, where the app stops after 7 days until reinstalled and which needs a re-signing tool on the PC (against User's safety rule). No Mac needed: GitHub has macOS runners (they use up a private repo's free minutes faster).
- An app has its own storage: packs must be saved again, and progress doesn't come across unless an export / import is built first.
- Later on 2027-01-01 User confirmed PiP works in a Safari tab, and that they already have Sideloadly and a free Apple ID for the Cardboard app. So the free-account route needs nothing new on the PC: an unsigned IPA built by GitHub Actions (as in the Cardboard repo's `ios.yml`) and installed with Sideloadly. Limits: 7 days per signing (Sideloadly can renew by itself near the iPhone), 3 sideloaded apps, Cardboard being one. Not confirmed: kept packs surviving every renewal.
- Safari tab meanwhile: its storage is separate from the Home Screen app's (packs, progress and token again), and Safari may delete a site's data after 7 days of Safari use without a tap on the site (<https://webkit.org/tracking-prevention/>); Home Screen apps are exempt.
- Suggested order: the shell first, then the native player. Decided (User, 2027-01-01): "I'll stick with safari for now and the app for now". Nothing to build until User brings it up again.

## Half-done

- Quiz: phase 3 (calculation items + number pad; `calc` items are skipped with a warning for now) — User: can wait. Phase 6 (VR answering) skipped. Also not built: `pendingQuizItem` on resume, Home due-count badge. See [docs/QUIZ.md](docs/QUIZ.md).

## Next steps, in order

0. User: reload the app on the iPhone («Recargar»), try the changes of 2027-01-01 and report what feels wrong. They are live at `3ee63b4`.
0. iOS app: User to try PiP in a Safari tab, then decide (see «iOS app» above).
0. User: exam date and hours per day, to plan an order for the 22 Materiales videos and the practice exams.
0. New PC: finish the README setup steps (pre-push hook, e-mail, second push URL); until then push to both repos by URL.
0. User (2026-12-16): close and reopen the app on the iPhone, Online → Actualizar, then «Actualizar (n)» on each kept movement pack; try the picture questions, per-file «Guardar», and the new PDFs. Report what feels wrong.
0. User: reload the app on the iPhone (update banner → «Recargar»), try Shorts, the new Home (sub-tabs, filters, sort) and the PDF tools, and report what feels wrong.
0. User will ask about an **exam simulator** next (mentioned 2026-12-11; nothing designed yet). Write it in Castellano from the start.
0. **Exam archive** (new system, User 2026-12-15): an archive of HTML exam pages that User will keep adding for future exams. Each exam is its own HTML file; the app lists them in one place to open and practise. Nothing designed yet; Castellano from the start.
   - **First on the list: a materials exam.** Lists of photos of products, and for each one User has to describe it (material, etc.). Format and checking still to be defined with User.
   - Next move (User, 2026-12-16): undecided between building the photo practice in Chapter Player now (testable with the Historia photos) and waiting for the exam photos. Proposed design: one photo per screen + free-text answer, optional self-check list (how the part works / carries loads, why its shape, joints and moving parts, how it is made, material), answers saved in IndexedDB with date, several attempts per photo, «Exportar respuestas». Photos extracted from the class material by script (like `qimg.py`), not looked at one by one.
   - Clarified 2026-12-16: the point is **practising describing a product well**, mainly the **physics of the part** (how it works, carries loads, why its shape); the material User looks up. User writes a free-text answer per photo and **the answers must be saved** (on the device, several attempts per photo, exportable). No AI answers needed to start; a local Qwen model was discussed only as an optional helper (this PC: i5-8500, 15 GB RAM, Quadro P620 2 GB, so CPU-only, slow; nothing installed).

1. User makes a fine-grained token (House-of-Piety/Remote, Contents: Read-only; steps in the Remote README) and connects it in the app on PC and iPhone.
1. User runs [docs/IPHONE_TEST.md](docs/IPHONE_TEST.md) on the iPhone and reports what fails.
2. User tests on the iPhone: study .zip, and leaving the app during a video (sound continues, PiP).
3. Fix whatever the iPhone test finds; `git push` (deploys automatically).
4. Quiz phase 3 (calculations) when User wants it.
5. Optional: bump GitHub Actions to Node-24 versions when available.

## Open questions for User

- Exam simulator: what it should do (waiting for User's description).
- Exam archive: where the HTML exams live (pack folder in Remote, a tab in the app?), and for the materials exam: what to describe per photo and whether answers are self-checked or compared to a model answer.
- Shorts phase B (not started): a `shorts.json` per pack made on the PC by Kokoromake (curated cut points, a title per short, the original images, timeline facts) for better clips and image / timeline cards. User chose "A first".

- Tema 2 narration corrects two facts in the professor's text (Second Amendment, not "5ª Enmienda"; Bell was Scottish-born, not English). Keep the corrections or match the text?

- Waiting on iPhone test results.
- Cloud library for zips in a private GitHub repo: parked ("Leave it for now", 2026-12-03); see HANDOVER Pending decisions.
- Quiz: remaining open questions in [docs/QUIZ.md](docs/QUIZ.md) section 8.
