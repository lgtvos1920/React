import type { ProjectReport, ConversionResult } from '@react-native-migration/contracts'

export interface MigrationApi {
  selectProject: () => Promise<{ success: boolean; data?: { id: string; name: string; path: string }[]; error?: string }>;
  scanProject: (operationId: string, projectId: string, simulateFailure: boolean) => Promise<{ success: boolean; data?: ProjectReport; error?: string }>;
  convertProject: () => Promise<{ success: boolean; data?: ConversionResult; error?: string }>;
  cancelOperation: (operationId: string) => Promise<{ success: boolean; error?: string }>;
  copyText: (text: string) => Promise<{ success: boolean; error?: string }>;
  onProgress: (callback: (data: { operationId: string, progress: number, message: string }) => void) => () => void;
}

declare global {
  interface Window {
    migration: MigrationApi;
  }
}
