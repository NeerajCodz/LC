import {
  Box3,
  BufferAttribute,
  BufferGeometry,
  Mesh,
  Sphere,
  Vector3,
  type Material,
} from "three";
import type { LegacyRoseShellBuffers } from "../../../geometry/src/rose/legacy-shell-preview";

const AXES = ["x", "y", "z"] as const;
const FROZEN_NO_MOTION_MIN_WEIGHT = -0.0072;
const float64Bits = new DataView(new ArrayBuffer(8));

function nextUp(value: number): number {
  if (value === 0) return Number.MIN_VALUE;
  if (value === Infinity) return value;
  float64Bits.setFloat64(0, value);
  const bits = float64Bits.getBigUint64(0);
  float64Bits.setBigUint64(0, value > 0 ? bits + 1n : bits - 1n);
  return float64Bits.getFloat64(0);
}

function nextDown(value: number): number {
  return -nextUp(-value);
}

function signedMorphBox(open: Float32Array, folded: Float32Array): Box3 {
  const box = new Box3();
  for (let i = 0; i < open.length; i++) {
    const axis = AXES[i % 3];
    const base = open[i];
    const delta = folded[i] - base;
    const deltaLow = nextDown(delta);
    const deltaHigh = nextUp(delta);

    // Every vertex component is affine in weight. Enclose both extrema of
    // base + delta*weight with directed rounding after each operation. The
    // negative endpoint reverses the interval; at 1 the product is exact.
    const signedLow = nextDown(
      base + nextDown(deltaHigh * FROZEN_NO_MOTION_MIN_WEIGHT),
    );
    const signedHigh = nextUp(
      base + nextUp(deltaLow * FROZEN_NO_MOTION_MIN_WEIGHT),
    );
    const foldedLow = nextDown(base + deltaLow);
    const foldedHigh = nextUp(base + deltaHigh);
    box.min[axis] = Math.min(box.min[axis], signedLow, foldedLow);
    box.max[axis] = Math.max(box.max[axis], signedHigh, foldedHigh);
  }
  return box;
}

function encloseBox(box: Box3): Sphere {
  const center = box.getCenter(new Vector3());
  if (box.isEmpty()) return new Sphere(center, 0);

  // Bound the farthest box corner from the actual rounded center.
  let distanceSquared = 0;
  for (const axis of AXES) {
    const extent = nextUp(
      Math.max(center[axis] - box.min[axis], box.max[axis] - center[axis]),
    );
    distanceSquared = nextUp(distanceSquared + nextUp(extent * extent));
  }
  return new Sphere(center, nextUp(Math.sqrt(distanceSquared)));
}

export interface RoseShellMeshPreviewOptions {
  /** Opt in only for raw weights from the frozen authored no-motion Rose layout. */
  readonly foldWeightProfile?: "frozen-authored-no-motion";
}

/** Unpublished Rose-shell handle. The host owns placement and the material. */
export interface RoseShellMeshPreview<M extends Material = Material> {
  /** Borrowed mesh for attachment/transforms only; valid until dispose(). */
  readonly mesh: Mesh<BufferGeometry, M>;
  /** Open = 0, folded = 1. The host chooses when to update. */
  setFoldWeight(weight: number): void;
  /** Detach the mesh and release its geometry, not the borrowed material. */
  dispose(): void;
}

/** Adapt a trusted GEO-001 preview result without modifying or retaining its arrays. */
export function createRoseShellMeshPreview<M extends Material>(
  source: LegacyRoseShellBuffers,
  material: M,
  options?: RoseShellMeshPreviewOptions,
): RoseShellMeshPreview<M> {
  const minWeight =
    options?.foldWeightProfile === "frozen-authored-no-motion"
      ? FROZEN_NO_MOTION_MIN_WEIGHT
      : 0;
  const positions = source.positions.slice();
  const closedPositions = source.closedPositions.slice();
  const geometry = new BufferGeometry();
  geometry.setIndex(new BufferAttribute(source.indices.slice(), 1));
  geometry.setAttribute("position", new BufferAttribute(positions, 3));
  geometry.setAttribute(
    "normal",
    new BufferAttribute(source.normals.slice(), 3),
  );
  geometry.setAttribute("uv", new BufferAttribute(source.uvs.slice(), 2));
  geometry.setAttribute("color", new BufferAttribute(source.colors.slice(), 3));
  geometry.morphTargetsRelative = false;
  geometry.morphAttributes.position = [new BufferAttribute(closedPositions, 3)];
  geometry.morphAttributes.normal = [
    new BufferAttribute(source.closedNormals.slice(), 3),
  ];

  if (minWeight === 0) {
    // Keep the original Three bounds for the default convex interpolation.
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
  } else {
    // The authored signed profile extrapolates beyond the open shell.
    const box = signedMorphBox(positions, closedPositions);
    geometry.boundingBox = box;
    geometry.boundingSphere = encloseBox(box);
  }

  let owned:
    { mesh: Mesh<BufferGeometry, M>; geometry: BufferGeometry } | undefined = {
    mesh: new Mesh(geometry, material),
    geometry,
  };

  function getActiveMesh() {
    if (!owned) throw new Error("Rose shell mesh preview is disposed");
    return owned.mesh;
  }

  return {
    get mesh() {
      return getActiveMesh();
    },
    setFoldWeight(weight) {
      const mesh = getActiveMesh();
      if (!Number.isFinite(weight) || weight < minWeight || weight > 1) {
        throw new RangeError(
          `fold weight must be a finite number from ${minWeight} through 1`,
        );
      }
      // Mesh constructs its per-instance influences from the morphs set above.
      mesh.morphTargetInfluences![0] = weight;
    },
    dispose() {
      const shell = owned;
      if (!shell) return;
      // Revoke the handle before detaching; host removal events can re-enter.
      owned = undefined;
      try {
        shell.mesh.removeFromParent();
      } finally {
        shell.geometry.dispose();
      }
    },
  };
}
