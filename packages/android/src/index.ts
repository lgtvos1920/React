import { AndroidRunner } from './runner';
export type { StageProgress } from './runner';
export { AndroidRunner };

import type {
  RunPipelineOptions,
  AndroidPipelineResult,
  CommandResult,
} from '@react-native-migration/contracts';

export type { RunPipelineOptions, AndroidPipelineResult, CommandResult };

const defaultRunner = new AndroidRunner();

export const checkEnvironment = () => {
  return defaultRunner.discoverSdk();
};

export const listAvds = async (signal?: AbortSignal) => {
  if (!defaultRunner.androidHome) {
    const res = defaultRunner.discoverSdk();
    if (!res.success) {
      return { success: false, error: res.error || 'Android SDK not found', operationId: 'list-avds' };
    }
  }
  return defaultRunner.listAvds(signal);
};

export const runPipeline = (options: RunPipelineOptions): Promise<CommandResult<AndroidPipelineResult>> => {
  return defaultRunner.runPipeline(options);
};
