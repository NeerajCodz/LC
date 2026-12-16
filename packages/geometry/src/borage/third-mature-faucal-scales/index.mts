import { buildBorageFourthMatureGynoecium } from "../fourth-mature-gynoecium/index.mjs";
import { add, cross, mul, sub, type Vec } from "../rooted-fork/path.mjs";
import { thirdFaucalRows } from "./profiles.mjs";
import {
  thirdFaucalSites,
  faucalPrefix,
  newFaucalVertices,
  type ThirdFaucalInput,
} from "./transplant.mjs";

const norm2 = (v: Vec) => v[0] ** 2 + v[1] ** 2 + v[2] ** 2;
const range = (n: number) => Array.from({ length: n }, (_, i) => i);

/** Five closed-to-the-wall faucal hoods on the static third corolla.
 * No separate cap, changing ancestor slots, imaging, or filament horns. */
export function graftThirdMatureFaucalScales<M extends ThirdFaucalInput>(
  prior: M,
) {
  const { apertures, chart } = thirdFaucalSites(prior);
  const vertexIds = [...prior.vertexIds],
    vertexOwners = [...prior.vertexOwners];
  const faceIds = [...prior.faceIds],
    faceOwners = [...prior.faceOwners],
    indices = Array.from(prior.index);
  const old = vertexIds.length;
  const positions: Vec[] = [];
  function at(i: number): Vec {
    if (i >= old) return positions[i - old];
    return [
      prior.referencePosition[3 * i],
      prior.referencePosition[3 * i + 1],
      prior.referencePosition[3 * i + 2],
    ];
  }
  function angleScore(i: number, j: number, k: number) {
    const a = at(i),
      b = at(j),
      c = at(k);
    const u = sub(b, a),
      v = sub(c, b),
      w = sub(a, c);
    const x = norm2(u),
      y = norm2(v),
      z = norm2(w);
    return norm2(cross(u, v)) / Math.max(x * y, y * z, z * x);
  }
  const thirdFaucalScales = apertures.map(({ rim, replace }, k) => {
    const key = faucalPrefix + k,
      shape = thirdFaucalRows(k),
      { xyz, local } = chart(k);
    function vertex(id: string, p: Vec) {
      const x = xyz(p);
      if (
        x.some((n) => !Number.isFinite(n) || !Number.isFinite(Math.fround(n)))
      )
        throw new RangeError("third faucal invalid emitted point");
      positions.push(x);
      vertexOwners.push(key);
      return vertexIds.push(key + "/v/" + id) - 1;
    }
    let n = 0;
    function face(id: string, a: number, b: number, c: number) {
      const f = n < replace.length ? replace[n++] : faceIds.length;
      faceIds[f] = key + "/f/" + id;
      faceOwners[f] = key;
      indices[3 * f] = a;
      indices[3 * f + 1] = b;
      indices[3 * f + 2] = c;
    }
    function band(id: string, a: number[], b: number[], reverse = false) {
      let n = 0;
      const out = (i: number, j: number, k: number) =>
        face(id + "/" + n++, i, reverse ? k : j, reverse ? j : k);
      const m = a.length - 1,
        l = b.length - 1;
      if (m === l) {
        for (let i = 0; i < m; i++) {
          const x = a[i],
            y = a[i + 1],
            w = b[i],
            z = b[i + 1];
          if (
            Math.min(angleScore(x, y, z), angleScore(x, z, w)) >=
            Math.min(angleScore(x, y, w), angleScore(y, z, w))
          ) {
            out(x, y, z);
            out(x, z, w);
          } else {
            out(x, y, w);
            out(y, z, w);
          }
        }
        return;
      }
      // At width changes optimize the worst triangle of the monotone
      // zipper. A single root fan would collapse one cheek near the seam.
      const score = Array.from(
        { length: m + 1 },
        () => new Float64Array(l + 1),
      );
      const takeA = Array.from({ length: m + 1 }, () => new Uint8Array(l + 1));
      for (let i = m; i >= 0; i--)
        for (let j = l; j >= 0; j--) {
          if (i === m && j === l) {
            score[i][j] = Infinity;
            continue;
          }
          const x =
            i < m
              ? Math.min(angleScore(a[i], a[i + 1], b[j]), score[i + 1][j])
              : -1;
          const y =
            j < l
              ? Math.min(angleScore(a[i], b[j + 1], b[j]), score[i][j + 1])
              : -1;
          takeA[i][j] = x >= y ? 1 : 0;
          score[i][j] = Math.max(x, y);
        }
      let i = 0,
        j = 0;
      while (i < m || j < l) {
        if (takeA[i][j]) {
          out(a[i], a[i + 1], b[j]);
          i++;
        } else {
          out(a[i], b[j + 1], b[j]);
          j++;
        }
      }
    }
    const top = [rim.slice(2, 5)],
      back = [[rim[1], rim[0], rim[5]]];
    for (const [i, row] of shape.entries()) {
      const roof = row.roof.map((p, j) =>
        vertex("top/" + (i + 1) + "/" + j, p),
      );
      const backing = row.backing.map((p, j) =>
        vertex("back/" + (i + 1) + "/" + j, p),
      );
      band("top/" + (i + 1), top[i], roof);
      band("back/" + (i + 1), back[i], backing, true);
      top.push(roof);
      back.push(backing);
    }
    const last = shape.length,
      edge = top[last].length - 1;
    const first = [0, 0],
      end = [0, edge];
    const outline = [
      first,
      ...range(last).map((i) => [i + 1, 0]),
      ...range(edge - 1).map((i) => [last, i + 1]),
      ...range(last).map((i) => [last - i, edge]),
      end,
    ];
    const centers = outline.map(([i, j]) => {
      const corner = j === 0 ? 0 : 2;
      const a = i ? shape[i - 1].roof[j] : local(top[0][corner]);
      const b = i ? shape[i - 1].backing[j] : local(back[0][corner]);
      return mul(add(a, b), 0.5);
    });
    function tangent(a: Vec, b: Vec): [number, number] {
      const [x, y] = sub(b, a),
        r = Math.hypot(x, y);
      if (!(r > 0)) throw new Error("third faucal flat footprint edge");
      return [x / r, y / r];
    }
    const rails = new Map<number, number>();
    const railId = (i: number, j: number) => i * (edge + 1) + j;
    // One outward-fair chamfer follows both sides and the lip. The two
    // distal corners have one shared rail vertex each, not two seams.
    for (let a = 1; a < outline.length - 1; a++) {
      const [i, j] = outline[a],
        p = centers[a];
      const [x, y] = tangent(centers[a - 1], p);
      const [u, v] = tangent(p, centers[a + 1]);
      const width =
        (0.0116 * (0.74 + 0.26 * shape[i - 1].t)) / Math.hypot(x + u, y + v);
      rails.set(
        railId(i, j),
        vertex("rail/" + i + "/" + j, [
          p[0] - (y + v) * width,
          p[1] + (x + u) * width,
          p[2],
        ]),
      );
    }
    function rail(i: number, j: number) {
      const q = rails.get(railId(i, j));
      if (q === undefined) throw new Error("missing third faucal rail vertex");
      return q;
    }
    function thickness(i: number, j: number) {
      if (!i) {
        const k = j === 0 ? 0 : 2;
        return [top[0][k], back[0][k]];
      }
      return [top[i][j], rail(i, j), back[i][j]];
    }
    for (let i = 1; i <= last; i++) {
      band("side/left/" + i, thickness(i - 1, 0), thickness(i, 0), true);
      band("side/right/" + i, thickness(i - 1, edge), thickness(i, edge));
    }
    for (let j = 1; j <= edge; j++)
      band("side/lip/" + j, thickness(last, j - 1), thickness(last, j), true);
    if (n !== replace.length)
      throw new Error("incomplete third faucal transplantation");
    return {
      owner: key,
      rim,
      top,
      back,
      rail: {
        left: range(last).map((i) => rail(i + 1, 0)),
        right: range(last).map((i) => rail(i + 1, edge)),
        lip: range(edge + 1).map((j) => rail(last, j)),
      },
    };
  });
  if (positions.length !== newFaucalVertices)
    throw new Error("incomplete third faucal profile");
  const referencePosition = new Float64Array(3 * vertexIds.length);
  referencePosition.set(prior.referencePosition);
  referencePosition.set(positions.flat(), 3 * old);
  return {
    ...prior,
    vertexIds,
    vertexOwners,
    faceIds,
    faceOwners,
    index: new Uint16Array(indices),
    referencePosition,
    position: new Float32Array(referencePosition),
    thirdFaucalScales,
  };
}

export function buildBorageThirdMatureFaucalScales() {
  return graftThirdMatureFaucalScales(buildBorageFourthMatureGynoecium());
}
