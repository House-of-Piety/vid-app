# Handover — Chapter Player

## Last session

2026-12-31 → 2027-01-01 — From User's new PC, for the Materials final. **Packs**: 22 videos in two packs («Materiales 1 - Los materiales», «Materiales 2 - Los cálculos»), published on Remote and checked. **App**: «Reproducir todo» (a pack's videos on one timeline), checkpoint questions only where the file marks them, and User's five requests of 2027-01-01: big −5 s / pause / +5 s buttons on touch screens, menus that close when the video is tapped, questions during playback off by default, sort in En línea, and a «Guardados» filter there. Unit tests and a real-Chrome test on a GitHub runner pass; not yet tried on an iPhone.

Earlier:

2026-12-24 — Handover before User moves to **another PC**; no app code changed. Steps for the new PC: [README.md](README.md#setting-up-a-new-pc). It closes two sessions:

- **App session (2026-12-11 → 12-12)**: Shorts now picks up packs kept after it was first opened (a friend's packs didn't show); the pack zip button says «Guardar como zip» in Guardado, En este dispositivo and En línea, and on phones a pack's buttons sit on their own row; **save queue** (`lib/jobs.ts`): tap several packs and they are saved one after another, «En cola ✕» takes one out. Later sessions built on it (cancel a running download, «Guardar» per file).
- **AI tutor idea (latest session, talk only, nothing built)**: User wants a locally run study tutor with an original anime-style character and a calm voice: lesson board, narration with captions, timeline, typed / spoken questions, pointing at the board. Details and proposal in [ACTIVE_CONTEXT.md](ACTIVE_CONTEXT.md#ai-study-tutor-idea).

Checked today on the current `main`: type check passes, 139 tests pass (3 live ones skipped). The app code is that of `81f0de2`; later commits change a comment, the docs and a helper script only.

Earlier:

2026-12-16 → 12-20 (after the handover below) — User's iPhone screenshots showed blank authors in the movement packs' HTML guides. Guides rebuilt with buttons instead of nested `<details>` and pushed to Remote (`b05ccbb`); app: «Práctica» label and no lazy pictures in HTML pages, live at `81f0de2` (User approved). Waiting for User to confirm on the iPhone. The pack generators are now in the local `tts-studio` git repo.

Earlier:

2026-12-15 / 12-16 — Study packs on the ProDesk: «Cultura y Práctica del Proyecto - Lecturas S1-S5» (46:11, 17 chapters, 87 items) and three movement packs «Historia del Diseño - Movimientos - Temas 0-7 / 0-3 / 4-7» (all movements, authors and objects of temas 0–7, built from a data model in `~/tts-studio/jobs/mov/`), each with an HTML and a PDF guide. App: cancel a pack download, «Añadir zip», fix «Ver esta parte» opening the PDF, then (12-16) **picture questions in quizzes**, chapter title hidden when it gives the answer away, **«Guardar» per file** of an online pack and updates limited to kept files. The movement packs got 210 / 111 / 99 picture questions (slide photos with every word painted out) and their PDFs were remade in the style of User's three example PDFs (catalogue + script with photos). Live at `3c27439` (User approved the vid-app push). Materials exam clarified: practise describing the physics of a part, answers saved; nothing built. Checked in desktop Chrome only.

Earlier:

2026-12-10 / 12-11 (continued) — User's iPhone showed far more storage used than kept (25 GB, then 69 GB, vs ~1.4 GB kept): added a storage check and a **Limpiar** button (`lib/storageReport.ts`) that removed ~60 GB of leftovers from interrupted Keeps and downloads; ~4.6 GB the page can't see remains. Added durations to media rows and Video / Audio totals per pack (`lib/durations.ts`). Renamed the Tema 5 pack on Remote to "Historia del Diseño - Tema 5 - Bauhaus". Built, on a `shorts` branch then merged and deployed: a bottom tab bar (Inicio · Shorts · Buscar · En este dispositivo), Home sub-tabs Guardado en la app / En línea, filters Todo · Vídeos · Audio · Documentos, sort by name / recently added / time spent (new per-pack time counter), and **Shorts**: 30–60 s clips cut from the captions of kept packs, mixed across temas, a quiz card every 4 clips, an end card per round. Then translated the whole app into Castellano, now the rule for all future work (CLAUDE.md). Live at `a62c0c4`. All checked in desktop Chrome at phone size; nothing of this on the iPhone yet. User will ask about an exam simulator next.

Earlier:

2026-12-10 — Made six study packs (Historia del Diseño Temas 0, 1, 2, 3, 6, 7) with the study skill on the ProDesk and pushed them to the Remote repo; removed the old Tema 4 pack (Sample kept for the live test). Then added to the app's PDF viewer: free pinch / Ctrl+wheel zoom, page bookmarks with a list, highlight / underline / notes stored on the device (`lib/pdfNotes.ts`, `ReadAlong.tsx`). Checked in desktop Chrome only. Answered whether a Kindle Paperwhite 2024 could run the app: no (jailbreak is firmware-limited, the e-ink browser can't run the app, no video); suggested an iPad with Guided Access (or an Android tablet in kiosk mode) for a distraction-free bigger screen. Ported two Kokoromake fixes into `skills/kokoromake/` (HTML sources in the marked PDF, Windows temp-file crash; title ≤ 55 characters).

Earlier:

2026-12-04 — Online packs: new private repo `House-of-Piety/Remote` (clone in a `Remote` folder on User's desktop) for study zips, with `push-packs` to split big zips into parts and push. The app lists and downloads packs from it with a read-only token into Kept in app (`lib/remote.ts`, `OnlinePacks.tsx`). Tested live in node and simulated in desktop Chrome; deployed. User still has to create the token.

Earlier, 2026-12-03 (later) — Study .zip packs (open in place, Save as zip; study skill writes a stored zip), video keeps playing when leaving the app (PiP button + hidden-audio hand-off), all deployed. Auto-deploy set up: on User's PC `git push` updates both Video-control and vid-app, with a local pre-push hook guarding against personal info. User asked about storing zips in a private GitHub repo reachable only through the app; options explained (token, separate repo, encryption, 100 MB file limit / Releases) and User chose to leave it for now. Nothing verified on a real iPhone yet.

Earlier 2026-12-03 — Quiz system designed ([docs/QUIZ.md](docs/QUIZ.md)), `quizmake` / `study` skills written, and quiz phases 1, 2 and 4 built (not deployed yet; live site still `b5b7dcf`). Four commits that day had a personal author e-mail; Video-control's history was rewritten (author/committer → GitHub no-reply) and force-pushed, so any other clone must `git fetch && git reset --hard origin/main`. 2026-11-24: centred app-drawn captions, phone speed panel, pinch zoom — deployed.

Earlier, 2026-11-23 — Built Chapter Player from scratch: an offline-first PWA (Vite + React + TypeScript) that plays local audio/video with chapters, resumes reliably, keeps files in app storage, supports lock-screen/headphone chapter controls, and has a Cardboard VR mode that reads the viewer's QR code profile and does its own lens-distortion pass. Deployed to GitHub Pages from `House-of-Piety/vid-app`; development and docs live in `House-of-Piety/Video-control`. Checked vid-app for personal information (none found). Not yet tested on an iPhone.

## What changed

- 2027-01-01 — Centre buttons (−10 s, play / pause, +10 s; 5 s in the first version, changed to match Apple's picture in picture) over the video on touch screens; speed and test menus close on a press outside them (`Player.tsx`, `app.css`).
- 2027-01-01 — Questions during playback off by default, with a setting for all files (`lib/settings.ts` `quizPlayback`, `quiz/store.ts` `getSettings`, `Settings.tsx`).
- 2027-01-01 — En línea: sort (A–Z, recently added, time spent) and «Guardados» filter (`lib/packSort.ts`, `loadPackDates` in `lib/remote.ts`, `tests/packSort.test.ts`).
- 2026-12-31 — Remote: two Materiales packs, 22 videos (`03cc365`, `1c2ba33`).
- 2026-12-31 — «Reproducir todo» (`ca9a7eb`; `lib/playlist.ts`, `tests/playlist.test.ts`).
- 2026-12-31 — Checkpoint questions: only the marked ones, after the explanation (`7f7a959`).
- 2026-12-24 — `scripts/pre-push`: copy of the local privacy hook, so a new clone can install it; new-PC steps in README.
- 2026-12-12 — Save queue for Guardar en la app / Guardar como zip / online downloads (`7c5ee83`; `lib/jobs.ts`, `tests/jobs.test.ts`).
- 2026-12-12 — Zip button reads «Guardar como zip», also on online packs; pack buttons on their own row on phones (`8966c6d`, `a5e3c21`).
- 2026-12-11 — Shorts reloads when what is kept changes (`15329e5`).
- 2026-12-16 — Movement packs' HTML guides: authors open with a button, not a nested `<details>` (blank on the iPhone). Remote `e841e42`, `5ae7349`, `b05ccbb`.
- 2026-12-16 — App: «Práctica» label; `loading="lazy"` stripped from HTML pages (`81f0de2`). Deployed to vid-app.
- 2026-12-16 — Movement packs: guide PDF = catalogue (cover, index, movement header + «Rasgos que lo definen», author, object with photo / ÉPOCA / SE IDENTIFICA POR); read-along PDF = script with photos (minute per paragraph, photos beside object paragraphs, «Recuerda» boxes). HTML printed by Chrome headless (`editorial.py`, `catalog.py`, `guion.py` in `~/tts-studio/jobs/mov/`). PDFs went from ~50 MB to 2–7 MB. Remote `f4a1822`, `fc2bcb9`, `be61d0f`.
- 2026-12-16 — Picture quiz items in the movement packs (`gen_quiz.py` `image_items`, `qimg.py`, `build_quiz.py` embeds an `images` table; practice page shows them). Remote `fccc53d`, `6fa515f`, `f413d59`.
- 2026-12-16 — App: chapter title hidden when it names the answer (`3c27439`); «Guardar» per file, updates only for kept files (`c7ae004`); quiz pictures (`eb80912`). Deployed to vid-app.
- 2026-12-15 — App: cancel a running download (`f85594f`), «Añadir zip» (`c9cf80c`), «Ver esta parte» fix (`3660aa6`); exam archive noted (`4ebbb34`).
- 2026-12-15 — Remote: Cultura y Práctica del Proyecto pack; three Historia movement packs (`63edc9e`, `9db2339`, `7bf8f34`).
- 2026-12-11 — PDF on its own: toolbar no longer hidden under the iPhone status bar (two rows on phones); **Aa** text mode with A− / A+ text size.
- 2026-12-11 — Shorts: tap / drag the progress bar to rewind or advance; −10 s / +10 s buttons.
- 2026-12-11 — Shorts: the MP4's own subtitles are switched off; Ajustes «Dónde se ven los subtítulos» (debajo / sobre el vídeo / los dos / ninguno).
- 2026-12-11 — Shorts: «Preguntas en cada repaso» (default 4) in Ajustes.
- 2026-12-11 — «Varias correctas» questions (`multi`), Study «Tipos de pregunta» (which types, how many, mixed or by type in order; also in Ajustes); quizmake: Thorough ≈ 26 items per 5 min with select-all.
- 2026-12-11 — Shorts: «Saltar la portada» (default on), chapters per pack in Ajustes, «Un capítulo entero» per short.
- 2026-12-11 — Ajustes tab (Shorts packs, priority, round size, quiz frequency; checkpoint question delay + wait for the end of the sentence); quizmake places checkpoints after the explanation.
- 2026-12-11 — Whole app in Castellano (Spain, «tú», decimal comma); `lang="es"`; rule recorded in CLAUDE.md (`a62c0c4`).
- 2026-12-11 — Bottom tab bar, new Home (sub-tabs, type filter, sort by time spent), Search over kept + online packs, On device tab, Shorts feed (`b2dfeda`; `lib/shorts.ts`, `lib/packTime.ts`, `Shorts.tsx`, `TabBar.tsx`, `tests/shorts.test.ts`).
- 2026-12-10 — Durations on media rows; Video / Audio totals per pack and for everything kept (`714ef42`).
- 2026-12-10 — Storage report + Limpiar (`86b9ecf`, `714ef42`).
- 2026-12-10 — Remote: Tema 5 renamed to the full "Historia del Diseño - Tema 5 - Bauhaus" (`2d0f896`).
- 2026-12-10 — PDF viewer: pinch / Ctrl+wheel zoom 40–600 %, bookmarks + list, highlight / underline (snap to text lines) / notes, stored per PDF in IndexedDB; Help text; `tests/pdfNotes.test.ts`.
- 2026-12-10 — `skills/kokoromake/`: make_source_pdf.py handles `.html` sources and no longer crashes cleaning its temp folder on Windows; title length limit documented.
- 2026-12-10 — Remote repo: Historia Temas 0, 1, 2, 3, 6, 7 added; old Tema 4 pack removed (v2 kept); Sample kept.
- 2026-12-04 — PiP: iPhone Home Screen apps refuse it (Apple / WebKit bug 303885); the button now says so and points to a Safari tab instead of doing nothing.
- 2026-12-04 — Online packs (download study zips from the private Remote repo); Remote repo created with README, push-packs.py/.cmd and Sample.zip.
- 2026-12-03 — Auto-deploy: `origin` pushes to both Video-control and vid-app; local pre-push hook blocks non-no-reply e-mails and local user paths. Background-play fix deployed (`809f516`).
- 2026-12-03 — Video keeps playing when you leave the app: PiP button (mini player), auto-PiP on Chrome, hidden-`<audio>` hand-off for the sound on iPhone. Zip feature deployed (`6f24348`).
- 2026-12-03 — Study .zip packs: open a zip in place (`lib/zip.ts`, `lib/zipMedia.ts`), Save as zip button, Help text, `tests/zip.test.ts`; study skill makes `<name>.zip` (ZIP_STORED).
- 2026-12-03 — Quiz deployed to vid-app (`ff0ee39`).
- 2026-12-03 — Rewrote author e-mail on the day's first four commits to the no-reply address (force-push to `origin` only; `pages` untouched).
- 2026-12-03 — Quiz design + `skills/quizmake/`, `skills/study/`.
- 2026-12-03 — Quiz phases 1, 2, 4: `.quiz.json` sidecar, Study screen (random / due / all / mistakes rounds, Leitner), questions during playback with rewind to explanation, Help section.
- 2026-11-24 — Captions drawn by the app and centred on the picture; speed popover on phones; pinch zoom/pan (`lib/zoom.ts`). vid-app redeployed at `b5b7dcf`.
- 2026-11-23 — Scaffold, theme, chapter parsers (VTT, chpl, QuickTime chapter track, ID3) + ffmpeg fixtures and tests.
- 2026-11-23 — Player, chapters panel, resume (IndexedDB + localStorage mirror), library (Open folder / files / drag-drop), Keep in app (OPFS → worker → IndexedDB), Media Session, captions, PWA shell, original icon, Help screen.
- 2026-11-23 — VR core: viewer-profile protobuf decoder/encoder, QR import/export, iPhone screen table, distortion maths + tests.
- 2026-11-23 — VR runtime: WebGL2 stereo renderer, head tracking, gaze/tap HUD, test pattern with live fine-tune, viewer settings UI.
- 2026-11-23 — GitHub Pages workflow, README, CLAUDE.md, iPhone checklist; base path `/vid-app/`; deployed.
- 2026-11-23 — Captions shown once (sidecar or embedded MP4 track, never both); VR Box / Bluetooth remote support in VR; iPhone 13 Pro default phone.
- 2026-11-23 — Remotes split: `origin` = Video-control, `pages` = vid-app; deploy workflow only runs in vid-app.

## Pending tasks

- [x] Centre buttons, closing menus, questions off by default, online sort and «Guardados» filter (2027-01-01).
- [x] «Reproducir todo»; Materiales packs made and published (2026-12-31).
- [ ] iPhone: reload the app and try the changes of 2027-01-01 (User).
- [ ] Exam plan: User to say the exam date and hours per day; then an order for the 22 videos and the practice exams.
- [x] Try picture in picture in a Safari tab: works (User, 2027-01-01).
- [x] Decide about the iOS app: on hold, User stays with the Safari tab and the Home Screen app for now (2027-01-01).
- [ ] Listen to the 21 new Materiales videos; note mispronounced terms with video and time (User).
- [ ] New PC: finish README «Setting up a new PC» (pre-push hook, no-reply e-mail, both push URLs). Pushes so far were made by URL after checking the diff by hand.
- [ ] Before leaving the old PC: copy the `tts-studio` folder if packs will be made on the new one. It has no GitHub copy (User's rule: local only) (User).
- [ ] iPhone: update the movement packs, open an author in an HTML guide and confirm photo, text and objects show (User).
- [ ] iPhone: reopen the app, update the kept movement packs («Actualizar (n)»), try picture questions, per-file «Guardar» and the new PDFs (User).
- [ ] Materials exam / exam archive: decide whether to build the photo practice now (with Historia photos) or wait for the exam photos (User); design in ACTIVE_CONTEXT.
- [ ] Optional: install Ollama + a small Qwen vision model on the ProDesk (needs User's OK; CPU-only, ~1–2 min per photo) — only if User wants automatic feedback later.
- [ ] Try Ajustes on the iPhone: leave packs out of Shorts, priorities, and whether checkpoint questions now come after the explanation (default 20 s + end of sentence); adjust the delay if not (User).
- [ ] Update User's installed quizmake skill from `skills/quizmake/` (checkpoints after the explanation).
- [ ] Remake the quizzes of the existing packs with the new quizmake (many more items, select-all) and push them to Remote; update User's installed quizmake / study skills from `skills/` (User).
- [ ] Try Shorts, the new Home and Search on the iPhone; report what feels wrong (User).
- [ ] Exam simulator: User will describe it; design and build in Castellano.
- [ ] Shorts phase B: `shorts.json` from Kokoromake (curated clips, titles, images, timeline facts) when User wants it.
- [ ] Check whether the ~4.6 GB the app can't see drops after fully closing the app on the iPhone (User).
- [ ] Try the PDF zoom / bookmarks / highlights / notes on the iPhone, beside the player and on their own (User).
- [ ] Decide on Tema 2's two corrected facts (keep corrections or match the text).
- [ ] Update User's installed kokoromake / study skills from `skills/` (claude.ai plugin is older).
- [x] Token for House-of-Piety/Remote connected on the iPhone (User's screenshot of 2027-01-01 shows the new packs saved). Keep the Sample pack on Remote: `tests/remote.test.ts` uses it (User, 2026-12-10).
- [ ] Test the quiz on the iPhone: pick MP4 + .vtt + .quiz.json together, checkpoint overlay, Study rounds, Keep in app with a quiz (User).
- [ ] Quiz phase 3 (calculations + number pad) — later ("the calculations can wait"). Phase 6 (VR answering) skipped by User.
- [ ] Update the installed `study` skill/plugin from `skills/study/SKILL.md` (it now writes `<name>.zip`).
- [ ] Answer the remaining quiz open questions (docs/QUIZ.md §8).
- [ ] Run [docs/IPHONE_TEST.md](docs/IPHONE_TEST.md) on the iPhone (User).
- [ ] Fix issues found by the iPhone test, then `git push` (deploys automatically).
- [ ] Confirm the live site cold-starts with the network off (Edge, installed as an app).
- [ ] Try "Open folder" in Edge with a real Kokoromake output folder, including the reopen-permission flow after restarting.
- [ ] Optional: update GitHub Actions versions when Node-24 releases are out.

## Needs testing

- [ ] iPhone: centre buttons upright and sideways (not covering the subtitles or the controls); a tap on the video closes the speed / test menu and nothing else.
- [ ] iPhone: En línea → «Añadidos recientemente» with the real token; «Guardados».
- [ ] iPhone: «Reproducir todo» with the screen locked, and from a pack that isn't saved.
- [ ] iPhone: picture questions (size, tap to enlarge and close, in landscape playback overlay); a 7 MB quiz file caching and opening quickly.
- [ ] iPhone: «Guardar» on one file, then «Actualizar (n)» after a change; «Cancelar» during a download; «Añadir zip».
- [ ] Remote: the new catalogue / script PDFs open in the app's PDF viewer (text mode too).
- [ ] iPhone: Shorts — first clip ("Toca para reproducir" or plays), next clips start by themselves, swipe snapping, quiz card, "Ver desde aquí" and back, end card.
- [ ] iPhone: tab bar above the home indicator; Home sub-tabs, filters, sort; Search.
- [ ] iPhone: pinch zoom in a PDF (no page zoom), one-finger highlight with a tool on, two-finger scroll while a tool is on, note editor with the keyboard, marks still there after reopening the PDF (on its own and from the player).

- [ ] Online packs with a real token: PC (Chrome/Edge) and iPhone; a pack over 90 MiB (split into parts) on both.
- [ ] iPhone: background audio with screen locked; lock-screen ⏮/⏭ = chapters; AirPods.
- [ ] iPhone: Keep in app backend (OPFS on Safari 26+, worker fallback before) and reopen after the app is killed.
- [ ] iPhone: VR — camera QR scan, photo import, phone model, test pattern through the lenses with glasses, head tracking + recenter, gaze dwell, 20+ min wake lock (needs iOS 18.4+ in standalone).
- [ ] iPhone: MP4 with embedded subtitles + `.captions.vtt` shows each line once.
- [ ] VR Box remote on iPhone (game mode vs iOS/music mode) and on Windows.
- [ ] VR frame rate on iPhone 13 Pro (target 60 fps).
- [ ] iPhone: leave the app while a video plays → sound continues; lock screen ⏯/⏮/⏭ work; coming back continues the video at the same spot. PiP button → mini player; native fullscreen + Home → iOS auto-PiP.
- [ ] iPhone: pick a study .zip from Files (stored MP4 inside plays, chapters/captions/quiz load), Keep in app from the zip, ⤓ → share sheet → Save to Files.
- [ ] Android Chrome: same zip flow; install as app.
- [ ] iPhone: pinch zoom/pan (no page zoom, no accidental play/pause); captions follow the zoomed picture.

## Pending decisions

- iOS app for better PiP (on hold, User 2027-01-01; only if User brings it up again): stay with a Safari tab, a native shell, or a shell with a native player; can be installed with Sideloadly and a free Apple ID, as User already does with Cardboard. Findings in ACTIVE_CONTEXT.
- Online packs not yet saved show all their files open, which makes En línea long: keep it, or show them closed?
- Kindle Paperwhite 2024 for Chapter Player: not feasible (answered 2026-12-10). For a bigger, distraction-free screen: iPad + Guided Access (recommended) or an Android tablet in kiosk mode; e-ink Android (Boox) only for audio + reading.
- ~~Cloud library for zips~~ built 2026-12-04 as Online packs (download only, no encryption; Releases ruled out: no CORS). Original note (2026-12-03): a private GitHub repo (separate from Video-control) reached with a fine-grained token, zips encrypted in the app so only the app can open them. Needs an exception to the "media never uploaded" rule, and a check whether browsers can upload/download GitHub Release assets (> 100 MB) through CORS. Alternative that already works: iCloud Drive / OneDrive + Open file(s).
- Quiz system open questions — [docs/QUIZ.md](docs/QUIZ.md) section 8. Phases 1, 2, 4 built; 3 later, 6 skipped.

## Risks

- `tts-studio` (pack generators, job sources) exists only on the old PC. The finished packs are safe on Remote.
- A new clone has no pre-push hook and only one push URL until README's new-PC steps are done: without the hook nothing stops a personal e-mail or local path from reaching the public repo.
- Shorts plays every clip through one shared `<video>` so iOS lets it start without a new tap; untested on iOS — if it fails, clips may need a tap each.
- The time-spent counter starts at zero from 2026-12-11; packs listened to before show "0 min".
- Remote repo only grows (git keeps deleted packs in history); GitHub wants repos well under 5 GB. If it gets too big, make a fresh repo.
- The token sits in the app's IndexedDB on each device; it can only read Remote. Revoke it on GitHub if a device is lost.
- Wake Lock doesn't work in home-screen web apps before iOS 18.4 — the screen may dim in VR on older iOS.
- Files not kept in app can't be reopened automatically on iPhone (platform limit); the app asks to pick them again.
- Every `git push` of `main` publishes publicly (auto-deploy); keep personal information out of commits and docs.

- The sort by date asks GitHub once per pack; if that fails (no connection, token refused) the list stays A–Z and says so.

## Who to contact

- User (project owner) — decisions, iPhone testing, GitHub org settings.

## Where everything lives

- Movement packs data and generators (ProDesk; sources in the local-only `tts-studio` git repo, images / audio not in git): `~/tts-studio/jobs/mov/` — `data_a/b/c.py` (movements → authors → objects), `build.py` (script + config), `gen_quiz.py`, `qimg.py` (slide photos with words painted out → `qimg/`), `catalog.py` / `guion.py` / `editorial.py` (editorial PDFs), `make_html.py` (HTML guide). Jobs `mov_all`, `mov_03`, `mov_47`; finish with `pack.py` in each job (zips + pushes to Remote).
- Live site: https://house-of-piety.github.io/vid-app/
- Deploy repo (public): https://github.com/House-of-Piety/vid-app — remote `pages`.
- Dev + docs repo (private): https://github.com/House-of-Piety/Video-control — remote `origin`.
- Study packs repo (private): https://github.com/House-of-Piety/Remote — local clone in a `Remote` folder on User's desktop.
- Workflow: [.github/workflows/deploy.yml](.github/workflows/deploy.yml).
- Architecture, decisions, browser-support findings: [CLAUDE.md](CLAUDE.md). Current state: [ACTIVE_CONTEXT.md](ACTIVE_CONTEXT.md). How to run/deploy: [README.md](README.md).
- VR module (reusable, self-contained): `src/vr/`.
