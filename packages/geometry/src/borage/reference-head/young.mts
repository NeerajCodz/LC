import { cubic, type Vec } from "../rooted-fork/path.mjs";

const young = "borage-reference-head/young";
const receptacle = `${young}/receptacle`;
const calyx = `${young}/calyx`;
const corolla = `${young}/corolla`;
const length = 0.052;
const inletSides = 24;
const calyxSides = 40;
const corollaSides = 20;
const sepalCells = 6;
const sectorCells = 8;
const turn = 2 * Math.PI;

// Head-local profiles in authored H units, not a measured growth stage.
// Each sepal tapers independently from the shared calyx shoulder.
const blade = [
  // y, radius, half angle, keel relief, radial thickness
  [0.015, 0.00964, 0.420, 0.00054, 0.00108],
  [0.020, 0.00960, 0.405, 0.00057, 0.00102],
  [0.0265, 0.00905, 0.374, 0.00063, 0.00094],
  [0.033, 0.00828, 0.321, 0.00056, 0.00085],
  [0.0388, 0.00726, 0.254, 0.00052, 0.00074],
  [0.0432, 0.00647, 0.187, 0.00042, 0.00062],
  [0.0475, 0.00567, 0.123, 0.00031, 0.00050],
  [0.0493, 0.00515, 0.066, 0.00017, 0.00042],
] as const;
const lobes = [
  // tip y, tip radius, distal bend in angle
  [0.0517, 0.00466, -0.031],
  [0.0505, 0.00470, 0.024],
  [0.0520, 0.00449, -0.017],
  [0.0514, 0.00482, 0.033],
  [0.0508, 0.00458, -0.026],
] as const;
const across = [-1, -0.62, -0.15, 0, 0.15, 0.62, 1];
const keel = [-0.28, 0.16, 0.54, 1, 0.54, 0.16, -0.28];
const shoulderY = 0.0118;
const shoulderRadius = 0.0094;

const envelope = [
  // y, radius, five-fold relief, exterior tissue role
  [0.0102, 0.00445, 0.020, "corolla-pale"],
  [0.0146, 0.00555, 0.040, "corolla-pale"],
  [0.0198, 0.00640, 0.045, "corolla-pale"],
  [0.0262, 0.00668, 0.050, "corolla-pale"],
  [0.0328, 0.00595, 0.055, "corolla-blue"],
  [0.0388, 0.00493, 0.064, "corolla-blue"],
  [0.0424, 0.00362, 0.078, "corolla-blue"],
  [0.04355, 0.00268, 0.070, "corolla-blue"],
] as const;
const lip = [
  [0.04410, 0.00250, 0.070],
  [0.04436, 0.00222, 0.067],
  [0.04401, 0.00196, 0.062],
] as const;
const chamber = [
  [0.0430, 0.001875, 0.060],
  [0.0416, 0.00230, 0.070],
  [0.0378, 0.00393, 0.064],
  [0.0328, 0.00484, 0.050],
  [0.0262, 0.00530, 0.040],
  [0.0198, 0.00493, 0.030],
  [0.0146, 0.00411, 0.028],
  [0.01065, 0.00260, 0.015],
] as const;

type FaceRole =
  | "receptacle-outer"
  | "calyx-sinus"
  | "calyx-seat"
  | "sepal-outer"
  | "sepal-rib"
  | "sepal-margin"
  | "sepal-inner"
  | "corolla-pale"
  | "corolla-blue"
  | "corolla-lip"
  | "corolla-return"
  | "chamber-floor";

/** Only outward calyx/receptacle charts seed bristles, not their returns. */
export function isBorageReferenceYoungBristleFace(role: FaceRole) {
  return role === "receptacle-outer" || role === "sepal-outer" || role === "sepal-rib";
}

const start: Vec = [0, 0, 0];
const handleA: Vec = [0, length / 3, 0];
const handleB: Vec = [0.0005, 2 * length / 3, 0.00045];
const end: Vec = [0.0029, length, 0.0016];
function axisAt(y: number) {
  return cubic(start, handleA, handleB, end, y / length);
}

/** Static neutral bud. +Y points from the pedicel into the bud. Mount pin 0
 * is on +X and phase increases toward -Z; the head traverses k -> k+1. The
 * only free boundary is this inlet. The calyx slots and included corolla
 * aperture are depressions/open spaces in the joined tissue, not mesh holes.
 */
export function buildBorageReferenceYoungHead() {
  const coordinates: number[] = [];
  const indices: number[] = [];
  const vertexIds: string[] = [];
  const vertexOwners: string[] = [];
  const faceIds: string[] = [];
  const faceOwners: string[] = [];
  const faceRoles: FaceRole[] = [];

  function vertex(owner: string, key: string, x: number, y: number, z: number) {
    vertexIds.push(`${owner}/v/${key}`);
    vertexOwners.push(owner);
    coordinates.push(x, y, z);
    return vertexIds.length - 1;
  }
  function face(owner: string, role: FaceRole, key: string, a: number, b: number, c: number) {
    faceIds.push(`${owner}/f/${key}`);
    faceOwners.push(owner);
    faceRoles.push(role);
    indices.push(a, b, c);
  }
  function quad(owner: string, role: FaceRole, key: string, a: number, b: number, c: number, d: number) {
    face(owner, role, `${key}/a`, a, b, c);
    face(owner, role, `${key}/b`, a, c, d);
  }
  function section(owner: string, key: string, y: number, count: number, sample: (k: number) => [number, number]) {
    const [x, , z] = axisAt(y);
    return Array.from({ length: count }, (_, k) => {
      const [phase, radius] = sample(k);
      return vertex(owner, `${key}/${k}`, x + radius * Math.cos(phase), y, z - radius * Math.sin(phase));
    });
  }
  function ring(owner: string, key: string, y: number, radius: number, count: number, relief = 0) {
    return section(owner, key, y, count, (k) => {
      const phase = (turn * k) / count;
      return [phase, radius * (1 - relief * Math.cos(5 * phase))];
    });
  }
  function band(owner: string, role: FaceRole, key: string, a: number[], b: number[]) {
    // Zip full rings in the same angular order, without coalescing inlet pins
    // or duplicating either ring when transitioning to a finer chart.
    const m = a.length, n = b.length;
    let i = 0, j = 0;
    while (i < m || j < n) {
      const from = a[i % m], to = b[j % n];
      if (i < m && (j === n || (i + 1) * n < (j + 1) * m)) {
        face(owner, role, `${key}/${i + j}`, from, a[(i + 1) % m], to);
        i++;
      } else {
        face(owner, role, `${key}/${i + j}`, from, b[(j + 1) % n], to);
        j++;
      }
    }
  }

  const mountRim = ring(receptacle, "mount", 0, 0.0036, inletSides);
  let previous = mountRim;
  for (const [row, [y, r, count]] of [
    [0.0022, 0.0042, inletSides],
    [0.0054, 0.0067, calyxSides],
    [0.0088, 0.0085, calyxSides],
  ].entries()) {
    const current = ring(receptacle, `neck/${row}`, y, r, count);
    band(receptacle, "receptacle-outer", `outer/neck/${row}`, previous, current);
    previous = current;
  }
  const outerRoot = ring(calyx, "shoulder/outer", shoulderY, shoulderRadius, calyxSides);
  const innerRoot = ring(calyx, "shoulder/inner", shoulderY, shoulderRadius - 0.00112, calyxSides);
  band(calyx, "sepal-outer", "outer/shoulder", previous, outerRoot);

  const sepalTips = lobes.map(([tipY, tipRadius, twist], lobe) => {
    const owner = `${calyx}/sepal/${lobe}`;
    const first = sectorCells * lobe + 1;
    const phase = (turn * (first + sepalCells / 2)) / calyxSides;
    let outer = outerRoot.slice(first, first + sepalCells + 1);
    let inner = innerRoot.slice(first, first + sepalCells + 1);
    for (const [row, [y, radius, halfAngle, ridge, thickness]] of blade.entries()) {
      const lean = twist * ((y - shoulderY) / (tipY - shoulderY));
      const sample = (k: number, inset: number): [number, number] => [
        phase + lean + halfAngle * across[k], radius + ridge * keel[k] - inset,
      ];
      const outerRow = section(owner, `outer/${row}`, y, sepalCells + 1, (k) => sample(k, 0));
      const innerRow = section(owner, `inner/${row}`, y, sepalCells + 1, (k) => sample(k, thickness));
      for (let k = 0; k < sepalCells; k++) {
        const role = k === 2 || k === 3 ? "sepal-rib" : "sepal-outer";
        quad(owner, role, `outer/${row}/${k}`, outer[k], outer[k + 1], outerRow[k + 1], outerRow[k]);
        quad(owner, "sepal-inner", `inner/${row}/${k}`, inner[k], innerRow[k], innerRow[k + 1], inner[k + 1]);
      }
      quad(owner, "sepal-margin", `margin/left/${row}`, outer[0], outerRow[0], innerRow[0], inner[0]);
      const k = sepalCells;
      quad(owner, "sepal-margin", `margin/right/${row}`, outer[k], inner[k], innerRow[k], outerRow[k]);
      outer = outerRow;
      inner = innerRow;
    }
    const [x, , z] = axisAt(tipY);
    const theta = phase + twist;
    const tip = vertex(owner, "tip", x + tipRadius * Math.cos(theta), tipY, z - tipRadius * Math.sin(theta));
    for (let k = 0; k < sepalCells; k++) {
      const role = k === 2 || k === 3 ? "sepal-rib" : "sepal-outer";
      face(owner, role, `outer/tip/${k}`, outer[k], outer[k + 1], tip);
      face(owner, "sepal-inner", `inner/tip/${k}`, inner[k], tip, inner[k + 1]);
    }
    face(owner, "sepal-margin", "margin/left/tip", outer[0], tip, inner[0]);
    face(owner, "sepal-margin", "margin/right/tip", outer[sepalCells], inner[sepalCells], tip);

    // Return the fused shoulder only across the two arc cells between blades.
    // Above this edge the space between the two free margins stays open.
    for (let k = first + sepalCells; k < first + sectorCells; k++) {
      const a = k % calyxSides, b = (k + 1) % calyxSides;
      quad(calyx, "calyx-sinus", `sinus/${a}`, outerRoot[a], outerRoot[b], innerRoot[b], innerRoot[a]);
    }
    return tip;
  });

  previous = innerRoot;
  for (const [row, [y, r, count]] of [
    [0.0096, 0.00725, calyxSides],
    [0.0078, 0.0052, calyxSides],
    [0.0078, 0.0036, corollaSides],
  ].entries()) {
    const current = ring(calyx, `seat/${row}`, y, r, count);
    band(calyx, "calyx-seat", `seat/${row}`, previous, current);
    previous = current;
  }

  // Like the sixth neutral bud, the corolla shares the recessed calyx seat,
  // rolls into its own chamber, and returns to a floor below the aperture.
  for (const [row, [y, r, relief, role]] of envelope.entries()) {
    const current = ring(corolla, `envelope/${row}`, y, r, corollaSides, relief);
    band(corolla, role, `envelope/${row}`, previous, current);
    previous = current;
  }
  for (const [row, [y, r, relief]] of lip.entries()) {
    const current = ring(corolla, `lip/${row}`, y, r, corollaSides, relief);
    band(corolla, "corolla-lip", `lip/${row}`, previous, current);
    previous = current;
  }
  const corollaAperture = previous;
  for (const [row, [y, r, relief]] of chamber.entries()) {
    const current = ring(corolla, `return/${row}`, y, r, corollaSides, relief);
    band(corolla, "corolla-return", `return/${row}`, previous, current);
    previous = current;
  }
  const floor = axisAt(0.00965);
  const center = vertex(receptacle, "chamber-floor", ...floor);
  for (const [k, a] of previous.entries()) {
    face(receptacle, "chamber-floor", `chamber-floor/${k}`, center, a, previous[(k + 1) % corollaSides]);
  }

  const referencePosition = new Float64Array(coordinates);
  return {
    referencePosition,
    position: new Float32Array(referencePosition),
    index: new Uint16Array(indices),
    vertexIds,
    vertexOwners,
    faceIds,
    faceOwners,
    faceRoles,
    mountRim,
    sepalTips,
    corollaAperture,
  };
}
