/* 乐谱排版与 SVG 绘制：五线谱、简谱 */
(function (global) {
  'use strict';

  var FONT_MUSIC = "'Segoe UI Symbol','Noto Music','Bravura Text','DejaVu Sans',serif";
  var FONT_SERIF = "Georgia,'Times New Roman','Songti SC','STSong','SimSun',serif";
  var VALUES = [
    { beats: 4, base: 4, dots: 0 },
    { beats: 3, base: 2, dots: 1 },
    { beats: 2, base: 2, dots: 0 },
    { beats: 1.5, base: 1, dots: 1 },
    { beats: 1, base: 1, dots: 0 },
    { beats: 0.75, base: 0.5, dots: 1 },
    { beats: 0.5, base: 0.5, dots: 0 },
    { beats: 0.375, base: 0.25, dots: 1 },
    { beats: 0.25, base: 0.25, dots: 0 },
    { beats: 0.1875, base: 0.125, dots: 1 },
    { beats: 0.125, base: 0.125, dots: 0 }
  ];

  var EPS = 1e-6;
  var BOTTOM_LINE_STEP = 30; /* E4 的绝对音级位置（octave*7 + letterIndex），五线谱以它为 0 */

  function buildScore(notes, opts) {
    var bpmBeats = opts.beatsPerMeasure || 4;
    var key = opts.key;
    var sorted = notes.slice().sort(function (a, b) { return a.start - b.start; });
    var timeline = [];
    var cursor = 0;

    sorted.forEach(function (n) {
      if (!isFinite(n.midi)) return;
      if (n.start > cursor + EPS) {
        timeline.push({ type: 'rest', start: cursor, dur: n.start - cursor });
      }
      var start = Math.max(n.start, cursor);
      timeline.push({ type: 'note', start: start, dur: Math.max(0.05, n.dur), midi: Math.round(n.midi) });
      cursor = Math.max(cursor, start + n.dur);
    });

    var totalMeasures = Math.max(1, Math.ceil(cursor / bpmBeats - 1e-9));
    var totalBeats = totalMeasures * bpmBeats;
    if (cursor < totalBeats - EPS) {
      timeline.push({ type: 'rest', start: cursor, dur: totalBeats - cursor });
    }
    var measures = [];
    for (var mi = 0; mi < totalMeasures; mi++) measures.push({ index: mi, events: [] });

    function ensureMeasure(i) {
      while (measures.length <= i) measures.push({ index: measures.length, events: [] });
      if (i + 1 > totalMeasures) totalMeasures = i + 1;
    }

    timeline.forEach(function (item) {
      var remaining = item.dur;
      var start = item.start;
      var first = true;
      var spell = item.type === 'note' ? global.Theory.spellMidi(item.midi, key) : null;
      var guard = 0;
      while (remaining > EPS && guard++ < 64) {
        var idx = Math.floor(start / bpmBeats + 1e-9);
        if (idx < 0) idx = 0;
        ensureMeasure(idx);
        var measureEnd = (idx + 1) * bpmBeats;
        var piece = Math.min(remaining, measureEnd - start);
        if (piece <= EPS) piece = remaining;
        measures[idx].events.push({
          type: item.type,
          midi: item.midi,
          spell: spell,
          startInMeasure: start - idx * bpmBeats,
          dur: piece,
          tieIn: item.type === 'note' ? !first : false,
          tieOut: item.type === 'note' ? (remaining - piece > EPS) : false
        });
        remaining -= piece;
        start += piece;
        first = false;
      }
    });

    measures.forEach(function (m) {
      m.events.sort(function (a, b) { return a.startInMeasure - b.startInMeasure; });
    });

    return {
      key: key,
      measures: measures,
      totalMeasures: measures.length,
      beatsPerMeasure: bpmBeats,
      timeSig: opts.timeSig || [4, 4]
    };
  }

  function decompose(dur) {
    var out = [];
    var left = dur;
    var offset = 0;
    var guard = 0;
    while (left > 1e-4 && guard++ < 64) {
      var v = null;
      for (var i = 0; i < VALUES.length; i++) {
        if (VALUES[i].beats <= left + 1e-4) { v = VALUES[i]; break; }
      }
      if (!v) break;
      out.push({ beats: v.beats, base: v.base, dots: v.dots, offset: offset });
      offset += v.beats;
      left -= v.beats;
    }
    if (left > 1e-4) out.push({ beats: left, base: 0.0625, dots: 0, offset: offset });
    return out;
  }

  function renderStaff(score, opts) {
    var key = score.key;
    var SPACE = opts.space || 11;
    var WIDTH = opts.width || 960;
    var MARGIN = 30;
    var perSystem = Math.min(opts.measuresPerSystem || 3, Math.max(1, score.totalMeasures));
    var keySig = global.Theory.keySignatureItems(key);
    var headerW = 56 + keySig.length * 11 + 42;
    var available = WIDTH - MARGIN * 2;
    var measureW = (available - headerW) / perSystem;
    var parts = [];
    var y = 26;
    var systems = [];
    for (var s = 0; s < score.measures.length; s += perSystem) {
      systems.push(score.measures.slice(s, s + perSystem));
    }

    systems.forEach(function (systemMeasures, sysIdx) {
      var minStep = Infinity;
      var maxStep = -Infinity;
      systemMeasures.forEach(function (m) {
        m.events.forEach(function (ev) {
          if (ev.type !== 'note') return;
          var rel = ev.spell.step - BOTTOM_LINE_STEP;
          minStep = Math.min(minStep, rel);
          maxStep = Math.max(maxStep, rel);
        });
      });
      if (!isFinite(minStep)) { minStep = 0; maxStep = 8; }
      minStep = Math.min(minStep, 0);
      maxStep = Math.max(maxStep, 8);

      var topOver = Math.max(0, maxStep - 8) * SPACE / 2 + 10;
      var bottomOver = Math.max(0, -minStep) * SPACE / 2 + 16;
      var staffTop = y + 20 + topOver;
      var x0 = MARGIN;
      var contentX = x0 + headerW;
      var xEnd = contentX + measureW * systemMeasures.length;
      var staffBottom = staffTop + SPACE * 4;
      var yFor = function (step) { return staffTop + (8 - step) * SPACE / 2; };

      parts.push('<g class="system">');
      for (var l = 0; l < 5; l++) {
        parts.push('<line x1="' + x0 + '" y1="' + (staffTop + l * SPACE) + '" x2="' + xEnd + '" y2="' + (staffTop + l * SPACE) + '" stroke="#3a3229" stroke-width="1"/>');
      }
      parts.push('<line x1="' + x0 + '" y1="' + staffTop + '" x2="' + x0 + '" y2="' + staffBottom + '" stroke="#3a3229" stroke-width="1.2"/>');

      /* 谱号 */
      parts.push('<text x="' + (x0 + 8) + '" y="' + (staffTop + SPACE * 4.05) + '" font-family="' + FONT_MUSIC + '" font-size="' + (SPACE * 5.1) + '" fill="#2c2620">𝄞</text>');

      /* 调号 */
      var ksX = x0 + 60;
      var ksFont = SPACE * 1.95;
      keySig.forEach(function (item, i) {
        parts.push('<text x="' + (ksX + i * 11) + '" y="' + (yFor(item.step) + ksFont * 0.404) + '" font-family="' + FONT_MUSIC + '" font-size="' + ksFont + '" fill="#2c2620">' + item.symbol + '</text>');
      });

      /* 拍号（仅第一行） */
      if (sysIdx === 0) {
        var tsX = ksX + keySig.length * 11 + 22;
        var tsFont = SPACE * 2.1;
        var tsOffset = tsFont * 0.3535;
        parts.push('<text x="' + tsX + '" y="' + (yFor(6) + tsOffset) + '" font-family="' + FONT_SERIF + '" font-size="' + tsFont + '" font-weight="700" text-anchor="middle" fill="#2c2620">' + score.timeSig[0] + '</text>');
        parts.push('<text x="' + tsX + '" y="' + (yFor(2) + tsOffset) + '" font-family="' + FONT_SERIF + '" font-size="' + tsFont + '" font-weight="700" text-anchor="middle" fill="#2c2620">' + score.timeSig[1] + '</text>');
      }

      /* 小节号 */
      parts.push('<text x="' + (contentX + 4) + '" y="' + (staffTop - 9) + '" font-family="' + FONT_SERIF + '" font-size="10" fill="#a2917a">' + (systemMeasures[0].index + 1) + '</text>');

      systemMeasures.forEach(function (m, mi) {
        if (mi > 0) {
          var bx = contentX + mi * measureW;
          parts.push('<line x1="' + bx + '" y1="' + staffTop + '" x2="' + bx + '" y2="' + staffBottom + '" stroke="#3a3229" stroke-width="1.2"/>');
        }
        drawMeasureStaff(m, contentX + mi * measureW, staffTop, measureW, SPACE, key, parts, score);
      });

      /* 跨小节连音线 */
      var flatEvents = [];
      systemMeasures.forEach(function (m, mi) {
        m.events.forEach(function (ev) {
          if (ev.type === 'note') flatEvents.push({ ev: ev, mx: contentX + mi * measureW });
        });
      });
      var beatX = function (mx, beat) { return mx + 14 + (beat / score.beatsPerMeasure) * (measureW - 28); };
      for (var ei = 0; ei < flatEvents.length - 1; ei++) {
        var ea = flatEvents[ei].ev;
        var eb = flatEvents[ei + 1].ev;
        if (!ea.tieOut || !eb.tieIn || ea.midi !== eb.midi) continue;
        var piecesA = decompose(ea.dur);
        var lastPiece = piecesA[piecesA.length - 1];
        var tx1 = beatX(flatEvents[ei].mx, ea.startInMeasure + lastPiece.offset);
        var tx2 = beatX(flatEvents[ei + 1].mx, eb.startInMeasure);
        var ty1 = yFor(ea.spell.step - BOTTOM_LINE_STEP);
        var ty2 = yFor(eb.spell.step - BOTTOM_LINE_STEP);
        if (tx2 - tx1 > 16) {
          parts.push('<path d="M' + (tx1 + 8) + ' ' + (ty1 + 2) + ' Q' + ((tx1 + tx2) / 2) + ' ' + (ty1 + 11) + ' ' + (tx2 - 8) + ' ' + (ty2 + 2) + '" fill="none" stroke="#3a3229" stroke-width="1.5"/>');
        }
      }

      /* 终止线或行末小节线 */
      if (sysIdx === systems.length - 1) {
        parts.push('<line x1="' + (xEnd - 5) + '" y1="' + staffTop + '" x2="' + (xEnd - 5) + '" y2="' + staffBottom + '" stroke="#3a3229" stroke-width="1"/>');
        parts.push('<line x1="' + (xEnd - 1.5) + '" y1="' + staffTop + '" x2="' + (xEnd - 1.5) + '" y2="' + staffBottom + '" stroke="#3a3229" stroke-width="3.2"/>');
      } else {
        parts.push('<line x1="' + xEnd + '" y1="' + staffTop + '" x2="' + xEnd + '" y2="' + staffBottom + '" stroke="#3a3229" stroke-width="1.2"/>');
      }
      parts.push('</g>');

      y = staffTop + SPACE * 4 + bottomOver + 42;
    });

    var height = Math.max(120, Math.ceil(y));
    var svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + WIDTH + ' ' + height + '" width="' + WIDTH + '" height="' + height + '" role="img" aria-label="五线谱">' +
      '<rect width="' + WIDTH + '" height="' + height + '" fill="#fffdf8"/>' + parts.join('') + '</svg>';
    return { svg: svg, width: WIDTH, height: height };
  }

  function drawMeasureStaff(measure, mx, staffTop, measureW, SPACE, key, parts, score) {
    var beats = score.beatsPerMeasure;
    var pad = 14;
    var inner = measureW - pad * 2;
    var accidentalState = {};

    function xFor(beat) {
      return mx + pad + (beat / beats) * inner;
    }
    function yFor(step) {
      return staffTop + (8 - step) * SPACE / 2;
    }

    measure.events.forEach(function (ev) {
      var pieces = decompose(ev.dur);
      var tieFromPrev = ev.tieIn;
      pieces.forEach(function (piece, pi) {
        var x = xFor(ev.startInMeasure + piece.offset);
        if (ev.type === 'rest') {
          drawRest(x, ev.startInMeasure + piece.offset, piece.base, piece.dots, yFor, SPACE, parts, beats, inner, mx, pad);
          return;
        }

        var step = ev.spell.step - BOTTOM_LINE_STEP;
        var yNote = yFor(step);
        var symbol = null;
        var stateKey = ev.spell.letter + ev.spell.octave;
        var keyAlter = key.letterAlter[ev.spell.letter];
        if (keyAlter === undefined) keyAlter = 0;
        var current = (stateKey in accidentalState) ? accidentalState[stateKey] : keyAlter;
        if (!tieFromPrev && ev.spell.alter !== current) {
          if (ev.spell.alter === 0) symbol = '♮';
          else if (ev.spell.alter === 1) symbol = '♯';
          else if (ev.spell.alter === -1) symbol = '♭';
          else if (ev.spell.alter === 2) symbol = '𝄪';
          else if (ev.spell.alter === -2) symbol = '𝄫';
          accidentalState[stateKey] = ev.spell.alter;
        } else if (!tieFromPrev) {
          accidentalState[stateKey] = ev.spell.alter;
        } else {
          accidentalState[stateKey] = ev.spell.alter;
          tieFromPrev = false;
        }

        var drawX = x;
        if (symbol) drawX += SPACE * 0.7;

        drawNote(drawX, yNote, step, piece.base, piece.dots, symbol, SPACE, parts, key, ev);

        /* 符杠内部的连音线（拆分的时值） */
        if (pi < pieces.length - 1) {
          var nextX = xFor(ev.startInMeasure + pieces[pi + 1].offset) + (symbol ? SPACE * 0.7 : 0);
          parts.push('<path d="M' + (drawX + SPACE * 0.75) + ' ' + (yNote + 2) + ' Q' + ((drawX + nextX) / 2) + ' ' + (yNote + SPACE * 1.15) + ' ' + (nextX - SPACE * 0.75) + ' ' + (yNote + 2) + '" fill="none" stroke="#3a3229" stroke-width="1.5"/>');
        }
      });

    });
  }

  function drawNote(x, y, step, base, dots, symbol, SPACE, parts, key, ev) {
    /* 加线 */
    if (step > 8) {
      for (var up = 10; up <= step; up += 2) {
        var ly = y - (up - step) * SPACE / 2;
        parts.push('<line x1="' + (x - SPACE * 1.0) + '" y1="' + ly + '" x2="' + (x + SPACE * 1.0) + '" y2="' + ly + '" stroke="#3a3229" stroke-width="1.3"/>');
      }
    } else if (step < 0) {
      for (var dn = -2; dn >= step; dn -= 2) {
        var lyd = y + (step - dn) * SPACE / 2;
        parts.push('<line x1="' + (x - SPACE * 1.0) + '" y1="' + lyd + '" x2="' + (x + SPACE * 1.0) + '" y2="' + lyd + '" stroke="#3a3229" stroke-width="1.3"/>');
      }
    }

    var hollow = base >= 2;
    var whole = base >= 4;
    var rx = whole ? SPACE * 0.78 : SPACE * 0.66;
    var ry = SPACE * 0.45;
    var rotate = -18;

    parts.push('<ellipse cx="' + x + '" cy="' + y + '" rx="' + rx + '" ry="' + ry + '" transform="rotate(' + rotate + ' ' + x + ' ' + y + ')" fill="' + (hollow ? 'none' : '#2c2620') + '" stroke="#2c2620" stroke-width="' + (hollow ? 2 : 0.8) + '"/>');

    if (!whole) {
      var upStem = step < 4;
      var stemX = x + (upStem ? SPACE * 0.6 : -SPACE * 0.6);
      var stemLen = SPACE * 3.35;
      var stemY2 = upStem ? y - stemLen : y + stemLen;
      parts.push('<line x1="' + stemX + '" y1="' + y + '" x2="' + stemX + '" y2="' + stemY2 + '" stroke="#2c2620" stroke-width="1.55"/>');

      var flags = 0;
      if (base <= 0.5 + 1e-6 && base > 0.25 + 1e-6) flags = 1;
      else if (base <= 0.25 + 1e-6 && base > 0.125 + 1e-6) flags = 2;
      else if (base <= 0.125 + 1e-6) flags = 3;

      for (var f = 0; f < flags; f++) {
        var fy = stemY2 + (upStem ? -f * SPACE * 0.72 : f * SPACE * 0.72);
        var d = upStem
          ? 'M' + stemX + ' ' + fy + ' C' + (stemX + SPACE * 0.8) + ' ' + (fy + SPACE * 0.28) + ' ' + (stemX + SPACE * 0.95) + ' ' + (fy + SPACE * 0.85) + ' ' + (stemX + SPACE * 0.35) + ' ' + (fy + SPACE * 1.45)
          : 'M' + stemX + ' ' + fy + ' C' + (stemX + SPACE * 0.8) + ' ' + (fy - SPACE * 0.28) + ' ' + (stemX + SPACE * 0.95) + ' ' + (fy - SPACE * 0.85) + ' ' + (stemX + SPACE * 0.35) + ' ' + (fy - SPACE * 1.45);
        parts.push('<path d="' + d + '" fill="none" stroke="#2c2620" stroke-width="2.1" stroke-linecap="round"/>');
      }
    }

    if (dots) {
      var dotY = (step % 2 === 0) ? y - SPACE * 0.5 : y;
      parts.push('<circle cx="' + (x + SPACE * 0.98) + '" cy="' + dotY + '" r="' + (SPACE * 0.17) + '" fill="#2c2620"/>');
    }

    if (symbol) {
      var accFont = SPACE * 1.95;
      parts.push('<text x="' + (x - SPACE * 0.8) + '" y="' + (y + accFont * 0.404) + '" font-family="' + FONT_MUSIC + '" font-size="' + accFont + '" text-anchor="end" fill="#2c2620">' + symbol + '</text>');
    }
  }

  function drawRest(x, beat, base, dots, yFor, SPACE, parts, beats, inner, mx, pad) {
    var top = yFor(6);
    if (base >= 4) {
      parts.push('<rect x="' + (x - SPACE * 0.55) + '" y="' + (top + 1) + '" width="' + (SPACE * 1.1) + '" height="' + (SPACE * 0.42) + '" fill="#2c2620"/>');
    } else if (base >= 2) {
      parts.push('<rect x="' + (x - SPACE * 0.55) + '" y="' + (yFor(4) - SPACE * 0.42 - 1) + '" width="' + (SPACE * 1.1) + '" height="' + (SPACE * 0.42) + '" fill="#2c2620"/>');
    } else if (base >= 1) {
      var d = 'M' + (x + SPACE * 0.1) + ' ' + yFor(6.2) +
        ' L' + (x + SPACE * 0.5) + ' ' + yFor(5.1) +
        ' L' + (x - SPACE * 0.22) + ' ' + yFor(3.8) +
        ' L' + (x + SPACE * 0.42) + ' ' + yFor(2.5) +
        ' L' + (x - SPACE * 0.12) + ' ' + yFor(1.1);
      parts.push('<path d="' + d + '" fill="none" stroke="#2c2620" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>');
    } else {
      var n = base <= 0.25 + 1e-6 ? 2 : 1;
      for (var i = 0; i < n; i++) {
        var cy = yFor(5.6 - i * 1.15);
        parts.push('<circle cx="' + (x + SPACE * 0.12) + '" cy="' + cy + '" r="' + (SPACE * 0.17) + '" fill="#2c2620"/>');
        parts.push('<path d="M' + (x + SPACE * 0.12) + ' ' + cy + ' Q' + (x - SPACE * 0.55) + ' ' + (cy - SPACE * 0.7) + ' ' + (x - SPACE * 0.32) + ' ' + (cy + SPACE * 1.45) + '" fill="none" stroke="#2c2620" stroke-width="1.9" stroke-linecap="round"/>');
      }
    }
    if (dots) {
      parts.push('<circle cx="' + (x + SPACE * 1.0) + '" cy="' + (yFor(5) - SPACE * 0.5) + '" r="' + (SPACE * 0.17) + '" fill="#2c2620"/>');
    }
  }

  function renderJianpu(score, opts) {
    var WIDTH = opts.width || 960;
    var MARGIN = 44;
    var key = score.key;
    var middleStep = opts.middleStep;
    var perSystem = Math.min(opts.measuresPerSystem || 3, Math.max(1, score.totalMeasures));
    var available = WIDTH - MARGIN * 2;
    var measureW = available / perSystem;
    var headerH = 52;
    var rowH = 96;
    var systems = [];
    for (var s = 0; s < score.measures.length; s += perSystem) systems.push(score.measures.slice(s, s + perSystem));

    var parts = [];
    parts.push('<rect width="' + WIDTH + '" height="10" fill="none"/>');
    parts.push('<text x="' + MARGIN + '" y="30" font-family="' + FONT_SERIF + '" font-size="17" font-weight="700" fill="#2c2620">1 = ' + key.label + '</text>');
    parts.push('<text x="' + (MARGIN + 92) + '" y="30" font-family="' + FONT_SERIF + '" font-size="13" fill="#8b7c67">' + score.timeSig[0] + '/' + score.timeSig[1] + ' 拍 · 简谱</text>');
    parts.push('<text x="' + (WIDTH - MARGIN) + '" y="30" text-anchor="end" font-family="' + FONT_SERIF + '" font-size="11" fill="#a2917a">聆音谱坊</text>');

    systems.forEach(function (systemMeasures, sysIdx) {
      var rowTop = headerH + sysIdx * rowH;
      var baseline = rowTop + 50;
      var top = rowTop + 18;
      var bottom = rowTop + 78;

      parts.push('<line x1="' + MARGIN + '" y1="' + baseline + '" x2="' + (MARGIN + measureW * systemMeasures.length) + '" y2="' + baseline + '" stroke="rgba(58,50,41,.12)" stroke-width="1"/>');

      systemMeasures.forEach(function (m, mi) {
        var mx = MARGIN + mi * measureW;
        var beatW = (measureW - 24) / score.beatsPerMeasure;
        if (mi > 0) {
          parts.push('<line x1="' + mx + '" y1="' + top + '" x2="' + mx + '" y2="' + bottom + '" stroke="#3a3229" stroke-width="1.2"/>');
        }
        m.events.forEach(function (ev) {
          var x = mx + 12 + (ev.startInMeasure / score.beatsPerMeasure) * (measureW - 24);
          var dur = ev.dur;
          if (ev.type === 'rest') {
            drawJianpuSymbol(x, baseline, '0', '', 0, dur, beatW, parts);
            return;
          }
          var jp = global.Theory.jianpuInfo(ev.midi, key, middleStep);
          drawJianpuSymbol(x, baseline, String(jp.degree), jp.accidental, jp.octave, dur, beatW, parts);
        });
        if (mi === 0) {
          parts.push('<text x="' + (mx + 2) + '" y="' + (rowTop + 12) + '" font-family="' + FONT_SERIF + '" font-size="9" fill="#b5a58e">' + (m.index + 1) + '</text>');
        }
      });

      var endX = MARGIN + measureW * systemMeasures.length;
      if (sysIdx === systems.length - 1) {
        parts.push('<line x1="' + (endX - 5) + '" y1="' + top + '" x2="' + (endX - 5) + '" y2="' + bottom + '" stroke="#3a3229" stroke-width="1"/>');
        parts.push('<line x1="' + (endX - 1.5) + '" y1="' + top + '" x2="' + (endX - 1.5) + '" y2="' + bottom + '" stroke="#3a3229" stroke-width="3"/>');
      } else {
        parts.push('<line x1="' + endX + '" y1="' + top + '" x2="' + endX + '" y2="' + bottom + '" stroke="#3a3229" stroke-width="1.2"/>');
      }
    });

    var height = headerH + systems.length * rowH + 14;
    var svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + WIDTH + ' ' + height + '" width="' + WIDTH + '" height="' + height + '" role="img" aria-label="简谱">' +
      '<rect width="' + WIDTH + '" height="' + height + '" fill="#fffdf8"/>' + parts.join('') + '</svg>';
    return { svg: svg, width: WIDTH, height: height };
  }

  function drawJianpuSymbol(x, baseline, degree, accidental, octave, dur, beatW, parts) {
    var info = classifyDuration(dur);
    parts.push('<text x="' + x + '" y="' + baseline + '" font-family="' + FONT_SERIF + '" font-size="26" font-weight="600" text-anchor="middle" fill="#2c2620">' + degree + '</text>');
    if (accidental) {
      parts.push('<text x="' + (x - 10) + '" y="' + (baseline - 4) + '" font-family="' + FONT_SERIF + '" font-size="15" font-weight="700" text-anchor="end" fill="#8c4a42">' + (accidental === '♯' ? '#' : 'b') + '</text>');
    }
    if (info.dots) {
      parts.push('<circle cx="' + (x + 11) + '" cy="' + (baseline - 7) + '" r="2" fill="#2c2620"/>');
    }
    for (var i = 0; i < info.underlines; i++) {
      parts.push('<line x1="' + (x - 8) + '" y1="' + (baseline + 7 + i * 4.5) + '" x2="' + (x + 8) + '" y2="' + (baseline + 7 + i * 4.5) + '" stroke="#2c2620" stroke-width="1.8"/>');
    }
    for (var d = 0; d < info.dashes; d++) {
      var dx = x + (d + 1) * beatW;
      parts.push('<line x1="' + (dx - 6) + '" y1="' + (baseline - 7) + '" x2="' + (dx + 6) + '" y2="' + (baseline - 7) + '" stroke="#2c2620" stroke-width="1.8" stroke-linecap="round"/>');
    }
    if (octave > 0) {
      for (var u = 0; u < Math.min(octave, 2); u++) {
        parts.push('<circle cx="' + x + '" cy="' + (baseline - 25 - u * 7) + '" r="2" fill="#2c2620"/>');
      }
    } else if (octave < 0) {
      for (var dn = 0; dn < Math.min(-octave, 2); dn++) {
        parts.push('<circle cx="' + x + '" cy="' + (baseline + 20 + dn * 7) + '" r="2" fill="#2c2620"/>');
      }
    }
  }

  function classifyDuration(dur) {
    var out = { underlines: 0, dots: 0, dashes: 0 };
    if (dur >= 1 - 1e-6) {
      var whole = Math.floor(dur + 1e-6);
      out.dashes = Math.max(0, whole - 1);
      if (dur - whole > 0.24) out.dots = 1;
    } else if (dur >= 0.7) {
      out.underlines = 1;
      out.dots = 1;
    } else if (dur >= 0.45) {
      out.underlines = 1;
    } else if (dur >= 0.33) {
      out.underlines = 2;
      out.dots = 1;
    } else if (dur >= 0.2) {
      out.underlines = 2;
    } else {
      out.underlines = 3;
    }
    return out;
  }

  global.Notation = {
    buildScore: buildScore,
    renderStaff: renderStaff,
    renderJianpu: renderJianpu,
    decompose: decompose,
    classifyDuration: classifyDuration
  };
})(typeof window !== 'undefined' ? window : globalThis);
