'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('desktop', {
  isDesktop: true,
  appInfo: () => ipcRenderer.invoke('app:info'),
  saveScore: (entry) => ipcRenderer.invoke('scores:save', entry),
  listScores: () => ipcRenderer.invoke('scores:list'),
  loadScore: (id) => ipcRenderer.invoke('scores:load', id),
  deleteScore: (id) => ipcRenderer.invoke('scores:delete', id),
  openScoresFolder: () => ipcRenderer.invoke('scores:openFolder'),
  openExternal: (url) => ipcRenderer.invoke('app:openExternal', url),
  checkForUpdates: (manual) => ipcRenderer.invoke('update:check', !!manual),
  downloadUpdate: () => ipcRenderer.invoke('update:download'),
  installUpdate: () => ipcRenderer.invoke('update:install'),
  onUpdateStatus: (callback) => {
    const handler = (event, data) => callback(data);
    ipcRenderer.on('update:status', handler);
    return () => ipcRenderer.removeListener('update:status', handler);
  }
});
