# Inkling – letter practice

Trace and write English, Tamil, Hindi, Telugu, Kannada, Malayalam and Marathi letters with a finger. No build step, no backend.

```bash
npm start      # http://localhost:5173  (node serve.js)
npm test       # grading tests (node --test)
```

| Path | What |
|---|---|
| `js/main.js` | Router + screens (home, letter grid, practice, settings, stroke editor) |
| `js/board.js` | The writing square: input, trace/write/edit modes, "Show me" animation, painting |
| `js/scoring.js` | Aligns the child's ink to the letter and grades 0–3 stars; finds missing/reversed/out-of-order lines |
| `js/glyph.js` | Draws letters from the font and thins them to a centre-line (used when a letter has no stroke data) |
| `js/geometry.js` | Polyline helpers (resample, bounds, simplify, nearest point) |
| `js/alphabets.js` | Letter sets and example words |
| `js/strokes-en.js` | Authored stroke order for A–Z |
| `js/store.js` / `js/speech.js` | Local storage (progress, settings, custom strokes, voice clips) and text-to-speech |

**Adding stroke order:** Settings → Stroke editor → draw each stroke in order → Save. Export/import as JSON to move it between devices.

To install on a phone, host the folder on any static host (it must be served over HTTPS) and use "Add to Home Screen".
