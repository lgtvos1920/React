import { spawn, ChildProcess } from 'child_process';
import path from 'path';
import fs from 'fs';
import { EventEmitter } from 'events';
import { CommandResult, ConversionResult, ProjectReport } from '@react-native-migration/contracts';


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

  public emitProgress(stage: string, status: 'running' | 'done' | 'error', logs?: string) {
    this.emit('progress', { stage, status, logs });
  }

  public cancelAll() {
    for (const cp of this.activeProcesses) {
      cp.kill('SIGKILL');
    }
    this.activeProcesses.clear();
  }

  private async runSafeCommand(
    executable: string, 
    args: string[], 
    cwd?: string, 
    env?: NodeJS.ProcessEnv,
    stage?: string
  ): Promise<{ stdout: string, stderr: string }> {
    return new Promise((resolve, reject) => {
      if (stage) this.emitProgress(stage, 'running', `> ${executable} ${args.join(' ')}\n`);

      let spawnExe = executable;
      let spawnArgs = args;
      if (process.platform === 'win32' && executable.endsWith('.bat')) {
        spawnExe = 'cmd.exe';
        spawnArgs = ['/c', executable, ...args];
      }

      const cp = spawn(spawnExe, spawnArgs, { shell: false, cwd, env: { ...process.env, ...env } });
      this.activeProcesses.add(cp);

      let stdout = '';
      let stderr = '';

      cp.stdout.on('data', (data) => {
        const text = data.toString();
        stdout += text;
        if (stdout.length > 50000) stdout = stdout.slice(-50000);
        if (stage) this.emitProgress(stage, 'running', text);
      });

      cp.stderr.on('data', (data) => {
        const text = data.toString();
        stderr += text;
        if (stderr.length > 50000) stderr = stderr.slice(-50000);
        if (stage) this.emitProgress(stage, 'running', text);
      });

      cp.on('error', (err) => {
        this.activeProcesses.delete(cp);
        if (stage) this.emitProgress(stage, 'error', err.message);
        reject(err);
      });

      cp.on('close', (code) => {
        this.activeProcesses.delete(cp);
        if (code === 0) {
          if (stage) this.emitProgress(stage, 'done');
          resolve({ stdout, stderr });
        } else {
          const msg = `Command failed with exit code ${code}\nStderr:\n${stderr}`;
          if (stage) this.emitProgress(stage, 'error', msg);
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
        this.androidHome = p;
        return { success: true, data: p, operationId: 'discover-sdk' };
      }
    }
    return { success: false, error: 'Android SDK not found', operationId: 'discover-sdk' };
  }

  public async listAvds(): Promise<CommandResult<string[]>> {
    try {
      const { stdout } = await this.runSafeCommand(
        path.join(this.androidHome, 'emulator', 'emulator.exe'),
        ['-list-avds']
      );
      const avds = stdout.split('\\n').map(s => s.trim()).filter(Boolean);
      return { success: true, data: avds, operationId: 'list-avds' };
    } catch (e: any) {
      return { success: false, error: e.message, operationId: 'list-avds' };
    }
  }

  public async startEmulator(avdName: string): Promise<CommandResult<void>> {
    if (!/^[a-zA-Z0-9_.-]+$/.test(avdName)) {
      return { success: false, error: 'Invalid AVD name', operationId: 'start-emulator' };
    }
    try {
      // Don't await startEmulator, it runs continuously.
      const executable = path.join(this.androidHome, 'emulator', 'emulator.exe');
      const args = ['-avd', avdName, '-no-snapshot-load'];
      
      this.emitProgress('emulator-startup', 'running', `Starting ${avdName}...`);
      
      const cp = spawn(executable, args, { shell: false });
      this.activeProcesses.add(cp);
      
      cp.on('close', () => this.activeProcesses.delete(cp));
      
      return { success: true, operationId: 'start-emulator' };
    } catch (e: any) {
      return { success: false, error: e.message, operationId: 'start-emulator' };
    }
  }

  public async pollBootCompletion(timeoutMs = 60000): Promise<CommandResult<void>> {
    const start = Date.now();
    const adb = path.join(this.androidHome, 'platform-tools', 'adb.exe');
    
    while (Date.now() - start < timeoutMs) {
      try {
        const { stdout } = await this.runSafeCommand(adb, ['shell', 'getprop', 'sys.boot_completed']);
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

  public async buildApk(projectPath: string, javaHome: string): Promise<CommandResult<string>> {
    try {
      const gradlew = path.join(projectPath, 'android', 'gradlew.bat');
      await this.runSafeCommand(gradlew, ['clean', 'assembleDebug'], path.join(projectPath, 'android'), {
        ANDROID_HOME: this.androidHome,
        JAVA_HOME: javaHome
      }, 'gradle-build');

      const apkPath = path.join(projectPath, 'android', 'app', 'build', 'outputs', 'apk', 'debug', 'app-debug.apk');
      if (fs.existsSync(apkPath)) {
        return { success: true, data: apkPath, operationId: 'build-apk' };
      }
      return { success: false, error: 'APK not found after build', operationId: 'build-apk' };
    } catch (e: any) {
      return { success: false, error: e.message, operationId: 'build-apk' };
    }
  }

  public async installApk(apkPath: string): Promise<CommandResult<void>> {
    if (!fs.existsSync(apkPath)) return { success: false, error: 'Invalid APK path', operationId: 'install' };
    try {
      const adb = path.join(this.androidHome, 'platform-tools', 'adb.exe');
      await this.runSafeCommand(adb, ['install', '-r', apkPath], undefined, undefined, 'apk-install');
      return { success: true, operationId: 'install' };
    } catch (e: any) {
      return { success: false, error: e.message, operationId: 'install' };
    }
  }

  public async launchApp(packageName: string, activityName: string): Promise<CommandResult<void>> {
    if (!/^[a-zA-Z0-9_.-]+$/.test(packageName)) return { success: false, error: 'Invalid package name', operationId: 'launch' };
    try {
      const adb = path.join(this.androidHome, 'platform-tools', 'adb.exe');
      await this.runSafeCommand(adb, ['shell', 'am', 'start', '-n', `${packageName}/${activityName}`], undefined, undefined, 'launch');
      return { success: true, operationId: 'launch' };
    } catch (e: any) {
      return { success: false, error: e.message, operationId: 'launch' };
    }
  }
}
