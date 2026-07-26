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

## 6. Installer Artifact — Conflicting Claims (Unverified)

> **⚠️ STATUS: UNVERIFIED — Both claims below are recorded as-is. The installer is treated as unverified until independent confirmation of file path, full SHA-256, build provenance, and clean-machine execution is complete (see Section 8).**

**Member A's report (local observation):**

| Property | Value |
|---|---|
| File | `apps/desktop/dist/desktop-1.0.0-setup.exe` |
| File Size | `95,892,564` bytes |
| SHA-256 (locally rehashed) | `BA4E14197ED536D042417827B1AABDB37CBF23668CD7EA66440F8E5FD54E99B6` |
| Rehash Command | `Get-FileHash -Algorithm SHA256 apps\desktop\dist\desktop-1.0.0-setup.exe` |
| Packaging Command | `npm run build:win -w apps/desktop` |
| Packaging Exit Code | `0` |
| Signature | `NotSigned` (confirmed via `Get-AuthenticodeSignature`) |
| Clean-machine smoke test | ❌ Not executed |

**Member B's report (independent audit):**

- NSIS packaging completion was not independently confirmed by Member B during the challenge window.
- The installer file was not verified on a machine separate from the build environment.
- The smoke test protocol (install, launch, mock rejection, scan, pipeline, cancellation, retry, uninstall) was not executed.

**Conclusion:** The file exists locally and has been rehashed by Member A. Member B did not independently confirm packaging completion or file integrity from a separate machine. The installer is **unverified** for the purposes of MVP promotion.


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
