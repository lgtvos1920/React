import { AndroidRunner, StageProgress } from './runner';
import { CommandResult } from '@react-native-migration/contracts';

export { AndroidRunner, StageProgress };

const defaultRunner = new AndroidRunner();

export function checkEnvironment(): CommandResult<string> {
  return defaultRunner.discoverSdk();
}

export async function listAvds(signal?: AbortSignal): Promise<CommandResult<string[]>> {
  if (!defaultRunner.androidHome) {
    const res = defaultRunner.discoverSdk();
    if (!res.success) {
      return { success: false, error: res.error || 'Android SDK not found', operationId: 'list-avds' };
    }
  }
  return defaultRunner.listAvds(signal);
}

export async function runAndroidPipeline(
  avdName: string,
  projectPath: string,
  javaHome: string,
  packageName: string,
  activityName: string,
  onProgress?: (progress: StageProgress) => void,
  signal?: AbortSignal,
  headless = false
): Promise<CommandResult<{ serial: string; apkPath: string }>> {
  const progressListener = (p: StageProgress) => {
    if (onProgress && !signal?.aborted) {
      onProgress(p);
    }
  };

  defaultRunner.on('progress', progressListener);

  try {
    if (signal?.aborted) {
      return { success: false, error: 'Operation cancelled', operationId: 'android-pipeline' };
    }

    if (!defaultRunner.androidHome) {
      const sdkRes = defaultRunner.discoverSdk();
      if (!sdkRes.success) {
        return { success: false, error: sdkRes.error || 'Android SDK not found', operationId: 'android-pipeline' };
      }
    }

    // Stage 1: Start Emulator
    const startRes = await defaultRunner.startEmulator(avdName, headless, signal);
    if (!startRes.success || !startRes.data) {
      return { success: false, error: startRes.error || 'Failed to start emulator', operationId: 'android-pipeline' };
    }
    const serial = startRes.data;

    // Stage 2: Poll Boot Completion
    const bootRes = await defaultRunner.pollBootCompletion(serial, 120000, signal);
    if (!bootRes.success) {
      return { success: false, error: bootRes.error || 'Boot completion timed out', operationId: 'android-pipeline' };
    }

    // Stage 3: Build APK (using assembleDebug by default)
    const buildRes = await defaultRunner.buildApk(projectPath, javaHome, false, signal);
    if (!buildRes.success || !buildRes.data) {
      return { success: false, error: buildRes.error || 'Failed to build APK', operationId: 'android-pipeline' };
    }
    const apkPath = buildRes.data;

    // Stage 4: Install APK
    const installRes = await defaultRunner.installApk(serial, apkPath, signal);
    if (!installRes.success) {
      return { success: false, error: installRes.error || 'Failed to install APK', operationId: 'android-pipeline' };
    }

    // Stage 5: Launch App
    const launchRes = await defaultRunner.launchApp(serial, packageName, activityName, signal);
    if (!launchRes.success) {
      return { success: false, error: launchRes.error || 'Failed to launch app', operationId: 'android-pipeline' };
    }

    return { success: true, data: { serial, apkPath }, operationId: 'android-pipeline' };
  } catch (e: any) {
    return { success: false, error: e.message || 'Pipeline error', operationId: 'android-pipeline' };
  } finally {
    defaultRunner.off('progress', progressListener);
  }
}

export function cancelAndroidPipeline(): void {
  defaultRunner.cancelAll();
}
