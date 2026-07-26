import { app, shell, BrowserWindow, ipcMain } from 'electron'
import { join } from 'path'
import { electronApp, optimizer, is } from '@electron-toolkit/utils'
import icon from '../../resources/icon.png?asset'

function sanitizeError(e: any): string {
  if (e instanceof Error) return e.message;
  return String(e);
}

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
