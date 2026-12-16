import { buildBorageThirdMatureFaucalScales } from "../third-mature-faucal-scales/index.mjs";
import { cross, sub, type Vec } from "../rooted-fork/path.mjs";
import {
  checkCapacity,
  checkPoint,
} from "../upper-cyme-original-variant/inlet.mjs";
import {
  fourthStamenRoots,
  idPrefix,
  type FourthStamenInput,
} from "./roots.mjs";
import { fourthStamenProfile, type Station } from "./profiles.mjs";

const norm = (a: Vec) => Math.hypot(...a);
export function buildBorageFourthMatureAndroecium() {
  return graftFourthMatureAndroecium(buildBorageThirdMatureFaucalScales());
}

/** Original fourth five paired stamens, rooted on signed inner-wall
 * apertures. Nothing here modifies the reserved faucal row or grows
 * appendages. Revalidate full contacts after changing composition. */
export function graftFourthMatureAndroecium<M extends FourthStamenInput>(
  prior: M,
) {
  const { sites, world } = fourthStamenRoots(prior);
  const faceIds = prior.faceIds.slice(),
    faceOwners = prior.faceOwners.slice(),
    vertexIds = prior.vertexIds.slice(),
    vertexOwners = prior.vertexOwners.slice();
  const f0 = faceIds.length,
    v0 = vertexIds.length,
    positions: Vec[] = [],
    indices = Array.from(prior.index);
  function at(i: number): Vec {
    if (i >= v0) return positions[i - v0];
    return [
      prior.referencePosition[3 * i],
      prior.referencePosition[3 * i + 1],
      prior.referencePosition[3 * i + 2],
    ];
  }
  function tilt(i: number, j: number, k: number) {
    const a = at(i),
      b = at(j),
      c = at(k),
      x = sub(b, a),
      y = sub(c, b),
      z = sub(a, c);
    const A = norm(x),
      B = norm(y),
      C = norm(z);
    return norm(cross(x, y)) / Math.max(A * B, B * C, C * A);
  }
  function vertex(owner: string, id: string, p: Station) {
    checkCapacity(vertexIds.length + 1);
    vertexOwners.push(owner);
    positions.push(world(...p));
    return vertexIds.push(owner + "/v/" + id) - 1;
  }
  const stamens = sites.map(({ rim, replace }, k) => {
    const style = idPrefix + k,
      filamentOwner = style + "/filament",
      antherOwner = style + "/anther";
    const spec = fourthStamenProfile(k);
    let prev = rim,
      slot = 0;
    function face(owner: string, id: string, a: number, b: number, c: number) {
      const f = slot < replace.length ? replace[slot++] : faceIds.length;
      faceIds[f] = owner + "/f/" + id;
      faceOwners[f] = owner;
      indices[3 * f] = a;
      indices[3 * f + 1] = b;
      indices[3 * f + 2] = c;
    }
    function join(owner: string, key: string, row: Station[]) {
      const next = row.map((p, j) => vertex(owner, key + "/" + j, p));
      let t = 0;
      const emit = (a: number, b: number, c: number) =>
        face(owner, key + "/" + t++, a, b, c);
      for (const [i, a] of prev.entries()) {
        const j = (i + 1) % prev.length,
          b = prev[j];
        if (next.length === prev.length) {
          const c = next[i],
            d = next[j];
          if (
            Math.min(tilt(a, b, d), tilt(a, d, c)) >=
            Math.min(tilt(a, b, c), tilt(b, d, c))
          ) {
            emit(a, b, d);
            emit(a, d, c);
          } else {
            emit(a, b, c);
            emit(b, d, c);
          }
        } else if (prev.length === 6 && next.length === 12) {
          // Each original coarse interval adds exactly one matching
          // intermediate spoke; no root edge is reordered or duplicated.
          const m = next[2 * i + 1];
          emit(a, m, next[2 * i]);
          emit(a, b, m);
          emit(b, next[2 * j], m);
        } else throw new Error("unsupported fourth stamen section transition");
      }
      prev = next;
      return next;
    }
    const filament = spec.filament.map((row, i) =>
      join(filamentOwner, "return/" + i, row),
    );
    const anther = spec.anther.map((row, i) =>
      join(antherOwner, "paired/" + i, row),
    );
    const apex = vertex(antherOwner, "apex", spec.apex);
    for (const [i, a] of prev.entries())
      face(antherOwner, "tip/" + i, apex, a, prev[(i + 1) % prev.length]);
    if (slot !== replace.length)
      throw new Error("unfilled fourth membrane slot");
    return { rim, filamentOwner, antherOwner, filament, anther, apex };
  });
  if (
    new Set(vertexIds).size !== vertexIds.length ||
    new Set(faceIds).size !== faceIds.length ||
    faceIds.length !== f0 + 3670 ||
    indices.length !== 3 * faceIds.length
  )
    throw new Error("invalid fourth stamen output identities");
  const referencePosition = new Float64Array(vertexIds.length * 3);
  referencePosition.set(prior.referencePosition);
  referencePosition.set(positions.flat(), 3 * v0);
  const position = new Float32Array(referencePosition);
  for (let i = 3 * v0; i < position.length; i++)
    checkPoint(referencePosition[i], position[i]);
  return {
    ...prior,
    referencePosition,
    position,
    index: new Uint16Array(indices),
    vertexIds,
    vertexOwners,
    faceIds,
    faceOwners,
    fourthAndroecium: { stamens },
  };
}
