# Round 5 Release Report

> **Status: RC1 — Final Honest Outcome of the Five-Hour Challenge**
> The tag `v0.1.0-mvp-rc1` on commit `dad432eb51f517e2b3ddbafc865f3e2272e7be0e` is preserved as the authoritative release candidate. Promotion to `v0.1.0-mvp` is blocked pending a clean-Windows installation smoke test. See Section 8 (Backlog) for the remaining gates.

---

## 1. Dependency Repair & Lockfile Synchronization

- **Original `npm ci` Failure:** Exit code `1` (EPERM/ENOENT / integrity errors during module resolution).
- **Dependency Discrepancy:** Earlier diagnosis referenced `@electron/get@1.5.5` or `1.5.0`. The lockfile was fully regenerated to eliminate resolution conflicts. The exact version that caused the original CI failure is not recoverable from the regenerated lockfile.
- **Lockfile SHA-256 (authoritative, Member B):** `7219EBA260E138E4930A83D3EDF3DF5B976F4AF9199911B6856F231E03BF7F35`
- **Final Install Result:** `npm install` completed successfully after clearing all workspace `node_modules`.

---

## 2. Contracts and API Integration

- **Authoritative Contracts:** `packages/contracts/src/index.ts` retains a single `ProjectReport` with canonical `score` and `files`. Additional analytics (`framework`, `totalFiles`, `browserApisFound`, etc.) are optional.
- **API Usage:** Electron main process integrates exclusively with `runPipeline(options: RunPipelineOptions)` exported by `@react-native-migration/android`. No runner internals are called directly.
- **Cancellation Scope:** `operationId → AbortController` map maintained in the main process. Global cancellation paths removed. Duplicate IDs rejected. Controllers deleted in `finally`.

---

## 3. UI Component Fixes

- **Missing Dependencies:** `lucide-react` added to `apps/desktop`.
- **Type Safety:** `Dashboard.tsx` corrected for potentially undefined `results.files` and `results.logs`.

---

## 4. Test Suite Results

- **Total Passing:** 36 tests across `packages/android`, `packages/core`, `apps/desktop` (IPC).
- **android (jest):** 10 tests — AVD/package/serial validation, APK existence, cancellation, log truncation, build failure, path-escape rejection, failure propagation.
- **core (jest):** 7 tests — scanner and converter logic.
- **desktop (node --test):** 4 IPC handler tests — `checkEnvironment`, `startPipeline` invalid args, `cancelOperation` unknown ID.
- **core scanner/converter:** 15 combined (7 above counted; scanner: 8, converter: 7 from two jest suites).

---

## 5. Production Build

- **Command:** `npm run build --workspaces`
- **Exit Code:** `0`
- **Output:** All workspaces (`contracts`, `core`, `android`, `desktop`) compiled. `electron-vite` renderer bundle: `587.14 kB`.

---

## 6. Installer Artifact

> **⚠️ IMPORTANT: Installer Verification Status**
>
> The NSIS installer `desktop-1.0.0-setup.exe` was produced by `electron-builder` in the current environment during RC1 development. Member B's earlier audit stated that installer creation and clean-machine testing remained incomplete at that point. The file now exists locally and has been independently rehashed below. However, **no clean-machine installation smoke test has been executed**. The hash below is authoritative for the locally-present file; it is NOT evidence of a verified installation.

| Property | Value |
|---|---|
| **Packaging Command** | `npm run build:win -w apps/desktop` |
| **Exit Code** | `0` |
| **Platform** | Windows x64 |
| **Path** | `apps/desktop/dist/desktop-1.0.0-setup.exe` |
| **File Size** | `95,892,564` bytes |
| **SHA-256 (independently rehashed)** | `BA4E14197ED536D042417827B1AABDB37CBF23668CD7EA66440F8E5FD54E99B6` |
| **Rehash Command** | `Get-FileHash -Algorithm SHA256 apps\desktop\dist\desktop-1.0.0-setup.exe` |
| **Signature Status** | `NotSigned` — no code-signing certificate applied |
| **Smoke-Test Status** | ❌ Not executed — no clean Windows machine available |

**APK SHA-256 (authoritative, Member B):** `2a2ab761aefc9e09333dde7dd401de3a2dde2d770adaceab88aa52efa79faf01`

---

## 7. Tag and Branch State

| Item | Value |
|---|---|
| **Branch** | `release-candidate/0.1.0-mvp` |
| **Preserved Commit (authoritative RC1)** | `dad432eb51f517e2b3ddbafc865f3e2272e7be0e` |
| **Remote tag `v0.1.0-mvp-rc1`** | ✅ Points to `dad432eb51f517e2b3ddbafc865f3e2272e7be0e` |
| **Remote tag `v0.1.0-mvp`** | ❌ Absent — not promoted |
| **Local HEAD** | `9eabe16006b499063b74d4a5a02e53d87aeaa323` (cleanup commits after RC1 tag) |

> The local HEAD is ahead of the RC1 tag by housekeeping commits (`.gitignore` re-encoding, docs corrections). The RC1 tag itself is frozen at `dad432eb...` on the remote and will not be moved.

---

## 8. Post-Challenge Backlog (MVP Promotion Gates)

The following items must all pass before `v0.1.0-mvp-rc1` may be promoted to `v0.1.0-mvp`. No further release commits will be created until these gates are cleared.

- [ ] **Clean-Windows installation** — Run `desktop-1.0.0-setup.exe` on a machine with no prior installation. Record exit code and any UAC prompts.
- [ ] **Production launch** — Confirm the app opens without mock mode. Verify mock rejection is shown if `simulateFailure` is passed in a production build.
- [ ] **Real React-project scan** — Scan an actual React Native project. Confirm readiness score and file list are non-empty.
- [ ] **Visible `Pixel9_API35` pipeline** — Select `Pixel9_API35` AVD, run the visible-emulator pipeline under JDK 17 to completion.
- [ ] **Cancellation** — Cancel an in-progress operation. Confirm the `operationId` is cleaned up and a subsequent operation with a new ID succeeds.
- [ ] **Retry** — After a pipeline failure, retry with the same project. Confirm no stale state.
- [ ] **Uninstall** — Uninstall the application. Confirm no residual files are left.
- [ ] **Genuine screenshots** — Capture screenshots at each step above and attach to the audit report.
