# Chord Staff

A browser-based template editor for chord sheets. Place chords, individual notes, or rests on multi-line staves, pick a key from the Circle of Fifths, and hear the result through a built-in synth. Designed for solo practice and for live teacher/student sessions.

**Live:** https://garyfimo.github.io/chord-staff/

## Features

### Editing
- **Three edit modes.** Switch between **Chords** (place a chord on a measure from a root + quality picker), **Notes** (click the staff at a line or space to drop individual noteheads), and **Rests** (click to place rests).
- **Multiple events per measure.** Mix durations freely — e.g. two halves, four quarters, a dotted half + quarter — up to the measure's capacity.
- **Durations.** Whole, half, quarter, eighth, plus a dotted modifier (×1.5).
- **Accidentals.** Flat, natural, sharp. Natural inherits from the key signature, so placing on the F line in G major gives F♯ by default.
- **Multiple staff lines (systems).** Each line has its own time signature and measure count. Add treble lines or paired-staff piano lines on demand.
- **Piano lines.** Treble + bass staves with their own bass-staff key signature override.
- **Key signatures via the Circle of Fifths.** Click a key to apply it; the panel shows the diatonic chords and dominant for quick reference.
- **Pitch tooltip on hover (Notes mode).** Move the cursor over a staff and a floating label shows exactly what pitch would be placed at that Y position — key-signature-aware.

### Playback
- **Built-in synth.** Six voices: Piano, Electric piano, Organ, Strings, Harpsichord, Choir.
- **Tempo markings.** Pick an Italian tempo term — Larghissimo through Prestissimo, all 20 canonical markings — or fine-tune BPM directly (20–240).
- **Metronome.** Toggle a click track that accents the downbeat and ticks on every notated beat of the time signature; scheduled on the same AudioContext timeline as the music so it can't drift.
- **MIDI input.** Plug in a MIDI device and play live through the current synth voice.
- **Sequential playback across lines.** Press Play and all systems run end-to-end; the currently-sounding event is highlighted.

### Files & sharing
- **Save as PNG** or **Copy image** of the rendered sheet.
- **Export JSON / Import JSON** to move templates between browsers or back up your work.
- **Teacher / Student sessions.** Teachers sign in with Google to open a shared session; students join via a link and follow along in real time (Firebase Firestore sync). Solo mode needs no sign-in — everything stays in local storage.

### Look & feel
- Editorial, music-publication aesthetic — manuscript-paper surface, inked serif chord labels, deep claret accent.
- Light and dark themes, auto-matched to `prefers-color-scheme`.
- Responsive layout; staves scroll horizontally when space is tight.

## Running locally

No build step — it's three static files (`index.html`, `app.js`, `styles.css`) plus Firebase and Google Fonts loaded from CDN.

```sh
python3 -m http.server 8731
# then open http://127.0.0.1:8731/
```

Any static file server works. Opening `index.html` directly via `file://` mostly works but can misbehave on Safari and for some Firebase features, so a local server is recommended.

## Deployment

Deployed via **GitHub Pages** from the `main` branch at the repository root. Every push to `main` triggers an automatic rebuild — no separate deploy command.

## Project layout

```
index.html    # markup + script/stylesheet includes
app.js        # all behavior: rendering, playback, MIDI, sessions, export
styles.css    # design tokens + layout + components
```

## License

© garyfimo
