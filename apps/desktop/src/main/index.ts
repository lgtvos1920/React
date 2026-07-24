import { app, shell, BrowserWindow, ipcMain } from 'electron'
import { join } from 'path'
import { electronApp, optimizer, is } from '@electron-toolkit/utils'
import icon from '../../resources/icon.png?asset'

function createWindow(): void {
  // Create the browser window.
  const mainWindow = new BrowserWindow({
    width: 900,
    height: 670,
    show: false,
    autoHideMenuBar: true,
    ...(process.platform === 'linux' ? { icon } : {}),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false
    }
  })

  mainWindow.on('ready-to-show', () => {
    mainWindow.show()
  })

  mainWindow.webContents.setWindowOpenHandler((details) => {
    shell.openExternal(details.url)
    return { action: 'deny' }
  })

  // HMR for renderer base on electron-vite cli.
  // Load the remote URL for development or the local html file for production.
  if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
    mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

// This method will be called when Electron has finished
// initialization and is ready to create browser windows.
// Some APIs can only be used after this event occurs.
app.whenReady().then(() => {
  // Set app user model id for windows
  electronApp.setAppUserModelId('com.electron')

  // Default open or close DevTools by F12 in development
  // and ignore CommandOrControl + R in production.
  // see https://github.com/alex8088/electron-toolkit/tree/master/packages/utils
  app.on('browser-window-created', (_, window) => {
    optimizer.watchWindowShortcuts(window)
  })

  // Secure Mock Migration Service
  let activeOperationId: string | null = null
  let scanInterval: NodeJS.Timeout | null = null

  const sanitizeError = (err: any): string => {
    // Strip stack traces and paths, return generic or sanitized message
    if (typeof err === 'string') return err.replace(/\/[a-zA-Z0-9_\-\/]+/g, '[PATH_REDACTED]')
    if (err && err.message) return err.message.replace(/\/[a-zA-Z0-9_\-\/]+/g, '[PATH_REDACTED]')
    return 'An unexpected error occurred.'
  }

  ipcMain.handle('migration:selectProject', async () => {
    try {
      return {
        success: true,
        data: [
          { id: '1', name: 'Legacy iOS App', path: '[REDACTED_PATH]/iOSApp' },
          { id: '2', name: 'Old Android Codebase', path: '[REDACTED_PATH]/AndroidApp' }
        ]
      }
    } catch (err) {
      return { success: false, error: sanitizeError(err) }
    }
  })

  ipcMain.handle('migration:scanProject', async (event, operationId: string, projectId: string, simulateFailure: boolean) => {
    try {
      if (typeof operationId !== 'string' || operationId.length === 0 || operationId.length > 100) throw new Error('Invalid operation ID')
      if (typeof projectId !== 'string' || projectId.length === 0 || projectId.length > 100) throw new Error('Invalid project ID')

      if (activeOperationId) {
        return { success: false, error: 'A scan is already in progress. Please cancel it first.' }
      }

      activeOperationId = operationId

      return new Promise((resolve) => {
        let progress = 0
        scanInterval = setInterval(() => {
          if (!activeOperationId || activeOperationId !== operationId) {
            clearInterval(scanInterval!)
            resolve({ success: false, error: 'Operation was cancelled.' })
            return
          }

          progress += 20
          
          if (!event.sender.isDestroyed()) {
             event.sender.send('scan:progress', { operationId, progress, message: `Scanning... ${progress}%` })
          }

          if (progress >= 100) {
            clearInterval(scanInterval!)
            activeOperationId = null
            
            if (simulateFailure) {
              resolve({ success: false, error: 'Migration engine crashed unexpectedly during analysis.' })
            } else {
              resolve({
                success: true,
                data: {
                  score: 85,
                  files: [
                    { name: 'App.js', status: 'migrated' },
                    { name: 'utils.js', status: 'pending' },
                    { name: 'index.js', status: 'error' }
                  ],
                  logs: [
                    '[INFO] Starting migration engine...',
                    '[INFO] Scanning project files...',
                    '[WARN] Found legacy API usage in index.js',
                    '[INFO] Migration complete.'
                  ]
                }
              })
            }
          }
        }, 300)
      })
    } catch (err) {
      activeOperationId = null
      return { success: false, error: sanitizeError(err) }
    }
  })

  ipcMain.handle('migration:convertProject', async () => {
    return { success: false, error: 'convertProject is currently disabled until the real converter is integrated.' }
  })

  ipcMain.handle('migration:cancelOperation', async (_, operationId: string) => {
    try {
      if (typeof operationId !== 'string') throw new Error('Invalid operation ID')
      if (activeOperationId === operationId) {
        activeOperationId = null
        if (scanInterval) clearInterval(scanInterval)
        return { success: true }
      }
      return { success: false, error: 'Unknown operation ID or operation already completed.' }
    } catch (err) {
      return { success: false, error: sanitizeError(err) }
    }
  })

  ipcMain.handle('migration:copyText', (_, text: string) => {
    try {
      if (typeof text !== 'string') {
        return { success: false, error: 'Invalid input: text must be a string' }
      }
      if (text.length > 50000) {
        return { success: false, error: 'Invalid input: text is too long (max 50000 characters)' }
      }
      const { clipboard } = require('electron')
      clipboard.writeText(text)
      return { success: true }
    } catch (err) {
      return { success: false, error: sanitizeError(err) }
    }
  })

  createWindow()

  app.on('activate', function () {
    // On macOS it's common to re-create a window in the app when the
    // dock icon is clicked and there are no other windows open.
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

// Quit when all windows are closed, except on macOS. There, it's common
// for applications and their menu bar to stay active until the user quits
// explicitly with Cmd + Q.
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})

// In this file you can include the rest of your app's specific main process
// code. You can also put them in separate files and require them here.
