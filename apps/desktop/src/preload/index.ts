import { contextBridge, ipcRenderer } from 'electron'

const migrationApi = {
  checkEnvironment: () => ipcRenderer.invoke('migration:checkEnvironment'),
  listAvds: () => ipcRenderer.invoke('migration:listAvds'),
  selectProject: () => ipcRenderer.invoke('migration:selectProject'),
  startPipeline: (operationId: string, projectId: string, simulateFailure: boolean) => 
    ipcRenderer.invoke('migration:startPipeline', operationId, projectId, simulateFailure),
  scanProject: (operationId: string, projectId: string, simulateFailure: boolean) => 
    ipcRenderer.invoke('migration:scanProject', operationId, projectId, simulateFailure),
  convertProject: () => ipcRenderer.invoke('migration:convertProject'),
  cancelOperation: (operationId: string) => ipcRenderer.invoke('migration:cancelOperation', operationId),
  openOutputFolder: (folderPath: string) => ipcRenderer.invoke('migration:openOutputFolder', folderPath),
  copyText: (text: string) => ipcRenderer.invoke('migration:copyText', text),
  
  onProgress: (callback: (data: { operationId: string, progress: number, message: string }) => void) => {
    const listener = (_event: any, data: any) => {
      // Light validation in renderer
      if (data && typeof data.operationId === 'string' && typeof data.progress === 'number' && typeof data.message === 'string') {
        callback(data)
      }
    }
    ipcRenderer.on('scan:progress', listener)
    return () => {
      ipcRenderer.removeListener('scan:progress', listener)
    }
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
