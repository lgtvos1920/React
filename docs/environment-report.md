# Environment Report

## Versions
- Node.js: v24.11.1
- Java: 25 (with `--enable-native-access=ALL-UNNAMED` injected globally)
- Android SDK Path: C:\Android
- React Native CLI: 0.86.0

## Emulator Details
- AVD Name: Pixel9_API35
- Status: `sys.boot_completed=1` successfully reached

## Build and Run Sequence
- Verified environment tools and SDK paths (chose canonical C:\Android).
- Initialized blank React Native Android template in `fixtures/react-native-template`.
- Scaffolded workspace in `package.json` for `apps/*`, `packages/*`, and `fixtures/*`.
- Configured `.gitignore` to avoid committing SDKs, secrets, generated build outputs, and node_modules.
- Started emulator with `emulator -avd Pixel9_API35 -no-snapshot-load -no-window`.
- Configured `settings.gradle` and `app/build.gradle` to properly locate workspace-hoisted `node_modules`.
- Downloaded Android NDK (Side by side) 27.1.12297006 and Build Tools v36/v35 during the build process.
- Built successfully using `.\gradlew.bat assembleDebug` inside `fixtures/react-native-template/android`.
- Installed via `adb install -r C:\Users\ASUS\React\fixtures\react-native-template\android\app\build\outputs\apk\debug\app-debug.apk`.
- Launched successfully via `adb shell am start -n com.reactnativetemplate/.MainActivity`.

## Artifacts and Paths
- APK generated at: `fixtures/react-native-template/android/app/build/outputs/apk/debug/app-debug.apk`
- Template Path: `fixtures/react-native-template`
