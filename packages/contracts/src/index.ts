export type MigrationStatus = 'pending' | 'migrated' | 'error' | 'warning';

export interface FileFinding {
  name: string;
  status: MigrationStatus;
  message?: string;
}

export interface CommandResult<T = void> {
  success: boolean;
  output?: string;
  data?: T;
  error?: string;
  operationId?: string;
}

export interface ConversionWarning {
  type:
  | 'css-class'
  | 'dom-api'
  | 'unsupported-element'
  | 'unsafe-image'
  | 'nested-text'
  | 'browser-handler';
  message: string;
  line?: number;
}

export interface ConversionResult {
  fileCount?: number;
  errorCount?: number;

  success?: boolean;
  sourceFile?: string;
  outputFile?: string;
  warnings?: ConversionWarning[];
}

export interface ProjectReport {
  framework?: 'react' | 'unknown';
  language?: 'typescript' | 'javascript' | 'mixed';

  totalFiles?: number;
  ignorableDirectories?: string[];
  malformedFiles?: string[];
  browserApisFound?: { file: string; api: string }[];
  symlinkBoundariesCrossed?: boolean;
  /** Optional analytics field: raw unweighted readiness score before heuristics */
  transparentScore?: number;

  /** Canonical readiness score (0-100) indicating migration feasibility */
  score?: number;
  files?: FileFinding[];
  logs?: string[];

  conversion?: ConversionResult;
  buildResult?: CommandResult;
}

export interface StageProgress {
  stage: string;
  status: 'running' | 'done' | 'error';
  logs?: string;
}

export interface AndroidPipelineResult {
  serial: string;
  apkPath: string;
}

export interface RunPipelineOptions {
  projectPath: string;
  outputDir?: string;
  avdName?: string;
  javaHome?: string;
  packageName?: string;
  activityName?: string;
  headless?: boolean;
  operationId: string;
  onProgress?: (progress: StageProgress) => void;
  signal?: AbortSignal;
}

export type CheckEnvironmentFn = () => CommandResult<string>;
export type ListAvdsFn = (signal?: AbortSignal) => Promise<CommandResult<string[]>>;
export type RunAndroidPipelineFn = (
  avdName: string,
  projectPath: string,
  javaHome: string,
  packageName: string,
  activityName: string,
  onProgress?: (progress: StageProgress) => void,
  signal?: AbortSignal,
  headless?: boolean,
  operationId?: string
) => Promise<CommandResult<AndroidPipelineResult>>;
export type RunPipelineFn = (options: RunPipelineOptions) => Promise<CommandResult<AndroidPipelineResult>>;
export type CancelPipelineFn = (operationId: string) => boolean;
export type CancelAndroidPipelineFn = (operationId: string) => boolean;

