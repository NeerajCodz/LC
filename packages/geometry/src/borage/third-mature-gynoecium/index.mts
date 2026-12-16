import { buildBorageUpperCymeOriginalVariant } from "../upper-cyme-original-variant/index.mjs";
import { cross, sub, type Vec } from "../rooted-fork/path.mjs";
import { openThirdFloor, type ThirdFloorInput } from "./transplant.mjs";

const ns = "borage-original/cluster/3/gynoecium";
const baseOwner = ns + "/gynobase",
  styleOwner = ns + "/style",
  stigmaOwner = ns + "/stigma";
const phase = 0.21,
  count = 48,
  quarter = count / 4;
const owner = (k: number) => ns + "/ovary/lobe/" + k;
const lobeFor = (j: number) =>
  Math.floor(((j + quarter / 2) % count) / quarter);
const route = (j: number) => owner(lobeFor(j));
const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
type Owner = string | ((i: number) => string);

// Each section has a lower shared saddle and a raised rounded crest.
// Directed radial and axial changes are independent on each lobe.
const meridian = [
  [0.445, 0.486, 0.022, 0.033],
  [0.493, 0.481, 0.058, 0.061],
  [0.54, 0.452, 0.116, 0.103],
  [0.574, 0.398, 0.161, 0.131],
  [0.572, 0.339, 0.198, 0.142],
  [0.535, 0.271, 0.25, 0.124],
  [0.503, 0.219, 0.188, 0.096],
  [0.48, 0.167, 0.11, 0.065],
  [0.4725, 0.142, 0.079, 0.0475],
  [0.466, 0.119, 0.048, 0.03],
  [0.463, 0.1, 0.029, 0.019],
  [0.459, 0.082, 0.011, 0.008],
];
const crests = [
  [0.99, 1.16, 1.68],
  [0.81, 0.8, 2.26],
  [1.085, 1.23, 1.83],
  [0.91, 0.94, 2.06],
];

/** Graft on the literal floor of this perianth. Keep surviving vertex
 * and face ordinals intact, including any inherited feature references. */
export function graftThirdMatureGynoecium<M extends ThirdFloorInput>(prior: M) {
  const m = openThirdFloor(prior),
    { xyz, cartesian } = m;
  const newFaceIds: string[] = [],
    newFaceOwners: string[] = [];
  const vertexIds = [...prior.vertexIds],
    vertexOwners = [...prior.vertexOwners],
    start = vertexIds.length;
  const points: Vec[] = [],
    facets: number[] = [];
  const endpoint = cartesian(
    1.247,
    0.026 * Math.cos(1.165),
    0.026 * Math.sin(1.165),
  );
  vertexIds[m.retired] = stigmaOwner + "/v/tip";
  vertexOwners[m.retired] = stigmaOwner;
  const p = (i: number): Vec =>
    i === m.retired
      ? endpoint
      : i >= start
        ? points[i - start]
        : [
            prior.referencePosition[3 * i],
            prior.referencePosition[3 * i + 1],
            prior.referencePosition[3 * i + 2],
          ];
  function vertex(owner: string, key: string, p: Vec) {
    points.push(p);
    vertexOwners.push(owner);
    return vertexIds.push(owner + "/v/" + key) - 1;
  }
  function face(owner: string, key: string, a: number, b: number, c: number) {
    facets.push(a, b, c);
    newFaceIds.push(owner + "/f/" + key);
    newFaceOwners.push(owner);
  }
  function quality(i: number, j: number, k: number) {
    const a = p(i),
      b = p(j),
      c = p(k),
      x = sub(b, a),
      y = sub(c, b),
      z = sub(a, c),
      n = cross(x, y);
    const l = dot(x, x),
      w = dot(y, y),
      d = dot(z, z);
    return dot(n, n) / Math.max(l * w, w * d, d * l);
  }
  function band(owner: Owner, key: string, a: number[], b: number[]) {
    const i0 = a.length,
      j0 = b.length,
      A = (i: number) => a[i % i0],
      B = (j: number) => b[j % j0];
    if (i0 === j0) {
      for (let i = 0; i < i0; i++) {
        const o = typeof owner === "string" ? owner : owner(i),
          k = key + "/" + i;
        const x = A(i),
          y = A(i + 1),
          w = B(i),
          z = B(i + 1);
        if (
          Math.min(quality(x, y, z), quality(x, z, w)) >=
          Math.min(quality(x, y, w), quality(y, z, w))
        ) {
          face(o, k + "/a", x, y, z);
          face(o, k + "/b", x, z, w);
        } else {
          face(o, k + "/a", x, y, w);
          face(o, k + "/b", y, z, w);
        }
      }
      return;
    }
    if (typeof owner !== "string")
      throw new Error("third lobe rings must share a sector count");
    let i = 0,
      j = 0,
      k = 0;
    while (i < i0 || j < j0)
      if (j === j0 || (i < i0 && (i + 1) * j0 <= (j + 1) * i0)) {
        face(owner, key + "/" + k++, A(i), A(i + 1), B(j));
        i++;
      } else {
        face(owner, key + "/" + k++, A(i), B(j + 1), B(j));
        j++;
      }
  }
  function ring(
    owner: string,
    key: string,
    h: number,
    r: number,
    n: number,
    angle: number,
    dx = 0,
    dy = 0,
  ) {
    return Array.from({ length: n }, (_, j) => {
      const a = (2 * Math.PI * j) / n + angle;
      return vertex(
        owner,
        key + "/" + j,
        cartesian(h, dx + r * Math.cos(a), dy + r * Math.sin(a)),
      );
    });
  }

  let prev = m.rim;
  for (const [i, [h, r, n, a]] of [
    [0.302, 0.357, 24, 0],
    [0.326, 0.38, 36, phase / 3],
    [0.358, 0.435, 48, (2 * phase) / 3],
    [0.399, 0.479, 48, phase],
  ].entries()) {
    const next = ring(baseOwner, "collar/" + i, h, r, n, a);
    band(baseOwner, "collar/" + i, prev, next);
    prev = next;
  }
  const ovary = meridian.map(([h, r, lift, round], i) => {
    const next = Array.from({ length: count }, (_, j) => {
      const k = lobeFor(j),
        [height, width, roundness] = crests[k];
      const angle = (2 * Math.PI * j) / count;
      const w = ((1 + Math.cos(4 * angle)) / 2) ** roundness;
      return vertex(
        route(j),
        "skin/" + i + "/" + j,
        xyz(h + lift * height * w, r + round * width * w, angle + phase),
      );
    });
    band(route, "skin/" + i, prev, next);
    prev = next;
    return next;
  });
  const lobes = Array.from({ length: 4 }, (_, k) => {
    const line = (j: number) => ovary.map((r) => r[(j + count) % count]);
    return {
      owner: owner(k),
      crest: line(k * quarter),
      saddles: [
        line(k * quarter - quarter / 2),
        line(k * quarter + quarter / 2),
      ],
    };
  });
  const insertion = ring(styleOwner, "insertion", 0.458, 0.061, 24, phase);
  band(baseOwner, "basin", prev, insertion);
  prev = insertion;
  const style = [insertion];
  for (let i = 0; i <= 26; i++) {
    const t = i / 26,
      shift = 0.056 * Math.sin(Math.PI * t) ** 1.25 + 0.018 * t * t,
      heading = 0.72 + 0.45 * t - 0.25 * Math.sin(Math.PI * t);
    const next = ring(
      styleOwner,
      "bow/" + i,
      0.482 + 0.636 * t,
      0.057 - 0.014 * t + 0.003 * t * (1 - t),
      16,
      phase,
      shift * Math.cos(heading),
      shift * Math.sin(heading),
    );
    band(styleOwner, "bow/" + i, prev, next);
    style.push(next);
    prev = next;
  }
  const stigma = [
    [1.135, 0.05, 0.019],
    [1.156, 0.059, 0.021],
    [1.177, 0.063, 0.022],
    [1.196, 0.057, 0.023],
    [1.215, 0.041, 0.024],
    [1.232, 0.026, 0.025],
  ].map(([h, r, d], i) => {
    const next = ring(
      stigmaOwner,
      "head/" + i,
      h,
      r,
      16,
      phase,
      d * Math.cos(1.165),
      d * Math.sin(1.165),
    );
    band(stigmaOwner, "head/" + i, prev, next);
    prev = next;
    return next;
  });
  for (const [j, i] of prev.entries())
    face(stigmaOwner, "tip/" + j, m.retired, i, prev[(j + 1) % prev.length]);

  if (vertexIds.length > 65536)
    throw new RangeError("third mature gynoecium exceeds Uint16");
  const referencePosition = new Float64Array(3 * vertexIds.length),
    position = new Float32Array(referencePosition.length);
  referencePosition.set(prior.referencePosition);
  position.set(prior.position);
  const append = points.flat();
  for (const q of [referencePosition, position]) {
    q.set(endpoint, 3 * m.retired);
    q.set(append, 3 * start);
  }
  // Each accepted forward rim edge supplies exactly one new bridge
  // triangle at the old fan's ordinal. The other new triangles append;
  // neither prior faces nor metadata such as upperCyme.firstFace shift.
  const directed = (a: number, b: number) => a * vertexIds.length + b;
  const seam = new Map(
    m.rim.map((i, k) => [
      directed(i, m.rim[(k + 1) % m.rim.length]),
      m.slots[k],
    ]),
  );
  const used = new Set<number>(),
    faceIds = [...prior.faceIds],
    faceOwners = [...prior.faceOwners];
  const index = new Uint16Array(
    prior.index.length + facets.length - 3 * m.slots.length,
  );
  index.set(prior.index);
  let next = prior.faceIds.length;
  for (let f = 0; f < newFaceIds.length; f++) {
    const A = facets[3 * f],
      B = facets[3 * f + 1],
      C = facets[3 * f + 2];
    const matches = [
      seam.get(directed(A, B)),
      seam.get(directed(B, C)),
      seam.get(directed(C, A)),
    ].filter((i) => i !== undefined);
    if (matches.length > 1 || (matches.length === 1 && used.has(matches[0])))
      throw new Error("ambiguous third gynoecium directed floor bridge");
    if (matches.length === 1) used.add(matches[0]);
    const target = matches[0] ?? next++;
    index[3 * target] = A;
    index[3 * target + 1] = B;
    index[3 * target + 2] = C;
    faceIds[target] = newFaceIds[f];
    faceOwners[target] = newFaceOwners[f];
  }
  if (used.size !== m.slots.length || next * 3 !== index.length)
    throw new Error("incomplete third gynoecium directed floor bridges");
  const {
    thirdPerianth: { proofFloor, ...perianth },
    ...other
  } = prior;
  if (proofFloor.center !== m.retired)
    throw new Error("third proof-floor identity changed");
  return {
    ...other,
    referencePosition,
    position,
    index,
    vertexIds,
    vertexOwners,
    faceIds,
    faceOwners,
    thirdPerianth: perianth,
    thirdGynoecium: {
      floorRim: m.rim,
      lobes,
      style,
      stigma: { rings: stigma, tip: m.retired },
    },
  };
}
export function buildBorageThirdMatureGynoecium() {
  return graftThirdMatureGynoecium(buildBorageUpperCymeOriginalVariant());
}
