const { AndroidRunner } = require('../packages/android/dist/runner');
const { scanProject, convertProject } = require('../packages/core/dist/index');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');

function hashDirectory(dir) {
  const hashes = [];
  const files = fs.readdirSync(dir, { withFileTypes: true });
  for (const file of files) {
    if (file.name === 'out' || file.name === 'build' || file.name === '.cxx' || file.name === 'node_modules') continue;
    const fullPath = path.join(dir, file.name);
    if (file.isDirectory()) {
      hashes.push(...hashDirectory(fullPath));
    } else {
      const content = fs.readFileSync(fullPath);
      const hash = crypto.createHash('sha256').update(content).digest('hex');
      hashes.push(`${fullPath}: ${hash}`);
    }
  }
  return hashes.sort();
}

async function main() {
  const runner = new AndroidRunner();
  const ac = new AbortController();
  
  runner.on('progress', (e) => {
    console.log(`[${e.stage}] ${e.status}: ${e.logs?.trim() || ''}`);
  });

  const sdkRes = runner.discoverSdk();
  if (!sdkRes.success) throw new Error(sdkRes.error);
  console.log(`Found SDK at ${sdkRes.data}`);

  const sourceDir = path.resolve(__dirname, '../fixtures/react-native-template');
  const outDir = path.resolve(__dirname, '../fixtures/out'); // Output moved outside to prevent containment error
  
  // Hash source files before
  const hashesBefore = hashDirectory(sourceDir);
  
  console.log('--- SCANNING (packages/core) ---');
  const scanRes = scanProject(sourceDir);
  console.log('Scan success:', scanRes.success);
  
  console.log('--- CONVERTING (packages/core) ---');
  const convRes = convertProject(sourceDir, outDir);
  console.log('Conversion success:', convRes.success, convRes.error || '');
  
  console.log('--- STARTING EMULATOR ---');
  const startRes = await runner.startEmulator('Pixel9_API35', false, ac.signal);
  if (!startRes.success) throw new Error(startRes.error);
  const serial = startRes.data;
  console.log('Started emulator on serial:', serial);
  
  console.log('--- POLLING BOOT ---');
  const bootRes = await runner.pollBootCompletion(serial, 120000, ac.signal);
  if (!bootRes.success) throw new Error(bootRes.error);
  
  console.log('--- BUILDING APK ---');
  const javaHome = 'C:\\Program Files\\Microsoft\\jdk-17.0.19.10-hotspot';
  const buildRes = await runner.buildApk(sourceDir, javaHome, false, ac.signal);
  if (!buildRes.success) throw new Error(buildRes.error);
  
  console.log('--- INSTALLING APK ---');
  const apkPath = buildRes.data;
  const installRes = await runner.installApk(serial, apkPath, ac.signal);
  if (!installRes.success) throw new Error(installRes.error);
  
  console.log('--- LAUNCHING APP ---');
  const launchRes = await runner.launchApp(serial, 'com.reactnativetemplate', '.MainActivity', ac.signal);
  if (!launchRes.success) throw new Error(launchRes.error);

  console.log('--- HASHING AFTER ---');
  const hashesAfter = hashDirectory(sourceDir);
  const changedFiles = hashesBefore.filter((h, i) => h !== hashesAfter[i]);
  if (changedFiles.length > 0) {
    console.error('Source files were modified!', changedFiles);
  } else {
    console.log('Source files perfectly preserved.');
  }

  console.log('--- E2E COMPLETE ---');
  runner.cancelAll();
  process.exit(0);
}

main().catch(e => {
  console.error(e);
  process.exit(1);
});
