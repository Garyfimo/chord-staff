#!/usr/bin/env python3
"""
sheet_to_json.py — Convert a sheet-music image (JPG/JPEG/PNG/PDF) into the
Chord Staff JSON import format.

Pipeline:  input image  ─►  Audiveris (OMR)  ─►  MusicXML  ─►  this script  ─►
Chord Staff JSON (ready for File → Import JSON in the web app).

You can also skip the OMR step by passing an .xml or .mxl file directly.

Install Audiveris once (not bundled, free, open source):
  https://github.com/Audiveris/audiveris/releases
Then either put its launcher in PATH, or set AUDIVERIS_BIN to the launcher.

Usage:
  python3 tools/sheet_to_json.py input.jpg -o out.json
  python3 tools/sheet_to_json.py score.pdf -o out.json --name "My Piece" --tempo 120
  python3 tools/sheet_to_json.py score.mxl -o out.json       # skip OMR
"""
from __future__ import annotations

import argparse
import json
import os
import shutil
import subprocess
import sys
import tempfile
import zipfile
from datetime import datetime, timezone
from pathlib import Path
from xml.etree import ElementTree as ET


# ---------------------------------------------------------------------------
# Audiveris wrapper
# ---------------------------------------------------------------------------
def find_audiveris() -> str | None:
    """Locate the Audiveris launcher via (in order): $AUDIVERIS_BIN, PATH,
    then a handful of common install locations. Returns None if not found."""
    env = os.environ.get("AUDIVERIS_BIN")
    if env and Path(env).exists():
        return env
    which = shutil.which("audiveris") or shutil.which("Audiveris")
    if which:
        return which
    for candidate in (
        Path.home() / "Audiveris" / "bin" / "Audiveris",
        Path("/opt/Audiveris/bin/Audiveris"),
        Path("/Applications/Audiveris.app/Contents/MacOS/Audiveris"),
    ):
        if candidate.exists():
            return str(candidate)
    return None


def run_audiveris(audiveris_bin: str, input_path: Path, output_dir: str) -> Path:
    """Invoke Audiveris in headless batch mode and return the exported .mxl
    (compressed MusicXML) file. Raises SystemExit on failure."""
    cmd = [
        audiveris_bin,
        "-batch",
        "-export",
        "-output", output_dir,
        "--",
        str(input_path),
    ]
    print(f"$ {' '.join(cmd)}", file=sys.stderr)
    result = subprocess.run(cmd, capture_output=True, text=True)
    if result.returncode != 0:
        sys.stderr.write(result.stdout)
        sys.stderr.write(result.stderr)
        raise SystemExit(f"Audiveris exited with code {result.returncode}")

    # Audiveris writes <stem>.mxl (and a .omr project file). Prefer a file
    # whose stem matches the input, in case the directory has leftovers.
    want_stem = Path(input_path).stem
    def _rank(p: Path) -> int:
        return 0 if p.stem == want_stem else 1
    mxls = sorted(Path(output_dir).rglob("*.mxl"), key=_rank)
    if mxls:
        _warn_on_multi_output(mxls)
        return mxls[0]
    xmls = [p for p in Path(output_dir).rglob("*.xml") if p.name != "container.xml"]
    if xmls:
        xmls = sorted(xmls, key=_rank)
        _warn_on_multi_output(xmls)
        return xmls[0]
    raise SystemExit("Audiveris produced no MusicXML output")


def _warn_on_multi_output(files: list[Path]) -> None:
    """Audiveris can split a single input into several MusicXML files — most
    commonly on multi-page PDFs that its segmentation treats as separate
    sheets, or on scores with multiple movements. We only use the first;
    name the rest on stderr so the user isn't silently losing music."""
    if len(files) <= 1:
        return
    chosen = files[0].name
    skipped = ", ".join(p.name for p in files[1:])
    print(
        f"WARN: Audiveris produced {len(files)} MusicXML files; using {chosen} "
        f"and skipping: {skipped}.\n"
        f"      To process the rest, re-run this script with --keep-musicxml "
        f"on the originals and pass each .mxl in separately.",
        file=sys.stderr,
    )


# ---------------------------------------------------------------------------
# MusicXML reader
# ---------------------------------------------------------------------------
def _find_rootfile_path(container_root: ET.Element) -> str | None:
    """Pull the <rootfile full-path="..."> target out of a container.xml root.
    Different MusicXML writers emit container.xml with or without the OPC
    namespace, with or without full-path, and sometimes with href instead —
    try each variant before giving up."""
    # Namespaced (OPC/OCF spec)
    rf = container_root.find(
        ".//{urn:oasis:names:tc:opendocument:xmlns:container}rootfile"
    )
    # Un-namespaced (seen in the wild, including some Audiveris builds)
    if rf is None:
        rf = container_root.find(".//rootfile")
    if rf is None:
        return None
    return rf.get("full-path") or rf.get("href")


def read_musicxml(path: Path) -> ET.Element:
    """Return the parsed MusicXML root element from either an .xml file or a
    compressed .mxl (ZIP container).

    .mxl discovery strategy, in order:
      1. META-INF/container.xml with a <rootfile full-path="..."/> (standard).
      2. Any top-level .xml / .musicxml file that isn't container.xml.
      3. Any .xml / .musicxml file anywhere in the archive.
    If all three fail, raise with the archive's file listing so the user has
    something to show us."""
    path = Path(path)
    if path.suffix.lower() != ".mxl":
        return ET.parse(path).getroot()

    with zipfile.ZipFile(path) as z:
        inner: str | None = None
        try:
            with z.open("META-INF/container.xml") as f:
                inner = _find_rootfile_path(ET.parse(f).getroot())
        except KeyError:
            # No container.xml — fall through to the scan paths below.
            pass

        if not inner:
            tops = [
                n for n in z.namelist()
                if n.lower().endswith((".xml", ".musicxml"))
                and not n.startswith("META-INF/")
                and "/" not in n
            ]
            inner = tops[0] if tops else None

        if not inner:
            anywhere = [
                n for n in z.namelist()
                if n.lower().endswith((".xml", ".musicxml"))
                and not n.endswith("container.xml")
            ]
            inner = anywhere[0] if anywhere else None

        if not inner:
            listing = "\n  ".join(z.namelist()) or "(empty)"
            raise SystemExit(
                f"Could not find the MusicXML inside {path}.\n"
                f"Archive contents:\n  {listing}"
            )

        with z.open(inner) as f:
            return ET.parse(f).getroot()


# ---------------------------------------------------------------------------
# MusicXML → Chord Staff mapping
# ---------------------------------------------------------------------------
LETTERS = "CDEFGAB"
# Chord Staff "position 0" per clef:
#   Treble: C4 (absolute diatonic 4 * 7 + 0 = 28)
#   Bass:   E2 (absolute diatonic 2 * 7 + 2 = 16)
CLEF_BASE = {"treble": 28, "bass": 16}

# MusicXML <fifths> → Chord Staff key id (must exist in KEYS table in app.js).
FIFTHS_TO_KEY = {
    -6: "Gb", -5: "Db", -4: "Ab", -3: "Eb", -2: "Bb", -1: "F",
     0: "C",   1: "G",   2: "D",   3: "A",   4: "E",   5: "B",   6: "F#",
}

# Chord Staff's time-signature picklist (must match TIME_SIGS in app.js).
# Anything else is silently coerced to 4/4 by applyImported — so we coerce
# here too and warn the user, which is more honest than emitting an invalid
# value and letting the import path quietly drop it. Keep this in sync with
# TIME_SIGS in js/music-theory.js.
SUPPORTED_TIME_SIGS = {"2/4", "3/4", "4/4", "6/8", "5/4", "3/8"}

# MusicXML note <type> → Chord Staff duration id. Chord Staff only supports
# whole / half / quarter / eighth, so coarser or finer notes are coerced and
# we emit a warning.
EXACT_DURATIONS = {"whole", "half", "quarter", "eighth"}
COERCE_DURATION = {
    "breve":  "whole",
    "long":   "whole",
    "16th":   "eighth",
    "32nd":   "eighth",
    "64th":   "eighth",
    "128th":  "eighth",
    "256th":  "eighth",
    "512th":  "eighth",
    "1024th": "eighth",
}


def pitch_to_position(step: str, octave: int, clef_name: str) -> int:
    """Map MusicXML <pitch> (step + octave) to Chord Staff's diatonic position
    within the given clef. Accidentals are stored separately on the note."""
    return octave * 7 + LETTERS.index(step) - CLEF_BASE[clef_name]


def resolve_duration(type_text: str) -> tuple[str, str | None]:
    """Return (chord_staff_duration_id, warning_or_None)."""
    if type_text in EXACT_DURATIONS:
        return type_text, None
    if type_text in COERCE_DURATION:
        return COERCE_DURATION[type_text], (
            f"coerced {type_text} note to {COERCE_DURATION[type_text]} "
            "(Chord Staff supports whole/half/quarter/eighth only)"
        )
    return "quarter", f"unknown note type {type_text!r}; defaulted to quarter"


def staff_from_elem(note_el: ET.Element) -> str:
    """Resolve the clef for this note. MusicXML tags staves 1 (top, treble)
    and 2 (bottom, bass). Single-staff parts omit the tag."""
    s = note_el.find("staff")
    if s is None or not (s.text or "").strip():
        return "treble"
    return "bass" if s.text.strip() == "2" else "treble"


def is_piano_part(part_el: ET.Element) -> bool:
    """A part is piano (grand staff) if any <attributes><staves> declares 2."""
    for staves in part_el.findall(".//attributes/staves"):
        if (staves.text or "").strip() == "2":
            return True
    return False


def parse_part(part_el: ET.Element) -> dict:
    """Walk one <part> and return:
        {is_piano, time_sig, key, measures: [{treble_events, bass_events}, ...],
         warnings: [...]}

    Chord-note folding: in MusicXML the first note of a chord has no <chord/>;
    subsequent notes at the same beat have <chord/>. We fold them into the
    previous 'notes' event's notes list, matching Chord Staff's one-event-per-
    polyphony-cluster schema."""
    info_piano = is_piano_part(part_el)
    time_sig = "4/4"
    key = "C"
    warnings: list[str] = []
    measures: list[dict] = []

    for measure_el in part_el.findall("measure"):
        # <attributes> blocks can appear anywhere in the measure; only the ones
        # we look at are key and time (divisions is irrelevant to us since we
        # use <type>, not raw <duration>).
        for attr in measure_el.findall("attributes"):
            t = attr.find("time")
            if t is not None:
                beats = t.findtext("beats")
                beat_type = t.findtext("beat-type")
                if beats and beat_type:
                    detected = f"{beats}/{beat_type}"
                    if detected in SUPPORTED_TIME_SIGS:
                        time_sig = detected
                    else:
                        warnings.append(
                            f"time signature {detected} is not in Chord Staff's "
                            f"supported list {sorted(SUPPORTED_TIME_SIGS)}; "
                            f"coerced to 4/4 (edit the output JSON manually if "
                            f"you want a different value)"
                        )
                        time_sig = "4/4"
            k = attr.find("key")
            if k is not None:
                fifths_txt = k.findtext("fifths")
                if fifths_txt is not None:
                    try:
                        key = FIFTHS_TO_KEY.get(int(fifths_txt), key)
                    except ValueError:
                        pass

        measure_record = {"treble_events": [], "bass_events": []}
        # Per-staff pointer to the last event we appended — chord continuations
        # append into *this* list, not a new event.
        last_evt: dict[str, dict | None] = {"treble": None, "bass": None}

        for note_el in measure_el.findall("note"):
            # Grace notes have zero rhythmic weight — skip (Chord Staff has
            # no grace-note concept).
            if note_el.find("grace") is not None:
                continue

            staff = staff_from_elem(note_el)
            target_list = (
                measure_record["treble_events"]
                if staff == "treble"
                else measure_record["bass_events"]
            )

            is_chord_cont = note_el.find("chord") is not None
            is_rest = note_el.find("rest") is not None
            type_text = (note_el.findtext("type") or "quarter").strip()
            duration_id, warn = resolve_duration(type_text)
            if warn:
                warnings.append(warn)
            dotted = note_el.find("dot") is not None

            if is_rest:
                evt = {"kind": "rest", "duration": duration_id}
                if dotted:
                    evt["dotted"] = True
                target_list.append(evt)
                last_evt[staff] = evt
                continue

            pitch_el = note_el.find("pitch")
            if pitch_el is None:
                # Unpitched / percussion — skip.
                continue
            step = (pitch_el.findtext("step") or "C").strip()
            octave_txt = (pitch_el.findtext("octave") or "4").strip()
            try:
                octave = int(octave_txt)
            except ValueError:
                octave = 4
            alter_txt = pitch_el.findtext("alter")
            try:
                alter = int(alter_txt) if alter_txt not in (None, "") else 0
            except ValueError:
                alter = 0
            position = pitch_to_position(step, octave, staff)
            note_rec = {"position": position, "accidental": alter}

            if (
                is_chord_cont
                and last_evt[staff] is not None
                and last_evt[staff].get("kind") == "notes"
            ):
                last_evt[staff]["notes"].append(note_rec)
            else:
                evt = {"kind": "notes", "notes": [note_rec], "duration": duration_id}
                if dotted:
                    evt["dotted"] = True
                target_list.append(evt)
                last_evt[staff] = evt

        measures.append(measure_record)

    return {
        "is_piano": info_piano,
        "time_sig": time_sig,
        "key": key,
        "measures": measures,
        "warnings": warnings,
    }


def build_chord_staff(
    root: ET.Element,
    *,
    name: str | None,
    tempo: int | None,
    per_system: int,
) -> tuple[dict, list[str]]:
    """Build the full Chord Staff JSON payload from a MusicXML root element.
    Returns (payload_dict, warnings)."""
    parts = root.findall("part")
    if not parts:
        raise SystemExit("MusicXML has no <part> elements")

    all_systems: list[dict] = []
    detected_key = "C"
    all_warnings: list[str] = []

    for part_el in parts:
        info = parse_part(part_el)
        detected_key = info["key"]  # last-write-wins is fine for our use
        all_warnings.extend(info["warnings"])

        ms = info["measures"]
        # Slice the part's measures into Chord Staff "systems" of `per_system`
        # measures each — so the imported sheet lays out roughly like print.
        for i in range(0, len(ms), per_system):
            chunk = ms[i : i + per_system]
            treble_content: dict[str, dict] = {}
            bass_content: dict[str, dict] = {}
            for j, m in enumerate(chunk):
                if m["treble_events"]:
                    treble_content[str(j)] = {"events": m["treble_events"]}
                if m["bass_events"]:
                    bass_content[str(j)] = {"events": m["bass_events"]}
            system_obj: dict = {
                "slots": len(chunk),
                "time": info["time_sig"],
                "content": treble_content,
                "kind": "piano" if info["is_piano"] else "treble",
            }
            if info["is_piano"]:
                system_obj["bassContent"] = bass_content
            all_systems.append(system_obj)

    # <sound tempo="..."/> may live anywhere in the score (typically first
    # measure). Walk them all and take the first numeric one we find.
    detected_tempo = None
    for sound in root.iter("sound"):
        t = sound.get("tempo")
        if t:
            try:
                detected_tempo = int(float(t))
                break
            except ValueError:
                pass

    if not name:
        for tag in ("movement-title", "work-title"):
            found = root.findtext(f".//{tag}")
            if found and found.strip():
                name = found.strip()
                break
    if not name:
        name = "Imported sheet"

    payload = {
        "app": "chord-staff",
        "version": 1,
        "exportedAt": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
        "name": name,
        "tempo": tempo or detected_tempo or 100,
        "metronome": False,
        "mode": "chord",
        "accidental": 0,
        "duration": "quarter",
        "key": detected_key,
        "systems": all_systems,
    }
    return payload, all_warnings


# ---------------------------------------------------------------------------
# CLI
# ---------------------------------------------------------------------------
def main(argv: list[str] | None = None) -> None:
    ap = argparse.ArgumentParser(
        description=(
            "Transform a sheet-music image (JPG / JPEG / PNG / PDF) or an "
            "existing MusicXML file (.xml / .mxl) into the Chord Staff JSON "
            "import format."
        ),
        epilog="Set AUDIVERIS_BIN to override auto-detection of the Audiveris launcher.",
    )
    ap.add_argument(
        "input",
        type=Path,
        help="Path to .jpg / .jpeg / .png / .pdf, or an existing .xml / .mxl",
    )
    ap.add_argument(
        "-o", "--output", type=Path,
        help="Write JSON here (default: stdout)",
    )
    ap.add_argument(
        "--name",
        help="Sheet name (default: MusicXML title or input filename)",
    )
    ap.add_argument(
        "--tempo", type=int,
        help="BPM to store in the payload (default: MusicXML tempo or 100)",
    )
    ap.add_argument(
        "--per-system", type=int, default=4, metavar="N",
        help="Measures per visual line/system (default: 4)",
    )
    ap.add_argument(
        "--keep-musicxml", type=Path, metavar="FILE",
        help="Also save the intermediate MusicXML here (useful for debugging)",
    )
    args = ap.parse_args(argv)

    if not args.input.exists():
        raise SystemExit(f"Input not found: {args.input}")
    ext = args.input.suffix.lower()

    if ext in (".xml", ".mxl"):
        root = read_musicxml(args.input)
    elif ext in (".jpg", ".jpeg", ".png", ".pdf"):
        audi = find_audiveris()
        if not audi:
            raise SystemExit(
                "Audiveris not found.\n"
                "  Install:  https://github.com/Audiveris/audiveris/releases\n"
                "  Then either put its launcher in PATH or set AUDIVERIS_BIN.\n"
                "  (You can also pass an existing .xml / .mxl to this script\n"
                "  to skip the OMR step entirely.)"
            )
        with tempfile.TemporaryDirectory(prefix="sheet-to-json-") as td:
            mxl_path = run_audiveris(audi, args.input, td)
            if args.keep_musicxml:
                shutil.copy(mxl_path, args.keep_musicxml)
                print(f"saved MusicXML: {args.keep_musicxml}", file=sys.stderr)
            root = read_musicxml(mxl_path)
    else:
        raise SystemExit(
            f"Unsupported extension {ext!r}. "
            "Expected one of: .jpg, .jpeg, .png, .pdf, .xml, .mxl"
        )

    payload, warnings = build_chord_staff(
        root,
        name=args.name,
        tempo=args.tempo,
        per_system=args.per_system,
    )

    # Keep stderr readable even on very noisy scores.
    for w in warnings[:20]:
        print(f"WARN: {w}", file=sys.stderr)
    if len(warnings) > 20:
        print(f"WARN: ... and {len(warnings) - 20} more suppressed", file=sys.stderr)

    out_text = json.dumps(payload, indent=2, ensure_ascii=False) + "\n"
    if args.output:
        args.output.write_text(out_text, encoding="utf-8")
        cells = sum(
            len(s["content"]) + (len(s.get("bassContent", {})) if s.get("kind") == "piano" else 0)
            for s in payload["systems"]
        )
        print(
            f"wrote {args.output}  "
            f"({len(payload['systems'])} systems, {cells} measure-cells, "
            f"key={payload['key']}, tempo={payload['tempo']})",
            file=sys.stderr,
        )
    else:
        sys.stdout.write(out_text)


if __name__ == "__main__":
    main()
