# GPU-002 · Baseline WGSL validation

[Issue #85](https://github.com/NeerajCodz/LC/issues/85) tracks device validation for both baseline programs. On 2026-12-27, the original run and the adapter-attributed replay used the same [frozen BAS-001](https://github.com/NeerajCodz/LC/tree/6c3604f3b660f96d1cb708fa9261b44c0e8a78d5) checkout on native Windows x64, Node `24.16.0`, pnpm `10.28.2`, and installed `vgpu` `0.4.1`. The Node version used to run the shaders differs from BAS-001's recorded Node `24.22.3`.

```sh
pnpm check:shaders
```

The [frozen manifest](https://github.com/NeerajCodz/LC/blob/6c3604f3b660f96d1cb708fa9261b44c0e8a78d5/package.json) invokes `vgpu check … --require-validation` separately for each shader, joined by `&&`. Both the original and the attributed replay exited `0` with empty stderr and reported device validation, not parse-only success:

| Program | Mode | Attempted | Result | Diagnostics |
| --- | --- | --- | --- | --- |
| `lib/gpu/shaders/petal-tissue.wgsl` | `require` | Yes | Passed | None |
| `lib/gpu/shaders/studio-lighting.wgsl` | `require` | Yes | Passed | None |

## Run history

1. **Original, uninstrumented run.** [Structured results](shader-results.json) record both validation outcomes, the exit status, and stream sizes. Neither check identified its adapter. The separate [GPU-001 adapter report](https://github.com/NeerajCodz/LC/blob/88e0a04e46c6a74daa6e7907002e0618dcb6d897/tests/evidence/tickets/GPU-001/windows-observation/adapter-report.json) was host context only; it cannot identify the adapter used by this run.
2. **First attribution attempt.** The command exited `0`, but the inspector worker exited before it could observe adapter selection or device creation. Neither shader result from this attempt is attributed.
3. **Successful attributed replay.** The replay used Corepack to invoke pnpm `10.28.2`, without changing the manifest script. After the observer worker lifetime fix, each shader process recorded `armed`, `adapter-selected`, and `device-created`, with the same adapter fields at selection and device creation. The Dawn identity was NVIDIA GeForce RTX 3050 6GB Laptop GPU (`D3D12 driver version 32.0.16.2124`, `isFallbackAdapter: false`) in both processes. It matches the GPU-001 Dawn report and the Windows inventory's NVIDIA model and driver. The adapter identity, inventory match, and in-process device creation together support the hardware attribution; the fallback flag alone would not.

[The replay receipt](adapter-attributed-replay.json) records the two program outcomes, per-process observer evidence, versions, and SHA-256 of the raw stdout, stderr, exit record, and sidecars. The raw files remain outside Git. The replay's stdout matches the banner and JSON records in the existing [public stdout](check-shaders.stdout.txt) after applying the same redactions: the checkout path becomes `<BAS-001 checkout>` in the banner, `entry` and `deps` use repository-relative paths, and `wgsl` is replaced with `[redacted: generated WGSL omitted]`. The public copy was captured from the original run; it is not a byte-for-byte transcript of either run. There is no public stderr file because stderr was empty.

[Source hashes](source-hashes.json) pin the commit and tree and give SHA-256 of the exact Git blob contents for both WGSL files, the manifest, and the lockfile, not the Windows checkout bytes.

This records shader validation only. It does not establish tissue or HDR readback parity, visual quality, browser behavior or performance, WebGPU renderer adoption, or GPU-G0 / QA-G0 signoff.

## Capture adapter attribution on a fresh run

Use [the opt-in preload](observe-adapter.mjs) with the stock Windows x64 Dawn installation and Node `24.16.0`. From a disposable `cmd.exe` prompt in the clean frozen BAS-001 checkout, with the pinned pnpm and no Dawn binary override, set the following for the capture. Use a fresh existing directory outside both checkouts for `LC_GPU_OBSERVE_OUT` and the observer's absolute `file:` URL for `NODE_OPTIONS`. Do not include other preloads or inspector flags.

```bat
set "LC_GPU_OBSERVE_ROOT=%CD%"
set "LC_GPU_OBSERVE_OUT=<absolute capture directory>"
set "NODE_OPTIONS=--import=file:///E:/path/to/observe-adapter.mjs"
pnpm check:shaders > "%LC_GPU_OBSERVE_OUT%\check-shaders.stdout" 2> "%LC_GPU_OBSERVE_OUT%\check-shaders.stderr"
echo %ERRORLEVEL%> "%LC_GPU_OBSERVE_OUT%\check-shaders.exit"
pnpm test:gpu > "%LC_GPU_OBSERVE_OUT%\test-gpu.stdout" 2> "%LC_GPU_OBSERVE_OUT%\test-gpu.stderr"
echo %ERRORLEVEL%> "%LC_GPU_OBSERVE_OUT%\test-gpu.exit"
```

The observer requires the selected checkout as the working directory, the matching pnpm lifecycle, and an exact CLI entry/argument match or an isolated Node test child for one of the two named fixtures. A local inspector session in a worker pauses the command process at two verified lines of the installed `@vgpu/adapter-node@0.4.1` source: just after vgpu has selected the returned adapter, and just after that same function has obtained a device from it. The observer checks the executing script against the pinned source, reads only public-safe fields of that call frame's `adapter.info`, then resumes. It does not open an inspector port, run a separate GPU request, alter a method or its descriptor, change negotiation, or rewrite either checkout or its dependencies.

For each run, retain the raw command output and exit status alongside its `<entry basename>-<pid>.jsonl` sidecars. Require one sidecar for each expected entry, with `armed`, `adapter-selected`, and `device-created` records and matching adapter fields in the last two. Do not attribute a result if there is an observer error, a missing record, an unsupported process, or an ambiguous match. `adapter-selected` alone does not establish that a device was obtained. An observed identity or `isFallbackAdapter: false` alone does not establish that validation ran or passed, or that the adapter was physical; assess that against the reported hardware identity, the command results, and the GPU-001 host inventory. Preserve failures and unsupported outcomes as such. These instructions do not change the earlier receipts above.
