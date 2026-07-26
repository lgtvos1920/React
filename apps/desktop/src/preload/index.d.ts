import type { ProjectReport, ConversionResult } from '@react-native-migration/contracts'

export interface MigrationApi {
  checkEnvironment?: () => Promise<{ success: boolean; data?: any; error?: string }>;
  listAvds?: () => Promise<{ success: boolean; data?: any[]; error?: string }>;
  selectProject: () => Promise<{ success: boolean; data?: { id: string; name: string; path: string }[]; error?: string }>;
  startPipeline: (operationId: string, projectId: string, simulateFailure: boolean) => Promise<{ success: boolean; data?: ProjectReport; error?: string }>;
  scanProject?: (operationId: string, projectId: string, simulateFailure: boolean) => Promise<{ success: boolean; data?: ProjectReport; error?: string }>;
  convertProject?: () => Promise<{ success: boolean; data?: ConversionResult; error?: string }>;
  cancelOperation: (operationId: string) => Promise<{ success: boolean; error?: string }>;
  openOutputFolder?: (folderPath: string) => Promise<{ success: boolean; error?: string }>;
  copyText?: (text: string) => Promise<{ success: boolean; error?: string }>;
  onProgress: (callback: (data: { operationId: string, progress: number, message: string }) => void) => () => void;
}

declare global {
  interface Window {
    migration: MigrationApi;
  }
}
