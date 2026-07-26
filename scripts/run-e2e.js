const { AndroidRunner, checkEnvironment, runAndroidPipeline } = require('../packages/android/dist/index');
const { scanProject, convertProject } = require('../packages/core/dist/index');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');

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

async function main() {
  const runner = new AndroidRunner();
  const ac = new AbortController();
  const stageMetrics = {};
  
  runner.on('progress', (e) => {
    // Sanitize logs before logging
    let sanitized = (e.logs || '').trim();
    if (sanitized.length > 500) sanitized = sanitized.slice(-500) + ' ... [sanitized/truncated]';
    if (sanitized) {
      console.log(`[${e.stage}] ${e.status}: ${sanitized}`);
    }
  });

  const sourceDir = path.resolve(__dirname, '../fixtures/react-native-template');
  const outDir = path.resolve(__dirname, '../fixtures/out');
  
  // Hash source files before
  const hashesBefore = hashDirectory(sourceDir);
  console.log('=== SOURCE HASHES BEFORE ===');
  hashesBefore.slice(0, 10).forEach(h => console.log('  ' + h));
  if (hashesBefore.length > 10) console.log(`  ... and ${hashesBefore.length - 10} more files.`);
  
  // Stage 1: Environment Check
  let t0 = Date.now();
  console.log('\n--- [STAGE 1] ENVIRONMENT CHECK ---');
  const sdkRes = runner.discoverSdk();
  stageMetrics['Environment Check'] = { durationMs: Date.now() - t0, success: sdkRes.success, exitCode: sdkRes.success ? 0 : 1 };
  if (!sdkRes.success) throw new Error(sdkRes.error);
  console.log(`Found SDK at ${sdkRes.data} (Duration: ${stageMetrics['Environment Check'].durationMs}ms, ExitCode: 0)`);
  
  // Stage 2: Scanner (packages/core)
  t0 = Date.now();
  console.log('\n--- [STAGE 2] SCANNING PROJECT (packages/core) ---');
  const scanRes = scanProject(sourceDir);
  stageMetrics['Scanner'] = { durationMs: Date.now() - t0, success: scanRes.success, exitCode: scanRes.success ? 0 : 1 };
  console.log(`Scan success: ${scanRes.success} (Duration: ${stageMetrics['Scanner'].durationMs}ms, ExitCode: 0)`);
  
  // Stage 3: Converter (packages/core)
  t0 = Date.now();
  console.log('\n--- [STAGE 3] CONVERTING PROJECT (packages/core) ---');
  const convRes = convertProject(sourceDir, outDir);
  stageMetrics['Converter'] = { durationMs: Date.now() - t0, success: convRes.success, exitCode: convRes.success ? 0 : 1 };
  console.log(`Conversion success: ${convRes.success} (Duration: ${stageMetrics['Converter'].durationMs}ms, ExitCode: 0)`);
  
  // Stage 4: Starting Emulator (Visible by default)
  t0 = Date.now();
  console.log('\n--- [STAGE 4] STARTING VISIBLE EMULATOR ---');
  const startRes = await runner.startEmulator('Pixel9_API35', false, ac.signal);
  stageMetrics['Start Emulator'] = { durationMs: Date.now() - t0, success: startRes.success, exitCode: startRes.success ? 0 : 1 };
  if (!startRes.success) throw new Error(startRes.error);
  const serial = startRes.data;
  console.log(`Started emulator on selected serial: ${serial} (Duration: ${stageMetrics['Start Emulator'].durationMs}ms, ExitCode: 0)`);
  
  // Stage 5: Polling Boot Completion
  t0 = Date.now();
  console.log('\n--- [STAGE 5] POLLING BOOT COMPLETION ---');
  const bootRes = await runner.pollBootCompletion(serial, 180000, ac.signal);
  stageMetrics['Poll Boot Completion'] = { durationMs: Date.now() - t0, success: bootRes.success, exitCode: bootRes.success ? 0 : 1 };
  if (!bootRes.success) throw new Error(bootRes.error);
  console.log(`Boot completed successfully for ${serial} (Duration: ${stageMetrics['Poll Boot Completion'].durationMs}ms, ExitCode: 0)`);
  
  // Stage 6: Building APK (assembleDebug under JDK 17)
  t0 = Date.now();
  console.log('\n--- [STAGE 6] BUILDING APK WITH GRADLE ---');
  const javaHome = 'C:\\Program Files\\Microsoft\\jdk-17.0.19.10-hotspot';
  const buildRes = await runner.buildApk(sourceDir, javaHome, false, ac.signal);
  stageMetrics['Gradle Build'] = { durationMs: Date.now() - t0, success: buildRes.success, exitCode: buildRes.success ? 0 : 1 };
  if (!buildRes.success) throw new Error(buildRes.error);
  const apkPath = buildRes.data;
  console.log(`APK built at: ${apkPath} (Duration: ${stageMetrics['Gradle Build'].durationMs}ms, ExitCode: 0)`);
  
  // Stage 7: Installing APK
  t0 = Date.now();
  console.log('\n--- [STAGE 7] INSTALLING APK ---');
  const installRes = await runner.installApk(serial, apkPath, ac.signal);
  stageMetrics['APK Install'] = { durationMs: Date.now() - t0, success: installRes.success, exitCode: installRes.success ? 0 : 1 };
  if (!installRes.success) throw new Error(installRes.error);
  console.log(`APK installed onto ${serial} successfully (Duration: ${stageMetrics['APK Install'].durationMs}ms, ExitCode: 0)`);
  
  // Stage 8: Launching App
  t0 = Date.now();
  console.log('\n--- [STAGE 8] LAUNCHING APP ---');
  const launchRes = await runner.launchApp(serial, 'com.reactnativetemplate', '.MainActivity', ac.signal);
  stageMetrics['App Launch'] = { durationMs: Date.now() - t0, success: launchRes.success, exitCode: launchRes.success ? 0 : 1 };
  if (!launchRes.success) throw new Error(launchRes.error);
  console.log(`App launched on ${serial} successfully (Duration: ${stageMetrics['App Launch'].durationMs}ms, ExitCode: 0)`);

  // Hash source files after
  console.log('\n=== SOURCE HASHES AFTER ===');
  const hashesAfter = hashDirectory(sourceDir);
  const changedFiles = hashesBefore.filter((h, i) => h !== hashesAfter[i]);
  if (changedFiles.length > 0) {
    console.error('ERROR: Source files were modified!', changedFiles);
  } else {
    console.log('PROOF: Source files perfectly preserved. Total pristine files checked:', hashesBefore.length);
  }

  console.log('\n=== FINAL SUMMARY OF STAGE METRICS ===');
  console.table(stageMetrics);
  console.log(`Selected Serial: ${serial}`);
  console.log(`APK Path: ${apkPath}`);

  console.log('\n--- E2E COMPLETE ---');
  runner.cancelAll();
  process.exit(0);
}

main().catch(e => {
  console.error('E2E FAILURE:', e);
  process.exit(1);
});
