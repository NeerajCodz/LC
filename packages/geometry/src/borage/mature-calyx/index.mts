import { borageFrames } from "../legacy-corolla-preview/cyme.mjs";
import { buildBorageRootedFork } from "../rooted-fork/index.mjs";
import {
  add,
  cross,
  mul,
  reject,
  sub,
  unit,
  type Vec,
} from "../rooted-fork/path.mjs";

const calyxOwner = "borage-original/cluster/1/calyx";
const lobeCount = 5;
const pitch = 12;
const sideSamples = lobeCount * pitch;
const joinsAt = 3;
const turns = (i: number, n: number) => (2 * Math.PI * i) / n;

// Corresponding ordered strips can differ in sample count. Step across the
// common parameter interval without inventing T-junctions or duplicate rims.
function stitch(
  a: number[],
  b: number[],
  closed: boolean,
  face: (a: number, b: number, c: number) => void,
) {
  const m = a.length - (closed ? 0 : 1),
    n = b.length - (closed ? 0 : 1);
  const at = (k: number) => a[k % a.length],
    bt = (k: number) => b[k % b.length];
  let i = 0,
    j = 0;
  while (i < m || j < n) {
    if (j === n || (i < m && (i + 1) * n <= (j + 1) * m)) {
      face(at(i), at(i + 1), bt(j));
      i++;
    } else {
      face(at(i), bt(j + 1), bt(j));
      j++;
    }
  }
}

function withoutMatureCap(fork: ReturnType<typeof buildBorageRootedFork>) {
  const { center, rim } = fork.ports.mature;
  if (
    center !== fork.vertexIds.length - 1 ||
    rim.length !== 24 ||
    new Set(rim).size !== 24
  )
    throw new Error("unexpected Borage mature proof port");
  const remaining = fork.faceIds.length - rim.length;
  const offset = 3 * remaining;
  for (const k of rim.keys()) {
    const [i, j, l] = fork.index.subarray(offset + k * 3, offset + k * 3 + 3);
    const expected = fork.vertexIds[center].replace("/v/", "/f/") + "/" + k;
    if (
      i !== center ||
      j !== rim[k] ||
      l !== rim[(k + 1) % rim.length] ||
      fork.faceIds[remaining + k] !== expected
    )
      throw new Error("unexpected Borage mature proof cap");
  }
  const index = fork.index.slice(0, offset);
  if (index.some((i) => i >= center))
    throw new Error("Borage cap center still in use");
  return {
    index,
    faceIds: fork.faceIds.slice(0, remaining),
    faceOwners: fork.faceOwners.slice(0, remaining),
    vertexIds: fork.vertexIds.slice(0, center),
    vertexOwners: fork.vertexOwners.slice(0, center),
    referencePosition: fork.referencePosition.slice(0, 3 * center),
    position: fork.position.slice(0, 3 * center),
  };
}

/**
 * Static, original first-mature calyx extension. Replace only the fork's
 * mature proof cap: the two cyme proof ports and the entire retained fork
 * stay intact. Geometry is in head-local authored units, not a calibrated
 * specimen or a weld to a corolla.
 */
export function buildBorageMatureCalyx() {
  const fork = buildBorageRootedFork();
  const base = withoutMatureCap(fork);
  const {
    clusters: [, tip],
    pedicels: [stem],
  } = borageFrames();
  const rim = fork.ports.mature.rim;
  if (tip.kind !== "mature" || tip.id !== fork.tipClusterId)
    throw new Error("unexpected Borage mature cluster");
  const origin = tip.position,
    n = unit(tip.basis[1]),
    R = stem.endRadius;
  const sample = base.referencePosition.subarray(3 * rim[0], 3 * rim[0] + 3);
  const u = unit(reject(sub([sample[0], sample[1], sample[2]], origin), n)),
    v = cross(n, u);
  const xyz = (h: number, r: number, a: number): Vec =>
    add(
      origin,
      mul(
        add(mul(n, h), add(mul(u, r * Math.cos(a)), mul(v, r * Math.sin(a)))),
        R,
      ),
    );
  const positions: number[] = [],
    indices: number[] = [];
  const { vertexIds, vertexOwners, faceIds, faceOwners } = base;
  function vertex(owner: string, key: string, p: Vec) {
    vertexOwners.push(owner);
    positions.push(...p);
    return vertexIds.push(owner + "/v/" + key) - 1;
  }
  function face(owner: string, key: string, a: number, b: number, c: number) {
    faceOwners.push(owner);
    faceIds.push(owner + "/f/" + key);
    indices.push(a, b, c);
  }
  function band(
    owner: string,
    key: string,
    a: number[],
    b: number[],
    closed = false,
    flip = false,
  ) {
    let i = 0;
    stitch(a, b, closed, (x, y, z) =>
      face(owner, key + "/" + i++, x, flip ? z : y, flip ? y : z),
    );
  }
  function ring(key: string, h: number, r: number, count: number) {
    return Array.from({ length: count }, (_, k) =>
      vertex(calyxOwner, key + "/" + k, xyz(h, r, turns(k, count))),
    );
  }

  // Basal receptacle followed by the flared short wall, with a continuous
  // recessed inner surface. The outlet is not filled with a distal disk.
  const neck = ring("neck", 0.24, 1.09, 36);
  const shoulder = ring("shoulder", 0.52, 1.4, sideSamples);
  const outerRim = ring("outlet-outer", 0.84, 1.55, sideSamples);
  band(calyxOwner, "outer/neck", rim, neck, true);
  band(calyxOwner, "outer/shoulder", neck, shoulder, true);
  band(calyxOwner, "outer/outlet", shoulder, outerRim, true);

  const innerRim = ring("outlet-inner", 0.84, 1.37, sideSamples);
  const innerShoulder = ring("inner-shoulder", 0.56, 1.14, sideSamples);
  const bowl = ring("bowl", 0.36, 0.75, 36);
  const floor = ring("floor", 0.29, 0.36, 24);
  const floorCenter = vertex(calyxOwner, "floor-center", xyz(0.28, 0, 0));
  band(calyxOwner, "inner/outlet", innerShoulder, innerRim, true, true);
  band(calyxOwner, "inner/shoulder", bowl, innerShoulder, true, true);
  band(calyxOwner, "inner/bowl", floor, bowl, true, true);
  for (const [k, i] of floor.entries())
    face(
      calyxOwner,
      "inner/floor/" + k,
      floorCenter,
      i,
      floor[(k + 1) % floor.length],
    );

  // Each lobe has its own inner and outer faces. Above the basal fusion,
  // intervening rim sectors are bare open-air gaps, not membrane walls.
  const profile = [
    [0.09, 6],
    [0.18, 6],
    [0.27, 6],
    [0.36, 6],
    [0.45, 6],
    [0.54, 6],
    [0.63, 4],
    [0.72, 4],
    [0.8, 4],
    [0.87, 2],
    [0.93, 2],
    [0.97, 2],
    [1, 2],
  ];
  const sector = (k: number) => (k + sideSamples) % sideSamples;
  const sepals = Array.from({ length: lobeCount }, (_, k) => {
    const owner = "borage-original/cluster/1/sepal/" + k;
    const mid = k * pitch;
    const basal = Array.from({ length: 2 * joinsAt + 1 }, (_, i) =>
      sector(mid + i - joinsAt),
    );
    const outer = [basal.map((i) => outerRim[i])],
      inner = [basal.map((i) => innerRim[i])];
    for (const [i, [t, count]] of profile.entries()) {
      const half = turns(joinsAt, sideSamples) * (1 - 0.9 * t * t);
      const tipHeight = 0.84 + 3.4 * t;
      const outerRow: number[] = [],
        innerRow: number[] = [];
      for (let j = 0; j <= count; j++) {
        const s = (2 * j) / count - 1;
        const angle = turns(mid, sideSamples) + half * s;
        const height = tipHeight + 0.07 * t * t * (1 - s * s);
        const radius =
          1.55 +
          0.53 * t +
          0.16 * t * t +
          0.08 * Math.sin(Math.PI * t) * (1 - s * s);
        const thick = 0.18 * (1 - 0.5 * t);
        outerRow.push(
          vertex(owner, "outer/" + i + "/" + j, xyz(height, radius, angle)),
        );
        innerRow.push(
          vertex(
            owner,
            "inner/" + i + "/" + j,
            xyz(height, radius - thick, angle),
          ),
        );
      }
      band(owner, "outer/" + i, outer[i], outerRow);
      band(owner, "inner/" + i, inner[i], innerRow, false, true);
      outer.push(outerRow);
      inner.push(innerRow);
    }
    const left = (s: number[][]) => s.map((row) => row[0]);
    const right = (s: number[][]) => s.map((row) => row[row.length - 1]);
    band(owner, "edge/left", left(outer), left(inner));
    band(owner, "edge/right", right(outer), right(inner), false, true);
    band(owner, "edge/tip", outer[outer.length - 1], inner[inner.length - 1]);
    const valley = Array.from({ length: pitch - 2 * joinsAt + 1 }, (_, i) =>
      sector(mid + joinsAt + i),
    );
    band(
      calyxOwner,
      "valley/" + k,
      valley.map((i) => outerRim[i]),
      valley.map((i) => innerRim[i]),
    );
    return { owner, outer, inner };
  });

  if (vertexIds.length > 65536)
    throw new RangeError("Borage calyx exceeds Uint16");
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
  return {
    ...fork,
    referencePosition,
    position,
    index,
    vertexIds,
    vertexOwners,
    faceIds,
    faceOwners,
    ports: { base: fork.ports.base, continuation: fork.ports.continuation },
    calyx: { clusterId: tip.id, rim, outerRim, innerRim, floorCenter, sepals },
  };
}
