import { app, shell, BrowserWindow, ipcMain } from 'electron'
import { join } from 'path'
import { electronApp, optimizer, is } from '@electron-toolkit/utils'
const icon = join(__dirname, '../../resources/icon.png')
import fs from 'fs'

// Authoritative integration of real migration engine and android runner
import { scanProject, convertProject } from '@react-native-migration/core'
import { 
  runPipeline, 
  cancelPipeline, 
  checkEnvironment, 
  listAvds, 
  StageProgress,
  RunPipelineOptions 
} from '@react-native-migration/android'

function createWindow(): void {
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

  if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
    mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

app.whenReady().then(() => {
  electronApp.setAppUserModelId('com.electron')

  app.on('browser-window-created', (_, window) => {
    optimizer.watchWindowShortcuts(window)
  })

  // Operation-scoped state tracking
  const activeOperationIds: Set<string> = new Set()
  const scanIntervals: Map<string, NodeJS.Timeout> = new Map()
  const activeAbortControllers: Map<string, AbortController> = new Map()

  const sanitizeError = (err: any): string => {
    if (typeof err === 'string') return err.replace(/\/[a-zA-Z0-9_\-\/]+/g, '[PATH_REDACTED]')
    if (err && err.message) return err.message.replace(/\/[a-zA-Z0-9_\-\/]+/g, '[PATH_REDACTED]')
    return 'An unexpected error occurred.'
  }

  ipcMain.handle('migration:selectProject', async () => {
    try {
      return {
        success: true,
        data: [
          { id: '1', name: 'React Native Template Fixture', path: 'C:/Users/ASUS/React/fixtures/react-native-template' },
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

      if (activeOperationIds.has(operationId)) {
        return { success: false, error: 'A scan is already in progress. Please cancel it first.' }
      }

      // Rejection of simulated failure or mock fallback in production environments
      if (!is.dev && (simulateFailure || process.env.MOCK_MODE === '1')) {
        return { success: false, error: 'Mock mode and simulated failures are rejected in production environments.' }
      }

      activeOperationIds.add(operationId)

      let targetPath = projectId === '1' ? 'C:/Users/ASUS/React/fixtures/react-native-template' : projectId
      if (fs.existsSync(targetPath)) {
        if (!event.sender.isDestroyed()) {
          event.sender.send('scan:progress', { operationId, progress: 50, message: 'Running real AST scanner...' })
        }
        const report = await scanProject(targetPath)
        if (!event.sender.isDestroyed()) {
          event.sender.send('scan:progress', { operationId, progress: 100, message: 'Scan completed.' })
        }
        activeOperationIds.delete(operationId)
        return { success: true, data: report }
      }

      if (!is.dev) {
        activeOperationIds.delete(operationId)
        return { success: false, error: 'Target project path does not exist in production.' }
      }

      return new Promise((resolve) => {
        let progress = 0
        const interval = setInterval(() => {
          if (!activeOperationIds.has(operationId)) {
            if (scanIntervals.has(operationId)) {
              clearInterval(scanIntervals.get(operationId)!)
              scanIntervals.delete(operationId)
            }
            resolve({ success: false, error: 'Operation was cancelled.' })
            return
          }

          progress += 20
          if (!event.sender.isDestroyed()) {
             event.sender.send('scan:progress', { operationId, progress, message: `Scanning... ${progress}%` })
          }

          if (progress >= 100) {
            if (scanIntervals.has(operationId)) {
              clearInterval(scanIntervals.get(operationId)!)
              scanIntervals.delete(operationId)
            }
            activeOperationIds.delete(operationId)
            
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
        scanIntervals.set(operationId, interval)
      })
    } catch (err) {
      activeOperationIds.delete(operationId)
      return { success: false, error: sanitizeError(err) }
    }
  })

  ipcMain.handle('migration:convertProject', async (_, targetPath?: string) => {
    try {
      if (!is.dev && process.env.MOCK_MODE === '1') {
        return { success: false, error: 'Mock mode rejected in production environments.' }
      }
      const pathToConvert = targetPath && typeof targetPath === 'string' && fs.existsSync(targetPath) 
        ? targetPath 
        : 'C:/Users/ASUS/React/fixtures/react-native-template'
      const result = convertProject(pathToConvert, 'C:/Users/ASUS/React/converted-output')
      return { success: true, data: result }
    } catch (err) {
      return { success: false, error: sanitizeError(err) }
    }
  })

  ipcMain.handle('migration:cancelOperation', async (_, operationId: string) => {
    try {
      if (typeof operationId !== 'string') throw new Error('Invalid operation ID')
      let cancelled = false
      if (activeOperationIds.has(operationId)) {
        activeOperationIds.delete(operationId)
        cancelled = true
      }
      if (scanIntervals.has(operationId)) {
        clearInterval(scanIntervals.get(operationId)!)
        scanIntervals.delete(operationId)
        cancelled = true
      }
      if (activeAbortControllers.has(operationId)) {
        activeAbortControllers.get(operationId)!.abort()
        activeAbortControllers.delete(operationId)
        cancelled = true
      }
      try {
        if (cancelPipeline(operationId)) cancelled = true
      } catch (e) {
        // Ignore if not an android operation
      }
      if (cancelled) {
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

  // Exact Member B Exported Android Runner Contract IPCs
  ipcMain.handle('android:checkEnvironment', async () => {
    return checkEnvironment()
  })

  ipcMain.handle('android:listAvds', async () => {
    return listAvds()
  })

  const runPipelineHandler = async (event: any, operationId: string, avdName = 'Pixel9_API35', projectPath = 'C:/Users/ASUS/React/fixtures/react-native-template', javaHome = 'C:/Program Files/Microsoft/jdk-17.0.19.10-hotspot', packageName = 'com.reactnativetemplate', activityName = '.MainActivity', headless = false) => {
    try {
      if (!is.dev && process.env.MOCK_MODE === '1') {
        return { success: false, error: 'Mock fallback behavior rejected in production environments.' }
      }
      if (!operationId || typeof operationId !== 'string') throw new Error('Invalid operation ID')
      if (activeOperationIds.has(operationId)) {
        return { success: false, error: `Concurrent operation rejected: operation ID "${operationId}" is already active.` }
      }
      activeOperationIds.add(operationId)
      const ac = new AbortController()
      activeAbortControllers.set(operationId, ac)

      const onProgress = (prog: StageProgress) => {
        if (!event.sender.isDestroyed()) {
          event.sender.send('android:progress', { operationId, ...prog })
        }
      }

      const options: RunPipelineOptions = {
        projectPath,
        avdName,
        javaHome,
        packageName,
        activityName,
        headless,
        operationId,
        onProgress,
        signal: ac.signal
      }

      const res = await runPipeline(options)

      activeOperationIds.delete(operationId)
      activeAbortControllers.delete(operationId)
      return res
    } catch (err) {
      activeOperationIds.delete(operationId)
      activeAbortControllers.delete(operationId)
      return { success: false, error: sanitizeError(err) }
    }
  };

  ipcMain.handle('android:runPipeline', runPipelineHandler)
  ipcMain.handle('migration:runPipeline', runPipelineHandler)

  createWindow()

  app.on('activate', function () {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})
