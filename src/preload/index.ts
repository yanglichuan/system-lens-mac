import { contextBridge, ipcRenderer } from 'electron'

contextBridge.exposeInMainWorld('systemLens', {
  getSnapshot: () => ipcRenderer.invoke('snapshot:get'),
  openExternal: (url: string) => ipcRenderer.invoke('system:open-external', url),
  onRefresh: (handler: (reason: 'menu' | 'shortcut') => void) => {
    const listener = (_event: Electron.IpcRendererEvent, reason: 'menu' | 'shortcut') => handler(reason)
    ipcRenderer.on('snapshot:refresh', listener)
    return () => ipcRenderer.removeListener('snapshot:refresh', listener)
  }
})
