import { cross, sub, type Vec } from "../rooted-fork/path.mjs";
import {
  checkCapacity,
  checkPoint,
} from "../upper-cyme-original-variant/inlet.mjs";
import { buildBorageFifthYoungCalyx } from "../young-fifth-calyx/index.mjs";
import {
  admitSixthYoungMount,
  sixthID,
  type SixthYoungInput,
} from "./mount.mjs";
import {
  bowlCenter,
  circular,
  corollaSample,
  hollow,
  hoodSide,
  hoodTurn,
  lipSample,
  outside,
  panels,
  sector,
  crestSteps,
  sepalOwner,
} from "./profiles.mjs";

const receptacle = sixthID + "receptacle",
  calyx = sixthID + "calyx",
  corolla = sixthID + "corolla";
const range = (n: number) => Array.from({ length: n }, (_, i) => i);
const len = (a: Vec) => Math.hypot(...a);
const sepal = (j: number) => calyx + "/sepal/" + sepalOwner(j);
export function buildBorageSixthYoungBud() {
  return graftBorageSixthYoungBud(buildBorageFifthYoungCalyx());
}

/** Original sixth static hood, wrapped sepal returns and connected open
 * chamber. Its lowest proof-floor point reuses the sole old cap center. */
export function graftBorageSixthYoungBud<M extends SixthYoungInput>(prior: M) {
  const { center, rim, slots, xyz, frame } = admitSixthYoungMount(prior);
  const vertexIds = [...prior.vertexIds],
    vertexOwners = [...prior.vertexOwners],
    faceIds = [...prior.faceIds],
    faceOwners = [...prior.faceOwners],
    idx = Array.from(prior.index);
  const nv = vertexIds.length,
    positions: Vec[] = [],
    floorPoint = xyz(bowlCenter);
  vertexIds[center] = receptacle + "/v/chamber-floor/center";
  vertexOwners[center] = receptacle;
  const at = (i: number): Vec =>
    i === center
      ? floorPoint
      : i >= nv
        ? positions[i - nv]
        : [
            prior.referencePosition[3 * i],
            prior.referencePosition[3 * i + 1],
            prior.referencePosition[3 * i + 2],
          ];
  function vertex(owner: string, id: string, p: Vec) {
    checkCapacity(vertexIds.length + 1);
    positions.push(xyz(p));
    vertexOwners.push(owner);
    return vertexIds.push(owner + "/v/" + id) - 1;
  }
  function face(
    owner: string,
    id: string,
    a: number,
    b: number,
    c: number,
    f = faceIds.length,
  ) {
    faceIds[f] = owner + "/f/" + id;
    faceOwners[f] = owner;
    idx[3 * f] = a;
    idx[3 * f + 1] = b;
    idx[3 * f + 2] = c;
  }
  function quality(a: number, b: number, c: number) {
    const x = at(a),
      y = at(b),
      z = at(c),
      p = sub(y, x),
      q = sub(z, y),
      r = sub(x, z);
    const A = len(p),
      B = len(q),
      C = len(r);
    return len(cross(p, q)) / Math.max(A * B, B * C, C * A);
  }
  function band(
    owner: string | ((j: number) => string),
    label: string,
    a: number[],
    b: number[],
    reuse?: number[],
  ) {
    const A = a.length,
      B = b.length,
      arr = (i: number) => a[i % A],
      next = (i: number) => b[i % B];
    let n = 0;
    function emit(
      i: number,
      j: number,
      k: number,
      l: number,
      d: string,
      f?: number,
    ) {
      const s = typeof owner === "function" ? owner(l) : owner;
      face(s, label + "/" + d, i, j, k, f);
    }
    if (A === B) {
      for (let j = 0; j < A; j++) {
        const k = j + 1,
          i0 = arr(j),
          i1 = arr(k),
          n0 = next(j),
          n1 = next(k);
        if (
          Math.min(quality(i0, i1, n1), quality(i0, n1, n0)) >=
          Math.min(quality(i0, i1, n0), quality(i1, n1, n0))
        ) {
          emit(i0, i1, n1, j, j + "/a", reuse?.[j]);
          emit(i0, n1, n0, j, j + "/b");
        } else {
          emit(i0, i1, n0, j, j + "/a", reuse?.[j]);
          emit(i1, n1, n0, j, j + "/b");
        }
      }
      return;
    }
    const best = Array.from({ length: A + 1 }, () => new Float64Array(B + 1)),
      advance = Array.from({ length: A + 1 }, () => new Uint8Array(B + 1));
    for (let i = A; i >= 0; i--)
      for (let j = B; j >= 0; j--) {
        if (i === A && j === B) {
          best[i][j] = Infinity;
          continue;
        }
        const x =
            i < A
              ? Math.min(quality(arr(i), arr(i + 1), next(j)), best[i + 1][j])
              : -1,
          y =
            j < B
              ? Math.min(quality(arr(i), next(j + 1), next(j)), best[i][j + 1])
              : -1;
        advance[i][j] = x >= y ? 1 : 0;
        best[i][j] = Math.max(x, y);
      }
    let i = 0,
      j = 0;
    while (i < A || j < B) {
      if (advance[i][j]) {
        emit(arr(i), arr(i + 1), next(j), i, String(n++));
        i++;
      } else {
        emit(arr(i), next(j + 1), next(j), i % A, String(n++));
        j++;
      }
    }
  }
  function ring(
    n: number,
    owner: string | ((j: number) => string),
    id: string,
    s: (i: number) => Vec,
  ) {
    return range(n).map((i) =>
      vertex(
        typeof owner === "function" ? owner(i) : owner,
        id + "/" + i,
        s(i),
      ),
    );
  }
  let prev = ring(24, receptacle, "mount/0", (j) =>
    circular(0.146, 0.994, j, 24),
  );
  band(receptacle, "mount", rim, prev, slots);
  for (const [k, [h, r, n]] of [
    [0.268, 1.024, 32],
    [0.395, 1.08, 44],
    [0.518, 1.141, 60],
    [0.645, 1.188, panels],
  ].entries()) {
    const row = ring(n, receptacle, "neck/" + k, (j) => circular(h, r, j, n));
    band(receptacle, "neck/" + k, prev, row);
    prev = row;
  }
  const outer: number[][] = [],
    inner: number[][] = [],
    turn: number[][] = [];
  const fans = [0.105, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.79, 0.87, 0.935, 1];
  for (const [k, t] of fans.entries()) {
    const row = ring(panels, sepal, "outer/" + k, (j) => hoodSide(false, t, j));
    band(sepal, "outer/" + k, prev, row);
    prev = row;
    outer.push(row);
  }
  for (let k = 1; k <= crestSteps; k++) {
    const row = ring(panels, sepal, "roll/" + k, (j) => hoodTurn(k, j));
    band(sepal, "roll/" + k, prev, row);
    prev = row;
    turn.push(row);
  }
  for (const [k, t] of [...fans.slice(0, -1).reverse(), 0].entries()) {
    const row = ring(panels, sepal, "inner/" + k, (j) => hoodSide(true, t, j));
    band(sepal, "inner/" + k, prev, row);
    prev = row;
    inner.push(row);
  }
  let seat: number[] = [];
  for (const [k, [h, r]] of [
    [1.012, 0.661],
    [0.988, 0.649],
    [0.976, 0.635],
    [0.977, 0.619],
  ].entries()) {
    seat = ring(panels, calyx, "seat/" + k, (j) => circular(h, r, j, panels));
    band(calyx, "seat/" + k, prev, seat);
    prev = seat;
  }
  const petals: number[][] = [],
    lip: number[][] = [],
    throat: number[][] = [];
  for (const [k, z] of outside.entries()) {
    const row = ring(z[3], corolla, "hood/" + k, (j) => corollaSample(z, j));
    band(corolla, "hood/" + k, prev, row);
    prev = row;
    petals.push(row);
  }
  lip.push(prev);
  for (let k = 1; k <= 6; k++) {
    const row = ring(24, corolla, "lip/" + k, (j) =>
      lipSample((Math.PI * k) / 6, j),
    );
    band(corolla, "lip/" + k, prev, row);
    prev = row;
    lip.push(row);
  }
  const aperture = prev;
  for (const [k, z] of hollow.entries()) {
    const row = ring(z[3], corolla, "hollow/" + k, (j) => corollaSample(z, j));
    band(corolla, "hollow/" + k, prev, row);
    prev = row;
    throat.push(row);
  }
  for (const [j, a] of prev.entries())
    face(
      receptacle,
      "chamber-floor/" + j,
      center,
      a,
      prev[(j + 1) % prev.length],
    );
  if (
    new Set(vertexIds).size !== vertexIds.length ||
    new Set(faceIds).size !== faceIds.length ||
    idx.length !== 3 * faceIds.length
  )
    throw new Error("invalid sixth emitted ownership");
  const referencePosition = new Float64Array(3 * vertexIds.length);
  referencePosition.set(prior.referencePosition);
  referencePosition.set(floorPoint, 3 * center);
  referencePosition.set(positions.flat(), 3 * nv);
  const position = new Float32Array(referencePosition);
  for (const i of [3 * center, 3 * center + 1, 3 * center + 2])
    checkPoint(referencePosition[i], position[i]);
  for (let i = 3 * nv; i < position.length; i++)
    checkPoint(referencePosition[i], position[i]);
  const { ports: all, ...before } = prior;
  const { sixth, ...ports }: M["ports"] = all;
  if (sixth.center !== center)
    throw new Error("sixth port changed during graft");
  const brow = turn[crestSteps - 2];
  return {
    ...before,
    index: new Uint16Array(idx),
    referencePosition,
    position,
    vertexIds,
    vertexOwners,
    faceIds,
    faceOwners,
    ports,
    sixthYoungBud: {
      frame,
      mountRim: rim,
      calyx: {
        outer,
        inner,
        turn,
        seat,
        sepalCrests: range(5).map((i) => brow[sector * i]),
        saddles: range(5).map((i) => brow[sector * i + sector / 2]),
      },
      corolla: { outer: petals, hollow: throat, lip, aperture },
      proofFloor: { center, rim: prev },
    },
  };
}
