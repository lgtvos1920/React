import { spawn, ChildProcess } from 'child_process';
import path from 'path';
import fs from 'fs';
import { EventEmitter } from 'events';
import { CommandResult, StageProgress } from '@react-native-migration/contracts';
import net from 'net';

export { StageProgress };

export class AndroidRunner extends EventEmitter {
  private activeProcesses: Set<ChildProcess> = new Set();
  private operationProcesses: Map<string, Set<ChildProcess>> = new Map();
  private cancelledOperations: Set<string> = new Set();
  public androidHome: string = '';

  constructor() {
    super();
  }

  public registerOperation(operationId: string): boolean {
    if (this.operationProcesses.has(operationId)) {
      return false; // Concurrent operation with same ID already active
    }
    this.operationProcesses.set(operationId, new Set());
    this.cancelledOperations.delete(operationId);
    return true;
  }

  public unregisterOperation(operationId: string): void {
    this.operationProcesses.delete(operationId);
    this.cancelledOperations.delete(operationId);
  }

  public cancelOperation(operationId: string): boolean {
    if (!operationId || typeof operationId !== 'string') return false;
    if (!this.operationProcesses.has(operationId)) return false;
    this.cancelledOperations.add(operationId);
    const procs = this.operationProcesses.get(operationId)!;
    for (const cp of procs) {
      if (cp.pid) {
        if (process.platform === 'win32') {
          spawn('taskkill', ['/PID', cp.pid.toString(), '/T', '/F'], { shell: false });
        } else {
          cp.kill('SIGKILL');
        }
      }
      this.activeProcesses.delete(cp);
    }
    procs.clear();
    this.operationProcesses.delete(operationId);
    return true;
  }

  public emitProgress(stage: string, status: 'running' | 'done' | 'error', logs?: string, signal?: AbortSignal, operationId?: string) {
    if (signal?.aborted || (operationId && this.cancelledOperations.has(operationId))) return;
    this.emit('progress', { stage, status, logs, operationId });
  }

  public cancelAll() {
    for (const cp of this.activeProcesses) {
      if (cp.pid) {
        if (process.platform === 'win32') {
          spawn('taskkill', ['/PID', cp.pid.toString(), '/T', '/F'], { shell: false });
        } else {
          cp.kill('SIGKILL');
        }
      }
    }
    this.activeProcesses.clear();
    this.operationProcesses.clear();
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
    signal?: AbortSignal,
    operationId?: string
  ): Promise<{ stdout: string, stderr: string }> {
    return new Promise((resolve, reject) => {
      if (signal?.aborted || (operationId && this.cancelledOperations.has(operationId))) {
        return reject(new Error('Operation cancelled'));
      }
      
      if (stage) this.emitProgress(stage, 'running', `> ${executable} ${args.join(' ')}\n`, signal, operationId);

      let spawnExe = executable;
      let spawnArgs = args;
      if (process.platform === 'win32' && executable.endsWith('.bat')) {
        spawnExe = 'cmd.exe';
        spawnArgs = ['/c', executable, ...args];
      }

      const cp = spawn(spawnExe, spawnArgs, { shell: false, cwd, env: { ...process.env, ...env } });
      this.activeProcesses.add(cp);
      if (operationId) {
        if (!this.operationProcesses.has(operationId)) {
          this.operationProcesses.set(operationId, new Set());
        }
        this.operationProcesses.get(operationId)!.add(cp);
      }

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
        if (signal?.aborted || (operationId && this.cancelledOperations.has(operationId))) return;
        let logText = data.toString();
        stdout += logText;
        if (stdout.length > 50000) stdout = '...[truncated]\n' + stdout.slice(-49000);
        if (logText.length > 50000) logText = '...[truncated]\n' + logText.slice(-49000);
        if (stage) this.emitProgress(stage, 'running', logText, signal, operationId);
      });

      cp.stderr.on('data', (data) => {
        if (signal?.aborted || (operationId && this.cancelledOperations.has(operationId))) return;
        let logText = data.toString();
        stderr += logText;
        if (stderr.length > 50000) stderr = '...[truncated]\n' + stderr.slice(-49000);
        if (logText.length > 50000) logText = '...[truncated]\n' + logText.slice(-49000);
        if (stage) this.emitProgress(stage, 'running', logText, signal, operationId);
      });

      cp.on('error', (err) => {
        this.activeProcesses.delete(cp);
        if (operationId && this.operationProcesses.has(operationId)) {
          this.operationProcesses.get(operationId)!.delete(cp);
        }
        if (signal) signal.removeEventListener('abort', onAbort);
        if (signal?.aborted || (operationId && this.cancelledOperations.has(operationId))) return;
        if (stage) this.emitProgress(stage, 'error', err.message, signal, operationId);
        reject(err);
      });

      cp.on('close', (code) => {
        this.activeProcesses.delete(cp);
        if (operationId && this.operationProcesses.has(operationId)) {
          this.operationProcesses.get(operationId)!.delete(cp);
        }
        if (signal) signal.removeEventListener('abort', onAbort);
        if (signal?.aborted || (operationId && this.cancelledOperations.has(operationId))) return;
        if (code === 0) {
          if (stage) this.emitProgress(stage, 'done', undefined, signal, operationId);
          resolve({ stdout, stderr });
        } else {
          const msg = `Command failed with exit code ${code}\nStderr:\n${stderr}`;
          if (stage) this.emitProgress(stage, 'error', msg, signal, operationId);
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

  public async startEmulator(avdName: string, headless = false, signal?: AbortSignal, operationId?: string): Promise<CommandResult<string>> {
    if (!/^[a-zA-Z0-9_.-]+$/.test(avdName)) {
      return { success: false, error: 'Invalid AVD name', operationId: operationId || 'start-emulator' };
    }
    try {
      if (signal?.aborted || (operationId && this.cancelledOperations.has(operationId))) {
        return { success: false, error: 'Operation cancelled', operationId: operationId || 'start-emulator' };
      }
      
      const port = await this.getFreeEmulatorPort();
      const serial = `emulator-${port}`;
      const emulatorPath = fs.realpathSync(path.join(this.androidHome, 'emulator', 'emulator.exe'));
      
      const args = ['-avd', avdName, '-port', port.toString(), '-no-snapshot-load'];
      if (headless) args.push('-no-window');
      
      this.emitProgress('emulator-startup', 'running', `Starting ${avdName} on ${serial}...\n`, signal, operationId);
      
      const cp = spawn(emulatorPath, args, { shell: false });
      this.activeProcesses.add(cp);
      if (operationId) {
        if (!this.operationProcesses.has(operationId)) {
          this.operationProcesses.set(operationId, new Set());
        }
        this.operationProcesses.get(operationId)!.add(cp);
      }
      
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
        if (operationId && this.operationProcesses.has(operationId)) {
          this.operationProcesses.get(operationId)!.delete(cp);
        }
        if (signal) signal.removeEventListener('abort', onAbort);
      });
      
      return { success: true, data: serial, operationId: operationId || 'start-emulator' };
    } catch (e: any) {
      return { success: false, error: e.message, operationId: operationId || 'start-emulator' };
    }
  }

  public async pollBootCompletion(serial: string, timeoutMs = 60000, signal?: AbortSignal, operationId?: string): Promise<CommandResult<void>> {
    if (!/^emulator-\d+$/.test(serial)) return { success: false, error: 'Invalid serial', operationId: operationId || 'poll-boot' };
    const start = Date.now();
    const adb = fs.realpathSync(path.join(this.androidHome, 'platform-tools', 'adb.exe'));
    
    while (Date.now() - start < timeoutMs) {
      if (signal?.aborted || (operationId && this.cancelledOperations.has(operationId))) {
        return { success: false, error: 'Operation cancelled', operationId: operationId || 'poll-boot' };
      }
      try {
        const { stdout } = await this.runSafeCommand(adb, ['-s', serial, 'shell', 'getprop', 'sys.boot_completed'], undefined, undefined, undefined, signal, operationId);
        if (stdout.trim() === '1') {
          return { success: true, operationId: operationId || 'poll-boot' };
        }
      } catch (e) {
        // Device not ready yet, continue polling
      }
      await new Promise(r => setTimeout(r, 2000));
    }
    return { success: false, error: 'Boot completion timeout', operationId: operationId || 'poll-boot' };
  }

  public async buildApk(projectPath: string, javaHome: string, clean = false, signal?: AbortSignal, operationId?: string): Promise<CommandResult<string>> {
    try {
      if (!javaHome || !fs.existsSync(javaHome)) {
        return { success: false, error: 'JAVA_HOME path is not specified or invalid', operationId: operationId || 'build-apk' };
      }
      if (signal?.aborted || (operationId && this.cancelledOperations.has(operationId))) {
        return { success: false, error: 'Operation cancelled', operationId: operationId || 'build-apk' };
      }
      const realProjectPath = fs.realpathSync(projectPath);
      const gradlew = fs.realpathSync(path.join(realProjectPath, 'android', 'gradlew.bat'));
      
      const args = clean ? ['clean', 'assembleDebug'] : ['assembleDebug'];
      
      await this.runSafeCommand(gradlew, args, path.join(realProjectPath, 'android'), {
        ANDROID_HOME: this.androidHome,
        JAVA_HOME: javaHome
      }, 'gradle-build', signal, operationId);

      const apkPath = path.resolve(realProjectPath, 'android', 'app', 'build', 'outputs', 'apk', 'debug', 'app-debug.apk');
      if (fs.existsSync(apkPath)) {
        return { success: true, data: apkPath, operationId: operationId || 'build-apk' };
      }
      return { success: false, error: 'APK not found after build', operationId: operationId || 'build-apk' };
    } catch (e: any) {
      return { success: false, error: e.message, operationId: operationId || 'build-apk' };
    }
  }

  public async installApk(serial: string, apkPath: string, signal?: AbortSignal, operationId?: string): Promise<CommandResult<void>> {
    if (!/^emulator-\d+$/.test(serial)) return { success: false, error: 'Invalid serial', operationId: operationId || 'install' };
    if (!fs.existsSync(apkPath)) return { success: false, error: 'Invalid APK path', operationId: operationId || 'install' };
    try {
      if (signal?.aborted || (operationId && this.cancelledOperations.has(operationId))) {
        return { success: false, error: 'Operation cancelled', operationId: operationId || 'install' };
      }
      const adb = fs.realpathSync(path.join(this.androidHome, 'platform-tools', 'adb.exe'));
      await this.runSafeCommand(adb, ['-s', serial, 'install', '-r', apkPath], undefined, undefined, 'apk-install', signal, operationId);
      return { success: true, operationId: operationId || 'install' };
    } catch (e: any) {
      return { success: false, error: e.message, operationId: operationId || 'install' };
    }
  }

  public async launchApp(serial: string, packageName: string, activityName: string, signal?: AbortSignal, operationId?: string): Promise<CommandResult<void>> {
    if (!/^emulator-\d+$/.test(serial)) return { success: false, error: 'Invalid serial', operationId: operationId || 'launch' };
    if (!/^[a-zA-Z0-9_.-]+$/.test(packageName)) return { success: false, error: 'Invalid package name', operationId: operationId || 'launch' };
    if (!/^[a-zA-Z0-9_.-]+$/.test(activityName)) return { success: false, error: 'Invalid activity name', operationId: operationId || 'launch' };
    
    try {
      if (signal?.aborted || (operationId && this.cancelledOperations.has(operationId))) {
        return { success: false, error: 'Operation cancelled', operationId: operationId || 'launch' };
      }
      const adb = fs.realpathSync(path.join(this.androidHome, 'platform-tools', 'adb.exe'));
      await this.runSafeCommand(adb, ['-s', serial, 'shell', 'am', 'start', '-n', `${packageName}/${activityName}`], undefined, undefined, 'launch', signal, operationId);
      return { success: true, operationId: operationId || 'launch' };
    } catch (e: any) {
      return { success: false, error: e.message, operationId: operationId || 'launch' };
    }
  }
}
