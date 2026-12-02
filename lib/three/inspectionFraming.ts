import {
  Box3,
  InstancedMesh,
  Matrix4,
  Mesh,
  Vector3,
  type Object3D,
} from "three";
import type { Vec3 } from "../flowers/types";

export interface InspectionCameraDirection {
  back?: Vec3;
  up?: Vec3;
  elevation?: number;
}

/** Fit the visible, posed flower head without including its invisible input mesh. */
export function fitFlowerCloseUp(
  head: Object3D,
  aspect: number,
  fov: number,
  direction: Vec3,
) {
  const bounds = new Box3(),
    posed = new Box3(),
    parts: Mesh[] = [];
  head.updateWorldMatrix(true, true);
  head.traverseVisible((part) => {
    if (!(part instanceof Mesh)) return;
    parts.push(part);
    if (part instanceof InstancedMesh) {
      part.computeBoundingBox();
      if (part.boundingBox)
        bounds.union(
          posed.copy(part.boundingBox).applyMatrix4(part.matrixWorld),
        );
    } else {
      const { geometry } = part;
      if (!geometry.boundingBox) geometry.computeBoundingBox();
      if (geometry.boundingBox)
        bounds.union(
          posed.copy(geometry.boundingBox).applyMatrix4(part.matrixWorld),
        );
    }
  });
  if (bounds.isEmpty()) return undefined;

  const frame = fitInspectionBounds(bounds, aspect, fov, undefined, {
    back: direction,
  });
  const target = new Vector3(...frame.target),
    back = new Vector3(...direction).normalize(),
    up = new Vector3(...frame.up),
    right = new Vector3().crossVectors(up, back),
    point = new Vector3(),
    instance = new Matrix4(),
    world = new Matrix4();
  const vertical = Math.tan((fov * Math.PI) / 360) * 0.87,
    horizontal = vertical * Math.max(0.1, aspect);
  let distance = 1.2;
  // Sample the shells directly. A world-aligned bounding box reserves a large
  // empty foreground corner for a tilted or strongly cupped flower.
  for (const part of parts) {
    const { geometry } = part;
    const shells = [
      geometry.getAttribute("position"),
      ...(geometry.morphAttributes.position ?? []),
    ];
    const count = part instanceof InstancedMesh ? part.count : 1;
    for (let slot = 0; slot < count; slot++) {
      world.copy(part.matrixWorld);
      if (part instanceof InstancedMesh) {
        part.getMatrixAt(slot, instance);
        world.multiply(instance);
      }
      for (const shell of shells) {
        if (!shell) continue;
        const stride = Math.max(1, Math.ceil(shell.count / 192));
        for (let i = 0; i < shell.count; i += stride) {
          point.fromBufferAttribute(shell, i).applyMatrix4(world).sub(target);
          distance = Math.max(
            distance,
            point.dot(back) + Math.abs(point.dot(right)) / horizontal,
            point.dot(back) + Math.abs(point.dot(up)) / vertical,
          );
        }
      }
    }
  }
  const position = target.clone().addScaledVector(back, distance + 0.05);
  return { position: position.toArray(), target: frame.target };
}

/** One-time debug camera fit; all corners retain margin, including tall shoots. */
export function fitInspectionBounds(
  box: Box3,
  aspect: number,
  fov: number,
  macroTarget?: Vec3,
  direction: InspectionCameraDirection = {},
) {
  const target = macroTarget
    ? new Vector3(...macroTarget)
    : box.getCenter(new Vector3());
  const elevation = direction.elevation ?? Math.atan(0.16),
    back = direction.back
      ? new Vector3(...direction.back).normalize()
      : new Vector3(0, Math.sin(elevation), Math.cos(elevation)),
    referenceUp = new Vector3(...(direction.up ?? [0, 1, 0]));
  if (Math.abs(referenceUp.dot(back)) > 0.999) referenceUp.set(0, 0, 1);
  const right = new Vector3().crossVectors(referenceUp, back).normalize(),
    up = new Vector3().crossVectors(back, right).normalize();
  const vertical = Math.tan((fov * Math.PI) / 360),
    horizontal = vertical * Math.max(0.1, aspect);
  const corner = new Vector3();
  let distance = 0.2;
  for (let i = 0; i < 8; i++) {
    corner
      .set(
        i & 1 ? box.max.x : box.min.x,
        i & 2 ? box.max.y : box.min.y,
        i & 4 ? box.max.z : box.min.z,
      )
      .sub(target);
    const depth = corner.dot(back);
    distance = Math.max(
      distance,
      depth + Math.abs(corner.dot(right)) / (horizontal * 0.9),
      depth + Math.abs(corner.dot(up)) / (vertical * 0.9),
    );
  }
  const position = target.clone().addScaledVector(back, distance + 0.03);
  return {
    position: [position.x, position.y, position.z] as Vec3,
    target: [target.x, target.y, target.z] as Vec3,
    up: [up.x, up.y, up.z] as Vec3,
  };
}
