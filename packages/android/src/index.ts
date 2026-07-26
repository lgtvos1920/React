import { AndroidRunner } from './runner';
import {
  CommandResult,
  StageProgress,
  AndroidPipelineResult,
  CheckEnvironmentFn,
  ListAvdsFn,
  RunAndroidPipelineFn,
  CancelAndroidPipelineFn
} from '@react-native-migration/contracts';

export { AndroidRunner, StageProgress, AndroidPipelineResult };
export type {
  CheckEnvironmentFn,
  ListAvdsFn,
  RunAndroidPipelineFn,
  CancelAndroidPipelineFn
};

const defaultRunner = new AndroidRunner();

export const checkEnvironment: CheckEnvironmentFn = () => {
  return defaultRunner.discoverSdk();
};

export const listAvds: ListAvdsFn = async (signal?: AbortSignal) => {
  if (!defaultRunner.androidHome) {
    const res = defaultRunner.discoverSdk();
    if (!res.success) {
      return { success: false, error: res.error || 'Android SDK not found', operationId: 'list-avds' };
    }
  }
  return defaultRunner.listAvds(signal);
};

export const runAndroidPipeline: RunAndroidPipelineFn = async (
  avdName: string,
  projectPath: string,
  javaHome: string,
  packageName: string,
  activityName: string,
  onProgress?: (progress: StageProgress) => void,
  signal?: AbortSignal,
  headless = false,
  operationId?: string
) => {
  const opId = operationId || `pipeline-${Date.now()}`;
  if (operationId) {
    const registered = defaultRunner.registerOperation(opId);
    if (!registered) {
      return { success: false, error: `Concurrent operation rejected: operation ID "${opId}" is already active.`, operationId: opId };
    }
  }

  const progressListener = (p: StageProgress) => {
    if (onProgress && !signal?.aborted) {
      onProgress(p);
    }
  };

  defaultRunner.on('progress', progressListener);

  try {
    if (signal?.aborted) {
      return { success: false, error: 'Operation cancelled', operationId: opId };
    }

    if (!defaultRunner.androidHome) {
      const sdkRes = defaultRunner.discoverSdk();
      if (!sdkRes.success) {
        return { success: false, error: sdkRes.error || 'Android SDK not found', operationId: opId };
      }
    }

    // Stage 1: Start Emulator
    const startRes = await defaultRunner.startEmulator(avdName, headless, signal, opId);
    if (!startRes.success || !startRes.data) {
      return { success: false, error: startRes.error || 'Failed to start emulator', operationId: opId };
    }
    const serial = startRes.data;

    // Stage 2: Poll Boot Completion
    const bootRes = await defaultRunner.pollBootCompletion(serial, 120000, signal, opId);
    if (!bootRes.success) {
      return { success: false, error: bootRes.error || 'Boot completion timed out', operationId: opId };
    }

    // Stage 3: Build APK (using assembleDebug by default)
    const buildRes = await defaultRunner.buildApk(projectPath, javaHome, false, signal, opId);
    if (!buildRes.success || !buildRes.data) {
      return { success: false, error: buildRes.error || 'Failed to build APK', operationId: opId };
    }
    const apkPath = buildRes.data;

    // Stage 4: Install APK
    const installRes = await defaultRunner.installApk(serial, apkPath, signal, opId);
    if (!installRes.success) {
      return { success: false, error: installRes.error || 'Failed to install APK', operationId: opId };
    }

    // Stage 5: Launch App
    const launchRes = await defaultRunner.launchApp(serial, packageName, activityName, signal, opId);
    if (!launchRes.success) {
      return { success: false, error: launchRes.error || 'Failed to launch app', operationId: opId };
    }

    return { success: true, data: { serial, apkPath }, operationId: opId };
  } catch (e: any) {
    return { success: false, error: e.message || 'Pipeline error', operationId: opId };
  } finally {
    defaultRunner.unregisterOperation(opId);
    defaultRunner.off('progress', progressListener);
  }
};

export const cancelAndroidPipeline: CancelAndroidPipelineFn = (operationId: string) => {
  if (!operationId || typeof operationId !== 'string') {
    throw new Error('Operation-scoped cancellation requires a valid operationId.');
  }
  return defaultRunner.cancelOperation(operationId);
};
