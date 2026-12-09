(function () {
  'use strict';

  // --- Firebase (realtime collaboration) ---
  const firebaseConfig = {
    apiKey: "AIzaSyB7LgRNYqeP58x_oGtvfaZUmK_oQKL4m9w",
    authDomain: "chord-staff.firebaseapp.com",
    projectId: "chord-staff",
    storageBucket: "chord-staff.firebasestorage.app",
    messagingSenderId: "216429013253",
    appId: "1:216429013253:web:de37990b90dad829676f6c",
    measurementId: "G-K9VTTDYBDW"
  };
  let fbReady = false, fbDb = null, fbAuth = null;
  try {
    if (window.firebase && window.firebase.initializeApp) {
      window.firebase.initializeApp(firebaseConfig);
      fbAuth = window.firebase.auth();
      fbDb = window.firebase.firestore();
      fbReady = true;
    }
  } catch (e) { fbReady = false; }

  // --- Music theory ---
  const LETTERS = ['C','D','E','F','G','A','B'];
  const LETTER_PITCHES = [0, 2, 4, 5, 7, 9, 11];
  const ROOTS = ['C','C#','D','Eb','E','F','F#','G','Ab','A','Bb','B'];
  const QUALITIES = [
    { id: '',    label: 'Major',  formula: [0, 4, 7],     stack: 'thirds' },
    { id: 'm',   label: 'Minor',  formula: [0, 3, 7],     stack: 'thirds' },
    { id: '7',   label: '7',      formula: [0, 4, 7, 10], stack: 'thirds' },
    { id: 'maj7',label: 'Maj7',   formula: [0, 4, 7, 11], stack: 'thirds' },
    { id: 'm7',  label: 'min7',   formula: [0, 3, 7, 10], stack: 'thirds' },
    { id: 'dim', label: 'Dim',    formula: [0, 3, 6],     stack: 'thirds' },
    { id: 'sus4',label: 'Sus4',   formula: [0, 5, 7],     stack: 'sus4' },
    { id: '5',   label: 'Power',  formula: [0, 7],        stack: 'fifth' },
  ];
  const DURATIONS = {
    whole:   { beats: 4,   hollow: true,  stem: false, flags: 0 },
    half:    { beats: 2,   hollow: true,  stem: true,  flags: 0 },
    quarter: { beats: 1,   hollow: false, stem: true,  flags: 0 },
    eighth:  { beats: 0.5, hollow: false, stem: true,  flags: 1 },
  };
  const TIME_SIGS = ['2/4', '3/4', '4/4', '6/8', '5/4', '3/8'];

  // Italian tempo markings. Ranges are contiguous and non-overlapping so every
  // BPM maps to exactly one marking; `home` is the BPM we snap to when the user
  // picks a marking from the dropdown. Order matches Maelzel's canonical list,
  // slow -> fast.
  const TEMPO_MARKINGS = [
    { id: 'larghissimo',      label: 'Larghissimo',      gloss: 'very, very slow',        min:  20, home:  22, max:  24 },
    { id: 'grave',            label: 'Grave',            gloss: 'slow and solemn',        min:  25, home:  35, max:  39 },
    { id: 'largo',            label: 'Largo',            gloss: 'broadly',                min:  40, home:  42, max:  44 },
    { id: 'lento',            label: 'Lento',            gloss: 'slowly',                 min:  45, home:  50, max:  53 },
    { id: 'larghetto',        label: 'Larghetto',        gloss: 'rather broadly',         min:  54, home:  60, max:  62 },
    { id: 'adagio',           label: 'Adagio',           gloss: 'slow and stately',       min:  63, home:  68, max:  69 },
    { id: 'adagietto',        label: 'Adagietto',        gloss: 'rather slow',            min:  70, home:  73, max:  75 },
    { id: 'andante',          label: 'Andante',          gloss: 'walking pace',           min:  76, home:  80, max:  83 },
    { id: 'andantino',        label: 'Andantino',        gloss: 'slightly faster',        min:  84, home:  88, max:  91 },
    { id: 'marcia-moderato',  label: 'Marcia moderato',  gloss: 'march-like, moderate',   min:  92, home:  94, max:  97 },
    { id: 'andante-moderato', label: 'Andante moderato', gloss: 'between walking & moderate', min: 98, home: 102, max: 107 },
    { id: 'moderato',         label: 'Moderato',         gloss: 'moderately',             min: 108, home: 112, max: 115 },
    { id: 'allegretto',       label: 'Allegretto',       gloss: 'moderately fast',        min: 116, home: 118, max: 119 },
    { id: 'allegro-moderato', label: 'Allegro moderato', gloss: 'nearly allegro',         min: 120, home: 122, max: 123 },
    { id: 'allegro',          label: 'Allegro',          gloss: 'fast, cheerful',         min: 124, home: 140, max: 155 },
    { id: 'vivace',           label: 'Vivace',           gloss: 'lively and fast',        min: 156, home: 162, max: 167 },
    { id: 'vivacissimo',      label: 'Vivacissimo',      gloss: 'very lively',            min: 168, home: 170, max: 171 },
    { id: 'allegrissimo',     label: 'Allegrissimo',     gloss: 'very fast',              min: 172, home: 174, max: 175 },
    { id: 'presto',           label: 'Presto',           gloss: 'very fast',              min: 176, home: 188, max: 199 },
    { id: 'prestissimo',      label: 'Prestissimo',      gloss: 'extremely fast',         min: 200, home: 210, max: 240 },
  ];
  const TEMPO_MIN_BPM = 20;
  const TEMPO_MAX_BPM = 240;
  function tempoMarkingFor(bpm) {
    for (let i = 0; i < TEMPO_MARKINGS.length; i++) {
      const m = TEMPO_MARKINGS[i];
      if (bpm >= m.min && bpm <= m.max) return m;
    }
    if (bpm < TEMPO_MARKINGS[0].min) return TEMPO_MARKINGS[0];
    return TEMPO_MARKINGS[TEMPO_MARKINGS.length - 1];
  }
  function parseTime(sig) {
    const parts = String(sig || '4/4').split('/');
    return { num: parseInt(parts[0], 10) || 4, den: parseInt(parts[1], 10) || 4 };
  }
  function measureBeats(time) {
    // Returns duration of one measure in quarter-note beats
    return time.num * (4 / time.den);
  }
  // Find the largest duration (whole > half > quarter > eighth) that fits within `beats`.
  const DURATION_ORDER = ['whole', 'half', 'quarter', 'eighth'];
  function fitDurationToMeasure(durId, beats) {
    const current = DURATIONS[durId] || DURATIONS.quarter;
    if (current.beats <= beats) return durId;
    for (let i = 0; i < DURATION_ORDER.length; i++) {
      if (DURATIONS[DURATION_ORDER[i]].beats <= beats) return DURATION_ORDER[i];
    }
    return 'eighth';
  }
  // Dotted-aware beat count for an event (dot = ×1.5).
  function durationBeats(durId, dotted) {
    const b = (DURATIONS[durId] || DURATIONS.quarter).beats;
    return dotted ? b * 1.5 : b;
  }
  function eventBeats(evt) {
    return durationBeats(eventDuration(evt), !!(evt && evt.dotted));
  }
  // Prefer keeping the requested duration (drop the dot before shrinking),
  // then fall back to the next smaller duration — dotted first if it fits.
  function fitEventToMeasure(durId, dotted, beats) {
    if (dotted && durationBeats(durId, true) <= beats + 1e-9) return { duration: durId, dotted: true };
    if (durationBeats(durId, false) <= beats + 1e-9) return { duration: durId, dotted: false };
    for (let i = 0; i < DURATION_ORDER.length; i++) {
      const d = DURATION_ORDER[i];
      if (dotted && durationBeats(d, true) <= beats + 1e-9) return { duration: d, dotted: true };
      if (durationBeats(d, false) <= beats + 1e-9) return { duration: d, dotted: false };
    }
    return { duration: 'eighth', dotted: false };
  }
  function fitSystemDurations(sys) {
    const mBeats = measureBeats(parseTime(sys.time));
    let changed = 0;
    const contents = [sys.content];
    if (sys.kind === 'piano' && sys.bassContent) contents.push(sys.bassContent);
    contents.forEach(function (contentMap) {
      Object.keys(contentMap).forEach(function (k) {
        const cell = contentMap[k];
        const evts = measureEvents(cell);
        if (!evts.length) return;
        const kept = [];
        let acc = 0;
        for (let i = 0; i < evts.length; i++) {
          const e = evts[i];
          const remaining = mBeats - acc;
          if (remaining <= 0) { changed++; continue; }
          const curDur = eventDuration(e);
          const curDot = !!e.dotted;
          const fitted = fitEventToMeasure(curDur, curDot, remaining);
          if (fitted.duration !== curDur) { e.duration = fitted.duration; changed++; }
          if (fitted.dotted !== curDot) {
            if (fitted.dotted) e.dotted = true; else delete e.dotted;
            changed++;
          }
          kept.push(e);
          acc += eventBeats(e);
        }
        setMeasureIn(contentMap, k, kept);
      });
    });
    return changed;
  }
  const SHARP_ORDER = ['F','C','G','D','A','E','B'];
  const FLAT_ORDER  = ['B','E','A','D','G','C','F'];
  const SHARP_POS = { F:10, C:7, G:11, D:8, A:5, E:9, B:6 };
  const FLAT_POS  = { B:6, E:9, A:5, D:8, G:4, C:7, F:3 };
  // Bass-clef positions (bottom line = G2 = position 2)
  const BASS_SHARP_POS = { F:8, C:5, G:9, D:6, A:3, E:7, B:4 };
  const BASS_FLAT_POS  = { B:4, E:7, A:3, D:6, G:2, C:5, F:8 };
  // Each clef maps diatonic absolute number (octave*7 + letterIdx, C=0) to its own position space
  // Treble: position 0 = C4 (abs 28). Bass: position 0 = E2 (abs 16).
  const CLEFS = {
    treble: { base: 28, startOctave: 4, glyph: '𝄞', glyphFontSize: 86, glyphYOffset: 6 },
    bass:   { base: 16, startOctave: 2, glyph: '𝄢', glyphFontSize: 56, glyphYOffset: -24 },
  };
  const KEYS = {
    'C':{sharps:0,flats:0,rel:'A'}, 'G':{sharps:1,flats:0,rel:'E'},
    'D':{sharps:2,flats:0,rel:'B'}, 'A':{sharps:3,flats:0,rel:'F#'},
    'E':{sharps:4,flats:0,rel:'C#'},'B':{sharps:5,flats:0,rel:'G#'},
    'F#':{sharps:6,flats:0,rel:'D#'},'Gb':{sharps:0,flats:6,rel:'Eb'},
    'Db':{sharps:0,flats:5,rel:'Bb'},'Ab':{sharps:0,flats:4,rel:'F'},
    'Eb':{sharps:0,flats:3,rel:'C'},'Bb':{sharps:0,flats:2,rel:'G'},
    'F':{sharps:0,flats:1,rel:'D'},
  };
  const CIRCLE_KEYS = ['C','G','D','A','E','B','F#','Db','Ab','Eb','Bb','F'];

  function keySignatureAccidentals(key, clef) {
    clef = clef || 'treble';
    const info = KEYS[key] || KEYS.C;
    const SP = clef === 'bass' ? BASS_SHARP_POS : SHARP_POS;
    const FP = clef === 'bass' ? BASS_FLAT_POS : FLAT_POS;
    if (info.sharps > 0) {
      return SHARP_ORDER.slice(0, info.sharps).map(function (letter) {
        return { letter: letter, accidental: 1, position: SP[letter] };
      });
    } else if (info.flats > 0) {
      return FLAT_ORDER.slice(0, info.flats).map(function (letter) {
        return { letter: letter, accidental: -1, position: FP[letter] };
      });
    }
    return [];
  }
  function keySignatureWidth(key) {
    const n = keySignatureAccidentals(key).length;
    return n === 0 ? 0 : (n * 8 + 6);
  }
  function diatonicChords(key) {
    const info = KEYS[key] || KEYS.C;
    const rootPitch = LETTER_PITCHES[LETTERS.indexOf(key[0])] + (key.length > 1 ? (key[1] === '#' ? 1 : -1) : 0);
    const scale = [0, 2, 4, 5, 7, 9, 11];
    const qualities = ['', 'm', 'm', '', '', 'm', 'dim'];
    const degrees = ['I','ii','iii','IV','V','vi','vii°'];
    const useFlats = info.flats > 0;
    const sharpNames = ['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'];
    const flatNames  = ['C','Db','D','Eb','E','F','Gb','G','Ab','A','Bb','B'];
    return scale.map(function (step, i) {
      const pc = ((rootPitch + step) % 12 + 12) % 12;
      const name = (useFlats ? flatNames : sharpNames)[pc];
      return { degree: degrees[i], root: name, quality: qualities[i], label: name + (qualities[i] === 'dim' ? '°' : qualities[i]) };
    });
  }

  function prettyRoot(r) { return r.replace('#', '♯').replace('b', '♭'); }
  function prettyKey(k) { return prettyRoot(k) + ' major'; }
  function prettyQualitySuffix(id) {
    if (id === '') return '';
    if (id === 'm') return 'm';
    if (id === 'maj7') return 'maj7';
    if (id === 'm7') return 'm7';
    if (id === 'dim') return '°';
    if (id === 'sus4') return 'sus4';
    if (id === '5') return '5';
    return id;
  }
  function chordName(root, quality) { return prettyRoot(root) + prettyQualitySuffix(quality); }

  function chordNotes(root, qualityId, clef) {
    clef = clef || 'treble';
    const cfg = CLEFS[clef];
    const rootLetter = root[0];
    const rootAcc = root.length > 1 ? (root[1] === '#' ? 1 : -1) : 0;
    const rootLetterIdx = LETTERS.indexOf(rootLetter);
    const rootPitch = ((LETTER_PITCHES[rootLetterIdx] + rootAcc) % 12 + 12) % 12;
    const q = QUALITIES.find(function (x) { return x.id === qualityId; });
    const formula = q.formula;
    const notes = [];
    for (let i = 0; i < formula.length; i++) {
      let letterStep;
      if (q.stack === 'sus4') letterStep = i === 0 ? 0 : (i === 1 ? 3 : 4);
      else if (q.stack === 'fifth') letterStep = i === 0 ? 0 : 4;
      else letterStep = i * 2;
      const noteLetterIdx = (rootLetterIdx + letterStep) % 7;
      const letterNatural = LETTER_PITCHES[noteLetterIdx];
      const target = (rootPitch + formula[i]) % 12;
      let acc = target - letterNatural;
      if (acc > 6) acc -= 12;
      if (acc < -6) acc += 12;
      notes.push({ letter: LETTERS[noteLetterIdx], accidental: acc });
    }
    let octave = cfg.startOctave, prevPos = -Infinity;
    const result = [];
    for (let i = 0; i < notes.length; i++) {
      const idx = LETTERS.indexOf(notes[i].letter);
      let pos = octave * 7 + idx - cfg.base;
      while (pos <= prevPos) { octave++; pos = octave * 7 + idx - cfg.base; }
      result.push({ letter: notes[i].letter, accidental: notes[i].accidental, octave: octave, position: pos });
      prevPos = pos;
    }
    return result;
  }
  function noteLabel(n) {
    const acc = n.accidental === 1 ? '♯' : n.accidental === -1 ? '♭' : n.accidental === 2 ? '𝄪' : n.accidental === -2 ? '𝄫' : '';
    return n.letter + acc;
  }
  function letterAtPosition(position, clef) {
    const abs = CLEFS[clef || 'treble'].base + position;
    const letterIdx = ((abs % 7) + 7) % 7;
    return LETTERS[letterIdx];
  }
  // When the user hasn't picked a sharp/flat explicitly (Natural = 0), inherit the key signature's
  // accidental for the note's letter — so e.g. placing on the F line in G major gives F♯ by default.
  function effectiveAccidental(letter, selectedAcc, key) {
    if (selectedAcc !== 0) return selectedAcc;
    const accs = keySignatureAccidentals(key);
    const ks = accs.find(function (a) { return a.letter === letter; });
    return ks ? ks.accidental : 0;
  }
  function noteLabels(notes) {
    return (notes || []).slice().sort(function (a, b) { return (a.position || 0) - (b.position || 0); }).map(noteLabel).join(' ');
  }
  function expandNote(n, clef) {
    clef = clef || 'treble';
    const abs = CLEFS[clef].base + n.position;
    const letterIdx = ((abs % 7) + 7) % 7;
    const octave = Math.floor(abs / 7);
    return { letter: LETTERS[letterIdx], accidental: n.accidental || 0, octave: octave, position: n.position };
  }
  function eventNotes(evt, clef) {
    if (!evt) return [];
    if (evt.kind === 'chord') return chordNotes(evt.root, evt.quality, clef);
    if (evt.kind === 'notes') return (evt.notes || []).map(function (n) { return expandNote(n, clef); });
    return [];
  }
  function staffKey(system, staff) {
    if (staff === 'bass' && system && system.kind === 'piano' && system.bassKey) return system.bassKey;
    return state.key;
  }
  // Apply the key signature's accidental to notes whose stored accidental is 0
  // (used for labels and playback, NOT for drawing accidental glyphs).
  function applyKeyToNotes(notes, key) {
    if (!key) return notes;
    return notes.map(function (n) {
      const acc = effectiveAccidental(n.letter, n.accidental || 0, key);
      return Object.assign({}, n, { accidental: acc });
    });
  }
  function eventDuration(evt) {
    return (evt && DURATIONS[evt.duration]) ? evt.duration : 'quarter';
  }
  function measureEvents(cell) {
    if (!cell) return [];
    if (Array.isArray(cell.events)) return cell.events;
    if (cell.kind) return [cell];
    return [];
  }
  function usedBeats(evts) {
    let total = 0;
    for (let i = 0; i < evts.length; i++) total += eventBeats(evts[i]);
    return total;
  }
  function setMeasure(sys, slot, events, staff) {
    const content = systemContent(sys, staff || 'treble');
    setMeasureIn(content, slot, events);
  }
  function setMeasureIn(content, slot, events) {
    if (!events || events.length === 0) delete content[slot];
    else content[slot] = { events: events.slice() };
  }
  // Returns [{evt, startBeat, beats}] for each event in a measure
  function layoutEvents(cell) {
    const evts = measureEvents(cell);
    let acc = 0;
    return evts.map(function (e) {
      const b = eventBeats(e);
      const item = { evt: e, startBeat: acc, beats: b };
      acc += b;
      return item;
    });
  }
  function migrateContent(content) {
    if (!content || typeof content !== 'object') return {};
    const out = {};
    Object.keys(content).forEach(function (k) {
      const c = content[k];
      if (!c) return;
      if (Array.isArray(c.events)) out[k] = { events: c.events };
      else if (c.kind) out[k] = { events: [c] };
    });
    return out;
  }

  // --- State (multi-system) ---
  const STORAGE_KEY = 'chord-staff-v1';
  const DEFAULT_SYSTEMS = [
    {
      slots: 8,
      time: '4/4',
      content: {
        0: { kind: 'chord', root: 'C', quality: '',  duration: 'quarter' },
        1: { kind: 'chord', root: 'G', quality: '',  duration: 'quarter' },
        2: { kind: 'chord', root: 'A', quality: 'm', duration: 'quarter' },
        3: { kind: 'chord', root: 'F', quality: '',  duration: 'quarter' },
        4: { kind: 'chord', root: 'C', quality: '',  duration: 'quarter' },
        5: { kind: 'chord', root: 'G', quality: '',  duration: 'quarter' },
        6: { kind: 'chord', root: 'F', quality: '',  duration: 'quarter' },
        7: { kind: 'chord', root: 'G', quality: '7', duration: 'half' },
      },
    },
  ];
  let state = {
    name: 'Canon in C',
    tempo: 100,
    metronome: false,
    mode: 'chord',
    accidental: 0,
    duration: 'quarter',
    dotted: false,
    key: 'C',
    systems: JSON.parse(JSON.stringify(DEFAULT_SYSTEMS)).map(function (s) {
      s.content = migrateContent(s.content);
      s.kind = s.kind || 'treble';
      return s;
    }),
  };

  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) {
      const parsed = JSON.parse(saved);
      if (typeof parsed.name === 'string') state.name = parsed.name;
      if (typeof parsed.tempo === 'number') state.tempo = parsed.tempo;
      if (typeof parsed.metronome === 'boolean') state.metronome = parsed.metronome;
      if (parsed.mode === 'chord' || parsed.mode === 'notes' || parsed.mode === 'rests') state.mode = parsed.mode;
      if (typeof parsed.accidental === 'number') state.accidental = parsed.accidental;
      if (parsed.duration && DURATIONS[parsed.duration]) state.duration = parsed.duration;
      if (typeof parsed.dotted === 'boolean') state.dotted = parsed.dotted;
      if (parsed.key && KEYS[parsed.key]) state.key = parsed.key;
      if (Array.isArray(parsed.systems) && parsed.systems.length) {
        state.systems = parsed.systems.map(function (s) {
          const kind = s.kind === 'piano' ? 'piano' : 'treble';
          const out = {
            slots: typeof s.slots === 'number' ? s.slots : 8,
            time: TIME_SIGS.indexOf(s.time) >= 0 ? s.time : '4/4',
            content: migrateContent(s.content),
            kind: kind,
          };
          if (kind === "piano") { out.bassContent = migrateContent(s.bassContent); if (s.bassKey && KEYS[s.bassKey]) out.bassKey = s.bassKey; }
          return out;
        });
      } else if (parsed.content && typeof parsed.content === 'object') {
        state.systems = [{ slots: parsed.slots || 8, time: '4/4', content: migrateContent(parsed.content), kind: 'treble' }];
      } else if (parsed.chords && typeof parsed.chords === 'object') {
        const content = {};
        Object.keys(parsed.chords).forEach(function (k) {
          const c = parsed.chords[k];
          if (c && c.root != null) content[k] = { events: [{ kind: 'chord', root: c.root, quality: c.quality || '', duration: 'quarter' }] };
        });
        state.systems = [{ slots: parsed.slots || 8, time: '4/4', content: content, kind: 'treble' }];
      }
    }
  } catch (e) { /* ignore */ }

  function save() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        name: state.name, tempo: state.tempo, metronome: state.metronome,
        mode: state.mode, accidental: state.accidental, duration: state.duration, dotted: state.dotted,
        key: state.key, systems: state.systems,
      }));
    } catch (e) { /* ignore */ }
    if (typeof remote !== 'undefined' && remote && remote.onLocalChange) {
      remote.onLocalChange();
    }
  }

  function serializeStateForRemote() {
    return {
      name: state.name, tempo: state.tempo, metronome: state.metronome,
      mode: state.mode, accidental: state.accidental, duration: state.duration, dotted: state.dotted,
      key: state.key, systems: state.systems,
    };
  }
  function applyRemoteState(parsed) {
    if (!parsed || typeof parsed !== 'object') return;
    if (typeof parsed.name === 'string') state.name = parsed.name;
    if (typeof parsed.tempo === 'number') state.tempo = parsed.tempo;
    if (typeof parsed.metronome === 'boolean') state.metronome = parsed.metronome;
    if (parsed.mode === 'chord' || parsed.mode === 'notes') state.mode = parsed.mode;
    if (typeof parsed.accidental === 'number') state.accidental = parsed.accidental;
    if (parsed.duration && DURATIONS[parsed.duration]) state.duration = parsed.duration;
    if (typeof parsed.dotted === 'boolean') state.dotted = parsed.dotted;
    if (parsed.key && KEYS[parsed.key]) state.key = parsed.key;
    if (Array.isArray(parsed.systems) && parsed.systems.length) {
      state.systems = parsed.systems.map(function (s) {
        const kind = s.kind === 'piano' ? 'piano' : 'treble';
        const out = {
          slots: typeof s.slots === 'number' ? s.slots : 8,
          time: TIME_SIGS.indexOf(s.time) >= 0 ? s.time : '4/4',
          content: migrateContent(s.content),
          kind: kind,
        };
        if (kind === "piano") { out.bassContent = migrateContent(s.bassContent); if (s.bassKey && KEYS[s.bassKey]) out.bassKey = s.bassKey; }
        return out;
      });
    }
  }

  // --- Staff geometry ---
  const STAFF = {
    W: 1000, H: 200,
    leftMargin: 78,
    rightMargin: 22,
    topY: 72,
    spacing: 13,
    labelY: 22,
  };
  STAFF.bottomY = STAFF.topY + 4 * STAFF.spacing;
  function noteY(position) { return STAFF.bottomY - (position - 2) * STAFF.spacing / 2; }
  function positionFromY(y, bottomY) {
    const by = bottomY != null ? bottomY : STAFF.bottomY;
    const steps = Math.round((by - y) * 2 / STAFF.spacing);
    return Math.max(-5, Math.min(16, 2 + steps));
  }
  function timeSigWidth() { return 28; }
  const CLEF_WIDTH = 46; // horizontal space reserved after the left bar for the clef glyph
  function maxKeySigWidthForSystem(system) {
    let w = keySignatureWidth(state.key);
    if (system && system.kind === 'piano') {
      w = Math.max(w, keySignatureWidth(system.bassKey || state.key));
    }
    return w;
  }
  function playableLeftEdge(system) {
    return STAFF.leftMargin + CLEF_WIDTH + maxKeySigWidthForSystem(system) + timeSigWidth();
  }
  function slotWidth(slots, system) { return (STAFF.W - playableLeftEdge(system) - STAFF.rightMargin) / slots; }
  function slotCenterX(i, slots, system) { return playableLeftEdge(system) + slotWidth(slots, system) * (i + 0.5); }

  function drawTimeSignature(svg, timeStr, opts) {
    opts = opts || {};
    const time = parseTime(timeStr);
    const spacing = opts.spacing || STAFF.spacing;
    const bottomY = opts.bottomY != null ? opts.bottomY : STAFF.bottomY;
    const topY    = opts.topY != null ? opts.topY : STAFF.topY;
    const startX  = opts.startX != null ? opts.startX : (STAFF.leftMargin + CLEF_WIDTH + keySignatureWidth(state.key));
    const colorInk = opts.colorInk || 'var(--staff)';
    const fontSize = opts.fontSize || (spacing * 2.3);
    const cx = startX + 12;
    const yNum = topY + spacing + fontSize * 0.33;
    const yDen = bottomY - spacing + fontSize * 0.33;
    svg.appendChild(el('text', {
      x: cx, y: yNum, 'text-anchor': 'middle',
      'font-family': 'Fraunces, Georgia, serif',
      'font-weight': 700, 'font-size': fontSize, fill: colorInk,
    }, String(time.num)));
    svg.appendChild(el('text', {
      x: cx, y: yDen, 'text-anchor': 'middle',
      'font-family': 'Fraunces, Georgia, serif',
      'font-weight': 700, 'font-size': fontSize, fill: colorInk,
    }, String(time.den)));
  }

  const SVG_NS = 'http://www.w3.org/2000/svg';
  function el(name, attrs, text) {
    const n = document.createElementNS(SVG_NS, name);
    if (attrs) for (const k in attrs) n.setAttribute(k, attrs[k]);
    if (text != null) n.textContent = text;
    return n;
  }
  function accidentalGlyph(acc) {
    if (acc === 1) return '♯';
    if (acc === -1) return '♭';
    if (acc === 2) return '𝄪';
    if (acc === -2) return '𝄫';
    return '♮';
  }

  function drawNotesCluster(svg, notes, cx, labelText, opts) {
    opts = opts || {};
    const spacing = opts.spacing || STAFF.spacing;
    const bottomY = opts.bottomY != null ? opts.bottomY : STAFF.bottomY;
    const labelY  = opts.labelY != null ? opts.labelY : STAFF.labelY;
    const ledgerHalf = opts.ledgerHalf || 11;
    const noteRx = opts.noteRx || 6.7;
    const noteRy = opts.noteRy || 4.8;
    const accSize = opts.accSize || 18;
    const accOffset = opts.accOffset || 11;
    const labelSize = opts.labelSize || 21;
    const colorInk = opts.colorInk || 'var(--staff)';
    const colorAccent = opts.colorAccent || 'var(--accent)';
    const durationId = opts.duration || 'quarter';
    const duration = DURATIONS[durationId];
    function ny(p) { return bottomY - (p - 2) * spacing / 2; }

    // Scan notes first so the label can be pushed clear of the highest notehead.
    let minP = Infinity, maxP = -Infinity;
    if (notes && notes.length > 0) {
      for (let i = 0; i < notes.length; i++) {
        if (notes[i].position < minP) minP = notes[i].position;
        if (notes[i].position > maxP) maxP = notes[i].position;
      }
    }
    if (labelText) {
      const notesTopY = (notes && notes.length > 0) ? (ny(maxP) - noteRy) : Infinity;
      // Keep the label's baseline above the top of the highest notehead,
      // with a small gap so an augmentation dot above a line-sitting note still fits.
      const adjustedLabelY = Math.min(labelY, notesTopY - 10);
      svg.appendChild(el('text', {
        x: cx, y: adjustedLabelY, 'text-anchor': 'middle',
        'font-family': 'var(--f-display)', 'font-size': labelSize,
        'font-style': 'italic', 'font-weight': 500, fill: colorAccent,
      }, labelText));
    }
    if (!notes || notes.length === 0) return;
    for (let p = 0; p >= minP; p -= 2) {
      svg.appendChild(el('line', { x1: cx - ledgerHalf, y1: ny(p), x2: cx + ledgerHalf, y2: ny(p), stroke: colorInk, 'stroke-width': 1.2, 'stroke-linecap': 'round' }));
    }
    for (let p = 12; p <= maxP; p += 2) {
      svg.appendChild(el('line', { x1: cx - ledgerHalf, y1: ny(p), x2: cx + ledgerHalf, y2: ny(p), stroke: colorInk, 'stroke-width': 1.2, 'stroke-linecap': 'round' }));
    }
    const sorted = notes.slice().sort(function (a, b) { return a.position - b.position; });
    const xo = {};
    for (let i = 0; i < sorted.length; i++) {
      if (i > 0 && sorted[i].position - sorted[i - 1].position === 1) {
        xo[sorted[i].position] = (xo[sorted[i - 1].position] || 0) + (noteRx * 2 - 1);
      } else {
        xo[sorted[i].position] = 0;
      }
    }
    const accPositions = [];
    for (let i = 0; i < notes.length; i++) {
      const n = notes[i];
      if (n.accidental === 0) continue;
      let col = 0;
      while (accPositions.some(function (p) { return p.col === col && Math.abs(p.pos - n.position) < 6; })) col++;
      accPositions.push({ pos: n.position, col: col });
      const x = cx - accOffset - col * (accSize * 0.55) + (xo[n.position] || 0);
      svg.appendChild(el('text', {
        x: x, y: ny(n.position) + accSize * 0.3,
        'text-anchor': 'end', 'font-family': 'var(--f-music)', 'font-size': accSize, fill: colorInk,
      }, accidentalGlyph(n.accidental)));
    }
    const avgPos = (minP + maxP) / 2;
    const stemUp = avgPos <= 6;
    const stemLen = Math.max(28, (maxP - minP) * spacing / 2 + 28);
    const maxXo = Math.max.apply(null, Object.values(xo).concat([0]));
    const stemX = stemUp ? (cx + noteRx + maxXo) : (cx - noteRx);
    for (let i = 0; i < notes.length; i++) {
      const n = notes[i];
      const y = ny(n.position);
      const x = cx + (xo[n.position] || 0);
      if (duration.hollow) {
        svg.appendChild(el('ellipse', { cx: x, cy: y, rx: noteRx, ry: noteRy, fill: 'none', stroke: colorInk, 'stroke-width': 1.6, transform: 'rotate(-22 ' + x + ' ' + y + ')' }));
      } else {
        svg.appendChild(el('ellipse', { cx: x, cy: y, rx: noteRx, ry: noteRy, fill: colorInk, transform: 'rotate(-22 ' + x + ' ' + y + ')' }));
      }
    }
    if (duration.stem) {
      const yAnchor = stemUp ? ny(minP) : ny(maxP);
      const yFar = stemUp ? (ny(maxP) - stemLen) : (ny(minP) + stemLen);
      svg.appendChild(el('line', { x1: stemX, y1: yAnchor, x2: stemX, y2: yFar, stroke: colorInk, 'stroke-width': 1.4, 'stroke-linecap': 'round' }));
      if (duration.flags > 0) {
        for (let f = 0; f < duration.flags; f++) {
          const yStart = yFar + f * 7 * (stemUp ? 1 : -1);
          const dir = stemUp ? 1 : -1;
          svg.appendChild(el('path', {
            d: 'M' + stemX + ' ' + yStart +
               ' Q' + (stemX + 11) + ' ' + (yStart + 6 * dir) +
               ' ' + (stemX + 9) + ' ' + (yStart + 18 * dir),
            fill: 'none', stroke: colorInk, 'stroke-width': 1.4, 'stroke-linecap': 'round',
          }));
        }
      }
    }
    // Augmentation dot: one per note, placed to the right of the head.
    // Convention: if the note sits on a line, the dot floats up into the space above.
    if (opts.dotted) {
      const dotR = Math.max(1.6, noteRy * 0.42);
      const maxXoRight = Math.max.apply(null, Object.values(xo).concat([0]));
      for (let i = 0; i < notes.length; i++) {
        const n = notes[i];
        const dy = (n.position % 2 === 0) ? -(spacing / 2) : 0;
        const dx = cx + noteRx + maxXoRight + dotR + 3;
        svg.appendChild(el('circle', { cx: dx, cy: ny(n.position) + dy, r: dotR, fill: colorInk }));
      }
    }
  }

  const REST_GLYPHS = { whole: '𝄻', half: '𝄼', quarter: '𝄽', eighth: '𝄾' };
  function drawRest(svg, cx, durationId, opts) {
    opts = opts || {};
    const topY = opts.topY != null ? opts.topY : STAFF.topY;
    const bottomY = opts.bottomY != null ? opts.bottomY : STAFF.bottomY;
    const colorInk = opts.colorInk || 'var(--staff)';
    const midY = (topY + bottomY) / 2;
    const size = Math.max(26, (bottomY - topY) * 0.95);
    const glyph = REST_GLYPHS[durationId] || REST_GLYPHS.quarter;
    svg.appendChild(el('text', {
      x: cx, y: midY + size * 0.12,
      'text-anchor': 'middle',
      'font-family': opts.fontFamily || 'var(--f-music)',
      'font-size': size,
      fill: colorInk,
    }, glyph));
    if (opts.dotted) {
      const dotR = Math.max(1.8, size * 0.07);
      svg.appendChild(el('circle', { cx: cx + size * 0.35, cy: midY - size * 0.08, r: dotR, fill: colorInk }));
    }
  }
  function drawKeySignature(svg, key, opts) {
    opts = opts || {};
    const spacing = opts.spacing || STAFF.spacing;
    const bottomY = opts.bottomY != null ? opts.bottomY : STAFF.bottomY;
    const startX = opts.startX != null ? opts.startX : STAFF.leftMargin;
    const colorInk = opts.colorInk || 'var(--staff)';
    const fontSize = opts.fontSize || 22;
    const stepX = opts.stepX || 8;
    const accs = keySignatureAccidentals(key, opts.clef || 'treble');
    accs.forEach(function (a, i) {
      const x = startX + i * stepX;
      const y = bottomY - (a.position - 2) * spacing / 2 + fontSize * 0.33;
      svg.appendChild(el('text', { x: x, y: y, 'font-family': 'var(--f-music)', 'font-size': fontSize, fill: colorInk }, a.accidental === 1 ? '♯' : '♭'));
    });
  }

  function systemContent(system, staff) {
    if (staff === 'bass') {
      if (!system.bassContent) system.bassContent = {};
      return system.bassContent;
    }
    return system.content;
  }
  const PIANO_STAFF_GAP = 97; // vertical gap between treble bottom line and bass top line (px)
  function staffFrames(system) {
    const frames = [{ staff: 'treble', clef: 'treble', contentKey: 'content', topY: STAFF.topY, bottomY: STAFF.bottomY, labelY: STAFF.labelY }];
    if (system.kind === 'piano') {
      const bassTop = STAFF.bottomY + PIANO_STAFF_GAP;
      frames.push({ staff: 'bass', clef: 'bass', contentKey: 'bassContent', topY: bassTop, bottomY: bassTop + 4 * STAFF.spacing, labelY: bassTop - 26 });
    }
    return frames;
  }
  function systemSvgHeight(system) {
    return system.kind === 'piano' ? (STAFF.bottomY + PIANO_STAFF_GAP + 4 * STAFF.spacing + 36) : STAFF.H;
  }

  function renderSystemStaff(svg, sysIdx, interactive) {
    const system = state.systems[sysIdx];
    while (svg.firstChild) svg.removeChild(svg.firstChild);
    const H = systemSvgHeight(system);
    svg.setAttribute('viewBox', '0 0 ' + STAFF.W + ' ' + H);
    const slots = system.slots;
    const frames = staffFrames(system);
    const mBeats = measureBeats(parseTime(system.time));
    const playLeft = playableLeftEdge(system);
    const sw = slotWidth(slots, system);
    const rx = STAFF.W - STAFF.rightMargin;

    const isPiano = system.kind === 'piano';
    const systemTop = frames[0].topY;
    const systemBot = frames[frames.length - 1].bottomY;

    // Piano grand-staff: continuous left barline + spanning measure bars (no brace glyph)
    if (isPiano) {
      // Single systemic left barline spanning both staves
      svg.appendChild(el('line', {
        x1: STAFF.leftMargin - 6, y1: systemTop,
        x2: STAFF.leftMargin - 6, y2: systemBot,
        stroke: 'var(--staff)', 'stroke-width': 1.5,
      }));
      // Measure bars span both staves
      for (let i = 1; i < slots; i++) {
        const x = playLeft + sw * i;
        svg.appendChild(el('line', { x1: x, y1: systemTop, x2: x, y2: systemBot, stroke: 'var(--staff)', 'stroke-width': 0.9, opacity: 0.55 }));
      }
      // End-of-system double bar spans both staves
      svg.appendChild(el('line', { x1: rx - 5, y1: systemTop, x2: rx - 5, y2: systemBot, stroke: 'var(--staff)', 'stroke-width': 1.1 }));
      svg.appendChild(el('line', { x1: rx, y1: systemTop, x2: rx, y2: systemBot, stroke: 'var(--staff)', 'stroke-width': 2 }));
    }

    frames.forEach(function (f) {
      // Staff lines
      for (let i = 0; i < 5; i++) {
        const y = f.topY + i * STAFF.spacing;
        svg.appendChild(el('line', { x1: STAFF.leftMargin - 6, y1: y, x2: rx, y2: y, stroke: 'var(--staff)', 'stroke-width': 1.15 }));
      }
      // Left bar + measure/end bars drawn per-staff only for single-staff systems;
      // piano grand staff draws these once across both staves above.
      if (!isPiano) {
        svg.appendChild(el('line', { x1: STAFF.leftMargin - 6, y1: f.topY, x2: STAFF.leftMargin - 6, y2: f.bottomY, stroke: 'var(--staff)', 'stroke-width': 1.5 }));
      }
      // Clef glyph
      const cfg = CLEFS[f.clef];
      svg.appendChild(el('text', { x: STAFF.leftMargin - 2, y: f.bottomY + cfg.glyphYOffset, 'font-family': 'var(--f-music)', 'font-size': cfg.glyphFontSize, fill: 'var(--staff)' }, cfg.glyph));
      drawKeySignature(svg, staffKey(system, f.staff), { startX: STAFF.leftMargin + CLEF_WIDTH, bottomY: f.bottomY, clef: f.clef });
      drawTimeSignature(svg, system.time || '4/4', { topY: f.topY, bottomY: f.bottomY });

      if (!isPiano) {
        for (let i = 1; i < slots; i++) {
          const x = playLeft + sw * i;
          svg.appendChild(el('line', { x1: x, y1: f.topY, x2: x, y2: f.bottomY, stroke: 'var(--staff)', 'stroke-width': 0.9, opacity: 0.55 }));
        }
        svg.appendChild(el('line', { x1: rx - 5, y1: f.topY, x2: rx - 5, y2: f.bottomY, stroke: 'var(--staff)', 'stroke-width': 1.1 }));
        svg.appendChild(el('line', { x1: rx, y1: f.topY, x2: rx, y2: f.bottomY, stroke: 'var(--staff)', 'stroke-width': 2 }));
      }

      // Measure numbers (only on treble)
      if (f.staff === 'treble') {
        for (let i = 0; i < slots; i++) {
          const x = playLeft + sw * i + 4;
          svg.appendChild(el('text', { x: x, y: f.topY - 6, 'font-family': 'var(--f-body)', 'font-size': 9, 'font-weight': 500, 'letter-spacing': 0.5, fill: 'var(--ink-soft)', opacity: 0.7 }, String(i + 1)));
        }
      }

      // Events
      const contentMap = systemContent(system, f.staff);
      for (let i = 0; i < slots; i++) {
        const cell = contentMap[i];
        const items = layoutEvents(cell);
        const mLeft = playLeft + sw * i;
        const mWidth = sw;
        if (items.length === 0) {
          if (state.mode === 'chord') {
            svg.appendChild(el('text', {
              x: mLeft + mWidth / 2, y: f.labelY,
              'text-anchor': 'middle',
              'font-family': 'var(--f-display)', 'font-size': 20, 'font-style': 'italic',
              fill: 'var(--ink-soft)', opacity: 0.35,
            }, '+'));
          }
        } else {
          const inset = Math.max(10, mWidth * 0.08);
          items.forEach(function (it) {
            const cx = mLeft + (it.startBeat / mBeats) * mWidth + inset;
            const alloc = (it.beats / mBeats) * mWidth;
            const labelSize = Math.max(12, Math.min(21, alloc * 0.45));
            const e = it.evt;
            if (e.kind === 'chord') {
              drawNotesCluster(svg, chordNotes(e.root, e.quality, f.clef), cx, chordName(e.root, e.quality), {
                duration: eventDuration(e), dotted: !!e.dotted, labelSize: labelSize, bottomY: f.bottomY, labelY: f.labelY,
              });
            } else if (e.kind === 'notes') {
              const expanded = (e.notes || []).map(function (n) { return expandNote(n, f.clef); });
              drawNotesCluster(svg, expanded, cx, noteLabels(applyKeyToNotes(expanded, staffKey(system, f.staff))), {
                duration: eventDuration(e), dotted: !!e.dotted, labelSize: labelSize, bottomY: f.bottomY, labelY: f.labelY,
              });
            } else if (e.kind === 'rest') {
              drawRest(svg, cx, eventDuration(e), { topY: f.topY, bottomY: f.bottomY, dotted: !!e.dotted });
            }
          });
        }
      }

      // Click targets (per-staff when interactive)
      if (interactive) {
        for (let i = 0; i < slots; i++) {
          const x = playLeft + sw * i;
          const w = sw;
          const cell = contentMap[i];
          const items = layoutEvents(cell);
          const used = usedBeats(measureEvents(cell));
          items.forEach(function (it, evtIdx) {
            const zoneX = x + (it.startBeat / mBeats) * w;
            const zoneW = (it.beats / mBeats) * w;
            svg.appendChild(el('rect', {
              x: zoneX, y: f.topY - 44,
              width: zoneW,
              height: (f.bottomY - f.topY) + 84,
              'class': 'slot-target',
              'data-slot': i, 'data-system': sysIdx, 'data-event': evtIdx, 'data-staff': f.staff,
              tabindex: '0', role: 'button',
              'aria-label': 'Edit event ' + (evtIdx + 1) + ' in measure ' + (i + 1) + ', line ' + (sysIdx + 1) + ' (' + f.staff + ')',
            }));
          });
          const trailStartBeat = used;
          const trailBeats = mBeats - used;
          if (trailBeats > 1e-6) {
            const zoneX = x + (trailStartBeat / mBeats) * w;
            const zoneW = (trailBeats / mBeats) * w;
            svg.appendChild(el('rect', {
              x: zoneX, y: f.topY - 44,
              width: zoneW,
              height: (f.bottomY - f.topY) + 84,
              'class': 'slot-target',
              'data-slot': i, 'data-system': sysIdx, 'data-event': 'new', 'data-staff': f.staff,
              tabindex: '0', role: 'button',
              'aria-label': (items.length ? 'Add event to measure ' : (state.mode === 'chord' ? 'Add chord to measure ' : 'Place note in measure ')) + (i + 1) + ', line ' + (sysIdx + 1) + ' (' + f.staff + ')',
            }));
          }
        }
      }
    });
  }

  // --- Audio ---
  function noteMidi(note) {
    const letterIdx = LETTERS.indexOf(note.letter);
    const pitchClass = ((LETTER_PITCHES[letterIdx] + note.accidental) % 12 + 12) % 12;
    return 12 * (note.octave + 1) + pitchClass;
  }
  function noteFrequency(note) { return 440 * Math.pow(2, (noteMidi(note) - 69) / 12); }

  // Instrument voices. Each takes (ctx, note, t0, endT, master, active[]) and schedules nodes.
  const VOICES = {
    piano: function (ctx, note, t0, endT, master, active) {
      const freq = noteFrequency(note);
      const octBelow = Math.max(0, Math.log2(220 / Math.max(freq, 55)));
      const bodyT60 = 1.6 + octBelow * 1.1;
      const partials = [
        { mult: 1, amp: 1.00, t60Mult: 1.0 },
        { mult: 2, amp: 0.55, t60Mult: 0.65 },
        { mult: 3, amp: 0.28, t60Mult: 0.45 },
        { mult: 4, amp: 0.14, t60Mult: 0.35 },
        { mult: 5, amp: 0.06, t60Mult: 0.25 },
        { mult: 6, amp: 0.03, t60Mult: 0.20 },
      ];
      const tailStop = Math.min(t0 + bodyT60 + 0.2, endT + 0.45);
      partials.forEach(function (p) {
        const pf = freq * p.mult;
        if (pf > 12500) return;
        const osc = ctx.createOscillator();
        osc.type = 'sine'; osc.frequency.value = pf;
        const g = ctx.createGain();
        const tau = (bodyT60 * p.t60Mult) / 6.9;
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.exponentialRampToValueAtTime(p.amp, t0 + 0.004);
        g.gain.setTargetAtTime(0.0001, t0 + 0.004, tau);
        g.gain.setTargetAtTime(0.0001, endT, 0.08);
        osc.connect(g).connect(master);
        osc.start(t0); osc.stop(tailStop); active.push(osc);
      });
      try {
        const bufDur = 0.05;
        const bufLen = Math.max(1, Math.ceil(ctx.sampleRate * bufDur));
        const buf = ctx.createBuffer(1, bufLen, ctx.sampleRate);
        const data = buf.getChannelData(0);
        for (let i = 0; i < bufLen; i++) data[i] = Math.random() * 2 - 1;
        const src = ctx.createBufferSource(); src.buffer = buf;
        const bp = ctx.createBiquadFilter(); bp.type = 'bandpass';
        bp.frequency.value = Math.min(6000, freq * 2.5); bp.Q.value = 1.6;
        const hg = ctx.createGain();
        hg.gain.setValueAtTime(0.0001, t0);
        hg.gain.exponentialRampToValueAtTime(0.22, t0 + 0.002);
        hg.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.05);
        src.connect(bp).connect(hg).connect(master);
        src.start(t0); src.stop(t0 + bufDur + 0.02); active.push(src);
      } catch (e) {}
    },
    // Rhodes-style electric piano: sine + bell overtone + tremolo, longer sustain
    epiano: function (ctx, note, t0, endT, master, active) {
      const freq = noteFrequency(note);
      const tailStop = endT + 0.6;
      // Fundamental
      const o1 = ctx.createOscillator(); o1.type = 'sine'; o1.frequency.value = freq;
      const g1 = ctx.createGain();
      g1.gain.setValueAtTime(0.0001, t0);
      g1.gain.exponentialRampToValueAtTime(0.9, t0 + 0.006);
      g1.gain.setTargetAtTime(0.0001, endT, 0.25);
      o1.connect(g1).connect(master);
      o1.start(t0); o1.stop(tailStop); active.push(o1);
      // Bell overtone (inharmonic-ish)
      const o2 = ctx.createOscillator(); o2.type = 'sine'; o2.frequency.value = freq * 3.1;
      const g2 = ctx.createGain();
      g2.gain.setValueAtTime(0.0001, t0);
      g2.gain.exponentialRampToValueAtTime(0.35, t0 + 0.004);
      g2.gain.exponentialRampToValueAtTime(0.0002, t0 + 0.6);
      g2.gain.setTargetAtTime(0.0001, endT, 0.12);
      o2.connect(g2).connect(master);
      o2.start(t0); o2.stop(tailStop); active.push(o2);
      // Tremolo on fundamental
      const lfo = ctx.createOscillator(); lfo.type = 'sine'; lfo.frequency.value = 5;
      const lfoG = ctx.createGain(); lfoG.gain.value = 0.15;
      lfo.connect(lfoG).connect(g1.gain);
      lfo.start(t0); lfo.stop(tailStop); active.push(lfo);
    },
    // Hammond-ish drawbar organ: stacked sines, sharp attack, full sustain
    organ: function (ctx, note, t0, endT, master, active) {
      const freq = noteFrequency(note);
      const tailStop = endT + 0.08;
      const drawbars = [ { mult: 0.5, amp: 0.45 }, { mult: 1, amp: 1.0 }, { mult: 2, amp: 0.6 }, { mult: 3, amp: 0.35 }, { mult: 4, amp: 0.22 } ];
      drawbars.forEach(function (d) {
        const pf = freq * d.mult;
        if (pf > 12500 || pf < 25) return;
        const osc = ctx.createOscillator(); osc.type = 'sine'; osc.frequency.value = pf;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.exponentialRampToValueAtTime(d.amp, t0 + 0.006);
        g.gain.setValueAtTime(d.amp, endT - 0.001);
        g.gain.exponentialRampToValueAtTime(0.0001, endT + 0.06);
        osc.connect(g).connect(master);
        osc.start(t0); osc.stop(tailStop); active.push(osc);
      });
    },
    // Synth strings: sawtooth, slow attack, vibrato, filtered
    strings: function (ctx, note, t0, endT, master, active) {
      const freq = noteFrequency(note);
      const tailStop = endT + 0.5;
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2800; lp.Q.value = 0.6;
      lp.connect(master);
      [0, +7, -7].forEach(function (cents) {
        const osc = ctx.createOscillator(); osc.type = 'sawtooth';
        osc.frequency.value = freq * Math.pow(2, cents / 1200);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.exponentialRampToValueAtTime(0.28, t0 + 0.22);
        g.gain.setValueAtTime(0.28, Math.max(t0 + 0.22, endT - 0.05));
        g.gain.exponentialRampToValueAtTime(0.0001, endT + 0.35);
        osc.connect(g).connect(lp);
        osc.start(t0); osc.stop(tailStop); active.push(osc);
        // Vibrato
        const vib = ctx.createOscillator(); vib.type = 'sine'; vib.frequency.value = 5.2;
        const vibG = ctx.createGain(); vibG.gain.value = freq * 0.004;
        vib.connect(vibG).connect(osc.frequency);
        vib.start(t0 + 0.18); vib.stop(tailStop); active.push(vib);
      });
    },
    // Harpsichord: bright sawtooth filtered, very fast attack, short decay
    harpsichord: function (ctx, note, t0, endT, master, active) {
      const freq = noteFrequency(note);
      const tailStop = Math.min(endT + 0.4, t0 + 2.2);
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass';
      bp.frequency.value = Math.min(4000, freq * 3); bp.Q.value = 1.2;
      bp.connect(master);
      const osc1 = ctx.createOscillator(); osc1.type = 'sawtooth'; osc1.frequency.value = freq;
      const osc2 = ctx.createOscillator(); osc2.type = 'square'; osc2.frequency.value = freq * 2.003;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(0.6, t0 + 0.002);
      g.gain.setTargetAtTime(0.0001, t0 + 0.002, 0.28);
      g.gain.setTargetAtTime(0.0001, endT, 0.06);
      const mix = ctx.createGain(); mix.gain.value = 0.5;
      osc2.connect(mix); osc1.connect(g); mix.connect(g); g.connect(bp);
      osc1.start(t0); osc2.start(t0); osc1.stop(tailStop); osc2.stop(tailStop);
      active.push(osc1, osc2);
    },
    // Choir "ahhh": detuned sines, slow attack, airy lowpass
    choir: function (ctx, note, t0, endT, master, active) {
      const freq = noteFrequency(note);
      const tailStop = endT + 0.6;
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2200; lp.Q.value = 0.7;
      lp.connect(master);
      [0, +10, -10, +20].forEach(function (cents, i) {
        const osc = ctx.createOscillator(); osc.type = 'sine';
        osc.frequency.value = freq * Math.pow(2, cents / 1200);
        const g = ctx.createGain();
        const peak = i === 0 ? 0.5 : 0.22;
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.exponentialRampToValueAtTime(peak, t0 + 0.28);
        g.gain.setValueAtTime(peak, Math.max(t0 + 0.28, endT - 0.08));
        g.gain.exponentialRampToValueAtTime(0.0001, endT + 0.45);
        osc.connect(g).connect(lp);
        osc.start(t0); osc.stop(tailStop); active.push(osc);
      });
      // Soft vibrato
      const vib = ctx.createOscillator(); vib.type = 'sine'; vib.frequency.value = 4.8;
      const vibG = ctx.createGain(); vibG.gain.value = freq * 0.003;
      vib.connect(vibG);
      vib.start(t0); vib.stop(tailStop); active.push(vib);
    },
  };

  const synth = {
    ctx: null, active: [],
    voice: 'piano',
    setVoice: function (v) { if (VOICES[v]) this.voice = v; },
    ensure: function () {
      if (!this.ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        this.ctx = new AC();
      }
      if (this.ctx.state === 'suspended') { try { this.ctx.resume(); } catch (e) {} }
      return this.ctx;
    },
    playNotes: function (notes, startTime, duration) {
      const ctx = this.ensure();
      if (!ctx || !notes || notes.length === 0) return;
      const t0 = Math.max(startTime, ctx.currentTime + 0.005);
      const endT = t0 + duration;
      const master = ctx.createGain();
      master.gain.value = Math.min(0.42, 0.7 / Math.max(1, notes.length));
      const tone = ctx.createBiquadFilter(); tone.type = 'lowpass'; tone.frequency.value = 7000; tone.Q.value = 0.3;
      master.connect(tone).connect(ctx.destination);
      const self = this;
      const voiceFn = VOICES[this.voice] || VOICES.piano;
      notes.forEach(function (note) {
        voiceFn(ctx, note, t0, endT, master, self.active);
      });
    },
    stopAll: function () {
      this.active.forEach(function (n) { try { n.stop(); } catch (e) {} });
      this.active = [];
    },
    // Metronome tick: a short, clicky oscillator pulse. Downbeats use a higher
    // pitch than the other beats so the ear can lock onto the bar line.
    playClick: function (startTime, accent) {
      const ctx = this.ensure();
      if (!ctx) return;
      const t0 = Math.max(startTime, ctx.currentTime + 0.001);
      const freq = accent ? 1760 : 880;
      const osc = ctx.createOscillator();
      osc.type = 'square';
      osc.frequency.value = freq;
      const gain = ctx.createGain();
      // Snappy exponential decay; peak lower than the music so it never masks.
      const peak = accent ? 0.18 : 0.12;
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.exponentialRampToValueAtTime(peak, t0 + 0.002);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.055);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t0);
      osc.stop(t0 + 0.08);
      this.active.push(osc);
    },
  };

  // --- UI render ---
  const systemsHost = document.getElementById('systems');
  const nameInput = document.getElementById('template-name');

  // One tooltip shared by every system's staff — created lazily and
  // repositioned on pointermove; keeps the DOM small and lets the label
  // escape the SVG viewport without z-index battles.
  let _noteTooltipEl = null;
  function ensureNoteTooltip() {
    if (_noteTooltipEl) return _noteTooltipEl;
    const t = document.createElement('div');
    t.id = 'note-tooltip';
    t.className = 'note-tooltip';
    t.setAttribute('aria-hidden', 'true');
    document.body.appendChild(t);
    _noteTooltipEl = t;
    return t;
  }
  function hideNoteTooltip() {
    if (_noteTooltipEl) _noteTooltipEl.classList.remove('show');
  }

  function makeSystemElement(sysIdx) {
    const sheet = document.createElement('div');
    sheet.className = 'staff-sheet';
    sheet.setAttribute('data-system', sysIdx);

    const head = document.createElement('div');
    head.className = 'system-head';
    const label = document.createElement('div');
    label.className = 'label';
    label.innerHTML = '<b>Line ' + (sysIdx + 1) + '</b>';
    head.appendChild(label);
    const spacer = document.createElement('div');
    spacer.className = 'system-head-spacer';
    head.appendChild(spacer);

    const timeWrap = document.createElement('div');
    timeWrap.className = 'time-select';
    const timeSel = document.createElement('select');
    timeSel.setAttribute('aria-label', 'Time signature for line ' + (sysIdx + 1));
    TIME_SIGS.forEach(function (t) {
      const opt = document.createElement('option');
      opt.value = t; opt.textContent = t;
      timeSel.appendChild(opt);
    });
    const currentTime = state.systems[sysIdx].time || '4/4';
    timeSel.value = currentTime;
    timeWrap.innerHTML = '<span>Time</span>';
    timeWrap.appendChild(timeSel);
    head.appendChild(timeWrap);

    const stepper = document.createElement('div');
    stepper.className = 'stepper';
    stepper.innerHTML = '<span class="label">Measures</span>' +
      '<button class="less" aria-label="Remove measure">−</button>' +
      '<span class="count"></span>' +
      '<button class="more" aria-label="Add measure">+</button>';
    head.appendChild(stepper);

    timeSel.addEventListener('change', function () {
      if (player.playing) player.stop();
      state.systems[sysIdx].time = timeSel.value;
      const shrunk = fitSystemDurations(state.systems[sysIdx]);
      save(); renderAll();
      if (shrunk > 0) showToast(shrunk + ' note' + (shrunk > 1 ? 's' : '') + ' shrunk to fit');
    });

    // Per-piano-line bass key selector
    if (state.systems[sysIdx].kind === 'piano') {
      const bassWrap = document.createElement('div');
      bassWrap.className = 'time-select';
      bassWrap.innerHTML = '<span>Bass key</span>';
      const bassSel = document.createElement('select');
      bassSel.setAttribute('aria-label', 'Bass staff key signature for line ' + (sysIdx + 1));
      const inheritOpt = document.createElement('option');
      inheritOpt.value = '__inherit__';
      inheritOpt.textContent = 'Same as treble';
      bassSel.appendChild(inheritOpt);
      CIRCLE_KEYS.forEach(function (k) {
        const opt = document.createElement('option');
        opt.value = k; opt.textContent = prettyRoot(k) + ' major';
        bassSel.appendChild(opt);
      });
      bassSel.value = state.systems[sysIdx].bassKey || '__inherit__';
      bassSel.addEventListener('change', function () {
        if (player.playing) player.stop();
        const v = bassSel.value;
        if (v === '__inherit__') delete state.systems[sysIdx].bassKey;
        else state.systems[sysIdx].bassKey = v;
        save(); renderAll();
      });
      bassWrap.appendChild(bassSel);
      head.appendChild(bassWrap);
    }

    const removeBtn = document.createElement('button');
    removeBtn.className = 'btn-tiny remove-system';
    removeBtn.setAttribute('aria-label', 'Remove line ' + (sysIdx + 1));
    removeBtn.textContent = 'Remove line';
    head.appendChild(removeBtn);

    const container = document.createElement('div');
    container.className = 'staff-container';
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('class', 'staff');
    svg.setAttribute('viewBox', '0 0 1000 200');
    svg.setAttribute('preserveAspectRatio', 'xMinYMid meet');
    svg.setAttribute('role', 'img');
    svg.setAttribute('data-system', sysIdx);
    container.appendChild(svg);
    sheet.appendChild(head);
    sheet.appendChild(container);

    stepper.querySelector('.less').addEventListener('click', function () {
      const sys = state.systems[sysIdx];
      if (sys.slots <= 1) return;
      if (player.playing) player.stop();
      sys.slots--;
      const cmaps = [sys.content];
      if (sys.kind === 'piano' && sys.bassContent) cmaps.push(sys.bassContent);
      cmaps.forEach(function (cm) {
        Object.keys(cm).forEach(function (k) {
          if (parseInt(k, 10) >= sys.slots) delete cm[k];
        });
      });
      save(); renderAll();
    });
    stepper.querySelector('.more').addEventListener('click', function () {
      const sys = state.systems[sysIdx];
      if (sys.slots >= 16) return;
      sys.slots++;
      save(); renderAll();
    });
    removeBtn.addEventListener('click', function () {
      if (state.systems.length <= 1) { showToast('Need at least one line'); return; }
      if (player.playing) player.stop();
      state.systems.splice(sysIdx, 1);
      save(); renderAll();
    });

    svg.addEventListener('click', function (e) {
      const target = e.target.closest('.slot-target');
      if (!target) return;
      const slot = parseInt(target.getAttribute('data-slot'), 10);
      const sIdx = parseInt(target.getAttribute('data-system'), 10);
      const evtAttr = target.getAttribute('data-event');
      const evtIdx = evtAttr === 'new' ? null : parseInt(evtAttr, 10);
      const staff = target.getAttribute('data-staff') || 'treble';
      if (state.mode === 'chord') handleChordClick(sIdx, slot, evtIdx, staff);
      else if (state.mode === 'rests') handleRestClick(sIdx, slot, evtIdx, staff);
      else handleNoteClick(sIdx, slot, evtIdx, e, svg, staff);
    });
    // Hover tooltip showing the pitch at the pointer's Y — only in Notes mode,
    // where pointer Y actually determines what will be placed. Same coordinate
    // math as the click handler so the preview matches the placement exactly.
    svg.addEventListener('pointermove', function (e) {
      const tip = ensureNoteTooltip();
      if (state.mode !== 'notes') { hideNoteTooltip(); return; }
      const target = e.target.closest('.slot-target');
      if (!target) { hideNoteTooltip(); return; }
      const sIdx = parseInt(target.getAttribute('data-system'), 10);
      const staff = target.getAttribute('data-staff') || 'treble';
      const sys = state.systems[sIdx];
      if (!sys) { hideNoteTooltip(); return; }
      const frames = staffFrames(sys);
      const frame = frames.find(function (f) { return f.staff === staff; }) || frames[0];
      const pt = svg.createSVGPoint();
      pt.x = e.clientX; pt.y = e.clientY;
      const ctm = svg.getScreenCTM();
      if (!ctm) { hideNoteTooltip(); return; }
      const p = pt.matrixTransform(ctm.inverse());
      const position = positionFromY(p.y, frame.bottomY);
      const expanded = expandNote({ position: position, accidental: 0 }, frame.clef);
      const placedAcc = effectiveAccidental(expanded.letter, state.accidental, staffKey(sys, staff));
      tip.textContent = noteLabel({ letter: expanded.letter, accidental: placedAcc }) + expanded.octave;
      tip.style.left = e.clientX + 'px';
      tip.style.top = e.clientY + 'px';
      tip.classList.add('show');
    });
    svg.addEventListener('pointerleave', hideNoteTooltip);
    svg.addEventListener('keydown', function (e) {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      const target = e.target.closest('.slot-target');
      if (!target) return;
      e.preventDefault();
      const slot = parseInt(target.getAttribute('data-slot'), 10);
      const sIdx = parseInt(target.getAttribute('data-system'), 10);
      const evtAttr = target.getAttribute('data-event');
      const evtIdx = evtAttr === 'new' ? null : parseInt(evtAttr, 10);
      const staff = target.getAttribute('data-staff') || 'treble';
      if (state.mode === 'chord') handleChordClick(sIdx, slot, evtIdx, staff);
      else if (state.mode === 'rests') handleRestClick(sIdx, slot, evtIdx, staff);
      else {
        // Keyboard: place/toggle middle-of-staff note in a note event (new or edit existing)
        const sys = state.systems[sIdx];
        const content = systemContent(sys, staff);
        const events = measureEvents(content[slot]).slice();
        const defaultPos = 6;
        const kbClef = staff === 'bass' ? 'bass' : 'treble';
        const kbLetter = letterAtPosition(defaultPos, kbClef);
        const kbAcc = effectiveAccidental(kbLetter, state.accidental, staffKey(sys, staff));
        if (evtIdx == null || !events[evtIdx] || events[evtIdx].kind !== 'notes') {
          const mBeats = measureBeats(parseTime(sys.time));
          const remaining = mBeats - usedBeats(events);
          if (remaining <= 0) { showToast('Measure is full'); return; }
          const fitted = fitEventToMeasure(state.duration, state.dotted, remaining);
          const noteEvt = { kind: 'notes', notes: [{ position: defaultPos, accidental: kbAcc }], duration: fitted.duration };
          if (fitted.dotted) noteEvt.dotted = true;
          events.push(noteEvt);
        } else {
          const evt = Object.assign({}, events[evtIdx]);
          const notes = (evt.notes || []).slice();
          const idx = notes.findIndex(function (n) { return n.position === defaultPos; });
          if (idx >= 0) notes.splice(idx, 1);
          else notes.push({ position: defaultPos, accidental: kbAcc });
          if (notes.length === 0) { events.splice(evtIdx, 1); }
          else { evt.notes = notes; events[evtIdx] = evt; }
        }
        setMeasureIn(content, slot, events);
        save(); renderAll();
      }
    });

    return { sheet: sheet, svg: svg, countEl: stepper.querySelector('.count'), removeBtn: removeBtn };
  }

  function renderAll() {
    systemsHost.innerHTML = '';
    state.systems.forEach(function (sys, i) {
      const built = makeSystemElement(i);
      systemsHost.appendChild(built.sheet);
      renderSystemStaff(built.svg, i, true);
      built.countEl.textContent = sys.slots;
      built.removeBtn.hidden = state.systems.length <= 1;
    });

    if (document.activeElement !== nameInput) nameInput.value = state.name;
    const tempoEl = document.getElementById('tempo-value');
    if (tempoEl) tempoEl.textContent = state.tempo;
    const markingSel = document.getElementById('tempo-marking');
    if (markingSel) {
      if (!markingSel.options.length) {
        TEMPO_MARKINGS.forEach(function (m) {
          const opt = document.createElement('option');
          opt.value = m.id;
          opt.textContent = m.label;
          opt.title = m.gloss + ' (' + m.min + '–' + m.max + ' bpm)';
          markingSel.appendChild(opt);
        });
      }
      const current = tempoMarkingFor(state.tempo);
      if (markingSel.value !== current.id) markingSel.value = current.id;
    }
    const metroBtn = document.getElementById('btn-metronome');
    if (metroBtn) {
      const on = !!state.metronome;
      metroBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
      metroBtn.classList.toggle('active', on);
    }
    document.body.setAttribute('data-mode', state.mode);
    document.getElementById('mode-chord').setAttribute('aria-pressed', state.mode === 'chord' ? 'true' : 'false');
    document.getElementById('mode-notes').setAttribute('aria-pressed', state.mode === 'notes' ? 'true' : 'false');
    document.getElementById('mode-rests').setAttribute('aria-pressed', state.mode === 'rests' ? 'true' : 'false');
    document.getElementById('accidentals-wrap').hidden = state.mode !== 'notes';
    document.getElementById('mode-hint').textContent = state.mode === 'chord'
      ? 'Click a measure to place a chord — the current duration applies.'
      : state.mode === 'rests'
      ? 'Click a measure to place a rest — the current duration applies. Click a rest to remove it.'
      : 'Click the staff to place a notehead at the nearest line or space. Click again to remove.';
    document.querySelectorAll('.modifier-group [data-acc]').forEach(function (b) {
      b.setAttribute('aria-pressed', parseInt(b.getAttribute('data-acc'), 10) === state.accidental ? 'true' : 'false');
    });
    document.querySelectorAll('.modifier-group [data-dur]').forEach(function (b) {
      b.setAttribute('aria-pressed', b.getAttribute('data-dur') === state.duration ? 'true' : 'false');
    });
    document.querySelectorAll('.modifier-group [data-dot]').forEach(function (b) {
      b.setAttribute('aria-pressed', state.dotted ? 'true' : 'false');
    });
    renderFifths();
  }

  // --- Picker ---
  const pickerModal = document.getElementById('picker-modal');
  const pickerSub = document.getElementById('picker-sub');
  const previewName = document.getElementById('preview-name');
  const previewSvg = document.getElementById('preview-svg');
  const btnRemove = document.getElementById('btn-remove-chord');
  let picker = { sysIdx: 0, slot: null, evtIdx: null, root: 'C', quality: '', duration: 'quarter', dotted: false, isNew: true };

  function handleChordClick(sysIdx, slot, evtIdx, staff) {
    staff = staff || 'treble';
    const sys = state.systems[sysIdx];
    const content = systemContent(sys, staff);
    const events = measureEvents(content[slot]);
    if (evtIdx == null) {
      // Trailing zone — add new chord event
      const mBeats = measureBeats(parseTime(sys.time));
      const remaining = mBeats - usedBeats(events);
      if (remaining <= 0) { showToast('Measure is full'); return; }
      const fitted = fitEventToMeasure(state.duration, state.dotted, remaining);
      openPicker(sysIdx, slot, null, { root: 'C', quality: '', duration: fitted.duration, dotted: fitted.dotted }, staff);
    } else {
      const evt = events[evtIdx];
      if (!evt) return;
      openPicker(sysIdx, slot, evtIdx, evt.kind === 'chord'
        ? { root: evt.root, quality: evt.quality, duration: eventDuration(evt), dotted: !!evt.dotted }
        : { root: 'C', quality: '', duration: eventDuration(evt), dotted: !!evt.dotted }, staff);
    }
  }

  function handleRestClick(sysIdx, slot, evtIdx, staff) {
    staff = staff || 'treble';
    const sys = state.systems[sysIdx];
    const content = systemContent(sys, staff);
    const events = measureEvents(content[slot]).slice();
    if (evtIdx != null) {
      // Click an existing event in rests mode → if it's a rest, remove; else convert to a rest of same duration
      const evt = events[evtIdx];
      if (!evt) return;
      if (evt.kind === 'rest') {
        events.splice(evtIdx, 1);
      } else {
        const restEvt = { kind: 'rest', duration: eventDuration(evt) };
        if (evt.dotted) restEvt.dotted = true;
        events[evtIdx] = restEvt;
      }
    } else {
      const mBeats = measureBeats(parseTime(sys.time));
      const remaining = mBeats - usedBeats(events);
      if (remaining <= 0) { showToast('Measure is full'); return; }
      const fitted = fitEventToMeasure(state.duration, state.dotted, remaining);
      const restEvt = { kind: 'rest', duration: fitted.duration };
      if (fitted.dotted) restEvt.dotted = true;
      events.push(restEvt);
    }
    setMeasureIn(content, slot, events);
    save(); renderAll();
  }

  function openPicker(sysIdx, slot, evtIdx, seed, staff) {
    seed = seed || { root: 'C', quality: '', duration: state.duration, dotted: state.dotted };
    staff = staff || 'treble';
    const sys = state.systems[sysIdx];
    const content = systemContent(sys, staff);
    const events = measureEvents(content[slot]);
    const existingEvt = evtIdx != null ? events[evtIdx] : null;
    picker = {
      sysIdx: sysIdx, slot: slot, evtIdx: evtIdx, staff: staff,
      root: seed.root, quality: seed.quality, duration: seed.duration, dotted: !!seed.dotted,
      isNew: evtIdx == null,
    };
    pickerSub.textContent = (existingEvt
      ? (existingEvt.kind === 'chord' ? 'Edit chord' : 'Replace notes with chord')
      : 'Add chord')
      + ' — line ' + (sysIdx + 1) + (sys.kind === 'piano' ? ' (' + staff + ')' : '')
      + ', measure ' + (slot + 1)
      + (evtIdx != null ? ', event ' + (evtIdx + 1) : '');
    btnRemove.hidden = evtIdx == null;
    renderPicker();
    pickerModal.classList.add('open');
    const first = document.querySelector('#root-row .picker-btn.selected') || document.querySelector('#root-row .picker-btn');
    if (first) first.focus();
  }
  function closePicker() { pickerModal.classList.remove('open'); }

  function renderPicker() {
    const rootRow = document.getElementById('root-row');
    rootRow.innerHTML = '';
    ROOTS.forEach(function (r) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'picker-btn' + (r === picker.root ? ' selected' : '');
      b.textContent = prettyRoot(r);
      b.addEventListener('click', function () { picker.root = r; renderPicker(); });
      rootRow.appendChild(b);
    });
    const qRow = document.getElementById('quality-row');
    qRow.innerHTML = '';
    QUALITIES.forEach(function (q) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'picker-btn quality' + (q.id === picker.quality ? ' selected' : '');
      b.textContent = q.label;
      b.addEventListener('click', function () { picker.quality = q.id; renderPicker(); });
      qRow.appendChild(b);
    });
    // Duration row (constrained to what fits in this measure)
    const sys = state.systems[picker.sysIdx];
    const pickerContent = systemContent(sys, picker.staff || 'treble');
    const mBeats = measureBeats(parseTime(sys.time));
    const otherBeats = usedBeats(measureEvents(pickerContent[picker.slot])) - (picker.evtIdx != null
      ? eventBeats(measureEvents(pickerContent[picker.slot])[picker.evtIdx])
      : 0);
    const availableBeats = mBeats - Math.max(0, otherBeats);
    const dRow = document.getElementById('duration-row');
    dRow.innerHTML = '';
    DURATION_ORDER.forEach(function (d) {
      const b = document.createElement('button');
      b.type = 'button';
      const fits = durationBeats(d, picker.dotted) <= availableBeats + 1e-6;
      b.className = 'picker-btn quality' + (d === picker.duration ? ' selected' : '');
      b.disabled = !fits;
      b.style.opacity = fits ? '' : '0.4';
      b.style.cursor = fits ? 'pointer' : 'not-allowed';
      const glyphs = { whole: '𝅝', half: '𝅗𝅥', quarter: '𝅘𝅥', eighth: '𝅘𝅥𝅮' };
      b.innerHTML = '<span style="font-family: var(--f-music); font-size: 15px; margin-right: 4px;">' + glyphs[d] + '</span>' + d;
      if (fits) b.addEventListener('click', function () { picker.duration = d; renderPicker(); });
      dRow.appendChild(b);
    });
    // Dotted toggle: inline with the duration row, disabled when 1.5x wouldn't fit.
    const dotBtn = document.createElement('button');
    dotBtn.type = 'button';
    const dottedFits = durationBeats(picker.duration, true) <= availableBeats + 1e-6;
    const dotActive = !!picker.dotted && dottedFits;
    dotBtn.className = 'picker-btn quality' + (dotActive ? ' selected' : '');
    dotBtn.disabled = !dottedFits;
    dotBtn.style.opacity = dottedFits ? '' : '0.4';
    dotBtn.style.cursor = dottedFits ? 'pointer' : 'not-allowed';
    dotBtn.setAttribute('aria-pressed', dotActive ? 'true' : 'false');
    dotBtn.innerHTML = '<span style="font-weight:700; font-size:18px; margin-right:4px;">·</span>dotted';
    if (dottedFits) dotBtn.addEventListener('click', function () { picker.dotted = !picker.dotted; renderPicker(); });
    dRow.appendChild(dotBtn);
    const fittedPick = fitEventToMeasure(picker.duration, !!picker.dotted, availableBeats);
    picker.duration = fittedPick.duration;
    picker.dotted = fittedPick.dotted;
    previewName.textContent = chordName(picker.root, picker.quality);
    renderMiniStaff(previewSvg, picker.root, picker.quality, picker.staff || 'treble');
  }

  function renderMiniStaff(svg, root, quality, staff) {
    staff = staff || 'treble';
    const cfg = CLEFS[staff];
    while (svg.firstChild) svg.removeChild(svg.firstChild);
    svg.setAttribute('viewBox', '0 0 220 130');
    const W = 220;
    const topY = 42, spacing = 10;
    const bottomY = topY + 4 * spacing;
    for (let i = 0; i < 5; i++) {
      const y = topY + i * spacing;
      svg.appendChild(el('line', { x1: 24, y1: y, x2: W - 10, y2: y, stroke: 'var(--staff)', 'stroke-width': 1 }));
    }
    svg.appendChild(el('line', { x1: 24, y1: topY, x2: 24, y2: bottomY, stroke: 'var(--staff)', 'stroke-width': 1.2 }));
    const miniClefSize = staff === 'bass' ? 40 : 60;
    const miniClefY = bottomY + (staff === 'bass' ? -16 : 4);
    svg.appendChild(el('text', { x: 10, y: miniClefY, 'font-family': 'var(--f-music)', 'font-size': miniClefSize, fill: 'var(--staff)' }, cfg.glyph));
    drawNotesCluster(svg, chordNotes(root, quality, staff), 140, null, {
      spacing: spacing, bottomY: bottomY,
      ledgerHalf: 9, noteRx: 5.8, noteRy: 4.2,
      accSize: 14, accOffset: 9, duration: state.duration,
    });
  }

  // --- Toast / play ---
  function showToast(msg) {
    const t = document.getElementById('toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(showToast._t);
    showToast._t = setTimeout(function () { t.classList.remove('show'); }, 1800);
  }
  const btnPlay = document.getElementById('btn-play');
  const btnPlayLabel = document.getElementById('btn-play-label');
  function setPlayingSlot(sysIdx, slotIdx, evtIdx, staff) {
    // Clear policy:
    //  - Finishing playback (sysIdx == null): remove every highlight.
    //  - Otherwise: remove highlights on OTHER systems entirely (one system at a time),
    //    and on the same system remove only the same staff's highlight so a piano grand
    //    staff keeps the other staff's current highlight (treble + bass play together).
    document.querySelectorAll('.slot-target[data-playing]').forEach(function (el) {
      if (sysIdx == null) { el.removeAttribute('data-playing'); return; }
      const sameSys = el.getAttribute('data-system') === String(sysIdx);
      if (!sameSys) { el.removeAttribute('data-playing'); return; }
      if (el.getAttribute('data-staff') === staff) el.removeAttribute('data-playing');
    });
    if (sysIdx == null) return;
    const svg = document.querySelector('svg.staff[data-system="' + sysIdx + '"]');
    if (!svg) return;
    const staffSel = staff ? '[data-staff="' + staff + '"]' : '';
    let sel = null;
    if (evtIdx != null) {
      sel = svg.querySelector('.slot-target[data-slot="' + slotIdx + '"][data-event="' + evtIdx + '"]' + staffSel);
    }
    if (!sel) sel = svg.querySelector('.slot-target[data-slot="' + slotIdx + '"]' + staffSel);
    if (sel) sel.setAttribute('data-playing', 'true');
  }
  function updatePlayButton() {
    if (player.playing) {
      btnPlay.classList.add('playing');
      btnPlay.setAttribute('aria-label', 'Stop playback');
      btnPlayLabel.textContent = 'Stop';
    } else {
      btnPlay.classList.remove('playing');
      btnPlay.setAttribute('aria-label', 'Play all lines');
      btnPlayLabel.textContent = 'Play';
    }
  }

  const player = {
    playing: false, timers: [],
    start: function () {
      if (this.playing) { this.stop(); return; }
      const ctx = synth.ensure();
      if (!ctx) { showToast('Audio not available'); return; }

      // Each item is a scheduled sound/highlight at an absolute beat offset from the system's start.
      const scheduled = [];
      // Metronome ticks: one per notated beat of each system's time signature.
      // tickBeats is the tick length in quarter-note beats (4/den), so there
      // are `time.num` ticks per measure. The first tick of each measure is an
      // accent.
      const metroTicks = [];
      let totalBeats = 0;
      state.systems.forEach(function (sys, sysIdx) {
        const time = parseTime(sys.time);
        const mBeats = measureBeats(time);
        const frames = staffFrames(sys);
        const sysStart = totalBeats;
        frames.forEach(function (f) {
          const contentMap = systemContent(sys, f.staff);
          for (let i = 0; i < sys.slots; i++) {
            const events = measureEvents(contentMap[i]);
            const measureStart = sysStart + i * mBeats;
            let beatCursor = 0;
            events.forEach(function (evt, evtIdx) {
              const b = eventBeats(evt);
              scheduled.push({
                sysIdx: sysIdx, slotIdx: i, evtIdx: evtIdx, staff: f.staff, clef: f.clef,
                evt: evt, beats: b, startBeat: measureStart + beatCursor,
              });
              beatCursor += b;
            });
          }
        });
        if (state.metronome) {
          const tickBeats = 4 / time.den;
          const ticksThisSystem = sys.slots * time.num;
          for (let j = 0; j < ticksThisSystem; j++) {
            metroTicks.push({ startBeat: sysStart + j * tickBeats, accent: j % time.num === 0 });
          }
        }
        totalBeats += sys.slots * mBeats;
      });
      if (scheduled.length === 0) { showToast('Add chords or notes first'); return; }

      this.playing = true;
      const beat = 60 / state.tempo;
      const t0 = ctx.currentTime + 0.08;
      const self = this;
      let endBeat = 0;
      scheduled.forEach(function (it) {
        const when = t0 + it.startBeat * beat;
        const dur = it.beats * beat;
        synth.playNotes(applyKeyToNotes(eventNotes(it.evt, it.clef), staffKey(state.systems[it.sysIdx], it.staff)), when, dur * 0.92);
        const delayMs = Math.max(0, (when - ctx.currentTime) * 1000);
        self.timers.push(setTimeout(function () { setPlayingSlot(it.sysIdx, it.slotIdx, it.evtIdx, it.staff); }, delayMs));
        if (it.startBeat + it.beats > endBeat) endBeat = it.startBeat + it.beats;
      });
      metroTicks.forEach(function (t) {
        synth.playClick(t0 + t.startBeat * beat, t.accent);
      });
      const totalMs = Math.max(0, endBeat * beat * 1000 + 140);
      this.timers.push(setTimeout(function () { self.finish(); }, totalMs));
      updatePlayButton();
      if (typeof remote !== 'undefined' && remote && remote.onLocalPlay) remote.onLocalPlay();
    },
    finish: function () {
      this.timers.forEach(clearTimeout);
      this.timers = [];
      this.playing = false;
      setPlayingSlot(null);
      updatePlayButton();
      if (typeof remote !== 'undefined' && remote && remote.onLocalStop) remote.onLocalStop();
    },
    stop: function () { synth.stopAll(); this.finish(); },
  };

  // --- Export ---
  function resolveVar(name) { return getComputedStyle(document.documentElement).getPropertyValue(name).trim(); }
  function drawSystemToSvg(parent, sysIdx, offsetY, colors) {
    const g = document.createElementNS(SVG_NS, 'g');
    g.setAttribute('transform', 'translate(0,' + offsetY + ')');
    parent.appendChild(g);
    const sys = state.systems[sysIdx];
    const frames = staffFrames(sys);
    const mBeats = measureBeats(parseTime(sys.time));
    const playLeft = playableLeftEdge(sys);
    const sw = slotWidth(sys.slots, sys);
    const rx = STAFF.W - STAFF.rightMargin;

    const isPianoE = sys.kind === 'piano';
    const systemTopE = frames[0].topY;
    const systemBotE = frames[frames.length - 1].bottomY;
    if (isPianoE) {
      g.appendChild(el('line', { x1: STAFF.leftMargin - 6, y1: systemTopE, x2: STAFF.leftMargin - 6, y2: systemBotE, stroke: colors.staff, 'stroke-width': 1.5 }));
      for (let i = 1; i < sys.slots; i++) {
        const x = playLeft + sw * i;
        g.appendChild(el('line', { x1: x, y1: systemTopE, x2: x, y2: systemBotE, stroke: colors.staff, 'stroke-width': 0.9, opacity: 0.55 }));
      }
      g.appendChild(el('line', { x1: rx - 5, y1: systemTopE, x2: rx - 5, y2: systemBotE, stroke: colors.staff, 'stroke-width': 1.1 }));
      g.appendChild(el('line', { x1: rx, y1: systemTopE, x2: rx, y2: systemBotE, stroke: colors.staff, 'stroke-width': 2 }));
    }

    frames.forEach(function (f) {
      for (let i = 0; i < 5; i++) {
        const y = f.topY + i * STAFF.spacing;
        g.appendChild(el('line', { x1: STAFF.leftMargin - 6, y1: y, x2: rx, y2: y, stroke: colors.staff, 'stroke-width': 1.15 }));
      }
      if (!isPianoE) {
        g.appendChild(el('line', { x1: STAFF.leftMargin - 6, y1: f.topY, x2: STAFF.leftMargin - 6, y2: f.bottomY, stroke: colors.staff, 'stroke-width': 1.5 }));
      }
      const cfg = CLEFS[f.clef];
      g.appendChild(el('text', { x: STAFF.leftMargin - 2, y: f.bottomY + cfg.glyphYOffset, 'font-family': 'Noto Music, Bravura, Segoe UI Symbol, serif', 'font-size': cfg.glyphFontSize, fill: colors.staff }, cfg.glyph));
      drawKeySignature(g, staffKey(sys, f.staff), { startX: STAFF.leftMargin + CLEF_WIDTH, bottomY: f.bottomY, clef: f.clef, colorInk: colors.staff });
      drawTimeSignature(g, sys.time || '4/4', { topY: f.topY, bottomY: f.bottomY, colorInk: colors.staff });
      if (!isPianoE) {
        for (let i = 1; i < sys.slots; i++) {
          const x = playLeft + sw * i;
          g.appendChild(el('line', { x1: x, y1: f.topY, x2: x, y2: f.bottomY, stroke: colors.staff, 'stroke-width': 0.9, opacity: 0.55 }));
        }
        g.appendChild(el('line', { x1: rx - 5, y1: f.topY, x2: rx - 5, y2: f.bottomY, stroke: colors.staff, 'stroke-width': 1.1 }));
        g.appendChild(el('line', { x1: rx, y1: f.topY, x2: rx, y2: f.bottomY, stroke: colors.staff, 'stroke-width': 2 }));
      }
      if (f.staff === 'treble') {
        for (let i = 0; i < sys.slots; i++) {
          const x = playLeft + sw * i + 4;
          g.appendChild(el('text', { x: x, y: f.topY - 6, 'font-family': 'Inter, system-ui, sans-serif', 'font-size': 9, 'font-weight': 500, fill: colors.inkSoft, opacity: 0.7 }, String(i + 1)));
        }
      }
      const contentMap = systemContent(sys, f.staff);
      for (let i = 0; i < sys.slots; i++) {
        const items = layoutEvents(contentMap[i]);
        if (items.length === 0) continue;
        const mLeft = playLeft + sw * i;
        const mWidth = sw;
        const insetX = Math.max(10, mWidth * 0.08);
        items.forEach(function (it) {
          const cx = mLeft + (it.startBeat / mBeats) * mWidth + insetX;
          const alloc = (it.beats / mBeats) * mWidth;
          const labelSize = Math.max(12, Math.min(21, alloc * 0.45));
          const e = it.evt;
          if (e.kind === 'chord') {
            drawNotesCluster(g, chordNotes(e.root, e.quality, f.clef), cx, chordName(e.root, e.quality), { colorInk: colors.staff, colorAccent: colors.accent, duration: eventDuration(e), dotted: !!e.dotted, labelSize: labelSize, bottomY: f.bottomY, labelY: f.labelY });
          } else if (e.kind === 'notes') {
            const expanded = (e.notes || []).map(function (n) { return expandNote(n, f.clef); });
            drawNotesCluster(g, expanded, cx, noteLabels(applyKeyToNotes(expanded, staffKey(sys, f.staff))), { colorInk: colors.staff, colorAccent: colors.accent, duration: eventDuration(e), dotted: !!e.dotted, labelSize: labelSize, bottomY: f.bottomY, labelY: f.labelY });
          } else if (e.kind === 'rest') {
            drawRest(g, cx, eventDuration(e), { topY: f.topY, bottomY: f.bottomY, colorInk: colors.staff, dotted: !!e.dotted });
          }
        });
      }
    });
  }

  function serializeStaff() {
    const colors = {
      staff: resolveVar('--staff') || '#231c14',
      accent: resolveVar('--accent') || '#7a1e26',
      paper: resolveVar('--paper') || '#faf4e4',
      inkSoft: resolveVar('--ink-soft') || '#8d7d69',
      ink: resolveVar('--ink') || '#1c1711',
    };
    const titleH = 36;
    const nSys = state.systems.length;
    const sysHs = state.systems.map(systemSvgHeight);
    const H = titleH + sysHs.reduce(function (a, b) { return a + b; }, 0);
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('xmlns', SVG_NS);
    svg.setAttribute('viewBox', '0 0 ' + STAFF.W + ' ' + H);
    svg.setAttribute('width', STAFF.W * 2);
    svg.setAttribute('height', H * 2);
    svg.appendChild(el('rect', { x: 0, y: 0, width: STAFF.W, height: H, fill: colors.paper }));
    svg.appendChild(el('text', {
      x: STAFF.W / 2, y: 24, 'text-anchor': 'middle',
      'font-family': 'Fraunces, Georgia, serif', 'font-style': 'italic', 'font-weight': 600, 'font-size': 20, fill: colors.ink,
    }, (state.name || 'Untitled Progression') + '  ·  ' + prettyKey(state.key)));
    let yCursor = titleH;
    for (let i = 0; i < nSys; i++) {
      drawSystemToSvg(svg, i, yCursor, colors);
      yCursor += sysHs[i];
    }
    const str = new XMLSerializer().serializeToString(svg);
    return { url: 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(str), width: STAFF.W, height: H };
  }

  function renderToPNG() {
    return new Promise(function (resolve, reject) {
      const paperColor = resolveVar('--paper') || '#faf4e4';
      const out = serializeStaff();
      const img = new Image();
      img.onload = function () {
        const scale = 2;
        const canvas = document.createElement('canvas');
        canvas.width = out.width * scale;
        canvas.height = out.height * scale;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = paperColor;
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas);
      };
      img.onerror = function () { reject(new Error('Failed to render staff image.')); };
      img.src = out.url;
    });
  }

  function slugify(s) {
    return (s || 'chord-sheet').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'chord-sheet';
  }
  function showExport(dataUrl) {
    document.getElementById('export-img').src = dataUrl;
    document.getElementById('export-modal').classList.add('open');
  }

  let downloadsNs = null, downloadsResolved = false;
  async function getDownloads() {
    if (downloadsResolved) return downloadsNs;
    try {
      downloadsNs = window.claude && window.claude.use ? await window.claude.use('downloads') : null;
    } catch (e) { downloadsNs = null; }
    downloadsResolved = true;
    return downloadsNs;
  }

  // --- Note click handling (needs the clicked svg to compute coords) ---
  function handleNoteClick(sysIdx, slot, evtIdx, event, svg, staff) {
    staff = staff || 'treble';
    const sys = state.systems[sysIdx];
    const frames = staffFrames(sys);
    const frame = frames.find(function (f) { return f.staff === staff; }) || frames[0];
    const pt = svg.createSVGPoint();
    pt.x = event.clientX; pt.y = event.clientY;
    const p = pt.matrixTransform(svg.getScreenCTM().inverse());
    const position = positionFromY(p.y, frame.bottomY);
    const content = systemContent(sys, staff);
    const events = measureEvents(content[slot]).slice();
    const mBeats = measureBeats(parseTime(sys.time));
    let addedNote = null;

    const placedLetter = letterAtPosition(position, frame.clef);
    const placedAcc = effectiveAccidental(placedLetter, state.accidental, staffKey(sys, staff));
    if (evtIdx == null) {
      const remaining = mBeats - usedBeats(events);
      if (remaining <= 0) { showToast('Measure is full'); return; }
      const fitted = fitEventToMeasure(state.duration, state.dotted, remaining);
      const noteRec = { position: position, accidental: placedAcc };
      const noteEvt = { kind: 'notes', notes: [noteRec], duration: fitted.duration };
      if (fitted.dotted) noteEvt.dotted = true;
      events.push(noteEvt);
      addedNote = noteRec;
    } else {
      const evt = events[evtIdx];
      if (!evt) return;
      let notes;
      let duration = eventDuration(evt);
      const wasDotted = !!evt.dotted;
      if (evt.kind === 'notes') {
        notes = (evt.notes || []).slice();
      } else {
        notes = chordNotes(evt.root, evt.quality, staff).map(function (n) {
          return { position: n.position, accidental: n.accidental };
        });
      }
      const idx = notes.findIndex(function (n) { return n.position === position; });
      if (idx >= 0) {
        if ((notes[idx].accidental || 0) === placedAcc) notes.splice(idx, 1);
        else { notes[idx] = { position: position, accidental: placedAcc }; addedNote = notes[idx]; }
      } else {
        const noteRec = { position: position, accidental: placedAcc };
        notes.push(noteRec);
        addedNote = noteRec;
      }
      if (notes.length === 0) {
        events.splice(evtIdx, 1);
      } else {
        const updated = { kind: 'notes', notes: notes, duration: duration };
        if (wasDotted) updated.dotted = true;
        events[evtIdx] = updated;
      }
    }
    setMeasureIn(content, slot, events);
    save(); renderAll();
    if (addedNote) synth.playNotes(applyKeyToNotes([expandNote(addedNote, frame.clef)], staffKey(sys, staff)), 0, 0.6);
  }

  // --- Circle of Fifths ---
  const cofHost = document.querySelector('.cof');
  CIRCLE_KEYS.forEach(function (k, i) {
    const angle = i * 30 - 90;
    const rad = angle * Math.PI / 180;
    const r = 118;
    const cx = 150 + r * Math.cos(rad);
    const cy = 150 + r * Math.sin(rad);
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'cof-key';
    b.setAttribute('data-key', k);
    b.setAttribute('aria-pressed', 'false');
    b.setAttribute('aria-label', prettyKey(k));
    b.textContent = prettyRoot(k);
    b.style.left = (cx / 300 * 100) + '%';
    b.style.top = (cy / 300 * 100) + '%';
    b.addEventListener('click', function () {
      state.key = k; save(); renderAll();
    });
    cofHost.appendChild(b);
  });

  function renderFifths() {
    const info = KEYS[state.key];
    document.getElementById('cof-name').textContent = prettyRoot(state.key);
    const sigGlyph = info.sharps ? Array(info.sharps + 1).join('♯') : (info.flats ? Array(info.flats + 1).join('♭') : '♮');
    document.getElementById('cof-sig').textContent = sigGlyph;
    document.getElementById('cof-rel').textContent = 'rel. ' + prettyRoot(info.rel) + ' min';
    document.getElementById('cof-detail-sig').textContent = info.sharps
      ? (info.sharps + ' sharp' + (info.sharps > 1 ? 's' : ''))
      : info.flats ? (info.flats + ' flat' + (info.flats > 1 ? 's' : '')) : 'no sharps or flats';
    const diatonic = diatonicChords(state.key);
    const diaWrap = document.getElementById('cof-detail-diatonic');
    diaWrap.innerHTML = '';
    diatonic.forEach(function (d) {
      const chip = document.createElement('span');
      chip.className = 'chip';
      chip.textContent = prettyRoot(d.label);
      chip.title = d.degree;
      diaWrap.appendChild(chip);
    });
    document.getElementById('cof-detail-dom').textContent = prettyRoot(diatonic[4].label);
    document.getElementById('sheet-key-value').textContent = prettyKey(state.key);
    cofHost.querySelectorAll('.cof-key').forEach(function (b) {
      b.setAttribute('aria-pressed', b.getAttribute('data-key') === state.key ? 'true' : 'false');
    });
  }

  // --- Toolbar events ---
  document.getElementById('btn-cancel').addEventListener('click', closePicker);
  document.getElementById('btn-confirm').addEventListener('click', function () {
    const sys = state.systems[picker.sysIdx];
    const staff = picker.staff || 'treble';
    const content = systemContent(sys, staff);
    const events = measureEvents(content[picker.slot]).slice();
    const mBeats = measureBeats(parseTime(sys.time));
    const newEvt = { kind: 'chord', root: picker.root, quality: picker.quality, duration: picker.duration };
    if (picker.dotted) newEvt.dotted = true;
    if (picker.evtIdx == null) {
      const remaining = mBeats - usedBeats(events);
      const fitted = fitEventToMeasure(newEvt.duration, !!newEvt.dotted, remaining);
      newEvt.duration = fitted.duration;
      if (fitted.dotted) newEvt.dotted = true; else delete newEvt.dotted;
      events.push(newEvt);
    } else {
      events[picker.evtIdx] = newEvt;
      let acc = 0;
      for (let i = 0; i < events.length; i++) {
        const remaining = mBeats - acc;
        if (remaining <= 0) { events.length = i; break; }
        const fitted = fitEventToMeasure(eventDuration(events[i]), !!events[i].dotted, remaining);
        events[i].duration = fitted.duration;
        if (fitted.dotted) events[i].dotted = true; else delete events[i].dotted;
        acc += eventBeats(events[i]);
      }
    }
    setMeasureIn(content, picker.slot, events);
    save(); renderAll(); closePicker();
  });
  btnRemove.addEventListener('click', function () {
    const sys = state.systems[picker.sysIdx];
    const staff = picker.staff || 'treble';
    const content = systemContent(sys, staff);
    const events = measureEvents(content[picker.slot]).slice();
    if (picker.evtIdx != null) events.splice(picker.evtIdx, 1);
    setMeasureIn(content, picker.slot, events);
    save(); renderAll(); closePicker();
  });
  pickerModal.addEventListener('click', function (e) {
    if (e.target === pickerModal) closePicker();
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') {
      closePicker();
      document.getElementById('export-modal').classList.remove('open');
    }
  });

  nameInput.addEventListener('input', function (e) {
    state.name = e.target.value || 'Untitled Progression';
    save();
  });

  document.getElementById('btn-clear').addEventListener('click', function () {
    const hasAny = state.systems.some(function (s) {
      return Object.keys(s.content).length > 0 || (s.bassContent && Object.keys(s.bassContent).length > 0);
    });
    if (!hasAny) return;
    if (player.playing) player.stop();
    state.systems.forEach(function (s) {
      s.content = {};
      if (s.kind === 'piano') s.bassContent = {};
    });
    save(); renderAll();
    showToast('Cleared');
  });

  document.getElementById('btn-add-system').addEventListener('click', function () {
    state.systems.push({ slots: 4, time: '4/4', content: {}, kind: 'treble' });
    save(); renderAll();
    const svgs = document.querySelectorAll('svg.staff');
    const last = svgs[svgs.length - 1];
    if (last && last.scrollIntoView) last.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  });
  document.getElementById('btn-add-piano-line').addEventListener('click', function () {
    state.systems.push({ slots: 4, time: '4/4', content: {}, bassContent: {}, kind: 'piano' });
    save(); renderAll();
    const svgs = document.querySelectorAll('svg.staff');
    const last = svgs[svgs.length - 1];
    if (last && last.scrollIntoView) last.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  });

  btnPlay.addEventListener('click', function () { player.start(); });
  document.getElementById('btn-tempo-less').addEventListener('click', function () {
    state.tempo = Math.max(TEMPO_MIN_BPM, state.tempo - 4); save(); renderAll();
  });
  document.getElementById('btn-tempo-more').addEventListener('click', function () {
    state.tempo = Math.min(TEMPO_MAX_BPM, state.tempo + 4); save(); renderAll();
  });
  const tempoMarkingSel = document.getElementById('tempo-marking');
  if (tempoMarkingSel) {
    tempoMarkingSel.addEventListener('change', function () {
      const picked = TEMPO_MARKINGS.find(function (m) { return m.id === tempoMarkingSel.value; });
      if (!picked) return;
      // Only snap BPM if the current value is outside the picked marking's
      // range; otherwise leave it alone so users can fine-tune within a term.
      if (state.tempo < picked.min || state.tempo > picked.max) {
        state.tempo = picked.home;
      }
      save(); renderAll();
    });
  }
  const btnMetronome = document.getElementById('btn-metronome');
  if (btnMetronome) {
    btnMetronome.addEventListener('click', function () {
      state.metronome = !state.metronome;
      save(); renderAll();
    });
  }
  document.getElementById('btn-preview-play').addEventListener('click', function () {
    synth.stopAll();
    const notes = chordNotes(picker.root, picker.quality, picker.staff || 'treble');
    synth.playNotes(notes, 0, 1.3);
  });

  document.getElementById('mode-chord').addEventListener('click', function () {
    if (state.mode === 'chord') return;
    state.mode = 'chord'; hideNoteTooltip(); save(); renderAll();
  });
  document.getElementById('mode-notes').addEventListener('click', function () {
    if (state.mode === 'notes') return;
    state.mode = 'notes'; save(); renderAll();
  });
  document.getElementById('mode-rests').addEventListener('click', function () {
    if (state.mode === 'rests') return;
    state.mode = 'rests'; hideNoteTooltip(); save(); renderAll();
  });
  document.querySelectorAll('.modifier-group [data-acc]').forEach(function (b) {
    b.addEventListener('click', function () {
      state.accidental = parseInt(b.getAttribute('data-acc'), 10); save(); renderAll();
    });
  });
  document.querySelectorAll('.modifier-group [data-dur]').forEach(function (b) {
    b.addEventListener('click', function () {
      state.duration = b.getAttribute('data-dur'); save(); renderAll();
    });
  });
  document.querySelectorAll('.modifier-group [data-dot]').forEach(function (b) {
    b.addEventListener('click', function () {
      state.dotted = !state.dotted; save(); renderAll();
    });
  });

  document.getElementById('btn-download').addEventListener('click', async function () {
    try {
      const canvas = await renderToPNG();
      const dataUrl = canvas.toDataURL('image/png');
      const filename = slugify(state.name) + '.png';
      const dl = await getDownloads();
      if (dl && typeof dl.save === 'function') {
        try {
          const blob = await new Promise(function (res) { canvas.toBlob(res, 'image/png'); });
          await dl.save({ filename: filename, data: blob || dataUrl });
          showToast('Saved');
          return;
        } catch (err) { /* fall through */ }
      }
      showExport(dataUrl);
    } catch (e) {
      showToast('Could not render image');
    }
  });

  document.getElementById('btn-copy').addEventListener('click', async function () {
    try {
      const canvas = await renderToPNG();
      canvas.toBlob(async function (blob) {
        if (!blob) { showToast('Could not create image'); return; }
        try {
          if (navigator.clipboard && window.ClipboardItem) {
            await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
            showToast('Image copied to clipboard');
            return;
          }
          throw new Error('Clipboard image unsupported');
        } catch (err) {
          const reader = new FileReader();
          reader.onload = function () { showExport(reader.result); };
          reader.readAsDataURL(blob);
        }
      }, 'image/png');
    } catch (e) {
      showToast('Could not render image');
    }
  });

  function serializeState() {
    return {
      app: 'chord-staff',
      version: 1,
      exportedAt: new Date().toISOString(),
      name: state.name, tempo: state.tempo, metronome: state.metronome,
      mode: state.mode, accidental: state.accidental, duration: state.duration,
      key: state.key, systems: state.systems,
    };
  }

  function applyImported(parsed) {
    if (!parsed || typeof parsed !== 'object') throw new Error('Not a chord-staff file');
    if (typeof parsed.name === 'string') state.name = parsed.name;
    if (typeof parsed.tempo === 'number') state.tempo = parsed.tempo;
    if (typeof parsed.metronome === 'boolean') state.metronome = parsed.metronome;
    if (parsed.mode === 'chord' || parsed.mode === 'notes' || parsed.mode === 'rests') state.mode = parsed.mode;
    if (typeof parsed.accidental === 'number') state.accidental = parsed.accidental;
    if (parsed.duration && DURATIONS[parsed.duration]) state.duration = parsed.duration;
    if (typeof parsed.dotted === 'boolean') state.dotted = parsed.dotted;
    if (parsed.key && KEYS[parsed.key]) state.key = parsed.key;
    if (Array.isArray(parsed.systems) && parsed.systems.length) {
      state.systems = parsed.systems.map(function (s) {
        const kind = s.kind === 'piano' ? 'piano' : 'treble';
        const out = {
          slots: typeof s.slots === 'number' ? s.slots : 8,
          time: TIME_SIGS.indexOf(s.time) >= 0 ? s.time : '4/4',
          content: migrateContent(s.content),
          kind: kind,
        };
        if (kind === "piano") { out.bassContent = migrateContent(s.bassContent); if (s.bassKey && KEYS[s.bassKey]) out.bassKey = s.bassKey; }
        return out;
      });
    } else if (parsed.content && typeof parsed.content === 'object') {
      state.systems = [{ slots: parsed.slots || 8, time: '4/4', content: migrateContent(parsed.content), kind: 'treble' }];
    } else {
      throw new Error('No systems or content to import');
    }
  }

  document.getElementById('btn-export-json').addEventListener('click', async function () {
    try {
      const data = JSON.stringify(serializeState(), null, 2);
      const filename = slugify(state.name) + '.json';
      const blob = new Blob([data], { type: 'application/json' });
      const dl = await getDownloads();
      if (dl && typeof dl.save === 'function') {
        try {
          await dl.save({ filename: filename, data: blob });
          showToast('Exported ' + filename);
          return;
        } catch (err) { /* fall through */ }
      }
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = filename;
      document.body.appendChild(a); a.click();
      document.body.removeChild(a);
      setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
      showToast('Exported ' + filename);
    } catch (e) {
      showToast('Could not export');
    }
  });

  const jsonFileInput = document.getElementById('json-file-input');
  document.getElementById('btn-import-json').addEventListener('click', function () {
    jsonFileInput.value = '';
    jsonFileInput.click();
  });
  jsonFileInput.addEventListener('change', function (e) {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = function () {
      try {
        const parsed = JSON.parse(reader.result);
        if (player.playing) player.stop();
        applyImported(parsed);
        save(); renderAll();
        showToast('Imported ' + file.name);
      } catch (err) {
        showToast('Invalid JSON file');
      }
    };
    reader.onerror = function () { showToast('Could not read file'); };
    reader.readAsText(file);
  });

  // --- File dropdown ---
  (function () {
    const toggle = document.getElementById('btn-file-menu');
    const menu = document.getElementById('file-menu');
    const dd = document.getElementById('file-dropdown');
    function close() { menu.hidden = true; toggle.setAttribute('aria-expanded', 'false'); }
    function open() { menu.hidden = false; toggle.setAttribute('aria-expanded', 'true'); }
    toggle.addEventListener('click', function (e) {
      e.stopPropagation();
      if (menu.hidden) open(); else close();
    });
    document.addEventListener('click', function (e) {
      if (!menu.hidden && !dd.contains(e.target)) close();
    });
    menu.addEventListener('click', function (e) {
      // Close after selecting an item (click bubbles up to menu after item handler runs)
      if (e.target.closest('.dropdown-item')) close();
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && !menu.hidden) { close(); toggle.focus(); }
    });
  })();

  // --- Instrument picker (session only) ---
  const instrumentSelect = document.getElementById('instrument-select');
  instrumentSelect.value = synth.voice;
  instrumentSelect.addEventListener('change', function () {
    if (player.playing) player.stop();
    synth.setVoice(instrumentSelect.value);
    showToast('Instrument: ' + instrumentSelect.options[instrumentSelect.selectedIndex].text);
  });

  // --- MIDI input (Web MIDI API) ---
  (function () {
    const sel = document.getElementById('midi-input-select');
    let midiAccess = null;
    let currentInput = null;

    if (!navigator.requestMIDIAccess) {
      sel.innerHTML = '<option value="">MIDI not supported</option>';
      sel.disabled = true;
      return;
    }
    function populate() {
      const prev = currentInput ? currentInput.id : '';
      sel.innerHTML = '<option value="">— none —</option>';
      if (!midiAccess) return;
      let has = false;
      midiAccess.inputs.forEach(function (input) {
        has = true;
        const opt = document.createElement('option');
        opt.value = input.id;
        opt.textContent = input.name || 'MIDI device';
        if (input.id === prev) opt.selected = true;
        sel.appendChild(opt);
      });
      if (!has) {
        const opt = document.createElement('option');
        opt.value = ''; opt.textContent = 'No devices found';
        sel.appendChild(opt);
      }
    }
    function attach(id) {
      if (currentInput) { try { currentInput.onmidimessage = null; } catch (e) {} currentInput = null; }
      if (!id || !midiAccess) return;
      const input = midiAccess.inputs.get(id);
      if (!input) return;
      currentInput = input;
      input.onmidimessage = onMessage;
      showToast('MIDI: ' + (input.name || 'connected'));
    }
    const SHARP_LETTERS = ['C','C','D','D','E','F','F','G','G','A','A','B'];
    const SHARP_ACC     = [ 0,  1,  0,  1,  0,  0,  1,  0,  1,  0,  1,  0];
    function onMessage(e) {
      const d = e.data;
      if (!d || d.length < 2) return;
      const cmd = d[0] & 0xF0;
      const midi = d[1];
      const vel = d[2] || 0;
      if (cmd === 0x90 && vel > 0) {
        // Note On — play one note through the current synth voice
        const pc = midi % 12;
        const octave = Math.floor(midi / 12) - 1;
        const note = { letter: SHARP_LETTERS[pc], accidental: SHARP_ACC[pc], octave: octave };
        // Scale duration slightly with velocity; 1.2s feels natural
        synth.playNotes([note], 0, 1.2);
        if (typeof remote !== 'undefined' && remote.onLocalMidiNote) remote.onLocalMidiNote(note, 1.2);
      }
      // Note-off intentionally ignored; the piano voice decays naturally.
    }
    sel.addEventListener('focus', async function () {
      // Lazy permission request — don't prompt on page load
      if (!midiAccess) {
        try {
          midiAccess = await navigator.requestMIDIAccess({ sysex: false });
          midiAccess.onstatechange = populate;
          populate();
        } catch (err) {
          sel.innerHTML = '<option value="">Permission denied</option>';
        }
      }
    });
    sel.addEventListener('change', function () {
      synth.ensure(); // warm the AudioContext under a user gesture
      attach(sel.value);
    });
  })();

  document.getElementById('btn-close-export').addEventListener('click', function () {
    document.getElementById('export-modal').classList.remove('open');
  });
  document.getElementById('export-modal').addEventListener('click', function (e) {
    if (e.target === this) this.classList.remove('open');
  });

  // --- Realtime sessions (teacher/student roles via Firebase) ---
  const remote = {
    role: 'solo', sessionCode: null, uid: null, teacherName: null,
    unsubscribe: null, applying: false, writeTimer: null, lastWrittenJson: null,
    presenceTimer: null, presenceUnsub: null, studentsOnline: 0,
    isReady: fbReady,
    onLocalChange: function () {
      if (this.role !== 'teacher' || this.applying || !fbDb || !this.sessionCode) return;
      clearTimeout(this.writeTimer);
      const self = this;
      this.writeTimer = setTimeout(function () { self._pushState(); }, 300);
    },
    _pushState: function () {
      if (!fbDb || !this.sessionCode) return;
      const data = serializeStateForRemote();
      const json = JSON.stringify(data);
      if (json === this.lastWrittenJson) return;
      this.lastWrittenJson = json;
      fbDb.collection('sessions').doc(this.sessionCode).update({ state: data })
        .catch(function (e) { console.warn('state push failed', e); });
    },
    onLocalPlay: function () {
      if (this.role !== 'teacher' || this.applying || !fbDb || !this.sessionCode) return;
      fbDb.collection('sessions').doc(this.sessionCode).update({
        'playback.isPlaying': true,
        'playback.startedAt': firebase.firestore.FieldValue.serverTimestamp(),
        'playback.nonce': Math.random().toString(36).slice(2, 10),
      }).catch(function () {});
    },
    onLocalStop: function () {
      if (this.role !== 'teacher' || this.applying || !fbDb || !this.sessionCode) return;
      fbDb.collection('sessions').doc(this.sessionCode).update({
        'playback.isPlaying': false,
      }).catch(function () {});
    },
    onLocalMidiNote: function (note, duration) {
      if (this.role !== 'teacher' || !fbDb || !this.sessionCode) return;
      const payload = {
        note: note,
        duration: duration || 1.2,
        voice: synth.voice,
        nonce: Math.random().toString(36).slice(2, 10) + Date.now().toString(36),
      };
      console.log('[live] teacher → liveNote', payload);
      fbDb.collection('sessions').doc(this.sessionCode).update({ liveNote: payload })
        .catch(function (e) {
          console.warn('live note push failed', e);
          showToast('Live note blocked: ' + (e && e.code ? e.code : e.message || 'error'));
        });
    },
    generateCode: function () {
      const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
      let c = '';
      for (let i = 0; i < 6; i++) c += chars[Math.floor(Math.random() * chars.length)];
      return c;
    },
    teacherCreate: async function () {
      if (!fbReady) throw new Error('Realtime unavailable');
      const provider = new firebase.auth.GoogleAuthProvider();
      const cred = await fbAuth.signInWithPopup(provider);
      this.uid = cred.user.uid;
      this.teacherName = cred.user.displayName || 'Teacher';
      // Try a few codes until one is free
      for (let attempt = 0; attempt < 6; attempt++) {
        const code = this.generateCode();
        const ref = fbDb.collection('sessions').doc(code);
        const snap = await ref.get();
        if (snap.exists) continue;
        await ref.set({
          teacherUid: this.uid,
          teacherName: this.teacherName,
          createdAt: firebase.firestore.FieldValue.serverTimestamp(),
          state: serializeStateForRemote(),
          playback: { isPlaying: false },
        });
        this.sessionCode = code;
        this.role = 'teacher';
        this.lastWrittenJson = JSON.stringify(serializeStateForRemote());
        this._subscribe(code);
        this._startPresence();
        this._watchPresence();
        this._updateBanner();
        return code;
      }
      throw new Error('Could not generate a free session code');
    },
    studentJoin: async function (code) {
      if (!fbReady) throw new Error('Realtime unavailable');
      code = (code || '').toUpperCase().trim();
      if (!/^[A-Z0-9]{6}$/.test(code)) throw new Error('Session code should be 6 letters/digits');
      const cred = await fbAuth.signInAnonymously();
      this.uid = cred.user.uid;
      const snap = await fbDb.collection('sessions').doc(code).get();
      if (!snap.exists) throw new Error('No session with that code');
      const data = snap.data();
      this.teacherName = data.teacherName || 'Teacher';
      this.sessionCode = code;
      this.role = 'student';
      this._lastLiveNonce = (data.liveNote && data.liveNote.nonce) || null;
      this.applying = true;
      if (data.state) applyRemoteState(data.state);
      this.applying = false;
      renderAll();
      this._subscribe(code);
      this._startPresence();
      this._updateBanner();
    },
    _subscribe: function (code) {
      if (this.unsubscribe) { try { this.unsubscribe(); } catch (e) {} }
      const self = this;
      this.unsubscribe = fbDb.collection('sessions').doc(code).onSnapshot(function (snap) {
        if (!snap.exists) {
          if (self.role === 'student') {
            self.leave('Teacher ended the session');
          }
          return;
        }
        const d = snap.data();
        if (self.role === 'student' && d.state) {
          const incoming = JSON.stringify(d.state);
          if (incoming !== self.lastWrittenJson) {
            self.applying = true;
            applyRemoteState(d.state);
            renderAll();
            self.lastWrittenJson = incoming;
            self.applying = false;
          }
        }
        if (self.role === 'student' && d.liveNote && d.liveNote.nonce && d.liveNote.nonce !== self._lastLiveNonce) {
          console.log('[live] student ← liveNote', d.liveNote);
          self._lastLiveNonce = d.liveNote.nonce;
          try {
            if (d.liveNote.voice) synth.setVoice(d.liveNote.voice);
            const ctx = synth.ensure();
            console.log('[live] AudioContext state:', ctx && ctx.state);
            synth.playNotes([d.liveNote.note], 0, d.liveNote.duration || 1.2);
          } catch (e) { console.warn('[live] playNotes failed', e); }
        }
        if (self.role === 'student' && d.playback) {
          const want = !!d.playback.isPlaying;
          if (want && !player.playing) {
            self.applying = true;
            player.start();
            self.applying = false;
          } else if (!want && player.playing) {
            self.applying = true;
            player.stop();
            self.applying = false;
          }
        }
      }, function (err) { console.warn('snapshot error', err); showToast('Lost sync — ' + err.code); });
    },
    leave: function (reason) {
      const wasTeacher = this.role === 'teacher';
      const code = this.sessionCode;
      if (this.unsubscribe) { try { this.unsubscribe(); } catch (e) {} this.unsubscribe = null; }
      if (this.presenceUnsub) { try { this.presenceUnsub(); } catch (e) {} this.presenceUnsub = null; }
      this._stopPresence(true);
      // Teacher closes the session for everyone by deleting the Firestore doc;
      // students' onSnapshot fires with !exists and kicks them back to the gate.
      if (wasTeacher && code && fbDb) {
        fbDb.collection('sessions').doc(code).delete().catch(function () {});
      }
      this.role = 'solo'; this.sessionCode = null; this.uid = null; this.teacherName = null;
      this.lastWrittenJson = null;
      this.studentsOnline = 0;
      try { fbAuth && fbAuth.signOut(); } catch (e) {}
      document.body.setAttribute('data-role', 'solo');
      this._updateBanner();
      if (reason) showToast(reason);
      if (this._openGate) this._openGate();
    },
    _startPresence: function () {
      const self = this;
      const code = this.sessionCode, uid = this.uid, role = this.role;
      if (!code || !uid) return;
      const ref = fbDb.collection('sessions').doc(code).collection('presence').doc(uid);
      function ping() {
        ref.set({
          role: role,
          lastSeen: firebase.firestore.FieldValue.serverTimestamp(),
        }, { merge: true }).catch(function () {});
      }
      ping();
      clearInterval(this.presenceTimer);
      this.presenceTimer = setInterval(ping, 15000);
      // Best-effort cleanup on tab close
      this._beforeUnload = function () { try { ref.delete(); } catch (e) {} };
      window.addEventListener('beforeunload', this._beforeUnload);
    },
    _stopPresence: function (removeDoc) {
      if (this.presenceTimer) { clearInterval(this.presenceTimer); this.presenceTimer = null; }
      if (this._beforeUnload) { window.removeEventListener('beforeunload', this._beforeUnload); this._beforeUnload = null; }
      if (removeDoc && this.sessionCode && this.uid) {
        fbDb.collection('sessions').doc(this.sessionCode)
          .collection('presence').doc(this.uid).delete().catch(function () {});
      }
    },
    _watchPresence: function () {
      const self = this;
      if (!this.sessionCode) return;
      this.presenceUnsub = fbDb.collection('sessions').doc(this.sessionCode)
        .collection('presence').onSnapshot(function (qs) {
          const nowMs = Date.now();
          let count = 0;
          qs.forEach(function (doc) {
            const d = doc.data();
            if (d.role !== 'student') return;
            const ts = d.lastSeen;
            if (!ts) { count++; return; }
            const t = typeof ts.toMillis === 'function' ? ts.toMillis() : (ts.seconds ? ts.seconds * 1000 : nowMs);
            if (nowMs - t < 35000) count++;
          });
          self.studentsOnline = count;
          self._updateBanner();
        }, function (err) { console.warn('presence watch', err); });
    },
    _updateBanner: function () {
      const banner = document.getElementById('session-banner');
      const chip = document.getElementById('session-role');
      const codeEl = document.getElementById('session-code');
      const userEl = document.getElementById('session-user');
      const leaveBtn = document.getElementById('session-leave-btn');
      const copyBtn = document.getElementById('session-copy-btn');
      const codeWrap = codeEl.parentElement;
      if (this.role === 'solo') {
        banner.hidden = false;
        document.body.setAttribute('data-role', 'solo');
        chip.textContent = 'Solo';
        chip.className = 'role-chip';
        codeWrap.hidden = true;
        copyBtn.hidden = true;
        userEl.innerHTML = '<span style="color:var(--ink-mid)">Working on your own &mdash; local only</span>';
        leaveBtn.hidden = false;
        leaveBtn.textContent = 'Leave Solo';
        return;
      }
      banner.hidden = false;
      document.body.setAttribute('data-role', this.role);
      chip.textContent = this.role === 'teacher' ? 'Teacher' : 'Student';
      chip.className = 'role-chip ' + this.role;
      codeWrap.hidden = false;
      codeEl.textContent = this.sessionCode || '—';
      if (this.role === 'teacher') {
        const n = this.studentsOnline;
        const studentsLabel = n === 0 ? 'No students yet' : (n + ' student' + (n === 1 ? '' : 's') + ' online');
        userEl.innerHTML = '<span style="color:var(--ink-mid)">Signed in as ' + (this.teacherName || 'Teacher') + '</span> · <b>' + studentsLabel + '</b>';
      } else {
        userEl.textContent = 'Watching ' + (this.teacherName || 'Teacher') + "'s session";
      }
      leaveBtn.hidden = false;
      leaveBtn.textContent = 'Leave';
      copyBtn.hidden = this.role !== 'teacher';
    },
  };

  // --- Gate modal wiring ---
  (function () {
    const gate = document.getElementById('gate');
    const errEl = document.getElementById('gate-error');
    const teacherBtn = document.getElementById('gate-teacher-btn');
    const studentBtn = document.getElementById('gate-student-btn');
    const soloBtn = document.getElementById('gate-solo-btn');
    const soloBtn2 = document.getElementById('gate-solo-btn-2');
    const defaultCols = document.getElementById('gate-cols-default');
    const inviteCols = document.getElementById('gate-cols-invite');
    const inviteCodeEl = document.getElementById('gate-invite-code');
    const gateSub = document.getElementById('gate-sub');

    function getInviteCode() {
      try {
        const u = new URL(location.href);
        let c = u.searchParams.get('s') || u.searchParams.get('session') || '';
        c = (c || '').toUpperCase().trim();
        return /^[A-Z0-9]{6}$/.test(c) ? c : null;
      } catch (e) { return null; }
    }
    function clearInviteFromUrl() {
      try {
        const u = new URL(location.href);
        u.searchParams.delete('s');
        u.searchParams.delete('session');
        history.replaceState(null, '', u.pathname + (u.search || '') + u.hash);
      } catch (e) {}
    }
    function shareLink(code) {
      try {
        const u = new URL(location.href);
        u.searchParams.set('s', code);
        u.hash = '';
        return u.toString();
      } catch (e) { return location.href + '?s=' + code; }
    }
    const invite = getInviteCode();
    function applyMode() {
      if (invite) {
        defaultCols.hidden = true;
        inviteCols.hidden = false;
        inviteCodeEl.textContent = invite;
        gateSub.textContent = 'You were invited to a session.';
      } else {
        defaultCols.hidden = false;
        inviteCols.hidden = true;
        gateSub.textContent = 'Start a session or work on your own.';
      }
    }
    applyMode();
    function setErr(msg) { errEl.textContent = msg || ' '; }
    function closeGate() { gate.style.display = 'none'; }
    function openGate() {
      gate.style.display = '';
      setErr('');
      teacherBtn.disabled = !fbReady;
      studentBtn.disabled = !fbReady;
      applyMode();
      document.getElementById('session-banner').hidden = true;
    }
    // Let remote.leave() reopen the gate for both explicit Leave and teacher-ended-session.
    remote._openGate = openGate;
    // Best-effort cleanup: if the teacher closes the tab, delete the session so students see it end.
    window.addEventListener('beforeunload', function () {
      if (remote.role === 'teacher' && remote.sessionCode && fbDb) {
        try { fbDb.collection('sessions').doc(remote.sessionCode).delete(); } catch (e) {}
      }
    });
    if (!fbReady) {
      teacherBtn.disabled = true;
      studentBtn.disabled = true;
      setErr('Realtime not available — continue solo.');
    }
    teacherBtn.addEventListener('click', async function () {
      setErr('');
      teacherBtn.disabled = true;
      try {
        await remote.teacherCreate();
        closeGate();
        try { await navigator.clipboard.writeText(shareLink(remote.sessionCode)); } catch (e) {}
        showToast('Session ready — share link copied');
      } catch (e) {
        setErr(e && e.message ? e.message : 'Sign-in failed');
      } finally { teacherBtn.disabled = false; }
    });
    studentBtn.addEventListener('click', async function () {
      setErr('');
      studentBtn.disabled = true;
      synth.ensure(); // warm AudioContext under the join gesture so live notes are audible
      try {
        await remote.studentJoin(invite || '');
        closeGate();
        clearInviteFromUrl();
        showToast('Joined session ' + remote.sessionCode);
      } catch (e) {
        setErr(e && e.message ? e.message : 'Could not join');
      } finally { studentBtn.disabled = false; }
    });
    function goSolo() {
      remote.role = 'solo';
      remote._updateBanner();
      closeGate();
    }
    soloBtn.addEventListener('click', goSolo);
    if (soloBtn2) soloBtn2.addEventListener('click', goSolo);
    document.getElementById('session-copy-btn').addEventListener('click', function () {
      if (!remote.sessionCode) return;
      try {
        navigator.clipboard.writeText(shareLink(remote.sessionCode));
        showToast('Link copied');
      } catch (e) {}
    });
    document.getElementById('session-leave-btn').addEventListener('click', function () {
      remote.leave();
      showToast('Left session');
      openGate();
    });
  })();

  renderAll();
})();
