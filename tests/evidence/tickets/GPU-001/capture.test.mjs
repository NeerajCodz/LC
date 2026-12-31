import assert from "node:assert/strict";
import { test } from "node:test";
import { deviceMatrix, queryAdapter, summarizeDoctor } from "./capture.mjs";

const ask = (requestAdapter) => queryAdapter({ requestAdapter }, {});

function reject(error) {
  return async () => { throw error; };
}

test("only a resolved null is a genuine no-adapter result", async () => {
  const cases = [
    [() => Promise.resolve(null), "no-adapter"],
    [reject(new DOMException("Adapter access blocked", "NotAllowedError")), "permission-denied"],
    [reject(Object.assign(new Error("Driver access denied"), { code: "EACCES" })), "permission-denied"],
    [reject(new Error("Dawn device discovery failed")), "error"],
    [reject(Object.assign(new Error("No WebGPU adapter available"), { code: "VGPU-NODE-NO-ADAPTER" })), "error"],
    [() => Promise.resolve(undefined), "error"],
  ];
  for (const [request, status] of cases) {
    const result = await ask(request);
    assert.equal(result.status, status);
    assert.equal(result.adapter, null);
  }
  const unavailable = await queryAdapter({}, {});
  assert.equal(unavailable.status, "unavailable");
  assert.equal(unavailable.adapter, null);
});

test("a returned adapter with missing or inaccessible fields does not imply unsupported features", async () => {
  const { status, adapter } = await ask(async () => ({
    get info() { throw new Error("Info is not exposed"); },
    limits: { get maxBufferSize() { throw new Error("Limit is not exposed"); } },
  }));
  assert.equal(status, "adapter-present");
  assert.equal(adapter.info.description, null);
  assert.equal(adapter.info.driverVersion, null);
  assert.equal(adapter.features, null);
  assert.equal(adapter.timestampQuery, null);
  assert.equal(adapter.limits, null);
  assert.equal(adapter.bufferLimits.maxBufferSize, null);
  assert.equal(adapter.isFallbackAdapter, null);
  assert.equal(adapter.textureFormats.status, "unavailable");

  const emptyFeatures = await ask(async () => ({ features: new Set() }));
  assert.deepEqual(emptyFeatures.adapter.features, []);
  assert.equal(emptyFeatures.adapter.timestampQuery, false);
});

test("adapter inventory retains iterable features and inherited native limit getters", async () => {
  class NativeLimits {
    get maxBufferSize() { return 268435456; }
    get minUniformBufferOffsetAlignment() { return 256; }
  }
  const { adapter } = await ask(async () => ({
    info: { vendor: "Advanced Micro Devices, Inc. [AMD/ATI]", description: "AMD Radeon Graphics", driverDescription: "C:\\Users\\private\\Driver", isFallbackAdapter: false },
    features: new Set(["timestamp-query", "depth-clip-control"]),
    limits: new NativeLimits(),
  }));
  assert.equal(adapter.info.vendor, "Advanced Micro Devices, Inc. [AMD/ATI]");
  assert.equal(adapter.info.driverDescription, null);
  assert.deepEqual(adapter.features, ["depth-clip-control", "timestamp-query"]);
  assert.equal(adapter.timestampQuery, true);
  assert.equal(adapter.limits.maxBufferSize, 268435456);
  assert.equal(adapter.bufferLimits.minUniformBufferOffsetAlignment, 256);
  assert.equal(adapter.bufferLimits.maxStorageBufferBindingSize, null);
  assert.equal(adapter.isFallbackAdapter, false);
  assert.equal(adapter.adapterKind, "not-established");
});

test("native software adapter evidence cannot promote a physical or browser matrix row", async () => {
  const result = await ask(async () => ({ info: { description: "SwiftShader", isFallbackAdapter: true } }));
  const matrix = deviceMatrix(result);
  assert.equal(matrix.nativeNode.status, "adapter-present");
  assert.equal(matrix.nativeNode.adapterKind, "software");
  assert.equal(matrix.nativeNode.physicalDeviceClass, null);
  assert.equal(matrix.nativeNode.browser, null);
  assert.deepEqual(matrix.targets.map(({ target }) => target), [
    "high-end-discrete-desktop-gpu", "mainstream-discrete-or-integrated-laptop", "modern-android",
    "iphone-ipad", "lower-capability-phones", "safari-webkit", "chromium", "firefox",
  ]);
  for (const target of matrix.targets) {
    assert.equal(target.disposition, "not-run");
    assert.equal(target.physicalDevice, null);
    assert.equal(target.browser, null);
    assert.equal(target.emulation, null);
  }
});

test("doctor failure does not produce an adapter or a no-adapter classification", () => {
  const failedOutput = "Verdict: unhealthy\nAdapter: none\n\nFindings:\n  [FAIL] render: VGPU-NODE-NO-ADAPTER: No WebGPU adapter available.\n";
  assert.deepEqual(summarizeDoctor(failedOutput, { exitCode: 1 }), { status: "unhealthy", adapter: null });
  const okOutput = "Verdict: healthy\r\nAdapter: llvmpipe (LLVM 19) (cpu)\r\n\r\nFindings:\r\n  [OK] render: Rendered and read back a 16x16 offscreen target.\r\n";
  assert.deepEqual(summarizeDoctor(okOutput, { exitCode: null, signal: "SIGKILL" }), { status: "doctor-failed", adapter: null });
  assert.deepEqual(summarizeDoctor(okOutput, { exitCode: 0 }), { status: "healthy", adapter: { name: "llvmpipe (LLVM 19)", type: "cpu" } });
});
