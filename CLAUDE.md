# CLAUDE.md — Chapter Player

Offline-first PWA (Vite + React + TypeScript strict, plain CSS) that plays local audio/video with chapters, resumes reliably, and has a Cardboard VR mode. The owner is referred to as "User" in docs. Live at https://house-of-piety.github.io/vid-app/.

Current state and next steps: [ACTIVE_CONTEXT.md](ACTIVE_CONTEXT.md). Handover: [HANDOVER.md](HANDOVER.md).

## Repositories

- `origin` = `House-of-Piety/Video-control` (private): development and handover docs. The deploy workflow is skipped in this repo (`if: github.repository == 'House-of-Piety/vid-app'`).
- `pages` = `House-of-Piety/vid-app` (public): the live site; a push to its `main` deploys.
- **Auto-deploy (User's instruction, 2026-12-03):** "whenever a change is made and pushed to video-control, push to vid-app as well". On User's PC `origin` has two push URLs (Video-control and vid-app), so a plain `git push` updates both and deploys. Set up in a new clone with `git remote set-url --add --push origin <Video-control URL>` then the same with the vid-app URL. Only `main` should go there: push other branches with `git push <Video-control URL> <branch>`.
- Because every push now publishes, keep personal info out of each commit. A local `.git/hooks/pre-push` (not in the repo) refuses commits whose author/committer e-mail isn't GitHub no-reply and added lines containing local user paths. Never force-push `main` (it would rewrite the public repo too).
- Pages is configured (source: GitHub Actions; the org's "allow Pages creation" setting is on).

## User's standing rules (verbatim where quoted)

- "In project docs (README.md, CLAUDE.md, etc.) refer to me as \"User\"."
- "Make sure no personal information is saved on vid-app." — no real names, emails or local user paths in files, docs or commit messages. Commits use the GitHub no-reply address.
- "Media never leaves the device and is never uploaded. Never commit media files" (test fixtures in `tests/fixtures/` are the exception).
- "After the first visit the app must work with no internet at all. No backend, no accounts, no analytics, no CDN fonts/scripts."
- "Do not use VLC's name, logo or traffic-cone icon; design an original icon."
- "Commit after each step with a clear message."
- "When something has to be decided and isn't covered here, pick the simplest option that works offline on both iPhone and Windows, and note it in CLAUDE.md."
- Put all VR code in `src/vr/` with no dependencies on the rest of the app.

## Environment notes

- Windows PC; Node.js LTS installed with winget at `C:\Program Files\nodejs` (in Git Bash prepend it to `PATH` if `node` isn't found). ffmpeg is on PATH.
- `.claude/launch.json` has `dev` (5173) and `preview` (4173) configs for the browser pane. A hidden browser pane pauses `requestAnimationFrame`, so VR shows nothing until the pane is visible.

## Commands

```powershell
npm run dev          # Vite dev server, http://localhost:5173/vid-app/
npm test             # Vitest (node environment), tests/*.test.ts
npm run build        # tsc -b && vite build (+ service worker)
npm run preview      # serve dist/ on :4173 — use this to test offline/SW behaviour
npm run fixtures     # regenerate tests/fixtures media with ffmpeg
npm run fixtures:qr  # regenerate the viewer QR PNG fixtures
npm run fixtures:zip # regenerate tests/fixtures/*.zip with Python's zipfile
npm run icons        # regenerate public/ icons from scripts/make-icons.mjs
```

Manual testing in a browser: drop files onto the window (drag-and-drop), or put long local test media in `tmp-media/` (gitignored) — the dev server serves it at `/vid-app/tmp-media/…`. Append `?vrdebug` to the URL to keep the WebGL drawing buffer so screenshots of VR mode work.

## Architecture

```
src/
  lib/                 app logic, no React
    chapters/          parsers: vtt.ts, mp4.ts (chpl + QuickTime chapter track), id3.ts, index.ts (priority order)
    resume.ts          resume key + finished/rewind rules (pure)
    resumeStore.ts     IndexedDB + synchronous localStorage mirror
    chapterNav.ts      current/prev/next chapter, time formatting (pure)
    media.ts           MediaItem, extensions, playability messages, sidecar grouping
    library.ts         showDirectoryPicker scan, persisted directory handle
    importStore.ts     "Keep in app" (OPFS / OPFS worker / IndexedDB blobs)
    zip.ts             own ZIP reader/writer (central directory, ZIP64, stored slices, deflate-raw via DecompressionStream)
    zipMedia.ts        study .zip → NamedFiles; Save as zip; saveFile (save dialog / share sheet / download)
    remote.ts          Online packs: list/download zips (+ .zip.001 parts) from a private GitHub repo
    opfsWorker.ts      createSyncAccessHandle writer
    idb.ts, cover.ts
  components/          React UI: Home, PackView (a pack's files by type), OnlinePacks, DocViewer (PDF / practice page alone), Player, SeekBar, ChaptersPanel, ReadAlong (PDF beside the player), Help, UpdatePrompt, VRHost (glue), VRSettingsScreen
  vr/                  self-contained Cardboard module — imports nothing from lib/ or components/
    protobuf.ts        tiny protobuf reader/writer
    profile.ts         DeviceParams decode/encode, cfg?p= URLs, short links, presets
    qr.ts              jsQR decode (image data, photo, camera), qrcode-generator export
    screens.ts         iPhone physical screen table + bank-card calibration
    distortion.ts      r' = r(1 + k1 r² + k2 r⁴ …), Newton inverse
    lens.ts            Cardboard-SDK eye FOV, lens centres, distortion mesh, shrink-to-fit
    math.ts            mat4 / quaternion, deviceorientation → camera quaternion
    renderer.ts        WebGL2: per-eye FBO scene → distortion mesh pass, separator + alignment marker
    hud.ts, session.ts VR runtime: canvas sizing, head tracking, gaze/tap HUD, wake lock
    store.ts           own IndexedDB ("cardboard-vr"): profiles, active, phone, per-profile fine-tune
    ui/                React: VRView (start screen + running session), VRSettings, PhonePicker
tests/                 chapters, resume/nav, vr (profiles, distortion, lens layout, QR images) + fixtures
```

The `src/vr` folder can be copied into another project: it needs only React (for `ui/`), `jsqr` and `qrcode-generator`. `vr/ui/vr.css` uses the host's CSS variables when present, with fallbacks.

## Key decisions

- **Study .zip packs (2026-12-03)**: a `.zip` picked, dropped or found in an opened folder is read in place: only the central directory is read; each entry becomes a NamedFile whose folder is `<zip name>/<folder inside>`, so it groups and resumes like loose files (resume key = entry name + size). Stored entries are `Blob.slice()`s of the zip (no copy, big videos fine); deflated ones are inflated with `DecompressionStream('deflate-raw')` into memory (fine for .vtt/.json, avoid for big media). `__MACOSX/`, `._*`, `.DS_Store` skipped. **Save as zip** (⤓ on library and Kept rows) writes a stored zip of the media + its sidecars (CRC-32 pass with progress, ZIP64 when > 4 GB): PC Chrome/Edge → `showSaveFilePicker`; iPhone/Android → share sheet; otherwise `<a download>`. The `study` skill writes `<name>.zip` with `ZIP_STORED`. No zip library: own code, so nothing new to precache or audit.
- **Online packs (2026-12-04, User's request)**: study zips in the private repo `House-of-Piety/Remote` (local clone in a `Remote` folder on User's desktop; `push-packs.py`/`.cmd` there splits zips > 90 MiB into `.zip.001…` parts, keeps the big original out via `.gitignore`, commits and pushes). The app lists the default branch's tree and downloads blobs from **api.github.com only** with a fine-grained read-only token stored in IndexedDB `kv` (`remoteConfig`; `remoteDownloaded` = path → joined blob SHAs). Why not Releases/LFS: their download hosts (`release-assets.githubusercontent.com`, LFS) send no CORS headers, checked 2026-12-04 — a browser can't read them; api.github.com answers with `Access-Control-Allow-Origin: *` (also on 401). Parts are written to an OPFS temp file (`remote-download/`, where `createWritable` exists) or joined in memory, then every media file in the zip is kept in app (already-kept name+size skipped) and the temp file is removed. This is a deliberate exception to "no accounts / no runtime network": only when User connects a repo, download only, never upload; offline use is unchanged. iPhone untested; Safari < 26 joins in memory, so very big packs may fail there.
- **Quiz** (docs/QUIZ.md): `src/lib/quiz/` is pure logic (parse, srs, session, trigger) plus `store.ts` (IndexedDB v2 stores `quizzes`, `quizProgress`; settings in `kv`). UI: `QuizCard`, `Study`, `QuizOverlay`. Playback triggers only fire on normal playback steps (< 2 s between timeupdates), never after seeks; an item answered right in the last 12 h isn't asked again during playback, a wrong one is (after "Rewind to explanation"). While the page is hidden, triggered items are collected and offered on return ("Answer now") instead of pausing. A `.quiz.json` picked on its own is cached and studied without the media; the Study list links back to the media by base name (`media.name`).
- **Chapter priority:** sidecar `.chapters.vtt` → Nero `chpl` → QuickTime chapter track (`tref/chap`) → ID3 `CHAP` → none. All parsing uses `Blob.slice()`; only the `moov` box (or the ID3 tag) is read, never the whole file. `moov` is found by walking top-level box headers, so it can be at the start or the end; 64-bit sizes handled.
- **Resume key** = NFC-normalised lower-case file name + size in bytes + rounded duration (`lastModified` deliberately not used). Duration comes from the media element after `loadedmetadata`.
- **Saving**: every 5 s while playing and on pause, seek, chapter change, `visibilitychange`→hidden, `pagehide` and when leaving the player. Each save writes IndexedDB **and** a synchronous `localStorage` copy; reads take the newer one (protects against a `pagehide` IDB transaction being cut short). The initial resume seek doesn't trigger a save (otherwise each reopen would rewind another 3 s).
- **Finished** = within the last 15 s **or** past 98 % → next open starts at 0. Note: for anything longer than 12.5 min the 98 % rule triggers first.
- **Continue list** finds the file again by name + size (imported items, the scanned folder, or files opened this session). Otherwise it asks to pick the file again and opens the match straight away.
- **Home stays mounted** (hidden) while the player is open so the scanned library and opened files survive.
- **Player** uses `<audio>` for audio (reliable background playback on iOS) and `<video playsinline>` for video. The element ref is kept separately because React detaches refs before unmount cleanups run; the element is paused on unmount (a detached element keeps playing otherwise).
- **Media Session**: title = file name, artist = chapter, album = folder; previous/next track = previous/next chapter; `setPositionState` kept in sync; a generated PNG cover is used as artwork.
- **PWA**: `vite-plugin-pwa` generateSW, `registerType: 'prompt'`, all built assets precached (`globPatterns`), `navigateFallback` to `index.html`. The update banner never reloads on its own.
- **No runtime network**: system fonts, inline SVG icons, bundled QR libraries. The icon is an original design (play triangle over a timeline with chapter ticks), drawn by `scripts/make-icons.mjs`.
- **VR placement**: the canvas covers the full screen, ignoring safe areas, because lens centres are placed by physical millimetres (inter-lens distance, tray-to-lens minus the SDK's 3 mm border, vertical alignment). On the actual phone (CSS screen size matches the chosen model) CSS px map to mm directly; on a desktop the canvas is letterboxed to the chosen phone's aspect as a preview. In Safari with browser bars the mapping is approximate; in standalone mode it's exact.
- **VR distortion** follows the Cardboard SDK: eye FOV = min(profile FOV, screen edge seen through the lens); the mesh maps a grid in undistorted tan-angle texture space to the screen via the inverse distortion. Fine-tune scales k1/k2 (0–150 %), shifts IPD/vertical (mm), zoom scales the scene projection only (so straight lines stay straight). "Shrink to fit" (default on) caps the virtual-screen width at 90 % of the narrowest visible half-angle — important with glasses.
- **Packs (2026-12-08, User's request: "more navigable… folders… organised by file type and say such", delete a whole pack, view online packs without downloading everything, update just the PDF)**: Home shows **Opened**, **Online packs** and **Kept in app** as one folder per pack (`components/PackView.tsx`): a zip, a folder of the opened library, a kept pack (kept items grouped by their `folder`, which for zip content is the zip's name) or an online pack. Rows are labelled by type chip — Video, Audio, Text (PDF), Quiz, Practice (HTML) — in that order, with what travels with each media file. Quizzes of a pack sit in it (from the cache, else read from the media's `.quiz.json` when opened); Home's Study list shows only quizzes that belong to no pack. Pack actions: Keep in app (everything, already-kept skipped), Save as zip (`zipPack`, all media + sidecars + documents, flat), Delete pack (all items + its cached quizzes, progress kept); per-row delete in Kept. Documents (PDF / HTML) are kept as single-file items (`importDoc`, role `media`, `isDocItem` = not media). A PDF or practice page opens alone (`components/DocViewer.tsx`, App screen `doc`). **Practice pages** run in `<iframe sandbox="allow-scripts allow-forms allow-modals" srcdoc>` (opaque origin: no access to the app's IndexedDB/token); an injected shim replaces `localStorage`/`sessionStorage` and posts changes to the app, which keeps them in `localStorage` `practice:<file name>`. **PDF ↔ media matching** (`matchPdfs`): `<base>.pdf` or `<base>` + separator + anything (`- Guion.pdf`); the longest media base wins, an exact name beats a suffixed one; audio and video of the same base share it (Kokoromake output on User's PC names it `… - Guion.pdf`). **Online packs as folders**: GitHub can't serve part of a file to a browser (api.github.com raw blobs ignore `Range`; raw.githubusercontent.com does Range but its CORS preflight with `Authorization` gets 403; checked 2026-12-08), so the Remote repo holds each pack **both ways** (User: "Folders but keep the zips as well"): `X/` (loose files) and `X.zip` side by side. `push-packs.py` keeps them in step using a local `.packs-state.json` (gitignored): a new/changed zip is unpacked into its folder (one top folder inside dropped, files the zip no longer has removed); a file changed/added/deleted in the folder rebuilds the zip (stored, flat); a folder without a zip gets one; files > 90 MiB (zips or media) are pushed as `.001…` (originals gitignored). `packsFromTree` shows `X.zip` next to folder `X` as one folder pack with `zip` attached; its download button saves the zip to the device (`saveFile`). Kept in app has **Delete all** (`deleteAllImported`, also removes leftovers in OPFS `imports/`). `packsFromTree` lists zip packs (old) and folder packs (any non-top folder with media or documents; split files joined). Tapping a file downloads only it (`fetchRemoteFile`, cached per blob SHA for the session in OPFS `remote-cache/`, cleared at next start) and opens it; sidecars download when the player asks. Keep in app downloads all and records each file's blob SHA (`kv` `remoteKeptFiles`, "repo|path" → SHA). **Update (n)** appears when files are new/changed: changed media/documents are replaced; changed sidecars (.vtt, .quiz.json, PDF) are written into the kept media items in place (`replaceSidecars`), so a corrected PDF costs only the PDF. Zip packs still work (download whole, keep). Checked in desktop Chrome with GitHub answers simulated (fake token on localhost; real pack files): list, open one PDF online (1 request), keep (cached file not re-downloaded), Update (1) after a PDF change (1 request; kept video's read-along shows the new PDF). Live node test against the converted repo passes. Not yet on an iPhone.
- **Read along (2026-12-08, User's request)**: `<name>.pdf` is a sidecar like the others (`MediaItem.getPdf`; grouped, scanned, kept in app as role `pdf`, carried in study zips). Kokoromake writes it (`skills/kokoromake/` section 8, `make_pdf.py`, fpdf2): the narrated script, A5 pages, one bookmark per chapter with the chapter's exact title, start times, V2/V3 questions in italics, the video's photos. In the player the book button (key T) toggles `components/ReadAlong.tsx`: beside the player when the window is wider than tall, below it otherwise (CSS `max-aspect-ratio: 1/1`, same query `STACKED` in Player.tsx); the player gets `padding-right/bottom` and the absolute video chrome is moved in, so it also works in PC fullscreen (the fullscreen element is the player root). Free scrolling only — it never follows playback (User: "scroll through it freely"); "Current chapter" jumps to the chapter's heading (outline XYZ destination; else the title text found on the pages; else outline order when counts match). Remembered in localStorage: `readAlong` on/off, `readSplitW`/`readSplitH`, `readZoom`, `readPos` (last spot per item id, last 50). Rendering: **pdf.js** `pdfjs-dist` legacy build (older Safari), loaded with dynamic `import()` only when the panel opens; worker is a bundled `.mjs` asset, so `globPatterns` includes `mjs` and `maximumFileSizeToCacheInBytes` is 8 MB. Pages are canvases drawn only near the view (IntersectionObserver, 150 % margin) and freed when far away, capped at 6 M pixels each for iOS canvas limits. Why pdf.js and not `<iframe src=blob.pdf>`: iOS shows only the first page of a PDF in an iframe and can't scroll it.
- **Captions — one track only**: a video can expose the sidecar `<track>` *and* subtitle tracks embedded in the MP4 (Safari shows embedded `mov_text`; Kokoromake MP4s have one). Showing all of them drew every line twice on iPhone. The player now shows exactly one: the sidecar `.captions.vtt` if present, else the first embedded subtitles/captions track; all others are `disabled`. The `<track>` has no `default` attribute (the effect sets the mode). In VR, embedded captions come from the chosen track's `activeCues`.
- **Captions are drawn by the app**, not the browser: the chosen track is `hidden` and its `cuechange` feeds a `.video-caption` overlay. Native rendering on iPhone placed lines at the bottom-right, even below the controls (cue/tx3g box geometry + the video element filling the whole stage). The overlay is centred on the visible picture (object-fit: contain maths), 6 % above its bottom edge, lifted above the controls while they're shown; font = 5.5 % of picture height (14–34 px). Only in iOS native fullscreen (`webkitbeginfullscreen`) is the track `showing`, with every cue reset to line auto / centred / size 100.
- **Pinch zoom (video, like YouTube mobile)**: maths in `lib/zoom.ts` (pure, tested); pointer handling in `Player.tsx`. Two fingers zoom 1–5× around the pinch midpoint (and pan); one finger pans while zoomed; release snaps to fit below 1.08× and onto "fill the screen" within 8 % of it. Applied as a CSS transform on the `<video>`; panning is clamped so no black gap opens inside the stage. A pinch/pan never counts as a tap (no play/pause, no double-tap skip). `.is-video .stage` has `touch-action: none` and `gesturestart` is cancelled so iOS doesn't zoom the page. "N× · Fit" pill resets. Ctrl + wheel / trackpad pinch zooms on PC. Captions follow the visible part of the zoomed picture. Zoom resets per file and is re-clamped on rotation.
- **Leaving the app during video (2026-12-03)**: User reported that on iPhone leaving the app paused the video, with no mini player and no sound. Now: (1) a **PiP button** (`requestPictureInPicture`, else WebKit `webkitSetPresentationMode`), shown only where PiP is supported; the video has `autopictureinpicture`, and Chrome gets the Media Session `enterpictureinpicture` action (auto-PiP when switching away). (2) **Background sound**: a hidden `<audio>` on the same blob URL takes over at the same position and speed when the app goes to the background: on iPhone straight away in `visibilitychange`→hidden (unless in PiP or native fullscreen); on any platform when the system pauses the video while hidden (not within 1.5 s of a user pause, not at the end). While it plays, `mediaRef` points at the `<audio>`, so the lock screen, chapters and saving drive it. Back in the app the video continues from the audio's position. iOS only lets an element start without a tap if it was started once during a tap, so the first tap/key in the player plays the hidden `<audio>` muted and pauses it. **PiP is refused in iOS Home Screen apps** (User confirmed on iPhone 2026-12-04; WebKit bug 303885, open, iOS 14.5–26.6: `webkitSupportsPresentationMode('picture-in-picture')` = false, `requestPictureInPicture()` rejects, PiP works in Safari tabs). The button now checks `pipAllowed()` per element and, when refused, explains it (Safari tab alternative; Safari and the Home Screen app don't share storage); on WebKit it calls `webkitSetPresentationMode` and reports if the mode didn't change within 1.5 s. User also confirmed on iPhone that the sound keeps playing when leaving from native fullscreen. Checked in desktop Chrome by faking `visibilityState` (hand-off, return, pause while hidden); **not yet on an iPhone**. The browser pane has no PiP, so the button wasn't seen there.
- **Speed popover on phones** (≤ 700 px): anchored to the controls bar (full width) instead of the speed button, which wraps to the second row and pushed it off-screen.
- **SBS 3D**: left half → left eye, right half → right eye, displayed at the full frame's aspect (assumes half-width SBS, the common format).
- **VR controls**: tap toggles the HUD. With head tracking: gaze dwell 1.5 s or tap while looking at a button; tap elsewhere hides the HUD. Without: tap cycles the highlight, long press (≥ 600 ms) activates; HUD auto-hides after 10 s. Desktop preview: drag to look, H/Enter/arrows/R/Esc keys. The test pattern uses the same HUD with Less / Next setting / More to fine-tune live while wearing the viewer.
- **VR Box / Bluetooth remote** (`src/vr/gamepad.ts`, polled every frame through the Gamepad API): stick / d-pad / hat axis 9 → left/right (move highlight, or prev/next chapter when the HUD is hidden; repeats while held), up = show HUD, down = hide; button 0 select, 1 back, 2/3 play-pause, 4/6 prev chapter, 5/7 next chapter, 8 recenter, 9 toggle HUD. Keyboard and remote share one action map (`handleAction`). After a remote/keyboard move, gaze doesn't take over the highlight for 4 s. Remotes in iOS/music mode send media keys, which reach the player's Media Session handlers (play/pause, chapters). Not tested with a real remote; iOS Safari may not expose cheap HID remotes in game mode.
- **Default phone** is the iPhone 13 Pro screen (the `iphone-12` table entry, same panel) until User picks another; set in `vr/store.ts` `loadConfig`.
- **SW update during VR / playback**: only on the user's "Reload" tap.
- **Viewer profile protobuf**: field numbers 1 vendor, 2 model, 3 screen_to_lens, 4 inter_lens, 5 FOV (packed floats), 6 tray_to_lens, 7 distortion (packed floats), 10 has_magnet, 11 vertical_alignment, 12 primary_button; unknown fields (incl. fixed64) skipped. The View-Master test vector has `has_magnet = false` (field 10 = 0).
- `g.co/cardboard` → built-in Cardboard v1 profile (Cardboard SDK values: 42 mm, 60 mm, 40°, k = 0.441, 0.156). Other short links get instructions (they can't be resolved offline / through CORS).

- **Kokoromake skill**: the up-to-date copy is `skills/kokoromake/SKILL.md` (from 2026-12-08, with the read-along PDF step). User's claude.ai plugin still has the older version until User uploads this one.
- **Quiz system (2026-12-03; phases 1, 2, 4 built)**: `docs/QUIZ.md`. Sidecar `<name>.quiz.json` (versioned, progress keyed by the quiz's own `id` + item id), Leitner 5 boxes, hand-written expression evaluator (no `eval`), in-video modes Off / End of chapter / Checkpoints + Must answer / Can skip. Skills that make the files: `skills/quizmake/`, `skills/study/` (copies installed in User's personal `~/.claude/skills/`).

## Browser-support findings (checked November 2026)

- **OPFS writes on Safari/WebKit**: `FileSystemFileHandle.createWritable()` / `FileSystemWritableFileStream` first shipped in **Safari 26** (WebKit bugs 254726, 283841, 284735; MDN BCD lists Safari 26). Older Safari (15.2+) only allows OPFS writes through `createSyncAccessHandle()` **in a worker**. Chrome/Edge support `createWritable()` on the main thread.
  → `importStore.ts` detects: `createWritable` on the main thread → `createSyncAccessHandle` in `opfsWorker.ts` → IndexedDB Blob fallback. The chosen backend is shown under "Kept in app".
  Sources: <https://bugs.webkit.org/show_bug.cgi?id=254726>, <https://bugs.webkit.org/show_bug.cgi?id=231706>, <https://caniuse.com/mdn-api_filesystemwritablefilestream>.
- **Screen Wake Lock in iOS standalone (home-screen) web apps**: supported by Safari since 16.4, but it **did not work in home-screen apps until iOS 18.4**, where Apple fixed it (WebKit bug 254545). On iOS < 18.4 in standalone mode the screen may dim in VR; the app requests the lock anyway and re-acquires it when the page becomes visible again.
  Sources: <https://bugs.webkit.org/show_bug.cgi?id=254545>, <https://progressier.com/pwa-capabilities/screen-wake-lock>.
- iOS: no `BarcodeDetector` → bundled jsQR. `DeviceOrientationEvent.requestPermission()` must be called from a tap and needs HTTPS. No `screen.orientation.lock()` for web apps → "Turn your phone to landscape" screen. No element fullscreen for non-video elements on iPhone → `webkitEnterFullscreen()` on the video.
- iOS can't play WebM/OGG/MKV; the app says so instead of failing silently.

## Tests

`npm test` runs:
- `tests/chapters.test.ts` — every parser against every fixture (titles with `;`, `=`, `#`, accents, ñ, em dash; times to the millisecond), moov-at-end without whole-file reads, priority order, VTT edge cases.
- `tests/resume.test.ts` — resume key, finished rules, rewind, previous/next chapter logic.
- `tests/zip.test.ts` — CRC-32 check value, zips written by Python (stored, deflated, ZIP64 local headers, UTF-8 names, junk skipped) read byte-exact, zip → grouped media item, write→read round trip. App-written zips also checked once with Python `testzip()` and .NET `ZipFile` (2026-12-03).
- `tests/remote.test.ts` — tree → packs (split parts, gaps, case), repo format; with `REMOTE_TEST_TOKEN` set (e.g. `$env:REMOTE_TEST_TOKEN = gh auth token`) also live: list House-of-Piety/Remote (the `Sample` folder pack), download one file of it byte-exact, join parts, bad token message. `tests/zip.test.ts` also covers PDF name matching (`- Guion.pdf`, longest name wins).
- `tests/vr.test.ts` — both viewer test vectors (every field), URL variants, export→import round trip, unknown fields, short links, distortion inverse (< 0.001), iPhone 13 Pro lens-centre placement, FOV clipping, mesh halves, shrink-to-fit, QR PNG decoding.

Fixtures in `tests/fixtures/` are generated by the scripts and committed (a few KB each).

## Known limits / not verified here

- Read along checked in desktop Chrome (wide, phone portrait and landscape sizes, divider drag, zoom, jump, free scroll during playback); not yet on an iPhone.

- Not yet verified on a real iPhone: use `docs/IPHONE_TEST.md`. VR 60 fps on iPhone 13 Pro is the design target (video uploaded straight from the `<video>` element with `requestVideoFrameCallback`, ~1.2× eye buffers) but has only been run in desktop Chrome.
- Build-time `npm audit` reports moderate issues in `workbox-build`'s `minimatch` (dev dependency only, not shipped).
