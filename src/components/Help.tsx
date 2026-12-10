import { Icon } from './Icons';

export function Help({ onClose }: { onClose: () => void }) {
  return (
    <div className="page help">
      <header className="page-top">
        <button className="icon-btn" onClick={onClose} aria-label="Back">
          <Icon name="back" />
        </button>
        <h1>Help</h1>
      </header>

      <section>
        <h2>What it does</h2>
        <p>
          Chapter Player plays audio and video files from your device, shows their chapters, and always resumes where you left off.
          Nothing is uploaded: files stay on your device, and the app works with no internet after the first visit.
        </p>
      </section>

      <section>
        <h2>Supported formats</h2>
        <ul>
          <li>
            <b>Everywhere:</b> M4B, M4A, MP4, M4V, MP3, AAC, WAV.
          </li>
          <li>
            <b>PC only (Chrome/Edge):</b> WebM, OGG/Opus, and many MKV files. iPhone can't play WebM, OGG or MKV.
          </li>
          <li>
            <b>Chapters</b> come from, in order: a <code>name.chapters.vtt</code> file next to the media, chapters embedded in M4B/MP4
            (Nero or QuickTime), or ID3 chapters in MP3. Without any, the file still plays and shows “No chapters”.
          </li>
          <li>
            <b>Captions:</b> a <code>name.captions.vtt</code> file shows as a transcript line for audio, or as captions on video. Subtitles embedded in an
            MP4 are shown on iPhone when there is no .vtt file; if there is one, only the .vtt is shown (never both).
          </li>
          <li>
            <b>Quiz:</b> a <code>name.quiz.json</code> file (made by the quizmake skill) adds flashcards and questions. Pick it together with
            the media.
          </li>
          <li>
            <b>Read along:</b> a <code>name.pdf</code> file (Kokoromake makes one with the narrated text) adds a book button to the player. It
            shows the PDF beside the video (below it when the screen is upright); drag the bar between them to resize, scroll freely, and use
            “Current chapter” to jump to the part that is playing. Key: T. A PDF named <code>name - Guion.pdf</code> (anything after the
            media's name) works too. Tap the Text row of a pack to read the PDF on its own.
          </li>
          <li>
            <b>In any PDF:</b> pinch with two fingers to zoom (Ctrl + wheel on PC; tap the % to go back to page width). The ribbon button
            bookmarks the page; the list button shows your bookmarks and notes and jumps to them. The pen button opens Highlight,
            Underline and Note with four colours: drag over the text (it snaps to the lines) or tap where a note goes; two fingers still
            scroll and zoom. Tap a mark to add a note to it, change its colour or delete it. All of it stays on this device, for that PDF
            (by name and size), beside the player and on its own.
          </li>
          <li>
            <b>Practice:</b> a <code>.html</code> practice page in a pack opens inside the app, walled off from the rest of it. Its progress is
            kept on this device.
          </li>
        </ul>
      </section>

      <section>
        <h2>Quiz and Study</h2>
        <ul>
          <li>
            <b>During playback:</b> the quiz button at the top of the player sets when questions appear: Off, at the end of each chapter, or
            at checkpoints right after the narration explains something. “Must answer” hides the Skip button. A wrong answer offers
            “Rewind to explanation”.
          </li>
          <li>
            <b>Study</b> (from the quiz button, or the Study list on the home screen) works without the video. Each random round picks a new
            set of questions and shuffles them and their answers; due questions and ones you got wrong come up more often. Flashcards
            are graded Again / Hard / Good / Easy, which sets when they come back (spaced repetition).
          </li>
          <li>Progress is saved on this device only; it isn't shared between devices or people.</li>
        </ul>
      </section>

      <section>
        <h2>Getting files onto the iPhone</h2>
        <ol>
          <li>Put the files in iCloud Drive or OneDrive on the PC (or AirDrop them and save to Files).</li>
          <li>On the iPhone, tap “Open file(s)”, browse to the folder in the Files picker, and select the media file and its .vtt files together.</li>
          <li>If .vtt files are greyed out, use “Pick any file type”.</li>
          <li>
            <b>Leaving the app during a video:</b> the sound keeps playing (lock-screen controls work) and the video picks up from there
            when you come back. For a floating mini player, tap the picture-in-picture button before you leave. On iPhone this only works in a Safari tab: Apple doesn’t allow it in apps added to the Home Screen (the sound still keeps playing there).
          </li>
          <li>
            A <b>study .zip</b> (media + .vtt + .quiz.json inside) can be picked on its own: the app reads it in place, no unzipping
            needed. The ⤓ button on a file saves it with its .vtt and quiz files as one .zip (PC: Save dialog; phone: share sheet → Save
            to Files). Zips are stored without compression so big videos open instantly.
          </li>
          <li>
            <b>Online packs:</b> study packs can also live in a private GitHub repo. Tap “Connect a repo”, enter it as owner/name and
            paste a fine-grained token that can only read that repo (Contents: Read-only). The token stays on this device. Each pack
            shows its files without downloading anything: tap one to open it online (only that file is downloaded, until you close the
            app), or “Keep in app” to download the whole pack so it works offline. The download button next to a pack saves it as one zip to your device instead. When a file of a kept pack changes on GitHub (say a
            corrected PDF), the pack shows “Update”, which downloads just the changed files. Big files stored as .001/.002 parts are
            joined automatically. The app only downloads; it never uploads anything.
          </li>
          <li>For files in OneDrive, make sure they're downloaded (“Keep offline”) or the picker has to fetch them first.</li>
        </ol>
      </section>

      <section>
        <h2>Keep in app</h2>
        <p>
          On iPhone, the app can't reopen a file from Files by itself. “Keep in app” copies the file (and its .vtt files) into the app's
          private storage, so it reopens with one tap, even offline and after iOS closes the app. A pack (a zip or folder) is kept as one
          folder, its files labelled Video, Audio, Text, Quiz and Practice; the bin next to the pack deletes all of it, the bin on a row only
          that file, and “Delete all” empties it. A pack's source material (its “Source - …” subfolder) is under the pack's Source tab: the marked source PDF first, then the original files; PDFs, images and text open in the app, other files can be saved to the device. Files that aren't kept show “Pick the file again to resume” in the Continue list; once you pick the file, it jumps
          straight to your saved spot.
        </p>
      </section>

      <section>
        <h2>Background and lock screen</h2>
        <p>
          Audio keeps playing with the screen locked or the app in the background, and the lock screen / AirPods buttons skip between
          chapters. Video pauses when the app goes to the background on iPhone; that's how iOS works and is expected.
        </p>
      </section>

      <section>
        <h2>Keyboard (PC)</h2>
        <table className="keys">
          <tbody>
            <tr><td><kbd>Space</kbd></td><td>Play / pause</td></tr>
            <tr><td><kbd>←</kbd> <kbd>→</kbd></td><td>Back / forward 10 s</td></tr>
            <tr><td><kbd>Shift</kbd>+<kbd>←</kbd> <kbd>→</kbd></td><td>Previous / next chapter</td></tr>
            <tr><td><kbd>↑</kbd> <kbd>↓</kbd></td><td>Volume</td></tr>
            <tr><td><kbd>[</kbd> <kbd>]</kbd> <kbd>=</kbd></td><td>Slower / faster / normal speed</td></tr>
            <tr><td><kbd>F</kbd> <kbd>M</kbd> <kbd>C</kbd></td><td>Fullscreen / mute / chapters</td></tr>
            <tr><td><kbd>Esc</kbd></td><td>Close panels</td></tr>
          </tbody>
        </table>
        <p className="muted small">
          On iPhone: double-tap the left or right third of a video to skip 10 s. Pinch a video to zoom in (drag with one finger to
          look around, pinch in or tap “Fit” to go back). On PC: Ctrl + mouse wheel zooms.
        </p>
      </section>

      <section>
        <h2>VR mode (Cardboard-style viewer)</h2>
        <ol>
          <li>
            <b>Import your viewer.</b> Open VR viewer settings (the headset icon) and scan the QR code printed on your viewer, pick a photo
            of it, or paste its address. You get the same lens settings the Google Cardboard app uses. Short links (goo.gl/…) can't be read
            offline: open them in Safari while online, copy the final <code>google.com/cardboard/cfg?p=…</code> address and paste it.
          </li>
          <li>
            <b>Check the phone model</b> (iPhone 13 Pro is chosen by default) so the lens maths knows the real screen size, or calibrate
            with a bank card.
          </li>
          <li>
            <b>Fine-tune</b> while wearing the viewer: use the test pattern and adjust lens spacing, vertical offset, distortion and screen
            size until lines look straight and both edges are visible. If you wear glasses, use “Shrink to fit”.
          </li>
          <li>
            In the player, tap the headset icon. Turn the phone to landscape and put it in the viewer. Tap the screen (or press the viewer
            button) to show the controls; look at a button for 1.5 s or tap while looking at it. AirPods and lock-screen buttons keep
            working.
          </li>
          <li>
            <b>VR Box / Bluetooth remote:</b> in game-controller mode, the stick moves between buttons (or changes chapter when the
            controls are hidden), the trigger/A shows the controls and presses the highlighted button, B hides them, X/Y play or pause,
            the shoulder buttons change chapter, Start shows or hides the controls and Select recenters. In iOS / music mode the remote's
            play and next/previous buttons work like AirPods (play/pause and chapters). Volume buttons only change the volume. Safari on iPhone
            may not see a cheap remote in game mode: if nothing reacts, switch the remote to its iOS / music mode.
          </li>
        </ol>
      </section>

      <section>
        <h2>About</h2>
        <p className="muted">
          Chapter Player version {__APP_VERSION__}. No accounts, no tracking, no network requests after install.
        </p>
      </section>
    </div>
  );
}
