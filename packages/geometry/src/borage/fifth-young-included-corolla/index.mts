import { cross, sub, type Vec } from "../rooted-fork/path.mjs";
import { checkPoint } from "../upper-cyme-original-variant/inlet.mjs";
import { buildBorageSixthYoungBud } from "../sixth-young-bud/index.mjs";
import {
  addedVertices,
  openFifthIncludedLining,
  own,
  type FifthIncludedInput,
} from "./port.mjs";
import { fifthIncludedProfile } from "./profiles.mjs";

/** A low, rooted original folded corolla in the young fifth calyx. Its
 * complete two-seam tube leaves both the real chamber floor and the
 * central air path intact. No central floral organs are installed here. */
export function graftFifthYoungIncludedCorolla<M extends FifthIncludedInput>(
  prior: M,
) {
  const p = openFifthIncludedLining(prior);
  const profile = fifthIncludedProfile({
    A: p.A.map((i) => p.local(p.at(i))),
    B: p.B.map((i) => p.local(p.at(i))),
    Q: p.Q.map((i) => p.local(p.at(i))),
    C: p.local(p.at(p.C)),
  });
  const v0 = prior.vertexIds.length,
    f0 = prior.faceIds.length;
  const index = Array.from(prior.index),
    faceIds = prior.faceIds.slice(),
    faceOwners = prior.faceOwners.slice();
  const vertexIds = prior.vertexIds.slice(),
    vertexOwners = prior.vertexOwners.slice();
  const newPoints: Vec[] = [];
  function vertex(group: string, id: string, q: Vec) {
    newPoints.push(p.toWorld(q));
    vertexOwners.push(group);
    return vertexIds.push(group + "/v/" + id) - 1;
  }
  const A = own + "/outer",
    B = own + "/return",
    L = own + "/lip";
  const profileVertices = (g: string, rows: Vec[][]) =>
    rows.map((row, r) => row.map((v, i) => vertex(g, "row/" + r + "/" + i, v)));
  const outer = profileVertices(A, profile.outer),
    inner = profileVertices(B, profile.inner),
    lip = profileVertices(L, profile.lip);
  const get = (i: number) => (i >= v0 ? newPoints[i - v0] : p.at(i));
  function quality(a: number, b: number, c: number) {
    const x = get(a),
      y = get(b),
      z = get(c);
    const u = sub(y, x),
      v = sub(z, y),
      w = sub(x, z);
    const l = Math.hypot(...u),
      m = Math.hypot(...v),
      n = Math.hypot(...w);
    return Math.hypot(...cross(u, v)) / Math.max(l * m, m * n, n * l);
  }
  function band(
    group: string,
    label: string,
    a: number[],
    b: number[],
    cut?: { edge: "from" | "to"; slots: number[] },
  ) {
    let seq = 0;
    function emit(i: number, j: number, k: number, f = faceIds.length) {
      faceIds[f] = group + "/f/" + label + "/" + seq++;
      faceOwners[f] = group;
      index[3 * f] = i;
      index[3 * f + 1] = j;
      index[3 * f + 2] = k;
    }
    if (a.length === b.length) {
      for (const [k, P] of a.entries()) {
        const j = (k + 1) % a.length,
          Q = a[j],
          S = b[j],
          T = b[k];
        const ac =
          Math.min(quality(P, Q, S), quality(P, S, T)) >=
          Math.min(quality(P, Q, T), quality(Q, S, T));
        emit(P, Q, ac ? S : T, cut?.edge === "from" ? cut.slots[k] : undefined);
        emit(ac ? P : Q, S, T, cut?.edge === "to" ? cut.slots[k] : undefined);
      }
    } else if (b.length === 2 * a.length) {
      for (const [k, P] of a.entries()) {
        const j = (k + 1) % a.length,
          Q = a[j],
          T = b[2 * k],
          U = b[2 * k + 1],
          S = b[2 * j];
        emit(P, U, T);
        emit(P, Q, U);
        emit(Q, S, U);
      }
    } else if (a.length === 2 * b.length) {
      for (const [k, T] of b.entries()) {
        const j = (k + 1) % b.length,
          S = b[j],
          P = a[2 * k],
          U = a[2 * k + 1],
          Q = a[2 * j];
        emit(P, U, T);
        emit(U, S, T);
        emit(U, Q, S);
      }
    } else throw new Error("invalid fifth corolla ring resolution");
  }
  let last = p.A;
  for (const [i, row] of outer.entries()) {
    band(
      A,
      "band/" + i,
      last,
      row,
      i ? undefined : { edge: "from", slots: p.cutA },
    );
    last = row;
  }
  for (const [i, row] of lip.entries()) {
    band(L, "band/" + i, last, row);
    last = row;
  }
  for (let i = inner.length - 1; i >= 0; i--) {
    band(B, "band/" + i, last, inner[i]);
    last = inner[i];
  }
  band(B, "seat", last, p.B, { edge: "to", slots: p.cutB });
  if (
    newPoints.length !== addedVertices ||
    faceIds.length !== f0 + 2 * addedVertices ||
    index.length !== 3 * faceIds.length
  )
    throw new Error("incomplete fifth included corolla annulus");
  if (
    new Set(vertexIds).size !== vertexIds.length ||
    new Set(faceIds).size !== faceIds.length
  )
    throw new Error("duplicate fifth corolla result identifiers");
  const ref = new Float64Array(3 * vertexIds.length);
  ref.set(prior.referencePosition);
  ref.set(newPoints.flat(), 3 * v0);
  const pos = new Float32Array(ref);
  for (let j = 3 * v0; j < pos.length; j++) checkPoint(ref[j], pos[j]);
  return {
    ...prior,
    index: new Uint16Array(index),
    position: pos,
    referencePosition: ref,
    vertexIds,
    vertexOwners,
    faceIds,
    faceOwners,
    fifthIncludedCorolla: {
      sourceClusterId: p.sourceClusterId,
      mount: { outer: p.A, inner: p.B },
      outer,
      lip,
      inner,
    },
  };
}
export function buildBorageFifthYoungIncludedCorolla() {
  return graftFifthYoungIncludedCorolla(buildBorageSixthYoungBud());
}
