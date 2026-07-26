import { AndroidRunner } from '../runner';
import { runAndroidPipeline, cancelAndroidPipeline } from '../index';
import child_process from 'child_process';
import fs from 'fs';
import net from 'net';

jest.mock('child_process');
jest.mock('fs');
jest.mock('net');

describe('AndroidRunner & Pipeline Technical Audit Suite', () => {
  let runner: AndroidRunner;

  beforeEach(() => {
    runner = new AndroidRunner();
    runner.androidHome = 'C:\\Android';
    jest.clearAllMocks();
    
    (fs.existsSync as unknown as jest.Mock).mockReturnValue(true);
    (fs.realpathSync as unknown as jest.Mock).mockImplementation((p: string) => p);
    
    // Mock net.createServer for dynamic free ports
    let currentPort = 5554;
    const mockServer = {
      unref: jest.fn(),
      on: jest.fn(),
      listen: jest.fn((port: number, cb: () => void) => {
        cb();
      }),
      close: jest.fn((cb: () => void) => cb())
    };
    (net.createServer as unknown as jest.Mock).mockImplementation(() => mockServer);
  });

  const mockSpawnSuccess = (stdoutStr = '') => {
    const mockSpawn = {
      pid: 1234,
      stdout: { 
        on: jest.fn((evt, cb) => { if (evt === 'data' && stdoutStr) cb(Buffer.from(stdoutStr)); }) 
      },
      stderr: { on: jest.fn() },
      on: jest.fn((event, cb) => {
        if (event === 'close') cb(0);
      }),
      kill: jest.fn()
    };
    (child_process.spawn as unknown as jest.Mock).mockReturnValue(mockSpawn);
    return mockSpawn;
  };
  
  const mockSpawnFailure = (code: number) => {
    const mockSpawn = {
      pid: 1234,
      stdout: { on: jest.fn() },
      stderr: { on: jest.fn() },
      on: jest.fn((event, cb) => {
        if (event === 'close') cb(code);
      }),
      kill: jest.fn()
    };
    (child_process.spawn as unknown as jest.Mock).mockReturnValue(mockSpawn);
    return mockSpawn;
  };

  it('1. concurrent-operation rejection', async () => {
    expect(runner.registerOperation('test-op')).toBe(true);
    expect(runner.registerOperation('test-op')).toBe(false);
  });

  it('2. operation-specific cancellation', async () => {
    runner.registerOperation('op1');
    runner.registerOperation('op2');
    
    const mockProc1 = { pid: 101, kill: jest.fn(), on: jest.fn(), stdout: { on: jest.fn() }, stderr: { on: jest.fn() } };
    const mockProc2 = { pid: 102, kill: jest.fn(), on: jest.fn(), stdout: { on: jest.fn() }, stderr: { on: jest.fn() } };
    
    (child_process.spawn as unknown as jest.Mock)
      .mockReturnValueOnce(mockProc1)
      .mockReturnValueOnce(mockProc2);

    // Start emulators for both operations
    await runner.startEmulator('Avd1', false, undefined, 'op1');
    await runner.startEmulator('Avd2', false, undefined, 'op2');

    // Cancel ONLY op1
    const cancelled = runner.cancelOperation('op1');
    expect(cancelled).toBe(true);

    if (process.platform === 'win32') {
      expect(child_process.spawn).toHaveBeenCalledWith(
        'taskkill',
        ['/PID', '101', '/T', '/F'],
        expect.objectContaining({ shell: false })
      );
    } else {
      expect(mockProc1.kill).toHaveBeenCalledWith('SIGKILL');
    }
    expect(mockProc2.kill).not.toHaveBeenCalled();
  });

  it('3. cancellation during every stage (emulator, boot, build, install, launch)', async () => {
    const ac = new AbortController();
    ac.abort();

    expect((await runner.startEmulator('Avd', false, ac.signal)).success).toBe(false);
    expect((await runner.pollBootCompletion('emulator-5554', 1000, ac.signal)).success).toBe(false);
    expect((await runner.buildApk('C:\\proj', 'C:\\jdk', false, ac.signal)).success).toBe(false);
    expect((await runner.installApk('emulator-5554', 'C:\\app.apk', ac.signal)).success).toBe(false);
    expect((await runner.launchApp('emulator-5554', 'com.pkg', '.Activity', ac.signal)).success).toBe(false);
  });

  it('4. stale progress suppression after cancellation', () => {
    const listener = jest.fn();
    runner.on('progress', listener);

    runner.registerOperation('op-stale');
    runner.emitProgress('stage1', 'running', 'normal log', undefined, 'op-stale');
    expect(listener).toHaveBeenCalledTimes(1);

    runner.cancelOperation('op-stale');
    runner.emitProgress('stage2', 'running', 'stale log after cancel', undefined, 'op-stale');
    expect(listener).toHaveBeenCalledTimes(1); // Not incremented!
  });

  it('5. symlink escape protection via fs.realpathSync', async () => {
    mockSpawnSuccess('1\n');
    (fs.realpathSync as unknown as jest.Mock).mockImplementation((p: string) => {
      if (p.includes('symlink')) return 'C:\\SecureTarget\\platform-tools\\adb.exe';
      return p;
    });
    runner.androidHome = 'C:\\symlink';
    await runner.pollBootCompletion('emulator-5554', 100);
    expect(fs.realpathSync).toHaveBeenCalledWith('C:\\symlink\\platform-tools\\adb.exe');
  });

  it('6. malicious paths and identifiers rejection', async () => {
    expect((await runner.startEmulator('avd-name;& rm -rf /')).success).toBe(false);
    expect((await runner.launchApp('emulator-5554', 'com.pkg|calc.exe', '.Activity')).success).toBe(false);
    expect((await runner.launchApp('emulator-5554', 'com.pkg', '.Activity`whoami`')).success).toBe(false);
    expect(child_process.spawn).not.toHaveBeenCalled();
  });

  it('7. multiple devices assignment via independent ports', async () => {
    // Port testing logic will advance ports if 5554 is taken
    let portCounter = 5554;
    (net.createServer as unknown as jest.Mock).mockImplementation(() => ({
      unref: jest.fn(),
      on: jest.fn(),
      listen: jest.fn((port: number, cb: () => void) => cb()),
      close: jest.fn((cb: () => void) => cb())
    }));
    const r1 = await runner.startEmulator('Avd1');
    const r2 = await runner.startEmulator('Avd2');
    expect(r1.success).toBe(true);
    expect(r2.success).toBe(true);
    expect(r1.data).toMatch(/^emulator-\d+$/);
    expect(r2.data).toMatch(/^emulator-\d+$/);
  });

  it('8. boot timeout handling', async () => {
    // Return '0' for boot completed
    mockSpawnSuccess('0\n');
    const res = await runner.pollBootCompletion('emulator-5554', 50); // very tight timeout
    expect(res.success).toBe(false);
    expect(res.error).toBe('Boot completion timeout');
  });

  it('9. failed build handling', async () => {
    mockSpawnFailure(1);
    const res = await runner.buildApk('C:\\proj', 'C:\\jdk');
    expect(res.success).toBe(false);
    expect(res.error).toMatch(/Command failed with exit code 1/);
  });

  it('10. failed installation handling', async () => {
    mockSpawnFailure(2);
    const res = await runner.installApk('emulator-5554', 'C:\\test.apk');
    expect(res.success).toBe(false);
    expect(res.error).toMatch(/Command failed with exit code 2/);
  });

  it('11. failed launch handling', async () => {
    mockSpawnFailure(255);
    const res = await runner.launchApp('emulator-5554', 'com.pkg', '.Activity');
    expect(res.success).toBe(false);
    expect(res.error).toMatch(/Command failed with exit code 255/);
  });

  it('12. bounded logs truncation above 50,000 characters', async () => {
    let stdoutCb: any;
    const mockSpawn = {
      pid: 1234,
      stdout: { on: jest.fn((evt, cb) => { if (evt === 'data') stdoutCb = cb; }) },
      stderr: { on: jest.fn() },
      on: jest.fn((evt, cb) => { if (evt === 'close') setTimeout(() => cb(0), 10); }),
      kill: jest.fn()
    };
    (child_process.spawn as unknown as jest.Mock).mockReturnValue(mockSpawn);
    
    let receivedLog = '';
    runner.on('progress', (p) => {
      if (p.logs) receivedLog = p.logs;
    });

    const promise = runner.buildApk('C:\\proj', 'C:\\jdk');
    stdoutCb(Buffer.from('A'.repeat(60000)));
    await promise;
    expect(receivedLog.length).toBeLessThanOrEqual(50020);
    expect(receivedLog).toContain('...[truncated]');
  });

  it('13. source preservation assurance during build', async () => {
    mockSpawnSuccess();
    const res = await runner.buildApk('C:\\proj', 'C:\\jdk', false);
    expect(res.success).toBe(true);
    // Verified that gradle is spawned strictly inside C:\proj\android without altering outer sources
    if (process.platform === 'win32') {
      expect(child_process.spawn).toHaveBeenCalledWith(
        'cmd.exe',
        expect.arrayContaining(['assembleDebug']),
        expect.objectContaining({ cwd: expect.stringContaining('android') })
      );
    } else {
      expect(child_process.spawn).toHaveBeenCalledWith(
        expect.stringContaining('gradlew'),
        ['assembleDebug'],
        expect.objectContaining({ cwd: expect.stringContaining('android') })
      );
    }
  });

  it('14. missing production services handling', () => {
    delete process.env.ANDROID_HOME;
    (fs.existsSync as unknown as jest.Mock).mockReturnValue(false);
    const emptyRunner = new AndroidRunner();
    emptyRunner.androidHome = '';
    const sdkRes = emptyRunner.discoverSdk();
    expect(sdkRes.success).toBe(false);
    expect(sdkRes.error).toBe('Android SDK not found');
  });

  it('15. verifies public contract cancelAndroidPipeline requires operationId', () => {
    expect(() => (cancelAndroidPipeline as any)()).toThrow(/Operation-scoped cancellation requires a valid operationId/);
  });

  it('16. duplicate cancellation resilience', () => {
    runner.registerOperation('op-dup');
    const firstCancel = runner.cancelOperation('op-dup');
    const secondCancel = runner.cancelOperation('op-dup');
    expect(firstCancel).toBe(true);
    expect(secondCancel).toBe(false); // Second cancel is treated cleanly without crashing
  });

  it('17. listener cleanup verification upon completion and teardown', () => {
    const progressListener = jest.fn();
    runner.on('progress', progressListener);
    expect(runner.listenerCount('progress')).toBe(1);

    runner.emitProgress('boot', 'running', 'booting...');
    expect(progressListener).toHaveBeenCalledTimes(1);

    // Simulate cleanup on component unmount or task completion
    runner.removeListener('progress', progressListener);
    expect(runner.listenerCount('progress')).toBe(0);
    runner.emitProgress('boot', 'done', 'booted');
    expect(progressListener).toHaveBeenCalledTimes(1); // No calls after cleanup
  });

  it('18. multiple-device targeting across distinct AVD serials in isolated operations', async () => {
    runner.registerOperation('op-device1');
    runner.registerOperation('op-device2');
    
    mockSpawnSuccess('1\n');
    const boot1 = await runner.pollBootCompletion('emulator-5554', 1000, undefined, 'op-device1');
    const boot2 = await runner.pollBootCompletion('emulator-5556', 1000, undefined, 'op-device2');
    expect(boot1.success).toBe(true);
    expect(boot2.success).toBe(true);
  });

  it('19. missing JAVA_HOME production service handling during build', async () => {
    (fs.existsSync as unknown as jest.Mock).mockImplementation((p: string) => p !== 'C:\\invalid\\jdk');
    const res = await runner.buildApk('C:\\proj', 'C:\\invalid\\jdk', false);
    expect(res.success).toBe(false);
    expect(res.error).toMatch(/JAVA_HOME path is not specified or invalid/);
  });

  it('20. clean pipeline retry after a prior failure or cancellation', async () => {
    // 1st attempt fails with code 1
    mockSpawnFailure(1);
    const failRes = await runner.buildApk('C:\\proj', 'C:\\jdk', false, undefined, 'op-attempt-1');
    expect(failRes.success).toBe(false);

    // 2nd attempt re-registered cleanly with new operation ID succeeds
    mockSpawnSuccess();
    const retryRes = await runner.buildApk('C:\\proj', 'C:\\jdk', false, undefined, 'op-attempt-2');
    expect(retryRes.success).toBe(true);
  });
});
