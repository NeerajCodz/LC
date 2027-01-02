import { buildBorageFourthMatureAndroecium } from "../fourth-mature-androecium/index.mjs";
import { add, cross, mul, sub, type Vec } from "../rooted-fork/path.mjs";
import { checkPoint } from "../upper-cyme-original-variant/inlet.mjs";
import { fourthFaucalRows } from "./profiles.mjs";
import {
  addedVertices,
  cupPrefix,
  fourthFaucalSites,
  type FourthFaucalInput,
} from "./transplant.mjs";

const range = (n: number) => Array.from({ length: n }, (_, i) => i);
const length = (p: Vec) => Math.hypot(...p);
/** Joined static fourth throat cups. No stand-alone cap, horns, materials,
 * bloom animation or visual/specimen acceptance is implied by this surface. */
export function graftFourthMatureFaucalScales<M extends FourthFaucalInput>(
  prior: M,
) {
  const { sites, chart } = fourthFaucalSites(prior);
  const vertexIds = [...prior.vertexIds],
    vertexOwners = [...prior.vertexOwners],
    faceIds = [...prior.faceIds],
    faceOwners = [...prior.faceOwners],
    idx = Array.from(prior.index);
  const v0 = vertexIds.length,
    f0 = faceIds.length,
    positions: Vec[] = [];
  function point(i: number): Vec {
    if (i >= v0) return positions[i - v0];
    return [
      prior.referencePosition[3 * i],
      prior.referencePosition[3 * i + 1],
      prior.referencePosition[3 * i + 2],
    ];
  }
  function quality(a: number, b: number, c: number) {
    const x = point(a),
      y = point(b),
      z = point(c);
    const u = sub(y, x),
      v = sub(z, y),
      w = sub(x, z);
    const L = length(u),
      M = length(v),
      N = length(w);
    return length(cross(u, v)) / Math.max(L * M, M * N, N * L);
  }
  const fourthFaucalScales = sites.map(({ rim, replace }, k) => {
    const owner = cupPrefix + k,
      world = chart(k),
      rows = fourthFaucalRows(k);
    function vertex(label: string, p: Vec) {
      positions.push(world(p));
      vertexOwners.push(owner);
      return vertexIds.push(owner + "/v/" + label) - 1;
    }
    let consumed = 0;
    function face(id: string, a: number, b: number, c: number) {
      const f =
        consumed < replace.length ? replace[consumed++] : faceIds.length;
      faceIds[f] = owner + "/f/" + id;
      faceOwners[f] = owner;
      idx[3 * f] = a;
      idx[3 * f + 1] = b;
      idx[3 * f + 2] = c;
    }
    function band(id: string, a: number[], b: number[], reverse = false) {
      let seq = 0;
      const emit = (i: number, j: number, k: number) =>
        face(id + "/" + seq++, i, reverse ? k : j, reverse ? j : k);
      const m = a.length - 1,
        n = b.length - 1;
      if (m === n) {
        for (let i = 0; i < m; i++) {
          const A = a[i],
            B = a[i + 1],
            C = b[i + 1],
            D = b[i];
          if (
            Math.min(quality(A, B, C), quality(A, C, D)) >=
            Math.min(quality(A, B, D), quality(B, C, D))
          ) {
            emit(A, B, C);
            emit(A, C, D);
          } else {
            emit(A, B, D);
            emit(B, C, D);
          }
        }
        return;
      }
      // Fit 3→9 skin and 2→3 chamfer transitions as ordered strips.
      // The best minimum triangle quality uses the remaining strip, not
      // just whichever diagonal is longest at the current root point.
      const best = Array.from({ length: m + 1 }, () => new Float64Array(n + 1)),
        advance = Array.from({ length: m + 1 }, () => new Uint8Array(n + 1));
      for (let i = m; i >= 0; i--)
        for (let j = n; j >= 0; j--) {
          if (i === m && j === n) {
            best[i][j] = Infinity;
            continue;
          }
          const x =
              i < m
                ? Math.min(quality(a[i], a[i + 1], b[j]), best[i + 1][j])
                : -1,
            y =
              j < n
                ? Math.min(quality(a[i], b[j + 1], b[j]), best[i][j + 1])
                : -1;
          advance[i][j] = x >= y ? 1 : 0;
          best[i][j] = Math.max(x, y);
        }
      let i = 0,
        j = 0;
      while (i < m || j < n) {
        if (advance[i][j]) {
          emit(a[i], a[i + 1], b[j]);
          i++;
        } else {
          emit(a[i], b[j + 1], b[j]);
          j++;
        }
      }
    }
    const top = [rim.slice(2, 5)],
      back = [[rim[1], rim[0], rim[5]]];
    for (const [i, row] of rows.entries()) {
      const t = row.top.map((p, j) => vertex("top/" + (i + 1) + "/" + j, p));
      const b = row.back.map((p, j) => vertex("back/" + (i + 1) + "/" + j, p));
      band("top/" + (i + 1), top[i], t);
      band("back/" + (i + 1), back[i], b, true);
      top.push(t);
      back.push(b);
    }
    const last = rows.length,
      edge = top[last].length - 1,
      rails = new Map<number, number>();
    function rail(i: number, j: number) {
      const index = i * (edge + 1) + j;
      let q = rails.get(index);
      if (q !== undefined) return q;
      const k = j === 0 ? -1 : j === edge ? 1 : 0;
      const row = rows[i - 1];
      const mid = mul(add(row.top[j], row.back[j]), 0.5);
      if (i === last - 1) mid[1] += k * 0.0085;
      else if (k) {
        mid[0] -= 0.0065;
        mid[1] += k * 0.0055;
      } else mid[0] -= 0.009;
      q = vertex("return/" + i + "/" + j, mid);
      rails.set(index, q);
      return q;
    }
    function thickness(i: number, j: number) {
      if (!i) {
        const k = j === 0 ? 0 : 2;
        return [top[0][k], back[0][k]];
      }
      if (i < last - 1) return [top[i][j], back[i][j]];
      return [top[i][j], rail(i, j), back[i][j]];
    }
    for (let i = 1; i <= last; i++) {
      band("side/left/" + i, thickness(i - 1, 0), thickness(i, 0), true);
      band("side/right/" + i, thickness(i - 1, edge), thickness(i, edge));
    }
    for (let j = 1; j <= edge; j++)
      band("side/lip/" + j, thickness(last, j - 1), thickness(last, j), true);
    if (consumed !== replace.length)
      throw new Error("unfilled fourth faucal disk");
    return {
      owner,
      rim,
      top,
      back,
      rail: {
        left: [rail(last - 1, 0), rail(last, 0)],
        right: [rail(last - 1, edge), rail(last, edge)],
        lip: range(edge + 1).map((j) => rail(last, j)),
      },
    };
  });
  if (
    positions.length !== addedVertices ||
    faceIds.length !== f0 + 1910 ||
    idx.length !== faceIds.length * 3
  )
    throw new Error("incomplete fourth faucal mantle");
  const referencePosition = new Float64Array(3 * vertexIds.length);
  referencePosition.set(prior.referencePosition);
  referencePosition.set(positions.flat(), 3 * v0);
  const position = new Float32Array(referencePosition);
  for (let i = 3 * v0; i < position.length; i++)
    checkPoint(referencePosition[i], position[i]);
  return {
    ...prior,
    index: new Uint16Array(idx),
    referencePosition,
    position,
    vertexIds,
    vertexOwners,
    faceIds,
    faceOwners,
    fourthFaucalScales,
  };
}
export function buildBorageFourthMatureFaucalScales() {
  return graftFourthMatureFaucalScales(buildBorageFourthMatureAndroecium());
}
