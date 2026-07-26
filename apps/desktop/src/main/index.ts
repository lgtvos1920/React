import { app, shell, BrowserWindow, ipcMain } from 'electron'
import { join } from 'path'
import { electronApp, optimizer, is } from '@electron-toolkit/utils'
const icon = join(__dirname, '../../resources/icon.png')

function sanitizeError(e: any): string {
  if (e instanceof Error) return e.message;
  return String(e);
}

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

  // Mock mode check handled by runner or elsewhere

  const operations = new Map<string, AbortController>();

  ipcMain.handle('migration:checkEnvironment', async () => {
    try {
      const { AndroidRunner } = require('@react-native-migration/android');
      const runner = new AndroidRunner();
      const res = runner.discoverSdk();
      if (!res.success) return { success: false, error: res.error };
      return { success: true, data: { status: 'ready', sdkPath: res.data } };
    } catch (e: any) {
      return { success: false, error: sanitizeError(e) };
    }
  });

  ipcMain.handle('migration:listAvds', async () => {
    try {
      const { AndroidRunner } = require('@react-native-migration/android');
      const runner = new AndroidRunner();
      runner.discoverSdk();
      const res = await runner.listAvds();
      if (!res.success) return { success: false, error: res.error };
      return { success: true, data: res.data?.map((name: string) => ({ id: name, name })) || [] };
    } catch (e: any) {
      return { success: false, error: sanitizeError(e) };
    }
  });

  ipcMain.handle('migration:startPipeline', async (event, operationId: string, projectId: string, simulateFailure?: boolean) => {
    if (!operationId || typeof operationId !== 'string') {
      return { success: false, error: 'Invalid operationId' };
    }
    if (operations.has(operationId)) {
      return { success: false, error: 'Pipeline already running for this operation ID.' };
    }
    if (!projectId || typeof projectId !== 'string') {
      return { success: false, error: 'Invalid projectId' };
    }
    if (simulateFailure && !is.dev) {
      return { success: false, error: 'Mock mode is not available in production builds.' };
    }
    
    let canonicalProjectPath = projectId;
    try {
      const fs = require('fs');
      canonicalProjectPath = fs.realpathSync(projectId);
    } catch (e: any) {
      return { success: false, error: sanitizeError(e) };
    }

    const abortController = new AbortController();
    operations.set(operationId, abortController);
    
    try {
      const { AndroidRunner } = require('@react-native-migration/android');
      const path = require('path');
      const runner = new AndroidRunner();
      
      const generatedOutputPath = path.resolve(canonicalProjectPath, '../out');
      const javaHome = process.env.JAVA_HOME || 'C:\\Program Files\\Microsoft\\jdk-17.0.19.10-hotspot';
      
      const options = {
        operationId,
        canonicalProjectPath,
        generatedOutputPath,
        selectedAvd: 'Pixel9_API35',
        javaHome,
        packageName: 'com.reactnativetemplate',
        activityName: '.MainActivity',
        visibleEmulator: true,
        signal: abortController.signal,
        onProgress: (p: any) => {
          if (!event.sender.isDestroyed()) {
            event.sender.send('scan:progress', { 
              operationId, 
              progress: -1,
              message: `[${p.stage}] ${p.status}: ${p.logs?.substring(0, 100) || ''}` 
            });
          }
        }
      };

      const result = await runner.runPipeline(options);
      if (!result.success) {
         return { success: false, error: sanitizeError(result.error || 'Unknown error') };
      }
      return { success: true, data: result.data };
    } catch (e: any) {
      return { success: false, error: sanitizeError(e) };
    } finally {
      operations.delete(operationId);
    }
  });

  ipcMain.handle('migration:cancelOperation', async (_, operationId: string) => {
    const ac = operations.get(operationId);
    if (ac) {
      ac.abort();
      operations.delete(operationId);
      return { success: true };
    }
    return { success: false, error: 'Unknown operation ID or already completed.' };
  });

  ipcMain.handle('migration:openOutputFolder', async (_, folderPath: string) => {
    try {
      const fs = require('fs');
      const safePath = fs.realpathSync(folderPath);
      // Ensure we don't open arbitrary folders
      if (!safePath.includes('migration-project')) {
         throw new Error('Access denied outside of project root.');
      }
      await shell.openPath(safePath);
      return { success: true };
    } catch (e: any) {
      return { success: false, error: sanitizeError(e) };
    }
  });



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
