import { borageFrames } from "../legacy-corolla-preview/cyme.mjs";
import {
  add,
  cross,
  cubic,
  mul,
  path,
  reject,
  sub,
  unit,
  type Vec,
} from "./path.mjs";

// Six cells on each side of a square cut give 24 shared rim samples.
const halfCut = 3;
const sides = 8 * halfCut;
const midSector = sides / 2;
const firstKnotRow = 8;
const rootRow = firstKnotRow + 1 + halfCut;
const phase = (k: number) => (2 * Math.PI * k) / sides;
const slots = Array.from({ length: sides }, (_, k) => k);
const collar = "borage-fork/collar/0-1";

// A six-by-six cell window has a 24-edge boundary. Visit it from +side
// through +axis (counterclockwise looking back down the pedicel).
const windowRim = slots.map((k) => {
  let side = halfCut,
    row = ((k + halfCut) % (2 * halfCut)) - halfCut;
  for (let i = 0; i < Math.floor((k + halfCut) / (2 * halfCut)); i++)
    [side, row] = [-row, side];
  return { side, row };
});

/**
 * Original proximal cyme wall and first mature pedicel. Three removable
 * cap fans seal only the cut ports of this static proof. Neither the distal
 * flowers nor a corolla union, physical calibration or strength are implied.
 */
export function buildBorageRootedFork() {
  const {
    axis,
    pedicels: [stem],
    clusters: [, tip],
  } = borageFrames();
  const [root, p1, p2, end] = stem.points;
  const direction = unit(sub(p1, root));
  const vertices: Vec[] = [],
    indices: number[] = [];
  const vertexIds: string[] = [],
    vertexOwners: string[] = [],
    faceIds: string[] = [],
    faceOwners: string[] = [];
  function vertex(owner: string, key: string, v: Vec) {
    vertexIds.push(owner + "/v/" + key);
    vertexOwners.push(owner);
    return vertices.push(v) - 1;
  }
  function face(owner: string, key: string, a: number, b: number, c: number) {
    if (Math.min(a, b, c) < 0) throw new Error("face inside Borage aperture");
    faceIds.push(owner + "/f/" + key);
    faceOwners.push(owner);
    indices.push(a, b, c);
  }
  function join(
    owner: string,
    key: string,
    a: number[],
    b: number[],
    cut = false,
  ) {
    for (const k of slots) {
      if (cut && k >= midSector - halfCut && k < midSector + halfCut) continue;
      const j = (k + 1) % sides;
      face(owner, key + "/" + k + "/a", a[k], a[j], b[j]);
      face(owner, key + "/" + k + "/b", a[k], b[j], b[k]);
    }
  }
  function cap(
    owner: string,
    key: string,
    v: Vec,
    rim: number[],
    base = false,
  ) {
    const center = vertex(owner, "cap/" + key, v);
    for (const k of slots) {
      const j = (k + 1) % sides;
      face(
        owner,
        "cap/" + key + "/" + k,
        center,
        rim[base ? j : k],
        rim[base ? k : j],
      );
    }
    return { center, rim };
  }

  const shaft = path(
    [axis.points[0], axis.points[1], root, axis.points[2]],
    [0, 0.125, stem.axisT, 0.25],
  );
  function basis(t: number) {
    const { center, tangent } = shaft(t);
    const radial = unit(reject(direction, tangent));
    return { center, radial, side: cross(tangent, radial) };
  }
  const mouth: number[] = [],
    normals: Vec[] = [];
  const stations = [
    ...Array.from(
      { length: firstKnotRow + 1 },
      (_, i) => (0.125 * i) / firstKnotRow,
    ),
    ...Array.from(
      { length: 2 * halfCut + 1 },
      (_, i) => stem.axisT + (i - halfCut) * 0.004,
    ),
    ...Array.from({ length: 7 }, (_, i) => 0.16 + i * 0.015),
  ];
  const rings = stations.map((s, i) =>
    slots.map((j) => {
      const row = i - rootRow,
        side = j - midSector;
      if (Math.abs(row) < halfCut && Math.abs(side) < halfCut) return -1; // no buried wall or isolated vertices
      const k = windowRim.findIndex((w) => w.side === side && w.row === row);
      // Round the rectangular grid opening onto an ellipse on the curved
      // wall itself. Its two equatorial samples use the exact root station.
      const t = k < 0 ? s : stem.axisT + 0.012 * Math.sin(phase(k));
      const theta = k < 0 ? phase(side) : (Math.PI / 4) * Math.cos(phase(k));
      const frame = basis(t);
      const outward = add(
        mul(frame.radial, Math.cos(theta)),
        mul(frame.side, Math.sin(theta)),
      );
      const radius = axis.radius + t * (axis.endRadius - axis.radius);
      const id = vertex(
        axis.id,
        i + "/" + j,
        add(frame.center, mul(outward, radius)),
      );
      if (k >= 0) {
        mouth[k] = id;
        normals[k] = outward;
      }
      return id;
    }),
  );
  for (let i = 1; i < rings.length; i++)
    join(
      axis.id,
      "wall/" + i,
      rings[i - 1],
      rings[i],
      i > rootRow - halfCut && i <= rootRow + halfCut,
    );

  // The virtual centerline begins inside the parent. Start the exposed
  // tapered shaft just beyond the collar, not at a hidden internal cap.
  const start = add(root, mul(direction, 0.035));
  const controls = [start, p1, p2, end];
  const distances = [0];
  for (let i = 1; i < controls.length; i++)
    distances.push(
      distances[i - 1] + Math.hypot(...sub(controls[i], controls[i - 1])),
    );
  const branch = path(controls, distances, unit(tip.basis[1]));
  let side = basis(stem.axisT).side;
  function section(d: number, key: string) {
    const { center, tangent } = branch(d);
    side = unit(reject(side, tangent)); // transport without a world-up pole
    const up = cross(tangent, side);
    const r = stem.radius + ((stem.endRadius - stem.radius) * d) / distances[3];
    return slots.map((k) => {
      const normal = add(
        mul(side, Math.cos(phase(k))),
        mul(up, Math.sin(phase(k))),
      );
      return vertex(stem.id, key + "/" + k, add(center, mul(normal, r)));
    });
  }
  const throat = section(0, "throat");
  const landmarks: number[][] = [];
  let last = throat;
  // Refine the long middle turn most to avoid slivers as the stalk tapers.
  for (const [i, n] of [16, 32, 8].entries()) {
    for (let j = 1; j <= n; j++) {
      const key = i + "/" + j;
      const d =
        j === n
          ? distances[i + 1]
          : distances[i] + (distances[i + 1] - distances[i]) * (j / n);
      const next = section(d, key);
      join(stem.id, "wall/" + key, last, next);
      last = next;
    }
    if (i < 2) landmarks.push(last);
  }

  // Shared indices on both boundaries. Turn from the local parent
  // tangent plane towards the outgoing pedicel, without a second skin.
  let prior = mouth;
  for (let i = 1; i <= 5; i++) {
    const ring =
      i === 5
        ? throat
        : slots.map((k) => {
            const a = vertices[mouth[k]],
              d = vertices[throat[k]];
            const b = add(a, mul(reject(sub(d, a), normals[k]), 0.4));
            const c = sub(d, mul(direction, 0.006));
            return vertex(collar, i + "/" + k, cubic(a, b, c, d, i / 5));
          });
    join(collar, "wall/" + i, prior, ring);
    prior = ring;
  }
  const ports = {
    base: cap(axis.id, "base", axis.points[0], rings[0], true),
    continuation: cap(
      axis.id,
      "continuation",
      axis.points[2],
      rings[rings.length - 1],
    ),
    mature: cap(stem.id, "mature", end, last),
  };
  const referencePosition = new Float64Array(vertices.flat());
  return {
    coordinateSpace: "borage-head-local" as const,
    units: "legacy-authored-units-unresolved" as const,
    root: { axisT: stem.axisT, position: root },
    tipClusterId: stem.tipClusterId,
    ports,
    mouth,
    throat,
    axisSample: rings[firstKnotRow],
    landmarks,
    vertexIds,
    vertexOwners,
    faceIds,
    faceOwners,
    referencePosition,
    position: new Float32Array(referencePosition),
    index: new Uint16Array(indices),
  };
}
