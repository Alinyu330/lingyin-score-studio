/* 乐谱库：桌面端存到「文档/聆音谱坊/乐谱」，网页端存到浏览器本地 */
(function (global) {
  'use strict';

  var STORAGE_KEY = 'lingyin.scores.v1';
  var MAX_ENTRIES = 80;

  function bridge() {
    return global.desktop && global.desktop.saveScore ? global.desktop : null;
  }

  function isDesktop() {
    return !!bridge();
  }

  async function info() {
    if (bridge() && bridge().appInfo) {
      try { return await bridge().appInfo(); } catch (e) {}
    }
    return {
      isDesktop: false,
      version: (global.APP_CONFIG && global.APP_CONFIG.version) || '1.1.0',
      scoresDir: '',
      platform: 'web'
    };
  }

  function readAll() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      var arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr : [];
    } catch (e) {
      return [];
    }
  }

  function writeAll(arr) {
    var text = JSON.stringify(arr);
    if (text.length > 4.6 * 1024 * 1024) {
      throw new Error('浏览器乐谱空间已满，请先删除一些旧乐谱或导出备份');
    }
    localStorage.setItem(STORAGE_KEY, text);
  }

  async function save(entry) {
    if (bridge()) return bridge().saveScore(entry);
    var arr = readAll();
    var idx = -1;
    for (var i = 0; i < arr.length; i++) {
      if (arr[i].id === entry.id) { idx = i; break; }
    }
    if (idx >= 0) arr[idx] = entry;
    else arr.unshift(entry);
    arr.sort(function (a, b) { return (b.updatedAt || 0) - (a.updatedAt || 0); });
    if (arr.length > MAX_ENTRIES) arr = arr.slice(0, MAX_ENTRIES);
    writeAll(arr);
    return { id: entry.id, dir: '浏览器本地存储' };
  }

  async function list() {
    if (bridge()) return bridge().listScores();
    return readAll().map(function (e) {
      return {
        id: e.id,
        title: e.title,
        createdAt: e.createdAt,
        updatedAt: e.updatedAt,
        audioName: e.audioName,
        meta: e.meta || {}
      };
    });
  }

  async function load(id) {
    if (bridge()) return bridge().loadScore(id);
    var arr = readAll();
    for (var i = 0; i < arr.length; i++) {
      if (arr[i].id === id) return arr[i];
    }
    throw new Error('找不到这份乐谱');
  }

  async function remove(id) {
    if (bridge()) return bridge().deleteScore(id);
    var arr = readAll().filter(function (e) { return e.id !== id; });
    writeAll(arr);
    return { ok: true };
  }

  async function openFolder() {
    if (bridge() && bridge().openScoresFolder) return bridge().openScoresFolder();
    return { ok: false };
  }

  async function exportBackup() {
    if (bridge()) return null;
    return {
      app: '聆音谱坊',
      version: (global.APP_CONFIG && global.APP_CONFIG.version) || '',
      exportedAt: new Date().toISOString(),
      scores: readAll()
    };
  }

  global.ScoreLibrary = {
    isDesktop: isDesktop,
    info: info,
    save: save,
    list: list,
    load: load,
    remove: remove,
    openFolder: openFolder,
    exportBackup: exportBackup
  };
})(window);
