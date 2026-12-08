/* 音频分析：重采样、YIN 基频检测、音符切分、节奏量化 */
(function (global) {
  'use strict';

  var TARGET_SR = 12000;
  var WINDOW = 640;   /* 约 53ms，可覆盖 C2 的三个周期 */
  var HOP = 256;      /* 约 21ms */
  var scratch = null;
  var diffBuf = null;
  var cmBuf = null;

  function toMono(audioBuffer) {
    var channels = audioBuffer.numberOfChannels;
    var len = audioBuffer.length;
    var out = new Float32Array(len);
    for (var c = 0; c < channels; c++) {
      var data = audioBuffer.getChannelData(c);
      for (var i = 0; i < len; i++) out[i] += data[i] / channels;
    }
    return out;
  }

  /* 区域平均重采样，自带轻度抗混叠 */
  function resample(input, srcRate, dstRate) {
    if (srcRate === dstRate) return { samples: input, rate: dstRate };
    var ratio = srcRate / dstRate;
    var outLen = Math.floor(input.length / ratio);
    var out = new Float32Array(outLen);
    for (var i = 0; i < outLen; i++) {
      var start = i * ratio;
      var end = start + ratio;
      var s0 = Math.floor(start);
      var s1 = Math.min(input.length, Math.ceil(end));
      var sum = 0, count = 0;
      for (var j = s0; j < s1; j++) { sum += input[j]; count++; }
      out[i] = count ? sum / count : 0;
    }
    return { samples: out, rate: dstRate };
  }

  function prepareBuffers() {
    if (!scratch) scratch = new Float32Array(WINDOW);
    if (!diffBuf) diffBuf = new Float32Array(2048);
    if (!cmBuf) cmBuf = new Float32Array(2048);
  }

  function yin(buf, sr, minF, maxF, threshold) {
    var tauMin = Math.max(2, Math.floor(sr / maxF));
    var tauMax = Math.min(Math.floor(buf.length / 2), Math.floor(sr / minF));
    if (tauMax <= tauMin + 2) return null;

    var d = diffBuf, cm = cmBuf;
    var tau, i;
    for (tau = tauMin; tau <= tauMax; tau++) {
      var sum = 0;
      var limit = buf.length - tau;
      for (i = 0; i < limit; i++) {
        var diff = buf[i] - buf[i + tau];
        sum += diff * diff;
      }
      d[tau] = sum;
    }

    var running = 0;
    cm[tauMin] = 1;
    for (tau = tauMin + 1; tau <= tauMax; tau++) {
      running += d[tau];
      cm[tau] = running > 0 ? d[tau] * (tau - tauMin + 1) / running : 1;
    }

    var best = -1;
    var t = tauMin + 1;
    for (; t < tauMax; t++) {
      if (cm[t] < threshold) {
        while (t + 1 < tauMax && cm[t + 1] < cm[t]) t++;
        best = t;
        break;
      }
    }
    if (best < 0) {
      var min = Infinity;
      for (var k = tauMin + 1; k < tauMax; k++) {
        if (cm[k] < min) { min = cm[k]; best = k; }
      }
      if (min > 0.42) return null;
    }

    var s0 = cm[best - 1], s1 = cm[best], s2 = cm[best + 1];
    var denom = 2 * (2 * s1 - s2 - s0);
    var shift = denom !== 0 ? (s2 - s0) / denom : 0;
    if (!isFinite(shift) || Math.abs(shift) > 1) shift = 0;
    var tauBest = best + shift;
    var f0 = sr / tauBest;
    if (!isFinite(f0) || f0 < minF * 0.94 || f0 > maxF * 1.06) return null;
    return { f0: f0, conf: Math.max(0, Math.min(1, 1 - s1)) };
  }

  function analyze(samples, sampleRate, opts, onProgress) {
    prepareBuffers();
    return new Promise(function (resolve) {
      var frameCount = Math.max(0, Math.floor((samples.length - WINDOW) / HOP) + 1);
      if (!frameCount) {
        resolve({ frames: [], notes: [], sampleRate: sampleRate });
        return;
      }
      var frames = [];
      var idx = 0;
      var minF = opts.minFreq || 65;
      var maxF = opts.maxFreq || 2100;
      var threshold = opts.yinThreshold || 0.18;
      var gate = opts.rmsGate || 0.008;
      var chunk = 220;

      function step() {
        var end = Math.min(frameCount, idx + chunk);
        for (; idx < end; idx++) {
          var offset = idx * HOP;
          var rmsSum = 0;
          for (var i = 0; i < WINDOW; i++) {
            var v = samples[offset + i];
            scratch[i] = v;
            rmsSum += v * v;
          }
          var rms = Math.sqrt(rmsSum / WINDOW);
          var midi = null, conf = 0, f0 = 0;
          if (rms >= gate) {
            var res = yin(scratch, sampleRate, minF, maxF, threshold);
            if (res) {
              f0 = res.f0;
              conf = res.conf;
              midi = 69 + 12 * Math.log2(f0 / 440);
              if (midi < 12 || midi > 120) { midi = null; conf = 0; }
            }
          }
          frames.push({ t: (offset + WINDOW / 2) / sampleRate, midi: midi, f0: f0, conf: conf, rms: rms });
        }
        if (onProgress) onProgress(Math.min(1, idx / frameCount));
        if (idx < frameCount) {
          setTimeout(step, 0);
        } else {
          var smoothed = smoothFrames(frames, opts.minConf || 0.5);
          var notes = segmentNotes(smoothed, sampleRate, opts);
          resolve({ frames: smoothed, notes: notes, sampleRate: sampleRate });
        }
      }
      step();
    });
  }

  function smoothFrames(frames, minConf) {
    var out = frames.map(function (f) { return f; });
    for (var i = 1; i < frames.length - 1; i++) {
      var a = frames[i - 1], b = frames[i], c = frames[i + 1];
      if (b.midi == null) continue;
      if (a.midi != null && c.midi != null && b.conf >= minConf) {
        var med = median([a.midi, b.midi, c.midi]);
        b = Object.assign({}, b, { midi: med });
        out[i] = b;
      }
    }
    return out;
  }

  function segmentNotes(frames, sampleRate, opts) {
    var minConf = opts.minConf || 0.5;
    var minDur = (opts.minNoteDur || 70) / 1000;
    var hopT = HOP / sampleRate;
    var maxGap = Math.max(1, Math.round(0.022 / hopT));
    var notes = [];
    var cur = null;

    function finalize() {
      if (!cur) return;
      var items = cur.items;
      var valid = items.filter(function (f) { return f.midi != null; });
      if (valid.length >= 2) {
        var midiValues = valid.map(function (f) { return f.midi; });
        var med = median(midiValues);
        var start = valid[0].t - (WINDOW / 2) / sampleRate;
        if (cur.minStart !== undefined) start = Math.max(start, cur.minStart);
        var end = valid[valid.length - 1].t + hopT;
        if (end - start >= minDur) {
          var rmsSum = 0, confSum = 0;
          valid.forEach(function (f) { rmsSum += f.rms; confSum += f.conf; });
          notes.push({
            midi: med,
            start: Math.max(0, start),
            end: end,
            rms: rmsSum / valid.length,
            conf: confSum / valid.length,
            hard: cur.hard === true
          });
        }
      }
      cur = null;
    }

    for (var i = 0; i < frames.length; i++) {
      var f = frames[i];
      var voiced = f.midi != null && f.conf >= minConf;
      if (!voiced) {
        if (cur) {
          cur.gap++;
          if (cur.gap > maxGap) finalize();
        }
        continue;
      }
      if (!cur) {
        cur = { items: [f], gap: 0 };
        continue;
      }
      /* 同音重复时，用能量凹陷切开前后两个音 */
      if (cur.items.length >= 4) {
        var recentRms = cur.items.slice(-10).map(function (x) { return x.rms; });
        var medRms = median(recentRms);
        var durSoFar = cur.items[cur.items.length - 1].t - cur.items[0].t;
        if (durSoFar > 0.1 && medRms > 0.0001 && f.rms < medRms * 0.35) {
          finalize();
          cur = { items: [f], gap: 0, minStart: f.t + hopT * 0.5, hard: true };
          continue;
        }
      }
      var recent = cur.items.slice(-5).map(function (x) { return x.midi; });
      var reference = median(recent);
      if (Math.abs(f.midi - reference) > 0.9) {
        finalize();
        cur = { items: [f], gap: 0, minStart: f.t + hopT * 0.5, hard: true };
      } else {
        cur.items.push(f);
        cur.gap = 0;
      }
    }
    finalize();

    for (var n = 0; n < notes.length; n++) {
      notes[n].midi = Math.round(notes[n].midi);
    }
    fixOctaveJumps(notes);
    mergeShortGaps(notes);
    return notes;
  }

  function fixOctaveJumps(notes) {
    for (var i = 1; i < notes.length - 1; i++) {
      var n = notes[i], p = notes[i - 1], nx = notes[i + 1];
      var short = n.end - n.start < 0.22;
      var near = Math.min(n.start - p.end, nx.start - n.end) < 0.25;
      if (short && near && Math.abs(n.midi - p.midi) === 12 && Math.abs(p.midi - nx.midi) <= 1) {
        n.midi = p.midi;
      }
    }
  }

  function mergeShortGaps(notes) {
    for (var i = notes.length - 2; i >= 0; i--) {
      var a = notes[i], b = notes[i + 1];
      if (a.midi === b.midi && b.start - a.end < 0.02 && !b.hard) {
        a.end = b.end;
        a.rms = (a.rms + b.rms) / 2;
        notes.splice(i + 1, 1);
      }
    }
  }

  function quantize(notes, opts) {
    if (!notes.length) return [];
    var bpm = opts.bpm || 100;
    var grid = opts.grid || 0;
    var spb = 60 / bpm;
    var origin = notes[0].start;
    var minBeats = grid > 0 ? grid : 0.08;
    var list = [];

    notes.forEach(function (n) {
      var start = (n.start - origin) / spb;
      var end = (n.end - origin) / spb;
      if (grid > 0) {
        start = Math.round(start / grid) * grid;
        end = Math.round(end / grid) * grid;
      }
      start = Math.max(0, start);
      list.push({
        midi: Math.round(n.midi),
        start: start,
        dur: Math.max(minBeats, end - start),
        source: n
      });
    });

    for (var i = 1; i < list.length; i++) {
      var prev = list[i - 1];
      var cur = list[i];
      if (cur.start < prev.start + prev.dur - 1e-6) {
        prev.dur = Math.max(minBeats, cur.start - prev.start);
      }
      if (cur.start < prev.start) cur.start = prev.start;
    }
    return list;
  }

  function median(values) {
    if (!values.length) return 0;
    var sorted = values.slice().sort(function (a, b) { return a - b; });
    var mid = Math.floor(sorted.length / 2);
    return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  }

  global.Pitch = {
    TARGET_SR: TARGET_SR,
    toMono: toMono,
    resample: resample,
    analyze: analyze,
    quantize: quantize,
    median: median
  };
})(typeof window !== 'undefined' ? window : globalThis);
