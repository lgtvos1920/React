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
    if (!isMockMode) return { success: false, error: 'Production migration services are not yet available.' };
    return { success: true, data: { status: 'ready' } };
  });

  ipcMain.handle('migration:listAvds', async () => {
    if (!isMockMode) return { success: false, error: 'Production migration services are not yet available.' };
    return { success: true, data: [{ id: 'Pixel_9_API_35', name: 'Pixel 9 API 35' }] };
  });

  ipcMain.handle('migration:startPipeline', async (event, operationId: string, projectId: string) => {
    if (!isMockMode) return { success: false, error: 'Production migration services are not yet available.' };
    
    if (activeOperationId) {
      return { success: false, error: 'Pipeline already running.' };
    }
    
    // Canonicalize paths (for future real implementation)
    try {
      const fs = require('fs');
      fs.realpathSync(projectId); // Ensures it's a real path
    } catch {
      // fallback for mock
    }

    activeOperationId = operationId;
    activeAbortController = new AbortController();
    
    return new Promise((resolve) => {
      const stages = ['Environment Check', 'Emulator Selection', 'Conversion', 'Gradle Build', 'APK Installation', 'Application Launch'];
      let currentStageIndex = 0;
      
      const interval = setInterval(() => {
        if (activeAbortController?.signal.aborted) {
          clearInterval(interval);
          activeOperationId = null;
          resolve({ success: false, error: 'Pipeline was cancelled.' });
          return;
        }

        const stage = stages[currentStageIndex];
        if (!event.sender.isDestroyed()) {
          event.sender.send('scan:progress', { 
            operationId, 
            progress: Math.floor((currentStageIndex / stages.length) * 100), 
            message: `Running stage: ${stage}` 
          });
        }
        
        currentStageIndex++;
        
        if (currentStageIndex >= stages.length) {
          clearInterval(interval);
          activeOperationId = null;
          resolve({
            success: true,
            data: {
              score: 95,
              files: [{ name: 'App.js', status: 'migrated' }],
              logs: ['Pipeline completed successfully.']
            }
          });
        }
      }, 500);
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
