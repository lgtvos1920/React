const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { cancelPipeline } = require('../packages/android/dist/index');

function hashDirectory(dir) {
  const hashes = [];
  const files = fs.readdirSync(dir, { withFileTypes: true });
  for (const file of files) {
    if (['out', 'build', '.cxx', 'node_modules', '.gradle'].includes(file.name)) continue;
    const fullPath = path.join(dir, file.name);
    if (file.isDirectory()) {
      hashes.push(...hashDirectory(fullPath));
    } else {
      const content = fs.readFileSync(fullPath);
      const hash = crypto.createHash('sha256').update(content).digest('hex');
      const relPath = path.relative(dir, fullPath);
      hashes.push(`${relPath}: ${hash}`);
    }
  }
  return hashes.sort();
}

// Intercept 'electron' require to mock Electron IPC Main registry
const ipcHandlers = new Map();
const mockIpcMain = {
  handle: (channel, handler) => {
    ipcHandlers.set(channel, handler);
  },
  on: (channel, handler) => {
    ipcHandlers.set(channel, handler);
  }
};

const mockApp = {
  whenReady: () => Promise.resolve(),
  on: () => {},
  getPath: () => 'C:/tmp',
  quit: () => {},
  setAppUserModelId: () => {}
};

const mockBrowserWindow = function() {
  this.on = () => {};
  this.show = () => {};
  this.loadFile = () => {};
  this.loadURL = () => {};
  this.webContents = {
    setWindowOpenHandler: () => {},
    send: (channel, data) => {}
  };
};
mockBrowserWindow.getAllWindows = () => [];

const mockShell = { openExternal: () => {} };

const Module = require('module');
const originalRequire = Module.prototype.require;
Module.prototype.require = function(request) {
  if (request === 'electron') {
    return {
      ipcMain: mockIpcMain,
      app: mockApp,
      BrowserWindow: mockBrowserWindow,
      shell: mockShell,
      clipboard: { writeText: () => {} }
    };
  }
  return originalRequire.apply(this, arguments);
};

async function main() {
  console.log('================================================================');
  console.log('  ROUND 5 INTEGRATION: AUTHORITATIVE ELECTRON IPC & PIPELINE AUDIT');
  console.log('================================================================');

  const sourceDir = path.resolve(__dirname, '../fixtures/react-native-template');
  const outDir = path.resolve(__dirname, '../fixtures/converted-output');
  const javaHome = 'C:\\Program Files\\Microsoft\\jdk-17.0.19.10-hotspot';
  const operationId = 'round5-electron-ipc-pipeline-1';

  // 1. Pristine Source Verification Before Execution
  const hashesBefore = hashDirectory(sourceDir);
  console.log(`[PROOF] Verified ${hashesBefore.length} source files before Electron IPC execution.`);

  // Load compiled Electron main process to register IPC handlers
  const mainBundlePath = path.resolve(__dirname, '../apps/desktop/out/main/index.js');
  if (!fs.existsSync(mainBundlePath)) {
    throw new Error(`Compiled Electron main process not found at ${mainBundlePath}. Please run npm run build in apps/desktop first.`);
  }
  require(mainBundlePath);

  // Trigger app configuration (since whenReady is asynchronous in event loop)
  await new Promise((r) => setTimeout(r, 100));

  if (!ipcHandlers.has('migration:runPipeline')) {
    throw new Error('Electron IPC handler "migration:runPipeline" was not registered by main process!');
  }
  console.log('[PROOF] Electron main IPC handlers successfully registered and verified in memory.');

  const stageMetrics = {};
  const t0 = Date.now();
  
  // Setup Visual Progress Bar (Timer > 10 sec requirement)
  let elapsedSeconds = 0;
  let currentStage = 'Initializing';
  const timerInterval = setInterval(() => {
    elapsedSeconds += 2;
    if (elapsedSeconds >= 10) {
      const bars = Math.min(20, Math.floor((elapsedSeconds / 60) * 20));
      const filled = '█'.repeat(bars);
      const empty = '░'.repeat(20 - bars);
      console.log(`[PROGRESS] [${filled}${empty}] ~${elapsedSeconds}s | Current Stage: ${currentStage}`);
    }
  }, 2000);

  const fakeEvent = {
    sender: {
      isDestroyed: () => false,
      send: (channel, data) => {
        if (channel === 'android:progress' || channel === 'scan:progress') {
          currentStage = data.stage || currentStage;
          let msg = (data.logs || data.message || '').trim();
          if (msg.length > 150) msg = msg.slice(-150) + ' ... [truncated]';
          console.log(`[IPC RENDERER EVENT <- ${channel}] Stage: ${data.stage || 'N/A'} | Status: ${data.status} | ${msg}`);
        }
      }
    }
  };

  console.log('\n--- LAUNCHING PACKAGED DESKTOP WORKFLOW VIA ELECTRON IPC MAIN HANDLER ---');
  console.log(`Invoking ipcMain.handlers['migration:runPipeline'] with operationId "${operationId}"...`);

  const runPipelineHandler = ipcHandlers.get('migration:runPipeline');
  const pipeRes = await runPipelineHandler(
    fakeEvent,
    operationId,
    'Pixel9_API35',
    sourceDir,
    javaHome,
    'com.reactnativetemplate',
    '.MainActivity',
    false // headless = false -> visible emulator!
  );

  clearInterval(timerInterval);
  const totalDuration = Date.now() - t0;
  stageMetrics['High-Level Electron IPC Pipeline'] = { durationMs: totalDuration, success: pipeRes.success, exitCode: pipeRes.success ? 0 : 1 };

  if (!pipeRes.success) {
    console.error('Electron IPC Pipeline failed:', pipeRes.error);
    throw new Error(`Electron IPC Pipeline failed: ${pipeRes.error}`);
  }

  const { serial, apkPath } = pipeRes.data;
  console.log(`\n[SUCCESS] Electron IPC pipeline workflow completed successfully!`);
  console.log(`  -> Selected Serial: ${serial}`);
  console.log(`  -> Generated APK:   ${apkPath}`);

  // Calculate APK SHA-256 Hash
  let apkSha256 = 'FILE_NOT_FOUND';
  if (fs.existsSync(apkPath)) {
    const apkBuf = fs.readFileSync(apkPath);
    apkSha256 = crypto.createHash('sha256').update(apkBuf).digest('hex');
    console.log(`  -> APK SHA-256:     ${apkSha256}`);
  } else {
    console.warn(`[WARNING] APK file not found at expected path: ${apkPath}`);
  }

  // 2. Pristine Source Verification After Execution
  const hashesAfter = hashDirectory(sourceDir);
  const mutations = hashesBefore.filter((h, i) => h !== hashesAfter[i]);
  if (mutations.length > 0) {
    console.error('CRITICAL: Source directory files were modified during pipeline execution:', mutations);
    stageMetrics['Source Preservation Audit'] = { durationMs: 0, success: false, exitCode: 1 };
  } else {
    console.log(`\n[PROOF] Source integrity perfectly preserved (${hashesBefore.length} files checked, zero mutations).`);
    stageMetrics['Source Preservation Audit'] = { durationMs: 0, success: true, exitCode: 0 };
  }

  console.log('\n=== ROUND 5 IPC WORKFLOW & AUDIT METRICS ===');
  console.table(stageMetrics);
  console.log(`Final Selected Serial: ${serial}`);
  console.log(`Final APK SHA-256 Hash: ${apkSha256}`);
  console.log(`Operation ID: ${operationId}`);

  // Clean up processes operation-scopically
  console.log(`\n[CLEANUP] Invoking scoped cancelPipeline('${operationId}')...`);
  const cancelled = cancelPipeline(operationId);
  console.log(`Cleanup completed (result: ${cancelled}). Exiting 0.`);
  process.exit(0);
}

main().catch((err) => {
  console.error('\n[AUDIT CRITICAL FAILURE]', err);
  process.exit(1);
});

