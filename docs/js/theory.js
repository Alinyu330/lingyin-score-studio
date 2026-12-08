/* 乐理：调性、音名拼写、移调、简谱级数 */
(function (global) {
  'use strict';

  var LETTERS = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
  var LETTER_PC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  var LETTER_INDEX = { C: 0, D: 1, E: 2, F: 3, G: 4, A: 5, B: 6 };
  var SHARP_ORDER = ['F', 'C', 'G', 'D', 'A', 'E', 'B'];
  var FLAT_ORDER = ['B', 'E', 'A', 'D', 'G', 'C', 'F'];
  /* 高音谱号五线谱位置：以底 line E4 为 0，每一直线/间为 1 */
  var SHARP_STEPS = [8, 5, 9, 6, 3, 7, 4];
  var FLAT_STEPS = [4, 7, 3, 6, 2, 5, 1];
  var MAJOR_PROFILE = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
  var MINOR_PROFILE = [6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];

  var KEY_LIST = [
    { name: 'C', pc: 0, acc: 0, label: 'C' },
    { name: 'G', pc: 7, acc: 1, label: 'G' },
    { name: 'D', pc: 2, acc: 2, label: 'D' },
    { name: 'A', pc: 9, acc: 3, label: 'A' },
    { name: 'E', pc: 4, acc: 4, label: 'E' },
    { name: 'B', pc: 11, acc: 5, label: 'B' },
    { name: 'F#', pc: 6, acc: 6, label: 'F♯' },
    { name: 'C#', pc: 1, acc: 7, label: 'C♯' },
    { name: 'F', pc: 5, acc: -1, label: 'F' },
    { name: 'Bb', pc: 10, acc: -2, label: 'B♭' },
    { name: 'Eb', pc: 3, acc: -3, label: 'E♭' },
    { name: 'Ab', pc: 8, acc: -4, label: 'A♭' },
    { name: 'Db', pc: 1, acc: -5, label: 'D♭' },
    { name: 'Gb', pc: 6, acc: -6, label: 'G♭' }
  ];

  var DEFAULT_KEY_FOR_PC = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
  var MINOR_NAME_FOR_PC = ['a', 'b♭', 'b', 'c', 'c♯', 'd', 'e♭', 'e', 'f', 'f♯', 'g', 'g♯'];

  var cache = {};

  function getKey(name) {
    if (cache[name]) return cache[name];
    var def = null;
    for (var i = 0; i < KEY_LIST.length; i++) {
      if (KEY_LIST[i].name === name) { def = KEY_LIST[i]; break; }
    }
    if (!def) def = KEY_LIST[0];

    var tonicLetter = def.name.charAt(0);
    var tonicIdx = LETTERS.indexOf(tonicLetter);
    var intervals = [0, 2, 4, 5, 7, 9, 11];
    var scale = [];
    for (var d = 0; d < 7; d++) {
      var letter = LETTERS[(tonicIdx + d) % 7];
      var wantPc = (def.pc + intervals[d]) % 12;
      var alter = wantPc - LETTER_PC[letter];
      if (alter > 6) alter -= 12;
      if (alter < -6) alter += 12;
      scale.push({ degree: d + 1, letter: letter, alter: alter, pc: wantPc });
    }
    var byPc = {};
    var letterAlter = {};
    scale.forEach(function (s) {
      byPc[s.pc] = s;
      letterAlter[s.letter] = s.alter;
    });
    var info = {
      name: def.name, label: def.label, pc: def.pc, acc: def.acc,
      scale: scale, byPc: byPc, letterAlter: letterAlter, tonicLetter: tonicLetter
    };
    cache[name] = info;
    return info;
  }

  function keyForPc(pc, preferSharps) {
    pc = ((pc % 12) + 12) % 12;
    if (pc === 6) return getKey(preferSharps ? 'F#' : 'Gb');
    if (pc === 1) return getKey('Db');
    var name = DEFAULT_KEY_FOR_PC[pc];
    return getKey(name);
  }

  function transposeShift(fromPc, toPc) {
    var d = ((toPc - fromPc) % 12 + 12) % 12;
    if (d > 6) d -= 12;
    return d;
  }

  /* 把 MIDI 音高按目标调拼写成五线谱上的字母 + 升降号 */
  function spellMidi(midi, key) {
    var pc = ((midi % 12) + 12) % 12;
    var entry = key.byPc[pc];
    var letter = null;
    var alter = 0;

    if (entry) {
      letter = entry.letter;
      alter = entry.alter;
    } else {
      var naturalLetter = null;
      for (var i = 0; i < LETTERS.length; i++) {
        var l = LETTERS[i];
        if (LETTER_PC[l] === pc && key.letterAlter[l] !== undefined) { naturalLetter = l; break; }
      }
      if (naturalLetter) {
        letter = naturalLetter;
        alter = 0;
      } else {
        var lower = key.byPc[(pc + 11) % 12];
        var upper = key.byPc[(pc + 1) % 12];
        var candidates = [];
        if (lower) candidates.push({ letter: lower.letter, alter: lower.alter + 1 });
        if (upper) candidates.push({ letter: upper.letter, alter: upper.alter - 1 });
        if (!candidates.length) {
          var sharpSpell = { 0: 'C', 1: 'C', 2: 'D', 3: 'D', 4: 'E', 5: 'F', 6: 'F', 7: 'G', 8: 'G', 9: 'A', 10: 'A', 11: 'B' };
          letter = sharpSpell[pc];
          alter = pc - LETTER_PC[letter];
        } else if (candidates.length === 1) {
          letter = candidates[0].letter;
          alter = candidates[0].alter;
        } else {
          var a = candidates[0], b = candidates[1];
          var da = Math.abs(a.alter - (key.letterAlter[a.letter] || 0));
          var db = Math.abs(b.alter - (key.letterAlter[b.letter] || 0));
          var chosen;
          if (da < db) chosen = a;
          else if (db < da) chosen = b;
          else chosen = key.acc < 0 ? b : a;
          letter = chosen.letter;
          alter = chosen.alter;
        }
      }
    }

    var octave = Math.round((midi - alter - LETTER_PC[letter]) / 12) - 1;
    return {
      letter: letter,
      alter: alter,
      octave: octave,
      step: octave * 7 + LETTER_INDEX[letter],
      naturalPc: LETTER_PC[letter]
    };
  }

  function midiToName(midi, preferSharps) {
    var names = preferSharps ? ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B']
                             : ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'G♭', 'G', 'A♭', 'A', 'B♭', 'B'];
    var pc = ((midi % 12) + 12) % 12;
    return names[pc] + (Math.floor(midi / 12) - 1);
  }

  function midiToFrequency(midi) {
    return 440 * Math.pow(2, (midi - 69) / 12);
  }

  function keySignatureItems(key) {
    var items = [];
    var count = Math.abs(key.acc);
    for (var i = 0; i < count; i++) {
      items.push({
        step: key.acc > 0 ? SHARP_STEPS[i] : FLAT_STEPS[i],
        symbol: key.acc > 0 ? '♯' : '♭'
      });
    }
    return items;
  }

  /* 相对调号的临时记号：返回 ♯ / ♭ / ♮ / 重升重降 或 null */
  function accidentalSymbol(spelling, key) {
    var keyAlter = key.letterAlter[spelling.letter];
    if (keyAlter === undefined) keyAlter = 0;
    var diff = spelling.alter - keyAlter;
    if (diff === 0) return null;
    if (spelling.alter === 0 && keyAlter !== 0) return '♮';
    if (diff === 2) return '𝄪';
    if (diff === -2) return '𝄫';
    return diff > 0 ? '♯' : '♭';
  }

  /* 根据旋律估计大调 / 小调（Krumhansl 音级轮廓） */
  function estimateKey(notes) {
    var hist = new Array(12).fill(0);
    notes.forEach(function (n) {
      var w = Math.min(2.2, Math.max(0.08, n.end - n.start));
      hist[((Math.round(n.midi) % 12) + 12) % 12] += w;
    });
    var total = hist.reduce(function (a, b) { return a + b; }, 0) || 1;
    for (var i = 0; i < 12; i++) hist[i] /= total;

    var best = { pc: 0, mode: 'major', score: -Infinity };
    var second = -Infinity;
    for (var pc = 0; pc < 12; pc++) {
      var major = correlate(hist, MAJOR_PROFILE, pc);
      var minor = correlate(hist, MINOR_PROFILE, pc);
      if (major > best.score) { second = best.score; best = { pc: pc, mode: 'major', score: major }; }
      else if (major > second) second = major;
      if (minor > best.score) { second = best.score; best = { pc: pc, mode: 'minor', score: minor }; }
      else if (minor > second) second = minor;
    }

    var majorPc = best.mode === 'major' ? best.pc : (best.pc + 3) % 12;
    var majorKey = keyForPc(majorPc, false);
    var confidence = Math.max(0, Math.min(1, (best.score - second) * 4 + 0.35));
    return {
      pc: best.pc,
      mode: best.mode,
      majorPc: majorPc,
      majorKeyName: majorKey.name,
      label: best.mode === 'major'
        ? (majorKey.label + ' 大调')
        : (MINOR_NAME_FOR_PC[best.pc] + ' 小调'),
      detail: best.mode === 'major'
        ? ('识别为 ' + majorKey.label + ' 大调')
        : ('识别为 ' + MINOR_NAME_FOR_PC[best.pc] + ' 小调，按 ' + majorKey.label + ' 大调记谱'),
      confidence: confidence
    };
  }

  function correlate(hist, profile, tonicPc) {
    var pMean = profile.reduce(function (a, b) { return a + b; }, 0) / 12;
    var hMean = 0;
    for (var i = 0; i < 12; i++) hMean += hist[i];
    hMean /= 12;
    var num = 0, dp = 0, dh = 0;
    for (var j = 0; j < 12; j++) {
      var p = profile[(j - tonicPc + 12) % 12] - pMean;
      var h = hist[j] - hMean;
      num += p * h; dp += p * p; dh += h * h;
    }
    if (dp === 0 || dh === 0) return 0;
    return num / Math.sqrt(dp * dh);
  }

  /* 选择简谱的中音 1 的八度：让旋律尽量落在无点区域 */
  function pickMiddleTonic(notes, key) {
    var best = null;
    for (var oct = 2; oct <= 5; oct++) {
      var middleMidi = (oct + 1) * 12 + key.pc;
      var cost = 0;
      notes.forEach(function (n) {
        var d = (n.dur !== undefined && n.dur !== null) ? n.dur : (n.end - n.start);
        var w = Math.min(2.2, Math.max(0.08, d));
        cost += Math.abs(n.midi - middleMidi) * (w + 0.2);
      });
      if (!best || cost < best.cost) {
        best = { cost: cost, midi: middleMidi, octave: oct, step: oct * 7 + LETTER_INDEX[key.tonicLetter] };
      }
    }
    return best;
  }

  function jianpuInfo(midi, key, middleStep) {
    var spelling = spellMidi(midi, key);
    var pc = ((midi % 12) + 12) % 12;
    var entry = key.byPc[pc];
    var keyAlter = key.letterAlter[spelling.letter];
    if (keyAlter === undefined) keyAlter = 0;
    var rel = spelling.alter - keyAlter;
    var degree = 1;
    var accidental = '';
    var altEntry = null;

    if (entry && rel === 0) {
      degree = entry.degree;
    } else if (rel > 0) {
      altEntry = key.byPc[(pc + 11) % 12];
      degree = altEntry ? altEntry.degree : 1;
      accidental = '♯';
    } else if (rel < 0) {
      altEntry = key.byPc[(pc + 1) % 12];
      degree = altEntry ? altEntry.degree : 1;
      accidental = '♭';
    } else {
      altEntry = key.byPc[pc];
      degree = altEntry ? altEntry.degree : 1;
    }

    var octave = Math.floor((spelling.step - middleStep) / 7);
    return { degree: degree, accidental: accidental, octave: octave, spelling: spelling };
  }

  global.Theory = {
    LETTERS: LETTERS,
    KEY_LIST: KEY_LIST,
    getKey: getKey,
    keyForPc: keyForPc,
    keyForName: getKey,
    transposeShift: transposeShift,
    spellMidi: spellMidi,
    midiToName: midiToName,
    midiToFrequency: midiToFrequency,
    keySignatureItems: keySignatureItems,
    accidentalSymbol: accidentalSymbol,
    estimateKey: estimateKey,
    pickMiddleTonic: pickMiddleTonic,
    jianpuInfo: jianpuInfo
  };
})(typeof window !== 'undefined' ? window : globalThis);
