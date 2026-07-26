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
    type: 'css-class' | 'dom-api' | 'unsupported-element' | 'unsafe-image' | 'nested-text' | 'browser-handler';
    message: string;
    line?: number;
}
export interface ConversionResult {
    success?: boolean;
    sourceFile?: string;
    outputFile?: string;
    warnings?: ConversionWarning[];
}
export interface ProjectReport {
    /** Canonical readiness score */
    score?: number;
    /** Canonical list of file findings */
    files?: FileFinding[];
    /** Execution logs */
    logs?: string[];
    /** Analytic: framework type */
    framework?: 'react' | 'unknown';
    /** Analytic: language type */
    language?: 'typescript' | 'javascript' | 'mixed';
    /** Analytic: total number of files scanned */
    totalFiles?: number;
    /** Analytic: directories that were safely ignored */
    ignorableDirectories?: string[];
    /** Analytic: malformed or unparseable files */
    malformedFiles?: string[];
    /** Analytic: browser-specific APIs found */
    browserApisFound?: {
        file: string;
        api: string;
    }[];
    /** Analytic: indicates if symlink boundaries were crossed */
    symlinkBoundariesCrossed?: boolean;
    /** Analytic: transparent score calculated independently */
    transparentScore?: number;
    /** Legacy fields (optional) */
    conversion?: ConversionResult;
    buildResult?: CommandResult<any>;
}
export interface AndroidPipelineResult {
    report: ProjectReport;
    conversion: ConversionResult;
    serial: string;
    generatedOutputDirectory: string;
    apkPath: string;
}
export interface StageProgress {
    stage: string;
    status: 'running' | 'done' | 'error';
    logs?: string;
}
export interface RunPipelineOptions {
    operationId: string;
    canonicalProjectPath: string;
    generatedOutputPath: string;
    selectedAvd: string;
    javaHome: string;
    packageName: string;
    activityName: string;
    visibleEmulator: boolean;
    signal?: AbortSignal;
    onProgress?: (progress: StageProgress) => void;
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
export type RunAndroidPipelineFn = (avdName: string, projectPath: string, javaHome: string, packageName: string, activityName: string, onProgress?: (progress: StageProgress) => void, signal?: AbortSignal, headless?: boolean, operationId?: string) => Promise<CommandResult<AndroidPipelineResult>>;
export type RunPipelineFn = (options: RunPipelineOptions) => Promise<CommandResult<AndroidPipelineResult>>;
export type CancelPipelineFn = (operationId: string) => boolean;
export type CancelAndroidPipelineFn = (operationId: string) => boolean;
