const { runAndroidPipeline, cancelAndroidPipeline, checkEnvironment } = require('../packages/android/dist/index');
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
  console.log('================================================================');
  console.log('  ROUND 5 INTEGRATION: COMPREHENSIVE DESKTOP-TO-EMULATOR AUDIT  ');
  console.log('================================================================');

  const sourceDir = path.resolve(__dirname, '../fixtures/react-native-template');
  const outDir = path.resolve(__dirname, '../fixtures/converted-output');
  const javaHome = 'C:\\Program Files\\Microsoft\\jdk-17.0.19.10-hotspot';
  const operationId = 'round5-audit-pipeline-1';

  // 1. Pristine Source Verification Before Execution
  const hashesBefore = hashDirectory(sourceDir);
  console.log(`[PROOF] Verified ${hashesBefore.length} source files before workflow execution.`);

  const stageMetrics = {};

  // Stage A: Environment Check (via high-level exported API)
  let t0 = Date.now();
  const envRes = checkEnvironment();
  stageMetrics['1. Check Environment'] = { durationMs: Date.now() - t0, success: envRes.success, exitCode: envRes.success ? 0 : 1 };
  if (!envRes.success) throw new Error(`Environment check failed: ${envRes.error}`);
  console.log(`[ENV] SDK Discovered at: ${envRes.data}`);

  // Stage B: AST Scanning (Core Engine)
  t0 = Date.now();
  const scanRes = await scanProject(sourceDir);
  stageMetrics['2. AST Project Scan'] = { durationMs: Date.now() - t0, success: scanRes.success, exitCode: scanRes.success ? 0 : 1 };
  console.log(`[SCAN] Readiness Score: ${scanRes.data ? scanRes.data.score : 'N/A'}/100, Files Analyzed: ${scanRes.data ? scanRes.data.totalFiles : 0}`);

  // Stage C: Project Conversion (Core Engine)
  t0 = Date.now();
  const convRes = convertProject(sourceDir, outDir);
  stageMetrics['3. Project Conversion'] = { durationMs: Date.now() - t0, success: convRes.success, exitCode: convRes.success ? 0 : 1 };
  console.log(`[CONVERT] Conversion Success: ${convRes.success}, Transformed Items: ${convRes.data ? convRes.data.length : 0}`);

  // Stage D: High-Level Android Pipeline (Visible Emulator under JDK 17)
  console.log('\n--- LAUNCHING HIGH-LEVEL ANDROID PIPELINE (VISIBLE EMULATOR) ---');
  t0 = Date.now();
  const ac = new AbortController();

  const onProgress = (prog) => {
    let msg = (prog.logs || '').trim();
    if (msg.length > 200) msg = msg.slice(-200) + ' ... [truncated]';
    console.log(`[PIPELINE -> ${prog.stage}] status: ${prog.status} | ${msg}`);
  };

  const pipeRes = await runAndroidPipeline(
    'Pixel9_API35',
    sourceDir,
    javaHome,
    'com.reactnativetemplate',
    '.MainActivity',
    onProgress,
    ac.signal,
    false, // headless = false -> visible emulator!
    operationId
  );

  stageMetrics['4. Complete Android Pipeline'] = { durationMs: Date.now() - t0, success: pipeRes.success, exitCode: pipeRes.success ? 0 : 1 };

  if (!pipeRes.success) {
    console.error('Pipeline failed:', pipeRes.error);
    throw new Error(`Android Pipeline failed: ${pipeRes.error}`);
  }

  const { serial, apkPath } = pipeRes.data;
  console.log(`\n[SUCCESS] Pipeline completed successfully!`);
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
    stageMetrics['5. Source Preservation'] = { durationMs: 0, success: false, exitCode: 1 };
  } else {
    console.log(`\n[PROOF] Source integrity perfectly preserved (${hashesBefore.length} files checked, zero mutations).`);
    stageMetrics['5. Source Preservation'] = { durationMs: 0, success: true, exitCode: 0 };
  }

  console.log('\n=== ROUND 5 STAGE METRICS & TECHNICAL AUDIT RESULTS ===');
  console.table(stageMetrics);
  console.log(`Final Selected Serial: ${serial}`);
  console.log(`Final APK SHA-256 Hash: ${apkSha256}`);
  console.log(`Operation ID: ${operationId}`);

  // Clean up processes operation-scopically
  console.log(`\n[CLEANUP] Invoking cancelAndroidPipeline('${operationId}')...`);
  const cancelled = cancelAndroidPipeline(operationId);
  console.log(`Cleanup completed (result: ${cancelled}). Exiting 0.`);
  process.exit(0);
}

main().catch((err) => {
  console.error('\n[AUDIT CRITICAL FAILURE]', err);
  process.exit(1);
});
