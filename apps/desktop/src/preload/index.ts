import { contextBridge, ipcRenderer } from 'electron'

const migrationApi = {
  getProjects: () => ipcRenderer.invoke('migration:getProjects'),
  runMigration: (projectId: string, simulateFailure: boolean) => ipcRenderer.invoke('migration:runMigration', projectId, simulateFailure),
  getScanResults: () => ipcRenderer.invoke('migration:getScanResults'),
  copyText: async (text: string) => {
    if (typeof text !== 'string') throw new Error('Invalid input: text must be a string');
    if (text.length > 50000) throw new Error('Invalid input: text is too long (max 50000 characters)');
    return ipcRenderer.invoke('migration:copyText', text);
  }
}

if (process.contextIsolated) {
  try {
    contextBridge.exposeInMainWorld('migration', migrationApi)
  } catch (error) {
    console.error(error)
  }
} else {
  // @ts-ignore (define in dts)
  window.migration = migrationApi
}
