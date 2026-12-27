# GPU-004 native replay

This is an opt-in, headless evidence harness, not part of the normal test suite. From the repository root, with dependencies installed and a working native vgpu/Dawn adapter:

```sh
node --import tsx tests/evidence/tickets/GPU-004/replay-native.mjs
```

The script uses the installed `vgpu/node` `init` function (locally named `createGpuHost`) and the production optional-bake queue. It reads only the repository's fixed WGSL shaders. It logs the adapter information surfaced by vgpu, start/end ordering, publication, disposal, and separate queued-cancellation, active-cancellation, unsupported, and failure controls as JSON lines. The successful replay runs the existing tissue and studio renderers once per id at 256×256 and 256×128, respectively; duplicate requests must share the same promise. It checks readback lengths, not CPU pixel equivalence; existing GPU tests cover that comparison.

The active cancellation control aborts the queue after a real tissue draw and readback have started. vgpu's `read()` does not accept an abort signal, so the harness drains the readback and disposes the device in `finally`, while checking that the cancelled result cannot be published. This does not claim interruption of submitted GPU commands. A missing native adapter or a shader/device failure makes the replay fail rather than reporting GPU success. Adapter identity is whatever the runtime exposes and may identify a software adapter.

This headless replay does not measure a first visible frame or prove browser behavior; those require a separate real-browser observation.

## Production browser replay

Start the production build on port 1607. With the pinned full Chromium build
installed on a Windows NVIDIA/D3D11 host, run:

```sh
node --import tsx tests/evidence/tickets/GPU-004/replay-browser.mjs "$PRIVATE_OUTPUT"
```

Pass a new directory outside the checkout. In the recorded run, actual
WebGL specimen pixels appeared while the first real adapter request was
held. After release, each bake made one GPU readback and destroyed its
device. The page then retried after WebGL context loss. The original
renderer disposed both of its PMREM targets once; both replacement targets
were live at the recovered observation. The four temporary source textures
actually used for PMREM filtering (two per renderer) were each used in just
one renderer and disposed once. The replacement built its own targets from
cached radiance, with no new bake request or readback. A cached result does
not guarantee a CPU fallback frame is displayed before the cached result.

The [recorded result](service-lifecycle.json) binds the corrected physical
run, native replay, and private capture hashes. Source hashes are based on
the checkout's raw file bytes with mixed line endings, not Git blob digests.
In a separate, earlier run, the pinned **headless shell** denied device
creation because DXC could not load. WebGL remained usable, but that run
produced no GPU readback and is not counted as a GPU pass.

The separate
[Playwright fallback checks](../../../browser/optional-bake-fallback.spec.ts)
cover disabled capability, a null adapter, and held or rejected requests,
with actual WebGL recovery pixels. A null adapter means the bake is
unsupported; a rejected adapter or device request is a failed bake. Neither
blocks WebGL. Final targeted evidence: 29 CPU tests, 2 native shader tests,
and 8 browser tests passed, along with the production build, root typecheck,
scoped LSP diagnostics, and scoped lint.

These sequential observations do not sign off on simultaneous contexts,
visual parity, FPS, startup timing, cross-device behavior, or GPU-G1, and
do not require WebGPU.
