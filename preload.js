const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('multiGmail', {
  open: id => ipcRenderer.send('slot-open', id),
  show: id => ipcRenderer.send('slot-show', id),
  reload: () => ipcRenderer.send('slot-reload'),
  remove: id => ipcRenderer.send('slot-remove', id),
  listPartitions: () => ipcRenderer.sendSync('list-partitions'),
  loadState: () => ipcRenderer.sendSync('state-load'),
  saveState: json => ipcRenderer.send('state-save', json),
  openChrome: id => ipcRenderer.send('open-chrome', id),
  backup: () => ipcRenderer.send('backup-data'),
  checkUpdate: () => ipcRenderer.send('check-update'),
  onUpdate: cb => ipcRenderer.on('update-status', (e, s) => cb(s)),
  onEmail: cb => ipcRenderer.on('slot-email', (e, id, email) => cb(id, email))
});
