import { spawn, ChildProcess } from 'child_process';
import path from 'path';
import fs from 'fs';
import { EventEmitter } from 'events';
import { CommandResult } from '@react-native-migration/contracts';
import net from 'net';

export interface StageProgress {
  stage: string;
  status: 'running' | 'done' | 'error';
  logs?: string;
}

export class AndroidRunner extends EventEmitter {
  private activeProcesses: Set<ChildProcess> = new Set();
  public androidHome: string = '';

  constructor() {
    super();
  }

  public emitProgress(stage: string, status: 'running' | 'done' | 'error', logs?: string, signal?: AbortSignal) {
    if (signal?.aborted) return;
    this.emit('progress', { stage, status, logs });
  }



  private async isPortFree(port: number): Promise<boolean> {
    return new Promise((resolve) => {
      const server = net.createServer();
      server.unref();
      server.on('error', () => resolve(false));
      server.listen(port, () => {
        server.close(() => resolve(true));
      });
    });
  }

  private async getFreeEmulatorPort(): Promise<number> {
    for (let port = 5554; port <= 5584; port += 2) {
      if (await this.isPortFree(port) && await this.isPortFree(port + 1)) {
        return port;
      }
    }
    throw new Error('No free emulator ports found (5554-5584)');
  }

  private async runSafeCommand(
    executable: string, 
    args: string[], 
    cwd?: string, 
    env?: NodeJS.ProcessEnv,
    stage?: string,
    signal?: AbortSignal
  ): Promise<{ stdout: string, stderr: string }> {
    return new Promise((resolve, reject) => {
      if (signal?.aborted) return reject(new Error('Operation cancelled'));
      
      if (stage) this.emitProgress(stage, 'running', `> ${executable} ${args.join(' ')}\n`, signal);

      let spawnExe = executable;
      let spawnArgs = args;
      if (process.platform === 'win32' && executable.endsWith('.bat')) {
        spawnExe = 'cmd.exe';
        spawnArgs = ['/c', executable, ...args];
      }

      const cp = spawn(spawnExe, spawnArgs, { shell: false, cwd, env: { ...process.env, ...env } });
      this.activeProcesses.add(cp);

      const onAbort = () => {
        if (cp.pid) {
          if (process.platform === 'win32') {
            spawn('taskkill', ['/PID', cp.pid.toString(), '/T', '/F'], { shell: false });
          } else {
            cp.kill('SIGKILL');
          }
        }
        reject(new Error('Operation cancelled'));
      };

      if (signal) {
        signal.addEventListener('abort', onAbort);
      }

      let stdout = '';
      let stderr = '';

      cp.stdout.on('data', (data) => {
        if (signal?.aborted) return;
        const text = data.toString();
        stdout += text;
        if (stdout.length > 50000) stdout = '...[truncated]\n' + stdout.slice(-49000);
        if (stage) this.emitProgress(stage, 'running', text, signal);
      });

      cp.stderr.on('data', (data) => {
        if (signal?.aborted) return;
        const text = data.toString();
        stderr += text;
        if (stderr.length > 50000) stderr = '...[truncated]\n' + stderr.slice(-49000);
        if (stage) this.emitProgress(stage, 'running', text, signal);
      });

      cp.on('error', (err) => {
        this.activeProcesses.delete(cp);
        if (signal) signal.removeEventListener('abort', onAbort);
        if (signal?.aborted) return;
        if (stage) this.emitProgress(stage, 'error', err.message, signal);
        reject(err);
      });

      cp.on('close', (code) => {
        this.activeProcesses.delete(cp);
        if (signal) signal.removeEventListener('abort', onAbort);
        if (signal?.aborted) return;
        if (code === 0) {
          if (stage) this.emitProgress(stage, 'done', undefined, signal);
          resolve({ stdout, stderr });
        } else {
          const msg = `Command failed with exit code ${code}\nStderr:\n${stderr}`;
          if (stage) this.emitProgress(stage, 'error', msg, signal);
          reject(new Error(msg));
        }
      });
    });
  }

  public discoverSdk(): CommandResult<string> {
    const defaultPaths = [
      process.env.ANDROID_HOME,
      'C:\\Android',
      path.join(process.env.LOCALAPPDATA || '', 'Android', 'Sdk')
    ];
    for (const p of defaultPaths) {
      if (p && fs.existsSync(path.join(p, 'platform-tools', 'adb.exe'))) {
        this.androidHome = fs.realpathSync(p);
        return { success: true, data: this.androidHome, operationId: 'discover-sdk' };
      }
    }
    return { success: false, error: 'Android SDK not found', operationId: 'discover-sdk' };
  }

  public async listAvds(signal?: AbortSignal): Promise<CommandResult<string[]>> {
    try {
      const emulatorPath = fs.realpathSync(path.join(this.androidHome, 'emulator', 'emulator.exe'));
      const { stdout } = await this.runSafeCommand(
        emulatorPath,
        ['-list-avds'],
        undefined, undefined, undefined, signal
      );
      const avds = stdout.split('\n').map(s => s.trim()).filter(Boolean);
      return { success: true, data: avds, operationId: 'list-avds' };
    } catch (e: any) {
      return { success: false, error: e.message, operationId: 'list-avds' };
    }
  }

  public async startEmulator(avdName: string, headless = false, signal?: AbortSignal): Promise<CommandResult<string>> {
    if (!/^[a-zA-Z0-9_.-]+$/.test(avdName)) {
      return { success: false, error: 'Invalid AVD name', operationId: 'start-emulator' };
    }
    try {
      if (signal?.aborted) return { success: false, error: 'Operation cancelled', operationId: 'start-emulator' };
      
      const port = await this.getFreeEmulatorPort();
      const serial = `emulator-${port}`;
      const emulatorPath = fs.realpathSync(path.join(this.androidHome, 'emulator', 'emulator.exe'));
      
      const args = ['-avd', avdName, '-port', port.toString(), '-no-snapshot-load'];
      if (headless) args.push('-no-window');
      
      this.emitProgress('emulator-startup', 'running', `Starting ${avdName} on ${serial}...\n`, signal);
      
      const cp = spawn(emulatorPath, args, { shell: false });
      this.activeProcesses.add(cp);
      
      const onAbort = () => {
        if (cp.pid) {
          if (process.platform === 'win32') {
            spawn('taskkill', ['/PID', cp.pid.toString(), '/T', '/F'], { shell: false });
          } else {
            cp.kill('SIGKILL');
          }
        }
      };
      if (signal) signal.addEventListener('abort', onAbort);
      
      cp.on('close', () => {
        this.activeProcesses.delete(cp);
        if (signal) signal.removeEventListener('abort', onAbort);
      });
      
      return { success: true, data: serial, operationId: 'start-emulator' };
    } catch (e: any) {
      return { success: false, error: e.message, operationId: 'start-emulator' };
    }
  }

  public async pollBootCompletion(serial: string, timeoutMs = 60000, signal?: AbortSignal): Promise<CommandResult<void>> {
    if (!/^emulator-\d+$/.test(serial)) return { success: false, error: 'Invalid serial', operationId: 'poll-boot' };
    const start = Date.now();
    const adb = fs.realpathSync(path.join(this.androidHome, 'platform-tools', 'adb.exe'));
    
    while (Date.now() - start < timeoutMs) {
      if (signal?.aborted) return { success: false, error: 'Operation cancelled', operationId: 'poll-boot' };
      try {
        const { stdout } = await this.runSafeCommand(adb, ['-s', serial, 'shell', 'getprop', 'sys.boot_completed'], undefined, undefined, undefined, signal);
        if (stdout.trim() === '1') {
          return { success: true, operationId: 'poll-boot' };
        }
      } catch (e) {
        // Device not ready yet, continue polling
      }
      await new Promise(r => setTimeout(r, 2000));
    }
    return { success: false, error: 'Boot completion timeout', operationId: 'poll-boot' };
  }

  public async buildApk(projectPath: string, javaHome: string, clean = false, signal?: AbortSignal): Promise<CommandResult<string>> {
    try {
      const realProjectPath = fs.realpathSync(projectPath);
      const gradlew = fs.realpathSync(path.join(realProjectPath, 'android', 'gradlew.bat'));
      
      const args = clean ? ['clean', 'assembleDebug'] : ['assembleDebug'];
      
      await this.runSafeCommand(gradlew, args, path.join(realProjectPath, 'android'), {
        ANDROID_HOME: this.androidHome,
        JAVA_HOME: javaHome
      }, 'gradle-build', signal);

      const apkPath = path.resolve(realProjectPath, 'android', 'app', 'build', 'outputs', 'apk', 'debug', 'app-debug.apk');
      if (fs.existsSync(apkPath)) {
        return { success: true, data: apkPath, operationId: 'build-apk' };
      }
      return { success: false, error: 'APK not found after build', operationId: 'build-apk' };
    } catch (e: any) {
      return { success: false, error: e.message, operationId: 'build-apk' };
    }
  }

  public async installApk(serial: string, apkPath: string, signal?: AbortSignal): Promise<CommandResult<void>> {
    if (!/^emulator-\d+$/.test(serial)) return { success: false, error: 'Invalid serial', operationId: 'install' };
    if (!fs.existsSync(apkPath)) return { success: false, error: 'Invalid APK path', operationId: 'install' };
    try {
      const adb = fs.realpathSync(path.join(this.androidHome, 'platform-tools', 'adb.exe'));
      await this.runSafeCommand(adb, ['-s', serial, 'install', '-r', apkPath], undefined, undefined, 'apk-install', signal);
      return { success: true, operationId: 'install' };
    } catch (e: any) {
      return { success: false, error: e.message, operationId: 'install' };
    }
  }

  public async launchApp(serial: string, packageName: string, activityName: string, signal?: AbortSignal): Promise<CommandResult<void>> {
    if (!/^emulator-\d+$/.test(serial)) return { success: false, error: 'Invalid serial', operationId: 'launch' };
    if (!/^[a-zA-Z0-9_.-]+$/.test(packageName)) return { success: false, error: 'Invalid package name', operationId: 'launch' };
    if (!/^[a-zA-Z0-9_.-]+$/.test(activityName)) return { success: false, error: 'Invalid activity name', operationId: 'launch' };
    
    try {
      const adb = fs.realpathSync(path.join(this.androidHome, 'platform-tools', 'adb.exe'));
      await this.runSafeCommand(adb, ['-s', serial, 'shell', 'am', 'start', '-n', `${packageName}/${activityName}`], undefined, undefined, 'launch', signal);
      return { success: true, operationId: 'launch' };
    } catch (e: any) {
      return { success: false, error: e.message, operationId: 'launch' };
    }
  }

  public async runPipeline(options: import('@react-native-migration/contracts').RunPipelineOptions): Promise<CommandResult<import('@react-native-migration/contracts').AndroidPipelineResult>> {
    const { operationId, canonicalProjectPath, generatedOutputPath, selectedAvd, javaHome, packageName, activityName, visibleEmulator, signal, onProgress } = options;
    
    const sendProgress = (stage: string, status: 'running'|'done'|'error', logs?: string) => {
      if (signal?.aborted) return;
      if (onProgress) onProgress({ stage, status, logs });
    };

    try {
      if (signal?.aborted) throw new Error('Cancelled');
      
      this.discoverSdk();

      const { scanProject, convertProject } = require('@react-native-migration/core');
      
      // Path validation and containment check
      const realProject = fs.realpathSync(canonicalProjectPath);
      const parentOut = fs.realpathSync(path.dirname(generatedOutputPath));
      
      const outName = path.basename(generatedOutputPath);
      if (!/^[\w.-]+$/.test(outName)) throw new Error('Invalid output path name');
      const safeOut = path.join(parentOut, outName);
      
      if (!fs.existsSync(safeOut)) fs.mkdirSync(safeOut, { recursive: true });
      const realOut = fs.realpathSync(safeOut);
      if (!realOut.startsWith(parentOut)) throw new Error('Symlink escape detected');

      sendProgress('scan', 'running', 'Scanning project...');
      const scanRes = scanProject(realProject);
      if (!scanRes.success) throw new Error('Scan failed: ' + scanRes.error);
      sendProgress('scan', 'done');

      if (signal?.aborted) throw new Error('Cancelled');

      sendProgress('convert', 'running', 'Converting components...');
      const convRes = convertProject(realProject, realOut);
      if (!convRes.success) throw new Error('Conversion failed: ' + convRes.error);
      sendProgress('convert', 'done');

      if (signal?.aborted) throw new Error('Cancelled');
      
      const originalEmitProgress = this.emitProgress;
      this.emitProgress = (stage, status, logs, sig) => {
        if (sig?.aborted || signal?.aborted) return;
        sendProgress(stage, status, logs);
        originalEmitProgress.call(this, stage, status, logs, sig);
      };

      const startRes = await this.startEmulator(selectedAvd, !visibleEmulator, signal);
      if (!startRes.success) throw new Error('Emulator start failed: ' + startRes.error);
      const serial = startRes.data as string;
      
      const bootRes = await this.pollBootCompletion(serial, 120000, signal);
      if (!bootRes.success) throw new Error('Boot poll failed: ' + bootRes.error);
      
      const buildRes = await this.buildApk(realProject, javaHome, false, signal);
      if (!buildRes.success) throw new Error('Build failed: ' + buildRes.error);
      const apkPath = buildRes.data as string;
      
      const installRes = await this.installApk(serial, apkPath, signal);
      if (!installRes.success) throw new Error('Install failed: ' + installRes.error);
      
      const launchRes = await this.launchApp(serial, packageName, activityName, signal);
      if (!launchRes.success) throw new Error('Launch failed: ' + launchRes.error);
      
      this.emitProgress = originalEmitProgress; // Restore

      if (signal?.aborted) throw new Error('Cancelled');

      return {
        success: true,
        operationId,
        data: {
          report: scanRes.data,
          conversion: convRes.data,
          serial,
          generatedOutputDirectory: realOut,
          apkPath
        }
      };
    } catch (e: any) {
      sendProgress('pipeline', 'error', e.message);
      return { success: false, error: e.message, operationId };
    }
  }
}
