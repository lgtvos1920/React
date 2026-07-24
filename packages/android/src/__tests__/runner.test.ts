import { AndroidRunner } from '../runner';
import child_process from 'child_process';
import fs from 'fs';

jest.mock('child_process');
jest.mock('fs');

describe('AndroidRunner', () => {
  let runner: AndroidRunner;

  beforeEach(() => {
    runner = new AndroidRunner();
    runner.androidHome = 'C:\\Android';
    jest.clearAllMocks();
  });

  it('validates AVD names on start', async () => {
    const res = await runner.startEmulator('invalid name!');
    expect(res.success).toBe(false);
    expect(res.error).toBe('Invalid AVD name');
    expect(child_process.spawn).not.toHaveBeenCalled();
  });

  it('validates package names on launch', async () => {
    const res = await runner.launchApp('com.invalid!package', '.MainActivity');
    expect(res.success).toBe(false);
    expect(res.error).toBe('Invalid package name');
    expect(child_process.spawn).not.toHaveBeenCalled();
  });

  it('checks for APK existence before install', async () => {
    (fs.existsSync as jest.Mock).mockReturnValue(false);
    const res = await runner.installApk('C:\\nonexistent.apk');
    expect(res.success).toBe(false);
    expect(res.error).toBe('Invalid APK path');
  });

  it('spawns adb with shell: false', async () => {
    (fs.existsSync as jest.Mock).mockReturnValue(true);
    
    // Mock the runSafeCommand spawn
    const mockSpawn = {
      stdout: { on: jest.fn() },
      stderr: { on: jest.fn() },
      on: jest.fn((event, cb) => {
        if (event === 'close') cb(0);
      }),
      kill: jest.fn()
    };
    (child_process.spawn as jest.Mock).mockReturnValue(mockSpawn);

    const res = await runner.installApk('C:\\test.apk');
    expect(res.success).toBe(true);
    expect(child_process.spawn).toHaveBeenCalledWith(
      'C:\\Android\\platform-tools\\adb.exe',
      ['install', '-r', 'C:\\test.apk'],
      expect.objectContaining({ shell: false })
    );
  });
});
