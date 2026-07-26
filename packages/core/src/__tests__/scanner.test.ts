import fs from 'fs';
import path from 'path';
import { scanProject } from '../scanner';

describe('Scanner', () => {
  const testDir = path.join(__dirname, 'test-project');

  beforeAll(() => {
    fs.mkdirSync(testDir, { recursive: true });
    fs.writeFileSync(path.join(testDir, 'index.tsx'), 'import React from "react";\nconsole.log(window.location);');
    fs.writeFileSync(path.join(testDir, 'malformed.js'), 'function () {');

    fs.mkdirSync(path.join(testDir, 'node_modules'), { recursive: true });
    fs.writeFileSync(path.join(testDir, 'node_modules', 'ignored.js'), 'console.log("ignored");');
  });

  afterAll(() => {
    fs.rmSync(testDir, { recursive: true, force: true });
  });

  it('scans a project correctly', () => {
    const res = scanProject(testDir);
    expect(res.success).toBe(true);
    if (!res.success) return;

    expect(res.data?.framework).toBe('react');
    expect(res.data?.language).toBe('mixed');
    expect(res.data?.totalFiles).toBe(2);
    expect(res.data?.ignorableDirectories?.length).toBe(1);
    expect(res.data?.malformedFiles?.length).toBe(1);
    expect(res.data?.browserApisFound?.length).toBe(1);
    expect(res.data?.browserApisFound?.[0]?.api).toBe('window');
    expect(res.data?.transparentScore).toBe(85); // 100 - (1 * 5) - (1 * 10)
  });

  it('supports operation cancellation via AbortSignal', () => {
    const ac = new AbortController();
    ac.abort();
    const res = scanProject(testDir, { signal: ac.signal });
    expect(res.success).toBe(false);
    expect(res.error).toContain('Scan cancelled by operation signal');
  });
});
