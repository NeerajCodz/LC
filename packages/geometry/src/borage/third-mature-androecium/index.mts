import { buildBorageFourthMaturePerianth } from "../fourth-mature-perianth/index.mjs";
import { cross, sub, type Vec } from "../rooted-fork/path.mjs";
import {
  thirdFilamentSlots,
  stamenId,
  type ThirdStamenInput,
} from "./transplant.mjs";
import { thirdStamenProfile } from "./profiles.mjs";

type Local = ReturnType<typeof thirdStamenProfile>["apex"];
const norm2 = (a: Vec) => a[0] ** 2 + a[1] ** 2 + a[2] ** 2;

/** Original static filament and anther bodies for the third mature bloom.
 * Graft onto five actual tube apertures without shifting any inherited
 * face/vertex ordinal. The higher alternating tube row stays available. */
export function graftThirdMatureAndroecium<M extends ThirdStamenInput>(
  prior: M,
) {
  const { slots, world } = thirdFilamentSlots(prior);
  const faceIds = [...prior.faceIds],
    faceOwners = [...prior.faceOwners];
  const vertexIds = [...prior.vertexIds],
    vertexOwners = [...prior.vertexOwners];
  const first = vertexIds.length;
  const points: Vec[] = [];
  const indices = Array.from(prior.index);
  function point(i: number): Vec {
    if (i >= first) return points[i - first];
    return [
      prior.referencePosition[3 * i],
      prior.referencePosition[3 * i + 1],
      prior.referencePosition[3 * i + 2],
    ];
  }
  function vertex(owner: string, key: string, position: Local) {
    points.push(world(...position));
    vertexOwners.push(owner);
    return vertexIds.push(owner + "/v/" + key) - 1;
  }
  // Squared sine of the smallest interior angle. Choose the diagonal
  // whose worse triangle has the better angle in reference precision.
  function quality(i: number, j: number, k: number) {
    const p = point(i),
      q = point(j),
      r = point(k);
    const x = sub(q, p),
      y = sub(r, q),
      z = sub(p, r);
    const a = norm2(x),
      b = norm2(y),
      c = norm2(z);
    return norm2(cross(x, y)) / Math.max(a * b, b * c, c * a);
  }
  const stamens = slots.map(({ rim, replace }, k) => {
    const contour = thirdStamenProfile(k);
    const filamentOwner = stamenId + k + "/filament",
      antherOwner = stamenId + k + "/anther";
    let used = 0;
    function emit(owner: string, key: string, x: number, y: number, z: number) {
      const f = used < replace.length ? replace[used++] : faceIds.length;
      faceIds[f] = owner + "/f/" + key;
      faceOwners[f] = owner;
      indices[3 * f] = x;
      indices[3 * f + 1] = y;
      indices[3 * f + 2] = z;
    }
    let prev = rim;
    function band(owner: string, key: string, section: Local[]) {
      const next = section.map((p, j) => vertex(owner, key + "/" + j, p));
      let sequence = 0;
      const face = (x: number, y: number, z: number) =>
        emit(owner, key + "/" + sequence++, x, y, z);
      const n = prev.length;
      for (let j = 0; j < n; j++) {
        const a = prev[j],
          b = prev[(j + 1) % n];
        if (next.length === n * 2) {
          // One intermediate spoke splits each coarse interval into two.
          const x = next[j * 2],
            y = next[j * 2 + 1],
            z = next[(j * 2 + 2) % next.length];
          face(a, y, x);
          face(a, b, y);
          face(b, z, y);
        } else {
          const c = next[j],
            d = next[(j + 1) % n];
          if (
            Math.min(quality(a, b, d), quality(a, d, c)) >=
            Math.min(quality(a, b, c), quality(b, d, c))
          ) {
            face(a, b, d);
            face(a, d, c);
          } else {
            face(a, b, c);
            face(b, d, c);
          }
        }
      }
      prev = next;
      return next;
    }
    const filament = contour.filament.map((x, i) =>
      band(filamentOwner, "elbow/" + i, x),
    );
    const anther = contour.anther.map((x, i) =>
      band(antherOwner, "section/" + i, x),
    );
    const apex = vertex(antherOwner, "apex", contour.apex);
    for (const [j, i] of prev.entries())
      emit(antherOwner, "apex/" + j, apex, i, prev[(j + 1) % prev.length]);
    return { rim, filamentOwner, antherOwner, filament, anther, apex };
  });
  if (vertexIds.length > 65536)
    throw new RangeError("third filament graft exceeds Uint16");
  const referencePosition = new Float64Array(vertexIds.length * 3);
  referencePosition.set(prior.referencePosition);
  referencePosition.set(points.flat(), first * 3);
  return {
    ...prior,
    index: new Uint16Array(indices),
    referencePosition,
    position: new Float32Array(referencePosition),
    faceIds,
    faceOwners,
    vertexIds,
    vertexOwners,
    thirdAndroecium: { stamens },
  };
}

export function buildBorageThirdMatureAndroecium() {
  return graftThirdMatureAndroecium(buildBorageFourthMaturePerianth());
}
