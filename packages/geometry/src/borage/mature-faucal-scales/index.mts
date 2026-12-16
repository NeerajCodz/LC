import { buildBorageMatureAndroecium } from "../mature-androecium/index.mjs";
import { openScaleSlots } from "./transplant.mjs";

const ns = "borage-original/cluster/1/corolla/faucal-scale/";

// Radial reach, center height, shoulder rise, depth of the backing,
// and half width in degrees about the scale's local bearing.
const profile = [
  [0.795, 1.346, 0.012, 0.102, 6.3],
  [0.759, 1.33, 0.031, 0.074, 7.4],
  [0.721, 1.308, 0.066, 0.058, 8.3],
  [0.677, 1.293, 0.092, 0.052, 9.7],
  [0.635, 1.317, 0.109, 0.051, 10.3],
  [0.603, 1.374, 0.1, 0.049, 10.4],
  [0.568, 1.419, 0.079, 0.047, 9.8],
  [0.548, 1.451, 0.056, 0.047, 8.4],
];

/**
 * Five original first-mature faucal hoods, alternating with the existing
 * stamens. Each inward-facing concavity and its notched lip are surfaces
 * of the same tissue shell as its attachment. No calibrated dimensions.
 */
export function buildBorageMatureFaucalScales() {
  const prior = buildBorageMatureAndroecium();
  const base = openScaleSlots(prior);
  const { xyz, faceIds, faceOwners } = base;
  const vertexIds = [...prior.vertexIds],
    vertexOwners = [...prior.vertexOwners];
  const positions: number[] = [],
    indices: number[] = [];
  const original = vertexIds.length;
  function vertex(owner: string, key: string, h: number, r: number, a: number) {
    const i = vertexIds.length;
    vertexIds.push(owner + "/v/" + key);
    vertexOwners.push(owner);
    positions.push(...xyz(h, r, a));
    return i;
  }
  const component = (i: number, k: number) =>
    i < original
      ? prior.referencePosition[3 * i + k]
      : positions[3 * (i - original) + k];
  function d2(a: number, b: number) {
    return [0, 1, 2].reduce(
      (d, k) => d + (component(a, k) - component(b, k)) ** 2,
      0,
    );
  }
  function band(
    owner: string,
    key: string,
    a: number[],
    b: number[],
    reverse = false,
  ) {
    const m = a.length - 1,
      n = b.length - 1;
    let k = 0;
    function face(x: number, y: number, z: number) {
      faceOwners.push(owner);
      faceIds.push(owner + "/f/" + key + "/" + k++);
      indices.push(x, reverse ? z : y, reverse ? y : z);
    }
    if (m === n) {
      for (let i = 0; i < m; i++) {
        if (d2(a[i], b[i + 1]) <= d2(a[i + 1], b[i])) {
          face(a[i], a[i + 1], b[i + 1]);
          face(a[i], b[i + 1], b[i]);
        } else {
          face(a[i], a[i + 1], b[i]);
          face(a[i + 1], b[i + 1], b[i]);
        }
      }
      return;
    }
    let i = 0,
      j = 0;
    while (i < m || j < n) {
      if (j === n || (i < m && (i + 1) * n <= (j + 1) * m)) {
        face(a[i], a[i + 1], b[j]);
        i++;
      } else {
        face(a[i], b[j + 1], b[j]);
        j++;
      }
    }
  }
  const faucalScales = base.slots.map((rim, k) => {
    const owner = ns + k,
      axis = ((2 * k + 1) * Math.PI) / base.slots.length;
    const top = [rim.slice(2, 5)],
      back = [[rim[1], rim[0], rim[5]]];
    for (const [i, [r, z, lift, thickness, width]] of profile.entries()) {
      const T: number[] = [],
        B: number[] = [];
      const phase = (Math.PI * (i + 1)) / profile.length;
      for (let j = 0; j <= 4; j++) {
        const q = (j - 2) / 2;
        const angle = axis + ((width * Math.PI) / 180) * q;
        const reach = r + 0.008 * Math.sin(phase) * q * q;
        // Mid-channel stays low behind the two-shouldered lip, with a
        // varying transverse floor, not a hole capped by a flat triangle.
        const h = z + lift * Math.sin((Math.PI / 2) * q) ** 2;
        T.push(vertex(owner, "top/" + i + "/" + j, h, reach, angle));
        B.push(
          vertex(owner, "back/" + i + "/" + j, h - thickness, reach, angle),
        );
      }
      band(owner, "top/" + i, top[i], T);
      band(owner, "back/" + i, back[i], B, true);
      top.push(T);
      back.push(B);
    }
    const left = (s: number[][]) => s.map((r) => r[0]),
      right = (s: number[][]) => s.map((r) => r[r.length - 1]);
    band(owner, "edge/left", left(top), left(back));
    band(owner, "edge/right", right(top), right(back), true);
    band(owner, "edge/lip", top[top.length - 1], back[back.length - 1]);
    return { owner, rim, top, back };
  });
  if (vertexIds.length > 65536)
    throw new RangeError("Borage faucal scales exceed Uint16");
  const referencePosition = new Float64Array(
    prior.referencePosition.length + positions.length,
  );
  const position = new Float32Array(referencePosition.length);
  referencePosition.set(prior.referencePosition);
  referencePosition.set(positions, prior.referencePosition.length);
  position.set(prior.position);
  position.set(positions, prior.position.length);
  const index = new Uint16Array(base.index.length + indices.length);
  index.set(base.index);
  index.set(indices, base.index.length);
  return {
    ...prior,
    referencePosition,
    position,
    index,
    vertexIds,
    vertexOwners,
    faceIds,
    faceOwners,
    faucalScales,
  };
}
