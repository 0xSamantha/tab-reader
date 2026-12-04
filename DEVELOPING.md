# Developing

Manual workflow for working on this project without an AI assistant.

## Commands

```bash
npm run dev          # Vite dev server → http://127.0.0.1:5173
npm test             # vitest — validates code AND every tab in public/tabs
npm run build        # tsc --noEmit && vite build (run before you stop)
npm run music-bridge # Apple Music bridge on 127.0.0.1:8787
npm run extract-tab -- <file.pdf> <file.import.json>  # fills `events` from the PDF automatically
npm run generate-audio  # regenerates the demo mp3s in public/audio
```

If `npm run dev` fails with `vite:command-lock`, another instance is already running — either use it or start with `npm run dev -- --bypass-lock`.

## Project layout

```
public/tabs/index.json     manifest (list of tabs the player can load)
public/tabs/<slug>.json    one file per tab (schema below)
public/audio/<file>.mp3    local audio files referenced by audioUrl
tab-sources/               source PDFs (git-ignored) + *.import.json handoff files
scripts/music-bridge.mjs   local HTTP bridge that runs AppleScript against Music.app
scripts/import-tab.mjs     turns a .import.json into a public tab + manifest entry
src/App.tsx                all state and wiring (player, Music mode, gestures, auto-match)
src/types.ts               Tab / TabEvent schema
src/lib/validateTab.ts     the validator (rules enforced at runtime)
src/lib/publicTabs.test.ts validates every manifest tab on `npm test`
src/lib/trackMatch.ts      title matching for Apple Music
src/lib/gesture.ts         gesture zones and seek/skip math
src/lib/useMotionGate.ts   camera + motion detection + zone dwell logic
src/components/            Controls, CameraPreview, TabView, ui
```

## Adding a tab by hand

1. Put the source PDF in `tab-sources/<syourelug>.pdf` (git-ignored).
2. Transcribe it into `public/tabs/<slug>.json`:

```json
{
  "id": "my-song",
  "title": "My Song",
  "artist": "The Artist",
  "instrument": "bass",
  "tuning": ["G", "D", "A", "E"],
  "audioUrl": "/audio/my-song.mp3",
  "musicTrack": "My Song",
  "bpm": 134,
  "beatsPerBar": 4,
  "events": [
    { "start": 0, "duration": 0.4478, "string": 2, "fret": 3 },
    { "start": 0.8955, "duration": 0.4478, "string": 2, "fret": 5 }
  ]
}
```

3. Add the tab to `public/tabs/index.json`:

```json
{ "id": "my-song", "title": "My Song", "file": "my-song.json", "musicTrack": "My Song" }
```

4. Run `npm test`. It fails with a specific message until the tab is valid, and it also fails if a file in `public/tabs` is missing from the manifest (or vice versa).
5. Refresh the browser (the manifest is fetched once on page load) and check the highlight against the recording by ear.

### Tab schema rules

| Field | Rule |
| --- | --- |
| `start` | seconds from the beginning of the recording, ≥ 0 |
| `duration` | seconds the note stays lit, > 0 |
| `string` | integer, **0 = top printed line**, must be `< tuning.length` |
| `fret` | integer ≥ 0 (open string = 0) |
| events | sorted by `start`; **no two events may overlap on the same string** |
| chords | separate events sharing the same `start` on different strings |
| `beatsPerBar` | integer 1–16 |
| `tuning` | open-string names, **top printed line first** (guitar: `["E","B","G","D","A","E"]`, bass: `["G","D","A","E"]`) |
| `audioUrl` | `/audio/<file>.mp3`; may be omitted/empty **only if** `musicTrack` is set |
| `musicTrack` | exact Apple Music track title (see matching rules below) |
| `id` / `title` | must equal the manifest entry |

Any validation error rejects the whole file — fix everything before it loads.

### Converting beats to seconds

For constant-tempo material: `start = beatIndex * (60 / bpm)`, `duration = durationInBeats * (60 / bpm)`.

Printed tempo is a starting point only. Pickups, intros, tempo drift, and edits mean you must align against the actual recording by ear. The app highlights whatever `start` you give it — there is no automatic offset, so adjust the numbers, not the app.

## Import workflow (PDF + handoff file)

1. Put the source PDF in `tab-sources/<slug>.pdf`.
2. Create `tab-sources/<slug>.import.json` with metadata plus an `events` array (see `tab-sources/roxanne.import.json` for the template):

```json
{
  "sourcePdf": "tab-sources/roxanne.pdf",
  "id": "roxanne-bass",
  "title": "Roxanne",
  "artist": "The Police",
  "instrument": "bass",
  "tuning": ["G", "D", "A", "E"],
  "musicTrack": "Roxanne",
  "bpm": 134,
  "beatsPerBar": 4,
  "output": "public/tabs/roxanne-bass.json",
  "outputManifestEntry": { "id": "roxanne-bass", "title": "Roxanne", "file": "roxanne-bass.json", "musicTrack": "Roxanne" },
  "events": [ { "start": 0, "duration": 0.45, "string": 2, "fret": 0 } ]
}
```

3. Run `npm run import-tab tab-sources/roxanne.import.json`. It writes the tab file, upserts the manifest entry, and runs `npm test`.
4. Check timing by ear in the app.

This file format is what to hand to a cheap model along with the PDF: ask it to fill in `events`, then run the import command. `npm test` catches anything the model gets wrong (string ranges, overlaps, sorting, id/title mismatches).

## Apple Music mode

- `npm run music-bridge` must be running; the app talks to `http://127.0.0.1:8787` and refuses any other origin.
- First command triggers a macOS **Automation permission** prompt for Music — allow it once.
- Env overrides: `MUSIC_BRIDGE_PORT`, `MUSIC_BRIDGE_HOST`, `MUSIC_GAP_MS` (default 5000 ms).
- Gestures in Music mode: left = previous track + play, center = play/pause, right = pause → 5 s gap → next track + play.
- The bridge serializes commands (busy requests get 429) and `/status` reports the current track.
- The tab's highlight follows the **Music playback position** (`musicClockRef` + rAF), not the local audio element.

### Tab ↔ track matching (`src/lib/trackMatch.ts`)

- Matching compares `musicTrack` first, then `title`, after normalization: lowercase, strip `(…)`/`[…]`, `feat. …`, and the words `remaster(ed) official video audio lyrics visualizer version live`.
- A shorter name matches a longer one if it is ≥ 6 chars and contained in it (so `Roxanne` matches `Roxanne - Remastered 2017`).
- Put `musicTrack` in **both** the tab JSON and the manifest entry — the manifest is what the auto-loader searches before fetching a tab.
- **Auto-match tabs** (default on): loads the matching tab automatically; if none matches, the tab area shows a "Music only" card instead.
- **Music only**: force the tab hidden even when a track matches.
- Turn Auto-match off to browse whichever tab is selected regardless of the song.

## Gestures / camera

- Zone band: top of the frame, `x 8%–92%`, `y 5%–39%`, split into left / center / right thirds (`src/lib/gesture.ts`).
- A zone fires after 220 ms dwell, then a 500 ms cooldown; the camera preview shows the live band and picking region (draggable).
- Settings live in Controls: **Gesture zones**, **Camera preview**, **Motion gate**, **Gesture step** (local seek amount), **Motion sensitivity**.
- Local (non-Music) transport: left/center/right act as rewind / pause / forward using **Gesture step** seconds.

## Testing

- Vitest, no config to learn: colocated `*.test.ts` files, run with `npm test`.
- `src/lib/publicTabs.test.ts` is the tab safety net — it validates every manifest entry (string range, positive durations, sorted, no same-string overlap, `id`/`title`/`musicTrack` match) and fails on unlisted JSON files in `public/tabs`.
- `npm run build` typechecks; run both before finishing.

## Gotchas

- String indices are **0-based from the top printed line**, not the low string.
- Times are **seconds**, not beats or ticks.
- Editing `public/tabs/index.json` requires a **page refresh** (fetched once at startup).
- Never leave an extra JSON file in `public/tabs/` without a manifest entry — the test fails on purpose.
- `audioUrl` may only be empty when `musicTrack` is present; a tab with neither is rejected.
- For a Music-only tab you do **not** need an audio file.
