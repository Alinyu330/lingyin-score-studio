'use strict';

const { app, BrowserWindow, ipcMain, shell, session, Menu } = require('electron');
const path = require('path');
const fs = require('fs');
const fsp = fs.promises;
const crypto = require('crypto');
const { autoUpdater } = require('electron-updater');

const APP_ID = 'com.lingyin.scorestudio';
const SCORES_FOLDER = '乐谱';
let mainWindow = null;
let scoresDirCache = null;
let autoUpdateTimer = null;

app.setAppUserModelId(APP_ID);
app.setName('聆音谱坊');

function scoresDir() {
  if (!scoresDirCache) {
    scoresDirCache = path.join(app.getPath('documents'), '聆音谱坊', SCORES_FOLDER);
  }
  return scoresDirCache;
}

function isPackagedBuild() {
  if (!app.isPackaged) return false;
  return app.getAppPath().indexOf('app.asar') !== -1;
}

async function ensureScoresDir() {
  const dir = scoresDir();
  await fsp.mkdir(dir, { recursive: true });
  const readme = path.join(dir, '说明.txt');
  if (!fs.existsSync(readme)) {
    const text = [
      '聆音谱坊 · 乐谱库',
      '',
      '这个文件夹由「聆音谱坊」自动创建，用来保存你的乐谱。',
      '每份乐谱包含：',
      '  · 一个 .json 文件：可以再次在软件中打开、修改调性和继续导出',
      '  · 五线谱 .svg 文件：可以用浏览器打开、打印或插入文档',
      '  · 简谱 .svg 文件：同上',
      '',
      '软件升级或重新安装不会删除这个文件夹。',
      '如果换电脑，请完整复制「文档/聆音谱坊」文件夹。',
      ''
    ].join('\r\n');
    await fsp.writeFile(readme, text, 'utf8');
  }
  return dir;
}

function safeTitle(title) {
  const value = String(title || '未命名乐谱')
    .replace(/[\\/:*?"<>|\r\n\t]/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60);
  return value || '未命名乐谱';
}

function safeId(id) {
  return String(id || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64) || crypto.randomUUID();
}

function scoreBase(entry) {
  return safeTitle(entry.title) + '_' + safeId(entry.id).slice(0, 8);
}

async function readScoreFiles() {
  const dir = scoresDir();
  let names = [];
  try {
    names = await fsp.readdir(dir);
  } catch (e) {
    return [];
  }
  const files = names.filter((n) => n.toLowerCase().endsWith('.json'));
  const out = [];
  for (const name of files) {
    try {
      const raw = await fsp.readFile(path.join(dir, name), 'utf8');
      const data = JSON.parse(raw);
      if (data && data.id) out.push({ file: name, data });
    } catch (e) {
      /* 跳过损坏的乐谱文件 */
    }
  }
  return out;
}

function sendUpdate(payload) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('update:status', payload);
  }
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 1024,
    minHeight: 680,
    backgroundColor: '#f3ebdc',
    show: false,
    autoHideMenuBar: true,
    title: '聆音谱坊',
    icon: path.join(__dirname, '..', 'icons', 'icon-512.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false
    }
  });

  mainWindow.loadFile(path.join(__dirname, '..', 'index.html'));

  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });

  mainWindow.webContents.on('will-navigate', (event, url) => {
    const current = mainWindow.webContents.getURL();
    if (url !== current && !url.startsWith('file://')) {
      event.preventDefault();
      if (/^https?:\/\//i.test(url)) shell.openExternal(url);
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

function setupPermissions() {
  session.defaultSession.setPermissionRequestHandler((webContents, permission, callback) => {
    callback(permission === 'media');
  });
}

function setupUpdater() {
  autoUpdater.autoDownload = false;
  autoUpdater.autoInstallOnAppQuit = false;
  autoUpdater.allowPrerelease = false;
  autoUpdater.allowDowngrade = false;

  autoUpdater.on('checking-for-update', () => sendUpdate({ state: 'checking' }));
  autoUpdater.on('update-available', (info) => {
    sendUpdate({
      state: 'available',
      info: {
        version: info.version,
        releaseDate: info.releaseDate,
        releaseNotes: info.releaseNotes,
        files: (info.files || []).map((f) => ({ name: f.name, size: f.size }))
      }
    });
  });
  autoUpdater.on('update-not-available', () => sendUpdate({ state: 'none' }));
  autoUpdater.on('error', (err) => sendUpdate({ state: 'error', message: err && err.message ? err.message : String(err) }));
  autoUpdater.on('download-progress', (p) => {
    sendUpdate({
      state: 'progress',
      percent: p.percent,
      transferred: p.transferred,
      total: p.total,
      bytesPerSecond: p.bytesPerSecond
    });
  });
  autoUpdater.on('update-downloaded', (info) => {
    sendUpdate({ state: 'downloaded', info: { version: info.version } });
  });

  if (isPackagedBuild()) {
    setTimeout(() => {
      autoUpdater.checkForUpdates().catch((err) => {
        sendUpdate({ state: 'error', message: err && err.message ? err.message : String(err) });
      });
    }, 9000);
    autoUpdateTimer = setInterval(() => {
      autoUpdater.checkForUpdates().catch(() => {});
    }, 6 * 60 * 60 * 1000);
  }
}

function setupIpc() {
  ipcMain.handle('app:info', async () => ({
    isDesktop: true,
    version: app.getVersion(),
    scoresDir: scoresDir(),
    platform: process.platform,
    packaged: isPackagedBuild()
  }));

  ipcMain.handle('app:openExternal', async (event, url) => {
    if (/^https?:\/\//i.test(String(url || ''))) {
      await shell.openExternal(String(url));
      return { ok: true };
    }
    return { ok: false };
  });

  ipcMain.handle('scores:save', async (event, entry) => {
    if (!entry || typeof entry !== 'object' || !entry.id) throw new Error('乐谱数据无效');
    const dir = await ensureScoresDir();
    const base = scoreBase(entry);
    const jsonName = base + '.json';
    const staffName = base + '_五线谱.svg';
    const jianpuName = base + '_简谱.svg';
    const payload = Object.assign({}, entry, {
      files: { json: jsonName, staff: staffName, jianpu: jianpuName }
    });
    await fsp.writeFile(path.join(dir, jsonName), JSON.stringify(payload, null, 2), 'utf8');
    if (entry.staffSvg) await fsp.writeFile(path.join(dir, staffName), String(entry.staffSvg), 'utf8');
    if (entry.jianpuSvg) await fsp.writeFile(path.join(dir, jianpuName), String(entry.jianpuSvg), 'utf8');
    return { ok: true, id: entry.id, dir, file: jsonName };
  });

  ipcMain.handle('scores:list', async () => {
    const all = await readScoreFiles();
    return all
      .map(({ data }) => ({
        id: data.id,
        title: data.title || '未命名乐谱',
        createdAt: data.createdAt || 0,
        updatedAt: data.updatedAt || data.createdAt || 0,
        audioName: data.audioName || '',
        meta: data.meta || {}
      }))
      .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  });

  ipcMain.handle('scores:load', async (event, id) => {
    const all = await readScoreFiles();
    const found = all.find((x) => x.data.id === String(id));
    if (!found) throw new Error('找不到这份乐谱');
    return found.data;
  });

  ipcMain.handle('scores:delete', async (event, id) => {
    const dir = scoresDir();
    const all = await readScoreFiles();
    const found = all.find((x) => x.data.id === String(id));
    if (!found) return { ok: false };
    const names = new Set([found.file]);
    if (found.data.files) {
      Object.keys(found.data.files).forEach((k) => {
        const name = found.data.files[k];
        if (name) names.add(path.basename(name));
      });
    }
    for (const name of names) {
      try { await fsp.unlink(path.join(dir, path.basename(name))); } catch (e) {}
    }
    return { ok: true };
  });

  ipcMain.handle('scores:openFolder', async () => {
    const dir = await ensureScoresDir();
    const err = await shell.openPath(dir);
    return { ok: !err, error: err || null, dir };
  });

  ipcMain.handle('update:check', async () => {
    if (!isPackagedBuild()) {
      sendUpdate({ state: 'dev' });
      return { ok: false, reason: 'dev' };
    }
    try {
      await autoUpdater.checkForUpdates();
      return { ok: true };
    } catch (err) {
      sendUpdate({ state: 'error', message: err && err.message ? err.message : String(err) });
      return { ok: false, error: err && err.message ? err.message : String(err) };
    }
  });

  ipcMain.handle('update:download', async () => {
    if (!isPackagedBuild()) throw new Error('开发模式不支持下载更新');
    await autoUpdater.downloadUpdate();
    return { ok: true };
  });

  ipcMain.handle('update:install', () => {
    if (isPackagedBuild()) {
      setTimeout(() => {
        autoUpdater.quitAndInstall(true, true);
      }, 150);
    }
    return { ok: true };
  });
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(async () => {
    Menu.setApplicationMenu(null);
    setupPermissions();
    setupIpc();
    setupUpdater();
    try { await ensureScoresDir(); } catch (e) { console.error('创建乐谱文件夹失败', e); }
    createWindow();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });

  app.on('before-quit', () => {
    if (autoUpdateTimer) clearInterval(autoUpdateTimer);
  });
}
