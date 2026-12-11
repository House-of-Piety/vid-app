# Handover — Chapter Player

## Last session

2026-12-10 / 12-11 (continued) — User's iPhone showed far more storage used than kept (25 GB, then 69 GB, vs ~1.4 GB kept): added a storage check and a **Limpiar** button (`lib/storageReport.ts`) that removed ~60 GB of leftovers from interrupted Keeps and downloads; ~4.6 GB the page can't see remains. Added durations to media rows and Video / Audio totals per pack (`lib/durations.ts`). Renamed the Tema 5 pack on Remote to "Historia del Diseño - Tema 5 - Bauhaus". Built, on a `shorts` branch then merged and deployed: a bottom tab bar (Inicio · Shorts · Buscar · En este dispositivo), Home sub-tabs Guardado en la app / En línea, filters Todo · Vídeos · Audio · Documentos, sort by name / recently added / time spent (new per-pack time counter), and **Shorts**: 30–60 s clips cut from the captions of kept packs, mixed across temas, a quiz card every 4 clips, an end card per round. Then translated the whole app into Castellano, now the rule for all future work (CLAUDE.md). Live at `a62c0c4`. All checked in desktop Chrome at phone size; nothing of this on the iPhone yet. User will ask about an exam simulator next.

Earlier:

2026-12-10 — Made six study packs (Historia del Diseño Temas 0, 1, 2, 3, 6, 7) with the study skill on the ProDesk and pushed them to the Remote repo; removed the old Tema 4 pack (Sample kept for the live test). Then added to the app's PDF viewer: free pinch / Ctrl+wheel zoom, page bookmarks with a list, highlight / underline / notes stored on the device (`lib/pdfNotes.ts`, `ReadAlong.tsx`). Checked in desktop Chrome only. Answered whether a Kindle Paperwhite 2024 could run the app: no (jailbreak is firmware-limited, the e-ink browser can't run the app, no video); suggested an iPad with Guided Access (or an Android tablet in kiosk mode) for a distraction-free bigger screen. Ported two Kokoromake fixes into `skills/kokoromake/` (HTML sources in the marked PDF, Windows temp-file crash; title ≤ 55 characters).

Earlier:

2026-12-04 — Online packs: new private repo `House-of-Piety/Remote` (clone in a `Remote` folder on User's desktop) for study zips, with `push-packs` to split big zips into parts and push. The app lists and downloads packs from it with a read-only token into Kept in app (`lib/remote.ts`, `OnlinePacks.tsx`). Tested live in node and simulated in desktop Chrome; deployed. User still has to create the token.

Earlier, 2026-12-03 (later) — Study .zip packs (open in place, Save as zip; study skill writes a stored zip), video keeps playing when leaving the app (PiP button + hidden-audio hand-off), all deployed. Auto-deploy set up: on User's PC `git push` updates both Video-control and vid-app, with a local pre-push hook guarding against personal info. User asked about storing zips in a private GitHub repo reachable only through the app; options explained (token, separate repo, encryption, 100 MB file limit / Releases) and User chose to leave it for now. Nothing verified on a real iPhone yet.

Earlier 2026-12-03 — Quiz system designed ([docs/QUIZ.md](docs/QUIZ.md)), `quizmake` / `study` skills written, and quiz phases 1, 2 and 4 built (not deployed yet; live site still `b5b7dcf`). Four commits that day had a personal author e-mail; Video-control's history was rewritten (author/committer → GitHub no-reply) and force-pushed, so any other clone must `git fetch && git reset --hard origin/main`. 2026-11-24: centred app-drawn captions, phone speed panel, pinch zoom — deployed.

Earlier, 2026-11-23 — Built Chapter Player from scratch: an offline-first PWA (Vite + React + TypeScript) that plays local audio/video with chapters, resumes reliably, keeps files in app storage, supports lock-screen/headphone chapter controls, and has a Cardboard VR mode that reads the viewer's QR code profile and does its own lens-distortion pass. Deployed to GitHub Pages from `House-of-Piety/vid-app`; development and docs live in `House-of-Piety/Video-control`. Checked vid-app for personal information (none found). Not yet tested on an iPhone.

## What changed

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

- [ ] Try Ajustes on the iPhone: leave packs out of Shorts, priorities, and whether checkpoint questions now come after the explanation (default 20 s + end of sentence); adjust the delay if not (User).
- [ ] Update User's installed quizmake skill from `skills/quizmake/` (checkpoints after the explanation).
- [x] Settings tab: Shorts packs / priority / round size / quiz frequency, checkpoint delay (2026-12-11).
- [x] Shorts: skip the title page, choose chapters per pack, whole chapter per short (2026-12-11).
- [x] Select-all questions, Study type mix (types / how many / order), quizmake writes many more items (2026-12-11).
- [ ] Remake the quizzes of the existing packs with the new quizmake (many more items, select-all) and push them to Remote; update User's installed quizmake / study skills from `skills/` (User).
- [ ] Try Shorts, the new Home and Search on the iPhone; report what feels wrong (User).
- [ ] Exam simulator: User will describe it; design and build in Castellano.
- [ ] Shorts phase B: `shorts.json` from Kokoromake (curated clips, titles, images, timeline facts) when User wants it.
- [ ] Check whether the ~4.6 GB the app can't see drops after fully closing the app on the iPhone (User).
- [x] Whole app in Castellano (2026-12-11).
- [x] Tab bar, new Home, Search, On device, Shorts (2026-12-11).
- [x] Durations and totals; storage clean-up (2026-12-10).
- [ ] Try the PDF zoom / bookmarks / highlights / notes on the iPhone, beside the player and on their own (User).
- [ ] Decide on Tema 2's two corrected facts (keep corrections or match the text).
- [ ] Update User's installed kokoromake / study skills from `skills/` (claude.ai plugin is older).
- [x] PDF zoom, bookmarks, annotations (2026-12-10).
- [x] Historia del Diseño packs 0–3, 6, 7 on Remote (2026-12-10).

- [ ] Create the fine-grained token for House-of-Piety/Remote (Contents: Read-only) and connect it in the app on PC and iPhone (User). Keep the Sample pack on Remote: `tests/remote.test.ts` uses it (User, 2026-12-10).
- [x] Remote repo + Online packs in the app (2026-12-04).
- [ ] Test the quiz on the iPhone: pick MP4 + .vtt + .quiz.json together, checkpoint overlay, Study rounds, Keep in app with a quiz (User).
- [ ] Quiz phase 3 (calculations + number pad) — later ("the calculations can wait"). Phase 6 (VR answering) skipped by User.
- [x] Zip feature deployed to vid-app at `6f24348` (2026-12-03).
- [ ] Update the installed `study` skill/plugin from `skills/study/SKILL.md` (it now writes `<name>.zip`).
- [x] Background-play fix deployed at `809f516`; pushes now deploy automatically (2026-12-03).
- [ ] Answer the remaining quiz open questions (docs/QUIZ.md §8).
- [ ] Run [docs/IPHONE_TEST.md](docs/IPHONE_TEST.md) on the iPhone (User).
- [ ] Fix issues found by the iPhone test, then `git push` (deploys automatically).
- [ ] Confirm the live site cold-starts with the network off (Edge, installed as an app).
- [ ] Try "Open folder" in Edge with a real Kokoromake output folder, including the reopen-permission flow after restarting.
- [ ] Optional: update GitHub Actions versions when Node-24 releases are out.
- [x] Study .zip: open in place, Save as zip; study skill writes a stored zip (2026-12-03).
- [x] Quiz phases 1, 2, 4 deployed to vid-app at `ff0ee39` (2026-12-03).
- [x] Author e-mail fixed in history (2026-12-03).
- [x] Captions centred, speed panel, pinch zoom; redeployed (2026-11-24).
- [x] Deploy to GitHub Pages (2026-11-23).
- [x] Check vid-app for personal information (2026-11-23).

## Needs testing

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

- Kindle Paperwhite 2024 for Chapter Player: not feasible (answered 2026-12-10). For a bigger, distraction-free screen: iPad + Guided Access (recommended) or an Android tablet in kiosk mode; e-ink Android (Boox) only for audio + reading.

- ~~Cloud library for zips~~ built 2026-12-04 as Online packs (download only, no encryption; Releases ruled out: no CORS). Original note (2026-12-03): a private GitHub repo (separate from Video-control) reached with a fine-grained token, zips encrypted in the app so only the app can open them. Needs an exception to the "media never uploaded" rule, and a check whether browsers can upload/download GitHub Release assets (> 100 MB) through CORS. Alternative that already works: iCloud Drive / OneDrive + Open file(s).
- Quiz system open questions — [docs/QUIZ.md](docs/QUIZ.md) section 8. Phases 1, 2, 4 built; 3 later, 6 skipped.

## Risks

- Shorts plays every clip through one shared `<video>` so iOS lets it start without a new tap; untested on iOS — if it fails, clips may need a tap each.
- The time-spent counter starts at zero from 2026-12-11; packs listened to before show "0 min".
- Remote repo only grows (git keeps deleted packs in history); GitHub wants repos well under 5 GB. If it gets too big, make a fresh repo.
- The token sits in the app's IndexedDB on each device; it can only read Remote. Revoke it on GitHub if a device is lost.
- Wake Lock doesn't work in home-screen web apps before iOS 18.4 — the screen may dim in VR on older iOS.
- Files not kept in app can't be reopened automatically on iPhone (platform limit); the app asks to pick them again.
- Every `git push` of `main` publishes publicly (auto-deploy); keep personal information out of commits and docs.

## Who to contact

- User (project owner) — decisions, iPhone testing, GitHub org settings.

## Where everything lives

- Live site: https://house-of-piety.github.io/vid-app/
- Deploy repo (public): https://github.com/House-of-Piety/vid-app — remote `pages`.
- Dev + docs repo (private): https://github.com/House-of-Piety/Video-control — remote `origin`.
- Study packs repo (private): https://github.com/House-of-Piety/Remote — local clone in a `Remote` folder on User's desktop.
- Workflow: [.github/workflows/deploy.yml](.github/workflows/deploy.yml).
- Architecture, decisions, browser-support findings: [CLAUDE.md](CLAUDE.md). Current state: [ACTIVE_CONTEXT.md](ACTIVE_CONTEXT.md). How to run/deploy: [README.md](README.md).
- VR module (reusable, self-contained): `src/vr/`.
