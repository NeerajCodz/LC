import {
  DataTexture,
  DataUtils,
  EquirectangularReflectionMapping,
  HalfFloatType,
  LinearFilter,
  PMREMGenerator,
  RGBAFormat,
  type WebGLRenderer,
  type WebGLRenderTarget,
} from "three";
import { queueOptionalBake } from "../gpu/bake-queue";
import { studioRadiance } from "../gpu/studio-field";
import { isConstrainedDevice } from "../performance";

type StudioPixels = { data: Uint16Array; width: number; height: number };
export type FilteredStudio = {
  target: WebGLRenderTarget;
  backend: "vgpu" | "webgl";
};
type UpgradeSubscriber = (studio: FilteredStudio) => void;

interface EnvironmentCache {
  users: number;
  ready: Promise<FilteredStudio | undefined>;
  subscribe(subscriber: UpgradeSubscriber): void;
  unsubscribe(subscriber: UpgradeSubscriber): void;
  dispose(): void;
}

let cpuStudio: DataTexture | undefined;
let gpuStudio: DataTexture | undefined;
let upgradeField: "pending" | "unavailable" | StudioPixels | undefined;
const pendingUpgrades = new Set<(field: StudioPixels) => void>();

function textureFrom(data: Uint16Array, width: number, height: number) {
  const texture = new DataTexture(
    data,
    width,
    height,
    RGBAFormat,
    HalfFloatType,
  );
  texture.mapping = EquirectangularReflectionMapping;
  texture.minFilter = texture.magFilter = LinearFilter;
  texture.name = "Botanical studio radiance";
  texture.needsUpdate = true;
  return texture;
}

function prepareCpuStudio(): DataTexture {
  // Preserve the same light positions, colors, and HDR range without WebGPU.
  const width = isConstrainedDevice() ? 256 : 512,
    height = width / 2,
    data = new Uint16Array(width * height * 4);
  const alpha = DataUtils.toHalfFloat(1);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const rgb = studioRadiance((x + 0.5) / width, (y + 0.5) / height),
        offset = (y * width + x) * 4;
      for (let channel = 0; channel < 3; channel++)
        data[offset + channel] = DataUtils.toHalfFloat(rgb[channel]);
      data[offset + 3] = alpha;
    }
  return textureFrom(data, width, height);
}

async function bakeGpuStudio(signal: AbortSignal): Promise<StudioPixels> {
  signal.throwIfAborted();
  // Load the WebGPU-only modules outside the WebGL startup path.
  const { init } = await import("vgpu");
  signal.throwIfAborted();
  // init rejects without a device. Only a successful device can reach the shader.
  const gpu = await init({ powerPreference: "low-power" });
  try {
    signal.throwIfAborted();
    const [{ default: source }, { renderStudio }] = await Promise.all([
      import("../gpu/shaders/studio-lighting.wgsl"),
      import("../gpu/render-studio"),
    ]);
    signal.throwIfAborted();
    const width = isConstrainedDevice() ? 256 : 1024;
    const height = width / 2;
    const data = await renderStudio(gpu, source, width, height, signal);
    signal.throwIfAborted();
    return { data, width, height };
  } finally {
    gpu.dispose();
  }
}

function reportUpgradeFailure(error: unknown) {
  if (process.env.NODE_ENV === "development")
    console.info("Studio lighting uses its WebGL fallback:", error);
}

function requestUpgrade(publish: (field: StudioPixels) => void) {
  if (upgradeField === undefined) {
    upgradeField = "pending";
    void queueOptionalBake("studio", {
      supported: () => typeof navigator !== "undefined" && !!navigator.gpu,
      run: bakeGpuStudio,
    }).then((result) => {
      if (result.state === "complete") {
        upgradeField = result.value;
        for (const notify of pendingUpgrades) notify(result.value);
      } else {
        upgradeField = "unavailable";
        if (result.state === "failed") reportUpgradeFailure(result.error);
      }
      pendingUpgrades.clear();
    });
  }
  if (upgradeField === "pending") pendingUpgrades.add(publish);
  else if (upgradeField !== "unavailable") {
    const field = upgradeField;
    queueMicrotask(() => publish(field));
  }
}

function filterStudio(
  gl: WebGLRenderer,
  texture: DataTexture,
  backend: FilteredStudio["backend"],
): FilteredStudio {
  const pmrem = new PMREMGenerator(gl);
  try {
    return { target: pmrem.fromEquirectangular(texture), backend };
  } finally {
    pmrem.dispose();
  }
}

function createEnvironment(gl: WebGLRenderer): EnvironmentCache {
  const subscribers = new Set<UpgradeSubscriber>();
  let lost = false;
  let cpu: FilteredStudio | undefined;
  let gpu: FilteredStudio | null | undefined;
  const isLive = () =>
    !lost && entry.users > 0 && !gl.getContext().isContextLost();

  function publishUpgrade(field: StudioPixels) {
    if (!subscribers.size || !isLive()) return;
    if (gpu === undefined) {
      try {
        const texture = (gpuStudio ??= textureFrom(
          field.data,
          field.width,
          field.height,
        ));
        const filtered = filterStudio(gl, texture, "vgpu");
        if (!isLive()) {
          filtered.target.dispose();
          return;
        }
        gpu = filtered;
      } catch (error) {
        gpu = null;
        reportUpgradeFailure(error);
      }
    }
    for (const subscriber of subscribers) {
      subscribers.delete(subscriber);
      if (gpu && isLive()) subscriber(gpu);
    }
  }

  function onContextLost() {
    lost = true;
    subscribers.clear();
    pendingUpgrades.delete(publishUpgrade);
  }
  gl.domElement.addEventListener("webglcontextlost", onContextLost);

  const entry: EnvironmentCache = {
    users: 0,
    ready: Promise.resolve().then(() => {
      if (!isLive()) return;
      const studio = filterStudio(
        gl,
        (cpuStudio ??= prepareCpuStudio()),
        "webgl",
      );
      if (!isLive()) {
        studio.target.dispose();
        return;
      }
      return (cpu = studio);
    }),
    subscribe(subscriber: UpgradeSubscriber) {
      if (!isLive() || upgradeField === "unavailable") return;
      subscribers.add(subscriber);
      requestUpgrade(publishUpgrade);
    },
    unsubscribe(subscriber: UpgradeSubscriber) {
      subscribers.delete(subscriber);
      if (!subscribers.size) pendingUpgrades.delete(publishUpgrade);
    },
    dispose() {
      gl.domElement.removeEventListener("webglcontextlost", onContextLost);
      // A lease may keep using its CPU target without subscribing to upgrades.
      cpu?.target.dispose();
      gpu?.target.dispose();
    },
  };
  return entry;
}

const environments = new WeakMap<WebGLRenderer, EnvironmentCache>();

/** CPU-ready environment and an optional later upgrade, shared per renderer. */
export function acquireStudioEnvironment(gl: WebGLRenderer) {
  let cached = environments.get(gl);
  if (!cached) {
    cached = createEnvironment(gl);
    environments.set(gl, cached);
  }
  const entry = cached;
  entry.users++;
  let released = false;
  let subscriber: UpgradeSubscriber | undefined;
  return {
    ready: entry.ready,
    /** Register once, after applying the CPU environment. */
    onUpgrade(notify: UpgradeSubscriber) {
      if (released || subscriber) return;
      subscriber = notify;
      entry.subscribe(notify);
    },
    release() {
      if (released) return;
      released = true;
      if (subscriber) entry.unsubscribe(subscriber);
      if (--entry.users !== 0) return;
      queueMicrotask(() => {
        // Strict Mode's cleanup/remount reuses this pending environment.
        if (entry.users !== 0 || environments.get(gl) !== entry) return;
        environments.delete(gl);
        entry.dispose();
      });
    },
  };
}
