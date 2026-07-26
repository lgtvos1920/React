import fs from 'fs';
import path from 'path';
import { ProjectReport, CommandResult } from '@react-native-migration/contracts';

const IGNORED_DIRS = ['node_modules', '.git', 'build', 'dist', 'out'];
const BROWSER_APIS = ['window', 'document', 'localStorage', 'sessionStorage', 'navigator'];

export function scanProject(projectDir: string, options?: { signal?: AbortSignal }): CommandResult<ProjectReport> {
  const result = {
    framework: 'unknown' as 'react' | 'unknown',
    language: 'mixed' as 'typescript' | 'javascript' | 'mixed',
    totalFiles: 0,
    ignorableDirectories: [] as string[],
    malformedFiles: [] as string[],
    browserApisFound: [] as { file: string; api: string }[],
    symlinkBoundariesCrossed: false,
    score: 100,
    transparentScore: 100
  };

  let hasTs = false;
  let hasJs = false;
  let hasReact = false;

  function walk(dir: string) {
    if (options?.signal?.aborted) {
      throw new Error('Scan cancelled by operation signal');
    }
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch (err) {
      return;
    }

    for (const entry of entries) {
      if (options?.signal?.aborted) {
        throw new Error('Scan cancelled by operation signal');
      }
      const fullPath = path.join(dir, entry.name);
      
      if (entry.isSymbolicLink()) {
        result.symlinkBoundariesCrossed = true;
        continue;
      }

      if (entry.isDirectory()) {
        if (IGNORED_DIRS.includes(entry.name)) {
          result.ignorableDirectories.push(fullPath);
          continue;
        }
        walk(fullPath);
      } else if (entry.isFile()) {
        if (!/\.(js|jsx|ts|tsx)$/.test(entry.name)) {
          continue;
        }

        result.totalFiles++;

        if (entry.name.endsWith('.ts') || entry.name.endsWith('.tsx')) hasTs = true;
        if (entry.name.endsWith('.js') || entry.name.endsWith('.jsx')) hasJs = true;

        let content = '';
        try {
          content = fs.readFileSync(fullPath, 'utf8');
          require('@babel/parser').parse(content, { sourceType: 'module', plugins: ['jsx', 'typescript'] });
        } catch (e) {
          result.malformedFiles.push(fullPath);
          continue;
        }

        if (content.includes('from \'react\'') || content.includes('from "react"') || content.includes('require(\'react\')')) {
          hasReact = true;
        }

        for (const api of BROWSER_APIS) {
          if (new RegExp(`\\b${api}\\b`).test(content)) {
            result.browserApisFound.push({ file: fullPath, api });
          }
        }
      }
    }
  }

  try {
    const stats = fs.statSync(projectDir);
    if (!stats.isDirectory()) {
      return { success: false, error: 'Path is not a directory', operationId: 'scan' };
    }
    walk(projectDir);
  } catch (err: any) {
    return { success: false, error: err.message, operationId: 'scan' };
  }

  if (hasReact) result.framework = 'react';
  
  if (hasTs && !hasJs) result.language = 'typescript';
  else if (!hasTs && hasJs) result.language = 'javascript';
  else result.language = 'mixed';

  const penalty = (result.browserApisFound.length * 5) + (result.malformedFiles.length * 10);
  result.transparentScore = Math.max(0, 100 - penalty);
  result.score = result.transparentScore;

  return { success: true, data: result, operationId: 'scan' };
}
