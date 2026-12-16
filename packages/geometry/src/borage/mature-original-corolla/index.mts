import { buildBorageMatureGynoecium } from "../mature-gynoecium/index.mjs";
import { removeShoulderBand } from "./transplant.mjs";

const ID = "borage-original/cluster/1/corolla";
const receptacle = ID + "/receptacle",
  tube = ID + "/tube";
const lobeCount = 5,
  pitch = 12,
  sectors = lobeCount * pitch,
  halfRoot = 2;
const phase = (j: number) => (2 * Math.PI * j) / sectors;
const sector = (k: number) => (k + sectors) % sectors;

/**
 * Original static first-mature Borage corolla. The shoulder splice forms
 * one continuous wall: inner tube up, thick stellate limbs over each free
 * edge, outer tube back down. No hidden petal disks or perforated cap.
 */
export function buildBorageMatureOriginalCorolla() {
  const prior = buildBorageMatureGynoecium();
  const splice = removeShoulderBand(prior);
  const { xyz, lowerRim, upperRim, faceIds, faceOwners } = splice;
  const vertexIds = [...prior.vertexIds],
    vertexOwners = [...prior.vertexOwners];
  const positions: number[] = [],
    indices: number[] = [];
  const original = vertexIds.length;
  function vertex(
    owner: string,
    key: string,
    h: number,
    r: number,
    angle: number,
  ) {
    positions.push(...xyz(h, r, angle));
    vertexOwners.push(owner);
    return vertexIds.push(owner + "/v/" + key) - 1;
  }
  function face(owner: string, key: string, a: number, b: number, c: number) {
    indices.push(a, b, c);
    faceOwners.push(owner);
    faceIds.push(owner + "/f/" + key);
  }
  function component(i: number, k: number) {
    return i < original
      ? prior.referencePosition[3 * i + k]
      : positions[3 * (i - original) + k];
  }
  function d2(a: number, b: number) {
    let d = 0;
    for (let k = 0; k < 3; k++) d += (component(a, k) - component(b, k)) ** 2;
    return d;
  }
  function band(
    owner: string,
    key: string,
    a: number[],
    b: number[],
    closed: boolean,
    reverse = false,
  ) {
    const m = a.length - (closed ? 0 : 1),
      n = b.length - (closed ? 0 : 1);
    const aa = (i: number) => a[i % a.length],
      bb = (i: number) => b[i % b.length];
    let f = 0;
    const out = (x: number, y: number, z: number) =>
      face(owner, key + "/" + f++, x, reverse ? z : y, reverse ? y : z);
    if (m === n) {
      for (let i = 0; i < m; i++) {
        if (d2(aa(i), bb(i + 1)) <= d2(aa(i + 1), bb(i))) {
          out(aa(i), aa(i + 1), bb(i + 1));
          out(aa(i), bb(i + 1), bb(i));
        } else {
          out(aa(i), aa(i + 1), bb(i));
          out(aa(i + 1), bb(i + 1), bb(i));
        }
      }
      return;
    }
    let i = 0,
      j = 0;
    while (i < m || j < n) {
      if (j === n || (i < m && (i + 1) * n <= (j + 1) * m)) {
        out(aa(i), aa(i + 1), bb(j));
        i++;
      } else {
        out(aa(i), bb(j + 1), bb(j));
        j++;
      }
    }
  }
  function ring(owner: string, key: string, h: number, r: number, n: number) {
    return Array.from({ length: n }, (_, i) =>
      vertex(owner, key + "/" + i, h, r, (2 * Math.PI * i) / n),
    );
  }
  function wall(
    rim: number[],
    key: "inner" | "outer",
    controls: [number, number, number][],
  ) {
    const rows = [rim];
    for (const [i, [h, r, n]] of controls.entries()) {
      const owner = i < 2 ? receptacle : tube;
      const next = ring(owner, key + "/" + i, h, r, n);
      band(owner, key + "/" + i, rows[i], next, true, key === "inner");
      rows.push(next);
    }
    return rows;
  }
  const innerTube = wall(lowerRim, "inner", [
    [0.45, 0.756, 48],
    [0.56, 0.764, sectors],
    [0.65, 0.776, sectors],
    [0.76, 0.79, sectors],
    [0.9, 0.807, sectors],
    [1.035, 0.819, sectors],
    [1.2, 0.832, sectors],
    [1.34, 0.84, sectors],
  ]);
  const outerTube = wall(upperRim, "outer", [
    [0.65, 1.075, sectors],
    [0.76, 1.02, sectors],
    [0.9, 0.983, sectors],
    [1.035, 0.97, sectors],
    [1.2, 0.96, sectors],
  ]);
  const topRim = innerTube[innerTube.length - 1],
    bottomRim = outerTube[outerTube.length - 1];
  const slices = [
    0.055, 0.11, 0.165, 0.225, 0.285, 0.345, 0.405, 0.465, 0.525, 0.585, 0.645,
    0.705, 0.765, 0.825, 0.875, 0.92, 0.955, 0.98, 1,
  ];
  const petals = Array.from({ length: lobeCount }, (_, k) => {
    const owner = ID + "/petal/" + k;
    const mid = k * pitch + pitch / 2;
    const root = Array.from({ length: 2 * halfRoot + 1 }, (_, i) =>
      sector(mid + i - halfRoot),
    );
    const top = [root.map((i) => topRim[i])],
      back = [root.map((i) => bottomRim[i])];
    for (const [i, t] of slices.entries()) {
      // Keep the four cross-blade intervals through the last rounded
      // rows; reducing their count there creates a thin zipper triangle.
      const intervals = 2 * halfRoot;
      const T: number[] = [],
        D: number[] = [];
      for (let j = 0; j <= intervals; j++) {
        const s = (2 * j) / intervals - 1;
        const a = phase(mid) + phase(halfRoot) * (1 - 0.9 * t ** 4) * s;
        // A shallow longitudinal flare, a small central ridge and a blunt
        // round taper with real top/back separation instead of a plane.
        const h =
          1.27 +
          0.24 * t -
          0.22 * t * t +
          0.1 * Math.sin(Math.PI * t) * (1 - s * s);
        const thick = 0.14 - 0.06 * t;
        const rounding = 0.07 * t ** 4 * s * s;
        T.push(
          vertex(
            owner,
            "inner/" + i + "/" + j,
            h + thick / 2,
            0.84 + (4.7 - 0.84) * t - rounding,
            a,
          ),
        );
        D.push(
          vertex(
            owner,
            "outer/" + i + "/" + j,
            h - thick / 2,
            0.96 + (4.7 - 0.96) * t - rounding,
            a,
          ),
        );
      }
      band(owner, "inner/" + i, top[i], T, false, true);
      band(owner, "outer/" + i, back[i], D, false);
      top.push(T);
      back.push(D);
    }
    const left = (s: number[][]) => s.map((r) => r[0]),
      right = (s: number[][]) => s.map((r) => r[r.length - 1]);
    band(owner, "edge/left", left(back), left(top), false);
    band(owner, "edge/right", right(back), right(top), false, true);
    band(owner, "edge/tip", back[back.length - 1], top[top.length - 1], false);
    const valley = Array.from({ length: pitch - 2 * halfRoot + 1 }, (_, i) =>
      sector(mid + halfRoot + i),
    );
    band(
      tube,
      "valley/" + k,
      valley.map((i) => bottomRim[i]),
      valley.map((i) => topRim[i]),
      false,
    );
    return { owner, top, back };
  });
  if (vertexIds.length > 65536)
    throw new RangeError("Borage corolla exceeds Uint16");
  const referencePosition = new Float64Array(
    prior.referencePosition.length + positions.length,
  );
  const position = new Float32Array(referencePosition.length);
  referencePosition.set(prior.referencePosition);
  referencePosition.set(positions, prior.referencePosition.length);
  position.set(prior.position);
  position.set(positions, prior.position.length);
  const index = new Uint16Array(splice.index.length + indices.length);
  index.set(splice.index);
  index.set(indices, splice.index.length);
  return {
    ...prior,
    referencePosition,
    position,
    index,
    vertexIds,
    vertexOwners,
    faceIds,
    faceOwners,
    corolla: { lowerRim, upperRim, innerTube, outerTube, petals },
  };
}
