# tools/

Scripts that sit alongside the web app but aren't part of it.

## `sheet_to_json.py`

Converts a sheet-music image (JPG, JPEG, PNG, or PDF) into the Chord Staff JSON
import format. Pipeline:

```
input image  ─►  Audiveris (OMR)  ─►  MusicXML  ─►  sheet_to_json.py  ─►  Chord Staff JSON
```

After running it, open the Chord Staff web app and go to **File → Import JSON**.

### Install Audiveris

Audiveris is a free, open-source Java OMR engine. It isn't bundled with this
repo — install it once, then the script will find it automatically.

- **Download:** https://github.com/Audiveris/audiveris/releases
- **Requires:** Java 17+ (`java -version` to check)
- **macOS:** no official installer; build from source with `./gradlew build` or
  use the community-maintained builds linked from the Audiveris wiki
- **Linux:** `.deb` packages on the releases page
- **Windows:** `.exe` installer on the releases page

Make sure the launcher is on `PATH`, or export its location:

```sh
export AUDIVERIS_BIN=~/Audiveris/bin/Audiveris
```

### Usage

```sh
# Image or PDF: runs OMR then converts to JSON
python3 tools/sheet_to_json.py score.jpg  -o score.json
python3 tools/sheet_to_json.py score.pdf  -o score.json

# Already have MusicXML (from MuseScore, Finale, Sibelius, etc.)?
# Skip OMR entirely and convert directly:
python3 tools/sheet_to_json.py score.mxl  -o score.json
python3 tools/sheet_to_json.py score.xml  -o score.json
```

### Options

| Flag | Default | Notes |
| --- | --- | --- |
| `-o FILE` | stdout | Output JSON path |
| `--name TEXT` | `<movement-title>` or `<work-title>` from the score, else input filename | Sheet name shown in the app |
| `--tempo N` | `<sound tempo>` from the score, else `100` | BPM stored in the payload |
| `--per-system N` | `4` | How many measures per visual line in the imported sheet |
| `--keep-musicxml FILE` | — | Also save the intermediate MusicXML (useful when debugging OMR surprises) |

### What the converter preserves

- **Key signature** (sharps or flats from `<fifths>`).
- **Time signature** (`<beats>/<beat-type>`). Chord Staff only supports
  2/4, 3/4, 4/4, 6/8, 5/4, and 3/8 — anything else (2/2, 12/8, 9/8, 7/8, etc.)
  is coerced to 4/4 with a stderr warning. Edit the output JSON manually if
  you want to try the imported sheet in a different signature.
- **Pitches** — mapped to Chord Staff's diatonic position per clef, with any
  accidental (sharp / flat / double) stored on the note.
- **Durations** — whole, half, quarter, eighth. Finer values (16th and below)
  are coerced to eighth with a warning on stderr; coarser values (breve, long)
  are coerced to whole.
- **Dots** — `<dot/>` becomes `dotted: true`.
- **Rests** — one `kind: 'rest'` event per `<rest/>`.
- **Chord stacks** — consecutive `<note><chord/>` siblings fold into a single
  `kind: 'notes'` event, matching Chord Staff's per-measure polyphony schema.
- **Piano grand staff** — any part with `<staves>2</staves>` becomes a Chord
  Staff `kind: 'piano'` system (treble + bass).
- **Title and tempo** — pulled from `<movement-title>`/`<work-title>` and the
  first `<sound tempo>` encountered.

### What it drops

Sheet-music features that Chord Staff doesn't model are silently ignored:
grace notes, ties, slurs, beams, fingering numerals, lyrics, articulations,
dynamics, voice ids, and multiple voices per staff (notes land in document
order on whichever staff they're tagged for).

### Tips for the best results

- **Clean scans beat phone photos.** Audiveris is sensitive to skew, shadows,
  and low contrast. If you must photograph a page, straighten and crop it
  first.
- **Crop out non-music regions.** The top block of your example (prose text,
  rhythm-exercise snippets) will confuse any OMR. Crop to the actual piece
  before converting.
- **One piece per run.** If a PDF has multiple pieces, split it first; each
  conversion treats the whole input as one sheet. Audiveris may also segment
  a single multi-page PDF into several MusicXML files — if it does, the script
  warns on stderr, uses the first, and names the ones it skipped so you can
  re-run on each with `--keep-musicxml` and pass the saved `.mxl` back in.
- **MusicXML from another editor is the fastest path.** If you already use
  MuseScore, open the score and `File → Export → MusicXML (.mxl)`, then pass
  that `.mxl` to the script — you skip the OMR step, which is where almost all
  the mistakes live.

### Known limitations

- Rhythms finer than an eighth note are coerced to eighth (Chord Staff doesn't
  model 16ths or smaller).
- Multiple voices on the same staff collapse into one voice in document order.
- Pickup measures and anacrusis aren't detected — the script emits what the
  OMR gives it; you may need to trim rests in the first measure manually.
- Chord Staff's `fitSystemDurations` will shrink notes that overflow a measure
  on import, so slightly-wrong rhythms will still produce a valid sheet rather
  than an error.
