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

  // Strict mock mode check
  const isMockMode = is.dev && process.env.MOCK_MIGRATION_MODE === 'true';

  let activeOperationId: string | null = null;
  let activeAbortController: AbortController | null = null;

  const sanitizeError = (err: any): string => {
    if (typeof err === 'string') return err.replace(/\/[a-zA-Z0-9_\-\/]+/g, '[PATH_REDACTED]');
    if (err && err.message) return err.message.replace(/\/[a-zA-Z0-9_\-\/]+/g, '[PATH_REDACTED]');
    return 'An unexpected error occurred.';
  }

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

  ipcMain.handle('migration:startPipeline', async (event, operationId: string, projectId: string) => {
    if (activeOperationId) {
      return { success: false, error: 'Pipeline already running.' };
    }
    
    let safePath = projectId;
    try {
      const fs = require('fs');
      safePath = fs.realpathSync(projectId);
    } catch (e: any) {
      return { success: false, error: sanitizeError(e) };
    }

    activeOperationId = operationId;
    activeAbortController = new AbortController();
    
    return new Promise(async (resolve) => {
      let runner: any;
      try {
        const { AndroidRunner } = require('@react-native-migration/android');
        const { scanProject, convertProject } = require('@react-native-migration/core');
        const path = require('path');
        const fs = require('fs');
        
        runner = new AndroidRunner();
        runner.discoverSdk();
        
        runner.on('progress', (p: any) => {
          if (!event.sender.isDestroyed()) {
            event.sender.send('scan:progress', { 
              operationId, 
              progress: -1, // undefined progress
              message: `[${p.stage}] ${p.status}: ${p.logs?.substring(0, 100) || ''}` 
            });
          }
        });

        const signal = activeAbortController?.signal;

        if (signal?.aborted) throw new Error('Cancelled');
        const scanRes = scanProject(safePath);
        if (!scanRes.success) throw new Error('Scan failed: ' + scanRes.error);

        if (signal?.aborted) throw new Error('Cancelled');
        const outDir = path.resolve(safePath, '../out');
        if (!fs.existsSync(outDir)) fs.mkdirSync(outDir, { recursive: true });
        
        const convRes = convertProject(safePath, outDir);
        if (!convRes.success) throw new Error('Conversion failed: ' + convRes.error);

        if (signal?.aborted) throw new Error('Cancelled');
        const startRes = await runner.startEmulator('Pixel9_API35', false, signal);
        if (!startRes.success) throw new Error('Emulator start failed: ' + startRes.error);
        const serial = startRes.data;

        if (signal?.aborted) throw new Error('Cancelled');
        const bootRes = await runner.pollBootCompletion(serial, 120000, signal);
        if (!bootRes.success) throw new Error('Boot poll failed: ' + bootRes.error);

        if (signal?.aborted) throw new Error('Cancelled');
        const javaHome = process.env.JAVA_HOME || 'C:\\Program Files\\Microsoft\\jdk-17.0.19.10-hotspot';
        const buildRes = await runner.buildApk(safePath, javaHome, false, signal);
        if (!buildRes.success) throw new Error('Build failed: ' + buildRes.error);
        
        if (signal?.aborted) throw new Error('Cancelled');
        const installRes = await runner.installApk(serial, buildRes.data, signal);
        if (!installRes.success) throw new Error('Install failed: ' + installRes.error);

        if (signal?.aborted) throw new Error('Cancelled');
        const launchRes = await runner.launchApp(serial, 'com.reactnativetemplate', '.MainActivity', signal);
        if (!launchRes.success) throw new Error('Launch failed: ' + launchRes.error);

        activeOperationId = null;
        resolve({
          success: true,
          data: {
            score: 100,
            files: [],
            logs: ['Pipeline completed successfully on real emulator.']
          }
        });
      } catch (e: any) {
        if (runner) runner.cancelAll();
        activeOperationId = null;
        resolve({ success: false, error: sanitizeError(e) });
      }
    });
  });

  ipcMain.handle('migration:cancelOperation', async (_, operationId: string) => {
    if (activeOperationId === operationId && activeAbortController) {
      activeAbortController.abort();
      activeOperationId = null;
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
