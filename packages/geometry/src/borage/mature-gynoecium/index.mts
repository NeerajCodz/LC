import { buildBorageMatureCalyx } from "../mature-calyx/index.mjs";
import { removeCalyxFloor } from "./transplant.mjs";

const subject = "borage-original/cluster/1/gynoecium";
const gynobase = subject + "/gynobase",
  styleOwner = subject + "/style",
  stigmaOwner = subject + "/stigma";
const lobeCount = 4,
  lobeSectors = 12,
  circumference = lobeCount * lobeSectors;
const lobeOwner = (i: number) => subject + "/ovary/lobe/" + i;
const lobeAt = (k: number) =>
  lobeOwner(Math.floor(((k + lobeSectors / 2) % circumference) / lobeSectors));
const phase = (k: number, sides: number) => (2 * Math.PI * k) / sides;

type Owner = string | ((k: number) => string);

// Each row records the axial/radial extent at a valley and at the highest
// part of an individual lobe. The turning rows roll inward/down into the
// actual central basin instead of terminating on a flat raised crown.
const ovaryProfile = [
  [0.395, 0.435, 0.315, 0.42],
  [0.42, 0.555, 0.34, 0.588],
  [0.445, 0.691, 0.294, 0.632],
  [0.46, 0.772, 0.249, 0.551],
  [0.472, 0.8, 0.196, 0.437],
  [0.482, 0.749, 0.145, 0.323],
  [0.487, 0.701, 0.132, 0.269],
  [0.49, 0.656, 0.12, 0.218],
  [0.494, 0.608, 0.112, 0.177],
  [0.497, 0.56, 0.103, 0.136],
  [0.495, 0.525, 0.087, 0.102],
];

/**
 * Original static first-mature Borage gynoecium. Rounded lobes meet at a
 * lower basin contiguous with the slender gynobasic style. Authored
 * proportions describe this slice only; no interior locules or anatomy
 * beyond the ovary, style and small stigma are implied.
 */
export function buildBorageMatureGynoecium() {
  const calyx = buildBorageMatureCalyx();
  const base = removeCalyxFloor(calyx);
  const { xyz, remap, rim, vertexIds, vertexOwners, faceIds, faceOwners } =
    base;
  const positions: number[] = [],
    indices: number[] = [];
  const oldVertices = base.referencePosition.length / 3;
  function component(i: number, k: number) {
    return i < oldVertices
      ? base.referencePosition[3 * i + k]
      : positions[3 * (i - oldVertices) + k];
  }
  function distance2(a: number, b: number) {
    let s = 0;
    for (let k = 0; k < 3; k++) s += (component(a, k) - component(b, k)) ** 2;
    return s;
  }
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
  function ring(
    owner: Owner,
    key: string,
    sides: number,
    make: (a: number) => [number, number],
  ) {
    return Array.from({ length: sides }, (_, k) => {
      const a = phase(k, sides),
        [h, r] = make(a);
      return vertex(
        typeof owner === "string" ? owner : owner(k),
        key + "/" + k,
        h,
        r,
        a,
      );
    });
  }
  function flat(owner: string, key: string, h: number, r: number, n: number) {
    return ring(owner, key, n, () => [h, r]);
  }
  // Match angular intervals monotonically when the ring count changes.
  // The extra owner selector applies only to equal-sized ovarian strips.
  function band(owner: Owner, key: string, a: number[], b: number[]) {
    const [m, n] = [a.length, b.length];
    if (m === n) {
      for (let k = 0; k < m; k++) {
        const j = (k + 1) % m,
          chosen = typeof owner === "string" ? owner : owner(k);
        // Take the shorter diagonal where the steep side of a saddle
        // skews the quadrilateral. Do not retessellate any retained face.
        if (distance2(a[k], b[j]) <= distance2(a[j], b[k])) {
          face(chosen, key + "/" + k + "/a", a[k], a[j], b[j]);
          face(chosen, key + "/" + k + "/b", a[k], b[j], b[k]);
        } else {
          face(chosen, key + "/" + k + "/a", a[k], a[j], b[k]);
          face(chosen, key + "/" + k + "/b", a[j], b[j], b[k]);
        }
      }
      return;
    }
    if (typeof owner !== "string") throw new Error("mismatched ovary sectors");
    let i = 0,
      j = 0,
      f = 0;
    while (i < m || j < n) {
      const x = a[i % m],
        y = b[j % n];
      if (j === n || (i < m && (i + 1) * n <= (j + 1) * m)) {
        face(owner, key + "/" + f++, x, a[(i + 1) % m], y);
        i++;
      } else {
        face(owner, key + "/" + f++, x, b[(j + 1) % n], y);
        j++;
      }
    }
  }
  const neck = flat(gynobase, "neck", 0.33, 0.351, 24);
  const seat = flat(gynobase, "seat", 0.364, 0.343, circumference);
  band(gynobase, "neck", rim, neck);
  band(gynobase, "seat", neck, seat);

  let prev = seat;
  const ovaryRings = ovaryProfile.map(
    ([valleyH, crestH, valleyR, crestR], i) => {
      const next = ring(lobeAt, "ovary/" + i, circumference, (a) => {
        // Narrower shoulders than a simple cardinal-direction cosine.
        const w = ((1 + Math.cos(lobeCount * a)) / 2) ** 2;
        return [
          valleyH + (crestH - valleyH) * w,
          valleyR + (crestR - valleyR) * w,
        ];
      });
      band(lobeAt, "ovary/" + i, prev, next);
      prev = next;
      return next;
    },
  );
  const insertion = flat(styleOwner, "insertion", 0.492, 0.072, circumference);
  band(lobeAt, "basin", prev, insertion);
  const lobes = Array.from({ length: lobeCount }, (_, i) => {
    const k = i * lobeSectors;
    const at = (j: number) =>
      ovaryRings.map((r) => r[(j + circumference) % circumference]);
    return {
      owner: lobeOwner(i),
      crest: at(k),
      saddles: [at(k - lobeSectors / 2), at(k + lobeSectors / 2)],
    };
  });

  const start = flat(styleOwner, "start", 0.519, 0.067, 24);
  band(styleOwner, "start", insertion, start);
  const style = [insertion, start];
  prev = start;
  for (let i = 1; i <= 15; i++) {
    const t = i / 15;
    const next = flat(
      styleOwner,
      "shaft/" + i,
      0.519 + (1.38 - 0.519) * t,
      0.067 - 0.013 * t,
      24,
    );
    band(styleOwner, "shaft/" + i, prev, next);
    style.push(next);
    prev = next;
  }
  const stigmaRings = [
    [1.408, 0.07],
    [1.437, 0.09],
    [1.466, 0.103],
    [1.495, 0.098],
    [1.525, 0.081],
    [1.546, 0.048],
  ].map(([h, r], i) => {
    const next = flat(stigmaOwner, "head/" + i, h, r, 24);
    band(stigmaOwner, "head/" + i, prev, next);
    prev = next;
    return next;
  });
  const tip = vertex(stigmaOwner, "tip", 1.563, 0, 0);
  for (const [i, j] of prev.entries())
    face(stigmaOwner, "tip/" + i, tip, j, prev[(i + 1) % prev.length]);

  if (vertexIds.length > 65536)
    throw new RangeError("Borage gynoecium exceeds Uint16");
  const referencePosition = new Float64Array(
    base.referencePosition.length + positions.length,
  );
  const position = new Float32Array(referencePosition.length);
  referencePosition.set(base.referencePosition);
  referencePosition.set(positions, base.referencePosition.length);
  position.set(base.position);
  position.set(positions, base.position.length);
  const index = new Uint16Array(base.index.length + indices.length);
  index.set(base.index);
  index.set(indices, base.index.length);

  const ringMap = (r: number[]) => r.map(remap);
  const port = ({ center, rim }: { center: number; rim: number[] }) => ({
    center: remap(center),
    rim: ringMap(rim),
  });
  const oldCalyx = calyx.calyx;
  return {
    ...calyx,
    referencePosition,
    position,
    index,
    vertexIds,
    vertexOwners,
    faceIds,
    faceOwners,
    mouth: ringMap(calyx.mouth),
    throat: ringMap(calyx.throat),
    axisSample: ringMap(calyx.axisSample),
    landmarks: calyx.landmarks.map(ringMap),
    ports: {
      base: port(calyx.ports.base),
      continuation: port(calyx.ports.continuation),
    },
    calyx: {
      clusterId: oldCalyx.clusterId,
      rim: ringMap(oldCalyx.rim),
      outerRim: ringMap(oldCalyx.outerRim),
      innerRim: ringMap(oldCalyx.innerRim),
      sepals: oldCalyx.sepals.map((s) => ({
        owner: s.owner,
        outer: s.outer.map(ringMap),
        inner: s.inner.map(ringMap),
      })),
    },
    gynoecium: { rim, seat, lobes, style, stigma: { rings: stigmaRings, tip } },
  };
}
