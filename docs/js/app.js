/* 聆音谱坊 · 界面与流程 */
(function () {
  'use strict';

  var $ = function (id) { return document.getElementById(id); };
  var state = {
    audioBuffer: null,
    mono: null,
    peaks: null,
    sampleRate: 0,
    rawNotes: [],
    frames: [],
    detectedKey: null,
    analyzing: false,
    playing: false,
    record: null,
    current: null,
    playProgress: 0,
    audioName: '',
    audioInfo: '',
    savedId: null,
    savedTitle: '',
    savedCreatedAt: null,
    autoSaveTimer: null,
    libraryItems: [],
    libraryInfo: null,
    updateInfo: null,
    updateIsWeb: false,
    updateManual: false,
    updateDemo: false,
    updateBusy: false,
    updateIsMobile: false,
    nativeInfo: null,
    installPrompt: null,
    drawerTimer: null,
    isNative: !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform()),
    isDesktop: !!(window.desktop && window.desktop.isDesktop)
  };
  var audioCtx = null;
  var toastTimer = null;
  var playTimer = null;
  var activeNodes = [];
  var playStartAt = 0;
  var playTotal = 0;

  var RANGE_MAP = {
    wide: { minFreq: 65, maxFreq: 2100 },
    vocal: { minFreq: 160, maxFreq: 1100 },
    violin: { minFreq: 190, maxFreq: 3000 },
    piano: { minFreq: 125, maxFreq: 1100 }
  };
  var INSTRUMENT_LABEL = { '0': 'C 调乐器', '2': 'B♭ 乐器', '9': 'E♭ 乐器', '7': 'F 乐器', '-12': '低八度记谱' };

  function ensureCtx() {
    if (!audioCtx) {
      var AC = window.AudioContext || window.webkitAudioContext;
      audioCtx = new AC();
    }
    if (audioCtx.state === 'suspended') audioCtx.resume();
    return audioCtx;
  }

  function delay(ms) {
    return new Promise(function (resolve) { setTimeout(resolve, ms); });
  }

  function clamp(v, min, max) {
    return Math.max(min, Math.min(max, v));
  }

  function formatTime(sec) {
    sec = Math.max(0, sec || 0);
    var m = Math.floor(sec / 60);
    var s = Math.floor(sec % 60);
    return m + ':' + (s < 10 ? '0' : '') + s;
  }

  function scoreDuration() {
    if (state.audioBuffer) return state.audioBuffer.duration;
    if (!state.rawNotes.length) return 0;
    return Math.max.apply(null, state.rawNotes.map(function (n) { return n.end; }));
  }

  function escapeHtml(text) {
    return String(text == null ? '' : text)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function uid() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    return 's_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);
  }

  function formatBytes(bytes) {
    if (!bytes || !isFinite(bytes)) return '';
    if (bytes > 1024 * 1024) return (bytes / 1024 / 1024).toFixed(1) + ' MB';
    return Math.max(1, Math.round(bytes / 1024)) + ' KB';
  }

  function versionValue(v) {
    return String(v || '').replace(/^v/i, '').split(/[.-]/).map(function (x) {
      var n = parseInt(x, 10);
      return isNaN(n) ? 0 : n;
    });
  }

  function compareVersion(a, b) {
    var va = versionValue(a), vb = versionValue(b);
    var len = Math.max(va.length, vb.length);
    for (var i = 0; i < len; i++) {
      var x = va[i] || 0, y = vb[i] || 0;
      if (x > y) return 1;
      if (x < y) return -1;
    }
    return 0;
  }

  function formatDate(ts) {
    try {
      return new Date(ts).toLocaleString('zh-CN', {
        year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit'
      });
    } catch (e) {
      return '';
    }
  }

  function toast(msg) {
    var el = $('toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('show'); }, 3200);
  }

  function getSettings() {
    var sens = +$('sensitivity').value;
    var range = RANGE_MAP[$('range').value] || RANGE_MAP.wide;
    var ts = $('timeSig').value.split('/').map(Number);
    return {
      yinThreshold: 0.30 - (sens / 100) * 0.20,
      rmsGate: 0.020 - (sens / 100) * 0.017,
      minNoteDur: +$('minDur').value,
      bpm: +$('bpm').value,
      grid: parseFloat($('quant').value) || 0,
      minFreq: range.minFreq,
      maxFreq: range.maxFreq,
      timeSig: ts,
      beatsPerMeasure: ts[0] * 4 / ts[1]
    };
  }

  function setProgress(percent, text) {
    $('progressWrap').hidden = false;
    $('progressBar').style.width = clamp(percent, 0, 100) + '%';
    if (text) $('progressText').textContent = text;
  }

  function hideProgress() {
    $('progressWrap').hidden = true;
    $('progressBar').style.width = '0%';
  }

  /* ---------- 音频载入 ---------- */
  function setAudio(buffer, name, info) {
    state.audioBuffer = buffer;
    state.mono = null;
    state.peaks = null;
    state.sampleRate = buffer.sampleRate;
    state.rawNotes = [];
    state.frames = [];
    state.detectedKey = null;
    state.current = null;
    state.audioName = name;
    state.audioInfo = info;
    state.playProgress = 0;
    state.savedId = null;
    state.savedTitle = '';
    state.savedCreatedAt = null;
    clearTimeout(state.autoSaveTimer);

    $('audioFileInfo').hidden = false;
    $('fileName').textContent = name;
    $('fileInfo').textContent = info;
    $('analyzeBtn').disabled = false;
    $('canvasEmpty').classList.add('hidden');
    $('visualHint').textContent = '波形已就绪，点击「开始识别」';
    $('statDuration').textContent = formatTime(buffer.duration);
    $('statNotes').textContent = '—';
    $('statRange').textContent = '—';
    $('statKey').textContent = '—';
    $('playBtn').disabled = true;
    $('playTime').textContent = '0:00 / ' + formatTime(buffer.duration);
    resetScoreView();
    buildPeaks();
    drawWaveform(0);
    updateTransposeReadout();
  }

  function buildPeaks() {
    if (!state.mono) state.mono = Pitch.toMono(state.audioBuffer);
    var data = state.mono;
    var columns = 1400;
    var peaks = new Array(columns);
    var step = data.length / columns;
    for (var i = 0; i < columns; i++) {
      var start = Math.floor(i * step);
      var end = Math.min(data.length, Math.floor((i + 1) * step));
      var min = 1, max = -1;
      for (var j = start; j < end; j++) {
        var v = data[j];
        if (v < min) min = v;
        if (v > max) max = v;
      }
      if (min > max) { min = 0; max = 0; }
      peaks[i] = [min, max];
    }
    state.peaks = peaks;
  }

  function handleFile(file) {
    if (!file) return;
    if (!/^audio\//.test(file.type) && !/\.(mp3|wav|m4a|ogg|flac|aac|webm)$/i.test(file.name)) {
      toast('请选择音频文件（MP3 / WAV / M4A / OGG）');
      return;
    }
    if (file.size > 120 * 1024 * 1024) {
      toast('音频文件过大，请选择 120MB 以内的文件');
      return;
    }
    toast('正在读取音频…');
    var reader = new FileReader();
    reader.onload = function () {
      ensureCtx().decodeAudioData(reader.result).then(function (buffer) {
        var size = file.size > 1024 * 1024 ? (file.size / 1024 / 1024).toFixed(1) + ' MB' : Math.round(file.size / 1024) + ' KB';
        setAudio(buffer, file.name, formatTime(buffer.duration) + ' · ' + size + ' · ' + buffer.sampleRate + ' Hz');
        toast('音频已载入，可以开始识别');
      }).catch(function (err) {
        console.error(err);
        toast('无法解码这个音频，请换 WAV / MP3 格式试试');
      });
    };
    reader.onerror = function () { toast('文件读取失败'); };
    reader.readAsArrayBuffer(file);
  }

  function resetScoreView() {
    $('staffView').innerHTML = emptyStaffHTML();
    $('jianpuView').innerHTML = '';
    $('tableView').innerHTML = '';
    $('scoreMeta').textContent = '尚未生成乐谱';
    $('exportSvg').disabled = true;
    $('exportPng').disabled = true;
    $('printBtn').disabled = true;
    $('playBtn').disabled = true;
    $('saveScoreBtn').disabled = true;
    $('saveScoreBtn2').disabled = true;
  }

  function emptyStaffHTML() {
    return '<div class="empty-state">' +
      '<div class="empty-staff" aria-hidden="true"><span>𝄞</span><i></i><i></i><i></i><i></i><i></i></div>' +
      '<h4>等待一段旋律</h4>' +
      '<p>选择音频、录一段音，或先载入《小星星》示例，<br>聆音谱坊会把音高、节奏整理成五线谱与简谱。</p>' +
      '</div>';
  }

  /* ---------- 识别 ---------- */
  async function analyze() {
    if (!state.audioBuffer || state.analyzing) return;
    var s = getSettings();
    state.analyzing = true;
    $('analyzeBtn').disabled = true;
    stopPlayback();
    setProgress(4, '正在准备音频…');
    $('canvasEmpty').classList.add('hidden');

    try {
      if (!state.mono) state.mono = Pitch.toMono(state.audioBuffer);
      if (!state.peaks) buildPeaks();
      await delay(40);
      setProgress(9, '重采样到分析精度…');
      var res = Pitch.resample(state.mono, state.audioBuffer.sampleRate, Pitch.TARGET_SR);
      await delay(30);

      var result = await Pitch.analyze(res.samples, res.rate, {
        yinThreshold: s.yinThreshold,
        rmsGate: s.rmsGate,
        minConf: 0.48,
        minNoteDur: s.minNoteDur,
        minFreq: s.minFreq,
        maxFreq: s.maxFreq
      }, function (p) {
        setProgress(10 + p * 72, '正在识别音高… ' + Math.round(p * 100) + '%');
      });

      if (!result.notes.length) {
        throw new Error('没有识别到清晰的单音旋律，请调高灵敏度或换一段更清楚的音频');
      }

      setProgress(86, '正在整理节奏与调性…');
      state.rawNotes = result.notes;
      state.frames = result.frames;
      state.detectedKey = Theory.estimateKey(result.notes);
      var detectedName = state.detectedKey.majorKeyName;
      var exists = Array.prototype.some.call($('targetKey').options, function (o) { return o.value === detectedName; });
      $('targetKey').value = exists ? detectedName : 'C';

      updateStats();
      rebuildScore();
      drawWaveform(0);
      setProgress(100, '识别完成');
      toast('识别完成：' + result.notes.length + ' 个音符，原调 ' + state.detectedKey.label);
      setTimeout(hideProgress, 900);
    } catch (err) {
      console.error(err);
      setProgress(0, '');
      hideProgress();
      toast(err.message || '识别失败，请重试');
    } finally {
      state.analyzing = false;
      $('analyzeBtn').disabled = !state.audioBuffer;
    }
  }

  function updateStats() {
    if (!state.rawNotes.length) return;
    $('statNotes').textContent = String(state.rawNotes.length);
    $('statDuration').textContent = formatTime(scoreDuration());
    var midis = state.rawNotes.map(function (n) { return n.midi; });
    var lo = Math.min.apply(null, midis);
    var hi = Math.max.apply(null, midis);
    $('statRange').textContent = Theory.midiToName(lo, false) + ' – ' + Theory.midiToName(hi, false);
    if (state.detectedKey) {
      $('statKey').textContent = state.detectedKey.label;
      $('statKey').title = '置信度 ' + Math.round(state.detectedKey.confidence * 100) + '%';
    }
    $('visualHint').textContent = '彩色条为识别出的每个音符';
  }

  /* ---------- 转调与乐谱 ---------- */
  function rebuildScore() {
    if (!state.rawNotes.length || !state.detectedKey) return;
    var s = getSettings();
    var sourceValue = $('sourceKey').value;
    var sourceKey, sourceLabel;
    if (sourceValue === 'auto') {
      sourceKey = Theory.getKey(state.detectedKey.majorKeyName);
      sourceLabel = state.detectedKey.detail;
    } else {
      sourceKey = Theory.getKey(sourceValue);
      sourceLabel = '手动指定 ' + sourceKey.label + ' 大调';
    }

    var targetKey = Theory.getKey($('targetKey').value);
    var shift = Theory.transposeShift(sourceKey.pc, targetKey.pc);
    var instrument = parseInt($('instrument').value, 10) || 0;
    var writtenKey = Theory.keyForPc(targetKey.pc + instrument, instrument >= 0);
    var midiOffset = shift + instrument;

    var converted = state.rawNotes.map(function (n) {
      return {
        midi: clamp(Math.round(n.midi + midiOffset), 0, 127),
        start: n.start,
        end: n.end
      };
    });

    var quantized = Pitch.quantize(converted, { bpm: s.bpm, grid: s.grid });
    if (!quantized.length) return;

    var score = Notation.buildScore(quantized, {
      beatsPerMeasure: s.beatsPerMeasure,
      key: writtenKey,
      timeSig: s.timeSig
    });
    var middle = Theory.pickMiddleTonic(quantized, writtenKey);
    var staff = Notation.renderStaff(score, { key: writtenKey, width: 960 });
    var jianpu = Notation.renderJianpu(score, { key: writtenKey, middleStep: middle.step, width: 960 });

    $('staffView').innerHTML = staff.svg;
    $('jianpuView').innerHTML = jianpu.svg;
    renderTable(quantized, writtenKey, middle.step, midiOffset);

    state.current = {
      score: score, writtenKey: writtenKey, middle: middle,
      staff: staff, jianpu: jianpu, quantized: quantized,
      shift: shift, sourceKey: sourceKey, targetKey: targetKey,
      instrument: instrument, sourceLabel: sourceLabel
    };

    $('exportSvg').disabled = false;
    $('exportPng').disabled = false;
    $('printBtn').disabled = false;
    $('playBtn').disabled = false;
    $('saveScoreBtn').disabled = false;
    $('saveScoreBtn2').disabled = false;
    updateScoreMeta();
    updateTransposeReadout();
    scheduleAutoSave();
  }

  function updateScoreMeta() {
    var c = state.current;
    if (!c) return;
    var accText = c.writtenKey.acc === 0 ? '无升降号' : (Math.abs(c.writtenKey.acc) + (c.writtenKey.acc > 0 ? ' 个升号' : ' 个降号'));
    var bits = [
      '<b>1 = ' + c.writtenKey.label + '</b>',
      '<span class="dot">·</span> ' + c.score.timeSig[0] + '/' + c.score.timeSig[1] + ' 拍',
      '<span class="dot">·</span> ' + c.score.totalMeasures + ' 小节',
      '<span class="dot">·</span> ' + c.quantized.length + ' 个音符',
      '<span class="dot">·</span> 调号 ' + c.writtenKey.label + '（' + accText + '）',
      '<span class="dot">·</span> ' + c.sourceLabel
    ];
    if (c.instrument !== 0) {
      bits.push('<span class="dot">·</span> <b>' + INSTRUMENT_LABEL[String(c.instrument)] + '</b> 记谱');
    }
    $('scoreMeta').innerHTML = bits.join(' ');
  }

  function updateTransposeReadout() {
    var el = $('transposeReadout');
    if (!state.rawNotes.length || !state.detectedKey) {
      el.textContent = '上传音频后显示调性转换信息';
      return;
    }
    var sourceValue = $('sourceKey').value;
    var sourceKey = sourceValue === 'auto' ? Theory.getKey(state.detectedKey.majorKeyName) : Theory.getKey(sourceValue);
    var targetKey = Theory.getKey($('targetKey').value);
    var shift = Theory.transposeShift(sourceKey.pc, targetKey.pc);
    var instrument = parseInt($('instrument').value, 10) || 0;
    var writtenKey = Theory.keyForPc(targetKey.pc + instrument, instrument >= 0);
    var shiftText = shift === 0 ? '不移调' : (shift > 0 ? '+' + shift : String(shift)) + ' 半音';
    var html = '原调 <b>' + sourceKey.label + ' 大调</b> → 目标 <b>' + targetKey.label + ' 大调</b> · ' + shiftText +
      '<br>简谱 <b>1 = ' + writtenKey.label + '</b> · 五线谱调号 <b>' + writtenKey.label + '</b>';
    if (instrument !== 0) {
      html += '<br><b>' + INSTRUMENT_LABEL[String(instrument)] + '</b> 记谱：实际音高再移 ' + (instrument > 0 ? '+' : '') + instrument + ' 半音';
    }
    el.innerHTML = html;
  }

  /* ---------- 音符表 ---------- */
  function renderTable(quantized, key, middleStep, midiOffset) {
    var rows = [];
    quantized.forEach(function (n, i) {
      var concertMidi = clamp(n.midi - (midiOffset || 0), 0, 127);
      var jp = Theory.jianpuInfo(n.midi, key, middleStep);
      var written = Theory.midiToName(n.midi, key.acc >= 0);
      var jpText = (jp.accidental ? jp.accidental : '') + jp.degree;
      if (jp.octave > 0) jpText += ' ˄' + (jp.octave > 1 ? jp.octave : '');
      else if (jp.octave < 0) jpText += ' ˅' + (-jp.octave > 1 ? (-jp.octave) : '');
      rows.push(
        '<tr>' +
        '<td>' + (i + 1) + '</td>' +
        '<td>' + (n.start * 60 / getSettings().bpm).toFixed(2) + '</td>' +
        '<td>' + n.dur.toFixed(2) + '</td>' +
        '<td class="pitch">' + Theory.midiToName(concertMidi, key.acc >= 0) + '</td>' +
        '<td>' + written + '</td>' +
        '<td class="jianpu">' + jpText + '</td>' +
        '<td>' + n.midi + '</td>' +
        '</tr>'
      );
    });
    $('tableView').innerHTML =
      '<div class="note-table-wrap"><table class="note-table">' +
      '<thead><tr><th>#</th><th>起始（秒）</th><th>时值（拍）</th><th>实际音高</th><th>谱面音高</th><th>简谱</th><th>MIDI（谱面）</th></tr></thead>' +
      '<tbody>' + rows.join('') + '</tbody></table></div>';
  }

  /* ---------- 波形与播放 ---------- */
  function drawWaveform(progress) {
    var canvas = $('waveCanvas');
    if (!canvas) return;
    var dpr = window.devicePixelRatio || 1;
    var w = canvas.clientWidth || 900;
    var h = canvas.clientHeight || 220;
    var pw = Math.round(w * dpr), ph = Math.round(h * dpr);
    if (canvas.width !== pw || canvas.height !== ph) {
      canvas.width = pw;
      canvas.height = ph;
    }
    var ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    var bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, '#fdf8ee');
    bg.addColorStop(1, '#f7eedf');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = 'rgba(93,72,45,.08)';
    ctx.lineWidth = 1;
    for (var g = 1; g <= 3; g++) {
      var gy = (h / 4) * g;
      ctx.beginPath();
      ctx.moveTo(0, gy);
      ctx.lineTo(w, gy);
      ctx.stroke();
    }

    var padL = 16, padR = 16, top = 20, bottom = h - 22;
    var plotW = w - padL - padR;
    if (plotW <= 10) return;
    var mid = (top + bottom) / 2;
    var amp = (bottom - top) / 2;

    if (state.peaks) {
      ctx.fillStyle = 'rgba(58,50,41,.16)';
      for (var x = 0; x < plotW; x++) {
        var idx = Math.floor((x / plotW) * state.peaks.length);
        var p = state.peaks[Math.min(state.peaks.length - 1, idx)];
        var y1 = mid + p[0] * amp;
        var y2 = mid + p[1] * amp;
        ctx.fillRect(padL + x, y1, 1, Math.max(1, y2 - y1));
      }
    }

    if (state.rawNotes.length) {
      var midis = state.rawNotes.map(function (n) { return n.midi; });
      var lo = Math.min.apply(null, midis) - 3;
      var hi = Math.max.apply(null, midis) + 3;
      if (hi - lo < 12) { var c = (lo + hi) / 2; lo = c - 6; hi = c + 6; }
      var dur = scoreDuration() || 1;
      state.rawNotes.forEach(function (n) {
        var x1 = padL + (n.start / dur) * plotW;
        var x2 = Math.max(x1 + 2, padL + (n.end / dur) * plotW);
        var y = bottom - ((n.midi - lo) / (hi - lo)) * (bottom - top);
        var pc = ((Math.round(n.midi) % 12) + 12) % 12;
        var hue = 28 + pc * 11;
        ctx.fillStyle = 'hsla(' + hue + ',42%,42%,.82)';
        roundRect(ctx, x1, y - 3.2, x2 - x1, 6.4, 3);
        ctx.fill();
      });
    }

    var pr = clamp(progress || 0, 0, 1);
    if (pr > 0) {
      var px = padL + pr * plotW;
      ctx.strokeStyle = 'rgba(140,74,66,.75)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(px, top - 6);
      ctx.lineTo(px, bottom + 6);
      ctx.stroke();
      ctx.fillStyle = 'rgba(140,74,66,.85)';
      ctx.beginPath();
      ctx.arc(px, top - 6, 3, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function roundRect(ctx, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function togglePlay() {
    if (state.playing) {
      stopPlayback();
      return;
    }
    if (!state.rawNotes.length) return;
    var ctx = ensureCtx();
    ctx.resume();
    var now = ctx.currentTime + 0.1;
    var total = Math.max.apply(null, state.rawNotes.map(function (n) { return n.end; }));
    playStartAt = now;
    playTotal = total;
    state.playing = true;
    $('playBtn').innerHTML = '<span id="playIcon">■</span> 停止';
    activeNodes = [];

    state.rawNotes.forEach(function (n) {
      var t0 = now + n.start;
      var t1 = now + n.end;
      var freq = Theory.midiToFrequency(n.midi);
      var osc = ctx.createOscillator();
      var sub = ctx.createOscillator();
      var gain = ctx.createGain();
      var filter = ctx.createBiquadFilter();
      var subGain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.value = freq;
      sub.type = 'sine';
      sub.frequency.value = freq / 2;
      subGain.gain.value = 0.18;
      filter.type = 'lowpass';
      filter.frequency.value = 3200;
      var peak = clamp(0.22 - (n.midi - 60) * 0.0012, 0.1, 0.24);
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.exponentialRampToValueAtTime(peak, t0 + Math.min(0.035, Math.max(0.012, (n.end - n.start) * 0.3)));
      gain.gain.setValueAtTime(peak, Math.max(t0 + 0.04, t1 - 0.05));
      gain.gain.exponentialRampToValueAtTime(0.0001, Math.max(t0 + 0.05, t1));
      osc.connect(filter);
      sub.connect(subGain);
      subGain.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t0); sub.start(t0);
      osc.stop(t1 + 0.05); sub.stop(t1 + 0.05);
      activeNodes.push(osc, sub);
      osc.onended = function () { try { filter.disconnect(); gain.disconnect(); } catch (e) {} };
    });

    var startCtxTime = ctx.currentTime;
    function tick() {
      if (!state.playing) return;
      var elapsed = ctx.currentTime - playStartAt;
      var progress = clamp(elapsed / playTotal, 0, 1);
      state.playProgress = progress;
      drawWaveform(progress);
      $('playProgress').style.width = (progress * 100) + '%';
      var current = Math.min(playTotal, Math.max(0, elapsed));
      $('playTime').textContent = formatTime(current) + ' / ' + formatTime(scoreDuration());
      if (progress >= 1) {
        stopPlayback();
        return;
      }
      playTimer = requestAnimationFrame(tick);
    }
    tick();
  }

  function stopPlayback() {
    if (!state.playing) {
      state.playProgress = 0;
      return;
    }
    state.playing = false;
    cancelAnimationFrame(playTimer);
    activeNodes.forEach(function (node) { try { node.stop(); } catch (e) {} });
    activeNodes = [];
    state.playProgress = 0;
    $('playBtn').innerHTML = '<span id="playIcon">▶</span> 试听旋律';
    $('playProgress').style.width = '0%';
    $('playTime').textContent = '0:00 / ' + formatTime(scoreDuration());
    drawWaveform(0);
  }

  /* ---------- 示例音频 ---------- */
  function buildDemoBuffer() {
    var ctx = ensureCtx();
    var sr = 44100;
    var bpm = 100;
    var beat = 60 / bpm;
    var melody = [
      [60, 1], [60, 1], [67, 1], [67, 1], [69, 1], [69, 1], [67, 2],
      [65, 1], [65, 1], [64, 1], [64, 1], [62, 1], [62, 1], [60, 2],
      [67, 1], [67, 1], [65, 1], [65, 1], [64, 1], [64, 1], [62, 2],
      [67, 1], [67, 1], [65, 1], [65, 1], [64, 1], [64, 1], [62, 2],
      [60, 1], [60, 1], [67, 1], [67, 1], [69, 1], [69, 1], [67, 2],
      [65, 1], [65, 1], [64, 1], [64, 1], [62, 1], [62, 1], [60, 2]
    ];
    var totalBeats = melody.reduce(function (a, n) { return a + n[1]; }, 0);
    var duration = totalBeats * beat;
    var buffer = ctx.createBuffer(1, Math.ceil(duration * sr) + 256, sr);
    var data = buffer.getChannelData(0);
    var t = 0;
    melody.forEach(function (item) {
      var freq = Theory.midiToFrequency(item[0]);
      var noteDur = item[1] * beat * 0.92;
      var start = Math.floor(t * sr);
      var len = Math.floor(noteDur * sr);
      var attack = Math.floor(0.012 * sr);
      var release = Math.floor(0.06 * sr);
      for (var i = 0; i < len; i++) {
        var env = 1;
        if (i < attack) env = i / attack;
        else if (i > len - release) env = (len - i) / release;
        var time = i / sr;
        var sample = Math.sin(2 * Math.PI * freq * time) +
          0.32 * Math.sin(4 * Math.PI * freq * time) +
          0.08 * Math.sin(6 * Math.PI * freq * time);
        data[start + i] += sample * env * 0.22;
      }
      t += item[1] * beat;
    });
    return buffer;
  }

  function loadDemo() {
    try {
      var buffer = buildDemoBuffer();
      setAudio(buffer, '示例旋律 · 小星星', 'C 大调 · 100 BPM · 单音旋律 · ' + formatTime(buffer.duration));
      $('sourceKey').value = 'auto';
      $('targetKey').value = 'C';
      $('instrument').value = '0';
      toast('示例已载入，点击「开始识别」试试');
    } catch (err) {
      console.error(err);
      toast('示例生成失败');
    }
  }

  /* ---------- 麦克风 ---------- */
  async function toggleRecord() {
    if (state.record) {
      stopRecording();
      return;
    }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      toast('当前环境无法使用麦克风，请用「启动.bat」通过 localhost 打开');
      return;
    }
    if (state.isNative) {
      var native = nativePlugin();
      if (native && native.requestMicPermission) {
        try {
          var perm = await native.requestMicPermission();
          if (!perm || perm.granted !== true) {
            toast('需要麦克风权限才能录音，请在系统设置中允许');
            return;
          }
        } catch (err) {
          toast('无法获取麦克风权限');
          return;
        }
      }
    }
    try {
      var ctx = ensureCtx();
      var stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      var source = ctx.createMediaStreamSource(stream);
      var processor = ctx.createScriptProcessor(4096, 1, 1);
      var chunks = [];
      processor.onaudioprocess = function (e) {
        chunks.push(new Float32Array(e.inputBuffer.getChannelData(0)));
      };
      var mute = ctx.createGain();
      mute.gain.value = 0;
      source.connect(processor);
      processor.connect(mute);
      mute.connect(ctx.destination);

      state.record = {
        stream: stream, source: source, processor: processor, chunks: chunks,
        mute: mute, startedAt: Date.now(), timer: null
      };
      var btn = $('recordBtn');
      btn.classList.add('recording');
      $('recordLabel').textContent = '录制中 0:00';
      state.record.timer = setInterval(function () {
        var sec = Math.floor((Date.now() - state.record.startedAt) / 1000);
        $('recordLabel').textContent = '录制中 ' + formatTime(sec);
        if (sec >= 120) stopRecording();
      }, 500);
      toast('开始录音，再次点击结束');
    } catch (err) {
      console.error(err);
      if (!window.isSecureContext) {
        toast('麦克风需要 https 或 localhost，请双击「启动.bat」后使用');
      } else {
        toast('无法访问麦克风，请检查系统权限');
      }
    }
  }

  function stopRecording() {
    var rec = state.record;
    if (!rec) return;
    clearInterval(rec.timer);
    try { rec.processor.disconnect(); } catch (e) {}
    try { rec.source.disconnect(); } catch (e) {}
    try { rec.mute.disconnect(); } catch (e) {}
    rec.stream.getTracks().forEach(function (t) { t.stop(); });
    state.record = null;
    $('recordBtn').classList.remove('recording');
    $('recordLabel').textContent = '麦克风录制';

    var total = rec.chunks.reduce(function (a, c) { return a + c.length; }, 0);
    if (!total) {
      toast('没有录到声音');
      return;
    }
    var buffer = ensureCtx().createBuffer(1, total, ensureCtx().sampleRate);
    var data = buffer.getChannelData(0);
    var offset = 0;
    rec.chunks.forEach(function (c) { data.set(c, offset); offset += c.length; });
    setAudio(buffer, '麦克风录音', '时长 ' + formatTime(buffer.duration) + ' · ' + buffer.sampleRate + ' Hz');
    toast('录音完成，可以开始识别');
  }

  /* ---------- 导出 ---------- */
  function currentSvgInfo() {
    if (!state.current) return null;
    var view = document.querySelector('.tab.active').dataset.view;
    if (view === 'jianpu') return state.current.jianpu;
    return state.current.staff;
  }

  function downloadBlob(blob, filename) {
    var a = document.createElement('a');
    var url = URL.createObjectURL(blob);
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  function fileStem() {
    var c = state.current;
    var keyName = c ? c.writtenKey.label.replace('♯', 'sharp').replace('♭', 'flat') : '';
    return '聆音谱坊_' + (document.querySelector('.tab.active').dataset.view === 'jianpu' ? '简谱_' : '五线谱_') + keyName + '调';
  }

  function exportSvg() {
    var info = currentSvgInfo();
    if (!info) return;
    downloadBlob(new Blob([info.svg], { type: 'image/svg+xml;charset=utf-8' }), fileStem() + '.svg');
    toast('SVG 已导出');
  }

  function exportPng() {
    var info = currentSvgInfo();
    if (!info) return;
    var blob = new Blob([info.svg], { type: 'image/svg+xml;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var img = new Image();
    img.onload = function () {
      var scale = 2;
      var canvas = document.createElement('canvas');
      canvas.width = info.width * scale;
      canvas.height = info.height * scale;
      var ctx = canvas.getContext('2d');
      ctx.fillStyle = '#fffdf8';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      canvas.toBlob(function (b) {
        if (b) {
          downloadBlob(b, fileStem() + '.png');
          toast('PNG 已导出');
        } else {
          toast('PNG 导出失败，可尝试下载 SVG');
        }
      }, 'image/png');
    };
    img.onerror = function () {
      URL.revokeObjectURL(url);
      toast('PNG 导出失败，请改用 SVG 或截图');
    };
    img.src = url;
  }

  /* ---------- 乐谱库 ---------- */
  function defaultScoreTitle() {
    var name = state.audioName || '';
    name = name.replace(/\.[a-z0-9]{2,5}$/i, '');
    return name || '未命名乐谱';
  }

  function buildLibraryEntry() {
    var c = state.current;
    if (!c || !state.rawNotes.length) return null;
    var now = Date.now();
    var id = state.savedId || uid();
    var title = state.savedTitle || defaultScoreTitle();
    return {
      schema: 1,
      appVersion: (window.APP_CONFIG && APP_CONFIG.version) || '1.1.0',
      id: id,
      title: title,
      createdAt: state.savedCreatedAt || now,
      updatedAt: now,
      audioName: state.audioName,
      audioInfo: state.audioInfo,
      rawNotes: state.rawNotes.map(function (n) {
        return { midi: n.midi, start: n.start, end: n.end };
      }),
      detectedKey: state.detectedKey,
      settings: {
        sourceKey: $('sourceKey').value,
        targetKey: $('targetKey').value,
        instrument: $('instrument').value,
        timeSig: $('timeSig').value,
        bpm: +$('bpm').value,
        quant: $('quant').value,
        sensitivity: +$('sensitivity').value,
        minDur: +$('minDur').value,
        range: $('range').value
      },
      meta: {
        keyLabel: '1 = ' + c.writtenKey.label,
        targetLabel: c.targetKey.label + ' 大调',
        detected: state.detectedKey ? state.detectedKey.label : '',
        noteCount: c.quantized.length,
        measures: c.score.totalMeasures
      },
      staffSvg: c.staff.svg,
      jianpuSvg: c.jianpu.svg
    };
  }

  async function persistScore(manual) {
    if (!window.ScoreLibrary) return;
    var entry = buildLibraryEntry();
    if (!entry) {
      if (manual) toast('还没有可以保存的乐谱');
      return;
    }
    if (!state.savedId) {
      state.savedId = entry.id;
      state.savedCreatedAt = entry.createdAt;
      state.savedTitle = entry.title;
    }
    try {
      await ScoreLibrary.save(entry);
      await refreshLibrary();
      if (manual) toast('已保存到乐谱库');
    } catch (err) {
      console.error(err);
      toast('保存失败：' + (err.message || '未知错误'));
    }
  }

  function scheduleAutoSave() {
    clearTimeout(state.autoSaveTimer);
    state.autoSaveTimer = setTimeout(function () {
      persistScore(false);
    }, 1200);
  }

  async function refreshLibrary() {
    if (!window.ScoreLibrary) return;
    try {
      var items = await ScoreLibrary.list();
      state.libraryItems = items;
      $('libraryCount').textContent = String(items.length);
      var list = $('libraryList');
      if (!items.length) {
        list.innerHTML = '<div class="library-empty"><div class="empty-clef">𝄞</div>' +
          '<p>还没有保存的乐谱<br>完成一次识别后会自动保存到这里</p></div>';
        return;
      }
      list.innerHTML = items.map(function (item) {
        var meta = item.meta || {};
        var bits = [];
        if (meta.keyLabel) bits.push('<span>' + escapeHtml(meta.keyLabel) + '</span>');
        if (meta.targetLabel) bits.push('<span>目标 ' + escapeHtml(meta.targetLabel) + '</span>');
        if (meta.noteCount != null) bits.push('<span>' + escapeHtml(meta.noteCount) + ' 个音符</span>');
        if (meta.measures) bits.push('<span>' + escapeHtml(meta.measures) + ' 小节</span>');
        return '<article class="library-card" data-id="' + escapeHtml(item.id) + '">' +
          '<div class="library-card-top"><h4 title="' + escapeHtml(item.title) + '">' + escapeHtml(item.title) + '</h4>' +
          '<time>' + escapeHtml(formatDate(item.updatedAt || item.createdAt)) + '</time></div>' +
          '<div class="library-card-meta">' + bits.join('') + '</div>' +
          '<div class="library-card-actions">' +
          '<button class="btn ghost small" data-act="open">打开</button>' +
          '<button class="btn ghost small" data-act="delete">删除</button>' +
          '</div></article>';
      }).join('');
    } catch (err) {
      console.error(err);
      $('libraryList').innerHTML = '<div class="library-empty"><p>读取乐谱库失败：' + escapeHtml(err.message || '') + '</p></div>';
    }
  }

  function openLibraryDrawer() {
    if (!window.ScoreLibrary) return;
    clearTimeout(state.drawerTimer);
    refreshLibrary();
    var backdrop = $('libraryBackdrop');
    var drawer = $('libraryDrawer');
    backdrop.hidden = false;
    drawer.hidden = false;
    document.body.classList.add('no-scroll');
    requestAnimationFrame(function () {
      requestAnimationFrame(function () {
        backdrop.classList.add('open');
        drawer.classList.add('open');
      });
    });
  }

  function closeLibraryDrawer() {
    var backdrop = $('libraryBackdrop');
    var drawer = $('libraryDrawer');
    backdrop.classList.remove('open');
    drawer.classList.remove('open');
    document.body.classList.remove('no-scroll');
    clearTimeout(state.drawerTimer);
    state.drawerTimer = setTimeout(function () {
      backdrop.hidden = true;
      drawer.hidden = true;
    }, 300);
  }

  async function openSavedScore(id) {
    try {
      var entry = await ScoreLibrary.load(id);
      applySavedEntry(entry);
      closeLibraryDrawer();
    } catch (err) {
      console.error(err);
      toast('打开乐谱失败：' + (err.message || ''));
    }
  }

  function applySavedEntry(entry) {
    if (!entry || !Array.isArray(entry.rawNotes) || !entry.rawNotes.length) {
      toast('这份乐谱没有可用的音符数据');
      return;
    }
    stopPlayback();
    var notes = entry.rawNotes.filter(function (n) {
      return isFinite(n.midi) && isFinite(n.start) && isFinite(n.end);
    });
    if (!notes.length) {
      toast('这份乐谱的音符数据已损坏');
      return;
    }
    state.audioBuffer = null;
    state.mono = null;
    state.peaks = null;
    state.rawNotes = notes;
    state.detectedKey = entry.detectedKey || Theory.estimateKey(notes);
    state.audioName = entry.audioName || entry.title || '乐谱库';
    state.audioInfo = entry.audioInfo || '来自乐谱库';
    state.current = null;
    state.savedId = entry.id;
    state.savedTitle = entry.title || '未命名乐谱';
    state.savedCreatedAt = entry.createdAt || Date.now();
    state.playProgress = 0;
    clearTimeout(state.autoSaveTimer);

    var st = entry.settings || {};
    if (st.sourceKey) $('sourceKey').value = st.sourceKey;
    if (st.targetKey) $('targetKey').value = st.targetKey;
    if (st.instrument !== undefined) $('instrument').value = String(st.instrument);
    if (st.timeSig) $('timeSig').value = st.timeSig;
    if (st.bpm) $('bpm').value = st.bpm;
    if (st.quant !== undefined) $('quant').value = String(st.quant);
    if (st.sensitivity !== undefined) $('sensitivity').value = st.sensitivity;
    if (st.minDur) $('minDur').value = st.minDur;
    if (st.range) $('range').value = st.range;
    syncSettingLabels();

    $('audioFileInfo').hidden = false;
    $('fileName').textContent = state.savedTitle;
    $('fileInfo').textContent = '乐谱库 · ' + (entry.meta && entry.meta.detected ? entry.meta.detected : '已保存') + ' · 可试听合成旋律';
    $('analyzeBtn').disabled = true;
    $('canvasEmpty').classList.add('hidden');
    $('visualHint').textContent = '来自乐谱库的旋律轮廓';
    $('playTime').textContent = '0:00 / ' + formatTime(scoreDuration());
    $('playProgress').style.width = '0%';
    updateStats();
    rebuildScore();
    drawWaveform(0);
    updateTransposeReadout();
    switchView('staff');
    toast('已打开乐谱：' + state.savedTitle);
    setTimeout(function () {
      $('scoreCard').scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 80);
  }

  async function deleteSavedScore(id) {
    var item = state.libraryItems.filter(function (x) { return x.id === id; })[0];
    var title = item ? item.title : '这份乐谱';
    if (!window.confirm('确定删除「' + title + '」吗？删除后不可恢复。')) return;
    try {
      await ScoreLibrary.remove(id);
      if (state.savedId === id) {
        state.savedId = null;
        state.savedTitle = '';
        state.savedCreatedAt = null;
        clearTimeout(state.autoSaveTimer);
      }
      await refreshLibrary();
      toast('已删除乐谱');
    } catch (err) {
      console.error(err);
      toast('删除失败：' + (err.message || ''));
    }
  }

  async function exportLibraryBackup() {
    if (!window.ScoreLibrary) return;
    try {
      var data = await ScoreLibrary.exportBackup();
      if (!data) return;
      downloadBlob(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }), '聆音谱坊-乐谱备份.json');
      toast('乐谱备份已导出');
    } catch (err) {
      toast('导出备份失败');
    }
  }

  function syncSettingLabels() {
    var sens = +$('sensitivity').value;
    $('sensVal').textContent = sens < 25 ? '低' : sens < 45 ? '中低' : sens < 65 ? '中' : sens < 82 ? '中高' : '高';
    $('minDurVal').textContent = $('minDur').value + ' ms';
    $('bpmVal').textContent = $('bpm').value;
  }

  /* ---------- 版本与更新 ---------- */
  function setVersionLabels(version) {
    var text = 'v' + String(version || (window.APP_CONFIG && APP_CONFIG.version) || '1.1.0').replace(/^v/i, '');
    $('versionLabel').textContent = text;
    $('footerVersion').textContent = text + ' · ' + (state.isDesktop ? '桌面版' : state.isNative ? '安卓版' : '网页版');
  }

  function nativePlugin() {
    if (!state.isNative || !window.Capacitor || !window.Capacitor.Plugins) return null;
    try { return window.Capacitor.Plugins.LingyinNative || null; } catch (e) { return null; }
  }

  async function initNative() {
    if (!state.isNative) return;
    var plugin = nativePlugin();
    if (!plugin) return;
    try {
      var info = await plugin.getInfo();
      state.nativeInfo = info;
      if (info && info.version) setVersionLabels(info.version);
    } catch (err) {
      console.warn('读取原生版本信息失败', err);
    }
  }

  async function initAppInfo() {
    setVersionLabels((window.APP_CONFIG && APP_CONFIG.version) || '1.1.0');
    if (state.isDesktop && window.desktop.appInfo) {
      try {
        var info = await window.desktop.appInfo();
        state.libraryInfo = info;
        if (info.version) setVersionLabels(info.version);
      } catch (e) {}
    }
  }

  function openUpdateModal(info, isWeb, isMobile) {
    state.updateInfo = info || {};
    state.updateIsWeb = !!isWeb;
    state.updateIsMobile = !!isMobile;
    state.updateBusy = false;
    var version = String(state.updateInfo.version || '').replace(/^v/i, '');
    $('updateTitle').textContent = isWeb ? '网页端有新版本' : isMobile ? '安卓客户端有新版本' : '发现新版本';
    $('updateSub').textContent = isWeb
      ? '刷新页面即可使用最新版本'
      : isMobile
        ? '安装包将在软件内下载，完成后打开系统安装界面'
        : '安装包将在软件内下载并自动安装';
    $('updateVersion').textContent = 'v' + version;
    $('updateChannel').textContent = isWeb ? '网页版' : isMobile ? '安卓版' : '正式版';
    var notes = state.updateInfo.notes || state.updateInfo.releaseNotes || '本次更新包含功能优化与问题修复。';
    if (Array.isArray(notes)) {
      notes = notes.map(function (n) {
        return (n.version ? 'v' + n.version + '\n' : '') + (n.note || n.releaseNotes || '');
      }).join('\n\n');
    }
    $('updateNotes').textContent = String(notes);
    var size = state.updateInfo.size;
    if (!size && state.updateInfo.files && state.updateInfo.files.length) size = state.updateInfo.files[0].size;
    if (isWeb) {
      $('updateFoot').textContent = '网页端数据保存在浏览器中，刷新不会丢失。';
    } else if (isMobile) {
      $('updateFoot').textContent = '下载完成后由系统安装，应用内乐谱和设置会保留' + (size ? ' · 安装包 ' + formatBytes(size) : '');
    } else {
      $('updateFoot').textContent = '更新会保留「文档/聆音谱坊/乐谱」中的全部乐谱' + (size ? ' · 安装包 ' + formatBytes(size) : '');
    }
    $('updateNow').textContent = isWeb ? '立即刷新' : isMobile ? '下载并安装' : '立即更新';
    $('updateNow').disabled = false;
    $('updateLater').disabled = false;
    $('updateProgressWrap').hidden = true;
    $('updateBar').style.width = '0%';
    $('updateBackdrop').hidden = false;
    document.body.classList.add('no-scroll');
  }

  function closeUpdateModal() {
    $('updateBackdrop').hidden = true;
    document.body.classList.remove('no-scroll');
  }

  async function checkWebUpdate(manual) {
    try {
      var res = await fetch('version.json?ts=' + Date.now(), { cache: 'no-store' });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      var data = await res.json();
      if (compareVersion(data.version, (window.APP_CONFIG && APP_CONFIG.version) || '0') > 0) {
        openUpdateModal({
          version: data.version,
          notes: data.notes || '网页端已发布新版本。',
          size: data.size
        }, true);
      } else if (manual) {
        toast('已是最新版本 v' + ((window.APP_CONFIG && APP_CONFIG.version) || ''));
      }
    } catch (err) {
      if (manual) toast('暂时无法检查更新，请稍后再试');
    }
  }

  async function checkMobileUpdate(manual) {
    try {
      var base = (window.APP_CONFIG && APP_CONFIG.mobileUpdateUrl) || 'https://lingyin-score-studio.pages.dev/version.json';
      var res = await fetch(base + (base.indexOf('?') >= 0 ? '&' : '?') + 'ts=' + Date.now(), { cache: 'no-store' });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      var data = await res.json();
      var android = data.android || {};
      var latest = android.version || data.version;
      var current = (state.nativeInfo && state.nativeInfo.version) || (window.APP_CONFIG && APP_CONFIG.version) || '0';
      if (compareVersion(latest, current) > 0) {
        openUpdateModal({
          version: latest,
          notes: android.notes || data.notes || '安卓客户端已发布新版本。',
          size: android.size,
          apkUrl: android.apkUrl || (window.APP_CONFIG && APP_CONFIG.androidDownload)
        }, false, true);
      } else if (manual) {
        toast('已是最新版本 v' + current);
      }
    } catch (err) {
      if (manual) toast('暂时无法检查更新，请检查网络后重试');
    }
  }

  function checkForUpdates() {
    if (state.updateBusy) return;
    state.updateManual = true;
    if (state.isNative) {
      toast('正在检查更新…');
      checkMobileUpdate(true);
      return;
    }
    if (state.isDesktop && window.desktop && window.desktop.checkForUpdates) {
      toast('正在检查更新…');
      window.desktop.checkForUpdates(true).catch(function () {});
    } else {
      checkWebUpdate(true);
    }
  }

  function startUpdate() {
    if (state.updateIsWeb) {
      location.reload();
      return;
    }
    if (state.updateIsMobile) {
      startMobileUpdate();
      return;
    }
    if (state.updateDemo) {
      simulateUpdateProgress();
      return;
    }
    if (state.isDesktop && window.desktop && window.desktop.downloadUpdate) {
      state.updateBusy = true;
      $('updateNow').disabled = true;
      $('updateLater').disabled = true;
      $('updateProgressWrap').hidden = false;
      $('updateProgressText').textContent = '正在连接更新服务器…';
      window.desktop.downloadUpdate().catch(function (err) {
        state.updateBusy = false;
        $('updateNow').disabled = false;
        $('updateLater').disabled = false;
        $('updateProgressText').textContent = '下载失败：' + (err && err.message ? err.message : '请稍后重试');
      });
    } else {
      toast('网页端请刷新页面使用新版本');
    }
  }

  async function startMobileUpdate() {
    var plugin = nativePlugin();
    if (!plugin) {
      toast('当前环境不支持应用内安装，请从网页下载 APK');
      return;
    }
    var url = state.updateInfo.apkUrl || (window.APP_CONFIG && APP_CONFIG.androidDownload);
    if (!url) {
      toast('缺少安装包下载地址');
      return;
    }
    state.updateBusy = true;
    $('updateNow').disabled = true;
    $('updateLater').disabled = true;
    $('updateProgressWrap').hidden = false;
    $('updateBar').style.width = '0%';
    $('updateProgressText').textContent = '正在准备下载安装包…';
    var handle = null;
    try {
      if (plugin.addListener) {
        handle = await plugin.addListener('downloadProgress', function (p) {
          var percent = clamp(Math.round(p.percent || 0), 0, 100);
          $('updateBar').style.width = percent + '%';
          $('updateProgressText').textContent = '正在下载安装包… ' + percent + '%' +
            (p.total ? ' · ' + formatBytes(p.transferred) + ' / ' + formatBytes(p.total) : '');
        });
      }
      var result = await plugin.downloadAndInstall({ url: url });
      if (result && result.needsPermission) {
        $('updateProgressText').textContent = '请在系统设置中允许本应用安装应用，然后再次点击「下载并安装」。';
        state.updateBusy = false;
        $('updateNow').disabled = false;
        $('updateLater').disabled = false;
      } else {
        $('updateBar').style.width = '100%';
        $('updateProgressText').textContent = '安装包已下载，正在打开系统安装界面…';
      }
    } catch (err) {
      state.updateBusy = false;
      $('updateNow').disabled = false;
      $('updateLater').disabled = false;
      $('updateProgressText').textContent = '下载失败：' + (err && err.message ? err.message : '请检查网络');
    } finally {
      if (handle && handle.remove) {
        try { handle.remove(); } catch (e) {}
      }
    }
  }

  function handleUpdateStatus(data) {
    if (!data) return;
    if (data.state === 'checking') {
      if (state.updateManual) toast('正在检查更新…');
      return;
    }
    if (data.state === 'available') {
      var info = data.info || {};
      openUpdateModal({
        version: info.version,
        releaseNotes: info.releaseNotes,
        releaseDate: info.releaseDate,
        files: info.files
      }, false);
      return;
    }
    if (data.state === 'none') {
      if (state.updateManual) toast('已是最新版本');
      return;
    }
    if (data.state === 'dev') {
      if (state.updateManual) toast('开发模式不检查更新，安装版可用');
      return;
    }
    if (data.state === 'error') {
      if (state.updateManual || !$('updateBackdrop').hidden) {
        toast('更新检查失败：' + (data.message || '请检查网络'));
      }
      return;
    }
    if (data.state === 'progress') {
      var percent = clamp(Math.round(data.percent || 0), 0, 100);
      $('updateProgressWrap').hidden = false;
      $('updateBar').style.width = percent + '%';
      $('updateProgressText').textContent = '正在下载安装包… ' + percent + '%' +
        (data.transferred && data.total ? ' · ' + formatBytes(data.transferred) + ' / ' + formatBytes(data.total) : '');
      return;
    }
    if (data.state === 'downloaded') {
      $('updateProgressWrap').hidden = false;
      $('updateBar').style.width = '100%';
      $('updateProgressText').textContent = '下载完成，正在安装新版本…';
      $('updateNow').disabled = true;
      $('updateLater').disabled = true;
      if (state.updateBusy) {
        setTimeout(function () {
          if (state.isDesktop && window.desktop && window.desktop.installUpdate) {
            window.desktop.installUpdate();
          }
        }, 1200);
      }
    }
  }

  function simulateUpdateProgress() {
    state.updateBusy = true;
    $('updateNow').disabled = true;
    $('updateLater').disabled = true;
    $('updateProgressWrap').hidden = false;
    var p = 0;
    var timer = setInterval(function () {
      p = Math.min(100, p + 7);
      $('updateBar').style.width = p + '%';
      $('updateProgressText').textContent = '正在下载安装包… ' + p + '%';
      if (p >= 100) {
        clearInterval(timer);
        $('updateProgressText').textContent = '下载完成，正在安装新版本…（演示）';
      }
    }, 120);
  }

  function maybeDemoUpdate() {
    if (new URLSearchParams(location.search).get('updateDemo') !== '1') return;
    setTimeout(function () {
      state.updateDemo = true;
      openUpdateModal({
        version: '1.2.0',
        notes: '演示更新窗口：\n· 新增乐谱库与自动保存\n· 支持软件内下载并安装更新\n· 优化移动端布局\n\n实际安装版会从 GitHub Releases 获取更新。'
      }, false);
    }, 1200);
  }

  /* ---------- 安装到桌面（PWA） ---------- */
  function initPWA() {
    if (state.isDesktop || state.isNative) {
      $('installAppBtn').hidden = true;
    } else {
      if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
        navigator.serviceWorker.register('sw.js').catch(function (err) {
          console.warn('Service worker registration failed', err);
        });
      }
      window.addEventListener('beforeinstallprompt', function (e) {
        e.preventDefault();
        state.installPrompt = e;
        $('installAppBtn').hidden = false;
      });
      window.addEventListener('appinstalled', function () {
        state.installPrompt = null;
        $('installAppBtn').hidden = true;
        toast('聆音谱坊已安装到桌面');
      });
    }
  }

  async function promptInstall() {
    if (!state.installPrompt) {
      toast('请使用浏览器菜单中的「添加到主屏幕 / 安装应用」');
      return;
    }
    state.installPrompt.prompt();
    try { await state.installPrompt.userChoice; } catch (e) {}
    state.installPrompt = null;
    $('installAppBtn').hidden = true;
  }

  async function initLibrary() {
    if (!window.ScoreLibrary) return;
    try {
      var info = await ScoreLibrary.info();
      state.libraryInfo = info;
      if (info.scoresDir) {
        $('libraryPath').textContent = '文件夹：' + info.scoresDir;
      } else {
        $('libraryPath').textContent = '保存在当前浏览器，可导出备份';
      }
      $('openScoresFolder').hidden = !info.isDesktop;
      $('exportLibrary').hidden = !!info.isDesktop;
      await refreshLibrary();
    } catch (err) {
      console.error(err);
      $('libraryPath').textContent = '乐谱库初始化失败';
    }
  }

  function initUpdates() {
    if (state.isDesktop && window.desktop && window.desktop.onUpdateStatus) {
      window.desktop.onUpdateStatus(handleUpdateStatus);
    } else if (state.isNative) {
      setTimeout(function () { checkMobileUpdate(false); }, 4000);
    } else {
      setTimeout(function () { checkWebUpdate(false); }, 3200);
    }
    maybeDemoUpdate();
  }

  /* ---------- 标签切换 ---------- */
  function switchView(view) {
    document.querySelectorAll('.tab').forEach(function (t) {
      var on = t.dataset.view === view;
      t.classList.toggle('active', on);
      t.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    $('staffView').hidden = view !== 'staff';
    $('jianpuView').hidden = view !== 'jianpu';
    $('tableView').hidden = view !== 'table';
    var hasScore = !!state.current;
    $('exportSvg').disabled = !hasScore;
    $('exportPng').disabled = !hasScore;
  }

  /* ---------- 事件绑定 ---------- */
  function bind() {
    $('dropZone').addEventListener('click', function () { $('fileInput').click(); });
    $('dropZone').addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); $('fileInput').click(); }
    });
    $('fileInput').addEventListener('click', function (e) { e.stopPropagation(); });
    $('fileInput').addEventListener('change', function (e) {
      if (e.target.files && e.target.files[0]) handleFile(e.target.files[0]);
      e.target.value = '';
    });
    ['dragenter', 'dragover'].forEach(function (name) {
      $('dropZone').addEventListener(name, function (e) {
        e.preventDefault();
        e.stopPropagation();
        $('dropZone').classList.add('dragover');
      });
    });
    ['dragleave', 'drop'].forEach(function (name) {
      $('dropZone').addEventListener(name, function (e) {
        e.preventDefault();
        e.stopPropagation();
        $('dropZone').classList.remove('dragover');
      });
    });
    $('dropZone').addEventListener('drop', function (e) {
      var file = e.dataTransfer.files && e.dataTransfer.files[0];
      if (file) handleFile(file);
    });
    window.addEventListener('dragover', function (e) { e.preventDefault(); });
    window.addEventListener('drop', function (e) { e.preventDefault(); });

    $('clearFile').addEventListener('click', function () {
      stopPlayback();
      state.audioBuffer = null;
      state.mono = null;
      state.peaks = null;
      state.rawNotes = [];
      state.detectedKey = null;
      state.current = null;
      state.audioName = '';
      state.audioInfo = '';
      state.savedId = null;
      state.savedTitle = '';
      state.savedCreatedAt = null;
      state.playProgress = 0;
      clearTimeout(state.autoSaveTimer);
      $('audioFileInfo').hidden = true;
      $('fileInput').value = '';
      $('analyzeBtn').disabled = true;
      $('playBtn').disabled = true;
      $('playTime').textContent = '0:00 / 0:00';
      $('playProgress').style.width = '0%';
      $('statNotes').textContent = '—';
      $('statDuration').textContent = '—';
      $('statRange').textContent = '—';
      $('statKey').textContent = '—';
      $('visualHint').textContent = '上传音频或载入示例后显示';
      $('canvasEmpty').classList.remove('hidden');
      resetScoreView();
      drawWaveform(0);
      updateTransposeReadout();
    });

    $('demoBtn').addEventListener('click', loadDemo);
    $('recordBtn').addEventListener('click', toggleRecord);
    $('analyzeBtn').addEventListener('click', analyze);
    $('playBtn').addEventListener('click', togglePlay);

    $('sensitivity').addEventListener('input', function () {
      var v = +this.value;
      $('sensVal').textContent = v < 25 ? '低' : v < 45 ? '中低' : v < 65 ? '中' : v < 82 ? '中高' : '高';
    });
    $('minDur').addEventListener('input', function () {
      $('minDurVal').textContent = this.value + ' ms';
    });
    $('bpm').addEventListener('input', function () {
      $('bpmVal').textContent = this.value;
      if (state.current) rebuildScore();
    });
    $('quant').addEventListener('change', function () { if (state.current) rebuildScore(); });
    $('targetKey').addEventListener('change', function () { if (state.current) rebuildScore(); });
    $('sourceKey').addEventListener('change', function () { if (state.current) rebuildScore(); });
    $('instrument').addEventListener('change', function () { if (state.current) rebuildScore(); });
    $('timeSig').addEventListener('change', function () { if (state.current) rebuildScore(); });

    $('exportLibrary').addEventListener('click', exportLibraryBackup);
    $('saveScoreBtn').addEventListener('click', function () { persistScore(true); });
    $('saveScoreBtn2').addEventListener('click', function () { persistScore(true); });
    $('libraryBtn').addEventListener('click', openLibraryDrawer);
    $('closeLibrary').addEventListener('click', closeLibraryDrawer);
    $('libraryBackdrop').addEventListener('click', closeLibraryDrawer);
    $('refreshLibrary').addEventListener('click', refreshLibrary);
    $('openScoresFolder').addEventListener('click', function () {
      if (window.ScoreLibrary) ScoreLibrary.openFolder();
    });
    $('libraryList').addEventListener('click', function (e) {
      var btn = e.target.closest ? e.target.closest('[data-act]') : null;
      if (!btn) return;
      var card = btn.closest('.library-card');
      if (!card) return;
      var id = card.getAttribute('data-id');
      if (btn.getAttribute('data-act') === 'open') openSavedScore(id);
      else if (btn.getAttribute('data-act') === 'delete') deleteSavedScore(id);
    });
    $('versionBtn').addEventListener('click', checkForUpdates);
    $('updateNow').addEventListener('click', startUpdate);
    $('updateLater').addEventListener('click', closeUpdateModal);
    $('updateClose').addEventListener('click', closeUpdateModal);
    $('updateBackdrop').addEventListener('click', function (e) {
      if (e.target === $('updateBackdrop')) closeUpdateModal();
    });
    $('installAppBtn').addEventListener('click', promptInstall);
    document.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape') return;
      if (!$('updateBackdrop').hidden) closeUpdateModal();
      else if (!$('libraryDrawer').hidden) closeLibraryDrawer();
    });

    document.querySelectorAll('.tab').forEach(function (tab) {
      tab.addEventListener('click', function () { switchView(tab.dataset.view); });
    });
    $('exportSvg').addEventListener('click', exportSvg);
    $('exportPng').addEventListener('click', exportPng);
    $('printBtn').addEventListener('click', function () { window.print(); });

    window.addEventListener('resize', function () { drawWaveform(state.playProgress); });
    if (window.ResizeObserver) {
      new ResizeObserver(function () { drawWaveform(state.playProgress); }).observe($('waveCanvas'));
    }
  }

  function init() {
    bind();
    drawWaveform(0);
    updateTransposeReadout();
    setVersionLabels((window.APP_CONFIG && APP_CONFIG.version) || '1.1.0');
    initAppInfo();
    initNative();
    initLibrary();
    initUpdates();
    initPWA();
    try {
      var params = new URLSearchParams(location.search);
      if (params.get('demo') === '1') setTimeout(loadDemo, 350);
      if (params.get('open') === 'library') setTimeout(openLibraryDrawer, 650);
    } catch (e) {}
    if (state.isDesktop) {
      $('micHint').textContent = '桌面版可直接录制；也可以上传音频文件。';
    } else if (window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform()) {
      $('micHint').textContent = '移动端需要麦克风权限；也可以上传音频文件。';
    } else {
      $('micHint').textContent = window.isSecureContext
        ? '麦克风需要授权；也可以直接上传音频文件。'
        : '当前是文件方式打开，麦克风不可用；双击「启动.bat」后通过 localhost 打开即可录音。';
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
