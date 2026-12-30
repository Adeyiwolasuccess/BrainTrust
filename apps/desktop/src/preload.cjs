const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('braintrustDesktop', {
  isDesktop: true,
  platform: process.platform,
  openMiniWindow: () => ipcRenderer.invoke('braintrust:mini:open'),
  closeMiniWindow: () => ipcRenderer.invoke('braintrust:mini:close'),
  toggleMiniWindow: () => ipcRenderer.invoke('braintrust:mini:toggle'),
  isMiniWindowOpen: () => ipcRenderer.invoke('braintrust:mini:is-open'),
  focusMainWindow: () => ipcRenderer.invoke('braintrust:main:focus'),
  getZoomFactor: () => ipcRenderer.invoke('braintrust:zoom:get'),
  setZoomFactor: (factor) => ipcRenderer.invoke('braintrust:zoom:set', Number(factor)),
  resetZoom: () => ipcRenderer.invoke('braintrust:zoom:reset'),
  openDataFolder: () => ipcRenderer.invoke('braintrust:data:open'),
  pickDirectory: () => ipcRenderer.invoke('braintrust:dialog:pick-dir'),
  getAutoLaunch: () => ipcRenderer.invoke('braintrust:autolaunch:get'),
  setAutoLaunch: (enabled) => ipcRenderer.invoke('braintrust:autolaunch:set', Boolean(enabled)),
  notify: (title, body) => ipcRenderer.invoke('braintrust:notify', { title, body }),
  getUpdateState: () => ipcRenderer.invoke('braintrust:updater:get'),
  checkForUpdates: () => ipcRenderer.invoke('braintrust:updater:check'),
  downloadUpdate: () => ipcRenderer.invoke('braintrust:updater:download'),
  installUpdate: () => ipcRenderer.invoke('braintrust:updater:install'),
  openExternal: (url) => ipcRenderer.invoke('braintrust:shell:open-external', String(url)),
  onMiniWindowChanged: (callback) => {
    const listener = (_event, isOpen) => callback(Boolean(isOpen));
    ipcRenderer.on('braintrust:mini-changed', listener);
    return () => ipcRenderer.removeListener('braintrust:mini-changed', listener);
  },
  onOpenQuickCapture: (callback) => {
    const listener = () => callback();
    ipcRenderer.on('braintrust:open-quick-capture', listener);
    return () => ipcRenderer.removeListener('braintrust:open-quick-capture', listener);
  },
  onZoomChanged: (callback) => {
    const listener = (_event, factor) => callback(Number(factor));
    ipcRenderer.on('braintrust:zoom-changed', listener);
    return () => ipcRenderer.removeListener('braintrust:zoom-changed', listener);
  },
  onUpdateStateChanged: (callback) => {
    const listener = (_event, state) => callback(state);
    ipcRenderer.on('braintrust:updater-changed', listener);
    return () => ipcRenderer.removeListener('braintrust:updater-changed', listener);
  },
});
