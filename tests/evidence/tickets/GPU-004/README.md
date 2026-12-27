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

Pass a new directory outside the checkout. The replay waits for actual
specimen pixels while the first real adapter request is held. It then
releases that request, observes one GPU readback and device destruction per
bake, and uses the page's explicit retry after WebGL context loss. Observed
PMREM targets are owned by the renderer that drew them: the lost renderer's
two targets are released; the replacement renders using the cached CPU
fields and then upgrades without submitting another GPU bake.

The [recorded result](service-lifecycle.json) binds the observed run, source,
and private capture hashes. The same pinned **headless shell** denied device
creation because DXC could not load; that run retained its WebGL fallback
and is not counted as a GPU pass. The separate
[Playwright fallback checks](../../../browser/optional-bake-fallback.spec.ts)
cover disabled capability and held/rejected requests, with actual recovery
pixels. These observations are not startup timings, visual equivalence,
cross-device coverage, or a requirement to enable WebGPU.
