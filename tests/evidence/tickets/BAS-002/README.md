# BAS-002 · Normal-lane baseline

**Scope:** checks at the BAS-001 frozen application revision `6c3604f3b660f96d1cb708fa9261b44c0e8a78d5`, not the evidence PR's HEAD. No tracked source, inventory, or docs were changed. Blank before/after porcelain output in every row denotes a clean checkout; ignored dependencies, build output and the staged archive are not source changes.

## Exact normal scripts

| Actual command | First attempt | Receipt / observation |
|---|---|---|
| `pnpm typecheck` | pass, 0 | Repository's `tsc --noEmit`. |
| `pnpm lint` | pass, 0 | Repository's ESLint command. |
| `pnpm test` | blocked, 1 | The tsx CLI could not create its local IPC socket (EPERM). No application test was reached by this invocation. |
| `pnpm docs:check` | pass, 0 | 1,172 local links and paired guides verified. |
| `pnpm flowers:check` | blocked, 1 | Same tsx startup failure; did not reach taxonomy comparison. WFO download was still in progress on this first attempt. |
| `pnpm test:taxonomy` | pass, 0 | Six Python fixture tests passed. |
| `pnpm build` | pass, 0 | Production build completed and generated 94 of 94 pages; no request, render or interactive behavior tested. |

[matrix.json](matrix.json) links every exact command to complete combined stdout/stderr, revision, start/end UTC, duration, exit, before/after status and SHA-256. It preserves the first recorder's raw nonzero “fail” for `pnpm test`; examination of the full log classifies this as **environment-blocked**, not a failed unit assertion. [retry/matrix.json](retry/matrix.json) retains both later attempts with the pinned archive staged and host execution approval requested: **both still stopped on EPERM**. No success overwrites those attempts. No missing scripts or unattempted normal commands. No code-coverage percentage was captured.

## Environment, inputs and replay

See [environment.json](environment.json), [inputs.json](inputs.json), and the full [frozen installation log](logs/install.txt). A fresh detached checkout used Node 24.22.3, pnpm 10.28.2 and literal `python` 3.12.16. The lock resolved the 6.0.2 wrapper to the 6.0.3 TypeScript parser. Installed with `pnpm install --frozen-lockfile --offline --store-dir <populated-store>` (exit 0); the repository's Fiber patch lifecycle ran. Dependency scripts reported ignored by pnpm were not enabled. Next telemetry was disabled. Environment-blocked application CLI invocations were not repaired by changing the tree. Host path prefixes are consistently represented by `<checkout>`; logs otherwise retain output including warnings and progress.

For a replay, use the frozen revision in an empty checkout and the above tools; copy the runner(s) to a separate temporary evidence directory. Install dependencies first, using the lock and a primed pnpm store (or a network-enabled frozen install when populating the store). For the archive, read the URL, expected bytes and MD5 from that revision's `data/taxonomy/source.json`, download to a temporary file, verify both before moving it into `dist/taxonomy/` under the original archive name. Do **not** run the inventory regeneration command. The 132,643,291-byte WFO June 2026 archive was verified against publisher MD5; SHA-256 is recorded for future comparisons. It is intentionally not distributed here. From the frozen repository root, set `NEXT_TELEMETRY_DISABLED=1` and run:

```sh
python /path/to/run.py /new/output-directory
# For separately attributed retries on a host permitting a local tsx socket:
python /path/to/run.py /new/retry-directory --only test flowers:check
```

[Existing test surfaces](surfaces.json) are filenames, not coverage claims: 134 root TypeScript unit files; one Python fixture module. The two GPU test files and 42 browser specs were inventoried by path only. **GPU shader checks, GPU execution/readback, Playwright desktop/mobile, and isolated browser runs: not run**. No migration, device, physical performance, physics calibration, or visual fidelity is signed off. No regression was attributed to the application just because its CLI could not open a socket.

## Supplemental runs (different invocation)

To separate application failures from the CLI socket restriction, the pinned tsx **loader** was used directly, without the tsx CLI. [supplement.json](supplement.json) links the two full logs; these are not substituted into the exact-script matrix.

- `node --import tsx --test tests/*.test.ts`: **906 passed**, zero failed, cancelled, skipped or pending. This is a normal CPU-side unit run, not a WebGPU/Playwright run.
- `node --import tsx scripts/export-flower-catalog.ts && python scripts/flower_inventory.py --check`: **exit 0**. The ignored catalog export had SHA-256 `cd114a063420608ebbd891a912b61982b6e23f464cde97f64fb22ea0ba539cbb`; the frozen published inventory/docs were verified, not rewritten. The bound archive, generated file and both tracked hashes permit comparison without including a third-party data dump.

Replay these invocations in the same verified environment, or copy `supplement.py` to a fresh output folder with an empty `logs/` subdirectory and run it from the frozen checkout. Validate the archived bytes with `sha256sum -c SHA256SUMS` from this evidence directory. Source remained clean after every attempt, including these two.
