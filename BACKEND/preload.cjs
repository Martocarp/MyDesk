const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('mydesk', {
  getAppInfo: () => ipcRenderer.invoke('app:get-info'),
  getAccessState: () => ipcRenderer.invoke('access:get-state'),
  configureBusiness: (input) => ipcRenderer.invoke('access:configure', input),
  signIn: (password) => ipcRenderer.invoke('access:sign-in', password),
  getBusiness: () => ipcRenderer.invoke('business:get-profile'),
})
