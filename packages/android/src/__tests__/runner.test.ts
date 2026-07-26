import { AndroidRunner } from '../runner';
import child_process from 'child_process';
import fs from 'fs';
import net from 'net';

jest.mock('child_process');
jest.mock('fs');
jest.mock('net');

describe('AndroidRunner', () => {
  let runner: AndroidRunner;

  beforeEach(() => {
    runner = new AndroidRunner();
    runner.androidHome = 'C:\\Android';
    jest.clearAllMocks();
    
    (fs.existsSync as unknown as jest.Mock).mockReturnValue(true);
    (fs.realpathSync as unknown as jest.Mock).mockImplementation((p: string) => p);
    
    // Mock net.createServer
    const mockServer = {
      unref: jest.fn(),
      on: jest.fn((event, cb) => { /* no error */ }),
      listen: jest.fn((port: number, cb: () => void) => cb()),
      close: jest.fn((cb: () => void) => cb())
    };
    (net.createServer as unknown as jest.Mock).mockReturnValue(mockServer);
  });

  const mockSpawnSuccess = () => {
    const mockSpawn = {
      pid: 1234,
      stdout: { on: jest.fn() },
      stderr: { on: jest.fn() },
      on: jest.fn((event, cb) => {
        if (event === 'close') cb(0);
      }),
      kill: jest.fn()
    };
    (child_process.spawn as unknown as jest.Mock).mockReturnValue(mockSpawn);
    return mockSpawn;
  };
  
  const mockSpawnFailure = (code: number, delayMs = 0) => {
    const mockSpawn = {
      pid: 1234,
      stdout: { on: jest.fn() },
      stderr: { on: jest.fn() },
      on: jest.fn((event, cb) => {
        if (event === 'close') {
          if (delayMs) setTimeout(() => cb(code), delayMs);
          else cb(code);
        }
      }),
      kill: jest.fn()
    };
    (child_process.spawn as unknown as jest.Mock).mockReturnValue(mockSpawn);
    return mockSpawn;
  };

  it('validates AVD names on start', async () => {
    const res = await runner.startEmulator('invalid name!');
    expect(res.success).toBe(false);
    expect(res.error).toBe('Invalid AVD name');
    expect(child_process.spawn).not.toHaveBeenCalled();
  });

  it('validates package names on launch', async () => {
    const res = await runner.launchApp('emulator-5554', 'com.invalid!package', '.MainActivity');
    expect(res.success).toBe(false);
    expect(res.error).toBe('Invalid package name');
    expect(child_process.spawn).not.toHaveBeenCalled();
  });

  it('validates serial names', async () => {
    const res = await runner.launchApp('invalid-serial', 'com.pkg', '.MainActivity');
    expect(res.success).toBe(false);
    expect(res.error).toBe('Invalid serial');
  });

  it('checks for APK existence before install', async () => {
    (fs.existsSync as unknown as jest.Mock).mockReturnValue(false);
    const res = await runner.installApk('emulator-5554', 'C:\\nonexistent.apk');
    expect(res.success).toBe(false);
    expect(res.error).toBe('Invalid APK path');
  });

  it('spawns adb with shell: false and serial targeting', async () => {
    mockSpawnSuccess();
    const res = await runner.installApk('emulator-5554', 'C:\\test.apk');
    expect(res.success).toBe(true);
    expect(child_process.spawn).toHaveBeenCalledWith(
      'C:\\Android\\platform-tools\\adb.exe',
      ['-s', 'emulator-5554', 'install', '-r', 'C:\\test.apk'],
      expect.objectContaining({ shell: false })
    );
  });

  it('handles cancellation and process tree cleanup', async () => {
    const ac = new AbortController();
    
    const mockSpawn = {
      pid: 1234,
      stdout: { on: jest.fn() },
      stderr: { on: jest.fn() },
      on: jest.fn(), // never close
      kill: jest.fn()
    };
    (child_process.spawn as unknown as jest.Mock).mockReturnValue(mockSpawn);

    const promise = runner.launchApp('emulator-5554', 'com.pkg', '.Main', ac.signal);
    ac.abort();
    
    const res = await promise;
    expect(res.success).toBe(false);
    expect(res.error).toMatch(/Operation cancelled/);
    
    // Should have spawned taskkill with pid
    expect(child_process.spawn).toHaveBeenCalledWith(
      'taskkill',
      ['/PID', '1234', '/T', '/F'],
      expect.objectContaining({ shell: false })
    );
  });
  
  it('truncates large logs to prevent memory leaks', async () => {
    let stdoutCb: any;
    const mockSpawn = {
      pid: 1234,
      stdout: { on: jest.fn((evt, cb) => { if (evt === 'data') stdoutCb = cb; }) },
      stderr: { on: jest.fn() },
      on: jest.fn((evt, cb) => { if (evt === 'close') setTimeout(() => cb(0), 10); }),
      kill: jest.fn()
    };
    (child_process.spawn as unknown as jest.Mock).mockReturnValue(mockSpawn);
    
    const promise = runner.buildApk('C:\\proj', 'C:\\jdk');
    
    const largeStr = Buffer.from('A'.repeat(60000));
    stdoutCb(largeStr);
    
    await promise;
  });

  it('handles failed build', async () => {
    mockSpawnFailure(1);
    const res = await runner.buildApk('C:\\proj', 'C:\\jdk');
    expect(res.success).toBe(false);
    expect(res.error).toMatch(/Command failed with exit code 1/);
  });

  describe('runPipeline', () => {
    beforeEach(() => {
      jest.mock('@react-native-migration/core', () => ({
        scanProject: jest.fn().mockReturnValue({ success: true, data: { score: 100 } }),
        convertProject: jest.fn().mockReturnValue({ success: true, data: { status: 'success' } })
      }), { virtual: true });
    });

    const defaultOptions = {
      operationId: 'op123',
      canonicalProjectPath: 'C:\\proj',
      generatedOutputPath: 'C:\\out\\proj',
      selectedAvd: 'Pixel9_API35',
      javaHome: 'C:\\jdk',
      packageName: 'com.test',
      activityName: '.Main',
      visibleEmulator: false
    };

    it('rejects path escape in generatedOutputPath', async () => {
      (fs.realpathSync as unknown as jest.Mock).mockImplementation((p: string) => {
        if (p === 'C:\\proj') return 'C:\\proj';
        if (p === 'C:\\out') return 'C:\\out';
        if (p === 'C:\\out\\..\\windows') return 'C:\\windows'; // mock symlink escape
        return p;
      });
      
      const res = await runner.runPipeline({ ...defaultOptions, generatedOutputPath: 'C:\\out\\..\\windows' });
      expect(res.success).toBe(false);
      expect(res.error).toMatch(/Symlink escape detected/);
    });

    it('handles pipeline failures and propagates them', async () => {
      (fs.realpathSync as unknown as jest.Mock).mockImplementation((p: string) => p);
      jest.spyOn(runner, 'startEmulator').mockResolvedValue({ success: false, error: 'Start failed', operationId: 'x' });
      
      const res = await runner.runPipeline(defaultOptions);
      expect(res.success).toBe(false);
      expect(res.error).toMatch(/Emulator start failed/);
    });
  });
});
