export type MigrationStatus = 'pending' | 'migrated' | 'error' | 'warning';
export interface FileFinding {
    name: string;
    status: MigrationStatus;
    message?: string;
}
export interface CommandResult {
    success: boolean;
    output: string;
}
export interface ConversionResult {
    fileCount: number;
    errorCount: number;
}
export interface ProjectReport {
    score: number;
    files: FileFinding[];
    logs: string[];
    conversion?: ConversionResult;
    buildResult?: CommandResult;
}
