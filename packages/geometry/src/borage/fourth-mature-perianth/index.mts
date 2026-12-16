import { buildBorageThirdMatureGynoecium } from "../third-mature-gynoecium/index.mjs";
import {
  checkCapacity,
  checkPoint,
} from "../upper-cyme-original-variant/inlet.mjs";
import { cross, sub, type Vec } from "../rooted-fork/path.mjs";
import { bloom, fourthMount, type WithFourthPort } from "./mount.mjs";
import { foldedStar, lance } from "./profiles.mjs";

const receptacle = bloom + "receptacle",
  calyx = bloom + "calyx",
  tube = bloom + "corolla/tube";
const pitch = 16,
  half = 3,
  count = 5 * pitch;
const sequence = (n: number) => Array.from({ length: n }, (_, i) => i);

export function buildBorageFourthMaturePerianth() {
  return appendBorageFourthMaturePerianth(buildBorageThirdMatureGynoecium());
}

/** Static fourth calyx and rotate corolla only. The recessed temporary
 * floor is a graft site, not an ovary. Re-audit each new composition. */
export function appendBorageFourthMaturePerianth<M extends WithFourthPort>(
  prior: M,
) {
  const { center, rim, slots, xyz, frame } = fourthMount(prior);
  const vertexIds = prior.vertexIds.slice(),
    vertexOwners = prior.vertexOwners.slice(),
    faceIds = prior.faceIds.slice(),
    faceOwners = prior.faceOwners.slice(),
    old = vertexIds.length,
    added: Vec[] = [],
    facets: number[] = [];
  const middle = xyz(0.23, 0, 0);
  vertexIds[center] = receptacle + "/v/proof-floor-center";
  vertexOwners[center] = receptacle;
  function vertex(owner: string, key: string, p: Vec) {
    checkCapacity(vertexIds.length + 1);
    added.push(p);
    vertexOwners.push(owner);
    return vertexIds.push(owner + "/v/" + key) - 1;
  }
  function at(i: number): Vec {
    if (i === center) return middle;
    if (i >= old) return added[i - old];
    return [
      prior.referencePosition[3 * i],
      prior.referencePosition[3 * i + 1],
      prior.referencePosition[3 * i + 2],
    ];
  }
  function quality(i: number, j: number, k: number) {
    const a = at(i),
      b = at(j),
      c = at(k);
    const u = sub(b, a),
      v = sub(c, b),
      w = sub(a, c);
    const x = Math.hypot(...u),
      y = Math.hypot(...v),
      z = Math.hypot(...w);
    return Math.hypot(...cross(u, v)) / Math.max(x * y, y * z, z * x);
  }
  function band(
    owner: string,
    key: string,
    a: number[],
    b: number[],
    reverse = false,
    loop = false,
  ) {
    let seq = 0;
    const face = (i: number, j: number, k: number) => {
      facets.push(i, reverse ? k : j, reverse ? j : k);
      faceOwners.push(owner);
      faceIds.push(owner + "/f/" + key + "/" + seq++);
    };
    const m = a.length - (loop ? 0 : 1),
      n = b.length - (loop ? 0 : 1);
    let i = 0,
      j = 0;
    // At a change in density, advance whichever arc midpoint arrives
    // first. Equal widths keep shared stations and use the better diagonal.
    while (i < m || j < n) {
      const x = a[i % a.length],
        y = a[(i + 1) % a.length],
        v = b[(j + 1) % b.length],
        w = b[j % b.length];
      if (m === n) {
        if (
          Math.min(quality(x, y, v), quality(x, v, w)) >
          Math.min(quality(x, y, w), quality(y, v, w))
        ) {
          face(x, y, v);
          face(x, v, w);
        } else {
          face(x, y, w);
          face(y, v, w);
        }
        i++;
        j++;
      } else if (j === n || (i < m && (2 * i + 1) * n <= (2 * j + 1) * m)) {
        face(x, y, w);
        i++;
      } else {
        face(x, v, w);
        j++;
      }
    }
  }
  function ring(owner: string, key: string, h: number, r: number, n: number) {
    return sequence(n).map((i) =>
      vertex(owner, key + "/" + i, xyz(h, r, (2 * Math.PI * i) / n)),
    );
  }
  function lathe(
    owner: string,
    key: string,
    base: number[],
    rows: [number, number, number][],
    reverse = false,
  ) {
    return rows.reduce((last, [h, r, n], i) => {
      const group = key + "/" + i,
        next = ring(owner, group, h, r, n);
      band(owner, group, last, next, reverse, true);
      return next;
    }, base);
  }

  // Across the tip and both margins, a single U-shaped return follows
  // the outline. Its endpoints are shared with the rounded sinus wall.
  function whorl(
    collar: string,
    prefix: string,
    phase: number,
    back: number[],
    front: number[],
    sample: typeof lance,
    steps: number,
    names: [string, string],
  ) {
    const take = (row: number[], from: number, n: number) =>
      sequence(n + 1).map((j) => row[(from + j + count) % count]);
    const sinus = (j: number) =>
      sample === lance
        ? xyz(0.795, 1.405, (j * 2 * Math.PI) / count)
        : xyz(1.178, 0.855, (j * 2 * Math.PI) / count);
    const midline = sequence(count).map((j) => {
      const pos = (j - phase + pitch + half) % pitch;
      if (pos > 0 && pos < 2 * half) return -1;
      return vertex(collar, "sinus/" + j, sinus(j));
    });
    return sequence(5).map((k) => {
      const owner = prefix + k,
        start = phase + pitch * k - half;
      const outside = [take(back, start, 2 * half)],
        inside = [take(front, start, 2 * half)];
      const mid = (i: number, j: number) =>
        vertex(
          owner,
          "return/" + i + "/" + j,
          xyz(...sample(k, i / steps, j / half - 1).round),
        );
      const left: number[] = [],
        right: number[] = [];
      for (let i = 1; i <= steps; i++) {
        const t = i / steps,
          samples = sequence(2 * half + 1).map((j) =>
            sample(k, t, j / half - 1),
          );
        for (const [side, skin, name] of [
          [outside, "outside", names[0]],
          [inside, "inside", names[1]],
        ] as const) {
          const row = samples.map((p, j) =>
            vertex(owner, name + "/" + i + "/" + j, xyz(...p[skin])),
          );
          band(owner, name + "/" + i, side[i - 1], row, side === inside);
          side.push(row);
        }
        if (i !== steps) {
          left.push(mid(i, 0));
          right.push(mid(i, 2 * half));
        }
      }
      const returnRow = [
        midline[(start + count) % count],
        ...left,
        ...sequence(2 * half + 1).map((j) => mid(steps, j)),
        ...right.reverse(),
        midline[(start + 2 * half) % count],
      ];
      const boundary = (skin: number[][]) => [
        ...skin.slice(0, -1).map((row) => row[0]),
        ...skin[steps],
        ...skin
          .slice(0, -1)
          .reverse()
          .map((row) => row[2 * half]),
      ];
      const outer = boundary(outside),
        inner = boundary(inside);
      band(owner, "margin/a", outer, returnRow);
      band(owner, "margin/b", returnRow, inner);
      const gap = start + 2 * half;
      const outsideValley = take(back, gap, pitch - 2 * half),
        midValley = take(midline, gap, pitch - 2 * half),
        insideValley = take(front, gap, pitch - 2 * half);
      band(collar, "sinus/" + k + "/a", outsideValley, midValley);
      band(collar, "sinus/" + k + "/b", midValley, insideValley);
      return { owner, outside, inside, margin: returnRow };
    });
  }

  const neck = lathe(receptacle, "neck", rim, [
    [0.14, 0.997, 24],
    [0.26, 1.06, 36],
    [0.36, 1.18, 52],
    [0.44, 1.28, 64],
  ]);
  const outside = lathe(calyx, "outer", neck, [
    [0.59, 1.405, count],
    [0.74, 1.48, count],
  ]);
  const seat = ring(calyx, "seat", 0.514, 1.1, count);
  const inside = lathe(
    calyx,
    "inner",
    seat,
    [
      [0.61, 1.205, count],
      [0.74, 1.31, count],
    ],
    true,
  );
  const sepals = whorl(calyx, bloom + "sepal/", 0, outside, inside, lance, 18, [
    "outer",
    "inner",
  ]).map(({ owner, outside, inside, margin }) => ({
    owner,
    outer: outside,
    inner: inside,
    margin,
  }));
  const outerRim = lathe(tube, "outer", seat, [
    [0.6, 1.026, count],
    [0.72, 0.985, count],
    [0.854, 0.946, count],
    [0.977, 0.88, count],
    [1.084, 0.886, count],
  ]);
  const floor = ring(receptacle, "proof-floor-rim", 0.266, 0.318, 24);
  const bowl = lathe(
    receptacle,
    "bowl",
    floor,
    [
      [0.303, 0.433, 36],
      [0.348, 0.55, 52],
      [0.42, 0.67, count],
    ],
    true,
  );
  const innerRim = lathe(
    tube,
    "inner",
    bowl,
    [
      [0.56, 0.688, count],
      [0.7, 0.695, count],
      [0.84, 0.702, count],
      [0.975, 0.717, count],
      [1.1, 0.743, count],
      [1.222, 0.752, count],
    ],
    true,
  );
  const petals = whorl(
    tube,
    bloom + "corolla/petal/",
    pitch / 2,
    outerRim,
    innerRim,
    foldedStar,
    22,
    ["back", "top"],
  ).map(({ owner, outside, inside, margin }) => ({
    owner,
    back: outside,
    top: inside,
    margin,
  }));
  const index = new Uint16Array(prior.index.length + facets.length);
  index.set(prior.index);
  index.set(facets, prior.index.length);
  for (const [j, f] of slots.entries()) {
    faceIds[f] = receptacle + "/f/proof-floor/" + j;
    faceOwners[f] = receptacle;
    index.set([center, floor[j], floor[(j + 1) % 24]], 3 * f);
  }
  if (
    new Set(faceIds).size !== faceIds.length ||
    new Set(vertexIds).size !== vertexIds.length
  )
    throw new Error("duplicate fourth output identity");
  const referencePosition = new Float64Array(3 * vertexIds.length);
  referencePosition.set(prior.referencePosition);
  referencePosition.set(middle, 3 * center);
  referencePosition.set(added.flat(), 3 * old);
  const position = new Float32Array(referencePosition);
  for (let i = 0; i < position.length; i++)
    checkPoint(referencePosition[i], position[i]);
  const { ports: initial, ...survivors } = prior;
  const { fourth, ...ports }: M["ports"] = initial;
  return {
    ...survivors,
    ports,
    index,
    referencePosition,
    position,
    vertexIds,
    vertexOwners,
    faceIds,
    faceOwners,
    fourthPerianth: {
      frame,
      mountRim: fourth.rim.slice(),
      calyx: { sepals },
      corolla: { outerRim, innerRim, petals },
      proofFloor: { center, rim: floor },
    },
  };
}
