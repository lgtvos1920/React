const { AndroidRunner } = require('../packages/android/dist/runner');
const { scanProject, convertProject } = require('../packages/core/dist/index');
const path = require('path');

async function main() {
  const runner = new AndroidRunner();
  
  runner.on('progress', (e) => {
    console.log(`[${e.stage}] ${e.status}: ${e.logs?.trim() || ''}`);
  });

  const sdkRes = runner.discoverSdk();
  if (!sdkRes.success) throw new Error(sdkRes.error);
  console.log(`Found SDK at ${sdkRes.data}`);

  const sourceDir = path.resolve(__dirname, '../fixtures/react-native-template');
  const outDir = path.resolve(__dirname, '../fixtures/react-native-template/out');
  
  console.log('--- SCANNING ---');
  const scanRes = scanProject(sourceDir);
  console.log(scanRes);
  
  console.log('--- CONVERTING ---');
  const convRes = convertProject(sourceDir, outDir);
  console.log('Conversion success:', convRes.success, convRes);
  
  console.log('--- STARTING EMULATOR ---');
  runner.startEmulator('Pixel9_API35');
  
  console.log('--- POLLING BOOT ---');
  await runner.pollBootCompletion(120000);
  
  console.log('--- BUILDING APK ---');
  // Use JDK 17 explicitly
  const javaHome = 'C:\\Program Files\\Microsoft\\jdk-17.0.19.10-hotspot';
  const buildRes = await runner.buildApk(sourceDir, javaHome);
  if (!buildRes.success) throw new Error(buildRes.error);
  
  console.log('--- INSTALLING APK ---');
  const apkPath = buildRes.data;
  await runner.installApk(apkPath);
  
  console.log('--- LAUNCHING APP ---');
  await runner.launchApp('com.reactnativetemplate', '.MainActivity');

  console.log('--- E2E COMPLETE ---');
  runner.cancelAll();
  process.exit(0);
}

main().catch(e => {
  console.error(e);
  process.exit(1);
});
