# Tab sources

Source PDFs for personal practice tabs live here. PDF files are git-ignored; the player only reads the generated JSON in `public/tabs`.

## Import workflow

1. Put the source PDF in this directory with a short, lowercase filename.
2. Transcribe its TAB staff for string/fret positions and its standard notation for onset and duration. String `0` is always the top printed line.
3. Write `public/tabs/<slug>.json` using the schema in `src/types.ts`.
4. Add the tab to `public/tabs/index.json`.
5. Run `npm test`. `src/lib/publicTabs.test.ts` validates every listed player file, including string ranges, positive durations, sorted events, and same-string overlap rules.

For music generated from a constant tempo, `start = beatIndex * (60 / bpm)` and `duration = durationInBeats * (60 / bpm)`. Check the result against the actual recording: printed tempo, pickup bars, intros, and tempo drift can require a recording-specific offset or timing adjustment.
