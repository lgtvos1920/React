import type { ProjectReport } from '@migration-project/contracts'

export interface MigrationApi {
  getProjects: () => Promise<{ id: string; name: string; path: string }[]>;
  runMigration: (projectId: string, simulateFailure: boolean) => Promise<{ success: boolean; score?: number; error?: string }>;
  getScanResults: () => Promise<ProjectReport>;
  copyText: (text: string) => Promise<boolean>;
}

declare global {
  interface Window {
    migration: MigrationApi;
  }
}
