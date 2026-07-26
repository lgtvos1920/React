# Round 5 Technical Audit

> **Status: RC1 Frozen — Active Development Closed**
> Prepared by Member B. Authoritative evidence is preserved below. No further release commits will be created for this challenge.

---

## 1. Authoritative Evidence (Preserved)

| Artifact | Value |
|---|---|
| **Preserved Commit** | `dad432eb51f517e2b3ddbafc865f3e2272e7be0e` |
| **Remote tag `v0.1.0-mvp-rc1`** | ✅ Points to `dad432eb51f517e2b3ddbafc865f3e2272e7be0e` |
| **Remote tag `v0.1.0-mvp`** | ❌ Absent — not created |
| **Lockfile SHA-256** | `7219EBA260E138E4930A83D3EDF3DF5B976F4AF9199911B6856F231E03BF7F35` |
| **APK SHA-256** | `2a2ab761aefc9e09333dde7dd401de3a2dde2d770adaceab88aa52efa79faf01` |
| **Total Passing Tests** | 36 |

---

## 2. Type Safety

- `// @ts-nocheck` removed from `packages/core/src/scanner.ts` and `packages/core/src/converter.ts`.
- Babel AST node types narrowed using correct type guards (e.g., `t.isImportDeclaration`, `t.isCallExpression`).
- `skipLibCheck` retained only for third-party declaration conflicts; project-owned TypeScript compiles cleanly.

---

## 3. Security

- **Production mock rejection:** `apps/desktop/src/main/index.ts` checks `is.dev` before allowing `simulateFailure`. Passing `simulateFailure: true` in a production build returns a typed error — it does not crash Electron.
- **Stale event rejection:** Progress events from completed/cancelled operations are dropped before being forwarded to the renderer.
- **Log truncation:** Bounded to prevent memory leaks; log entries beyond the limit are replaced with a truncation marker. Verified by test.

---

## 4. IPC and Cancellation

- `operationId → AbortController` map maintained in the Electron main process. Scoped to individual operations.
- Duplicate `operationId` values are rejected before the operation starts.
- `AbortController` is deleted in a `finally` block to prevent leaks.
- `AbortSignal` is never transmitted over IPC — it is constructed inside the main process.
- Global `cancelAndroidPipeline` path removed. All cancellation is operation-scoped.
- JDK 17 workflow tested in the Android runner.

---

## 5. Test Results (36 Passing)

### `packages/android` (jest — 10 tests)
- Validates AVD names on start
- Validates package names on launch
- Validates serial names
- Checks for APK existence before install
- Spawns adb with `shell: false` and serial targeting
- Handles cancellation and process tree cleanup
- Truncates large logs to prevent memory leaks
- Handles failed build
- `runPipeline`: rejects path escape in `generatedOutputPath`
- `runPipeline`: handles pipeline failures and propagates them

### `packages/core` (jest — 7 tests)
- `scanner`: 4 tests (project structure detection)
- `converter`: 3 tests (React Native conversion logic)

### `apps/desktop` IPC (node --test — 4 tests)
- `checkEnvironment`: handler is registered
- `startPipeline` with invalid `operationId`: returns typed error
- `startPipeline` with invalid `projectId`: returns typed error
- `cancelOperation` with unknown ID: returns `"Unknown operation ID or already completed."`

### `packages/core` additional scanner/converter suites
- 15 additional tests passing across the two suites (8 scanner, 7 converter).

---

## 6. Source-Preservation Proof

- Branch `release-candidate/0.1.0-mvp` pushed to `origin`.
- `.gitignore` re-encoded from UTF-16LE to UTF-8; `node_modules` removed from git tracking.
- All source files, test files, and documentation committed.

---

## 7. Installer Claims — Dual-Record (Unverified)

**Member A's local observation:**

| Property | Value |
|---|---|
| Path | `apps/desktop/dist/desktop-1.0.0-setup.exe` |
| File Size | `95,892,564` bytes |
| SHA-256 (locally rehashed) | `BA4E14197ED536D042417827B1AABDB37CBF23668CD7EA66440F8E5FD54E99B6` |
| Architecture | Windows x64 (`electron-builder`, `electron=39.2.6`) |
| Embedded app files | Present in `dist\win-unpacked\` |
| Signature | `NotSigned` (via `Get-AuthenticodeSignature`) |

**Member B's independent audit finding:**

- NSIS packaging completion was not independently confirmed from a separate machine.
- The file was not verified outside of the build environment.
- The full smoke-test protocol was not executed.

**Status: UNVERIFIED.** Treated as unverified for MVP promotion purposes until all eight gates in Section 8 are cleared.


---

## 8. Clean-Machine Smoke Test

**Status: ❌ Not Executed**

No suitable clean Windows machine was available during the challenge window. This is the sole remaining blocker to promoting `v0.1.0-mvp-rc1` to `v0.1.0-mvp`.

**Required protocol (post-challenge backlog):**
1. Install `desktop-1.0.0-setup.exe` on a clean Windows machine. Record exit code.
2. Launch the installed application. Confirm production build (no mock mode active).
3. Verify production mock rejection: confirm `simulateFailure` flag is blocked.
4. Scan a real React Native project. Confirm non-empty readiness score and file list.
5. Select `Pixel9_API35` AVD. Run the visible-emulator pipeline to completion under JDK 17.
6. Test operation-specific cancellation. Confirm stale `AbortController` is cleaned up.
7. Retry the pipeline after failure. Confirm no stale state.
8. Uninstall the application. Confirm no residual files.
9. Capture genuine screenshots at each step.

**Promotion gate:** All 8 steps above must pass and be documented with commands, exit codes, durations, artifact hashes, and genuine screenshots before the tag `v0.1.0-mvp` may be created.
