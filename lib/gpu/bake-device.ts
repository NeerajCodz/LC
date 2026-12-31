import type { Gpu } from "vgpu";

/** A null adapter is unsupported; a rejected or failed GPUDevice is an error. */
export async function withOptionalBakeDevice<T>(
  signal: AbortSignal,
  bake: (gpu: Gpu) => Promise<T>,
): Promise<T | null> {
  signal.throwIfAborted();
  const adapter = await navigator.gpu.requestAdapter({
    powerPreference: "low-power",
  });
  signal.throwIfAborted();
  if (!adapter) return null;

  // Keep the optional browser WebGPU implementation off the WebGL startup path.
  const { initFromDevice } = await import("vgpu");
  signal.throwIfAborted();
  const device = await adapter.requestDevice();
  try {
    signal.throwIfAborted();
    // vgpu borrows this device; it does not destroy it on disposal.
    const gpu = await initFromDevice(device);
    try {
      signal.throwIfAborted();
      return await bake(gpu);
    } finally {
      gpu.dispose();
    }
  } finally {
    device.destroy();
  }
}
