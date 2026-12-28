import {
  DataTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  type WebGLRenderer,
} from "three";
import {
  getTissueSnapshot,
  subscribeTissueSnapshot,
  type TissueSnapshot,
} from "../gpu/tissue-atlas";

type TissueUniforms = {
  uTissueAtlas: { value: DataTexture | null };
  uTissueReady: { value: boolean };
};

type RendererTissue = {
  uniforms?: TissueUniforms;
  leases: number;
  released: boolean;
  unsubscribe?: () => void;
  detachContextLoss?: () => void;
};

const entries = new WeakMap<WebGLRenderer, RendererTissue>();
const neutral = {
  data: new Uint8Array([128, 128, 128, 255]),
  width: 1,
  height: 1,
};

function getEntry(renderer: WebGLRenderer): RendererTissue {
  let entry = entries.get(renderer);
  if (!entry) {
    entry = { leases: 0, released: false };
    entries.set(renderer, entry);
  }
  return entry;
}

function disposeTexture(entry: RendererTissue) {
  entry.unsubscribe?.();
  entry.unsubscribe = undefined;
  entry.detachContextLoss?.();
  entry.detachContextLoss = undefined;
  const uniforms = entry.uniforms;
  if (!uniforms) return;

  // Three can keep the uniform cells in compiled material state, including
  // across an effect release and immediate reacquire of the same renderer.
  const texture = uniforms.uTissueAtlas.value;
  uniforms.uTissueAtlas.value = null;
  uniforms.uTissueReady.value = false;
  texture?.dispose();
}

function updateTexture(
  texture: DataTexture,
  uniforms: TissueUniforms,
  snapshot: TissueSnapshot,
) {
  if (texture.image.data !== snapshot.data) {
    texture.image = snapshot;
    texture.needsUpdate = true;
  }
  uniforms.uTissueReady.value = true;
}

function bindTexture(
  renderer: WebGLRenderer,
  entry: RendererTissue,
  uniforms: TissueUniforms,
) {
  if (entry.released) return;
  // Shader-injection callers can pass a renderer stub with no native context.
  if (renderer.getContext?.().isContextLost()) {
    disposeTexture(entry);
    return;
  }

  const snapshot = getTissueSnapshot();
  let texture = uniforms.uTissueAtlas.value;
  if (!texture) {
    const { data, width, height } = snapshot ?? neutral;
    // Keep Three's default flipY=false: the baked field's row zero is v=0.
    texture = new DataTexture(data, width, height);
    texture.name = "Botanical tissue";
    texture.magFilter = LinearFilter;
    texture.minFilter = LinearMipmapLinearFilter;
    texture.generateMipmaps = true;
    texture.needsUpdate = true;
    uniforms.uTissueAtlas.value = texture;

    const canvas = renderer.domElement;
    if (canvas) {
      const lose = () => disposeTexture(entry);
      canvas.addEventListener("webglcontextlost", lose);
      entry.detachContextLoss = () => {
        canvas.removeEventListener("webglcontextlost", lose);
      };
    }
  }
  if (snapshot) updateTexture(texture, uniforms, snapshot);

  // Direct/unleased callers can compile without a process-wide subscription.
  // After restoration Three recompiles, lazily binding the latest field again.
  if (entry.leases && !entry.unsubscribe) {
    const ownedTexture = texture;
    entry.unsubscribe = subscribeTissueSnapshot((next) => {
      updateTexture(ownedTexture, uniforms, next);
    });
  }
}

/** Uniform cells and the texture wrapper are local to the compiling renderer. */
export function getTissueUniforms(renderer: WebGLRenderer): TissueUniforms {
  const entry = getEntry(renderer);
  const uniforms = (entry.uniforms ??= {
    uTissueAtlas: { value: null },
    uTissueReady: { value: false },
  });
  bindTexture(renderer, entry, uniforms);
  return uniforms;
}

/** Keep a renderer's texture current until its last canvas owner releases it. */
export function leaseTissueTextures(renderer: WebGLRenderer): () => void {
  let leased: RendererTissue | undefined = getEntry(renderer);
  if (leased.leases++ === 0) {
    leased.released = false;
    if (leased.uniforms) bindTexture(renderer, leased, leased.uniforms);
  }

  return () => {
    if (!leased) return;
    const entry = leased;
    leased = undefined;
    if (--entry.leases !== 0) return;
    entry.released = true;
    disposeTexture(entry);
  };
}
