const { AndroidRunner } = require('../packages/android/dist/runner');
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

  const sourceDir = path.resolve(__dirname, '../fixtures/react-native-template');
  const outDir = path.resolve(__dirname, '../fixtures/out');
  
  // Hash source files before
  const hashesBefore = hashDirectory(sourceDir);
  
  const options = {
    operationId: 'e2e-test',
    canonicalProjectPath: sourceDir,
    generatedOutputPath: outDir,
    selectedAvd: 'Pixel9_API35',
    javaHome: 'C:\\Program Files\\Microsoft\\jdk-17.0.19.10-hotspot',
    packageName: 'com.reactnativetemplate',
    activityName: '.MainActivity',
    visibleEmulator: true,
    signal: ac.signal,
    onProgress: (p) => {
      console.log(`[${p.stage}] ${p.status}: ${p.logs?.trim() || ''}`);
    }
  };

  console.log('--- STARTING HIGH-LEVEL PIPELINE ---');
  const result = await runner.runPipeline(options);
  if (!result.success) throw new Error(result.error);
  
  console.log('Pipeline successful!', result.data);

  console.log('--- HASHING AFTER ---');
  const hashesAfter = hashDirectory(sourceDir);
  const changedFiles = hashesBefore.filter((h, i) => h !== hashesAfter[i]);
  if (changedFiles.length > 0) {
    console.error('Source files were modified!', changedFiles);
  } else {
    console.log('Source files perfectly preserved.');
  }

  console.log('--- E2E COMPLETE ---');
  process.exit(0);
}

main().catch(e => {
  console.error(e);
  process.exit(1);
});
