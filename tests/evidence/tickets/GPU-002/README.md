# GPU-002 · Baseline WGSL validation

[Issue #85](https://github.com/NeerajCodz/LC/issues/85) tracks device validation for both baseline programs. The recorded native Windows run used [frozen BAS-001](https://github.com/NeerajCodz/LC/tree/6c3604f3b660f96d1cb708fa9261b44c0e8a78d5), Node `24.16.0`, pnpm `10.28.2`, and installed `vgpu` `0.4.1`.

```sh
pnpm check:shaders
```

The [frozen manifest](https://github.com/NeerajCodz/LC/blob/6c3604f3b660f96d1cb708fa9261b44c0e8a78d5/package.json) invokes `vgpu check … --require-validation` separately for each shader, joined by `&&`. The command exited `0` with empty stderr. Both checks reported device validation, not parse-only success:

| Program | Mode | Attempted | Result | Diagnostics |
| --- | --- | --- | --- | --- |
| `lib/gpu/shaders/petal-tissue.wgsl` | `require` | Yes | Passed | None |
| `lib/gpu/shaders/studio-lighting.wgsl` | `require` | Yes | Passed | None |

Neither check reports which adapter it used. The separate [GPU-001 adapter report](https://github.com/NeerajCodz/LC/blob/88e0a04e46c6a74daa6e7907002e0618dcb6d897/tests/evidence/tickets/GPU-001/windows-observation/adapter-report.json) records a Dawn adapter identifying itself as an NVIDIA GeForce RTX 3050 6GB Laptop GPU (`D3D12 driver version 32.0.16.2124`, `isFallbackAdapter: false`). That is host context, not proof that either shader process selected that adapter.

- [Structured results](shader-results.json) record both validation outcomes, adapter attribution limits, the command exit status, and stream sizes.
- [Public stdout](check-shaders.stdout.txt) preserves the command banner and both diagnostic and reflection records, but is not a byte-for-byte transcript. The checkout path is replaced by `<BAS-001 checkout>` in the banner and by repository-relative paths in JSON `entry` and `deps`. Each `wgsl` value is replaced with `[redacted: generated WGSL omitted]` to avoid duplicating generated source and exposing embedded local paths. The original streams and exit record are kept outside Git; there is no public stderr file because it was empty.
- [Source hashes](source-hashes.json) pin the commit and tree and give SHA-256 of the exact Git blob contents for both WGSL files, the manifest, and the lockfile, not the Windows checkout bytes.

This records shader validation only. It does not establish tissue or HDR readback parity, visual quality, browser behavior or performance, WebGPU renderer adoption, or GPU-G0 / QA-G0 signoff.
