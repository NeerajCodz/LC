import type { RoseOrganView } from "@lc/react/rose";
import { OrthographicCamera, PerspectiveCamera, Vector3 } from "three";

const contextHalfFov = (19 * Math.PI) / 180;
// Look more from the front than from above: the upper leaf surfaces and
// stem insertion remain visible while the open crown projects above the pane.
const leafEye = new Vector3(0.2, 0.54, 0.81).normalize().multiplyScalar(0.24);

export function createRoseInspectionCameras() {
  const context = new PerspectiveCamera(38, 4 / 3, 0.02, 4);
  context.position.set(0.29, 0.29, 0.41);
  context.lookAt(0, 0.145, 0);
  return {
    context,
    leaf: new OrthographicCamera(-1, 1, 1, -1, 0.001, 2),
  };
}

export function fitRoseContext(camera: PerspectiveCamera, aspect: number) {
  if (camera.aspect === aspect) return;
  camera.aspect = aspect;
  // Keep both axes at least as wide as the original full-specimen view.
  const widthFit = Math.max(1, (4 / 3) / aspect);
  camera.fov = (360 / Math.PI) * Math.atan(Math.tan(contextHalfFov) * widthFit);
  camera.updateProjectionMatrix();
}

export function fitRoseLeaf(
  camera: OrthographicCamera,
  { bounds: { min, max }, insertion: { point } }: RoseOrganView,
  aspect: number,
) {
  const left = Math.min(min[0], point[0]);
  const right = Math.max(max[0], point[0]);
  const bottom = Math.min(min[1], point[1]);
  const top = Math.max(max[1], point[1]);
  const back = Math.min(min[2], point[2]);
  const front = Math.max(max[2], point[2]);
  const x = (left + right) / 2;
  const y = (bottom + top) / 2;
  const z = (back + front) / 2;
  camera.position.set(x + leafEye.x, y + leafEye.y, z + leafEye.z);
  camera.lookAt(x, y, z);
  camera.updateMatrixWorld();

  // Project the AABB half-extents onto the camera axes. This encloses all
  // eight corners, plus margin for the stem immediately around the insertion.
  const dx = (right - left) / 2;
  const dy = (top - bottom) / 2;
  const dz = (front - back) / 2;
  const m = camera.matrixWorld.elements;
  const halfWidth =
    Math.abs(m[0]) * dx + Math.abs(m[1]) * dy + Math.abs(m[2]) * dz;
  const halfHeight =
    Math.abs(m[4]) * dx + Math.abs(m[5]) * dy + Math.abs(m[6]) * dz;
  const fit = 1.2 * Math.max(halfHeight, halfWidth / aspect);
  camera.left = -fit * aspect;
  camera.right = fit * aspect;
  camera.top = fit;
  camera.bottom = -fit;
  camera.updateProjectionMatrix();
}
