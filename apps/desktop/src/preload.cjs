const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('braintrustDesktop', {
  isDesktop: true,
  platform: process.platform,
  openMiniWindow: () => ipcRenderer.invoke('braintrust:mini:open'),
  closeMiniWindow: () => ipcRenderer.invoke('braintrust:mini:close'),
  toggleMiniWindow: () => ipcRenderer.invoke('braintrust:mini:toggle'),
  isMiniWindowOpen: () => ipcRenderer.invoke('braintrust:mini:is-open'),
  focusMainWindow: () => ipcRenderer.invoke('braintrust:main:focus'),
  openDataFolder: () => ipcRenderer.invoke('braintrust:data:open'),
  pickDirectory: () => ipcRenderer.invoke('braintrust:dialog:pick-dir'),
  getAutoLaunch: () => ipcRenderer.invoke('braintrust:autolaunch:get'),
  setAutoLaunch: (enabled) => ipcRenderer.invoke('braintrust:autolaunch:set', Boolean(enabled)),
  notify: (title, body) => ipcRenderer.invoke('braintrust:notify', { title, body }),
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
});
